import {assertClosedSchema} from '../closed-schema.ts';
import {claimBoundaries,claimRelations,permittedFrames,legacyIndependentStep} from './claim-wire.ts';
import {discoveryMenu,methodQuestion} from './step-menu.ts';
import {currentDerivation} from './scenarios.ts';
import {writerPolicy,incompatibleClaim,isIntakeForm,personalIntake,unsupportedFormula} from './writer-policy.ts';
import {operandField} from './context.ts';
import {compareTargetYield} from './advice-basis.ts';
import {materialFacts,qualifiedGuidance} from './guidance.ts';
import {modelAction,WireIssue} from './model-wire.ts';
import {agentVersion,callFact,type AgentAction,type ToolCall} from './contracts.ts';
import {agentSystemPrompt,stepInstruction} from './prompt.ts';
import {renderAdvice,type AgentAdvice} from './answer.ts';
import {writerFact,meaning,reserveCoverage,AgentFacts,type AgentBasis} from './facts.ts';
import {SourceBook} from './reference.ts';
import {AgentRegistry,type ToolResult,type WebEvidence} from './registry.ts';
import type {AgentLimits} from './limits.ts';
import type {AgentStep} from './progress.ts';
import type {Query} from '../registry.ts';
import {canonicalFinancial,canonicalQuery} from '../next/financial-equality.ts';
type Port={contextCandidate?:{question:string;kind:'previous_user_topic_not_bound'}|null;deriveNative?:(results:readonly ToolResult[])=>{ref:string;label:string;note:string}|undefined;scopedDerivations?:boolean;changes?:readonly {status:'applied';remainingQuestion?:string;field:string;before:string;current:string;results:string[]}[];stockConcept?:boolean;positionFocus?:boolean;task?:import('./advice-basis.ts').AdvisoryTask;prepared?:readonly {tool:string;args:Record<string,unknown>}[];limits:AgentLimits;basis:AgentBasis;facts:AgentFacts;sources:SourceBook;registry:AgentRegistry;question:string;date:string;timezone:string;previous:unknown;
 scopes:{id:string;label:string}[];known:{field:string;ref:string;quote?:string;source?:'user_statement';conditional?:true;estimate?:true}[];initialSchemas:{tool:string;schema:unknown;kind?:string}[];missingFields:string[];consultation?:boolean;webPolicy?:string;restoreWeb?:(w:WebEvidence)=>void;deadline:number;
 ask:(index:number,prompt:string,input:unknown)=>Promise<unknown>;guard:()=>Promise<void>;digest:(s:string)=>string;
 records:()=>readonly AgentStep[];record:(s:AgentStep)=>Promise<void>;now:()=>number};
const safeCode=(e:unknown)=>e instanceof Error&&/^[A-Z][A-Z_0-9]{2,79}$/u.test(e.message)?e.message:'AGENT_TOOL_FAILED';
function repairHint(code:string){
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
export type AgentLoopResult={publishedFactRefs?:string[];claimStats?:{accepted:number;rejected:number;serverAppended:number;format:string;review?:string[]};origin:'model_partial'|'model'|'model_with_server_facts'|'server_conclusion'|'server_recovery'|'server_partial'|'clarification';advice:AgentAdvice;field?:string;options?:string[];modelCalls:number;toolCalls:number;issues?:{step:number;code:string;path:string;tool?:string}[]};
export async function runAgentLoop(p:Port):Promise<AgentLoopResult>{
 const cache=new Map<string,ToolResult>(),seen=new Set<string>(),observed:ToolResult[]=[];let finishOnly=false;let calls=0,steps=0,external=0,repair:unknown=null,repaired=false;
 let partialBatch=false;
 const issues:{step:number;code:string;path:string;tool?:string}[]=[];
 const privatePrepared=(p.prepared??[]).some(c=>c.tool.startsWith('ledger.')||c.tool==='analytics.cashflow');
 const preparedRefs=new Set<string>();const relevant=()=>p.facts.list(p.basis).filter(f=>f.sourceKind!=='ledger'||(!privatePrepared||preparedRefs.has(f.ref)));
 const finish=(reason:string)=>{
  const facts=relevant(),recovered=qualifiedGuidance(p.question,facts,reason,p.task),advice=recovered??partial(p,reason);
  const projection=facts.find(f=>f.label==='Срок при условном сохранении ставки');if(projection&&advice.blocks.some(b=>b.text.includes(projection.display)))for(const ref of projection.sourceRefs){
   const {ref:_,...citation}=p.sources.get(p.basis,ref);if(!advice.sources.some(v=>v.url===citation.url))advice.sources.push(citation);
  }
  return {origin:recovered?'server_recovery' as const:'server_partial' as const,advice,modelCalls:calls,toolCalls:steps,issues};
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
  const outcomes=await Promise.allSettled(markers.map(({c,old})=>old?Promise.resolve(async()=>restore(p,old)):p.registry.defer({...c,after:[]})));
  const out:ToolResult[]=[];
  for(const [j,{c,old,marker}] of markers.entries()){
   const pending=outcomes[j]!;let r:ToolResult;
   try{if(pending.status==='rejected')throw pending.reason;r=await pending.value();}
   catch(e){const code=safeCode(e);if(fatal(code))throw e;r={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'failed',facts:[],warnings:[code]};}
   if(!old){const sources=[...new Set(r.facts.flatMap(f=>f.sourceRefs))].map(ref=>p.sources.get(p.basis,ref));
    await p.guard();await p.record({...marker,state:r.status==='failed'?'failed':'done',payload:{result:r,sources} satisfies CheckpointPayload});}
   out.push(r);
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
 for(let i=0;i<p.limits.maxModelCalls;i++){
  // Only uses proved inputs; no provider call, network or DB work here.
  if(prepared.some(c=>c.tool==='sources.reference'))compareTargetYield(p.facts,p.basis,p.known as {field:string;ref:`f${number}`}[]);

  if(p.now()>=p.deadline)return finish('AGENT_DEADLINE');await p.guard();
  const requiredFacts=materialFacts(relevant(),p.task);
  const remaining=p.limits.maxModelCalls-i,toolBudget=Math.max(0,p.limits.maxToolActions-steps);
  const canUseTools=!finishOnly&&remaining>1&&toolBudget>0;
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
  const publicFacts=p.facts.list(p.basis).filter(f=>!hidden.has(f.ref)&&(!privatePrepared||f.sourceKind!=='ledger'||observed.some(r=>r.facts.some(x=>x.ref===f.ref))));
  // No current adapter attests an earmarked reserve on a date; never
  // substitute an opening goal balance or surplus for that missing operand.
  const gap=reserveCoverage(publicFacts,p.date);
  const prose=writerPolicy(publicFacts);
  const groups=publicFacts.filter(f=>f.wholeRef&&publicFacts.some(w=>w.ref===f.wholeRef&&BigInt(w.value)>0n));
  const allSchemas=[...new Map([...p.initialSchemas,...observed.flatMap(o=>(o.descriptions??[]).map(d=>({tool:d.id,schema:d.schema,...(d.kind?{kind:d.kind}:{})})))].map(d=>[d.tool+('kind'in d?':'+d.kind:''),d])).values()];
  const lockedSlots=(schema:unknown)=>Object.fromEntries((p.changes??[]).filter(c=>Object.hasOwn((schema as {properties?:object}).properties??{},c.field)).map(c=>[c.field,c.current]));
  const scopedMenu=discoveryMenu(allSchemas,methodQuestion(p.question));
   const schemaIndex=canUseTools?scopedMenu.flatMap(e=>{const shape=p.scopedDerivations?currentDerivation(e.tool,publicFacts):undefined;return shape===null?[]:[{...e,schema:shape??e.schema,...(e.tool==='calculator.run'?{lockedSlots:lockedSlots(e.schema)}:{})}];}):[];
  const table=new Map<string,string>();for(const f of publicFacts)if(f.comparisonKey&&!table.has(f.comparisonKey))table.set(f.comparisonKey,'g'+(table.size+1));
  const changed=p.changes?.length?p.changes[p.changes.length-1]:undefined;
  const dated=(r:string)=>{const s=p.sources.get(p.basis,r);return !!(s.publishedDate&&s.retrievedAt);};
  const relations=claimRelations(publicFacts,p.date,p.changes);
  const limits=claimBoundaries(publicFacts,!!p.stockConcept||!!p.positionFocus);
  const readyReads=p.scopes.flatMap(s=>{if(!publicFacts.some(f=>f.queryKey)||!p.registry.admitted('ledger.details','1'))return [];try{const k=p.registry.cacheIdentity({id:'c1',tool:'ledger.details',toolVersion:'1',args:{scopeRef:s.id},after:[],bindings:[]}) as {ledgerQuery?:Query}|null;if(!k?.ledgerQuery)return [];const id=p.digest(canonicalQuery(k.ledgerQuery)),refs=publicFacts.filter(f=>f.queryKey===id&&f.method==='group_sum').map(f=>f.ref);return refs.length?[{scopeRef:s.id,tool:'ledger.details',availableCategoryRefs:refs}]:[];}catch{return [];}});
   const context={contextCandidate:p.contextCandidate??null,evidenceState:{canReadScopedLedger:p.scopes.length>0,queried:observed.filter(r=>r.toolId.startsWith('ledger.')||r.toolId.startsWith('analytics.')||r.toolId==='obligations.read').map(r=>({tool:r.toolId,status:r.status}))},answerPurpose:methodQuestion(p.question)?'explain_method':'answer_user_goal',...(readyReads.length?{readyReads}:{}),boundaries:limits,relations,...(canUseTools&&groups.length?{availableShares:groups.map(f=>({part:f.ref,total:f.wholeRef,tool:'scenario.compare',op:'ratio'}))}:{}),requiredFactRefs:requiredFacts.map(f=>f.ref),protocol:agentVersion,step:i,question:changed?.remainingQuestion??p.question,...(changed?{currentTask:{status:'ready',field:changed.field,current:changed.current,results:changed.results,pendingEdits:[],instruction:'Разъясни уже рассчитанный результат и допустимые варианты по оставшимся условиям. Правок к исполнению нет.'}}:{}),calendar:{date:p.date,timezone:p.timezone},previous:changed?null:p.previous,changes:(p.changes??[]).map(({remainingQuestion:_,...change})=>change),
   citations:[...new Set(p.facts.list(p.basis).flatMap(f=>f.sourceRefs))].map(ref=>{const s=p.sources.get(p.basis,ref);return {ref,title:s.title,host:new URL(s.url).hostname,retrievedAt:s.retrievedAt,...(s.publishedDate?{publishedDate:s.publishedDate}:{})};}),
   webPolicy:p.webPolicy??null,confirmed:publicFacts.map(f=>({...writerFact(f),frames:permittedFrames(f,dated,r=>p.facts.get(p.basis,r),p.date),...(f.comparisonKey?{scenarioFamily:table.get(f.comparisonKey)}:{})})),stockEvidence:{reserveCoverage:gap,note:'Из положительного потока или условного ориентира фактический запас не следует.'},answerNow:!canUseTools,remainingModelSteps:remaining,allowedActions:canUseTools?['finish','tools']:['finish'],toolBudget,canUseTools,instruction:stepInstruction(!canUseTools,remaining),locked:p.known,missing,capabilities:canUseTools?catalog.filter(d=>schemaIndex.some(e=>e.tool===d.id)):[],ledgerScopes:p.scopes,
   schemas:schemaIndex,
   results:observed.map(r=>({tool:r.toolId,status:r.status,facts:r.facts.filter(f=>!hidden.has(f.ref)).map(f=>f.ref),warnings:r.warnings,...(r.descriptions?.length?{schemasProvided:r.descriptions.map(d=>({tool:d.id,kind:d.kind}))}:{}),...(r.web?.candidates?{candidates:r.web.candidates.map(c=>({ref:c.ref,title:c.title,host:new URL(c.url).hostname,authority:c.authority}))}:{})})),...(repair?{wireCorrection:repair}:{})};
  if(new TextEncoder().encode(agentSystemPrompt+JSON.stringify(context)).length>p.limits.maxContextBytes)return finish('AGENT_CONTEXT_LIMIT');
  let raw:unknown;try{raw=await p.ask(i,agentSystemPrompt,context);calls++;}catch(e){
   const code=safeCode(e);
   if(code==='AGENT_PAID_COMPLETION_LENGTH'||code==='AGENT_PAID_COMPLETION_INVALID'){
    // Never salvage truncated provider text or count a server template as model success.
    // Unknown delivery, journal/authority errors and unproved usage still propagate.
    issues.push({step:i,code,path:'provider.finish'});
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
   };const checkVisible=(c:ToolCall)=>{pin(c);if(p.scopedDerivations&&(c.tool==='calculator.describe'||c.tool==='catalog.describe')){const offered=schemaIndex.find(e=>e.tool===c.tool);if(!offered)throw new WireIssue({code:'AGENT_DISCOVERY_NOT_NEEDED',path:'calls.args',tool:c.tool});try{assertClosedSchema(c.args,offered.schema);}catch(e){if(c.tool==='calculator.describe'&&allSchemas.some(s=>s.tool==='calculator.run'&&s.kind===c.args.kind))throw new WireIssue({code:'AGENT_DISCOVERY_NOT_NEEDED',path:'calls.args',tool:c.tool});throw e;}}if(c.tool==='scenario.compare'||c.tool==='scenario.compose')for(const v of [c.args.left,c.args.right]){if(typeof v!=='string'||hidden.has(v)||!publicFacts.some(f=>f.ref===v))throw new Error('AGENT_FACT_REF_UNKNOWN');}p.registry.validate(c);};
   const claimScope={noIntake:!!p.stockConcept||p.consultation&&!missing.length,limits,relations,date:p.date,getFact:(r:string)=>{if(!publicFacts.some(f=>f.ref===r))throw new TypeError('AGENT_FACT_REF_UNKNOWN');return p.facts.get(p.basis,r);},dated,incompatible:(t:string)=>incompatibleClaim(t,publicFacts,gap,p.stockConcept),required:requiredFacts.map(f=>f.ref)};
   const decode=(v:unknown)=>modelAction(v,{...prose,preparedRefs:requiredFacts.map(f=>f.ref),maxCalls:Math.min(16,p.limits.maxToolActions),admitted:p.registry.admitted,checkArgs:checkVisible,checkDeferred:c=>{pin(c);p.registry.validateDeferred(c);},
    fact:r=>{if(hidden.has(r))throw new Error('AGENT_FACT_IN_PARTITION');if(!publicFacts.some(f=>f.ref===r))throw new Error('AGENT_FACT_REF_UNKNOWN');return p.facts.get(p.basis,r);},source:r=>p.sources.get(p.basis,r),missingField:f=>missing.includes(f)},p.registry.catalog(),(id,k)=>{if(p.scopedDerivations&&id==='calculator.run'&&!schemaIndex.some(e=>e.tool===id&&('kind' in e?e.kind:undefined)===k))throw new WireIssue({code:'AGENT_TOOL_NOT_OFFERED_ON_STEP',path:'calls.args',tool:id});return p.registry.describe(id,k).inputSchema;},claimScope);
   let decoded:ReturnType<typeof modelAction>;let trimmed=false;let composed=false;let serverConclusion=false;
   try{decoded=decode(raw);}catch(e){
    if(!(e instanceof WireIssue)||!['next','limitation'].includes(e.issue.path)||e.issue.code!=='AGENT_UNVERIFIED_NARRATIVE'||typeof raw!=='object'||!raw||!('kind'in raw)||raw.kind!=='finish'||'ask'in raw)throw e;
    const kept={...raw};delete (kept as Record<string,unknown>)[e.issue.path];decoded=decode(kept);trimmed=true;issues.push({step:i,code:e.issue.code,path:e.issue.path});
   }
   action=decoded.action;repair=null;
   const cm=decoded.claimMeta;if(cm?.issues.length){trimmed=true;for(const issue of cm.issues)issues.push({step:i,...issue});}
   if(decoded.errors.length){partialBatch=true;for(const e of decoded.errors)issues.push({step:i,...e});repair={rejected:decoded.errors,instruction:'Используй полученные результаты. Исправь только отклонённую часть или явно обозначь ограничение.'};repaired=true;}
   if(action.kind==='finish'){
    // Presence of a JSON 'recommendation' label cannot prove that a
    // suggestion exists, and absence cannot prove that the answer is wrong.
    const review=new Set(cm?.review??[]);
    if(p.consultation&&!action.blocks.some(b=>b.kind==='recommendation')&&!action.nextSteps.length)review.add('REVIEW_ACTIONABILITY');
    if(!p.stockConcept&&p.consultation&&publicFacts.length&&!action.blocks.some(b=>b.segments.some(seg=>'factRef'in seg))){
      // A useful non-numeric answer can use a separate labelled evidence
      // block. Only the server chooses/revalidates the material references.
      const show=requiredFacts.length?requiredFacts:publicFacts.filter(f=>f.sourceKind==='ledger'||f.sourceKind==='user').slice(0,2);
      if(!show.length)throw new TypeError('AGENT_PERSONAL_BASIS_MISSING');
      composed=true;for(const f of show)action.blocks.push({kind:'explanation',segments:[{factRef:f.ref}]});
    }
    const refs=new Set(action.blocks.flatMap(b=>b.segments.flatMap(s=>'factRef'in s?[s.factRef]:[])));
    const displayed=new Set([...refs].map(r=>p.facts.get(p.basis,r).observationKey??r));
     if(requiredFacts.some(f=>!displayed.has(f.observationKey??f.ref))&&qualifiedGuidance(p.question,p.facts.list(p.basis),'AGENT_INVALID_ACTION',p.task)){issues.push({step:i,path:'answer',code:'AGENT_KEY_EVIDENCE_OMITTED'});return finish('AGENT_INVALID_ACTION');}
    if(action.blocks.some(b=>b.segments.some(seg=>'factRef' in seg)))composed=true;
    const evidenceText=action.blocks.flatMap(b=>b.segments.map(s=>'text' in s?s.text:'')).join(' ');
    const targetContribution=publicFacts.find(f=>f.outputKey==='target_contribution');
    if(targetContribution&&!/ипотек|кредит/iu.test(p.question)&&/ипотечн|кредитн[а-я]* (?:ставк|програм|продукт)|сумм[аеуы] кредита/iu.test(evidenceText)&&!/(?:накопления за|пополнение цели|сбережения за|для накопления|сумма накоплений)/iu.test(evidenceText)){
     // The target contribution has ALREADY been computed. A claim that it
     // cannot be computed because an unrelated credit quote is missing is a
     // contradiction, not a stylistic judgment or reason for a model retry.
     if(/(?:невозможн|нельзя (?:посчитать|рассчитать|сравнить)|недоступ|не указан|не хватает)/iu.test(evidenceText)){issues.push({step:i,path:'answer',code:'AGENT_CONFIRMED_RESULT_DENIED'});return finish('AGENT_INVALID_ACTION');}
     review.add('REVIEW_TOPIC_CONTINUITY');
    }
    const advice=renderAdvice(action,p.basis,p.facts,p.sources,!cm,cm?.usedBoundaries);if(trimmed){advice.status='partial';if(!cm)advice.blocks.push({kind:'limitation',text:'Часть дополнительных условий не подтверждена.'});}
    if(!cm&&p.consultation&&!('pending' in decoded&&decoded.pending)&&missing.length===0){
     const intake=(s:string)=>isIntakeForm(s)||personalIntake(s);
     const filtered=advice.blocks.filter(b=>!intake(b.text));
     const next=advice.nextSteps.filter(q=>!intake(q));
     if(filtered.length!==advice.blocks.length||next.length!==advice.nextSteps.length){
      issues.push({step:i,path:'next',code:'AGENT_OPTIONAL_INTAKE_REMOVED'});trimmed=true;
      if(!filtered.some(b=>b.kind==='conclusion'))return finish('AGENT_FIELD_NOT_MISSING');
      if(!filtered.some(b=>b.kind==='recommendation'))filtered.push({kind:'recommendation',text:'Для персонального решения сначала проверьте условие, от которого зависит выбор.'});
      advice.blocks=filtered;advice.nextSteps=next.filter(t=>!/перечисленн|вышеуказанн|указанные выше/iu.test(t));
     }
    }
    const bad=cm?[]:advice.blocks.flatMap((b,i)=>{const code=unsupportedFormula(b.text)?'AGENT_UNVERIFIED_FORMULA':incompatibleClaim(b.text,publicFacts,gap,p.stockConcept);return code?[{i,code}]:[];});
    if(!cm)for(const n of advice.nextSteps)if(incompatibleClaim(n,publicFacts,gap,p.stockConcept))bad.push({i:-1,code:'AGENT_REDUNDANT_INPUT'});
    if(bad.length){
     issues.push({step:i,path:'answer',code:bad[0]!.code});
     // A recommendation can depend on the rejected premise even without a
     // linking adverb. Never splice unchecked recommendations onto recovery.
     return finish('AGENT_INVALID_ACTION');
    }
    if(!cm&&gap==='unknown'&&publicFacts.some(f=>meaning(f)==='reserve_target')&&publicFacts.some(f=>meaning(f)==='flow')){
     // Even perfectly spelled amounts cannot establish an unknown relation.
     serverConclusion=true;const rows=requiredFacts.map(f=>f.label+': '+f.display);
     advice.blocks=advice.blocks.filter(b=>b.kind!=='conclusion'&&b.kind!=='explanation');
     advice.blocks.unshift({kind:'conclusion',text:[...rows,'Поток за период не показывает, сколько уже накоплено в резерве. Для проверки покрытия нужен его фактический доступный остаток.'].join('. ')});
     if(p.task==='income-stress')for(const f of publicFacts.filter(f=>meaning(f)==='reserve_target'))advice.blocks.push({kind:'explanation',text:f.label+': '+f.display+' (ориентир, не текущие деньги).'});
    }
    if(p.stockConcept&&!cm?.usedBoundaries.includes('period_not_position')){
     serverConclusion=true;advice.blocks=advice.blocks.filter(b=>b.kind!=='conclusion');advice.blocks.unshift({kind:'conclusion',text:'Нет. Поступления за период — не деньги, доступные сейчас. Для текущего остатка нужны остаток на начало периода и все движения или сверенный баланс на дату.'});
    }
    if(p.task==='debt-compare'&&!advice.blocks.some(b=>/процент/iu.test(b.text))||p.task==='debt-reserve'&&!advice.blocks.some(b=>/досрочн|погашен/iu.test(b.text))){if(!cm){issues.push({step:i,path:'advice',code:'AGENT_TOPIC_NOT_ADDRESSED'});return finish('AGENT_INVALID_ACTION');}review.add('REVIEW_REQUEST_COVERAGE');}
    if(partialBatch){advice.status='partial';advice.blocks.push({kind:'limitation',text:'Часть запрошенных действий не прошла проверку. Вывод относится только к полученным результатам.'});}
    const question=decoded.pending;
    if(question)advice.status=['amount_role','ledger_scope'].includes(question.field)?'clarify':'partial';
    const faster=prepared.some(c=>c.tool==='sources.reference')&&relevant().find(f=>f.label==='Взнос для сокращения срока на месяц'&&f.sourceKind==='calculation');
    if(faster&&!refs.has(faster.ref))advice.blocks.push({kind:'explanation',text:'Для сравнения: на месяц раньше при том же старте и без процентов понадобится '+faster.display+' в месяц. Рыночная ставка в этом сценарии не используется.'});
    return {...(cm&&!serverConclusion?{publishedFactRefs:[...refs]}:{}),...(cm?{claimStats:{accepted:cm.authored,rejected:cm.issues.length,serverAppended:cm.appended,format:'parts',...(review.size?{review:[...review]}:{})}}:{}),origin:trimmed?(serverConclusion?'server_conclusion':'model_partial'):serverConclusion?'server_conclusion':composed?'model_with_server_facts':'model',advice,...(question?{field:question.field}:{}),modelCalls:calls,toolCalls:steps,issues};
   }
  }catch(e){const detail=e instanceof WireIssue?e.issue:{code:safeCode(e),path:'action'};issues.push({step:i,...detail});if(fatal(detail.code)&&detail.code!=='AGENT_PERSONAL_BASIS_MISSING'&&detail.code!=='AGENT_BINDING_BASIS_REQUIRED')throw e;if(detail.code==='AGENT_UNVERIFIED_NARRATIVE'&&typeof raw==='object'&&raw&&'kind'in raw&&raw.kind==='finish'&&'advice'in raw&&typeof raw.advice==='string'&&raw.advice.length<=2400){
    const base=finish('AGENT_INVALID_ACTION');
    const parts=raw.advice.split(/(?:\r?\n|\\n)+|(?<=[.!?;])\s+(?=[А-ЯЁ])/u).map(s=>s.trim()).filter(s=>s.length>10&&s.length<=300&&legacyIndependentStep(s)&&!isIntakeForm(s)&&!incompatibleClaim(s,publicFacts,gap,p.stockConcept)&&!/[{}<>\d]|https?:|(?:\w+\.)+(?:read|run|details)|(?:кредит|долг)\s+под/iu.test(s));
    const safe:string[]=[];for(const t of parts){try{modelAction({kind:'finish',answer:t},{...prose,maxCalls:1,admitted:()=>false,checkArgs:()=>{},fact:()=>{throw Error();},source:()=>{throw Error();},missingField:()=>false},[],()=>null);if(!safe.includes(t))safe.push(t);}catch{/* No safe standalone claim. */}}
    if(safe.length){base.advice.blocks.push(...safe.slice(0,2).map(text=>({kind:'recommendation' as const,text})));base.advice.status='partial';return {...base,origin:'server_conclusion',claimStats:{accepted:Math.min(2,safe.length),rejected:1,serverAppended:base.advice.blocks.length-Math.min(2,safe.length),format:'legacy_partial'}};}
   }
   if(detail.code==='AGENT_DISCOVERY_NOT_NEEDED'&&qualifiedGuidance(p.question,relevant(),'AGENT_REPEATED_TOOL',p.task))return finish('AGENT_REPEATED_TOOL');
    if(['AGENT_TOOL_NOT_OFFERED_ON_STEP','AGENT_APPLIED_OPERAND_CHANGED'].includes(detail.code)&&p.changes?.length&&requiredFacts.length)return finish('AGENT_INVALID_ACTION');
   const recoveryReason=detail.code==='AGENT_UNVERIFIED_NARRATIVE'?'AGENT_INVALID_ACTION':detail.code;if(['AGENT_FIELD_NOT_MISSING','AGENT_UNVERIFIED_NARRATIVE'].includes(detail.code)&&qualifiedGuidance(p.question,relevant(),recoveryReason,p.task))return finish(recoveryReason);if(typeof raw==='object'&&raw&&'kind'in raw&&raw.kind==='finish'&&['AGENT_NO_SUPPORTED_CLAIMS','AGENT_CONCLUSION_MISSING','AGENT_UNVERIFIED_NARRATIVE'].includes(detail.code))return finish('AGENT_INVALID_ACTION');if(detail.code==='AGENT_FACT_IN_PARTITION'||repaired||i+1>=p.limits.maxModelCalls)return finish('AGENT_INVALID_ACTION');repaired=true;repair={...detail,fix:repairHint(detail.code)};continue;}
  if(action.kind==='clarify'&&(prepared.length||finishOnly)&&p.facts.list(p.basis).some(f=>f.sourceKind==='ledger'))return finish('AGENT_FIELD_NOT_MISSING');
  if(action.kind==='clarify')return {origin:'clarification',advice:{version:agentVersion,status:'clarify',blocks:[{kind:'conclusion',text:action.question}],sources:[],nextSteps:[],unresolved:[]},field:action.field,options:action.options,modelCalls:calls,toolCalls:steps,issues};
  if(!canUseTools)return finish('AGENT_MODEL_LIMIT');
  const callsInBatch=action.calls;if(privatePrepared&&preparedRefs.size&&callsInBatch.some(c=>['ledger.query','ledger.details','analytics.cashflow','analytics.read','obligations.read'].includes(c.tool)&&!cache.has(keyOf(c)??'')&&!prepared.some(x=>x.args.scopeRef!==undefined&&x.args.scopeRef===c.args.scopeRef&&['ledger.query','ledger.details'].includes(c.tool)&&!Object.hasOwn(c.args,'metric')))&&qualifiedGuidance(p.question,relevant(),'AGENT_REPEATED_TOOL',p.task))return finish('AGENT_REPEATED_TOOL');if(i===0&&prepared.length&&callsInBatch.some(c=>Number(c.id.slice(1))>9000))return finish('AGENT_INVALID_ACTION');const completed=new Map<string,ToolResult>();
  if(finishOnly)return finish('AGENT_REPEATED_TOOL');
  let executed=0;
  if(external+callsInBatch.filter(c=>p.registry.catalog().some(e=>e.id===c.tool&&e.effect==='public_read')).length>p.limits.maxExternalRequests)return finish('AGENT_EXTERNAL_LIMIT');
  // Preflight rejects loops before doing any work in this batch.
  const keys=callsInBatch.map(c=>p.digest(canonicalFinancial({tool:c.tool,v:c.toolVersion,args:c.args,bindings:c.bindings})));
  for(const [ix,k] of keys.entries()){const c=callsInBatch[ix]!;if(!['read','calculate'].includes(effectOf(c))){if(seen.has(k))return finish('AGENT_REPEATED_TOOL');seen.add(k);}}
  while(completed.size<callsInBatch.length){
   const ready=callsInBatch.filter(c=>!completed.has(c.id)&&c.after.every(d=>completed.has(d)));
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
     if(cached){await p.guard();completed.set(c.id,{...cached,callId:c.id});continue;}
     // Identical nodes in one ready layer consume the first result next round.
     if(k&&material.some(m=>keyOf(m)===k))continue;material.push(resolved);
    }catch(e){if(fatal(safeCode(e)))throw e;const r:ToolResult={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'failed',facts:[],warnings:[safeCode(e)]};completed.set(c.id,r);observed.push(r);}
   }
   if(steps+material.length>p.limits.maxToolActions)return finish('AGENT_TOOL_LIMIT');
   try{const results=await runReady(material,i);for(const [ix,r] of results.entries()){const k=keyOf(material[ix]!);if(k)cache.set(k,r);completed.set(r.callId,r);observed.push(r);executed++;}}
   catch(e){if(safeCode(e)==='AGENT_UNKNOWN_TOOL_RESULT')return finish('AGENT_UNKNOWN_TOOL_RESULT');throw e;}

  }
  if(!executed){if(qualifiedGuidance(p.question,p.facts.list(p.basis),'AGENT_REPEATED_TOOL',p.task))return finish('AGENT_REPEATED_TOOL');finishOnly=true;repair={code:'AGENT_ALREADY_READ',instruction:'Результат уже выдан. Верни finish по подтверждённым фактам, не повторяй вызов.'};}
 }
 return finish('AGENT_MODEL_LIMIT');
}
