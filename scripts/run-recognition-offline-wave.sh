#!/bin/bash
# Reproduction (from any directory; dependencies must already be installed):
# bash /path/to/checkout/scripts/run-recognition-offline-wave.sh \
#   --suite erasure-rows --pg-bin /vetted/pg18/bin --port 56401
# See recognition-offline-wave.md for profiles, reports and browser options.
# This launcher is NOT a restore test. Never add either restore suite here.
set -euo pipefail
umask 077

usage() {
  printf '%s\n' 'Usage: run-recognition-offline-wave.sh --suite SUITE --pg-bin /abs/bin --port 56xxx' \
    '       [--shard 1|2|3|4] [--pg-lib /abs/lib] [--chromium /abs/executable] [--public-archive /abs/approved.zip]' \
    '       --suite synthetic-candidate-trial additionally requires --candidate-sha <40-hex> and --public-archive' \
    'Shards are available only for recognition-http.' \
    'Suites: recognition-http, section-percentage, erasure-rows, obligation-dependencies, browser-desktop, browser-mobile, purchase-browser, synthetic-candidate-trial.'
}
die() { printf 'LOCAL_OFFLINE_WAVE: %s\n' "$1" >&2; exit 2; }
suite= pg_bin= pg_lib= port= chromium= archive= shard= candidate_sha=
while (($#)); do
  case "$1" in
    --help) usage; exit 0 ;;
    --suite|--pg-bin|--pg-lib|--port|--chromium|--public-archive|--shard|--candidate-sha)
      (($# >= 2)) && [[ -n "$2" && "$2" != --* ]] || die 'Missing option value'
      case "$1" in
        --suite) [[ -z "$suite" ]] || die 'Duplicate option'; suite=$2 ;;
        --shard) [[ -z "$shard" ]] || die 'Duplicate option'; shard=$2 ;;
        --candidate-sha) [[ -z "$candidate_sha" ]] || die 'Duplicate option'; candidate_sha=$2 ;;
        --pg-bin) [[ -z "$pg_bin" ]] || die 'Duplicate option'; pg_bin=$2 ;;
        --pg-lib) [[ -z "$pg_lib" ]] || die 'Duplicate option'; pg_lib=$2 ;;
        --port) [[ -z "$port" ]] || die 'Duplicate option'; port=$2 ;;
        --chromium) [[ -z "$chromium" ]] || die 'Duplicate option'; chromium=$2 ;;
        --public-archive) [[ -z "$archive" ]] || die 'Duplicate option'; archive=$2 ;;
      esac
      shift 2 ;;
    *) die 'Unknown option; only fixed local suites are supported' ;;
  esac
done
case "$suite" in
  recognition-http) fixture='test/analyzer-recognition-http-postgres.test.ts' ;;
  section-percentage) fixture='test/analyzer-recognition-section-percentage-postgres.test.ts' ;;
  erasure-rows) fixture='test/recognition-private-erasure-row-predicates-postgres.test.mjs' ;;
  obligation-dependencies) fixture='test/analyzer-planned-obligation-dependencies-postgres.test.ts' ;;
  browser-desktop|browser-mobile|purchase-browser|synthetic-candidate-trial) fixture='' ;;
  *) usage >&2; die 'Choose an ordinary offline suite (restore profiles are unsupported)' ;;
esac
if [[ -n "$shard" ]]; then
  [[ "$suite" == recognition-http ]] || die '--shard is only available for recognition-http'
  [[ "$shard" =~ ^[1-4]$ ]] || die 'Choose a fixed HTTP shard from 1 to 4'
fi
[[ "$port" =~ ^56[0-9]{3}$ ]] || die 'Supply a distinct local port from 56000 to 56999'
[[ "$pg_bin" = /* && -d "$pg_bin" && "$pg_bin" != *$'\n'* ]] || die '--pg-bin must be a vetted absolute directory'
if [[ -n "$pg_lib" ]]; then
  [[ "$pg_lib" = /* && -d "$pg_lib" && "$pg_lib" != *:* && "$pg_lib" != *$'\n'* ]] ||
    die '--pg-lib must be one vetted absolute directory'
fi
if [[ "$suite" == synthetic-candidate-trial ]]; then
  [[ "$candidate_sha" =~ ^[0-9a-f]{40}$ ]] || die 'Candidate trial requires the full lowercase --candidate-sha'
  [[ "$archive" = /* && -f "$archive" ]] || die 'Candidate trial requires the approved absolute 10A archive'
  [[ -z "$chromium" ]] || die 'Candidate trial does not accept a browser executable'
else
  [[ -z "$candidate_sha" ]] || die '--candidate-sha is only available for synthetic-candidate-trial'
fi
if [[ "$suite" == synthetic-candidate-trial ]]; then
  : # Candidate is a fixed offline HTTP witness, not a browser profile.
elif [[ -z "$fixture" ]]; then
  [[ "$chromium" = /* && -f "$chromium" && -x "$chromium" ]] ||
    die 'Browser suites require an absolute vetted Chromium executable'
  if [[ "$suite" == purchase-browser ]]; then
    [[ -z "$archive" ]] || die 'Purchase browser diagnostic does not use a 10A archive'
  else
    [[ "$archive" = /* && -f "$archive" ]] || die 'Public 10A browser suites require the approved absolute 10A archive'
  fi
else
  [[ -z "$archive$chromium" ]] || die 'Browser options are only available for browser suites'
fi
(( EUID != 0 )) || die 'Run as an ordinary local user, not root'
node=$(type -P node) && [[ "$node" = /* && -x "$node" ]] || die 'Node.js 24 must already be on PATH'
# Never inherit the user's PATH into tests (pnpm shims can download). Use only
# the selected Node executable plus system tools. HOME/TMP and all app/PG
# variables are provided explicitly; PG*, VITE*, proxies and keys are omitted.
run_dir=$(mktemp -d /tmp/cashneuro-offline-report.XXXXXXXX)
work=
test_pid=
attempted=0
stage='setup'
actual_test_exit=
shard_evidence_exit=not-run
rc_cleanup=0
echo "Report: $run_dir"
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
finish() {
  local rc=$? test_output_status=not-run
  trap - EXIT INT TERM HUP
  set +e
  [[ "$stage" != test && "$stage" != complete ]] || test_output_status=${actual_test_exit:-$rc}
  if [[ -n "$test_pid" ]]; then
    kill -TERM "$test_pid" 2>/dev/null
    wait "$test_pid"
  fi
  if ((attempted)) && [[ -f "$work/data/postmaster.pid" ]]; then
    pg "$pg_bin/pg_ctl" -D "$work/data" -m fast -w -t 10 stop >>"$run_dir/setup.log" 2>&1 ||
      pg "$pg_bin/pg_ctl" -D "$work/data" -m immediate -w -t 10 stop >>"$run_dir/setup.log" 2>&1 ||
      rc_cleanup=1
  fi
  if [[ -n "$work" ]] && (( !rc_cleanup )); then rm -rf -- "$work" || rc_cleanup=1; fi
  if ((rc_cleanup)); then
    printf 'CLEANUP_FAILED: %s\n' "$work" >&2
    ((rc != 0)) || rc=1
  fi
  printf 'stage=%s\ntest_exit=%s\ncleanup_exit=%s\nexit=%s\n' "$stage" "$test_output_status" "$rc_cleanup" "$rc" >"$run_dir/status.txt"
  if [[ -n "$shard" ]]; then printf 'shard_evidence_exit=%s\n' "$shard_evidence_exit" >>"$run_dir/status.txt"; fi
  printf 'Exit %s. Logs: %s\n' "$rc" "$run_dir"
  exit "$rc"
}
trap finish EXIT
work=$(mktemp -d /tmp/cashneuro-offline-work.XXXXXXXX)
mkdir -m 700 "$work/home" "$work/tmp"
system_path='/usr/bin:/bin'
env_clean=(/usr/bin/env -i "PATH=$system_path" "HOME=$work/home" "TMPDIR=$work/tmp" LANG=C.UTF-8 LC_ALL=C.UTF-8 TZ=UTC)
pg() {
  if [[ -n "$pg_lib" ]]; then "${env_clean[@]}" "LD_LIBRARY_PATH=$pg_lib" "$@"; else "${env_clean[@]}" "$@"; fi
}
for program in postgres initdb pg_ctl; do
  [[ -f "$pg_bin/$program" && -x "$pg_bin/$program" ]] ||
    die 'The vetted PostgreSQL directory must contain postgres, initdb and pg_ctl'
  build=$(pg "$pg_bin/$program" --version 2>>"$run_dir/setup.log")
  [[ "$build" =~ ^(postgres|initdb|pg_ctl)\ \(PostgreSQL\)\ 18([.[:space:]]|$) ]] || die 'PostgreSQL server binaries must all be version 18'
  [[ "$program" != postgres ]] || pg_build=$build
done
[[ "$("${env_clean[@]}" "$node" --version)" =~ ^v24\. ]] || die 'Node.js 24 is required'
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
sha=$("${env_clean[@]}" /usr/bin/git -C "$repo" rev-parse --verify HEAD)
tree=$("${env_clean[@]}" /usr/bin/git -C "$repo" rev-parse --verify HEAD^{tree})
state=$("${env_clean[@]}" /usr/bin/git -C "$repo" status --porcelain --untracked-files=normal)
if [[ "$suite" == synthetic-candidate-trial ]]; then
  [[ "$sha" == "$candidate_sha" && -z "$state" ]] || die 'Candidate trial requires the exact clean checkout'
fi
printf 'suite=%s\nhead=%s\ntree=%s\npostgres=%s\nport=%s\n' "$suite" "$sha" "$tree" "$pg_build" "$port" >"$run_dir/run.txt"
if [[ -z "$state" ]]; then printf '%s\n' 'clean=true' >>"$run_dir/run.txt"; else printf '%s\n' 'clean=false' >>"$run_dir/run.txt"; fi
[[ -d "$repo/apps/api/node_modules/tsx" && -d "$repo/apps/api/node_modules/pg" ]] ||
  die 'Install the locked dependencies in this checkout first; the launcher never downloads'
if [[ -n "$shard" ]]; then
  printf 'shard=%s/4\n' "$shard" >>"$run_dir/run.txt"
  shard_utility="$repo/scripts/recognition-offline-wave-shards.mjs"
  # Construct an anchored literal selection from the fixed source before
  # spending time on the database; never accept an operator filter or JS.
  pattern=$("${env_clean[@]}" "$node" --input-type=module - "$shard_utility" "$shard" "$run_dir" 2>>"$run_dir/setup.log" <<'JS'
import {pathToFileURL} from 'node:url';
const [utility,shard,report]=process.argv.slice(2);
const {prepareRecognitionHttpShard}=await import(pathToFileURL(utility).href);
process.stdout.write(await prepareRecognitionHttpShard(shard,report));
JS
  ) || die 'HTTP shard inventory invalid; see setup.log'
  [[ -n "$pattern" ]] || die 'HTTP shard inventory produced no selection'
fi
password=$("${env_clean[@]}" "$node" --input-type=module -e "import {randomBytes} from 'node:crypto'; process.stdout.write(randomBytes(24).toString('hex'))")
printf '%s\n' "$password" >"$work/password"
pg "$pg_bin/initdb" -D "$work/data" -U postgres --auth=scram-sha-256 --pwfile="$work/password" --no-locale -E UTF8 \
  >>"$run_dir/setup.log" 2>&1
# pg_ctl resolves only this fresh data directory. No socket can be used or
# created; a collision at the supplied port must fail, not join the listener.
attempted=1
stage=bootstrap
pg "$pg_bin/pg_ctl" -D "$work/data" -l "$run_dir/postgres.log" \
  -o "-h 127.0.0.1 -p $port -k ''" -w -t 20 start >>"$run_dir/setup.log" 2>&1
local_url="postgresql://postgres:$password@127.0.0.1:$port/postgres"
unset password
cd -- "$repo/apps/api"
"${env_clean[@]}" "SECURITY_TEST_DATABASE_URL=$local_url" "WAVE_DATA=$work/data" "$node" --input-type=module >>"$run_dir/setup.log" 2>&1 <<'JS'
import pg from 'pg';
const db = new pg.Client({connectionString: process.env.SECURITY_TEST_DATABASE_URL, connectionTimeoutMillis: 2500});
try {
  await db.connect();
  const {rows:[r]}=await db.query(`SELECT current_setting('data_directory') AS data,
    current_setting('listen_addresses') AS listen, current_setting('unix_socket_directories') AS sockets,
    current_setting('server_version_num') AS version, host(inet_server_addr()) AS ip,
    current_database() AS database, session_user AS actor,
    NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN ('finance_api','control_api','mail_finance','mail_control','analyzer_erasure_writer')) AS empty`);
  if(!r || r.data!==process.env.WAVE_DATA || r.listen!=='127.0.0.1' || r.sockets!=='' ||
    !/^18[0-9]{4}$/u.test(r.version) || r.ip!=='127.0.0.1' || r.database!=='postgres' ||
    r.actor!=='postgres' || !r.empty) throw new Error('OFFLINE_BOOTSTRAP_NOT_PRIVATE_DISPOSABLE_LOOPBACK');
} finally { await db.end(); }
JS
printf '%s\n' 'Verified fresh PostgreSQL 18 loopback, no Unix sockets.' >>"$run_dir/setup.log"
if [[ -n "$fixture" ]]; then
  args=("$node" --import tsx --test --test-reporter=tap "$fixture")
  if [[ -n "$shard" ]]; then
    args=("$node" --import tsx --test --test-concurrency=1 "--test-name-pattern=$pattern"
      --test-reporter=tap --test-reporter-destination=stdout
      "--test-reporter=$shard_utility" "--test-reporter-destination=$run_dir/shard-observed.json" "$fixture")
  fi
elif [[ "$suite" == synthetic-candidate-trial ]]; then
  env_clean+=("WAVE_DATA=$work/data")
  args=("$node" --import tsx test/run-recognition-synthetic-credit-cohort.ts "$candidate_sha" --rehearse-rollback --package "$archive")
elif [[ "$suite" == purchase-browser ]]; then
  env_clean+=("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=$chromium")
  args=("$node" --import tsx test/run-recognition-purchase-list-browser-diagnostic.ts)
else
  cd -- "$repo"
  profile_flag='--browser-through'; [[ "$suite" != browser-mobile ]] || profile_flag='--browser-through=mobile'
  env_clean+=("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=$chromium")
  args=("$node" scripts/run-recognition-public-10a.mjs --package "$archive" --dataset=empty_workspace "$profile_flag" empty-calculators-and-routes/annuity-zero)
fi
stage='test'
# Separate process group; interrupt/timeout the runner and its children before
# stopping PostgreSQL. Preserve the *original* exit code unless cleanup fails.
"${env_clean[@]}" "SECURITY_TEST_DATABASE_URL=$local_url" /usr/bin/timeout --kill-after=10s 12m "${args[@]}" \
  >"$run_dir/test.out" 2>"$run_dir/test.err" &
test_pid=$!
test_exit=0
wait "$test_pid" || test_exit=$?
test_pid=
stage='complete'
actual_test_exit=$test_exit
if [[ -n "$shard" ]] && ((test_exit == 0)); then
  shard_evidence_exit=0
  "${env_clean[@]}" "$node" --input-type=module - "$shard_utility" "$shard" "$run_dir" >>"$run_dir/setup.log" 2>&1 <<'JS' || shard_evidence_exit=$?
import {pathToFileURL} from 'node:url';
const [utility,shard,report]=process.argv.slice(2);
const {verifyRecognitionHttpShard}=await import(pathToFileURL(utility).href);
console.log(`Verified ${await verifyRecognitionHttpShard(shard,report)} exact named HTTP cases.`);
JS
  if ((shard_evidence_exit != 0)); then
    printf '%s\n' 'LOCAL_OFFLINE_WAVE: HTTP shard evidence did not match the selected cases; see setup.log' >&2
    exit "$shard_evidence_exit"
  fi
fi
exit "$test_exit"
