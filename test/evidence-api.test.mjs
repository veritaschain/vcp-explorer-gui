import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundled = await build({
  entryPoints: ['src/lib/evidence-api.ts'],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  define: {
    'import.meta.env.VITE_EVIDENCE_API_BASE_URL': JSON.stringify('https://evidence.example.invalid'),
    'import.meta.env.VITE_API_BASE_URL': JSON.stringify(''),
  },
});
const { getEvidenceDemoCases } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].contents).toString('base64'));

test('connection failures retain the original cause without changing the public message', async t => {
  const cause = new TypeError('synthetic transport failure');
  t.mock.method(globalThis, 'fetch', async () => { throw cause; });
  await assert.rejects(getEvidenceDemoCases(), error =>
    error.message === 'Could not connect to the evidence API. No verification result is available.' &&
    error.cause === cause);
});

test('invalid JSON retains the parser error as cause, with the same public diagnostic', async t => {
  const cause = new SyntaxError('synthetic invalid JSON');
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => { throw cause; },
  }));
  await assert.rejects(getEvidenceDemoCases(), error =>
    error.message === 'The evidence API did not return a JSON report. No verification result is available.' &&
    error.cause === cause);
});

test('aborted requests propagate the original failure unchanged', async t => {
  const abort = new AbortController();
  const cause = new DOMException('synthetic abort', 'AbortError');
  abort.abort();
  t.mock.method(globalThis, 'fetch', async () => { throw cause; });
  await assert.rejects(getEvidenceDemoCases(abort.signal), error => error === cause);
});
