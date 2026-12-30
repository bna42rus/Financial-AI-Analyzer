-- Opt-in private request inspection. Never added to public or aggregate diagnostics.
CREATE FUNCTION control.analyzer_review_authenticated(actor text,sid text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM control.auth_session s
 JOIN control.auth_user u ON u.id=s.user_id JOIN control.security_state st ON st.user_id=s.user_id
 JOIN control.session_proof p ON (p.session_id,p.user_id)=(s.id,s.user_id)
 WHERE s.id=sid AND s.user_id=actor AND s.expires_at>statement_timestamp() AND u.email_verified
 AND u.two_factor_enabled AND st.status='active' AND p.level='admin' AND p.epoch=st.epoch)
$$;
CREATE FUNCTION control.analyzer_review_text(v text,n int) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT regexp_replace(regexp_replace(left(v,n),'(Bearer[[:space:]]+|sk-)[A-Za-z0-9._+/=-]{12,}','[скрыто]','gi'),
 '(password|пароль|api[_-]?key|access[_-]?token|authorization)[[:space:]]*[:=][[:space:]]*[^[:space:],;]+','[скрыто]','gi')||CASE WHEN length(v)>n THEN '… [фрагмент]' ELSE '' END
$$;
CREATE FUNCTION control.analyzer_review_array(v jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT CASE WHEN jsonb_typeof(v)='array' THEN v ELSE '[]'::jsonb END $$;
-- Only the public action dialect, never hidden reasoning or provider envelope.
CREATE FUNCTION control.analyzer_review_projection(v jsonb,depth int DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
DECLARE o jsonb; k text; val jsonb;
BEGIN
 IF depth>7 OR octet_length(v::text)>65536 THEN RETURN '"[слишком большой фрагмент]"'::jsonb; END IF;
 CASE jsonb_typeof(v)
 WHEN 'object' THEN
  -- Some provider dialects can encode hidden segments as {type,text}, not
  -- just as a forbidden key. They are never public content of this card.
  IF lower(coalesce(v->>'type','')) IN ('reasoning','thinking','redacted_thinking','analysis','reasoning_content','scratchpad','system_prompt') OR lower(coalesce(v->>'role','')) IN ('system','developer','tool') THEN RETURN '"[служебный фрагмент скрыт]"'::jsonb; END IF;
  o:='{}';
  FOR k,val IN SELECT key,value FROM jsonb_each(v) WHERE key=ANY(ARRAY[
   'version','kind','type','text','action','intent','relevance','parameters','field','op','expression','value','binding','mode','question','options',
   'metric','grouping','comparison','conditions','presentation','detail','format','from','through','period','amountFrom','amountThrough','bankId',
   'calculator','edits','plan','changes','decision','covered','quote','explanation','answer','advice','limitation','next','ask','show','parts','segments',
   'blocks','sourceRefs','nextSteps','unresolved','calls','tool','args','bindings','targetField','ref','factRef','subjectRef','scopeRef','as','after',
   'capitalization','principalRubles','amountRubles','months','monthsToPayoff','targetRubles','initialRubles','monthlyAdditionRubles','annualRatePercent','ratePercent','periodMonths','paymentRubles','priceRubles','downPaymentRubles','monthlyIncomeRubles','monthlyExpensesRubles','formula','formulaOutput','variables','unit','label','fresh','evidence','id','measure','topic','product','window','left','right','result','recommendation','assumption','limit']) LOOP
    o:=o||jsonb_build_object(k,control.analyzer_review_projection(val,depth+1));
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(v) vkey WHERE NOT o ? vkey) THEN o:=o||'{"_omittedFields":true}'::jsonb; END IF;
  RETURN o;
 WHEN 'array' THEN RETURN (SELECT coalesce(jsonb_agg(control.analyzer_review_projection(x,depth+1) ORDER BY i),'[]'::jsonb) FROM jsonb_array_elements(v) WITH ORDINALITY AS a(x,i) WHERE i<=32);
 WHEN 'string' THEN RETURN to_jsonb(control.analyzer_review_text(v#>>'{}',3200));
 ELSE RETURN v;
 END CASE;
END $$;
CREATE INDEX analyzer_task_review_cursor ON finance.analyzer_task_request(created_at DESC,id DESC,user_id DESC);
CREATE INDEX analyzer_message_review_cursor ON finance.analyzer_message(created_at DESC,id DESC,user_id DESC);
CREATE FUNCTION control.analyzer_review_page(actor text,sid text,days int,before_at timestamptz,before_id uuid,before_owner text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT control.analyzer_review_authenticated(actor,sid) OR days NOT IN (1,7,30) OR days IS NULL OR
 NOT ((before_at IS NULL AND before_id IS NULL AND before_owner IS NULL) OR (before_at IS NOT NULL AND before_id IS NOT NULL AND before_owner IS NOT NULL)) THEN RAISE EXCEPTION 'ADMIN_REVIEW_DENIED';END IF;
 -- Bound the work BEFORE excluding duplicate task/message rows. The cursor
 -- denotes the last scanned row (not the last visible one); no legacy entry
 -- can disappear merely because a page contained modern duplicate messages.
 RETURN (WITH scanned AS MATERIALIZED(SELECT * FROM (
 (SELECT 0 AS lane,t.user_id,t.id,t.created_at,t.state FROM finance.analyzer_task_request t
  WHERE t.created_at BETWEEN statement_timestamp()-make_interval(days=>days) AND statement_timestamp()
  AND (before_at IS NULL OR (t.created_at,t.id,t.user_id)<(before_at,before_id,before_owner)) ORDER BY created_at DESC,id DESC,user_id DESC LIMIT 26)
 UNION ALL
 (SELECT 1 AS lane,m.user_id,m.id,m.created_at,'completed'::text FROM finance.analyzer_message m
  WHERE m.created_at BETWEEN statement_timestamp()-make_interval(days=>days) AND statement_timestamp()
  AND (before_at IS NULL OR (m.created_at,m.id,m.user_id)<(before_at,before_id,before_owner)) ORDER BY created_at DESC,id DESC,user_id DESC LIMIT 26)
 ) both_rows ORDER BY created_at DESC,id DESC,user_id DESC,lane LIMIT 26),
 cut AS MATERIALIZED(SELECT *,jsonb_build_object('owner',user_id,'request',id,'at',to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) AS marker FROM scanned ORDER BY created_at DESC,id DESC,user_id DESC,lane LIMIT 25),
 visible AS (SELECT * FROM cut c WHERE lane=0 OR NOT EXISTS(SELECT 1 FROM finance.analyzer_task_request t WHERE (t.user_id,t.id)=(c.user_id,c.id)))
 SELECT jsonb_build_object('hasMore',(SELECT count(*)>25 FROM scanned),'nextCursor',(SELECT marker FROM cut ORDER BY created_at,id,user_id,lane DESC LIMIT 1),
  'rows',coalesce(jsonb_agg(q.marker||jsonb_build_object('state',q.state,'notes',coalesce(jsonb_array_length(control.analyzer_review_array(a.receipt#>'{result,timings,agent,reviewNotes}')),0),'issues',coalesce(jsonb_array_length(control.analyzer_review_array(a.receipt#>'{result,timings,agent,actionIssues}')),0)) ORDER BY q.created_at DESC,q.id DESC,q.user_id DESC),'[]'::jsonb))
 FROM visible q LEFT JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id));

END $$;
CREATE FUNCTION control.analyzer_review_detail(actor text,sid text,owner_key text,request_key uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v jsonb;
BEGIN
 IF NOT control.analyzer_review_authenticated(actor,sid) THEN RAISE EXCEPTION 'ADMIN_REVIEW_DENIED';END IF;
 SELECT jsonb_build_object('request',t.id,'at',t.created_at,'state',t.state,'receipt',a.request_id IS NOT NULL,
 'question',control.analyzer_review_text(coalesce(m.question,t.request#>>'{body,text}',t.request->>'text'),12000),
 'answer',control.analyzer_review_text(coalesce(m.answer->>'text',t.reply#>>'{answer,text}'),24000),
 'published',m.id IS NOT NULL,'origin',a.receipt#>>'{result,timings,agent,answerOrigin}',
 'calls',(SELECT coalesce(jsonb_agg(jsonb_build_object('step',i-1,'phase',left(c->>'phase',60),'state',left(c->>'state',60),'code',left(c->>'code',100),
 'value',control.analyzer_review_projection(c->'value')) ORDER BY i),'[]'::jsonb) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.receipt->'calls')='array' THEN a.receipt->'calls' ELSE '[]' END) WITH ORDINALITY z(c,i) WHERE i<=16),
 'notes',(SELECT coalesce(jsonb_agg(jsonb_build_object('step',n->'step','code',left(n->>'code',100),'path',left(n->>'path',140)) ORDER BY i),'[]'::jsonb) FROM jsonb_array_elements(control.analyzer_review_array(a.receipt#>'{result,timings,agent,reviewNotes}')) WITH ORDINALITY z(n,i) WHERE i<=64),
 'errors',(SELECT coalesce(jsonb_agg(jsonb_build_object('step',n->'step','code',left(n->>'code',100),'path',left(n->>'path',140)) ORDER BY i),'[]'::jsonb) FROM jsonb_array_elements(control.analyzer_review_array(a.receipt#>'{result,timings,agent,actionIssues}')) WITH ORDINALITY z(n,i) WHERE i<=64))
 INTO v FROM finance.analyzer_task_request t LEFT JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
 LEFT JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
 WHERE t.user_id=owner_key AND t.id=request_key;
 IF v IS NULL THEN
  -- Historic direct-query messages have no task/assistant receipt. Do not
  -- fabricate a model response or infer that a missing receipt means zero cost.
  SELECT jsonb_build_object('request',m.id,'at',m.created_at,'state','completed','receipt',false,'question',control.analyzer_review_text(m.question,12000),
   'answer',control.analyzer_review_text(m.answer->>'text',24000),'published',true,'origin',null,'calls','[]'::jsonb,'notes','[]'::jsonb,'errors','[]'::jsonb)
  INTO v FROM finance.analyzer_message m WHERE m.user_id=owner_key AND m.id=request_key;
 END IF;
 RETURN v;
END $$;
REVOKE ALL ON FUNCTION control.analyzer_review_array(jsonb),control.analyzer_review_authenticated(text,text),control.analyzer_review_text(text,int),control.analyzer_review_projection(jsonb,int),control.analyzer_review_page(text,text,int,timestamptz,uuid,text),control.analyzer_review_detail(text,text,text,uuid) FROM PUBLIC,finance_api,mail_finance,mail_control,control_api;
GRANT EXECUTE ON FUNCTION control.analyzer_review_page(text,text,int,timestamptz,uuid,text),control.analyzer_review_detail(text,text,text,uuid) TO control_api;
