-- A recorded cash view is an observation about the trusted finance writer's
-- durable C10 metadata. It is not a successful calculation, financial result,
-- proof that the actor saw it, proof of current scope, or HMAC attestation.
-- Neither the key nor any plan, text, amount or receipt is exported.
CREATE FUNCTION control.analyzer_cash_view_recorded(
 p_id uuid,p_generation uuid,p_expected jsonb,p_input jsonb,p_reply jsonb,p_receipt jsonb
) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $view$
 WITH pieces AS (
  SELECT p_receipt#>'{result,staged,outcomes,0,output}' AS descriptor,
   p_receipt#>'{conversation,publication}' AS publication,p_reply->'quota' AS quota,
   p_expected->>'cashInspectionView' AS mode,p_expected->>'dataRevision' AS revision,
   p_input->>'now' AS as_of
 )
 SELECT coalesce(
  mode IN ('cash_shortage_days','cash_minimum_opening')
  AND p_expected->'recognitionScopeVersion'='1'::jsonb
  AND NOT (p_expected ?| ARRAY['clarificationTargetDigest','clarificationProtocol'])
  AND jsonb_typeof(p_expected->'checkpointHead')='string'
  AND p_expected->>'checkpointHead' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  AND p_expected->>'checkpointHead'<>p_id::text
  AND jsonb_typeof(p_expected->'checkpointMac')='string' AND p_expected->>'checkpointMac' ~ '^[0-9a-f]{64}$'
  AND jsonb_typeof(p_expected->'erasureRevision')='string' AND p_expected->>'erasureRevision' ~ '^(0|[1-9][0-9]{0,18})$'
  AND jsonb_typeof(p_expected->'dataRevision')='string' AND revision ~ '^(0|[1-9][0-9]{0,18})$'
  AND jsonb_typeof(p_input->'now')='string' AND as_of ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
  AND p_input#>'{global,filter}'='{}'::jsonb
  AND p_expected->'globalRevision'=p_input#>'{global,revision}'
  AND p_expected->'timezone'=p_input->'timezone'
  AND p_reply=jsonb_build_object('id',p_id,'quota',quota,
   'answer',jsonb_build_object('mode','deterministic','registryVersion','analyzer/5',
    'text','Просмотр сохранённого кассового сценария.','generation',p_generation,'revision',revision,'computedAt',as_of),
   'result',jsonb_build_object('version','cashneuro-recognition-checkpoint/1','asOfRevision',revision,'status','planless',
    'planDigest',NULL,'historical',false,'replayed',false,'understandingCalls',0))
  AND jsonb_typeof(quota)='object'
  AND CASE quota->'available'
    WHEN 'false'::jsonb THEN quota='{"available":false,"limit":null,"used":0,"remaining":null,"periodStart":null,"resetAt":null,"warning":null}'::jsonb
    WHEN 'true'::jsonb THEN
     quota=jsonb_build_object('available',true,'limit',quota->'limit','used',quota->'used','reserved',quota->'reserved',
      'remaining',quota->'remaining','periodStart',quota->'periodStart','resetAt',quota->'resetAt','warning',quota->'warning')
     AND jsonb_typeof(quota->'limit')='number' AND quota->>'limit' ~ '^[0-9]{1,16}$'
     AND jsonb_typeof(quota->'used')='number' AND quota->>'used' ~ '^[0-9]{1,16}$'
     AND jsonb_typeof(quota->'reserved')='number' AND quota->>'reserved' ~ '^[0-9]{1,16}$'
     AND jsonb_typeof(quota->'remaining')='number' AND quota->>'remaining' ~ '^[0-9]{1,16}$'
     AND quota->'warning' IN ('null'::jsonb,'80'::jsonb,'95'::jsonb,'100'::jsonb)
     AND jsonb_typeof(quota->'periodStart')='string' AND quota->>'periodStart' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
     AND jsonb_typeof(quota->'resetAt')='string' AND quota->>'resetAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    ELSE false END
  AND p_receipt=jsonb_build_object('fingerprint',publication->'requestFingerprint','calls','[]'::jsonb,
    'conversation',jsonb_build_object('publication',publication,'checkpoint',jsonb_build_object(
      'version','cashneuro-recognition-checkpoint/1','head',p_id,'mac',publication->'mac')),
    'result',jsonb_build_object('reply',p_reply,'staged',jsonb_build_object('execution',NULL,'planDigest',NULL,
      'outcomes',jsonb_build_array(jsonb_build_object('id','request','status','view_ready','output',descriptor)))))
  AND jsonb_typeof(publication)='object'
  AND publication=jsonb_build_object('version','cashneuro-recognition-publication/1','requestId',p_id,'planDigest',NULL,
   'requestFingerprint',publication->'requestFingerprint','sourceDigest',publication->'sourceDigest','basisDigest',publication->'basisDigest',
   'scopeDigest',publication->'scopeDigest','resultDigest',publication->'resultDigest','dependencyDigest',
   encode(sha256(convert_to('{"statementFiles":[],"transactions":[]}','UTF8')),'hex'),'mac',publication->'mac')
  AND NOT EXISTS(SELECT FROM unnest(ARRAY['requestFingerprint','sourceDigest','basisDigest','scopeDigest','resultDigest','mac']) AS digest(key)
    WHERE jsonb_typeof(publication->digest.key) IS DISTINCT FROM 'string' OR publication->>digest.key !~ '^[0-9a-f]{64}$')
  AND jsonb_typeof(descriptor)='object'
  AND descriptor=jsonb_build_object('version','cashneuro-recognition-saved-view/1','view',mode,'parentPlanDigest',descriptor->'parentPlanDigest',
   'frame',jsonb_build_object('requestId',p_id,'basisDigest',publication->'basisDigest','sourceDigest',publication->'sourceDigest'),
   'parent',jsonb_build_object('version','cashneuro-recognition-checkpoint/1','head',descriptor#>'{parent,head}','mac',descriptor#>'{parent,mac}'))
  AND jsonb_typeof(descriptor->'parentPlanDigest')='string' AND descriptor->>'parentPlanDigest' ~ '^[0-9a-f]{64}$'
  AND jsonb_typeof(descriptor#>'{parent,head}')='string' AND descriptor#>>'{parent,head}' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  AND descriptor#>>'{parent,head}'<>p_id::text
  AND jsonb_typeof(descriptor#>'{parent,mac}')='string' AND descriptor#>>'{parent,mac}' ~ '^[0-9a-f]{64}$'
  AND (descriptor#>>'{parent,head}'<>p_expected->>'checkpointHead' OR descriptor#>>'{parent,mac}'=p_expected->>'checkpointMac')
 ,false) FROM pieces
$view$;
REVOKE ALL ON FUNCTION control.analyzer_cash_view_recorded(uuid,uuid,jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,control_api,finance_api,mail_finance,mail_control;
-- Same projection-only policy pattern as 0068. No grants to the control login.
CREATE POLICY analyzer_diagnostics_usage_owner ON commerce.analyzer_usage FOR SELECT TO CURRENT_USER USING (true);

CREATE OR REPLACE FUNCTION control.analyzer_diagnostics(p_days integer,p_errors boolean) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
WITH time_range AS (
 SELECT statement_timestamp() AS through,
        greatest(1,least(30,coalesce(p_days,7))) AS days
), requests AS MATERIALIZED (
 SELECT q.user_id,q.id,q.created_at,q.state,q.request#>>'{binding,sourceSha256}' AS release,
        q.reply#>>'{result,status}' AS result,q.reply#>>'{result,code}' AS code,
        (q.request#>'{recognition,publication}' IS NOT NULL OR q.expected ? 'cashInspectionView') AS recognition_publication,
        q.request#>>'{recognition,publication}' AS recognition_version,
        q.request#>>'{recognition,protocol}' AS recognition_protocol,
        q.generation,q.expected ? 'cashInspectionView' AS cash_marked,
        CASE WHEN q.expected ? 'cashInspectionView' THEN q.expected END AS cash_expected,
        CASE WHEN q.expected ? 'cashInspectionView' THEN q.input END AS cash_input,
        CASE WHEN q.expected ? 'cashInspectionView' THEN q.reply END AS cash_reply,
        q.request#>>'{body,id}'=q.id::text AND q.request#>>'{body,chatId}'=q.chat_id::text
         AND q.request#>>'{body,chatEpoch}'=q.chat_epoch::text AND q.request#>>'{body,generation}'=q.generation::text AS bound_request,
        coalesce(q.reply#>>'{answer,text}'='Просмотр сохранённого кассового сценария.',false) AS cash_placeholder,
        q.reply->'result' AS terminal,q.reply->>'id' AS reply_id,q.reply#>>'{answer,mode}' AS mode
 FROM finance.analyzer_task_request q CROSS JOIN time_range w
 WHERE q.request->>'version'='cashneuro-next-store/1'
 AND q.created_at>=w.through-make_interval(days=>w.days) AND q.created_at<=statement_timestamp()
 ORDER BY q.created_at DESC,q.id LIMIT 5001
), rows AS MATERIALIZED (
 SELECT date_trunc('hour',q.created_at) AS bucket,
  CASE WHEN q.release ~ '^[0-9a-f]{64}$' THEN q.release END AS release,
  CASE WHEN q.state='pending' THEN 'pending'
       WHEN q.state='cancelled' THEN 'cancelled'
       WHEN recognition.recorded_view THEN 'recorded_view'
       WHEN recognition.exact_result THEN 'completed'
       WHEN protocol.recognition THEN 'unknown'
       WHEN q.result IN ('completed','waiting','explanation','unsupported','unrelated','ambiguous','discarded','failed') THEN q.result
       ELSE 'unknown' END AS status,
  CASE WHEN recognition.exact_result AND q.mode='deterministic'
         AND q.terminal->'understandingCalls'='0'::jsonb AND a.receipt->'calls'='[]'::jsonb AND costs.slots=0
         AND origins.proved_local THEN 'server'
       WHEN protocol.recognition THEN NULL
       WHEN a.receipt#>>'{result,timings,route}' IN ('server','primary','strong_direct','strong_escalated') THEN a.receipt#>>'{result,timings,route}'
       WHEN a.receipt#>>'{route,reason}'='complex_scope' THEN 'strong_direct'
       WHEN a.receipt#>>'{route,reason}' IN ('invalid_interpretation','confirmed_truncation','semantic_contradiction','invalid_review') THEN 'strong_escalated'
       WHEN costs.slots>0 THEN 'primary' END AS route,
  CASE WHEN NOT protocol.recognition AND a.receipt#>>'{result,timings,firstFailure}' IN
    ('invalid_wire','missing_evidence','confirmed_truncation','semantic_contradiction','review_invalid','review_reject')
   THEN a.receipt#>>'{result,timings,firstFailure}'
   WHEN NOT protocol.recognition AND a.receipt#>>'{route,reason}' IN ('invalid_interpretation','confirmed_truncation','semantic_contradiction','invalid_review') THEN a.receipt#>>'{route,reason}'
   WHEN costs.unknown>0 THEN 'delivery_unknown'
   WHEN jsonb_path_exists(a.receipt,'$.calls[*] ? (@.state == "failed")') THEN 'provider_failure'
   END AS cause,
  CASE WHEN q.code IN ('MEANING_UNCLEAR','FINANCE_ONLY','PROVIDER_REPLY_INVALID','INTENT_PROTOTYPE_INVALID',
    'TASK_EVIDENCE_MISSING','TASK_COMPARISON_SCOPE_MISMATCH','SEMANTIC_REVIEW_FAILED','SEMANTIC_REVIEW_REJECTED',
    'ASSISTANT_MODEL_UNAVAILABLE','ASSISTANT_MODEL_ERROR','ASSISTANT_TURN_DEADLINE','ASSISTANT_DELIVERY_UNKNOWN',
    'ASSISTANT_RECONCILIATION_REQUIRED','ASSISTANT_COST_RESERVED','AI_USER_COST_EXHAUSTED','AI_PROJECT_COST_EXHAUSTED','ASSISTANT_DISPATCH_BUSY','AI_COST_RECONCILIATION_REQUIRED',
    'AI_STATE_CHANGED','AI_CONTEXT_CHANGED','AI_REQUEST_CHANGED','AI_REQUEST_CANCELLED','AI_QUOTA_PERIOD_CHANGED',
    'ASSISTANT_PROVIDER_CHANGED','ASSISTANT_MODEL_CHANGED','ASSISTANT_RESPONSE_INVALID','ASSISTANT_JOURNAL_INVALID',
    'ASSISTANT_CALL_LIMIT','TASK_RESULT_STALE','TASK_COMPOSITION_CONTEXT_CHANGED') THEN q.code
    WHEN q.code IS NOT NULL THEN 'OTHER' END AS code,
  CASE WHEN NOT protocol.recognition AND a.receipt#>>'{result,timings,serverWallBeforeCommitMs}' ~ '^[0-9]{1,8}$'
   THEN (a.receipt#>>'{result,timings,serverWallBeforeCommitMs}')::int END AS server_ms,
  costs.calls,costs.unknown,costs.paid,costs.held,costs.models,costs.dispatching
 FROM (SELECT * FROM requests LIMIT 5000) q
 LEFT JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id)
 CROSS JOIN LATERAL (
  SELECT count(*)::int AS slots,
   count(*) FILTER(WHERE c.state='reserved' AND c.dispatch_until>statement_timestamp())::int AS dispatching,
   count(*) FILTER(WHERE c.reported_input_tokens IS NOT NULL)::int AS calls,
   count(*) FILTER(WHERE c.state='unknown' OR c.state='reserved' AND (c.dispatch_until IS NULL OR c.dispatch_until<=statement_timestamp()))::int AS unknown,
   coalesce(sum(c.settled_atoms),0) AS paid,
   coalesce(sum(c.reserved_atoms) FILTER(WHERE c.state IN ('reserved','unknown')),0) AS held,
   coalesce(jsonb_agg(DISTINCT CASE WHEN c.quoted_model_version IN ('openai/gpt-oss-120b','deepseek-ai/DeepSeek-V4-Pro')
     THEN c.quoted_model_version ELSE 'other' END) FILTER(WHERE c.state IN ('settled','unknown','reserved') OR c.reported_input_tokens IS NOT NULL),'[]'::jsonb) AS models
  FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id)=(q.user_id,q.id)
    AND c.step IN ('assistant_0','assistant_1','assistant_2')
 ) costs
 -- Missing/mixed protocol on a view-like row must never reopen the legacy
 -- path: the legacy result, route and timing are not evidence of this view.
 CROSS JOIN LATERAL (
  SELECT coalesce(jsonb_path_exists(a.receipt,'$.result.staged.outcomes[*] ? (@.status == "view_ready" || @.output.version like_regex "^cashneuro-recognition-saved-view(/|$)")'),false) AS view_like
 ) marker
 CROSS JOIN LATERAL (
  SELECT (q.recognition_publication OR q.cash_placeholder OR marker.view_like) AS recognition
 ) protocol
 -- The joined rows are server-owned and are written in one C10 commit. Here
 -- the bindings identify their settled result; this is not HMAC verification
 -- or permission to expose the publication itself. No digest is exported.
 CROSS JOIN LATERAL (
  SELECT CASE WHEN q.state='completed' AND q.result='planless'
      AND q.recognition_version='cashneuro-recognition-checkpoint/1' AND q.recognition_protocol='cashneuro-semantic-http/2'
      AND q.bound_request AND a.workflow='cashneuro-next-store/1' AND costs.slots=0
      AND q.cash_expected->>'cashInspectionView' IN ('cash_shortage_days','cash_minimum_opening')
    THEN control.analyzer_cash_view_recorded(q.id,q.generation,q.cash_expected,q.cash_input,q.cash_reply,a.receipt)
      AND NOT EXISTS (SELECT FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id)=(q.user_id,q.id))
      AND NOT EXISTS (SELECT FROM commerce.analyzer_request c WHERE (c.user_id,c.request_id)=(q.user_id,q.id))
      AND NOT EXISTS (SELECT FROM commerce.analyzer_usage c WHERE (c.user_id,c.request_id)=(q.user_id,q.id))
    ELSE false END AS recorded_view,
    coalesce(q.state='completed' AND q.result='ok' AND NOT (q.cash_marked OR q.cash_placeholder OR marker.view_like)
    AND q.recognition_version='cashneuro-recognition-checkpoint/1' AND q.recognition_protocol='cashneuro-semantic-http/2'
    AND q.reply_id=q.id::text AND q.terminal->>'version'=q.recognition_version
    AND q.terminal->'historical'='false'::jsonb AND q.terminal->'replayed'='false'::jsonb
    AND q.terminal->>'planDigest' ~ '^[0-9a-f]{64}$'
    AND a.receipt#>>'{result,reply,id}'=q.reply_id AND a.receipt#>'{result,reply,result}'=q.terminal
    AND a.receipt#>>'{result,staged,planDigest}'=q.terminal->>'planDigest'
    AND a.receipt#>>'{result,staged,execution,status}'='ok'
    AND jsonb_typeof(a.receipt#>'{result,staged,execution,outputs}')='array'
    AND a.receipt#>'{result,staged,execution,outputs}'<>'[]'::jsonb
    AND a.receipt#>>'{conversation,publication,version}'='cashneuro-recognition-publication/1'
    AND a.receipt#>>'{conversation,publication,requestId}'=q.reply_id
    AND a.receipt#>>'{conversation,publication,requestFingerprint}'=a.receipt->>'fingerprint'
    AND a.receipt#>>'{conversation,publication,requestFingerprint}' ~ '^[0-9a-f]{64}$'
    AND a.receipt#>>'{conversation,publication,resultDigest}' ~ '^[0-9a-f]{64}$'
    AND a.receipt#>>'{conversation,publication,planDigest}'=q.terminal->>'planDigest'
    AND a.receipt#>>'{conversation,checkpoint,version}'=q.recognition_version
    AND a.receipt#>>'{conversation,checkpoint,head}'=q.reply_id
    AND a.receipt#>>'{conversation,checkpoint,mac}'=a.receipt#>>'{conversation,publication,mac}'
    AND a.receipt#>>'{conversation,publication,mac}' ~ '^[0-9a-f]{64}$',false) AS exact_result,
    CASE WHEN jsonb_typeof(a.receipt#>'{result,staged,outcomes}')='array'
      THEN a.receipt#>'{result,staged,outcomes}' ELSE '[]'::jsonb END AS outcomes
 ) recognition
 -- An OK answer or zero billed calls alone says nothing about dispatch.
 -- Label only exact, fully independently proved local branches; don't guess
 -- a new publication's model/error/partial routes from legacy cost data.
 CROSS JOIN LATERAL (
  SELECT CASE WHEN recognition.exact_result AND costs.slots=0 AND a.receipt->'calls'='[]'::jsonb THEN
    jsonb_array_length(recognition.outcomes)>0
    AND NOT EXISTS (SELECT FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id)=(q.user_id,q.id))
    AND NOT EXISTS (SELECT FROM commerce.analyzer_request c WHERE (c.user_id,c.request_id)=(q.user_id,q.id))
    AND NOT EXISTS (
      SELECT FROM jsonb_array_elements(recognition.outcomes) AS branch(value)
      CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(branch.value->'nodes')='array'
        THEN branch.value->'nodes' ELSE '[]'::jsonb END AS nodes) shape
      WHERE branch.value->>'status' IS DISTINCT FROM 'semantic_ready' OR jsonb_array_length(shape.nodes)=0
        OR EXISTS(SELECT FROM jsonb_array_elements(shape.nodes) AS node(value) WHERE node.value->>'proof' IS DISTINCT FROM 'true')
    ) ELSE false END AS proved_local
 ) origins
), visible AS (
 SELECT * FROM rows WHERE NOT coalesce(p_errors,false) OR status IN ('failed','discarded','unsupported','unknown') OR unknown>0 OR cause IS NOT NULL
), summary AS (
 SELECT count(*)::int AS requests,count(*) FILTER(WHERE status IN ('failed','discarded','unknown') OR unknown>0)::int AS errors,
  count(*) FILTER(WHERE status IN ('completed','explanation'))::int AS completed,
  count(*) FILTER(WHERE status IN ('ambiguous','waiting','unsupported'))::int AS limited,
  count(*) FILTER(WHERE status='pending')::int AS pending,coalesce(sum(dispatching),0)::int AS dispatching,
  count(*) FILTER(WHERE status='cancelled')::int AS cancelled,
  count(*) FILTER(WHERE status='unrelated')::int AS unrelated,
  count(*) FILTER(WHERE status IN ('completed','explanation') AND cause IS NOT NULL)::int AS recovered,
  coalesce(sum(calls),0)::int AS calls,coalesce(sum(unknown),0)::int AS unknown,
  coalesce(sum(paid),0)::text AS paid_atoms, coalesce(sum(held),0)::text AS held_atoms,
  count(server_ms)::int AS timing_samples,round(avg(server_ms))::int AS avg_server_ms,
  percentile_disc(0.5) WITHIN GROUP (ORDER BY server_ms) AS p50_server_ms,
  percentile_disc(0.95) WITHIN GROUP (ORDER BY server_ms) AS p95_server_ms
 FROM rows
-- This is the same all-requests denominator as 0071: NULL routes (including
-- recorded views) are "unknown" here; the view status is not route evidence.
), route_counts AS (
 SELECT coalesce(jsonb_object_agg(route,n),'{}'::jsonb) AS counts
 FROM (SELECT coalesce(route,'unknown') AS route,count(*)::int AS n FROM rows GROUP BY 1) r
), monetary_rows AS MATERIALIZED (
 SELECT c.created_at,c.state,c.dispatch_until,c.settled_atoms,c.reserved_atoms,c.reported_input_tokens,
  NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request q WHERE (q.user_id,q.id)=(c.user_id,c.request_id)) AS detached,
  c.created_at>=w.through-make_interval(days=>w.days) AND c.created_at<=w.through AS in_period,
  c.state='unknown' OR c.state='reserved' AND (c.dispatch_until IS NULL OR c.dispatch_until<=w.through) AS unsafe,
  c.state='reserved' AND c.dispatch_until>w.through AS active
 FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step)
 CROSS JOIN time_range w
 WHERE r.provider='cashneuro-analyzer-next/1' AND c.step IN ('assistant_0','assistant_1','assistant_2')
 AND (c.created_at>=w.through-make_interval(days=>w.days) AND c.created_at<=w.through OR c.state IN ('reserved','unknown'))
), monetary AS (
 SELECT count(*) FILTER(WHERE in_period AND reported_input_tokens IS NOT NULL)::int AS calls,
  coalesce(sum(settled_atoms) FILTER(WHERE in_period),0)::text AS paid_atoms,
  coalesce(sum(reserved_atoms) FILTER(WHERE in_period AND state IN ('reserved','unknown')),0)::text AS held_atoms,
  count(*) FILTER(WHERE in_period AND detached AND reported_input_tokens IS NOT NULL)::int AS detached_calls,
  coalesce(sum(settled_atoms) FILTER(WHERE in_period AND detached),0)::text AS detached_paid_atoms,
  coalesce(sum(reserved_atoms) FILTER(WHERE in_period AND detached AND state IN ('reserved','unknown')),0)::text AS detached_held_atoms,
  count(*) FILTER(WHERE unsafe)::int AS outstanding_unknown,
  count(*) FILTER(WHERE active)::int AS outstanding_active,
  coalesce(sum(reserved_atoms) FILTER(WHERE state IN ('reserved','unknown')),0)::text AS outstanding_held_atoms
 FROM monetary_rows
)
SELECT jsonb_build_object('version','cashneuro-analyzer-diagnostics/1','generatedAt',statement_timestamp(),
 'from',w.through-make_interval(days=>w.days),'through',statement_timestamp(),'errorsOnly',p_errors,
 'sampleLimited',(SELECT count(*)>5000 FROM requests),'summary',to_jsonb(summary),'routeCounts',route_counts.counts,'monetary',to_jsonb(monetary),
 'omitted',greatest((SELECT count(*) FROM visible)-250,0),
 'records',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM
   (SELECT bucket,release,status,route,cause,code,server_ms,calls,unknown,paid::text AS paid_atoms,held::text AS held_atoms,models,dispatching
    FROM visible ORDER BY bucket DESC,status,route LIMIT 250) r))
FROM time_range w CROSS JOIN summary CROSS JOIN route_counts CROSS JOIN monetary
$$;
REVOKE ALL ON FUNCTION control.analyzer_diagnostics(integer,boolean) FROM PUBLIC,finance_api,mail_finance,mail_control;
GRANT EXECUTE ON FUNCTION control.analyzer_diagnostics(integer,boolean) TO control_api;
