import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Upload, KeyRound, Anchor, Download, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import OfflineWorker from '@/lib/offline-verifier.worker?worker&inline';
import { OFFLINE_LIMITS, SDK_COMMIT } from '@/lib/offline-types';
import type { OfflineReport, WorkerRequest, WorkerResponse } from '@/lib/offline-types';

const styles = {
  VALID: 'text-verify-200 bg-verify-900/40 border-verify-500/40',
  INVALID: 'text-reject-200 bg-reject-900/40 border-reject-500/40',
  INDETERMINATE: 'text-anomaly-200 bg-anomaly-900/40 border-anomaly-500/40',
};
function Verdict({ status }: { status: OfflineReport['localStatus'] | null }) {
  const Icon = status === 'VALID' ? CheckCircle2 : status === 'INVALID' ? XCircle : AlertCircle;
  return <span className={'inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-sm font-semibold break-all ' + (status ? styles[status] : 'border-vcp-500/40 text-vcp-200')}>
    <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />{status ?? 'NOT CHECKED'}
  </span>;
}
const fileFields = [
  { key: 'events', title: 'VCP event JSONL', subtitle: 'Required · original UTF-8 · 2 MiB / 2,000 events', accept: '.jsonl,.ndjson,.txt,application/x-ndjson', Icon: Upload },
  { key: 'anchor', title: 'AnchorRecord JSON', subtitle: 'Optional · matching batch · 128 KiB', accept: '.json,application/json', Icon: Anchor },
  { key: 'trust', title: 'Trusted public keys JSON', subtitle: 'Optional · independently trusted keys · 64 KiB', accept: '.json,application/json', Icon: KeyRound },
] as const;
type FileKind = typeof fileFields[number]['key'];
type Files = Record<FileKind, File | null>;
const emptyFiles = (): Files => ({ events: null, anchor: null, trust: null });
const statusFilters = ['ALL', 'VALID', 'INVALID', 'INDETERMINATE'] as const;
const scopeFilters = ['ALL', 'local', 'external', 'batch', 'chain'] as const;

export function OfflineVerifierPage() {
  const [files, setFiles] = useState<Files>(emptyFiles);
  const [chain, setChain] = useState(false);
  const [prior, setPrior] = useState('');
  const [ed25519, setEd25519] = useState(false);
  const [status, setStatus] = useState('Select your own records to begin. No verification has run.');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ report: OfflineReport; serialized: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [limit, setLimit] = useState(100);
  const fileInputs = useRef<Partial<Record<FileKind, HTMLInputElement>>>({});
  const execution = useRef<{ serial: number; worker: Worker | null; timer: ReturnType<typeof setTimeout> | null }>({ serial: 0, worker: null, timer: null });
  const stop = () => {
    const state = execution.current;
    state.serial++;
    state.worker?.terminate();
    state.worker = null;
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;
  };
  useEffect(() => () => {
    const state = execution.current;
    state.serial++;
    state.worker?.terminate();
    state.worker = null;
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;
  }, []);
  function invalidate(message = 'Inputs changed. Run verification to obtain a new report.') {
    stop(); setResult(null); setError(null); setBusy(false); setStatus(message);
    setStatusFilter('ALL'); setScopeFilter('ALL'); setLimit(100);
  }
  function reset() {
    invalidate('All files cleared. No verification has run.');
    setFiles(emptyFiles()); setChain(false); setPrior(''); setEd25519(false);
    for (const input of Object.values(fileInputs.current)) if (input) input.value = '';
  }
  function failure(message: string) {
    invalidate('Verification did not complete. No verdict.');
    setError(message);
  }
  async function verify() {
    invalidate('Reading selected files…');
    const token = execution.current.serial;
    setBusy(true);
    try {
      if (!files.events) throw Error('Select a VCP event JSONL file.');
      for (const { key } of fileFields) if (files[key] && files[key].size > OFFLINE_LIMITS[key]) throw Error(key + ' file exceeds the size limit.');
      const [eventsBytes, anchorBytes, trustBytes] = await Promise.all([
        files.events.arrayBuffer(), files.anchor?.arrayBuffer() ?? null, files.trust?.arrayBuffer() ?? null,
      ]);
      if (execution.current.serial !== token) return;
      const worker = new OfflineWorker();
      execution.current.worker = worker;
      execution.current.timer = setTimeout(() => {
        if (execution.current.serial === token) failure('Verification timed out. Reduce the supplied batch.');
      }, OFFLINE_LIMITS.timeoutMs);
      setStatus('Verifying locally in a worker…');
      worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
        if (execution.current.serial !== token) return;
        if (!data.ok) { failure(data.kind + ': ' + data.message); return; }
        stop(); setBusy(false); setStatus('Verification completed. Review the individual checks and limitations.');
        setResult({ report: data.result, serialized: data.reportText });
      };
      worker.onerror = event => { if (execution.current.serial === token) failure(event.message || 'Local verification worker unavailable.'); };
      worker.onmessageerror = () => { if (execution.current.serial === token) failure('Unable to read the local worker report.'); };
      const request: WorkerRequest = { eventsBytes, anchorBytes, trustBytes, checkChain: chain, priorHash: prior, requireEd25519: ed25519 };
      worker.postMessage(request, [eventsBytes, ...(anchorBytes ? [anchorBytes] : []), ...(trustBytes ? [trustBytes] : [])]);
    } catch (e) {
      if (execution.current.serial === token) failure(e instanceof Error ? e.message : String(e));
    }
  }
  function download() {
    if (!result) return;
    const href = URL.createObjectURL(new Blob([result.serialized], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = href; a.download = 'vcp-offline-report.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  const report = result?.report;
  const filtered = report?.checks.filter(c => (statusFilter === 'ALL' || c.status === statusFilter) && (scopeFilter === 'ALL' || c.scope === scopeFilter || c.group === scopeFilter)) ?? [];

  return <div className="min-w-0 space-y-6">
    <section aria-labelledby="offline-title" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm text-verify-200"><ShieldCheck aria-hidden="true" className="h-5 w-5" /> Local verification · VCP v1.2</div>
      <h1 id="offline-title" className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Offline Verifier</h1>
      <p className="max-w-3xl text-vcp-200">Verify your own JSONL records, AnchorRecord and separately trusted public keys using the TypeScript SDK. No account or verification API is required.</p>
    </section>
    <section aria-labelledby="evidence-title" className="glass-card space-y-5 p-4 sm:p-6">
      <h2 id="evidence-title" className="text-xl font-semibold text-white">Evidence and trust</h2>
      <div className="grid gap-3 xl:grid-cols-3">
        {fileFields.map(({ key, title, subtitle, accept, Icon }) => <div key={key} className="min-w-0 rounded-lg border border-vcp-500/40 bg-vcp-950/60 p-4">
          <Icon aria-hidden="true" className="mb-3 h-5 w-5 text-vcp-200" />
          <label htmlFor={'offline-' + key} className="block font-semibold text-white">{title}</label>
          <p id={'offline-' + key + '-description'} className="mb-3 mt-1 text-sm text-vcp-200">{subtitle}</p>
          <input id={'offline-' + key} ref={node => { if (node) fileInputs.current[key] = node; }}
            aria-describedby={'offline-' + key + '-description'} type="file" accept={accept}
            className="block w-full min-w-0 rounded text-sm text-white file:mr-2 file:rounded file:border-0 file:bg-vcp-700 file:px-2 file:py-2 file:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-vcp-200"
            onChange={e => { invalidate(); const file = e.target.files?.[0] ?? null; setFiles(old => ({ ...old, [key]: file })); }} />
          {files[key] && <p className="mt-2 break-all text-xs text-vcp-200">{files[key].name} · {files[key].size.toLocaleString('en-US')} bytes</p>}
        </div>)}
      </div>
      <details className="rounded-lg border border-vcp-500/30 bg-vcp-950/40 p-3">
        <summary className="cursor-pointer font-medium text-white">Trust file format</summary>
        <p className="my-2 text-sm text-vcp-200">Use public keys only, independently obtained: 32-byte Ed25519 keys in hex or canonical base64. Set the anchor key to null if unavailable. Actor keys are never automatically accepted as anchor keys.</p>
        <pre className="whitespace-pre-wrap break-all rounded bg-vcp-950 p-3 text-xs text-vcp-100">{'{\n  "actor_public_keys": { "your-actor-id": "64 hex digits or base64" },\n  "anchor_public_key": null\n}'}</pre>
      </details>
      <fieldset className="space-y-3 border-t border-vcp-500/30 pt-4">
        <legend className="pr-2 text-sm font-semibold text-white">Caller verification policy</legend>
        <label className="flex items-start gap-2 text-sm text-vcp-100"><input type="checkbox" checked={chain} onChange={e => { invalidate(); setChain(e.target.checked); if (!e.target.checked) setPrior(''); }} className="mt-1" />Also verify one chain (one ActorID / ChainID in supplied order)</label>
        {chain && <div><label htmlFor="offline-prior" className="mb-1 block text-sm text-vcp-100">Prior event hash (optional, for chain continuation)</label><input id="offline-prior" className="input-field font-mono text-sm" value={prior} onChange={e => { invalidate(); setPrior(e.target.value); }} placeholder="64-digit hex digest" /></div>}
        <label className="flex items-start gap-2 text-sm text-vcp-100"><input type="checkbox" checked={ed25519} onChange={e => { invalidate(); setEd25519(e.target.checked); }} className="mt-1" />Require ED25519 as caller policy (other algorithms become INVALID)</label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary disabled:cursor-wait disabled:opacity-50" disabled={busy} onClick={() => void verify()}>Verify locally</button>
        <button type="button" className="btn-secondary" onClick={reset}>Clear files</button>
        {busy && <button type="button" className="btn-secondary" onClick={() => invalidate('Verification cancelled. No verdict.')}>Cancel verification</button>}
      </div>
      <p role="status" data-testid="offline-status" className="text-sm text-vcp-100">{status}</p>
      {error && <p role="alert" className="break-words rounded border border-reject-400/50 bg-reject-900/40 p-3 text-reject-100">{error}</p>}
    </section>
    {report && <section aria-label="Verification report" data-testid="offline-results" className="min-w-0 space-y-5">
      <div className="glass-card space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold text-white">Verification report</h2><span className="text-sm text-vcp-100">{report.inputs.events} event(s)</span></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-vcp-500/40 bg-vcp-950/60 p-4" data-testid="offline-local"><h3 className="mb-2 font-semibold">Local checks</h3><Verdict status={report.localStatus}/><p className="mt-2 text-sm text-vcp-200">Covered checks excluding the external anchor check.</p></div>
          <div className="min-w-0 rounded-lg border border-vcp-500/40 bg-vcp-950/60 p-4" data-testid="offline-overall"><h3 className="mb-2 font-semibold">Full evidence</h3><Verdict status={report.overallStatus}/><p className="mt-2 text-sm text-vcp-200">SDK batch result plus requested chain verification.</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-vcp-100">
          <div data-testid="offline-batch">Batch <Verdict status={report.batchStatus}/></div>
          <div data-testid="offline-chain">Chain <Verdict status={report.chainStatus}/></div>
          <div data-testid="offline-external">External anchor <Verdict status={report.externalStatus}/></div>
        </div>
        <p className="break-words text-sm text-vcp-100">Trusted ActorIDs: {report.inputs.trustedActorIds.join(', ') || 'none'} · {report.inputs.explicitAnchorKey ? 'Explicit anchor key' : 'No anchor key'}</p>
        <p className="text-sm text-vcp-200">INVALID outranks INDETERMINATE, which outranks VALID. NOT CHECKED is a UI label; it is not a fourth SDK verdict.</p>
        <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={download}><Download aria-hidden="true" className="h-4 w-4" />Export report JSON</button>
        <p className="text-xs text-vcp-200">Export contains input fingerprints, checks and diagnostics, possibly sensitive; raw evidence and key bytes are omitted.</p>
      </div>
      <div className="glass-card min-w-0 space-y-4 p-4 sm:p-6">
        <h2 className="text-xl font-semibold">Individual checks</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-sm text-vcp-100" htmlFor="offline-status-filter">Status</label><select id="offline-status-filter" className="rounded border border-vcp-500 bg-vcp-950 px-2 py-1 text-white" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setLimit(100); }}>{statusFilters.map(s => <option key={s}>{s}</option>)}</select>
          <label className="text-sm text-vcp-100" htmlFor="offline-scope-filter">Scope</label><select id="offline-scope-filter" className="rounded border border-vcp-500 bg-vcp-950 px-2 py-1 text-white" value={scopeFilter} onChange={e => { setScopeFilter(e.target.value); setLimit(100); }}>{scopeFilters.map(s => <option key={s}>{s}</option>)}</select>
        </div>
        <p role="status" className="text-sm text-vcp-200">{filtered.length} of {report.checks.length} checks; showing {Math.min(limit, filtered.length)}.</p>
        <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Individual check results">
          <table className="min-w-[640px] w-full table-fixed text-left text-sm">
            <thead><tr className="border-b border-vcp-500/40 text-vcp-100"><th scope="col" className="w-[24%] p-2">Check</th><th scope="col" className="w-[26%] p-2">Status</th><th scope="col" className="w-[20%] p-2">Subject</th><th scope="col" className="w-[30%] p-2">Reason / detail</th></tr></thead>
            <tbody>{filtered.slice(0, limit).map((c, i) => <tr key={i} className="border-b border-vcp-500/20 align-top"><td className="break-all p-2">{c.group} / {c.name}</td><td className="p-2"><Verdict status={c.status}/></td><td className="break-all p-2 font-mono text-xs">{c.subject ?? '—'}</td><td className="break-words p-2 text-vcp-100">{[c.reason, c.detail].filter(Boolean).join(' · ') || '—'}</td></tr>)}</tbody>
          </table>
        </div>
        {filtered.length > limit && <button className="btn-secondary" type="button" onClick={() => setLimit(n => n + 100)}>Show 100 more checks</button>}
      </div>
      <div className="glass-card min-w-0 space-y-3 p-4 sm:p-6"><h2 className="text-xl font-semibold">Input inspection</h2>
        <p className="text-sm text-vcp-100">TimestampInt values (first eight, exact integer digits)</p>
        <pre data-testid="offline-timestamps" className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-vcp-950 p-3 text-xs text-vcp-100">{report.preview.timestamps.filter(t => t !== null).join('\n') || 'No TimestampInt values available'}</pre>
        <details><summary className="cursor-pointer font-semibold">Raw JSONL preview (first 4,000 characters)</summary><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-vcp-950 p-3 text-xs">{report.preview.events}</pre></details>
        <details><summary className="cursor-pointer font-semibold">Raw AnchorRecord preview (first 4,000 characters)</summary><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded bg-vcp-950 p-3 text-xs">{report.preview.anchor ?? 'No anchor file selected.'}</pre></details>
        <details><summary className="cursor-pointer font-semibold">SHA-256 of imported file bytes</summary><pre className="mt-2 whitespace-pre-wrap break-all rounded bg-vcp-950 p-3 text-xs">{'Events: ' + report.inputs.eventsSha256 + '\nAnchor: ' + (report.inputs.anchorSha256 ?? 'not supplied') + '\nTrust: ' + (report.inputs.trustSha256 ?? 'not supplied')}</pre></details>
      </div>
      <div className="glass-card space-y-3 p-4 sm:p-6"><h2 className="text-xl font-semibold">Scope and SDK notes</h2><ul className="list-disc space-y-2 pl-5 text-sm text-vcp-100">{[...report.limits, ...report.notes].map((note, i) => <li key={i} className="break-words">{note}</li>)}</ul></div>
    </section>}
    <section aria-labelledby="offline-scope" className="glass-card space-y-2 p-4 sm:p-6">
      <h2 id="offline-scope" className="font-semibold text-white">Verification boundary</h2>
      <p className="text-sm text-vcp-100">Records remain in browser memory; verification does not contact an API. No external anchor proof is authenticated by this verifier. A successful local check does not establish key ownership, completeness, VCP/VAP conformance or certification.</p>
      <p className="break-all text-xs text-vcp-200">First-party development SDK 0.1.0 · {SDK_COMMIT}</p>
      <p className="text-sm text-vcp-100">Explore the retained <Link to="/dashboard" className="text-vcp-100 underline">legacy dashboard</Link> or <Link to="/evidence-demo" className="text-vcp-100 underline">synthetic Evidence Demo</Link> separately.</p>
    </section>
  </div>;
}
