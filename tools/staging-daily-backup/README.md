# Staging daily: owner-approved operator overlay
The audited maintenance source lives on branch feature/storage-backups-maintenance-20261123
at 9d6cbcca8e5436ee6b9bc8389bd13d3cb4d158da. The analyzer branch does not contain
its installed operator. Only backups.py and cli.py differ. install.py compares the
entire installed versioned operator bundle with bundle.json, constructs an immutable
sibling, and atomically switches the existing operator pointer under the usual lock.
No service/unit, Production data, configuration, credential or repository is edited.
The previous immutable bundle remains available. A digest/layout mismatch stops before
switching; do not force installation. Reserve enough disk space for a new daily dump.

The existing staging timer and command stay unchanged. Daily follows the same encrypted
staging Restic repository, pg_dump -Fc, manifest readback and integrity checks as
predeploy. Only the matching host+tag is pruned (7 daily, 2 predeploy); local release
rollback archives are pruned only on predeployment, not as a side effect of daily.
Independent daily receipt backup-staging-daily.json prevents a new predeploy masking
a missed daily; backup-staging.json remains the staging predeployment record. The
hourly watchdog checks that a successful staging daily is no older than 36 hours, even
if the timer was disabled. The existing monthly isolated restore selects the most
recent staging snapshot and checks hashes and database restore regardless of tag.
Production's daily, predeployment, restore and retention paths are unchanged. No
successful restore can be inferred from remote manifest readback alone.

The deployment handoff triggers one new staging daily via its real systemd service;
verify.py reads back the new remote manifest and independently checks the two tag counts.
The *following scheduled* run must independently move the daily receipt timestamp;
never infer scheduled success from a manual start. To monitor only the timer afterwards:
`systemctl list-timers --all --no-pager cashneuro-staging-daily-backup.timer`.
Run test-daily.py with a clean checkout of the exact upstream maintenance ref as its one
argument. Tests use synthetic dump data and a mock S3 operator, not live S3 credentials.
