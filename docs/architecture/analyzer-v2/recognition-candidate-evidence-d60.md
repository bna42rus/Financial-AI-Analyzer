# D60: exact candidate evidence, not release admission

**Measured source:** `cce44a73572e04ec67b580ff701f1890205699f2` /
tree `d01308bca4ce63d648e023cf9f17501d2c8744bd`. This is the corrected
candidate: the synthetic populated and empty statements are pinned to their
named fixture accounts rather than to account enumeration order. The expected
amounts and public grader were not changed. Strict TypeScript, five focused
module tests, six real focused TCP/PostgreSQL tests and the 181-test
authenticated HTTP/PostgreSQL regression passed on this exact revision.

## Unchanged public diagnostic

The approved archive SHA-256 was
`e5f68ef0ed1c51155596038478a75ebdefc388e131c2d54a121174f74caa964d`. The
canonical plan changed only its target compared to D52. All 42 eligible open
batches completed, 21:34:24–21:45:36 UTC on December 21, 2026, using the
existing in-process authenticated HTTP harness and an actual disposable TCP
PostgreSQL database, no provider and zero paid calls. The expected diagnostic
exit was 2, stderr was empty and the database stopped. Independent 10B was not
opened, and formal 10A and T8 were not run.

Compared to all 42 revalidated raw [D52 receipts](public-10a-local-replay-d52.md),
on the same 1,469 named case × turn slots and 1,127 jointly observed turns:

- No route gain, loss or state change. Both runs had 253 proved local routes
  (39 safe withholds, not successful calculations), 13 clarification-only,
  12 saved-display-only, 849 observed without a proved route, 341 held by a
  preceding turn and one unclassified HTTP result.
- 278 turns with assertions evaluated on both sides had no pass-to-fail or
  fail-to-pass transition. Each run recorded 3,281 met, 8,275 failed and 7,418
  unevaluated original assertions. This is diagnostic, not acceptance credit.
- The original B121 opening still had `LOCAL_BINDING_UNPROVED`. Private
  D56–D59 test results do not count as ordinary execution or public grading.

Fingerprints (SHA-256):

| Artifact | Digest |
| --- | --- |
| Exact plan file | `a6296c44b8c9057282d27c15543eae1fbe779aa570b456f8cade1363dfe054e3` |
| Exact index | `575410f3a47dd2de0baa7b0b38c52f1a6c81ed51abf37fffad4800fbf9b1229c` |
| Readiness diagnostic | `0b7089040334d90a1aaf3c38ce34cfff5cc99ef6d019dcda37c8386d37562cb7` |
| Exact paired D52 → D60 comparison | `e1b3ac88f3facf205c5e2c4ec7716b5328c1733781af93d26ae7bad37580c228` |
| Detailed transition report | `c642dbe71b4aa398fb571aad7f76a2b1dbffa91e2b3efb17a5601468d5ce6874` |

## Packaging and current limits

Two offline builds agreed on all Finance (31) and Admin (6) asset contents;
each HTML entry linked to real nonempty JavaScript with the intended origin
literal. The Finance archive inventories agreed across 2,510 members and the
checked-in extractor verified the exact candidate and all 31 asset bytes.
The gzip containers differed in metadata. The packer refused a stale build
and a current-labeled build with a blank linked module. Admin remains a
separate build. No hosted artifact, configuration or installed operator pin
was changed.

The stock Finance package launches the existing analyzer; it does not mount
the private D56–D59 handlers. A scoped no-model synthetic pilot requires a
separate approved launch path and evidence for the actual interface, owner
isolation, revocation and disabling before any staged smoke authorization.
Neither a clean package nor a separate test listener authorizes that path.

The exact release preflight returned code 2, `BLOCKED`, with 6/6 contract pins
and 6/6 boot pins. Test-only runtime, full application contract evidence,
real authoritative statement coverage, restore, formal 10A, independent 10B,
actual one-model quality/cost, and owner deployment approval remain separate
gates. The current environment refused the required private Unix socket for
a new pre-erasure restore rehearsal; historical synthetic archive results do
not replace proof of current independent recovery journals. No TCP substitute,
site publication, model dispatch or paid calls were used.
