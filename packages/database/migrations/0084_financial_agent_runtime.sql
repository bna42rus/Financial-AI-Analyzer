-- Additive, opt-in. No rows, history, grants, defaults or budgets are replaced.
-- PostgreSQL gives the original unnamed check a deployment-dependent name.
DO $$DECLARE x text; n int; BEGIN
 SELECT min(conname::text), count(*) INTO x,n FROM pg_constraint
 WHERE conrelid='finance.assistant_run'::regclass AND contype='c'
 AND pg_get_constraintdef(oid) LIKE '%jsonb_array_length%';
 IF n<>1 THEN RAISE EXCEPTION 'UNEXPECTED_ASSISTANT_RUN_CONSTRAINT'; END IF;
 EXECUTE format('ALTER TABLE finance.assistant_run DROP CONSTRAINT %I',x);
END$$;
ALTER TABLE finance.assistant_run ADD CONSTRAINT assistant_versioned_calls_v1 CHECK (
 CASE WHEN workflow='cashneuro-agent/1' THEN
  COALESCE(receipt->'agent'->>'version'='cashneuro-agent/1'
   AND jsonb_typeof(receipt->'agent'->'maxModelCalls')='number'
   AND receipt->'agent'->>'maxModelCalls' ~ '^[1-8]$'
   AND jsonb_typeof(receipt->'calls')='array'
   AND jsonb_array_length(receipt->'calls') <= (receipt->'agent'->>'maxModelCalls')::integer
   AND NOT (receipt ? 'route'),false)
 ELSE (NOT (receipt ? 'agent') AND jsonb_typeof(receipt->'calls')='array' AND jsonb_array_length(receipt->'calls')<=3) END
);
ALTER TABLE commerce.analyzer_request DROP CONSTRAINT analyzer_request_step_check;
ALTER TABLE commerce.analyzer_request ADD CONSTRAINT analyzer_request_step_check CHECK (
 (step IN ('gate','plan','assistant_0','assistant_1','assistant_2','classification') AND provider<>'cashneuro-agent/1')
 OR (step ~ '^agent_[0-7]$' AND provider='cashneuro-agent/1')
);
-- Keep all old immutable identity and completed-result checks. For the new
-- protocol a settled slot is immutable even while later slots are running.
CREATE FUNCTION finance.financial_agent_receipt_transition() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE n integer; old_n integer; i integer; prev jsonb; curr jsonb; old_tools jsonb; new_tools jsonb; changes integer:=0;
BEGIN
 IF NEW.workflow<>'cashneuro-agent/1' THEN RETURN NEW; END IF;
 n:=jsonb_array_length(NEW.receipt->'calls');
 IF TG_OP='INSERT' THEN
  IF n IS DISTINCT FROM 0 OR NEW.receipt ? 'result' OR COALESCE(NEW.receipt->'toolSteps','[]')<>'[]'::jsonb THEN RAISE EXCEPTION 'AGENT_START_INVALID'; END IF;
  RETURN NEW;
 END IF;
 old_n:=jsonb_array_length(OLD.receipt->'calls');
 IF NEW.receipt->'agent' IS DISTINCT FROM OLD.receipt->'agent' OR n<old_n OR n>old_n+1 THEN RAISE EXCEPTION 'AGENT_CHAIN_INVALID'; END IF;
 FOR i IN 0..n-1 LOOP
  curr:=NEW.receipt->'calls'->i;prev:=OLD.receipt->'calls'->i;
  IF curr->>'phase' IS DISTINCT FROM 'agent_action' OR COALESCE(curr->>'fingerprint','') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'AGENT_SLOT_INVALID'; END IF;
  IF i>=old_n THEN
   IF curr->>'state' IS DISTINCT FROM 'sent' OR curr ?| array['value','usage'] OR (i>0 AND OLD.receipt->'calls'->(i-1)->>'state' IS DISTINCT FROM 'received') THEN RAISE EXCEPTION 'AGENT_SLOT_NOT_READY'; END IF;
  ELSIF curr IS DISTINCT FROM prev THEN
   IF i<>old_n-1 OR n<>old_n OR prev->>'state' IS DISTINCT FROM 'sent' OR curr->>'fingerprint' IS DISTINCT FROM prev->>'fingerprint' OR COALESCE(curr->>'state','') NOT IN ('received','failed','unknown') THEN RAISE EXCEPTION 'AGENT_SLOT_IMMUTABLE'; END IF;
  END IF;
 END LOOP;
 old_tools:=coalesce(OLD.receipt->'toolSteps','[]');new_tools:=coalesce(NEW.receipt->'toolSteps','[]');
 IF jsonb_typeof(new_tools)<>'array' OR jsonb_array_length(new_tools)>40 OR
  jsonb_array_length(new_tools)<jsonb_array_length(old_tools) OR jsonb_array_length(new_tools)>jsonb_array_length(old_tools)+1 THEN RAISE EXCEPTION 'AGENT_TOOL_CHAIN_INVALID'; END IF;
 FOR i IN 0..jsonb_array_length(new_tools)-1 LOOP
  curr:=new_tools->i;prev:=old_tools->i;
  IF curr IS DISTINCT FROM prev THEN
   changes:=changes+1;
   IF coalesce(curr->>'key','') !~ '^s[0-7]/c[1-9][0-9]{0,3}$' OR coalesce(curr->>'fingerprint','') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'AGENT_TOOL_CHAIN_INVALID'; END IF;
   IF prev IS NULL AND (curr->>'state' IS DISTINCT FROM 'started' OR curr ? 'payload') OR
    prev IS NOT NULL AND ((prev-'state'-'payload') IS DISTINCT FROM (curr-'state'-'payload') OR prev->>'state' IS DISTINCT FROM 'started' OR coalesce(curr->>'state','') NOT IN ('done','failed') OR NOT(curr ? 'payload')) THEN RAISE EXCEPTION 'AGENT_TOOL_CHAIN_INVALID'; END IF;
  END IF;
 END LOOP;
 IF changes>1 OR changes>0 AND OLD.receipt->'calls' IS DISTINCT FROM NEW.receipt->'calls' THEN RAISE EXCEPTION 'AGENT_TOOL_CHAIN_INVALID'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER financial_agent_receipt_transition BEFORE INSERT OR UPDATE ON finance.assistant_run FOR EACH ROW EXECUTE FUNCTION finance.financial_agent_receipt_transition();
REVOKE ALL ON FUNCTION finance.financial_agent_receipt_transition() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
-- Bind every billable agent step to exactly one existing authorized request,
-- not merely a syntactically plausible agent_N string. Trigger uses caller RLS.
CREATE FUNCTION commerce.financial_agent_step_owner() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE i integer; journal jsonb;
BEGIN
 IF NEW.provider<>'cashneuro-agent/1' THEN RETURN NEW; END IF;
 IF NEW.step !~ '^agent_[0-7]$' THEN RAISE EXCEPTION 'AGENT_SLOT_INVALID'; END IF;
 i:=right(NEW.step,1)::integer;
 SELECT a.receipt INTO journal FROM finance.assistant_run a JOIN finance.analyzer_task_request t ON (t.user_id,t.id)=(a.user_id,a.request_id)
 WHERE a.user_id=NEW.user_id AND a.request_id=NEW.request_id AND a.workflow='cashneuro-agent/1' AND a.receipt->>'fingerprint'=NEW.fingerprint
 AND t.state='pending' AND t.execution_token IS NOT NULL AND t.execution_until>clock_timestamp() FOR UPDATE OF a;
 IF journal IS NULL OR jsonb_array_length(journal->'calls')<>i OR journal ? 'result' OR i >= (journal->'agent'->>'maxModelCalls')::integer
 OR (i>0 AND journal->'calls'->(i-1)->>'state' IS DISTINCT FROM 'received') THEN RAISE EXCEPTION 'AGENT_SLOT_NOT_READY'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER financial_agent_step_owner BEFORE INSERT ON commerce.analyzer_request FOR EACH ROW EXECUTE FUNCTION commerce.financial_agent_step_owner();
REVOKE ALL ON FUNCTION commerce.financial_agent_step_owner() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;

-- Private lineage is written in the SAME snapshot as each agent read, even
-- before a visible message exists. Source erasure must also cover interrupted
-- paid turns. Keep commercial receipts independent from deleted private data.
CREATE TABLE finance.agent_source_ref (
 user_id text NOT NULL,request_id uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('transaction','statement','obligation','budget','message')),source_id uuid NOT NULL,
 PRIMARY KEY(user_id,request_id,kind,source_id),
 FOREIGN KEY(user_id,request_id) REFERENCES finance.assistant_run(user_id,request_id) ON DELETE CASCADE
);
CREATE INDEX agent_source_ref_owner_source ON finance.agent_source_ref(user_id,kind,source_id);
ALTER TABLE finance.agent_source_ref ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.agent_source_ref FORCE ROW LEVEL SECURITY;
CREATE POLICY agent_source_owner ON finance.agent_source_ref TO finance_api USING(user_id=current_setting('app.user_id',true))
 WITH CHECK(user_id=current_setting('app.user_id',true) AND EXISTS(SELECT 1 FROM finance.assistant_run r WHERE
 (r.user_id,r.request_id)=(agent_source_ref.user_id,agent_source_ref.request_id) AND r.workflow='cashneuro-agent/1'));
GRANT SELECT,INSERT ON finance.agent_source_ref TO finance_api;
REVOKE ALL ON finance.agent_source_ref FROM PUBLIC,control_api,mail_finance,mail_control;
CREATE FUNCTION finance.purge_agent_source_reference() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE source_kind text:=TG_ARGV[0]; sid uuid;
BEGIN
 IF TG_TABLE_NAME='source_observation' THEN sid:=finance.canonical_operation(OLD.user_id,OLD.transaction_id); ELSE sid:=OLD.id; END IF;
 IF NOT EXISTS(SELECT 1 FROM finance.agent_source_ref d WHERE (d.user_id,d.kind,d.source_id)=(OLD.user_id,source_kind,sid)) THEN RETURN OLD; END IF;
 -- Match the existing statement-source policy: erase only the affected chat
 -- with its derived history/checkpoints, not every chat of this user.
 DELETE FROM finance.analyzer_chat c WHERE c.user_id=OLD.user_id AND EXISTS(
 SELECT 1 FROM finance.agent_source_ref d JOIN finance.analyzer_task_request t ON (t.user_id,t.id)=(d.user_id,d.request_id)
 WHERE (d.user_id,d.kind,d.source_id)=(OLD.user_id,source_kind,sid) AND (t.user_id,t.chat_id)=(c.user_id,c.id));
 RETURN OLD;
END $$;
CREATE TRIGGER erase_agent_transaction BEFORE DELETE ON finance.transaction FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('transaction');
CREATE TRIGGER erase_agent_observation BEFORE DELETE ON finance.source_observation FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('transaction');
CREATE TRIGGER erase_agent_file BEFORE DELETE ON finance.ingestion_file FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('statement');
CREATE TRIGGER erase_agent_obligation BEFORE DELETE ON finance.obligation FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('obligation');
CREATE TRIGGER erase_agent_history AFTER DELETE ON finance.analyzer_message FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('message');
CREATE TRIGGER erase_agent_budget BEFORE DELETE ON finance.budget FOR EACH ROW EXECUTE FUNCTION finance.purge_agent_source_reference('budget');
REVOKE ALL ON FUNCTION finance.purge_agent_source_reference() FROM PUBLIC,finance_api,mail_finance,mail_control;

-- Latest owner-scoped redacted diagnostic view, extended only for bounded agent slots.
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
    AND (c.step IN ('assistant_0','assistant_1','assistant_2') OR (a.workflow='cashneuro-agent/1' AND c.step ~ '^agent_[0-7]$'))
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
 WHERE ((r.provider='cashneuro-analyzer-next/1' AND c.step IN ('assistant_0','assistant_1','assistant_2')) OR (r.provider='cashneuro-agent/1' AND c.step ~ '^agent_[0-7]$'))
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
