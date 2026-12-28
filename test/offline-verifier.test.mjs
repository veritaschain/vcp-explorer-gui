import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { buildSync } from 'esbuild';
import { createHash } from 'node:crypto';
const entry = `
export { verifyOfflineInputs as verifyInputs, offlineReportText as reportText, InputError } from './src/lib/offline-verifier.ts';
export { OFFLINE_LIMITS as LIMITS } from './src/lib/offline-types.ts';
export {parseJson,parseJsonLines,toJson,generateKey,computeEventHash} from './vendor/vcp-sdk/typescript/src/index.ts';
`;
const bundled = buildSync({stdin:{contents:entry,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false}).outputFiles[0].text;
const {verifyInputs,reportText,InputError,LIMITS,parseJson,parseJsonLines,toJson,generateKey,computeEventHash}=await import('data:text/javascript;base64,'+Buffer.from(bundled).toString('base64'));
const bundle=JSON.parse(readFileSync(new URL('../vendor/vcp-sdk/examples/explorer-demo/bundle.json',import.meta.url),'utf8'));
const trust=JSON.parse(readFileSync(new URL('../vendor/vcp-sdk/examples/explorer-demo/trust.json',import.meta.url),'utf8'));
const cases=Object.fromEntries(bundle.cases.map(c=>[c.id,c]));
const b=s=>new TextEncoder().encode(s);
const get=(id='intact')=>({eventsBytes:b(cases[id].events_jsonl),anchorBytes:b(cases[id].anchor_record_json),trustBytes:b(JSON.stringify(trust.cases[id])),checkChain:true,requireEd25519:true});
const has=(r,name,status,reason)=>r.checks.some(c=>c.name===name&&c.status===status&&(!reason||c.reason===reason));
for(const [id,local,full] of [['intact','VALID','INDETERMINATE'],['tampered','INVALID','INVALID'],['missing-key','INDETERMINATE','INDETERMINATE']]){
  test(id,()=>{const r=verifyInputs(get(id));assert.equal(r.localStatus,local);assert.equal(r.overallStatus,full);assert.equal(r.externalStatus,'INDETERMINATE');assert.equal(r.preview.timestamps[0],'1793145600123456789');});
}
test('tampered evidence and no trusted key: INVALID wins',()=>{const r=verifyInputs({...get('tampered'),trustBytes:null});assert.equal(r.overallStatus,'INVALID');assert.ok(has(r,'event_hash','INVALID','HASH_MISMATCH'));assert.ok(has(r,'signature','INDETERMINATE','KEY_NOT_ESTABLISHED'));});
test('missing anchor and missing trust do not pass',()=>{const r=verifyInputs({...get(),anchorBytes:null,trustBytes:null});assert.equal(r.overallStatus,'INDETERMINATE');assert.ok(has(r,'anchor_record','INDETERMINATE','MISSING_ANCHOR_RECORD'));});
test('missing anchor with tampered record is invalid',()=>{const r=verifyInputs({...get('tampered'),anchorBytes:null});assert.equal(r.overallStatus,'INVALID');});
test('opaque external proof never passes',()=>{let a=parseJson(cases.intact.anchor_record_json);a.AnchorTarget={Type:'TSA',Proof:'unverified'};const r=verifyInputs({...get(),anchorBytes:b(toJson(a))});assert.ok(has(r,'external_anchor','INDETERMINATE','EXTERNAL_ANCHOR_NOT_VERIFIED'));assert.equal(r.overallStatus,'INDETERMINATE');});
test('malformed external anchor is INVALID, not omitted',()=>{let a=parseJson(cases.intact.anchor_record_json);a.AnchorTarget='bad';const r=verifyInputs({...get(),anchorBytes:b(toJson(a))});assert.equal(r.overallStatus,'INVALID');assert.ok(has(r,'external_anchor','INVALID','BAD_FORMAT'));});
test('malformed anchor object shape retains event mismatch',()=>{const r=verifyInputs({...get('tampered'),anchorBytes:b('[]')});assert.equal(r.overallStatus,'INVALID');assert.ok(has(r,'anchor_record','INVALID','BAD_FORMAT'));assert.ok(has(r,'event_hash','INVALID','HASH_MISMATCH'));});
test('one nanosecond digit edit not hidden by Number rounding',()=>{const src=cases.intact.events_jsonl;const changed=src.replace('1793145600123456789','1793145600123456788');assert.notEqual(src,changed);const r=verifyInputs({...get(),eventsBytes:b(changed)});assert.equal(r.preview.timestamps[0],'1793145600123456788');assert.ok(has(r,'event_hash','INVALID','HASH_MISMATCH'));assert.equal(r.overallStatus,'INVALID');const a=parseJsonLines(src)[0],c=parseJsonLines(changed)[0];assert.notEqual(computeEventHash(a.Header,a.Payload,{prevHash:a.Security.PrevHash}),computeEventHash(c.Header,c.Payload,{prevHash:c.Security.PrevHash}));});
test('anchor count > MAX_SAFE_INTEGER is exact and mismatches',()=>{let a=parseJson(cases.intact.anchor_record_json);a.EventCount=9007199254740993n;const r=verifyInputs({...get(),anchorBytes:b(toJson(a))});assert.ok(has(r,'anchor_binding','INVALID','BINDING_MISMATCH'));assert.ok(r.checks.find(c=>c.name==='anchor_binding').detail.includes('9007199254740993'));});
test('unsafe exponent integer is refused, not silently rounded',()=>{assert.throws(()=>verifyInputs({...get(),eventsBytes:b(cases.intact.events_jsonl.replace('1793145600123456789','1.793145600123456789e18'))}),/Unsafe integer/);});
test('duplicate JSON key is input error',()=>{assert.throws(()=>verifyInputs({...get(),eventsBytes:b('{"Header":{},"Header":{}}')}),/duplicate key/);});
test('invalid UTF-8 and BOM refused',()=>{assert.throws(()=>verifyInputs({...get(),eventsBytes:new Uint8Array([255])}),InputError);assert.throws(()=>verifyInputs({...get(),eventsBytes:b('\uFEFF'+cases.intact.events_jsonl)}),/byte-order mark/);});
test('explicit JSON null anchor is input error',()=>{assert.throws(()=>verifyInputs({...get(),anchorBytes:b('null')}),/JSON null/);});
test('blank evidence returns SDK EMPTY_BATCH INVALID',()=>{const r=verifyInputs({...get(),eventsBytes:b('  \n')});assert.equal(r.overallStatus,'INVALID');assert.ok(has(r,'batch','INVALID','EMPTY_BATCH'));});
test('wrong valid public key detects mismatch',()=>{const wrong=generateKey().verifyKey.toBase64();const r=verifyInputs({...get(),trustBytes:b(JSON.stringify({actor_public_keys:{'sdk-demo':wrong},anchor_public_key:wrong}))});assert.ok(has(r,'signature','INVALID','SIGNATURE_MISMATCH'));assert.equal(r.overallStatus,'INVALID');});
test('hex and base64 accepted; actor key never defaults to root',()=>{const k=trust.cases.intact.actor_public_keys['sdk-demo'];const r=verifyInputs({...get(),trustBytes:b(JSON.stringify({actor_public_keys:{'sdk-demo':Buffer.from(k,'hex').toString('base64')},anchor_public_key:null}))});assert.ok(has(r,'signature','VALID'));assert.ok(has(r,'root_signature','INDETERMINATE','KEY_NOT_ESTABLISHED'));assert.equal(r.overallStatus,'INDETERMINATE');});
test('malformed trust and extra fields refused, no implicit acceptance',()=>{for(const p of [{actor_public_keys:{'sdk-demo':'abc'},anchor_public_key:null},{actor_public_keys:{},anchor_public_key:null,private_key:'secret'}, {actor_public_keys:{'sdk-demo':null},anchor_public_key:null}])assert.throws(()=>verifyInputs({...get(),trustBytes:b(JSON.stringify(p))}),InputError);});
test('prototype actor id does not become a trusted key by inheritance',()=>{const r=verifyInputs({...get(),trustBytes:b('{"actor_public_keys":{},"anchor_public_key":null}')});assert.ok(has(r,'signature','INDETERMINATE','KEY_NOT_ESTABLISHED'));});
test('chain opt-in and report exports accurate scope',()=>{const r=verifyInputs({...get(),checkChain:false});assert.equal(r.chainStatus,null);assert.ok(!r.checks.some(c=>c.group==='chain'));const report=parseJson(reportText(r));assert.equal(report.overallStatus,r.overallStatus);assert.equal(report.inputs.eventsSha256.length,64);assert.equal(Object.hasOwn(report,'preview'),false);assert.equal(report.sdk.commit,'adc72f0eadd3fb30e462b7d4ed51ec225e178c81');});
test('chain continuation hash invalid syntax refused',()=>{assert.throws(()=>verifyInputs({...get(),priorHash:'garbage'}),InputError);});
test('limit enforced',()=>{assert.throws(()=>verifyInputs({...get(),eventsBytes:new Uint8Array(LIMITS.events+1)}),/exceeds/);});

test('vendored SDK files match source Git blob identities', () => {
  const root = new URL('../vendor/vcp-sdk/', import.meta.url);
  const lines = readFileSync(new URL('source-manifest.tsv', root), 'utf8').trim().split('\n');
  assert.ok(lines.length === 15);
  for (const line of lines) {
    const [path, expected] = line.split('\t');
    const bytes = readFileSync(new URL(path, root));
    const actual = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    assert.equal(actual, expected, path);
  }
});
test('absent chain check never counted as VALID', () => {
  const r=verifyInputs({...get(),checkChain:false});
  assert.equal(r.chainStatus,null);
  assert.ok(r.checks.every(c=>c.group==='batch'));
});
