import {validSourceDay} from './financial-sources.ts';
import type {BankOfferRequest,PublishedBankTerms} from './financial-sources.ts';
import {parseMoneyRange} from './money-literals.ts';
type Product=BankOfferRequest['product'];
const normalize=(s:string)=>s.replace(',','.');
const valid=(s:string,max=1000)=>{const n=Number(normalize(s));return Number.isFinite(n)&&n>=0&&n<=max;};
/** Strict normalized tariff table shared by HTML extraction and offline
 * reviewed-document diagnostics. This function does not verify provenance. */
export function parsePublishedBankRows(product:Product,header:readonly string[],rows:readonly (readonly string[])[]):PublishedBankTerms[]{
 if(rows.length<1||rows.length>29||header.length<1||header.length>20||new Set(header).size!==header.length)return [];
 const mortgage=product==='secondary_mortgage'||product==='mortgage_refinance'||product==='family_mortgage'||product==='it_mortgage';
 const baseHeadings=['сумма, ₽','срок, мес.','ставка, % годовых',product==='deposit'||product==='savings_account'?'капитализация':'тип платежа','условия','действует с','действует по'];
 const promotionHeadings=['повышенный период, дней','повышенный период, календарных месяцев','повышенный период, месяцев от открытия'] as const;
 const promotion=promotionHeadings.filter(h=>header.includes(h));
 if(product==='savings_account'&&promotion.length!==1)return [];
 const savingsHeadings=['остаток','база дней','округление','выплата','лимит начисления, ₽','ставка сверх лимита, % годовых','повышенная ставка, % годовых',promotion[0]!];
 const headings=product==='savings_account'?[...baseHeadings,...savingsHeadings]:mortgage?[...baseHeadings,'максимальная доля кредита в стоимости залога, %']:baseHeadings;
 const order=headings.map(heading=>header.indexOf(heading));
 if(header.length!==headings.length||order.some(index=>index<0))return [];
 const result:PublishedBankTerms[]=[];
 for(const entries of rows){
  if(entries.length!==header.length)return [];
  const [amount,term,rate,schedule,conditions,validFrom,validThrough]=order.map(i=>entries[i]!);
  const bounds=/^от (.+?) до (.+)$/u.exec(amount!);
  if(!bounds||!/^\d{1,3}$/u.test(term!)||Number(term)<1||Number(term)>600||!/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(rate!)||!valid(rate!,100)||
     !validSourceDay(validFrom!)||!validSourceDay(validThrough!)||validFrom!>validThrough!)return [];
  let range:ReturnType<typeof parseMoneyRange>;
  try{range=parseMoneyRange(bounds[1],bounds[2]);}catch{return [];}
  if(BigInt(range.from)<=0n||BigInt(range.from)>BigInt(range.through))return [];
  const common={fromMinor:range.from,throughMinor:range.through,months:Number(term),annualRatePercent:normalize(rate!),validFrom:validFrom!,validThrough:validThrough!,termsQuote:conditions!};
  if(product==='deposit'){
   if(conditions!=='для всех клиентов; без комиссий, пополнения и частичного снятия'||!['нет','ежемесячная'].includes(schedule!))return [];
   result.push({...common,product,capitalization:schedule==='нет'?'none':'monthly'});
  }else if(product==='savings_account'){
   // An exact contract requires every convention, including treatment of
   // partial months, limit and excess rate. Do not infer introductory
   // eligibility from an advertisement or a general account description.
   const [, , , , , , ,balance,basis,rounding,credit,limit,excess,intro,introDays]=order.map(i=>entries[i]!);
   const convention=/^для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия (включен|исключен), день закрытия (включен|исключен); движения до начисления; неполный месяц пропорционально дням$/u.exec(conditions!);
   if(!convention||
      !['нет','ежемесячная'].includes(schedule!)||!['ежедневный','минимальный за календарный месяц'].includes(balance!)||
      !['act/365','act/act'].includes(basis!)||!['ежедневно','при выплате'].includes(rounding!)||!['ежемесячно','в конце периода'].includes(credit!)||
      (schedule==='ежемесячная'&&credit!=='ежемесячно'))return [];
   const exactRate=(value:string)=>/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(value)&&valid(value,100);
   let limitMinor:string|null=null,excessRatePercent:string|null=null;
   if(limit==='без лимита'){if(excess!=='нет')return [];}
   else{
    if(!/^\d+(?:[.,]\d{1,2})?$/u.test(limit!)||!exactRate(excess!))return [];
    try{limitMinor=parseMoneyRange(limit!,limit!).from;}catch{return [];}
    if(BigInt(limitMinor)<=0n)return [];
    excessRatePercent=normalize(excess!);
   }
   const introductoryUnit=promotion[0]===promotionHeadings[0]?'days':promotion[0]===promotionHeadings[1]?'calendar_months':'months_from_opening';
   if(!/^\d{1,4}$/u.test(introDays!)||Number(introDays)>(introductoryUnit==='days'?3660:120))return [];
   if(Number(introDays)===0?intro!=='нет':!exactRate(intro!)||Number(normalize(intro!))<=Number(normalize(rate!)))return [];
   result.push({...common,product,capitalization:schedule==='нет'?'none':'monthly',
    balanceBasis:balance==='ежедневный'?'daily':'monthly_minimum',dayBasis:basis==='act/365'?'act365':'actact',
    accrualStart:convention[1]==='включен'?'opening':'following_day',accrualEnd:convention[2]==='включен'?'closing':'before_closing',
    rounding:rounding==='ежедневно'?'daily':'at_credit',creditPeriod:credit==='ежемесячно'?'monthly':'end',
    limitMinor,excessRatePercent,introductoryLength:Number(introDays),introductoryUnit,introductoryRatePercent:Number(introDays)?normalize(intro!):null});
  }else{
   if(!['аннуитетный','дифференцированный'].includes(schedule!))return [];
   const payment=schedule==='аннуитетный'?'annuity':'differentiated';
   if(product==='cash_credit'){
    if(conditions!=='фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг')return [];
    result.push({...common,product,payment});
   }else{
    const expected='фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг; при соответствии '+(product==='family_mortgage'||product==='it_mortgage'?'условиям программы':'требованиям банка');
    if(conditions!==expected)return [];
    if(product==='credit_refinance')result.push({...common,product,payment});
    else{
     const ltv=entries[order[7]!]!;
     if(!/^\d{1,3}(?:[.,]\d{1,2})?$/u.test(ltv)||!valid(ltv,100)||Number(normalize(ltv))<=0)return [];
     result.push({...common,product,payment,maxLtvPercent:normalize(ltv)});
    }
   }
  }
 }
 return result;
}
