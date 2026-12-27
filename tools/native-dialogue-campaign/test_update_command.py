"""One foreground SSH command from outside the checkout; all privileged side
effects stubbed locally. Real interpreter, git object contents and digest checks."""
import errno,os,pty,re,select,shlex,subprocess,tempfile,time,unittest
from pathlib import Path
P=Path(__file__).parent.resolve()
BASE='b23943a747ffd2a80b1a946c86237df5fe009424'
def historic(name):
    return subprocess.check_output(['git','-C',str(P.parents[1]),'show',BASE+':tools/native-dialogue-campaign/'+name],text=True)
class Entry(unittest.TestCase):
 def check_entry(self,already,retire_fail=False):
    with tempfile.TemporaryDirectory() as temp:
        t=Path(temp);tool='d'*40;script=historic('update-and-run.sh');wrap=t/'legacy-update.sh';wrap.write_text(script)
        candidate=re.search('^candidate=(.*)$',script,re.M)[1];old=re.search('^base=(.*)$',script,re.M)[1];tree=re.search(r'candidate\^\{tree\}"\)" = (\w+)',script)[1]
        repo=P.parents[1];real_git=subprocess.run(['which','git'],capture_output=True,text=True,check=True).stdout.strip()
        def executable(name,content):
            path=t/name;path.write_text('#!/bin/sh\nset -eu\n'+content);path.chmod(0o700)
        executable('systemctl','echo /srv/cashneuro/staging/backend-releases/'+(candidate if already else old)+'/apps/api')
        executable('git',"""case "$3" in
rev-parse) case "$4" in *'^{}') exit 1;; *'^{commit}') echo """+tool+""";; *'^{tree}') echo """+tree+""";; *) echo """+candidate+""";; esac;;
merge-base) :;;
show) case "$4" in
*retire-prior.py) cat """+shlex.quote(str(P/'retire-prior.py'))+""";;
"""+tool+""":*operator.py) exec """+real_git+' -C '+shlex.quote(str(repo))+' show '+BASE+""":tools/native-dialogue-campaign/operator.py;;
*operator.py) exec """+real_git+' -C '+shlex.quote(str(repo))+""" show "$4";;
*update-source-directory-staging.sh) echo 'echo DEPLOY_CANDIDATE' ;;
*staging.sh) echo 'test -t 0 && test -t 1 || exit 9; echo STAGE "$3" "$4" "$5" "$6" "$7"';;
*) exit 89;; esac;;
*) exit 90;; esac""".replace('test -t 0 && test -t 1 || exit 9; echo STAGE "$3" "$4" "$5" "$6" "$7"','test -t 0 && test -t 1 || exit 9; echo STAGE "$@"'))
        executable('sudo',"""case "$1" in
mktemp) exec mktemp -d "$HOME/temporary.XXXXXXXX";;
/usr/bin/python3) echo RETIRE_VERIFIED; exit """+('1' if retire_fail else '0')+""";;
*) exec "$@";; esac""")
        pid,fd=pty.fork()
        if pid==0:
            try:os.chdir(temp);os.execve('/bin/bash',['bash',str(wrap),str(repo),tool,'--max-rub','100','--confirm','public-model-dialogues-v1'],{'HOME':temp,'PATH':temp+':/usr/bin:/bin','LANG':'C'})
            finally:os._exit(99)
        output=b'';end=time.monotonic()+12
        try:
            while time.monotonic()<end:
                if not select.select([fd],[],[],0.1)[0]:continue
                try:data=os.read(fd,4096)
                except OSError as e:
                    if e.errno==errno.EIO:break
                    raise
                if not data:break
                output+=data
            else:os.kill(pid,9);self.fail('implicit prompt or hang')
        finally:os.close(fd);_,rc=os.waitpid(pid,0)
        if retire_fail:
            self.assertNotEqual(os.waitstatus_to_exitcode(rc),0);self.assertNotIn(b'DEPLOY_CANDIDATE',output);self.assertNotIn(b'--resume-campaign',output);return
        self.assertEqual(os.waitstatus_to_exitcode(rc),0,output)
        self.assertEqual(output.count(b'DEPLOY_CANDIDATE'),int(not already));self.assertEqual(output.count(b'RETIRE_VERIFIED'),int(not already))
        self.assertLess(output.index(b'--prepare-free'),output.index(b'--resume-campaign'));self.assertIn(b'--max-rub 100 --confirm public-model-dialogues-v1',output)
 def test_old_sha_retires_deploys_gates_runs(self):self.check_entry(False)
 def test_new_sha_does_not_repeat_deployment(self):self.check_entry(True)
 def test_ambiguous_prior_never_deploys_or_starts(self):self.check_entry(False,True)

class CandidatePins(unittest.TestCase):
 def test_verified_candidate_base_and_invoked_operator_match_each_other(self):
    import hashlib
    repo=P.parents[1];sh=historic('update-and-run.sh');candidate=re.search('^candidate=(.*)$',sh,re.M)[1];old=re.search('^base=(.*)$',sh,re.M)[1]
    src=subprocess.check_output(['git','-C',str(repo),'show',candidate+':scripts/update-source-directory-staging.sh'],text=True)
    self.assertEqual(re.search('^base=(.*)$',src,re.M)[1],old)
    for name in ['operator.py','retire-prior.py']:self.assertIn(hashlib.sha256(historic(name).encode()).hexdigest(),sh)
    outer=(P/'staging.sh').read_text();auth=(repo/'scripts/staging-operations/authorize-acceptance.py').read_bytes()
    self.assertIn(hashlib.sha256((P/'operator.py').read_bytes()).hexdigest().encode(),auth);self.assertIn(hashlib.sha256(auth).hexdigest(),outer)
