/** Bounded working projection of this chat. Stored calculations are optional
 * scenarios, never current balances, ledger scope, bank terms or authority. */
import {parseCalculatorInput, type CalculatorInput} from '../calculators.ts';
import {scalarHundredths} from './scenario-record.ts';
import {resolveScenarioEdits,type TypedEdit} from './scenario-edits.ts';
import {calculatorFieldLabel} from '../next/local-calculators.ts';
import {topicExcerpt} from './conversation-policy.ts';
import {knownInput,type Known} from './context.ts';
import type {NewFact,AgentFact} from './facts.ts';
import type {State,Environment,StoredTask} from '../next/tasks.ts';
export type PlainCalculation={kind:string;[k:string]:string|number|boolean};
export type VariantOrder={variant:number;originTurn:number;revision:number};
export type PublishedResult={fact:NewFact};
export type ResultCard={id:string;label:string;scope?:string;period:{from:string;through:string};source:"published_ledger";coverage:string;amountMinor:string;parts?:AgentFact["parts"]};
export type MemoryTurn={pending?:{field?:string;choices?:string[]};cards?:import("./scenario-record.ts").RecipeHeader[];card?:import("./scenario-record.ts").RecipeHeader;published?:PublishedResult;order?:VariantOrder;id:string;access:string;date:string;question:string;reply?:string;calculation?:PlainCalculation;statement?:Known[];data:string;global:number};
export type PublicMemory={shown?:ResultCard;recent:{user:string;assistant?:string;asOf:string;pending?:MemoryTurn["pending"]}[];earlier:{id:string;title:string;date:string}[];scenarios:{id:string;type:string;title:string;variant?:number;originTurn?:number;revision?:number;moreInputs?:true;lastOutputs?:import("./scenario-record.ts").RecipeHeader["lastOutputs"];conditions?:Partial<PlainCalculation>}[];olderPages:number};
export type PageRecord={id:string;row:MemoryTurn};
export const memoryWireBytes=2000; // conservative upper bound: a UTF-8 byte is at most one byte-fallback token
export function memoryWireSizes(w?:PublicMemory,page?:unknown[]){
 const bytes=(x:unknown)=>new TextEncoder().encode(JSON.stringify(x)).length;
 const cards=w?.scenarios??[],inputs=cards.map(x=>x.conditions).filter(x=>x!==undefined);
 return {shown:w?.shown?bytes(w.shown):0,recent:w?bytes(w.recent):0,summary:w?bytes(w.earlier):0,catalog:w?bytes(cards.map(({conditions:_,...x})=>x)):0,
  inputs:inputs.length?bytes(inputs):0,page:page?.length?bytes(page):0,total:(w?bytes(w):0)+(page?.length?bytes(page):0)};
}
export const memoryPageSize=4;
const simpleKind=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z_]{0,40}$/u.test(v);
export function plainCalculation(input:unknown):PlainCalculation|undefined{
 if(!input||typeof input!=='object'||Array.isArray(input))return;
 let a:CalculatorInput;try{a=parseCalculatorInput(input);}catch{return;}
 if(!simpleKind(a.kind)||['financial_expression','cashflow_calendar'].includes(a.kind))return;
 const entries=Object.entries(a).filter(([,v])=>v!==undefined);
 if(entries.length>16||entries.some(([k,v])=>!simpleKind(k.toLowerCase())||!(typeof v==='boolean'||typeof v==='number'&&Number.isSafeInteger(v)||typeof v==='string'&&(/^-?[0-9]{1,14}(?:\.[0-9]{1,4})?$/u.test(v)||simpleKind(v)))||/id$|date|source|registry/i.test(k)))return;
 return Object.fromEntries(entries) as PlainCalculation;
}
export function localScenario(task:StoredTask|undefined):PlainCalculation|undefined{
 if(!task||task.kind!=='calculation'&&task.kind!=='loan'||task.goal||task.unresolvedFields?.length)return;
 if(task.kind==='loan'&&(task.comparison||task.results.length!==1)||task.kind==='calculation'&&(task.obligationSource||task.input.registrySelection!==undefined))return;
 return plainCalculation({...task.input,kind:task.kind==='loan'?'loan':task.calculator});
}
export function chatPolicy(question:string){
 const s=question.toLowerCase().replace(/ё/gu,'е');
 const chat='(?:истори[июя] (?:этого )?(?:чата|диалога|переписки)|(?:этот |нашу |нашу прежнюю )?переписк[ауи]|предыдущ[а-я]+ (?:сообщени[а-я]*|расчет[а-я]*)|контекст (?:чата|диалога))';
 const forbid=new RegExp('(?:не (?:используй|использовать|бери|учитывай|учитывать|читай|читайте|смотри|опирайся на)|забудь|игнорируй|без)\\s+(?:всю |нашу |все )?'+chat,'u').test(s)||/(?:без|не используй) (?:мою |моей )?истори[июя](?:[.!?,;:]|$)/u.test(s);
 const allow=!forbid&&new RegExp('(?:снова |можно |разрешаю )(?:использовать|посмотреть|читать|используй|учитывать) '+chat,'u').test(s);
 return {forbid,allow};
}
/** Only independent, actually published typed ledger totals. No raw rows,
 * bindings, pointers into old selections, unsupported units or hidden facts. */
export function publishedResult(facts:readonly AgentFact[],refs:readonly string[],renderedParts:readonly string[]=[]):PublishedResult|undefined{
 const rows=facts.filter(f=>refs.includes(f.ref)&&f.period&&f.sourceKind==='ledger'&&f.unit==='money'&&!f.wholeRef&&!f.dependencies.length&&!f.sourceRefs.length&&['partial','exact'].includes(f.coverage)&&!f.reserveBasis&&!f.scenarioMonths);
 const f=rows.find(v=>v.parts?.length)??(rows.length===1?rows[0]:undefined);if(!f)return;
 const {label,value,unit,coverage,sourceKind,period,scopeLabel,meaning,method,outputKey,parts}=f;
 const fact:NewFact={label,value,unit,coverage,sourceKind,period,scopeLabel,meaning,method,outputKey,...(parts&&renderedParts.includes(f.ref)?{parts}:{}),dependencies:[],sourceRefs:[]};
 return new TextEncoder().encode(JSON.stringify(fact)).length<=1400?{fact}:undefined;
}
export function localPublishedResult(a:import('../types.ts').Answer):PublishedResult|undefined{
 const q=a.query,r=a.result;if(a.mode!=='deterministic'||!q||!r||a.report||a.followUp||q.options||q.grouping!=='none'||q.comparison!=='none'||!r.operationCount||!['income','expenses','loan_payments','loan_costs','loan_principal'].includes(q.metric))return;
 const {from,through}=q.filter;if(!from||!through||Object.keys(q.filter).some(k=>k!=='from'&&k!=='through')||a.analysis&&(a.analysis.statistic!=='sum'||a.analysis.value===null))return;
 const value=a.analysis?.value??r.totals[q.metric];if(typeof value!=='string'||!/^[-]?\d{1,32}$/u.test(value))return;
 const label=({income:'Доходы',expenses:'Расходы',loan_payments:'Платежи по кредитам',loan_costs:'Стоимость кредитов',loan_principal:'Погашение основного долга'} as Record<string,string>)[q.metric]!;
 return {fact:{label,value,unit:'money',sourceKind:'ledger',method:'sum',coverage:'partial',outputKey:'total',period:{from,through},dependencies:[],sourceRefs:[]}};
}
export function excerpt(text:string,n:number){if(text.length<=n)return text;const head=Math.floor((n-3)*.55);return text.slice(0,head).trimEnd()+' … '+text.slice(-(n-3-head)).trimStart();}
export function memoryTurn(e:Environment,reply:string,calc?:PlainCalculation,known:Known[]=[]):MemoryTurn{
 return {id:e.requestId,date:e.date,access:e.accessRevision,data:e.dataRevision,global:e.global.revision,question:excerpt(topicExcerpt(e.question,2000),300),
 ...(reply?{reply:excerpt(topicExcerpt(reply,2000),180)}:{}),...(calc?{calculation:calc}:{}),
 ...(known.length?{statement:known.filter(k=>k.field!=='unassignedMoney'&&k.quote&&e.question.toLowerCase().includes(k.quote.toLowerCase())).slice(0,8).map(k=>({...k,quote:k.quote.slice(0,100)}))}:{})};
}
// Chronology comes from posted turns, not the display order of candidate cards.
export function orderedMemory(rows:readonly MemoryTurn[]):MemoryTurn[]{
 const next=new Map<string,number>();
 return rows.map((r,index)=>{const assign=(kind:string,o?:VariantOrder)=>{const order=o??{variant:(next.get(kind)??0)+1,originTurn:index+1,revision:1};next.set(kind,Math.max(next.get(kind)??0,order.variant));return order;};
  if(r.cards?.length)return {...r,cards:r.cards.map(c=>({...c,order:assign(c.kind,c.order)}))};
  return r.calculation?{...r,order:assign(r.calculation.kind,r.order)}:r;});
}
export function scenarioFacts(a:PlainCalculation):NewFact[]{
 const facts:NewFact[]=[];
 for(const [field,v] of Object.entries(a)){
  if(field==='kind')continue;
  const label=calculatorFieldLabel(a.kind,field)??({principalRubles:'Начальная сумма',annualRatePercent:'Годовая ставка',months:'Срок в месяцах',capitalization:'Капитализация',payment:'Вид платежа'} as Record<string,string>)[field]??field;
  const base={meaning:'input' as const,method:'input' as const,sourceKind:'user' as const,coverage:'conditional' as const,dependencies:[],sourceRefs:[],label};
  const unit=field.endsWith('Rubles')?'money':field.endsWith('Percent')?'percent':field==='months'||field.endsWith('Months')?'months':null;
  if(unit)facts.push({...base,unit,value:unit==='months'?String(v):scalarHundredths(String(v)),bindKind:a.kind,bindFields:[field]});
  else facts.push({...base,unit:'text',value:typeof v==='boolean'?(v?'Да':'Нет'):String(v),outputKey:field.replace(/[A-Z]/gu,c=>'_'+c.toLowerCase())});
 }
 return facts;
}
export function recallRows(s:State,e:Environment,declinesLedger:boolean,id:(r:string)=>string,options:{indexOnly?:boolean;userOnly?:boolean;allowPublished?:boolean;periods?:{period:{from?:string;through?:string}}[]}={}):{rows:PageRecord[];wire:PublicMemory}|null{
 const policy=chatPolicy(e.question);
 if(policy.forbid||s.chatMemoryDeclined&&!policy.allow||s.scope.ownerId!==e.scope.ownerId||s.scope.chatId!==e.scope.chatId||s.scope.chatEpoch!==e.scope.chatEpoch||s.scope.generation!==e.scope.generation)return null;
 const messages=orderedMemory(s.chatMemory??[]).filter(r=>r.access===e.accessRevision);
 const existing=messages.flatMap<MemoryTurn>(r=>{if(!r.cards?.length)return [r];const same=r.date===e.date&&r.data===e.dataRevision&&r.global===e.global.revision;
  const safe=r.cards.filter(c=>!c.restricted||!!options.allowPublished&&!declinesLedger&&same&&!options.periods?.length);
  const {cards,calculation,order,...plain}=r;
  return [...(r.published||!safe.length?[plain]:[]),...safe.map(c=>({...plain,published:undefined,card:c,order:c.order}))];});
 const rows=existing.flatMap(r=>{
  if(declinesLedger&&!options.indexOnly&&!options.userOnly&&!r.calculation&&!r.card&&!options.allowPublished)return [];
  const same=r.date===e.date&&r.data===e.dataRevision&&r.global===e.global.revision;
  const statement=declinesLedger?[]:(r.statement??[]).filter(k=>same||k.field==='targetRubles'||k.conditional);
  const {published:old,...rest}=r;const periods=options.periods??[];
  const published=options.allowPublished&&old?.fact.period&&same&&periods.every(p=>p.period.from===old.fact.period!.from&&p.period.through===old.fact.period!.through)?old:undefined;
  const row:MemoryTurn={...rest,statement,...(published?{published}:{})};return [{id:id(row.card?row.id+"#"+row.card.slot:row.id),row}];
 });
 const wire:PublicMemory={recent:[],earlier:[],scenarios:[],olderPages:Math.max(0,Math.ceil(rows.length/memoryPageSize)-1)};
 const size=()=>new TextEncoder().encode(JSON.stringify(wire)).length;
 const put=<T>(a:T[],v:T)=>{a.push(v);if(size()>memoryWireBytes){a.pop();return false;}return true;};
 const previous=rows.at(-1);if(previous?.row.published&&!options.indexOnly){const f=previous.row.published.fact;const shown:ResultCard={id:previous.id,label:f.label,scope:f.scopeLabel,period:f.period!,source:'published_ledger',coverage:f.coverage,amountMinor:f.value,...(f.parts?{parts:f.parts}:{})};
  wire.shown=shown;if(size()>memoryWireBytes-180)delete wire.shown;}
 const latest=messages.at(-1);
 const recent=(r:MemoryTurn,last:boolean)=>({user:excerpt(r.question,options.userOnly?200:last?150:78),asOf:r.date,...(!declinesLedger&&r.date===e.date&&r.data===e.dataRevision&&r.global===e.global.revision?{...(r.reply?{assistant:excerpt(r.reply,last?95:48)}:{}),...(last&&r.pending?{pending:r.pending}:{})}:{})});
 if(latest&&(!declinesLedger||options.userOnly))put(wire.recent,recent(latest,true)); // reserve one coherent Q/A before optional older alternatives
 const shown=new Set<string>();
 for(const item of [...rows].reverse().filter(x=>{
  if((x.row.calculation||x.row.card)&&x.row.order){const key=(x.row.card?.kind??x.row.calculation!.kind)+':'+x.row.order.variant;if(shown.has(key))return false;shown.add(key);return true;}
  return !!x.row.statement?.length||!!x.row.published;
 }).slice(0,memoryPageSize)){
  const r=item.row,card={...r.order,id:item.id,type:r.card?.kind??r.calculation?.kind??(r.published?'shown_result':'user_statement'),title:r.question.slice(0,52)};
  const conditions=!options.indexOnly?(r.card?.preview??(r.calculation?Object.fromEntries(Object.entries(r.calculation).slice(0,6)):undefined)):undefined;
  const full={...card,...(conditions&&Object.keys(conditions).length?{conditions}:{}),...(r.card&&Object.keys(conditions??{}).length!==(r.card.fieldCount??0)?{moreInputs:true as const}:{}),
   ...(r.id===latest?.id&&!options.indexOnly&&!options.userOnly&&r.card?.lastOutputs?.length?{lastOutputs:r.card.lastOutputs}:{})};
  if(!put(wire.scenarios,full)&&!(full.lastOutputs&&put(wire.scenarios,{...card,lastOutputs:full.lastOutputs,moreInputs:true})))put(wire.scenarios,{...card,moreInputs:true});
 }
 wire.scenarios.sort((a,b)=>(a.originTurn??Number.MAX_SAFE_INTEGER)-(b.originTurn??Number.MAX_SAFE_INTEGER)||(a.variant??0)-(b.variant??0)||(a.revision??0)-(b.revision??0));
 if(!declinesLedger||options.userOnly){for(const r of messages.slice(-4,-1).reverse()){if(!put(wire.recent,recent(r,false)))break;}wire.recent.reverse();
 for(const r of messages.slice(0,-4).filter(x=>!x.calculation&&!x.cards?.length).reverse()){if(wire.earlier.length===2||!put(wire.earlier,{id:id(r.id),title:r.question.slice(0,72),date:r.date}))break;}}
 return wire.recent.length||rows.length?{rows,wire}:null;
}
/** Resolve a quoted override, not a financial guess from the whole question.
 * The model chooses the scenario and field. Never permit a stale field to
 * stand in for a new unassigned value, or 'twelve rubles' as twelve months. */
export function revisedCalculation(a:PlainCalculation,question:string,edits:TypedEdit[],known:Known[]){
 return resolveScenarioEdits(a,question,edits,known).value;
}
export function statementFacts(row:MemoryTurn){return (row.statement??[]).flatMap(k=>{try{const f=knownInput(k);return [{...f,label:('Ранее указано ('+row.date+'): '+f.label).slice(0,160),coverage:'conditional' as const}];}catch{return [];}});}
