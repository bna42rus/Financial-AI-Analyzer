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
 --run|--recover-timezone) test "$#" -eq 5 && test "$2" = --max-rub && test "$4" = --confirm && test "$5" = public-model-dialogues-v1;;
 *) echo 'Explicit --preflight, --prepare-free, --report or --run --max-rub N --confirm public-model-dialogues-v1 required' >&2; exit 2;;
esac
d=$(sudo mktemp -d /run/cashneuro-dialogue.XXXXXXXX)
trap 'sudo rm -f -- "$d/operator.py"; sudo rmdir -- "$d"' EXIT
git -C "$repo" show "$tool_sha:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/operator.py" >/dev/null
sudo chmod 600 "$d/operator.py"
printf '%s  %s\n' df0b470a9b9b1fb953704b7bdf5e7b626835930f8448ed426ac0dd983526f0ac "$d/operator.py" | sudo sha256sum -c --status
if [[ $1 == --run || $1 == --recover-timezone ]]; then
 # sudo and all interactive descendants run in the actual foreground, never
 # on the left of a pipeline. The sidecar later materializes the private JSONL.
 test -t 0 && test -t 1 || { echo USE_FOREGROUND_SSH_TERMINAL >&2; exit 2; }
 out=$(mktemp "$HOME/cashneuro-model-dialogues.XXXXXXXX.jsonl")
 echo "Отчёт после окончания: $out. Подтверждай только показанные группы в этом терминале."
 rc=0
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@" || rc=$?
 sudo /usr/bin/python3 -IB "$d/operator.py" --report >"$out" || { echo 'Отчёт неполный: проверьте --report, не повторяйте запуск.' >&2; exit 1; }
 echo "Отчёт: $out"
 exit "$rc"
else
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@"
fi
