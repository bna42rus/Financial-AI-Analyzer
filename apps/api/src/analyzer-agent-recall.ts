/** Owner/chat-scoped, bounded recall. Lookups never query the ledger and
 * never select a topic on the user's behalf. References are request-local. */
import type {PoolClient} from 'pg';
import {emptyState,compileTask} from '../../../packages/analyzer/src/next/tasks.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {proveLocalTask} from './analyzer-next-verification.ts';
import {plainCalculation,localScenario} from '../../../packages/analyzer/src/agent/dialogue-memory.ts';
import {canonicalFinancial} from '../../../packages/analyzer/src/next/financial-equality.ts';
import {createHash} from 'node:crypto';
import type {State,Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {resolveScenarioEdits,ScenarioEditIssue,editUnits,type TypedEdit,type InputNote} from '../../../packages/analyzer/src/agent/scenario-edits.ts';
import {WireIssue} from '../../../packages/analyzer/src/agent/model-wire.ts';
import {calculatorFieldLabel} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {topicExcerpt} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {calculatorAdapter,resultSummary,type ToolAdapter} from '../../../packages/analyzer/src/agent/registry.ts';
import {recallRows,scenarioFacts,statementFacts,memoryPageSize,type PlainCalculation} from '../../../packages/analyzer/src/agent/dialogue-memory.ts';
import type {Known} from '../../../packages/analyzer/src/agent/context.ts';
import type {NewFact} from '../../../packages/analyzer/src/agent/facts.ts';
// Do not pass an erased record, even if an old checkpoint still contains it.
export async function visibleMemory(db:PoolClient,s:State,e:Environment){
 const rows=s.chatMemory??[];if(!rows.length)return [];
 const owned=await db.query<{id:string}>(`SELECT m.id FROM finance.analyzer_message m
  JOIN finance.analyzer_task_request t ON t.id=m.id AND t.user_id=m.user_id AND t.chat_id=m.chat_id
  JOIN finance.analyzer_chat c ON c.user_id=m.user_id AND c.id=m.chat_id
  WHERE m.user_id=$1 AND m.chat_id=$2 AND m.id=ANY($3::uuid[]) AND t.chat_epoch=$4 AND c.epoch=$4 AND t.generation=$5
    AND t.state='completed' AND t.expected->>'accessRevision'=$6 AND t.expected->>'erasureRevision'=c.erasure_revision::text`,
  [e.scope.ownerId,e.scope.chatId,rows.map(r=>r.id),e.scope.chatEpoch,e.scope.generation,e.accessRevision]);
 const ids=new Set(owned.rows.map(r=>r.id));return rows.filter(r=>ids.has(r.id));
}
// Only a pure native input reproduced from the user's current statement
// with an EMPTY context may survive unrelated data/date/filter changes.
export function verifiedNativeScenario(t:State['history'][number]|undefined,e:Environment){
 const value=localScenario(t);if(!value)return;const s=emptyState(e.scope);
 try{const proved=proveLocalTask(s,e);
  const own=proved?.intent?.action==='calculate'?proved.intent:localLoanIntent(e.question,s)??localCalculatorIntent(e.question,s);
  if(!own||own.action!=='calculate'||own.binding.mode!=='new')return;
  const p=compileTask(s,e,own).preparation;if(p.status!=='ready')return;
  const x=p.task.kind==='calculation'?p.task.input:p.task.kind==='loan'&&p.task.inputs.length===1?{kind:'loan',...p.task.input}:undefined;
  const plain=plainCalculation(x);return plain&&canonicalFinancial(plain)===canonicalFinancial(value)?value:undefined;
 }catch{return;}
}
const idSchema={type:'string',minLength:17,maxLength:17,pattern:'^m[a-f0-9]{16}$'};
export function assembleRecall(state:State,e:Environment,opts:{indexOnly?:boolean;userOnly?:boolean;allowPublished?:boolean;periods?:{period:{from?:string;through?:string}}[];declinesLedger:boolean;known:Known[];oldInputs:readonly NewFact[];readUserText?:(id:string)=>Promise<string>;link:(ids:string[])=>Promise<void>}){
 const key=(msg:string)=>'m'+createHash('sha256').update(JSON.stringify([e.scope,e.requestId,msg])).digest('hex').slice(0,16);
 const book=recallRows(state,e,opts.declinesLedger,key,opts);
 if(!book)return;
 const desc=(id:string,description:string,inputSchema:unknown,effect:'read'|'calculate'='read')=>({id,version:'1' as const,title:({'history.disclosed':'Прежний опубликованный итог','history.inputs':'Условия','history.list':'История','history.revise':'Пересчёт'} as Record<string,string>)[id]!,description,effect,inputSchema,outputSchema:resultSummary});
 // If the only allowed material is the user's own short wording and it
 // is already present in full, there is no extra private lookup to advertise.
 // Retain long/older texts and typed scenarios as explicitly selectable.
 const entries=book.rows.filter(({row})=>!(opts.userOnly&&!row.calculation&&!row.statement?.length&&!row.published&&row.question.length<200&&book.wire.recent.some(v=>v.user===row.question))),initialIds=new Set([...(book.wire.shown?[book.wire.shown.id]:[]),...book.wire.scenarios.map(i=>i.id),...book.wire.earlier.map(v=>v.id)]);
 const rec=(id:unknown)=>{const r=entries.find(x=>x.id===id);if(!r||!initialIds.has(r.id))throw new TypeError('AGENT_SCENARIO_NOT_OFFERED');return r.row;};
 const adapters:ToolAdapter[]=[];
 const publishedRows=entries.filter(x=>x.row.published);
 if(publishedRows.length){const schema={type:'object',properties:{scenario:idSchema},required:book.wire.shown?[]:['scenario'],additionalProperties:false};
  adapters.push({descriptor:desc('history.disclosed','Только ранее показанный итог: передай id выбранного ответа. Без id — показанная карточка последней реплики. Не читает выписку.',schema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);const r=rec(c.args.scenario??book.wire.shown?.id);if(!r.published)throw Error('AGENT_SCENARIO_NOT_OFFERED');return r;},
   async execute(v){const r=v as typeof entries[number]['row'];await opts.link([r.id]);return {status:r.published!.fact.coverage==='partial'?'partial':'ok',facts:[structuredClone(r.published!.fact)],warnings:['AGENT_PREVIOUS_PUBLISHED_OBSERVATION']};}});
 }
 const shown=book.wire.shown&&entries.find(x=>x.id===book.wire.shown!.id)?.row.published?.fact;

 if(entries.length){
  const selected={type:'object',properties:{scenario:idSchema,part:{type:'integer',minimum:1,maximum:5}},required:['scenario'],additionalProperties:false};const readSchema=opts.oldInputs.length?{anyOf:[selected,{type:'object',properties:{},required:[],additionalProperties:false}]}:selected;
  adapters.push({descriptor:desc('history.inputs','Прежние условия выбранного сценария; передай его id в scenario',readSchema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,readSchema);if(c.args.scenario===undefined&&c.args.part!==undefined)throw Error('AGENT_SCENARIO_NOT_OFFERED');return c.args.scenario===undefined?null:{row:rec(c.args.scenario),part:Number(c.args.part??1)};},
   async execute(v){const item=v as {row:ReturnType<typeof rec>;part:number}|null;if(!item){return {status:'ok',facts:structuredClone([...opts.oldInputs]),warnings:[]};}
    const {row,part}=item;await opts.link([row.id]);if(row.calculation)return {status:'ok',facts:scenarioFacts(row.calculation),warnings:[]};
    // Supply the owner's original wording only ON selected recall. It never
    // supplies a financial operand. Do not query another actor/chat/epoch.
    const normalized=opts.readUserText?topicExcerpt(await opts.readUserText(row.id),2000):row.question;
    const excerpt=normalized.slice((part-1)*400,part*400);
    return {status:excerpt?'ok':'partial',facts:[...(excerpt?[{label:'Прежняя формулировка пользователя',unit:'text' as const,value:excerpt,sourceKind:'user' as const,coverage:'conditional' as const,dependencies:[],sourceRefs:[]}]:[]),...statementFacts(row)],warnings:normalized.length>part*400?['AGENT_HISTORY_MORE_PARTS']:[]};}});
 }
 if(entries.some(x=>!initialIds.has(x.id))){
  const kinds=[...new Set(entries.map(x=>x.row.calculation?.kind??(x.row.published?'shown_result':'topic')))].sort();
  const listSchema={type:'object',properties:{kind:{type:'string',enum:kinds},order:{type:'string',enum:['newest','oldest']},page:{type:'integer',minimum:1,maximum:Math.ceil(entries.length/memoryPageSize)}},required:['page'],additionalProperties:false};
  adapters.push({descriptor:desc('history.list','Выбрать страницу из истории, при необходимости по виду и порядку',listSchema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,listSchema);return c.args;},
   async execute(v){const a=v as {page:number;kind?:string;order?:string},matched=entries.filter(x=>!a.kind||(x.row.calculation?.kind??(x.row.published?'shown_result':'topic'))===a.kind);if(a.order!=='oldest')matched.reverse();const pg=a.page,items=matched.slice((pg-1)*memoryPageSize,pg*memoryPageSize);
    await opts.link(items.map(x=>x.row.id));for(const x of items)initialIds.add(x.id);
    // Navigation is not financial evidence and must not become a printable fact.
    return {status:items.length?'ok':'partial',facts:[],warnings:items.length?[]:['AGENT_HISTORY_PAGE_EMPTY'],memoryPage:items.map(x=>({...x.row.order,id:x.id,type:x.row.calculation?.kind??(x.row.published?'shown_result':'topic'),title:x.row.question.slice(0,48),...(x.row.calculation?{conditions:Object.fromEntries(Object.entries(x.row.calculation).slice(0,4))}:{})}))};}});
 }
 const revised=new Map<string,PlainCalculation>(),origins=new Map<string,NonNullable<import('../../../packages/analyzer/src/agent/dialogue-memory.ts').MemoryTurn['order']>>(),conditionalNotes=new Set<string>();
 const visibleNotes=(calc:PlainCalculation,notes:InputNote[])=>notes.map(n=>(calculatorFieldLabel(calc.kind,n.field)??n.field)+': '+n.label.trim());
 const edits={type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{field:{type:'string',minLength:1,maxLength:60},quote:{type:'string',minLength:1,maxLength:180},unit:{type:'string',enum:editUnits},value:{anyOf:[{type:'integer'},{type:'string',minLength:1,maxLength:48},{type:'boolean'}]},conditional:{type:'boolean'}},required:['field','quote','value','unit'],additionalProperties:false}};
 const shape={type:'object',properties:{scenario:idSchema,changes:edits},required:['scenario','changes'],additionalProperties:false};
 const old={...shape,properties:{...shape.properties,changes:{...edits,items:{type:'object',properties:{field:edits.items.properties.field,quote:edits.items.properties.quote},required:['field','quote'],additionalProperties:false}}}};
 const decode=(c:{id?:string;args:Record<string,unknown>})=>{
  // Existing archived M13 quotes have no canonical scalar. Accept them only
  // when the cited text independently fixes one value (never a hypothesis).
  const changes=c.args.changes,legacy=Array.isArray(changes)&&changes.length>0&&changes.every(x=>x&&typeof x==='object'&&!Object.hasOwn(x,'value')&&!Object.hasOwn(x,'unit'));
  assertClosedSchema(c.args,legacy?old:shape);const row=rec(c.args.scenario);if(!row.calculation)throw Error('AGENT_CALCULATION_NOT_REUSABLE');
  try{return {row,...resolveScenarioEdits(row.calculation,e.question,c.args.changes as TypedEdit[],opts.known)};}
  catch(err){if(!(err instanceof ScenarioEditIssue))throw err;const n=Math.max(0,Number((c.id??'c1').slice(1))-1);
   throw new WireIssue({code:err.message,tool:'history.revise',path:'calls['+n+'].args.changes['+err.index+'].'+err.key,expected:[err.field,...(err.unit?[err.unit]:[])]});}
 };
 if(entries.some(x=>x.row.calculation))adapters.push({descriptor:desc('history.revise','Пересчитать сценарий: id, изменённое поле, значение, единица и точная цитата; цитата может быть целой фразой.',shape,'calculate'),
  parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');return decode(c);},
  async execute(v,ctx,c){const {row,value:calc,notes}=v as ReturnType<typeof decode>;
   await opts.link([row.id]);const a=calculatorAdapter(()=> 'conditional'),native={...c,tool:'calculator.run',args:calc};
   const out=await a.execute(a.parse(native,ctx),ctx,native);
   if(out.status==='ok'){if(notes.length){for(const n of visibleNotes(calc,notes))conditionalNotes.add(n);out.warnings.push('AGENT_INTERPRETED_SCENARIO_ONLY');}
    else {const k=row.id+':'+JSON.stringify(calc);revised.set(k,calc);if(row.order)origins.set(k,{...row.order,revision:row.order.revision+1});}
    if(row.order)for(const f of out.facts)f.variant=row.order.variant;}
   return out;}});
 return {book,shown,adapters,revised,origins,conditionalNotes,restore(call:{tool:string;args:Record<string,unknown>},r:import('../../../packages/analyzer/src/agent/registry.ts').ToolResult){
  if(r.status!=='ok')return;
  if(call.tool==='history.list'){for(const item of r.memoryPage??[]){if(!entries.some(x=>x.id===item.id))throw Error('AGENT_BASIS_CHANGED');initialIds.add(item.id);}}
  else if(call.tool==='history.revise'){const {value,notes,row}=decode(call);if(notes.length){for(const n of visibleNotes(value,notes))conditionalNotes.add(n);}else {const k=row.id+':'+JSON.stringify(value);revised.set(k,value);if(row.order)origins.set(k,{...row.order,revision:row.order.revision+1});}}
 },async linkVisible(){const ids=entries.filter(x=>initialIds.has(x.id)).map(x=>x.row.id);
  // Only for excerpts actually shown. The store guard rechecks current chat
  // erasure and membership before each invocation and final publication.
  if(!opts.declinesLedger||opts.userOnly)ids.push(...(state.chatMemory??[]).filter(r=>r.access===e.accessRevision&&(book.wire.recent.some(v=>v.user===r.question.slice(0,opts.userOnly?200:96))||book.wire.earlier.some(x=>x.id===key(r.id)))).map(r=>r.id));
  if(ids.length)await opts.link([...new Set(ids)]);}};
}
