"""Read-only configured-price accounting. No prompts, credentials or model calls."""
import argparse
import datetime
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys

sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location('account_diagnostic', Path(__file__).with_name('diagnose-analyzer-account-staging.py'))
account = importlib.util.module_from_spec(spec)
spec.loader.exec_module(account)


def query(settings, request_ids, now=None, account_email=None):
    monthly = settings.get('monthly', {})
    limit = monthly.get('limitRub')
    if settings.get('realm') != 'staging/finance' or limit not in ('100', '150'):
        raise ValueError('EXPECTED_MONTHLY_STAGING_CAP')
    if len(request_ids) > 128 or any(not isinstance(v, str) or not re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', v) for v in request_ids):
        raise ValueError('REQUEST_IDS_INVALID')
    emails, cost = settings.get('allowedEmails'), settings.get('cost', {})
    if not isinstance(emails, list) or (account_email is None and len(emails) != 1) or not isinstance(cost.get('projectId'), str):
        raise ValueError('SINGLE_STAGING_ACCOUNT_REQUIRED')
    moscow = datetime.timezone(datetime.timedelta(hours=3))
    now = now.astimezone(moscow) if now is not None else datetime.datetime.now(moscow)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = (start.replace(day=28) + datetime.timedelta(days=4)).replace(day=1)
    if limit == '150':
        if monthly.get('version') != 'cashneuro-staging-monthly/2':
            raise ValueError('EXPECTED_MONTHLY_STAGING_CAP')
        stamp = monthly.get('restartedAt')
        if not isinstance(stamp, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z', stamp):
            raise ValueError('EXPECTED_MONTHLY_STAGING_CAP')
        restarted = datetime.datetime.fromisoformat(stamp)
        if restarted > now:
            raise ValueError('EXPECTED_MONTHLY_STAGING_CAP')
        start = max(start, restarted)
    if account_email is not None:
        if not isinstance(account_email,str) or not re.fullmatch(r'[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}',account_email):
            raise ValueError('EMAIL_INVALID')
        emails=[account_email.lower()]
    config = {'emails': emails, 'project': cost['projectId'], 'from': start.isoformat(), 'through': end.isoformat(), 'ids': request_ids, 'limitAtoms': limit + '000000000'}
    encoded = json.dumps(config).encode().hex()
    return """BEGIN READ ONLY;
SET LOCAL statement_timeout='10s';
SET LOCAL lock_timeout='2s';
WITH config AS (SELECT convert_from(decode('%s','hex'),'UTF8')::jsonb AS v),
owners AS (SELECT user_id AS id FROM commerce.account_directory,config WHERE lower(email) IN (SELECT lower(jsonb_array_elements_text(v->'emails')))),
project_costs AS (SELECT c.* FROM commerce.ai_cost_reservation c,config WHERE c.project_id=v->>'project'),
costs AS (SELECT c.* FROM project_costs c,config WHERE c.created_at >= (v->>'from')::timestamptz AND c.created_at < (v->>'through')::timestamptz),
requested AS (SELECT jsonb_array_elements_text(v->'ids')::uuid AS id FROM config),
run_start AS (SELECT max(created_at) AS since FROM finance.analyzer_chat WHERE user_id IN (SELECT id FROM owners) AND title='Автопроверка: расходы и контекст'),
last_chats AS (SELECT id FROM finance.analyzer_chat,run_start WHERE user_id IN (SELECT id FROM owners)
 AND title LIKE 'Автопроверка:%%' AND created_at>=since),
previous AS (SELECT id FROM finance.analyzer_task_request WHERE user_id IN (SELECT id FROM owners) AND chat_id IN (SELECT id FROM last_chats))
SELECT json_build_object('version','analyzer-cost-diagnostic/1','paidCalls',0,'pricing','configured',
 'accountFound',(SELECT count(*)=1 FROM owners),
 'limitAtoms',(SELECT v->>'limitAtoms' FROM config),
 'periodStart',(SELECT v->>'from' FROM config),'resetAt',(SELECT v->>'through' FROM config),
 'spentAtoms',(SELECT COALESCE(sum(settled_atoms) FILTER(WHERE state IN ('settled','released')),0)::text FROM costs),
 'heldAtoms',(SELECT COALESCE(sum(reserved_atoms) FILTER(WHERE state IN ('reserved','unknown')),0)::text FROM costs),
 'accountAssistantSpentAtoms',(SELECT COALESCE(sum(settled_atoms),0)::text FROM costs WHERE user_id IN (SELECT id FROM owners) AND step<>'classification'),
 'accountAssistantHeldAtoms',(SELECT COALESCE(sum(reserved_atoms),0)::text FROM costs WHERE user_id IN (SELECT id FROM owners) AND step<>'classification' AND state IN ('reserved','unknown')),
 'accountClassificationSpentAtoms',(SELECT COALESCE(sum(settled_atoms),0)::text FROM costs WHERE user_id IN (SELECT id FROM owners) AND step='classification'),
 'accountClassificationHeldAtoms',(SELECT COALESCE(sum(reserved_atoms),0)::text FROM costs WHERE user_id IN (SELECT id FROM owners) AND step='classification' AND state IN ('reserved','unknown')),
 'components',COALESCE((SELECT json_agg(t) FROM (SELECT COALESCE(r.provider,'other') AS provider,
   count(*) AS calls,COALESCE(sum(c.settled_atoms),0)::text AS "spentAtoms"
   FROM costs c LEFT JOIN commerce.analyzer_request r USING(user_id,request_id,step) GROUP BY r.provider)t),'[]'::json),
 'previousDiagnostic',json_build_object('requests',(SELECT count(*) FROM previous),
   'calls',(SELECT count(*) FROM project_costs WHERE request_id IN (SELECT id FROM previous)),
   'spentAtoms',(SELECT COALESCE(sum(settled_atoms),0)::text FROM project_costs WHERE request_id IN (SELECT id FROM previous))),
 'requests',COALESCE((SELECT json_agg(json_build_object('id',q.id,
   'requestFound',EXISTS(SELECT 1 FROM finance.analyzer_task_request WHERE id=q.id AND user_id IN (SELECT id FROM owners)),
   'modelCalls',(SELECT COALESCE((receipt->'result'->>'modelCalls')::int,
    CASE WHEN jsonb_typeof(receipt->'result'->'result')='object' AND jsonb_typeof(receipt->'calls')='array' THEN jsonb_array_length(receipt->'calls') END)
    FROM finance.assistant_run WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'calls',(SELECT count(*) FROM project_costs WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'models',(SELECT COALESCE(json_agg(r.model_version ORDER BY r.step),'[]'::json) FROM commerce.analyzer_request r
    WHERE r.request_id=q.id AND r.user_id IN (SELECT id FROM owners) AND r.step IN ('assistant_0','assistant_1','assistant_2')
    AND r.model_version ~ '^[A-Za-z0-9._/-]{1,120}$'),
   'spentAtoms',(SELECT COALESCE(sum(settled_atoms),0)::text FROM project_costs WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'heldAtoms',(SELECT COALESCE(sum(reserved_atoms) FILTER(WHERE state IN ('reserved','unknown')),0)::text FROM project_costs WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'inputTokens',(SELECT COALESCE(sum(reported_input_tokens),0) FROM project_costs WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'outputTokens',(SELECT COALESCE(sum(reported_output_tokens),0) FROM project_costs WHERE request_id=q.id AND user_id IN (SELECT id FROM owners)),
   'billing',(SELECT COALESCE(json_agg(json_build_object('slot',c.step,'state',c.state,'model',c.quoted_model_version,
    'priceVersion',c.price->>'version','reportedModel',CASE WHEN c.reported_model_version ~ '^[A-Za-z0-9._/-]{1,160}
    'reservedAtoms',c.reserved_atoms::text,'settledAtoms',c.settled_atoms::text) ORDER BY c.step),'[]'::json)
    FROM project_costs c WHERE c.request_id=q.id AND c.user_id IN (SELECT id FROM owners)),
   'transport',(SELECT COALESCE(json_agg(json_build_object('slot','assistant_'||(ordinal-1)::text,'phase',call->>'phase','state',call->>'state','code',call->'transport'->>'code',
    'responsePhase',CASE WHEN call->'transport'->>'responsePhase' ~ '^[A-Z_]{1,24}$' THEN call->'transport'->>'responsePhase' END,
    'finishReason',CASE WHEN call->'transport'->>'finishReason' IN ('length','content_filter','tool_calls','function_call','other','missing') THEN call->'transport'->>'finishReason' END,
    'networkCode',CASE WHEN call->'transport'->>'networkCode' ~ '^[A-Z0-9_]{1,60}$' THEN call->'transport'->>'networkCode' END) ORDER BY ordinal),'[]'::json)
    FROM finance.assistant_run a CROSS JOIN LATERAL jsonb_array_elements(
     CASE WHEN jsonb_typeof(a.receipt->'calls')='array' THEN a.receipt->'calls' ELSE '[]'::jsonb END) WITH ORDINALITY AS j(call,ordinal)
    WHERE a.request_id=q.id AND a.user_id IN (SELECT id FROM owners)
    AND call->>'phase' IN ('understand','check_changes')
    AND call->'transport'->>'code' ~ '^BENCH_(DELIVERY_UNKNOWN|RESPONSE_INVALID|(IDENTITY_DENIED|PROVIDER_FAILURE)_HTTP_[45][0-9]{2})$'),
   'timings',(SELECT receipt->'result'->'timings' FROM finance.assistant_run WHERE request_id=q.id AND user_id IN (SELECT id FROM owners))
 )) FROM requested q),'[]'::json));
ROLLBACK;
""" % encoded



def reservation_benchmark(settings):
    emails = settings.get('allowedEmails')
    if (settings.get('realm') != 'staging/finance' or settings.get('monthly', {}).get('limitRub') not in ('100', '150')
            or not isinstance(emails, list) or len(emails) != 1 or not isinstance(emails[0], str)
            or not re.fullmatch(r'[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}', emails[0])):
        raise ValueError('SINGLE_STAGING_ACCOUNT_REQUIRED')
    encoded = emails[0].lower().encode('utf-8').hex()
    sql = [rf"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='8s';
SET LOCAL lock_timeout='1s';
SELECT set_config('app.user_id', min(user_id), true) AS scoped_user FROM commerce.account_directory
WHERE status='active' AND lower(email)=convert_from(decode('{encoded}','hex'),'UTF8')
HAVING count(*)=1
\gset
SET LOCAL ROLE finance_api;
SELECT pg_jit_available() AS jit_available, current_setting('jit') AS jit_setting
\gset
"""]
    # Alternate order and replan so a different JIT setting cannot inherit
    # the previous sample's plan. The entire comparison uses one snapshot.
    for sample, variants in enumerate((('legacy', 'single', 'candidate'), ('candidate', 'single', 'legacy')), start=1):
        for variant in variants:
            prefix = f'{variant}{sample}'
            jit = "'off'" if variant == 'candidate' else ":'jit_setting'"
            projection = '*,commerce.finance_purchased_used() AS purchased_used' if variant == 'legacy' else 'base_remaining,purchased_remaining'
            sql.append(rf"""
SELECT set_config('jit',{jit},true) AS sample_jit
\gset
DISCARD PLANS;
SELECT clock_timestamp() AS started_at
\gset
SELECT {projection} FROM commerce.finance_customer_allowance()
WHERE current_setting('app.user_id',true)=:'scoped_user'
\gset {prefix}_
SELECT round(extract(epoch FROM clock_timestamp()-:'started_at'::timestamptz)*1000, 2) AS {prefix}_ms
\gset
""")
    baselines = "(:'legacy1_base_remaining'::numeric,:'legacy1_purchased_remaining'::numeric)"
    equal = ' AND '.join(
        f"{baselines} = (:'{variant}{sample}_base_remaining'::numeric,:'{variant}{sample}_purchased_remaining'::numeric)"
        for sample in (1, 2) for variant in ('legacy', 'single', 'candidate') if sample != 1 or variant != 'legacy'
    )
    sql.append(f"""
SELECT json_build_object(
 'step','reservation-allowance-benchmark','paidCalls',0,
 'jitAvailable',:'jit_available'::boolean,'jitDefault',:'jit_setting',
 'legacyMs',ARRAY[:'legacy1_ms'::numeric,:'legacy2_ms'::numeric],
 'singleCalculationMs',ARRAY[:'single1_ms'::numeric,:'single2_ms'::numeric],
 'singleCalculationWithoutJitMs',ARRAY[:'candidate1_ms'::numeric,:'candidate2_ms'::numeric],
 'sameAllowance', {equal}
);
ROLLBACK;
""")
    return ''.join(sql)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--request-ids-stdin', action='store_true')
    mode.add_argument('--benchmark-reservation', action='store_true')
    mode.add_argument('--server-limit', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise ValueError('ROOT_REQUIRED')
    path = Path('/etc/cashneuro/ai/assistant-staging.json')
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_size > 65536:
        raise ValueError('PRIVATE_CONFIGURATION_REQUIRED')
    payload = json.loads(sys.stdin.read(8192)) if args.request_ids_stdin else []
    request_ids = payload.get('ids') if isinstance(payload,dict) else payload
    account_email = payload.get('email') if isinstance(payload,dict) else os.environ.get('CASHNEURO_SMOKE_EMAIL')
    if not isinstance(request_ids, list):
        raise ValueError('REQUEST_IDS_INVALID')
    settings = json.loads(path.read_text())
    if args.server_limit:
        query(settings, [])
        print(settings['monthly']['limitRub'])
        return
    output = account.run(['docker', 'exec', '-i', account.database(), 'sh', '-c',
        'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
        reservation_benchmark(settings) if args.benchmark_reservation else query(settings, request_ids,account_email=account_email))
    report = json.loads(output)
    if args.benchmark_reservation:
        print(json.dumps(report, ensure_ascii=False))
        if report.get('sameAllowance') is not True:
            raise ValueError('BENCHMARK_ALLOWANCE_MISMATCH')
        return
    if not report.get('accountFound'):
        raise ValueError('COST_ACCOUNT_NOT_FOUND')
    if any(not r.get('requestFound') or r.get('modelCalls') is None or int(r['modelCalls'])!=int(r['calls']) for r in report.get('requests',[])):
        raise ValueError('COST_RECEIPT_INCONSISTENT')
    report['price'] = {k: settings['cost']['price'][k] for k in ['version', 'currency', 'inputRubPerMillion', 'outputRubPerMillion']}
    def rub(value):
        n=int(value)
        return str(n//1000000000)+'.'+str(n%1000000000).zfill(9)
    report['summaryRub']={'previousRun':rub(report['previousDiagnostic']['spentAtoms']),
        'monthSpent':rub(report['spentAtoms']),'held':rub(report['heldAtoms']),
        'available':rub(max(0,int(report['limitAtoms'])-int(report['spentAtoms'])-int(report['heldAtoms'])))}
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        code = str(error) if re.fullmatch('[A-Z][A-Z0-9_]{1,80}', str(error)) else 'COST_DIAGNOSTIC_FAILED'
        print(json.dumps({'code': code, 'paidCalls': 0}))
        raise SystemExit(1)
 THEN c.reported_model_version END,'inputTokens',c.reported_input_tokens,'outputTokens',c.reported_output_tokens,
    'reservedAtoms',c.reserved_atoms::text,'settledAtoms',c.settled_atoms::text) ORDER BY c.step),'[]'::json)
    FROM project_costs c WHERE c.request_id=q.id AND c.user_id IN (SELECT id FROM owners)),
   'transport',(SELECT COALESCE(json_agg(json_build_object('slot','assistant_'||(ordinal-1)::text,'phase',call->>'phase','state',call->>'state','code',call->'transport'->>'code',
    'responsePhase',CASE WHEN call->'transport'->>'responsePhase' ~ '^[A-Z_]{1,24}$' THEN call->'transport'->>'responsePhase' END,
    'finishReason',CASE WHEN call->'transport'->>'finishReason' IN ('length','content_filter','tool_calls','function_call','other','missing') THEN call->'transport'->>'finishReason' END,
    'networkCode',CASE WHEN call->'transport'->>'networkCode' ~ '^[A-Z0-9_]{1,60}$' THEN call->'transport'->>'networkCode' END) ORDER BY ordinal),'[]'::json)
    FROM finance.assistant_run a CROSS JOIN LATERAL jsonb_array_elements(
     CASE WHEN jsonb_typeof(a.receipt->'calls')='array' THEN a.receipt->'calls' ELSE '[]'::jsonb END) WITH ORDINALITY AS j(call,ordinal)
    WHERE a.request_id=q.id AND a.user_id IN (SELECT id FROM owners)
    AND call->>'phase' IN ('understand','check_changes')
    AND call->'transport'->>'code' ~ '^BENCH_(DELIVERY_UNKNOWN|RESPONSE_INVALID|(IDENTITY_DENIED|PROVIDER_FAILURE)_HTTP_[45][0-9]{2})$'),
   'timings',(SELECT receipt->'result'->'timings' FROM finance.assistant_run WHERE request_id=q.id AND user_id IN (SELECT id FROM owners))
 )) FROM requested q),'[]'::json));
ROLLBACK;
""" % encoded



def reservation_benchmark(settings):
    emails = settings.get('allowedEmails')
    if (settings.get('realm') != 'staging/finance' or settings.get('monthly', {}).get('limitRub') not in ('100', '150')
            or not isinstance(emails, list) or len(emails) != 1 or not isinstance(emails[0], str)
            or not re.fullmatch(r'[^\s@\x00-\x1f]{1,250}@[^\s@\x00-\x1f]{1,65}', emails[0])):
        raise ValueError('SINGLE_STAGING_ACCOUNT_REQUIRED')
    encoded = emails[0].lower().encode('utf-8').hex()
    sql = [rf"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='8s';
SET LOCAL lock_timeout='1s';
SELECT set_config('app.user_id', min(user_id), true) AS scoped_user FROM commerce.account_directory
WHERE status='active' AND lower(email)=convert_from(decode('{encoded}','hex'),'UTF8')
HAVING count(*)=1
\gset
SET LOCAL ROLE finance_api;
SELECT pg_jit_available() AS jit_available, current_setting('jit') AS jit_setting
\gset
"""]
    # Alternate order and replan so a different JIT setting cannot inherit
    # the previous sample's plan. The entire comparison uses one snapshot.
    for sample, variants in enumerate((('legacy', 'single', 'candidate'), ('candidate', 'single', 'legacy')), start=1):
        for variant in variants:
            prefix = f'{variant}{sample}'
            jit = "'off'" if variant == 'candidate' else ":'jit_setting'"
            projection = '*,commerce.finance_purchased_used() AS purchased_used' if variant == 'legacy' else 'base_remaining,purchased_remaining'
            sql.append(rf"""
SELECT set_config('jit',{jit},true) AS sample_jit
\gset
DISCARD PLANS;
SELECT clock_timestamp() AS started_at
\gset
SELECT {projection} FROM commerce.finance_customer_allowance()
WHERE current_setting('app.user_id',true)=:'scoped_user'
\gset {prefix}_
SELECT round(extract(epoch FROM clock_timestamp()-:'started_at'::timestamptz)*1000, 2) AS {prefix}_ms
\gset
""")
    baselines = "(:'legacy1_base_remaining'::numeric,:'legacy1_purchased_remaining'::numeric)"
    equal = ' AND '.join(
        f"{baselines} = (:'{variant}{sample}_base_remaining'::numeric,:'{variant}{sample}_purchased_remaining'::numeric)"
        for sample in (1, 2) for variant in ('legacy', 'single', 'candidate') if sample != 1 or variant != 'legacy'
    )
    sql.append(f"""
SELECT json_build_object(
 'step','reservation-allowance-benchmark','paidCalls',0,
 'jitAvailable',:'jit_available'::boolean,'jitDefault',:'jit_setting',
 'legacyMs',ARRAY[:'legacy1_ms'::numeric,:'legacy2_ms'::numeric],
 'singleCalculationMs',ARRAY[:'single1_ms'::numeric,:'single2_ms'::numeric],
 'singleCalculationWithoutJitMs',ARRAY[:'candidate1_ms'::numeric,:'candidate2_ms'::numeric],
 'sameAllowance', {equal}
);
ROLLBACK;
""")
    return ''.join(sql)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--request-ids-stdin', action='store_true')
    mode.add_argument('--benchmark-reservation', action='store_true')
    mode.add_argument('--server-limit', action='store_true')
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise ValueError('ROOT_REQUIRED')
    path = Path('/etc/cashneuro/ai/assistant-staging.json')
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o077 or info.st_size > 65536:
        raise ValueError('PRIVATE_CONFIGURATION_REQUIRED')
    payload = json.loads(sys.stdin.read(8192)) if args.request_ids_stdin else []
    request_ids = payload.get('ids') if isinstance(payload,dict) else payload
    account_email = payload.get('email') if isinstance(payload,dict) else os.environ.get('CASHNEURO_SMOKE_EMAIL')
    if not isinstance(request_ids, list):
        raise ValueError('REQUEST_IDS_INVALID')
    settings = json.loads(path.read_text())
    if args.server_limit:
        query(settings, [])
        print(settings['monthly']['limitRub'])
        return
    output = account.run(['docker', 'exec', '-i', account.database(), 'sh', '-c',
        'exec psql -X -v ON_ERROR_STOP=1 -U "${POSTGRES_USER:-postgres}" -d finance_staging -Atq'],
        reservation_benchmark(settings) if args.benchmark_reservation else query(settings, request_ids,account_email=account_email))
    report = json.loads(output)
    if args.benchmark_reservation:
        print(json.dumps(report, ensure_ascii=False))
        if report.get('sameAllowance') is not True:
            raise ValueError('BENCHMARK_ALLOWANCE_MISMATCH')
        return
    if not report.get('accountFound'):
        raise ValueError('COST_ACCOUNT_NOT_FOUND')
    if any(not r.get('requestFound') or r.get('modelCalls') is None or int(r['modelCalls'])!=int(r['calls']) for r in report.get('requests',[])):
        raise ValueError('COST_RECEIPT_INCONSISTENT')
    report['price'] = {k: settings['cost']['price'][k] for k in ['version', 'currency', 'inputRubPerMillion', 'outputRubPerMillion']}
    def rub(value):
        n=int(value)
        return str(n//1000000000)+'.'+str(n%1000000000).zfill(9)
    report['summaryRub']={'previousRun':rub(report['previousDiagnostic']['spentAtoms']),
        'monthSpent':rub(report['spentAtoms']),'held':rub(report['heldAtoms']),
        'available':rub(max(0,int(report['limitAtoms'])-int(report['spentAtoms'])-int(report['heldAtoms'])))}
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        code = str(error) if re.fullmatch('[A-Z][A-Z0-9_]{1,80}', str(error)) else 'COST_DIAGNOSTIC_FAILED'
        print(json.dumps({'code': code, 'paidCalls': 0}))
        raise SystemExit(1)
