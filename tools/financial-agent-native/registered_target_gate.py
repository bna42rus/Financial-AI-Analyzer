"""Staging-only targeted test proof. Only stdout of our isolated child is
accepted; never import caller-provided results or touch the formal offline lane."""
import datetime as dt,hashlib,json,os,re,secrets,socket,stat,subprocess,sys,tempfile
from pathlib import Path
DS=('empty_workspace','standard_ledger','goal_history','credit_ledger'); ROOT=Path('/srv/cashneuro/staging/backend-releases')
VERSION='cashneuro-agent-targeted-proof/1';CHECK='N: targeted diagnostic is loopback-only, distinct from formal authority and evidence, budgeted and idempotent'
NAMES=tuple('N: smoke-v2 public texts through owned API, evidence, follow-ups and replay: '+d for d in DS)+(CHECK,)
ENV={'LANG':'C.UTF-8','PATH':'/usr/bin:/bin','HOME':'/tmp','NODE_DISABLE_COLORS':'1','PGCONNECT_TIMEOUT':'5'}
def need(b,c):
 if not b:raise ValueError(c)
def digest(data):return hashlib.sha256(data).hexdigest()
BROAD_VERSION='cashneuro-advice-targeted-proof/6'
BROAD_NAMES=(CHECK,'B1: archived Flash continuation with a confirmed month goes from API to publication unchanged')+tuple('B1: registered advice conversations through isolated HTTP and PostgreSQL: '+d for d in DS)+tuple('B2: archived advisory actions, native values and scoped evidence: '+d for d in DS)+tuple('B3: publication and scope contract with prior live actions: '+d for d in DS)+tuple('B4: public advice and nonblocking trace: '+d for d in DS)+('B4: admin drilldown binds receipt to published chat with fresh admin proof','B5: completed public read is reused, length retains only verified evidence','B5: monthly alternatives use a common scoped flow and are not adopted','B6: scoped flow survives as context, not a balance or a new private read','B6: conditional recurring bases never bind capital and remain bound to observed period',)
FIELD_NAMES=tuple('F7: new independent advice questions through HTTP and PostgreSQL: '+d for d in ('standard_ledger','goal_history','credit_ledger'))+('B7: optional baseline is not an asserted opening or confirmed rate; intermediate totals remain available but are not appended',)
ROUTE_NAMES=('R8: independent context and routing through stock HTTP and PG18: standard_ledger', 'R8: independent context and routing through stock HTTP and PG18: goal_history', 'R8: independent context and routing through stock HTTP and PG18: credit_ledger', 'R8: candidate and planning reads cannot cross scope, opt-out or revisions', 'R8: unrelated connective cannot bind earlier private numbers')
def spec(pkg):
 if pkg=='matrix-v1':return tuple('M23: registered paired conversations over HTTP '+ds for ds in DS[1:])+('M23: actual fixture values and hidden expectations','M23b: true archived settled trial remains reconcilable, no slot reuse or new payment on retired lifetime'),36,'cashneuro-behaviour-matrix-proof/2'
 if pkg=='recipe-v1':return ('M22: registered recipes through HTTP and PG18','M22: publication and access boundaries','M22: 59 canonical records and recall paging'),6,'cashneuro-published-recipe-proof/1'
 if pkg=='format-v1':return ('M21: registered goal requests via HTTP','M21: registered credit requests via HTTP','M21: both archived actions and adjacent authority boundaries'),6,'cashneuro-typed-format-proof/1'
 if pkg=='choice-v1':return ('M20: goal questions via HTTP','M20: credit questions via HTTP','M20: guarded source selection'),6,'cashneuro-model-choice-proof/1'
 if pkg=='audit-v1':return ('M19: all registered goal questions on PG18','M19: registered credit questions on PG18','M19: contract boundaries, source navigation and honest scopes','M19: mixed read permissions and month ties'),17,'cashneuro-system-audit-proof/1'
 if pkg=='prism-v1':return ('P18: public goal conversations via HTTP','P18: public credit conversations via HTTP','P18: operand contract across all registered calculators','P18: ledger dimensions match their permitted scope','P18: archived months cannot authorize ordinary use or changed evidence'),20,'cashneuro-prism-tool-proof/2'
 if pkg=='atlas-v1':return ('A17: exact registered questions through ordinary HTTP','A17: closed memory and permissions','A17: funded portions and exact publication'),22,'cashneuro-advice-atlas-proof/1'
 if pkg=='calendar-v1':return ('W16: original questions through ordinary HTTP','W16: saved calendar boundaries and disclosure','W16: errors and access are not an empty schedule'),22,'cashneuro-advice-window-proof/1'
 if pkg=='scope-v1':return ('S15: registered credit dialogues through ordinary HTTP','S15: stable ordinal and visible financial basis','S15: named payment with a real saved obligation'),15,'cashneuro-advice-scope-proof/1'
 if pkg=='typed-v1':return tuple('T14: typed edits and scope through ordinary HTTP: '+d for d in ('standard_ledger','credit_ledger'))+('T14: objective constraints and conditional interpretations',),21,'cashneuro-advice-typed-proof/2'
 if pkg=='memory-v1':return tuple('M13: previous errors and independent dialogue memory via HTTP: '+d for d in ('standard_ledger','credit_ledger'))+('M13: context scope, freshness, revisions and bounded wire',),20,'cashneuro-advice-memory-proof/1'
 if pkg=='context-v1':return tuple('C12: bound messages through ordinary HTTP: '+d for d in ('standard_ledger','credit_ledger'))+('C12: controls do not widen authority or erase a comparison',),14,'cashneuro-advice-context-proof/1'
 if pkg=='independent-v1':return tuple('I11: independent original questions through HTTP: '+d for d in ('standard_ledger','credit_ledger'))+('I11C: unresolved comparison has neither a guessed year nor a wider ledger grant',),24,'cashneuro-advice-independent-proof/1'
 if pkg=='evidence-v1':return tuple('E10: scoped evidence and presentation: '+d for d in DS[1:]),8,'cashneuro-advice-evidence-proof/1'
 if pkg=='authority-v1':return tuple('A9: authority through HTTP: '+ds for ds in DS[1:])+('A9Q: actual zero rejects all new questions, preserves history, and restoration releases admission','A9C: older scoped percentage and year/quarter outcomes via current model-selected tools, not prefetched answers','A9C: calculator-only scalar questions across confirmed conversation roles remain free','A9C: model-selected continuation reads only disclosed same-chat facts and never assigns monthly flow as starting capital','A9C: old pending authority cannot buy a new action; completed reply stays immutable','A9C: narrower continuation never trades an established bank for a household sum, including unknown category'),11,'cashneuro-advice-authority-proof/1'
 if pkg=='route-v1':return ROUTE_NAMES,21,'cashneuro-advice-route-proof/1'
 if pkg=='field-v1':return FIELD_NAMES,8,'cashneuro-advice-field-proof/1'
 need(pkg in ('smoke-v1','advice-v1'),'TARGET_PACKAGE_INVALID')
 return (NAMES,14,VERSION) if pkg=='smoke-v1' else (BROAD_NAMES,28,BROAD_VERSION)
def verify(log,suites,pkg='smoke-v1'):
 expected_names,count,_=spec(pkg);n=len(expected_names)
 need(len(log)<=2_000_000,'TARGET_LOG_LIMIT');lines=log.decode().splitlines()
 names=[re.fullmatch(r'ok ([1-9]\d*) - (.+)',l) for l in lines if l.startswith('ok ')]
 need(all(names) and [(int(m[1]),m[2]) for m in names]==list(enumerate(expected_names,1)) and all(lines.count(l)==1 for l in ('TAP version 13',f'1..{n}',f'# tests {n}',f'# pass {n}','# fail 0','# cancelled 0','# skipped 0','# todo 0')) and not any(l.startswith(('not ok','Bail out!')) for l in lines),'TARGET_TESTS_NOT_PROVEN')
 expected=[[d,c['id'],i+1,digest(t['text'].encode())] for d in DS for c in suites[d] for i,t in enumerate(c['turns'])]
 rows=[json.loads(l[len('# AGENT_TARGETED_ROW '):]) for l in lines if l.startswith('# AGENT_TARGETED_ROW ')]
 if pkg=='advice-v1':
  replay=[json.loads(l[len('# ADVICE_ORIGINAL_REPLAY '):]) for l in lines if l.startswith('# ADVICE_ORIGINAL_REPLAY ')]
  need(len(replay)==17 and len({(r[0],r[1]) for r in replay})==17 and all(len(r)==4 and 0<=r[3]<=3 and 0<r[2]<=3 for r in replay),'TARGET_REPLAY_NOT_PROVEN')
  newest=[json.loads(l[len('# ADVICE_CONTRACT_REPLAY '):]) for l in lines if l.startswith('# ADVICE_CONTRACT_REPLAY ')]
  expected_replays={('six-million-no-history',1):1,('six-million-no-history',2):0,('income-options',1):1,('income-options',2):1,('ambiguous-amount',1):1,('current-reference',1):2,('overlap-scope',1):1,('year-vs-quarter',1):1,('year-vs-quarter',2):1,('mortgage-reserve',1):2}
  need(len(newest)==len(expected_replays) and {(r[0],r[1]):r[2] for r in newest}==expected_replays and all(len(r)==4 and 0<=r[3]<=max(1,r[2]) for r in newest),'TARGET_NEW_REPLAY_NOT_PROVEN')
  diagnostic=[json.loads(l[len('# ADVICE_REVIEW_REPLAY '):]) for l in lines if l.startswith('# ADVICE_REVIEW_REPLAY ')]
  need(len(diagnostic)==8 and {(v[0],v[1]) for v in diagnostic}=={('income-options',1),('ambiguous-amount',1),('typo-and-comparison',2),('year-vs-quarter',1),('retirement-long-horizon',1),('deadline-gap',1),('deposit-capitalization',2),('mortgage-reserve',1)} and all(len(v)==4 and v[2]==v[3]==(2 if v[:2]==['typo-and-comparison',2] else 1) for v in diagnostic),'TARGET_REVIEW_REPLAY_REQUIRED')
  need(digest(json.dumps(sorted((r[0],r[1],r[2]) for r in replay),separators=(',',':')).encode())=='335a53523b1cf811cc875e9f82a5d9357d967a56a582833767dd271ac0143f3b','TARGET_REPLAY_NOT_PROVEN')
 need(len(expected)==count and len(set(r[3] for r in expected))==count and rows==expected,'TARGET_CASES_NOT_PROVEN');return rows
def masked_socket(st,writable,mounted):
 # A systemd InaccessiblePaths socket mask is itself a stat-able mount.
 # Do NOT accept a real but momentarily closed socket, or mere group denial.
 return st.st_uid==0 and not stat.S_ISLNK(st.st_mode) and stat.S_IMODE(st.st_mode)==0 and not writable and mounted
def sandbox():
 p='/run/docker.sock';status=dict((v.split(':',1)[0],v.split(':',1)[1].strip()) for v in Path('/proc/self/status').read_text().splitlines() if ':' in v)
 need(os.geteuid()!=0 and status.get('NoNewPrivs')=='1' and int(status['CapEff'],16)==0,'TARGET_SANDBOX_IDENTITY')
 need({line.split(':',1)[0].strip() for line in Path('/proc/net/dev').read_text().splitlines() if ':' in line}=={'lo'},'TARGET_NETWORK_NOT_PRIVATE')
 need(not os.path.exists('/etc/cashneuro/staging/finance-api.env'),'TARGET_SECRET_PATH_VISIBLE')
 try:s=os.lstat(p)
 except FileNotFoundError:return
 except PermissionError:raise ValueError('TARGET_CANNOT_ATTEST_DOCKER_MASK')
 mounts={v.split()[4] for v in Path('/proc/self/mountinfo').read_text().splitlines()}
 need(masked_socket(s,os.access(p,os.W_OK,effective_ids=True),p in mounts),'TARGET_DOCKER_MASK_NOT_PROVEN')
def code_for(data):
 data=data.lower()
 for v,code in [(b'could not look up effective user','USER_LOOKUP'),(b'permission denied','ACCESS'),(b'no space left','DISK'),(b'cannot allocate memory','MEMORY'),(b'shared memory','SHMEM'),(b'err_module_not_found','MODULE'),(b'err_invalid_package_config','PACKAGE'),(b'connection refused','DB_UNAVAILABLE'),(b'could not translate host name','LOOKUP'),(b'no such file','FILE_NOT_FOUND')]:
  if v in data:return code
 return 'FAILED'
def checked(step,cmd,cwd,env,timeout=60):
 try:r=subprocess.run(cmd,env=env,stdin=subprocess.DEVNULL,capture_output=True,cwd=cwd,timeout=timeout)
 except OSError as e:raise ValueError('TARGET_'+step+'_OS_'+str(e.errno)) from None
 except subprocess.TimeoutExpired:raise ValueError('TARGET_'+step+'_TIMEOUT') from None
 if r.returncode:
  code=code_for(r.stdout+r.stderr)
  if step=='NODE':
   fails=[str(i) for i,n in enumerate(ROUTE_NAMES if b' - R8:' in r.stdout else FIELD_NAMES if any(b' - F7:' in line for line in r.stdout.splitlines()) else BROAD_NAMES if any(b' - B' in line for line in r.stdout.splitlines()) else NAMES,1) if (' - '+n).encode() in b'\n'.join(v for v in r.stdout.splitlines() if v.startswith(b'not ok '))]
   if fails:code='CASE_'+'_'.join(fails)+'_'+code
  raise ValueError('TARGET_'+step+'_'+code+'_EXIT_'+str(abs(r.returncode)))
 return r.stdout
def worker(src,pkg):
 sandbox();cluster_suite(src,Path('/usr/lib/postgresql/18/bin'),'/usr/bin/node',ENV,pkg)
def cluster_suite(src,pg,node,clean_env,pkg='smoke-v1'):
 spec(pkg)
 with tempfile.TemporaryDirectory(dir='/tmp') as t:
  d=Path(t);data=str(d/'pg');pw=secrets.token_hex(24);secret=d/'pw';secret.write_text(pw+'\n')
  checked('INITDB',[pg/'initdb','-D',data,'-U','postgres','--no-locale','--encoding=UTF8','--auth-local=trust','--auth-host=scram-sha-256','--pwfile='+str(secret)],src,clean_env);secret.unlink()
  with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
  checked('PG_START',[pg/'pg_ctl','-D',data,'-l',d/'pg.log','-o',f"-h 127.0.0.1 -p {port} -k ''",'-w','start'],src,clean_env)
  try:
   env={**clean_env,'TMPDIR':t,'SECURITY_TEST_DATABASE_URL':f'postgresql://postgres:{pw}@127.0.0.1:{port}/postgres'}
   raw=checked('NODE',[node,'--import','tsx','--test','--test-reporter=tap','--test-concurrency=1','--test-name-pattern='+('^N: (smoke-v2 public texts|targeted diagnostic)' if pkg=='smoke-v1' else '^(?:M23:|M23b: true archived)' if pkg=='matrix-v1' else '^M22:' if pkg=='recipe-v1' else '^M21:' if pkg=='format-v1' else '^M20:' if pkg=='choice-v1' else '^M19:' if pkg=='audit-v1' else '^P18:' if pkg=='prism-v1' else '^A17:' if pkg=='atlas-v1' else '^W16:' if pkg=='calendar-v1' else '^S15:' if pkg=='scope-v1' else '^T14:' if pkg=='typed-v1' else '^M13:' if pkg=='memory-v1' else '^C12:' if pkg=='context-v1' else '^I11C?:' if pkg=='independent-v1' else '^E10:' if pkg=='evidence-v1' else '^A9[QC]?:' if pkg=='authority-v1' else '^R8:' if pkg=='route-v1' else '^(?:F7:|B7:)' if pkg=='field-v1' else '^(?:B[123456]:|N: targeted diagnostic)'),'test/analyzer-next-http.test.ts'],src/'apps/api',env,230)
   need(len(raw)<=2_000_000,'TARGET_LOG_LIMIT');sys.stdout.buffer.write(raw)
  finally:checked('PG_STOP',[pg/'pg_ctl','-D',data,'-m','fast','-w','stop'],src,clean_env)
def isolated(io):
 script=Path(__file__).resolve();source=script.read_bytes();need(len(source)<=20000,'TARGET_WORKER_SIZE_LIMIT')
 props=['DynamicUser=yes','SupplementaryGroups=cashneuro-staging-code','NoNewPrivileges=yes','PrivateNetwork=yes','PrivateTmp=yes','PrivateDevices=yes','ProtectSystem=strict','ProtectHome=yes','ProtectKernelTunables=yes','ProtectControlGroups=yes','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6','MemoryMax=2G','TasksMax=120','CPUQuota=150%','UMask=0077','RuntimeMaxSec=330s','LimitCORE=0','InaccessiblePaths=-/etc/cashneuro -/etc/cashneuro-analyzer-acceptance -/run/docker.sock -/run/credentials -/var/lib/cashneuro -/var/lib/cashneuro-agent-native -/var/lib/cashneuro-staging-promotion -/run/postgresql']
 cmd=['/usr/bin/systemd-run','--quiet','--pipe','--wait','--collect',*['--property='+p for p in props],'--','/usr/bin/python3','-IB','-','worker',io.a.sha,io.a.package]
 r=subprocess.run(cmd,input=source,env=ENV,capture_output=True,timeout=350)
 if r.returncode:
  messages=[v.decode() for v in r.stderr.splitlines() if re.fullmatch(rb'TARGET_[A-Z0-9_]{2,80}',v)]
  raise ValueError(messages[-1] if messages else 'TARGET_SYSTEMD_EXIT_'+str(abs(r.returncode)))
 need(r.returncode==0,'TARGET_ISOLATED_TEST_FAILED');names,_,version=spec(io.a.package);rows=verify(r.stdout,io.cases,io.a.package)
 return r.stdout,{'version':version,**({'questionCorpusSha256':io.meta['questionCorpusSha256']} if io.a.package in ('field-v1','route-v1','authority-v1','evidence-v1','independent-v1','context-v1','memory-v1','typed-v1','scope-v1','calendar-v1','atlas-v1','prism-v1','audit-v1','choice-v1','format-v1','recipe-v1','matrix-v1') else {}),'formalAcceptance':False,'releaseSha':io.a.sha,'sourceSha256':io.source,'manifestSha256':io.meta['manifestSha256'],'paidProviderCalls':0,'method':'isolated-loopback-pg18-synthetic','tests':len(names),'rows':rows,'testLogSha256':digest(r.stdout),'completedAt':dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')}
if __name__=='__main__':
 os.umask(0o077)
 try:
  need(len(sys.argv)==4 and sys.argv[1]=='worker' and re.fullmatch(r'[a-f0-9]{40}',sys.argv[2]),'TARGET_ARGUMENT_INVALID');src=ROOT/sys.argv[2]
  need(__file__=='<stdin>' and src.resolve()==src,'TARGET_INSTALLED_WORKER_REQUIRED');worker(src,sys.argv[3])
 except Exception as e:
  v=str(e);sys.exit(v if re.fullmatch('TARGET_[A-Z0-9_]{2,80}',v) else 'TARGET_WORKER_'+type(e).__name__.upper())
