// Capture dependency evidence without changing the lockfile or applying audit fix.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const output = process.argv[2];
if (!output || fs.existsSync(output)) throw new Error('Use a new output directory');
fs.mkdirSync(output, { recursive: true });
const git = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
const sourceCommit = (git.stdout || '').trim();
if (git.status !== 0 || !/^[0-9a-f]{40}$/.test(sourceCommit)) throw new Error('Cannot identify checkout commit');
if (process.env.AUDIT_SOURCE_COMMIT && sourceCommit !== process.env.AUDIT_SOURCE_COMMIT)
  throw new Error('Checkout does not match selected audit source');
const lockBytes = fs.readFileSync('package-lock.json');
const lock = JSON.parse(lockBytes);
const versions = Object.fromEntries(
  ['typescript', '@types/node', 'eslint', '@eslint/js', '@typescript-eslint/parser', '@typescript-eslint/eslint-plugin',
   'express-rate-limit', 'globals', 'react', 'vite', 'lucide-react', '@noble/curves', '@noble/hashes'].flatMap(name => {
    const entry = lock.packages['node_modules/' + name];
    return entry ? [[name, entry.version]] : [];
  }));
const paths = Object.entries(lock.packages).filter(([name]) => name.endsWith('/picomatch'))
  .map(([name, entry]) => ({ path: name, version: entry.version, dev: entry.dev === true }));
function capture(name, args) {
  const r = spawnSync('npm', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 120000 });
  fs.writeFileSync(path.join(output, name + '.stdout'), r.stdout || '');
  fs.writeFileSync(path.join(output, name + '.stderr'), r.stderr || '');
  if (r.error || r.signal || r.status === null) throw new Error(name + ': execution failure');
  return r;
}
function audit(name, args) {
  const r = capture(name, args);
  const value = JSON.parse(r.stdout);
  const counts = value.metadata?.vulnerabilities;
  if (![0, 1].includes(r.status) || value.error || !counts ||
      !Number.isSafeInteger(counts.total) || counts.total < 0 ||
      !value.vulnerabilities || typeof value.vulnerabilities !== 'object' ||
      (r.status === 0 && counts.total !== 0) || (r.status === 1 && counts.total === 0)) {
    throw new Error(name + ': missing or inconsistent audit response');
  }
  const advisories = [...new Set(Object.values(value.vulnerabilities)
    .flatMap(v => (v.via || []).filter(a => typeof a === 'object').map(a => a.url || String(a.source))))].sort();
  return { exit: r.status, counts, advisories };
}
const full = audit('full-audit', ['audit', '--json']);
const production = audit('production-audit', ['audit', '--omit=dev', '--json']);
const registry = {};
for (const name of ['picomatch', '@typescript-eslint/parser', '@typescript-eslint/eslint-plugin', '@types/node']) {
  const r = capture('registry-' + name.replace(/[^a-z0-9-]/gi, '_'),
    ['view', name + '@latest', 'version', 'peerDependencies', '--json']);
  if (r.status !== 0) throw new Error('Registry lookup failed: ' + name);
  registry[name] = JSON.parse(r.stdout);
}
const nodeMajor = Number(process.versions.node.split('.')[0]);
const typeMajor = Number(versions['@types/node']?.split('.')[0]);
const aligned = nodeMajor === 24 && typeMajor === 24 &&
  versions['@typescript-eslint/parser'] === versions['@typescript-eslint/eslint-plugin'] &&
  Number(versions.eslint?.split('.')[0]) === Number(versions['@eslint/js']?.split('.')[0]);
const summary = { checked_at: new Date().toISOString(), node: process.version,
  npm: capture('npm-version', ['--version']).stdout.trim(),
  git_commit: sourceCommit, github_event_commit: process.env.GITHUB_SHA || null,
  lock_sha256: crypto.createHash('sha256').update(lockBytes).digest('hex'),
  locked_versions: versions, picomatch_paths: paths, registry, full, production,
  runtime_and_types_aligned: aligned,
  interpretation: 'Registry/audit snapshot only. Full development findings are not suppressed; a passing capture is not a clean full audit or production security guarantee.' };
fs.writeFileSync(path.join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (!fs.readFileSync('package-lock.json').equals(lockBytes)) throw new Error('Lockfile changed');
if (!aligned || production.counts.total !== 0) process.exitCode = 1;
