import copy,json,subprocess,tempfile,unittest,sys,contextlib,io,runpy
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import prism18 as A,atlas17 as C,test_atlas17 as prev,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class Prism(unittest.TestCase):
 def fixture(self,td):
  h=prev.Atlas.fixture(self,td);h.a.sha=A.BASE;h.file=h.m.STATE/A.BASE/C.PACKAGE/C.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  g=h.grade_response;h.grade_response=lambda c,i,t,o:dict(g(c,i,t,o),status='FAIL' if (c,i) in [('loan-with-target',1),('posted-october',1)] else 'PASS')
  h.chat_room=lambda d:dict(owners=1,used=73,holds=0,pending=0)
  with patch.object(R,'dbcheck',lambda *x:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(C.plan(h.m,h),3)
  h.grade_response=g;left=5113576308;i=0
  for j in h.state['jobs']:
   rr=h.report(j);cost=calls=0
   for r in rr['results']:
    if r['state']=='unseen':continue
    i+=1;n=left if i==20 else 200000000;left-=n;c=2 if i<=4 else 1;cost+=n;calls+=c;r.update(spentAtoms=str(n),calls=c);j['turns'][r['id']]['observed']=copy.deepcopy(r)
   rr.update(spentAtoms=str(cost),modelCalls=calls,projectSpentAtoms='5113576308');j.update(spent=str(cost),calls=calls);h.native[j['run']]=rr
  self.assertEqual(i,20);write(h.file,h.state);h.a=N(mode='run',dataset='all',package=A.PACKAGE,trial=A.TRIAL,sha='aa'*20,slots=3,max_rub=A.CAP,confirm='targeted-prism-v1',reviewed_free_public_search=False)
  h.file=h.m.STATE/h.a.sha/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'prism18.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'prism18.json').read_bytes());h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda p:C if p.name=='atlas17.py' else load(p);h.capacity=lambda *_:9*unit;return h
 def test_owned_budget_replay_and_capacity(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.fixture(td)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    h.chat_room=lambda d:dict(owners=1,used=99,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):A.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,used=96 if d=='credit_ledger' else 90,holds=1,pending=0)
    with self.assertRaisesRegex(ValueError,'ACCOUNT_RECONCILIATION'):A.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,used=96 if d=='credit_ledger' else 90,holds=0,pending=0)
    old=h.m.STATE/A.UNSENT/A.PACKAGE/A.TRIAL/'campaign.json';old.parent.mkdir(parents=True);write(old,{'jobs':[]})
    with self.assertRaisesRegex(ValueError,'PRIOR_ATTEMPT_NEEDS_RECONCILIATION'):A.plan(h.m,h)
    old.unlink();self.assertFalse(h.sent);self.assertEqual(A.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(20,20,10));self.assertEqual(h.state['previous']['spentAtoms'],'5113576308');self.assertEqual(A.plan(h.m,h),4);self.assertEqual(len(h.sent),20)
 def test_corpus_is_new_and_operator_paths_are_pinned(self):
  c=json.loads((HERE/'prism18.json').read_bytes())['datasets'];texts=[t['text'] for d in ('credit_ledger','goal_history') for x in c[d] for t in x['turns']]
  self.assertEqual(len(set(texts)),20);self.assertEqual(len(c['credit_ledger']),2);self.assertEqual(H((HERE/'prism18.json').read_bytes()),A.PIN)
  for p in HERE.glob('*.json'):
   if p.name=='audit19.json':
    # Successor explicitly replays four observed requests plus the unexecuted
    # basket follow-up. No other overlap is allowed; M18's original 20 stay pinned.
    later=json.loads(p.read_bytes())['datasets'];rows={t['text'] for cs in later.values() for sc in cs for t in sc['turns']}
    self.assertEqual({(sc['id'],i) for cs in c.values() for sc in cs for i,t in enumerate(sc['turns'],1) if t['text'] in rows},{('mixed-loan',1),('interest-vs-basis',1),('inflation-relations',1),('inflation-relations',2),('reference-not-offer',1)})
   elif p.name!='prism18.json':self.assertFalse(any(json.dumps(t,ensure_ascii=False) in p.read_text() for t in texts))

 def test_exact_update_and_watch_use_the_same_detached_lane(self):
  import os
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+A.UNSENT+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-prism',str(root),sha,tree,'--update-from',A.UNSENT,'--package',A.PACKAGE,'--trial',A.TRIAL,'--slots','3','--max-rub',A.CAP,'--confirm','targeted-prism-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   fresh=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(fresh.returncode,0,fresh.stderr);obs=(t/'observed').read_text();self.assertIn('PRISM_SERVICE=cashneuro-advice-prism-',fresh.stdout);self.assertIn('staging_owner.py targeted-prism '+sha,obs);self.assertIn(' prism\n',obs);self.assertNotIn('offline start',obs)
   if sha!=A.UNSENT:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   cmd[-3]='45.01';self.assertNotEqual(0,subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode)
