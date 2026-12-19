-- Data-free C10 lineage. This does not enable a read/write route, authenticate
-- the C10 signature, recover an older view, or authorize a backup restore.
-- Include the exact source revision at the FK boundary. If the selective
-- retirement trigger cannot see a dependent row, RESTRICT fails the source
-- mutation instead of silently detaching the only erasure witness.
ALTER TABLE finance.obligation ADD CONSTRAINT obligation_lineage_revision UNIQUE(user_id,id,revision);
CREATE TABLE finance.analyzer_obligation_dependency (
 user_id text NOT NULL,message_id uuid NOT NULL,generation uuid NOT NULL,
 obligation_id uuid NOT NULL,obligation_revision bigint NOT NULL CHECK(obligation_revision>=0),
 role text NOT NULL CHECK(role IN ('display','selector_witness')),
 PRIMARY KEY(user_id,message_id,obligation_id),
 FOREIGN KEY(user_id,message_id) REFERENCES finance.analyzer_message(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,obligation_id,obligation_revision) REFERENCES finance.obligation(user_id,id,revision)
  ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX analyzer_obligation_dependency_source ON finance.analyzer_obligation_dependency(user_id,obligation_id,message_id);
ALTER TABLE finance.analyzer_obligation_dependency ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.analyzer_obligation_dependency FORCE ROW LEVEL SECURITY;
CREATE POLICY own_planned_obligation_edges_read ON finance.analyzer_obligation_dependency FOR SELECT TO finance_api
 USING(user_id=current_setting('app.user_id',true));
CREATE POLICY own_planned_obligation_edges_insert ON finance.analyzer_obligation_dependency FOR INSERT TO finance_api
 WITH CHECK(user_id=current_setting('app.user_id',true));
GRANT SELECT,INSERT ON finance.analyzer_obligation_dependency TO finance_api;
REVOKE ALL ON finance.analyzer_obligation_dependency FROM PUBLIC,control_api,mail_finance,mail_control;

-- Only an existing live pending planned-view request with the exact redacted
-- message and live book may attach an edge. Existing C10 holds the workload
-- locks; lock the request and actual source row again for this FK boundary.
CREATE FUNCTION finance.guard_analyzer_planned_obligation_dependency() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_RELID<>'finance.analyzer_obligation_dependency'::regclass OR TG_OP<>'INSERT' OR TG_WHEN<>'BEFORE' OR TG_LEVEL<>'ROW' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_DEPENDENCY_TRIGGER' USING ERRCODE='23514';
 END IF;
 PERFORM 1
 FROM finance.analyzer_message m
 JOIN finance.analyzer_task_request t ON (t.user_id,t.id)=(m.user_id,m.id) AND t.chat_id=m.chat_id
 JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(m.user_id,m.chat_id,t.chat_epoch)
 JOIN finance.workspace w ON w.user_id=t.user_id AND w.generation=t.generation
 JOIN finance.analyzer_globals g ON g.user_id=t.user_id AND g.generation=t.generation
 JOIN identity.security_state s ON s.user_id=t.user_id
 JOIN finance.assistant_profile p ON p.user_id=t.user_id
 JOIN finance.obligation o ON o.user_id=m.user_id AND o.id=NEW.obligation_id
 WHERE (m.user_id,m.id,t.generation,o.revision)=(NEW.user_id,NEW.message_id,NEW.generation,NEW.obligation_revision)
   AND t.state='pending' AND t.execution_token IS NOT NULL AND t.execution_until>clock_timestamp()
   AND t.request->>'version'='cashneuro-next-store/1'
   AND t.request#>>'{recognition,publication}'='cashneuro-recognition-checkpoint/1'
   AND t.request#>>'{body,id}'=m.id::text AND t.request#>>'{body,chatId}'=m.chat_id::text
   AND t.request#>>'{body,chatEpoch}'=t.chat_epoch::text AND t.request#>>'{body,generation}'=t.generation::text
   AND t.request#>>'{body,text}'=m.question AND t.request->'body'=m.request
   AND t.expected->>'plannedObligationView'='planned_obligation_list' AND t.expected->'recognitionScopeVersion'='1'::jsonb
   AND NOT (t.expected ?| ARRAY['cashInspectionView','clarificationProtocol','clarificationTargetDigest'])
   AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'accessRevision'=s.epoch::text AND s.status='active'
   AND t.expected->>'erasureRevision'=c.erasure_revision::text AND t.expected->>'timezone'=p.timezone
   AND t.expected->>'globalRevision'=g.revision::text AND NOT g.invalidated AND t.input->'global'=g.snapshot AND g.snapshot->'filter'='{}'::jsonb
   AND m.action_id IS NULL AND m.context IS NULL AND jsonb_typeof(t.input->'now')='string'
   AND m.answer=jsonb_build_object('registryVersion','analyzer/5','mode','deterministic',
     'text','Просмотр сохранённых условий обязательств.','generation',NEW.generation,
     'revision',w.revision::text,'computedAt',t.input->'now')
 FOR UPDATE OF t FOR SHARE OF o;
 IF NOT FOUND OR (SELECT count(*) FROM (SELECT 1 FROM finance.analyzer_obligation_dependency d
     WHERE (d.user_id,d.message_id)=(NEW.user_id,NEW.message_id) LIMIT 120) bounded)>=120 THEN
  RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_DEPENDENCY' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.guard_analyzer_planned_obligation_dependency() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER guard_planned_obligation_dependency BEFORE INSERT ON finance.analyzer_obligation_dependency
 FOR EACH ROW EXECUTE FUNCTION finance.guard_analyzer_planned_obligation_dependency();

-- The stored descriptor, not a financial result, is installed later in the
-- same transaction. This closes commits that strand an edge on a draft or
-- attach it to a legacy answer. Application C10 still binds the canonical
-- edge set and authenticates the receipt; this SQL does only shaped linkage.
CREATE FUNCTION finance.assert_analyzer_planned_obligation_publication() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_RELID<>'finance.analyzer_obligation_dependency'::regclass OR TG_OP<>'INSERT' OR TG_WHEN<>'AFTER' OR TG_LEVEL<>'ROW' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_PUBLICATION_TRIGGER' USING ERRCODE='23514';
 END IF;
 -- A legitimately erased message/edge in this same transaction is not a
 -- publication and need not outlive its source merely to satisfy the check.
 IF NOT EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency d
   WHERE (d.user_id,d.message_id,d.obligation_id)=(NEW.user_id,NEW.message_id,NEW.obligation_id)) THEN RETURN NULL; END IF;
 IF NOT EXISTS(
  SELECT 1 FROM finance.analyzer_task_request t
  JOIN finance.analyzer_message m ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id)
  JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
  JOIN finance.workspace w ON w.user_id=t.user_id AND w.generation=t.generation
  JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(m.user_id,m.chat_id,t.chat_epoch)
  JOIN finance.obligation o ON o.user_id=t.user_id AND o.id=NEW.obligation_id
  CROSS JOIN LATERAL (SELECT a.receipt#>'{conversation,publication}' AS publication,
    a.receipt#>'{result,staged,outcomes,0,output}' AS descriptor,a.receipt#>'{result,staged}' AS staged) v
  WHERE (t.user_id,t.id,t.generation,o.revision)=(NEW.user_id,NEW.message_id,NEW.generation,NEW.obligation_revision)
    AND t.state='completed' AND t.expected->>'plannedObligationView'='planned_obligation_list'
    AND t.expected->>'dataRevision'=w.revision::text AND t.expected->>'erasureRevision'=c.erasure_revision::text
    AND a.workflow='cashneuro-next-store/1' AND a.receipt->'calls'='[]'::jsonb
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_request x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage x WHERE (x.user_id,x.request_id)=(t.user_id,t.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_dependency x WHERE (x.user_id,x.message_id)=(m.user_id,m.id))
    AND NOT EXISTS(SELECT 1 FROM finance.analyzer_statement_dependency x WHERE (x.user_id,x.message_id)=(m.user_id,m.id))
    AND m.context IS NULL AND m.action_id IS NULL AND m.request=t.request->'body' AND m.question=t.request#>>'{body,text}'
    AND m.answer=jsonb_build_object('registryVersion','analyzer/5','mode','deterministic',
      'text','Просмотр сохранённых условий обязательств.','generation',t.generation,
      'revision',w.revision::text,'computedAt',t.input->'now')
    AND t.reply=jsonb_build_object('id',t.id,'answer',m.answer,'quota',t.reply->'quota','result',t.reply->'result')
    AND jsonb_typeof(t.reply->'quota')='object'
    AND t.reply->'result'=jsonb_build_object('version','cashneuro-recognition-checkpoint/1','status','planless',
      'planDigest',NULL,'asOfRevision',w.revision::text,'historical',false,'replayed',false,'understandingCalls',0)
    AND jsonb_typeof(v.publication)='object' AND v.publication->>'version'='cashneuro-recognition-publication/1'
    AND v.publication->>'requestId'=t.id::text AND v.publication->'planDigest'='null'::jsonb
    AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['requestFingerprint','sourceDigest','basisDigest','scopeDigest','resultDigest','dependencyDigest','mac']) AS k(key)
      WHERE jsonb_typeof(v.publication->k.key) IS DISTINCT FROM 'string' OR v.publication->>k.key !~ '^[0-9a-f]{64}$')
    AND length(v.descriptor->>'recipeDigest')=64 AND v.descriptor->>'recipeDigest' ~ '^[0-9a-f]{64}$'
    AND v.descriptor=jsonb_build_object('version','cashneuro-recognition-planned-obligation-view/1',
      'frame',jsonb_build_object('requestId',t.id,'sourceDigest',v.publication->'sourceDigest','basisDigest',v.publication->'basisDigest'),
      'recipeDigest',v.descriptor->'recipeDigest')
    AND v.staged=jsonb_build_object('outcomes',jsonb_build_array(jsonb_build_object('id','request',
      'status','planned_obligation_view_ready','output',v.descriptor)),'execution',NULL,'planDigest',NULL)
    AND a.receipt=jsonb_build_object('fingerprint',v.publication->'requestFingerprint','calls','[]'::jsonb,
      'result',jsonb_build_object('reply',t.reply,'staged',v.staged),
      'conversation',jsonb_build_object('publication',v.publication,'checkpoint',jsonb_build_object(
        'version','cashneuro-recognition-checkpoint/1','head',t.id,'mac',v.publication->'mac')))
 ) THEN RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_PUBLICATION' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION finance.assert_analyzer_planned_obligation_publication() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE CONSTRAINT TRIGGER assert_planned_obligation_publication AFTER INSERT ON finance.analyzer_obligation_dependency
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance.assert_analyzer_planned_obligation_publication();

-- Do not restrict retirement to the current revision or generation: those
-- stamps prevent reads, not erasure of older stored derivatives of this
-- exact owned source. Include all role witnesses, including excluded labels.
-- No history scan, mutable grants, refund, foreign or unrelated chat purge.
CREATE FUNCTION finance.retire_analyzer_obligation_derivatives() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_RELID<>'finance.obligation'::regclass OR TG_WHEN<>'BEFORE' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_RETIREMENT_TRIGGER' USING ERRCODE='23514';
 END IF;
 IF TG_OP='TRUNCATE' AND TG_LEVEL='STATEMENT' THEN
  -- Maintenance may clean an empty lineage installation (including a
  -- workspace/identity cascade), but a tenant-scoped zero is not proof of
  -- emptiness. No app-role TRUNCATE or RLS bypass is granted here.
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user AND (r.rolsuper OR r.rolbypassrls))
    OR EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency) THEN
   RAISE EXCEPTION 'OBLIGATION_TRUNCATE_REQUIRES_SOURCE_ERASURE' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
 END IF;
 IF TG_LEVEL<>'ROW' OR TG_OP NOT IN ('UPDATE','DELETE') THEN
  RAISE EXCEPTION 'INVALID_PLANNED_OBLIGATION_RETIREMENT_TRIGGER' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM finance.analyzer_obligation_dependency d
   WHERE (d.user_id,d.obligation_id)=(OLD.user_id,OLD.id)) THEN
  -- Remember only the erased request ID in its existing chat lifetime so
  -- the old ID cannot claim a different snapshot after erasure/re-creation.
  INSERT INTO finance.analyzer_task_cancel(user_id,request_id,chat_id,chat_epoch)
   SELECT m.user_id,m.id,m.chat_id,c.epoch FROM finance.analyzer_obligation_dependency d
   JOIN finance.analyzer_message m ON (m.user_id,m.id)=(d.user_id,d.message_id)
   JOIN finance.analyzer_chat c ON (c.user_id,c.id)=(m.user_id,m.chat_id)
   WHERE (d.user_id,d.obligation_id)=(OLD.user_id,OLD.id)
   ON CONFLICT (user_id,request_id) DO NOTHING;
  -- Never drop a mixed chat or move another answer into focus. Retain the
  -- data-free deny-only protocol marker for an exactly lost active pointer;
  -- an unrelated head remains byte-identical. The marker has no usable head.
  UPDATE finance.assistant_conversation a SET conversation=jsonb_build_object('version','cashneuro-recognition-head-retired/1')
   FROM finance.analyzer_obligation_dependency d,finance.analyzer_message m
   WHERE (d.user_id,d.obligation_id)=(OLD.user_id,OLD.id) AND (m.user_id,m.id)=(d.user_id,d.message_id)
    AND (a.user_id,a.chat_id)=(m.user_id,m.chat_id)
    AND a.conversation->>'version'='cashneuro-recognition-checkpoint/1' AND a.conversation->>'head'=m.id::text;
  -- assistant_run and analyzer_task_cache cascade from this exact task. Its
  -- commercial/accounting journals and all unrelated tasks remain untouched.
  DELETE FROM finance.analyzer_task_request t USING finance.analyzer_obligation_dependency d,finance.analyzer_message m
   WHERE (d.user_id,d.obligation_id)=(OLD.user_id,OLD.id) AND (m.user_id,m.id)=(d.user_id,d.message_id)
    AND (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id);
  -- Edges cascade and 0070 advances the surviving chat's erasure revision.
  -- Existing strict readers can refuse pre-erasure receipts without changing
  -- unrelated message bytes, or reviving their old current authorization.
  DELETE FROM finance.analyzer_message m USING finance.analyzer_obligation_dependency d
   WHERE (d.user_id,d.obligation_id)=(OLD.user_id,OLD.id) AND (m.user_id,m.id)=(d.user_id,d.message_id);
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.retire_analyzer_obligation_derivatives() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER retire_analyzer_planned_obligation_before_delete BEFORE DELETE ON finance.obligation
 FOR EACH ROW EXECUTE FUNCTION finance.retire_analyzer_obligation_derivatives();
-- This trigger sorts after object_revision. An actual SQL row update changes
-- the revision even for matching data; the existing application no-op save
-- issues no UPDATE, so neither the source revision nor its view is retired.
CREATE TRIGGER retire_analyzer_planned_obligation_before_update BEFORE UPDATE ON finance.obligation
 FOR EACH ROW WHEN(ROW(OLD.revision,OLD.entry,OLD.label_key,OLD.enabled) IS DISTINCT FROM ROW(NEW.revision,NEW.entry,NEW.label_key,NEW.enabled))
 EXECUTE FUNCTION finance.retire_analyzer_obligation_derivatives();
CREATE TRIGGER retire_analyzer_planned_obligation_before_truncate BEFORE TRUNCATE ON finance.obligation
 FOR EACH STATEMENT EXECUTE FUNCTION finance.retire_analyzer_obligation_derivatives();
