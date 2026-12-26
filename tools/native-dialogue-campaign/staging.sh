#!/usr/bin/env bash
# Launcher for the standalone operator. Does not deploy the code on the tool branch.
set -Eeuo pipefail
umask 077
repo=${1:?existing git checkout required}; tool_sha=${2:?exact tool commit required}; shift 2
[[ "$tool_sha" =~ ^[a-f0-9]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool_sha^{commit}")" = "$tool_sha"
git -C "$repo" merge-base --is-ancestor 133137790e020f55e5df289a790c4b489870e416 "$tool_sha"
# No implicit paid command or implicit budget.
case "${1:-}" in
 --preflight|--prepare-free|--report|--plan) test "$#" -eq 1;;
 --run) test "$#" -eq 5 && test "$2" = --max-rub && test "$4" = --confirm && test "$5" = public-model-dialogues-v1;;
 *) echo 'Explicit --preflight, --prepare-free, --report or --run --max-rub N --confirm public-model-dialogues-v1 required' >&2; exit 2;;
esac
d=$(sudo mktemp -d /run/cashneuro-dialogue.XXXXXXXX)
trap 'sudo rm -f -- "$d/operator.py"; sudo rmdir -- "$d"' EXIT
git -C "$repo" show "$tool_sha:tools/native-dialogue-campaign/operator.py" | sudo tee "$d/operator.py" >/dev/null
sudo chmod 600 "$d/operator.py"
printf '%s  %s\n' 9404a31dd881d6018edba36307edb6f4de353838da031f24eee6ade799411d29 "$d/operator.py" | sudo sha256sum -c --status
if [[ $1 == --run ]]; then
 out=$(mktemp "$HOME/cashneuro-model-dialogues.XXXXXXXX.jsonl")
 echo "Отчёт: $out. Для каждого штатного разрешения требуется живое подтверждение в терминале."
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@" </dev/tty | tee "$out"
else
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@"
fi
