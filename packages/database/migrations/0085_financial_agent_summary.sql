-- Aggregate counters only. No chat, owner, text, URL, source handles or trace
-- payload are disclosed to control_api; its ordinary endpoint still checks admin.
CREATE FUNCTION control.financial_agent_summary(p_days integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
WITH recent AS MATERIALIZED(
 SELECT t.state,t.reply#>>'{answer,advice,status}' AS answer_status,
        CASE WHEN jsonb_typeof(a.receipt->'toolSteps')='array' THEN a.receipt->'toolSteps' ELSE '[]' END AS tools
 FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(t.user_id,t.id)
 WHERE a.workflow='cashneuro-agent/1' AND t.created_at>=statement_timestamp()-make_interval(days=>greatest(1,least(30,coalesce(p_days,7))))
 AND t.created_at<=statement_timestamp() ORDER BY t.created_at DESC,t.id LIMIT 5001
), bounded AS MATERIALIZED(SELECT * FROM recent LIMIT 5000),
 steps AS MATERIALIZED(SELECT x FROM bounded b CROSS JOIN LATERAL jsonb_array_elements(b.tools) x)
SELECT jsonb_build_object('runs',count(*) FILTER(WHERE answer_status IS NOT NULL OR jsonb_array_length(tools)>0),
 'complete',count(*) FILTER(WHERE answer_status='complete'),'partial',count(*) FILTER(WHERE answer_status='partial'),
 'clarify',count(*) FILTER(WHERE answer_status='clarify'),'unavailable',count(*) FILTER(WHERE answer_status='unavailable'),
 'finishedTools',(SELECT count(*) FROM steps WHERE x->>'state'='done'),
 'sourceProblems',(SELECT count(*) FROM steps WHERE x#>>'{payload,result,toolId}' IN ('sources.reference','sources.search','sources.read')
 AND x#>>'{payload,result,status}' IN ('failed','unavailable','denied')),
 'truncated',(SELECT count(*)>5000 FROM recent)) FROM bounded
$$;
REVOKE ALL ON FUNCTION control.financial_agent_summary(integer) FROM PUBLIC,finance_api,mail_finance,mail_control;
GRANT EXECUTE ON FUNCTION control.financial_agent_summary(integer) TO control_api;
