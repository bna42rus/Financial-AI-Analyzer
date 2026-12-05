-- Preserve the API contract and add safe phase data for an unfinished request.
CREATE FUNCTION control.analyzer_diagnostic_dispatch_version() RETURNS integer
 LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$SELECT 2$$;
REVOKE ALL ON FUNCTION control.analyzer_diagnostic_dispatch_version() FROM PUBLIC,finance_api,mail_finance,mail_control;

CREATE OR REPLACE FUNCTION control.analyzer_diagnostics(p_days integer,p_errors boolean) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
WITH time_range AS (
 SELECT statement_timestamp() AS through,
        greatest(1,least(30,coalesce(p_days,7))) AS days
), requests AS MATERIALIZED (
 SELECT q.user_id,q.id,q.created_at,q.state,q.request#>>'{binding,sourceSha256}' AS release,
        q.reply#>>'{result,status}' AS result,q.reply#>>'{result,code}' AS code
 FROM finance.analyzer_task_request q CROSS JOIN time_range w
 WHERE q.request->>'version'='cashneuro-next-store/1'
 AND q.created_at>=w.through-make_interval(days=>w.days) AND q.created_at<=statement_timestamp()
 ORDER BY q.created_at DESC,q.id LIMIT 5001
), rows AS MATERIALIZED (
 SELECT date_trunc('hour',q.created_at) AS bucket,
  CASE WHEN q.release ~ '^[0-9a-f]{64}$' THEN q.release END AS release,
  CASE WHEN q.state='pending' THEN 'pending'
       WHEN q.state='cancelled' THEN 'cancelled'
       WHEN q.result IN ('completed','waiting','explanation','unsupported','unrelated','ambiguous','discarded','failed') THEN q.result
       ELSE 'unknown' END AS status,
  CASE WHEN a.receipt#>>'{result,timings,route}' IN ('server','primary','strong_direct','strong_escalated') THEN a.receipt#>>'{result,timings,route}'
       WHEN a.receipt#>>'{route,reason}'='complex_scope' THEN 'strong_direct'
       WHEN a.receipt#>>'{route,reason}' IN ('invalid_interpretation','confirmed_truncation','semantic_contradiction') THEN 'strong_escalated'
       WHEN costs.slots>0 THEN 'primary' END AS route,
  CASE WHEN a.receipt#>>'{result,timings,firstFailure}' IN
    ('invalid_wire','missing_evidence','confirmed_truncation','semantic_contradiction','review_invalid','review_reject')
   THEN a.receipt#>>'{result,timings,firstFailure}'
   WHEN a.receipt#>>'{route,reason}' IN ('invalid_interpretation','confirmed_truncation','semantic_contradiction') THEN a.receipt#>>'{route,reason}'
   WHEN costs.unknown>0 THEN 'delivery_unknown'
   WHEN jsonb_path_exists(a.receipt,'$.calls[*] ? (@.state == "failed")') THEN 'provider_failure'
   END AS cause,
  CASE WHEN q.code IN ('MEANING_UNCLEAR','FINANCE_ONLY','PROVIDER_REPLY_INVALID','INTENT_PROTOTYPE_INVALID',
    'TASK_EVIDENCE_MISSING','TASK_COMPARISON_SCOPE_MISMATCH','SEMANTIC_REVIEW_FAILED','SEMANTIC_REVIEW_REJECTED',
    'ASSISTANT_MODEL_UNAVAILABLE','ASSISTANT_MODEL_ERROR','ASSISTANT_TURN_DEADLINE','ASSISTANT_DELIVERY_UNKNOWN',
    'ASSISTANT_RECONCILIATION_REQUIRED','ASSISTANT_COST_RESERVED','AI_USER_COST_EXHAUSTED','AI_PROJECT_COST_EXHAUSTED','ASSISTANT_DISPATCH_BUSY','AI_COST_RECONCILIATION_REQUIRED') THEN q.code
    WHEN q.code IS NOT NULL THEN 'OTHER' END AS code,
  CASE WHEN a.receipt#>>'{result,timings,serverWallBeforeCommitMs}' ~ '^[0-9]{1,8}$'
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
), visible AS (
 SELECT * FROM rows WHERE NOT coalesce(p_errors,false) OR status IN ('failed','discarded','unsupported','unknown') OR unknown>0 OR cause IS NOT NULL
), summary AS (
 SELECT count(*)::int AS requests,count(*) FILTER(WHERE status='failed' OR unknown>0)::int AS errors,
  count(*) FILTER(WHERE status IN ('completed','explanation'))::int AS completed,
  count(*) FILTER(WHERE status IN ('ambiguous','waiting','unsupported'))::int AS limited,
  count(*) FILTER(WHERE status='pending')::int AS pending,coalesce(sum(dispatching),0)::int AS dispatching,
  coalesce(sum(calls),0)::int AS calls,coalesce(sum(unknown),0)::int AS unknown,
  coalesce(sum(paid),0)::text AS paid_atoms, coalesce(sum(held),0)::text AS held_atoms,
  count(server_ms)::int AS timing_samples,round(avg(server_ms))::int AS avg_server_ms
 FROM rows
)
SELECT jsonb_build_object('version','cashneuro-analyzer-diagnostics/1','generatedAt',statement_timestamp(),
 'from',w.through-make_interval(days=>w.days),'through',statement_timestamp(),'errorsOnly',p_errors,
 'sampleLimited',(SELECT count(*)>5000 FROM requests),'summary',to_jsonb(summary),
 'omitted',greatest((SELECT count(*) FROM visible)-250,0),
 'records',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]'::jsonb) FROM
   (SELECT bucket,release,status,route,cause,code,server_ms,calls,unknown,paid::text AS paid_atoms,held::text AS held_atoms,models,dispatching
    FROM visible ORDER BY bucket DESC,status,route LIMIT 250) r))
FROM time_range w CROSS JOIN summary
$$;
