-- A surviving chat needs an independently persisted erasure boundary; neither a
-- data revision nor a count of remaining rows proves an immutable history.
ALTER TABLE finance.analyzer_chat ADD COLUMN erasure_revision bigint NOT NULL DEFAULT 0
 CHECK(erasure_revision >= 0);
-- There are no role memberships for this non-login capability, in either
-- direction. A second database in the same cluster may reuse only that role.
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='analyzer_erasure_writer') THEN
  CREATE ROLE analyzer_erasure_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  COMMENT ON ROLE analyzer_erasure_writer IS 'CashNeuro: bounded analyzer-chat erasure trigger principal v1';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='analyzer_erasure_writer'
   AND NOT (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolinherit OR rolreplication OR rolbypassrls)
   AND shobj_description(oid,'pg_authid')='CashNeuro: bounded analyzer-chat erasure trigger principal v1')
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_database WHERE datdba='analyzer_erasure_writer'::regrole)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_proc WHERE proowner='analyzer_erasure_writer'::regrole)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspowner='analyzer_erasure_writer'::regrole)
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_auth_members WHERE
    member='analyzer_erasure_writer'::regrole OR roleid='analyzer_erasure_writer'::regrole) THEN
  RAISE EXCEPTION 'UNSAFE_ANALYZER_ERASURE_WRITER';
 END IF;
END $$;
-- Role grants, NOT generic trigger nesting, identify the only writer.
-- No message contents or other financial data are readable by the writer.
REVOKE INSERT,UPDATE ON finance.analyzer_chat FROM finance_api;
GRANT INSERT(user_id,id,title,pinned,created_at,modified_at,epoch), UPDATE(title,pinned,modified_at) ON finance.analyzer_chat TO finance_api;
GRANT USAGE ON SCHEMA finance TO analyzer_erasure_writer;
GRANT SELECT(user_id,id,erasure_revision), UPDATE(erasure_revision) ON finance.analyzer_chat TO analyzer_erasure_writer;
-- The transition relation determines the exact affected owners. Do not rely
-- on app.user_id: operator purges can lawfully delete across multiple tenants.
CREATE POLICY erasure_keys ON finance.analyzer_chat FOR SELECT TO analyzer_erasure_writer USING(true);
CREATE POLICY erasure_bump ON finance.analyzer_chat FOR UPDATE TO analyzer_erasure_writer USING(true) WITH CHECK(true);
CREATE FUNCTION finance.guard_analyzer_chat_erasure_revision() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.erasure_revision<>0 THEN RAISE EXCEPTION 'INVALID_CHAT_ERASURE_REVISION'; END IF;
 ELSIF NEW.erasure_revision IS DISTINCT FROM OLD.erasure_revision THEN
  IF current_user<>'analyzer_erasure_writer' OR NEW.erasure_revision<>OLD.erasure_revision+1 THEN
   RAISE EXCEPTION 'INVALID_CHAT_ERASURE_REVISION';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fixed_erasure_revision BEFORE INSERT OR UPDATE OF erasure_revision ON finance.analyzer_chat
 FOR EACH ROW EXECUTE FUNCTION finance.guard_analyzer_chat_erasure_revision();

-- Only the named AFTER STATEMENT triggers on the canonical table reach this
-- bounded function. No external arguments, dynamic SQL, financial rows,
-- arbitrary ids or returned data. No runtime role may execute/attach it.
CREATE FUNCTION finance.advance_analyzer_chat_erasure_revision() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_RELID<>'finance.analyzer_message'::regclass OR TG_WHEN<>'AFTER' OR TG_LEVEL<>'STATEMENT' OR TG_NARGS<>0 THEN
  RAISE EXCEPTION 'INVALID_CHAT_ERASURE_SOURCE';
 END IF;
 IF TG_OP='TRUNCATE' AND TG_NAME='after_truncated_messages' THEN
  -- TRUNCATE (no transition table) is not granted to the API. Only an
  -- administrative message-only truncate invalidates every surviving chat.
  UPDATE finance.analyzer_chat SET erasure_revision=erasure_revision+1;
 ELSIF TG_OP='DELETE' AND TG_NAME='after_erased_messages' THEN
  -- If an entire chat was removed its epoch is gone. If it survives,
  -- advance once per affected chat per statement. A rollback undoes both.
  UPDATE finance.analyzer_chat c SET erasure_revision=c.erasure_revision+1
  FROM (SELECT DISTINCT user_id,chat_id FROM removed_analyzer_messages) erased
  WHERE c.user_id=erased.user_id AND c.id=erased.chat_id;
 ELSE RAISE EXCEPTION 'INVALID_CHAT_ERASURE_SOURCE';
 END IF;
 RETURN NULL;
END $$;
ALTER FUNCTION finance.advance_analyzer_chat_erasure_revision() OWNER TO analyzer_erasure_writer;
REVOKE ALL ON FUNCTION finance.guard_analyzer_chat_erasure_revision(),
 finance.advance_analyzer_chat_erasure_revision() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
CREATE TRIGGER after_erased_messages AFTER DELETE ON finance.analyzer_message
 REFERENCING OLD TABLE AS removed_analyzer_messages FOR EACH STATEMENT
 EXECUTE FUNCTION finance.advance_analyzer_chat_erasure_revision();
CREATE TRIGGER after_truncated_messages AFTER TRUNCATE ON finance.analyzer_message
 FOR EACH STATEMENT EXECUTE FUNCTION finance.advance_analyzer_chat_erasure_revision();
