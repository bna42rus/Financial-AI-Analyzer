-- Input is installed by the root launcher in this transaction. No password or raw token is passed to psql.
DO $bootstrap$
DECLARE
  input jsonb := current_setting('cashneuro.bootstrap_input')::jsonb;
  profile text := input->>'dataset';
  address text := input->>'email';
  grant_id text := input->>'grant';
  invite_id text := input->>'invite';
  invite_digest text := input->>'invitationDigest';
  proof_digest text := input->>'proofDigest';
  marker constant text := 'cashneuro-staging-bootstrap/v1';
  test_term constant jsonb := '{"kind":"days","count":30}';
  test_quota constant jsonb := '{"source":"override","limit":10000}';
  existing_grant commerce.manual_grant%ROWTYPE;
  existing_invite commerce.invitation%ROWTYPE;
  account_id text;
BEGIN
  IF current_database() <> 'finance_staging'
      OR profile IS NULL OR profile NOT IN ('goal_history', 'credit_ledger', 'empty_workspace')
      OR address IS NULL OR address !~ ('^' || replace(profile, '_', '-') || '-[a-f0-9]{32}@cashneuro[.]invalid$')
      OR grant_id IS NULL OR grant_id !~ '^manual:bootstrap:[a-f0-9]{32}$'
      OR invite_id IS NULL OR invite_id !~ '^bootstrap:[a-f0-9]{32}$'
      OR invite_digest IS NULL OR invite_digest !~ '^[a-f0-9]{64}$'
      OR proof_digest IS NULL OR proof_digest !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'STAGING_BOOTSTRAP_SCOPE_DENIED';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('access-email:' || address, 0));
  SELECT id INTO account_id FROM identity.auth_user WHERE email = address;
  SELECT * INTO existing_grant FROM commerce.manual_grant WHERE id = grant_id;
  SELECT * INTO existing_invite FROM commerce.invitation WHERE id = invite_id;

  IF EXISTS (SELECT 1 FROM commerce.manual_grant WHERE email = address AND id <> grant_id)
      OR EXISTS (SELECT 1 FROM commerce.invitation WHERE email = address AND id <> invite_id)
      OR (existing_grant.id IS NOT NULL AND (
          existing_grant.email <> address OR existing_grant.creator <> marker
          OR existing_grant.reason <> profile OR existing_grant.access_type <> 'Test'
          OR existing_grant.term <> test_term OR existing_grant.quota_policy <> test_quota))
      OR (existing_invite.id IS NOT NULL AND (
          existing_grant.id IS NULL OR existing_invite.manual_grant_id IS DISTINCT FROM grant_id
          OR existing_invite.email <> address OR existing_invite.verifier <> invite_digest)) THEN
    RAISE EXCEPTION 'STAGING_BOOTSTRAP_IDENTITY_CONFLICT';
  END IF;

  IF existing_grant.state = 'active' AND account_id IS NOT NULL
      AND existing_grant.user_id = account_id AND existing_invite.state = 'used'
      AND EXISTS (SELECT 1 FROM access.registration_proof WHERE verifier = proof_digest
                 AND invitation_id = invite_id AND consumed_at IS NOT NULL) THEN
    PERFORM set_config('cashneuro.bootstrap_state', 'registered', true);
    RETURN;
  END IF;

  IF account_id IS NOT NULL OR (existing_grant.id IS NOT NULL AND existing_grant.state <> 'pending')
      OR (existing_invite.id IS NOT NULL AND existing_invite.state NOT IN ('active', 'expired'))
      OR EXISTS (SELECT 1 FROM access.registration_proof WHERE verifier = proof_digest
                 AND (invitation_id <> invite_id OR consumed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'STAGING_BOOTSTRAP_IDENTITY_CONFLICT';
  END IF;

  INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator)
    VALUES(grant_id,address,test_term,'Test',test_quota,profile,marker) ON CONFLICT(id) DO NOTHING;
  -- This invitation has no deliverable copy. Only its verifier is required by register().
  INSERT INTO commerce.invitation(id,manual_grant_id,email,verifier,sealed_token,expires_at,state)
    VALUES(invite_id,grant_id,address,invite_digest,'staging-bootstrap:no-delivery',
           clock_timestamp()+interval '15 minutes','active')
    ON CONFLICT(id) DO UPDATE SET expires_at=EXCLUDED.expires_at,state='active';
  INSERT INTO access.registration_proof(verifier,invitation_id,expires_at)
    VALUES(proof_digest,invite_id,clock_timestamp()+interval '15 minutes')
    ON CONFLICT(verifier) DO UPDATE SET expires_at=EXCLUDED.expires_at;
  PERFORM set_config('cashneuro.bootstrap_state', 'pending', true);
END
$bootstrap$;

-- Normal sign-in also writes an identity notification. Filter only
-- non-routable identities owned by this bootstrap, before mail can claim them.
CREATE OR REPLACE FUNCTION identity.cashneuro_bootstrap_mail_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $mail$
BEGIN
  IF current_database() = 'finance_staging' AND NEW.source_scope = 'finance'
      AND NEW.recipient ~ '^(goal-history|credit-ledger|empty-workspace)-[a-f0-9]{32}@cashneuro[.]invalid$'
      AND EXISTS (
        SELECT 1 FROM commerce.manual_grant AS g
        WHERE g.user_id = NEW.subject_id AND g.email = NEW.recipient AND g.state = 'active'
          AND g.access_type = 'Test' AND g.creator = 'cashneuro-staging-bootstrap/v1'
          AND g.id ~ '^manual:bootstrap:[a-f0-9]{32}$'
          AND g.reason IN ('goal_history', 'credit_ledger', 'empty_workspace')
      ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$mail$;
REVOKE ALL ON FUNCTION identity.cashneuro_bootstrap_mail_v1() FROM PUBLIC;
DO $trigger$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid = 'identity.outbox'::regclass
      AND tgname = 'cashneuro_bootstrap_mail_v1'
      AND tgfoid = 'identity.cashneuro_bootstrap_mail_v1()'::regprocedure
      AND tgtype = 7 AND tgenabled = 'O'
  ) THEN
    CREATE TRIGGER cashneuro_bootstrap_mail_v1 BEFORE INSERT ON identity.outbox
      FOR EACH ROW EXECUTE FUNCTION identity.cashneuro_bootstrap_mail_v1();
  END IF;
END
$trigger$;
SELECT current_setting('cashneuro.bootstrap_state');
