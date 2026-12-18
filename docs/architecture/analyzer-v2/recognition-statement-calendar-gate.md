# Exact statement-calendar authority: deployment gate

**Status: BLOCKED_SOURCE_CALENDAR_PROOF.** Recognition verifies calendar
evidence before producing any exact ledger total, zero, daily mean, or
comparison. No real issuer is registered. Ordinary imports and existing
source-day diagnostics are unchanged; they cannot supply this authority.

The isolated test provider can verify v2 evidence only for explicitly seeded
synthetic statements and their current rows. C10 and authenticated history
recheck the same signed window manifests; pre-calendar exact results remain
unavailable. The test qualification does not deploy a route, certify a live
bank, add an issuer-verification service, or authorize raw document uploads.

## What the actual import knows

- Migrations 0063 and 0064 preserve inclusive declared dates, operation vs
  posted basis, row counts, reconciliation and (for empty files only) a
  resolved local account ID. 0065 adds optional RUB reconciliation totals.
  0069 tracks and purges dependent messages. None records the named calendar
  for the declared interval or its authenticated boundaries.
- The accepted `statement-period/1` and `/2` shapes have exactly five fields
  (version, inclusive start/end, date axis, row count); the on-device
  `declaredStatementPeriod` reader recognizes header labels and dates, not a
  uniquely labelled timezone of that window. `файл с МСК`, operation-date
  column labels, a browser setting, or a finance profile cannot fill the
  missing field.
- The Sber PDF `(мск)` column, Ozon's timestamp wording and explicit numeric
  offsets in tabular cells concern **operation timestamps**, not coverage.
  Other rows remain local date-only. There is no row to inspect for an empty
  file. T-Bank/Ozon/Sber, PDF versus CSV/XLSX, operation versus posted dates,
  old Moscow rule changes and reused parser versions are not interchangeable.
- The content HMAC identifies the locally prepared file inside an authorized
  import. Its client-side key does not attest the issuing bank or the
  meaning of a period. Current reader metadata is local/client-produced;
  the server does not have the raw original or a verified bank signature.
- Row membership checks use only observed rows. At 21:30 UTC on 2026-04-09,
  it is April 9 in Paris, April 10 in Moscow. An empty Moscow April 9
  statement says nothing about the unseen final hour of Paris April 9.
  The historical diagnostics may describe verified *declared source dates*;
  this alone must not authorize exact profile coverage, zero or a usable Ref.

## First supported format: conditions, not a guessed bank opt-in

Require a provenance-reviewed sample and issuer/contract evidence that
uniquely links a named calendar to the whole declared window's exact dated
field, including empty statements and whether it is operation or posted
basis. Verify one actual versioned native layout end-to-end before
registering its profile hash. Headers unrelated to the date field, a
contradictory or duplicated declaration, OCR, rows with unsupported dates,
unpinned TZDB and ambiguous calendar boundaries remain unavailable for
exactness. No old rows are backfilled from bank names, offsets or today's
profile. Numeric-offset-to-IANA equivalence is not implemented. A matching zone name
is not proof that the original issuer used the same historical rules: the
approved source profile must prove its declared boundaries follow the pinned
rules for the exact interval, either by its authenticated schema contract or
by independent authenticated boundary evidence. Do not copy the host version
into the receipt to paper over unknown source rules.

The future privacy-safe issuance path must verify an authenticated bank
window declaration using sufficient signed data, or validate the scoped
declaration via a separately approved trusted source reader. The currently
untrusted prepared import DTO does not qualify as either. If native readers
remain exclusively in an ordinary browser with no source attestation and
no approved verification path, exact profile-zone coverage remains blocked.
Even a verified declared interval does not attest all personal finances.

## Minimal integration once the source proof exists

1. Add an optional versioned calendar receipt to the private ingestion-file
   lineage under existing tenant RLS. Keep current imports compatible with
   absence. Persist only bounded normalized authority, source calendar,
   profile hash, pinned TZDB and a domain-separated MAC; no filenames,
   unredacted header, bank account identifiers or statement bytes.
2. Issue the MAC **after** the trusted pathway verifies both the issuer's
   window **and the same source rows**. The v2 verifier, now connected only to the synthetic test path, checks
   canonical financial serialization with domain
   `cashneuro-statement-declared-calendar/2\0`. It binds exact owner,
   generation, batch, file, account, inclusive dates, operation axis,
   signed UTC boundaries and closure timestamp, normalized row membership
   and count, separate live import state digest, reviewed profile/key and
   pinned source calendar/TZDB. It compares the independently reconstructed
   current rows, including signed minor amounts and both date fields, not a
   browser-provided digest. Derive a separate 32-byte key for this domain.
   Do not sign a raw import envelope or promote the earlier
   calendar-only v1 receipt. Pin the profile, policy, and TZDB to the release.
3. Compute the live state digest under the same authorization/lock from
   the existing durable file identity, relevant source and reconciliation
   metadata and lineage. Clear/invalidate affected receipts on semantic
   file/row/coverage changes and extend the 0069 purge path. Ensure the
   final C10 commit checks exact surviving evidence, not just file IDs.
4. Before claiming exact coverage in the recognition ledger, require both
   independent gates: existing row/balance reconciliation and verified
   declared calendar compatibility with the true request profile and date
   basis. The linked test-only verifier accepts only the same named calendar under
   the same TZDB (canonical IANA alias equality) and operation-date axis. Both
   signed boundaries must round-trip to the corresponding local midnights;
   the window must have closed no later than request as-of. This verifies
   one statement only. It does not confer access, clip the requested window,
   or prove continuous coverage across all selected accounts. Unknown/mismatch
   must not provide exact zero, delta or a Ref; distinguish verified
   observation from completeness. If the operation-date assignment
   itself is ambiguous, don't show even a partial period total.
5. Pre-release: retain source-dated diagnostic contract; prove concrete
   empty/non-empty authenticated parser input → persisted lineage →
   HTTP exactness, cross-zone final-hour gap, DST skipped/duplicated
   boundaries, operation/posted mismatch, historical TZ shifts, torn row
   changes, same-ID replay/source erasure, deprecated layout, and
   no-provider behavior on a disposable DB. Do not enable the release
   based on synthetic MAC fixtures alone.
