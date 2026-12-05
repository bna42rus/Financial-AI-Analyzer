-- Execution metadata only. Historical slots receive no new send permission.
ALTER TABLE finance.analyzer_task_request ADD COLUMN execution_token uuid,
 ADD COLUMN execution_until timestamptz,
 ADD CONSTRAINT analyzer_execution_pair CHECK ((execution_token IS NULL)=(execution_until IS NULL));

ALTER TABLE finance.classification_dispatch ADD COLUMN execution_token uuid,
 ADD COLUMN execution_until timestamptz,
 ADD CONSTRAINT classification_execution_pair CHECK ((execution_token IS NULL)=(execution_until IS NULL));

ALTER TABLE commerce.ai_cost_reservation ADD COLUMN dispatch_until timestamptz;
CREATE FUNCTION commerce.fixed_dispatch_until() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.dispatch_until IS DISTINCT FROM OLD.dispatch_until THEN RAISE EXCEPTION 'IMMUTABLE_DISPATCH_WINDOW'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fixed_dispatch_until BEFORE UPDATE ON commerce.ai_cost_reservation
 FOR EACH ROW EXECUTE FUNCTION commerce.fixed_dispatch_until();
REVOKE ALL ON FUNCTION commerce.fixed_dispatch_until() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;

-- finance_api sees its own receipts under RLS. Only this aggregate crosses
-- tenants, for project admission and the existing shared monthly budget.
CREATE POLICY dispatch_projection_owner ON commerce.ai_cost_reservation FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY dispatch_projection_owner ON commerce.ai_project_budget FOR SELECT TO CURRENT_USER USING (true);
CREATE INDEX ai_cost_project_dispatch ON commerce.ai_cost_reservation(project_id,created_at);
CREATE INDEX ai_cost_unsettled_dispatch ON commerce.ai_cost_reservation(project_id,dispatch_until)
 WHERE state IN ('reserved','unknown');

CREATE FUNCTION commerce.analyzer_project_admission(p_project text,p_start timestamptz,p_end timestamptz)
 RETURNS TABLE(active bigint,reconcile boolean,spent text,held text)
 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH moment AS (SELECT clock_timestamp() AS t), open_slots AS (
  SELECT count(*) FILTER(WHERE r.state='reserved' AND r.dispatch_until>m.t) AS active,
   coalesce(bool_or(r.state='unknown' OR r.dispatch_until IS NULL OR r.dispatch_until<=m.t),false) AS unsafe
  FROM commerce.ai_cost_reservation r CROSS JOIN moment m
  WHERE r.project_id=p_project AND r.state IN ('reserved','unknown')
 ), totals AS (
  SELECT coalesce(sum(settled_atoms) FILTER(WHERE state IN ('settled','released')),0)::text AS spent,
   coalesce(sum(reserved_atoms) FILTER(WHERE state IN ('reserved','unknown')),0)::text AS held,
   count(*) FILTER(WHERE state IN ('settled','released') AND settled_atoms IS NULL)>0 AS invalid
  FROM commerce.ai_cost_reservation WHERE project_id=p_project AND created_at>=p_start AND created_at<p_end
 )
 SELECT o.active,o.unsafe OR t.invalid OR EXISTS(
  SELECT 1 FROM commerce.ai_project_budget b WHERE b.project_id=p_project AND b.blocked
 ),t.spent,t.held FROM open_slots o CROSS JOIN totals t
$$;
REVOKE ALL ON FUNCTION commerce.analyzer_project_admission(text,timestamptz,timestamptz) FROM PUBLIC,control_api,mail_finance,mail_control;
GRANT EXECUTE ON FUNCTION commerce.analyzer_project_admission(text,timestamptz,timestamptz) TO finance_api;
