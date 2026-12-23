-- A native Recognition preview is not a committed financial action. Its
-- private journal must retire when either exact source task/message is erased.
-- No FK from the whole legacy action table to analyzer_message/task: a
-- privileged TRUNCATE ... CASCADE would otherwise erase unrelated history.
-- Deployment is additive. A pre-existing incomplete marker fails validation;
-- no old preview is silently granted authority or rewritten.
ALTER TABLE finance.action ADD COLUMN recognition_preview_request_id uuid;
ALTER TABLE finance.action ADD CONSTRAINT recognition_preview_exact_marker CHECK (
 (recognition_preview_request_id IS NULL AND NOT (intent ? 'recognitionPreviewOnly')) OR
 (recognition_preview_request_id IS NOT NULL AND COALESCE(
  status='previewed' AND result IS NULL AND undo_patch IS NULL AND committed_revision IS NULL AND committed_at IS NULL AND NOT undone
  AND NOT (intent ? 'analyzer') AND jsonb_typeof(intent->'recognitionPreviewOnly')='object'
  AND ((intent->'recognitionPreviewOnly')-ARRAY['version','requestId','checkpointMac','proposalDigest','generation','dataRevision'])='{}'::jsonb
  AND intent->'recognitionPreviewOnly'->>'version'='cashneuro-recognition-structured-catalogue-proposal/1'
  AND intent->'recognitionPreviewOnly'->>'requestId'=recognition_preview_request_id::text
  AND intent->'recognitionPreviewOnly'->>'checkpointMac' ~ '^[0-9a-f]{64}$'
  AND intent->'recognitionPreviewOnly'->>'proposalDigest' ~ '^[0-9a-f]{64}$'
  AND intent->'recognitionPreviewOnly'->>'generation'=generation::text
  AND intent->'recognitionPreviewOnly'->>'dataRevision'=expected_revision::text,false))
);
CREATE UNIQUE INDEX recognition_preview_one_request ON finance.action(user_id,recognition_preview_request_id)
 WHERE recognition_preview_request_id IS NOT NULL;

-- Invoker uses the same RLS owner as the stock API; privileged maintenance
-- has only its pre-existing privileges. A marker is immutable after issue.
-- Lock both real source rows before linking, so concurrent erasure cannot
-- leave an action orphan. Signature and session checks remain in C10.
CREATE FUNCTION finance.guard_recognition_preview_link() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_RELID<>'finance.action'::regclass OR TG_WHEN<>'BEFORE' OR TG_LEVEL<>'ROW' OR TG_NARGS<>0 OR TG_OP NOT IN ('INSERT','UPDATE') THEN
  RAISE EXCEPTION 'INVALID_RECOGNITION_PREVIEW_TRIGGER' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND OLD.recognition_preview_request_id IS NOT NULL THEN
  IF NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'IMMUTABLE_RECOGNITION_PREVIEW' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.recognition_preview_request_id IS NULL THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.action_id)=(NEW.user_id,NEW.id)) OR NOT EXISTS(
  SELECT 1 FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id)
  WHERE (t.user_id,t.id)=(NEW.user_id,NEW.recognition_preview_request_id) AND t.generation=NEW.generation AND t.state='completed'
   AND t.expected->>'proposalPreview'='cashneuro-recognition-structured-catalogue-proposal/1'
   AND t.expected->>'dataRevision'=NEW.expected_revision::text AND m.action_id IS NULL
  FOR SHARE OF t,m
 ) THEN RAISE EXCEPTION 'RECOGNITION_PREVIEW_SOURCE_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.guard_recognition_preview_link() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER fixed_recognition_preview_link BEFORE INSERT OR UPDATE ON finance.action FOR EACH ROW
 EXECUTE FUNCTION finance.guard_recognition_preview_link();

-- Do not allow any old message to adopt the new journal as a legacy action.
-- FOR SHARE serializes with issuing the marker on an existing preview row.
CREATE FUNCTION finance.guard_recognition_preview_legacy_attachment() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE linked_request uuid;
BEGIN
 IF TG_RELID<>'finance.analyzer_message'::regclass OR TG_WHEN<>'BEFORE' OR TG_LEVEL<>'ROW' OR TG_NARGS<>0 OR TG_OP NOT IN ('INSERT','UPDATE') THEN
  RAISE EXCEPTION 'INVALID_RECOGNITION_PREVIEW_TRIGGER' USING ERRCODE='23514';
 END IF;
 IF NEW.action_id IS NOT NULL THEN
  SELECT a.recognition_preview_request_id INTO linked_request FROM finance.action a WHERE (a.user_id,a.id)=(NEW.user_id,NEW.action_id) FOR SHARE;
  IF linked_request IS NOT NULL THEN RAISE EXCEPTION 'RECOGNITION_PREVIEW_ONLY' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.guard_recognition_preview_legacy_attachment() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER no_recognition_preview_legacy_attachment BEFORE INSERT OR UPDATE OF action_id ON finance.analyzer_message FOR EACH ROW
 EXECUTE FUNCTION finance.guard_recognition_preview_legacy_attachment();

-- Exact per-row deletion handles owner/chat/task/message erasure including
-- workspace-generation/reset cascades. It neither edits the signed message
-- nor deletes a legacy/committed action. Administrative message/task-only
-- truncate is intentionally not an FK cascade to finance.action; retain
-- existing legacy histories. Fail closed if maintenance cannot see all rows.
CREATE FUNCTION finance.retire_recognition_preview_journal() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_RELID NOT IN ('finance.analyzer_message'::regclass,'finance.analyzer_task_request'::regclass)
  OR TG_WHEN<>'BEFORE' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_RECOGNITION_PREVIEW_TRIGGER' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' AND TG_LEVEL='ROW' THEN
  DELETE FROM finance.action a WHERE (a.user_id,a.recognition_preview_request_id)=(OLD.user_id,OLD.id)
   AND a.status='previewed' AND a.intent->'recognitionPreviewOnly'->>'version'='cashneuro-recognition-structured-catalogue-proposal/1';
  RETURN OLD;
 ELSIF TG_OP='TRUNCATE' AND TG_LEVEL='STATEMENT' THEN
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname=current_user AND (r.rolsuper OR r.rolbypassrls)) THEN
   RAISE EXCEPTION 'RECOGNITION_PREVIEW_TRUNCATE_REQUIRES_PRIVILEGED_ERASURE' USING ERRCODE='23514';
  END IF;
  DELETE FROM finance.action a WHERE a.recognition_preview_request_id IS NOT NULL
   AND a.status='previewed' AND a.intent->'recognitionPreviewOnly'->>'version'='cashneuro-recognition-structured-catalogue-proposal/1';
  RETURN NULL;
 END IF;
 RAISE EXCEPTION 'INVALID_RECOGNITION_PREVIEW_TRIGGER' USING ERRCODE='23514';
END $$;
REVOKE ALL ON FUNCTION finance.retire_recognition_preview_journal() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER retire_recognition_preview_before_message_delete BEFORE DELETE ON finance.analyzer_message FOR EACH ROW
 EXECUTE FUNCTION finance.retire_recognition_preview_journal();
CREATE TRIGGER retire_recognition_preview_before_task_delete BEFORE DELETE ON finance.analyzer_task_request FOR EACH ROW
 EXECUTE FUNCTION finance.retire_recognition_preview_journal();
CREATE TRIGGER retire_recognition_preview_before_message_truncate BEFORE TRUNCATE ON finance.analyzer_message FOR EACH STATEMENT
 EXECUTE FUNCTION finance.retire_recognition_preview_journal();
CREATE TRIGGER retire_recognition_preview_before_task_truncate BEFORE TRUNCATE ON finance.analyzer_task_request FOR EACH STATEMENT
 EXECUTE FUNCTION finance.retire_recognition_preview_journal();
