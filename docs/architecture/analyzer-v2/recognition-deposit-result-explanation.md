# Signed, read-only explanation of a fixed deposit result

The local HTTP test writer implements the Registry/11 explanation family for
an exact fixed-rate native deposit result. It recognizes an affirmative
request to explain the result plainly or explain the formula. When the result
and the requested view are proved, the server explains them without a model.
A calculation edit, new condition, request for other data, or causal question
such as “why did my expenses rise?” is not this view.

- The request must bind to the current signed standalone deposit publication
  in this owner, chat, epoch and generation. It may also follow one current
  recorded explanation of that exact deposit. Reopening checks original
  source and the pinned calculation again; it does not search older results
  or reauthorize a previous owner, snapshot or scope.
- The explanation reads the already signed typed calculation, not headline
  text. The formula uses equal months, annual rate divided by 12, per-month
  rounding to kopecks, and contribution after interest. It distinguishes
  capitalization from separately paid interest and labels the result as a
  hypothetical scenario. Fees, taxes, bank-specific calendars, variable
  rates, and real account facts are not inferred.
- The existing internal saved-view receipt stores only the requested view,
  source frame, signed parent locator and parent plan digest. The new
  publication creates no Plan, calculator invocation, copied monetary
  result, resolvable financial Ref, model call, reservation or financial
  effect. Authorized responses and transcripts reconstruct the display from
  the still-current parent; missing or revoked evidence prevents disclosure.
- This is an isolated writer behind an explicit test capability. The
  ordinary application and default deterministic runtime do not enable it.
  Public Semantic/9, Plan/10 and Registry/11 bytes are unchanged.

The four frozen `deposit-explain-immutable-*` openings do not establish
monthly capitalization. Those openings and their original full dialogues
remain held, not fixed by assuming a bank term. A diagnostic separately
establishes signed native parents with explicit monthly cadence, then uses
the eight untouched original explanation questions and assertions through
HTTP/PostgreSQL. This does not claim public 10A acceptance, independent 10B,
or coverage of explanations for other financial families.

## Local connected-browser witness

With the already installed Chromium and a disposable loopback PostgreSQL 18, run from `apps/api` on the clean exact checkout:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/absolute/path/to/local/chromium \
node --import tsx test/run-recognition-deposit-explanation-browser-diagnostic.ts "$(git rev-parse HEAD)" desktop
```

`mobile` is Chromium viewport/touch emulation, not real Safari. This witness
reads the pinned `deposit-explain-immutable-baseline` public scenario. It sees
the unchanged opening still without a native parent and separately uses an
explicit **authored** monthly-capitalization opening. Its two following view
utterances and 16 original view predicates stay unchanged. The typed task and
transcript answer still carry the same authorized calculation; the read-only
transcript marker suppresses the otherwise duplicated chart and input details
only after the current signed explanation has been reopened. The native
calculation retains its real chart. This report also covers default reader vs
writer, a separately signed-in outsider, a revoked parent, and a causal
question without a fabricated answer. It uses no financial execution for a
view and no external network calls. Exit 2 means diagnostic output with
admission still `BLOCKED`: no formal 10A/T8 or independent 10B.
