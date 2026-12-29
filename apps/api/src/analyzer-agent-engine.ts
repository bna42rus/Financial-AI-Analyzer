import {scenarioFact} from '../../../packages/analyzer/src/agent/facts.ts';
import {flashModel} from '../../../packages/analyzer/src/cloud-model-prices.ts';
import {availableOperands} from '../../../packages/analyzer/src/agent/registry.ts';
import {provenRelation} from '../../../packages/analyzer/src/agent/scenarios.ts';
import {explicitAdvisoryProposal} from './analyzer-agent-explicit-proposal.ts';
import {createHash} from 'node:crypto';
import {taskFor,closedWindow,mayPrepare,relativeGoal} from '../../../packages/analyzer/src/agent/advice-basis.ts';
import {actionSchema} from '../../../packages/analyzer/src/agent/model-wire.ts';
import {agentSystemPrompt} from '../../../packages/analyzer/src/agent/prompt.ts';
import {agentVersion} from '../../../packages/analyzer/src/agent/contracts.ts';
import {prepareAgentContext,knownInput,consultationIntent} from '../../../packages/analyzer/src/agent/context.ts';
import {runAgentLoop} from '../../../packages/analyzer/src/agent/loop.ts';
import {adviceText,type AgentMemo,type AgentTurnResult} from '../../../packages/analyzer/src/agent/answer.ts';
import {goalEvidence,goalPlan,mergeGoal} from '../../../packages/analyzer/src/next/goal-context.ts';
import {calculateFinancial,calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {registryVersion,type Query} from '../../../packages/analyzer/src/registry.ts';
import {compileTask} from '../../../packages/analyzer/src/next/tasks.ts';
import type {Intent} from '../../../packages/analyzer/src/next/intent.ts';
import type {AssistantModel} from './assistant-workflow.ts';
import type {NextExecution,NextStoreContext} from './analyzer-next-store.ts';
import {assistantWireBody} from './assistant-transport.ts';
import {agentModelCall} from './analyzer-next-model-call.ts';
import {assembleAgentTools} from './analyzer-agent-registry.ts';
import {persistAgentLineage} from './analyzer-agent-lineage.ts';
import {mentionedLedgerScopeOptions,extraEntityNames,ledgerContextSignal} from './analyzer-ledger-entities.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
/** The choice is subordinate to the existing deterministic proof and pending
 * state, not the presence of a word such as “complex”. */
export function handOffToAgent(q:string,local:Intent|undefined,ctx:NextStoreContext){
 if(!ctx.journal.receipt.agent)return false;
 const s=ctx.session.snapshot();
 if(ctx.journal.receipt.calls.length)return true;
 if(local?.action==='propose'||s.pending&&local?.binding.mode==='answer')return false;
 if(!local)return true;
 if(consultationIntent(q))return true;
 return !!s.agentLast&&(s.agentLast.status==='clarify'||s.agentLast.status==='partial'&&!!s.agentLast.field)&&local.binding.mode==='continue';
}
export async function executeAgentTurn(ctx:NextStoreContext,local:Intent|undefined,scoped:Intent|undefined,model:AssistantModel,deadline:number,web?:import('./analyzer-agent-web.ts').WebConfig):Promise<NextExecution>{
 const started=performance.now();
 const {environment:e,session,journal}=ctx,policy=journal.receipt.agent;
 if(!policy||!journal.recordToolStep||!['openai/gpt-oss-120b',flashModel].includes(model.bound.modelVersion))throw new Error('AGENT_CONFIGURATION_DENIED');
 const state=session.snapshot(),basis={...e.scope,requestId:e.requestId,dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision};
 let lockedQuery:Query|undefined;
 for(const i of [local,scoped])if(i?.action==='read')try{const p=compileTask(state,e,i).preparation;if(p.status==='ready'&&p.task.kind==='read'){lockedQuery=p.task.node.query;break;}}catch{/* An unresolved scope is never silently used as a confirmed read. */}
 const input=prepareAgentContext(e,state.agentLast,lockedQuery);const deps=new Set<string>();
 const sourceByRole=new Map(input.known.map(k=>[k.field,k]));
 const goalFields=new Set(['targetRubles','initialRubles','monthlyIncomeRubles','monthlyExpensesRubles','priceRubles']);
 const namedSelf=/(?:\bмой\b|(?:^|[^\p{L}])мо[ияеюё][йих]? (?:расход|доход|категори|сч[её]т|бюджет|истори)|по моим|на мо[её]м|у меня|в мо(?:ем|ём|ей)|по моим данным)/iu.test(e.question);
 const definition=/^(?:расскажи[, ]+)?(?:что (?:такое|так[ио]е|знач(?:ит|ат)|означа(?:ет|ют))|чем отлич|объясни(?:те)? (?:что|смысл|разниц)|как (?:вообще )?работа)/iu.test(e.question.trim());
 const stockFlowConcept=/(поступлен|оборот|доход)/iu.test(e.question)&&/(остат[ок]|баланс|лежат|сейчас на сч)/iu.test(e.question)&&/(можно ли считать|одно и то же|чем отлич|разниц|равн)/iu.test(e.question)&&!/(сколько|посчитай|покажи мои операции|рассчитай)/iu.test(e.question);
 const task=taskFor(e.question,input.previous?.question);const educationalDebt=task==='debt-reserve'&&!input.previous&&!namedSelf&&!/(?:посмотр|проверь мои|по моим)/iu.test(e.question);
 const scopedHistory=!!input.previous&&!!state.agentLast?.facts?.some(f=>f.sourceKind==='ledger');
 const personalEvidence=namedSelf||/(?:посмотр|проверь|покаж)[а-яё]* (?:мо[июихей]+ )?(?:запис|истори|операци)|по (?:моим )?(?:операциям|выписк)/iu.test(e.question);
 const needsPrivate=!educationalDebt&&!stockFlowConcept&&(!definition||personalEvidence)&&(scopedHistory||personalEvidence||!!lockedQuery||ledgerContextSignal(e.question)&&input.periodKnown);
 const household=needsPrivate&&!Object.keys(lockedQuery?.filter??{}).some(k=>!['from','through'].includes(k))&&!Object.keys(e.global.filter).some(k=>!['from','through'].includes(k));
 if(!needsPrivate)input.issuedQueries.length=0;
 if(needsPrivate&&!lockedQuery&&ledgerContextSignal(e.question)){
  const opts=mentionedLedgerScopeOptions(e,await ctx.within(db=>extraEntityNames(db,basis.ownerId,e.question)));
  const base=input.issuedQueries.filter(s=>s.query.grouping==='none');
  for(const opt of opts)for(const item of base){
   if(input.issuedQueries.length>=36)break;
   if(Object.entries(opt.filter).some(([k,v])=>Object.hasOwn(item.query.filter,k)&&canonicalFinancial((item.query.filter as Record<string,unknown>)[k])!==canonicalFinancial(v)))continue;
   input.issuedQueries.push({label:item.label+' · '+opt.label,query:{...item.query,filter:{...item.query.filter,...opt.filter}}});
  }
 }
 const distinctWindows=new Set(input.issuedQueries.map(x=>[x.query.filter.from,x.query.filter.through].join('/')));
 const prepare=needsPrivate&&household&&!lockedQuery&&distinctWindows.size===1&&mayPrepare(e.question,task);
 const creditLabels={loan_payments:'Платежи по кредиту',loan_principal:'Основной долг в платежах',loan_costs:'Проценты, комиссии и страховые расходы',fees:'Комиссии в кредитных платежах'};
 if(prepare&&task==='credit-components'){
  const base=input.issuedQueries.find(s=>s.query.metric==='expenses'&&s.query.grouping==='none');
  if(base)for(const metric of ['loan_payments','loan_principal','loan_costs','fees'] as const)input.issuedQueries.push({label:creditLabels[metric],query:{...base.query,metric,grouping:'none',filter:{...base.query.filter,kind:'loan_payment'}},exploratory:false});
 }
 const explicitProposal=explicitAdvisoryProposal(e,state);
 const tools=assembleAgentTools({basis,state,...(explicitProposal?{explicitProposal}:{}),environment:e,issuedQueries:input.issuedQueries,within:ctx.within,calendar:ctx.calendar,questionDate:e.date,allowHousehold:household,allowObligations:household?true:undefined,allowHistory:!!input.previous||/(?:предыдущ|прошл(?:ый|ого) расч[её]т)/iu.test(e.question),
  allowBudget:household?()=>true:undefined,reference:true,...(web&&policy.maxExternalRequests?{web:{config:web,deadline,maxTransfers:policy.maxExternalRequests}}:{}),scenarios:(consultationIntent(e.question)||!!task)?true:undefined,guard:async()=>ctx.within(async()=>basis),
  keepLineage:async(l,db)=>{await persistAgentLineage(db,basis,l);for(const id of l.transactionIds)deps.add(id);},
  ground:(args,c)=>{
   // Locked roles keep their own meaning. A scalar without a verified input
   // remains a scenario assumption, never a personal balance or market rate.
   for(const [k,v] of Object.entries(args)){
    if(c.bindings.some(b=>b.targetField===k))continue;
    if(k==='months'&&typeof v==='number'){
     if(sourceByRole.get('months')?.value!==String(v))throw new TypeError('AGENT_USE_VERIFIED_OR_SCENARIO_FACT');
     continue;
    }
    if(typeof v!=='string')continue;
    const known=sourceByRole.get(k==='monthlyExpensesRubles'?'monthlyLivingRubles':k);
    if(known&&['money','percent'].includes(known.unit)&&calculatorRublesMinor(v)!==known.value)throw new TypeError('AGENT_LOCKED_VALUE_CONFLICT');
    if((goalFields.has(k)||k==='principalRubles')&&!known)throw new TypeError('AGENT_PERSONAL_VALUE_UNCONFIRMED');
    if((k.endsWith('Percent')||k.endsWith('Rubles'))&&!known&&calculatorRublesMinor(v)!=='0')throw new TypeError('AGENT_USE_VERIFIED_OR_SCENARIO_FACT');
   }
   return 'conditional';
  },comparable:provenRelation});
 const scopeHash=createHash('sha256').update(canonicalFinancial([...new Set(input.issuedQueries.map(v=>canonicalFinancial(v.query.filter)))].sort())).digest('hex');
 const known=input.known.map(k=>({field:k.field,ref:tools.facts.add(basis,knownInput(k))}));
 if(input.previous&&state.agentLast)await ctx.within(db=>persistAgentLineage(db,basis,{transactionIds:[],fileIds:[],messageIds:[state.agentLast!.requestId]}));
 // Reissue facts only after verifying the same signed chat/versions/date and
 // binding the new answer to its predecessor for erasure. A changed input
 // invalidates derived scenarios; never borrow a former handle by number.
 const shifted=!!input.previous&&relativeGoal(e.question,state.agentLast,basis,e.date,scopeHash,input.known,known,tools.facts);
 const prior=state.agentLast,changed=prior?.known.some(k=>sourceByRole.get(k.field)?.value!==k.value);
 if(!shifted&&input.previous&&prior&&prior.date===e.date&&prior.scopeHash===scopeHash&&!changed&&!/(?:если|вместо|измени|поменяй|исправь)/iu.test(e.question)){
  const refMap=new Map<string,import('../../../packages/analyzer/src/agent/facts.ts').FactRef>(),sourceMap=new Map<string,string>();
  for(const s of prior.citations??[]){const id=tools.sources.add(basis,{...s,id:s.ref,facts:[]});sourceMap.set(s.ref,id);}
  for(const f of prior.facts??[]){
   if(f.dependencies.some(d=>!refMap.has(d))||f.sourceRefs.some(r=>!sourceMap.has(r)))continue;
   const already=tools.facts.list(basis).find(k=>k.queryKey===f.queryKey&&k.observationKey===f.observationKey&&k.scenarioMonths===f.scenarioMonths&&k.direction===f.direction&&k.scopeLabel===f.scopeLabel&&k.comparisonKey===f.comparisonKey&&k.method===f.method&&k.meaning===f.meaning&&!k.wholeRef&&!f.wholeRef&&k.label===f.label&&k.unit===f.unit&&k.value===f.value&&k.sourceKind===f.sourceKind&&k.coverage===f.coverage&&canonicalFinancial(k.period)===canonicalFinancial(f.period)&&canonicalFinancial(k.bindFields)===canonicalFinancial(f.bindFields)&&k.dependencies.length===0&&f.dependencies.length===0&&k.sourceRefs.length===0&&f.sourceRefs.length===0);
   const id=already?.ref??tools.facts.add(basis,{...(f.queryKey?{queryKey:f.queryKey}:{}),...(f.observationKey?{observationKey:f.observationKey}:{}),...(f.scenarioMonths?{scenarioMonths:f.scenarioMonths}:{}),...(f.direction?{direction:f.direction}:{}),...(f.scopeLabel?{scopeLabel:f.scopeLabel}:{}),...(f.comparisonKey?{comparisonKey:f.comparisonKey}:{}),...(f.method?{method:f.method}:{}),...(f.wholeRef?{wholeRef:refMap.get(f.wholeRef)!}:{}),...(f.outputKey?{outputKey:f.outputKey}:{}),label:f.label,value:f.value,...(f.reserveBasis?{reserveBasis:f.reserveBasis}:{}),...(f.meaning?{meaning:f.meaning}:{}),...(f.parts?{parts:f.parts}:{}),...(f.bindKind?{bindKind:f.bindKind}:{}),unit:f.unit,coverage:f.coverage,sourceKind:f.sourceKind,bindFields:f.bindFields,period:f.period,dependencies:f.dependencies.map(d=>refMap.get(d)!),sourceRefs:f.sourceRefs.map(r=>sourceMap.get(r)!)});
   refMap.set(f.ref,id);
  }
 }
 // An optional *baseline*, never the whole answer to a strategy request. Do
 // not trust goalEvidence alone: every amount passed here was independently
 // established from this request and must match the merged native draft.
 if(!input.conflicts.length&&['targetRubles','initialRubles','monthlyIncomeRubles','monthlyLivingRubles'].every(k=>sourceByRole.has(k))&&sourceByRole.get('incomeBasis')?.value!=='До налогов'){
  try{const native=mergeGoal({purpose:null,edits:[]},e.question);const gs=goalEvidence(e.question);
   const agree=gs.length>0&&gs.every(g=>{const k=sourceByRole.get(g.field);return !!k&&(k.unit==='text'||k.unit==='months'?k.unit==='text'||k.value===String(g.value):k.value===calculatorRublesMinor(String(g.value)));});
   if(agree){const plan=goalPlan(native);if('execution'in plan){const calc=calculateFinancial(plan.execution.input);
    if(plan.execution.input.kind==='goal_term'&&plan.execution.input.annualRatePercent==='0')tools.facts.add(basis,{label:'Доступное базовое пополнение',unit:'money',value:calculatorRublesMinor(plan.execution.input.monthlyAdditionRubles),coverage:'conditional',sourceKind:'calculation',dependencies:known.map(v=>v.ref),sourceRefs:[]});
    for(const f of sectionFacts({index:1,label:'Базовый сценарий',calculation:calc})){
     const isMonth=f.unit==='count'&&f.label==='Срок, месяцев';tools.facts.add(basis,{...(isMonth?{outputKey:'baseline_duration'}:{}),label:f.label+(isMonth?' (базовый сценарий)':''),value:f.value,meaning:'forecast',unit:isMonth?'months':f.unit,sourceKind:'calculation',coverage:'conditional',dependencies:known.map(v=>v.ref),sourceRefs:[],bindFields:isMonth?['months']:[]});
    }}}
  }catch{/* No complete comparable baseline: the goal/inputs still go to the agent. */}
 }
 const inheritedFlow=task==='income-stress'&&input.previous&&prior?.date===e.date&&mayPrepare(input.previous.question,'reserve-flow')&&closedWindow(input.previous.question,e.date)?.months===3&&!/[0-9«»\x22]|(?:банк|счет|категори|кроме|только|вместо|прошл|следующ|месяц|год)/iu.test(e.question);
 const prepared:{tool:string;args:Record<string,unknown>}[]=[];
 if(!input.previous&&!shifted&&sourceByRole.get('incomeBasis')?.value==='На руки'&&!/(?:^|\s)(?:не|без|кроме|исключая|только)(?:\s|$)/iu.test(e.question)&&consultationIntent(e.question)&&!sourceByRole.has('annualRatePercent')&&tools.facts.list(basis).some(f=>f.sourceKind==='calculation'&&f.unit==='months'&&f.label.includes('базовый сценарий'))&&tools.registry.admitted('sources.reference','1')){
  prepared.push({tool:'sources.reference',args:{kind:'market_reference',product:'deposit'}});
 }

 if(prepare||inheritedFlow&&household){
  const scopes=tools.scopes;
  if(task==='credit-components')for(const scope of scopes.filter(v=>Object.values(creditLabels).includes(v.label)))prepared.push({tool:'ledger.query',args:{scopeRef:scope.id}});
  if(task==='expense-categories'&&input.periodKnown){const scoped=scopes.find(s=>s.label.startsWith('Расходы ·'));if(scoped)prepared.push({tool:'ledger.details',args:{scopeRef:scoped.id}});}
  if((inheritedFlow||task==='reserve-flow'&&closedWindow(e.question,e.date)?.months===3||task==='recurring-expense'&&!input.periodKnown)&&tools.registry.admitted('analytics.cashflow','1'))prepared.push({tool:'analytics.cashflow',args:{window:'three_closed_months'}});
 }
 // Missing operands come from the selected calculation and actual evidence,
 // not all possible financial/customer attributes or the word “накопить”.
 const required:string[]=[];
 if(!input.conflicts.length&&!shifted&&sourceByRole.has('targetRubles')&&!tools.facts.list(basis).some(f=>f.sourceKind==='calculation'&&f.unit==='months')){
  const plan=goalPlan(mergeGoal({purpose:null,edits:[]},e.question));
  if('missing'in plan){
   const roles:Record<string,string>={initialRubles:'initial_savings',monthlyIncomeRubles:'net_income',monthlyLivingRubles:'living_expenses',goal_net_income:'net_income',goal_schedule_choice:'horizon'};
   for(const k of plan.missing)if(roles[k]&&!sourceByRole.has(k)&&!required.includes(roles[k]!))required.push(roles[k]!);
   // A deadline is a supported alternative to a monthly contribution, not
   // a requirement to answer the qualitative part of a planning question.
   if(!sourceByRole.has('months')&&!required.includes('horizon'))required.push('horizon');
  }
 }
 const catalog=tools.registry.catalog();
 const initial=catalog.filter(d=>d.id!=='calculator.run').map(v=>({tool:v.id,schema:tools.registry.describe(v.id).inputSchema}));
 const result=await runAgentLoop({scopedDerivations:true,stockConcept:stockFlowConcept,task,prepared,limits:policy,basis,facts:tools.facts,sources:tools.sources,registry:tools.registry,scopes:tools.scopes,previous:input.previous,changes:shifted?[shifted]:[],
  known,webPolicy:tools.web?.fingerprint,restoreWeb:tools.web?.restore,consultation:consultationIntent(e.question)||!!shifted||!!task,question:e.question,date:e.date,timezone:ctx.calendar.timezone,initialSchemas:initial,missingFields:required,deadline,now:()=>performance.now(),
  guard:()=>ctx.within(async()=>{}),records:()=>journal.receipt.toolSteps??[],record:s=>journal.recordToolStep!(s),digest:s=>createHash('sha256').update(s).digest('hex'),
  ask:async(i,prompt,wire)=>{
   const step=wire as {boundaries:import('../../../packages/analyzer/src/agent/claim-wire.ts').Boundary[];relations:import('../../../packages/analyzer/src/agent/claim-wire.ts').ClaimRelation[];requiredFactRefs:string[];confirmed:{ref:string;frames:string[]}[];missing:string[];canUseTools:boolean;toolBudget:number;schemas:{tool:string;schema:unknown;kind?:string;lockedSlots?:Record<string,string>}[]};
   const optionRefs=tools.facts.list(basis).filter(f=>step.confirmed.some(v=>v.ref===f.ref)&&scenarioFact(f)).map(f=>f.ref);
   const schema=actionSchema(step.schemas,step.missing,consultationIntent(e.question)||!!shifted||!!task,step.canUseTools,Math.min(16,step.toolBudget),step.confirmed.map(f=>f.ref),step.requiredFactRefs,true,new Map(step.confirmed.map(f=>[f.ref,f.frames])),new Map(step.schemas.flatMap(e=>e.tool==='calculator.run'&&e.kind?[[e.kind,availableOperands(tools.facts.list(basis).filter(f=>step.confirmed.some(c=>c.ref===f.ref)),e.kind)] as const]:[])),step.relations,step.boundaries,optionRefs);
   const call={phase:'agent_action' as const,protocol:agentVersion,prompt,input:wire,schema};
   if(Buffer.byteLength(assistantWireBody(call,model.bound,'cashneuro-intent-prototype/1'))>policy.maxContextBytes)throw new Error('AGENT_CONTEXT_LIMIT');
   try{return (await agentModelCall(model,journal,call,i,deadline)).value;}
   catch(error){
    // A provider reply can be unusable yet fully billed. Publication is safe only
    // after atomic settlement has committed, never on a bare transport exception.
    const slot=journal.receipt.calls[i],u=slot?.usage;
    if(error instanceof Error&&['ASSISTANT_MODEL_ERROR','ASSISTANT_RESPONSE_INVALID'].includes(error.message)&&
      slot?.phase==='agent_action'&&slot.state==='failed'&&slot.code==='ASSISTANT_RESPONSE_INVALID'&&
      slot.transport?.code==='BENCH_RESPONSE_INVALID'&&u?.modelVersion===model.bound.modelVersion&&
      Number.isSafeInteger(u.inputTokens)&&u.inputTokens>=0&&u.inputTokens<=model.bound.inputTokens&&
      Number.isSafeInteger(u.outputTokens)&&u.outputTokens>=0&&u.outputTokens<=model.bound.outputTokens)
     throw new Error(slot.transport.responsePhase==='FINISH'&&slot.transport.finishReason==='length'?'AGENT_PAID_COMPLETION_LENGTH':'AGENT_PAID_COMPLETION_INVALID');
    throw error;
   }
  }});
 const advice=result.advice,text=adviceText(advice),recentFacts=tools.facts.list(basis).slice(0,32),
  citationIds=[...new Set(recentFacts.flatMap(f=>f.sourceRefs))],memo:AgentMemo={version:agentVersion,requestId:e.requestId,question:e.question,answer:text,date:e.date,
  dataRevision:e.dataRevision,accessRevision:e.accessRevision,globalRevision:e.global.revision,status:advice.status,scopeHash,rootQuestion:input.previous?.question??e.question,facts:recentFacts,citations:citationIds.map(r=>tools.sources.get(basis,r)),known:input.known,...(result.field?{field:result.field}:{})};
 session.rememberAgentTurn(e,memo);
 const base={advice:true as const,replayed:false,historical:false,asOfRevision:e.dataRevision,understandingCalls:journal.receipt.calls.length};
 const turn:AgentTurnResult=advice.status==='complete'?{...base,status:'completed',outcome:{kind:'agent_answer',requestId:e.requestId}}:
  {...base,status:advice.status==='clarify'?'ambiguous':advice.status,code:advice.status==='clarify'?'TASK_CLARIFICATION_REQUIRED':advice.status==='partial'?'AGENT_PARTIAL':'AGENT_UNAVAILABLE'};
 return {result:turn,agentTrace:{...(ctx.nativeAgentEvidence?{nativeFacts:tools.facts.list(basis).slice(0,128).map(f=>({label:f.label,value:f.value,...(f.scopeLabel?{scopeLabel:f.scopeLabel}:{}),...(f.period?{period:f.period}:{}),...(f.outputKey?{outputKey:f.outputKey}:{}),...(f.method?{method:f.method}:{}),...(f.reserveBasis?{reserveBasis:f.reserveBasis}:{}),...(f.meaning?{meaning:f.meaning}:{}),...(f.parts?{parts:f.parts}:{}),...(f.bindKind?{bindKind:f.bindKind}:{}),unit:f.unit,coverage:f.coverage,sourceKind:f.sourceKind,...(known.some(k=>k.ref===f.ref)?{field:known.find(k=>k.ref===f.ref)!.field}:{})}))}:{}),answerOrigin:result.origin,...(result.claimStats?{claimStats:result.claimStats}:{}),actionIssues:result.issues??[],protocol:agentVersion,contextVersion:'agent-context/1',promptSha256:createHash('sha256').update(agentSystemPrompt).digest('hex'),tools:tools.registry.catalog().map(t=>t.id),modelCalls:journal.receipt.calls.length,toolActions:result.toolCalls,elapsedMs:Math.round(performance.now()-started)},answer:{registryVersion,mode:advice.status==='clarify'?'clarification':advice.status==='unavailable'?'unavailable':'ai',text,advice,
  ...(result.options?.length?{entityChoices:result.options.map(label=>({label,reply:label}))}:{})},dependencyIds:[...deps]};
}
