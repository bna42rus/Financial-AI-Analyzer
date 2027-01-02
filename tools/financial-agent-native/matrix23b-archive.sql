-- Trusted, pinned local owner action. The substituted argument is hexadecimal
-- JSON only. No raw caller SQL. The native campaign flock is already held.
BEGIN;
SET LOCAL lock_timeout='8s'; SET LOCAL statement_timeout='35s'; SET LOCAL search_path=pg_catalog,pg_temp;
CREATE TEMP TABLE m23_input ON COMMIT DROP AS SELECT convert_from(decode('__PAYLOAD_HEX__','hex'),'UTF8')::jsonb v;
CREATE TEMP TABLE m23_selected(ds text,chat uuid PRIMARY KEY) ON COMMIT DROP;
DO $m23$
DECLARE root jsonb; d text; u text; g uuid; rev bigint; n int; want int; taken int; changed int; prior int;
BEGIN
 IF current_database()<>'finance_staging' OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) THEN RAISE EXCEPTION 'AGENT_MATRIX_STAGING_REQUIRED';END IF;
 SELECT v INTO STRICT root FROM m23_input;
 IF root->>'version' IS DISTINCT FROM 'matrix23b/1' OR (SELECT count(DISTINCT value) FROM jsonb_each_text(root->'owners'))<>3
 OR jsonb_array_length(root->'chats') NOT BETWEEN 1 AND 600 THEN RAISE EXCEPTION 'AGENT_MATRIX_ARCHIVE_INPUT';END IF;
 FOR d IN SELECT unnest(ARRAY['goal_history','standard_ledger','credit_ledger']) LOOP
  u:=root->'owners'->>d; g:=(root->'seals'->d->>'generation')::uuid;rev:=(root->'seals'->d->>'revision')::bigint;
  IF u IS NULL OR g IS NULL OR rev IS NULL OR NOT EXISTS(SELECT FROM finance.workspace w WHERE w.user_id=u AND w.generation=g AND w.revision=rev FOR UPDATE)
     OR NOT EXISTS(SELECT FROM commerce.account_directory q WHERE q.user_id=u AND q.status='active')
     OR EXISTS(SELECT FROM finance.analyzer_task_request t WHERE t.user_id=u AND t.state='pending')
     OR EXISTS(SELECT FROM commerce.ai_cost_reservation c WHERE c.user_id=u AND c.state IN ('reserved','unknown'))
  THEN RAISE EXCEPTION 'AGENT_MATRIX_ARCHIVE_SCOPE_CHANGED'; END IF;
  SELECT count(*) INTO n FROM finance.active_analyzer_chat WHERE user_id=u;
  want:=CASE d WHEN 'standard_ledger' THEN 9 WHEN 'credit_ledger' THEN 7 ELSE 2 END;
  IF n>100 OR d='goal_history' AND 100-n<want THEN RAISE EXCEPTION 'AGENT_CHAT_CAPACITY_REQUIRED';END IF;
  SELECT count(*) INTO prior FROM finance.diagnostic_chat_archive a WHERE a.user_id=u;
  IF prior>(CASE WHEN d='goal_history' THEN 0 ELSE want END) THEN RAISE EXCEPTION 'AGENT_MATRIX_ARCHIVE_CHANGED';END IF;
  want:=greatest(0,n+want-100);
  IF want=0 THEN CONTINUE;END IF;
  IF d='goal_history' OR prior+want>(CASE WHEN d='standard_ledger' THEN 9 ELSE 7 END) THEN RAISE EXCEPTION 'AGENT_MATRIX_ARCHIVE_SCOPE_CHANGED';END IF;
  WITH supplied AS (SELECT h.* FROM jsonb_to_recordset(root->'chats') h(ds text,owner text,chat uuid,epoch uuid,run uuid,campaign uuid,rel text,ids uuid[]) WHERE h.ds=d AND h.owner=u),
  clean AS (SELECT h.*,c.created_at FROM supplied h JOIN finance.analyzer_chat c ON (c.user_id,c.id,c.epoch)=(u,h.chat,h.epoch)
   WHERE c.title='Новый диалог' AND NOT c.pinned AND c.erasure_revision=0 AND cardinality(h.ids)>0
    AND NOT EXISTS(SELECT FROM finance.diagnostic_chat_archive a WHERE (a.user_id,a.chat_id)=(u,c.id))
    AND (SELECT count(*) FROM finance.analyzer_task_request t WHERE t.user_id=u AND t.chat_id=c.id)=cardinality(h.ids)
    AND (SELECT count(*) FROM finance.analyzer_message m WHERE m.user_id=u AND m.chat_id=c.id)=cardinality(h.ids)
    AND NOT EXISTS(SELECT FROM unnest(h.ids) i LEFT JOIN finance.analyzer_task_request t ON t.user_id=u AND t.id=i
     LEFT JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
     LEFT JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(t.user_id,t.id)
     WHERE t.chat_id IS DISTINCT FROM h.chat OR t.chat_epoch IS DISTINCT FROM h.epoch OR t.generation IS DISTINCT FROM g OR t.state IS DISTINCT FROM 'completed'
      OR t.request#>>'{binding,run}' IS DISTINCT FROM h.run::text OR t.request#>>'{binding,campaign}' IS DISTINCT FROM h.campaign::text
      OR m.id IS NULL OR m.action_id IS NOT NULL OR m.answer ? 'proposal' OR m.answer IS DISTINCT FROM t.reply->'answer' OR s.receipt#>'{result,answer}' IS DISTINCT FROM m.answer
      OR s.workflow IS DISTINCT FROM 'cashneuro-agent/1')
   ORDER BY c.created_at,c.id LIMIT want),
  added AS (INSERT INTO finance.diagnostic_chat_archive(user_id,chat_id,chat_epoch,run_id,campaign_id,release_sha,archive_lane)
   SELECT u,chat,epoch,run,campaign,rel,'matrix23b' FROM clean RETURNING chat_id)
  INSERT INTO m23_selected SELECT d,chat_id FROM added;
  GET DIAGNOSTICS changed=ROW_COUNT;
  IF changed<>want THEN RAISE EXCEPTION 'AGENT_INSUFFICIENT_COMPLETED_SYNTHETIC_CHATS';END IF;
 END LOOP;
END $m23$;
SELECT json_build_object('standard_ledger',coalesce((SELECT json_agg(chat ORDER BY chat) FROM m23_selected WHERE ds='standard_ledger'),'[]'::json),
 'credit_ledger',coalesce((SELECT json_agg(chat ORDER BY chat) FROM m23_selected WHERE ds='credit_ledger'),'[]'::json));
COMMIT;
