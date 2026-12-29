# Explorer GUI dependency maintenance

**Review date:** 30 November 2026 (JST). First-party maintenance, not an
independent security assessment or an assertion that a deployed site is updated.

The supported runtime is Node 24.22.1 (or later 24.x patch), npm 11+.
The lockfile, not older badges or prose, identifies the resolved framework
and tooling. Keep Node types on major 24 and review TypeScript and the
ESLint parser/plugin as one toolchain. Current main uses React 19, TypeScript
5.9 and Vite 8, not React 18 or Vite 6.

| Candidate | Review decision |
| --- | --- |
| [#46](https://github.com/veritaschain/vcp-explorer-gui/pull/46) | React Query 5.108.4 and Router 7.18.7 patches; all eight retrieved CI runs succeeded and merged through PR. |
| [#47](https://github.com/veritaschain/vcp-explorer-gui/pull/47) | Hold React type/Vite 8.4.0 update: [Hash Chain inspection regression](https://github.com/veritaschain/vcp-explorer-gui/actions/runs/46328820138) failed because the alternate preview on port 4174 did not become reachable. Root cause is not yet established. Reproduce startup and inspect preview logs, then rerun all browser gates without weakening the checks. |
| [#38](https://github.com/veritaschain/vcp-explorer-gui/pull/38) | Hold TypeScript 7 until both parser/plugin peer ranges support it; [API #43](https://github.com/veritaschain/vcp-explorer-api/issues/43). Do not force peer resolution. |
| [#48](https://github.com/veritaschain/vcp-explorer-gui/pull/48) | Hold Node 26 types while runtime stays on 24; prefer supported 24.x updates. |
| [#49](https://github.com/veritaschain/vcp-explorer-gui/pull/49) | Lucide major upgrade needs separate icon/API, accessibility, bundle and visual review even if automated builds pass. |
| [#33](https://github.com/veritaschain/vcp-explorer-gui/issues/33) | Retain picomatch advisory tracking for both repos; separate unique advisory URLs from propagated package counts and full audit from production-only audit. |

## Repeatable evidence

```sh
npm ci --ignore-scripts --no-audit --no-fund
node tools/dependency-audit.mjs /tmp/vcp-gui-dependency-evidence
```

Use a new output directory on the pinned runtime. The dedicated PR workflow
records full and production-only npm audits, exit codes, lockfile digest,
tool/runtime versions, dependency paths and current registry metadata.
It fails on failed or malformed responses, runtime/type-major or paired
parser/plugin mismatch and nonzero production vulnerability counts. Full
development findings remain visible and require review even if this
capture succeeds. It is not a clean full audit or security guarantee.
Do not force incompatible overrides, run audit fix --force, or suppress
a finding to obtain a green check.

Ordinary dependency updates must pass lint, build, unit/cryptographic
regressions, static-path smoke, container checks, query-state, certificate,
accessibility, Hash Chain and SDK/API/GUI integration gates as applicable.
The GUI remains a first-party demo; successful builds do not establish
external-anchor verification or protocol conformance.

## 30 November first audit observation

[Run 46344787349](https://github.com/veritaschain/vcp-explorer-gui/actions/runs/46344787349) completed the audit snapshot successfully. Full and production-only npm audits both returned zero findings at that moment; registry metadata still returned picomatch 4.0.7, parser/plugin 8.74.0 with TypeScript peer range `>=4.8.4 <6.1.0`, and latest Node types 26.6.11. The previously tracked picomatch advisory is not established as fixed by a zero-count feed response. Keep the tracking issue open until the upstream status is independently reconciled. [Raw artifact 15343797161](https://github.com/veritaschain/vcp-explorer-gui/actions/runs/46344787349/artifacts/15343797161) is retained for 30 days. The original report's `git_commit` recorded GitHub's event SHA `9980a1043b478e79388c0658a4087223ad493862`, not a direct Git HEAD observation; do not relabel or rewrite that historical artifact. The follow-up recorder derives actual HEAD using Git and validates the separately supplied expected checkout, retaining the event SHA as a distinct field.

## Offline verifier integration candidate (28 December 2026)

The vendored SDK source is fixed to adc72f0eadd3fb30e462b7d4ed51ec225e178c81.
The only new runtime packages are @noble/curves 2.4.0 and @noble/hashes 2.4.0,
both exact upstream SDK pins. Review them with SDK updates; the app does not
reimplement cryptography. No audit-fix or unrelated version upgrade is intended.

## 29 December 2026 — development dependency remediation

Against main `af3774a281aeafcdd68d6e684f467805389668a3`, the full npm
audit reproduced three affected dependency packages (five unique advisory
URLs); the production-only audit had no findings. The lockfile was regenerated
with `npm audit fix --package-lock-only --ignore-scripts`, without force,
overrides or direct dependency changes.

| Resolved development package | Before | After | Advisory |
| --- | --- | --- | --- |
| cross-spawn | 7.0.6 | 7.1.2 | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| minimatch | 11.0.9 | 11.0.28 | [GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w) |
| postcss-selector-parser | 6.1.5 | 6.1.6 | [GHSA-67xj-gfww-g738](https://github.com/advisories/GHSA-67xj-gfww-g738) |

The resolver also updated minimatch's two development dependencies
(@isaacs/nonrecursive-glob-match 1.1.0 → 1.1.13 and brace-expansion
5.1.0 → 5.1.6) and removed cssesc 3.0.0, which is no longer required
by postcss-selector-parser 6.1.6. All changed lock entries are dev-only;
the manifest, production dependency entries, SDK source and application
source are unchanged. The unaffected minimatch 3.1.5 entries remain unchanged.

Local Node 24.24.0 / npm 11.21.3: clean npm ci, lint, 85/85 unit tests,
TypeScript and Vite production build passed. Fresh full and production-only
npm audits both returned zero findings (exit 0). The default HTML, CSS and
JS bundles were byte-identical to the preceding integration build.
These are point-in-time first-party observations, not a proof that all
dependencies or deployed systems are vulnerability-free. The existing
ESLint 9 support-status warning remains a separate maintenance concern.

Local offline browser tests passed 14/14 each in Chromium, Firefox,
Chromium API mode and Chromium static hash-subpath mode (56/56 total;
zero HTTP(S) requests, blocked requests or browser errors during the
verification phase). WebKit and Docker/NGINX checks are left to the
repository's unchanged CI workflows.

## ESLint 10 migration candidate (29 December 2026)

Base `a570cba5c2da2a6251b9d10d226fa9ebef4e5782`. Latest compatible registry
versions at review: ESLint 10.17.0, @eslint/js 10.0.1, paired
@typescript-eslint/parser and eslint-plugin 8.79.0. These four tools are
exactly pinned; Node 24 and TypeScript 5.9.3 are unchanged, matching the
declared engine and peer ranges. No force or legacy-peer-deps resolution.
All changed non-root lock entries are dev-only; production entries and
vendored SDK are unchanged. The audit recorder now records ESLint and
@eslint/js and requires their major versions to match.

The new recommended preserve-caught-error rule identified the legacy
Evidence API transport catch. Preserve transport and JSON-parse causes
using ErrorOptions while retaining the existing user-facing messages
and original abort propagation. Include ES2022.Error types (target
remains ES2020). Three synthetic regression tests exercise connection,
parser and abort failures without using the network. No rule suppression.

Reference: [ESLint v10 migration guide](https://eslint.org/docs/latest/use/migrate-to-10.0.0).
