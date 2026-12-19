-- Optional source evidence archive. No verifier/issuer enrolled, no automatic
-- writer. An independent operator must establish authenticity outside imports.
-- One active attestation per file. Withdrawal is a DELETE by the operator.
CREATE TABLE finance.statement_source_attestation (
  user_id text NOT NULL, generation uuid NOT NULL, batch_id uuid NOT NULL, file_id uuid NOT NULL, account_id uuid NOT NULL,
  archive_version smallint NOT NULL CHECK(archive_version=1),
  verifier_id text NOT NULL CHECK(verifier_id ~ '^[a-z][a-z0-9_-]{0,80}$'),
  verification_digest text NOT NULL CHECK(verification_digest ~ '^[a-f0-9]{64}$'),
  profile_id text NOT NULL CHECK(profile_id ~ '^[a-z][a-z0-9_-]{0,80}$'),
  profile_hash text NOT NULL CHECK(profile_hash ~ '^[a-f0-9]{64}$'),
  key_id text NOT NULL CHECK(key_id ~ '^[a-z][a-z0-9_-]{0,80}$'),
  authority text NOT NULL CHECK(authority IN ('verified_bank_declaration','trusted_declaration_reader')),
  basis text NOT NULL CHECK(basis='operation'),
  from_day date NOT NULL, through_day date NOT NULL CHECK(through_day>=from_day),
  declared_rows smallint NOT NULL CHECK(declared_rows BETWEEN 0 AND 1000),
  source_state_digest text NOT NULL CHECK(source_state_digest ~ '^[a-f0-9]{64}$'),
  source_rows_digest text NOT NULL CHECK(source_rows_digest ~ '^[a-f0-9]{64}$'),
  source_zone text NOT NULL CHECK(length(source_zone) BETWEEN 1 AND 100 AND source_zone ~ '^[A-Za-z0-9_/+-]+$'),
  tzdb text NOT NULL CHECK(tzdb ~ '^[0-9]{4}[a-z]$'),
  window_start timestamptz NOT NULL, window_end_exclusive timestamptz NOT NULL, closed_at timestamptz NOT NULL,
  receipt_mac text NOT NULL CHECK(receipt_mac ~ '^[a-f0-9]{64}$'),
  CHECK(isfinite(window_start) AND isfinite(window_end_exclusive) AND isfinite(closed_at)),
  CHECK(window_start<window_end_exclusive AND window_end_exclusive<=closed_at),
  CHECK(window_start=date_trunc('milliseconds',window_start) AND window_end_exclusive=date_trunc('milliseconds',window_end_exclusive) AND closed_at=date_trunc('milliseconds',closed_at)),
  PRIMARY KEY(user_id,file_id),
  FOREIGN KEY(user_id,file_id) REFERENCES finance.ingestion_file(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY(user_id,batch_id) REFERENCES finance.ingestion_batch(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY(user_id,account_id) REFERENCES finance.account(user_id,id) ON DELETE CASCADE
);
ALTER TABLE finance.statement_source_attestation ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance.statement_source_attestation FORCE ROW LEVEL SECURITY;
REVOKE ALL ON finance.statement_source_attestation FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE POLICY own_source_evidence ON finance.statement_source_attestation FOR SELECT TO finance_api
 USING(user_id=current_setting('app.user_id',true));
GRANT SELECT ON finance.statement_source_attestation TO finance_api;

-- An independent withdrawal/replacement must serialize with the last evidence
-- read in the publication/replay transaction without granting UPDATE to readers.
-- Never wait on this guard while holding an import FK/tuple lock in a cascade.
CREATE FUNCTION finance.fence_statement_source_attestation() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Immutable source attestation; withdraw and insert a new attestation'; END IF;
 IF TG_OP='DELETE' THEN
   IF NOT pg_try_advisory_xact_lock(hashtextextended('statement-source-archive/v1:'||OLD.user_id,0)) THEN
    RAISE EXCEPTION 'Source evidence is in use; retry withdrawal' USING ERRCODE='55P03';
   END IF;
   RETURN OLD;
 END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('statement-source-archive/v1:'||NEW.user_id,0)) THEN
   RAISE EXCEPTION 'Source evidence is in use; retry enrollment' USING ERRCODE='55P03';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION finance.fence_statement_source_attestation() FROM PUBLIC;
CREATE TRIGGER fence_statement_source_attestation BEFORE INSERT OR UPDATE OR DELETE ON finance.statement_source_attestation
 FOR EACH ROW EXECUTE FUNCTION finance.fence_statement_source_attestation();
