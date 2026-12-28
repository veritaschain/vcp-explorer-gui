# VCP Offline Verifier — local v1.2 integration candidate

The default route `/` is a React GUI for user-provided VCP v1.2 evidence. The
legacy dashboard moved to `/dashboard` (including back links); the fixed
synthetic API-driven demo is unchanged at `/evidence-demo`. Search, chain,
events, proofs, certificates, demo entities and status routes are retained.
The new page does not load mock records or use the API even with
`VITE_USE_MOCK=false`. The whole initial app is bundled; after loading its
static assets, verification works with the browser disconnected. There is no
service worker: a completely uncached remote site cannot be opened without
connectivity. Use the locally served build for a cold offline start.

## Local startup

For the prebuilt **default** `dist/` package, Node is sufficient:

```sh
node tools/serve-offline.mjs
# open http://127.0.0.1:4173/
```

The loopback server allows only the local assets and navigation; its CSP
forbids all API connections. It is for the offline/default mock build, not the
connected legacy API demo. For development or the connected demo follow the
existing README and EVIDENCE_DEMO_INTEGRATION instructions.
For a reproducible build with the pinned lock:

```sh
npm ci
npm run lint
npm test
npm run build
node tools/serve-offline.mjs
```

## File inputs and trust model

- Original VCP JSON Lines, UTF-8 (one event per nonempty line); 2 MiB and 2,000 records maximum.
- AnchorRecord JSON (optional, 128 KiB); omission returns the SDK's missing-anchor result.
- Caller-selected trust policy JSON (optional, 64 KiB, at most 100 actors):

```json
{
  "actor_public_keys": {"actual-ActorID":"<32-byte public key in 64 hex digits or canonical base64>"},
  "anchor_public_key": null
}
```

Specify an independently trusted root-signing public key, or null. The actor
map and anchor key are separate; no automatic key extraction, fallback to a
map entry, or private key input. A syntactically valid public key is not
evidence of its ownership, authorization or current validity.

Trust syntax, invalid UTF-8, duplicate JSON keys, unsafe integer-valued
decimal/exponent numbers, size limits and other input-boundary errors produce
**no report**. Syntactically parsed malformed evidence is passed to the SDK
where appropriate and can produce INVALID. The SDK preserves exact integer
literals (e.g. TimestampInt 1793145600123456789). It does not implement general
arbitrary precision decimals. Do not use JSON.parse/Number/Date before
recomputing hashes. See vendored INTERPRETATIONS.md I-4.

Optional chain verification requires exactly one ActorID/ChainID in supplied
order; no implicit sort. Prior hash is explicitly supplied when continuing a
chain. Optional Ed25519 policy requires the algorithm, rather than considering
an unsupported one indeterminate.

## Report and limits

The existing SDK verifies event hashes, signatures, Merkle batch root,
AnchorRecord bindings and (if requested) chain links. Its raw checks and
notes are preserved. Local status combines checks except external_anchor;
full status combines SDK batch and requested chain. INVALID > INDETERMINATE >
VALID. Missing key is not a pass. No externalAnchorVerifier callback is
supplied: even a present proof string cannot authenticate an external anchor.
The root signature covers the Merkle root, not all AnchorRecord metadata.
No separate inclusion proof import, COSE/SCITT envelope, full schema or key
revocation verification. No claim about complete logs, reality of actions,
external anchoring, VCP/VAP compliance, certification or production readiness.
NOT CHECKED is a UI label for omitted checks, not a fourth SDK status.

Files and results are memory-only, worker is killed upon cancellation, input
or policy changes or route unmount. Worker timeout 120s; table shows checks in
pages of 100 to bound rendering. Raw previews are the first 4,000 characters,
exact TimestampInt previews retain integer digits. Export serializes the SDK
report with SHA-256 file fingerprints and SDK commit; raw records and key bytes
are omitted, but IDs/check details may be sensitive. No network transmission,
tracking, external font load or persistent caching is added by the verifier.

## Provenance and regression

The earlier GUI base is main `0db4cac4192b4d847ba083f6d4f2afa298927bd8`.
The unchanged vendor SDK is main `adc72f0eadd3fb30e462b7d4ed51ec225e178c81`
(not npm-published), see vendor/vcp-sdk/README.md. Runtime dependencies pinned
to the SDK's specified versions. Fixtures are first-party synthetic demo inputs
whose public test key is not trustworthy for real records.

`npm test` includes the offline adapter and Git blob source identity checks.
`tools/tests/check-offline-verifier.cjs` tests the production bundle through
actual file inputs, with the supplied production CSP and browser offline after
initial page load. The suite covers invalid-over-indeterminate, exact integers,
report export, stale result cancellation, input errors, explicit chain status,
mobile containment, and retained navigation. The new CI workflow runs Chromium,
Firefox and WebKit; Chromium additionally exercises API-mode and static
hash-router subpath builds. Existing navigation, accessibility, crypto, query,
chain, certificate/print and real SDK/API integration checks remain in place.
