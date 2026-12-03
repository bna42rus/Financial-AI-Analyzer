"""Release one operator-confirmed unbilled first turn of the Staging live retest."""
import argparse
import json
import os
from pathlib import Path
import re
import runpy
import stat
import subprocess
from uuid import UUID


RESERVE = 2225201920
MODEL = 'openai/gpt-oss-120b'
ERROR = 'RETEST_RECONCILIATION_PRECONDITIONS'


def query(request, email, project):
    scope = json.dumps({'email': email.lower(), 'project': project}).encode().hex()
    return f"""
BEGIN;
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
 WHERE lower(email)=scope->>'email' AND status='active';
 PERFORM pg_advisory_xact_lock(hashtextextended('cloud-task-dispatch:'||owner_id,0));
 PERFORM pg_advisory_xact_lock(hashtextextended('assistant-monthly:'||(scope->>'project'),0));
 SELECT * INTO STRICT c FROM commerce.ai_cost_reservation
 WHERE user_id=owner_id AND request_id='{request}' AND step='assistant_0' AND project_id=scope->>'project';
 SELECT * INTO STRICT p FROM commerce.ai_project_budget
 WHERE project_id=c.project_id AND period_start=c.project_period_start FOR UPDATE;
 SELECT * INTO STRICT u FROM commerce.ai_user_budget
 WHERE user_id=owner_id AND anchor_at=c.anchor_at AND period_start=c.period_start FOR UPDATE;
 SELECT * INTO STRICT c FROM commerce.ai_cost_reservation
 WHERE user_id=owner_id AND request_id='{request}' AND step='assistant_0' AND project_id=scope->>'project' FOR UPDATE;
 SELECT * INTO STRICT r FROM commerce.analyzer_request
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step FOR UPDATE;
 IF r.provider<>'cashneuro-analyzer-next/1' OR r.dispatched_at IS NULL
 OR r.model IS DISTINCT FROM '{MODEL}' OR r.usage_state<>'unknown'
 OR r.input_tokens IS NOT NULL OR r.output_tokens IS NOT NULL OR r.model_version IS NOT NULL
 OR c.reserved_atoms<>{RESERVE} OR c.quoted_model_version<>'{MODEL}'
 OR c.reported_input_tokens IS NOT NULL OR c.reported_output_tokens IS NOT NULL OR c.reported_model_version IS NOT NULL
 OR NOT EXISTS (
   SELECT 1 FROM finance.analyzer_task_request t
   JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
   JOIN finance.analyzer_chat h ON (h.user_id,h.id,h.epoch)=(t.user_id,t.chat_id,t.chat_epoch)
   WHERE t.user_id=owner_id AND t.id=c.request_id AND t.state='completed'
   AND t.reply->'result'->>'code'='ASSISTANT_DELIVERY_UNKNOWN'
   AND h.title='Автопроверка: новый вклад и контекст'
   AND jsonb_array_length(a.receipt->'calls')=1
   AND a.receipt->'calls'->0->>'phase'='understand'
   AND a.receipt->'calls'->0->>'state'='unknown'
   AND a.receipt->'calls'->0->>'code'='ASSISTANT_DELIVERY_UNKNOWN'
   AND a.receipt->'calls'->0->>'usage' IS NULL
 )
 THEN RAISE EXCEPTION '{ERROR}'; END IF;
 IF c.state='released' AND c.settled_atoms=0 AND r.state='failed' THEN RETURN; END IF;
 IF c.state<>'unknown' OR c.settled_atoms IS NOT NULL OR r.state<>'unknown'
 OR p.blocked OR p.reserved_atoms<>{RESERVE} OR u.reserved_atoms<>{RESERVE}
 OR EXISTS (
   SELECT 1 FROM commerce.ai_cost_reservation other
   WHERE (other.project_id=c.project_id OR other.user_id=owner_id) AND other.state IN ('reserved','unknown')
   AND (other.user_id,other.request_id,other.step)<>(owner_id,c.request_id,c.step)
 )
 THEN RAISE EXCEPTION '{ERROR}'; END IF;
 UPDATE commerce.ai_project_budget SET reserved_atoms=reserved_atoms-c.reserved_atoms
 WHERE project_id=c.project_id AND period_start=c.project_period_start;
 UPDATE commerce.ai_user_budget SET reserved_atoms=reserved_atoms-c.reserved_atoms
 WHERE user_id=owner_id AND anchor_at=c.anchor_at AND period_start=c.period_start;
 UPDATE commerce.ai_cost_reservation SET state='released',settled_atoms=0
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step;
 UPDATE commerce.analyzer_request SET state='failed',updated_at=clock_timestamp()
 WHERE user_id=owner_id AND request_id=c.request_id AND step=c.step;
END $reconcile$;
SELECT json_build_object('requestId',c.request_id,'chatId',t.chat_id,'reservationState',c.state,
 'releasedRub','2.225201920','paidCalls',0,'providerUsage','unknown',
 'transportCode',CASE WHEN a.receipt->'calls'->0->'transport'->>'code' ~ '^[A-Z][A-Z0-9_]{{1,80}}$'
 THEN a.receipt->'calls'->0->'transport'->>'code' END)
FROM commerce.ai_cost_reservation c
JOIN commerce.account_directory d USING(user_id)
JOIN finance.analyzer_task_request t ON (t.user_id,t.id)=(c.user_id,c.request_id)
JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(c.user_id,c.request_id)
WHERE c.request_id='{request}' AND c.step='assistant_0'
AND lower(d.email)=convert_from(decode('{scope}','hex'),'UTF8')::jsonb->>'email';
COMMIT;
"""


def write_attestation(request):
    directory = Path('/var/lib/cashneuro')
    info = directory.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or directory.resolve() != directory:
        raise RuntimeError('RETEST_AUDIT_DIRECTORY_INVALID')
    path = directory / ('ai-unbilled-reconciliation-' + request + '.json')
    evidence = {'requestId': request, 'reserveAtoms': str(RESERVE), 'scope': 'staging/finance',
                'source': 'operator-confirmed-unbilled', 'providerUsage': 'unknown'}
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)) as stream:
            info = os.fstat(stream.fileno())
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077
                    or info.st_nlink != 1 or info.st_size > 8192 or json.load(stream) != evidence):
                raise RuntimeError('RETEST_AUDIT_FILE_INVALID')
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--operator-confirms-unbilled', action='store_true', required=True)
    parser.add_argument('--request', type=UUID, required=True)
    parser.add_argument('--email', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError('ROOT_REQUIRED')
    if not re.fullmatch(r'[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}', args.email):
        raise RuntimeError('EMAIL_INVALID')
    settings_path = Path('/etc/cashneuro/ai/assistant-staging.json')
    info = settings_path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_size > 65536:
        raise RuntimeError('PRIVATE_CONFIGURATION_REQUIRED')
    settings = json.loads(settings_path.read_text())
    project = settings['cost']['projectId']
    if (settings.get('realm') != 'staging/finance' or settings.get('monthly', {}).get('limitRub') not in ('100', '150')
            or not re.fullmatch(r'staging/[a-z0-9._/-]{1,72}', project)):
        raise RuntimeError('EXPECTED_MONTHLY_STAGING_CAP')
    request = str(args.request)
    account = runpy.run_path(str(Path(__file__).with_name('diagnose-analyzer-account-staging.py')))
    container = account['database']()
    write_attestation(request)
    command = ['docker', 'exec', '-i', container, 'sh', '-c',
               'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq']
    result = subprocess.run(command, input=query(request, args.email, project), text=True, capture_output=True, timeout=20)
    if result.returncode:
        raise RuntimeError(ERROR if ERROR in result.stderr or 'query returned no rows' in result.stderr else 'RETEST_DATABASE_FAILED')
    result = json.loads(result.stdout)
    if result.get('reservationState') != 'released' or result.get('requestId') != request:
        raise RuntimeError('RETEST_RECONCILIATION_RESULT_INVALID')
    print(json.dumps(result), flush=True)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.SubprocessError) as error:
        code = str(error) if isinstance(error, RuntimeError) and re.fullmatch('[A-Z_]{3,80}', str(error)) else 'RETEST_RECONCILIATION_FAILED'
        print(code, file=__import__('sys').stderr, flush=True)
        raise SystemExit(1)
