CREATE TABLE finance.payment_plan_series (
 user_id text NOT NULL REFERENCES finance.workspace(user_id) ON DELETE CASCADE,
 id uuid NOT NULL,
 revision bigint NOT NULL DEFAULT 0,
 kind text NOT NULL CHECK (kind IN ('outflow','inflow')),
 amount_minor bigint NOT NULL CHECK (amount_minor > 0),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
 comment text NOT NULL CHECK (length(comment) <= 240),
 anchor_day date NOT NULL,
 start_day date NOT NULL CHECK (start_day >= anchor_day),
 recurrence text NOT NULL CHECK (recurrence IN ('once','weekly','monthly','yearly')),
 end_day date CHECK (end_day IS NULL OR (end_day >= start_day AND recurrence <> 'once')),
 cutoff_day date CHECK (cutoff_day >= start_day),
 PRIMARY KEY(user_id,id)
);

CREATE TABLE finance.payment_plan_exception (
 user_id text NOT NULL,
 series_id uuid NOT NULL,
 occurrence_day date NOT NULL,
 event_day date,
 kind text CHECK (kind IN ('outflow','inflow')),
 amount_minor bigint CHECK (amount_minor > 0),
 title text CHECK (length(title) BETWEEN 1 AND 80),
 comment text CHECK (length(comment) <= 240),
 PRIMARY KEY(user_id,series_id,occurrence_day),
 FOREIGN KEY(user_id,series_id) REFERENCES finance.payment_plan_series(user_id,id) ON DELETE CASCADE,
 CHECK ((event_day IS NULL AND kind IS NULL AND amount_minor IS NULL AND title IS NULL AND comment IS NULL)
     OR (event_day IS NOT NULL AND kind IS NOT NULL AND amount_minor IS NOT NULL AND title IS NOT NULL AND comment IS NOT NULL))
);

CREATE INDEX payment_plan_exception_event_day ON finance.payment_plan_exception(user_id,event_day);

ALTER TABLE finance.payment_plan_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.payment_plan_series FORCE ROW LEVEL SECURITY;
ALTER TABLE finance.payment_plan_exception ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.payment_plan_exception FORCE ROW LEVEL SECURITY;
CREATE POLICY own_data ON finance.payment_plan_series TO finance_api USING(user_id=current_setting('app.user_id',true)) WITH CHECK(user_id=current_setting('app.user_id',true));
CREATE POLICY own_data ON finance.payment_plan_exception TO finance_api USING(user_id=current_setting('app.user_id',true)) WITH CHECK(user_id=current_setting('app.user_id',true));
GRANT SELECT,INSERT,UPDATE,DELETE ON finance.payment_plan_series TO finance_api;
GRANT SELECT,INSERT,DELETE,UPDATE(event_day,kind,amount_minor,title,comment) ON finance.payment_plan_exception TO finance_api;
REVOKE ALL ON finance.payment_plan_series,finance.payment_plan_exception FROM PUBLIC,control_api,mail_finance,mail_control;
CREATE TRIGGER immutable_identity BEFORE UPDATE ON finance.payment_plan_series FOR EACH ROW EXECUTE FUNCTION finance.fixed_tenant();
CREATE TRIGGER object_revision BEFORE UPDATE ON finance.payment_plan_series FOR EACH ROW EXECUTE FUNCTION finance.advance_object_revision();
