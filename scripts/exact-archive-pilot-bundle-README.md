# CashNeuro: exact local synthetic archive pilot

This is a small **checkout-bound rehearsal bundle**, not an installer, deployment package, or standalone analyzer. It pins the exact revision with the confirmed desktop and touch browser witness. The HTML and JavaScript copies are only to verify bytes; serve them exclusively through the existing authenticated local pilot entry point in the checkout.

## Read-only verification

1. Compare the ZIP SHA-256 with the independent checksum delivered with the bundle, then extract it to a new local directory. Do not execute files from an unverified ZIP.
2. Provide a real clean Git checkout containing the revision and tree in the manifest. If the measured revision is supplied as a separate exact Git delta, obtain that approved artifact and its separate checksum, verify it in a repository with the exact prerequisite commit, and check out the measured revision before using this ZIP. This ZIP distributes no Git objects and makes no claim that its exact measured commit can be fetched directly from any remote. The program refuses a ZIP-only source tree, a different revision, dirty checkout, sparse/assume-unchanged files, modified pilot bytes, or modified runtime source. An exact worktree is acceptable.
3. With the locally installed Node 24, run:

   ```sh
   node ./pilot/launch.mjs --check-checkout /absolute/path/to/clean/approved/checkout
   ```

   The command verifies compatibility only; expect `VERIFIED_LOCAL_CHECKOUT_ONLY`. It does not open a database, start a listener, or approve execution.

## Authorized local rehearsal

There is no start command or programmatic launcher in this bundle. Despite the historical name `launch.mjs`, it only verifies captured local bytes and never imports checkout code. In a separate operation, a trusted local operator with the already prepared isolated synthetic PostgreSQL instance and independently signed synthetic statement evidence may use the existing `launchExactUnifiedArchivePilot` entry in the exact verified checkout: `apps/api/test/recognition-exact-unified-archive-listener.ts`. Use the existing locked project environment, including its local TypeScript loader if required. The exact checkout's browser fixture is a working reference for this protocol; neither it nor its fixture creation is executed by the bundle.

The existing launcher takes its native in-process inputs `config, provider, enrollment, tasks, anchorFiles` and the checked entry digest. Do not copy the operational inputs into a file, terminal, browser, or environment flag. The existing launcher checks the exact localhost origin, actual disposable database and restricted role, authenticated owner and same session, current signed archive authority, and exact immutable case before opening a listener. The term `provider` denotes the existing inert archive identity, not a model or network client. These operational inputs remain separate from the ZIP.

The marked page on the enrolled localhost origin is `/__test/cashneuro/exact-archive-pilot`. Only the already authorized local session opens it. An explicit run and a verified state read determine what may appear; revoked sources conceal prior text. Close the returned handle when finished. Do not mount this entry in the ordinary application, serve copies of the packaged static files, connect real bank data, contact a model, or use this as a staging/production procedure.

Release admission remains blocked. Formal 10A/T8/10B, Timeweb and stock/ordinary startup are outside this bundle.
