-- A one-way receipt for native computation after a settled offline interpretation.
-- Old requests/receipts are unchanged. Existing owner RLS/deletion lifecycle applies;
-- unlike a cached response, the marker contains no financial information.
ALTER TABLE finance.analyzer_task_request ADD COLUMN semantic_outer_claim text,
 ADD CONSTRAINT semantic_outer_claim_format CHECK(semantic_outer_claim IS NULL OR
   (length(semantic_outer_claim)=64 AND semantic_outer_claim ~ '^[0-9a-f]{64}$'));
CREATE FUNCTION finance.fixed_semantic_outer_claim() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.semantic_outer_claim IS NOT NULL THEN RAISE EXCEPTION 'OUTER_CLAIM_NOT_PENDING'; END IF;
 ELSIF OLD.semantic_outer_claim IS DISTINCT FROM NEW.semantic_outer_claim THEN
   IF OLD.semantic_outer_claim IS NOT NULL OR OLD.state<>'pending' OR NEW.state<>'pending'
    OR OLD.execution_token IS NULL OR NEW.execution_token IS DISTINCT FROM OLD.execution_token
    OR OLD.execution_until<=clock_timestamp() OR NEW.execution_until IS DISTINCT FROM OLD.execution_until
    OR OLD.request#>>'{recognition,scopedCompoundWriter}' IS DISTINCT FROM 'cashneuro-application-scoped-semantic-offline/1'
   THEN RAISE EXCEPTION 'IMMUTABLE_SEMANTIC_OUTER_CLAIM'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.fixed_semantic_outer_claim() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER semantic_outer_claim_on_insert BEFORE INSERT ON finance.analyzer_task_request
 FOR EACH ROW EXECUTE FUNCTION finance.fixed_semantic_outer_claim();
CREATE TRIGGER semantic_outer_claim_on_update BEFORE UPDATE OF semantic_outer_claim ON finance.analyzer_task_request
 FOR EACH ROW EXECUTE FUNCTION finance.fixed_semantic_outer_claim();
