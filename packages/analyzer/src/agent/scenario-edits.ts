import {canonicalRecipe,scalarHundredths} from './scenario-record.ts';
import {quantity} from './parameter-format.ts';
import {calculatorCapabilities,calculatorRublesMinor} from '../calculators.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {registeredScalarValue} from '../next/clarification-scalars.ts';
import {foldSource,sourceOccurrences} from '../next/source-literals.ts';
import {spokenInteger} from '../next/spoken-numbers.ts';
import type {Known} from './context.ts';
import {plainCalculation,type PlainCalculation} from './dialogue-memory.ts';

import {scalarUnit,type ScalarUnit as Unit} from './operand-modes.ts';
export type TypedEdit={field:string;quote:string;value?:string|number|boolean;unit?:Unit;conditional?:boolean};
export type InputNote={field:string;unit:Unit;value:string|number|boolean;quote:string;label:string};
export class ScenarioEditIssue extends Error{
 constructor(code:string,readonly index:number,readonly field:string,readonly key:'quote'|'unit'|'value'|'field',readonly unit?:Unit){super(code);}
}
const hint=(c:string,i:number,f:string,k:ScenarioEditIssue['key'],u?:Unit):never=>{throw new ScenarioEditIssue(c,i,f,k,u);};
const decimal=/^-?(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/u;
export const scenarioUnitOf=scalarUnit;
export const editUnits:Unit[]=['months','days','RUB','percent','count','boolean','enum'];
const months=/^(?:месяц|мес\.?)/u;
const normNum=(s:string)=>s.replace(/\s+/gu,'').replace(',','.');
const decKey=(v:unknown)=>typeof v==='string'&&decimal.test(v)?(v.startsWith('-')?String(-BigInt(calculatorRublesMinor(v.slice(1)))):calculatorRublesMinor(v)):undefined;
const cmp=(u:Unit,v:unknown)=>u==='RUB'||u==='percent'?decKey(String(v)):v;
const nkey=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):typeof v==='boolean'?String(v):'';
/** Extract atomic, unit-bearing witnesses from an arbitrary exact source span.
 * This is a contradiction check, NOT an ownership/intent classifier or another
 * attempt to parse an entire question after the model selected its meaning. */
function witnesses(field:string,kind:string,unit:Unit,quote:string){
 const q=foldSource(quote),hits:(string|number|boolean)[]=[];
 const add=(x:unknown)=>{if(typeof x==='boolean'||typeof x==='number'||typeof x==='string')hits.push(x);};
 const own=registeredScalarValue(kind,field,q,true);add(own);
 // A complete independently typed source literal should mean exactly the
 // same here as on the incoming wire. No extracting a convenient substring
 // or promoting a naked number into a new personal amount.
 if(/[\p{L}%₽]/u.test(q)&&['RUB','percent','months','days','count'].includes(unit))try{add(quantity(q,unit==='RUB'?'rubles':unit as 'percent'|'months'|'days'|'count','quote'));}catch{/* not a complete scalar */}
 if(unit==='months'){
  const re=/(?<![\p{L}\p{N}.,+-])(?:(\d{1,4}|[а-я]+(?:[- ](?:один|два|три|четыре|пять|шесть|семь|восемь|девять))?)\s+)?(месяц(?:а|ев|у|ем|ами|ах)?|мес\.?|год(?:а|у|ом)?|лет)(?!\p{L})/giu;
  for(const m of q.matchAll(re)){let n=m[1]&&/^\d+$/u.test(m[1])?Number(m[1]):m[1]?spokenInteger(m[1]!):null;
   if(n===null&&(!m[1]||/^(?:на|до|за|еще|одного|одной|ровно|весь)$/u.test(m[1])))n=1;
   if(n!==null)add(n*(months.test(m[2]!)?1:12));}
  for(const m of q.matchAll(/(?<!\p{L})(полугод(?:а|ие|ия|ью)?|полгода|полтора\s+года|квартал(?:а|у)?)(?!\p{L})/gu))
   add(m[0].startsWith('квартал')?3:m[0].startsWith('полтора')?18:6);
 }else if(unit==='RUB'||unit==='percent'){
  const pat=/(?<![\p{L}\p{N}.,+-])(-?\d[\d\s]*(?:[.,]\d{1,2})?)\s*(тыс(?:яч[аиу]?)?\.?|млн\.?|миллион(?:а|ов)?)?\s*(₽|руб(?:лей|ля|ль|\.)?|%|процент(?:а|ов)?)(?!\p{L})/giu;
  for(const m of q.matchAll(pat)){const pct=/^(?:%|процент)/u.test(m[3]!);if(pct!==(unit==='percent'))continue;
   const val=normNum(m[1]!);if(m[2]){if(pct||!decimal.test(val))continue;const n=BigInt(scalarHundredths(val))*(m[2].startsWith('т')?1000n:1000000n),a=n<0n?-n:n;add((n<0n?'-':'')+(a/100n)+'.'+(a%100n).toString().padStart(2,'0'));}else add(val);}
 }else if(unit==='boolean'||unit==='enum'){
  const words=q.match(/[а-яa-z_]+/gu)??[];for(let i=0;i<words.length;i++)for(let n=1;n<=5&&i+n<=words.length;n++){
   const val=registeredScalarValue(kind,field,words.slice(i,i+n).join(' '),false);if(unit==='boolean'?typeof val==='boolean':typeof val==='string')add(val);
  }
 }else if(unit==='days'){for(const m of q.matchAll(/(?<![\p{L}\d])([1-9]\d{0,4})\s*(?:дн(?:ей|я)|день)(?!\p{L})/gu))add(Number(m[1]));}
 return hits.filter((v,i)=>hits.findIndex(w=>cmp(unit,v)===cmp(unit,w))===i);
}
function looksContrary(unit:Unit,q:string){return unit==='months'&&/₽|рубл|%|процент|доллар|евро/iu.test(q)&&!/месяц|мес\.|год(?!овых)|лет|квартал/iu.test(q)||unit==='RUB'&&/\$|€|доллар|евро|usd|eur/iu.test(q);}
function normalize(v:unknown,u:Unit){
 if(u==='RUB'||u==='percent'){
  const s=typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=Number.MAX_SAFE_INTEGER/100?String(v):typeof v==='string'?v.replace(',','.'):'';if(!decimal.test(s))return;
  const minor=BigInt(decKey(s)!),n=minor<0n?-minor:minor;return (minor<0n?'-':'')+(n/100n)+'.'+(n%100n).toString().padStart(2,'0');
 }
 if(u==='months'||u==='days'||u==='count'){
  const n=typeof v==='string'&&/^(?:0|[1-9]\d{0,12})$/u.test(v)?Number(v):v;return typeof n==='number'&&Number.isSafeInteger(n)&&n>=0?n:undefined;
 }
 if(u==='boolean')return typeof v==='boolean'?v:undefined;
 return typeof v==='string'&&/^[a-z][a-z_]{0,40}$/u.test(v)?v:undefined;
}
const ru:Record<Unit,string>={months:'мес.',days:'дн.',RUB:'₽',percent:'%',count:'',boolean:'',enum:''};
export function resolveScenarioEdits(a:PlainCalculation,question:string,edits:TypedEdit[],known:Known[],verifyCurrent=false,full:boolean|'validateOnly'=false){
 if(!edits.length||edits.length>(verifyCurrent?16:6)||new Set(edits.map(x=>x.field)).size!==edits.length)throw Error('AGENT_CALCULATION_EDIT_REQUIRED');
 const legacyEnvelope=edits.every(e=>e.value===undefined&&e.unit===undefined);
 const out={...a},notes:InputNote[]=[],props=calculatorCapabilities.find(c=>c.kind===a.kind)?.schema.properties??{};
 for(const [i,edit] of edits.entries()){
  const {field,quote}=edit;
  if(field==='kind'||!Object.hasOwn(props,field))hint('AGENT_EDIT_FIELD_UNAVAILABLE',i,'registered','field');
  const unit=scenarioUnitOf(field,(props as Record<string,{type?:string;enum?:unknown[]}>)[field]!);
  if(!unit)throw new ScenarioEditIssue('AGENT_EDIT_FIELD_UNAVAILABLE',i,field,'field');
  const src=sourceOccurrences(quote,question);if(!quote||src.length!==1)hint('AGENT_EDIT_QUOTE_NOT_IN_QUESTION',i,field,'quote',unit);
  const q=foldSource(quote),full=foldSource(question),prefix=full.slice(0,src[0]!.start).trimEnd();
  if(/(?:^|\s)(?:не|вместо|кроме|не более|не менее)(?:\s+(?:на|до|про|ровно|чем))?$/u.test(prefix)||/^(?:не\s+\d|вместо\s+\d)/u.test(q)||/(?:не (?:указал|знаю)|неизвест[а-я]+|не наз[ав][а-я]*)/u.test(q))
   hint('AGENT_EDIT_NOT_AN_ASSERTED_VALUE',i,field,'quote',unit);
  if(edit.unit!==undefined&&edit.unit!==unit||looksContrary(unit,q))hint('AGENT_EDIT_UNIT_CONFLICT',i,field,'unit',unit);
  if(field==='annualRatePercent'&&/(?:%|процент[а-я]*)\s+(?:в|за)\s+(?:месяц|день|недел)/u.test(q)||unit==='RUB'&&!field.startsWith('monthly')&&/(?:рубл[а-я]*|₽)\s+(?:в месяц|ежемесячно)/u.test(q))hint('AGENT_EDIT_FIELD_ROLE_CONFLICT',i,field,'field',unit);
  const ws=witnesses(field,a.kind,unit,q),k=known.filter(k=>k.field===field&&sourceOccurrences(k.quote,quote).length);
  for(const v of k){const n=BigInt(/^[-]?\d+$/u.test(v.value)?v.value:'0'),p=n<0n?-n:n;const z=v.unit==='money'||v.unit==='percent'?(n<0n?'-':'')+(p/100n)+'.'+(p%100n).toString().padStart(2,'0'):v.unit==='months'?Number(v.value):undefined;if(z!==undefined&&!ws.some(w=>cmp(unit,w)===cmp(unit,z)))ws.push(z);}
  const legacy=edit.value===undefined&&edit.unit===undefined;
  if(!legacy&&(edit.value===undefined||edit.unit===undefined))hint('AGENT_EDIT_TYPED_VALUE_REQUIRED',i,field,'value',unit);
  const v=normalize(legacy&&ws.length===1?ws[0]:edit.value,unit);if(v===undefined)throw new ScenarioEditIssue('AGENT_EDIT_TYPED_VALUE_REQUIRED',i,field,'value',unit);
  // A cited clause can include both a denied and an affirmed operand. If the
  // submitted operand is the one explicitly negated, a hypothesis flag does
  // not make that contradiction disappear.
  const negatives=[...q.matchAll(/(?:^|\s)(?:не|вместо|кроме|против)\s+(?:(?:на|до|ровно)\s+)?([^,;.!?]{1,50}?)(?=\s+(?:а|но)\s|[,;.!?]|$)/gu)];
  if(negatives.some(m=>witnesses(field,a.kind,unit,m[1]!).some(x=>cmp(unit,x)===cmp(unit,v))))hint('AGENT_EDIT_NOT_AN_ASSERTED_VALUE',i,field,'quote',unit);
  const key=cmp(unit,v);if(ws.length&&!ws.some(x=>cmp(unit,x)===key))hint('AGENT_EDIT_VALUE_CONFLICT',i,field,'value',unit);
  const other=known.filter(k=>k.field!==field&&k.field!=='unassignedMoney'&&sourceOccurrences(k.quote,quote).length&&
    (unit==='RUB'&&k.unit==='money'||unit==='percent'&&k.unit==='percent')&&k.value===key);
  if(other.length&&!k.length)hint('AGENT_EDIT_FIELD_ROLE_CONFLICT',i,field,'field',unit);
  // A server-unrecognised interpretation is allowed only AS A NAMED
  // HYPOTHESIS, never as the user's real balance, date or verified rate.
  const replacesOld=ws.length===2&&ws.some(w=>cmp(unit,w)===cmp(unit,a[field]))&&cmp(unit,a[field])!==key&&!/(?:^|\s)(?:или|либо)(?:\s|$)/u.test(q);
  if(!ws.length||ws.length>1&&!replacesOld){
   // No exact scalar parse is NOT a veto on natural-language interpretation.
   // Allow an expressly hypothetical scalar, or a meaningful directly quoted
   // condition; distinguish either in the published result and never store
   // it as a verified reusable user input. A bare slot is not evidence.
   const bare=/^(?:(?:поменяй|измени|друг(?:ой|ая|ое)|нов(?:ый|ая|ое)|только)\s+)*(?:срок|ставку|ставка|сумма|сумму|условия|значение|его|ее|это)[.!?]*$/u.test(q);
   if(legacy||bare||ws.length>1&&edit.conditional!==true)hint('AGENT_EDIT_CONFIRM_INTERPRETATION',i,field,'value',unit);
   const value=nkey(v);notes.push({field,unit,value:v,quote,label:unit==='enum'?quote:unit==='boolean'?(v?'да':'нет'):value+' '+ru[unit]});}
  try{assertClosedSchema(v,(props as Record<string,unknown>)[field]);}catch{hint('AGENT_EDIT_OUTSIDE_CALCULATOR_RANGE',i,field,'value',unit);}
  out[field]=v;
 }
 const current=known.filter(k=>!k.conditional&&sourceOccurrences(k.quote,question).length>0);
 for(const k of current){if(!Object.hasOwn(out,k.field)||!['months','money','percent'].includes(k.unit)||new Set(current.filter(x=>x.field===k.field).map(x=>x.value)).size!==1)continue;
  const v=out[k.field];if(v===undefined||String(k.unit==='months'?v:scalarHundredths(String(v)))!==k.value)throw Error('AGENT_LOCKED_VALUE_CONFLICT');}
 // Current explicit, contradictory amounts or rates must not disappear from
 // a legacy revision without typed assignments. For a typed selection, a
 // different amount elsewhere in the user question is not evidence against
 // this scenario; explicit locked roles above still have to agree.
 const cash=new Set(Object.entries(out).filter(([f])=>f.endsWith('Rubles')).map(([,v])=>scalarHundredths(String(v))));
 const rates=new Set(Object.entries(out).filter(([f])=>f.endsWith('Percent')).map(([,v])=>scalarHundredths(String(v))));
 if(legacyEnvelope)for(const m of question.matchAll(/(?<![\p{L}\p{N}.,+-])(\d[\d \u00a0]*(?:[.,]\d{1,2})?)\s*(₽|рубл(?:ей|я|ь)|%)(?!\p{L})/giu)){
  const value=calculatorRublesMinor(normNum(m[1]!));if(!(m[2]==='%'?rates:cash).has(value))throw Error('AGENT_CALCULATION_INPUT_CONFLICT');}
 // For an actual calculator invocation the native adapter has already parsed
 // all structured (including nested) arguments. Prove scalar values only;
 // never return an edited input or promote its containing scenario to history.
 if(verifyCurrent){if(edits.some(e=>e.value===undefined||cmp(e.unit!,e.value)!==cmp(e.unit!,a[e.field])))throw Error('AGENT_CALC_SOURCE_CONFLICT');return {value:a,notes};}
 if(full==='validateOnly')return {value:out,notes};
 const value=full?(():PlainCalculation|undefined=>{try{return canonicalRecipe(out) as PlainCalculation;}catch{return;}})():plainCalculation(out);if(!value)throw new ScenarioEditIssue('AGENT_EDIT_OUTSIDE_CALCULATOR_RANGE',0,edits[0]!.field,'value');
 return {value,notes};
}
