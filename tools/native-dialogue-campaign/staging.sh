#!/usr/bin/env bash
# Launcher for the standalone operator. Does not deploy the code on the tool branch.
set -Eeuo pipefail
umask 077
repo=${1:?existing git checkout required}; tool_sha=${2:?exact tool commit required}; shift 2
[[ "$tool_sha" =~ ^[a-f0-9]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool_sha^{commit}")" = "$tool_sha"
git -C "$repo" merge-base --is-ancestor 76b1295011de6d0201d6d1fd2c45a6a7bb7a5e93 "$tool_sha"
# No implicit paid command or implicit budget.
case "${1:-}" in
 --preflight|--prepare-free|--report|--plan) test "$#" -eq 1;;
 --run|--recover-timezone|--resume-campaign) test "$#" -eq 5 && test "$2" = --max-rub && test "$4" = --confirm && test "$5" = public-model-dialogues-v1;;
 *) echo 'Explicit --preflight, --prepare-free, --report or --run --max-rub N --confirm public-model-dialogues-v1 required' >&2; exit 2;;
esac
d=$(sudo mktemp -d /run/cashneuro-dialogue.XXXXXXXX)
trap 'sudo rm -f -- "$d/operator.py" "$d/owner-grant.json" "$d/authorizer.py" "$d/worker.py"; sudo rmdir -- "$d"' EXIT
git -C "$repo" show "$tool_sha:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/operator.py" >/dev/null
sudo chmod 600 "$d/operator.py"
printf '%s  %s\n' 9956ec91ebac3f0f6813c340b4d2c79649739e55735acaa8d683c460193e5bcc "$d/operator.py" | sudo sha256sum -c --status
if [[ $1 == --run || $1 == --recover-timezone || $1 == --resume-campaign ]]; then
 # sudo and all interactive descendants run in the actual foreground, never
 # on the left of a pipeline. The sidecar later materializes the private JSONL.
 test -t 0 && test -t 1 || { echo USE_FOREGROUND_SSH_TERMINAL >&2; exit 2; }
 out=$(mktemp "$HOME/cashneuro-model-dialogues.XXXXXXXX.jsonl")
 if [[ $1 == --resume-campaign ]]; then
  [[ $3 == 100 ]]
  # Install only the explicitly selected staging authorization-tool extension.
  # Native bundle is a dedicated root-owned directory, NOT the release/app tree.
  # Verify the currently installed *and* replacement bytes before atomic installation.
  auth=/usr/local/lib/cashneuro-staging-operations-v1/scripts/staging-operations/authorize-acceptance.py
  git -C "$repo" show "$tool_sha:scripts/staging-operations/authorize-acceptance.py" | sudo tee "$d/authorizer.py" >/dev/null
  printf '%s  %s\n' 9ee96ee6e57c987e89d55c9a4a7e38db15749e13d81e90b239a41072c873bcef "$d/authorizer.py" | sudo sha256sum -c --status
  worker=/usr/local/lib/cashneuro-staging-operations-v1/scripts/staging-operations/paid.py
  git -C "$repo" show "$tool_sha:scripts/staging-operations/paid.py" | sudo tee "$d/worker.py" >/dev/null
  printf '%s  %s\n' cd0ce5bf1d6340a36a13e4d34f6fd21b7b13d5ae835ad705cf73c7c5c9d3447f "$d/worker.py" | sudo sha256sum -c --status
  install_one() {
  sudo /usr/bin/python3 -IB - "$@" <<'INSTALL'
import hashlib,os,stat,sys,tempfile
from pathlib import Path
dst,src=map(Path,sys.argv[1:3])
def checked(p):
 for a in p.parents:
  st=a.lstat()
  if not stat.S_ISDIR(st.st_mode) or st.st_uid or st.st_mode&0o022:raise SystemExit('UNTRUSTED_NATIVE_TOOL_DIRECTORY')
 st=p.lstat()
 if not stat.S_ISREG(st.st_mode) or st.st_uid or st.st_nlink!=1 or st.st_mode&0o022:raise SystemExit('UNTRUSTED_NATIVE_TOOL')
 return hashlib.sha256(p.read_bytes()).hexdigest()
old,new=sys.argv[3:];applied=checked(dst)
if applied not in (old,new) or checked(src)!=new:raise SystemExit('INSTALLED_NATIVE_AUTHORIZER_DIFFERS')
if applied==old:
 with tempfile.NamedTemporaryFile(dir=dst.parent,delete=False) as t:
  tmp=Path(t.name);os.fchmod(t.fileno(),stat.S_IMODE(dst.stat().st_mode));t.write(src.read_bytes());t.flush();os.fsync(t.fileno())
 try:
  if checked(tmp)!=new or checked(dst)!=old:raise SystemExit('NATIVE_TOOL_CHANGED_DURING_INSTALL')
  os.replace(tmp,dst);fd=os.open(dst.parent,os.O_DIRECTORY);os.fsync(fd);os.close(fd)
 finally:tmp.unlink(missing_ok=True)
if checked(dst)!=new:raise SystemExit('NATIVE_TOOL_INSTALL_FAILED')
print('BOUNDED_STAGING_AUTHORIZER_READY',flush=True)
INSTALL
  }
  install_one "$auth" "$d/authorizer.py" 8739d6c17f9e2b8301ada27f82ca83720d52c836651e2a85c9d02a20e182bff6 9ee96ee6e57c987e89d55c9a4a7e38db15749e13d81e90b239a41072c873bcef
  install_one "$worker" "$d/worker.py" c5de0811e19b0c5b6ba095e57cdc84c68bbd404bd0879fe31b499456137cedb7 cd0ce5bf1d6340a36a13e4d34f6fd21b7b13d5ae835ad705cf73c7c5c9d3447f
  echo "Отчёт после окончания: $out. Общий предел 100 ₽. Дополнительный ввод для групп не нужен."
 else echo "Отчёт после окончания: $out. Подтверждай только показанные группы в этом терминале."; fi
 rc=0
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@" || rc=$?
 sudo /usr/bin/python3 -IB "$d/operator.py" --report >"$out" || { echo 'Отчёт неполный: проверьте --report, не повторяйте запуск.' >&2; exit 1; }
 echo "Отчёт: $out"
 exit "$rc"
else
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@"
fi
