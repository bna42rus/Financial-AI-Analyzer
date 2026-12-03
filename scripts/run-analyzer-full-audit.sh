#!/usr/bin/env bash
# Free source/coverage audit. No deployment, secret file, DB or provider access.
set -euo pipefail
umask 077
repo=${1:?checkout required}
sha=${2:?commit required}
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"
audit=$(mktemp -d /tmp/cashneuro-full-audit-XXXXXXXX)
mkdir "$audit/source"
git -C "$repo" archive "$sha" | tar --no-same-owner -x -C "$audit/source"
cd "$audit/source"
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
