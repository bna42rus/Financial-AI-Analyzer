#!/usr/bin/env bash
# Owner-approved Staging-wide rollout followed by a bounded synthetic model run.
set -euo pipefail
repo=${1:?checkout required}
sha=${2:?commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
shift 2
pilot_args=()
resume=''
refresh=false
connected_retry=
suite=acceptance
mode=(--live)
while (($#)); do
  case "$1" in
    --resume) resume=${2:?resume commit required}; [[ "$resume" =~ ^[0-9a-f]{40}$ ]]; pilot_args+=(--resume "$resume"); shift 2 ;;
    --refresh-changed-review) refresh=true; pilot_args+=(--refresh-changed-review); shift ;;
    --suite) suite=${2:?suite required}; [[ "$suite" = acceptance || "$suite" = connected || "$suite" = savings || "$suite" = loans ]]; shift 2 ;;
    --retest-connected|--repair-connected) test -z "$connected_retry"; connected_retry=$1; pilot_args+=("$1"); shift ;;
    --replay-only) mode=(--replay-only); shift ;;
    *) echo 'UNSUPPORTED_ROLLOUT_ARGUMENT' >&2; exit 2 ;;
  esac
done
if "$refresh" && [[ -z "$resume" ]]; then echo 'REVIEW_REFRESH_REQUIRES_RESUME' >&2; exit 2; fi
if [[ "${mode[0]}" = --replay-only && -z "$resume" ]]; then echo 'REPLAY_REQUIRES_RESUME' >&2; exit 2; fi
if [[ -n "$connected_retry" ]] && [[ "$suite" != connected || "$resume" != b90a896b41061f2ddf0526f9588a37107874c1d6 || "$refresh" = true || ( "$connected_retry" = --retest-connected && "${mode[0]}" != --live ) ]]; then
  echo 'CONNECTED_RETEST_REQUIRES_ORIGINAL_RUN' >&2
  exit 2
fi
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
log=$(mktemp /tmp/cashneuro-analyzer-check-XXXXXXXX.log)
exec > >(tee "$log") 2>&1
echo "Полный журнал: $log"
temporary=$(mktemp -d /tmp/cashneuro-next-rollout-XXXXXXXX)
trap 'rm -rf -- "$temporary"' EXIT
git -C "$repo" archive "$sha" scripts | tar --no-same-owner -x -C "$temporary"
echo 'STAGING: обновляем сайт и API; новый анализатор для всех аккаунтов. Действующий месячный лимит и прежний расход сохраняются.'
if sudo /usr/bin/python3 -B "$temporary/scripts/update-staging-release.py" --inspect-next-release "$sha"; then
  echo "STAGING: эта сборка сайта и API уже включена; повторного обновления нет."
else
  status=$?
  test "$status" = 3 || exit "$status"
  bash "$temporary/scripts/prepare-staging-release.sh" "$repo" "$sha" --preserve-active-ai --analyzer-next-all
fi
if [[ "$connected_retry" = --repair-connected ]]; then
  if [[ "${mode[0]}" = --replay-only ]]; then
    echo 'CHECK: воспроизводим сохранённые ответы и проверяем локальный ответ на уточнение вклада.'
  else
    echo 'CHECK: три шага по вкладу. Накопительный потолок 8 ₽ с учётом предыдущих прогонов.'
  fi
elif [[ "$connected_retry" = --retest-connected ]]; then
  echo 'CHECK: четыре вопроса с новыми вызовами модели. Накопительный потолок 7 ₽, включая расход первого прогона.'
elif [[ "$suite" = savings ]]; then
  echo 'CHECK: семь реплик про вклады и накопления. При возобновлении сравнение считается локально, оплаченное уточнение воспроизводится из журнала.'
elif [[ "$suite" = loans ]]; then
  echo 'CHECK: девять синтетических реплик про досрочное погашение и рефинансирование. Вызовы модели отключены, прошлые расходы учтены.'
else
  echo "CHECK: набор $suite; ${mode[0]}; acceptance максимум 10 ₽, connected максимум 5 ₽ внутри прежнего месячного лимита. Сохранённые ответы повторно не оплачиваются."
fi
sudo /usr/bin/python3 -B "$temporary/scripts/run-analyzer-next-pilot.py" --source "$repo" --sha "$sha" --suite "$suite" "${mode[@]}" "${pilot_args[@]}"
