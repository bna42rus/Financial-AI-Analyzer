#!/usr/bin/env bash
# No secrets or sudo until the immutable local candidate and arguments are
# checked. This script NEVER targets production or manufactures free evidence.
set -Eeuo pipefail; umask 077
trap 'rc=$?; printf "STAGING_OPERATOR_STOP action=%s line=%d exit=%d; do not resend unknown requests\n" "${mode:-arguments}" "$LINENO" "$rc" >&2' ERR
mode=${1:?plan|preflight|prepare-fixtures|update-and-prepare|update-and-preflight|update-and-run|run|status|cancel}; repo=${2:?checkout}; sha=${3:?exact_candidate_commit}; tree=${4:?exact_candidate_tree}; shift 4
[[ "$sha" =~ ^[0-9a-f]{40}$ && "$tree" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
test "$(git -C "$repo" rev-parse "$sha^{tree}")" = "$tree"
git -C "$repo" merge-base --is-ancestor d66afaa9c3563f666c395eb17d4a1da3422581a6 "$sha"
case "$mode" in update-and-targeted-matrix|targeted-matrix|update-and-targeted-recipe|targeted-recipe|update-and-targeted-format|targeted-format|update-and-targeted-choice|targeted-choice|update-and-targeted-audit|targeted-audit|update-and-targeted-prism|targeted-prism|update-and-targeted-atlas|targeted-atlas|update-and-targeted-calendar|targeted-calendar|update-and-targeted-scope|targeted-scope|update-and-targeted-typed|targeted-typed|update-and-targeted-memory|targeted-memory|update-and-targeted-context|targeted-context|update-and-targeted-independent|targeted-independent|update-and-targeted-evidence|targeted-evidence|update-and-targeted-authority|targeted-authority|update-and-targeted-route|targeted-route|update-and-targeted-field|targeted-field|update-and-targeted-focused|targeted-focused|update-and-targeted-recover|targeted-recover|update-and-targeted-prepare|targeted-prepare|targeted-status|targeted-run|targeted-cancel|quality|plan|preflight|prepare-fixtures|update-and-prepare|update-and-preflight|update-and-run|run|status|cancel);;*)exit 2;;esac
pkg=smoke-v1;ds=all;trial=first;cap='';slots=3;confirm='';from='';free=0;renew=0;web=0;retain=0
while (($#)); do case "$1" in
--package)pkg=${2:?};shift 2;; --dataset)ds=${2:?};shift 2;; --trial)trial=${2:?};shift 2;;
--max-rub)cap=${2:?};shift 2;; --slots)slots=${2:?};shift 2;; --confirm)confirm=${2:?};shift 2;;
--retain-prior-unknown)retain=1;shift;; --update-from)from=${2:?};shift 2;; --allow-free-once) free=1;shift;; --reviewed-free-public-search) web=1;shift;; --renew-existing-test-seals) renew=1;shift;;
*)echo AGENT_UNKNOWN_OPTION >&2;exit 2;;esac;done
[[ "$pkg" =~ ^(smoke-v1|advice-v1|field-v1|route-v1|authority-v1|evidence-v1|independent-v1|context-v1|memory-v1|typed-v1|scope-v1|calendar-v1|atlas-v1|prism-v1|audit-v1|choice-v1|format-v1|recipe-v1|matrix-v1)$ && "$ds" =~ ^(all|empty_workspace|standard_ledger|goal_history|credit_ledger)$ && "$trial" =~ ^[a-z][a-z0-9-]{0,40}$ && "$slots" =~ ^[1-8]$ ]]
[[ "$cap" =~ ^(0|[1-9][0-9]{0,3})(\.[0-9]{1,2})?$ ]]
python3 -I -c 'from decimal import Decimal as D;import sys;sys.exit(0 if 0<D(sys.argv[1])<=1000 else 2)' "$cap"
if [[ $mode == targeted-recover || $mode == update-and-targeted-recover ]];then
 [[ "$pkg:$trial:$slots:$cap:$confirm:$retain:$free:$web:$renew:$ds" == advice-v1:diag-advice-05:3:27.78:targeted-advice-v1:1:0:0:0:all ]]
 [[ "$mode" != update-and-targeted-recover || "$from" == e3d19f7fd0522607adf72b2bf5c226577b367374 ]]
fi
if ((retain));then [[ ( $mode == targeted-recover || $mode == update-and-targeted-recover || $mode == update-and-targeted-prepare || $mode == targeted-prepare || $mode == targeted-run ) && ( $trial == diag-smoke-10 && $pkg == smoke-v1 || ( $trial == diag-advice-01 || $trial == diag-advice-02 || $trial == diag-advice-03 || $trial == diag-advice-04 || $trial == diag-advice-05 ) && $pkg == advice-v1 ) && $confirm == targeted-"$pkg" && $slots == 3 ]] || exit 2;fi
if [[ $mode == targeted-focused || $mode == update-and-targeted-focused ]];then [[ $trial == diag-advice-06 ]]||exit 2;fi
if [[ $pkg == matrix-v1 || $trial == diag-matrix-23 || $mode == *targeted-matrix ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-matrix || $mode == update-and-targeted-matrix ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == matrix-v1:diag-matrix-23:3:50.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-matrix-v1 ) && ( $mode != update-and-targeted-matrix || $from == ada5cb1e3c1163e8d43a2d76b1f690b2750a1491 ) ]] || exit 2
elif [[ $pkg == recipe-v1 || $trial == diag-recipe-22 || $mode == *targeted-recipe ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-recipe || $mode == update-and-targeted-recipe ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == recipe-v1:diag-recipe-22:3:32.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-recipe-v1 ) && ( $mode != update-and-targeted-recipe || $from == ba81a3cbbb199caadd45ed4b1fa3b747fff05c5c ) ]] || exit 2
elif [[ $pkg == format-v1 || $trial == diag-format-21 || $mode == *targeted-format ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-format || $mode == update-and-targeted-format ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == format-v1:diag-format-21:3:32.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-format-v1 ) && ( $mode != update-and-targeted-format || $from == a4d472180c0c2dd1fb45919960e5a20de1727c27 ) ]] || exit 2
elif [[ $pkg == choice-v1 || $trial == diag-choice-20 || $mode == *targeted-choice ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-choice || $mode == update-and-targeted-choice ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == choice-v1:diag-choice-20:3:26.50:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-choice-v1 ) && ( $mode != update-and-targeted-choice || ( $from == eb0f7885fc36d8c5eb4a878b19320f0b96f60453 || $from == 9d08443a4d4aa281f5eb7d2f499f73963020e19e ) ) ]] || exit 2
elif [[ $pkg == audit-v1 || $trial == diag-audit-19 || $mode == *targeted-audit ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-audit || $mode == update-and-targeted-audit ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == audit-v1:diag-audit-19:3:40.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-audit-v1 ) && ( $mode != update-and-targeted-audit || $from == eb0f7885fc36d8c5eb4a878b19320f0b96f60453 ) ]] || exit 2
elif [[ $pkg == prism-v1 || $trial == diag-prism-18 || $mode == *targeted-prism ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-prism || $mode == update-and-targeted-prism ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == prism-v1:diag-prism-18:3:45.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-prism-v1 ) && ( $mode != update-and-targeted-prism || $from == ae44510fb4852c3d0fcf7bcc7eb4712d96513878 ) ]] || exit 2
elif [[ $pkg == atlas-v1 || $trial == diag-atlas-17 || $mode == *targeted-atlas ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-atlas || $mode == update-and-targeted-atlas ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == atlas-v1:diag-atlas-17:3:45.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-atlas-v1 ) && ( $mode != update-and-targeted-atlas || $from == d2a3677ff38bcc5f24f2bc795121c0c6e5120506 ) ]] || exit 2
elif [[ $pkg == calendar-v1 || $trial == diag-calendar-16 || $mode == *targeted-calendar ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-calendar || $mode == update-and-targeted-calendar ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == calendar-v1:diag-calendar-16:3:45.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-calendar-v1 ) && ( $mode != update-and-targeted-calendar || $from == 1ce0ebb71117c9a28f8b20e7f03044dbb7ad12c4 ) ]] || exit 2
elif [[ $pkg == scope-v1 || $trial == diag-scope-15 || $mode == *targeted-scope ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-scope || $mode == update-and-targeted-scope ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == scope-v1:diag-scope-15:3:60.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-scope-v1 ) && ( $mode != update-and-targeted-scope || $from == 668b19d71ccc4c43ce4994fc6762ee9623792eac ) ]] || exit 2
elif [[ $pkg == typed-v1 || $trial == diag-typed-14b || $mode == *targeted-typed ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-typed || $mode == update-and-targeted-typed ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == typed-v1:diag-typed-14b:3:90.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-typed-v1 ) && ( $mode != update-and-targeted-typed || $from == 2eea7f15994438f666db35d49374c21d700efae1 ) ]] || exit 2
elif [[ $pkg == memory-v1 || $trial == diag-memory-13 || $mode == *targeted-memory ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-memory || $mode == update-and-targeted-memory ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == memory-v1:diag-memory-13:3:90.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-memory-v1 ) && ( $mode != update-and-targeted-memory || $from == 4e9ab9a0f27d3f99bab5bfeb145c985550614235 ) ]] || exit 2
elif [[ $pkg == context-v1 || $trial == diag-context-12 || $mode == *targeted-context ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-context || $mode == update-and-targeted-context ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == context-v1:diag-context-12:3:45.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-context-v1 ) && ( $mode != update-and-targeted-context || $from == 476ba738c123b358192ba2d5e111d2fae1fb1105 ) ]] || exit 2
elif [[ $pkg == independent-v1 || $trial == diag-independent-11 || $mode == *targeted-independent ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-independent || $mode == update-and-targeted-independent ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == independent-v1:diag-independent-11:3:60.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-independent-v1 ) && ( $mode != update-and-targeted-independent || $from == 5d0da81c30f56109b6d02362cf1e9ddc4587bd48 ) ]] || exit 2
elif [[ $pkg == evidence-v1 || $trial == diag-evidence-10 || $mode == *targeted-evidence ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-evidence || $mode == update-and-targeted-evidence ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == evidence-v1:diag-evidence-10:3:42.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-evidence-v1 ) && ( $mode != update-and-targeted-evidence || $from == 6a68929e5fc22dc866ba8d3854ab443b1d07c41a ) ]] || exit 2
elif [[ $pkg == authority-v1 || $trial == diag-authority-09 || $mode == *targeted-authority ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-authority || $mode == update-and-targeted-authority ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == authority-v1:diag-authority-09:3:60.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-authority-v1 ) && ( $mode != update-and-targeted-authority || $from == be4d98fa52e187d159c72778bdec88247bda3988 ) ]] || exit 2
elif [[ $pkg == route-v1 || $trial == diag-route-08 || $mode == *targeted-route ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-route || $mode == update-and-targeted-route ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == route-v1:diag-route-08:3:60.00:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-route-v1 ) && ( $mode != update-and-targeted-route || $from == ffae3e4561639afa5f696a852504436ef14556d8 ) ]] || exit 2
elif [[ $pkg == field-v1 || $trial == diag-field-07 || $mode == *targeted-field ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == quality || $mode == targeted-field || $mode == update-and-targeted-field ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == field-v1:diag-field-07:2:18.35:0:0:0:all:0 && ( $mode == targeted-status || $mode == quality || $confirm == targeted-field-v1 ) && ( $mode != update-and-targeted-field || $from == b14aec5ecb9de76d0d22c15a799861f6e48cc5a6 ) ]] || exit 2
elif [[ $trial == diag-advice-06 && $mode == *targeted-* ]];then
 [[ ( $mode == targeted-status || $mode == targeted-cancel || $mode == targeted-focused || $mode == update-and-targeted-focused ) && $pkg:$trial:$slots:$cap:$free:$web:$renew:$ds:$retain == advice-v1:diag-advice-06:2:23.30:0:0:0:all:0 && ( $mode == targeted-status || $confirm == targeted-advice-v1 ) && ( $mode != update-and-targeted-focused || $from == a94b1d9cf94ece6fb166e128178002da704f9d06 ) ]] || exit 2
elif [[ $mode == *targeted-* ]];then
 [[ $free == 0 && $web == 0 && ( $pkg == smoke-v1 || $pkg == advice-v1 && ( $trial == diag-advice-01 || $trial == diag-advice-02 || $trial == diag-advice-03 || $trial == diag-advice-04 || $trial == diag-advice-05 ) ) && $ds == all && $trial == diag-* && $slots -le 3 ]] || { echo TARGET_SCOPE_DENIED >&2;exit 2; }
 [[ $mode == targeted-status || $confirm == targeted-"$pkg" ]] || { echo TARGET_CONFIRM_REQUIRED >&2;exit 2; }
 python3 -I -c 'from decimal import Decimal as D;import sys;sys.exit(0 if D(sys.argv[1])<=100 else 2)' "$cap"
fi
if [[ $mode == preflight && ( $free == 1 || $renew == 1 ) ]];then echo AGENT_PREFLIGHT_READ_ONLY >&2;exit 2;fi
if [[ $mode == plan ]];then
 git -C "$repo" show "$sha:tools/financial-agent-native/suites.json" | python3 -c 'import json,sys;r=json.load(sys.stdin);print(json.dumps({k:{d:{"scenarios":len(v),"turns":sum(len(c["turns"]) for c in v)} for d,v in r[k].items()} for k in ("datasets","broad")}))';exit
fi
root=/srv/cashneuro/staging/backend-releases;release="$root/$sha"
if [[ $mode == quality ]];then
 sudo /usr/bin/python3 -IB "$release/tools/financial-agent-native/quality-report.py" "$sha" "$pkg" "$trial";exit
fi
if [[ $mode == update-and-targeted-matrix || $mode == update-and-targeted-recipe || $mode == update-and-targeted-format || $mode == update-and-targeted-choice || $mode == update-and-targeted-audit || $mode == update-and-targeted-prism || $mode == update-and-targeted-atlas || $mode == update-and-targeted-calendar || $mode == update-and-targeted-scope || $mode == update-and-targeted-typed || $mode == update-and-targeted-memory || $mode == update-and-targeted-context || $mode == update-and-targeted-independent || $mode == update-and-targeted-evidence || $mode == update-and-targeted-authority || $mode == update-and-targeted-route || $mode == update-and-targeted-field || $mode == update-and-targeted-focused || $mode == update-and-run || $mode == update-and-preflight || $mode == update-and-prepare || $mode == update-and-targeted-prepare || $mode == update-and-targeted-recover ]];then
 [[ ( "$confirm" == "$pkg" || ( $mode == update-and-targeted-matrix || $mode == update-and-targeted-recipe || $mode == update-and-targeted-format || $mode == update-and-targeted-choice || $mode == update-and-targeted-audit || $mode == update-and-targeted-prism || $mode == update-and-targeted-atlas || $mode == update-and-targeted-calendar || $mode == update-and-targeted-scope || $mode == update-and-targeted-typed || $mode == update-and-targeted-memory || $mode == update-and-targeted-context || $mode == update-and-targeted-independent || $mode == update-and-targeted-evidence || $mode == update-and-targeted-authority || $mode == update-and-targeted-route || $mode == update-and-targeted-field || $mode == update-and-targeted-focused || $mode == update-and-targeted-prepare || $mode == update-and-targeted-recover ) && "$confirm" == targeted-"$pkg" ) && "$from" =~ ^[0-9a-f]{40}$ ]]; git -C "$repo" merge-base --is-ancestor "$from" "$sha"
 active=$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)
 if [[ "$active" != "$release/apps/api" ]]; then
  [[ "$active" == "$root/$from/apps/api" ]] || { echo STAGING_BASE_CHANGED >&2;exit 1; }
  curl --noproxy '*' -fsS --max-time 5 http://127.0.0.1:3000/health | python3 -c 'import json,sys;x=json.load(sys.stdin);assert x.get("status")=="ok" and x.get("profile")=="finance" and x.get("analyzerNext")=="all-staging"'
  test -x /usr/bin/pdftotext;test -x /usr/bin/prlimit;test "$(node -p 'process.versions.node.split(".")[0]')" = 24;test "$(pnpm --version)" = 11.25.0
  b=$(mktemp -d "$HOME/cashneuro-native-agent.XXXXXXXX");trap 'rm -rf -- "$b"' EXIT;git -C "$repo" archive "$sha"|tar --no-same-owner -x -C "$b"
  sudo cmp -s "$b/packages/finance-core/src/catalog/merchant-dictionary.json" /var/lib/cashneuro/merchant-dictionary/active.json
  sudo cmp -s "$b/scripts/sync-merchant-dictionary.py" /usr/local/lib/cashneuro/merchant-dictionary/sync.py
  api=$(sudo /usr/bin/python3 -B "$b/scripts/update-staging-release.py" --inspect-api-origin)
  admin=$(sudo /usr/bin/python3 -B "$b/scripts/update-staging-release.py" --inspect-control-origin)
  (cd "$b";pnpm install --frozen-lockfile --ignore-scripts;VITE_API_ORIGIN="$api" node scripts/build-connected-web.mjs finance "$sha";VITE_API_ORIGIN="$admin" VITE_FINANCE_ORIGIN="$api" node scripts/build-connected-web.mjs control "$sha")
  [[ "$(systemctl show --no-pager -p WorkingDirectory --value cashneuro-staging-api@finance.service)" == "$root/$from/apps/api" ]]
  flash_switch=(); if [[ $mode == update-and-targeted-prepare && $trial == diag-smoke-07 && $from == 195272f64a1e59854dd3f1a74184a321dd8fd2a3 ]];then flash_switch=(--switch-analyzer-flash);fi
  if [[ $mode == update-and-targeted-matrix ]];then
   sudo /usr/bin/flock -n /var/lib/cashneuro-agent-native/campaign.lock /usr/bin/python3 -IB "$b/tools/financial-agent-native/matrix23-install.py" "$b" "$sha" || { echo 'Обновление не завершено: проверьте журнал предыдущего прогона и состояние релиза; автоматически не повторяем.' >&2;exit 2; }
  elif [[ $mode == update-and-targeted-recipe ]];then
   sudo /usr/bin/flock -n /var/lib/cashneuro-agent-native/campaign.lock /usr/bin/python3 -IB "$b/tools/financial-agent-native/recipe22-install.py" "$b" "$sha" || { echo 'Обновление не завершено: проверьте журнал предыдущего прогона и состояние релиза; автоматически не повторяем.' >&2;exit 2; }
  elif [[ $mode == update-and-targeted-format ]];then
   sudo /usr/bin/flock -n /var/lib/cashneuro-agent-native/campaign.lock /usr/bin/python3 -IB "$b/tools/financial-agent-native/format21-install.py" "$b" "$sha" || { echo 'Обновление не завершено: проверьте журнал предыдущего прогона и состояние релиза; автоматически не повторяем.' >&2;exit 2; }
  elif [[ $mode == update-and-targeted-choice ]];then
   sudo /usr/bin/flock -n /var/lib/cashneuro-agent-native/campaign.lock /usr/bin/python3 -IB "$b/tools/financial-agent-native/choice20-install.py" "$b" "$sha" || { echo 'Обновление не завершено: проверьте журнал предыдущего прогона и состояние релиза; автоматически не повторяем.' >&2;exit 2; }
  else
  sudo /usr/bin/python3 -B "$b/scripts/update-staging-release.py" --source "$b" --sha "$sha" --full-staging --preserve-active-ai --analyzer-next-all ${flash_switch[@]}
  fi
 fi
 case "$mode" in update-and-targeted-matrix)mode=targeted-matrix;;update-and-targeted-recipe)mode=targeted-recipe;;update-and-targeted-format)mode=targeted-format;;update-and-targeted-choice)mode=targeted-choice;;update-and-targeted-audit)mode=targeted-audit;;update-and-targeted-prism)mode=targeted-prism;;update-and-targeted-atlas)mode=targeted-atlas;;update-and-targeted-calendar)mode=targeted-calendar;;update-and-targeted-scope)mode=targeted-scope;;update-and-targeted-typed)mode=targeted-typed;;update-and-targeted-memory)mode=targeted-memory;;update-and-targeted-context)mode=targeted-context;;update-and-targeted-independent)mode=targeted-independent;;update-and-targeted-evidence)mode=targeted-evidence;;update-and-targeted-authority)mode=targeted-authority;;update-and-targeted-route)mode=targeted-route;;update-and-targeted-field)mode=targeted-field;;update-and-targeted-focused)mode=targeted-focused;;update-and-targeted-recover)mode=targeted-recover;;update-and-targeted-prepare)mode=targeted-prepare;;update-and-run)mode=run;;update-and-prepare)mode=prepare-fixtures;;*)mode=preflight;;esac
fi
if [[ $mode == preflight ]] && ! sudo test -f "$release/tools/financial-agent-native/staging_owner.py";then echo AGENT_CANDIDATE_NOT_INSTALLED_NO_DISPATCH;exit 2;fi
if [[ $mode == run || ( $mode == preflight || $mode == prepare-fixtures ) && $free == 1 ]];then
 [[ $mode == preflight || "$confirm" == "$pkg" ]]
 if ((free));then
  # Only explicit live-candidate checking may queue a missing exact receipt.
  # Passed, queued and running records are reused. Failed records never restart.
  gate(){ printf 'offline %s %s\n' "$1" "$sha"|sudo -u codex-staging -- /usr/local/sbin/cashneuro-dot-agent; }
  started=0; deadline=$((SECONDS+2700))
  while :;do out=$(gate status);printf '%s\n' "$out";p=$(printf '%s' "$out"|python3 -c 'import json,sys;x=json.load(sys.stdin);print(x.get("phase",""))')
    case "$p" in passed)break;;queued|running);;*)
      if ((started)) || ! printf '%s' "$out"|python3 -c 'import json,sys;x=json.load(sys.stdin);sys.exit(0 if x.get("phase") in ("missing","not_started","idle") or x.get("code") in ("STAGING_OFFLINE_NOT_STARTED","STAGING_OFFLINE_REPORT_MISSING","STAGING_OFFLINE_NOT_FOUND") else 1)';then echo AGENT_OFFLINE_INSPECTION_REQUIRED;exit 1;fi
      gate start;started=1;;esac
    ((SECONDS<deadline))||{ echo AGENT_OFFLINE_STILL_RUNNING;exit 1; };sleep 10
  done
 fi
fi
args=("$mode" "$sha" --package "$pkg" --trial "$trial" --slots "$slots" --max-rub "$cap" --dataset "$ds")
if ((retain));then args+=(--retain-prior-unknown);fi
if ((web));then args+=(--reviewed-free-public-search);fi
[[ -z "$confirm" ]]||args+=(--confirm "$confirm")
if ((renew));then [[ ( $mode == run || $mode == prepare-fixtures ) && "$confirm" == "$pkg" || $mode == targeted-prepare && "$confirm" == targeted-"$pkg" ]];args+=(--renew-existing-test-seals);fi
if [[ $mode == targeted-field || $mode == targeted-route || $mode == targeted-authority || $mode == targeted-evidence || $mode == targeted-independent || $mode == targeted-context || $mode == targeted-memory || $mode == targeted-typed || $mode == targeted-scope || $mode == targeted-calendar || $mode == targeted-atlas || $mode == targeted-prism || $mode == targeted-audit || $mode == targeted-choice || $mode == targeted-format || $mode == targeted-recipe || $mode == targeted-matrix ]];then
 lane=${mode#targeted-}
 unitname="cashneuro-advice-${lane}-${sha:0:12}.service";observe=0
 if selected=$(git -C "$repo" show "$sha:tools/financial-agent-native/watch-typed.py" | /usr/bin/python3 -IB - --unit "$sha" "$lane");then
  [[ $selected == "$unitname" ]] || exit 2;observe=1
 else case "$lane" in field|route|authority|evidence|independent|context|memory) :;; *) exit 2;; esac;fi
 started_at=$(date +%s)
 if ! systemctl is-active --quiet "$unitname";then
  if [[ $lane == matrix ]];then sudo /usr/bin/python3 -IB "$release/tools/financial-agent-native/matrix23-enroll.py" "$sha";fi
  sudo /usr/bin/systemd-run --quiet --collect --property=Type=exec --unit="$unitname" -- /usr/bin/python3 -IB "$release/tools/financial-agent-native/staging_owner.py" "${args[@]}"
 fi
 echo "${lane^^}_SERVICE=$unitname"
 if ((observe));then
  # Observation is separate from authorization/execution. Losing SSH never
  # terminates or reruns the detached worker. Never start the service here.
  if sudo /usr/bin/python3 -IB "$release/tools/financial-agent-native/watch-typed.py" "$sha" "$started_at" "$lane";then exit 0;else rc=$?;exit "$rc";fi
 fi
 exit
fi
if [[ $mode == targeted-focused ]];then
 [[ $trial:$pkg:$slots:$cap:$confirm == diag-advice-06:advice-v1:2:23.30:targeted-advice-v1 ]]
 unitname="cashneuro-advice-focused-${sha:0:12}.service";echo "FOCUSED_SERVICE=$unitname"
 if ! systemctl is-active --quiet "$unitname";then
  sudo /usr/bin/systemd-run --quiet --collect --property=Type=exec --unit="$unitname" -- /usr/bin/python3 -IB "$release/tools/financial-agent-native/staging_owner.py" "${args[@]}"
 fi
 exit
fi
if [[ $mode == targeted-recover ]];then
 [[ "$pkg:$trial:$slots:$cap:$confirm:$retain" == advice-v1:diag-advice-05:3:27.78:targeted-advice-v1:1 ]]
 unitname="cashneuro-advice-recovery-${sha:0:12}.service"
 rc=0
 echo "RECOVERY_SERVICE=$unitname"
 if ! systemctl is-active --quiet "$unitname";then
  # The worker is an installed root-owned file, never a repository checkout or
  # user-controlled shell. It has no SSH pipe/pty and survives terminal loss.
  sudo /usr/bin/systemd-run --quiet --collect --wait --property=Type=exec --unit="$unitname" -- /usr/bin/python3 -IB "$release/tools/financial-agent-native/staging_owner.py" "${args[@]}" || rc=$?
 fi
 while systemctl is-active --quiet "$unitname";do sleep 4;done
 sudo /usr/bin/journalctl --no-pager -o cat -u "$unitname" -n 22
 # A verified quality-fail/incomplete exit is distinct from an operational stop.
 exit "$rc"
fi
sudo /usr/bin/python3 -IB "$release/tools/financial-agent-native/staging_owner.py" "${args[@]}"
