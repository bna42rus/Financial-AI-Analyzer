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
FD 3 on the nonsecret operator manifest (regular file, not writable by
group/others); FD 4 on the separate private raw verification material (regular
file, owner-only permissions). Files must be
owned by the effective service user or root. The descriptors are consumed
once and closed. No URL, CLI key, environment key, trusted request headers or
customer IDs are accepted for this purpose. Invalid configuration stops boot
rather than falling back to an older engine. In development the stock origin,
API URL and database must be loopback; the named database must match the
operator manifest and trusted local naming rules.

The original single-source manifest (up to 4 KiB; exactly 32 private bytes
on FD 4) and its existing request binding remain compatible:

- `version`: `cashneuro-application-statement-source/1`
- `database`: exact disposable DB name
- `profile`: `sourceBank, profileId, verifierId, keyId, hash, authority,
  sourceZone, tzdb`. These come from the independent existing verifier;
  `authority` is a recognized declaration authority, `hash` is its profile
  digest, and the tzdb revision must match Node. There is deliberately no
  built-in real-bank profile or secret.

For **multiple independently approved sources**, use version
`cashneuro-application-statement-source/2` (up to 12 KiB), exact `database`
and `profiles` rather than `profile`. Set 2–8 private source slots, each with
the same closed fields as above. Slots must be ordered by ASCII bank ID and
then profile ID; profile IDs, key IDs and actual verification keys are
distinct. Two approved revisions of one bank are possible; they cannot share
a profile identity or key. FD 4 contains exactly one 32-byte key per slot,
in the same order. No HTTP, environment or database row can enroll a slot.

The SQL read joins current owner, generation, account bank, file bank, batch
and the entire approved profile tuple in one bounded statement. The existing
calendar verifier selects the key of that exact profile for that file only;
another bank’s profile/key cannot fill a coverage gap. No SQL privileges or
tables were added. With an unchanged registry, revoking one file withholds
only dependent reports; changing the registry itself deliberately creates a
different C10 namespace (old reports cannot silently inherit a new approval).
None of this establishes independent real-bank coverage or a production key.

Selected requests keep the standard deterministic family bindings and C10
store. For the source-backed expense comparison an independently verified
whole C04 query determines the ordered date windows, C09 constructs their
contributions, and C10 retains signed provenance, not a copied private
display. Ordinary sums, supported native calculators and source-backed
comparison /3 are distinct. A field guessed by text, a different subtype,
or a stale/revoked declaration does not enable /3.

The applied /4 history recipe requires **two consecutive signed reports**
for two complete named calendar months, each with its own unfiltered expense
grouping, account set, contributors and matching declaration. The previous
report is not reconstructed by rereading the user's phrase or by trusting a
historical HTML display. Subtype /5 compares two distinct, explicitly named
categories or two accounts for one complete month. For named accounts each
operand must have its **own** independently reconciled, currently authorized
SQL file window. An uncovered account cannot borrow its neighbor's evidence
even if both accounts belong to the same bank and owner. No caller-supplied
dataset, cached account mapping, unscoped bank total or HTTP profile flag
can certify completeness. The only reused snapshot lives for one comparison
inside one SQL transaction. Missing or revoked evidence denies the pair; a
genuinely empty independently attested account is not the same as a missing
statement. Source families share the standard engine and strict current
publication/replay/withdrawal rules, not a second result or provider.
 There is currently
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
