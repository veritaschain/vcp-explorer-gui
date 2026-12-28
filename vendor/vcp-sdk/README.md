# Vendored VCP v1.2 TypeScript SDK (first-party development source)

Upstream: https://github.com/veritaschain/vcp-sdk/tree/adc72f0eadd3fb30e462b7d4ed51ec225e178c81

This is the unchanged TypeScript source subset of main at commit
`adc72f0eadd3fb30e462b7d4ed51ec225e178c81`, package metadata 0.1.0, specification v1.2.0.
It is not the historical v0.1.0 tag or a published npm package. The source files
and two test fixtures, LICENSE, NOTICE and INTERPRETATIONS.md are listed with
upstream blob identities in source-manifest.tsv; the GUI test verifies each.
Runtime dependencies @noble/curves and @noble/hashes are fixed to the upstream
SDK's exact 2.4.0 versions in the GUI package lock. License notices are included
in public/licenses. ESLint excludes the upstream files (their exact bytes are
preserved); the TypeScript build, source identity check and actual SDK/browser
regressions cover the vendored implementation.

This is not an independent implementation, conformance finding, or certification.
The supplied demo test key is public and synthetic; never use it as real trust.
For an SDK update, review the interpretation/verification changes, update all
source files and blob identities together with SDK_COMMIT and the dependency
pins, and run the upstream SDK tests plus GUI tests.
