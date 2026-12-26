"""Real foreground Bash / controlling PTY, with an unprivileged stub for sudo.
No project/systemd changes, fixture credentials, or model calls."""
import errno,os,pty,select,shlex,tempfile,time,unittest
from pathlib import Path
P=Path(__file__).parent.resolve()
class Tty(unittest.TestCase):
 def test_foreground_approval_then_private_report(self):
    with tempfile.TemporaryDirectory() as temp:
        t=Path(temp);tool='a'*40
        git=t/'git';git.write_text('#!/bin/sh\ncase "$3" in rev-parse) printf "%s\\n" "'+tool+'";; merge-base) exit 0;; show) cat '+shlex.quote(str(P/'operator.py'))+';; *) exit 99;; esac\n');git.chmod(0o700)
        sudo=t/'sudo';sudo.write_text('''#!/bin/sh
set -eu
case "$1" in
mktemp) exec mktemp -d "$HOME/runner.XXXXXXXX";;
*/python3)
 if test "$4" = --report; then echo '{"terminalTest":"report"}'; exit 0; fi
 test -t 0 && test -t 1 || exit 44
 printf 'SYNTHETIC_TTY_PROMPT: '; read -r answer; test "$answer" = LOCAL_TEST_CONFIRMATION; echo STAYED_FOREGROUND;;
*) exec "$@";;
esac
''');sudo.chmod(0o700)
        pid,fd=pty.fork()
        if pid==0:
            try:os.chdir(temp);os.execve('/bin/bash',['bash',str(P/'staging.sh'),temp,tool,'--recover-timezone','--max-rub','100','--confirm','public-model-dialogues-v1'],{'HOME':temp,'PATH':temp+':/usr/bin:/bin','LANG':'C'})
            finally:os._exit(99)
        output=b'';sent=False;end=time.monotonic()+12
        try:
            while time.monotonic()<end:
                if not select.select([fd],[],[],0.1)[0]:continue
                try:data=os.read(fd,4096)
                except OSError as e:
                    if e.errno==errno.EIO:break
                    raise
                if not data:break
                output+=data
                if not sent and b'SYNTHETIC_TTY_PROMPT:' in output:
                    # Only this local stub token; never answer a real owner's confirmation.
                    os.write(fd,b'LOCAL_TEST_CONFIRMATION\n');sent=True
            else:
                os.kill(pid,9);self.fail('foreground PTY timed out')
        finally:os.close(fd);_,status=os.waitpid(pid,0)
        self.assertTrue(sent,output);self.assertEqual(os.waitstatus_to_exitcode(status),0,output)
        self.assertIn(b'STAYED_FOREGROUND',output);reports=list(t.glob('cashneuro-model-dialogues.*.jsonl'))
        self.assertEqual(len(reports),1);self.assertEqual(reports[0].read_text().strip(),'{"terminalTest":"report"}')
        self.assertEqual(reports[0].stat().st_mode&0o077,0)
if __name__=='__main__':unittest.main()
