import copy,json,subprocess,tempfile,unittest,sys,contextlib,io,runpy
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import atlas17 as A,calendar16 as C,test_calendar16 as prev,route08 as G,recovery05 as R
from test_recovery05 import H,write,unit
class Atlas(unittest.TestCase):
 def fixture(self,td):
  h=prev.Calendar.make(self,td);h.a.sha=A.BASE;h.file=h.m.STATE/A.BASE/C.PACKAGE/C.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  g=h.grade_response;h.grade_response=lambda c,i,t,o:dict(g(c,i,t,o),status='FAIL' if (c,i) in [('zero-loan-contract',1),('credit-statement-proof',2)] else 'PASS')
  h.chat_room=lambda d:dict(owners=1,used=73,holds=0,pending=0)
  with patch.object(R,'dbcheck',lambda *x:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(C.plan(h.m,h),3)
  h.grade_response=g;left=5848728076;i=0
  for j in h.state['jobs']:
   rr=h.report(j);cost=calls=0
   for r in rr['results']:
    if r['state']=='unseen':continue
    i+=1;n=left if i==21 else 200000000;left-=n;c=2 if i<=3 else 1;cost+=n;calls+=c;r.update(spentAtoms=str(n),calls=c);j['turns'][r['id']]['observed']=copy.deepcopy(r)
   rr.update(spentAtoms=str(cost),modelCalls=calls,projectSpentAtoms='5848728076');j.update(spent=str(cost),calls=calls);h.native[j['run']]=rr
  self.assertEqual(i,21);write(h.file,h.state);h.a=N(mode='run',dataset='all',package=A.PACKAGE,trial=A.TRIAL,sha='99'*20,slots=3,max_rub=A.CAP,confirm='targeted-atlas-v1',reviewed_free_public_search=False)
  h.file=h.m.STATE/h.a.sha/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True);h.cases=json.loads((HERE/'atlas17.json').read_bytes())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'atlas17.json').read_bytes());h.sent=[];h.input=[];h.net={};load=h.m.load;h.m.load=lambda p:C if p.name=='calendar16.py' else load(p);h.capacity=lambda *_:9*unit;return h
 def test_owned_budget_replay_and_capacity(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.fixture(td)
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    h.chat_room=lambda d:dict(owners=1,used=90,holds=0,pending=0)
    with self.assertRaisesRegex(ValueError,'CHAT_CAPACITY'):A.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,used=85,holds=1,pending=0)
    with self.assertRaisesRegex(ValueError,'ACCOUNT_RECONCILIATION'):A.plan(h.m,h)
    h.chat_room=lambda d:dict(owners=1,used=85,holds=0,pending=0)
    self.assertFalse(h.sent);self.assertEqual(A.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(22,22,11));self.assertEqual(h.state['previous']['spentAtoms'],'5848728076');self.assertEqual(A.plan(h.m,h),4);self.assertEqual(len(h.sent),22)
 def test_full_monitor_main_all_lanes_reconnect_and_terminal(self):
  # Exercise the whole installed CLI: path/uid and external commands are the
  # ONLY boundaries substituted; main->watch->quality route is not mocked.
  sha='a'*40;path=HERE/'watch-typed.py';w=runpy.run_path(str(path));main=w['main'];g=main.__globals__;folder=g['RELEASES']/sha/'tools/financial-agent-native'
  for lane,(pkg,trial,total,ready) in g['LANES'].items():
   for start in [0,123]:
    calls=[];states=iter(['active','inactive','inactive']);unitname=g['unit_name'](lane,sha)
    def run(cmd,**kw):
     calls.append(cmd);head=cmd[0]
     if head=='/usr/bin/systemctl':self.assertEqual(cmd[-1],unitname);return N(stdout='ActiveState='+next(states)+'\nInvocationID='+('b'*32),returncode=0)
     if head=='/usr/bin/journalctl':
      self.assertIn(unitname,cmd)
      payload=[] if any(x.startswith('--after-cursor') for x in cmd) else [dict(phase=ready,turns=total,scenarios=10),*[dict(case='fixture',turn=i+1,status='PASS') for i in range(total)],dict(status='FINISHED')]
      return N(stdout='\n'.join(json.dumps({'__CURSOR':'c'+str(i),'MESSAGE':json.dumps(x)}) for i,x in enumerate(payload)),returncode=0)
     self.assertEqual(cmd,['/usr/bin/python3','-IB',str(folder/'quality-report.py'),sha,pkg,trial]);return N(returncode=0)
    stream=io.StringIO()
    with patch.dict(g,{'__file__':str(folder/'watch-typed.py')}),patch('os.geteuid',return_value=0),patch.object(sys,'argv',[str(path),sha,str(start),lane]),patch('subprocess.run',side_effect=run),patch('time.sleep',lambda n:None),contextlib.redirect_stdout(stream):
     self.assertEqual(main(),0,stream.getvalue())
    self.assertIn(str(total)+'/'+str(total),stream.getvalue());self.assertIn('FINISHED',stream.getvalue());self.assertEqual(sum(c[0]=='/usr/bin/python3' for c in calls),1)
 def test_corpus_is_new_and_operator_paths_are_pinned(self):
  c=json.loads((HERE/'atlas17.json').read_bytes())['datasets'];texts=[t['text'] for x in c['credit_ledger'] for t in x['turns']]
  self.assertEqual(len(set(texts)),22);self.assertEqual(len(c['credit_ledger']),11);self.assertEqual(H((HERE/'atlas17.json').read_bytes()),A.PIN)
  for p in HERE.glob('*.json'):
   if p.name!='atlas17.json':self.assertFalse(any(json.dumps(t,ensure_ascii=False) in p.read_text() for t in texts))

 def test_exact_update_and_watch_use_the_same_detached_lane(self):
  import os
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+A.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-atlas',str(root),sha,tree,'--update-from',A.BASE,'--package',A.PACKAGE,'--trial',A.TRIAL,'--slots','3','--max-rub',A.CAP,'--confirm','targeted-atlas-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   fresh=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(fresh.returncode,0,fresh.stderr);obs=(t/'observed').read_text();self.assertIn('ATLAS_SERVICE=cashneuro-advice-atlas-',fresh.stdout);self.assertIn('staging_owner.py targeted-atlas '+sha,obs);self.assertIn(' atlas\n',obs);self.assertNotIn('offline start',obs)
   if sha!=A.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   cmd[-3]='45.01';self.assertNotEqual(0,subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode)
