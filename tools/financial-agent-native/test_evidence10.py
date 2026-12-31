import copy,json,tempfile,unittest,sys,subprocess,os
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace as N
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import campaign as core,reason10 as E,authority09 as A,route08 as G,field07 as F,focused06,recovery05 as R
import test_authority09 as previous
from test_recovery05 import write,H
class Evidence(unittest.TestCase):
 def make(self,td):
  h=previous.Authority.make(self,td);h.a.sha=E.BASE;h.file=h.m.STATE/E.BASE/A.PACKAGE/A.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  with patch.object(R,'dbcheck',lambda *a:None),patch.object(G,'PREV_JOURNAL',h.synthetic06):self.assertEqual(A.plan(h.m,h),0)
  left=2757647100;calls=14;rows=sum(len(j['turns']) for j in h.state['jobs']);i=0
  for j in h.state['jobs']:
   rr=h.report(j);sv=cv=0
   for r in rr['results']:
    i+=1;t=j['turns'][r['id']];n=left if i==rows else 2757647100//rows;c=calls if i==rows else 2 if i<=3 else 1
    calls-=c;left-=n;r.update(calls=c,spentAtoms=str(n));t['observed']=copy.deepcopy(r);cv+=c;sv+=n
   rr.update(spentAtoms=str(sv),modelCalls=cv,projectSpentAtoms='2757647100');j.update(spent=str(sv),calls=cv);h.native[j['run']]=rr
  write(h.file,h.state);h.a=N(mode='run',dataset='all',package=E.PACKAGE,trial=E.TRIAL,sha='22'*20,slots=3,max_rub=E.CAP,confirm='targeted-evidence-v1',reviewed_free_public_search=False);h.file=h.m.STATE/h.a.sha/E.PACKAGE/E.TRIAL/'campaign.json';h.file.parent.mkdir(parents=True)
  h.cases=json.loads((HERE/'reason10.json').read_text())['datasets'];h.meta['questionCorpusSha256']=H((HERE/'reason10.json').read_bytes());h.sent=[];h.input=[];h.net={}
  h.m.load=lambda p:{'authority09.py':A,'route08.py':G,'field07.py':F,'recovery05.py':R,'focused06.py':focused06}[p.name];return h
 def test_closed_predecessor_and_no_resend(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);pr=json.loads((h.m.STATE/'active-trial.json').read_bytes());before=Path(pr['trialPath']).read_bytes()
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    self.assertEqual(E.plan(h.m,h),0);self.assertEqual((len(h.sent),len(set(h.sent)),len(h.state['closed'])),(8,8,8))
    self.assertEqual(h.state['previous']['completedTurns'],11);self.assertEqual(h.state['previous']['spentAtoms'],'2757647100')
    self.assertEqual(E.plan(h.m,h),4);self.assertEqual(len(h.sent),8);self.assertEqual(Path(pr['trialPath']).read_bytes(),before)
 def test_open_or_unknown_previous_is_not_a_new_permit(self):
  with tempfile.TemporaryDirectory() as td,patch.object(R,'dbcheck',lambda *a:None):
   h=self.make(td);r=h.native[h.state['jobs'][-1]['run']]
   with patch.object(G,'PREV_JOURNAL',h.synthetic06):
    for k,v in [('projectHeldAtoms','1'),('spentAtoms','0'),('modelCalls',0)]:
     old=r[k];r[k]=v
     with self.assertRaisesRegex(ValueError,'PREDECESSOR'):E.plan(h.m,h)
     r[k]=old
    h.a.max_rub='42.01'
    with self.assertRaisesRegex(ValueError,'SCOPE'):E.plan(h.m,h)
    self.assertFalse(h.sent)
 def test_cli_shell_from_outside_checkout(self):
  root=HERE.parents[1];sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip();tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=root,text=True).strip()
  with tempfile.TemporaryDirectory() as td:
   t=Path(td);(t/'wd').write_text('/srv/cashneuro/staging/backend-releases/'+E.BASE+'/apps/api')
   shims={'systemctl':'if [ "$1" = is-active ];then exit 3;else cat "$HOME/wd";fi','curl':"echo '{\"status\":\"ok\",\"profile\":\"finance\",\"analyzerNext\":\"all-staging\"}'",'node':'if [ "$1" = -p ];then echo 24;fi','pnpm':'echo 11.25.0','sudo':'echo "$@" >> "$HOME/observed"; case "$*" in *--inspect-api-origin*)echo https://test.cashneuro.ru;; *--inspect-control-origin*)echo https://admin.test.cashneuro.ru;; esac'}
   for k,b in shims.items():p=t/k;p.write_text('#!/bin/sh\n'+b+'\n');p.chmod(0o755)
   cmd=['bash',str(HERE/'staging.sh'),'update-and-targeted-evidence',str(root),sha,tree,'--update-from',E.BASE,'--package',E.PACKAGE,'--trial',E.TRIAL,'--slots','3','--max-rub',E.CAP,'--confirm','targeted-evidence-v1'];env={**os.environ,'PATH':td+':'+os.environ['PATH'],'HOME':td}
   r=subprocess.run(cmd,cwd=t,env=env,capture_output=True,text=True);self.assertEqual(r.returncode,0,r.stderr);self.assertIn('EVIDENCE_SERVICE=cashneuro-advice-evidence-',r.stdout);obs=(t/'observed').read_text()
   if sha!=E.BASE:self.assertIn('--full-staging --preserve-active-ai --analyzer-next-all',obs)
   self.assertIn('staging_owner.py targeted-evidence '+sha,obs);self.assertNotIn('--wait',obs);self.assertNotIn('offline start',obs)
   cmd[-3]='42.01';self.assertNotEqual(subprocess.run(cmd,cwd=t,env=env,capture_output=True).returncode,0);self.assertEqual(obs,(t/'observed').read_text())
