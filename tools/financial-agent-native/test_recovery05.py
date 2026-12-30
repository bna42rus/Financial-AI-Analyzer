"""Interrupted exact predecessor -> source-matched tail; all HTTP and money simulated."""
import copy,datetime as dt,hashlib,json,sys,tempfile,unittest,uuid
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import campaign as core,recovery05 as R
U=lambda:str(uuid.uuid4())
H=lambda b:hashlib.sha256(b).hexdigest()
iso=lambda t:t.isoformat(timespec='milliseconds').replace('+00:00','Z')
sets=json.loads((HERE/'suites.json').read_text())['broad'];dslist=list(sets)
bound={'modelVersion':'deepseek-ai/DeepSeek-V4.1-Flash-1214','inputTokens':131072,'outputTokens':8192}
unit=(int(core.D('24.4122')*core.ATOM)*131072+122*core.ATOM*8192+999999)//1000000
def write(p,v,exclusive=False,public=False):
 p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists() and exclusive:
  if json.loads(p.read_bytes())!=v:raise ValueError('IMMUTABLE')
 else:p.write_text(json.dumps(v,ensure_ascii=False,sort_keys=True))
def permit(st,j,picks,fixture):
 user,gen,rev,g,seal,parent,cohort=fixture
 req=[dict(publicResearch=False,id=id,chatId=ch['id'],chatEpoch=ch['epoch'],questionSha256=H(t['text'].encode())) for c,ch in zip(picks,j['chats']) for t,id in zip(c['turns'],ch['ids'])]
 starts=max(st['campaignStartsAt'],iso(R.now()-dt.timedelta(seconds=1)))
 return dict(version='cashneuro-agent-targeted-diagnostic/1',runId=j['run'],campaignId=st['campaignId'],campaignCapRub=st['capRub'],campaignStartsAt=st['campaignStartsAt'],campaignExpiresAt=st['campaignExpiresAt'],parentScope=parent,budgetCohort=cohort,webPolicySha256=None,userId=user,dataset=j['ds'],releaseSha=st['sha'],sourceSha256=st['source'],manifestSha256=st['manifest'],targetedSha256=st['evidence'],generation=gen,dataRevision=rev,globalRevision=g,sealSha256=seal,policy=dict(version='cashneuro-agent/1',maxModelCalls=3,maxToolActions=12,maxConcurrentTools=2,maxExternalRequests=0,turnDeadlineMs=110000,maxContextBytes=98304,maxReceiptBytes=2097152),bound=bound,price=core.FLASH_PRICE,quoteAtoms=str(unit*3*len(req)),capRub=j['remainingCapRub'],startsAt=starts,expiresAt=iso(R.now()+dt.timedelta(hours=1)),requests=req)
class Harness:
 def __init__(self,test,td):
  self.test=test;self.root=Path(td);self.m=N(STATE=self.root/'s',PERMITS=self.root/'p',ALLOWED=dslist,core=core,sha=H,stamp=iso,read=lambda p,*x:p.read_bytes(),write=write,show=lambda x:None)
  self.a=N(sha='9'*40,max_rub=R.CAP,slots=3,recover=True,reviewed_free_public_search=False);self.oldfile=self.m.STATE/R.BASE/R.PKG/R.TRIAL/'campaign.json'
  self.file=self.m.STATE/self.a.sha/R.PKG/R.TRIAL/'campaign.json';self.file.parent.mkdir(parents=True);self.owners={d:'u-'+d for d in dslist};self.meta={'manifestSha256':H((HERE/'suites.json').read_bytes())};self.cases=sets;self.unit=bound;self.price=core.FLASH_PRICE;self.source='a'*64;self.snap={};self.native={};self.sent=[];self.net={};self.crash=False;self.dropped=False;self.input=[]
  fixture={d:[u,U(),'42',3,None if d=='empty_workspace' else 'b'*64,'c'*64,'d'*64] for d,u in self.owners.items()};self.f=fixture
  self.old=core.new_state(R.BASE,R.PKG,R.TRIAL,R.OLD_CAP,3,dslist,self.meta['manifestSha256'],'e'*64)
  o=self.old;o.update(price=self.price,bound=bound,source=self.source,webDigest=None,fixtures=fixture,campaignId=U(),campaignStartsAt=iso(R.now()-dt.timedelta(minutes=4)),campaignExpiresAt=iso(R.now()+dt.timedelta(hours=20)))
  groups=[['six-million-no-history'],['income-options'],['current-reference','ambiguous-amount'],['risk-horizon'],['category-exclusions'],['merchant-not-bank','overlap-scope'],['typo-and-comparison'],['year-vs-quarter'],['deadline-gap']]
  ncall=[1,2,3,1,1,3,3,2,1];cost=[288948582,623518516,619401431,238595779,469213538,1123519900,773563620,837010196,288537723]
  for k,ids in enumerate(groups):
   d=next(d for d,cs in sets.items() if ids[0] in [c['id'] for c in cs]);picks=[next(c for c in sets[d] if c['id']==id) for id in ids]
   j=dict(ds=d,run=R.RUNS[k],state='closed' if k<8 else 'approved',cases=ids,chats=[dict(id=U(),epoch=U(),ids=[U() for _ in c['turns']]) for c in picks],remainingCapRub=R.OLD_CAP,turns={})
   p=permit(o,j,picks,fixture[d]);j['permit']=p;o['jobs'].append(j);rows=[]
   for c,ch in zip(picks,j['chats']):
    for ix,(t,rid) in enumerate(zip(c['turns'],ch['ids']),1):
     if c['id'] in ('risk-horizon','deadline-gap') and ix==2:
      obs={'id':rid,'state':'unseen','calls':0}
      if k<8:j['turns'][rid]={'status':'BLOCKED_DEPENDENCY'}
     else:
      obs={'id':rid,'state':'reconciled','calls':1,'spentAtoms':str(cost[k] if not rows else 0),'heldAtoms':'0','question':t['text'],'answer':'Тестовый ответ'}
      status='FAIL' if (c['id'],ix) in [('year-vs-quarter',2),('risk-horizon',1)] else 'PASS'
      j['turns'][rid]={'case':c['id'],'turn':ix,'status':status,'observed':dict(obs)} if k<8 else {'status':'send_requested'}
     rows.append(obs)
    if k<8:o['closed'][c['id']]='FAIL' if c['id'] in ('risk-horizon','year-vs-quarter') else 'PASS'
   paidrows=[r for r in rows if r['state']=='reconciled']
   for i,r in enumerate(paidrows):
    r['calls']=ncall[k] if i==0 else 0
    if 'observed' in j['turns'][r['id']]:j['turns'][r['id']]['observed']=dict(r)
   if k<8:j.update(calls=ncall[k],spent=str(cost[k]))
   self.native[j['run']]=dict(projectSpentAtoms=str(R.SPENT),projectHeldAtoms='0',heldAtoms='0',spentAtoms=str(cost[k]),modelCalls=ncall[k],results=rows)
   write(self.m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),p);write(self.m.PERMITS/('paused-'+j['run']),1)
  self.flush();write(self.oldfile.parent/'cancelled.json',{'cancelled':True});write(self.m.STATE/'active-trial.json',{'closed':True,'trialPath':str(self.oldfile)})
 def flush(self):write(self.oldfile,self.old)
 def resolve(self,ds):return self.owners[ds]
 def active(self):pass
 def acquire(self):pass
 def cancelled(self):return False
 def evidence(self,h):return '1'*64
 def renew(self,ds):pass
 def inventory(self,ds,**scope):
  u,g,r,gr,seal,p,c=self.f[ds];self.snap[ds]=dict(generation=g,dataRevision=r,globalRevision=gr,sealSha256=seal,parentScope=p,budgetCohort=c)
 def capacity(self,d,remaining):return 27_780_000_000
 def node(self,mode,obj):assert mode=='unit';return {'quoteAtoms':str(unit)}
 def grade_response(self,c,i,t,obs):return {'status':'PASS','originalStatus':'PASS','checks':{}}
 def save(self,st):self.state=st;write(self.file,st)
 def report(self,j):
  if j['run'] in self.native:return copy.deepcopy(self.native[j['run']])
  ids=[i for c in j['chats'] for i in c['ids']];rs=[self.net.get(i,dict(id=i,state='unseen',calls=0)) for i in ids]
  return dict(projectSpentAtoms=str(len(self.net)*120000000),projectHeldAtoms='0',heldAtoms='0',spentAtoms=str(sum(int(o.get('spentAtoms',0)) for o in rs)),modelCalls=sum(o['calls'] for o in rs),results=rs)
 def prepare(self,j,picks):
  if j.get('suffix'):return R.prepare_suffix(self.m,self,j,picks)
  for ch in j['chats']:ch['epoch']=U()
  j['permit']=permit(self.state,j,picks,self.f[j['ds']])
 def publish(self,j):
  picks=[next(c for c in sets[j['ds']] if c['id']==n) for n in j['cases']]
  if j.get('suffix'):picks=[{**picks[0],'turns':picks[0]['turns'][1:]}]
  core.validate_root_plan(j['permit'],j,self.state,self.price,self.unit,picks,self.f[j['ds']],self.resolve(j['ds']),R.now(),targeted=True)
  write(self.m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),j['permit'])
 def retire(self,j):write(self.m.PERMITS/('paused-'+j['run']),1)
 def emit(self,r):pass
 def send(self,j,ch,id,t):
  self.test.assertNotIn(id,self.sent);self.sent.append(id);self.input.append((ch['id'],id,t['text']))
  if self.dropped:raise ValueError('CRASH_NO_RECORD')
  self.net[id]=dict(id=id,state='reconciled',calls=1,spentAtoms='120000000',heldAtoms='0',question=t['text'],answer='fixture')
  if self.crash:raise ValueError('SIMULATED_SSH')
 def go(self):
  # Live bindings are separately verified by JavaScript tests. No DB or paid HTTP.
  with patch.object(R,'dbcheck',lambda *args:None):
   return R.plan(self.m,self)
class RecoveryTests(unittest.TestCase):
 def test_registered_matrix_after_disconnect(self):
  with tempfile.TemporaryDirectory() as td:
   x=Harness(self,td);original=x.oldfile.read_bytes();x.crash=True
   with self.assertRaisesRegex(ValueError,'SIMULATED_SSH'):x.go()
   x.crash=False;self.assertEqual(x.go(),3);self.assertEqual(x.go(),None)
   oldch=x.old['jobs'][-1]['chats'][0];self.assertEqual(x.input[0][0],oldch['id']);self.assertNotIn(x.input[0][1],oldch['ids']);self.assertEqual(x.input[0][2],next(c for c in sets['goal_history'] if c['id']=='deadline-gap')['turns'][1]['text'])
   self.assertEqual(len(x.sent),11);self.assertEqual(len(set(x.sent)),11)
   oldids={id for j in x.old['jobs'] for ch in j['chats'] for id in ch['ids']};self.assertTrue(oldids.isdisjoint(x.sent))
   self.assertEqual(x.oldfile.read_bytes(),original);self.assertEqual(len(x.state['closed']),18);self.assertEqual(x.state['recovery']['oldSpentAtoms'],str(R.SPENT))
 def test_no_blind_retry_if_interrupted_before_receipt(self):
  with tempfile.TemporaryDirectory() as td:
   x=Harness(self,td);x.dropped=True
   with self.assertRaisesRegex(ValueError,'CRASH_NO_RECORD'):x.go()
   x.dropped=False
   with self.assertRaisesRegex(ValueError,'NO_RESEND'):x.go()
   self.assertEqual(len(x.sent),1)
 def test_immutable_scope_and_accounting(self):
  def change(x,what):
   j=x.old['jobs'][-1];rec=x.native[j['run']]
   if what=='unseen-marker':j['turns'][j['chats'][0]['ids'][1]]={'status':'send_requested'}
   if what=='hold':rec['projectHeldAtoms']='1'
   if what=='cost':rec['projectSpentAtoms']=str(R.SPENT+1)
   if what=='unknown':rec['results'][0]['state']='uncertain'
   if what=='grant':j['permit']['userId']='other'
   if what=='release':x.old['sha']='0'*40
   if what=='revocation':(x.m.PERMITS/('paused-'+j['run'])).unlink()
   if what=='cap':x.a.max_rub='27.79'
   if what=='expiry':x.old['campaignExpiresAt']=iso(R.now()-dt.timedelta(seconds=2))
   if what=='changed-source':x.source='f'*64
   if what=='marker':write(x.m.STATE/'active-trial.json',{'closed':True,'trialPath':str(x.file)})
   if what=='duplicate':x.old['jobs'][1]['run']=x.old['jobs'][0]['run']
   if what=='payload':rec['results'][0]['question']='другой вопрос'
   x.flush()
  for w in ('unseen-marker','hold','cost','unknown','grant','release','revocation','cap','expiry','changed-source','marker','duplicate','payload'):
   with self.subTest(w=w),tempfile.TemporaryDirectory() as td:
    x=Harness(self,td);change(x,w)
    with self.assertRaises((ValueError,FileNotFoundError)):x.go()
    self.assertFalse(x.sent)
 def test_expired_or_changed_successor_cannot_be_submitted_again(self):
  with tempfile.TemporaryDirectory() as td:
   x=Harness(self,td);x.crash=True
   with self.assertRaisesRegex(ValueError,'SIMULATED_SSH'):x.go()
   n=len(x.sent);x.crash=False;v=json.loads(x.file.read_bytes());v['capRub']='27.79';write(x.file,v)
   with self.assertRaisesRegex(ValueError,'FROZEN_CHANGED'):x.go()
   self.assertEqual(len(x.sent),n)
 def test_room_scope_prioritizes_two_turns_without_exceeding_remaining_ceiling(self):
  with tempfile.TemporaryDirectory() as td:
   x=Harness(self,td);self.assertEqual(x.go(),3);ordered=[j['cases'] for j in x.state['jobs']]
   self.assertEqual(ordered[0],['deadline-gap'])
   self.assertEqual({k[0] for k in ordered[1:4]}, {'deposit-capitalization','loan-principal-interest','mortgage-reserve'})
   self.assertLessEqual(sum(int(j['spent']) for j in x.state['jobs']),27_780_000_000)
class OwnerCommandTests(unittest.TestCase):
 def test_pinned_command_outside_checkout_only_invokes_registered_grants(self):
  import os,subprocess
  repo=HERE.parents[1];sh=HERE/'recover-advice-05.sh'
  sha=subprocess.check_output(['git','log','-1','--diff-filter=A','--format=%H','--',str(sh.relative_to(repo))],cwd=repo,text=True).strip()
  if not sha:raise AssertionError('Run owner command tests on the candidate commit')
  tree=subprocess.check_output(['git','rev-parse',sha+':'],cwd=repo,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   tmp=Path(td);log=tmp/'log';switched=tmp/'new';sudo=tmp/'sudo';ctl=tmp/'systemctl'
   ctl.write_text('#!/bin/sh\ncase "$1" in is-active) exit 3;; show) if test -f "$NEW";then r="$S";else r="$B";fi;echo "/srv/cashneuro/staging/backend-releases/$r/apps/api";; *)exit 87;;esac\n')
   sudo.write_text("""#!/bin/sh
case "$*" in
*"/$B/"*"staging_owner.py targeted-status "*)echo check-old >> "$LOG";echo "$REPORT";;
"/usr/bin/flock -n -x /var/lib/cashneuro-agent-native/campaign.lock /usr/bin/python3 -IB "*"/$B/"*"staging_owner.py targeted-cancel "*)
 echo revoke >>"$LOG";touch "$NEW";;
"/usr/bin/systemd-run --quiet --collect --wait --property=Type=exec --unit="*" /usr/bin/python3 -IB "*"/$S/"*"staging_owner.py targeted-recover $S --package advice-v1 --trial diag-advice-05 --slots 3 --max-rub 27.78 --dataset all --retain-prior-unknown --confirm targeted-advice-v1")
 echo bounded-worker >>"$LOG";exit 3;;
"/usr/bin/journalctl "*)echo journal >>"$LOG";;
*"/$S/"*"staging_owner.py targeted-status "*)echo check-new >>"$LOG";;
*"/$S/"*"quality-report.py "*)echo quality >>"$LOG";exit 3;;
*)echo denied >>"$LOG";exit 88;;esac
""")
   ctl.chmod(0o700);sudo.chmod(0o700)
   def call(report):
    log.write_text('');env={**os.environ,'PATH':str(tmp)+':'+os.environ['PATH'],'S':sha,'B':R.BASE,'NEW':str(switched),'REPORT':json.dumps(report),'LOG':str(log)}
    res=subprocess.run(['bash',str(sh),str(repo),sha,tree,'confirm-recover-remaining'],cwd=tmp,env=env,capture_output=True)
    return res.returncode,log.read_text().splitlines()
   r={'reconciled':True,'spentRub':'5.262309285','heldRub':'0','modelCalls':17,'jobs':[{'run':run,'uncertain':False} for run in R.RUNS],'closed':dict.fromkeys(map(str,range(10)),'PASS')}
   self.assertNotEqual(call({**r,'heldRub':'1'})[0],0);self.assertEqual(log.read_text().splitlines(),['check-old'])
   self.assertEqual(call(r),(3,['check-old','revoke','check-old','bounded-worker','journal','check-new','quality']))
   self.assertEqual(call(r),(3,['bounded-worker','journal','check-new','quality']))
if __name__=='__main__':unittest.main()
