/** Owner/chat-scoped, bounded recall. Lookups never query the ledger and
 * never select a topic on the user's behalf. References are request-local. */
import {canonicalRecipe,kernelVersion,recipePage,type Recipe,type RecipeHeader} from '../../../packages/analyzer/src/agent/scenario-record.ts';
import {calculatorVersion} from '../../../packages/analyzer/src/calculators.ts';
import type {PoolClient} from 'pg';
import {emptyState,compileTask} from '../../../packages/analyzer/src/next/tasks.ts';
import {localLoanIntent} from '../../../packages/analyzer/src/next/local-loan.ts';
import {localCalculatorIntent} from '../../../packages/analyzer/src/next/local-calculators.ts';
import {proveLocalTask} from './analyzer-next-verification.ts';
import {plainCalculation,localScenario,excerpt} from '../../../packages/analyzer/src/agent/dialogue-memory.ts';
import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {nativeScenarioDisplayMetrics} from '../../../packages/analyzer/src/native-calculation-text.ts';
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
  JOIN finance.active_analyzer_chat c ON c.user_id=m.user_id AND c.id=m.chat_id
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
/** Only a completely reproduced native question, independently compiled
 * against empty state, is transportable as a user scenario. */
export function verifiedNativeRecords(t:State['history'][number]|undefined,e:Environment):Recipe[]{
 if(!t||t.kind!=='calculation'&&t.kind!=='loan'||t.goal)return [];
 const collect=(x:State['history'][number])=>x.kind==='calculation'&&!x.obligationSource&&!x.input.registrySelection?[canonicalRecipe({...x.input,kind:x.calculator})]:x.kind==='loan'?x.results.map(r=>canonicalRecipe(r.input)):[];
 try{const empty=emptyState(e.scope),p=proveLocalTask(empty,e),intent=p?.intent?.action==='calculate'?p.intent:localLoanIntent(e.question,empty)??localCalculatorIntent(e.question,empty);
  if(!intent||intent.action!=='calculate'||intent.binding.mode!=='new')return [];const prep=compileTask(empty,e,intent).preparation;
  if(prep.status!=='ready')return [];const raw=(x:typeof prep.task)=>x.kind==='calculation'?[canonicalRecipe(x.input)]:x.kind==='loan'?x.inputs.map(a=>canonicalRecipe({...a,kind:'loan'})):[];
  const args=collect(t);if(canonicalFinancial(args)!==canonicalFinancial(raw(prep.task)))return [];
  return args.map(args=>({v:1,calculator:calculatorVersion,args,fields:Object.fromEntries(Object.keys(args).filter(k=>k!=='kind').map(k=>[k,{role:'native',message:e.requestId}])),restricted:false,outputs:[]}));
 }catch{return [];}
}
/** Native presenters already designate the result cards. Never reconstruct
 * hidden operands from narrative or a receipt of an unpublished calculation.
 * Scope-dependent computations retain the same freshness and permission gates
 * as published private facts; nothing in their recipe authorizes a new read. */
export function nativePublishedRecords(answer:import('../../../packages/analyzer/src/types.ts').Answer,e:Environment,pure:Recipe[]):Recipe[]{
 const shown=[...(answer.calculation?[{calc:answer.calculation,section:undefined}]:[]),...(answer.report?.sections??[]).flatMap(s=>s.calculation&&!s.error?[{calc:s.calculation,section:s.index}]:[])];
 return shown.flatMap(({calc,section})=>{if(calc.version!==kernelVersion(calc.kind))return [];const args=canonicalRecipe(calc.input);
  const verified=pure.find(r=>canonicalFinancial(r.args)===canonicalFinancial(args));
  const record=verified??{v:1 as const,calculator:calculatorVersion,args,fields:Object.fromEntries(Object.keys(args).filter(k=>k!=='kind').map(k=>[k,{role:'derived' as const,message:e.requestId,source:'published_native_result'}])),restricted:true,outputs:[]};
  const projected=sectionFacts({index:section??1,label:'Результат расчёта',calculation:calc});const displayed='metrics'in calc?nativeScenarioDisplayMetrics(calc):null;
  const fs=projected.flatMap(f=>{if(displayed&&'metrics'in calc){const pos=/\.metric(\d+)$/u.exec(f.ref);const m=pos&&calc.metrics[Number(pos[1])-1],found=m&&displayed.find(x=>m.metricId?x.metricId===m.metricId&&x.unit===m.unit:x.label===m.label&&x.unit===m.unit);return found?[{...f,label:found.label}]:[];}
   return calc.kind==='loan'&&f.ref.endsWith('.interest_saved')&&!calc.input.prepayments?.length?[]:[f];});

  return [{...record,kernel:calc.version,resultPointer:{message:e.requestId,...(section!==undefined?{section}:{})},outputs:fs.map(({label,unit,value,ref})=>({label,unit,value,ref}))}];
 });
}
export const recipeDigest=(r:Recipe)=>createHash('sha256').update(canonicalFinancial(r)).digest('hex');
export async function loadPostedRecipe(db:PoolClient,e:Environment,id:string,h:RecipeHeader){const q=await db.query(
 `SELECT m.scenario_records -> $7::integer AS record FROM finance.analyzer_message m JOIN finance.analyzer_task_request t
 ON (t.user_id,t.chat_id,t.id)=(m.user_id,m.chat_id,m.id) JOIN finance.active_analyzer_chat c ON (c.user_id,c.id)=(m.user_id,m.chat_id)
 WHERE (m.user_id,m.chat_id,m.id) = ($1,$2,$3) AND c.epoch=$4 AND t.chat_epoch=c.epoch AND t.generation=$5 AND t.state='completed'
 AND t.expected->>'accessRevision'=$6 AND t.expected->>'erasureRevision'=c.erasure_revision::text`,
 [e.scope.ownerId,e.scope.chatId,id,e.scope.chatEpoch,e.scope.generation,e.accessRevision,h.slot]);
 const r=q.rows[0]?.record as Recipe|undefined;if(!r||r.v!==1||r.calculator!==calculatorVersion||r.kernel!==undefined&&r.kernel!==kernelVersion(h.kind)||r.args.kind!==h.kind||r.restricted!==h.restricted||recipeDigest(r)!==h.digest)throw Error('DEPENDENCY_UNAVAILABLE');return r;
}
const idSchema={type:'string',minLength:17,maxLength:17,pattern:'^m[a-f0-9]{16}$'};
export function assembleRecall(state:State,e:Environment,opts:{indexOnly?:boolean;userOnly?:boolean;allowPublished?:boolean;periods?:{period:{from?:string;through?:string}}[];declinesLedger:boolean;known:Known[];oldInputs:readonly NewFact[];loadRecipe?:(id:string,h:RecipeHeader)=>Promise<Recipe>;readUserText?:(id:string)=>Promise<string>;link:(ids:string[])=>Promise<void>}){
 const key=(msg:string)=>'m'+createHash('sha256').update(JSON.stringify([e.scope,e.requestId,msg])).digest('hex').slice(0,16);
 const book=recallRows(state,e,opts.declinesLedger,key,opts);
 if(!book)return;
 const desc=(id:string,description:string,inputSchema:unknown,effect:'read'|'calculate'='read')=>({id,version:'1' as const,title:({'history.disclosed':'Прежний опубликованный итог','history.inputs':'Условия','history.list':'История','history.revise':'Пересчёт'} as Record<string,string>)[id]!,description,effect,inputSchema,outputSchema:resultSummary});
 // If the only allowed material is the user's own short wording and it
 // is already present in full, there is no extra private lookup to advertise.
 // Retain long/older texts and typed scenarios as explicitly selectable.
 const entries=book.rows.filter(({row})=>!(opts.userOnly&&!row.card&&!row.calculation&&!row.statement?.length&&!row.published&&row.question.length<200&&book.wire.recent.some(v=>v.user===row.question))),initialIds=new Set([...(book.wire.shown?[book.wire.shown.id]:[]),...book.wire.scenarios.map(i=>i.id),...book.wire.earlier.map(v=>v.id)]);
 const rec=(id:unknown)=>{const r=entries.find(x=>x.id===id);if(!r||!initialIds.has(r.id))throw new TypeError('AGENT_SCENARIO_NOT_OFFERED');return r.row;};
 const adapters:ToolAdapter[]=[];
 const load=async(row:ReturnType<typeof rec>)=>{if(!row.card||!opts.loadRecipe)throw Error('DEPENDENCY_UNAVAILABLE');return opts.loadRecipe(row.id,row.card);};
 const resolved=new Map<string,Recipe>();
 const identity=(c:{args:Record<string,unknown>})=>canonicalFinancial(c.args);
 const publishedRows=entries.filter(x=>x.row.published);
 if(publishedRows.length){const schema={type:'object',properties:{scenario:idSchema},required:book.wire.shown?[]:['scenario'],additionalProperties:false};
  adapters.push({descriptor:desc('history.disclosed','Только ранее показанный итог: передай id выбранного ответа. Без id — показанная карточка последней реплики. Не читает выписку.',schema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);const r=rec(c.args.scenario??book.wire.shown?.id);if(!r.published)throw Error('AGENT_SCENARIO_NOT_OFFERED');return r;},
   async execute(v){const r=v as typeof entries[number]['row'];await opts.link([r.id]);return {status:r.published!.fact.coverage==='partial'?'partial':'ok',facts:[structuredClone(r.published!.fact)],warnings:['AGENT_PREVIOUS_PUBLISHED_OBSERVATION']};}});
 }
 const shown=book.wire.shown&&entries.find(x=>x.id===book.wire.shown!.id)?.row.published?.fact;

 if(entries.length){
  const selected={type:'object',properties:{scenario:idSchema,part:{type:'integer',minimum:1,maximum:65535},section:{type:'string',enum:['inputs','outputs']}},required:['scenario'],additionalProperties:false};const readSchema=opts.oldInputs.length?{anyOf:[selected,{type:'object',properties:{},required:[],additionalProperties:false}]}:selected;
  adapters.push({descriptor:desc('history.inputs','Условия выбранного сценария (section: inputs) или его опубликованные показатели (outputs); id в scenario, страницы с 1.',readSchema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,readSchema);if(c.args.scenario===undefined&&c.args.part!==undefined)throw Error('AGENT_SCENARIO_NOT_OFFERED');return c.args.scenario===undefined?null:{row:rec(c.args.scenario),part:Number(c.args.part??1),section:c.args.section??'inputs'};},
   async execute(v){const item=v as {row:ReturnType<typeof rec>;part:number;section:'inputs'|'outputs'}|null;if(!item){return {status:'ok',facts:structuredClone([...opts.oldInputs]),warnings:[]};}
    const {row,part}=item;await opts.link([row.id]);if(row.card){const {facts,more}=recipePage(await load(row),part,item.section);return {status:facts.length?'ok':'partial',facts,warnings:more?['AGENT_HISTORY_MORE_PARTS']:facts.length?[]:['AGENT_HISTORY_PAGE_EMPTY']};}
    if(item.section==='outputs')return {status:'partial',facts:[],warnings:['AGENT_HISTORY_OUTPUTS_NOT_RECORDED']};
    if(row.calculation)return part===1?{status:'ok',facts:scenarioFacts(row.calculation),warnings:[]}:{status:'partial',facts:[],warnings:['AGENT_HISTORY_PAGE_EMPTY']};
    // Supply the owner's original wording only ON selected recall. It never
    // supplies a financial operand. Do not query another actor/chat/epoch.
    const normalized=opts.readUserText?topicExcerpt(await opts.readUserText(row.id),2000):row.question;
    const excerpt=normalized.slice((part-1)*400,part*400);
    return {status:excerpt?'ok':'partial',facts:[...(excerpt?[{label:'Прежняя формулировка пользователя',unit:'text' as const,value:excerpt,sourceKind:'user' as const,coverage:'conditional' as const,dependencies:[],sourceRefs:[]}]:[]),...(part===1?statementFacts(row):[])],warnings:!excerpt&&part>1?['AGENT_HISTORY_PAGE_EMPTY']:normalized.length>part*400?['AGENT_HISTORY_MORE_PARTS']:[]};}});
 }
 if(entries.some(x=>!initialIds.has(x.id))){
  const kinds=[...new Set(entries.map(x=>x.row.card?.kind??x.row.calculation?.kind??(x.row.published?'shown_result':'topic')))].sort();
  const listSchema={type:'object',properties:{kind:{type:'string',enum:kinds},order:{type:'string',enum:['newest','oldest']},page:{type:'integer',minimum:1,maximum:Math.ceil(entries.length/memoryPageSize)}},required:['page'],additionalProperties:false};
  adapters.push({descriptor:desc('history.list','Выбрать страницу из истории, при необходимости по виду и порядку',listSchema),
   parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,listSchema);return c.args;},
   async execute(v){const a=v as {page:number;kind?:string;order?:string},matched=entries.filter(x=>!a.kind||(x.row.card?.kind??x.row.calculation?.kind??(x.row.published?'shown_result':'topic'))===a.kind);if(a.order!=='oldest')matched.reverse();const pg=a.page,items=matched.slice((pg-1)*memoryPageSize,pg*memoryPageSize);
    await opts.link(items.map(x=>x.row.id));for(const x of items)initialIds.add(x.id);
    // Navigation is not financial evidence and must not become a printable fact.
    const page=items.map(x=>({...x.row.order,id:x.id,type:x.row.card?.kind??x.row.calculation?.kind??(x.row.published?'shown_result':'topic'),title:x.row.question.slice(0,48),...(x.row.card?.preview?{conditions:x.row.card.preview}:x.row.calculation?{conditions:Object.fromEntries(Object.entries(x.row.calculation).slice(0,4))}:{})}));
    // Preserve every ID on this page even when optional previews are long.
    for(const c of [...page].reverse()){if(Buffer.byteLength(JSON.stringify(page))<=1500)break;delete c.conditions;}
    return {status:items.length?'ok':'partial',facts:[],warnings:items.length?[]:['AGENT_HISTORY_PAGE_EMPTY'],memoryPage:page};}});
 }
 const visibleNotes=(calc:PlainCalculation,notes:InputNote[])=>notes.map(n=>(calculatorFieldLabel(calc.kind,n.field)??n.field)+': '+n.label.trim());
 const edits={type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{field:{type:'string',minLength:1,maxLength:60},quote:{type:'string',minLength:1,maxLength:180},unit:{type:'string',enum:editUnits},value:{anyOf:[{type:'integer'},{type:'string',minLength:1,maxLength:48},{type:'boolean'}]},conditional:{type:'boolean'}},required:['field','quote','value','unit'],additionalProperties:false}};
 const shape={type:'object',properties:{scenario:idSchema,changes:edits},required:['scenario','changes'],additionalProperties:false};
 const old={...shape,properties:{...shape.properties,changes:{...edits,items:{type:'object',properties:{field:edits.items.properties.field,quote:edits.items.properties.quote},required:['field','quote'],additionalProperties:false}}}};
 const decode=(c:{id?:string;args:Record<string,unknown>})=>{
  // Existing archived M13 quotes have no canonical scalar. Accept them only
  // when the cited text independently fixes one value (never a hypothesis).
  const changes=c.args.changes,legacy=Array.isArray(changes)&&changes.length>0&&changes.every(x=>x&&typeof x==='object'&&!Object.hasOwn(x,'value')&&!Object.hasOwn(x,'unit'));
  assertClosedSchema(c.args,legacy?old:shape);const row=rec(c.args.scenario);if(row.card){const preview=row.card.preview;
   if(preview&&Object.keys(preview).length===row.card.fieldCount){try{const full=canonicalRecipe({kind:row.card.kind,...preview});return {row,...resolveScenarioEdits(full as PlainCalculation,e.question,c.args.changes as TypedEdit[],opts.known,false,true)};}catch(err){if(err instanceof ScenarioEditIssue){const n=Math.max(0,Number((c.id??'c1').slice(1))-1);throw new WireIssue({code:err.message,tool:'history.revise',path:'calls['+n+'].args.changes['+err.index+'].'+err.key,expected:[err.field,...(err.unit?[err.unit]:[])]});}throw err;}}
   try{resolveScenarioEdits({kind:row.card.kind,...preview},e.question,c.args.changes as TypedEdit[],opts.known,false,'validateOnly');}
   catch(err){if(!(err instanceof ScenarioEditIssue))throw err;const n=Math.max(0,Number((c.id??'c1').slice(1))-1);throw new WireIssue({code:err.message,tool:'history.revise',path:'calls['+n+'].args.changes['+err.index+'].'+err.key,expected:[err.field,...(err.unit?[err.unit]:[])]});}
   return {row,value:undefined,notes:[] as InputNote[]};}if(!row.calculation)throw Error('AGENT_CALCULATION_NOT_REUSABLE');
  try{return {row,...resolveScenarioEdits(row.calculation,e.question,c.args.changes as TypedEdit[],opts.known)};}
  catch(err){if(!(err instanceof ScenarioEditIssue))throw err;const n=Math.max(0,Number((c.id??'c1').slice(1))-1);
   throw new WireIssue({code:err.message,tool:'history.revise',path:'calls['+n+'].args.changes['+err.index+'].'+err.key,expected:[err.field,...(err.unit?[err.unit]:[])]});}
 };
 const materialize=async(c:{id?:string;args:Record<string,unknown>})=>{
  const d=decode(c),row=d.row;let previous:Recipe|undefined,value=d.value,notes=d.notes;
  if(row.card){previous=await load(row);({value,notes}=resolveScenarioEdits(previous.args as PlainCalculation,e.question,c.args.changes as TypedEdit[],opts.known,false,true));}
  if(!value)throw Error('AGENT_CALCULATION_NOT_REUSABLE');const args=canonicalRecipe(value);const fields:Recipe['fields']=structuredClone(previous?.fields??Object.fromEntries(Object.keys(args).filter(k=>k!=='kind').map(k=>[k,{role:'native',message:row.id}])));
  for(const v of c.args.changes as TypedEdit[]){const found=notes.filter(n=>n.field===v.field);fields[v.field]={role:found.length||v.conditional?'interpreted':'user',message:e.requestId,quote:v.quote,...(found.length?{notice:visibleNotes(value,found)[0]}:{})};}
  const record:Recipe={v:1,calculator:calculatorVersion,kernel:kernelVersion(args.kind),args,fields,restricted:previous?.restricted??false,parent:{message:row.id,slot:row.card?.slot??-1},...(row.order?{order:{...row.order,revision:row.order.revision+1}}:{}),outputs:[]};
  return {row,value,notes,record};
 };
 const note=(c:{args:Record<string,unknown>},m:Awaited<ReturnType<typeof materialize>>)=>{resolved.set(identity(c),m.record);};
 if(entries.some(x=>x.row.calculation||x.row.card))adapters.push({descriptor:desc('history.revise','Пересчитать выбранный вариант: id и только изменённые скалярные поля с единицами и цитатами. Остальные условия сохранены.',shape,'calculate'),
  parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');return decode(c);},
  async execute(_,ctx,c){const row=rec(c.args.scenario);await opts.link([row.id]);const m=await materialize(c);
   const a=calculatorAdapter(()=> 'conditional'),native={...c,tool:'calculator.run',args:m.value};const out=await a.execute(a.parse(native,ctx),ctx,native);
   if(out.status==='ok'){note(c,m);if(m.notes.length)out.warnings.push('AGENT_INTERPRETED_SCENARIO_ONLY');if(row.order)for(const f of out.facts)f.variant=row.order.variant;}return out;}});
 return {book,shown,adapters,recordFor:(c:{args:Record<string,unknown>})=>resolved.get(identity(c)),async restore(call:{tool:string;args:Record<string,unknown>},r:import('../../../packages/analyzer/src/agent/registry.ts').ToolResult){
  if(r.status!=='ok')return;
  if(call.tool==='history.list'){for(const item of r.memoryPage??[]){if(!entries.some(x=>x.id===item.id))throw Error('AGENT_BASIS_CHANGED');initialIds.add(item.id);}}
  else if(call.tool==='history.revise'){const row=rec(call.args.scenario);await opts.link([row.id]);note(call,await materialize(call));}
 },async linkVisible(){const ids=entries.filter(x=>initialIds.has(x.id)).map(x=>x.row.id);
  // Only for excerpts actually shown. The store guard rechecks current chat
  // erasure and membership before each invocation and final publication.
  if(!opts.declinesLedger||opts.userOnly)ids.push(...(state.chatMemory??[]).filter(r=>r.access===e.accessRevision&&(book.wire.recent.some(v=>[opts.userOnly?200:150,opts.userOnly?200:78].some(n=>v.user===excerpt(r.question,n)))||book.wire.earlier.some(x=>x.id===key(r.id)))).map(r=>r.id));
  if(ids.length)await opts.link([...new Set(ids)]);}};
}
