"""Authenticated local release bytes + PostgreSQL 18 catalog checks. Never configures an issuer."""
from hashlib import sha256
import json
import re

SCHEMA_HASH = '9dbbfabf1b74f7358886d6f1b8cdc73736b72622e5815766f553f18b07973358'
NAMES = ('0074_statement_source_attestation.sql', '0080_statement_source_operator_capability.sql')
SETTINGS = "SET LOCAL search_path=pg_catalog;SET LOCAL TimeZone='UTC';SET LOCAL DateStyle='ISO,YMD';"
LOCK = "PERFORM pg_advisory_xact_lock(hashtextextended('cashneuro:statement-source-release/v1',0));"


def read_contract(source, fail):
    try:
        return _read_contract(source, fail)
    except (OSError, json.JSONDecodeError, UnicodeError, KeyError, TypeError) as error:
        # Invalid or missing source bytes are not a recoverable schema state.
        raise fail('STATEMENT_SOURCE_CONTRACT_UNREADABLE') from error


def _read_contract(source, fail):
    path = source / 'packages/database'
    payload = (path / 'src/statement-source-schema.json').read_bytes()
    if sha256(payload).hexdigest() != SCHEMA_HASH:
        raise fail('STATEMENT_SOURCE_CONTRACT_CHANGED')
    definition = json.loads(payload)
    rows = definition['schemas']
    if definition['version'] != 'cashneuro-statement-source-schema/1' or tuple(r['migration'] for r in rows) != NAMES:
        raise fail('STATEMENT_SOURCE_CONTRACT_INVALID')
    files = []
    for row in rows:
        ddl = (path / 'migrations' / row['migration']).read_bytes()
        if sha256(ddl).hexdigest() != row['migrationSha256'] or not re.fullmatch('[a-f0-9]{64}', row['expectedFingerprint']):
            raise fail('STATEMENT_SOURCE_MIGRATION_CHANGED')
        files.append(ddl.decode('utf-8'))
    return rows, files


def _check(actual, wanted, label):
    return ("DO $source_release_check$ BEGIN IF (" + actual.rstrip(';') + ") IS DISTINCT FROM " + wanted +
            " THEN RAISE EXCEPTION '" + label + "'; END IF; END $source_release_check$;")


def _check_version(sql, fail):
    if sql("SELECT current_setting('server_version_num')::integer / 10000 = 18") != 't':
        raise fail('STATEMENT_SOURCE_POSTGRESQL18_REQUIRED')


# Catalog constraints are pinned separately from the shape of the ready probes:
# a validated CHECK with the correct name is not necessarily the same condition.
AUXILIARY_PINS = (
    ('analyzer-semantic-outer-schema.json', '19e805bd9363df0bc8e3dd24f309d2d13010101e01fccf2ef8428577a93ed3d2', '0078_analyzer_semantic_outer_claim.sql', '10234376bd7b1da030a395d8a3d04f61d48f2695aea3d8a579c98f27f9ef6bcb', 'finance.analyzer_task_request', 'semantic_outer_claim_format', '647d3c3a030eaa64af96257611d9ec79649ca215a5db9991c26e0336ed05bb72'),
    ('recognition-structured-preview-schema.json', 'f99be2214e238ec8f9caa51c0e2aa7b679afc29b9ce4e621326d603f1a1ad78f', '0079_recognition_structured_preview_retirement.sql', '665d8d7ae7f0a14b3596123e2cfc865c622242ca52607ff7b2fe96206a9f691d', 'finance.action', 'recognition_preview_exact_marker', 'be40b57b6d246bc3c2e3351fa18f2b9d300c9f56c401d0c41929e7b5c72c1eb3'),
)


def auxiliary_probes(source, fail):
    base = source / 'packages/database'
    probes = []
    for name, manifest_hash, migration, ddl_hash, relation, constraint, definition_hash in AUXILIARY_PINS:
        try:
            manifest = (base / 'src' / name).read_bytes()
            ddl = (base / 'migrations' / migration).read_bytes()
        except OSError as error:
            raise fail('RELEASE_AUXILIARY_SCHEMA_UNREADABLE') from error
        if sha256(manifest).hexdigest() != manifest_hash or sha256(ddl).hexdigest() != ddl_hash:
            raise fail('RELEASE_AUXILIARY_SCHEMA_CHANGED')
        row = json.loads(manifest)
        probes.append('\n'.join(row['ready']).rstrip(';'))
        probes.append(f"SELECT EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.conrelid=to_regclass('{relation}') AND c.conname='{constraint}' AND c.convalidated AND c.contype='c' AND encode(sha256(convert_to(pg_get_constraintdef(c.oid,false),'UTF8')),'hex')='{definition_hash}')")
    return probes


def require_verified(source, sql, fail):
    # The install shortcut is observational only. Check both fingerprints
    # against one read-only repeatable catalog snapshot, never call ensure().
    rows, _ = read_contract(source, fail)
    extra = auxiliary_probes(source, fail)
    _check_version(sql, fail)
    probe = ''.join('\n'+'\n'.join(r['fingerprintSql']).rstrip(';')+';' for r in rows)
    probe += "".join("\n"+query+";" for query in extra)
    actual = sql("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;"+SETTINGS+probe+"COMMIT;")
    if actual.splitlines() != [r['expectedFingerprint'] for r in rows] + ['t'] * len(extra):
        raise fail('STATEMENT_SOURCE_SCHEMA_UNVERIFIED')


def ensure(source, sql, fail):
    rows, ddls = read_contract(source, fail)
    _check_version(sql, fail)
    # First classify both halves without touching the database. Object exists
    # but does not match => block, never DROP/repair an installed schema.
    probes = ['\n'.join(r['fingerprintSql']).rstrip(';') for r in rows]
    absent = []
    for row, probe in zip(rows, probes):
        if sql("BEGIN READ ONLY;"+SETTINGS+probe+";COMMIT;") == row['expectedFingerprint']:
            absent.append(False)
        elif sql(row['absent']) == 't':
            absent.append(True)
        else:
            raise fail('STATEMENT_SOURCE_SCHEMA_PARTIAL:' + row['migration'][:4])
    if not any(absent):
        return
    if absent == [True, False]:
        raise fail('STATEMENT_SOURCE_SCHEMA_ORDER')
    # Same connection, both migrations, under one transaction-scoped lock.
    # Recheck under lock. A losing concurrent installer must rerun discovery.
    # Any postcondition failure rolls back the DDL; do not commit first and
    # attempt to repair it afterward. The migration objects are explicitly
    # qualified; do not inherit an operator-defined search_path for DDL.
    commands = ["BEGIN;", SETTINGS, "DO $$ BEGIN " + LOCK + " END $$;"]
    for row, probe, missing in zip(rows, probes, absent):
        expr, wanted = (row['absent'], 'true') if missing else (probe, "'" + row['expectedFingerprint'] + "'")
        commands.append(_check(expr, wanted, 'STATEMENT_SOURCE_SCHEMA_CHANGED'))
    for ddl, missing in zip(ddls, absent):
        if missing:
            commands.append(ddl)
    for row, probe in zip(rows, probes):
        commands.append(_check(probe, "'" + row['expectedFingerprint'] + "'", 'STATEMENT_SOURCE_SCHEMA_UNVERIFIED'))
    sql('\n'.join(commands + ['COMMIT;']))
