"""Bind TWO owner-invited, specially labelled and normally verified staging QA accounts to M23 only.
No invitation/OTP/mail/session table writes; no authentication override, no
product quota changes. Seed only the eligible owner-confirmed blank books."""
import json,os,re,stat,subprocess,sys,termios
from pathlib import Path
from types import SimpleNamespace
PROFILE=('standard_ledger','credit_ledger')
META='cashneuro-matrix-verified-profile/1'
def need(b,code):
 if not b:raise ValueError(code)
def allowed(a):
 return isinstance(a,dict) and set(a)=={'email','password','dataSet','chatSlots'} and type(a['chatSlots']) is int and a['chatSlots']==1 and a['dataSet'] in PROFILE and isinstance(a['email'],str) and len(a['email'])<=250 and re.fullmatch(r'[^\s@\x00-\x1f]+@[^\s@\x00-\x1f]+\.[^\s@\x00-\x1f]+',a['email']) and isinstance(a['password'],str) and 0<len(a['password'])<=4096
def scope(m,ds):
 need(ds in PROFILE,'MATRIX_DATASET_INVALID')
 return m.STATE/'profiles'/'matrix23'/(ds+'.json')
def read_profile(m,sha,ds):
 p=scope(m,ds);m.safe(p);s=p.stat()
 need(stat.S_IMODE(s.st_mode)==0o600 and s.st_nlink==1 and s.st_size<=16384,'MATRIX_PROFILE_FILE_DENIED')
 v=json.loads(m.read(p,16384));need(set(v)=={'version','release','userId','account'} and v['version']==META and v['release']==sha and allowed(v['account']) and v['account']['dataSet']==ds and re.fullmatch(r'[A-Za-z0-9_-]{1,256}',v['userId']),'MATRIX_PROFILE_CHANGED')
 return v
def eligible_owner(io,ds,a):
 need(allowed(a) and a['dataSet']==ds,'MATRIX_CREDENTIAL_SHAPE_INVALID');address=a['email'].lower().encode().hex();reason=('CashNeuro M23: '+ds).encode().hex()
 # No secrets, OTPs or session identifiers in this query or its output.
 q="""BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='6s';
 SELECT DISTINCT u.id FROM identity.auth_user u JOIN identity.security_state s ON s.user_id=u.id
 JOIN commerce.account_directory d ON d.user_id=u.id JOIN commerce.access_cycle c ON c.user_id=u.id
 JOIN commerce.manual_grant g ON g.user_id=u.id AND g.email=u.email
 WHERE lower(u.email)=convert_from(decode('%s','hex'),'UTF8') AND u.email_verified AND s.status='active' AND d.status='active'
 AND c.access_end>clock_timestamp() AND NOT c.indefinite AND g.access_type IN ('Free','Test') AND g.state='active' AND g.term->>'kind' IN ('days','calendar_months','fixed')
 AND g.reason=convert_from(decode('%s','hex'),'UTF8');ROLLBACK;"""%(address,reason)
 result=io.diag.run(['/usr/bin/docker','exec','-i',io.diag.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],q).strip()
 need(re.fullmatch(r'[A-Za-z0-9_-]{1,256}',result),'MATRIX_VERIFIED_DEDICATED_QA_INVITATION_REQUIRED');return result
def sign_in(io,a):
 jar={};run='00000000-0000-4000-8000-000000000001'
 def call(method,path):return io.bridge.bridge_http({'op':'http','method':method,'path':path},run,set(),a,jar,lambda _:need(False,'MATRIX_ENROLLMENT_NO_PAID_ROUTE'))
 try:
  reply=call('POST','/auth/sign-in/email');need(reply['status']==200 and json.loads(reply['body']).get('status')=='authenticated','MATRIX_NORMAL_TEST_SIGNIN_REQUIRED')
  sess=call('GET','/session');v=json.loads(sess['body']);need(sess['status']==200 and v.get('email','').lower()==a['email'].lower() and v.get('scope')=='active' and 'finance' in v.get('capabilities',[]),'MATRIX_NORMAL_TEST_SESSION_REQUIRED')
 finally:
  if jar:call('POST','/auth/sign-out')
def ask(ds):
 # Refuse noninteractive input. No secret on argv, stdout, process env or Git.
 fd=os.open('/dev/tty',os.O_RDWR|os.O_CLOEXEC)
 try:
  need(os.isatty(fd),'MATRIX_TRUSTED_TTY_REQUIRED');old=termios.tcgetattr(fd)
  # Use a single readable stream and direct fd writes. A terminal is not
  # seekable, so opening a buffered Python r+ file can fail before input.
  with os.fdopen(os.dup(fd),'r',encoding='utf8') as t:
   os.write(fd,('Новая тестовая учётка '+ds+' — email: ').encode());addr=t.readline(300).strip().lower()
   silent=old[:];silent[3]&=~termios.ECHO;termios.tcsetattr(fd,termios.TCSADRAIN,silent);os.write(fd,'Пароль (скрыт): '.encode())
   try:pw=t.readline(4097).rstrip('\r\n')
   finally:termios.tcsetattr(fd,termios.TCSADRAIN,old);os.write(fd,b'\n')
  return dict(email=addr,password=pw,dataSet=ds,chatSlots=1)
 finally:os.close(fd)

def provision(m,sha,ds,acc,mode,io):
 need(mode in ('--prepare','--verify'),'MATRIX_PROFILE_SEED_MODE_DENIED');bound=read_profile(m,sha,ds);need(bound['account']==acc and eligible_owner(io,ds,acc)==bound['userId'],'MATRIX_PROFILE_CHANGED');io.active()
 # Same native root provisioner as provision-analyzer-standard-staging.py,
 # but bind the *already confirmed owner id* instead of resolving the email a
 # second time. URI/source are from the validated active finance service only.
 api=m.RELEASES/sha/'apps/api';m.safe(api,True);m.safe(api/'src/analyzer-acceptance-provision-main.ts')
 payload={'email':acc['email'],'userId':bound['userId'],'databaseUrl':io.env['DATABASE_URL'],'sourceSha256':io.source,'dataSet':ds}
 r=subprocess.run(['/usr/bin/node','--import','tsx','src/analyzer-acceptance-provision-main.ts',mode],input=json.dumps(payload),text=True,capture_output=True,cwd=api,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','NODE_ENV':'production'},timeout=160)
 if r.returncode:
  codes={line.strip() for line in r.stderr.splitlines() if re.fullmatch('ACCEPTANCE_[A-Z0-9_]+',line.strip())}
  raise ValueError(next(iter(codes)) if len(codes)==1 else 'MATRIX_PROFILE_SEED_VERIFICATION_FAILED')
 v=json.loads(r.stdout);need(v=={'status':'VERIFIED' if mode=='--verify' else 'PREPARED','dataSet':ds,'operations':20 if ds=='standard_ledger' else 2,'paidCalls':0},'MATRIX_PROFILE_SEED_EVIDENCE_INVALID')
def enroll(m,sha,io,*,ask_account=ask,get_owner=eligible_owner,login=sign_in,seed=None):
 io.acquire();io.active()
 if seed is None:seed=lambda m,s,d,a,op:provision(m,s,d,a,op,io)
 # Never recreate or mutate a dataset for a previously dispatched run.
 if io.file.exists():m.show({'status':'MATRIX_EXISTS_NO_PROFILE_CHANGES','paidCallsAdded':0});return
 prior=m.load(m.q.with_name('matrix23-install.py')).predecessor(m.STATE);need(prior and prior.is_file(),'MATRIX_PREDECESSOR_REQUIRED')
 for p in (m.STATE/'profiles',m.STATE/'profiles'/'matrix23'):m.private(p)
 old=[io.resolve(d) for d in m.ALLOWED];need(len(set(old))==4,'MATRIX_HISTORICAL_MAPPING_NOT_DISTINCT')
 accounts={};owners={}
 for ds in PROFILE:
  p=scope(m,ds);v=read_profile(m,sha,ds) if p.exists() else None;acc=v['account'] if v else ask_account(ds)
  uid=get_owner(io,ds,acc);need(uid not in old and uid not in owners.values() and (v is None or uid==v['userId']),'MATRIX_NEW_DISTINCT_OWNER_REQUIRED')
  login(io,acc);accounts[ds]=acc;owners[ds]=uid
 # Publish immutable private bindings before the first seed. On a dropped
 # terminal both successful seed and interrupted pending seal are handled
 # by the ordinary transactional per-owner provisioner.
 for ds,acc in accounts.items():m.write(scope(m,ds),dict(version=META,release=sha,userId=owners[ds],account=acc),exclusive=True)
 for ds,acc in accounts.items():
  io.active()
  try:seed(m,sha,ds,acc,'--verify')
  except ValueError as err:
   if str(err)!='ACCEPTANCE_SEAL_NOT_READY':raise
   seed(m,sha,ds,acc,'--prepare');seed(m,sha,ds,acc,'--verify')
  m.show({'dataset':ds,'newFixture':'VERIFIED_TEST_PROFILE','oldProfilesChanged':False,'paidCallsAdded':0})
def main():
 need(len(sys.argv)==2 and re.fullmatch('[a-f0-9]{40}',sys.argv[1]) and os.geteuid()==0,'MATRIX_INSTALLED_OWNER_ONLY')
 sha=sys.argv[1];need(sha=='7458e02afd1c956ae089d4496856d969634573bf','MATRIX_ENROLLMENT_SUPERSEDED');home=Path('/srv/cashneuro/staging/backend-releases')/sha/'tools/financial-agent-native';need(Path(__file__).resolve()==home/'matrix23-enroll.py','MATRIX_INSTALLED_OWNER_ONLY')
 import importlib.util
 spec=importlib.util.spec_from_file_location('matrix_owner',home/'staging_owner.py');m=importlib.util.module_from_spec(spec);sys.modules[spec.name]=m;spec.loader.exec_module(m)
 m.safe(Path(__file__));a=SimpleNamespace(sha=sha,mode='run',dataset='all',slots=3,max_rub='50.00',package='matrix-v1',trial='diag-matrix-23',reviewed_free_public_search=False);io=m.Native(a)
 enroll(m,sha,io)
if __name__=='__main__':
 try:main()
 except Exception as e:
  msg=str(e);print(msg if re.fullmatch(r'(MATRIX|AGENT|ACCEPTANCE|PREFLIGHT)_[A-Z_0-9]{2,95}',msg) else 'MATRIX_ENROLLMENT_STOP_NO_DISPATCH',file=sys.stderr);sys.exit(2)
