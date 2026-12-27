"""Pinned same-release owner command, from outside the git checkout with real
git objects/fetch and a controlling PTY. Stub only Timeweb's sudo/systemd."""
import errno,os,pty,select,shlex,subprocess,tempfile,time,unittest
from pathlib import Path
P=Path(__file__).resolve().parent;ROOT=P.parents[1]
TOOLBASE='b23943a747ffd2a80b1a946c86237df5fe009424'
PRODUCT='e3097890a2c6b248ae8f2e02a1587cfe538567d8'
class Entry(unittest.TestCase):
 def test_pinned_resume_never_deploys_or_runs_gate_or_second_prompt(self):
    with tempfile.TemporaryDirectory() as td:
        t=Path(td);repo=t/'source';target=t/'cashneuro-staging-src';stub=t/'bin';stub.mkdir()
        def git(c,*a,b=None,env=None):
            return subprocess.check_output(['git','-C',str(c),*a],input=b,env=env,stderr=subprocess.PIPE).decode().strip()
        # The real objects (including the verified product tree), isolated local
        # indices/refs and a child containing the current operator bytes.
        git(t,'init','-q',str(repo));adm=Path(git(ROOT,'rev-parse','--path-format=absolute','--git-common-dir'))
        (repo/'.git/objects/info/alternates').write_text(str(adm/'objects')+'\n')
        git(repo,'read-tree',TOOLBASE)
        for p in [P/'update-and-run.sh',P/'staging.sh',P/'operator.py',ROOT/'scripts/staging-operations/authorize-acceptance.py']:
            name=str(p.relative_to(ROOT));mode=git(ROOT,'ls-tree',TOOLBASE,'--',name).split()[0]
            blob=git(repo,'hash-object','-w','--stdin',b=subprocess.check_output(['git','-C',str(ROOT),'show','fa56262f11e3d95fd6f862103a6cac69b761679c:'+name]));git(repo,'update-index','--add','--cacheinfo',mode,blob,name)
        tree=git(repo,'write-tree');tool=git(repo,'-c','user.name=Test','-c','user.email=test@example.invalid','commit-tree',tree,'-p',TOOLBASE,'-m','test resume wrapper')
        git(repo,'update-ref','refs/heads/fixture',tool)
        git(t,'init','-q',str(target));(target/'.git/objects/info/alternates').write_text(str(repo/'.git/objects')+'\n');git(target,'remote','add','origin',str(repo))
        (stub/'systemctl').write_text('#!/bin/sh\necho "/srv/cashneuro/staging/backend-releases/$SIM_ACTIVE/apps/api"\n')
        (stub/'sudo').write_text('''#!/bin/sh
set -eu
case "$1" in
 test) test "$2" = -s && test "$3" = "/var/lib/cashneuro-native-model-dialogues/$SIM_EXPECTED/campaign.json" && test "$SIM_CAMPAIGN" = yes;;
 mktemp) exec mktemp -d "$HOME/runner.XXXXXXXX";;
 /usr/bin/python3) case "$3" in
 -) cat >/dev/null; echo VERIFIED_INSTALL_BOUNDARY;;
 *) if test "$4" = --report; then echo '{"test":"report"}'; else test -t 0 && test -t 1; test "$4" = --resume-campaign && test "$5" = --max-rub && test "$6" = 100 && test "$7" = --confirm && test "$8" = public-model-dialogues-v1 && echo ONLY_EXACT_RESUME; fi;; esac;;
 *) exec "$@";;
esac
''')
        for p in stub.iterdir():p.chmod(0o700)
        cmd='''set -Eeuo pipefail;umask 077
repo="$HOME/cashneuro-staging-src"; tool='''+tool+'''
git -C "$repo" fetch --no-tags origin "$tool"
test "$(git -C "$repo" rev-parse "$tool^{commit}")" = "$tool"
test "$(git -C "$repo" rev-parse "$tool^{tree}")" = '''+tree+'''
f=$(mktemp); trap 'rm -f -- "$f"' EXIT
git -C "$repo" show "$tool:tools/native-dialogue-campaign/update-and-run.sh" >"$f"
bash "$f" "$repo" "$tool" --max-rub 100 --confirm public-model-dialogues-v1'''
        for active,campaign,expected in [(PRODUCT,'yes',True),(PRODUCT,'no',False),(TOOLBASE,'yes',False)]:
            pid,fd=pty.fork()
            if not pid:
                try:os.chdir(t);os.execve('/bin/bash',['bash','-c',cmd],dict(PATH=str(stub)+':/usr/bin:/bin',HOME=str(t),LANG='C',SIM_ACTIVE=active,SIM_EXPECTED=PRODUCT,SIM_CAMPAIGN=campaign))
                finally:os._exit(99)
            data=b'';end=time.monotonic()+12
            try:
                while time.monotonic()<end:
                    if not select.select([fd],[],[],0.1)[0]:continue
                    try:buf=os.read(fd,8192)
                    except OSError as e:
                        if e.errno==errno.EIO:break
                        raise
                    if not buf:break
                    data+=buf
                else:os.kill(pid,9);self.fail('unexpected prompt/time out')
            finally:os.close(fd);_,rc=os.waitpid(pid,0)
            self.assertEqual(os.waitstatus_to_exitcode(rc)==0,expected,data);self.assertEqual(data.count(b'ONLY_EXACT_RESUME'),int(expected),data)
        self.assertEqual(len(list(t.glob('cashneuro-model-dialogues.*.jsonl'))),1)
