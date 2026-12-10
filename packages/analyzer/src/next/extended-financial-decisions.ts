/** Dimension-aware formula and bounded fee contracts. Closed arithmetic only.
 * A stock divided by a monthly flow yields a duration, never a percentage. */
import {assertClosedSchema} from '../closed-schema.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {foldSource} from './source-literals.ts';
import {factDisplay} from '../fact-display.ts';
import {sanitizeText} from '../../../privacy/src/text.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';
const en=(v:readonly string[])=>({type:'string',enum:v});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const label={type:'string',minLength:1,maxLength:120};
const closed=(kind:string,fields:Record<string,unknown>,optional:string[]=[])=>({type:'object',additionalProperties:false,properties:{kind:en([kind]),...fields},required:['kind',...Object.keys(fields).filter(f=>!optional.includes(f))]});
const cap=1_000_000_000_000_000n;
const bad=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const money=(v:string)=>{const n=BigInt(parseMoneyLiteral(v));return n<0n||n>cap?bad():n;};
const decimal=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
const min=(a:bigint,b:bigint)=>a<b?a:b,max=(a:bigint,b:bigint)=>a>b?a:b;
export const extendedDecisionSchemas=[
 closed('fee_tariff_bounded',{baseRubles:amount,percent:amount,fixedFeeRubles:amount,minimumFeeRubles:amount,maximumFeeRubles:{anyOf:[amount,en(['none'])]},actualFeeRubles:amount},['actualFeeRubles']),
 closed('custom_formula_duration',{formulaName:label,initialRubles:amount,monthlyExpensesRubles:amount}),
 closed('priority_allocation',{monthlyIncomeRubles:amount,monthlyExpensesRubles:amount,allocationTargets:{type:'array',minItems:1,maxItems:20,items:{type:'object',additionalProperties:false,properties:{label,amountRubles:amount},required:['label','amountRubles']}}}),
];
export type ExtendedDecisionInput=
 |{kind:'fee_tariff_bounded';baseRubles:string;percent:string;fixedFeeRubles:string;minimumFeeRubles:string;maximumFeeRubles:string;actualFeeRubles?:string}
 |{kind:'custom_formula_duration';formulaName:string;initialRubles:string;monthlyExpensesRubles:string}
 |{kind:'priority_allocation';monthlyIncomeRubles:string;monthlyExpensesRubles:string;allocationTargets:{label:string;amountRubles:string}[]};
export const isExtendedDecisionKind=(kind:unknown)=>kind==='fee_tariff_bounded'||kind==='custom_formula_duration'||kind==='priority_allocation';
export const extendedDecisionLabels:Readonly<Record<string,string>>={baseRubles:'сумма операции',percent:'процент комиссии',fixedFeeRubles:'фиксированная комиссия',minimumFeeRubles:'минимальная комиссия',maximumFeeRubles:'максимальная комиссия или без ограничения',actualFeeRubles:'фактическая комиссия',formulaName:'название показателя',initialRubles:'накопления',monthlyExpensesRubles:'обязательные месячные расходы',monthlyIncomeRubles:'чистый доход за месяц',allocationTargets:'список целей в порядке приоритета'};
export function parseExtendedDecision(raw:unknown):ExtendedDecisionInput{
 assertClosedSchema(raw,{anyOf:extendedDecisionSchemas});
 const i=structuredClone(raw) as ExtendedDecisionInput;
 if(i.kind==='fee_tariff_bounded'){
  const lo=money(i.minimumFeeRubles),hi=i.maximumFeeRubles==='none'?null:money(i.maximumFeeRubles);
  if(hi!==null&&hi<lo||money(i.percent)>100000n)bad();
  money(i.baseRubles);money(i.fixedFeeRubles);if(i.actualFeeRubles!==undefined)money(i.actualFeeRubles);
 }else if(i.kind==='custom_formula_duration'){
  if(!i.formulaName.trim()||sanitizeText(i.formulaName)!==i.formulaName)bad();
  money(i.initialRubles);if(money(i.monthlyExpensesRubles)===0n)throw new TypeError('CUSTOM_FORMULA_ZERO_DENOMINATOR');
 }else{
  money(i.monthlyIncomeRubles);money(i.monthlyExpensesRubles);
  const names=i.allocationTargets.map(t=>foldSource(t.label));
  if(new Set(names).size!==names.length||i.allocationTargets.some(t=>!t.label.trim()||sanitizeText(t.label)!==t.label))bad();
  for(const t of i.allocationTargets)money(t.amountRubles);
 }
 return i;
}
export function calculateExtendedDecision(raw:unknown):ScenarioResult{
 const input=parseExtendedDecision(raw),r:ScenarioResult={version:'cashneuro-scenario/1',kind:input.kind,input,title:'Условный расчёт',metrics:[],rows:[],assumptions:[]};
 const add=(metricId:string,label:string,value:bigint,unit:'money'|'count'='money')=>r.metrics.push({metricId,label,value:value.toString(),unit});
 if(input.kind==='fee_tariff_bounded'){
  const base=money(input.baseRubles),rate=money(input.percent),fixed=money(input.fixedFeeRubles),lo=money(input.minimumFeeRubles),hi=input.maximumFeeRubles==='none'?null:money(input.maximumFeeRubles);
  const rawFee=(base*rate+5000n)/10000n+fixed,expected=hi===null?max(lo,rawFee):min(hi,max(lo,rawFee));
  r.title='Комиссия по тарифу с ограничениями';
  add('expected','Расчётная комиссия',expected);add('unbounded','Комиссия до применения ограничений',rawFee);
  if(input.actualFeeRubles!==undefined){const actual=money(input.actualFeeRubles);add('actual','Указанная фактическая комиссия',actual);add('difference','Фактическая минус расчётная',actual-expected);}
  r.assumptions.push('Одна операция: округление процентной части до копейки, затем фиксированная комиссия, минимум и максимум. '+(hi===null?'В заданной формуле нет максимума. ':'Максимум применён ко всей комиссии. ')+'Это расчёт по указанному правилу, не проверка действующего договора или всех банковских операций.');
 }else if(input.kind==='custom_formula_duration'){
  const capital=money(input.initialRubles),monthly=money(input.monthlyExpensesRubles),whole=capital/monthly;
  r.title='Пользовательский показатель «'+input.formulaName+'»';
  add('months','Полных месяцев покрытия',whole,'count');add('remaining','Остаток после полных месяцев',capital%monthly);
  r.assumptions.push('Накопления (рубли) / обязательные расходы (рубли в месяц) = месяцы. Это не безразмерный коэффициент. Расходы считаются постоянными, без доходности, пополнений и инфляции.');
 }else{
  const income=money(input.monthlyIncomeRubles),essential=money(input.monthlyExpensesRubles),available=max(0n,income-essential),deficit=max(0n,essential-income);let remaining=available;
  r.title='Распределение ежемесячного дохода по заданным приоритетам';
  add('monthly_income','Чистый доход за месяц',income);add('monthly_expenses','Обязательные расходы за месяц',essential);add('available','Доступно после обязательств за месяц',available);
  for(const [index,t] of input.allocationTargets.entries()){const target=money(t.amountRubles),assigned=min(remaining,target);remaining-=assigned;add('allocation_'+(index+1),t.label+' — выделено',assigned);add('shortfall_'+(index+1),t.label+' — не хватает',target-assigned);}
  add('remaining','Нераспределено за месяц',remaining);add('deficit','Дефицит обязательств за месяц',deficit);
  if(r.metrics.filter(m=>m.metricId?.startsWith('allocation_')).reduce((n,m)=>n+BigInt(m.value),remaining)!==available)bad();
  r.assumptions.push('Сначала обязательства; оставшаяся сумма распределяется по явно заданной очередности целей. Никаких переводов или изменения бюджета; нераспределённая сумма не является банковским остатком.');
 }
 return r;
}
export function extendedDecisionResultText(r:ScenarioResult):string{
 const input=r.input,fmt=(n:string)=>factDisplay(n,'money');
 if(input.kind==='custom_formula_duration'){
  const a=money(input.initialRubles),b=money(input.monthlyExpensesRubles),scaled=(a*10000n*2n+b)/(b*2n);
  const exact=(scaled/10000n).toString()+','+(scaled%10000n).toString().padStart(4,'0');
  return r.title+'. Накопления '+fmt(a.toString())+', обязательные месячные расходы '+fmt(b.toString())+'. Результат: '+exact.replace(/0+$/u,'').replace(/,$/u,'')+' мес. Полных месяцев: '+(a/b)+'. Остаток: '+fmt((a%b).toString())+'. '+r.assumptions.join(' ');
 }
 return r.title+'. '+r.metrics.map(m=>m.label+': '+fmt(m.value)).join('. ')+'. '+r.assumptions.join(' ');
}
const literalAmount=(s:string)=>{try{return decimal(money(s));}catch{return null;}};
const unknown=/^(?:не знаю|неизвестно|уточню)$/u;
const roles:Record<string,string>={'сумма операции':'baseRubles','сумма':'baseRubles','процент комиссии':'percent','ставка комиссии':'percent','фиксированная комиссия':'fixedFeeRubles','минимальная комиссия':'minimumFeeRubles','минимум':'minimumFeeRubles','максимальная комиссия':'maximumFeeRubles','максимум':'maximumFeeRubles','фактическая комиссия':'actualFeeRubles','накопления':'initialRubles','капитал':'initialRubles','обязательные месячные расходы':'monthlyExpensesRubles','расходы в месяц':'monthlyExpensesRubles','обязательные расходы':'monthlyExpensesRubles','чистый доход':'monthlyIncomeRubles','зарплата':'monthlyIncomeRubles','приоритеты':'allocationTargets'};
export function parseAllocationTargets(s:string):{label:string;amountRubles:string}[]|null{
 const items=s.split(/\s*\|\s*/u);if(!items.length||items.length>20)return null;
 const result:{label:string;amountRubles:string}[]=[];
 for(const item of items){const m=/^"([^"\r\n]{1,120})"\s*=\s*(.+)$/u.exec(item);if(!m)return null;const amountRubles=literalAmount(m[2]!);if(amountRubles===null)return null;result.push({label:m[1]!,amountRubles});}
 return new Set(result.map(t=>foldSource(t.label))).size===result.length?result:null;
}
export function extendedDecisionLiteral(field:string,s:string):unknown{
 const q=foldSource(s).trim().replace(/[.!?]+$/u,'');
 if(field==='allocationTargets')return parseAllocationTargets(q);
 if(field==='formulaName')return /^"[^"\r\n]{1,120}"$/u.test(q)?q.slice(1,-1):null;
 if(field==='maximumFeeRubles'&&/^(?:нет|без ограничения|без максимума)$/u.test(q))return 'none';
 if(field==='percent'){const m=/^(\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(q);return m?literalAmount(m[1]!):null;}
 if(field.endsWith('Rubles'))return literalAmount(q.replace(/ в месяц$/u,''));
 return null;
}
export function extendedDecisionDraft(question:string):{kind:ExtendedDecisionInput['kind'];values:Record<string,unknown>}|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();if(q.length>1000)return null;
 // A fully specified dimensional definition, not an assumed meaning for
 // an unknown coefficient name. It can start a durable clarification.
 if(/^(?:хочу|посчитай|рассчитай|определи) отношение накоплений к обязательным (?:месячным|ежемесячным) расходам$/u.test(q))
  return {kind:'custom_formula_duration',values:{formulaName:'срок покрытия обязательных расходов'}};
 const concise=/^(?:проверь|рассчитай|посчитай) комисси(?:ю|и) (?:по этому|по заданному|по) тарифу:\s*(\d+(?:[.,]\d{1,2})?)\s*% от суммы,?\s*минимум (.+?)(?:,?\s*максимум (.+?))?$/u.exec(q);
 if(concise){const p=literalAmount(concise[1]!),lo=literalAmount(concise[2]!),hi=concise[3]?literalAmount(concise[3]):'none';if(p===null||lo===null||hi===null)return null;return {kind:'fee_tariff_bounded',values:{percent:p,fixedFeeRubles:'0',minimumFeeRubles:lo,maximumFeeRubles:hi}};}
 const header=/^(?:посчитай |рассчитай |проверь |распредели )?(тариф с ограничениями|комиссия с ограничениями|срок покрытия расходов|распределение по приоритетам|зарплату по приоритетам)\s*:\s*(.+)$/u.exec(q);
 if(!header)return null;
 const kind=header[1]!.includes('приоритет')?'priority_allocation':header[1]!.includes('покрытия')?'custom_formula_duration':'fee_tariff_bounded';
 const schema=extendedDecisionSchemas.find(s=>(s.properties.kind as {enum:readonly string[]}).enum[0]===kind)!;
 const values:Record<string,unknown>=kind==='custom_formula_duration'?{formulaName:'срок покрытия обязательных расходов'}:{};
 for(const clause of header[2]!.split(/\s*(?:;|,\s+)\s*/u)){
  const role=Object.keys(roles).sort((a,b)=>b.length-a.length).find(k=>clause.startsWith(k+' ')||clause.startsWith(k+':')||clause.startsWith(k+'='));
  if(!role)return null;
  const field=roles[role]!,literal=clause.slice(role.length).replace(/^\s*[:=]?\s*/u,'');
  if(!Object.hasOwn(schema.properties,field)||Object.hasOwn(values,field))return null;
  if(unknown.test(literal)){values[field]=undefined;continue;}
  const value=extendedDecisionLiteral(field,literal);if(value===null)return null;values[field]=value;
 }
 return {kind,values:Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))};
}
/** A model value must match the complete labelled source or a unique bare
 * scalar in an independently resolved clarification. No substring values,
 * swapped roles, negated alternatives or unproved list reorderings. */
export function verifyExtendedDecisionEdit(field:string,value:unknown,quote:string){
 const q=foldSource(quote).replace(/[.!?]+$/u,'').replace(/^(?:(?:а )?(?:если|теперь)|измени|исправь|поменяй|замени|добавь)\s+/u,'');
 let literal=q;
 const role=Object.keys(roles).sort((a,b)=>b.length-a.length).find(k=>q.startsWith(k+' ')||q.startsWith(k+':')||q.startsWith(k+'='));
 if(!role&&field!=='formulaName')throw new TypeError('TASK_EVIDENCE_MISSING');
 if(role){if(roles[role]!==field)throw new TypeError('TASK_EVIDENCE_MISSING');literal=q.slice(role.length).replace(/^\s*[:=]?\s*/u,'');}
 const parsed=extendedDecisionLiteral(field,literal);
 if(parsed===null||JSON.stringify(parsed)!==JSON.stringify(value)&&!(typeof parsed==='string'&&typeof value==='string'&&field.endsWith('Rubles')&&literalAmount(value)===parsed)&&!(field==='percent'&&typeof value==='string'&&literalAmount(value)===parsed))throw new TypeError('TASK_EVIDENCE_MISSING');
}
