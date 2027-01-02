"""Local root operator for an exact, public, synthetic STAGING campaign only.
No SSH, external model client, production path, secret echo or automatic retry.
The actual model transport stays behind the application's native transaction."""
import argparse, datetime as dt, fcntl, grp, hashlib, importlib.util, json, os, pwd, re, stat, subprocess, sys, tempfile, time, uuid
from pathlib import Path
from urllib.parse import urlsplit
# Root entry points: ordinary installed release, or one explicitly pinned
# transient operator for the already installed release. The transient bundle
# may only inspect or renew existing unchanged synthetic certificates.
sys.dont_write_bytecode=True
HOTFIX_TARGET='d3f123da38158294dc643ccf594a8d13f0f6b418'
q=Path(__file__).absolute()
hotfix=bool(re.fullmatch(r'/run/cashneuro-native-sidecar\.[a-zA-Z0-9]{8}/staging_owner\.py',str(q)))
base=Path('/srv/cashneuro/staging/backend-releases')/HOTFIX_TARGET
installed=bool(re.fullmatch('/usr/local/lib/cashneuro-financial-agent-operator-v1/'+HOTFIX_TARGET+r'/(maintenance|campaign)/[a-f0-9]{64}/staging_owner\.py',str(q)))
siblings=base/'tools/financial-agent-native' if hotfix or installed else q.parent
if os.geteuid()==0:
    if q!=q.resolve() or not (re.fullmatch(r'/srv/cashneuro/staging/backend-releases/[0-9a-f]{40}/tools/financial-agent-native/staging_owner\.py',str(q)) or hotfix or installed):raise SystemExit('AGENT_TRUSTED_OPERATOR_REQUIRED')
    files=[q,siblings/'campaign.py']
    pins={'tools/financial-agent-native/staging_owner.py':'7a3fa2a661001c04c7dc2f726707c997cd06f184f2500743bad7b4e65a679203','tools/financial-agent-native/campaign.py':'8b448a3da5a49abbbb45e9b6dab054c47d2f198f92282af4e96d95b2f197fb95','tools/financial-agent-native/suites.json':'5c61b470cdce4f265d860953cda768397e40637720c586fe97c32cbcf131976e','apps/api/src/analyzer-native-agent-cli.ts':'f1265d2e289ff1f7ac8a980bead7f96d9a7148fa9dc8ec3cda9d9b17b1d3136d','package.json':'a5e64b13a4776784c5abada27819433da03c4bad4f81761d4732f204664ba1e3','apps/api/package.json':'3b7dbf9599e16a74b87e0152dc4c65bd6f45596d7f8a4912557c635c22327941'}
    if hotfix or installed:
        if q.parent.lstat().st_mode&0o077:raise SystemExit('AGENT_PRIVATE_OPERATOR_DIRECTORY_REQUIRED')
        files.extend(base/name for name in pins)
    if installed:files.append(q.with_name('registered_empty_zone.mjs'))
    for file in files:
        for f in [*file.parents,file]:
            info=f.lstat()
            if info.st_uid or info.st_mode&0o022 or not(stat.S_ISDIR(info.st_mode) if f!=file else stat.S_ISREG(info.st_mode) and info.st_nlink==1):raise SystemExit('AGENT_UNTRUSTED_OPERATOR_PATH')
    if (hotfix or installed) and any((base/name).stat().st_size>1000000 or hashlib.sha256((base/name).read_bytes()).hexdigest()!=v for name,v in pins.items()):raise SystemExit('AGENT_INSTALLED_RELEASE_CONTENT_CHANGED')
    if installed:
        h=hashlib.sha256()
        for f in [q,q.with_name('registered_empty_zone.mjs')]:
            if f.stat().st_size>100000:raise SystemExit('AGENT_OPERATOR_BUNDLE_INVALID')
            h.update(f.name.encode()+b'\0'+hashlib.sha256(f.read_bytes()).digest())
        if h.hexdigest()!=q.parent.name:raise SystemExit('AGENT_OPERATOR_BUNDLE_CHANGED')
sys.path.insert(0,str(siblings))
import campaign as core
OPS=Path('/usr/local/lib/cashneuro-staging-operations-v1'); RELEASES=Path('/srv/cashneuro/staging/backend-releases')
PERMITS=Path('/etc/cashneuro-analyzer-acceptance'); STATE=Path('/var/lib/cashneuro-agent-native'); ALLOWED=['empty_workspace','standard_ledger','goal_history','credit_ledger']
ENV={'PATH':'/usr/bin:/bin:/usr/sbin:/sbin','LANG':'C.UTF-8','PYTHONDONTWRITEBYTECODE':'1'}
need=core.need
def safe(path,directory=False):
    for p in (*reversed(path.parents),path):
        s=p.lstat();need(s.st_uid==0 and not s.st_mode&0o022 and (stat.S_ISDIR(s.st_mode) if directory or p!=path else stat.S_ISREG(s.st_mode) and s.st_nlink==1),'AGENT_UNTRUSTED_OPERATOR_PATH')
    return path
def read(p,size=3000000):
    safe(p);need(p.stat().st_size<=size,'AGENT_OPERATOR_FILE_LIMIT');return p.read_bytes()
def load(p):
    safe(p);sp=importlib.util.spec_from_file_location(p.stem.replace('-','_'),p);m=importlib.util.module_from_spec(sp);sp.loader.exec_module(m);return m
def private(p):
    if not p.exists():p.mkdir(mode=0o700)
    safe(p,True);need(not p.stat().st_mode&0o077,'AGENT_PRIVATE_STATE_REQUIRED');return p
def sync(p):
    fd=os.open(p,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:os.fsync(fd)
    finally:os.close(fd)
def write(p,data,exclusive=False,public=False):
    safe(p.parent,True);raw=(json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n').encode()
    if exclusive and os.path.lexists(p):
        need(read(p)==raw,'AGENT_IMMUTABLE_FILE_CHANGED');return
    if not exclusive and os.path.lexists(p):safe(p)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as t:
        temp=Path(t.name);os.fchmod(t.fileno(),0o644 if public else 0o600);t.write(raw);t.flush();os.fsync(t.fileno())
    try:
        if exclusive:os.link(temp,p,follow_symlinks=False)
        else:os.replace(temp,p)
    finally:temp.unlink(missing_ok=True)
    sync(p.parent)
def show(v):print(json.dumps(v,ensure_ascii=False,separators=(',',':')),flush=True)
def stamp(d):return d.isoformat(timespec='milliseconds').replace('+00:00','Z')
def sha(b):return hashlib.sha256(b).hexdigest()
def getcode(e):
    # Never encode exception prose, file names, commands, stdin or response
    # bodies. Only deliberate scoped error codes may cross the terminal.
    v=e.args[0] if len(e.args)==1 and type(e.args[0]) is str else None
    if isinstance(e,(ValueError,RuntimeError)) or type(e).__name__=='Blocked':
        if v and re.fullmatch(r'(?:AGENT|STAGING|ACCEPTANCE|PREFLIGHT|TARGET)_[A-Z_0-9]{1,78}',v):return v
    for et,code in ((NameError,'SYMBOL_UNDEFINED'),(KeyError,'MISSING_FIELD'),(FileNotFoundError,'FILE_NOT_FOUND'),(PermissionError,'ACCESS_DENIED'),(TimeoutError,'TIMEOUT'),(subprocess.TimeoutExpired,'SUBPROCESS_TIMEOUT'),(subprocess.CalledProcessError,'SUBPROCESS_EXIT'),(json.JSONDecodeError,'INVALID_JSON'),(TypeError,'VALUE_TYPE'),(OSError,'OS_ERROR'),(ValueError,'VALUE_INVALID')):
        if isinstance(e,et):return 'AGENT_OPERATOR_'+code
    return 'AGENT_OPERATOR_UNEXPECTED'
def diagnostic(e):
    # Only locations in this verified operator or its immutable state machine;
    # neither absolute paths nor stack locals are diagnostic output.
    tb=e.__traceback__;site={}
    while tb:
        f=tb.tb_frame;c=f.f_code
        if f.f_globals is globals() or f.f_globals is vars(core):
            name=c.co_name
            if re.fullmatch('[a-z][a-z0-9_]{0,40}',name):
                site={'stage':name,'module':'operator' if f.f_globals is globals() else 'campaign','line':tb.tb_lineno}
        tb=tb.tb_next
    return {'code':getcode(e),**site}
def sidecar_argv(props,fields,users=pwd.getpwnam,groups=grp.getgrnam,bygid=grp.getgrgid):
    name=props.get('User','');need(re.fullmatch(r'[a-z_][a-z0-9_-]{1,39}',name),'AGENT_FINANCE_SERVICE_USER_REQUIRED')
    u=users(name);g=groups(props['Group']) if props.get('Group') else bygid(u.pw_gid)
    code='cashneuro-staging-code';cg=groups(code).gr_gid
    need(u.pw_uid>0 and g.gr_gid>0 and cg>0 and re.fullmatch(r'[a-z_][a-z0-9_-]{0,63}',g.gr_name),'AGENT_FINANCE_SERVICE_IDENTITY_INVALID')
    need(list(map(int,fields.get('Uid','').split()))==[u.pw_uid]*4 and list(map(int,fields.get('Gid','').split()))==[g.gr_gid]*4,'AGENT_FINANCE_SERVICE_IDENTITY_CHANGED')
    need(code in props.get('SupplementaryGroups','').split() and cg in set(map(int,fields.get('Groups','').split()))|{g.gr_gid},'AGENT_SERVICE_CODE_GROUP_NOT_ACTIVE')
    # No inherited PAM environment, unrelated supplementary groups or
    # credentials. The active service's primary group plus its declared code
    # group are sufficient for Node's absolute ancestor/package lookups.
    return ['/usr/sbin/runuser','-u',name,'-g',g.gr_name,'-G',code,'--','/usr/bin/env','-i','PATH=/usr/bin:/bin','LANG=C.UTF-8','/usr/bin/node','--import','tsx','src/analyzer-native-agent-cli.ts']
class Native:
    def __init__(self,a):
        self.a=a;self.home=RELEASES/a.sha;need(os.geteuid()==0,'AGENT_STAGING_OPERATOR_REQUIRED')
        need(q==self.home/'tools/financial-agent-native/staging_owner.py' or hotfix and a.sha==HOTFIX_TARGET and a.mode in ('preflight','prepare-fixtures') or installed and a.sha==HOTFIX_TARGET,'AGENT_ACTIVE_OPERATOR_PATH_REQUIRED')
        safe(Path(__file__).resolve());safe(self.home/'tools/financial-agent-native/campaign.py');safe(self.home/'apps/api/src/analyzer-native-agent-cli.ts')
        self.pf=load(OPS/'scripts/staging-ssh-preflight.py');self.ctl=load(OPS/'scripts/staging-operations/ssh.py')
        self.diag=load(OPS/'scripts/diagnose-analyzer-account-staging.py');self.bridge=load(OPS/'scripts/staging-operations/paid.py')
        self.nextAllVerified=False
        if a.mode!='status':
            self.active()
            health=self.bridge.bridge_http({'op':'http','method':'GET','path':'/health'},'00000000-0000-4000-8000-000000000001',set(),{}, {},lambda _:need(False,'AGENT_HEALTH_CANNOT_SEND'))
            h=json.loads(health['body']);need(health['status']==200 and h.get('status')=='ok' and h.get('profile')=='finance' and h.get('analyzerNext')=='all-staging' and (h.get('models') or {}).get('weak')=='ready','AGENT_STAGING_FINANCE_PROFILE_NOT_READY')
            if not (hotfix or installed):
                need(h.get('modelRoles')=={'analyzer':'deepseek-ai/DeepSeek-V4.1-Flash-1214','classifier':'openai/gpt-oss-120b'} and h.get('classifierReady') is True,'AGENT_MODEL_ROLES_NOT_VERIFIED')
            self.nextAllVerified=True
        self.cases=json.loads(read(self.home/'tools/financial-agent-native/suites.json'))['datasets' if a.package=='smoke-v1' else 'broad']
        if a.package=='matrix-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/matrix23.json'))['datasets']
        elif a.package=='recipe-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/recipe22.json'))['datasets']
        elif a.package=='format-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/format21.json'))['datasets']
        elif a.package=='choice-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/choice20.json'))['datasets']
        elif a.package=='audit-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/audit19.json'))['datasets']
        elif a.package=='prism-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/prism18.json'))['datasets']
        elif a.package=='atlas-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/atlas17.json'))['datasets']
        elif a.package=='calendar-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/calendar16.json'))['datasets']
        if a.package=='scope-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/scope15.json'))['datasets']
        if a.package=='typed-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/typed14b.json'))['datasets']
        if a.package=='memory-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/memory13.json'))['datasets']
        if a.package=='context-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/context12.json'))['datasets']
        if a.package=='independent-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/independent11.json'))['datasets']
        if a.package=='evidence-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/reason10.json'))['datasets']
        if a.package=='authority-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/authority09.json'))['datasets']
        if a.package=='route-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/route08.json'))['datasets']
        if a.package=='field-v1':self.cases=json.loads(read(self.home/'tools/financial-agent-native/field07.json'))['datasets']
        self.accounts={};self.owners={};self.cookies={};self.snap={};self.state=None;self.file=STATE/a.sha/a.package/a.trial/'campaign.json'
        # Resolve only the normal finance profile. Never pass the complete
        # environment or model/mail keys to a subprocess or to logs.
        values={}
        for line in read(Path('/etc/cashneuro/staging/finance-api.env'),65536).decode().splitlines():
            m=re.fullmatch(r'\s*(APP_ENV|API_PROFILE|DATABASE_URL)\s*=\s*(.*?)\s*',line)
            if m:values[m[1]]=m[2].strip('"\'')
        u=urlsplit(values.get('DATABASE_URL',''));need(values.get('APP_ENV')=='staging' and values.get('API_PROFILE')=='finance' and u.hostname in ('localhost','127.0.0.1') and u.username=='finance_api' and u.port==5411 and u.path=='/finance_staging' and not u.query and not u.fragment,'AGENT_LOCAL_STAGING_DATABASE_REQUIRED')
        self.env=values
        settings=json.loads(read(Path('/etc/cashneuro/ai/assistant-staging.json'),65536))
        need(settings.get('realm')=='staging/finance' and settings.get('monthly') and isinstance(settings.get('cost'),dict),'AGENT_NATIVE_MONTHLY_AUTHORITY_REQUIRED')
        self.webDigest=None
        if a.reviewed_free_public_search:
            need((PERMITS/'agent-public-web.json').is_file(),'AGENT_REVIEWED_FREE_WEB_REQUIRED');raw=read(PERMITS/'agent-public-web.json',16384);w=json.loads(raw);now=dt.datetime.now(dt.timezone.utc)
            need(set(w)=={'version','fee','config','expiresAt'} and w['version']=='cashneuro-native-free-web/1' and w['fee']=='operator_verified_zero_external_charge' and now<dt.datetime.fromisoformat(w['expiresAt'])<=now+dt.timedelta(days=31),'AGENT_REVIEWED_FREE_WEB_REQUIRED')
            self.webDigest=sha(raw)
        self.source=settings['sourceSha256'];self.cost=settings['cost'];self.price=self.cost['price'];self.monthly=settings['monthly']
        if not (hotfix or installed):
            primary=settings.get('analyzerPrimary',{})
            need(primary.get('model')=='deepseek-ai/DeepSeek-V4.1-Flash-1214' and primary.get('price')==core.FLASH_PRICE and settings['cost']['price'].get('inputRubPerMillion')=='15.86' and settings['cost']['price'].get('outputRubPerMillion')=='61','AGENT_MODEL_TARIFF_NOT_PINNED')
            self.price=primary['price'];self.cost={**self.cost,'price':self.price}
        lines=subprocess.check_output(['/usr/bin/systemctl','show','--no-pager','-p','User','-p','Group','-p','SupplementaryGroups','-p','MainPID','-p','ActiveState','cashneuro-staging-api@finance.service'],env=ENV,timeout=10).decode().splitlines()
        props=dict(line.split('=',1) for line in lines if '=' in line);pid=props.get('MainPID','')
        need(props.get('ActiveState')=='active' and re.fullmatch('[1-9][0-9]{0,8}',pid),'AGENT_FINANCE_SERVICE_USER_REQUIRED')
        # Read only numeric process identity, never /proc/.../environ.
        fields={line.partition(':')[0]:line.partition(':')[2].strip() for line in Path('/proc',pid,'status').read_text().splitlines() if line.startswith(('Uid:','Gid:','Groups:'))}
        self.sidecar=sidecar_argv(props,fields)
        self.meta=self.node('manifest',{'runtime':True});need((not(hotfix or installed) or self.meta['sourceSha256']=='d5605dbf7cb3a902165806947d932081731286e5e115508df644b5a268ad2028') and (a.mode=='status' or self.meta['sourceSha256']==self.source) and self.meta['manifestSha256']==sha(read(self.home/'tools/financial-agent-native/suites.json')),'AGENT_RUNTIME_SOURCE_CHANGED')
        if a.package=='matrix-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/matrix23.json'))=='d5e1c11a867b833e34d0bf84cd63b346f41537e1d0f45d33b472148998a7d992','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='recipe-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/recipe22.json'))=='bc3e062ed14d25a2807ca921c1baffdb268bf3363d22a73037f57ee996249623','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='format-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/format21.json'))=='e3dcdeee3df9bcb90dafc19b571b6f64d3ee745c3ff7427b9a41e06cd5ba447f','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='choice-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/choice20.json'))=='826b0c8810e451ecc31d672ef09a9a278c5209584fc9e8981265d3af67722034','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='audit-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/audit19.json'))=='72f451894c27c16543398829e5d847721eb3b153ffbf80f133253e2fff6f156a','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='prism-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/prism18.json'))=='b24c1c4900ff1a8a6bd3db09f0f446d51004e0a3e6f1aa714c35228b352f7ec1','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='atlas-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/atlas17.json'))=='c60e92d5c833cb2827ceb71ee2711283321bc8c5541fa322d45de92b719305ab','AGENT_SCOPE_CORPUS_CHANGED')
        elif a.package=='calendar-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/calendar16.json'))=='ad020c64011165af55fb18ac0c51f7867165d620edff6c0be275804e346e7a46','AGENT_SCOPE_CORPUS_CHANGED')
        if a.package=='scope-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/scope15.json'))=='7d8f932d6d92b5e423cfb20c7bd41aa8df497003c5360822a42b742793948e04','AGENT_SCOPE_CORPUS_CHANGED')
        if a.package=='typed-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/typed14b.json'))=='073960917f49b54aba1f7014821cca6de4f8d327d2c5b50cc57d4dbaf316b4ae','AGENT_TYPED_CORPUS_CHANGED')
        if a.package=='memory-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/memory13.json'))=='18fc253d8be14774b9c16af4cdd8b661a1147b67751097d285f4a60a6509accc','AGENT_MEMORY_CORPUS_CHANGED')
        if a.package=='context-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/context12.json'))=='bf828cdb60d0a83224479d6470566216e43b4f4a851a3d47466ec0f8d5b5fad3','AGENT_CONTEXT_CORPUS_CHANGED')
        if a.package=='independent-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/independent11.json'))=='529b1cb2ce0b2c7fae080f6b9ec6148cb4eb5fadabfe7cc86cfc89085a968e1c','AGENT_INDEPENDENT_CORPUS_CHANGED')
        if a.package=='evidence-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/reason10.json'))=='9d61b2d6293ebbc7e678a99ce3321f3028d6515d03b07412d21e061d969b161f','AGENT_EVIDENCE_CORPUS_CHANGED')
        if a.package=='authority-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/authority09.json'))=='505214ffeda86e7719239620586e9b9b845e2d1ae8af64de54dafae202e75e01','AGENT_AUTHORITY_CORPUS_CHANGED')
        if a.package=='route-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/route08.json'))=='471d9340a18db352fe0f855dc865bf8ae62c4a1420ceb53607381ff8bdcadb86','AGENT_ROUTE_CORPUS_CHANGED')
        if a.package=='field-v1':need(self.meta['questionCorpusSha256']==sha(read(self.home/'tools/financial-agent-native/field07.json'))=='9ad9a2e0e29e0c11dba647db499803bf269cbf73ced590239f30330747faf3a5','AGENT_FIELD_CORPUS_CHANGED')
        if self.webDigest:need(self.node('web-policy',{})=={'digest':self.webDigest,'networkRequests':0},'AGENT_REVIEWED_FREE_WEB_REQUIRED')
        self.unit=self.meta['bound'];self.checks={}
    def active(self):need(self.pf.active_sha()==self.a.sha,'AGENT_CURRENT_STAGING_SHA_REQUIRED')
    def node(self,mode,obj):
        obj={**obj,'package':self.a.package};cmd=[*self.sidecar,mode]
        r=subprocess.run(cmd,cwd=self.home/'apps/api',env=ENV,input=json.dumps(obj).encode(),capture_output=True,timeout=125)
        if r.returncode:
            lines=r.stderr.decode(errors='replace').splitlines()
            if any('ERR_INVALID_PACKAGE_CONFIG' in line for line in lines):raise ValueError('AGENT_SIDECAR_PACKAGE_CONFIG_INVALID_OR_UNREADABLE')
            if any('ERR_MODULE_NOT_FOUND' in line for line in lines):raise ValueError('AGENT_SIDECAR_MODULE_NOT_AVAILABLE')
            raise ValueError(next((line for line in reversed(lines) if re.fullmatch(r'[A-Z][A-Z_0-9]{2,89}',line)),'AGENT_OPERATOR_HELPER_FAILED'))
        need(len(r.stdout)<2000000,'AGENT_REPORT_SIZE_LIMIT');return json.loads(r.stdout)
    def owner(self,account):
        e=account['email'].lower().encode().hex();q="BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+e+"','hex'),'UTF8'); ROLLBACK;"
        u=self.diag.run(['/usr/bin/docker','exec','-i',self.diag.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],q).strip()
        need(re.fullmatch(r'[A-Za-z0-9_-]{1,256}',u),'AGENT_SYNTHETIC_OWNER_UNPROVED');return u
    def resolve(self,ds):
        pinned=None
        if getattr(self,'matrixProfiles',False) and ds in ('standard_ledger','credit_ledger'):
            mod=load(q.with_name('matrix23-enroll.py'));v=mod.read_profile(sys.modules[__name__],self.a.sha,ds);acc=v['account']
            pinned=mod.eligible_owner(self,ds,acc);need(pinned==v['userId'],'MATRIX_ACTUAL_OWNER_CHANGED')
        else:acc=self.pf.dataset_account(ds)
        need(acc['dataSet']==ds,'AGENT_DATASET_CHANGED')
        # The native deployment writes NEXT_ALL to a systemd drop-in, not
        # necessarily finance-api.env. Require the running process's proved
        # health response, never infer access by inspecting a secret-filled env.
        need(self.nextAllVerified,'AGENT_NEXT_PROFILE_REQUIRED')
        self.accounts[ds]=acc;self.owners[ds]=pinned if pinned is not None else self.owner(acc);return self.owners[ds]
    def inventory(self,ds,**scope):
        u=self.resolve(ds);v=self.node('preflight',dict(userId=u,dataset=ds,dsn=self.env['DATABASE_URL'],source=self.source,price=self.price,cost=self.cost,monthly=self.monthly,slots=self.a.slots,capRub=self.a.max_rub,**scope))
        self.snap[ds]=v;return {k:v.get(k) for k in ('fixtureVerified','freeChats','remaining','availableAtoms','customerCapMinor','quoteAtoms','timezone','hasFiniteProjectCap','hasFiniteOwnerCommandCap','tariff','capFits')}
    def fix_empty_zone(self):
        ds='empty_workspace';self.active();self.acquire()
        marker=STATE/'active-trial.json'
        need(not marker.exists() or json.loads(read(marker)).get('closed') is True,'AGENT_OTHER_TRIAL_REQUIRES_RECONCILIATION')
        u=self.resolve(ds);acc=self.accounts[ds]
        need(all(self.resolve(d)!=u for d in ALLOWED if d!=ds),'AGENT_SYNTHETIC_OWNERS_NOT_DISTINCT')
        # Only the pinned Node source runs as the service user; no shell, API
        # key, model transport, job, permit, account creation or raw SQL input.
        body=dict(dsn=self.env['DATABASE_URL'],userId=u,email=acc['email'].lower(),dataset=ds)
        helper=q.with_name('registered_empty_zone.mjs');source=read(helper,32768).decode()
        need(self.sidecar[-1]=='src/analyzer-native-agent-cli.ts','AGENT_SIDECAR_SCOPE_CHANGED')
        r=subprocess.run([*self.sidecar[:-1],'--input-type=module','-e',source,'CASHNEURO_REGISTERED_EMPTY_TIMEZONE'],cwd=self.home/'apps/api',env=ENV,input=json.dumps(body).encode(),capture_output=True,timeout=45)
        if r.returncode:raise ValueError(next((v for v in reversed(r.stderr.decode(errors='replace').splitlines()) if re.fullmatch(r'[A-Z][A-Z_0-9]{2,79}',v)),'AGENT_FIXTURE_TIMEZONE_NOT_CONFIRMED'))
        receipt=json.loads(r.stdout);need(receipt.get('outcome') in ('already_correct','initialized','fixed_device_following','corrected_synthetic_timezone') and receipt.get('timezone')=='Europe/Moscow' and receipt.get('followsDevice') is False and receipt.get('profileWrites') in (0,1) and receipt.get('financialWrites')==receipt.get('paidCalls')==0,'AGENT_FIXTURE_TIMEZONE_NOT_CONFIRMED')
        self.active();show({'dataset':ds,**receipt});v=self.inventory(ds);show({'dataset':ds,'state':'ready' if v['capFits'] else 'limit_below_largest_scenario',**v,'paidCallsAdded':0})
        return v['capFits']
    def chat_room(self,ds):
        # Cheap early preflight only. Normal snapshot/seal/budget checks still
        # run again before a permit and immediately before each actual group.
        e=self.resolve(ds).encode().hex()
        sql="""BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL statement_timeout='5s';
        WITH o AS (SELECT user_id FROM commerce.account_directory WHERE status='active' AND user_id=convert_from(decode('%s','hex'),'UTF8'))
        SELECT json_build_object('owners',(SELECT count(*) FROM o),'used',(SELECT count(*) FROM finance.analyzer_chat JOIN o USING(user_id)),
        'pending',(SELECT count(*) FROM finance.analyzer_task_request JOIN o USING(user_id) WHERE state='pending'),
        'holds',(SELECT count(*) FROM commerce.ai_cost_reservation JOIN o USING(user_id) WHERE state IN ('reserved','unknown')));ROLLBACK;"""%e
        return json.loads(self.diag.run(['/usr/bin/docker','exec','-i',self.diag.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],sql))
    def capacity(self,ds,remaining):
        self.inventory(ds,remainingIds=remaining);return int(self.snap[ds]['availableAtoms'])
    def evidence(self,preferred=None):
        gate=self.ctl.root_request('offline status '+self.a.sha)
        need(gate.get('phase')=='passed' and gate.get('sha')==self.a.sha and gate.get('completedBatches')==gate.get('batches')==7 and gate.get('checks')==2220,'AGENT_EXACT_OFFLINE_GATE_REQUIRED')
        d=Path('/var/lib')/('cashneuro-staging-tests-'+self.a.sha);base=d.resolve();need(base in (d,Path('/var/lib/private')/d.name),'AGENT_OFFLINE_PATH_INVALID')
        outer=os.open(base,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            for name in sorted(os.listdir(outer)):
                if not re.fullmatch('[a-f0-9]{64}',name):continue
                try:child=os.open(name,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=outer)
                except OSError:continue
                try:
                    try:fd=os.open('http.evidence.json',os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=child)
                    except OSError:continue
                    with os.fdopen(fd,'rb') as f:
                        st=os.fstat(f.fileno())
                        if not stat.S_ISREG(st.st_mode) or st.st_nlink!=1 or not 1<=st.st_size<=16000000:continue
                        raw=f.read(st.st_size+1)
                        if len(raw)!=st.st_size:continue
                finally:os.close(child)
                digest=sha(raw)
                if preferred and preferred!=digest:continue
                try:v=json.loads(raw)
                except ValueError:continue
                if v.get('commit')!=self.a.sha or v.get('planned')!=2220 or v.get('status')!='PASS':continue
                need(self.node('evidence',{'sha':self.a.sha,'evidence':v})=={'verified':True,'planned':2220},'AGENT_OFFLINE_RECEIPT_INVALID')
                return digest
        finally:os.close(outer)
        raise ValueError('AGENT_EXACT_OFFLINE_EVIDENCE_REQUIRED')
    def acquire(self):
        private(STATE);private(STATE/self.a.sha);private(self.file.parent.parent);private(self.file.parent)
        # One operator may issue unretired permits on this native lane. The
        # trial's immutable state prevents a repeated shell command paying twice.
        f=os.open(STATE/'campaign.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
        try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:os.close(f);raise ValueError('AGENT_OTHER_OPERATOR_ACTIVE')
        self.lock=f
    def save(self,v):write(self.file,v);self.state=v
    def cancelled(self):return os.path.lexists(self.file.parent/'cancelled.json')
    def http(self,j,path,body=None):
        ds=j['ds'];acc=self.accounts.get(ds)
        if not acc:self.resolve(ds);acc=self.accounts[ds]
        jar=self.cookies.setdefault(ds,{})
        def req(p,b=None,method='POST',ids=()):
            return self.bridge.bridge_http({'op':'http','method':method,'path':p,'body':b},j['run'],set(ids),acc,jar,lambda i:need(i in ids,'AGENT_REQUEST_UNAUTHORIZED'))
        if not jar:
            reply=req('/auth/sign-in/email');need(reply['status']==200,'AGENT_SYNTHETIC_LOGIN_REQUIRED')
            sess=req('/session',method='GET');need(sess['status']==200 and json.loads(sess['body']).get('email','').lower()==acc['email'].lower(),'AGENT_SYNTHETIC_SESSION_CHANGED')
        reply=req(path,body,ids=[body['id']] if path=='/finance/analyzer-task' else ())
        if reply['status']!=200:
            # Status and fixed operation only; response bodies may be private.
            op={'/finance/analyzer-chat':'CHAT','/finance/analyzer-task':'TASK'}[path]
            n=reply['status'];raise ValueError('AGENT_'+op+'_HTTP_'+(str(n) if type(n)is int and 100<=n<=599 else 'INVALID')+'_NO_RESEND')
        return json.loads(reply['body'])
    def renew(self,ds):
        try:self.inventory(ds);return
        except ValueError as e:
            if str(e)!='AGENT_SYNTHETIC_SEAL_NOT_READY':raise
        from hashlib import sha256
        u=self.resolve(ds);name={'standard_ledger':'standard-ledger','goal_history':'goal-history','credit_ledger':'credit-ledger'}.get(ds)
        need(name,'AGENT_EXISTING_SEAL_REQUIRED');dest=PERMITS/(name+'-'+sha256(u.encode()).hexdigest()+'.json');old=dest if dest.exists() else PERMITS/(name+'.json')
        controller=load(OPS/'scripts/staging-operations/release.py')
        with controller.lock():
            self.active();raw=read(old,16384);reference=json.loads(raw);need(reference.get('userId')==u,'AGENT_EXISTING_SEAL_REQUIRED')
            proof=self.node('renew',dict(userId=u,dsn=self.env['DATABASE_URL'],source=self.source,dataset=ds))
            need(proof['oldHash']==reference.get('snapshotSha256') and proof['fresh'].get('userId')==u and read(old,16384)==raw,'AGENT_FROZEN_DATASET_CHANGED')
            write(dest,proof['fresh'],exclusive=not dest.exists(),public=True)
        self.inventory(ds);show({'dataset':ds,'renewal':'SAME_SYNTHETIC_DATA_CONFIRMED','databaseWrites':0,'paidCalls':0})
    def prepare(self,j,picks):
        self.active();snap=self.inventory(j['ds'],ids=j['cases'],chatIds=[c['id'] for c in j['chats']]);ds=j['ds'];v=self.snap[ds];need(self.state['fixtures'][ds]==[self.owners[ds],v['generation'],v['dataRevision'],v['globalRevision'],v['sealSha256'],v['parentScope'],v['budgetCohort']],'AGENT_FROZEN_DATASET_CHANGED')
        for c in j['chats']:
            v=self.http(j,'/finance/analyzer-chat',{'create':True,'id':c['id']});need(v.get('id')==c['id'] and re.fullmatch(r'[a-f0-9-]{36}',v.get('chatEpoch','')),'AGENT_TEST_CHAT_NOT_READY');c['epoch']=v['chatEpoch']
        now=dt.datetime.now(dt.timezone.utc);j['permit']=self.node('draft',dict(webPolicySha256=self.webDigest,campaignId=self.state['campaignId'],campaignStartsAt=self.state['campaignStartsAt'],campaignExpiresAt=self.state['campaignExpiresAt'],campaignCapRub=self.a.max_rub,ids=j['cases'],slots=self.a.slots,dataset=j['ds'],chats=j['chats'],userId=self.owners[j['ds']],runId=j['run'],sha=self.a.sha,source=self.source,price=self.price,capRub=j['remainingCapRub'],evidenceHash=self.state['evidence'],fixture=self.snap[j['ds']],startsAt=stamp(now),expiresAt=stamp(min(now+dt.timedelta(minutes=110),dt.datetime.fromisoformat(self.state['campaignExpiresAt'])))))
    def publish(self,j):
        self.active();need(not self.cancelled(),'AGENT_PAUSED');p=j['permit'];ds=j['ds']
        owner=self.owners.get(ds) or self.resolve(ds);picks=[next(s for s in self.cases[ds] if s['id']==name) for name in j['cases']]
        core.validate_root_plan(p,j,self.state,self.price,self.meta['bound'],picks,self.state['fixtures'][ds],owner,dt.datetime.now(dt.timezone.utc))
        need(not os.path.lexists(PERMITS/('authorization-'+p['runId']+'.json')) and not os.path.lexists(PERMITS/('paused-'+p['runId'])),'AGENT_PERMIT_COLLISION_OR_CANCEL')
        write(PERMITS/('agent-authorization-'+p['runId']+'.json'),p,True,True)
    def send(self,j,c,id,t):
        self.active();p=j['permit'];need(not self.cancelled() and dt.datetime.now(dt.timezone.utc)<dt.datetime.fromisoformat(p['expiresAt']),'AGENT_PAUSED_OR_EXPIRED')
        return self.http(j,'/finance/analyzer-task',dict(id=id,chatId=c['id'],chatEpoch=c['epoch'],generation=p['generation'],globalRevision=p['globalRevision'],text=t['text']))
    def report(self,j):
        if self.a.mode!='status':self.active()
        p=j['permit'];return self.node('report',dict(userId=p['userId'],dsn=self.env['DATABASE_URL'],permit=p))
    def emit(self,r):show({'case':r['case'],'turn':r['turn'],'status':r['status'],'question':r['observed']['question'],'answer':r['observed']['answer'],'checks':r['checks'],'calls':r['observed']['calls'],'spentRub':str(core.D(r['observed']['spentAtoms'])/core.ATOM),'inputTokens':r['observed']['inputTokens'],'outputTokens':r['observed']['outputTokens'],'runtimeMs':r['observed']['runtimeMs'],'quality':r['quality'],'answerOrigin':r['observed'].get('answerOrigin'),'modelReceipts':[{k:b.get(k) for k in ('model','wireModel','priceVersion','state')} for b in r['observed'].get('slots',[])],'claimStats':r['observed'].get('claimStats'),'publicWebTransfers':r['webTransfers']})
    def retire(self,j):write(PERMITS/('paused-'+j['run']),1,True,True)
    def stop(self):
        for ds,jar in list(self.cookies.items()):
            if jar:
                try:self.bridge.bridge_http({'op':'http','method':'POST','path':'/auth/sign-out','body':{}},'00000000-0000-4000-8000-000000000001',set(),self.accounts[ds],jar,lambda _:None)
                except Exception:pass
def main():
    parser=argparse.ArgumentParser();parser.add_argument('mode',choices=['preflight','prepare-fixtures','fix-empty-zone','run','status','cancel','targeted-prepare','targeted-run','targeted-status','targeted-cancel','targeted-recover','targeted-focused','targeted-field','targeted-route','targeted-authority','targeted-evidence','targeted-independent','targeted-context','targeted-memory','targeted-typed','targeted-scope','targeted-calendar','targeted-atlas','targeted-prism','targeted-audit','targeted-choice','targeted-format','targeted-recipe','targeted-matrix']);parser.add_argument('sha');parser.add_argument('--package',choices=['smoke-v1','advice-v1','field-v1','route-v1','authority-v1','evidence-v1','independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1'],default='smoke-v1');parser.add_argument('--trial',default='first');parser.add_argument('--max-rub',required=True);parser.add_argument('--slots',type=int,default=3);parser.add_argument('--dataset',choices=['all',*ALLOWED],default='all');parser.add_argument('--confirm');parser.add_argument('--renew-existing-test-seals',action='store_true');parser.add_argument('--reviewed-free-public-search',action='store_true')
    parser.add_argument('--retain-prior-unknown',action='store_true'); a=parser.parse_args();need(re.fullmatch('[a-f0-9]{40}',a.sha) and re.fullmatch('[a-z][a-z0-9-]{0,40}',a.trial) and 1<=a.slots<=8,'AGENT_ARGUMENT_INVALID');core.atoms(a.max_rub)
    isTarget=a.mode.startswith('targeted-')
    a.recover=a.mode=='targeted-recover'
    if a.recover:need(a.trial=='diag-advice-05' and a.package=='advice-v1' and a.max_rub=='27.78' and a.slots==3 and a.dataset=='all' and a.confirm=='targeted-advice-v1' and a.retain_prior_unknown and not a.renew_existing_test_seals and not a.reviewed_free_public_search,'AGENT_RECOVERY_SCOPE_DENIED')
    if a.retain_prior_unknown:need(a.mode in ('targeted-prepare','targeted-run','targeted-recover') and ((a.trial,a.package)==('diag-smoke-10','smoke-v1') and core.atoms(a.max_rub)<=79330000000 or a.package=='advice-v1' and a.trial in ('diag-advice-01','diag-advice-02','diag-advice-03','diag-advice-04','diag-advice-05') and core.atoms(a.max_rub)<=(33050000000 if a.trial=='diag-advice-05' else 44860000000 if a.trial=='diag-advice-04' else 54140000000 if a.trial=='diag-advice-03' else 64600000000 if a.trial=='diag-advice-02' else 74060000000)) and a.slots==3 and a.confirm=='targeted-'+a.package,'AGENT_RETAINED_SCOPE_DENIED')
    focused=a.trial=='diag-advice-06'
    if focused:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-focused','targeted-status','targeted-cancel') and a.package=='advice-v1' and a.max_rub=='23.30' and a.slots==2 and a.dataset=='all' and not(a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-advice-v1'),'AGENT_FOCUSED_SCOPE_DENIED')
    matrix23=a.trial=='diag-matrix-23' or a.package=='matrix-v1' or a.mode=='targeted-matrix'
    recipe22=a.trial=='diag-recipe-22' or a.package=='recipe-v1' or a.mode=='targeted-recipe'
    format21=a.trial=='diag-format-21' or a.package=='format-v1' or a.mode=='targeted-format'
    choice20=a.trial=='diag-choice-20' or a.package=='choice-v1' or a.mode=='targeted-choice'
    audit19=a.trial=='diag-audit-19' or a.package=='audit-v1' or a.mode=='targeted-audit'
    prism18=a.trial=='diag-prism-18' or a.package=='prism-v1' or a.mode=='targeted-prism'
    atlas17=a.trial=='diag-atlas-17' or a.package=='atlas-v1' or a.mode=='targeted-atlas'
    calendar16=a.trial=='diag-calendar-16' or a.package=='calendar-v1' or a.mode=='targeted-calendar'
    scope15=a.trial=='diag-scope-15' or a.package=='scope-v1' or a.mode=='targeted-scope'
    typed14=a.trial=='diag-typed-14b' or a.package=='typed-v1' or a.mode=='targeted-typed'
    memory13=a.trial=='diag-memory-13' or a.package=='memory-v1' or a.mode=='targeted-memory'
    context12=a.trial=='diag-context-12' or a.package=='context-v1' or a.mode=='targeted-context'
    independent=a.trial=='diag-independent-11' or a.package=='independent-v1' or a.mode=='targeted-independent'
    evlane=a.trial=='diag-evidence-10' or a.package=='evidence-v1' or a.mode=='targeted-evidence'
    authority=a.trial=='diag-authority-09' or a.package=='authority-v1' or a.mode=='targeted-authority'
    route=a.trial=='diag-route-08' or a.package=='route-v1' or a.mode=='targeted-route'
    if matrix23:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-matrix','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-matrix-23','matrix-v1','50.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-matrix-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif recipe22:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-recipe','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-recipe-22','recipe-v1','32.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-recipe-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif format21:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-format','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-format-21','format-v1','32.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-format-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif choice20:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-choice','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-choice-20','choice-v1','26.50',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-choice-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif audit19:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-audit','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-audit-19','audit-v1','40.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-audit-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif prism18:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-prism','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-prism-18','prism-v1','45.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-prism-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif atlas17:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-atlas','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-atlas-17','atlas-v1','45.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-atlas-v1'),'AGENT_TYPED_SCOPE_DENIED')
    elif calendar16:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-calendar','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-calendar-16','calendar-v1','45.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-calendar-v1'),'AGENT_TYPED_SCOPE_DENIED')
    if scope15:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-scope','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-scope-15','scope-v1','60.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-scope-v1'),'AGENT_TYPED_SCOPE_DENIED')
    if typed14:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-typed','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-typed-14b','typed-v1','90.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-typed-v1'),'AGENT_TYPED_SCOPE_DENIED')
    if memory13:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-memory','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-memory-13','memory-v1','90.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-memory-v1'),'AGENT_MEMORY_SCOPE_DENIED')
    if context12:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-context','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-context-12','context-v1','45.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-context-v1'),'AGENT_CONTEXT_SCOPE_DENIED')
    if independent:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-independent','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-independent-11','independent-v1','60.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-independent-v1'),'AGENT_INDEPENDENT_SCOPE_DENIED')
    if evlane:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-evidence','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-evidence-10','evidence-v1','42.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-evidence-v1'),'AGENT_EVIDENCE_SCOPE_DENIED')
    if authority:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-authority','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-authority-09','authority-v1','60.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-authority-v1'),'AGENT_AUTHORITY_SCOPE_DENIED')
    if route:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-route','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-route-08','route-v1','60.00',3,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-route-v1'),'AGENT_ROUTE_SCOPE_DENIED')
    field=a.trial=='diag-field-07' or a.package=='field-v1' or a.mode=='targeted-field'
    if field:need(isTarget and not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and a.mode in ('targeted-field','targeted-status','targeted-cancel') and (a.trial,a.package,a.max_rub,a.slots,a.dataset)==('diag-field-07','field-v1','18.35',2,'all') and not (a.reviewed_free_public_search or a.retain_prior_unknown or a.renew_existing_test_seals) and (a.mode=='targeted-status' or a.confirm=='targeted-field-v1'),'AGENT_FIELD_SCOPE_DENIED')
    if isTarget and not focused and not field and not route and not authority and not evlane and not independent and not context12 and not memory13 and not typed14 and not scope15 and not calendar16 and not atlas17 and not prism18 and not audit19 and not choice20 and not format21 and not recipe22 and not matrix23:
        need(not installed and not hotfix and q==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' and (a.package=='smoke-v1' or a.package=='advice-v1' and a.trial in ('diag-advice-01','diag-advice-02','diag-advice-03','diag-advice-04','diag-advice-05') and core.atoms(a.max_rub)<=(33050000000 if a.trial=='diag-advice-05' else 44860000000 if a.trial=='diag-advice-04' else 54140000000 if a.trial=='diag-advice-03' else 64600000000 if a.trial=='diag-advice-02' else 74060000000) and (a.mode in ('targeted-status','targeted-cancel') or a.retain_prior_unknown)) and a.trial.startswith('diag-') and 1<=a.slots<=3 and core.atoms(a.max_rub)<=100*core.ATOM and a.dataset=='all' and not a.reviewed_free_public_search,'AGENT_TARGETED_SCOPE_DENIED')
        a.mode={'targeted-prepare':'prepare-fixtures','targeted-run':'run','targeted-recover':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
        if a.mode!='status':need(a.confirm=='targeted-'+a.package,'AGENT_EXPLICIT_TARGETED_OWNER_REQUIRED')
    elif matrix23:a.mode={'targeted-matrix':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif recipe22:a.mode={'targeted-recipe':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif format21:a.mode={'targeted-format':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif choice20:a.mode={'targeted-choice':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif audit19:a.mode={'targeted-audit':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif prism18:a.mode={'targeted-prism':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif atlas17:a.mode={'targeted-atlas':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif calendar16:a.mode={'targeted-calendar':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif scope15:a.mode={'targeted-scope':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif typed14:a.mode={'targeted-typed':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif memory13:a.mode={'targeted-memory':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif context12:a.mode={'targeted-context':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif independent:a.mode={'targeted-independent':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif evlane:a.mode={'targeted-evidence':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif authority:a.mode={'targeted-authority':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif route:a.mode={'targeted-route':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif field:a.mode={'targeted-field':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    elif focused:a.mode={'targeted-focused':'run','targeted-status':'status','targeted-cancel':'cancel'}[a.mode]
    else:need(not a.trial.startswith('diag-'),'AGENT_DIAGNOSTIC_TRIAL_SEPARATE')
    if hotfix:need(a.sha==HOTFIX_TARGET and a.mode in ('preflight','prepare-fixtures') and not a.reviewed_free_public_search,'AGENT_HOTFIX_READ_OR_FIXTURES_ONLY')
    if installed:
        need(a.sha==HOTFIX_TARGET,'AGENT_INSTALLED_RELEASE_CHANGED')
        lane=q.parent.parent.name
        need(lane=='maintenance' and a.mode in ('fix-empty-zone','preflight','prepare-fixtures') or lane=='campaign' and a.mode in ('run','status','cancel'),'AGENT_OPERATOR_LANE_DENIED')
    if a.mode=='fix-empty-zone':need(installed and a.dataset=='empty_workspace' and a.confirm=='fix-empty-zone' and not a.renew_existing_test_seals and not a.reviewed_free_public_search,'AGENT_REGISTERED_EMPTY_OWNER_REQUIRED')
    if not isTarget and a.mode in ('run','cancel','prepare-fixtures'):need(a.confirm==a.package,'AGENT_EXPLICIT_COMMAND_CONFIRM_REQUIRED')
    if a.mode=='cancel':
        need(os.geteuid()==0 and (Path(__file__).resolve()==RELEASES/a.sha/'tools/financial-agent-native/staging_owner.py' or installed and a.sha==HOTFIX_TARGET),'AGENT_TRUSTED_OPERATOR_REQUIRED')
        f=STATE/a.sha/a.package/a.trial/'campaign.json';st=json.loads(read(f));need((st['sha'],st['trial'],st['package'])==(a.sha,a.trial,a.package),'AGENT_CAMPAIGN_CHANGED')
        write(f.parent/'cancelled.json',{'cancelled':True},True)
        for j in st['jobs']:
            need(str(uuid.UUID(j['run']))==j['run'],'AGENT_FROZEN_CAMPAIGN_CHANGED');write(PERMITS/('paused-'+j['run']),1,True,True)
        show({'status':'CANCELLED_NO_NEW_DISPATCH','inFlightMustReconcile':True,'paidCallsAdded':0});return
    if isTarget:
        module=load(RELEASES/a.sha/'tools/financial-agent-native/targeted_owner.py')
        io=module.adapter(sys.modules[__name__],a);show({'classification':'DIAGNOSTIC_ONLY','formalAcceptance':False,'mode':a.mode})
    else:io=Native(a)
    datasets=ALLOWED if a.dataset=='all' else [a.dataset]
    try:
        if a.mode=='fix-empty-zone':
            if not io.fix_empty_zone():sys.exit(2)
            return
        if a.mode=='status':
            st=json.loads(read(io.file));need((st['sha'],st['trial'],st['package'])==(a.sha,a.trial,a.package),'AGENT_CAMPAIGN_CHANGED')
            result=[];allknown=True;project=[]
            for j in st['jobs']:
                r=io.report(j) if 'permit' in j else {'results':[],'modelCalls':0,'spentAtoms':'0','heldAtoms':'0'}
                unknown=any(x['state']=='uncertain' or x['state']=='unseen' and j['turns'].get(x['id'],{}).get('status')=='send_requested' for x in r['results']);allknown &= not unknown
                if 'projectSpentAtoms'in r:project.append((int(r['projectSpentAtoms']),int(r['projectHeldAtoms'])))
                result.append({k:r[k] for k in ('modelCalls','spentAtoms','heldAtoms')}|{'run':j['run'],'uncertain':unknown})
            totals=(sum(int(v['spentAtoms']) for v in result),sum(int(v['heldAtoms']) for v in result))
            allknown &= bool(not project or all(tuple(p)==totals for p in project))
            if os.path.lexists(io.file.parent/'cancelled.json') and allknown and all(int(v['heldAtoms'])==0 for v in result):
                io.acquire();marker=STATE/'active-trial.json'
                if marker.exists() and json.loads(read(marker)).get('trialPath')==str(io.file):write(marker,{'trialPath':str(io.file),'closed':True})
            show({'phase':'report',**({'inheritedEvaluated':16,'inheritedCalls':17,'inheritedRub':'5.262309285','reportedTotalsScope':'successor_only'} if st.get('recovery') else {}),'closed':st['closed'],'jobs':result,'modelCalls':sum(v['modelCalls'] for v in result),'spentRub':str(core.D(totals[0])/core.ATOM),'heldRub':str(core.D(totals[1])/core.ATOM),'reconciled':allknown,'privateReport':str(io.file),'formalAcceptance':False});return
        if focused or field or route or authority or evlane or independent or context12 or memory13 or typed14 or scope15 or calendar16 or atlas17 or prism18 or audit19 or choice20 or format21 or recipe22 or matrix23:
            rc=load(q.with_name('matrix23.py' if matrix23 else 'recipe22.py' if recipe22 else 'format21.py' if format21 else 'choice20.py' if choice20 else 'audit19.py' if audit19 else 'prism18.py' if prism18 else 'atlas17.py' if atlas17 else 'calendar16.py' if calendar16 else 'scope15.py' if scope15 else 'typed14.py' if typed14 else 'memory13.py' if memory13 else 'context12.py' if context12 else 'independent11.py' if independent else 'reason10.py' if evlane else 'authority09.py' if authority else 'route08.py' if route else 'field07.py' if field else 'focused06.py')).plan(sys.modules[__name__],io)
            if rc:sys.exit(rc)
            return
        if a.recover:
            rc=load(q.with_name('recovery05.py')).plan(sys.modules[__name__],io)
            if rc:sys.exit(rc)
            return
        evidence=None
        try:evidence=io.evidence(json.loads(read(io.file)).get('evidence') if a.mode=='run' and io.file.exists() else None)
        except Exception as e:show({'offline':'blocked',**diagnostic(e)})
        if a.mode in ('preflight','prepare-fixtures'):
            good=True
            if a.mode=='prepare-fixtures':
                need(a.renew_existing_test_seals,'AGENT_EXPLICIT_METADATA_RENEWAL_REQUIRED');io.acquire()
                marker=STATE/'active-trial.json'
                if a.retain_prior_unknown:
                    need(evidence,'AGENT_TARGETED_PROOF_REQUIRED');load(q.with_name('retained_liability.py')).handover(sys.modules[__name__],io,marker,True)
                else:need(not marker.exists() or json.loads(read(marker)).get('closed') is True,'AGENT_OTHER_TRIAL_REQUIRES_RECONCILIATION')
                for dataset in datasets:
                    if dataset=='empty_workspace':continue
                    try:io.renew(dataset)
                    except Exception as e:show({'dataset':dataset,'renewal':'blocked',**diagnostic(e)});good=False
            for ds in ALLOWED:
                try:
                    v=io.inventory(ds);good &= bool(v['capFits']);show({'dataset':ds,'state':'ready' if v['capFits'] else 'limit_below_largest_scenario',**v})
                except Exception as e:show({'dataset':ds,'state':'blocked',**diagnostic(e)});good=False
            good=bool(good and len(set(io.owners.values()))==4);show({'sha':a.sha,'package':a.package,'groups':io.meta['rows'],'offlineVerified':bool(evidence) and not isTarget,'allDatasetsReady':good,'publicResearch':'reviewed_free_source_no_fetch' if io.webDigest else 'disabled','paidCalls':0,'changedData':False})
            if isTarget:show({'targetedVerified':bool(evidence),'allDatasetsReady':good,'fullOfflineNotRequested':True,'formalAcceptance':False,'paidCalls':0})
            if not good or not evidence:sys.exit(2)
            return
        if isTarget:need(evidence,'AGENT_TARGETED_PROOF_REQUIRED')
        need(evidence,'AGENT_EXACT_OFFLINE_GATE_REQUIRED');io.acquire()
        if io.cancelled():raise ValueError('AGENT_CAMPAIGN_CANCELLED')
        marker=STATE/'active-trial.json'
        if a.retain_prior_unknown:load(q.with_name('retained_liability.py')).handover(sys.modules[__name__],io,marker,False)
        elif marker.exists():
            old=json.loads(read(marker));need(set(old)=={'trialPath','closed'} and (old['closed'] is True or old['trialPath']==str(io.file)),'AGENT_OTHER_TRIAL_REQUIRES_RECONCILIATION')
        if a.renew_existing_test_seals and not io.file.exists():
            for ds in datasets:
                if ds!='empty_workspace':io.renew(ds)
        if io.file.exists():
            st=json.loads(read(io.file));need(st['sha']==a.sha and st['capRub']==a.max_rub and st['slots']==a.slots and st['datasets']==datasets and st['manifest']==io.meta['manifestSha256'] and st['evidence']==evidence and st['package']==a.package and st['price']==io.price and st['source']==io.source and st['bound']==io.unit and st.get('webDigest')==io.webDigest,'AGENT_FROZEN_CAMPAIGN_CHANGED');io.state=st
        else:
            for ds in datasets:io.inventory(ds)
            st=core.new_state(a.sha,a.package,a.trial,a.max_rub,a.slots,datasets,io.meta['manifestSha256'],evidence);now=dt.datetime.now(dt.timezone.utc);st.update(webDigest=io.webDigest,campaignId=getattr(io,'retainedCampaign',None) or str(uuid.uuid4()),price=io.price,source=io.source,bound=io.unit,campaignStartsAt=stamp(now),campaignExpiresAt=stamp(now+dt.timedelta(hours=24)),fixtures={ds:[io.owners[ds],io.snap[ds]['generation'],io.snap[ds]['dataRevision'],io.snap[ds]['globalRevision'],io.snap[ds]['sealSha256'],io.snap[ds]['parentScope'],io.snap[ds]['budgetCohort']] for ds in datasets});io.save(st)
        write(marker,{'trialPath':str(io.file),'closed':False})
        unit=io.node('unit',dict(price=io.price))['quoteAtoms'];r=core.execute(st,io.cases,int(unit),io)
        turns=[t for j in st['jobs'] for t in j['turns'].values()];obs=[t['observed'] for t in turns if 'observed'in t]
        show({**r,'completedTurns':len(obs),'passedTurns':sum(t['status']=='PASS' for t in turns),'failedTurns':sum(t['status']=='FAIL' for t in turns),'dependentNotSent':sum(t['status']=='BLOCKED_DEPENDENCY' for t in turns),'serverOnlyTurns':sum(v['calls']==0 for v in obs),'modelTurns':sum(v['calls']>0 for v in obs),'modelCallsReconciled':sum(v['calls'] for v in obs),'inputTokens':sum(v['inputTokens'] for v in obs),'outputTokens':sum(v['outputTokens'] for v in obs),'spentRubReconciled':str(core.D(sum(int(v['spentAtoms']) for v in obs))/core.ATOM),'publicWebTransfers':sum(t.get('webTransfers',0) for t in turns),'capRub':a.max_rub,'privateReport':str(io.file)})
        if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):write(marker,{'trialPath':str(io.file),'closed':True})
        if r['status']!='FINISHED':sys.exit(4)
        if any(v=='FAIL' for v in st['closed'].values()):sys.exit(3)
    finally:io.stop()
if __name__=='__main__':
    try:main()
    except Exception as e:show({'status':'STOP_NO_BLIND_RETRY',**diagnostic(e),'formalAcceptance':False});sys.exit(2)
