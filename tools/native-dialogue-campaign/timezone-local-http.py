"""Companion to timezone-local-http.mjs; synthetic loopback only, no owner credentials."""
import importlib.util,json,os,subprocess,uuid
from pathlib import Path
from urllib.parse import urlparse,urlunparse
p=Path(__file__).resolve().with_name('operator.py');sp=importlib.util.spec_from_file_location('m',p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m)
m.ROOT=p.parents[2]
url=urlparse(os.environ['SECURITY_TEST_DATABASE_URL']);assert url.hostname=='127.0.0.1' and url.path=='/postgres'
class DB:
 def database(self):return 'disposable'
 def run(self,cmd,q):
    assert q.startswith('BEGIN READ ONLY;') and 'ROLLBACK;' in q
    return subprocess.check_output(['psql','-X','-v','ON_ERROR_STOP=1','-Atq',urlunparse(url._replace(path='/finance_staging'))],input=q,text=True)
acc={'email':'first@example.test','password':os.environ.pop('CN_ISOLATED_ZONE_PASSWORD')}
class PF:
 def active_sha(self):return m.SHA
 def dataset_account(self,ds):assert ds=='empty_workspace';return acc
db=DB();pf=PF()
run=str(uuid.uuid4());rid=str(uuid.uuid4())
assert m.owner_for(db,acc)=='first'
m.empty_admission(db,[rid],run)
assert m.initialize_fixture_zone(pf,db,'empty_workspace','first')=='initialized'
assert m.initialize_fixture_zone(pf,db,'empty_workspace','first')=='existing_preserved'
# Real native bridge login -> session -> state, not an injected HTTP mock.
bridge=m.native(m.ROOT/'scripts/staging-operations/paid.py')
cookies={}
def op(method,path,body=None):
 r=bridge.bridge_http({'op':'http','method':method,'path':path,'body':body},run,set(),acc,cookies,lambda rid:(_ for _ in ()).throw(AssertionError('unexpected dispatch')))
 assert r['status']==200,(path,r['status']);return json.loads(r['body'])
op('POST','/auth/sign-in/email',{});assert op('GET','/session')['email']==acc['email']
assert op('POST','/finance/analyzer-state',{})['assistantProfile']['timezone']=='Europe/Moscow'
op('POST','/auth/sign-out',{})
print('NATIVE_BRIDGE_FIXTURE_PROFILE_OK; insert-only and repeat preserve state; no acceptance permit or model call')
