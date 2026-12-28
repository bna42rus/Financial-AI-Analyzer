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
def verify(log,suites):
 need(len(log)<=2_000_000,'TARGET_LOG_LIMIT');lines=log.decode().splitlines()
 names=[re.fullmatch(r'ok ([1-9]\d*) - (.+)',l) for l in lines if l.startswith('ok ')]
 need(all(names) and [(int(m[1]),m[2]) for m in names]==list(enumerate(NAMES,1)) and all(lines.count(l)==1 for l in ('TAP version 13','1..5','# tests 5','# pass 5','# fail 0','# cancelled 0','# skipped 0','# todo 0')) and not any(l.startswith(('not ok','Bail out!')) for l in lines),'TARGET_TESTS_NOT_PROVEN')
 expected=[[d,c['id'],i+1,digest(t['text'].encode())] for d in DS for c in suites[d] for i,t in enumerate(c['turns'])]
 rows=[json.loads(l[len('# AGENT_TARGETED_ROW '):]) for l in lines if l.startswith('# AGENT_TARGETED_ROW ')]
 need(len(expected)==14 and rows==expected,'TARGET_CASES_NOT_PROVEN');return rows
def worker(src):
 need(os.geteuid()!=0 and {line.split(':',1)[0].strip() for line in Path('/proc/net/dev').read_text().splitlines() if ':' in line}=={'lo'} and not os.path.exists('/run/docker.sock') and not os.path.exists('/etc/cashneuro/staging/finance-api.env'),'TARGET_PRIVATE_TEST_SANDBOX_REQUIRED')
 pg=Path('/usr/lib/postgresql/18/bin')
 with tempfile.TemporaryDirectory(dir='/tmp') as t:
  d=Path(t);data=str(d/'pg');pw=secrets.token_hex(24);secret=d/'pw';secret.write_text(pw+'\n')
  def run(cmd,**kwargs):return subprocess.run(cmd,env=ENV,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=src,timeout=60,check=True,**kwargs)
  run([pg/'initdb','-D',data,'-U','postgres','--no-locale','--encoding=UTF8','--auth-local=trust','--auth-host=scram-sha-256','--pwfile='+str(secret)]);secret.unlink()
  with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
  run([pg/'pg_ctl','-D',data,'-l',d/'pg.log','-o',f'-h 127.0.0.1 -p {port} -k {d}','-w','start'])
  try:
   env={**ENV,'TMPDIR':t,'SECURITY_TEST_DATABASE_URL':f'postgresql://postgres:{pw}@127.0.0.1:{port}/postgres'}
   r=subprocess.run(['/usr/bin/node','--import','tsx','--test','--test-reporter=tap','--test-concurrency=1','--test-name-pattern=^N: (smoke-v2 public texts|targeted diagnostic)','test/analyzer-next-http.test.ts'],cwd=src/'apps/api',env=env,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=230,check=True)
   need(len(r.stdout)<=2_000_000,'TARGET_LOG_LIMIT');sys.stdout.buffer.write(r.stdout)
  finally:run([pg/'pg_ctl','-D',data,'-m','fast','-w','stop'])
def isolated(io):
 script=io.home/'tools/financial-agent-native/target_gate.py'
 props=['DynamicUser=yes','SupplementaryGroups=cashneuro-staging-code','NoNewPrivileges=yes','PrivateNetwork=yes','PrivateTmp=yes','PrivateDevices=yes','ProtectSystem=strict','ProtectHome=yes','ProtectKernelTunables=yes','ProtectControlGroups=yes','RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6','MemoryMax=2G','TasksMax=120','CPUQuota=150%','UMask=0077','RuntimeMaxSec=330s','LimitCORE=0','InaccessiblePaths=-/etc/cashneuro -/etc/cashneuro-analyzer-acceptance -/run/docker.sock -/run/credentials -/var/lib/cashneuro -/var/lib/cashneuro-agent-native -/var/lib/cashneuro-staging-promotion -/run/postgresql']
 cmd=['/usr/bin/systemd-run','--quiet','--pipe','--wait','--collect',*['--property='+p for p in props],'--','/usr/bin/python3','-IB',str(script),'worker',io.a.sha]
 r=subprocess.run(cmd,stdin=subprocess.DEVNULL,env=ENV,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=350)
 need(r.returncode==0,'TARGET_ISOLATED_TEST_FAILED');rows=verify(r.stdout,io.cases)
 return r.stdout,{'version':VERSION,'formalAcceptance':False,'releaseSha':io.a.sha,'sourceSha256':io.source,'manifestSha256':io.meta['manifestSha256'],'paidProviderCalls':0,'method':'isolated-loopback-pg18-synthetic','tests':5,'rows':rows,'testLogSha256':digest(r.stdout),'completedAt':dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')}
if __name__=='__main__':
 os.umask(0o077)
 try:
  need(len(sys.argv)==3 and sys.argv[1]=='worker' and re.fullmatch(r'[a-f0-9]{40}',sys.argv[2]),'TARGET_ARGUMENT_INVALID');src=ROOT/sys.argv[2]
  need(Path(__file__)==src/'tools/financial-agent-native/target_gate.py' and src.resolve()==src,'TARGET_INSTALLED_WORKER_REQUIRED');worker(src)
 except Exception:sys.exit('TARGET_ISOLATED_TEST_FAILED')
