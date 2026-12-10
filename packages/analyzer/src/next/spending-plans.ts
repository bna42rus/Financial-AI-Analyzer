/** Typed, read-only spending decisions. Each explicit category and amount
 * comes from the complete source utterance. No model-created financial IDs,
 * personal-purpose inference, scheduling or mutations. */
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {spokenMoneyLiteral} from './spoken-numbers.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import type {Environment} from './tasks.ts';

type Period={from:string;through:string};
type Labels={first:string[];second:string[]};
type CategoryGroups={first:string[];second:string[]};
export type SavingsGoalProjection={targetRubles:string;initialRubles:string;annualRatePercent:string;months:number;additions:{month:number;amountRubles:string}[]};
export type SpendingPlan =
 |{mode:'spending_partition';partition:'necessity'|'purpose';groups:CategoryGroups;method:'illustrative'|'explicit'|'unknown'|'mixed';period:Period;overrides?:{categoryId:string;group:'first'|'second'|'unknown'}[];view?:'first'|'second'|'unknown'}
 |{mode:'spending_target';targetMinor:string;groups:string[];period:Period}
 |{mode:'spending_alternatives';groups:CategoryGroups;percents:[number,number];labels:[string,string];period:Period;combine?:true;goal?:SavingsGoalProjection}
 |{mode:'spending_comparison';categories:string[];period:Period;previous:Period;label:string};
export type ParsedSpendingPlan =
 |{mode:'spending_partition';partition:'necessity'|'purpose';groups?:Labels;period?:string}
 |{mode:'spending_target';target:string;labels?:string[];period?:string}
 |{mode:'spending_alternatives';groups?:Labels;percents?:[number,number];period?:string}
 |{mode:'spending_comparison';label?:string;period?:string;previous?:string};

const quoted='"([^"\\r\\n]{1,160})"';
const quotedList='"[^"\\r\\n]{1,160}"(?:\\s*(?:,| и )\\s*"[^"\\r\\n]{1,160}"){0,4}';
const optionalPeriod='(?: ((?:за|с|в) .+))?$';
const labels=(text:string)=>[...text.matchAll(/"([^"\r\n]+)"/gu)].map(x=>x[1]!);
const pct=(s:string)=>{const n=Number(s.replace(',','.'));return Number.isFinite(n)&&n>=0&&n<=100?n:null;};
export function parseSpendingPlan(question:string):ParsedSpendingPlan|null{
 const q=foldSource(question).trim().replace(/[.!?]+$/u,'');
 if(q.length>1000)return null;
 const split=new RegExp('^(?:раздели|разнеси|распредели) (?:(?:мои )?(?:траты|расходы) )?на (обязательные и необязательные|работу и личные|рабочие и личные)(?:,? (?:считая|считай) ('+quotedList+') (обязательными|рабочими),? а ('+quotedList+') (необязательными|личными))?(?:,? (сам выбери критерий|самостоятельно выбери критерий|сохрани эту группу|в будущем запомни группу|запомни группы))?'+optionalPeriod,'u').exec(q);
 if(split){
  const purpose=split[1]!=='обязательные и необязательные';
  if(split[2]&&((purpose&&!(split[3]==='рабочими'&&split[5]==='личными'))||(!purpose&&!(split[3]==='обязательными'&&split[5]==='необязательными'))))return null;
  if(split[2]&&split[6]?.includes('выбери критерий'))return null;
  if(purpose&&split[6]?.includes('выбери критерий'))return null;
  return {mode:'spending_partition',partition:purpose?'purpose':'necessity',...(split[2]?{groups:{first:labels(split[2]),second:labels(split[4]!)}}:{}),period:split[7]};
 }
 const target=new RegExp('^(?:как (?:освободить|сэкономить)|(?:покажи|рассчитай|предложи) (?:план )?экономии) ([\\p{L}\\d .,₽]{1,100}?) (?:в месяц|ежемесячно)(?: (?:за счет категорий|по категориям) ('+quotedList+'))?'+optionalPeriod,'u').exec(q);
 if(target)return {mode:'spending_target',target:target[1]!,...(target[2]?{labels:labels(target[2])}:{}),period:target[3]};
 const alternatives=new RegExp('^(?:что выгоднее(?: для моего бюджета)?:? реже пользоваться такси или отказаться от части доставок|сравни экономию на такси и доставках|что выгоднее для бюджета: такси или доставки)(?:,? (?:если )?сократить такси на (\\d{1,3}(?:[.,]\\d{1,2})?)\\s*% и доставки на (\\d{1,3}(?:[.,]\\d{1,2})?)\\s*%)?'+optionalPeriod,'u').exec(q);
 if(alternatives){
  const a=alternatives[1]?pct(alternatives[1]):20,b=alternatives[2]?pct(alternatives[2]):20;
  return a===null||b===null?null:{mode:'spending_alternatives',percents:[a,b],period:alternatives[3]};
 }
 const explicit=new RegExp('^(?:сравни экономию при сокращении|что даст больше экономии: сокращение) (?:категории )?'+quoted+' на (\\d{1,3}(?:[.,]\\d{1,2})?)\\s*% (?:и|или) (?:категории )?'+quoted+' на (\\d{1,3}(?:[.,]\\d{1,2})?)\\s*%'+optionalPeriod,'u').exec(q);
 if(explicit){
  const a=pct(explicit[2]!),b=pct(explicit[4]!);
  return a===null||b===null?null:{mode:'spending_alternatives',groups:{first:[explicit[1]!],second:[explicit[3]!]},percents:[a,b],period:explicit[5]};
 }
 const pharmacy=/^(?:в аптеках выросли расходы: что можно выяснить по выписке, а что нельзя|почему выросли расходы в аптеках по данным выписок|сравни траты в аптеках и объясни ограничения|проверь изменение расходов в аптеках без предположений о здоровье)(?: ((?:за|с|в) .+?) и ((?:за|с|в) .+))?$/u.exec(q);
 if(pharmacy)return {mode:'spending_comparison',label:'аптеки',previous:pharmacy[1],period:pharmacy[2]};
 const compare=new RegExp('^(?:сравни расходы, число покупок и средний чек по категории|разбери изменение трат по категории) '+quoted+' ((?:за|с|в) .+?) и ((?:за|с|в) .+)$','u').exec(q);
 if(compare)return {mode:'spending_comparison',label:compare[1]!,previous:compare[2]!,period:compare[3]};
 return null;
}
function monthBefore(date:string,n:number):Period{
 const start=new Date(date.slice(0,7)+'-01T00:00:00Z');start.setUTCMonth(start.getUTCMonth()-n);
 const end=new Date(start);end.setUTCMonth(end.getUTCMonth()+1,0);
 return {from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
}
export function resolveSpendingPlan(parsed:ParsedSpendingPlan,env:Environment):SpendingPlan{
 const all=env.catalog.categories;
 const byId=new Map(all.map(c=>[c.id,c]));
 const active=(c:typeof all[number])=>['expense','both'].includes(c.role)&&!('hidden'in c&&c.hidden===true);
 const category=(label:string)=>{
  const names=label.includes('/')?all.map(c=>c.parentId?(byId.get(c.parentId)?.name??'')+' / '+c.name:c.name):all.map(c=>c.name);
  const c=all[sourceNameIndex('categories',label,env.question,names)];
  if(!c||!active(c))throw new TypeError('TASK_ENTITY_MISSING');return c.id;
 };
 // Implicit category families are exact names only. A duplicate is not
 // silently resolved by order or expanded to a broader category.
 const named=(names:readonly string[],rootOnly=false)=>{
  const result:string[]=[];
  for(const name of names){
   const matches=all.filter(c=>active(c)&&(!rootOnly||!c.parentId)&&foldSource(c.name)===name);
   if(matches.length>1)throw new TypeError('TASK_ENTITY_AMBIGUOUS');
   if(matches[0])result.push(matches[0].id);
  }
  return [...new Set(result)];
 };
 const overlap=(a:string,b:string)=>a===b||byId.get(a)?.parentId===b||byId.get(b)?.parentId===a;
 const explicit=(g:Labels):CategoryGroups=>({first:g.first.map(category),second:g.second.map(category)});
 const disjoint=(groups:CategoryGroups)=>{
  const flat=[...groups.first,...groups.second];
  if(flat.some((id,i)=>flat.slice(i+1).some(other=>overlap(id,other))))throw new TypeError('TASK_ENTITY_AMBIGUOUS');
  return groups;
 };
 const period=(quote:string):Period=>{
  if(!isExactPeriodLiteral(quote,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  const p=periodExpression(quote,quote,env.date);
  if(!p.from||!p.through)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  return {from:p.from,through:p.through};
 };
 const defaultPeriod=(n:number):Period=>{
  const f=env.global.filter;
  if(f.from||f.through){
   if(!f.from||!f.through)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
   return {from:f.from,through:f.through};
  }
  return {from:monthBefore(env.date,n).from,through:monthBefore(env.date,1).through};
 };
 if(parsed.mode==='spending_partition'){
  const groups=parsed.groups?disjoint(explicit(parsed.groups)):parsed.partition==='purpose'?{first:[],second:[]}:disjoint({first:named(['продукты','связь и интернет'],true),second:named(['еда вне дома','развлечения и хобби'],true)});
  return {mode:parsed.mode,partition:parsed.partition,groups,method:parsed.groups?'explicit':parsed.partition==='purpose'?'unknown':'illustrative',period:parsed.period?period(parsed.period):defaultPeriod(1)};
 }
 if(parsed.mode==='spending_comparison'){
  let a=parsed.previous?period(parsed.previous):monthBefore(env.date,2),b=parsed.period?period(parsed.period):monthBefore(env.date,1);
  if(!parsed.previous&&!parsed.period&&(env.global.filter.from||env.global.filter.through))throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  if(b.from<a.from)[a,b]=[b,a];
  if(a.through>=b.from)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
  const label=parsed.label??'аптеки',literal=env.catalog.categories.some(c=>foldSource(c.name)===label&&active(c));
  // For the delegated pharmacy scope, use only a uniquely labelled pharmacy
  // category. Do not select all health spending or infer a diagnosis.
  const pharmacy=label==='аптеки'&&!literal;
  const ids=pharmacy?named(['лекарства и аптеки','аптеки и лекарства','аптека','лекарства']):label==='аптеки'?named(['аптеки']):[category(label)];
  if(ids.length!==1)throw new TypeError(ids.length?'TASK_ENTITY_AMBIGUOUS':'TASK_ENTITY_MISSING');
  return {mode:parsed.mode,categories:ids,period:b,previous:a,label};
 }
 const p=parsed.period?period(parsed.period):defaultPeriod(3);
 if(parsed.mode==='spending_target'){
  const raw=parsed.target.replace(/\s*(?:рублей|рубля|рубль|руб\.?|₽)$/u,'').trim();
  const normalized=/^\d[\d ]*(?:[.,]\d{1,2})?$/u.test(raw)?raw.replace(/\s/gu,''):spokenMoneyLiteral(parsed.target,true)?.replace(/ рублей$/u,'');
  if(normalized===undefined)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  const amount=calculatorRublesMinor(normalized);
  if(BigInt(amount)<=0n)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  const groups=parsed.labels?disjoint({first:parsed.labels.map(category),second:[]}):disjoint({first:named(['такси']),second:named(['еда вне дома','развлечения и хобби'],true)});
  return {mode:parsed.mode,targetMinor:amount,groups:[...groups.first,...groups.second],period:p};
 }
 const groups=parsed.groups?explicit(parsed.groups):{first:named(['такси']),second:named(['доставка продуктов','доставка готовой еды'])};
 return {mode:parsed.mode,groups,percents:parsed.percents??[20,20],labels:parsed.groups?[parsed.groups.first.join(', '),parsed.groups.second.join(', ')]:['Такси','Доставка'],period:p};
}
