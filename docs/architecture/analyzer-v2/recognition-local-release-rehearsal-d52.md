# D52: exact local package and release rehearsal, not release admission

**Measured checkout:** `64406e12ff25236afc30d7b39d35a7041651f6cd` / tree `6fa702dcf18e1a7f3c9c4914ae7acc1069e17442`. The branch commit `3d98d820` has the same tree but is a different SHA. A package stamped with one SHA is not the package for a different SHA, even for identical trees or a documentation-only change. Build an exact new package for any approved candidate.

## Local evidence

- With Node 24.24, pnpm 11.25 and the exact installed lock, two clean offline staged builds produced byte-identical file inventories: Finance 31 assets and Admin/control six. Both had real linked entry modules and parsed JavaScript. Finance entry SHA-256 `7772ac4528a21c42a6e744b6cd7993e1a9884d36800b2b6a60d58847e3c68e15`; Admin entry `67e92787277952e1e0e808a81500a5366bac3fabeff3dcc42eb24e01050f5f84`. Admin is a separately built companion, not in the Finance archive.
- Two actual checked-in Finance packs produced identical 2,464 archive member paths/modes/sizes/content digests. The raw gzip hashes differ because of container metadata. The second local archive was 29,985,088 bytes and SHA-256 `ab4ccdc979f4dba0a8b68e66beab72b1bcf9695f1aeb10e6037bf7ffba0359c7`. The trusted local extractor checked exact outer/inner SHA, lock and manifest and all 31 extracted assets and linked entry. An actual stale SHA/loopback-origin dist and a current-label dist with blank linked script were both refused before archive output. Existing installer/update rollback fixtures ran locally only. No dependency directory or Admin build was added to the Finance archive. The temporary archives were removed; this does not attest installed host packer compatibility. Build proof SHA-256 `04d793dc427327b4b49010c45713e7184b2db24404b71a27b431d21e1c9aa185`.
- On the same measured checkout, two actual fresh `src/main.ts` boots against disposable Finance PostgreSQL: health/login worked, normal analyzer and test-looking opt-in header still refused, with zero task/journal/cost rows. The authorized separate SCRAM synthetic rehearsal confirmed seven witnesses, six observed authenticated HTTP turns (five signed local, one signed unavailable with no amount), and four foreign denials. Old synthetic-only S-C 46/54 assertions met, 8 failed; this is not formal public grading. No provider, cost or business effects; no installation/deployment.
- Existing TCP erasure checks remain closed: `PRIVATE_TARGET_NOT_CLOSED` / `KEEP_CLOSED`, even when the evidence resembles a complete window. This is safe withholding, not proof of restoring an archive created before deletion. No private-socket workaround or external journal assumption. The exact immutable public diagnostic is separately documented in [D52 public replay](public-10a-local-replay-d52.md).

## Required before release

The approved specification archive, all six contract pins and all six audited startup pins match. The exact preflight still returns `BLOCKED`. Before an operator considers deployment, record all of the following against the reviewed exact candidate and protect the evidence:

1. Reviewed consent/scope for normal runtime selection and complete C04–C10 application contracts (not isolated feature flags).
2. Authorized complete statement provenance and revocation policy for the selected accounts/windows.
3. Independent current deletion and accounting/dispatch evidence outside a backup, private restore quarantine and no re-exposure on restoring an older copy; no exception if missing.
4. Formal open 10A and presentation T8 with unchanged expectations, then independently authorized closed 10B. Diagnostic replays and new authored tests are not substitutions.
5. Separately authorized real provider quality, latency and actual joint per-owner cost against the 100 ₽ goal. No conversion/price inference when evidence is absent.
6. Owner approval of the deployment target and exact package, operator review of installed packer/update pins, staging smoke with synthetic accounts and rollback evidence. No approval or Timeweb action occurred here.
