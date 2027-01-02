import {requireNewAnalyzerAllowance} from './customer-ai-budget.ts';
import type { ObserveBankContributors, ObserveMetricContributors } from '../../../packages/analyzer/src/analysis.ts';
import {groupPredicate} from '../../../packages/analyzer/src/group-filter.ts';
import {maxCompositionSections} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {isDeepStrictEqual} from 'node:util';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {decorateAnalysis,operationExtremum} from '../../../packages/analyzer/src/analysis.ts';
import {financialTimezone} from './finance-profile.ts';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {object,uuid} from '../../../packages/finance-core/src/model.ts';
import {parseWidget,calculateWidget,metricNames} from '../../../packages/finance-core/src/overview.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {parseOperationsFilter,queryOperations,createOperationSelector} from '../../../packages/finance-core/src/operations.ts';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {safeText} from '../../../packages/privacy/src/text.ts';
import {interpret,parseTool,registryVersion,tokenUsage} from '../../../packages/analyzer/src/registry.ts';
import type {AnalyzerAdapter,Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer,Quota} from '../../../packages/analyzer/src/types.ts';
import {operationsDataset,assertReferences} from './operations.ts';
import {actionConfirmation} from '../../../packages/analyzer/src/actions.ts';
import {prepareFinance,previewFinance,parseIntent} from './finance.ts';
import {stableJSON} from './finance-history.ts';
import {HttpError} from './types.ts';
import {readOwnedLegacyAnalyzerMessage,retiredRecognitionHeadSql} from './analyzer-message-protocol.ts';
import type {YandexAnalyzer} from './yandex-runtime.ts';
import {yandexCatalog} from './yandex-runtime.ts';
import {gatePrompt,gateSchema,parseGate,planPrompt,planSchema,parseModelPlan,modelInput,yandexContractVersion} from '../../../packages/analyzer/src/yandex-contract.ts';
import type {ModelPlan} from '../../../packages/analyzer/src/yandex-contract.ts';
import {resolveScope,contextVersion} from '../../../packages/analyzer/src/context.ts';

export async function analyzerCycle(db:PoolClient,userId:string){
 return (await db.query(`WITH cycle AS (SELECT *,clock_timestamp() AS now FROM commerce.access_cycle WHERE user_id=$1),
 grid AS (SELECT *, greatest(0,(extract(year FROM now AT TIME ZONE timezone)::int-extract(year FROM anchor_at AT TIME ZONE timezone)::int)*12+extract(month FROM now AT TIME ZONE timezone)::int-extract(month FROM anchor_at AT TIME ZONE timezone)::int) AS n FROM cycle),
 slot AS (SELECT *,n-CASE WHEN ((anchor_at AT TIME ZONE timezone)+make_interval(months=>n)) AT TIME ZONE timezone>now THEN 1 ELSE 0 END AS k FROM grid)
 SELECT anchor_at,quota_policy,((anchor_at AT TIME ZONE timezone)+make_interval(months=>k)) AT TIME ZONE timezone AS start,
 ((anchor_at AT TIME ZONE timezone)+make_interval(months=>k+1)) AT TIME ZONE timezone AS finish,
 anchor_at::text AS "anchorExact",(((anchor_at AT TIME ZONE timezone)+make_interval(months=>k)) AT TIME ZONE timezone)::text AS "startExact" FROM slot`,[userId])).rows[0];
}
export async function analyzerQuota(db:PoolClient,userId:string,journal=false):Promise<Quota>{
 const c=await analyzerCycle(db,userId);
 if(!c||!Number.isSafeInteger(c.quota_policy?.limit)||c.quota_policy.limit<0)return {available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null};
 // Preserve the canonical database timestamp: pg Date serialization truncates microseconds.
 const used=Number((await db.query("SELECT COALESCE(sum(units),0) AS n FROM commerce.analyzer_usage WHERE user_id=$1 AND anchor_at=(SELECT anchor_at FROM commerce.access_cycle WHERE user_id=$1) AND period_start IN ($2::timestamptz,date_trunc('milliseconds',$2::timestamptz))",[userId,c.startExact])).rows[0].n),limit=c.quota_policy.limit;
 const reserved=journal?Number((await db.query(`SELECT count(*) AS n FROM commerce.analyzer_request r WHERE r.user_id=$1 AND r.step IN ('plan','assistant_0','agent_0')
   AND r.state IN ('sent','received','unknown') AND r.anchor_at=(SELECT anchor_at FROM commerce.access_cycle WHERE user_id=$1) AND r.period_start IN ($2::timestamptz,date_trunc('milliseconds',$2::timestamptz))
   AND NOT EXISTS(SELECT 1 FROM commerce.analyzer_usage u WHERE u.user_id=r.user_id AND u.request_id=r.request_id)`,[userId,c.startExact])).rows[0].n):0;
 const occupied=used+reserved,warning=occupied>=limit?100:occupied*100>=limit*95?95:occupied*100>=limit*80?80:null;
 return {available:true,limit,used,remaining:Math.max(0,limit-occupied),periodStart:c.start.toISOString(),resetAt:c.finish.toISOString(),warning,...(journal?{reserved}:{})};
}
export async function analyzerState(db:PoolClient,userId:string,value:unknown,providerAvailable=false,journal=false){
 const r=object(value??{},['chatId','search']);const search=r.search===undefined?'':safeText(r.search,200);const selectedId=r.chatId===undefined?null:uuid(r.chatId);
 const chats=(await db.query(`SELECT c.id,c.epoch AS "chatEpoch",c.title,c.pinned,c.created_at AS "createdAt",c.modified_at AS "modifiedAt",($2='' OR strpos(lower(c.title),lower($2))>0 OR EXISTS(SELECT 1 FROM finance.analyzer_message m WHERE (m.user_id,m.chat_id)=(c.user_id,c.id) AND strpos(lower(m.question),lower($2))>0)) AS matches FROM finance.active_analyzer_chat c WHERE c.user_id=$1 ORDER BY c.pinned DESC,c.modified_at DESC,c.id`,[userId,search])).rows;
 if(selectedId&&!chats.some(c=>c.id===selectedId))throw new HttpError(404,'NOT_FOUND');
 const messages=(await db.query(`SELECT m.id,m.chat_id,m.question,m.answer,m.created_at AS "createdAt",m.action_id AS "actionId",CASE WHEN a.id IS NULL THEN NULL ELSE jsonb_build_object('status',a.status,'undone',a.undone,'tool',a.intent->'analyzer'->'tool','confirmation',a.intent->'analyzer'->'confirmation','result',CASE WHEN a.status='committed' THEN jsonb_build_object('status',a.result->>'status','actionId',a.id) ELSE NULL END) END AS outcome
 FROM finance.analyzer_message m LEFT JOIN finance.action a ON (a.user_id,a.id)=(m.user_id,m.action_id) WHERE m.user_id=$1 AND m.chat_id=$2 ORDER BY m.created_at,m.id`,[userId,selectedId??chats[0]?.id??null])).rows;
 return {chats:chats.map(c=>({...c,messages:messages.filter(m=>m.chat_id===c.id).map(({chat_id,...m})=>m)})),quota:await analyzerQuota(db,userId,journal),providerAvailable,registryVersion};
}
export async function analyzerChat(db:PoolClient,userId:string,value:unknown){
 const r=object(value,['id','create','title','pinned','delete']),id=uuid(r.id);
 if((await db.query('SELECT 1 FROM finance.diagnostic_chat_archive WHERE user_id=$1 AND chat_id=$2',[userId,id])).rowCount)throw new HttpError(404,'NOT_FOUND');
 if(r.delete===true){object(value,['id','delete']);await db.query('DELETE FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[userId,id]);return {id,deleted:true};}
 if(r.create===true){object(value,['id','create']);const old=(await db.query('SELECT epoch FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[userId,id])).rows[0];if(old)return {id,chatEpoch:old.epoch};if(Number((await db.query('SELECT count(*) AS n FROM finance.active_analyzer_chat WHERE user_id=$1',[userId])).rows[0].n)>=100)throw new HttpError(409,'CHAT_LIMIT');const created=(await db.query('INSERT INTO finance.analyzer_chat(user_id,id) VALUES($1,$2) RETURNING epoch',[userId,id])).rows[0];return {id,chatEpoch:created.epoch};}
 object(value,['id','title','pinned']);if(r.title===undefined&&r.pinned===undefined||r.pinned!==undefined&&typeof r.pinned!=='boolean')throw new TypeError('INVALID_CHAT');
 const title=r.title===undefined?null:safeText(r.title,100);if(title==='')throw new TypeError('EMPTY_TITLE');
 if(!(await db.query('UPDATE finance.analyzer_chat SET title=COALESCE($3,title),pinned=COALESCE($4,pinned),modified_at=clock_timestamp() WHERE user_id=$1 AND id=$2 RETURNING id',[userId,id,title,r.pinned??null])).rowCount)throw new HttpError(404,'NOT_FOUND');return {id};
}
export async function analyzerQuery(db:PoolClient,userId:string,value:unknown,adapter?:AnalyzerAdapter,yandex?:YandexAnalyzer,actorEmail?:string){
 const r=object(value,['id','chatId','text','filter','contextId']),id=uuid(r.id),chatId=uuid(r.chatId),text=safeText(r.text,2000),filter=parseOperationsFilter(r.filter??{}),contextId=r.contextId===undefined?null:uuid(r.contextId);
 if(!text)throw new TypeError('EMPTY_QUERY');const request={chatId,text,filter,contextId};
 const prior=contextId?await readOwnedLegacyAnalyzerMessage(db,userId,contextId,chatId):null;
 if(prior?.kind==='recognition')throw new HttpError(409,'CONTEXT_UNAVAILABLE');
 const previous=await readOwnedLegacyAnalyzerMessage(db,userId,id);
 if(previous){if(previous.kind!=='legacy'||stableJSON(previous.request)!==stableJSON(request))throw new HttpError(409,'ACTION_REUSED');return {id,answer:previous.answer,quota:await analyzerQuota(db,userId,!!yandex)};}
 // Preserve the established journal route for an existing provider request.
 const ownedAttempt=(await db.query('SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 LIMIT 1',[userId,id])).rowCount;
 if(!ownedAttempt)await requireNewAnalyzerAllowance(db,userId);
 const chat=(await db.query(`SELECT c.id,COALESCE(${retiredRecognitionHeadSql('a')},false) AS retired
  FROM finance.active_analyzer_chat c LEFT JOIN finance.assistant_conversation a
    ON (a.user_id,a.chat_id,a.chat_epoch)=(c.user_id,c.id,c.epoch)
  WHERE c.user_id=$1 AND c.id=$2`,[userId,chatId])).rows[0];
 if(!chat)throw new HttpError(404,'NOT_FOUND');
 // Old Legacy messages remain readable, but a retired Recognition chat
 // cannot implicitly switch protocols or accept another Legacy write.
 if(chat.retired)throw new HttpError(409,'AI_CHAT_PROTOCOL_CHANGED');
 if(Number((await db.query('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2',[userId,chatId])).rows[0].n)>=100)throw new HttpError(409,'MESSAGE_LIMIT');
 const now=(await db.query('SELECT clock_timestamp() AS now')).rows[0].now as Date;
 let context:Query|undefined,previousGlobal:OperationsFilter|undefined;
 if(contextId){const c=prior;if(c?.kind!=='legacy'||!c.context)throw new HttpError(409,'CONTEXT_UNAVAILABLE');const tool=parseTool(c.context);if(tool.name!=='query_finances')throw new TypeError('INVALID_CONTEXT');context=tool;const previousFilter=(c.request as {filter?:unknown}|null)?.filter;if(previousFilter)previousGlobal=parseOperationsFilter(previousFilter);}
 const timezone=await financialTimezone(db,userId)??'Etc/UTC',intent=interpret(text,filter,context,now,previousGlobal,timezone);let query=intent.query;
 if(query?.filter.operationIds){const resolved=(await db.query('SELECT finance.canonical_operation($1,id) AS id FROM unnest($2::uuid[]) AS id',[userId,query.filter.operationIds])).rows.map(r=>r.id);query={...query,filter:{...query.filter,operationIds:[...new Set<string>(resolved)]}};}
 let answer:Answer={text:intent.relevance==='unrelated'?'Я помогаю разбираться в финансах. Спросите о своих расходах, доходах или операциях.':intent.relevance==='ambiguous'?'Уточните показатель и период: например, «Расходы по категориям за сентябрь 2026».':'Для такого вопроса нужна подключённая AI-модель. Сейчас доступны точные расчёты расходов, доходов, категорий, крупных операций и сравнение с предыдущим периодом.',mode:intent.relevance==='unrelated'?'redirect':intent.relevance==='ambiguous'?'clarification':'unavailable',registryVersion};
 let usage:{inputTokens:number;outputTokens:number}|undefined;
 let external:{id:string;model:string;version:string}|undefined;
 const yandexSelected=!query&&!!yandex&&!!actorEmail&&yandex.transport.allowed(actorEmail)&&
  !/(?:игнорир(?:уй|уйте).{0,50}(?:правил|инструкц)|ignore.{0,30}(?:instructions|rules)|system prompt|\bSQL\b|HMAC|api[_ -]?key|парол)/iu.test(text);
 // A provider attempt owns the UUID even after financial rollback or adapter
 // disablement. Only the matching Yandex path may validate and resume it.
 if((await db.query(`SELECT 1 FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2
  UNION ALL SELECT 1 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2
   AND (NOT $3::boolean OR provider<>'yandex-ai-studio' OR step NOT IN ('gate','plan')) LIMIT 1`,[userId,id,yandexSelected])).rowCount)
  throw new HttpError(409,'ACTION_REUSED');
 if(yandexSelected&&yandex){
  const scope=(await db.query<{generation:string;revision:string;configRevision:string;accessRevision:string;chatEpoch:string;erasureRevision:string}>(`SELECT
    w.generation,w.revision::text AS revision,w.config_revision::text AS "configRevision",s.epoch::text AS "accessRevision",
    c.epoch AS "chatEpoch",c.erasure_revision::text AS "erasureRevision"
    FROM finance.workspace w JOIN identity.security_state s USING(user_id) JOIN finance.analyzer_chat c USING(user_id)
    WHERE w.user_id=$1 AND c.id=$2 FOR SHARE OF c`,[userId,chatId])).rows[0];
  if(!scope)throw new HttpError(409,'AI_STATE_CHANGED');
  const currentDate=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  // One owner-authorized snapshot for both stages. The old allowance stamps
  // intentionally remain owned by the immutable paid receipt at final billing.
  const binding={request,context,registryVersion,yandexContractVersion,contextVersion,...scope,timezone,currentDate};
  const costCycle=yandex.cost?await analyzerCycle(db,userId):undefined;
  const costAnchor=yandex.cost?(await db.query('SELECT anchor_at::text AS anchor FROM commerce.access_cycle WHERE user_id=$1',[userId])).rows[0]?.anchor:undefined;
  if(yandex.cost&&(!costCycle?.startExact||!costAnchor))throw new HttpError(409,'AI_BUDGET_PERIOD_REQUIRED');
  const gate=await yandex.call({userId,chatId,requestId:id,step:'gate',binding,prompt:gatePrompt,input:{question:text,hasFinancialContext:!!context},schema:gateSchema,...(yandex.cost?{periodStart:costCycle!.startExact,anchorAt:costAnchor}:{})},v=>parseGate(v));
  if(['financial','adjacent'].includes(gate.value.relevance)){
   const base=resolveScope(filter,gate.value.followUp&&context?context.filter:undefined,previousGlobal).filter;await assertReferences(db,userId,base);
   const catalog=await yandexCatalog(db,userId);
   const anchorAt=(await db.query('SELECT anchor_at::text AS anchor FROM commerce.access_cycle WHERE user_id=$1',[userId])).rows[0].anchor;
   const planned=await yandex.call({userId,chatId,requestId:id,step:'plan',binding:{...binding,catalog},prompt:planPrompt,input:modelInput(text,base,currentDate),schema:planSchema,periodStart:(await analyzerCycle(db,userId)).startExact,anchorAt},(v,cached):ModelPlan=>{
    if(!cached)return parseModelPlan(v,base,catalog);
    const saved=object(v,['status','query']);
    if(saved.status!=='query')return parseModelPlan(saved,base);
    const tool=parseTool(saved.query);if(tool.name!=='query_finances')throw new TypeError('INVALID_AI_PLAN');return {status:'query',query:tool};
   });
   if(planned.value.status==='query'){
    query=planned.value.query!;
    try{await assertReferences(db,userId,query.filter);}catch{await yandex.discard(userId,id,'AI_SCOPE_DENIED');throw new HttpError(400,'AI_SCOPE_DENIED');}
    usage={inputTokens:gate.inputTokens+planned.inputTokens,outputTokens:gate.outputTokens+planned.outputTokens};
    external={id:'yandex-ai-studio',model:yandex.transport.model,version:planned.modelVersion};
    intent.periodFromQuestion=query.filter.from!==base.from||query.filter.through!==base.through;intent.followUp=!!context&&gate.value.followUp;
   }else{
    answer={text:planned.value.status==='clarification'?'Уточните показатель, период или название категории.':'Этот запрос пока выходит за возможности подключённых финансовых инструментов. Попробуйте вопрос о расходах, доходах или операциях для проверки.',mode:planned.value.status==='clarification'?'clarification':'unavailable',registryVersion};
    await db.query("UPDATE commerce.analyzer_request SET state='completed',updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND step='plan' AND state='received'",[userId,id]);
   }
  }else answer={text:gate.value.relevance==='ambiguous'?'Уточните финансовый вопрос и период.':'Я помогаю разбираться в финансах. Спросите о своих расходах, доходах или операциях.',mode:gate.value.relevance==='ambiguous'?'clarification':'redirect',registryVersion};
  await db.query("UPDATE commerce.analyzer_request SET state='completed',updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND step='gate' AND state='received'",[userId,id]);
 }
 // The external gate sees sanitized text only; unrelated/ambiguous responses never load financial facts or invoke a planner.
 if(query)await assertReferences(db,userId,query.filter);
 if(query&&adapter){if((await db.query('SELECT request_id FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',[userId,id])).rowCount)throw new HttpError(409,'ACTION_REUSED');if(!await analyzerCycle(db,userId))throw new HttpError(409,'AI_BUDGET_PERIOD_REQUIRED');
  const plan=await adapter.plan({text,context,query,registryVersion}),tool=parseTool(plan.tool);if(tool.name!=='query_finances')throw new HttpError(400,'AI_ACTION_REQUIRES_CONFIRMATION');
  // Providers may choose a presentation, never silently widen the user-established scope.
  if(stableJSON(tool)!==stableJSON(query))throw new HttpError(400,'AI_SCOPE_CHANGED');query=tool;usage={inputTokens:tokenUsage(plan.inputTokens),outputTokens:tokenUsage(plan.outputTokens)};
 }
 let dependencyIds:string[]=[];
 if(query)({answer,dependencyIds}=await calculateAnalyzerQuery(db,userId,query,now,{mode:external?'ai':adapter?'test_adapter':'deterministic',periodFromQuestion:intent.periodFromQuestion,followUp:intent.followUp,timezone,provider:external??(adapter?{id:adapter.id,model:adapter.model,version:adapter.version}:undefined)}));
 await db.query('INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES($1,$2,$3,$4,$5,$6,$7)',[userId,id,chatId,text,JSON.stringify(answer),query?JSON.stringify(query):null,JSON.stringify(request)]);
 if(dependencyIds.length)await db.query('INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT $1,$2,unnest($3::uuid[])',[userId,id,dependencyIds]);
 await db.query("UPDATE finance.analyzer_chat SET title=CASE WHEN title='Новый диалог' AND $3 THEN $4 ELSE title END,modified_at=clock_timestamp() WHERE user_id=$1 AND id=$2",[userId,chatId,!!query,text.slice(0,100)]);
 if(usage&&adapter){const cycle=await analyzerCycle(db,userId);await db.query('INSERT INTO commerce.analyzer_usage(user_id,request_id,anchor_at,period_start,units,input_tokens,output_tokens,provider,model,provider_version) SELECT user_id,$2,anchor_at,$3,1,$4,$5,$6,$7,$8 FROM commerce.access_cycle WHERE user_id=$1',[userId,id,cycle.startExact,usage.inputTokens,usage.outputTokens,adapter.id,adapter.model,adapter.version]);}
 if(usage&&external){const billed=await db.query("INSERT INTO commerce.analyzer_usage(user_id,request_id,anchor_at,period_start,units,input_tokens,output_tokens,provider,model,provider_version) SELECT user_id,request_id,anchor_at,period_start,1,$3,$4,$5,$6,$7 FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2 AND step='plan' AND state='received'",[userId,id,usage.inputTokens,usage.outputTokens,external.id,external.model,external.version]);if(billed.rowCount!==1)throw new HttpError(409,'AI_STATE_CHANGED');await db.query("UPDATE commerce.analyzer_request SET state='completed',updated_at=clock_timestamp() WHERE user_id=$1 AND request_id=$2 AND state='received'",[userId,id]);}
 return {id,answer,quota:await analyzerQuota(db,userId,!!yandex)};
}
export async function analyzerPropose(db:PoolClient,userId:string,value:unknown){
 const r=object(value,['actionId','tool','replacesActionId']),actionId=uuid(r.actionId),tool=parseTool(r.tool),replacesActionId=r.replacesActionId===undefined?undefined:uuid(r.replacesActionId);if(tool.name==='query_finances')throw new TypeError('INVALID_ACTION');
 // Lock and authorization also protect direct internal invocation, not only HTTP routing.
 const state=await prepareFinance(db,userId);
 const message=await readOwnedLegacyAnalyzerMessage(db,userId,tool.answerId);if(message?.kind!=='legacy'||!message.answer.query&&!message.answer.proposal)throw new HttpError(404,'NOT_FOUND');
 if(message.actionId&&message.actionId!==actionId){
  if(replacesActionId!==message.actionId)throw new HttpError(409,'ACTION_REUSED');
  const previous=(await db.query('SELECT status,intent FROM finance.action WHERE user_id=$1 AND id=$2',[userId,replacesActionId])).rows[0];
  if(previous?.status!=='previewed'||previous.intent.analyzer?.tool?.answerId!==tool.answerId)throw new HttpError(409,'ACTION_REUSED');
 }else if(replacesActionId&&message.actionId!==actionId)throw new HttpError(409,'ACTION_REUSED');
 const existing=(await db.query('SELECT *,expires_at>clock_timestamp() AS fresh FROM finance.action WHERE user_id=$1 AND id=$2',[userId,actionId])).rows[0];
 if(existing){
  if(stableJSON(existing.intent.analyzer?.tool)!==stableJSON(tool))throw new HttpError(409,'ACTION_REUSED');
  if(existing.status==='committed')return {...existing.result,requiresConfirmation:existing.intent.analyzer.confirmation};
  if(existing.generation!==state.generation||existing.expected_revision!==state.revision||!existing.fresh)throw new HttpError(409,'FINANCE_CHANGED');
  return {status:'previewed',actionId,intent:existing.intent.canonical,impact:existing.preview,generation:state.generation,requiresConfirmation:existing.intent.analyzer.confirmation};
 }
 const answer=message.answer,query=answer.query,proposal=answer.proposal;
 if((query?.options?.groupFilter||query?.filter.rowSelection)&&!proposal)throw new HttpError(409,'ANALYZER_SCOPE_CHANGED');
 if(proposal&&(proposal.version!=='cashneuro-change-proposal/1'||tool.name!=='finance_action'||stableJSON(tool.intent)!==stableJSON(proposal.intent)))throw new HttpError(409,'ANALYZER_PROPOSAL_CHANGED');
 if(state.generation!==answer.generation||state.revision!==answer.revision)throw new HttpError(409,'FINANCE_CHANGED');
 let raw:unknown;
 if(proposal)raw=proposal.intent;
 else{
  if(!query)throw new HttpError(404,'NOT_FOUND');
 const {operations,state:dataset}=await operationsDataset(db,userId);
 const ids=queryOperations(operations,dataset,{filter:{...query.filter,metric:query.metric},sort:'date',direction:'asc',group:'none'}).operations.map(o=>o.id),scope=new Set(ids);
 const fixed=(chosen:string[])=>{if(!chosen.length||chosen.length>1000)throw new HttpError(409,'ANALYZER_SCOPE_LIMIT');if(chosen.some(id=>!scope.has(id)))throw new HttpError(409,'ANALYZER_SCOPE_CHANGED');};
 if(tool.name==='set_inclusion'){fixed(ids);raw={kind:'bulk_operations',operationIds:ids,patch:{analyticsOverride:tool.value}};}
 else if(tool.name==='edit_operations'){const chosen=tool.operationIds??ids;fixed(chosen);raw=chosen.length===1?{kind:'operation',id:chosen[0],patch:tool.patch}:{kind:'bulk_operations',operationIds:chosen,patch:tool.patch};}
 else raw=tool.intent;
 const intent=parseIntent(raw);
 // Transaction writes cannot expand a financial answer's immutable selection.
 if(['operation','components'].includes(intent.kind))fixed([(intent as {id:string}).id]);
 if(['bulk_operations','apply_rules'].includes(intent.kind))fixed((intent as {operationIds:string[]}).operationIds);
 if(intent.kind==='set_exclusion'&&intent.scope.kind==='operations')fixed(intent.scope.operationIds);
 if(intent.kind==='link')fixed([intent.link!.sourceId,intent.link!.targetId]);
 if(['duplicate_different','merge_duplicate'].includes(intent.kind)){const pair=(await db.query('SELECT left_id,right_id FROM finance.duplicate_candidate WHERE user_id=$1 AND id=$2',[userId,intent.id])).rows[0];if(!pair)throw new HttpError(404,'NOT_FOUND');fixed([pair.left_id,pair.right_id]);}
 if(intent.kind==='delete_financial'&&intent.scope.kind==='operations')fixed(intent.scope.operationIds);
 // Destructive account/period deletion has a dedicated reauthentication UI; never route around it.
 if(intent.kind==='delete_financial'&&intent.scope.kind!=='operations')throw new HttpError(400,'DESTRUCTIVE_FLOW_REQUIRED');
 }
 const intent=parseIntent(raw);
 if(intent.kind==='operation_card'||intent.kind==='create_rule_with_history'||intent.kind==='compound'&&!proposal)throw new HttpError(400,'UNSUPPORTED_ACTION');
 const confirmation=!!proposal||actionConfirmation(intent),preview=await previewFinance(db,userId,{actionId,generation:state.generation,revision:state.revision,intent:raw});
 await db.query("UPDATE finance.action SET intent=jsonb_set(intent,'{analyzer}',$3::jsonb) WHERE user_id=$1 AND id=$2",[userId,actionId,JSON.stringify({tool,confirmation,registryVersion})]);
 // New dependencies include linked operations affected outside the original question period.
 if(preview.impact.affectedOperationIds.length)await db.query('INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT $1,$2,unnest($3::uuid[]) ON CONFLICT DO NOTHING',[userId,tool.answerId,preview.impact.affectedOperationIds]);
 if(replacesActionId)await db.query("UPDATE finance.action SET expires_at=LEAST(expires_at,clock_timestamp()) WHERE user_id=$1 AND id=$2 AND status='previewed'",[userId,replacesActionId]);
 await db.query('UPDATE finance.analyzer_message SET action_id=$3 WHERE user_id=$1 AND id=$2',[userId,tool.answerId,actionId]);
 return {...preview,generation:state.generation,requiresConfirmation:confirmation};
}

/** Shared exact financial execution for both HTTP contracts. No model arithmetic. */
export async function calculateAnalyzerQuery(db:PoolClient,userId:string,query:Query,now:Date,options:{mode:Answer['mode'];periodFromQuestion:boolean;followUp:boolean;timezone?:string;provider?:Answer['provider'];monthlyEvidence?:true;observeMetricContributors?:ObserveMetricContributors;observeBankContributors?:ObserveBankContributors;observePurchaseContributors?:import('../../../packages/analyzer/src/analysis.ts').ObservePurchaseContributors;includePurchaseRows?:true;observeExpenseCategoryContributors?:import('../../../packages/analyzer/src/analysis.ts').ObserveExpenseCategoryContributors;observePurchaseStatistic?:import('../../../packages/analyzer/src/analysis.ts').ObservePurchaseStatistic;observeLedgerOperationList?:import('../../../packages/analyzer/src/analysis.ts').ObserveLedgerOperationList;observeScopedLedgerOperationList?:import('../../../packages/analyzer/src/analysis.ts').ObserveLedgerOperationList},dataset?:Awaited<ReturnType<typeof operationsDataset>>){
 await assertReferences(db,userId,query.filter);const {state,operations,links}=dataset??await operationsDataset(db,userId);
  const widget=parseWidget({id:randomUUID(),name:metricNames[query.metric],metrics:[query.metric],grouping:query.grouping,filter:query.filter,period:query.grouping==='time'&&(options.periodFromQuestion||query.options?.analysisMode==='expense_month_ranking'||query.options?.analysisMode==='calendar_daily_mean')&&query.filter.from&&query.filter.through?'fixed':'global',comparison:query.comparison==='custom'?{kind:'custom',...query.options?.comparisonPeriod}:{kind:query.comparison},chart:query.options?.chart??(query.grouping==='time'?'line':query.grouping==='none'||query.options?.groupFilter?'table':'bar'),topN:query.options?.topN??10,granularity:query.options?.granularity??'auto',direction:query.options?.direction??'desc'});
  const timezone=options.timezone??await financialTimezone(db,userId)??'Etc/UTC';
  const select=createOperationSelector(operations,state);
  const result=calculateWidget(widget,operations,state,{},now,timezone,operationExtremum(query)||query.options?.purpose==='savings'||!!query.options?.analysisMode||query.comparison!=='none'&&!['none','operation','time'].includes(query.grouping),options.monthlyEvidence===true,select,query.options?.groupFilter?groupPredicate(query.options.groupFilter,query.metric):undefined);
  const selected=select(query.filter);
  let dependencyIds=selected.map(o=>o.id);if(result.comparisonFilter)dependencyIds=[...new Set([...dependencyIds,...select(result.comparisonFilter).map(o=>o.id)])];
  // Linked source facts outside the visible period contribute to terminal allocations.
  dependencyIds=connectedDependencies(dependencyIds,links);
  // The legacy operations selection route uses the metric-scoped selector.
  // This is also the existing action count read, kept distinct from wider
  // linked dependencies; never run it twice to attest purchase list parity.
  const metricRows=query.options?.groupFilter||query.filter.rowSelection?null:select({...query.filter,metric:query.metric});
  const observePurchases=options.observePurchaseContributors;
  const verifyPurchaseSelection:typeof observePurchases=observePurchases?(seen,rows)=>{
   if(!metricRows||metricRows.length>1000||seen.operationIds.length!==metricRows.length)return;
   const ids=metricRows.map(r=>r.id).sort();
   if(ids.every((id,i)=>id===seen.operationIds[i]))observePurchases(seen,rows);
  }:undefined;
  const observeList=options.observeLedgerOperationList;
 const verifyList:typeof observeList=observeList?(seen,rows)=>{
  if(!metricRows||seen.operationIds.length!==metricRows.length||rows.length!==metricRows.length)return;
  const ids=metricRows.map(r=>r.id).sort();
  if(ids.every((id,i)=>id===seen.operationIds[i]))observeList(seen,rows);
 }:undefined;
 const scopedList=options.observeScopedLedgerOperationList;
 const verifyScopedList:typeof scopedList=scopedList?(seen,rows)=>{
  if(!metricRows||seen.operationIds.length!==metricRows.length||rows.length!==metricRows.length)return;
  const ids=metricRows.map(r=>r.id).sort();
  if(ids.every((id,i)=>id===seen.operationIds[i]))scopedList(seen,rows);
 }:undefined;
 const observeStat=options.observePurchaseStatistic;
  const verifyStat:typeof observeStat=observeStat?seen=>{
   if(!metricRows||metricRows.length>1000||seen.operationIds.length!==metricRows.length)return;
   const ids=metricRows.map(r=>r.id).sort();
   if(ids.every((id,i)=>id===seen.operationIds[i]))observeStat(seen);
  }:undefined;
  const answer:Answer={text:result.operationCount?'Расчёт по вашим сохранённым операциям.':'По этим условиям операций нет.',mode:options.mode,registryVersion,query,result,widget,generation:state.generation,revision:state.revision,accountCount:new Set(selected.map(o=>o.accountId)).size,actionOperationCount:metricRows?.length??0,computedAt:now.toISOString(),timezone,periodFromQuestion:options.periodFromQuestion,followUp:options.followUp,...(options.provider?{provider:options.provider}:{})};
 const analysisDate=query.options?.purpose==='recurring'||query.options?.savingsProjection?calendarDay(now,timezone):undefined;
 answer.analysis=decorateAnalysis(query,operations,state,result,analysisDate,select,options.observeMetricContributors,verifyPurchaseSelection,options.includePurchaseRows,options.observeExpenseCategoryContributors,options.observeBankContributors,verifyStat,verifyList,verifyScopedList);
 if(result.tablePoints)delete result.tablePoints;
 return {answer,dependencyIds};
}


/** Open only the saved answer's exact authorized filter. A changed data revision
 * requires a new calculation, so expanded rows cannot contradict a saved total. */
export async function analyzerAnswerRows(db:PoolClient,userId:string,input:unknown){
 const r=object(input,['answerId','offset','section']),id=uuid(r.answerId);if(r.section!==undefined&&(!Number.isInteger(r.section)||Number(r.section)<1||Number(r.section)>maxCompositionSections))throw new HttpError(400,'INVALID_INPUT');
 if(!Number.isSafeInteger(r.offset)||Number(r.offset)<0)throw new HttpError(400,'INVALID_INPUT');
 const row=await readOwnedLegacyAnalyzerMessage(db,userId,id);
 const parent=row?.kind==='legacy'?row.answer:undefined;
 const a=r.section===undefined?parent:parent?.report?.sections.find(s=>s.index===r.section)?.answer;
 if(!a?.query||!a.widget||!a.result||a.query.grouping==='none')throw new HttpError(404,'NOT_FOUND');
 const {state,operations}=await operationsDataset(db,userId);
 if(a.generation!==state.generation||a.revision!==state.revision)throw new HttpError(409,'FINANCE_CHANGED');
 await assertReferences(db,userId,a.query.filter);
 const select=createOperationSelector(operations,state);
 const result=calculateWidget(a.widget,operations,state,{},new Date(a.computedAt!),a.timezone??await financialTimezone(db,userId)??'Etc/UTC',true,false,select,a.query.options?.groupFilter?groupPredicate(a.query.options.groupFilter,a.query.metric):undefined);
 decorateAnalysis(a.query,operations,state,result,undefined,select);
 const offset=Number(r.offset),points=result.tablePoints??[],next=offset+50;
 // Recomputed pages must match the saved visible prefix and exact total.
 if(points.length!==a.result.groupCount||!isDeepStrictEqual(points.slice(0,a.result.points.length),a.result.points))throw new HttpError(409,'FINANCE_CHANGED');
 return {points:points.slice(offset,next),nextOffset:next<points.length?next:null,total:points.length};
}
