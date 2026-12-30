"""Owner-authorized continuation of ONE interrupted public diagnostic.
No paid HTTP implementation here: all sends still use Target and core.execute.
Never transfer a paid turn or an unknown send. All receipts are independently
read from the stock reconciler. Never edit the original journal or reuse its grant.
"""
import copy,datetime as dt,json,os,uuid
from pathlib import Path
BASE='e3d19f7fd0522607adf72b2bf5c226577b367374'
TRIAL='diag-advice-05';PKG='advice-v1';OLD_CAP='33.05';CAP='27.78'
SPENT=5262309285;CALLS=17;VERSION='cashneuro-advice-interrupted-successor/1'
RUNS=['694aeba5-8cf9-4da5-b92e-5374d15c42d6','4810325a-af74-45eb-b24f-7701714a21cb','7cb3e370-9653-4406-a14e-3af2040d408f','52fb9db7-86ab-43d2-b2ac-6ccd8c6770cf','ca790543-f66f-41bc-906f-15a5c4a58494','0a9769b6-be3b-465f-9a5e-231ea5c70283','e4d243e5-fac6-4380-bf35-6a4ed8987bb0','ed600010-95e0-4149-a897-d335a504ab98','669adb6d-971f-4156-9899-3503d17b0685']
def ok(b,msg='STATE'):
 if not b:raise ValueError('AGENT_RECOVERY_'+msg)
def now():return dt.datetime.now(dt.timezone.utc)
def stamp(x):return dt.datetime.fromisoformat(x)
def inspect(m,io):
 old=m.STATE/BASE/PKG/TRIAL/'campaign.json';raw=m.read(old);st=json.loads(raw)
 ok(json.loads(m.read(old.parent/'cancelled.json'))=={'cancelled':True},'PRIOR_NOT_RETIRED')
 ok(st['sha']==BASE and st['trial']==TRIAL and st['package']==PKG and not st['blocked'] and st['capRub']==OLD_CAP and st['slots']==3 and st['datasets']==m.ALLOWED and st['webDigest'] is None and st['price']==io.price and st['source']==io.source and st['bound']==io.unit and st['manifest']==io.meta['manifestSha256'])
 ok(io.a.sha!=BASE and not io.a.reviewed_free_public_search,'SCOPE')
 ok(stamp(st['campaignStartsAt'])<=now()<stamp(st['campaignExpiresAt']),'CAMPAIGN_EXPIRED')
 ok([j['run'] for j in st['jobs']]==RUNS and [j['state'] for j in st['jobs']]==['closed']*8+['approved'])
 ok(m.core.atoms(CAP)+SPENT<=m.core.atoms(OLD_CAP),'CAP')
 archive=[];closed={};cases=set();ids=set();chats=set();spend=calls=0;suffix=None;owners={d:io.resolve(d) for d in m.ALLOWED}
 ok(len(set(owners.values()))==4)
 for j in st['jobs']:
  p=j['permit'];ds=j['ds'];last=j['run']==RUNS[-1]
  picks=[next(c for c in io.cases[ds] if c['id']==name) for name in j['cases']]
  ok(len(picks)==len(j['chats']) and all(c['id'] not in cases for c in picks));cases.update(c['id'] for c in picks)
  ok(json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),32768))==p and json.loads(m.read(m.PERMITS/('paused-'+j['run'])))==1,'PRIOR_NOT_RETIRED')
  # Validate the historical permit at its issuance time. It is revoked and
  # used only as evidence. Current time is separately checked for ALL new grants.
  m.core.validate_root_plan(p,j,st,io.price,io.unit,picks,st['fixtures'][ds],owners[ds],stamp(p['startsAt']),targeted=True)
  rec=io.report(j);rs={v['id']:v for v in rec['results']};expected={r['id'] for r in p['requests']}
  ok(set(rs)==expected and len(rs)==len(rec['results'])==len(p['requests']) and not expected&ids and set(j['turns'])<=expected,'RECEIPTS')
  ok(sum(v['calls'] for v in rs.values())==rec['modelCalls'] and sum(int(v.get('spentAtoms',0)) for v in rs.values())==int(rec['spentAtoms']),'ACCOUNTING')
  ids.update(expected)
  ok(rec['projectSpentAtoms']==str(SPENT) and rec['heldAtoms']==rec['projectHeldAtoms']=='0','ACCOUNTING');spend+=int(rec['spentAtoms']);calls+=rec['modelCalls']
  if not last:ok(j['spent']==rec['spentAtoms'] and j['calls']==rec['modelCalls'] and set(j['turns'])==expected,'ACCOUNTING')
  else:ok(j['cases']==['deadline-gap'] and ds=='goal_history' and rec['modelCalls']==1 and rec['spentAtoms']=='288537723')
  ar={'run':j['run'],'sha':BASE,'cases':j['cases'],'turns':{}};archive.append(ar)
  for c,ch in zip(picks,j['chats'],strict=True):
   ok(ch['id'] not in chats,'DUPLICATE_CHAT');chats.add(ch['id']);failed=False
   for ix,(t,rid) in enumerate(zip(c['turns'],ch['ids'],strict=True),1):
    obs=rs[rid];prior=j['turns'].get(rid)
    if last and ix==2:
     ok(obs=={'id':rid,'state':'unseen','calls':0} and prior is None,'NO_RESEND')
     if not failed:suffix={'case':c['id'],'priorRun':j['run'],'prefixId':ch['ids'][0],'revokedUnsentId':rid,'chatId':ch['id'],'epoch':ch['epoch'],'offset':1}
     else:ar['turns'][rid]={'case':c['id'],'turn':ix,'status':'BLOCKED_DEPENDENCY'}
    elif obs['state']=='reconciled':
     ok(obs['question']==t['text'] and not failed and (prior or {}).get('status') in (('PASS','FAIL','send_requested') if last else ('PASS','FAIL')),'RECEIPTS')
     # Existing verdicts remain original. A post-crash receipt not yet saved
     # is graded exactly once with the unchanged source rubric, without HTTP.
     if prior['status']=='send_requested':
      ok(last and ix==1);row={**io.grade_response(c['id'],ix,t,obs),'case':c['id'],'turn':ix,'observed':obs}
     else:
      ok((prior['case'],prior['turn'])==(c['id'],ix) and all(prior['observed'].get(k)==obs.get(k) for k in ('id','calls','state','spentAtoms','question','answer')),'RECEIPTS');row=prior
     ar['turns'][rid]=row;failed=row['status']!='PASS'
    else:
     ok(not last and failed and obs=={'id':rid,'state':'unseen','calls':0} and prior=={'status':'BLOCKED_DEPENDENCY'},'NO_RESEND')
     ar['turns'][rid]={'case':c['id'],'turn':ix,'status':'BLOCKED_DEPENDENCY'}
   if not last or not suffix:closed[c['id']]='FAIL' if failed else 'PASS'
 ok(spend==SPENT and calls==CALLS and len(cases)==11 and all(st['closed'].get(k)==v for k,v in closed.items() if k!='deadline-gap') and set(st['closed'])==cases-{'deadline-gap'},'ACCOUNTING')
 ok(all(c['id'] in closed for ds in ('empty_workspace','standard_ledger') for c in io.cases[ds]),'OUT_OF_SCOPE')
 ok(sum('observed' in v for j in archive for v in j['turns'].values())==16,'RECEIPTS')
 return st,raw,archive,closed,suffix,ids
def dbcheck(m,io,mode,data):
 import subprocess
 helper=m.read(m.q.with_name('recovery05-inspect.mjs'),32768).decode();ok(io.sidecar[-1]=='src/analyzer-native-agent-cli.ts')
 r=subprocess.run([*io.sidecar[:-1],'--input-type=module','-e',helper,'REGISTERED_RECOVERY_CHECK'],input=json.dumps({**data,'dsn':io.env['DATABASE_URL'],'mode':mode}).encode(),cwd=io.home/'apps/api',env=m.ENV,capture_output=True,timeout=40)
 ok(r.returncode==0 and r.stdout.strip()==b'RECOVERY_READ_ONLY_OK','PRIOR_'+mode.upper()+'_MISMATCH')
def check_prefix(m,io,old,suffix):
 p=old['jobs'][-1]['permit'];dbcheck(m,io,'chat',dict(permit=p,prefixId=suffix['prefixId'],question=io.cases['goal_history'][[c['id'] for c in io.cases['goal_history']].index('deadline-gap')]['turns'][0]['text']))
def plan(m,io):
 io.acquire();io.active();ok(not io.cancelled(),'CANCELLED')
 old,raw,archive,closed,suffix,oldids=inspect(m,io)
 oldfile=m.STATE/BASE/PKG/TRIAL/'campaign.json';prev=oldfile.parent/'interrupted-successor.json';marker=m.STATE/'active-trial.json'
 cert=json.loads(m.read(prev)) if prev.exists() else None
 frozen=json.loads(m.read(io.file)) if io.file.exists() else None
 mk=json.loads(m.read(marker));ok(mk=={'closed':True,'trialPath':str(oldfile)} or cert and frozen and mk in ({'closed':False,'trialPath':str(io.file)},{'closed':True,'trialPath':str(io.file)}),'MARKER')
 ok(io.a.max_rub==CAP and m.core.atoms(CAP)+SPENT<=m.core.atoms(OLD_CAP),'CAP')
 # There is no new empty-workspace exemption. Verify the prior certificate
 # chain and the old retained row in its ORIGINAL scope, as a read-only proof.
 prior=old['jobs'][0]['permit'];dbcheck(m,io,'chain',dict(permit=prior))
 evidence=io.evidence(frozen['evidence'] if frozen else None)
 cid=cert['successor'] if cert else str(uuid.uuid4());ok(str(uuid.UUID(cid))==cid and cid not in [old['campaignId'],*RUNS])
 expected={'version':VERSION,'oldSha':BASE,'newSha':io.a.sha,'manifest':old['manifest'],'source':io.source,'oldId':old['campaignId'],'oldJournal':m.sha(raw),'oldSpentAtoms':str(SPENT),'oldCapRub':OLD_CAP,'successor':cid,'capRub':CAP,'proof':evidence,'expiresAt':old['campaignExpiresAt']}
 ok(cert is None or cert==expected,'SUCCESSOR_ALREADY_BOUND')
 if not cert:m.write(prev,expected,True)
 cert=expected
 if not frozen:
  for ds in ('goal_history','credit_ledger'):
   io.renew(ds);io.inventory(ds);v=io.snap[ds];oldfix=old['fixtures'][ds]
   ok(oldfix[:4]==[io.owners[ds],v['generation'],v['dataRevision'],v['globalRevision']] and oldfix[5:]==[v['parentScope'],v['budgetCohort']],'FIXTURE_CHANGED')
  frozen=m.core.new_state(io.a.sha,PKG,TRIAL,CAP,3,list(m.ALLOWED),io.meta['manifestSha256'],evidence)
  fx=copy.deepcopy(old['fixtures'])
  for ds in ('goal_history','credit_ledger'):fx[ds][4]=io.snap[ds]['sealSha256']
  frozen.update(closed=closed.copy(),inherited=archive,recovery=cert,webDigest=None,campaignId=cid,price=io.price,source=io.source,bound=io.unit,campaignStartsAt=m.stamp(now()),campaignExpiresAt=old['campaignExpiresAt'],fixtures=fx)
  if suffix:
   check_prefix(m,io,old,suffix)
   fresh=str(uuid.uuid4());ok(fresh not in oldids)
   frozen['jobs'].append({'state':'planned','run':str(uuid.uuid4()),'ds':'goal_history','cases':['deadline-gap'],'remainingCapRub':CAP,'suffix':suffix,'chats':[{'id':suffix['chatId'],'epoch':suffix['epoch'],'ids':[fresh]}],'turns':{}})
  io.save(frozen)
 st=frozen;ok(st['sha']==io.a.sha and st['package']==PKG and st['trial']==TRIAL and st['slots']==3 and st['datasets']==m.ALLOWED and st['capRub']==CAP and st['campaignId']==cid and st['evidence']==evidence and st['recovery']==cert and st['price']==io.price and st['bound']==io.unit and st['source']==io.source and st['manifest']==old['manifest'] and st['webDigest'] is None and st['campaignExpiresAt']==old['campaignExpiresAt'] and not st['blocked'],'FROZEN_CHANGED')
 ok(st['inherited']==archive and all(st['closed'].get(k)==v for k,v in closed.items()),'OLD_RESULTS_CHANGED')
 seen=set(oldids);newruns=set(RUNS);issued=set();newChats=set()
 for j in st['jobs']:
  ok(j['ds'] in ('goal_history','credit_ledger') and not (set(j['cases'])&(issued|closed.keys())) and j['run'] not in newruns,'DUPLICATE_CASE');issued.update(j['cases']);newruns.add(j['run'])
  ok(len(j['cases'])==len(j['chats']) and len(set(j['cases']))==len(j['cases']),'NEW_JOURNAL')
  ok(all(c in {s['id'] for s in io.cases[j['ds']]} for c in j['cases']))
  for ch in j['chats']:
   ok(not seen.intersection(ch['ids']) and len(set(ch['ids']))==len(ch['ids']) and ch['id'] not in newChats,'NO_RESEND');seen.update(ch['ids']);newChats.add(ch['id'])
  if 'deadline-gap' in j['cases']:ok(suffix and j is st['jobs'][0] and j.get('suffix')==suffix and j['cases']==['deadline-gap'] and j['chats'][0]['id']==suffix['chatId'] and j['chats'][0]['epoch']==suffix['epoch'] and len(j['chats'][0]['ids'])==1,'SUFFIX_CHANGED')
  else:ok('suffix' not in j)
  if j['state']=='closed':
   ok(all(c in st['closed'] for c in j['cases']))
   rec=io.report(j);ok(json.loads(m.read(m.PERMITS/('paused-'+j['run'])))==1 and rec['spentAtoms']==j['spent'] and rec['modelCalls']==j['calls'] and rec['heldAtoms']==rec['projectHeldAtoms']=='0','ACCOUNTING')
  elif j['state'] not in ('planned','frozen','approved'):ok(False)
 money=sum(int(j['spent']) for j in st['jobs'] if j['state']=='closed')
 opened=[j for j in st['jobs'] if j['state']!='closed']
 ok(len(opened)<=1 and (not opened or opened[0] is st['jobs'][-1]),'NEW_JOURNAL')
 reports={j['run']:io.report(j) for j in st['jobs'] if 'permit' in j}
 ledger=money+sum(int(reports[j['run']]['spentAtoms']) for j in opened if j['run'] in reports)
 ok(ledger<=m.core.atoms(CAP),'CAP')
 for j in st['jobs']:
  if 'permit' not in j:
   ok(j['state']=='planned' and not j['turns'],'NEW_JOURNAL');continue
  pp=j['permit'];ds=j['ds'];picks=[next(c for c in io.cases[ds] if c['id']==k) for k in j['cases']]
  if j.get('suffix'):picks=[{**picks[0],'turns':picks[0]['turns'][1:]}]
  m.core.validate_root_plan(pp,j,st,io.price,io.unit,picks,st['fixtures'][ds],io.owners[ds],stamp(pp['startsAt']),targeted=True)
  if j['state'] in ('approved','closed'):ok(json.loads(m.read(m.PERMITS/('agent-targeted-authorization-'+j['run']+'.json'),32768))==pp,'GRANT_CHANGED')
  rec=reports[j['run']];rs={v['id']:v for v in rec['results']};ok(set(rs)=={v['id'] for v in pp['requests']} and set(j['turns'])<=set(rs) and rec['heldAtoms']==rec['projectHeldAtoms']=='0' and int(rec['projectSpentAtoms'])==ledger,'ACCOUNTING')
  for rid,v in rs.items():
   t=j['turns'].get(rid);ok(v['state'] in ('reconciled','unseen') and not (v['state']=='unseen' and t and t.get('status')!='BLOCKED_DEPENDENCY'),'NO_RESEND')
   if v['state']=='reconciled':
    ok(t and t.get('status') in ('send_requested','PASS','FAIL'),'NO_RESEND')
    if 'observed' in t:ok(all(t['observed'].get(k)==v.get(k) for k in ('id','calls','state','spentAtoms','question','answer')),'RECEIPTS')
 ok(set(st['closed'])==set(closed)|{c for j in st['jobs'] if j['state']=='closed' for c in j['cases']},'NEW_JOURNAL')
 if suffix:ok(st['jobs'] and st['jobs'][0].get('suffix')==suffix)
 io.state=st;io.recoveryOld=old
 if len(st['closed'])==sum(len(v) for v in io.cases.values()):
  m.show({'status':'FINISHED_REPORT_ONLY','paidCallsAdded':0});return
 m.write(marker,{'closed':False,'trialPath':str(io.file)})
 m.show({'priorEvaluated':16,'priorModelCalls':CALLS,'priorConfirmedRub':'5.262309285','successorCapRub':CAP,'priorRevoked':True,'sameModelSource':True,'oldAccountingRetained':True,'paidCallsAdded':0})
 unit=int(io.node('unit',dict(price=io.price))['quoteAtoms'])
 # Keep the historical execution/state machine byte-identical. Only the
 # registered, independently revalidated unsent suffix is passed as a one-turn
 # view of its original scenario. Evidence uses the original (second) ordinal.
 view={d:[({**c,'turns':c['turns'][1:]} if suffix and c['id']==suffix['case'] else c) for c in cs] for d,cs in io.cases.items()}
 # Respect dialogue order, but run costly-to-reserve whole scenarios before
 # single-turn ones. Filtering the view restricts selection, not authority.
 while True:
  pending=next((j for j in st['jobs'] if j['state']!='closed'),None)
  left=[(d,c) for d in st['datasets'] for c in view[d] if c['id'] not in st['closed']]
  if not left:r={'status':'FINISHED','scenarios':dict(st['closed'])};break
  available=m.core.atoms(CAP)-sum(int(j['spent']) for j in st['jobs'] if j['state']=='closed')
  choices=[(d,c) for d,c in left if len(c['turns'])*3*unit<=available]
  selected=pending['cases'] if pending else [max(choices,key=lambda e:len(e[1]['turns']))[1]['id']] if choices else []
  if not selected:r={'status':'OWNER_CAP_REACHED_NO_NEW_DISPATCH','notRun':[c['id'] for _,c in left]};break
  one={d:[c for c in cs if c['id'] in selected] for d,cs in view.items()}
  r=m.core.execute(st,one,unit,io)
  if r['status']!='FINISHED':break
 if r['status'] in ('FINISHED','OWNER_CAP_REACHED_NO_NEW_DISPATCH','ACCOUNT_CAPACITY_BLOCKED_NO_SEND'):m.write(marker,{'closed':True,'trialPath':str(io.file)})
 obs=[t['observed'] for j in st['jobs'] for t in j['turns'].values() if 'observed'in t]
 m.show({**r,'previousEvaluated':16,'newEvaluated':len(obs),'newCalls':sum(t['calls'] for t in obs),'newSpentRub':str(m.core.D(sum(int(t['spentAtoms']) for t in obs))/m.core.ATOM),'formalAcceptance':False})
 if r['status']!='FINISHED':return 4
 return 3 if any(v=='FAIL' for v in st['closed'].values()) else 0
def prepare_suffix(m,io,j,picks):
 s=j['suffix'];ok(getattr(io.a,'recover',False) and s['offset']==1 and j['cases']==['deadline-gap'] and j['ds']=='goal_history')
 old=io.recoveryOld;check_prefix(m,io,old,s);io.inventory('goal_history',remainingIds=['deadline-gap'])
 v=io.snap['goal_history'];f=io.state['fixtures']['goal_history'];ok(f==[io.owners['goal_history'],v['generation'],v['dataRevision'],v['globalRevision'],v['sealSha256'],v['parentScope'],v['budgetCohort']],'FIXTURE_CHANGED')
 p=copy.deepcopy(old['jobs'][-1]['permit']);oldr=p['requests'][1];ch=j['chats'][0]
 ok(s['revokedUnsentId']==oldr['id'] and ch['id']==oldr['chatId'] and ch['epoch']==oldr['chatEpoch'] and ch['ids'][0]!=oldr['id'])
 unit=int(io.node('unit',dict(price=io.price))['quoteAtoms']);end=stamp(io.state['campaignExpiresAt']);n=now();ok(n<end,'CAMPAIGN_EXPIRED')
 p.update(runId=j['run'],campaignId=io.state['campaignId'],campaignCapRub=CAP,capRub=j['remainingCapRub'],releaseSha=io.a.sha,sourceSha256=io.source,targetedSha256=io.state['evidence'],sealSha256=f[4],campaignStartsAt=io.state['campaignStartsAt'],campaignExpiresAt=io.state['campaignExpiresAt'],startsAt=m.stamp(n),expiresAt=m.stamp(min(n+dt.timedelta(minutes=110),end)),quoteAtoms=str(unit*3),requests=[{**oldr,'id':ch['ids'][0]}])
 j['permit']=p
