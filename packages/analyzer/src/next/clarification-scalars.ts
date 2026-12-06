/** Shared scalar role resolver. Complete utterances only; a bare value must
 * have exactly one compatible missing role. Never infer a missing unit. */
import {parseMoneyLiteral} from '../money-literals.ts';
import {localLoanRate} from '../loan-rate-literal.ts';
import {foldSource} from './source-literals.ts';
import {spokenDurationMonths,spokenMoneyLiteral,spokenPercentLiteral} from './spoken-numbers.ts';
export type ScalarEdit={field:string;op:'set';value:string|number|boolean;quote:string};
const aliases:Record<string,string[]>={
 principalRubles:['сумма кредита','сумма вклада','основной долг','начальная сумма','сумма'],
 targetRubles:['целевая сумма','сумма цели','цель'],initialRubles:['уже накоплено','накоплено','начальный капитал','начальная сумма'],
 priceRubles:['стоимость покупки','цена покупки','цена'],downPaymentRubles:['первоначальный взнос'],
 monthlyIncomeRubles:['ежемесячные доходы','ежемесячный доход','доход в месяц','зарплата','зп'],
 monthlyExpensesRubles:['ежемесячные расходы','расходы в месяц','расходы на жизнь'],
 monthlyAdditionRubles:['ежемесячное пополнение','пополнение в месяц','ежемесячный взнос','пополнение'],
 monthlyPaymentRubles:['ежемесячный платеж','платеж в месяц'],monthlyBudgetRubles:['бюджет на месяц'],
 availableRubles:['доступная сумма','доступно'],reserveRubles:['сохраняемый резерв','резерв'],
 annualRatePercent:['годовая ставка','процентная ставка','ставка','под'],months:['срок кредита','срок вклада','срок','на'],
 reserveMonths:['срок резерва','запас'],capitalization:['капитализация'],
 payment:['тип платежа','схема платежей','схема'],currentRatePercent:['текущая ставка'],newRatePercent:['новая ставка'],
 currentMonths:['оставшийся срок'],newMonths:['новый срок'],baseRubles:['исходная сумма','сумма'],percent:['процент'],
};
export function scalarValue(field:string,literal:string,explicit:boolean):ScalarEdit['value']|null{
 if(field.endsWith('Rubles')){
  const spoken=spokenMoneyLiteral(literal,explicit);
  if(spoken!==null)literal=spoken;
  if(!explicit&&!/^\d[\d ,.]*\s*(?:[кk]|тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*|руб(?:лей|ля|ль)?\.?|р\.?|₽)$/u.test(literal))return null;
  try{const n=BigInt(parseMoneyLiteral(literal.replace(/(?<=\d)\s*[кk]$/u,' тыс')));return n<0n||n>1000000000000000n?null:(n/100n).toString()+(n%100n?'.'+(n%100n).toString().padStart(2,'0'):'');}catch{return null;}
 }
 if(field==='percent'||field.endsWith('Percent')){
  // The field's declared schema still validates signed/unsigned values.
  const sign=/^(?:минус |[-−])/u.exec(literal),unsigned=literal.slice(sign?.[0].length??0),rate=localLoanRate(unsigned)??localLoanRate(spokenPercentLiteral(unsigned)??'');
  if(sign&&!['netReturnPercent','inflationPercent','changePercent'].includes(field))return null;
  return rate===null?null:sign?'-'+rate:rate;
 }
 if(field==='months'||field.endsWith('Months')){
  const term=explicit?literal.replace(/^на\s+/u,''):literal;
  const m=/^(\d{1,3})\s*(месяц(?:а|ев)?|мес\.?|год(?:а)?|лет)$/u.exec(term);
  const n=m?Number(m[1])*(m[2]!.startsWith('мес')?1:12):spokenDurationMonths(term);
  return n!==null&&n>=1&&n<=600?n:null;
 }
 if(field==='capitalization'){
  if(/^(?:с (?:ежемесячной )?капитализацией)$/u.test(literal)||explicit&&/^(?:да|ежемесячная|ежемесячно)$/u.test(literal))return true;
  if(literal==='без капитализации'||explicit&&literal==='нет')return false;
 }
 if(field==='payment'){
  if(/^(?:аннуитетный|аннуитетная)(?: платеж)?$/u.test(literal))return 'annuity';
  if(/^(?:дифференцированный|дифференцированная)(?: платеж)?$/u.test(literal))return 'differentiated';
 }
 return null;
}
export function scalarClarificationEdits(question:string,fields:readonly string[],missing:readonly string[]):ScalarEdit[]|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();
 if(!q||q.length>1000)return null;
 const correction=/^(?:исправь(?:те)?|измени(?:те)?|поменяй(?:те)?|замени(?:те)?|поправка|на самом деле)[:, ]+/u;
 const globalCorrection=correction.exec(q);
 let body=globalCorrection?q.slice(globalCorrection[0].length):q;
 // Explicit preservation is a suffix, not an instruction to infer changes.
 body=body.replace(/(?:[,;]\s*|\s+)(?:остальные условия (?:те же|оставь|сохрани)|остальное (?:оставь|не меняй))$/u,'');
 const clauses=body.split(/\s*(?:;|,\s+|\s+(?:и|а)\s+)\s*/u);
 if(!clauses.length||clauses.length>8||clauses.some(c=>!c))return null;
 const edits:ScalarEdit[]=[];
 for(const raw of clauses){
  let clause=raw.replace(/^(?:а|и)\s+/u,'').trim();
  const localCorrection=correction.exec(clause);
  if(localCorrection)clause=clause.slice(localCorrection[0].length);
  const labels=fields.flatMap(field=>(aliases[field]??[]).map(label=>({field,label}))).filter(({label})=>clause.startsWith(label+' ')||clause.startsWith(label+':')||clause.startsWith(label+'=')).sort((a,b)=>b.label.length-a.label.length);
  const names=labels.filter(l=>l.label.length===labels[0]?.label.length);
  let candidates:{field:string;value:ScalarEdit['value']}[];
  if(names.length)candidates=names.flatMap(({field,label})=>{
   let literal=clause.slice(label.length).replace(/^\s*[:=]?\s*/u,'');
   const inlineCorrection=correction.exec(literal);
   if(inlineCorrection)literal=literal.slice(inlineCorrection[0].length);
   if(!missing.includes(field)&&!globalCorrection&&!localCorrection&&!inlineCorrection)return [];
   literal=literal.replace(/^(?:будет|составит|составляет|равен|равна)\s+/u,'').replace(/^на\s+/u,'');
   const value=scalarValue(field,literal,true);
   return value===null?[]:[{field,value}];
  });
  else candidates=missing.flatMap(field=>{
   const value=scalarValue(field,clause,false);
   return value===null?[]:[{field,value}];
  });
  if(candidates.length!==1||edits.some(e=>e.field===candidates[0]!.field))return null;
  edits.push({...candidates[0]!,op:'set',quote:question.trim()});
 }
 return edits;
}
