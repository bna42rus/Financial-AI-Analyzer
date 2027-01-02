-- No replacement/movement/deletion of chat rows. Original xmin, private answers,
-- RLS history and ledger proof remain in their original tables. A staged
-- diagnostic can retire its proven completed slots, not raise the product cap.
CREATE TABLE finance.diagnostic_chat_archive (
 user_id text NOT NULL, chat_id uuid NOT NULL, chat_epoch uuid NOT NULL,
 run_id uuid NOT NULL, campaign_id uuid NOT NULL, release_sha text NOT NULL CHECK(release_sha ~ '^[0-9a-f]{40}$'),
 archive_lane text NOT NULL CHECK(archive_lane='matrix23b' AND current_database()='finance_staging'),
 PRIMARY KEY(user_id,chat_id), FOREIGN KEY(user_id,chat_id,chat_epoch) REFERENCES finance.analyzer_chat(user_id,id,epoch) ON DELETE CASCADE
);
ALTER TABLE finance.diagnostic_chat_archive ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.diagnostic_chat_archive FORCE ROW LEVEL SECURITY;
CREATE POLICY own_markers ON finance.diagnostic_chat_archive FOR SELECT TO finance_api USING(user_id=current_setting('app.user_id',true));
REVOKE ALL ON finance.diagnostic_chat_archive FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
GRANT SELECT ON finance.diagnostic_chat_archive TO finance_api;
CREATE VIEW finance.active_analyzer_chat WITH (security_invoker=true) AS SELECT c.* FROM finance.analyzer_chat c
WHERE NOT EXISTS(SELECT 1 FROM finance.diagnostic_chat_archive a WHERE (a.user_id,a.chat_id,a.chat_epoch)=(c.user_id,c.id,c.epoch));
REVOKE ALL ON finance.active_analyzer_chat FROM PUBLIC,control_api,mail_finance,mail_control;
GRANT SELECT ON finance.active_analyzer_chat TO finance_api;
-- Old binaries restored by rollback cannot send provider actions for an archived
-- chat: immutable task claim precedes dispatch. Do not change source-erasure
-- triggers; owner erasure still physically erases both history and marker.
CREATE FUNCTION finance.guard_archived_diagnostic_claim() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM finance.diagnostic_chat_archive a WHERE a.user_id=NEW.user_id AND a.chat_id=NEW.chat_id) THEN RAISE EXCEPTION 'DIAGNOSTIC_CHAT_ARCHIVED';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER archived_diagnostic_claim BEFORE INSERT ON finance.analyzer_task_request FOR EACH ROW WHEN (current_database()='finance_staging') EXECUTE FUNCTION finance.guard_archived_diagnostic_claim();
CREATE TRIGGER archived_diagnostic_message BEFORE INSERT ON finance.analyzer_message FOR EACH ROW WHEN (current_database()='finance_staging') EXECUTE FUNCTION finance.guard_archived_diagnostic_claim();
REVOKE ALL ON FUNCTION finance.guard_archived_diagnostic_claim() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
