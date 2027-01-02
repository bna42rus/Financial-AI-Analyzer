import {publicToolDirectory} from './step-menu.ts';
import {reportViews,presentView} from './report-view.ts';
import {contributionOptions} from './scenarios.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {claimBoundaries,claimRelations,permittedFrames} from './claim-wire.ts';
import {discoveryMenu,methodQuestion} from './step-menu.ts';
import {currentDerivation,monthlyExpenseOption} from './scenarios.ts';
import {writerPolicy,incompatibleClaim,isIntakeForm,personalIntake,unsupportedFormula} from './writer-policy.ts';
import {operandField} from './context.ts';
import {compareTargetYield} from './advice-basis.ts';
import {materialFacts,qualifiedGuidance} from './guidance.ts';
import {modelAction,splitTopicAction,WireIssue} from './model-wire.ts';
import {agentVersion,callFact,type AgentAction,type ToolCall} from './contracts.ts';
import {agentSystemPrompt,stepInstruction} from './prompt.ts';
import {renderAdvice,describeParts,type AgentAdvice} from './answer.ts';
import {writerFact,meaning,reserveCoverage,AgentFacts,type AgentBasis} from './facts.ts';
import {SourceBook,publishedReferenceScope} from './reference.ts';
import {AgentRegistry,type ToolResult,type WebEvidence} from './registry.ts';
import type {AgentLimits} from './limits.ts';
import type {AgentStep} from './progress.ts';
import type {Query} from '../registry.ts';
import {canonicalFinancial,canonicalQuery} from '../next/financial-equality.ts';
type Port={shown?:import('./facts.ts').NewFact;afterTool?:(c:ToolCall,r:ToolResult,key:string)=>void|Promise<void>;restoreMemory?:(c:ToolCall,r:ToolResult)=>void|Promise<void>;dialogue?:import('./dialogue-memory.ts').PublicMemory;agency?:true;requiresTopicForScope?:boolean;unresolvedScope?:boolean;scopeReason?:string;priorEvidence?:{pastObservation:'period_cashflow';balance:'not_established_by_flow'};contextCandidate?:import('./conversation-policy.ts').TopicCandidate|null;deriveNative?:(results:readonly ToolResult[])=>{ref:string;label:string;note:string}|undefined;scopedDerivations?:boolean;changes?:readonly {status:'applied';remainingQuestion?:string;field:string;before:string;current:string;results:string[]}[];stockConcept?:boolean;positionFocus?:boolean;task?:import('./advice-basis.ts').AdvisoryTask;prepared?:readonly {tool:string;args:Record<string,unknown>}[];limits:AgentLimits;basis:AgentBasis;facts:AgentFacts;sources:SourceBook;registry:AgentRegistry;question:string;date:string;timezone:string;previous:unknown;
 scopes:{id:string;label:string;exploratory?:boolean}[];known:{field:string;ref:string;quote?:string;source?:'user_statement';conditional?:true;estimate?:true}[];initialSchemas:{tool:string;schema:unknown;kind?:string}[];missingFields:string[];consultation?:boolean;webPolicy?:string;restoreWeb?:(w:WebEvidence)=>void;deadline:number;
 ask:(index:number,prompt:string,input:unknown)=>Promise<unknown>;guard:()=>Promise<void>;digest:(s:string)=>string;
 records:()=>readonly AgentStep[];record:(s:AgentStep)=>Promise<void>;now:()=>number};
const safeCode=(e:unknown)=>e instanceof Error&&/^[A-Z][A-Z_0-9]{2,79}$/u.test(e.message)?e.message:'AGENT_TOOL_FAILED';
function repairHint(code:string){
 if(code.startsWith('AGENT_CALC_'))return 'Для вычисления передай параметр ровно одним способом: {ref} без цитаты или {value,quote} со словами текущего вопроса. Не меняй исходные условия из-за формата.';
 if(code==='AGENT_EDIT_QUOTE_NOT_IN_QUESTION')return 'Укажи дословный однозначный фрагмент текущего вопроса, а не пересказ. Не меняй значение ради другой цитаты.';
 if(code==='AGENT_EDIT_UNIT_CONFLICT'||code==='AGENT_EDIT_VALUE_CONFLICT'||code==='AGENT_EDIT_FIELD_ROLE_CONFLICT')return 'Значение, единица или роль противоречат источнику. Сверь указанное поле и единицу с цитатой; если условие неоднозначно — уточни. Не повторяй отклонённое действие.';
 if(code==='AGENT_EDIT_CONFIRM_INTERPRETATION')return 'Если пользователь дал только условный ориентир и пример уместен, оставь его явным допущением (conditional:true). Иначе уточни величину; не выдавай её за факт.';
 if(code.startsWith('AGENT_EDIT_'))return 'Укажи поле из схемы инструмента, нормализованное значение в его единице и точную исходную цитату. Не повторяй отклонённое действие. Если условие отсутствует, уточни его.';
 if(code==='AGENT_FIELD_NOT_MISSING'||code==='AGENT_INVALID_PENDING'||code==='AGENT_ANSWER_BEFORE_QUESTION')return 'Верни finish: сначала ответь на исходный вопрос. Для необязательного продолжения используй next, не спрашивай уже известное.';
 if(code==='AGENT_UNVERIFIED_NARRATIVE'||code==='TASK_WIRE_INVALID'||code==='AGENT_FINISH_TEXT')return 'Верни finish с короткими строками. Не пересчитывай и не печатай финансовые величины вручную. В show выбери ссылки на готовые подписанные факты; при отсутствии расчёта запроси инструмент или объясни ограничение. Нумерация и подтверждённый отчётный период допустимы.';
 if(code==='AGENT_SCENARIOS_NOT_COMPARABLE')return 'Эти факты не имеют совместимой роли, единиц, периода или источника. Не вычитай их; сравни условия качественно или используй совместимый расчёт.';
 if(code==='AGENT_ARGUMENT_VALUE'||code==='AGENT_ARGUMENT_FIELDS')return 'Используй только ключ и значение, перечисленные в схеме конкретного инструмента. Если схема уже передана в schemas, не запрашивай её.';
 return 'Исправь только указанное действие. Если оно не требуется для ответа, заверши по доступным данным.';
}
function partial(p:Port,reason:string):AgentAdvice{
 const labels:Record<string,string>={AGENT_DEADLINE:'Не успел закончить сравнение за отведённое время.',AGENT_MODEL_LIMIT:'Достигнут предел обращений к модели для этого запроса.',
  AGENT_REPEATED_TOOL:'Повтор того же действия не добавил бы данных.',AGENT_EXTERNAL_LIMIT:'Достигнут предел обращений к внешним источникам.',AGENT_CONTEXT_LIMIT:'Вопрос и подтверждённые данные не поместились в один запрос.',
  AGENT_MODEL_UNAVAILABLE:'Сервис модели сейчас недоступен. Новая платная попытка не выполнялась.',AGENT_COST_LIMIT:'Доступного лимита не хватило на следующий шаг.',AGENT_TOOL_LIMIT:'Достигнут предел действий для этого запроса.',AGENT_UNKNOWN_TOOL_RESULT:'Предыдущую отправку не удалось подтвердить, поэтому я её не повторял.',
  AGENT_INVALID_ACTION:'Не удалось получить подтверждённый итог.'};
 const available=p.facts.list(p.basis).filter(f=>f.sourceKind!=='assumption'&&!['mean','median','minimum','maximum'].includes(f.label));
 const score=(f:typeof available[number])=>f.label.startsWith('Повторяющиеся')||/^group[0-9]+$/u.test(f.outputKey??'')?3:f.outputKey==='total'||f.unit==='months'?2:1;
 const facts=available.sort((a,b)=>score(b)-score(a)).filter((f,i,L)=>L.findIndex(x=>x.unit===f.unit&&x.value===f.value&&x.sourceKind===f.sourceKind&&(x.label===f.label||['sum','total'].includes(x.outputKey??'')&&['sum','total'].includes(f.outputKey??'')))===i).slice(0,5);
 return {version:agentVersion,status:facts.length?'partial':'unavailable',blocks:[
  {kind:'conclusion',text:facts.length?'Вот что удалось подтвердить.':'Пока недостаточно подтверждённых данных для ответа.'},
  ...facts.map(f=>({kind:'explanation' as const,text:f.label+': '+f.display+(f.coverage==='partial'?' (неполные данные)':f.coverage==='conditional'?' (условно)':'')})),
  {kind:'limitation',text:labels[reason]??'Остальную часть задачи подтвердить не удалось.'}],sources:[...new Set(facts.flatMap(f=>f.sourceRefs))].map(ref=>p.sources.get(p.basis,ref)),nextSteps:[],unresolved:[]};
}
type CheckpointPayload={result:ToolResult;sources:ReturnType<SourceBook['get']>[]};
function restore(p:Port,step:AgentStep):ToolResult{
 if(step.state==='started')throw new Error('AGENT_UNKNOWN_TOOL_RESULT');
 const saved=step.payload as CheckpointPayload;if(!saved||!Array.isArray(saved.sources)||!saved.result||!Array.isArray(saved.result.facts))throw new Error('AGENT_CHECKPOINT_INVALID');
 if(saved.result.web){if(!p.restoreWeb)throw new Error('AGENT_CHECKPOINT_INVALID');p.restoreWeb(saved.result.web);}
 for(const s of saved.sources){const ref=p.sources.add(p.basis,{id:s.ref,title:s.title,url:s.url,retrievedAt:s.retrievedAt,publishedDate:s.publishedDate,facts:[]});if(ref!==s.ref)throw new Error('AGENT_CHECKPOINT_INVALID');}
 for(const f of saved.result.facts){const {ref,display:_display,...input}=f;const issued=p.facts.add(p.basis,input);if(issued!==ref||canonicalFinancial(p.facts.get(p.basis,ref))!==canonicalFinancial(f))throw new Error('AGENT_CHECKPOINT_INVALID');}
 return structuredClone(saved.result);
}
export type AgentLoopResult={topicLinked?:boolean;reviewNotes?:{code:string;path:string;step:number}[];publishedParts?:string[];publishedFactRefs?:string[];claimStats?:{accepted:number;rejected:number;serverAppended:number;format:string;review?:string[]};origin:'model_partial'|'model'|'model_with_server_facts'|'server_conclusion'|'server_recovery'|'server_partial'|'clarification';advice:AgentAdvice;field?:string;options?:string[];modelCalls:number;toolCalls:number;issues?:{step:number;code:string;path:string;tool?:string}[]};
/** One additive category report can supply the total of an otherwise identical
 * scalar query. Check the resolved native queries, not labels, values or prose.
 * This only permits looking for an existing fact, never executing either query. */
export function sameAdditiveProjection(sum:Query,groups:Query){
 return (sum.metric==='expenses'||sum.metric==='income')&&sum.grouping==='none'&&groups.grouping==='category'&&
  sum.comparison==='none'&&!sum.options&&!groups.options&&!!sum.filter.from&&!!sum.filter.through&&
  canonicalQuery({...sum,grouping:'category'})===canonicalQuery(groups);
}
export async function runAgentLoop(p:Port):Promise<AgentLoopResult>{
 let topicLinked=false;
 const coversSum=new Map<ToolResult,{tool:string;args:Record<string,unknown>;fact:string}>();
 const delivered=new Map<ToolResult,Pick<ToolCall,'tool'|'args'|'bindings'>&{step:number}>();
 const cache=new Map<string,ToolResult>(),seen=new Set<string>(),observed:ToolResult[]=[];let calls=0,steps=0,external=0,repair:unknown=null,repaired=false;
 let partialBatch=false;
 const issues:{step:number;code:string;path:string;tool?:string}[]=[];
 const privatePrepared=(p.prepared??[]).some(c=>c.tool.startsWith('ledger.')||c.tool==='analytics.cashflow');
 const preparedRefs=new Set<string>();const relevant=()=>p.facts.list(p.basis).filter(f=>f.sourceKind!=='ledger'||(!privatePrepared||preparedRefs.has(f.ref)));
 const finish=(reason:string)=>{
  const facts=relevant(),recovered=p.agency?undefined:qualifiedGuidance(p.question,facts,reason,p.task),advice=recovered??partial(p,reason);
  const projection=facts.find(f=>f.label==='Срок при условном сохранении ставки');if(projection&&advice.blocks.some(b=>b.text.includes(projection.display)))for(const ref of projection.sourceRefs){
   const {ref:_,...citation}=p.sources.get(p.basis,ref);if(!advice.sources.some(v=>v.url===citation.url))advice.sources.push(citation);
  }
  return {origin:recovered?'server_recovery' as const:'server_partial' as const,advice,modelCalls:calls,toolCalls:steps,issues};
 };
 // Use only current successful tool outputs, never a partial provider string,
 // user inputs alone, an older chat result, or a request with unknown delivery.
 const availableCompletion=(reason:string,modelCalls:number,requested?:readonly ToolResult[]):AgentLoopResult|undefined=>{
  // A repeated narrow call must never be answered with earlier, broader
  // prefetched readings. For a truncation prefer the last executed batch.
  const batch=Math.max(-1,...[...delivered.values()].map(s=>s.step));
  const usable=(requested??observed.filter(r=>delivered.get(r)?.step===batch)).filter(r=>r.status==='ok'||r.status==='partial');
  const facts=[...new Map(usable.flatMap(r=>r.facts).filter(f=>f.coverage!=='unknown'&&['ledger','public','calculation'].includes(f.sourceKind)).map(f=>[f.ref,f])).values()].slice(0,8);
  if(!facts.length)return;
  const sourceResults=usable.filter(r=>r.toolId==='sources.reference'&&r.facts.some(f=>facts.some(x=>x.ref===f.ref)));
  const market=sourceResults.map(r=>publishedReferenceScope(delivered.get(r)?.args)).find(m=>m!==undefined);
  // Preserve the established domain explanation when current owned reads
  // already prove it (e.g. observed cashflow is not an accumulated reserve).
  if(!p.agency&&reason==='AGENT_REPEATED_TOOL'&&!sourceResults.length){
   const advice=qualifiedGuidance(p.question,facts,reason,p.task);
   if(advice)return {origin:'server_recovery',advice,modelCalls,toolCalls:steps,issues};
  }
  const limitation=market?.limitation??'Это только полученная часть результата; полный вывод не подтверждён.';
  const recommendation=market?.next;
  const advice=renderAdvice({kind:'finish',version:agentVersion,blocks:[
   {kind:'conclusion',segments:[{text:'Вот что подтверждено по вашему запросу.'}]},
   ...facts.map(f=>({kind:'explanation' as const,segments:[{factRef:f.ref}]})),
   {kind:'limitation',segments:[{text:limitation}]},
   ...(recommendation?[{kind:'recommendation' as const,segments:[{text:recommendation}]}]:[])
  ],sourceRefs:[],nextSteps:[],unresolved:[reason==='AGENT_PAID_COMPLETION_LENGTH'?'Полный ответ модели не поместился в лимит.':limitation]},p.basis,p.facts,p.sources);
  return {origin:'server_partial',advice:{...advice,status:'partial'},modelCalls,toolCalls:steps,issues,publishedFactRefs:facts.map(f=>f.ref)};
 };
 const effectOf=(c:ToolCall)=>p.registry.catalog().find(x=>x.id===c.tool)!.effect;
 const fatal=(code:string)=>/(?:AUTH|BASIS|ACCESS|STATE_CHANGED|DEPENDENCY_UNAVAILABLE|RECONCIL|CANCEL|DELIVERY_UNKNOWN|CHECKPOINT_INVALID)/u.test(code);
 const begin=async(c:ToolCall,i:number)=>{
  const id=(i<0?'s0/c'+(9000+Number(c.id.slice(1))):'s'+i+'/'+c.id),body=p.digest(canonicalFinancial(c)),effect=effectOf(c),old=p.records().find(x=>x.key===id);
  if(old&&old.fingerprint!==body)throw new Error('AGENT_CHECKPOINT_INVALID');steps++;if(effect==='public_read')external++;
  if(old&&old.state!=='started')return {c,old,marker:old};
  if(old&&['public_read','propose'].includes(effect))throw new Error('AGENT_UNKNOWN_TOOL_RESULT');
  const marker={key:id,fingerprint:body,effect,state:'started' as const};await p.guard();if(!old)await p.record(marker);
  return {c,marker};
 };
 const runReady=async(batch:ToolCall[],i:number)=>{
  const markers=[];for(const c of batch)markers.push(await begin(c,i));
  const outcomes=await Promise.allSettled(markers.map(({c,old})=>old?Promise.resolve(async()=>{const r=restore(p,old);await p.restoreMemory?.(c,r);return r;}):p.registry.defer({...c,after:[]})));
  const out:ToolResult[]=[];
  for(const [j,{c,old,marker}] of markers.entries()){
   const pending=outcomes[j]!;let r:ToolResult;
   try{if(pending.status==='rejected')throw pending.reason;r=await pending.value();}
   catch(e){const code=safeCode(e);if(fatal(code))throw e;r={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'failed',facts:[],warnings:[code]};}
   if(!old){const sources=[...new Set(r.facts.flatMap(f=>f.sourceRefs))].map(ref=>p.sources.get(p.basis,ref));
    await p.guard();await p.record({...marker,state:r.status==='failed'?'failed':'done',payload:{result:r,sources} satisfies CheckpointPayload});}
   await p.afterTool?.(c,r,marker.key);
   delivered.set(r,{tool:c.tool,args:c.args,bindings:c.bindings,step:i});out.push(r);
  }
  return out;
 };
 const keyOf=(c:ToolCall)=>{const v=p.registry.cacheIdentity(c);return v?p.digest(canonicalFinancial(v)):null;};
 const prepared=(p.prepared??[]).map((v,i)=>({...v,id:'c'+(i+1),toolVersion:'1',bindings:[],after:[]}));
 if(prepared.length&&prepared.length<=p.limits.maxToolActions){
  for(const c of prepared){if(effectOf(c)!=='read')throw new Error('AGENT_PREFETCH_DENIED');p.registry.validate(c);if(p.now()>=p.deadline)return finish('AGENT_DEADLINE');
   const key=keyOf(c)!;if(cache.has(key))continue;const [r]=await runReady([c],-1);cache.set(key,r!);for(const f of r!.facts)preparedRefs.add(f.ref);observed.push(r!);
  }
 }
 const native=p.deriveNative?.(observed);if(native){
  await p.guard();const v=p.facts.get(p.basis,native.ref);
  return {publishedFactRefs:[v.ref],origin:'server_conclusion',modelCalls:0,toolCalls:steps,issues:[],advice:{version:agentVersion,status:v.coverage==='partial'?'partial':'complete',blocks:[{kind:'conclusion',text:native.label+': '+v.display+(v.display.endsWith('.')?'':'.')},{kind:'explanation',text:native.note},...(v.coverage==='partial'?[{kind:'limitation' as const,text:'Полнота данных за период не подтверждена.'}]:[]),...(v.outputKey==='expense_reduction'?[{kind:'recommendation' as const,text:'При планировании используйте величину сокращения, не полную сумму категории.'}]:[])],sources:[],unresolved:[],nextSteps:[]}};
 }
 let optionFacts:ReturnType<typeof monthlyExpenseOption>=[];
 for(let i=0;i<p.limits.maxModelCalls;i++){
  // Only uses proved inputs; no provider call, network or DB work here.
  if(prepared.some(c=>c.tool==='sources.reference'))compareTargetYield(p.facts,p.basis,p.known as {field:string;ref:`f${number}`}[]);

  if(p.now()>=p.deadline)return finish('AGENT_DEADLINE');await p.guard();
  const available=materialFacts(relevant(),p.task);
  // Only an explicit show selects these. Never append an inferred category,
  // but preserve grounded calculation results (e.g. applied term changes).
  const requiredFacts=p.agency?available.filter(f=>f.sourceKind==='calculation'):available;
  const goal=relevant().find(f=>f.outputKey==='target_contribution');const flow=observed.find(r=>r.toolId==='analytics.cashflow'&&['ok','partial'].includes(r.status)&&r.facts.some(f=>f.outputKey==='monthly_net_flow'));
  if(goal&&flow&&!optionFacts.length){try{optionFacts=monthlyExpenseOption(p.facts,p.basis,flow.facts,goal);}catch(e){if(safeCode(e)!=='AGENT_FACT_LIMIT')throw e;}}
  // One primary result per *current* successful read, never inherited samples.
  if(!p.agency&&!p.positionFocus&&!p.stockConcept&&!requiredFacts.some(f=>f.parts?.length)){
   const totals=new Map<string,typeof requiredFacts[number]>();
   for(const r of observed.filter(r=>['ledger.query','ledger.details','calculator.run'].includes(r.toolId)&&['ok','partial'].includes(r.status))){
    // An exploratory subtotal gathered to build a scenario is not itself a
    // requested report. It stays in the ledger trace and may still be cited.
    // Explicit/locked scopes and stand-alone reports keep their totals.
    if(optionFacts.length&&r.toolId==='ledger.query'&&p.scopes.some(s=>s.exploratory&&s.id===delivered.get(r)?.args.scopeRef))continue;
    const f=r.facts.find(f=>f.method==='sum'&&f.unit==='money'&&f.period&&f.scopeLabel)||r.facts.find(f=>f.outputKey==='total'&&f.unit==='money'&&f.period&&f.scopeLabel);
    if(f)totals.set(f.queryKey??f.scopeLabel!,f);
   }
   for(const f of totals.values())if(!requiredFacts.some(v=>v.queryKey===f.queryKey&&v.unit===f.unit&&v.value===f.value&&v.parts?.length||v.ref===f.ref))requiredFacts.push(f);
  }
  const remaining=p.limits.maxModelCalls-i,toolBudget=Math.max(0,p.limits.maxToolActions-steps);
  const canUseTools=remaining>1&&toolBudget>0;
  // A read that proved the actual income removes that question; an
  // unavailable read for the requested personal cashflow can create a gap.
  const cashflow=observed.filter(r=>r.toolId==='analytics.cashflow');
  const openOperands=observed.flatMap(r=>(r.descriptions??[]).flatMap(d=>{
   if(d.id!=='calculator.run'||!d.kind)return [];const req=(d.schema as {required?:string[]}).required??[];return req.map(k=>'input:'+d.kind+':'+k).filter(key=>{const f=operandField(key);return !!f&&!p.facts.list(p.basis).some(v=>(!v.bindKind||v.bindKind===d.kind)&&v.bindFields?.includes(f.name));});
  }));
  const missing=[...new Set([...p.missingFields,...openOperands,...(cashflow.length&&cashflow.every(r=>r.status==='unavailable')?['net_income','living_expenses']:[])])].filter(field=>!(field==='living_expenses'&&p.known.some(k=>k.field==='monthlyLivingRubles')||field==='net_income'&&p.known.some(k=>k.field==='monthlyIncomeRubles')&&p.known.some(k=>k.field==='incomeBasis'&&p.facts.get(p.basis,k.ref).value==='На руки'))&&!(cashflow.some(r=>r.facts.length)&&['net_income','living_expenses'].includes(field)));
  const catalog=p.registry.catalog();

  // The financial adapter can authoritatively express an exact partition
  // of a recorded subtotal. Do not hand the writer overlapping addends as
  // independent numbers. Preserve the full durable facts for audit/tools.
  const partRoot=requiredFacts.find(f=>f.parts?.length&&preparedRefs.has(f.ref));
  const hidden=new Set(partRoot?p.facts.list(p.basis).filter(f=>f.ref!==partRoot.ref&&f.unit==='money'&&f.sourceKind==='ledger'&&preparedRefs.has(f.ref)&&canonicalFinancial(f.period??null)===canonicalFinancial(partRoot.period??null)).map(f=>String(f.ref)):[]);
  const publicFacts=p.facts.list(p.basis).filter(f=>f.outputKey!=='conditional_monthly_contribution'&&!hidden.has(f.ref)&&(!privatePrepared||f.sourceKind!=='ledger'||observed.some(r=>r.facts.some(x=>x.ref===f.ref))));
  if(!p.positionFocus&&!p.stockConcept&&(p.agency&&observed.some(r=>['analytics.cashflow','history.disclosed'].includes(r.toolId)&&r.facts.length)||p.known.some(k=>k.conditional===true)||!p.agency&&/сравн|сопостав|сценари|вариант/iu.test(p.question))){
   try{const choices=contributionOptions(p.facts,p.basis,publicFacts);publicFacts.push(...choices);
    // A rate and observed recurring basis permit useful conditional advice.
    // If a term is still missing, issue the existing typed continuation so
    // the next short answer can bind it. An offered field is not a forced ask.
    if(choices.length&&p.known.some(k=>k.field==='annualRatePercent')&&!publicFacts.some(f=>f.bindFields?.includes('months'))&&!missing.includes('horizon'))missing.push('horizon');
   }catch(e){if(safeCode(e)!=='AGENT_FACT_LIMIT')throw e;}
  }
  // No current adapter attests an earmarked reserve on a date; never
  // substitute an opening goal balance or surplus for that missing operand.
  const gap=reserveCoverage(publicFacts,p.date);
  const prose=writerPolicy(publicFacts);
  const groups=publicFacts.filter(f=>f.wholeRef&&publicFacts.some(w=>w.ref===f.wholeRef&&BigInt(w.value)>0n));
  const allSchemas=[...new Map([...p.initialSchemas,...observed.flatMap(o=>(o.descriptions??[]).map(d=>({tool:d.id,schema:d.schema,...(d.kind?{kind:d.kind}:{})})))].map(d=>[d.tool+('kind'in d?':'+d.kind:''),d])).values()];
  const lockedSlots=(schema:unknown)=>Object.fromEntries((p.changes??[]).filter(c=>Object.hasOwn((schema as {properties?:object}).properties??{},c.field)).map(c=>[c.field,c.current]));
  const scopedMenu=discoveryMenu(allSchemas,!p.agency&&methodQuestion(p.question));
   const schemaIndex=canUseTools?scopedMenu.flatMap(e=>{if(e.tool==='sources.read'){const refs=[...new Set(observed.flatMap(r=>r.web?.candidates?.map(c=>c.ref)??[]))];return refs.length?[{...e,schema:{type:'object',properties:{candidate:{type:'string',enum:refs}},required:['candidate'],additionalProperties:false}}]:[];}
    const shape=p.scopedDerivations?currentDerivation(e.tool,publicFacts):undefined;return shape===null?[]:[{...e,schema:shape??e.schema,...(e.tool==='calculator.run'?{lockedSlots:lockedSlots(e.schema)}:{})}];}):[];
  const table=new Map<string,string>();for(const f of publicFacts)if(f.comparisonKey&&!table.has(f.comparisonKey))table.set(f.comparisonKey,'g'+(table.size+1));
  const changed=p.changes?.length?p.changes[p.changes.length-1]:undefined;
  const dated=(r:string)=>{const s=p.sources.get(p.basis,r);return !!(s.publishedDate&&s.retrievedAt);};
  const relations=claimRelations(publicFacts,p.date,p.changes);
  const limits=claimBoundaries(publicFacts,!!p.stockConcept||!!p.positionFocus);
  const readyReads=p.scopes.flatMap(s=>{if(!publicFacts.some(f=>f.queryKey)||!p.registry.admitted('ledger.details','1'))return [];try{const k=p.registry.cacheIdentity({id:'c1',tool:'ledger.details',toolVersion:'1',args:{scopeRef:s.id},after:[],bindings:[]}) as {ledgerQuery?:Query}|null;if(!k?.ledgerQuery)return [];const id=p.digest(canonicalQuery(k.ledgerQuery)),refs=publicFacts.filter(f=>f.queryKey===id&&f.method==='group_sum').map(f=>f.ref);return refs.length?[{scopeRef:s.id,tool:'ledger.details',availableCategoryRefs:refs}]:[];}catch{return [];}});
  const views=p.agency?reportViews(publicFacts):[];
   let shown=p.contextCandidate&&p.dialogue?.shown&&p.shown?{card:p.dialogue.shown,fact:p.shown}:null;
   const lastRead=observed.filter(r=>r.toolId.startsWith('ledger.')||r.toolId.startsWith('obligations.')).at(-1);
   const outcome=lastRead?{tool:lastRead.toolId,status:lastRead.status,...(lastRead.status==='needs_input'?{bindingIssue:lastRead.warnings[0]}:{}),...(lastRead.warnings.includes('AGENT_NO_RECORDED_OBLIGATIONS')?{recordedMatch:'no_active_mandatory_payments'}:lastRead.warnings.includes('AGENT_NO_MATCHING_RECORDED_ROWS')?{recordedMatch:'empty_in_this_scope'}:{})}:undefined;
   const pages=observed.filter(r=>r.memoryPage?.length);
  // A page is navigation, not a financial result. Only the newest page is
  // needed; shrink the optional reminder before it consumes the dialogue budget.
  const latestPage=pages.at(-1),pageBytes=latestPage?.memoryPage?new TextEncoder().encode(JSON.stringify(latestPage.memoryPage)).length:0;
  let dialogue=p.dialogue?structuredClone(p.dialogue):undefined;
  if(dialogue){for(const r of observed){if(r.toolId!=='history.inputs'||r.status!=='ok')continue;const a=delivered.get(r)?.args,card=dialogue.scenarios.find(c=>c.id===a?.scenario);
    if(card&&a?.section==='outputs')delete card.lastOutputs;else if(card)delete card.conditions; // server-returned refs carry the values
   }
   if(pageBytes){const size=()=>new TextEncoder().encode(JSON.stringify(dialogue)).length+pageBytes;
    while(size()>2000&&dialogue.earlier.length)dialogue.earlier.pop();while(size()>2000&&dialogue.recent.length>1)dialogue.recent.shift();
    while(size()>2000&&dialogue.scenarios.length)dialogue.scenarios.pop();if(size()>2000&&dialogue.shown){delete dialogue.shown;shown=null;}
    if(size()>2000)dialogue.recent=[];}
  }
  const once=<T>(v:T):T=>{if(v&&typeof v==='object'&&'question'in v&&'lastQuestion'in v&&v.question===v.lastQuestion){const {lastQuestion,...rest}=v;return rest as T;}return v;};
  const publicCatalog={families:publicToolDirectory,possibleNotPermission:true,execution:'only_current_schemas',missing:{...(!canUseTools?{all:'step_budget'}:{}),...(!p.scopes.length?{ledger:p.scopeReason??'needs_bound_scope'}:{}),...(!catalog.some(x=>x.id==='history.inputs')?{history:'no_permitted_record_for_this_turn'}:{}),...(!schemaIndex.some(x=>x.tool==='sources.read')?{sourcesRead:p.webPolicy?'needs_issued_candidate':'web_not_enabled'}:{}),...(!catalog.some(x=>x.id==='proposal.prepare')?{proposal:'requires_explicit_preview'}:{})}};
  const context={systemCatalog:publicCatalog,...(dialogue?{dialogue}:{}),...((views.length||shown)?{reportViews:[...views.map(({id,kind,label,refs})=>({id,kind,label,total:refs[0]})),...(shown?[{id:shown.card.id,kind:'earlier_published',label:shown.card.label}]:[])]}:{}),...(p.priorEvidence?{priorEvidence:p.priorEvidence}:{}),...(optionFacts.length?{availableComparison:{assumption:'Если одна изменяемая статья снизится со среднего до наблюдаемого минимума; остальные условия неизменны. Это пример по записям, не заданный пользователем бюджет.',baseline:optionFacts[0]!.ref,saving:optionFacts[1]!.ref,alternative:optionFacts[2]!.ref,gap:optionFacts[3]!.ref}}:{}),contextCandidate:once(p.contextCandidate)??null,evidenceState:{...(outcome?{lastRead:outcome}:{}),...(p.scopeReason?{reason:p.scopeReason}:{}),...(p.unresolvedScope?{scopeResolution:'no_broader_read_permitted'}:{}),canReadScopedLedger:p.scopes.length>0,canProposeScopedRead:schemaIndex.some(d=>d.tool==='ledger.select'),privateReads:observed.filter(r=>r.toolId.startsWith('ledger.')||r.toolId.startsWith('analytics.')||r.toolId.startsWith('obligations.')).map(r=>({tool:r.toolId,status:r.status}))},answerPurpose:!p.agency&&methodQuestion(p.question)?'explain_method':'answer_user_goal',...(readyReads.length?{readyReads}:{}),boundaries:limits,relations,...(canUseTools&&groups.length?{availableShares:groups.map(f=>({part:f.ref,total:f.wholeRef,tool:'scenario.compare',op:'ratio'}))}:{}),requiredFactRefs:requiredFacts.map(f=>f.ref),protocol:agentVersion,step:i,question:p.agency?p.question:changed?.remainingQuestion??p.question,...(changed?{currentTask:{status:'ready',field:changed.field,current:changed.current,results:changed.results,pendingEdits:[],instruction:'Разъясни уже рассчитанный результат и допустимые варианты по оставшимся условиям. Правок к исполнению нет.'}}:{}),calendar:{date:p.date,timezone:p.timezone},previous:changed?null:once(p.previous),changes:(p.changes??[]).map(({remainingQuestion:_,...change})=>change),
   citations:[...new Set(p.facts.list(p.basis).flatMap(f=>f.sourceRefs))].map(ref=>{const s=p.sources.get(p.basis,ref);return {ref,title:s.title,host:new URL(s.url).hostname,retrievedAt:s.retrievedAt,...(s.publishedDate?{publishedDate:s.publishedDate}:{})};}),
   webPolicy:p.webPolicy??null,confirmed:publicFacts.map(f=>({...writerFact(f),...(f.variant?{variant:f.variant}:{}),frames:permittedFrames(f,dated,r=>p.facts.get(p.basis,r),p.date),...(f.comparisonKey?{scenarioFamily:table.get(f.comparisonKey)}:{})})),stockEvidence:{reserveCoverage:gap,note:'Из положительного потока или условного ориентира фактический запас не следует.'},answerNow:!canUseTools,remainingModelSteps:remaining,allowedActions:canUseTools?['finish','tools']:['finish'],toolBudget,canUseTools,instruction:stepInstruction(!canUseTools,remaining),locked:p.known,missing:p.agency?missing.filter(f=>!p.missingFields.includes(f)):missing,clarificationFields:missing,capabilities:canUseTools?catalog.filter(d=>schemaIndex.some(e=>e.tool===d.id)):[],ledgerScopes:p.scopes,
   schemas:schemaIndex,
   results:observed.map(r=>({tool:r.toolId,...(r.toolId==='ledger.select'&&r.status==='needs_input'?{inputHint:r.warnings.includes('AGENT_PERIOD_NOT_BOUND')?{field:'period',expected:'Один период из этой части вопроса: дословно или те же from/through включительно. Не расширяй период.'}:{field:'scope',expected:'Проверь роль, оператор и исходную выборку. Не убирай неподтверждённое условие, чтобы получить более широкий ответ.'}}:{}),...(r.ledgerPresentation?{ledgerPresentation:r.ledgerPresentation}:{}),...(r===latestPage&&r.memoryPage?{memoryPage:r.memoryPage}:{}),...(coversSum.has(r)?{alsoAnswers:coversSum.get(r)}:{}),...(delivered.has(r)?{args:delivered.get(r)!.args,...(delivered.get(r)!.bindings.length?{bindings:delivered.get(r)!.bindings}:{})}:{}),...(r.toolId==='sources.reference'&&publishedReferenceScope(delivered.get(r)?.args)?{scope:'published_market_observation_not_individual_contract'}:{}),...(r.toolId==='sources.reference'?{material:r.warnings.includes('AGENT_REFERENCE_DIRECTORY_ONLY')?'official_directory_only':r.facts.length?'verified_facts':'unavailable',links:[...new Set(r.facts.flatMap(f=>f.sourceRefs))].map(ref=>{const v=p.sources.get(p.basis,ref);return {ref,title:v.title,host:new URL(v.url).hostname,retrievedAt:v.retrievedAt};})}:{}),status:r.status,facts:r.facts.filter(f=>!hidden.has(f.ref)).map(f=>f.ref),warnings:r.warnings,...(r.descriptions?.length?{schemasProvided:r.descriptions.map(d=>({tool:d.id,kind:d.kind}))}:{}),...(r.web?.candidates?{candidates:r.web.candidates.map(c=>({ref:c.ref,title:c.title,host:new URL(c.url).hostname,authority:c.authority}))}:{})})),...(repair?{wireCorrection:repair}:{})};
  if(new TextEncoder().encode(agentSystemPrompt+JSON.stringify(context)).length>p.limits.maxContextBytes)return finish('AGENT_CONTEXT_LIMIT');
  let raw:unknown;try{raw=await p.ask(i,agentSystemPrompt,context);calls++;}catch(e){
   const code=safeCode(e);
   if(code==='AGENT_PAID_COMPLETION_LENGTH'||code==='AGENT_PAID_COMPLETION_INVALID'){
    // Never salvage truncated provider text or count a server template as model success.
    // Unknown delivery, journal/authority errors and unproved usage still propagate.
    issues.push({step:i,code,path:'provider.finish'});
    if(code==='AGENT_PAID_COMPLETION_LENGTH'){await p.guard();const saved=availableCompletion(code,calls+1);if(saved)return saved;}
    return {origin:'server_partial',modelCalls:calls+1,toolCalls:steps,issues,
     advice:{version:agentVersion,status:'unavailable',blocks:[{kind:'conclusion',text:code==='AGENT_PAID_COMPLETION_LENGTH'?'Модель не завершила ответ в пределах лимита длины.':'Модель не вернула пригодный ответ.'},{kind:'limitation',text:'Итог не подтверждён. Автоматического повтора не было.'}],sources:[],nextSteps:[],unresolved:[]}};
   }
   if(['AGENT_CONTEXT_LIMIT','ASSISTANT_REQUEST_CONTEXT_LIMIT'].includes(code))return finish('AGENT_CONTEXT_LIMIT');
   if(['ASSISTANT_TURN_DEADLINE','AGENT_DEADLINE'].includes(code))return finish('AGENT_DEADLINE');
   if(code==='ASSISTANT_MODEL_UNAVAILABLE')return finish('AGENT_MODEL_UNAVAILABLE');
   if(['AI_PROJECT_COST_EXHAUSTED','AI_USER_COST_EXHAUSTED','AI_ALLOWANCE_EXHAUSTED'].includes(code))return finish('AGENT_COST_LIMIT');throw e;
  }
  let action:AgentAction;
  try{const pin=(c:ToolCall)=>{if(c.tool!=='calculator.run'||!p.changes?.length)return;
    const desc=p.registry.describe(c.tool,String(c.args.kind)).inputSchema;
    for(const [field,ref] of Object.entries(lockedSlots(desc)))if(Object.hasOwn(c.args,field)||!c.bindings.some(b=>b.targetField===field&&b.factRef===ref))throw new Error('AGENT_APPLIED_OPERAND_CHANGED');
   };const checkVisible=(c:ToolCall)=>{pin(c);
    if(p.scopedDerivations&&!schemaIndex.some(s=>s.tool===c.tool&&(c.tool!=='calculator.run'||s.kind===c.args.kind)))throw new WireIssue({code:'AGENT_TOOL_NOT_OFFERED_ON_STEP',path:'calls.tool',tool:c.tool});
    if(p.scopedDerivations&&(c.tool==='calculator.describe'||c.tool==='catalog.describe')){const offered=schemaIndex.find(e=>e.tool===c.tool);if(!offered)throw new WireIssue({code:'AGENT_DISCOVERY_NOT_NEEDED',path:'calls.args',tool:c.tool});try{assertClosedSchema(c.args,offered.schema);}catch(e){if(c.tool==='calculator.describe'&&allSchemas.some(s=>s.tool==='calculator.run'&&s.kind===c.args.kind))throw new WireIssue({code:'AGENT_DISCOVERY_NOT_NEEDED',path:'calls.args',tool:c.tool});throw e;}}if(c.tool==='scenario.compare'||c.tool==='scenario.compose')for(const v of [c.args.left,c.args.right]){if(typeof v!=='string'||hidden.has(v)||!publicFacts.some(f=>f.ref===v))throw new Error('AGENT_FACT_REF_UNKNOWN');}p.registry.validate(c);
    if(p.scopedDerivations&&['scenario.compose','scenario.compare','scenario.portion','sources.read','calculator.describe','catalog.describe'].includes(c.tool)){const offered=schemaIndex.find(s=>s.tool===c.tool);if(offered)try{assertClosedSchema(c.args,offered.schema);}catch{throw new WireIssue({code:'AGENT_STEP_ARGUMENTS_NOT_OFFERED',path:'calls.args',tool:c.tool});}}
   };
   const stepSourceRefs=new Set(publicFacts.flatMap(f=>f.sourceRefs));
   const claimScope={agency:p.agency,noIntake:!!p.stockConcept||p.consultation&&!missing.length,limits,relations,date:p.date,getFact:(r:string)=>{if(!publicFacts.some(f=>f.ref===r))throw new TypeError('AGENT_FACT_REF_UNKNOWN');return p.facts.get(p.basis,r);},dated,incompatible:(t:string)=>incompatibleClaim(t,publicFacts,gap,p.stockConcept),required:requiredFacts.map(f=>f.ref)};
   const decode=(v:unknown)=>modelAction(v,{...prose,preparedRefs:requiredFacts.map(f=>f.ref),maxCalls:Math.min(16,p.limits.maxToolActions),admitted:p.registry.admitted,checkArgs:checkVisible,checkDeferred:c=>{pin(c);p.registry.validateDeferred(c);},
    fact:r=>{if(hidden.has(r))throw new Error('AGENT_FACT_IN_PARTITION');if(!publicFacts.some(f=>f.ref===r))throw new Error('AGENT_FACT_REF_UNKNOWN');return p.facts.get(p.basis,r);},source:r=>{if(!stepSourceRefs.has(r))throw new Error('AGENT_SOURCE_UNKNOWN');return p.sources.get(p.basis,r);},missingField:f=>missing.includes(f)},p.registry.catalog(),(id,k)=>{if(p.scopedDerivations&&id==='calculator.run'&&!schemaIndex.some(e=>e.tool===id&&('kind' in e?e.kind:undefined)===k))throw new WireIssue({code:'AGENT_TOOL_NOT_OFFERED_ON_STEP',path:'calls.args',tool:id});return p.registry.describe(id,k).inputSchema;},claimScope);
   let decoded:ReturnType<typeof modelAction>;let trimmed=false;let composed=false,joined=0;
   const chosenTopic=splitTopicAction(raw,!!p.contextCandidate);let candidate=chosenTopic.raw;let selectedView:typeof views[number]|undefined,showPrior=false;
   if(candidate&&typeof candidate==='object'&&Object.hasOwn(candidate,'report')){
    const {report,...rest}=candidate as Record<string,unknown>;selectedView=views.find(v=>v.id===report);
    showPrior=!!shown&&report===shown.card.id&&chosenTopic.linked;
    if(!selectedView&&!showPrior||rest.kind!=='finish')throw new WireIssue({code:'AGENT_REPORT_VIEW_INVALID',path:'report'});
    candidate=rest;
   }
   decoded=decode(candidate);if(decoded.action.kind==='tools'&&decoded.action.calls.some(c=>c.tool==='history.inputs'&&!Object.hasOwn(c.args,'scenario')||c.tool==='history.disclosed'&&!Object.hasOwn(c.args,'scenario')||p.requiresTopicForScope&&/^ledger\./u.test(c.tool))&&!chosenTopic.linked)throw new WireIssue({code:'AGENT_TOPIC_LINK_REQUIRED',path:'topicLink'});if(raw&&typeof raw==='object'&&Object.hasOwn(raw,'topicLink'))topicLinked=chosenTopic.linked;
   action=decoded.action;repair=null;
   const cm=decoded.claimMeta;if(cm?.issues.length){trimmed=true;for(const issue of cm.issues)issues.push({step:i,...issue});}
   if(decoded.errors.length){partialBatch=true;for(const e of decoded.errors)issues.push({step:i,...e});repair={rejected:decoded.errors,instruction:'Используй полученные результаты. Исправь только отклонённую часть или явно обозначь ограничение.'};repaired=true;}
   if(action.kind==='finish'){
    // Presence of a JSON 'recommendation' label cannot prove that a
    // suggestion exists, and absence cannot prove that the answer is wrong.
    const review=new Set(cm?.review??[]);
    if(p.consultation&&!action.blocks.some(b=>b.kind==='recommendation')&&!action.nextSteps.length)review.add('REVIEW_ACTIONABILITY');
    const reviewNotes=(cm?.reviewNotes??[]).map(n=>({...n,step:i}));
    // Publish the exact completed operations even if the writer only asks a
    // question or uses a heading. Never treat a free numeral as its evidence.
    const refs=new Set(action.blocks.flatMap(b=>b.segments.flatMap(s=>'factRef'in s?[s.factRef]:[])));
    if(optionFacts.slice(1).some(f=>refs.has(f.ref)))requiredFacts.push(...optionFacts);
    const displayed=new Set([...refs].map(r=>p.facts.get(p.basis,r).observationKey??r));
    const optedBundle=p.agency&&candidate&&typeof candidate==='object'&&'parts'in candidate&&Array.isArray(candidate.parts)&&candidate.parts.some((v:{type?:string;ref?:string})=>v?.type==='option'&&v.ref===optionFacts[2]?.ref);
    for(const f of (p.agency?(optedBundle?[...optionFacts,...(goal?[goal]:[])]:[]):requiredFacts)){if(!displayed.has(f.observationKey??f.ref)){action.blocks.push({kind:'explanation',segments:[{factRef:f.ref}]});refs.add(f.ref);displayed.add(f.observationKey??f.ref);composed=true;joined++;}}
    if(refs.size)composed=true;
    const authored=action.blocks.flatMap(b=>b.segments.flatMap(s=>'text'in s?[s.text]:[])).join(' ');
    if(publicFacts.some(f=>f.outputKey==='target_contribution')&&!/ипотек|кредит/iu.test(p.question)&&/ипотечн|сумма кредита|кредитн[а-я]* (?:ставк|програм|продукт)/iu.test(authored)){
     reviewNotes.push({step:i,path:'answer',code:'REVIEW_TOPIC_CONTINUITY'});
    }
    if((p.task==='debt-compare'&&!/процент/iu.test(authored))||(p.task==='debt-reserve'&&!/досрочн|погашен/iu.test(authored)))reviewNotes.push({step:i,path:'answer',code:'REVIEW_REQUEST_COVERAGE'});
    // Backward-compatible compact presentation: a single cited sum after a
    // short heading is already a selection; no second model call or inferred rows.
    let linkedHeading=false;
    if(!selectedView&&p.agency&&candidate&&typeof candidate==='object'&&'parts'in candidate&&Array.isArray(candidate.parts)){
     const headings=candidate.parts.filter((x:Record<string,unknown>)=>x?.type==='answer'&&typeof x.text==='string'&&x.text.length<=150&&!/[.!?;]/u.test(x.text)&&x.text.endsWith(':'));
     if(headings.length===1&&headings[0]?.evidence?.ref){selectedView=views.find(v=>v.kind==='sum'&&v.refs[0]===headings[0].evidence.ref);linkedHeading=!!selectedView;}
    }
    const renderedParts=new Set<string>(),advice=renderAdvice(action,p.basis,p.facts,p.sources,!cm,cm?.usedBoundaries,p.agency,renderedParts);
    // Navigation is not proof of the author's statements. A verified directory page
    // can be offered for reading without inserting its generic heading into the answer.
    const navigational=new Set(publicFacts.filter(f=>f.sourceKind==='public'&&f.outputKey==='official_section_link').flatMap(f=>f.sourceRefs));
    const factualUrls=new Set(publicFacts.filter(f=>f.sourceKind==='public'&&f.outputKey!=='official_section_link').flatMap(f=>f.sourceRefs.map(ref=>p.sources.get(p.basis,ref).url)));
    for(const r of navigational)if(factualUrls.has(p.sources.get(p.basis,r).url))navigational.delete(r);
    const navUrls=new Set([...navigational].map(r=>p.sources.get(p.basis,r).url));if(navUrls.size){
     advice.sources=advice.sources.filter(s=>!navUrls.has(s.url));advice.furtherReading=[...navigational].slice(0,4).map(r=>{const {title,url,retrievedAt}=p.sources.get(p.basis,r);return {title,url,retrievedAt};});
    }
    if(showPrior&&shown){
     const ref=p.facts.add(p.basis,structuredClone(shown.fact)),f=p.facts.get(p.basis,ref);refs.add(ref);const parts=describeParts(f);if(parts)renderedParts.add(ref);
     advice.blocks.unshift({kind:'conclusion',text:f.label+': '+f.display+'.',prominent:true},...(parts?[{kind:'explanation' as const,text:parts,prominent:true as const}]:[]));
     advice.basisNotes=[...new Set([...(advice.basisNotes??[]),'Ранее показано за '+f.period!.from+' — '+f.period!.through+(f.scopeLabel?' · '+f.scopeLabel:'')+'.',...(f.coverage==='partial'?['По учтённым операциям за выбранный период.']:[])])];if(f.coverage==='partial')advice.status='partial';composed=true;
    }
    if(selectedView){
     const result=presentView(selectedView,r=>p.facts.get(p.basis,r)),presented=new Set(selectedView.refs);
     const drop=new Set<number>();action.blocks.forEach((b,n)=>{
      const rs=b.segments.flatMap(s=>'factRef'in s?[s.factRef]:[]);
      if(rs.length&&rs.every(r=>presented.has(r))&&b.kind!=='recommendation'&&(linkedHeading&&b.kind==='conclusion'&&b.segments.some(s=>'text'in s&&s.text.endsWith(':'))||b.segments.every(s=>'factRef'in s||s.text===p.facts.get(p.basis,rs[0]!).label+': '))||!rs.length&&b.kind==='conclusion'&&advice.blocks[n]?.text.endsWith(':'))drop.add(n);
     });
     if(selectedView.kind==='components')renderedParts.add(selectedView.refs[0]!);
     const rendered=new Set(result.blocks.map(b=>b.text));const rest=advice.blocks.filter((b,n)=>!drop.has(n)&&!rendered.has(b.text)&&b.text!=='Вывод относится к учтённым операциям. Полнота личных данных не подтверждена.'&&b.text!=='Расчёт опирается на доступные записи. Полнота данных не подтверждена.');
     advice.blocks=[...result.blocks,...rest];advice.basisNotes=[...new Set([...(result.basisNotes??[]),...(advice.basisNotes??[])])];
     for(const r of selectedView.refs)refs.add(r);if(p.facts.get(p.basis,selectedView.refs[0]!).coverage==='partial')advice.status='partial';
    }
    if(trimmed)advice.status='partial';
    if(!cm)for(const [n,b] of advice.blocks.entries()){
      const code=incompatibleClaim(b.text,publicFacts,gap,p.stockConcept)||(/\p{N}|(?:тысяч|миллион|процент|рубл)/iu.test(b.text)?'REVIEW_AUTHORED_NUMBER':undefined);
      if(code&&reviewNotes.length<48)reviewNotes.push({code,path:'blocks['+n+']',step:i});
    }
    if(partialBatch){advice.status='partial';advice.blocks.push({kind:'limitation',text:'Часть запрошенных действий не прошла проверку. Вывод относится только к полученным результатам.'});}
    for(const code of review)if(!reviewNotes.some(n=>n.code===code)&&reviewNotes.length<64)reviewNotes.push({step:i,path:'answer',code});
    const question=decoded.pending;
    if(question)advice.status=['amount_role','ledger_scope'].includes(question.field)?'clarify':'partial';
    const faster=prepared.some(c=>c.tool==='sources.reference')&&relevant().find(f=>f.label==='Взнос для сокращения срока на месяц'&&f.sourceKind==='calculation');
    if(!p.agency&&faster&&!refs.has(faster.ref))advice.blocks.push({kind:'explanation',text:'Для сравнения: на месяц раньше при том же старте и без процентов понадобится '+faster.display+' в месяц. Рыночная ставка в этом сценарии не используется.'});
    return {topicLinked,publishedParts:[...renderedParts],...(reviewNotes.length?{reviewNotes}:{}),publishedFactRefs:[...refs],...(cm?{claimStats:{accepted:cm.authored,rejected:cm.issues.length,serverAppended:cm.appended+joined,format:'parts',...(review.size?{review:[...review]}:{})}}:{}),origin:trimmed?'model_partial':composed?'model_with_server_facts':'model',advice,...(question?{field:question.field}:{}),modelCalls:calls,toolCalls:steps,issues};
   }
  }catch(e){const detail=e instanceof WireIssue?e.issue:{code:safeCode(e),path:'action'};issues.push({step:i,...detail});if(fatal(detail.code)&&detail.code!=='AGENT_PERSONAL_BASIS_MISSING'&&detail.code!=='AGENT_BINDING_BASIS_REQUIRED')throw e;
   if(detail.tool==='calculator.run'&&detail.code.startsWith('AGENT_CALC_')&&(repaired||i+1>=p.limits.maxModelCalls))return {topicLinked,origin:'server_partial',advice:{version:agentVersion,status:'unavailable',blocks:[{kind:'conclusion',text:'Не удалось выполнить расчёт по переданным условиям. Проверенного результата пока нет.'}],sources:[],nextSteps:[],unresolved:[]},modelCalls:calls,toolCalls:steps,issues};
   if(detail.tool==='history.revise'&&detail.code.startsWith('AGENT_EDIT_')&&(repaired||i+1>=p.limits.maxModelCalls)){
    const u=(detail as {expected?:string[]}).expected?.[1],quantity=({months:'срок в месяцах',days:'срок в днях',RUB:'сумму в рублях',percent:'ставку в процентах'} as Record<string,string>)[u??'']??'значение изменённого условия';
    return {topicLinked,origin:'clarification',advice:{version:agentVersion,status:'clarify',blocks:[{kind:'conclusion',text:'Уточните '+quantity+', чтобы я пересчитал выбранный вариант. Остальные условия менять не нужно.'}],sources:[],nextSteps:[],unresolved:[]},field:'decision',modelCalls:calls,toolCalls:steps,issues};
   }
   if(detail.code==='AGENT_DISCOVERY_NOT_NEEDED'&&qualifiedGuidance(p.question,relevant(),'AGENT_REPEATED_TOOL',p.task))return finish('AGENT_REPEATED_TOOL');
    if(['AGENT_TOOL_NOT_OFFERED_ON_STEP','AGENT_APPLIED_OPERAND_CHANGED'].includes(detail.code)&&p.changes?.length&&requiredFacts.length)return finish('AGENT_INVALID_ACTION');
   const recoveryReason=detail.code==='AGENT_UNVERIFIED_NARRATIVE'?'AGENT_INVALID_ACTION':detail.code;if(['AGENT_FIELD_NOT_MISSING','AGENT_UNVERIFIED_NARRATIVE'].includes(detail.code)&&qualifiedGuidance(p.question,relevant(),recoveryReason,p.task))return finish(recoveryReason);if(typeof raw==='object'&&raw&&'kind'in raw&&raw.kind==='finish')return finish('AGENT_INVALID_ACTION');if(detail.code==='AGENT_FACT_IN_PARTITION'||repaired||i+1>=p.limits.maxModelCalls)return finish('AGENT_INVALID_ACTION');repaired=true;repair={...detail,fix:repairHint(detail.code)};continue;}
  if(action.kind==='clarify'&&prepared.length&&p.facts.list(p.basis).some(f=>f.sourceKind==='ledger'))return finish('AGENT_FIELD_NOT_MISSING');
  if(action.kind==='clarify')return {topicLinked,origin:'clarification',advice:{version:agentVersion,status:'clarify',blocks:[{kind:'conclusion',text:action.question}],sources:[],nextSteps:[],unresolved:[]},field:action.field,options:action.options,modelCalls:calls,toolCalls:steps,issues};
  if(!canUseTools)return finish('AGENT_MODEL_LIMIT');
  const callsInBatch=action.calls;if(privatePrepared&&preparedRefs.size&&callsInBatch.some(c=>['ledger.query','ledger.details','analytics.cashflow','analytics.read','obligations.read','obligations.window'].includes(c.tool)&&!cache.has(keyOf(c)??'')&&!prepared.some(x=>x.args.scopeRef!==undefined&&x.args.scopeRef===c.args.scopeRef&&['ledger.query','ledger.details'].includes(c.tool)&&!Object.hasOwn(c.args,'metric')))&&qualifiedGuidance(p.question,relevant(),'AGENT_REPEATED_TOOL',p.task))return finish('AGENT_REPEATED_TOOL');if(i===0&&prepared.length&&callsInBatch.some(c=>Number(c.id.slice(1))>9000))return finish('AGENT_INVALID_ACTION');const completed=new Map<string,ToolResult>();
  let executed=0;const hits:ToolResult[]=[];
  if(external+callsInBatch.filter(c=>p.registry.catalog().some(e=>e.id===c.tool&&e.effect==='public_read')).length>p.limits.maxExternalRequests)return finish('AGENT_EXTERNAL_LIMIT');
  // Preflight rejects loops before doing any work in this batch.
  const keys=callsInBatch.map(c=>p.digest(canonicalFinancial({tool:c.tool,v:c.toolVersion,args:c.args,bindings:c.bindings})));
  for(const [ix,k] of keys.entries()){const c=callsInBatch[ix]!;if(!['read','calculate'].includes(effectOf(c))){if(seen.has(k))return finish('AGENT_REPEATED_TOOL');seen.add(k);}}
  // Only for the two independent native reads with no other DAG consumer.
  // Never claim an unsuccessful/partial-without-sum result is the total.
  const pair=(()=>{
   if(!p.agency||callsInBatch.length!==2||callsInBatch.some(c=>c.after.length||c.bindings.length))return;
   const sum=callsInBatch.find(c=>c.tool==='ledger.query'),detail=callsInBatch.find(c=>c.tool==='ledger.details');
   if(!sum||!detail||sum.args.scopeRef!==detail.args.scopeRef||cache.has(keyOf(sum)??'')||cache.has(keyOf(detail)??''))return;
   const query=(c:ToolCall)=>(p.registry.cacheIdentity(c) as {ledgerQuery?:Query}|null)?.ledgerQuery;
   const q=query(sum),g=query(detail);if(q&&g&&sameAdditiveProjection(q,g))return {sum,detail,key:p.digest(canonicalQuery(g)),direction:q.metric==='expenses'?'expense':'income'};
  })();
  while(completed.size<callsInBatch.length){
   const groups=pair&&completed.get(pair.detail.id);
   if(pair&&groups&&!completed.has(pair.sum.id)&&['ok','partial'].includes(groups.status)){
    const total=groups.facts.find(f=>f.queryKey===pair.key&&f.method==='sum'&&f.outputKey==='sum'&&f.direction===pair.direction&&f.unit==='money'&&f.sourceKind==='ledger'&&f.period&&['exact','partial'].includes(f.coverage));
    if(total){await p.guard();coversSum.set(groups,{tool:pair.sum.tool,args:pair.sum.args,fact:total.ref});break;}
   }
   const ready=callsInBatch.filter(c=>!completed.has(c.id)&&c.after.every(d=>completed.has(d))&&!(pair&&!groups&&c===pair.sum));
   if(!ready.length)throw new Error('AGENT_DEPENDENCY_INVALID');
   const blocked=ready.filter(c=>c.after.some(d=>!['ok','partial'].includes(completed.get(d)!.status)));
   for(const c of blocked){const r:ToolResult={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'unavailable',facts:[],warnings:['AGENT_DEPENDENCY_NOT_READY']};completed.set(c.id,r);observed.push(r);}
   const todo=ready.filter(c=>!completed.has(c.id));if(!todo.length)continue;
   if(p.now()>=p.deadline)return finish('AGENT_DEADLINE');
   // Public I/O and previews are individually fenced. Independent native reads
   // and calculations share bounded concurrency and stable publication order.
   const parallel=(c:ToolCall)=>['read','calculate'].includes(effectOf(c));
   const batch=parallel(todo[0]!)?todo.filter(parallel).slice(0,p.limits.maxConcurrentTools):[todo[0]!];
   const material:ToolCall[]=[];for(const c of batch){
    try{const bindings=c.bindings.map(b=>{const edge=callFact(b.factRef);if(!edge)return b;const parent=completed.get(edge[1]!),candidates=parent?.facts.filter(f=>f.outputKey===edge[2])??[];
      if(candidates.length!==1)throw new TypeError('AGENT_DEPENDENCY_RESULT_UNKNOWN');return {...b,factRef:candidates[0]!.ref};});
     const resolved={...c,bindings};p.registry.validate(resolved);const k=keyOf(resolved),cached=k&&cache.get(k);
     if(cached){hits.push(cached);await p.guard();completed.set(c.id,{...cached,callId:c.id});continue;}
     // Identical nodes in one ready layer consume the first result next round.
     if(k&&material.some(m=>keyOf(m)===k))continue;material.push(resolved);
    }catch(e){if(fatal(safeCode(e)))throw e;const r:ToolResult={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'failed',facts:[],warnings:[safeCode(e)]};completed.set(c.id,r);observed.push(r);}
   }
   if(steps+material.length>p.limits.maxToolActions)return finish('AGENT_TOOL_LIMIT');
   try{const results=await runReady(material,i);for(const [ix,r] of results.entries()){const k=keyOf(material[ix]!);if(k)cache.set(k,r);completed.set(r.callId,r);observed.push(r);executed++;}}
   catch(e){if(safeCode(e)==='AGENT_UNKNOWN_TOOL_RESULT')return finish('AGENT_UNKNOWN_TOOL_RESULT');throw e;}

  }
  if(!executed&&hits.length!==callsInBatch.length)return finish('AGENT_INVALID_ACTION');
  if(!executed){await p.guard();issues.push({step:i,path:'calls',code:'AGENT_REPEATED_TOOL'});return availableCompletion('AGENT_REPEATED_TOOL',calls,hits)??{origin:'server_partial',modelCalls:calls,toolCalls:steps,issues,advice:{version:agentVersion,status:'unavailable',blocks:[{kind:'conclusion',text:'Запрошенный источник не дал подтверждённых сведений. Идентичный запрос не отправлялся повторно.'}],sources:[],unresolved:['Новых сведений для ответа нет.'],nextSteps:[]}};}
 }
 return finish('AGENT_MODEL_LIMIT');
}
