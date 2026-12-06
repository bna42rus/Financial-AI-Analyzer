-- Explicitly saved user schedules, independent of historical bank facts.
CREATE TABLE finance.obligation (
 user_id text NOT NULL REFERENCES finance.workspace(user_id) ON DELETE CASCADE,
 id uuid NOT NULL,
 label_key text NOT NULL CHECK(length(label_key) BETWEEN 1 AND 160),
 entry jsonb NOT NULL CHECK(jsonb_typeof(entry)='object'),
 enabled boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,id), UNIQUE(user_id,label_key)
);
ALTER TABLE finance.obligation ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.obligation FORCE ROW LEVEL SECURITY;
CREATE POLICY own_data ON finance.obligation TO finance_api USING(user_id=current_setting('app.user_id',true)) WITH CHECK(user_id=current_setting('app.user_id',true));
GRANT SELECT,INSERT,UPDATE,DELETE ON finance.obligation TO finance_api;
REVOKE ALL ON finance.obligation FROM PUBLIC,control_api,mail_finance,mail_control;
CREATE TRIGGER immutable_identity BEFORE UPDATE ON finance.obligation FOR EACH ROW EXECUTE FUNCTION finance.fixed_tenant();
CREATE TRIGGER object_revision BEFORE UPDATE ON finance.obligation FOR EACH ROW EXECUTE FUNCTION finance.advance_object_revision();
