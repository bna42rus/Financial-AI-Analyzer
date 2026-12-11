/** Registered contract calculations. Decimal source values remain serializable;
 * exact minor-unit arithmetic is delegated to the already tested engines. */
import {assertClosedSchema} from './closed-schema.ts';
import {calculateAdvancedDepositClose,calculateDailyDepositClose} from './next/advanced-deposit-close.ts';
import type {AdvancedDepositCloseInput,DailyDepositCloseInput} from './next/advanced-deposit-close.ts';
import type {ScenarioResult} from './scenario-calculators.ts';
import {foldSource,sourceOccurrences} from './next/source-literals.ts';
import {factDisplay} from './report.ts';
import {requiredFinancialMetric} from './financial-metrics.ts';
import {parseMoneyLiteral} from './money-literals.ts';
import {spokenDurationMonths,spokenMoneyLiteral,spokenPercentLiteral} from './next/spoken-numbers.ts';
import {quotedRateRange} from './loan-rate-literal.ts';

const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(v:readonly string[])=>({type:'string',enum:v});
const amount={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const date={type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'};
const month={type:'integer',minimum:1,maximum:600};
const events=(items:unknown,maxItems=120)=>({type:'array',maxItems,items});
const common={principalRubles:amount,closePolicy:en(['preserve','recalculate']),closeRatePercent:amount,paidInterestRubles:amount,feesRubles:amount,taxRubles:amount};
const optional=['closeRatePercent','closeCapitalization'];
const capMonthly=en(['none','monthly']),capDaily=en(['none','daily','monthly']);
const monthly={kind:en(['deposit_contract_monthly']),...common,months:month,elapsedMonths:month,capitalizationType:capMonthly,closeCapitalization:capMonthly,rateSchedule:events(closed({month,annualRatePercent:amount})),contributionSchedule:events(closed({month,amountRubles:amount}),600)};
const daily={kind:en(['deposit_contract_daily']),...common,openingDate:date,maturityDate:date,closingDate:date,dayBasis:en(['act365','actact']),accrualRounding:en(['daily','at_credit']),capitalizationType:capDaily,closeCapitalization:capDaily,rateSchedule:events(closed({date,annualRatePercent:amount}),600),contributionSchedule:events(closed({date,amountRubles:amount}),600),withdrawalSchedule:events(closed({date,amountRubles:amount}),600)};
export const depositContractSchemas=[closed(monthly,Object.keys(monthly).filter(k=>!optional.includes(k))),closed(daily,Object.keys(daily).filter(k=>!optional.includes(k)))];
type Capital='none'|'daily'|'monthly';
type Common={principalRubles:string;closePolicy:'preserve'|'recalculate';closeRatePercent?:string;paidInterestRubles:string;feesRubles:string;taxRubles:string};
export type DepositContractInput=
 |(Common&{kind:'deposit_contract_monthly';months:number;elapsedMonths:number;capitalizationType:'none'|'monthly';closeCapitalization?:'none'|'monthly';rateSchedule:{month:number;annualRatePercent:string}[];contributionSchedule:{month:number;amountRubles:string}[]})
 |(Common&{kind:'deposit_contract_daily';openingDate:string;maturityDate:string;closingDate:string;dayBasis:'act365'|'actact';accrualRounding:'daily'|'at_credit';capitalizationType:Capital;closeCapitalization?:Capital;rateSchedule:{date:string;annualRatePercent:string}[];contributionSchedule:{date:string;amountRubles:string}[];withdrawalSchedule:{date:string;amountRubles:string}[]});
export const isDepositContractKind=(kind:unknown):kind is DepositContractInput['kind']=>kind==='deposit_contract_daily'||kind==='deposit_contract_monthly';
const fail=():never=>{throw new TypeError('DEPOSIT_CONTRACT_CONDITIONS_INVALID');};
function checkedDate(s:string){
 const t=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s)return fail();return s;
}
function internal(raw:unknown,money:(v:string)=>string){
 assertClosedSchema(raw,{anyOf:depositContractSchemas});
 const input=structuredClone(raw) as DepositContractInput;
 if(input.closePolicy==='preserve'&&(input.closeRatePercent!==undefined||input.closeCapitalization!==undefined)||
 input.closePolicy==='recalculate'&&(input.closeRatePercent===undefined||input.closeCapitalization===undefined))return fail();
 const m=(s:string)=>BigInt(money(s));
 const base={principalMinor:m(input.principalRubles),paidMinor:m(input.paidInterestRubles),feesMinor:m(input.feesRubles),taxMinor:m(input.taxRubles)};
 if(input.kind==='deposit_contract_monthly'){
  const p:AdvancedDepositCloseInput={...base,months:input.months,elapsedMonths:input.elapsedMonths,capitalization:input.capitalizationType==='monthly',
   rates:input.rateSchedule.map(r=>({month:r.month,annualRateBps:m(r.annualRatePercent)})),
   additions:input.contributionSchedule.map(r=>({month:r.month,minor:m(r.amountRubles)})),
   early:input.closePolicy==='preserve'?{kind:'preserve'}:{kind:'recalculate',annualRateBps:m(input.closeRatePercent!),capitalization:input.closeCapitalization==='monthly'}};
  return {input,result:calculateAdvancedDepositClose(p)};
 }
 const p:DailyDepositCloseInput={...base,opening:checkedDate(input.openingDate),maturity:checkedDate(input.maturityDate),closing:checkedDate(input.closingDate),
  basis:input.dayBasis,rounding:input.accrualRounding,capitalization:input.capitalizationType,
  rates:input.rateSchedule.map(r=>({date:checkedDate(r.date),annualRateBps:m(r.annualRatePercent)})),
  additions:input.contributionSchedule.map(r=>({date:checkedDate(r.date),minor:m(r.amountRubles)})),withdrawals:input.withdrawalSchedule.map(r=>({date:checkedDate(r.date),minor:m(r.amountRubles)})),
  early:input.closePolicy==='preserve'?{kind:'preserve'}:{kind:'recalculate',annualRateBps:m(input.closeRatePercent!),capitalization:input.closeCapitalization!}};
 return {input,result:calculateDailyDepositClose(p)};
}
export function parseDepositContract(raw:unknown,money:(v:string)=>string):DepositContractInput{return internal(raw,money).input;}
export function calculateDepositContract(raw:unknown,money:(v:string)=>string):ScenarioResult{
 const {input,result:r}=internal(raw,money),metrics:ScenarioResult['metrics']=[];
 const add=(metricId:string,label:string,value:string,unit:'money'|'count'='money')=>metrics.push({metricId,label,value,unit});
 add('contributed','Внесено к закрытию',r.contributedMinor);
 add('normal_interest','Начислено по обычным условиям к этой дате',r.normalAccruedMinor);
 add('interest','Проценты по условию закрытия',r.earlyAccruedMinor);
 add('interest_reduction','Изменение начисленных процентов (обычные минус досрочные)',r.interestReductionMinor);
 add('previous_interest','Уже выплаченные проценты',r.previousInterestMinor);
 add('fees','Комиссия',r.feesMinor);add('tax','Налог',r.taxMinor);
 add('ending','К выплате при закрытии',r.payoutMinor);
 add('total_received','Всего получено с учётом прошлых выплат и снятий',r.totalNetMinor);
 add('planned_contributed','Плановое внесение',r.plannedContributedMinor);
 add('planned_maturity','Плановый остаток с процентами до налога и комиссий',r.plannedMaturityMinor);
 if('days'in r){add('withdrawn','Частично снято',r.withdrawnMinor);add('days','Дней начисления',String(r.days),'count');add('planned_withdrawn','Плановые снятия',r.plannedWithdrawnMinor);}
 const assumptions=['Расчётная модель по заданным условиям, не банковский расчёт. Прошлые выплаты, частичные снятия, заданный налог и комиссии учтены отдельно; реальные операции и обязательства не изменяются.',
  input.kind==='deposit_contract_monthly'?'Равные месяцы; ставка действует с начала месяца, пополнение — после начисления, закрытие — после пополнения; округление до копейки за месяц.':
  'День открытия включён, день закрытия исключён; движение действует до начисления. База '+(input.dayBasis==='act365'?'ACT/365 Fixed':'ACT/ACT')+', ежемесячная капитализация в последний календарный день. Округление '+(input.accrualRounding==='daily'?'за день':'при капитализации и выплате')+'.',
  'Будущие пополнения не являются потерянными процентами. Никакие другие условия договора не предполагаются.'];
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Досрочное закрытие вклада',metrics,rows:'earlyRows'in r?r.earlyRows.map(x=>({month:x.month,amountMinor:x.interestMinor,closingMinor:x.closingMinor})):[],assumptions};
}
export const depositContractLabels:Readonly<Record<string,string>>={principalRubles:'начальная сумма вклада',months:'полный срок вклада, месяцев',elapsedMonths:'сколько месяцев прошло до закрытия',openingDate:'дата открытия',maturityDate:'плановая дата окончания',closingDate:'дата досрочного закрытия',dayBasis:'база дней ACT/365 Fixed или ACT/ACT',accrualRounding:'округление за день или при капитализации и выплате',capitalizationType:'исходная капитализация',closePolicy:'правило досрочного закрытия',closeRatePercent:'годовая ставка при пересчёте',closeCapitalization:'капитализация при досрочном пересчёте',paidInterestRubles:'уже выплаченные проценты',feesRubles:'комиссии',taxRubles:'налог',rateSchedule:'график годовых ставок',contributionSchedule:'график пополнений или их отсутствие',withdrawalSchedule:'график снятий или их отсутствие'};
export function contractMissing(input:Record<string,unknown>){return input.closePolicy==='recalculate'?optional.filter(k=>input[k]===undefined):[];}
const no=/^(?:(?:пополнений|снятий|выплат|комиссий|налога|процентов|капитализации) )?(?:нет|не было|не будет|не предусмотрено|не предусмотрены|отсутствуют|отсутствует|без (?:пополнений|снятий|выплат|комиссий|налога|капитализации))$/u;
const norm=(s:string)=>foldSource(s).replace(/[.!?]+$/u,'').trim();
const sameMoney=(a:string,b:string)=>{try{return parseMoneyLiteral(a)===parseMoneyLiteral(b);}catch{return false;}};
function quotedMoney(q:string,value:string){
 const text=norm(q);if(sameMoney(value,'0')&&no.test(text))return true;
 if(sameMoney(text,value))return true;
 const words=spokenMoneyLiteral(text,true);if(words&&sameMoney(words,value))return true;
 // Require an explicit monetary unit or an exact standalone scalar. Date and
 // percent numerals inside a schedule are never evidence of cash amounts.
 const candidates=text.match(/(?<![\d.,-])(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d{1,2})?\s*(?:(?:тыс(?:яч[а-я]*)?|млн|миллион[а-я]*)\.?\s*)?(?:руб(?:ль|ля|лей)?\.?|₽|р\.)(?!\p{L})/gu)??[];
 return candidates.some(s=>sameMoney(s,value));
}
function quotedRate(q:string,value:string){
 const text=norm(q),literal=spokenPercentLiteral(text);
 if(quotedRateRange(text)||/(?:в месяц|ежемесячн|месячн\p{L}* ставк)/u.test(text))return false;
 const tokens=[...(text.match(/(?<![\d.,-])\d+(?:[.,]\d{1,2})?\s*(?:%|процент(?:а|ов)?)(?!\p{L})/gu)??[]),...(literal?[literal]:[])];
 return tokens.some(s=>sameMoney(s.replace(/\s*(?:%|процент(?:а|ов)?)$/u,''),value));
}
function quotedMonths(q:string,value:number){
 const t=norm(q);if(/^\d{1,3}$/u.test(t))return Number(t)===value;
 if(spokenDurationMonths(t)===value)return true;
 return [...t.matchAll(/(?<!\d)(\d{1,3})\s*(месяц(?:а|ев)?|мес\.?|год(?:а)?|лет)(?!\p{L})/gu)].some(m=>Number(m[1])*(m[2]!.startsWith('мес')?1:12)===value);
}
const monthNames=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
function quotedDate(q:string,value:string){
 const t=norm(q),parts=value.split('-'),[y,m,d]=parts;
 if(sourceOccurrences(value,t).length||sourceOccurrences(d+'.'+m+'.'+y,t).length)return true;
 const name=monthNames[Number(m)-1];return !!name&&(sourceOccurrences(Number(d)+' '+name+' '+y,t).length>0||sourceOccurrences(d+' '+name+' '+y,t).length>0);
}
function enumEvidence(field:string,value:unknown,q:string){
 const s=norm(q);
 if(field==='dayBasis')return value==='act365'?/act\s*\/\s*365(?: fixed)?/u.test(s):/act\s*\/\s*act/u.test(s);
 if(field==='accrualRounding')return value==='daily'?/^(?:округление )?(?:каждый день|ежедневно|за день)$/u.test(s):/при (?:капитализации|начислении на счет) и выплате/u.test(s);
 if(field==='closePolicy')return value==='preserve'?/сохран\p{L}* (?:все |ранее )?начислен\p{L}* процент|без пересчета/u.test(s):/пересчет|пересчита|пересчитыва/u.test(s);
 if(value==='none')return /^(?:(?:капитализация(?: при закрытии)? )?нет|без капитализации|не капитализиру\p{L}*)$/u.test(s);
 if(/без |не |нет/u.test(s))return false;
 return value==='daily'?/ежедневн|каждый день/u.test(s):/ежемесячн|каждый месяц/u.test(s);
}
/** Literal proof complements semantic review. Each event needs a matching
 * date/month AND value in the same source fragment. No unknown unit or
 * implicit zero becomes an executable schedule. */
export function verifyDepositContractEdit(kind:DepositContractInput['kind'],field:string,value:unknown,quote:string){
 const bad=():never=>{throw new TypeError('TASK_EVIDENCE_MISSING');};
 if(['principalRubles','paidInterestRubles','feesRubles','taxRubles'].includes(field))return typeof value==='string'&&quotedMoney(quote,value)?undefined:bad();
 if(field==='closeRatePercent')return typeof value==='string'&&quotedRate(quote,value)?undefined:bad();
 if(field==='months'||field==='elapsedMonths')return typeof value==='number'&&quotedMonths(quote,value)?undefined:bad();
 if(['openingDate','maturityDate','closingDate'].includes(field))return typeof value==='string'&&quotedDate(quote,value)?undefined:bad();
 if(['dayBasis','accrualRounding','closePolicy','capitalizationType','closeCapitalization'].includes(field))return enumEvidence(field,value,quote)?undefined:bad();
 if(!Array.isArray(value)||!['rateSchedule','contributionSchedule','withdrawalSchedule'].includes(field))return bad();
 if(!value.length)return field!=='rateSchedule'&&no.test(norm(quote))?undefined:bad();
 const fragments=quote.split(/\s*(?:\/(?!\s*(?:365|act))|;|\n|,\s+(?=\d))\s*/u).map(norm);
 const seen=new Set<number>();
 for(const e of value){
  const found=fragments.findIndex((s,i)=>!seen.has(i)&&(kind==='deposit_contract_daily'?quotedDate(s,e.date):quotedMonths(s,e.month)||new RegExp('^'+String(e.month)+'\\s*:','u').test(s))&&
   (field==='rateSchedule'?quotedRate(s,e.annualRatePercent):quotedMoney(s,e.amountRubles)));
  if(found<0)return bad();seen.add(found);
 }
 // Omitted source events are not evidence of a complete schedule.
 if(seen.size!==fragments.length)return bad();
}

export function depositContractResultText(result:ScenarioResult):string{
 const input=result.input;
 if(input.kind!=='deposit_contract_daily'&&input.kind!=='deposit_contract_monthly')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 const get=(key:string,unit:'money'|'count'='money')=>factDisplay(requiredFinancialMetric(result,key,unit),unit);
 const daily=input.kind==='deposit_contract_daily';
 const capital={none:'нет',daily:'ежедневно',monthly:'ежемесячно'};
 const common='Внесено к закрытию: '+get('contributed')+'. '+(daily?'Частично снято: '+get('withdrawn')+'. ':'')+'Начислено по обычным условиям к этой дате: '+get('normal_interest')+'. Проценты по условию закрытия: '+get('interest')+'. Изменение начисленных процентов (обычные минус досрочные): '+get('interest_reduction')+'.';
 const paid='Уже выплаченные проценты: '+get('previous_interest')+'. Комиссия: '+get('fees')+'. Налог: '+get('tax')+'. К выплате при закрытии: '+get('ending')+'. Всего получено с учётом прошлых выплат'+(daily?' и снятий':'')+': '+get('total_received')+'.';
 const plan=daily?'Плановое окончание '+input.maturityDate+': внесено '+get('planned_contributed')+', снято '+get('planned_withdrawn')+', остаток с процентами до налога и комиссий '+get('planned_maturity')+'.':'Плановое окончание: внесено '+get('planned_contributed')+', итог до налога и комиссий '+get('planned_maturity')+'. Будущие пополнения не являются потерянными процентами.';
 const terms=daily?'Начисление с '+input.openingDate+' включительно до '+input.closingDate+' не включительно: '+get('days','count')+' дн. База '+(input.dayBasis==='act365'?'ACT/365 Fixed':'ACT/ACT')+', капитализация '+capital[input.capitalizationType]+', округление '+(input.accrualRounding==='daily'?'ежедневно':'при капитализации и выплате')+'.':
 'Ставки исходного графика: '+input.rateSchedule.slice().sort((a,b)=>a.month-b.month).map(r=>r.month+'-й месяц: '+r.annualRatePercent.replace('.',',')+'%').join('; ')+'.';
 return ['Досрочное закрытие вклада — '+(daily?'расчёт по заданной дневной модели':'месячная модель по заданным условиям')+', не банковский расчёт.',terms,common,paid,plan,...result.assumptions].join('\n\n');
}
