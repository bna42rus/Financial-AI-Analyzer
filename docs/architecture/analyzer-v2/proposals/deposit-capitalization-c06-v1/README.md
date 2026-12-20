# C06 deposit capitalization cadence /1 — proposal, not active

**Review target:** the approved registered fixed deposit on `32a0ec04`.
**Status:** proposed only. Nothing here is loaded by the application, the
offline acceptance runner or the currently approved wire. The runnable
example is pure; it is not a trusted validator, C10 implementation or audit.

## User behavior

| Source/answer | /1 outcome |
|---|---|
| Otherwise complete fixed hypothetical deposit, explicitly **with capitalization** but no frequency | Ask «Как часто капитализируются проценты? Если каждый месяц, ответьте “ежемесячно”». One signed pending target, no Plan. |
| «Ежемесячно», «капитализация: ежемесячная», «раз в месяц» on its immediate active question | Prove only the monthly cadence. Preserve all prior terms. |
| «Без капитализации» on a source which explicitly affirmed capitalization | Contradiction, not a missing value. Ask for a complete independent restatement; never change the prior term as a side effect of clarification. |
| Original silently omits capitalization, has explicit monthly/none already, or names a separate bank product | Not this /1 target. Existing complete native request still calculates normally. A no-assertion target that permits monthly **or** none requires separate approval. |
| «Ежедневно», «ежеквартально», future start or any change schedule | No fixed-deposit Plan or conversion to monthly. Daily contracts have their own registered required dates, rates and schedules; never select one from a short reply here. |
| «Да», «первый», «со следующего месяца ежемесячно», text proposing a new annual rate, amount, term or multiple answers | No consumption, no new calculation. An explicit edit or complete independent restatement belongs to another operation. |
| «Объясни этот расчёт» before a signed calculation exists | No calculation to explain. Do not select cadence from the explanation request. |

The already working one-shot guide has **no pending authority**: it asks
for a full restatement, accepting neither a bare monthly reply nor a
bare none reply. Enabling this proposal would authorize a *short answer*
only in the first two rows. The minimal owner decision is to approve
this monthly-only target, its exclusive 15-minute pending TTL and explicit
separation from corrections, before any isolated C06/C10 implementation.
No approval for ordinary deployment, a new bank algorithm, omission-default
policy, audit, or changing the frozen test is implied.

## Closed source and target

1. **C04 at admission.** Reuse the current whole-source authorized
   `deposit_projection` proof. In /1, start in a fresh chat with no
   active checkpoint and no other pending operation. Require exactly one
   hypothetical product and the positively stated occurrence confirming
   **presence** without frequency. Prove the RUB principal, annual rate
   (explicit annual unit, even at zero), and integral normalized month
   duration, plus the optional independently declared monthly contribution.
   No account/history operands, future changes, stated frequency, unowned
   spans, condition changes, quoted text, mixed partitions or model.
2. **Target address.** Close the internal
   `cashneuro-recognition-deposit-capitalization-gap/1` draft to the keys
   checked by `matchesDraft`. The destination is registered
   `exec:compute:deposit:deposit` / `deposit.capitalization`, with the
   actual slot-schema digest from the approved Registry. The proposed
   resolution domain is explicitly `monthly` only. It is not a new
   public Semantic, Plan, Registry, URL, config or provider field. The
   only native conversion is `monthly → true` **after** C10 accepts
   the resolution. Preserve old boolean `false` on any existing complete
   native scenario; it does not mean “unknown”. Never cast an enum
   string or missing value to a boolean.
3. **Own-field witness.** Save the original source frame, policy/Registry
   digests, exact stable C10 scope, the C04 obligation-set digest and
   original affirmation span. Every
   saved term has its own role, normalized value, source unit,
   normalization policy and role/value/unit spans; keep normalized
   money in kopecks, rate as original codec decimal per annum, months
   in integral model months. Keep exact approved whole/decimal year
   conversion, scale, and monthly-label provenance; never scale again.
   An absent optional contribution remains absent. A newly issued C04
   proof of the original bytes must match the saved term map **and**
   the digest of all C04 obligations, including any scale span and
   source partition. `matchesDraft` checks bounded shape only; it cannot establish
   that spans denote those roles or turn arbitrary JSON into a witness.
4. **Pin question without a cycle.** Calculate the target digest over
   the full closed original payload with existing canonical
   `recognitionDigest`; the original payload does not contain its own
   future checkpoint. C10 signs the planless question and its target
   digest, and the later claim pins that signed pending checkpoint
   (head/MAC) plus target digest. Store the target only in the current
   owner-private signed publication path. Never expose raw draft fields,
   digests, lease controls, or source spans to the model/client/transcript.
   The original request keeps its source under existing retention, no
   duplicate plaintext excerpt inside the target.
5. **Compatibility.** Keep deposit scalar `/1` (rate/term), savings
   horizon, loan rate cadence, existing deposit edits and all
   current readers unchanged. No shape/enum/version coercion from those
   receipts or from the current one-shot guide into this target. An old
   client or unknown protocol continues to fail closed. No Plan or
   Reference can contain “missing capitalization frequency”.

## Short answer and C10 transaction

The new response must independently prove a whole, positive cadence
literal from its *own* source frame. Match an issued role-bearing
«Капитализация: …» or the bounded unambiguous cadence constructions in
`examples.json`; reject negation, multiple options, quote/entity hits,
additions, timing schedules, directives and substitutions. The pure
sample classifies words, while production must use current issued C04
evidence under the approved vocabulary. A different valid reply is
not the same request on replay.

- **Open/claim:** authenticate the current session, owner, chat, epoch,
  generation, member access, data and erasure revisions, global revision
  and exact unfiltered digest, timezone, cycle anchor/start,
  approved Registry/Semantic/Plan/prompt/byte policy, and null model
  certificate. Read the actual current active question, validated MAC,
  signed target and original recorded basis. Reissue original and reply
  source within the owner-scoped transaction; do not read older questions.
  Using the existing locks and current lease protocol, atomically claim
  exactly one target for a distinct reply ID, original request basis and
  authenticated receipt. The competing request observes an active claim
  or a consumed transition. No charge, calculation or financial effect
  before claim. A dead worker without a verified completed receipt may
  yield its lease only when known idle/rolled back; do not reuse an
  unknown commit or cost state.
- **Expiry:** set `expiresAtUs = issuedAtUs + 900000000` from PostgreSQL's
  exact UTC clock; do not round to JS milliseconds or use client time.
  Permit claim only while `issuedAtUs ≤ nowUs < expiresAtUs`.
  Repeat that fence at the final guarded write as well as current lease
  expiry, scope, session, predicate and exact expected target digest.
  Lost scope, erasure, rollover or exact equality at the deadline
  blocks. A stale unpaid inactive question may be retired without
  deleting another claim or accepting its answer. Unsupported/ambiguous
  replies cannot extend the window or change the target.
- **One result/consume:** inside the existing correct authorization and
  C10 write boundary, rebuild the frozen registered inputs using only
  those prior owned values and the new confirmed monthly boolean; C09
  emits exactly its existing native Plan/result, one execution, no model,
  no effects. C10 checks native outputs and commits the exact reply/result
  and consumes that question atomically. Use a typed resolution receipt
  with `version`, `targetDigest`, signed pending locator,
  reply frame, signed child locator, `resolvedAtUs` captured at the
  guarded write, and `cadence:'monthly'`. No payload copies as separate
  history authority, no new financial Ref, and no separate unguarded write.
  A concurrent loser or rolled-back calculation must not publish.
- **Retry/replay:** read the actual signed receipt if commit
  acknowledgment or transmission is uncertain. Only the exact recorded
  reply ID/source digest/basis with matching resolution, authentic parent,
  still-current child and session/scope can replay; reauthorize the
  original dependency, never execute again. Pending TTL gates **new**
  claims/commit, not an already completed current result. If expired
  before commit, expired/replaced pending cannot be reopened. If parent
  erased, child no longer current, or scope revoked, no historical numeric
  reconstruction or shortcut through ordinary replay is allowed.
- **Explanation interoperability:** the existing native deposit
  explanation accepts an exact signed standalone parent, not an arbitrary
  marked C06 result. Before asserting the proposed full continuation,
  add a narrow reader for the **completed** /1 result that revalidates
  both latest output and its signed C06 lineage with current authorization.
  Keep the approved deposit display contracts and exact numbers, do not
  strip unknown marker fields to make the generic reader accept it.

## Evidence and untouched corpus

Run from the repository root:

```sh
node --test docs/architecture/analyzer-v2/proposals/deposit-capitalization-c06-v1/proposal.test.mjs
```

The example manifest, reply matrix and bounded state model check shape,
role/unit conflicts, expiry equality, competing claims, revoked/wrong scope,
exact current replay and exact equal-month kopeck parity. They do not prove
a real auth signer, C10 transaction, reissued C04 source or actual HTTP.

The four `deposit-explain-immutable-*` dialogues still arrive with their
original three turns and unchanged archive digest/oracles. Their two
original explanation questions are **not** cadence answers. The parity
example inserts a *separate synthetic* «Ежемесячно» before the original
explanations and compares the totals against all original interest/ending/
term field predicates, without counting an original case as accepted.
After approval, verify that new sequence independently as authenticated
synthetic HTTP/PG (including concurrent CAS, expiry, revoked access, lost
ACK recovery and no paid calls), then the current signed explanation view.
Formal acceptance of revised sequencing is a separate approved corpus;
do not regrade or edit existing 10A and do not open 10B.
