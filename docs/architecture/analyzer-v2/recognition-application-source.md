# Stock Finance application: operator-backed local execution

The new application option composes the existing Finance server. Clients use
normal BetterAuth, chat creation, period/context, task and state. No detached
listener, fixture task ID, hard-coded question, synthetic provider, client
mode selector or paid API is needed. A private profile grants nothing by
itself: the SQL finance_api role must be non-owning, non-superuser, RLS-limited
and on a checked disposable loopback DB. The caller must be the current,
entitled owner. Each declared window must match independently prepared live
ingestion state, source rows, account and calendar evidence; no new signing or
attestation writer is exposed. Source withdrawal prevents a dependent repeat.

**Operator boundary.** Ordinary main without options still uses its existing
startup. Do not enable this on Staging, Production, Timeweb, a live database or
an unreviewed archive. This local option denies other providers, classification
and payment settings. It is not a switch for the model or permission to deploy.
The prototype local archive has no approved real-bank verifier profile shipped
by this repository. Do not create real verifier material just to satisfy this
configuration.

For an already separately provisioned approved local source, the Finance API
process may be started at its **usual entry point** with exactly the argument
`--recognition-application-source`. Its supervisor must already have opened
FD 3 on the nonsecret operator manifest (regular file, at most 4 KiB, not
writable by group/others), FD 4 on the separate private raw 32-byte receipt
verification material (regular file, owner-only permissions). Files must be
owned by the effective service user or root. The descriptors are consumed
once and closed. No URL, CLI key, environment key, trusted request headers or
customer IDs are accepted for this purpose. Invalid configuration stops boot
rather than falling back to an older engine. In development the stock origin,
API URL and database must be loopback; the named database must match the
operator manifest and trusted local naming rules.

The closed JSON manifest has these fields, all mandatory:

- `version`: `cashneuro-application-statement-source/1`
- `database`: exact disposable DB name
- `profile`: `sourceBank, profileId, verifierId, keyId, hash, authority,
  sourceZone, tzdb`. These come from the independent existing verifier;
  `authority` is a recognized declaration authority, `hash` is its profile
  digest, and the tzdb revision must match Node. There is deliberately no
  built-in real-bank profile or secret.

Selected requests keep the standard deterministic family bindings and C10
store. For the source-backed expense comparison an independently verified
whole C04 query determines the ordered date windows, C09 constructs their
contributions, and C10 retains signed provenance, not a copied private
display. Ordinary sums, supported native calculators and source-backed
comparison /3 are distinct. A field guessed by text, a different /4 or /5
receipt, or a stale/revoked declaration does not enable /3. There is currently
**no general approved one-model route in this composition**. No live provider
quality, actual pricing, complete architecture, 10A/10B or deployment approval
is implied.

Validation entrypoints in apps/api/test are
`recognition-application-startup.test.ts` (operator manifest) and
`recognition-application-main-postgres.test.ts` (actual process boot, default
and invalid-config behavior, current authenticated synthetic account,
calculation and compare/reopen/withdraw). Run only against an ephemeral local
PostgreSQL. Since standard boot source changed, prior source-pinned release
or audit approvals do **not** automatically apply.
