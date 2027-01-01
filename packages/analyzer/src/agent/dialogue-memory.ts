/** Bounded working projection of this chat. Stored calculations are optional
 * scenarios, never current balances, ledger scope, bank terms or authority. */
import {parseCalculatorInput, calculatorCapabilities, calculatorRublesMinor, type CalculatorInput} from '../calculators.ts';
import {sourceOccurrences,foldSource} from '../next/source-literals.ts';
import {registeredScalarValue} from '../next/clarification-scalars.ts';
import {calculatorFieldLabel} from '../next/local-calculators.ts';
import {topicExcerpt} from './conversation-policy.ts';
import {knownInput,type Known} from './context.ts';
import type {NewFact} from './facts.ts';
import type {State,Environment,StoredTask} from '../next/tasks.ts';
export type PlainCalculation={kind:string;[k:string]:string|number|boolean};
export type MemoryTurn={id:string;access:string;date:string;question:string;reply?:string;calculation?:PlainCalculation;statement?:Known[];data:string;global:number};
export type PublicMemory={recent:{user:string;assistant?:string;asOf:string}[];earlier:{id:string;title:string;date:string}[];scenarios:{id:string;type:string;title:string;conditions?:Partial<PlainCalculation>}[];olderPages:number};
export type PageRecord={id:string;row:MemoryTurn};
export const memoryWireBytes=2000; // conservative upper bound: a UTF-8 byte is at most one byte-fallback token
export function memoryWireSizes(w?:PublicMemory,page?:unknown[]){
 const bytes=(x:unknown)=>new TextEncoder().encode(JSON.stringify(x)).length;
 const cards=w?.scenarios??[],inputs=cards.map(x=>x.conditions).filter(x=>x!==undefined);
 return {recent:w?bytes(w.recent):0,summary:w?bytes(w.earlier):0,catalog:w?bytes(cards.map(({conditions:_,...x})=>x)):0,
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
export function memoryTurn(e:Environment,reply:string,calc?:PlainCalculation,known:Known[]=[]):MemoryTurn{
 return {id:e.requestId,date:e.date,access:e.accessRevision,data:e.dataRevision,global:e.global.revision,question:topicExcerpt(e.question).slice(0,200),
 ...(reply?{reply:topicExcerpt(reply).slice(0,140)}:{}),...(calc?{calculation:calc}:{}),
 ...(known.length?{statement:known.filter(k=>k.field!=='unassignedMoney'&&k.quote&&e.question.toLowerCase().includes(k.quote.toLowerCase())).slice(0,8).map(k=>({...k,quote:k.quote.slice(0,100)}))}:{})};
}
export function scenarioFacts(a:PlainCalculation):NewFact[]{
 const facts:NewFact[]=[];
 for(const [field,v] of Object.entries(a)){
  if(field==='kind')continue;
  const label=calculatorFieldLabel(a.kind,field)??({principalRubles:'Начальная сумма',annualRatePercent:'Годовая ставка',months:'Срок в месяцах',capitalization:'Капитализация',payment:'Вид платежа'} as Record<string,string>)[field]??field;
  const base={meaning:'input' as const,method:'input' as const,sourceKind:'user' as const,coverage:'conditional' as const,dependencies:[],sourceRefs:[],label};
  const unit=field.endsWith('Rubles')?'money':field.endsWith('Percent')?'percent':field==='months'||field.endsWith('Months')?'months':null;
  if(unit)facts.push({...base,unit,value:unit==='months'?String(v):calculatorRublesMinor(String(v)),bindKind:a.kind,bindFields:[field]});
  else facts.push({...base,unit:'text',value:typeof v==='boolean'?(v?'Да':'Нет'):String(v),outputKey:field.replace(/[A-Z]/gu,c=>'_'+c.toLowerCase())});
 }
 return facts;
}
export function recallRows(s:State,e:Environment,declinesLedger:boolean,id:(r:string)=>string):{rows:PageRecord[];wire:PublicMemory}|null{
 const policy=chatPolicy(e.question);
 if(policy.forbid||s.chatMemoryDeclined&&!policy.allow||s.scope.ownerId!==e.scope.ownerId||s.scope.chatId!==e.scope.chatId||s.scope.chatEpoch!==e.scope.chatEpoch||s.scope.generation!==e.scope.generation)return null;
 const existing=(s.chatMemory??[]).filter(r=>r.access===e.accessRevision);
 const rows=existing.flatMap(r=>{
  if(declinesLedger&&!r.calculation)return [];
  const same=r.date===e.date&&r.data===e.dataRevision&&r.global===e.global.revision;
  const statement=declinesLedger?[]:(r.statement??[]).filter(k=>same||k.field==='targetRubles'||k.conditional);
  const row:MemoryTurn={...r,statement};return [{id:id(row.id),row}];
 });
 const wire:PublicMemory={recent:[],earlier:[],scenarios:[],olderPages:Math.max(0,Math.ceil(rows.length/memoryPageSize)-1)};
 const size=()=>new TextEncoder().encode(JSON.stringify(wire)).length;
 const put=<T>(a:T[],v:T)=>{a.push(v);if(size()>memoryWireBytes){a.pop();return false;}return true;};
 for(const item of [...rows].reverse().filter(x=>x.row.calculation||x.row.statement?.length).slice(0,memoryPageSize)){
  const r=item.row,card={id:item.id,type:r.calculation?.kind??'user_statement',title:r.question.slice(0,52)};
  if(!put(wire.scenarios,{...card,...(r.calculation?{conditions:Object.fromEntries(Object.entries(r.calculation).slice(0,6))}:{})}))put(wire.scenarios,card);
 }
 if(!declinesLedger){for(const r of existing.slice(-4).reverse()){if(!put(wire.recent,{user:r.question.slice(0,96),asOf:r.date,...(r.reply&&r.date===e.date&&r.data===e.dataRevision&&r.global===e.global.revision?{assistant:r.reply.slice(0,60)}:{})}))break;}wire.recent.reverse();
 for(const r of existing.slice(0,-4).filter(x=>!x.calculation).reverse()){if(wire.earlier.length===2||!put(wire.earlier,{id:id(r.id),title:r.question.slice(0,72),date:r.date}))break;}}
 return wire.recent.length||rows.length?{rows,wire}:null;
}
/** Resolve a quoted override, not a financial guess from the whole question.
 * The model chooses the scenario and field. Never permit a stale field to
 * stand in for a new unassigned value, or 'twelve rubles' as twelve months. */
export function revisedCalculation(a:PlainCalculation,question:string,edits:{field:string;quote:string}[],known:Known[]):PlainCalculation{
 if(!edits.length||edits.length>6||new Set(edits.map(x=>x.field)).size!==edits.length)throw Error('AGENT_CALCULATION_EDIT_REQUIRED');
 const out={...a};
 for(const {field,quote} of edits){
  if(field==='kind'||!Object.hasOwn(calculatorCapabilities.find(c=>c.kind===a.kind)?.schema.properties??{},field)||!quote||sourceOccurrences(quote,question).length!==1)throw Error('AGENT_CALCULATION_EDIT_NOT_BOUND');
  const start=question.toLowerCase().indexOf(quote.toLowerCase()),prefix=question.slice(0,start).toLowerCase();
  if(/(?:^|\s)(?:не|вместо|кроме|против|не более|не менее)\s*$/u.test(prefix)||/(?:^|\s)(?:или|либо)(?=\s|$)/iu.test(question))throw Error('AGENT_CALCULATION_EDIT_AMBIGUOUS');
  const q=foldSource(quote),k=known.find(k=>k.field===field&&foldSource(k.quote)===q);
  const label=calculatorFieldLabel(a.kind,field),qualified=!!label&&foldSource(prefix).replace(/(?:\s*(?:[:=]|теперь|будет|составит))+(?:\s*)$/gu,'').trimEnd().endsWith(foldSource(label));
  if(k&&['money','percent'].includes(k.unit)){
   const v=BigInt(k.value),n=v<0n?-v:v;out[field]=(v<0n?'-':'')+(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
  }else{
   // Use the ordinary registry's typed scalar reader, not a second language.
   // A bare amount or percent cannot choose its own money/rate role.
   const v=registeredScalarValue(a.kind,field,q,qualified||field==='months');
   const isTerm=field==='months'||field.endsWith('Months');
   const selfDescribing=isTerm&&typeof v==='number'&&/[а-я]/iu.test(q)||typeof v==='boolean'&&q!=='да'&&q!=='нет';
   if((!qualified&&!selfDescribing)||!(typeof v==='number'||typeof v==='string'||typeof v==='boolean'))throw Error('AGENT_CALCULATION_EDIT_NOT_BOUND');
   out[field]=v;
  }
 }
 for(const k of known){if(!Object.hasOwn(out,k.field)||k.conditional||!['months','money','percent'].includes(k.unit))continue;
  const v=out[k.field];if(v===undefined||String(k.unit==='months'?v:calculatorRublesMinor(String(v)))!==k.value)throw Error('AGENT_LOCKED_VALUE_CONFLICT');}
 // A duration edit does not license silently ignoring another NEW amount
 // or interest rate in the same sentence. Match roles for current bindings;
 // a number mentioned only in the previous conversation is never enough.
 const cash=new Set(Object.entries(out).filter(([f])=>f.endsWith('Rubles')).map(([,v])=>calculatorRublesMinor(String(v))));
 const rates=new Set(Object.entries(out).filter(([f])=>f.endsWith('Percent')).map(([,v])=>calculatorRublesMinor(String(v))));
 for(const m of question.matchAll(/(?<![\p{L}\p{N}.,+-])(\d[\d \u00a0]*(?:[.,]\d{1,2})?)\s*(₽|рубл(?:ей|я|ь)|%)(?!\p{L})/giu)){
  const value=calculatorRublesMinor(m[1]!.replace(/[ \u00a0]/gu,'').replace(',','.'));if(!(m[2]==='%'?rates:cash).has(value))throw Error('AGENT_CALCULATION_INPUT_CONFLICT');
 }
 const value=plainCalculation(out);if(!value)throw Error('AGENT_CALCULATION_NOT_REUSABLE');return value;
}
export function statementFacts(row:MemoryTurn){return (row.statement??[]).flatMap(k=>{try{const f=knownInput(k);return [{...f,label:('Ранее указано ('+row.date+'): '+f.label).slice(0,160),coverage:'conditional' as const}];}catch{return [];}});}
