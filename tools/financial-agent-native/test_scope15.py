import copy,json,subprocess,tempfile,unittest,sys
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import scope15 as S,typed14 as B,test_typed14 as old,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class Scope(unittest.TestCase):
 def make(self,td):
  h=old.Contract.make(self,td);h.a.sha=S.BASE;h.file=h.m.STATE/S.BASE/B.PACKAGE/B.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  gr=h.grade_response
  h.grade_response=lambda c,i,t,o:dict(gr(c,i,t,o),status='FAIL' if c=='personal-plan' else 'PASS')
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(B.plan(h.m,h),3)
  h.grade_response=gr;spent=4600346032;i=0
  for j in h.state['jobs']:
   rr=h.report(j);s=0
   for r in rr['results']:
    i+=1;n=spent if i==21 else 200000000;spent-=n;s+=n;r.update(spentAtoms=str(n),calls=1);j['turns'][r['id']]['observed']=copy.deepcopy(r)
   rr.update(spentAtoms=str(s),modelCalls=len(rr['results']),projectSpentAtoms='4600346032');j.update(spent=str(s),calls=len(rr['results']));h.native[j['run']]=rr
  self.assertEqual(i,21);write(h.file,h.state);h.a=N(mode='run',dataset='all',package=S.PACKAGE,trial=S.TRIAL,sha='77'*20,slots=3,max_rub=S.CAP,confirm='targeted-scope-v1',reviewed_free_public_search=False)
  h.file=h.m.STATE/h.a.sha/S.PACKAGE/S.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'scope15.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'scope15.json').read_bytes());h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda p:B if p.name=='typed14.py' else load(p);h.capacity=lambda *_:12*unit;return h
 def test_budget_checks_and_no_duplicate_sends(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    old=h.chat_room;h.chat_room=lambda d:dict(owners=1,used=94,pending=0,holds=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):S.plan(h.m,h)
    self.assertFalse(h.sent);h.chat_room=old
    self.assertEqual(S.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(15,15,7));self.assertEqual(h.state['previous']['spentAtoms'],'4600346032');self.assertEqual(S.plan(h.m,h),4);self.assertEqual(len(h.sent),15)
 def test_exact_update_and_watch_use_the_same_detached_lane(self):
  import os
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+S.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-scope',str(root),sha,tree,'--update-from',S.BASE,'--package',S.PACKAGE,'--trial',S.TRIAL,'--slots','3','--max-rub',S.CAP,'--confirm','targeted-scope-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   fresh=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(fresh.returncode,0,fresh.stderr);obs=(t/'observed').read_text();self.assertIn('SCOPE_SERVICE=cashneuro-advice-scope-',fresh.stdout);self.assertIn('staging_owner.py targeted-scope '+sha,obs);self.assertIn(' scope\n',obs);self.assertNotIn('offline start',obs)
   if sha!=S.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   cmd[-3]='60.01';self.assertNotEqual(0,subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode)
 def test_pairing_is_not_an_unordered_set_and_empty_book_is_not_disclosure(self):
  row=dict(state='reconciled',status='completed',calls=2,answer='готово',question='тест',hasProposal=False,toolSteps=[],facts=[])
  t=dict(expect='choose',text='тест',review='Проверить смысл');row['facts']=[dict(sourceKind='calculation',displayed=True,outputKey='ending',variant=v,value=s) for v,s in [(1,'1560000'),(2,'1260000')]]
  self.assertEqual(S.grade('separate-scenarios',3,t,row)['status'],'FAIL')
  for f in row['facts']:f['variant']=3-f['variant']
  self.assertEqual(S.grade('separate-scenarios',3,t,row)['status'],'REVIEW')
  row.update(facts=[],toolSteps=[dict(tool='obligations.read',status='ok',warnings=['AGENT_NO_RECORDED_OBLIGATIONS'])]);c=S.grade('personal-plan',1,dict(t,expect='plan'),row)['checks']
  self.assertFalse(c['no_unneeded_registry_request']);self.assertTrue(c['no_detail_returned'])
