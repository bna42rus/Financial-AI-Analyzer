# S-C public-development scenarios through the isolated Recognition candidate

The driver reads only the pinned open `credit-ledger-{accounting-modes,open-dialogues,variants}.json` fixtures, keeps their exact case IDs, order, utterances, values and check operators, and never opens independent 10B or the original 10A classifier. This is diagnostic evidence for the existing dedicated S-C capability, not a deployment switch or substitute for formal acceptance.

From `apps/api` on the **clean exact Git SHA**, run with a fresh private PostgreSQL 18 (loopback only, no socket, a process-owned `/tmp/cn-pg.*` or `/tmp/cn-pg-ci.*` root, no existing application roles or DBs):

```sh
node --import tsx test/run-recognition-synthetic-credit-cohort.ts "$(git rev-parse HEAD)" accounting-modes
```

Allowable complete cohorts: `accounting-modes` (4 scenarios / 6 turns / 54 original checks), `open-dialogues` (1 / 5 / 26), or `variants` (10 / 30 / 184). Separate runs need separate disposable databases. A clean run exits **2** with its measured report because it never grants release admission; **1** means the harness could not establish its boundary. Reports contain case/check IDs, status/counts and digests, not user texts, cookies, physical source IDs, tool prompts or expected values.

Two independent synthetic owners receive equal signed amounts but distinct account, transaction and observation identities. The driver mints the isolated no-model candidate for only one owner, signs in both via ordinary HTTP, refuses the second owner's attempt on every scenario, and opens an independent chat for each scenario. It independently opens the current signed C10 head with the exact request binding, compares HTTP result and original utterance, verifies the source dependency set belongs to that owner (and tests original selected labels where provided), confirms no statement dependency or commercial row, and checks committed protected tables across the run. There is no injected model, fake coverage, control operation, readiness toggle or ad-hoc response normalization.

`SIGNED_LOCAL_RESULT`, `SIGNED_LOCAL_UNAVAILABLE`, `SIGNED_PLANLESS`, `HTTP_WITHOUT_FRESH_SIGNED_HEAD`, `HTTP_REFUSED` and `NOT_RUN_PREDECESSOR` are distinct observations. Assertions are evaluated only for actual well-formed response envelopes, even if they fail. A refused, held, or blank envelope cannot accrue an `absent` success. An unverified predecessor holds the rest of that scenario rather than fabricating context; relative bank continuations additionally require the exact previous signed head. Reported legacy status and actual native status are separate; an observed partial sum is not renamed a completed legacy or fully reconciled value. In particular, if the original boundary expects a certified zero while the source only establishes observed rows, the original predicates fail and the runtime may correctly return unavailable. Original contributor selections are counted separately as matched, mismatched, or not evaluated, never inferred from numerical coincidence or from an unsigned response. No public assertions or expected strings are changed to hide any difference.

## Real browser presentation witness

With the same disposable PostgreSQL guard and a vetted **already installed** Chromium executable, from `apps/api` on the clean exact checkout:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/absolute/local/chromium \
node --import tsx test/run-recognition-synthetic-credit-browser-diagnostic.ts "$(git rev-parse HEAD)" desktop
```

The `mobile` option is Chromium touch/viewport emulation, not real Safari. Vite serves the existing React application; its temporary cache is outside the checkout. Two authorized synthetic sessions use real socket HTTP, without fulfilling or rewriting responses. The browser sends the three unchanged `loan-modes-conversational` turns, including both bank follow-ups, and the original `loan-modes-boundary` question in a separate chat. It checks the current owned signed receipt, exact source dependencies, partial coverage wording beside the known amounts, absence of an invented boundary zero, and exact no-store reload of the latest verified reply after each turn. The original boundary's request for a certified zero remains a reported oracle mismatch. It also checks no legacy query/drill-down/proposal route, no exposed action or chart on these read-only replies, and no commercial write or foreign-owner access. With real UI synchronization observed, neutral filter preparation is the sole business-snapshot exemption; no nonneutral browser change can pass the witness. This is a bounded browser-through diagnostic only, never formal T8/10A or independent 10B.

The extended witness also sends the unchanged `loan-modes-structural` one-day comparison in its own newly created chat. It checks the signed exact day bounds and both contributing sources; the existing interface shows a partial scalar comparison, not a verified amortization chart. On each fresh reload of a later bank-follow-up head, the witness separately verifies that earlier signed partial replies are marked unavailable in saved history, with no stale amounts or controls resurrected in the browser. The saved-history checks are projection guards, not new authored financial predicates. No additional public case or oracle has been authored for them. The diagnostic only loads one Playwright runtime even when locked API and web installations resolve to different paths.
