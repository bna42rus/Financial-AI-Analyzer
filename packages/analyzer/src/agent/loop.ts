import {qualifiedGuidance} from './guidance.ts';
import {modelAction,WireIssue} from './model-wire.ts';
import {agentVersion,callFact,type AgentAction,type ToolCall} from './contracts.ts';
import {agentSystemPrompt,actionShape} from './prompt.ts';
import {renderAdvice,type AgentAdvice} from './answer.ts';
import {AgentFacts,type AgentBasis} from './facts.ts';
import {SourceBook} from './reference.ts';
import {AgentRegistry,type ToolResult,type WebEvidence} from './registry.ts';
import type {AgentLimits} from './limits.ts';
import type {AgentStep} from './progress.ts';
import {canonicalFinancial} from '../next/financial-equality.ts';
type Port={limits:AgentLimits;basis:AgentBasis;facts:AgentFacts;sources:SourceBook;registry:AgentRegistry;question:string;date:string;timezone:string;previous:unknown;
 scopes:{id:string;label:string}[];known:{field:string;ref:string}[];initialSchemas:{tool:string;schema:unknown}[];missingFields:string[];consultation?:boolean;webPolicy?:string;restoreWeb?:(w:WebEvidence)=>void;deadline:number;
 ask:(index:number,prompt:string,input:unknown)=>Promise<unknown>;guard:()=>Promise<void>;digest:(s:string)=>string;
 records:()=>readonly AgentStep[];record:(s:AgentStep)=>Promise<void>;now:()=>number};
const safeCode=(e:unknown)=>e instanceof Error&&/^[A-Z][A-Z_0-9]{2,79}$/u.test(e.message)?e.message:'AGENT_TOOL_FAILED';
function partial(p:Port,reason:string):AgentAdvice{
 const labels:Record<string,string>={AGENT_DEADLINE:'Не успел закончить сравнение за отведённое время.',AGENT_MODEL_LIMIT:'Достигнут предел обращений к модели для этого запроса.',
  AGENT_REPEATED_TOOL:'Повтор того же действия не добавил бы данных.',AGENT_EXTERNAL_LIMIT:'Достигнут предел обращений к внешним источникам.',AGENT_CONTEXT_LIMIT:'Вопрос и подтверждённые данные не поместились в один запрос.',
  AGENT_MODEL_UNAVAILABLE:'Сервис модели сейчас недоступен. Новая платная попытка не выполнялась.',AGENT_COST_LIMIT:'Доступного лимита не хватило на следующий шаг.',AGENT_TOOL_LIMIT:'Достигнут предел действий для этого запроса.',AGENT_UNKNOWN_TOOL_RESULT:'Предыдущую отправку не удалось подтвердить, поэтому я её не повторял.',
  AGENT_INVALID_ACTION:'Не удалось получить подтверждённый итог.'};
 const facts=p.facts.list(p.basis).filter(f=>f.sourceKind!=='assumption').slice(0,4);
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
export type AgentLoopResult={advice:AgentAdvice;field?:string;options?:string[];modelCalls:number;toolCalls:number;issues?:{step:number;code:string;path:string;tool?:string}[]};
export async function runAgentLoop(p:Port):Promise<AgentLoopResult>{
 const seen=new Set<string>(),observed:ToolResult[]=[];let calls=0,steps=0,external=0,repair:unknown=null,repaired=false;
 let partialBatch=false;
 const issues:{step:number;code:string;path:string;tool?:string}[]=[];
 const finish=(reason:string)=>({advice:qualifiedGuidance(p.question,p.facts.list(p.basis),reason)??partial(p,reason),modelCalls:calls,toolCalls:steps,issues});
 const effectOf=(c:ToolCall)=>p.registry.catalog().find(x=>x.id===c.tool)!.effect;
 const fatal=(code:string)=>/(?:AUTH|BASIS|ACCESS|STATE_CHANGED|DEPENDENCY_UNAVAILABLE|RECONCIL|CANCEL|DELIVERY_UNKNOWN|CHECKPOINT_INVALID)/u.test(code);
 const begin=async(c:ToolCall,i:number)=>{
  const id='s'+i+'/'+c.id,body=p.digest(canonicalFinancial(c)),effect=effectOf(c),old=p.records().find(x=>x.key===id);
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
 for(let i=0;i<p.limits.maxModelCalls;i++){
  if(p.now()>=p.deadline)return finish('AGENT_DEADLINE');await p.guard();
  const context={protocol:agentVersion,step:i,question:p.question,calendar:{date:p.date,timezone:p.timezone},previous:p.previous,
   webPolicy:p.webPolicy??null,confirmed:p.facts.list(p.basis),locked:p.known,missing:p.missingFields,capabilities:p.registry.catalog(),ledgerScopes:p.scopes,
   schemas:[...new Map([...p.initialSchemas,...observed.flatMap(o=>(o.descriptions??[]).map(d=>({tool:d.id,schema:d.schema,...(d.kind?{kind:d.kind}:{})})))].map(d=>[d.tool+('kind'in d?':'+d.kind:''),d])).values()],shape:actionShape,
   results:observed.map(r=>({tool:r.toolId,status:r.status,facts:r.facts.map(f=>f.ref),warnings:r.warnings,...(r.web?.candidates?{candidates:r.web.candidates.map(c=>({ref:c.ref,title:c.title,host:new URL(c.url).hostname,authority:c.authority}))}:{})})),...(repair?{wireCorrection:repair}:{})};
  if(new TextEncoder().encode(agentSystemPrompt+JSON.stringify(context)).length>p.limits.maxContextBytes)return finish('AGENT_CONTEXT_LIMIT');
  let raw:unknown;try{raw=await p.ask(i,agentSystemPrompt,context);calls++;}catch(e){
   const code=safeCode(e);if(['AGENT_CONTEXT_LIMIT','ASSISTANT_REQUEST_CONTEXT_LIMIT'].includes(code))return finish('AGENT_CONTEXT_LIMIT');
   if(['ASSISTANT_TURN_DEADLINE','AGENT_DEADLINE'].includes(code))return finish('AGENT_DEADLINE');
   if(code==='ASSISTANT_MODEL_UNAVAILABLE')return finish('AGENT_MODEL_UNAVAILABLE');
   if(['AI_PROJECT_COST_EXHAUSTED','AI_USER_COST_EXHAUSTED','AI_ALLOWANCE_EXHAUSTED'].includes(code))return finish('AGENT_COST_LIMIT');throw e;
  }
  let action:AgentAction;
  try{const decoded=modelAction(raw,{maxCalls:Math.min(16,p.limits.maxToolActions),admitted:p.registry.admitted,checkArgs:p.registry.validate,checkDeferred:p.registry.validateDeferred,
    fact:r=>p.facts.get(p.basis,r),source:r=>p.sources.get(p.basis,r),missingField:f=>p.missingFields.includes(f)},p.registry.catalog(),(id,k)=>p.registry.describe(id,k).inputSchema);
   action=decoded.action;repair=null;
   if(decoded.errors.length){partialBatch=true;for(const e of decoded.errors)issues.push({step:i,...e});repair={rejected:decoded.errors,instruction:'Используй полученные результаты. Исправь только отклонённую часть или явно обозначь ограничение.'};repaired=true;}
   if(action.kind==='finish'){
    if(p.consultation&&!action.blocks.some(b=>b.kind==='recommendation'))throw new TypeError('AGENT_RECOMMENDATION_MISSING');
    if(p.consultation&&p.facts.list(p.basis).length&&!action.blocks.some(b=>b.segments.some(seg=>'factRef'in seg)))throw new TypeError('AGENT_PERSONAL_BASIS_MISSING');
    const advice=renderAdvice(action,p.basis,p.facts,p.sources);
    if(partialBatch){advice.status='partial';advice.blocks.push({kind:'limitation',text:'Часть запрошенных действий не прошла проверку. Вывод относится только к полученным результатам.'});}
    return {advice,modelCalls:calls,toolCalls:steps,issues};
   }
  }catch(e){const detail=e instanceof WireIssue?e.issue:{code:safeCode(e),path:'action'};issues.push({step:i,...detail});if(fatal(detail.code)&&detail.code!=='AGENT_PERSONAL_BASIS_MISSING'&&detail.code!=='AGENT_BINDING_BASIS_REQUIRED')throw e;if(detail.code==='AGENT_FIELD_NOT_MISSING'&&qualifiedGuidance(p.question,p.facts.list(p.basis),detail.code))return finish(detail.code);if(repaired||i+1>=p.limits.maxModelCalls)return finish('AGENT_INVALID_ACTION');repaired=true;repair=detail;continue;}
  if(action.kind==='clarify')return {advice:{version:agentVersion,status:'clarify',blocks:[{kind:'conclusion',text:action.question}],sources:[],nextSteps:[],unresolved:[]},field:action.field,options:action.options,modelCalls:calls,toolCalls:steps,issues};
  const callsInBatch=action.calls,completed=new Map<string,ToolResult>();
  if(steps+callsInBatch.length>p.limits.maxToolActions)return finish('AGENT_TOOL_LIMIT');
  if(external+callsInBatch.filter(c=>p.registry.catalog().some(e=>e.id===c.tool&&e.effect==='public_read')).length>p.limits.maxExternalRequests)return finish('AGENT_EXTERNAL_LIMIT');
  // Preflight rejects loops before doing any work in this batch.
  const keys=callsInBatch.map(c=>p.digest(canonicalFinancial({tool:c.tool,v:c.toolVersion,args:c.args,bindings:c.bindings})));
  if(keys.some(k=>seen.has(k))||new Set(keys).size!==keys.length)return finish('AGENT_REPEATED_TOOL');for(const k of keys)seen.add(k);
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
     const resolved={...c,bindings};p.registry.validate(resolved);material.push(resolved);
    }catch(e){if(fatal(safeCode(e)))throw e;const r:ToolResult={callId:c.id,toolId:c.tool,toolVersion:c.toolVersion,status:'failed',facts:[],warnings:[safeCode(e)]};completed.set(c.id,r);observed.push(r);}
   }
   try{for(const r of await runReady(material,i)){completed.set(r.callId,r);observed.push(r);}}
   catch(e){if(safeCode(e)==='AGENT_UNKNOWN_TOOL_RESULT')return finish('AGENT_UNKNOWN_TOOL_RESULT');throw e;}

  }
 }
 return finish('AGENT_MODEL_LIMIT');
}
