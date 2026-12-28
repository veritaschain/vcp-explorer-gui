'use strict';
// Production-bundle browser regression using only synthetic fixtures. The page
// is switched offline before verification, so even a lazy network fetch fails.
const playwright = require(process.env.PW_MODULE);
const engine = process.env.BROWSER_ENGINE || 'chromium';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');
const root = path.resolve(process.env.DIST_ROOT || 'dist');
const output = path.resolve(process.env.OFFLINE_TEST_OUTPUT || 'offline-report');
const prefix = process.env.OFFLINE_BASE || '/';
const hash = process.env.OFFLINE_HASH === 'true';
fs.mkdirSync(output, { recursive: true });
const checks = [], errors = [], requests = [], blockedRequests = [];
let networkBlocked = false;
let offlineMode = 'browser-emulation + HTTP transport block';
let nativeReadProbe = null;
let initialRequests = [], offlineRequests = [];
const nginx = fs.readFileSync('nginx.conf', 'utf8');
const csp = nginx.match(/add_header Content-Security-Policy "([^"]+)"/)[1];
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  if (networkBlocked) {
    blockedRequests.push({source:'server',url:req.url});
    res.destroy();
    return;
  }
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); res.end(); return; }
  if (!url.startsWith(prefix)) { res.writeHead(404); res.end(); return; }
  const relative = url.slice(prefix.length);
  const file = path.resolve(root, relative || 'index.html');
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : (!hash && !path.extname(relative) ? path.join(root, 'index.html') : null);
  if (!target) { res.writeHead(404); res.end(); return; }
  res.setHeader('Content-Type', mime[path.extname(target)] || 'application/octet-stream');
  res.setHeader('Content-Security-Policy', csp);
  fs.createReadStream(target).pipe(res);
});
const fixtureRoot = path.resolve('vendor/vcp-sdk/examples/explorer-demo');
const fixture = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'bundle.json'), 'utf8'));
const trust = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'trust.json'), 'utf8'));
// Use real local files, not Playwright's synthetic in-memory File payload.
const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vcp-offline-fixtures-'));
const payload = (name, text) => {
  const file = path.join(fs.mkdtempSync(path.join(fixtureDir,'case-')),name);
  fs.writeFileSync(file,text,'utf8');
  return file;
};
let browser, context;
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + prefix;
  browser = await playwright[engine].launch({headless:true});
  context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    if (networkBlocked && /^https?:$/.test(u.protocol)) {
      blockedRequests.push({source:'browser route',url:u.href});
      return route.abort();
    }
    if (u.origin === origin) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(String(error)));
  context.on('request', request => requests.push({url: request.url(), type: request.resourceType()}));
  page.on('console', msg => { if (msg.type() === 'error' && /Content Security Policy|Refused to/.test(msg.text())) errors.push(msg.text()); });
  const check = async (name, fn) => {
    try { await fn(); checks.push({ name, status: 'passed' }); }
    catch (e) { checks.push({ name, status: 'failed', error: String(e) }); throw e; }
  };
  const pageRoute = p => hash ? url + '#' + p : origin + prefix.replace(/\/$/, '') + p;
  const go = async p => page.goto(pageRoute(p));
  const heading = name => page.getByRole('heading', {name, exact:true});
  const results = page.getByTestId('offline-results');
  const run = async () => {
    await page.getByRole('button', {name:'Verify locally', exact:true}).click();
    try {
      await results.or(page.getByRole('alert')).first().waitFor({state:'visible'});
      assert.equal(await results.count(),1,'Verification did not produce a report');
    } catch (e) {
      const diagnostic = {
        status: await page.getByTestId('offline-status').textContent(),
        alert: await page.getByRole('alert').allTextContents(),
        browserErrors: errors,
        files: await page.locator('input[type=file]').evaluateAll(list => list.map(el => Array.from(el.files, file => ({name:file.name,size:file.size})))),
      };
      console.error('Synthetic fixture verification diagnostic:', JSON.stringify(diagnostic));
      throw e;
    }
  };
  const assign = async (id, overrides = {}) => {
    const c = fixture.cases.find(x=>x.id===id);
    const t = trust.cases[id];
    const fields = {events:c.events_jsonl,anchor:c.anchor_record_json,trust:JSON.stringify(t),...overrides};
    for (const [field, data] of Object.entries(fields)) await page.locator('#offline-'+field).setInputFiles(data===null?[]:payload(field+(field==='events'?'.jsonl':'.json'),data));
  };
  const verdict = async (id, text) => {
    // Exact visible verdict: a substring match would also accept INVALID for VALID.
    const badge = page.getByTestId('offline-'+id).getByText(text, {exact:true});
    await badge.waitFor({state:'visible'});
    assert.equal(await badge.count(), 1, id+' expected exactly one '+text+' verdict');
  };
  await page.goto(url);
  await check('top: offline verifier, no mock data, no reported verdict or API request', async () => {
    await heading('Offline Verifier').waitFor();
    assert.equal(await results.count(),0);
    assert.equal(await page.getByText('Demo Network Stats',{exact:true}).count(),0);
    assert.equal(await page.getByRole('textbox',{name:'Search events',exact:true}).count(),0);
    const current = page.getByRole('complementary',{name:'Desktop navigation'}).locator('a[aria-current="page"]');
    assert.equal(await current.count(),1);
    // WebKit appends a layout-derived line break to innerText.
    assert.equal((await current.innerText()).trim(),'Offline Verifier');
    assert.equal(requests.filter(r=>r.type==='fetch'||r.type==='xhr'||!r.url.startsWith(origin)).length,0);
  });
  await check('missing required events: explicit error and no verdict', async () => {
    await page.getByRole('button',{name:'Verify locally',exact:true}).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await results.count(),0);
  });
  // Independent, native File API probe: WebKit's Playwright offline emulation
  // can prevent even local file reads. Keep real HTTP(S) transport blocked in
  // every engine; restore the emulation flag only if this independent probe
  // fails in WebKit, and report that distinction in evidence.
  const probePath = payload('native-read-probe.txt','local probe');
  await page.locator('#offline-events').setInputFiles(probePath);
  initialRequests = requests.splice(0);
  networkBlocked = true;
  await context.setOffline(true);
  nativeReadProbe = await page.locator('#offline-events').evaluate(async el => {
    try {
      const text = new TextDecoder().decode(await el.files[0].arrayBuffer());
      return {ok:text==='local probe', actual:text};
    } catch (error) {
      return {ok:false, error:String(error)};
    }
  });
  if (!nativeReadProbe.ok && engine === 'webkit') {
    offlineMode = 'HTTP transport block only (WebKit native File API fails under browser emulation)';
    console.log('Native File probe under WebKit offline emulation: '+JSON.stringify(nativeReadProbe));
    await context.setOffline(false);
    const restored = await page.locator('#offline-events').evaluate(async el => new TextDecoder().decode(await el.files[0].arrayBuffer()));
    assert.equal(restored,'local probe');
  } else {
    assert.equal(nativeReadProbe.ok,true,JSON.stringify(nativeReadProbe));
  }
  await page.locator('#offline-events').setInputFiles([]);
  await page.getByLabel('Also verify one chain', {exact:false}).check();
  for (const [id,local,overall] of [['intact','VALID','INDETERMINATE'],['tampered','INVALID','INVALID'],['missing-key','INDETERMINATE','INDETERMINATE']]) {
    await check('offline file inputs / '+id, async () => {
      await assign(id);
      assert.equal(await results.count(),0);
      await run();
      await verdict('local',local); await verdict('overall',overall); await verdict('external','INDETERMINATE');
      assert.match(await page.getByTestId('offline-timestamps').innerText(),/1793145600123456789/);
      if(id==='tampered') assert.match(await results.innerText(),/HASH_MISMATCH/);
      if(id==='missing-key') assert.match(await results.innerText(),/KEY_NOT_ESTABLISHED/);
    });
  }
  await check('tampered + no keys still INVALID; invalid-only filter', async () => {
    await assign('tampered',{trust:null}); await run(); await verdict('overall','INVALID');
    await page.getByLabel('Status',{exact:true}).selectOption('INVALID');
    const rows=await page.locator('tbody tr').allTextContents();
    assert.ok(rows.length>0 && rows.every(row=>row.includes('INVALID')&&!row.includes('INDETERMINATE')));
  });
  await check('one nanosecond edit remains distinct; report download preserves diagnostics and source digest', async () => {
    const src=fixture.cases.find(x=>x.id==='intact').events_jsonl;
    const changed=src.replace('1793145600123456789','1793145600123456788');
    await assign('intact',{events:changed});await run();await verdict('overall','INVALID');
    assert.match(await page.getByTestId('offline-timestamps').innerText(),/1793145600123456788/);
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Export report JSON'}).click();
    const d=await pending;
    const json=JSON.parse(fs.readFileSync(await d.path(),'utf8'));
    assert.equal(json.overallStatus,'INVALID');
    assert.equal(json.inputs.eventsSha256,crypto.createHash('sha256').update(changed).digest('hex'));
    assert.equal(Object.hasOwn(json,'preview'),false);
    assert.equal(json.sdk.commit,'adc72f0eadd3fb30e462b7d4ed51ec225e178c81');
  });
  await check('bad trust and bad JSON never reuse a previous verdict', async () => {
    await assign('intact',{trust:'{"actor_public_keys":{"sdk-demo":"not-a-key"},"anchor_public_key":null}'});
    await page.getByRole('button',{name:'Verify locally'}).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await results.count(),0);
    await assign('intact',{events:'{"Header":{},"Header":{}}'});
    await page.getByRole('button',{name:'Verify locally'}).click();
    await page.getByRole('alert').waitFor();
    assert.match(await page.getByRole('alert').innerText(),/duplicate key/i);
    assert.equal(await results.count(),0);
  });
  await check('missing AnchorRecord and key: no pass; chain unchecked is explicit', async () => {
    await assign('intact',{anchor:null,trust:null});
    await page.getByLabel('Also verify one chain',{exact:false}).uncheck();
    await run(); await verdict('overall','INDETERMINATE'); await verdict('chain','NOT CHECKED');
    assert.match(await results.innerText(),/MISSING_ANCHOR_RECORD/);
  });
  await check('results viewport containment and report scroll', async () => {
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(output,'report-'+width+'.png'),fullPage:true});
    }
  });
  await check('cancelled/stale verification cannot restore an old report', async () => {
    await assign('intact');
    await page.evaluate(() => {
      // Artificially stall File reads; this tests cancellation during async import.
      const old = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = function(){return new Promise(resolve=>setTimeout(()=>old.call(this).then(resolve),350));};
    });
    await page.getByRole('button',{name:'Verify locally'}).click();
    await page.getByRole('button',{name:'Cancel verification'}).click();
    await page.waitForTimeout(500);
    assert.equal(await results.count(),0);
    assert.match(await page.getByTestId('offline-status').innerText(),/cancelled/);
  });
  await check('viewport containment and keyboard-labelled input', async () => {
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
      await page.getByLabel('VCP event JSONL').focus();
      assert.equal(await page.locator('#offline-events').evaluate(el=>document.activeElement===el),true);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:path.join(output,'offline-'+width+'.png'),fullPage:true});
    }
  });
  await check('no network requests while offline, no browser errors',async()=>{
    assert.deepEqual(requests.filter(r=>/^https?:/i.test(r.url)),[]);
    assert.deepEqual(blockedRequests,[]);
    assert.deepEqual(errors,[]);
  });
  offlineRequests = requests.splice(0);
  networkBlocked = false;
  await context.setOffline(false);
  await check('legacy dashboard, evidence demo and browser navigation retained', async () => {
    await go('/dashboard');
    await heading('VCP Explorer').waitFor();
    if(process.env.OFFLINE_EXPECT_API==='true'){
      await heading('System metadata unavailable').waitFor();
      await page.getByText('Could not load recent events. No current results are available.',{exact:true}).waitFor();
    }
    await go('/evidence-demo');await heading('Evidence Demo').waitFor();
    await go('/');await heading('Offline Verifier').waitFor();
    assert.equal(await results.count(),0);
    assert.equal(await page.locator('#offline-events').evaluate(e=>e.files.length),0);
    assert.deepEqual(errors,[]);
  });
  console.log(JSON.stringify({engine,browser:browser.version(),offlineMode,nativeReadProbe,checks,errors},null,2));
})().catch(e=>{ console.error(e);process.exitCode=1; }).finally(async()=>{
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({engine,browser:browser?.version(),offlineMode,nativeReadProbe,blockedRequests,checks,errors,initialRequests,offlineRequests,legacyNavigationRequests:requests},null,2));
  await context?.close();await browser?.close();await new Promise(resolve=>server.close(resolve));
  fs.rmSync(fixtureDir,{recursive:true,force:true});
});
