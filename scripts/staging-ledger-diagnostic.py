"""One owner-confirmed synthetic smoke request; never formal acceptance. Run only from its installed root-owned release."""
import argparse
import datetime as dt
from decimal import Decimal
import fcntl
import hashlib
import http.client
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
import uuid

sys.dont_write_bytecode = True
ROOT = Path('/srv/cashneuro/staging/backend-releases')
PERMITS = Path('/etc/cashneuro-analyzer-diagnostics')
WORK = Path('/var/lib/cashneuro-ledger-diagnostics')
UNIT = 'cashneuro-staging-api@finance.service'
SCENARIO = 'weak-october-ledger'
ORIGIN = 'https://test.cashneuro.ru'
ENV = {'PATH':'/usr/local/bin:/usr/bin:/bin','LANG':'C.UTF-8'}
QUESTION = 'Сделай отдельные отчёты по расходам и доходам за октябрь 2026 года.'
ISO = lambda t: t.isoformat(timespec='milliseconds').replace('+00:00','Z')
MODEL = 'openai/gpt-oss-120b'


def require(value, code):
    if not value:
        raise ValueError(code)


def safe(path, directory=False, private=False):
    for p in [*reversed(path.parents), path]:
        st = p.lstat()
        require(st.st_uid==0 and not st.st_mode & 0o022 and
                (stat.S_ISDIR(st.st_mode) if p!=path or directory else stat.S_ISREG(st.st_mode) and st.st_nlink==1),
                'UNTRUSTED_PATH')
    require(not private or not path.stat().st_mode & 0o077, 'PRIVATE_PATH_REQUIRED')


def load(path):
    safe(path)
    spec=importlib.util.spec_from_file_location(path.stem.replace('-','_'),path)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m


def write(path, value, exclusive=False, mode=0o600):
    raw=(json.dumps(value,ensure_ascii=False)+'\n').encode()
    fd,temp=tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            os.fchmod(f.fileno(),mode);f.write(raw);f.flush();os.fsync(f.fileno())
        if exclusive: os.link(temp,path)
        else: os.replace(temp,path)
    finally:
        Path(temp).unlink(missing_ok=True)
    fd=os.open(path.parent,os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)


def active(sha):
    value=subprocess.check_output(['/usr/bin/systemctl','show',UNIT,'-p','ActiveState','-p','SubState','-p','WorkingDirectory','-p','MainPID'],env=ENV,text=True)
    props=dict(s.split('=',1) for s in value.splitlines())
    api=ROOT/sha/'apps/api'
    require(props.get('ActiveState')=='active' and props.get('SubState')=='running' and props.get('WorkingDirectory')==str(api)
            and Path('/proc',props['MainPID'],'cwd').resolve()==api,'ACTIVE_SHA_REQUIRED')


class Session:
    def __init__(self): self.cookies={}
    def request(self,path,body=None,grant=None,lifecycle=None):
        require(path in ['/health','/session','/auth/sign-in/email','/auth/sign-out','/finance/operations-page','/finance/operations-selection','/finance/summary','/finance/analyzer-state','/finance/analyzer-context','/finance/analyzer-chat','/finance/analyzer-diagnostic','/finance/analyzer-diagnostic-chat'],'DIAGNOSTIC_ROUTE_DENIED')
        require((grant is not None)==(path=='/finance/analyzer-diagnostic'),'DIAGNOSTIC_HEADER_REQUIRED')
        require((lifecycle is not None)==(path=='/finance/analyzer-diagnostic-chat') and not (grant and lifecycle),'DIAGNOSTIC_CHAT_ROUTE_DENIED')
        conn=http.client.HTTPConnection('127.0.0.1',3000,timeout=140 if grant else 15)
        try:
            headers={'Origin':ORIGIN,'Content-Type':'application/json','Cookie':'; '.join(f'{k}={v}' for k,v in self.cookies.items())}
            if lifecycle:headers['x-cashneuro-diagnostic-chat']=lifecycle
            if grant: headers['x-cashneuro-diagnostic-run']=grant
            conn.request('POST' if body is not None else 'GET',path,body=json.dumps(body,ensure_ascii=False,separators=(',',':')).encode() if body is not None else None,headers=headers)
            r=conn.getresponse();data=r.read(1_048_577)
            require(len(data)<=1_048_576,'RESPONSE_TOO_LARGE')
            for k,v in r.getheaders():
                if k.lower()=='set-cookie':
                    pair=v.split(';',1)[0].split('=',1)
                    if len(pair)==2:self.cookies[pair[0]]=pair[1]
            if r.status!=200:
                try:code=json.loads(data).get('code','')
                except ValueError:code=''
                raise ValueError(code if isinstance(code,str) and re.fullmatch('[A-Z][A-Z_0-9]{2,80}',code) else f'HTTP_{r.status}')
            return json.loads(data)
        finally: conn.close()


def sql(helper,q):
    return helper.run(['docker','exec','-i',helper.database(),'sh','-c','exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],q)


def rate_quote(settings):
    require(settings.get('realm')=='staging/finance' and settings.get('monthly',{}).get('version')=='cashneuro-staging-monthly/3'
            and settings['monthly'].get('limitRub','missing') is None,'STAGING_METERED_PROFILE_REQUIRED')
    price=settings['cost']['price']
    require(price['currency']=='RUB' and price['inputRubPerMillion']=='15.86' and price['outputRubPerMillion']=='61','CONFIGURED_TARIFF_CHANGED')
    return int((Decimal(price['inputRubPerMillion'])*131072+Decimal(price['outputRubPerMillion'])*2400)*1000)


def billing(cost,settings,email,j):
    raw=json.loads(sql(cost.account,cost.query(settings,[j['request']],account_email=email,diagnostic=j)))
    r=raw['requests'][0]
    rows=[{k:b.get(k) for k in ('slot','state','model','reportedModel','inputTokens','outputTokens','reservedAtoms','settledAtoms','priceVersion')} for b in r['billing']]
    held=int(r['heldAtoms']);spent=int(r['spentAtoms'])
    local=(r['requestFound'] and r['modelCalls']==0 and r['calls']==0 and not rows and held==0 and spent==0)
    ok=(r['requestFound'] and len(rows)==1 and rows[0]['slot']=='assistant_0' and rows[0]['state']=='settled'
        and rows[0]['reportedModel']==MODEL and rows[0]['model']==MODEL and r['modelCalls']==1 and r['calls']==1
        and held==0 and spent<=int(j['quote']) and spent>0 and int(rows[0]['reservedAtoms'])==int(j['quote'])
        and isinstance(rows[0]['inputTokens'],int) and isinstance(rows[0]['outputTokens'],int)
        and 0<=rows[0]['inputTokens']<=131072 and 0<=rows[0]['outputTokens']<=2400
        and spent==int((Decimal('15.86')*rows[0]['inputTokens']+Decimal('61')*rows[0]['outputTokens'])*1000))
    return {'receiptVerified':bool(ok or local),'providerExercised':bool(ok),'modelCalls':int(r['calls']),'inputTokens':r['inputTokens'],'outputTokens':r['outputTokens'],
            'settledRub':str(Decimal(spent)/10**9),'heldRub':str(Decimal(held)/10**9),'finalConfiguredCostRub':str(Decimal(spent)/10**9) if ok or local else None,'billing':rows}


def assertions(sess,response,labels,summary):
    checks=[]
    def check(name,expected,actual):checks.append({'check':name,'expected':expected,'actual':actual,'ok':expected==actual})
    answer=response.get('answer') or {};result=response.get('result') or {}
    check('status','completed',result.get('status') if result.get('status') in ('completed','clarification','limited','failed') else None)
    check('fresh',False,result.get('replayed') is True)
    check('no_proposal',False,'proposal' in answer)
    sections=(answer.get('report') or {}).get('sections',[]);require(isinstance(sections,list),'MALFORMED_REPORT')
    check('sections',2,len(sections))
    for i,(metric,amount,indexes) in enumerate([('expenses','610000',[1,2,3,4,8]),('income','4530000',[5,9])]):
        part=(sections[i] if i<len(sections) else {}).get('answer') or {}; q=part.get('query') or {}; f=q.get('filter') or {}
        for name,expected,val in [('metric',metric,q.get('metric')),('grouping','none',q.get('grouping')),('from','2026-10-01',f.get('from')),
                                  ('through','2026-10-31',f.get('through')),('totalMinor',amount,(part.get('analysis') or {}).get('value'))]:
            # Bound and redact anything not in the expected scalar field's alphabet.
            actual=val if isinstance(val,str) and re.fullmatch('[A-Za-z0-9_-]{1,30}',val) else None
            check(metric+'.'+name,expected,actual)
        ids=[]
        if all(c['ok'] for c in checks):
            value=sess.request('/finance/operations-selection',{'generation':summary['generation'],'revision':summary['revision'],'query':{'filter':{**f,'metric':metric}}})
            ids=sorted(labels.index(v)+1 if v in labels else -1 for v in value['operationIds'])
        check(metric+'.syntheticOperationLabels',indexes,ids)
    return checks


def command_cap(max_rub, confirmation, quote):
    # No unbounded/default opt-in; explicit scenario plus amount, or the interactive path.
    require(confirmation==SCENARIO and isinstance(max_rub,str),'EXPLICIT_CASE_AND_BUDGET_REQUIRED')
    amount=max_rub.strip().replace(',','.')
    require(re.fullmatch(r'(?:0|[1-9]\d?)(?:\.\d{1,9})?',amount),'OWNER_BUDGET_REQUIRED')
    cap=int(Decimal(amount)*10**9)
    require(quote<=cap<=10*10**9,'OWNER_BUDGET_INSUFFICIENT_OR_OVER_10')
    return cap


def verify_operator_location(file,release):
    installed=release/'scripts/staging-ledger-diagnostic.py'
    safe(file)
    if file==installed:return
    # Script-only delivery for the deployed, unmodified fd562c4 server. The
    # operator command verifies the new runner bytes inside a fresh root-only /run dir.
    require(release.name=='fd562c45c8b79b442a037a597459ac73507e982a' and
            file.name=='runner.py' and file.parent.parent==Path('/run') and
            re.fullmatch(r'cashneuro-smoke\.[A-Za-z0-9]{8}',file.parent.name),'INSTALLED_SCRIPT_REQUIRED')
    safe(file.parent,True,True)
    safe(installed)
    require(hashlib.sha256(installed.read_bytes()).hexdigest()=='ce256659f6850058ceb1e27821fa8935a4800327cde13542fdc6370d130ff7e0','DEPLOYED_RUNNER_CHANGED')


def execute():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('sha')
    g=parser.add_mutually_exclusive_group(required=True);g.add_argument('--run',action='store_true');g.add_argument('--quote',action='store_true');g.add_argument('--report',action='store_true')
    parser.add_argument('--max-rub');parser.add_argument('--confirm-run',choices=[SCENARIO])
    arg=parser.parse_args();sha=arg.sha
    by_command=arg.max_rub is not None or arg.confirm_run is not None
    require(not by_command or arg.run and arg.max_rub is not None and arg.confirm_run==SCENARIO,'EXPLICIT_CASE_AND_BUDGET_REQUIRED')
    require(os.geteuid()==0 and re.fullmatch('[a-f0-9]{40}',sha),'ROOT_AND_SHA_REQUIRED')
    release=ROOT/sha
    verify_operator_location(Path(__file__).absolute(),release);active(sha);os.umask(0o077)
    conf=Path('/etc/cashneuro/ai/assistant-staging.json');safe(conf,private=True)
    require(conf.stat().st_size<=65536,'INVALID_CONFIGURATION')
    settings=json.loads(conf.read_bytes());quote=rate_quote(settings);quoteRub=str(Decimal(quote)/10**9)
    print(json.dumps({'scope':'diagnostic_only_NOT_ACCEPTANCE','sha':sha,'dataset':'standard_ledger','scenario':SCENARIO,'requests':1,
          'maxWeakCalls':1,'strongCalls':0,'configuredModel':MODEL,'configuredPrice':settings['cost']['price'],
          'maxInputTokens':131072,'maxOutputTokens':2400,'maximumConfiguredRub':quoteRub,'ordinaryProjectLimitRub':None,
          'expected':{'expensesMinor':'610000','incomeMinor':'4530000'},'paidCallsByPreflight':0},ensure_ascii=False),flush=True)
    if arg.quote:return
    ops=load(release/'scripts/staging-ssh-preflight.py');cost=load(release/'scripts/diagnose-analyzer-cost-staging.py')
    a=ops.dataset_account('standard_ledger')
    WORK.mkdir(mode=0o700,exist_ok=True);safe(WORK,True,True)
    journal=WORK/(sha+'-'+SCENARIO+'.json')
    with os.fdopen(os.open(WORK/'lock',os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600),'r+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if journal.exists():
            safe(journal,private=True);j=json.loads(journal.read_text())
            print(json.dumps({'status':'PREVIOUS_RUN_NO_RESEND','requestId':j['request'],'runId':j['run'],'sha':sha,'previous':j.get('result',{'status':'NOT_CONFIRMED'}),'now':billing(cost,settings,a['email'],j)},ensure_ascii=False))
            return
        require(not arg.report,'NO_PRIOR_DIAGNOSTIC_RUN')
        require(sys.stdin.isatty(),'INTERACTIVE_OWNER_REQUIRED')
        print('Один диагностический запрос на синтетических данных. Платная отправка возможна только после подтверждения. Код не меняет обычную политику. Для нового релиза при необходимости продлевается только ранее проверенный синтетический снимок, без создания данных.',flush=True)
        if by_command:
            cap=command_cap(arg.max_rub,arg.confirm_run,quote)
        else:
            amount=input('Введите свой максимальный расход в рублях для этого ОДНОГО запроса (пусто — отменить): ')
            cap=command_cap(amount,SCENARIO,quote)
            require(input('Подтвердите 1 запрос с серверным потолком '+quoteRub+' ₽: введите ЗАПУСК: ').strip()=='ЗАПУСК','NOT_APPROVED')
        # Never seed, reseal a changed dataset or use a legacy pending seed.
        provision=release/'scripts/provision-analyzer-standard-staging.py';safe(provision)
        cmd=['/usr/bin/python3','-I',str(provision),'--sha',sha,'--dataset','standard_ledger','--account-stdin']
        def provision_mode(mode):
            return subprocess.run([*cmd,mode],input=(a['email']+'\n').encode(),capture_output=True,env=ENV,timeout=140)
        proof=provision_mode('--verify')
        if proof.returncode:
            require(proof.stdout.strip()==b'ACCEPTANCE_SEAL_NOT_READY','SYNTHETIC_VERIFICATION_FAILED')
            require(provision_mode('--renew-existing').returncode==0 and provision_mode('--verify').returncode==0,'SYNTHETIC_SEAL_NOT_RENEWED')
        active(sha)
        orig=json.loads(sql(cost.account,cost.query(settings,[],account_email=a['email'])))
        require(orig['accountFound'] and int(orig['heldAtoms'])==0,'UNRESOLVED_PRIOR_BILLING')
        emailhex=a['email'].encode().hex()
        owners=sql(cost.account,"BEGIN READ ONLY; SELECT user_id FROM commerce.account_directory WHERE status='active' AND lower(email)=convert_from(decode('"+emailhex+"','hex'),'UTF8'); ROLLBACK;").splitlines()
        require(len(owners)==1 and re.fullmatch('[A-Za-z0-9_-]{1,256}',owners[0]),'SYNTHETIC_ACCOUNT_CHANGED')
        sess=Session();permitPath=None;began=None;j=None
        try:
            health=sess.request('/health');require(health.get('profile')=='finance' and health.get('analyzerNext')=='all-staging' and health.get('models',{}).get('weak')=='ready','STAGING_NOT_READY')
            auth=sess.request('/auth/sign-in/email',{'email':a['email'],'password':a['password']})
            session=sess.request('/session');require(auth.get('status')=='authenticated' and session.get('scope')=='active' and 'finance' in session.get('capabilities',[]) and session.get('email','').lower()==a['email'].lower(),'WRONG_SESSION')
            state=sess.request('/finance/analyzer-state',{});seal=state.get('syntheticAcceptance') or {}
            summary=sess.request('/finance/summary',{'compact':True}); ctx=sess.request('/finance/analyzer-context',{'generation':summary['generation']})
            require(state.get('syntheticStrongEligible') is True and seal.get('dataSet')=='standard_ledger' and seal.get('workspaceTotal')==20 and
                    seal.get('generation')==summary['generation'] and seal.get('revision')==summary['revision'] and re.fullmatch('[a-f0-9]{64}',seal.get('sealSha256','')) and
                    isinstance(seal.get('labels'),list) and len(set(seal['labels']))==20 and len(seal['labels'])==20 and ctx.get('filter')=={},'STANDARD_SEAL_OR_SCOPE_CHANGED')
            run=str(uuid.uuid4());req=str(uuid.uuid4());chat=str(uuid.uuid4())
            opened=sess.request('/finance/analyzer-chat',{'id':chat,'create':True})
            body={'id':req,'chatId':chat,'chatEpoch':opened['chatEpoch'],'generation':summary['generation'],'globalRevision':ctx['revision'],'text':QUESTION}
            body_hash=hashlib.sha256(json.dumps(body,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
            now=dt.datetime.now(dt.timezone.utc)
            grant={'version':'cashneuro-staging-diagnostic/1','run':run,'request':req,'user':owners[0],'source':settings['sourceSha256'],'sha':sha,'bodyHash':body_hash,
                   'seal':seal['sealSha256'],'start':ISO(now),'end':ISO(now+dt.timedelta(minutes=4)),'capAtoms':str(cap)}
            PERMITS.mkdir(mode=0o755,exist_ok=True);safe(PERMITS,True);os.chmod(PERMITS,0o755)
            active(sha);j={**{k:grant[k] for k in ('run','request','user','start','end')},'quote':str(quote)}
            write(journal,j,exclusive=True)
            permitPath=PERMITS/(run+'.json');write(permitPath,grant,exclusive=True,mode=0o644)
            began=time.monotonic();response=sess.request('/finance/analyzer-diagnostic',body,grant=run)
            ms=round((time.monotonic()-began)*1000)
            checks=assertions(sess,response,seal['labels'],summary)
            after=sess.request('/finance/analyzer-state',{});checks.append({'check':'dataset_unchanged','expected':True,'actual':(after.get('syntheticAcceptance') or {}).get('sealSha256')==seal['sealSha256']})
            checks[-1]['ok']=checks[-1]['actual']
            b=billing(cost,settings,a['email'],j)
            status='PASS' if all(c['ok'] for c in checks) and b['receiptVerified'] else 'FAIL'
            result={'status':status,'kind':'diagnostic_only','sha':sha,'requestId':req,'runId':run,'question':QUESTION,'elapsedMs':ms,'checks':checks,'totals':b}
            write(journal,{**j,'result':result});print(json.dumps(result,ensure_ascii=False),flush=True)
            return 0 if status=='PASS' else 1
        except Exception as e:
            if j:
                code=str(e) if isinstance(e,ValueError) and re.fullmatch('[A-Z_0-9]{1,100}',str(e)) else 'NOT_CONFIRMED'
                result={'status':'STOP_NO_RETRY','code':code,'requestId':j['request'],'runId':j['run'],'elapsedMs':round((time.monotonic()-began)*1000) if began else None}
                try:result['totals']=billing(cost,settings,a['email'],j)
                except Exception:result['totals']=None
                write(journal,{**j,'result':result});print(json.dumps(result,ensure_ascii=False),flush=True)
                return 1
            raise
        finally:
            if permitPath:permitPath.unlink(missing_ok=True)
            if sess.cookies:
                try:sess.request('/auth/sign-out',{})
                except Exception:pass


if __name__=='__main__':
    try:sys.exit(execute() or 0)
    except Exception as e:
        msg=str(e)
        print(json.dumps({'status':'BLOCKED_NO_RETRY','code':msg if re.fullmatch('[A-Z0-9_]{2,100}',msg) else 'DIAGNOSTIC_PREFLIGHT_FAILED'}))
        sys.exit(1)
