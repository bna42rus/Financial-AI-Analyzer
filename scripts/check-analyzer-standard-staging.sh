#!/usr/bin/env bash
# Run the standard HTTP batch against a disposable database on the staging host.
set -euo pipefail
umask 077
repo=$1
sha=$2
evidence=$(mktemp -d /tmp/cashneuro-offline-evidence-XXXXXXXX)
[[ "$sha" =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" rev-parse "$sha^{commit}")" = "$sha"

api=$(systemctl show cashneuro-staging-api@finance.service -p WorkingDirectory --value)
if [[ ! "$api" =~ ^/srv/cashneuro/staging/backend-releases/[0-9a-f]{40}/apps/api$ ]]; then
  echo 'STAGING_API_RELEASE_UNAVAILABLE' >&2
  exit 1
fi
release=${api%/apps/api}
sudo -v
tmp=$(mktemp -d)
db=''
cleanup() {
  if [ -n "$db" ]; then sudo docker rm -f "$db" >/dev/null 2>&1 || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT

git -C "$repo" archive "$sha" | tar --no-same-owner -xf - -C "$tmp"
# Validate the complete frozen corpus and exact test registration before creating PostgreSQL.
pattern=$(/usr/bin/node --experimental-transform-types "$tmp/scripts/analyzer-offline-test-selection.mjs")
if ! sudo cmp -s "$tmp/pnpm-lock.yaml" "$release/pnpm-lock.yaml"; then
  echo 'STAGING_DEPENDENCY_LOCK_MISMATCH' >&2
  exit 1
fi
for rel in . apps/api packages/database packages/imports; do
  if ! sudo test -d "$release/$rel/node_modules"; then
    echo "STAGING_DEPENDENCIES_MISSING: $rel" >&2
    exit 1
  fi
  ln -s "$release/$rel/node_modules" "$tmp/$rel/node_modules"
done

password=$(openssl rand -hex 24)
db=$(sudo docker run --rm -d --pull=never \
  -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" postgres:18)
binding=$(sudo docker port "$db" 5432/tcp)
[[ "$binding" =~ ^127\.0\.0\.1:[0-9]+$ ]]
port=${binding##*:}

for attempt in $(seq 1 30); do
  if sudo docker exec "$db" pg_isready -h 127.0.0.1 -q; then break; fi
  sleep 1
done
sudo docker exec "$db" pg_isready -h 127.0.0.1 -q

cd "$tmp/apps/api"
status=0
sudo env "SECURITY_TEST_DATABASE_URL=postgresql://postgres:$password@127.0.0.1:$port/postgres" \
  /usr/bin/node --import tsx --test \
  --test-concurrency=1 --test-name-pattern="$pattern" test/analyzer-next-http.test.ts | tee "$evidence/http.log" || status=$?
report_status=0
cd "$tmp"
/usr/bin/node --experimental-transform-types scripts/analyzer-offline-evidence.mjs "$evidence/http.log" "$sha" > "$evidence/evidence.json" || report_status=$?
printf 'ACCEPTANCE_OFFLINE_REPORT %s\n' "$evidence/evidence.json"
if ((status || report_status)); then exit 1; fi
printf 'ACCEPTANCE_OFFLINE_COMPLETE %s\n' "$sha"
