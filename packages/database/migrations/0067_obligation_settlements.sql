CREATE TABLE finance.obligation_settlement (
 user_id text NOT NULL,
 id uuid NOT NULL,
 obligation_id uuid NOT NULL,
 due_date date NOT NULL,
 actual_date date NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 entry_hash text NOT NULL CHECK(entry_hash ~ '^[0-9a-f]{64}$'),
 operation_hash text NOT NULL CHECK(operation_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(user_id,id),
 FOREIGN KEY(user_id,id) REFERENCES finance.transaction(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,obligation_id) REFERENCES finance.obligation(user_id,id) ON DELETE CASCADE
);
CREATE INDEX obligation_settlement_due ON finance.obligation_settlement(user_id,obligation_id,due_date);
CREATE INDEX obligation_settlement_actual ON finance.obligation_settlement(user_id,actual_date);
ALTER TABLE finance.obligation_settlement ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.obligation_settlement FORCE ROW LEVEL SECURITY;
CREATE POLICY own_data ON finance.obligation_settlement TO finance_api USING(user_id=current_setting('app.user_id',true)) WITH CHECK(user_id=current_setting('app.user_id',true));
GRANT SELECT,INSERT,DELETE ON finance.obligation_settlement TO finance_api;
REVOKE ALL ON finance.obligation_settlement FROM PUBLIC,control_api,mail_finance,mail_control;
