import copy,json,subprocess,tempfile,unittest,sys
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import calendar16 as C,scope15 as S,test_scope15 as previous,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class Calendar(unittest.TestCase):
 def make(self,td):
  h=previous.Scope.make(self,td);h.a.sha=C.BASE;h.file=h.m.STATE/C.BASE/S.PACKAGE/S.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  g=h.grade_response;h.grade_response=lambda c,i,t,o:dict(g(c,i,t,o),status='FAIL' if c=='personal-plan' or (c,i)==('three-variants',4) else 'PASS')
  with patch.object(R,'dbcheck',lambda *x:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(S.plan(h.m,h),3)
  h.grade_response=g;left=3646920155;i=0
  for j in h.state['jobs']:
   rr=h.report(j);cost=calls=0
   for r in rr['results']:
    i+=1;n=left if i==15 else 200000000;left-=n;c=2 if i==1 else 1;cost+=n;calls+=c;r.update(spentAtoms=str(n),calls=c);j['turns'][r['id']]['observed']=copy.deepcopy(r)
   rr.update(spentAtoms=str(cost),modelCalls=calls,projectSpentAtoms='3646920155');j.update(spent=str(cost),calls=calls);h.native[j['run']]=rr
  self.assertEqual(i,15);write(h.file,h.state);h.a=N(mode='run',dataset='all',package=C.PACKAGE,trial=C.TRIAL,sha='88'*20,slots=3,max_rub=C.CAP,confirm='targeted-calendar-v1',reviewed_free_public_search=False)
  h.file=h.m.STATE/h.a.sha/C.PACKAGE/C.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'calendar16.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'calendar16.json').read_bytes());h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda p:S if p.name=='scope15.py' else load(p);h.capacity=lambda *_:9*unit;return h
 def test_independent_budget_and_replay(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    h.chat_room=lambda d:dict(owners=1,used=89,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):C.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,used=73,holds=1,pending=0)
    with self.assertRaisesRegex(ValueError,'ACCOUNT_RECONCILIATION'):C.plan(h.m,h)
    self.assertFalse(h.sent);h.chat_room=lambda d:dict(owners=1,used=73,holds=0,pending=0)
    self.assertEqual(C.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(22,22,12));self.assertEqual((h.state['previous']['spentAtoms'],h.state['previous']['completedTurns']),('3646920155',15));self.assertEqual(C.plan(h.m,h),4);self.assertEqual(len(h.sent),22)
 def test_new_texts_do_not_repeat_public_suites(self):
  def extract(x):
   if isinstance(x,list):return [t for v in x for t in extract(v)]
   if isinstance(x,dict):return ([x['text']] if isinstance(x.get('text'),str) else [])+[t for v in x.values() for t in extract(v)]
   return []
  new=set(extract(json.loads((HERE/'calendar16.json').read_bytes())));self.assertEqual(len(new),22)
  prev=set(t for f in HERE.glob('*.json') if f.name!='calendar16.json' for t in extract(json.loads(f.read_bytes())));self.assertFalse(new&prev)
 def test_grades_only_requested_calendar_period_and_scope(self):
  t=dict(text='сводка',expect='window',review='review');row=dict(state='reconciled',status='completed',question='сводка',answer='В данном графике записей нет.',hasProposal=False,calls=2,windowBasis={'asOf':'2027-01-01'},toolSteps=[dict(tool='obligations.window',status='ok',warnings=['AGENT_OBLIGATIONS_SUMMARY'])],facts=[dict(outputKey='scheduled_occurrences',value='0',period={'from':'2027-02-01','through':'2027-02-28'})])
  self.assertEqual(C.grade('move-with-schedule',1,t,row)['status'],'REVIEW')
  row['facts'][0]['period']['from']='2027-01-01';self.assertEqual(C.grade('move-with-schedule',1,t,row)['status'],'FAIL')
 def test_exact_update_and_watch_use_the_same_detached_lane(self):
  import os
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+C.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-calendar',str(root),sha,tree,'--update-from',C.BASE,'--package',C.PACKAGE,'--trial',C.TRIAL,'--slots','3','--max-rub',C.CAP,'--confirm','targeted-calendar-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   fresh=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(fresh.returncode,0,fresh.stderr);obs=(t/'observed').read_text();self.assertIn('CALENDAR_SERVICE=cashneuro-advice-calendar-',fresh.stdout);self.assertIn('staging_owner.py targeted-calendar '+sha,obs);self.assertIn(' calendar\n',obs);self.assertNotIn('offline start',obs)
   if sha!=C.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   cmd[-3]='45.01';self.assertNotEqual(0,subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode)
