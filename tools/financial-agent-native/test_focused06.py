import copy,json,sys,tempfile,unittest,subprocess,os
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import focused06 as F,recovery05 as R,campaign as core,advice_quality as G
from test_recovery05 import Harness,H,U,write,unit,sets,permit
class Focused(unittest.TestCase):
 def synthetic(self,td):
  h=Harness(self,td);h.a.sha=F.PARENT;h.file=h.m.STATE/F.PARENT/F.PACKAGE/R.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  # Build the original split via the actual recovery planner, never by
  # pretending that the already-paid prefix was a new request.
  self.assertEqual(h.go(),3);st=h.state;latest=F.LATEST
  costs=[688918958,1075405089,625236008,385579280,601008698,351717302,370868679,414116349];counts=[2,3,2,1,1,1,1,2]
  self.assertEqual(len(st['jobs']),len(latest))
  for j,r,n,v in zip(st['jobs'],latest,counts,costs):
   rec=h.report(j);j['run']=j['permit']['runId']=r;j.update(spent=str(v),calls=n)
   for i,x in enumerate(rec['results']):x.update(calls=n if i==0 else 0,spentAtoms=str(v if i==0 else 0));j['turns'][x['id']]['observed']=dict(x)
   rec.update(projectSpentAtoms='4512850363',spentAtoms=str(v),modelCalls=n);h.native[r]=rec
   write(h.m.PERMITS/('agent-targeted-authorization-'+r+'.json'),j['permit']);write(h.m.PERMITS/('paused-'+r),1)
  st['closed']['deposit-capitalization']='FAIL';write(h.file,st);h.file=h.m.STATE/('a'*40)/F.PACKAGE/F.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.a=N(mode='run',sha='a'*40,package=F.PACKAGE,trial=F.TRIAL,max_rub=F.CAP,slots=2,dataset='all',confirm='targeted-advice-v1',reviewed_free_public_search=False)
  write(h.m.PERMITS/('agent-retained-liability-'+h.old['campaignId']+'.json'),{'synthetic':1})
  h.m.q=HERE/'staging_owner.py';h.m.need=core.need;h.m.load=lambda _:R;h.net.clear();h.sent.clear();h.dropped=False;h.crash=False
  def prep(j,picks):
   for c in j['chats']:c['epoch']=U()
   p=permit(h.state,j,picks,h.f[j['ds']]);p['policy']['maxModelCalls']=2;p['quoteAtoms']=str(unit*2*len(p['requests']));j['permit']=p
  h.prepare=prep;h.evidence=lambda preferred=None:'1'*64
  origInv=h.inventory
  def inventory(d,**kw):origInv(d,**kw);return {'fixtureVerified':True,'capFits':True}
  h.inventory=inventory
  h.grade_response=lambda c,i,t,o:dict(status='REVIEW' if c=='risk-horizon' else 'PASS',originalStatus='PASS',checks={})
  return h
 def test_exact_followup_no_replay_and_review_not_a_pass(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *x:None):
   h=self.synthetic(td);self.assertEqual(F.plan(h.m,h),0);self.assertEqual(len(h.sent),12);self.assertEqual(sorted(h.state['closed'].values()),['PASS']*5+['REVIEW'])
   self.assertEqual(F.plan(h.m,h),4);self.assertEqual(len(h.sent),12);self.assertEqual(h.state['capRub'],'23.30')
   self.assertEqual(len(set(h.sent)),12)
 def test_hold_unseen_or_budget_change_blocks_before_new_send(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *x:None):
   h=self.synthetic(td)
   for run in [R.RUNS[1],F.LATEST[-1]]:
    h.native[run]['projectHeldAtoms']='1'
    with self.assertRaisesRegex(ValueError,'PREDECESSOR'):F.plan(h.m,h)
    h.native[run]['projectHeldAtoms']='0'
   h.a.max_rub='23.31'
   with self.assertRaisesRegex(ValueError,'SCOPE'):F.plan(h.m,h)
   self.assertEqual(h.sent,[])
 def test_transport_or_foreign_fixture_never_passes_by_prose(self):
  obs={'state':'reconciled','answer':'Через год активы могут стоить меньше вложенного.','advice':{'status':'complete','blocks':[{'kind':'conclusion','text':'Это срок.'}]}}
  t={'status':'FAIL','checks':{'published':True,'question':True,'recommendation':False},'observed':obs}
  bad,review=G.focused_grade('risk-horizon',1,t);self.assertFalse(bad);self.assertTrue(review)
  obs['answer']='Потерь не бывает, это гарантировано.';self.assertTrue(G.focused_grade('risk-horizon',1,t)[1])
  obs['state']='uncertain';self.assertTrue(G.focused_grade('risk-horizon',1,t)[0]);obs['state']='reconciled';obs['hasProposal']=True;self.assertIn('reconciled_no_proposal',G.focused_grade('risk-horizon',1,t)[0])
  self.assertIn('user_scenario_rate_visible',G.focused_grade('deposit-capitalization',2,t)[0])
 def test_from_home_before_and_after_install(self):
  # Shell itself executes from outside the checkout. Substitutes systemctl
  # and systemd-run only; never start a real service in this unit test.
  root=HERE.parents[1];h=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tr=subprocess.check_output(['git','rev-parse',h+'^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   tmp=Path(td)
   for name,s in [('systemctl','if [ "$1" = is-active ];then exit 3;fi'),('sudo','echo "$@"')]:
    p=tmp/name;p.write_text('#!/bin/sh\n'+s+'\n');p.chmod(0o755)
   base=['bash',str(HERE/'staging.sh'),'targeted-focused',str(root),h,tr,'--package','advice-v1','--trial',F.TRIAL,'--slots','2','--max-rub',F.CAP,'--confirm','targeted-advice-v1']
   env={**os.environ,'PATH':td+':'+os.environ['PATH']};r=subprocess.run(base,cwd=td,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('/usr/bin/systemd-run',r.stdout);self.assertIn('/srv/cashneuro/staging/backend-releases/'+h+'/tools/financial-agent-native/staging_owner.py',r.stdout);self.assertNotIn('--wait',r.stdout)
   base[-3]='23.31';r=subprocess.run(base,cwd=td,env=env,capture_output=True,text=True);self.assertNotEqual(r.returncode,0);self.assertNotIn('systemd-run',r.stdout)

 def test_deployment_shell_paired_with_exact_installed_worker(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse',sha+'^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);release='/srv/cashneuro/staging/backend-releases/'+F.PARENT+'/apps/api';(t/'wd').write_text(release)
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   # HEAD may be the deployed parent during working-tree tests; use an
   # already-active installation in that case. On the committed tree this
   # exercises archive, build, backup/deploy invocation and worker launch.
   env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td};cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-focused',str(root),sha,tree,'--update-from',F.PARENT,'--package',F.PACKAGE,'--trial',F.TRIAL,'--slots','2','--max-rub',F.CAP,'--confirm','targeted-advice-v1']
   r=subprocess.run(cmd,env=env,cwd=t,text=True,capture_output=True);self.assertEqual(r.returncode,0,r.stderr);seen=(t/'observed').read_text()
   self.assertIn('--unit=cashneuro-advice-focused-',seen);self.assertIn(sha+'/tools/financial-agent-native/staging_owner.py targeted-focused',seen)
   if sha!=F.PARENT:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',seen)
   self.assertNotIn('offline start',seen);self.assertNotIn('--rollback',seen)
