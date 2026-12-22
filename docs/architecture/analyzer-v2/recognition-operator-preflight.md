# Recognition: offline deployment boundary

Run from the clean release checkout, with the exact intended commit and original approved final archive:

```sh
node scripts/check-recognition-release-preflight.mjs --sha <full-Git-SHA> --package /path/to/approved-final.zip
```

This private operator preflight reads local files/Git only. It does not configure a service, write to Git or a database, contact a provider, read credentials, or open any evaluation corpus. The ZIP is only hashed. It compares the worktree and commit, approved archive, active contracts and audited API bootstrap. The JSON reports exact blocker codes without disclosing the supplied path or archive contents. A missing/mismatched archive, dirty checkout or mismatched contract can never be treated as evidence. Current exit code is **2/BLOCKED even when all identity pins match**; proving identity is not deployment approval.

The bootstrap reviewed at `8fd519361770fb7eeafdcb8a27ab0e86aa3c847b` also accepts an explicitly configured, isolated development database and operator archive from inherited file descriptors. This is not a staging, production, or provider capability. A connected frontend, the legacy R11 selector `analyzerNext=all-staging`, a health 200, a green synthetic coverage report, and a generic `prepare-release-candidate.mjs` artifact do not enable it. The generic release script keeps its existing behavior and explicitly reports that Recognition is not attested by that release. Do not select the legacy installer's classification activation as a preflight, because that action can dispatch paid requests. For the distinct, separately approved [synthetic staging trial gates](recognition-synthetic-staging-gates.md), use a verified synthetic-only runtime and accounts; this command does not provide either.

The [older read-only boot pin provenance](recognition-boot-pin-provenance.md) describes a previous review. On the combined local candidate `1739724d31fd92fa9fc2217a290da871b3450d56`, six of six contract files and five of seven bootstrap files match the unchanged `8fd51936` policy. `server.ts` now gives the state reader its authenticated session ID; `analyzer-recognition-application-startup.ts` can read an ordered registry of multiple separately approved statement sources. These two **do not** match the reviewed bytes. Runtime selection therefore remains `RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED`; even the offline operational-draft template is unavailable on that candidate. This is not an approval to update pins.

The regression suite separately runs the real preflight against the seven original boot files from `8fd51936`, kept as inert compressed test data, and against current source. The original source still returns `BLOCKED` with `RECOGNITION_RUNTIME_TEST_ONLY`; altering or removing a reviewed file returns `NOT_AUDITED`. The six contract files, the approved archive identity, and all runtime/owner/independent authorization gates are unchanged.

## What must change before a real release

- A real runtime must be explicitly configured and independently audited; a user parameter, header, legacy selector or copied fixture cannot grant it. Test and real routes must share contracts and verified domain adapters, not separate result logic.
- Statement completeness must be an explicit, authenticated source condition for **every** exact ledger sum, day mean, comparison and reusable monetary result, not only grouped output. Imported declared dates and matching observed operation rows say nothing about an empty window's true time boundary. Reuse the [statement calendar gate](recognition-statement-calendar-gate.md) under the authorized ledger read and again before publication. Bind source/profile calendar, original time axis, statement identity, reconciliation state, and authoritative rules/version. If the operation day is itself ambiguous, return unavailable; otherwise verified observed nonzero totals may remain explicitly partial without issuing exact zero, delta or Ref. Prefer sanctioned source contracts over inferring timezone from a bank name or operation column.
- Synthetic exact-window fixtures may exercise the same logic with explicitly issued, test-only source evidence. Their test provenance must never be accepted in a real import. Do not alter the official public expected values to paper over missing authority, or make a fake certificate a production configuration.
- Require the frozen public 10A results, independent 10B, approved one-model quality/cost/latency evidence, live database/model/cancellation bounds, and owner permission before deployment. Rehearse restore on a fresh isolated PostgreSQL cluster: a single database dump cannot recreate the `analyzer_erasure_writer` cluster role. Verify the non-login role, ACL, trigger ownership, rollback and old-receipt fencing, not merely that the column exists.

For independent 10B, use the [public-only freeze prelaunch and independent operator checklist](recognition-independent-10b-prelaunch.md). It accepts no private input and cannot approve a closed run.

Offline guard tests:

```sh
node --test scripts/check-recognition-release-preflight.test.mjs
```

## Reproduce the connected Finance artifact locally

This is the existing legacy/R11 package, **not** a Recognition runtime or a Staging deployment. Use a clean checkout, Node 24, pnpm 11.25 and the exact installed dependency set. In a pnpm checkout with a local virtual store, the following verifies the installed lock before using those dependencies without auto-installation:

```sh
export CASHNEURO_CANDIDATE_REVISION="$(git rev-parse --verify HEAD)"
export VITE_API_ORIGIN=https://test.cashneuro.ru
export PNPM_CONFIG_OFFLINE=true PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false
cmp pnpm-lock.yaml node_modules/.pnpm/lock.yaml
node scripts/build-connected-web.mjs finance "$CASHNEURO_CANDIDATE_REVISION"
node scripts/prepare-release-candidate.mjs --write
node scripts/prepare-release-candidate.mjs --check
```

Keep the original `artifacts/release-candidate.json` with the build. To check a rebuild, rerun the builder and `--check` **without another `--write`**. The check is read-only and refuses a missing manifest, changed source identity, or a different asset set/content; it does not refresh the original manifest. `--prepare` still only inventories the current files. A matching connected build does not attest Recognition. To rehearse the isolated owned runtime separately, use the [existing offline trial](../../../scripts/recognition-offline-wave.md). Before any Timeweb trial use the [synthetic staging gates](recognition-synthetic-staging-gates.md); the local bundle confers no right to change Timeweb or enable paid calls.

```sh
node --test scripts/prepare-release-candidate.test.mjs scripts/check-recognition-release-preflight.test.mjs
```

## Smoke of both built frontends and packaging rollback checks

Use a **separate clean checkout** and fresh dedicated loopback PostgreSQL 18.
The opt-in smoke overwrites the two ignored local `dist/` folders. It checks
Node 24/pnpm 11.25 and the already installed lock, builds each connected
Staging-mode bundle without dependency installation, and serves the actual
compiled artifacts. Authenticated synthetic Finance and Control browser pages
load the linked modules byte-for-byte, use their distinct local HTTP APIs, and
reload logged-in. Control also exercises the existing TOTP boundary. No
provider is configured; browser requests outside the two local origins are
refused for each app. Use an existing Chromium executable or the already
installed Playwright Chromium, never download one as part of this check.

```sh
CASHNEURO_CONNECTED_ARTIFACT_SMOKE=1 SECURITY_TEST_DATABASE_URL="$DISPOSABLE_PG18" \
  pnpm --filter @finance/api exec node --import tsx --test test/connected-artifact-browser.test.ts
node --test scripts/connected-browser-entry.test.mjs scripts/prepare-release-candidate.test.mjs
python3 -B scripts/test-install-assistant-staging.py
python3 -B scripts/test-update-staging-release.py
```

The build checks both apps' real linked, non-empty browser modules before
recording release metadata. The separate Finance release-candidate inventory
also refuses an invalid index/module pair; a matching metadata record never
makes an empty bundle executable. The two Python commands exercise the checked-in
installer/update rollback with fixture services and files only: this is not a
Timeweb run, real database restore, or evidence that rollback grants permission
to overwrite later writes. Recognition deployment remains blocked separately.

## Pack the exact Finance build before handing it to an operator

An ignored `apps/web/dist` survives a Git checkout. Previously, a clean Git
status allowed the packer to stamp the new revision on an old frontend. The
local legacy packer now checks the inner Finance manifest (exact revision,
connected mode and staging API origin) and the non-empty executable entry
actually linked by its HTML **before creating the archive**. Building with the
staging origin only embeds that string; no staging URL is contacted. Control
is a separate build, not part of this archive.

After the offline connected build and `--check` above, choose a **new** local
archive pathname and run:

```sh
python3 -B scripts/test-staging-pack-artifact.py
python3 -I scripts/staging-operations/pack.py "$CASHNEURO_CANDIDATE_REVISION" "$LOCAL_ARCHIVE"
```

Record the archive digest and retain the original inventory; after rebuilding
use `--check`, **not** another `--write`. A different SHA needs a new build.
The changed local packer does not update the trusted packer/workflow pins on
the host. An operator must independently review and install the approved
version before legacy promotion; do not bypass the installed-packer check.
Archive identity neither activates Recognition nor authorizes deployment.
