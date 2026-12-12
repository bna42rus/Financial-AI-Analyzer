#!/usr/bin/env bash
# Free source/coverage audit. Uses only cached dependencies and synthetic data.
set -euo pipefail
umask 077
repo=${1:?checkout required}
sha=${2:?commit required}
store=${3:-}
[[ $# -ge 2 && $# -le 3 ]]
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
test "$(git --no-replace-objects -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
if [[ -n "$store" ]]; then
  store=$(realpath -e -- "$store")
  test -d "$store"
fi
audit=$(mktemp -d /tmp/cashneuro-full-audit-XXXXXXXX)
test "$(node -p 'process.versions.node.split(".")[0]')" = 24
if [[ -z "$store" && -d "$repo/node_modules/.pnpm" &&
      $(git --no-replace-objects -C "$repo" rev-parse HEAD) == "$sha" &&
      -z $(git -C "$repo" status --porcelain --untracked-files=normal) ]]; then
  cd "$repo"
  echo "AUDIT_SOURCE $sha clean_checkout"
else
  mkdir "$audit/source"
  trap 'rm -rf -- "$audit/source"' EXIT
  git --no-replace-objects -C "$repo" archive "$sha" | tar --no-same-owner -x -C "$audit/source"
  cd "$audit/source"
  test "pnpm@$(pnpm --version)" = "$(node -p 'require("./package.json").packageManager')"
  install_args=(--offline --frozen-lockfile --ignore-scripts)
  if [[ -n "$store" ]]; then install_args+=(--store-dir "$store"); fi
  if ! pnpm install "${install_args[@]}" > "$audit/dependencies.log" 2>&1; then
    echo "OFFLINE_DEPENDENCIES_UNAVAILABLE: $audit/dependencies.log" >&2
    exit 1
  fi
  echo "AUDIT_SOURCE $sha archive"
fi
node --experimental-transform-types scripts/analyzer-full-pool.mjs --check
node --experimental-transform-types --test scripts/test-analyzer-full-pool.mjs
node --experimental-transform-types scripts/analyzer-full-pool.mjs --json > "$audit/full-pool.json"
status=0
node --experimental-transform-types scripts/analyzer-full-readiness.mjs > "$audit/readiness.json" || status=$?
test "$status" = 0 || test "$status" = 2 || exit "$status"
node --input-type=module - "$audit/readiness.json" <<'JS'
import {readFileSync} from 'node:fs';
const r=JSON.parse(readFileSync(process.argv[2],'utf8'));
console.log('READINESS '+r.overall+'; component controls '+r.counts.COMPONENT_PASS+'; blocked '+r.counts.BLOCKED+'; failed '+r.counts.FAIL+'; paid calls '+r.paidCalls);
for(const p of r.probes)console.log(p.status+' '+p.id+' '+(p.code??p.actualStatus));
JS
echo "Полная матрица и отчёт: $audit"
exit "$status"
