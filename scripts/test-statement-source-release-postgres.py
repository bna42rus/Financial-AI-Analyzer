"""Offline PG18 catalog acceptance. Always creates a new loopback-only cluster, never connects via a DSN."""
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest

ROOT=Path(__file__).resolve().parents[1]
GATE=runpy.run_path(str(ROOT/'scripts/statement-source-release.py'))


class CatalogContract(unittest.TestCase):
    def setUp(self):
        # Only explicitly supplied PostgreSQL binaries. Never use PGHOST,
        # PGDATABASE, operator secrets, Docker or a connection URL.
        pg=Path(os.environ['CASHNEURO_TEST_PG18_BIN']).resolve()
        psql=Path(os.environ['CASHNEURO_TEST_PSQL']).resolve()
        tmp=tempfile.TemporaryDirectory(prefix='cashneuro-source-pg18-')
        self.addCleanup(tmp.cleanup)
        home=Path(tmp.name)
        env={'PATH':os.environ.get('PATH',''),'LC_ALL':'C'}
        if 'LD_LIBRARY_PATH' in os.environ: env['LD_LIBRARY_PATH']=os.environ['LD_LIBRARY_PATH']
        def run(args,**kw):
            result=subprocess.run(args,cwd=home,env=env,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,**kw)
            if result.returncode:
                log=(home/'postgres.log') if 'start' in args else None
                raise subprocess.CalledProcessError(result.returncode,args,stderr=result.stderr+(log.read_text()[-1600:] if log and log.exists() else ''))
            return result.stdout.strip()
        self.assertRegex(run([pg/'initdb','--version']),r'\b18\.')
        run([pg/'initdb','-D',home/'data','--username=postgres','-A','trust','--no-locale','-E','UTF8'])
        port=int(os.environ.get('CASHNEURO_TEST_PG18_PORT','56594'))
        if not 56000<=port<57000: raise ValueError('DISPOSABLE_PORT_REQUIRED')
        ctl=[pg/'pg_ctl','-D',home/'data']
        try: run(ctl+['-l',home/'postgres.log','-o',f"-h 127.0.0.1 -k '' -p {port}",'-w','start'])
        except subprocess.CalledProcessError as error: raise RuntimeError(error.stderr) from error
        self.addCleanup(run,ctl+['-m','fast','-w','stop'])
        self.calls=[]
        def sql(stmt):
            self.calls.append(stmt)
            try: return run([psql,'-XAtq','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',str(port),'-U','postgres','-d','postgres'],input=stmt)
            except subprocess.CalledProcessError as error:
                error.add_note(error.stderr[-1000:]); raise
        self.assertEqual(sql("SHOW data_directory"),str(home/'data'))
        self.sql=sql
        paths=sorted((ROOT/'packages/database/migrations').glob('*.sql'))
        sql('BEGIN;\n'+'\n'.join(p.read_text() for p in paths if p.name[:4]<'0074')+'\nCOMMIT;')

    def test_all_or_nothing_and_drift(self):
        rows,ddls=GATE['read_contract'](ROOT,ValueError)
        ensure=GATE['ensure']
        sql=self.sql
        sql('CREATE ROLE statement_source_verifier NOLOGIN;')
        with self.assertRaisesRegex(ValueError,'PARTIAL:0080'):
            ensure(ROOT,sql,ValueError)
        self.assertEqual(sql(rows[0]['absent']),'t')
        sql('DROP ROLE statement_source_verifier;')
        # Force the second postcondition to fail (no change to signed fixture,
        # shipped DDL or expected catalog). Neither migration may survive.
        def failed_post(stmt):
            if stmt.startswith('BEGIN;') and 'CREATE TABLE finance.statement_source_operation_grant' in stmt:
                stmt=stmt.replace("IS DISTINCT FROM '"+rows[1]['expectedFingerprint']+"'","IS DISTINCT FROM 'synthetic_forced_mismatch'")
            return sql(stmt)
        with self.assertRaises(subprocess.CalledProcessError):
            ensure(ROOT,failed_post,ValueError)
        self.assertEqual([sql(r['absent']) for r in rows],['t','t'])
        ensure(ROOT,sql,ValueError)
        self.calls.clear()
        # A healthy source catalog alone must not qualify the shortcut.
        with self.assertRaises((ValueError,subprocess.CalledProcessError)):
            GATE['require_verified'](ROOT,sql,ValueError)
        for tag in ['0078','0079']:
            sql(next((ROOT/'packages/database/migrations').glob(tag+'*.sql')).read_text())
        self.calls.clear()
        GATE['require_verified'](ROOT,sql,ValueError)
        ensure(ROOT,sql,ValueError)
        self.assertFalse(any('CREATE TABLE' in v for v in self.calls))
        self.assertEqual(sql("SELECT (SELECT count(*) FROM finance.statement_source_attestation)=0 AND (SELECT count(*) FROM finance.statement_source_operation_grant)=0 AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE roleid IN (SELECT oid FROM pg_roles WHERE rolname IN ('statement_source_writer','statement_source_verifier')))"),'t')
        for table,field,name in [('finance.action','recognition_preview_request_id','recognition_preview_exact_marker'),
                                 ('finance.analyzer_task_request','semantic_outer_claim','semantic_outer_claim_format')]:
            original=sql("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname='"+name+"'")
            sql(f'ALTER TABLE {table} DROP CONSTRAINT {name}, ADD CONSTRAINT {name} CHECK ({field} IS NULL OR {field} IS NOT NULL)')
            with self.assertRaisesRegex(ValueError,'UNVERIFIED'):
                GATE['require_verified'](ROOT,sql,ValueError)
            sql(f'ALTER TABLE {table} DROP CONSTRAINT {name}, ADD CONSTRAINT {name} '+original)
            GATE['require_verified'](ROOT,sql,ValueError)
        # An authorized maintenance schema revision must not silently pass as
        # this exact candidate. Installer refuses to mutate the changed state.
        sql('ALTER TABLE finance.statement_source_operation_grant ADD COLUMN synthetic_drift boolean;')
        with self.assertRaisesRegex(ValueError,'PARTIAL:0080'):
            ensure(ROOT,sql,ValueError)
        self.assertEqual(sql("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='finance.statement_source_operation_grant'::regclass AND attname='synthetic_drift')"),'t')

    def test_archive_only_upgrade(self):
        rows,ddls=GATE['read_contract'](ROOT,ValueError)
        sql=self.sql
        sql('BEGIN;\n'+ddls[0]+'\nCOMMIT;')
        self.calls.clear()
        GATE['ensure'](ROOT,sql,ValueError)
        self.assertFalse(any('CREATE TABLE finance.statement_source_attestation' in v for v in self.calls))
        self.assertTrue(any('CREATE TABLE finance.statement_source_operation_grant' in v for v in self.calls))
        sql('ALTER TABLE finance.statement_source_attestation ADD COLUMN synthetic_archive_drift boolean;')
        with self.assertRaisesRegex(ValueError,'PARTIAL:0074'):
            GATE['ensure'](ROOT,sql,ValueError)


if __name__=='__main__': unittest.main()
