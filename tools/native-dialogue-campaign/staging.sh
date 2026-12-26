#!/usr/bin/env bash
# Launcher for the standalone operator. Does not deploy the code on the tool branch.
set -Eeuo pipefail
umask 077
repo=${1:?existing git checkout required}; tool_sha=${2:?exact tool commit required}; shift 2
[[ "$tool_sha" =~ ^[a-f0-9]{40}$ ]]
test "$(git -C "$repo" rev-parse "$tool_sha^{commit}")" = "$tool_sha"
git -C "$repo" merge-base --is-ancestor 88afab69271abe489514e708f3a9df12c2530cb6 "$tool_sha"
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
printf '%s  %s\n' 5d2f9dba285bfb34730d5669e3d572a2c2f363322d2b7cca2115959b67ea0fec "$d/operator.py" | sudo sha256sum -c --status
if [[ $1 == --run ]]; then
 out=$(mktemp "$HOME/cashneuro-model-dialogues.XXXXXXXX.jsonl")
 echo "Отчёт: $out. Для каждого штатного разрешения требуется живое подтверждение в терминале."
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@" </dev/tty | tee "$out"
else
 sudo /usr/bin/python3 -IB "$d/operator.py" "$@"
fi
