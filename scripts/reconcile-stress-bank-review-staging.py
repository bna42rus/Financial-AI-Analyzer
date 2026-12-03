"""Release specific attested unbilled Staging pilot reservations under the pilot lock."""
import hashlib
import json
import os
import re
from uuid import UUID


VERSION = 'cashneuro-analyzer-stress/2'
SIGNATURE = '92a2445da553f1ca5002f8b575ea7ff6b022cea981ed5aa43ed3a7b4c13fda9d'
RESERVE = 2225201920
SCREEN_VERSION = 'cashneuro-strong-screen/1:1'
SCREEN_SIGNATURE = '9000caefd910c179e7fdfbf589a361191355a2437781d0e73fe8960ab9d28d0f'


def reconcile(tool, private, directory, root, owner, project):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,256}', owner) or not re.fullmatch(r'[a-z0-9._/-]{1,80}', project):
        raise RuntimeError('PILOT_BANK_SCOPE_INVALID')
    manifest = json.loads(private(root / 'run.json'))
    binding = hashlib.sha256(f'{owner}:{project}'.encode()).hexdigest()
    if (manifest.get('version') != VERSION or manifest.get('caseSignature') != SIGNATURE or
            manifest.get('accountBinding') != binding or len(manifest.get('ids', [])) != 197):
        raise RuntimeError('PILOT_BANK_MANIFEST_INVALID')
    original = str(UUID(manifest['ids'][6]))
    digest = hashlib.sha256(('cashneuro-analyzer-stress-review-repair/2\0' + original).encode()).digest()
    request = str(UUID(bytes=digest[:16], version=5))
    journal = root / 'journal'
    directory(journal)
    first = json.loads(private(journal / (original + '.json')))['receipt']['calls'][0]
    stored = private(journal / (request + '.json'))
    calls = json.loads(stored)['receipt']['calls']
    if len(calls) != 2 or calls[0] != first or first.get('phase') != 'understand' or first.get('state') != 'received' or not first.get('usage'):
        raise RuntimeError('PILOT_BANK_RECEIPT_INVALID')
    review = calls[1]
    if (review.get('phase') != 'check_changes' or review.get('state') != 'unknown' or review.get('usage') is not None or
            review.get('code') != 'ASSISTANT_DELIVERY_UNKNOWN' or review.get('transport', {}).get('code') != 'BENCH_PROVIDER_FAILURE_HTTP_500'):
        raise RuntimeError('PILOT_BANK_REVIEW_NOT_UNKNOWN_HTTP_500')

    audit = root / ('unbilled-review-' + request + '.json')
    evidence = {'version': 1, 'source': 'operator-confirmed-unbilled', 'suite': VERSION, 'case': 'model-single-bank',
                'requestId': request, 'receiptSha256': hashlib.sha256(stored.encode()).hexdigest(), 'reservedAtoms': str(RESERVE)}
    apply_reconciliation(tool, private, root, audit, evidence, reconciliation_sql(owner, project, request))


def reconcile_screen(tool, private, directory, root, owner, project):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,256}', owner) or not re.fullmatch(r'[a-z0-9._/-]{1,80}', project):
        raise RuntimeError('PILOT_SCREEN_SCOPE_INVALID')
    manifest = json.loads(private(root / 'run.json'))
    binding = hashlib.sha256(f'{owner}:{project}'.encode()).hexdigest()
    ids = manifest.get('ids', [])
    if (manifest.get('version') != SCREEN_VERSION or manifest.get('caseSignature') != SCREEN_SIGNATURE or
            manifest.get('accountBinding') != binding or len(ids) != 8 or len(set(ids)) != 8):
        raise RuntimeError('PILOT_SCREEN_MANIFEST_INVALID')
    request = str(UUID(ids[6]))  # baseline, boundary-unrelated, batch 1
    journal = root / 'journal'
    directory(journal)
    stored = private(journal / (request + '.json'))
    record = json.loads(stored)
    calls = record['receipt']['calls']
    if (record.get('version') != 'cashneuro-assistant-workflow/7' or len(calls) != 1 or
            calls[0].get('phase') != 'understand' or calls[0].get('state') != 'unknown' or
            calls[0].get('usage') is not None or calls[0].get('code') != 'ASSISTANT_DELIVERY_UNKNOWN' or
            calls[0].get('transport', {}).get('code') != 'BENCH_DELIVERY_UNKNOWN' or
            calls[0].get('transport', {}).get('networkCode') != 'UND_ERR_SOCKET'):
        raise RuntimeError('PILOT_SCREEN_RECEIPT_INVALID')
    fingerprint = hashlib.sha256(f'{SCREEN_VERSION}:{request}'.encode()).hexdigest()
    case = 'boundary-unrelated'
    audit = root / ('unbilled-screen-' + request + '.json')
    evidence = {'version': 1, 'source': 'operator-confirmed-unbilled', 'suite': SCREEN_VERSION, 'case': case,
                'requestId': request, 'receiptSha256': hashlib.sha256(stored.encode()).hexdigest(), 'reservedAtoms': str(RESERVE)}
    apply_reconciliation(tool, private, root, audit, evidence,
                         reconciliation_sql(owner, project, request, 'assistant_0', case, fingerprint))


def apply_reconciliation(tool, private, root, audit, evidence, sql):
    # This is the operator's attestation, not provider-reported token usage.
    try:
        fd = os.open(audit, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        if json.loads(private(audit)) != evidence:
            raise RuntimeError('PILOT_BANK_ATTESTATION_CHANGED')
    else:
        with os.fdopen(fd, 'w') as stream:
            stream.write(json.dumps(evidence) + '\n')
            stream.flush()
            os.fsync(stream.fileno())
        fd = os.open(root, os.O_DIRECTORY | os.O_RDONLY | os.O_NOFOLLOW)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    try:
        output = tool.run(['docker', 'exec', '-i', tool.database(), 'sh', '-c',
                           'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
                          sql)
    except RuntimeError as err:
        raise RuntimeError('PILOT_BANK_RECONCILIATION_FAILED') from err
    result = json.loads(output)
    if result.get('reservationState') != 'released':
        raise RuntimeError('PILOT_BANK_RECONCILIATION_FAILED')
    print('RECONCILIATION ' + json.dumps(result), flush=True)


def reconciliation_sql(owner, project, request, step='assistant_1', case='model-single-bank', fingerprint=None):
    request_check = f"OR r_row.fingerprint IS DISTINCT FROM '{fingerprint}'" if fingerprint else ''
    return f"""
BEGIN;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '3s';
DO $reconcile$
DECLARE c_row commerce.ai_cost_reservation%ROWTYPE; r_row commerce.analyzer_request%ROWTYPE; p_hold numeric; u_hold numeric;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('cloud-task-dispatch:{owner}',0));
 PERFORM pg_advisory_xact_lock(hashtextextended('assistant-monthly:{project}',0));
 SELECT * INTO STRICT c_row FROM commerce.ai_cost_reservation
  WHERE user_id='{owner}' AND request_id='{request}' AND step='{step}' AND project_id='{project}';
 SELECT reserved_atoms INTO STRICT p_hold FROM commerce.ai_project_budget
  WHERE project_id=c_row.project_id AND period_start=c_row.project_period_start AND NOT blocked FOR UPDATE;
 SELECT reserved_atoms INTO STRICT u_hold FROM commerce.ai_user_budget
  WHERE user_id=c_row.user_id AND anchor_at=c_row.anchor_at AND period_start=c_row.period_start FOR UPDATE;
 SELECT * INTO STRICT c_row FROM commerce.ai_cost_reservation
  WHERE user_id='{owner}' AND request_id='{request}' AND step='{step}' AND project_id='{project}' FOR UPDATE;
 SELECT * INTO STRICT r_row FROM commerce.analyzer_request
  WHERE user_id=c_row.user_id AND request_id=c_row.request_id AND step=c_row.step FOR UPDATE;
 IF r_row.provider IS DISTINCT FROM 'cashneuro-analyzer-next/1' OR r_row.dispatched_at IS NULL
  OR r_row.model IS DISTINCT FROM 'openai/gpt-oss-120b' OR r_row.usage_state IS DISTINCT FROM 'unknown'
  OR r_row.input_tokens IS NOT NULL OR r_row.output_tokens IS NOT NULL OR r_row.model_version IS NOT NULL
  OR c_row.reserved_atoms<>{RESERVE} OR c_row.quoted_input_tokens<>131072 OR c_row.quoted_output_tokens<>2400
  OR c_row.quoted_model_version<>'openai/gpt-oss-120b' OR c_row.reported_input_tokens IS NOT NULL
  OR c_row.reported_output_tokens IS NOT NULL OR c_row.reported_model_version IS NOT NULL
  {request_check}
 THEN RAISE EXCEPTION 'PILOT_BANK_RECONCILIATION_PRECONDITIONS'; END IF;
 IF c_row.state='released' AND c_row.settled_atoms=0 AND r_row.state='failed' THEN RETURN; END IF;
 IF c_row.state<>'unknown' OR c_row.settled_atoms IS NOT NULL OR r_row.state<>'unknown'
  OR p_hold<>{RESERVE} OR u_hold<>{RESERVE} OR EXISTS (
   SELECT 1 FROM commerce.ai_cost_reservation
    WHERE (project_id=c_row.project_id OR user_id=c_row.user_id) AND state IN ('reserved','unknown')
    AND (user_id,request_id,step) <> (c_row.user_id,c_row.request_id,c_row.step))
 THEN RAISE EXCEPTION 'PILOT_BANK_RECONCILIATION_PRECONDITIONS'; END IF;
 UPDATE commerce.ai_project_budget SET reserved_atoms=reserved_atoms-c_row.reserved_atoms
  WHERE project_id=c_row.project_id AND period_start=c_row.project_period_start;
 UPDATE commerce.ai_user_budget SET reserved_atoms=reserved_atoms-c_row.reserved_atoms
  WHERE user_id=c_row.user_id AND anchor_at=c_row.anchor_at AND period_start=c_row.period_start;
 UPDATE commerce.ai_cost_reservation SET state='released',settled_atoms=0
  WHERE user_id=c_row.user_id AND request_id=c_row.request_id AND step=c_row.step;
 UPDATE commerce.analyzer_request SET state='failed',updated_at=clock_timestamp()
  WHERE user_id=c_row.user_id AND request_id=c_row.request_id AND step=c_row.step;
END $reconcile$;
SELECT json_build_object('case','{case}','reservationState',state,'releasedRub',reserved_atoms/1000000000,'paidCalls',0)
 FROM commerce.ai_cost_reservation WHERE user_id='{owner}' AND request_id='{request}' AND step='{step}';
COMMIT;
"""
