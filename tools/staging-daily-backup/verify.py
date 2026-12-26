"""Read-only proof of a NEW daily receipt and its encrypted remote manifest."""
import json, os, re, sys
from datetime import datetime, timezone
from pathlib import Path
from importlib.util import module_from_spec,spec_from_file_location
here=Path(__file__).absolute().parent
s=spec_from_file_location('daily_installer',here/'install.py');i=module_from_spec(s);s.loader.exec_module(i)
def verify(sha,since):
    i.check(os.geteuid()==0 and re.fullmatch('[a-f0-9]{40}',sha) and i.LINK.resolve(strict=True)==i.BASE/sha,'OPERATOR_RELEASE_CHANGED')
    i.inputs(i.BASE/sha,json.loads(i.trusted_file(here/'bundle.json'))['new'])
    sys.path.insert(0,str(i.BASE/sha))
    from cashneuro_ops import backups as b, common as c
    state=json.loads(c.private_read(c.STATE/'backup-staging-daily.json'));sid=state.get('snapshot')
    now=datetime.now(timezone.utc);when=datetime.fromisoformat(state['at'])
    i.check(state.get('ok') is True and state.get('kind')=='daily' and state.get('environment')=='staging' and
            when.tzinfo and since<=when.timestamp()<=now.timestamp() and re.fullmatch('[a-f0-9]{8,64}',sid or ''),'FRESH_DAILY_RECEIPT_REQUIRED')
    cfg=b.validate_config(c.settings());counts={}
    for kind,keep in [('daily',7),('predeploy',2)]:
        rows=json.loads(b.restic(cfg,'staging',['snapshots','--json','--host',b.HOST,'--tag',kind]));counts[kind]=len(rows)
        i.check(isinstance(rows,list) and len(rows)<=keep and all(kind in r.get('tags',[]) and r.get('hostname')==b.HOST for r in rows),'REMOTE_RETENTION_NOT_CONFIRMED')
        if kind=='daily':i.check(sum(str(r.get('id','')).startswith(sid) for r in rows)==1,'DAILY_SNAPSHOT_NOT_FOUND')
    manifest=json.loads(b.restic(cfg,'staging',['dump',sid,'/manifest.json']))
    i.check(manifest.get('version')=='cashneuro-backup/1' and manifest.get('kind')=='daily' and manifest.get('environment')=='staging'
            and manifest.get('database')=='finance_staging' and manifest.get('databaseBytes')==state.get('databaseBytes')
            and manifest.get('files',{}).get('database.dump',{}).get('bytes')==state.get('dumpBytes') and state['dumpBytes']>0,'DAILY_REMOTE_MANIFEST_CHANGED')
    print(json.dumps({'status':'STAGING_DAILY_S3_VERIFIED','at':state['at'],'snapshot':sid,'retained':counts,'restorePerformed':False}))
if __name__=='__main__':
    try:verify(sys.argv[1],int(sys.argv[2]))
    except Exception as e:
        print('STOP',str(e) if isinstance(e,ValueError) and re.fullmatch('[A-Z_]+',str(e)) else 'STAGING_DAILY_NOT_VERIFIED',file=sys.stderr);sys.exit(1)
