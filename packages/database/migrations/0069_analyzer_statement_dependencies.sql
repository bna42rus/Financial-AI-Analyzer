-- Recognition answers can depend on a statement even if it has no operation
-- rows. Keep this lineage private and tenant-scoped, beside transaction deps.
CREATE TABLE finance.analyzer_statement_dependency (
 user_id text NOT NULL,message_id uuid NOT NULL,file_id uuid NOT NULL,
 PRIMARY KEY(user_id,message_id,file_id),
 FOREIGN KEY(user_id,message_id) REFERENCES finance.analyzer_message(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,file_id) REFERENCES finance.ingestion_file(user_id,id) ON DELETE CASCADE
);
CREATE INDEX analyzer_statement_dependency_file ON finance.analyzer_statement_dependency(user_id,file_id);
ALTER TABLE finance.analyzer_statement_dependency ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.analyzer_statement_dependency FORCE ROW LEVEL SECURITY;
CREATE POLICY own_data ON finance.analyzer_statement_dependency TO finance_api
 USING(user_id=current_setting('app.user_id',true)) WITH CHECK(user_id=current_setting('app.user_id',true));
GRANT SELECT,INSERT,DELETE ON finance.analyzer_statement_dependency TO finance_api;
REVOKE ALL ON finance.analyzer_statement_dependency FROM PUBLIC,control_api,mail_finance,mail_control;

-- Match only recorded dependencies in this owner. As with the operation
-- erasure trigger, remove the affected conversation to erase derived follow-ups,
-- checkpoints and pending replay state, never another owner's or unrelated chat.
CREATE FUNCTION finance.purge_analyzer_statement_dependencies() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE old_file uuid; new_file uuid; affected_batch uuid; owner_id text;
BEGIN
 IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 owner_id=CASE WHEN TG_OP='INSERT' THEN NEW.user_id ELSE OLD.user_id END;
 IF TG_TABLE_NAME='ingestion_batch' THEN
  affected_batch=OLD.id;
 ELSIF TG_TABLE_NAME='ingestion_file' THEN
  old_file=OLD.id;
 ELSIF TG_TABLE_NAME='ingestion_row' THEN
  IF TG_OP<>'INSERT' THEN old_file=OLD.file_id; END IF;
  IF TG_OP<>'DELETE' THEN new_file=NEW.file_id; END IF;
 END IF;
 -- Ordinary imported rows pay only an indexed existence check; do not
 -- examine chat history unless this exact source already backs an answer.
 IF affected_batch IS NULL AND NOT EXISTS (
   SELECT 1 FROM finance.analyzer_statement_dependency d WHERE d.user_id=owner_id AND d.file_id IN (old_file,new_file)
 ) THEN
   IF TG_OP='DELETE' THEN RETURN OLD; END IF;
   RETURN NEW;
 END IF;
 DELETE FROM finance.analyzer_chat c
 WHERE c.user_id=owner_id
 AND EXISTS (
  SELECT 1 FROM finance.analyzer_message m
  JOIN finance.analyzer_statement_dependency d ON (d.user_id,d.message_id)=(m.user_id,m.id)
  JOIN finance.ingestion_file f ON (f.user_id,f.id)=(d.user_id,d.file_id)
  WHERE (m.user_id,m.chat_id)=(c.user_id,c.id)
    AND (d.file_id IN (old_file,new_file) OR f.batch_id=affected_batch)
 );
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER analyzer_statement_file_delete BEFORE DELETE ON finance.ingestion_file
 FOR EACH ROW EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
CREATE TRIGGER analyzer_statement_file_change BEFORE UPDATE OF batch_id, rows_found, blocked, cancelled_at, statement_from, statement_through, statement_basis, statement_rows_reconciled, statement_account_id, statement_totals_status, statement_opening_minor, statement_closing_minor, statement_credit_minor, statement_debit_minor ON finance.ingestion_file
 FOR EACH ROW WHEN (ROW(OLD.batch_id, OLD.rows_found, OLD.blocked, OLD.cancelled_at, OLD.statement_from, OLD.statement_through, OLD.statement_basis, OLD.statement_rows_reconciled, OLD.statement_account_id, OLD.statement_totals_status, OLD.statement_opening_minor, OLD.statement_closing_minor, OLD.statement_credit_minor, OLD.statement_debit_minor)
 IS DISTINCT FROM ROW(NEW.batch_id, NEW.rows_found, NEW.blocked, NEW.cancelled_at, NEW.statement_from, NEW.statement_through, NEW.statement_basis, NEW.statement_rows_reconciled, NEW.statement_account_id, NEW.statement_totals_status, NEW.statement_opening_minor, NEW.statement_closing_minor, NEW.statement_credit_minor, NEW.statement_debit_minor))
 EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
CREATE TRIGGER analyzer_statement_row_membership BEFORE INSERT OR DELETE ON finance.ingestion_row
 FOR EACH ROW EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
CREATE TRIGGER analyzer_statement_row_change BEFORE UPDATE OF file_id, status, observation_id ON finance.ingestion_row
 FOR EACH ROW WHEN (ROW(OLD.file_id, OLD.status='imported', OLD.observation_id)
 IS DISTINCT FROM ROW(NEW.file_id, NEW.status='imported', NEW.observation_id))
 EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
CREATE TRIGGER analyzer_statement_batch_delete BEFORE DELETE ON finance.ingestion_batch
 FOR EACH ROW EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
CREATE TRIGGER analyzer_statement_batch_status BEFORE UPDATE OF status ON finance.ingestion_batch
 FOR EACH ROW WHEN ((OLD.status IN ('completed','partial')) IS DISTINCT FROM (NEW.status IN ('completed','partial'))) EXECUTE FUNCTION finance.purge_analyzer_statement_dependencies();
REVOKE ALL ON FUNCTION finance.purge_analyzer_statement_dependencies() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
