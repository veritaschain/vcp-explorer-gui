#!/usr/bin/env node
// Real Apple Safari via its native W3C WebDriver on macOS, not Playwright WebKit.
// Synthetic fixtures only. No OS network reconfiguration; restrict page transport
// with the local offline server's CSP and refuse every HTTP request while testing.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const output = path.resolve(process.env.SAFARI_TEST_OUTPUT || 'offline-report-native-safari');
fs.mkdirSync(output, { recursive: true });
const report = { mode: 'Native Apple Safari; loopback HTTP refusal + offline CSP', platform: process.platform, checks: [], blockedRequests: [], errors: [] };
const root = path.resolve('dist');
const fixtureRoot = path.resolve('vendor/vcp-sdk/examples/explorer-demo');
const fixture = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'bundle.json'), 'utf8'));
const trust = JSON.parse(fs.readFileSync(path.join(fixtureRoot, 'trust.json'), 'utf8'));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'vcp-safari-')));
let driver, session, base, blocked = false;
const served = [];
// Use the same strict CSP as the distributed loopback offline server.
const csp = fs.readFileSync('tools/serve-offline.mjs', 'utf8').match(/const csp = "([^"]+)"/)[1];
const mime = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml', '.txt':'text/plain' };
const server = http.createServer((req, res) => {
  if (blocked) { report.blockedRequests.push(req.url); res.destroy(); return; }
  served.push(req.url);
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/__native_file_probe_none__' || pathname === '/__native_file_probe_blob__') {
      const controlCsp = pathname.endsWith('_none__') ? csp.replace('connect-src blob:', "connect-src 'none'") : csp;
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':controlCsp,'Cache-Control':'no-store'});
      res.end('<!doctype html><title>Independent file API probe</title><h1>File API probe</h1><input type="file" id="offline-events">');
      return;
    }
    if (pathname.startsWith('/api/')) { res.writeHead(404); res.end(); return; }
    let target = path.resolve(root, '.' + pathname);
    if (target !== root && !target.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      if (path.extname(pathname)) { res.writeHead(404); res.end(); return; }
      target = path.join(root, 'index.html');
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'Content-Security-Policy': csp, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' });
    res.end(fs.readFileSync(target));
  } catch { res.writeHead(400); res.end(); }
});
const listen = s => new Promise((resolve, reject) => {
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => resolve(s.address().port));
});
const close = s => new Promise(resolve => s.close(resolve));
async function command(method, pathname, body) {
  const r = await fetch(base + pathname, {
    method, headers: {'Content-Type':'application/json'},
    ...(body === undefined ? {} : {body:JSON.stringify(body)}),
    signal: AbortSignal.timeout(45000),
  });
  const data = await r.json();
  if (!r.ok || data.value?.error) throw Error(method + ' ' + pathname + ': ' + JSON.stringify(data.value));
  return data.value;
}
const wd = (method, p, body) => command(method, '/session/' + session + p, body);
const js = (script, ...args) => wd('POST', '/execute/sync', {script,args});
async function until(fn, description, ms = 20000) {
  const end = Date.now() + ms;
  let value;
  do {
    value = await fn();
    if (value) return value;
    await sleep(150);
  } while (Date.now() < end);
  throw Error('Timed out: ' + description);
}
async function element(using, value) {
  return (await wd('POST','/element',{using,value}))['element-6066-11e4-a52e-4f735466cecf'];
}
const click = async (using, value) => wd('POST','/element/' + await element(using,value) + '/click',{});
const button = name => click('xpath', '//button[normalize-space(.)=' + JSON.stringify(name) + ']');
const present = s => js('return !!document.querySelector(arguments[0])', s);
const text = s => js('return document.querySelector(arguments[0])?.textContent.trim() ?? null', s);
const results = '[data-testid="offline-results"]';
const status = '[data-testid="offline-status"]';
async function check(name, fn) {
  try {
    await fn();
    report.checks.push({name,status:'passed'});
    console.log('PASS ' + name);
  } catch(e) {
    report.checks.push({name,status:'failed',error:String(e)});
    throw e;
  }
}
async function screenshot(name) {
  fs.writeFileSync(path.join(output, name + '.png'), Buffer.from(await wd('GET','/screenshot'), 'base64'));
}
async function go(route) {
  await wd('POST','/url',{url:report.origin + route});
  await until(() => present('h1'), 'page heading');
}
async function setFile(field, content) {
  const name = field + (field === 'events' ? '.jsonl' : '.json');
  const file = path.join(fs.realpathSync(fs.mkdtempSync(path.join(tmp,'case-'))), name);
  fs.writeFileSync(file,content,'utf8');
  const id = await element('css selector','#offline-' + field);
  // W3C element send keys on a real local file input, not a constructed File.
  await wd('POST','/element/' + id + '/value',{text:file});
  assert.deepEqual(await js('return Array.from(document.querySelector(arguments[0]).files, f => ({name:f.name,size:f.size}))','#offline-' + field), [{name,size:Buffer.byteLength(content)}]);
}
async function assign(id, overrides = {}, chain = true) {
  await button('Clear files');
  const c = fixture.cases.find(x => x.id === id);
  const fields = {events:c.events_jsonl,anchor:c.anchor_record_json,trust:JSON.stringify(trust.cases[id]),...overrides};
  for (const [field, content] of Object.entries(fields)) if (content !== null) await setFile(field, content);
  if (chain) await click('css selector','fieldset input[type=checkbox]');
  assert.equal(await present(results),false);
}
async function run() {
  await button('Verify locally');
  await until(async()=>await present(results) || await present('[role=alert]'), 'verification terminal state');
  assert.equal(await present(results),true, 'Verification failed: ' + await text('[role=alert]') + ' / ' + await text(status));
}
async function verdict(kind, expected) {
  const actual = await js('return [...document.querySelector(arguments[0]).querySelectorAll("span")].map(x=>x.textContent.trim()).filter(x=>["VALID","INVALID","INDETERMINATE","NOT CHECKED"].includes(x))', '[data-testid="offline-' + kind + '"]');
  assert.deepEqual(actual,[expected],kind);
}
async function expectAlert(pattern) {
  await button('Verify locally');
  await until(()=>present('[role=alert]'),'verification error');
  assert.match(await text('[role=alert]'),pattern);
  assert.equal(await present(results),false);
}
try {
  assert.equal(process.platform,'darwin','This check requires a macOS host with Apple Safari.');
  report.macos = execFileSync('/usr/bin/sw_vers', {encoding:'utf8'}).trim();
  report.safariVersion = execFileSync('/usr/bin/defaults',['read','/Applications/Safari.app/Contents/Info','CFBundleShortVersionString'],{encoding:'utf8'}).trim();
  const port = await listen(server);
  report.origin = 'http://127.0.0.1:' + port;
  const reserved = net.createServer();
  const driverPort = await listen(reserved);
  await close(reserved);
  base = 'http://127.0.0.1:' + driverPort;
  const driverLog = fs.openSync(path.join(output,'safaridriver.log'),'w');
  driver = spawn('/usr/bin/safaridriver',['-p',String(driverPort)],{stdio:['ignore',driverLog,driverLog]});
  fs.closeSync(driverLog);
  await until(async()=>{try {return (await command('GET','/status')).ready;} catch{return false;}},'native SafariDriver readiness');
  const created = await command('POST','/session',{capabilities:{alwaysMatch:{browserName:'safari'},firstMatch:[{}]}});
  session = created.sessionId;
  report.capabilities = created.capabilities;
  assert.equal(created.capabilities.browserName.toLowerCase(),'safari');
  assert.ok(created.capabilities.browserVersion);
  await wd('POST','/timeouts',{implicit:5000,pageLoad:30000,script:20000});
  await wd('POST','/window/rect',{width:1280,height:800,x:0,y:0});
  // Probe the browser API separately from the React/SDK code, using the same
  // native local input. Compare the prior no-connect policy and local Blob
  // permission without relaxing HTTP or HTTPS connectivity.
  report.fileApiProbe = {};
  for (const policy of ['none','blob']) {
    await go('/__native_file_probe_' + policy + '__');
    await setFile('events','local native probe');
    report.fileApiProbe[policy] = await wd('POST','/execute/async',{script:`
      const done=arguments[arguments.length-1], f=document.querySelector('#offline-events').files[0];
      const inspect=async (read)=>{try{return {ok:true,text:new TextDecoder().decode(await read())}}catch(e){return {ok:false,error:String(e)}}};
      (async()=>done({arrayBuffer:await inspect(()=>f.arrayBuffer()),fileReader:await inspect(()=>new Promise((resolve,reject)=>{
        const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsArrayBuffer(f);
      })),memoryBlob:await inspect(()=>new Blob(['memory probe']).arrayBuffer())}))();
    `,args:[]});
  }
  console.log('Native file API policy comparison:',JSON.stringify(report.fileApiProbe));
  assert.deepEqual(report.fileApiProbe.blob.arrayBuffer,{ok:true,text:'local native probe'});
  await go('/');
  report.userAgent = await js('return navigator.userAgent');
  assert.match(report.userAgent,/Version\/[\d.]+.*Safari\//);
  await check('native Safari top page; no mock data or API dependency',async()=>{
    assert.equal(await text('h1'),'Offline Verifier');
    assert.equal(await present(results),false);
    assert.equal(await js('return document.body.innerText.includes("Demo Network Stats")'),false);
    assert.equal(served.some(p=>p.startsWith('/api/')),false);
    await screenshot('native-top');
  });
  await check('missing event file fails without a verdict',()=>expectAlert(/Select a VCP event JSONL file/));
  await js(`window.__vcpErrors=[];
    addEventListener("error", event=>window.__vcpErrors.push(String(event.message || event.type)));
    addEventListener("unhandledrejection", event=>window.__vcpErrors.push(String(event.reason)));
    window.__vcpViolations=[];
    addEventListener("securitypolicyviolation", event=>window.__vcpViolations.push(event.violatedDirective + " " + event.blockedURI));
    performance.clearResourceTimings();`);
  blocked = true;
  await check('HTTP refusal and offline CSP negative control', async()=>{
    const failed = await wd('POST','/execute/async',{script:'const done=arguments[arguments.length-1]; fetch("/__vcp_test_probe__").then(()=>done(false),()=>done(true));',args:[]});
    assert.equal(failed,true);
    await until(()=>js('return window.__vcpViolations.some(x=>x.startsWith("connect-src"))'),'CSP connect-src violation');
    assert.deepEqual(report.blockedRequests,[]);
    report.transportProbe = await js('return window.__vcpViolations.slice()');
    await js('window.__vcpViolations=[]; window.__vcpErrors=[]; performance.clearResourceTimings();');
  });
  for (const [id,local,overall] of [['intact','VALID','INDETERMINATE'],['tampered','INVALID','INVALID'],['missing-key','INDETERMINATE','INDETERMINATE']]) {
    await check('real local file selection / ' + id,async()=>{
      await assign(id);await run();await verdict('local',local);await verdict('overall',overall);await verdict('external','INDETERMINATE');
      assert.match(await text('[data-testid="offline-timestamps"]'),/1793145600123456789/);
      if (id === 'tampered') assert.match(await text(results),/HASH_MISMATCH/);
      if (id === 'missing-key') assert.match(await text(results),/KEY_NOT_ESTABLISHED/);
    });
  }
  await check('tampered record remains INVALID without a trusted key',async()=>{
    await assign('tampered',{trust:null});await run();await verdict('overall','INVALID');
  });
  await check('one nanosecond edit and report Blob integrity (not native file-save dialog)',async()=>{
    const changed=fixture.cases.find(x=>x.id==='intact').events_jsonl.replace('1793145600123456789','1793145600123456788');
    await assign('intact',{events:changed});await run();await verdict('overall','INVALID');
    assert.match(await text('[data-testid="offline-timestamps"]'),/1793145600123456788/);
    // Native Safari WebDriver does not expose a portable download event. Observe
    // the actual Blob and download link while preventing the OS save dialog.
    await js(`window.__vcpExport=null;window.__vcpExportName=null;
      const create=URL.createObjectURL, click=HTMLAnchorElement.prototype.click;
      URL.createObjectURL=function(blob){window.__vcpExport=blob; return create.call(this,blob)};
      HTMLAnchorElement.prototype.click=function(){if(this.download==="vcp-offline-report.json"){window.__vcpExportName=this.download;return;}return click.call(this)};
      window.__vcpRestoreExport=()=>{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click};`);
    await button('Export report JSON');
    assert.equal(await js('return window.__vcpExportName'),'vcp-offline-report.json');
    const exported = await wd('POST','/execute/async',{script:'const done=arguments[arguments.length-1];window.__vcpExport.text().then(done,e=>done(String(e)));',args:[]});
    const data=JSON.parse(exported);
    assert.equal(data.overallStatus,'INVALID');
    assert.equal(data.inputs.eventsSha256,createHash('sha256').update(changed).digest('hex'));
    assert.equal(Object.hasOwn(data,'preview'),false);
    assert.equal(data.sdk.commit,'adc72f0eadd3fb30e462b7d4ed51ec225e178c81');
    await js('window.__vcpRestoreExport();');
    await screenshot('native-invalid-report');
  });
  await check('malformed trust and duplicate JSON cannot reuse a verdict',async()=>{
    await assign('intact',{trust:'{"actor_public_keys":{"sdk-demo":"not-a-key"},"anchor_public_key":null}'});
    await expectAlert(/trust/i);
    await assign('intact',{events:'{"Header":{},"Header":{}}'});
    await expectAlert(/duplicate key/i);
  });
  await check('missing AnchorRecord and keys remain indeterminate',async()=>{
    await assign('intact',{anchor:null,trust:null},false);await run();
    await verdict('overall','INDETERMINATE');await verdict('chain','NOT CHECKED');
    assert.match(await text(results),/MISSING_ANCHOR_RECORD/);
  });
  await check('cancellation prevents stale worker reports',async()=>{
    await assign('intact');
    await js(`const read=File.prototype.arrayBuffer;
      File.prototype.arrayBuffer=function(){return new Promise((resolve,reject)=>setTimeout(()=>read.call(this).then(resolve,reject),2500));};
      window.__vcpRestoreRead=()=>{File.prototype.arrayBuffer=read;};`);
    await button('Verify locally');
    await button('Cancel verification');
    await sleep(3000);
    assert.equal(await present(results),false);assert.match(await text(status),/cancelled/i);
    await js('window.__vcpRestoreRead()');
  });
  await check('desktop window containment and labelled native file input',async()=>{
    for (const width of [1024,1280]) {
      await wd('POST','/window/rect',{width,height:800,x:0,y:0});
      assert.equal(await js('return document.documentElement.scrollWidth<=document.documentElement.clientWidth+1'),true);
      assert.equal(await js('return document.querySelector("label[for=offline-events]").textContent.trim()'),'VCP event JSONL');
    }
  });
  await check('zero HTTP(S) resources, blocked requests, CSP violations or page errors during verification',async()=>{
    report.resourceEntries = await js('return performance.getEntriesByType("resource").map(x=>x.name).filter(x=>/^https?:/i.test(x))');
    report.violations = await js('return window.__vcpViolations.slice()');
    report.errors = await js('return window.__vcpErrors.slice()');
    assert.deepEqual(report.resourceEntries,[]);
    assert.deepEqual(report.blockedRequests,[]);
    assert.deepEqual(report.violations,[]);
    assert.deepEqual(report.errors,[]);
  });
  blocked = false;
  await check('legacy dashboard, evidence demo, and clean return home',async()=>{
    await go('/dashboard');assert.equal(await text('h1'),'VCP Explorer');
    await go('/evidence-demo');assert.equal(await text('h1'),'Evidence Demo');
    await go('/');assert.equal(await text('h1'),'Offline Verifier');
    assert.equal(await present(results),false);
    assert.equal(await js('return document.querySelector("#offline-events").files.length'),0);
  });
} catch (error) {
  report.failure=String(error);
  console.error(error);
  if (session) {
    try {report.lastStatus=await text(status);report.lastAlert=await text('[role=alert]');await screenshot('native-failure');} catch {/* preserve original failure */}
  }
  process.exitCode=1;
} finally {
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
  if (session) await wd('DELETE','').catch(()=>{});
  driver?.kill();
  if (server.listening) await close(server);
  fs.rmSync(tmp,{recursive:true,force:true});
}
