-- Exact verified synthetic chat, never the owner's other chat contents. In one
-- repeatable statement for operator evidence and atomic server-side retirement.
WITH scope AS (SELECT $1::text AS u,$2::uuid AS c,$3::uuid AS e,$4::uuid AS r)
SELECT jsonb_build_object(
 'chat',(SELECT jsonb_build_object('id',id,'epoch',epoch,'title',title,'pinned',pinned,'erasure',erasure_revision::text,
    'created',extract(epoch FROM created_at)::text,'modified',extract(epoch FROM modified_at)::text)
    FROM finance.analyzer_chat,scope WHERE user_id=u AND id=c),
 'taskCount',(SELECT count(*) FROM finance.analyzer_task_request,scope WHERE user_id=u AND chat_id=c),
 'sameFinalTransaction',(SELECT t.xmin=h.xmin FROM finance.analyzer_chat h JOIN finance.analyzer_task_request t
      ON (h.user_id,h.id,h.epoch)=(t.user_id,t.chat_id,t.chat_epoch),scope WHERE h.user_id=u AND h.id=c AND t.id=r),
 'messageCount',(SELECT count(*) FROM finance.analyzer_message,scope WHERE user_id=u AND chat_id=c),
 'task',(SELECT jsonb_build_object('id',id,'generation',generation,'state',state,'body',request->'body','project',request#>>'{binding,project}','grant',request#>>'{binding,diagnostic}','reply',reply)
    FROM finance.analyzer_task_request,scope WHERE user_id=u AND chat_id=c AND chat_epoch=e AND id=r),
 'message',(SELECT jsonb_build_object('id',id,'action',action_id,'question',question,'answer',answer,'request',request)
    FROM finance.analyzer_message,scope WHERE user_id=u AND chat_id=c AND id=r),
 'receiptHash',(SELECT encode(sha256(convert_to(a.receipt::text,'UTF8')),'hex') FROM finance.assistant_run a,scope WHERE a.user_id=u AND a.request_id=r),
 'receipt',(SELECT a.receipt FROM finance.assistant_run a,scope WHERE a.user_id=u AND a.request_id=r),
 'commercial',jsonb_build_object(
    'cost',COALESCE((SELECT jsonb_agg(jsonb_build_object('project',project_id,'step',step,'state',state,'reserved',reserved_atoms::text,
       'spent',settled_atoms::text,'input',reported_input_tokens,'output',reported_output_tokens,'model',reported_model_version,
       'quoted',quoted_model_version,'price',price->>'version') ORDER BY step)
       FROM commerce.ai_cost_reservation,scope WHERE user_id=u AND request_id=r),'[]'::jsonb),
    'dispatch',COALESCE((SELECT jsonb_agg(jsonb_build_object('step',step,'state',state,'usage',usage_state) ORDER BY step)
       FROM commerce.analyzer_request,scope WHERE user_id=u AND request_id=r),'[]'::jsonb),
    'units',COALESCE((SELECT jsonb_agg(jsonb_build_object('units',units,'provider',provider,'model',model))
       FROM commerce.analyzer_usage,scope WHERE user_id=u AND request_id=r),'[]'::jsonb)))::text AS evidence
