-- A separately authorized independent verifier can consume exactly one
-- short-lived file/window operation grant. Migration does NOT enroll an
-- issuer, assign a login/membership, sign receipts, or give the API write.
DO $$
DECLARE n text; tag text; r oid;
BEGIN
 FOREACH n IN ARRAY ARRAY['statement_source_verifier','statement_source_writer'] LOOP
  tag:='CashNeuro: bounded independent statement source '||n||' v1';
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname=n) THEN
   EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',n);
   EXECUTE format('COMMENT ON ROLE %I IS %L',n,tag);
  END IF;
  SELECT oid INTO r FROM pg_catalog.pg_roles WHERE rolname=n
   AND NOT (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)
   AND shobj_description(oid,'pg_authid')=tag;
  IF r IS NULL OR EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members WHERE member=r OR roleid=r)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspowner=r)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_proc WHERE proowner=r)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_class WHERE relowner=r)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_database WHERE datdba=r) THEN
   RAISE EXCEPTION 'UNSAFE_STATEMENT_SOURCE_ROLE';
  END IF;
 END LOOP;
END $$;

-- Approval is an external owner/operator gate: no grant writer is installed
-- here. Existing trusted deployment DB administrator can provision one exact
-- grant after independent source/owner policy is approved. No source receipt,
-- financial amount, raw statement, HMAC key or new issuer is stored here.
CREATE TABLE finance.statement_source_operation_grant (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 principal name NOT NULL, approved_by name NOT NULL DEFAULT session_user,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 operation text NOT NULL CHECK(operation IN ('enroll','withdraw')),
 user_id text NOT NULL, generation uuid NOT NULL, batch_id uuid NOT NULL, file_id uuid NOT NULL, account_id uuid NOT NULL,
 bank text NOT NULL CHECK(bank IN ('tbank','ozon','sber')),
 from_day date NOT NULL, through_day date NOT NULL CHECK(isfinite(from_day) AND isfinite(through_day) AND through_day>=from_day AND through_day-from_day<18300),
 expected_digest text NOT NULL CHECK(expected_digest ~ '^[a-f0-9]{64}$'),
 CHECK(principal<>approved_by AND isfinite(approved_at) AND isfinite(expires_at)
   AND expires_at>approved_at AND expires_at<=approved_at+interval '15 minutes'),
 UNIQUE(user_id,file_id),
 FOREIGN KEY(user_id,file_id) REFERENCES finance.ingestion_file(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,batch_id) REFERENCES finance.ingestion_batch(user_id,id) ON DELETE CASCADE,
 FOREIGN KEY(user_id,account_id) REFERENCES finance.account(user_id,id) ON DELETE CASCADE
);
ALTER TABLE finance.statement_source_operation_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.statement_source_operation_grant FORCE ROW LEVEL SECURITY;
REVOKE ALL ON finance.statement_source_operation_grant FROM PUBLIC,finance_api,control_api,mail_finance,mail_control,statement_source_verifier;
GRANT USAGE ON SCHEMA finance TO statement_source_verifier,statement_source_writer;
GRANT SELECT,DELETE ON finance.statement_source_operation_grant TO statement_source_writer;
-- The initial consume path has a function-local empty owner GUC, and only
-- exact session_user can see its grant. The owner GUC exists solely inside
-- the bounded definer and trusted row-deletion trigger, never an API knob.
CREATE POLICY consume_statement_source_grant ON finance.statement_source_operation_grant TO statement_source_writer
 USING(principal=session_user OR user_id=current_setting('app.statement_source_owner',true));
GRANT SELECT,INSERT,DELETE ON finance.statement_source_attestation TO statement_source_writer;
CREATE POLICY statement_source_writer_read ON finance.statement_source_attestation FOR SELECT TO statement_source_writer
 USING(user_id=current_setting('app.statement_source_owner',true));
CREATE POLICY statement_source_writer_enroll ON finance.statement_source_attestation FOR INSERT TO statement_source_writer
 WITH CHECK(user_id=current_setting('app.statement_source_owner',true));
CREATE POLICY statement_source_writer_withdraw ON finance.statement_source_attestation FOR DELETE TO statement_source_writer
 USING(user_id=current_setting('app.statement_source_owner',true));

-- Only source identifiers/reconciliation metadata. No other financial data,
-- text, amounts, raw import payload, correction or permission to UPDATE.
GRANT SELECT(user_id,generation) ON finance.workspace TO statement_source_writer;
GRANT SELECT(user_id,id,bank_id,merged_into_id) ON finance.account TO statement_source_writer;
GRANT SELECT(user_id,id,generation,status) ON finance.ingestion_batch TO statement_source_writer;
GRANT SELECT(user_id,id,batch_id,bank,blocked,cancelled_at,rows_found,statement_account_id,statement_from,statement_through,
 statement_basis,statement_declared_rows,statement_rows_reconciled,statement_totals_status) ON finance.ingestion_file TO statement_source_writer;
GRANT SELECT(user_id,file_id,status,observation_id) ON finance.ingestion_row TO statement_source_writer;
GRANT SELECT(user_id,id,account_id,transaction_id) ON finance.source_observation TO statement_source_writer;
GRANT SELECT(user_id,observation_id,account_id) ON finance.observation_account TO statement_source_writer;
DO $$ DECLARE n text;BEGIN
 FOREACH n IN ARRAY ARRAY['workspace','account','ingestion_batch','ingestion_file','ingestion_row','source_observation','observation_account'] LOOP
  EXECUTE format('CREATE POLICY statement_source_writer_scope ON finance.%I FOR SELECT TO statement_source_writer USING(user_id=current_setting(''app.statement_source_owner'',true))',n);
 END LOOP;
END $$;

-- Canonical hash of the complete typed 0074 receipt with exact action/bank.
-- No signing/verification key. The SQL result binds the approved *existing*
-- independently signed receipt, not a financial proof granted by this hash.
CREATE FUNCTION finance.statement_source_operation_digest(p_operation text,p_bank text,p_receipt finance.statement_source_attestation)
 RETURNS text LANGUAGE sql STABLE STRICT SET search_path=pg_catalog SET TimeZone='UTC' SET DateStyle='ISO, YMD' AS $$
 SELECT CASE WHEN p_operation IN ('enroll','withdraw') AND p_bank IN ('tbank','ozon','sber') AND p_receipt IS NOT NULL
 THEN encode(sha256(convert_to(jsonb_build_array('cashneuro-statement-source-operation/1',p_operation,p_bank,to_jsonb(p_receipt))::text,'UTF8')),'hex') END
$$;
REVOKE ALL ON FUNCTION finance.statement_source_operation_digest(text,text,finance.statement_source_attestation) FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
GRANT EXECUTE ON FUNCTION finance.statement_source_operation_digest(text,text,finance.statement_source_attestation) TO statement_source_writer,statement_source_verifier;

-- Atomic one-use operation. Rollback restores the grant; no retry can claim
-- success after a committed consume. A lost COMMIT ACK is reconciled by the
-- independent authorized operator, never by inventing/renewing approval.
CREATE FUNCTION finance.apply_statement_source_operation(p_id uuid,p_operation text,p_bank text,p_receipt finance.statement_source_attestation)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET app.statement_source_owner='' SET lock_timeout='3s' AS $$
DECLARE g finance.statement_source_operation_grant; n integer;
BEGIN
 IF p_id IS NULL OR p_receipt IS NULL OR current_setting('transaction_isolation')<>'read committed' OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=session_user AND rolcanlogin AND
  NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)) OR
  NOT pg_has_role(session_user,'statement_source_verifier','MEMBER') OR
  EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname NOT IN (session_user,'statement_source_verifier') AND pg_has_role(session_user,r.oid,'MEMBER')) OR
  EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname IN ('identity','control','access','commerce','finance','protected_keys') AND c.relkind IN ('r','p','v','m','f') AND
    (has_table_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR
     has_any_column_privilege(session_user,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) THEN
  RAISE EXCEPTION 'STATEMENT_SOURCE_OPERATION_DENIED' USING ERRCODE='42501';
 END IF;
 DELETE FROM finance.statement_source_operation_grant a WHERE a.id=p_id AND a.principal=session_user AND a.operation=p_operation AND a.bank=p_bank
  AND a.approved_at<=clock_timestamp() AND a.expires_at>clock_timestamp() AND a.approved_by<>session_user
  AND (a.user_id,a.generation,a.batch_id,a.file_id,a.account_id,a.from_day,a.through_day)=(p_receipt.user_id,p_receipt.generation,p_receipt.batch_id,p_receipt.file_id,p_receipt.account_id,p_receipt.from_day,p_receipt.through_day)
  AND a.expected_digest=finance.statement_source_operation_digest(p_operation,p_bank,p_receipt) RETURNING a.* INTO g;
 IF NOT FOUND THEN RAISE EXCEPTION 'STATEMENT_SOURCE_OPERATION_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM set_config('app.statement_source_owner',g.user_id,true);
 -- Same owner lock as 0074, NOWAIT, before touching archive data.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('statement-source-archive/v1:'||g.user_id,0)) THEN
  RAISE EXCEPTION 'Source evidence is in use; retry authorized operation' USING ERRCODE='55P03';
 END IF;
 IF g.operation='enroll' THEN
  IF p_receipt.archive_version<>1 OR p_receipt.basis<>'operation' OR p_receipt.closed_at>clock_timestamp() OR NOT EXISTS(
   SELECT 1 FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (f.user_id,f.batch_id)=(b.user_id,b.id)
    JOIN finance.workspace w ON (w.user_id,w.generation)=(b.user_id,b.generation)
    JOIN finance.account a ON (a.user_id,a.bank_id)=(f.user_id,f.bank)
   WHERE (f.user_id,f.batch_id,f.id,a.id,b.generation,f.bank)=(g.user_id,g.batch_id,g.file_id,g.account_id,g.generation,g.bank)
    AND a.merged_into_id IS NULL AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial')
    AND f.statement_basis='operation' AND f.statement_from=g.from_day AND f.statement_through=g.through_day
    AND f.statement_rows_reconciled AND f.statement_totals_status IS DISTINCT FROM 'mismatch'
    AND f.statement_declared_rows=p_receipt.declared_rows AND f.rows_found=p_receipt.declared_rows
    AND (f.rows_found>0 AND f.statement_account_id IS NULL OR f.rows_found=0 AND f.statement_account_id=g.account_id)) OR
   NOT EXISTS(SELECT 1 FROM (SELECT count(*) AS rows_found,count(DISTINCT o.transaction_id) AS unique_operations,
    count(*) FILTER(WHERE r.status='imported' AND o.account_id=g.account_id AND oa.account_id=g.account_id) AS exact_rows
    FROM finance.ingestion_row r LEFT JOIN finance.source_observation o ON (o.user_id,o.id)=(r.user_id,r.observation_id)
    LEFT JOIN finance.observation_account oa ON (oa.user_id,oa.observation_id)=(o.user_id,o.id)
    WHERE (r.user_id,r.file_id)=(g.user_id,g.file_id)) x WHERE x.rows_found=p_receipt.declared_rows AND x.unique_operations=x.rows_found AND x.exact_rows=x.rows_found)
   THEN RAISE EXCEPTION 'STATEMENT_SOURCE_OPERATION_DENIED' USING ERRCODE='42501'; END IF;
  IF g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'STATEMENT_SOURCE_OPERATION_DENIED' USING ERRCODE='42501'; END IF;
  INSERT INTO finance.statement_source_attestation SELECT (p_receipt).* ON CONFLICT(user_id,file_id) DO NOTHING;
 ELSE
  -- A changed/invalid source can still be withdrawn, but never a replacement
  -- or another owner's row. Exact current receipt compare-and-delete.
  DELETE FROM finance.statement_source_attestation a WHERE (a.user_id,a.file_id)=(g.user_id,g.file_id)
   AND a IS NOT DISTINCT FROM p_receipt;
 END IF;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 OR g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'STATEMENT_SOURCE_OPERATION_DENIED' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
ALTER FUNCTION finance.apply_statement_source_operation(uuid,text,text,finance.statement_source_attestation) OWNER TO statement_source_writer;
REVOKE ALL ON FUNCTION finance.apply_statement_source_operation(uuid,text,text,finance.statement_source_attestation) FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
GRANT EXECUTE ON FUNCTION finance.apply_statement_source_operation(uuid,text,text,finance.statement_source_attestation) TO statement_source_verifier;

-- Individual source-observation erasure cascades to ingestion rows but may
-- leave the containing file. Retire only affected source evidence + pending
-- grant in that same transaction. No stale digest, no effects on unrelated
-- files. Full file/batch/account/workspace erasure already uses FK cascades.
CREATE FUNCTION finance.retire_erased_statement_source_rows() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,pg_temp SET app.statement_source_owner='' AS $$
DECLARE s record;
BEGIN
 IF TG_RELID<>'finance.ingestion_row'::regclass OR TG_NAME<>'after_erased_statement_source_rows' OR TG_OP<>'DELETE' OR TG_WHEN<>'AFTER' OR TG_LEVEL<>'STATEMENT' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_STATEMENT_SOURCE_ERASURE';
 END IF;
 FOR s IN SELECT DISTINCT user_id,file_id FROM removed_statement_rows ORDER BY user_id,file_id LOOP
  PERFORM set_config('app.statement_source_owner',s.user_id,true);
  DELETE FROM finance.statement_source_operation_grant WHERE user_id=s.user_id AND file_id=s.file_id;
  DELETE FROM finance.statement_source_attestation WHERE user_id=s.user_id AND file_id=s.file_id;
 END LOOP;
 RETURN NULL;
END $$;
ALTER FUNCTION finance.retire_erased_statement_source_rows() OWNER TO statement_source_writer;
REVOKE ALL ON FUNCTION finance.retire_erased_statement_source_rows() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control,statement_source_verifier;
CREATE TRIGGER after_erased_statement_source_rows AFTER DELETE ON finance.ingestion_row
 REFERENCING OLD TABLE AS removed_statement_rows FOR EACH STATEMENT EXECUTE FUNCTION finance.retire_erased_statement_source_rows();
