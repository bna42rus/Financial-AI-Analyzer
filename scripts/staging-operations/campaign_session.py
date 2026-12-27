"""Private transport for one foreground synthetic campaign. No application endpoint.
Cookies never leave this client; neither its callers nor runner logs receive them.
The legacy sign-in path is deliberately separate, not emulated by this protocol."""
import contextlib,datetime as dt,hashlib,json,os,re,resource,signal,socket,stat,struct,threading,time,uuid
from pathlib import Path

ROOT=Path('/usr/local/lib/cashneuro-staging-operations-v1')
STATE=Path('/var/lib/cashneuro-native-model-dialogues')
PERMITS=Path('/etc/cashneuro-analyzer-acceptance')
PARENT=Path('/run/cashneuro-campaign-sessions')
VERSION='cashneuro-test-client-session/1'
FROZEN='e3097890a2c6b248ae8f2e02a1587cfe538567d8'
LIMIT=1800
HEAD=re.compile('[a-f0-9]{40}')
READ={('GET','/health'),('GET','/session'),('POST','/finance/analyzer-state'),
      ('POST','/finance/summary'),('POST','/finance/operations-page'),('POST','/finance/analyzer-context')}
WRITE={('POST','/finance/analyzer-chat'),('POST','/finance/analyzer-task'),('POST','/finance/operations-selection')}

def check(ok,code='STAGING_CAMPAIGN_SESSION_DENIED'):
    if not ok:raise ValueError(code)
def uid(x):return isinstance(x,str) and str(uuid.UUID(x))==x
def file(path,maxsize=16384):
    with os.fdopen(os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK),'rb') as f:
        st=os.fstat(f.fileno())
        check(stat.S_ISREG(st.st_mode) and st.st_uid==0 and st.st_nlink==1 and not st.st_mode&0o022 and 0<st.st_size<=maxsize)
        raw=f.read(maxsize+1);check(len(raw)==st.st_size);return raw
def blob(p):return json.loads(file(p))
def endpoint(sha):
    check(HEAD.fullmatch(sha) and sha!=FROZEN);return PARENT/(sha+'.sock')
def markerpath(sha,run):
    check(HEAD.fullmatch(sha) and uid(run));return STATE/sha/run/'session-mode.json'
def marker(sha,run):
    p=markerpath(sha,run)
    if not os.path.lexists(p):return False
    private_tree(p.parent);check(not p.parent.stat().st_mode&0o077 and blob(p)==dict(version=VERSION,run=run,sha=sha));return True
def frame(sock,data):
    buf=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()+b'\n';check(len(buf)<=1048576)
    sock.sendall(buf)
def read(sock,n):
    with sock.makefile('rb') as f:r=f.readline(n+1)
    check(0<len(r)<=n and r.endswith(b'\n'));return json.loads(r)
def peer(sock):return struct.unpack('3i',sock.getsockopt(socket.SOL_SOCKET,socket.SO_PEERCRED,struct.calcsize('3i')))
def expected_peer(pid,req):
    # The unprivileged JS receives an inherited pipe to its native parent, not
    # the named capability. Only that specific fixed, root-owned native role
    # may use the listener; before-grant cannot invoke worker operations.
    run,sha,stage=req['run'],req['sha'],req['stage'];check(uid(run) and HEAD.fullmatch(sha))
    proc=Path('/proc')/str(pid);check((proc/'exe').resolve()==Path('/usr/bin/python3').resolve())
    args=(proc/'cmdline').read_bytes().split(b'\0')[:-1]
    check(len(args)>=4 and args[0]==b'/usr/bin/python3' and args[1] in (b'-I',b'-IB'))
    if stage=='before_grant':
        check(len(args)==7 and args[2]==os.fsencode(ROOT/'scripts/staging-operations/authorize-acceptance.py')
            and args[3]==b'approve-campaign-child' and args[4]==os.fsencode(STATE/sha/run/'draft.json') and args[5]==os.fsencode(STATE/sha/'offline.json')
            and re.fullmatch(rb'/run/cashneuro-dialogue\.[a-zA-Z0-9]{8}/operator\.py',args[6]))
    else:
        check(stage in ('before_worker','worker') and args[2:]==[os.fsencode(ROOT/'scripts/staging-operations/paid.py'),run.encode()])
def private_tree(path):
    for d in [path,*path.parents]:
        st=d.lstat();check(stat.S_ISDIR(st.st_mode) and st.st_uid==0 and not st.st_mode&0o022)
def rpc(sha,run,stage,op):
    check(marker(sha,run) and stage in ('before_grant','before_worker','worker'))
    p=endpoint(sha);private_tree(p.parent);st=p.lstat()
    check(stat.S_ISSOCK(st.st_mode) and st.st_uid==0 and not st.st_mode&0o077)
    with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as s:
        s.settimeout(195);s.connect(str(p));check(peer(s)[1]==0)
        frame(s,dict(version=VERSION,sha=sha,run=run,stage=stage,request=op))
        result=read(s,1048576)
        if 'failure' in result:raise ValueError(result['failure'] if re.fullmatch('(?:STAGING_|PREFLIGHT_|ROUTING_)[A-Z0-9_]{2,85}',str(result['failure'])) else 'STAGING_CAMPAIGN_SESSION_DENIED')
        check(result.get('cookies')==[] and set(result)=={'body','cookies','status'});return result

class Host:
    def __init__(self,sha,owners,account_for,http,clock=time.monotonic,validate_owner=None):
        self.sha=sha;self.owners=owners.copy();self.account_for=account_for;self.http=http;self.clock=clock;self.validate_owner=validate_owner
        self.sessions={};self.scope=None;self.guard=threading.RLock();self.closed=False
    def bind(self,draft,scenarios,titles,request_titles=None):
        with self.guard:
            run=draft['runId'];ds=draft['dataset'];ids={q['id']:q['questionSha256'] for q in draft['requests']}
            check(uid(run) and ds in ('empty_workspace','standard_ledger','goal_history') and self.owners.get(ds)==draft['userId']
               and len(ids)==len(draft['requests']) and 1<=len(ids)<=25 and all(uid(i) and re.fullmatch('[a-f0-9]{64}',h) for i,h in ids.items()))
            names=set(titles);check(0<len(names)==len(scenarios)<=len(ids) and isinstance(request_titles,list) and len(request_titles)==len(ids) and set(request_titles)==names)
            if self.scope and self.scope['draft']==draft:return
            self.scope=dict(draft=draft,ids=ids,titles=names,per_id=dict(zip(ids,request_titles)),chats={},seen=set())
    def verified(self,account,ctx,run,stage,force):
        ds=ctx['draft']['dataset'];now=self.clock()
        if ds not in self.sessions:self.sessions[ds]={'end':now+LIMIT,'cookies':{},'blocked':False}
        s=self.sessions[ds];check(not s['blocked'] and now<s['end'],'STAGING_CAMPAIGN_SESSION_EXPIRED')
        if 'email' in s:check(s['email']==account['email'].lower(),'ROUTING_ACCOUNT_MISMATCH')
        else:s['email']=account['email'].lower()
        if self.validate_owner and (force or s.get('bound')!=(run,stage)):self.validate_owner(ds,account)
        def local(method,path,body=None):
            return self.http({'op':'http','method':method,'path':path,'body':body},run,set(),account,s['cookies'],lambda _:check(False))
        try:
            if not s['cookies']:
                # Exactly one ordinary password sign-in per owner per client; do
                # not issue a second login for an expired/invalid/failed session.
                check(not s.get('logged'));s['logged']=True
                r=local('POST','/auth/sign-in/email');check(r['status']!=429,'PREFLIGHT_HTTP_SIGN_IN_RATE_LIMITED')
                check(r['status']==200 and json.loads(r['body']).get('status')=='authenticated' and bool(s['cookies']),'STAGING_CAMPAIGN_LOGIN_FAILED')
            if not force and s.get('bound')==(run,stage):return s,None # the application itself still validates every request
            r=local('GET','/session');check(r['status']==200,'STAGING_CAMPAIGN_SESSION_REVOKED');v=json.loads(r['body'])
            check(v.get('scope')=='active' and 'finance' in v.get('capabilities',[]) and v.get('email','').lower()==account['email'].lower(),'ROUTING_ACCOUNT_MISMATCH')
            s['bound']=(run,stage);return s,r
        except BaseException:s['blocked']=True;raise
    def handle(self,req):
        with self.guard:
            check(not self.closed and set(req)=={'version','run','sha','stage','request'} and req['version']==VERSION and req['sha']==self.sha)
            c=self.scope;check(c is not None and req['run']==c['draft']['runId'])
            dp=c['draft'];run=dp['runId'];p=req['request'];stage=req['stage'];check(stage in ('before_grant','before_worker','worker') and isinstance(p,dict))
            check(set(p)<={'op','method','path','body','cookie'} and p.get('op')=='http' and p.get('cookie') in ('',None))
            pair=(p.get('method'),p.get('path'));body=p.get('body');path=pair[1]
            check(pair in READ or stage=='worker' and pair in WRITE)
            check(dt.datetime.now(dt.timezone.utc)<dt.datetime.fromisoformat(dp['expiresAt']),'STAGING_CAMPAIGN_SESSION_EXPIRED')
            check(not os.path.lexists(PERMITS/('paused-'+run)),'STAGING_PAID_REQUEST_NOT_APPROVED')
            if stage!='before_grant':check(blob(PERMITS/('authorization-'+run+'.json'))==dp,'STAGING_PAID_REQUEST_NOT_APPROVED')
            if pair in READ:
                check((pair[0]=='GET' and body is None) or (path=='/finance/analyzer-state' and body=={})
                    or (path=='/finance/summary' and body=={'compact':True}) or (path=='/finance/operations-page' and body=={'limit':1})
                    or (path=='/finance/analyzer-context' and type(body) is dict and set(body)=={'generation'}))
            elif path=='/finance/analyzer-chat':
                check(type(body) is dict and uid(body.get('id')))
                cid=body['id']
                if set(body)=={'id','create'}:
                    check(body['create'] is True and cid not in c['chats'] and len(c['chats'])<len(c['titles']))
                    c['chats'][cid]=None
                else:
                    check(set(body)=={'id','title'} and cid in c['chats'] and c['chats'][cid] is None and body['title'] in c['titles'] and body['title'] not in c['chats'].values())
                    c['chats'][cid]=body['title']
            elif path=='/finance/analyzer-task':
                check(type(body) is dict and set(body)=={'id','chatId','chatEpoch','generation','globalRevision','text'} and body.get('id') in c['ids'] and body['id'] not in c['seen'] and c['chats'].get(body.get('chatId'))==c['per_id'][body['id']]
                      and isinstance(body.get('text'),str) and hashlib.sha256(body['text'].encode()).hexdigest()==c['ids'][body['id']])
            elif path=='/finance/operations-selection':
                check(type(body) is dict and set(body)=={'generation','revision','query'} and type(body['query']) is dict and set(body['query'])=={'filter'})
            account=self.account_for(dp['dataset']);check(account['dataSet']==dp['dataset'])
            s,session=self.verified(account,c,run,stage,path in ('/session','/finance/analyzer-task'))
            if path=='/session':return session
            def record(rid):
                check(rid in c['ids'] and rid not in c['seen']);c['seen'].add(rid)
            r=self.http(p,run,set(c['ids']),account,s['cookies'],record)
            if r['status'] in (401,403,429):s['blocked']=True
            return r
    def stop(self):
        with self.guard:
            self.closed=True;self.scope=None;uncertain=0
            for ds,s in self.sessions.items():
                try:
                    if s['cookies']:
                        r=self.http({'op':'http','method':'POST','path':'/auth/sign-out','body':{}},'',set(),self.account_for(ds),s['cookies'],lambda _:check(False))
                        uncertain+=int(r.get('status')!=200)
                except Exception:uncertain+=1 # Never transfer or relogin to attempt a logout.
                finally:s['cookies'].clear()
            self.sessions.clear();return uncertain
    @contextlib.contextmanager
    def listen(self):
        import ctypes
        check(os.geteuid()==0);resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        check(ctypes.CDLL(None).prctl(4,0,0,0,0)==0) # PR_SET_DUMPABLE: no secret-bearing core
        p=endpoint(self.sha);p.parent.mkdir(mode=0o700,exist_ok=True);private_tree(p.parent)
        check(not p.parent.stat().st_mode&0o077)
        # Caller owns the exclusive campaign lock. Never unlink a live listener.
        if os.path.lexists(p):
            st=p.lstat();check(stat.S_ISSOCK(st.st_mode) and st.st_uid==0)
            with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as probe:
                try:probe.connect(str(p))
                except ConnectionRefusedError:p.unlink()
                else:raise ValueError('STAGING_CAMPAIGN_CLIENT_ALREADY_RUNNING')
        with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as sock:
            sock.bind(str(p));os.chmod(p,0o600);sock.listen(3);sock.settimeout(.25)
            halt=threading.Event()
            def serve():
                while not halt.is_set():
                    try:c,_=sock.accept()
                    except TimeoutError:continue
                    with c:
                        try:
                            c.settimeout(8);pid,user,_=peer(c);check(user==0);req=read(c,33000);expected_peer(pid,req);v=self.handle(req)
                        except Exception as e:
                            msg=str(e);v={'failure':msg if re.fullmatch('(?:STAGING_|PREFLIGHT_|ROUTING_)[A-Z_0-9]{2,80}',msg) else 'STAGING_CAMPAIGN_SESSION_UNAVAILABLE'}
                        try:frame(c,v)
                        except OSError:pass
            thread=threading.Thread(target=serve,name='bounded-staging-session',daemon=True);thread.start()
            def disconnect(*_):raise KeyboardInterrupt
            saved={sig:signal.signal(sig,disconnect) for sig in (signal.SIGHUP,signal.SIGTERM)}
            try:yield self
            finally:
                try:
                    halt.set();thread.join();uncertain=self.stop()
                    if uncertain:print(json.dumps({'phase':'LOCAL_SESSIONS_CLEARED','serverLogoutsUnconfirmed':uncertain}),flush=True)
                finally:
                    p.unlink(missing_ok=True)
                    for sig,handler in saved.items():signal.signal(sig,handler)

def relay_preflight(root,sha,run,stage,account,accounting,worker,env):
    """Unprivileged preflight sees only bounded API projections; no password,
    session cookie or named socket access. Preserve the full native JS gate."""
    import subprocess
    check(stage in ('before_grant','before_worker') and marker(sha,run))
    source=Path('/srv/cashneuro/staging/backend-releases')/sha;private_tree(source)
    return run_preflight(source,account,accounting,worker,env,lambda op:rpc(sha,run,stage,op))
def run_preflight(source,account,accounting,worker,env,request):
    import subprocess
    a={k:account[k] for k in ('email','dataSet','chatSlots')}
    left,right=socket.socketpair()
    with left,right:
        cmd=['/usr/bin/node','--experimental-transform-types',str(source/'scripts/staging-ssh-preflight-worker.ts')]
        child=subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,pass_fds=(right.fileno(),),
            user=worker.pw_uid,group=worker.pw_gid,extra_groups=[],cwd='/',env={**env,'CASHNEURO_PREFLIGHT_SESSION_FD':str(right.fileno())})
        try:
            right.close();child.stdin.write(json.dumps({'account':a,'accounting':accounting}).encode());child.stdin.close();deadline=time.monotonic()+65
            with left.makefile('rb') as stream:
                while True:
                    remaining=deadline-time.monotonic();check(remaining>0);left.settimeout(remaining)
                    wire=stream.readline(33001)
                    if not wire:break
                    check(len(wire)<=33000 and wire.endswith(b'\n'))
                    op=json.loads(wire);check(isinstance(op,dict) and (op.get('method'),op.get('path')) in READ)
                    frame(left,request(op))
            child.wait(timeout=max(1,deadline-time.monotonic()));out=child.stdout.read(1024)
            if child.returncode:raise subprocess.CalledProcessError(child.returncode,cmd,output=out)
            return out
        finally:
            if child.poll() is None:child.kill();child.wait()
            child.stdout.close()
