/** Calendar savings-account model, separate from a fixed-term deposit.
 * No inferred dates, interest convention, balance, bonus or tariff. */
import {assertClosedSchema} from './closed-schema.ts';
import type {ScenarioResult} from './scenario-calculators.ts';

const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const en=(...values:string[])=>({type:'string',enum:values});
const decimal={type:'string',minLength:1,maxLength:32,pattern:'^(0|[1-9][0-9]*)(\\.[0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const nullable=(s:unknown)=>({anyOf:[s,{type:'null'}]});
const list=(items:unknown,minItems:number,maxItems:number)=>({type:'array',items,minItems,maxItems});
const movement=closed({date,amountRubles:decimal});
const phase=closed({date,annualRatePercent:decimal,limitRubles:nullable(decimal),excessRatePercent:nullable(decimal)});
export const savingsAccountContractSchema=closed({
 kind:en('savings_account_contract'),principalRubles:decimal,openingDate:date,closingDate:date,
 balanceBasis:en('daily','monthly_minimum'),dayBasis:en('act365','actact'),accrualStart:en('opening','following_day'),accrualEnd:en('before_closing','closing'),
 rounding:en('daily','at_credit'),creditPeriod:en('monthly','end'),capitalization:{type:'boolean'},
 rateSchedule:list(phase,1,120),contributions:list(movement,0,600),withdrawals:list(movement,0,600),
});
export type SavingsAccountPhase={date:string;annualRatePercent:string;limitRubles:string|null;excessRatePercent:string|null};
export type SavingsAccountInput={
 kind:'savings_account_contract';principalRubles:string;openingDate:string;closingDate:string;
 balanceBasis:'daily'|'monthly_minimum';dayBasis:'act365'|'actact';accrualStart:'opening'|'following_day';accrualEnd:'before_closing'|'closing';rounding:'daily'|'at_credit';
 creditPeriod:'monthly'|'end';capitalization:boolean;
 rateSchedule:SavingsAccountPhase[];contributions:{date:string;amountRubles:string}[];withdrawals:{date:string;amountRubles:string}[];
};
const fail=():never=>{throw new TypeError('SAVINGS_ACCOUNT_CONDITIONS_INVALID');};
const max=1_000_000_000_000_000n;
const checked=(n:bigint)=>n<0n||n>max?fail():n;
const decimalMinor=(s:string)=>{const [w,f='']=s.split('.');return checked(BigInt(w!)*100n+BigInt(f.padEnd(2,'0')));};
const rate=(s:string)=>{const n=decimalMinor(s);if(n>10000n)fail();return n;};
const ms=86400000;
const day=(s:string)=>{const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)fail();return n/ms;};
const iso=(n:number)=>new Date(n*ms).toISOString().slice(0,10);
const leap=(year:number)=>year%4===0&&(year%100!==0||year%400===0);
const yearDays=(day:number,basis:SavingsAccountInput['dayBasis'])=>basis==='act365'?365:leap(new Date(day*ms).getUTCFullYear())?366:365;
const denom=365n*366n*10000n;
const round=(num:bigint)=>(num+denom/2n)/denom;
const minimum=(a:bigint,b:bigint)=>a<b?a:b;
function prepare(raw:unknown){
 assertClosedSchema(raw,savingsAccountContractSchema);
 const input=structuredClone(raw) as SavingsAccountInput;
 const start=day(input.openingDate),closing=day(input.closingDate),end=closing+(input.accrualEnd==='closing'?1:0);
 if(closing<=start||end-start>3660)fail();
 const accrualStart=start+(input.accrualStart==='following_day'?1:0);
 const principal=decimalMinor(input.principalRubles);
 const schedule=input.rateSchedule.map(p=>{
  const from=day(p.date),bps=rate(p.annualRatePercent),limit=p.limitRubles===null?null:decimalMinor(p.limitRubles);
  if((limit===null)!==(p.excessRatePercent===null)||limit===0n||from<start||from>=end)fail();
  return {from,bps,limit,excess:p.excessRatePercent===null?0n:rate(p.excessRatePercent)};
 });
 if(schedule[0]?.from!==start||schedule.some((p,i)=>i>0&&p.from<=schedule[i-1]!.from))fail();
 const movements=(events:SavingsAccountInput['contributions'])=>{
  const map=new Map<number,bigint>();
  for(const event of events){
   const when=day(event.date),value=decimalMinor(event.amountRubles);
   if(when<start||when>=end||!value||map.has(when))fail();
   map.set(when,value);
  }
  return map;
 };
 return {input,start,end,accrualStart,principal,schedule,add:movements(input.contributions),take:movements(input.withdrawals)};
}
function evaluate(raw:unknown):ScenarioResult{
 const {input,start,end,accrualStart,principal,schedule,add,take}=prepare(raw);
 let balance=principal,contributed=principal,withdrawn=0n,earned=0n,paid=0n,pending=0n;
 let phaseIndex=0,observedMin:bigint|null=null,observedMax:bigint|null=null;
 const rows:ScenarioResult['rows']=[];
 // A calendar month's minimum is determined before crediting that month's
 // interest. Movement amounts are netted at the beginning of each day.
 // Every observed day earns its own rate with the selected balance method.
 for(let cursor=start;cursor<end;){
  const month=iso(cursor).slice(0,7);
  const observed:{when:number;balance:bigint;phase:typeof schedule[number]}[]=[];
  let minBalance:bigint|null=null;
  while(cursor<end&&iso(cursor).slice(0,7)===month){
   const addition=add.get(cursor)??0n,withdrawal=take.get(cursor)??0n;
   contributed=checked(contributed+addition);withdrawn=checked(withdrawn+withdrawal);
   balance=checked(balance+addition-withdrawal);
   observedMin=observedMin===null?balance:minimum(observedMin,balance);
   observedMax=observedMax===null||balance>observedMax?balance:observedMax;
   if(schedule[phaseIndex+1]?.from===cursor)phaseIndex++;
   if(cursor>=accrualStart){
    minBalance=minBalance===null?balance:minimum(minBalance,balance);
    observed.push({when:cursor,balance,phase:schedule[phaseIndex]!});
   }
   cursor++;
  }
  let monthInterest=0n;
  for(const record of observed){
   const p=record.phase,base=input.balanceBasis==='daily'?record.balance:minBalance!;
   const preferred=p.limit===null?base:minimum(base,p.limit);
   const numerator=(preferred*p.bps+(base-preferred)*p.excess)*(denom/(10000n*BigInt(yearDays(record.when,input.dayBasis))));
   monthInterest+=input.rounding==='daily'?round(numerator)*denom:numerator;
  }
  pending+=monthInterest;
  const credit=input.creditPeriod==='monthly'||cursor===end;
  let credited=0n;
  if(credit){
   credited=round(pending);pending=0n;earned=checked(earned+credited);
   if(input.capitalization)balance=checked(balance+credited);
   else paid=checked(paid+credited);
  }
  rows.push({month:rows.length+1,amountMinor:String(credited),closingMinor:String(balance)});
 }
 const metric=(metricId:string,label:string,value:bigint)=>({metricId,label,value:String(value),unit:'money' as const});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Накопительный счёт — календарная модель',metrics:[
  metric('contributed','Внесено',contributed),metric('withdrawn','Снято',withdrawn),metric('interest','Начислено процентов до налога',earned),
  metric('min_balance','Минимальный дневной остаток за период',observedMin!),metric('max_balance','Максимальный дневной остаток за период',observedMax!),
  metric('paid_interest','Проценты выплачены отдельно',paid),metric('ending','Остаток на счёте',balance),
  metric('total_received','Остаток и ранее выплаченные проценты и снятия',checked(balance+paid+withdrawn)),
 ],rows,assumptions:[
  'Начисление '+(input.accrualStart==='opening'?'со дня открытия/первого внесения':'со следующего дня после открытия/первого внесения')+'; день окончания '+(input.accrualEnd==='closing'?'включён':'исключён')+'. Пополнения и снятия учитываются до начисления за день.',
  input.balanceBasis==='daily'?'Проценты на фактический остаток каждого дня.':'Проценты на минимальный остаток наблюдаемых дней каждого календарного месяца; последующее пополнение не повышает минимум задним числом.',
  'Ставка и лимит каждой ступени действуют с указанной даты. Сумма сверх лимита получает отдельно указанную ставку. База '+(input.dayBasis==='act365'?'ACT/365 Fixed':'ACT/ACT')+'.',
  'Округление '+(input.rounding==='daily'?'каждый день':'при выплате')+'; выплата '+(input.creditPeriod==='monthly'?'в конце календарного месяца и при окончании сценария':'в конце сценария')+(input.capitalization?', с зачислением процентов на счёт.':', отдельно от остатка.'),
  'Это условный расчёт по указанному графику; изменение банком ставок, налоги, комиссии и ограничения вне переданных условий не учтены. Частичные месяцы рассчитаны по наблюдаемым дням.',
 ]};
}
export function parseSavingsAccountContract(raw:unknown):SavingsAccountInput{return evaluate(raw).input as SavingsAccountInput;}
export function calculateSavingsAccountContract(raw:unknown):ScenarioResult{return evaluate(raw);}
