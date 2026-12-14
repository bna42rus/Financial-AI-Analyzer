"""Release only the operator-confirmed unbilled second slot of the 14 Dec pilot.
The original dispatch receipt remains unknown. No model calls or financial writes.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
import sys


RESERVE = 16490496000
MODEL = 'deepseek-ai/DeepSeek-V4-Pro'
FIRST_SPEND = 119734460
SHA = '965f4f066bf5a60e0d9e2e89d55f199601fb1cbf'
RUN = 'dfec3cba-4817-44c0-a90e-5273f01c5648'
REQUEST = 'd2bcac2c-a2af-453d-b3d3-517c029a6ef0'
PROJECT = 'staging/acceptance/' + RUN
ROOT = Path('/srv/cashneuro/staging/backend-releases') / SHA
JOB = Path('/var/lib/cashneuro-staging-promotion/paid') / RUN
ERROR = 'ACCEPTANCE_RECONCILIATION_PRECONDITIONS'


def query(owner, apply):
    request = REQUEST
    scope = json.dumps({'owner': owner, 'project': PROJECT}).encode().hex()
    lock = 'FOR UPDATE' if apply else ''
    user_lock = "PERFORM pg_advisory_xact_lock(hashtextextended('cloud-task-dispatch:'||owner_id,0));" if apply else ''
    project_lock = "PERFORM pg_advisory_xact_lock(hashtextextended('assistant-monthly:'||(scope->>'project'),0));" if apply else ''
    updates = """ UPDATE commerce.ai_project_budget SET reserved_atoms=reserved_atoms-c.reserved_atoms
 WHERE project_id=c.project_id AND period_start=c.project_period_start;
 UPDATE commerce.ai_user_budget SET reserved_atoms=reserved_atoms-c.reserved_atoms
 WHERE user_id=owner_id AND anchor_at=c.anchor_at AND period_start=c.period_start;
 UPDATE commerce.ai_cost_reservation SET state='released',settled_atoms=0
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step;
 UPDATE commerce.analyzer_request SET state='failed',updated_at=clock_timestamp()
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step;
"""
    return f"""
BEGIN{' ' if apply else ' READ ONLY'};
SET LOCAL statement_timeout='10s';
SET LOCAL lock_timeout='3s';
DO $reconcile$
DECLARE
 scope jsonb := convert_from(decode('{scope}','hex'),'UTF8')::jsonb;
 owner_id text;
 c commerce.ai_cost_reservation%ROWTYPE;
 r commerce.analyzer_request%ROWTYPE;
 p commerce.ai_project_budget%ROWTYPE;
 u commerce.ai_user_budget%ROWTYPE;
BEGIN
 SELECT user_id INTO STRICT owner_id FROM commerce.account_directory
 WHERE user_id=scope->>'owner' AND status='active';
 {user_lock}
 {project_lock}
 SELECT * INTO STRICT c FROM commerce.ai_cost_reservation
 WHERE user_id=owner_id AND request_id='{request}' AND step='assistant_1' AND project_id=scope->>'project';
 SELECT * INTO STRICT p FROM commerce.ai_project_budget
 WHERE project_id=c.project_id AND period_start=c.project_period_start {lock};
 SELECT * INTO STRICT u FROM commerce.ai_user_budget
 WHERE user_id=owner_id AND anchor_at=c.anchor_at AND period_start=c.period_start {lock};
 SELECT * INTO STRICT c FROM commerce.ai_cost_reservation
 WHERE user_id=owner_id AND request_id='{request}' AND step='assistant_1' AND project_id=scope->>'project' {lock};
 SELECT * INTO STRICT r FROM commerce.analyzer_request
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step {lock};
 IF r.provider<>'cashneuro-analyzer-next/1' OR r.dispatched_at IS NULL
 OR r.model IS DISTINCT FROM '{MODEL}' OR r.usage_state<>'unknown'
 OR r.input_tokens IS NOT NULL OR r.output_tokens IS NOT NULL OR r.model_version IS NOT NULL
 OR c.reserved_atoms<>{RESERVE} OR c.quoted_model_version<>'{MODEL}'
 OR c.reported_input_tokens IS NOT NULL OR c.reported_output_tokens IS NOT NULL OR c.reported_model_version IS NOT NULL
 OR c.price->>'version' IS DISTINCT FROM 'cloud-internal-261203-deepseek-v4-pro'
 OR p.blocked OR p.spent_atoms<>{FIRST_SPEND} OR u.spent_atoms<{FIRST_SPEND}
 OR NOT EXISTS (
   SELECT 1 FROM commerce.ai_cost_reservation f
   WHERE f.user_id=owner_id AND f.request_id=c.request_id AND f.step='assistant_0'
   AND f.project_id=c.project_id AND f.state='settled' AND f.settled_atoms={FIRST_SPEND}
   AND f.reported_model_version='openai/gpt-oss-120b' AND f.reported_input_tokens=2411 AND f.reported_output_tokens=1336
 )
 OR NOT EXISTS (
   SELECT 1 FROM finance.analyzer_task_request t
   JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
   WHERE t.user_id=owner_id AND t.id=c.request_id AND t.state='completed' AND t.execution_token IS NULL
   AND t.reply->'result'->>'code'='ASSISTANT_DELIVERY_UNKNOWN'
   AND a.receipt->'route'->>'reason'='invalid_interpretation'
   AND jsonb_array_length(a.receipt->'calls')=2
   AND a.receipt->'calls'->0->>'phase'='understand'
   AND a.receipt->'calls'->0->>'state'='received'
   AND a.receipt->'calls'->1->>'phase'='understand'
   AND a.receipt->'calls'->1->>'state'='unknown'
   AND a.receipt->'calls'->1->>'code'='ASSISTANT_DELIVERY_UNKNOWN'
   AND a.receipt->'calls'->1->'transport'->>'code'='BENCH_PROVIDER_FAILURE_HTTP_404'
   AND a.receipt->'calls'->1->>'usage' IS NULL
 )
 THEN RAISE EXCEPTION '{ERROR}'; END IF;
 IF c.state='released' AND c.settled_atoms=0 AND r.state='failed' AND p.reserved_atoms=0 AND u.reserved_atoms=0 THEN RETURN; END IF;
 IF c.state<>'unknown' OR c.settled_atoms IS NOT NULL OR r.state<>'unknown'
 OR p.blocked OR p.reserved_atoms<>{RESERVE} OR u.reserved_atoms<>{RESERVE}
 OR EXISTS (
   SELECT 1 FROM commerce.ai_cost_reservation other
   WHERE (other.project_id=c.project_id OR other.user_id=owner_id) AND other.state IN ('reserved','unknown')
   AND (other.user_id,other.request_id,other.step)<>(owner_id,c.request_id,c.step)
 )
 THEN RAISE EXCEPTION '{ERROR}'; END IF;
 {updates if apply else ''}
END $reconcile$;
SELECT json_build_object('requestId',c.request_id,'chatId',t.chat_id,'reservationState',c.state,
 'runId','{RUN}','slot',c.step,'reservedAtoms',c.reserved_atoms::text,'settledAtoms',c.settled_atoms::text,
 'confirmedPriorSpendAtoms','{FIRST_SPEND}','paidCalls',0,'providerUsage','unknown',
 'transportCode',CASE WHEN a.receipt->'calls'->1->'transport'->>'code' ~ '^[A-Z][A-Z0-9_]{{1,80}}$'
 THEN a.receipt->'calls'->1->'transport'->>'code' END)
FROM commerce.ai_cost_reservation c
JOIN commerce.account_directory d USING(user_id)
JOIN finance.analyzer_task_request t ON (t.user_id,t.id)=(c.user_id,c.request_id)
JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(c.user_id,c.request_id)
WHERE c.request_id='{request}' AND c.step='assistant_1'
AND d.user_id=convert_from(decode('{scope}','hex'),'UTF8')::jsonb->>'owner'
AND c.project_id='{PROJECT}';
{'COMMIT' if apply else 'ROLLBACK'};
"""


def write_attestation(request):
    directory = Path('/var/lib/cashneuro')
    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or directory.resolve() != directory:
        raise RuntimeError('ACCEPTANCE_AUDIT_DIRECTORY_INVALID')
    path = directory / ('ai-unbilled-reconciliation-' + request + '.json')
    evidence = {'requestId': request, 'runId': RUN, 'slot': 'assistant_1', 'sourceSha': SHA,
                'reserveAtoms': str(RESERVE), 'scope': 'staging/finance',
                'source': 'operator-confirmed-unbilled', 'providerUsage': 'unknown',
                'transportCode': 'BENCH_PROVIDER_FAILURE_HTTP_404'}
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077
                    or info.st_nlink != 1 or info.st_size > 8192 or json.load(stream) != evidence):
                raise RuntimeError('ACCEPTANCE_AUDIT_FILE_INVALID')
    else:
        with os.fdopen(fd, 'w') as stream:
            stream.write(json.dumps(evidence) + '\n')
            stream.flush()
            os.fsync(stream.fileno())
        fd = os.open(directory, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def root_json(path, private=True):
    for parent in path.parents:
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError(ERROR)
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
        info = os.fstat(stream.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_nlink != 1 or info.st_mode & (0o077 if private else 0o022) or not 1 <= info.st_size <= 16384:
            raise RuntimeError(ERROR)
        data = stream.read(16385)
        if len(data) != info.st_size:
            raise RuntimeError(ERROR)
        return json.loads(data)


def permit_owner():
    permit = root_json(Path('/etc/cashneuro-analyzer-acceptance') / ('authorization-' + RUN + '.json'), False)
    job = root_json(JOB / 'job.json')
    status = root_json(JOB / 'status.json')
    owner = permit.get('userId', '')
    if (permit.get('version') != 'cashneuro-staging-acceptance-authorization/1' or permit.get('runId') != RUN
            or permit.get('dataset') != 'standard_ledger' or not re.fullmatch(r'[A-Za-z0-9_-]{1,256}', owner)
            or len(permit['requests']) != 3 or permit['requests'][0]['id'] != REQUEST
            or job.get('sha') != SHA or job.get('runId') != RUN or job.get('fixture') != 'standard-ledger-model-routes'
            or job.get('scenarios') != ['weak-october-ledger', 'food-t-model', 'food-s-model']
            or status.get('sha') != SHA or status.get('runId') != RUN or status.get('phase') != 'reconciliation_required'
            or status.get('submitted') != 1 or status.get('requests') != 3
            or status.get('billing') != {'calls': 2, 'inputTokens': 2411, 'outputTokens': 1336,
                                        'spentAtoms': str(FIRST_SPEND), 'heldAtoms': str(RESERVE)}):
        raise RuntimeError(ERROR)
    return owner


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--operator-confirms-unbilled', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0 or args.apply != args.operator_confirms_unbilled:
        raise RuntimeError(ERROR)
    # The same lock as the trusted staging promotion and paid controller.
    # Do not race a release switch or an executing approved acceptance job.
    lock_path = Path('/run/lock/cashneuro-assistant-install.lock')
    with os.fdopen(os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), 'rb') as guard:
        info = os.fstat(guard.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise RuntimeError(ERROR)
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        reconcile(args)


def reconcile(args):
    actual = subprocess.check_output(['/usr/bin/systemctl', 'show', 'cashneuro-staging-api@finance.service',
                                     '--property=WorkingDirectory', '--value'], text=True).strip()
    if actual != str(ROOT / 'apps/api'):
        raise RuntimeError(ERROR)
    owner = permit_owner()
    config = root_json(Path('/etc/cashneuro/ai/assistant-staging.json'))
    permit = root_json(Path('/etc/cashneuro-analyzer-acceptance') / ('authorization-' + RUN + '.json'), False)
    if config.get('realm') != 'staging/finance' or config.get('sourceSha256') != permit.get('sourceSha256'):
        raise RuntimeError(ERROR)
    account = runpy.run_path(str(ROOT / 'scripts/diagnose-analyzer-account-staging.py'))
    container = account['database']()
    command = ['/usr/bin/docker', 'exec', '-i', container, 'sh', '-c',
               'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq']
    def execute(apply):
        result = subprocess.run(command, input=query(owner, apply), text=True, capture_output=True, timeout=20)
        if result.returncode:
            raise RuntimeError(ERROR)
        report = json.loads(result.stdout)
        if report.get('requestId') != REQUEST or report.get('reservationState') not in ('unknown', 'released'):
            raise RuntimeError(ERROR)
        return report
    report = execute(False)
    if args.apply:
        write_attestation(REQUEST)
        report = execute(True)
        if report.get('reservationState') != 'released' or report.get('settledAtoms') != '0':
            raise RuntimeError(ERROR)
    print(json.dumps({'status': 'RELEASED_UNBILLED_BY_OPERATOR' if args.apply else 'PREVIEW', **report}), flush=True)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.SubprocessError) as error:
        code = str(error) if isinstance(error, RuntimeError) and re.fullmatch('[A-Z_]{3,80}', str(error)) else 'ACCEPTANCE_RECONCILIATION_FAILED'
        print(code, file=sys.stderr, flush=True)
        raise SystemExit(1)
