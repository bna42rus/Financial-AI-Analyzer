import {financialMetric,requiredFinancialMetric as metric} from '../financial-metrics.ts';
/** Related scenario requests are bounded, read-free and independently
 * grounded in the saved objective. No current market rates are inferred. */
import {calculateFinancial,calculatorRublesMinor,parseCalculatorInput,parseRelatedCalculatorInput} from '../calculators.ts';
import type {LoanInput,CalculatorResult} from '../calculators.ts';
import type {GeneralCalculatorInput} from './calculation.ts';
import {disposableIncome} from './goal-context.ts';
import type {GoalDraft} from './goal-context.ts';
import {foldSource} from './source-literals.ts';
import {mortgageProgramChoice,mortgageProgramLabels} from './mortgage-program.ts';
import type {MortgageProgram} from './mortgage-program.ts';
import {goalMarketEvidenceText,expireGoalMarketEvidence} from './goal-market.ts';
import type {GoalMarketEvidence,MarketRateSelection} from './goal-market.ts';
import {scalarValue} from './clarification-scalars.ts';
import {depositRateClause} from './deposit-rate-language.ts';
import type {CouponPayment,PriceShock,InvestmentCashflow} from '../investment-cashflow.ts';
import {familyProfileClause,familyRuleMissing,isMilitary,isSubsidizedSplit,combinedLoanInputs,loanScheduleTotals,nisEvidenceText} from './goal-mortgage.ts';
import type {FamilyProfile,NISEvidence} from './goal-mortgage.ts';
export type RelatedKind='savings'|'mortgage'|'rate_stress'|'investment'|'income_stress';
export type RelatedStage={kind:RelatedKind;mortgageProgram?:MortgageProgram;ratePercent?:string;rateSource?:GoalMarketEvidence;refreshRateSelection?:Exclude<MarketRateSelection,'nis'>;familyProfile?:FamilyProfile;familyRuleRequested?:true;familyCapRubles?:string;combinedSubsidizedRubles?:string;combinedMarketRatePercent?:string;nisMonthlyRubles?:string;nisSource?:NISEvidence;nisRefreshRequired?:true;postSubsidyRatePercent?:string;months?:number;downPaymentRubles?:string;housingCostsRubles?:string;alternateRatePercent?:string;depositRateChanges?:{month:number;annualRatePercent:string}[];firstRateThrough?:number;gainPercent?:string;lossPercent?:string;investmentMode?:'terminal'|'annual';investmentAnnualFeePercent?:string;investmentFeesRubles?:string;investmentTaxRatePercent?:string;depositTaxRatePercent?:string;depositFeesRubles?:string;inflationPercent?:string;couponPayments?:CouponPayment[];couponSchedule?:{everyMonths:number;firstMonth:number;amountRubles:string}|null;couponTreatment?:'cash'|'reinvest';investmentReturnBasis?:'price';priceShocks?:PriceShock[];incomeDropPercent?:string;reserveRubles?:string;derivedMonths?:true;monthsFromGoal?:true;monthlyContributionRubles?:string|null;downPaymentFromGoal?:true;completed?:true};
export type GoalRelated={kind:RelatedKind;draft:GoalDraft};
type Plan={missing:string[];message:string}|{kind:'calculation_comparison';inputs:GeneralCalculatorInput[];scenarios:string[]}|{kind:'loan';inputs:LoanInput[];input:Partial<Omit<LoanInput,'kind'|'payment'>>};
const m=(s:string)=>BigInt(calculatorRublesMinor(s));
const rub=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
const fmt=(n:bigint)=>{const a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+(a%100n?','+(a%100n).toString().padStart(2,'0'):'')+' ₽';};
const saveRequest=/^(?:(?:а )?теперь )?(?:сравни|сравните|покажи|покажите) (?:способы накопления|варианты накопления|вклад с обычным накоплением|накопления и вклад|вклад с капитализацией и без нее|вклады с капитализацией и без нее)$/u;
const rateStressRequest=/^(?:(?:а )?теперь )?(?:сравни|сравните|проверь|проверьте) (?:ставки вклада|варианты ставки вклада|сценарии ставок вклада|снижение ставки вклада|изменение ставки вклада|график ставок вклада)$/u;
const investmentRequest=/^(?:(?:а )?теперь )?(?:сравни|сравните) (?:вклад и инвестиции|инвестиции и вклад|вклад с инвестициями|накопления и инвестиции)$/u;
const incomeStressRequest=/^(?:(?:а )?теперь )?(?:проверь|проверьте|рассчитай|рассчитайте|посчитай|посчитайте|покажи|покажите) (?:снижение дохода|снижение зарплаты|риск снижения дохода|сценарий снижения дохода|устойчивость бюджета при снижении дохода)$/u;
const mortgageRequest=/^(?:(?:а )?теперь )?(?:рассчитай|рассчитайте|посчитай|посчитайте|покажи|покажите) (?:ипотеку|будущую ипотеку|платеж по ипотеке|бюджет после ипотеки|бюджет после покупки|бюджет при ипотеке|сколько можно откладывать при ипотеке)$/u;
const compareFollowup=/^(?:что выгоднее|какой вариант выгоднее|какой вариант дешевле|сравни еще раз)$/u;
const cancel=/^(?:вернись к накоплениям|продолжим накопление|отмена сравнения|пока не считай ипотеку|отмени ипотечный сценарий)$/u;
function source(question:string){return foldSource(question).replace(/[.!?]+$/u,'').trim();}
const requests:readonly [RelatedKind,RegExp][]=[
 ['savings',saveRequest],['rate_stress',rateStressRequest],['investment',investmentRequest],
 ['income_stress',incomeStressRequest],['mortgage',mortgageRequest],
];
function scenarioEntry(q:string):RelatedKind|null{
 return requests.find(([,pattern])=>pattern.test(q))?.[0]??(mortgageProgramChoice(q)?'mortgage':null);
}
function archiveRelated(draft:GoalDraft){
 const stage=draft.related;
 if(!stage)return;
 // Completed and unfinished conditions are distinct. Never overwrite the
 // last completed alternative with a draft that has not been executed.
 if(stage.completed){draft.relatedScenarios={...draft.relatedScenarios,[stage.kind]:structuredClone(stage)};delete draft.relatedDrafts?.[stage.kind];}
 else draft.relatedDrafts={...draft.relatedDrafts,[stage.kind]:structuredClone(stage)};
}
function enterRelated(draft:GoalDraft,kind:RelatedKind){
 if(draft.related?.kind===kind)return;
 archiveRelated(draft);
 const saved=draft.relatedDrafts?.[kind]??draft.relatedScenarios?.[kind];
 if(saved){draft.related=structuredClone(saved);return;}
 if(kind==='income_stress'){draft.related={kind};return;}
 if(kind==='mortgage'){
  const quote=draft.evidence.targetRubles??'';
  const down=/(?<!\p{L})первоначальный взнос(?!\p{L})/u.test(foldSource(quote))?draft.values.targetRubles:undefined;
  draft.related={kind,ratePercent:draft.mortgageTerms?.annualRatePercent,months:draft.mortgageTerms?.months,downPaymentRubles:down,...(down!==undefined?{downPaymentFromGoal:true as const}:{})};
  return;
 }
 const savedSavings=draft.relatedScenarios?.savings;
 draft.related={kind,ratePercent:savedSavings?.ratePercent??draft.values.annualRatePercent,...(savedSavings?.rateSource?{rateSource:structuredClone(savedSavings.rateSource)}:{}),months:draft.values.months,monthsFromGoal:true};
}
function chooseMortgageProgram(draft:GoalDraft,program:MortgageProgram){
 enterRelated(draft,'mortgage');
 const stage=draft.related!;
 if(stage.mortgageProgram===program)return;
 delete stage.ratePercent;delete stage.rateSource;delete stage.refreshRateSelection;delete stage.nisRefreshRequired;delete stage.postSubsidyRatePercent;delete stage.familyProfile;delete stage.familyRuleRequested;delete stage.familyCapRubles;delete stage.combinedSubsidizedRubles;delete stage.combinedMarketRatePercent;delete stage.nisMonthlyRubles;delete stage.nisSource;delete stage.completed;stage.mortgageProgram=program;
}
function inlineScenario(q:string,draft:GoalDraft){
 const boundary=/;\s*|,\s+/u.exec(q);
 if(!boundary)return null;
 const command=q.slice(0,boundary.index).trim(),remainder=q.slice(boundary.index+boundary[0].length).trim(),kind=scenarioEntry(command);
 if(!kind||!remainder)return null;
 const trial=structuredClone(draft),program=mortgageProgramChoice(command);
 if(program)chooseMortgageProgram(trial,program);else enterRelated(trial,kind);
 return relatedEdits(remainder,trial.related!)?{kind,command,remainder}:null;
}
export function relatedRequest(question:string,draft:GoalDraft):RelatedKind|'cancel'|null{
 const q=source(question);
 if(cancel.test(q)&&draft.related)return 'cancel';
 const entry=scenarioEntry(q);if(entry)return entry;
 const inline=inlineScenario(q,draft);if(inline)return inline.kind;
 if(!draft.related)return null;
 if(draft.related.completed&&compareFollowup.test(q))return draft.related.kind;
 return relatedEdits(q,draft.related)?draft.related.kind:null;
}
function relatedEdits(q:string,stage:RelatedStage):Partial<RelatedStage>|null{
 const clauses=q.split(/\s*(?:;|,\s+)\s*/u),edits:Partial<RelatedStage>={};
 if(clauses.length>8)return null;
 for(const rawClause of clauses){
  const clause=stage.kind==='rate_stress'?rawClause.replace(/^(?:а затем|а потом|затем|потом|а)\s+/u,''):rawClause;
  if(['savings','rate_stress','investment'].includes(stage.kind)){
   const contribution=/^(?:ежемесячный взнос|взнос в месяц|взнос на накопления|ежемесячные накопления|пополнение в месяц)\s*[:=]?\s*(.+?)(?: в месяц)?$/u.exec(clause);
   if(contribution){
    const value=scalarValue('principalRubles',contribution[1]!,true);
    if(typeof value!=='string'||Object.hasOwn(edits,'monthlyContributionRubles'))return null;
    edits.monthlyContributionRubles=value;continue;
   }
   if(/^(?:используй|используйте|направь|направьте) (?:весь свободный остаток|весь доступный бюджет|все свободные деньги) (?:на накопления|на взнос)$/u.test(clause)){
    if(Object.hasOwn(edits,'monthlyContributionRubles'))return null;
    edits.monthlyContributionRubles=null;continue;
   }
  }
  if(stage.kind==='income_stress'){
   const drop=/^(?:(?:снижение|падение) (?:дохода|зарплаты)\s*[:=]?\s*(?:на )?)?(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
   if(drop){
    if(edits.incomeDropPercent!==undefined||drop[1]===clause&&stage.incomeDropPercent!==undefined)return null;
    const value=scalarValue('annualRatePercent',drop[1]!,true);if(typeof value!=='string'||m(value)>10000n)return null;edits.incomeDropPercent=value;continue;
   }
   const term=/^(?:(?:срок|период снижения дохода|период)\s*[:=]?\s*(?:на )?)?(\d{1,3}\s*(?:лет|год(?:а)?|месяц(?:а|ев)?|мес\.?))$/u.exec(clause);
   if(term){
    if(edits.months!==undefined||term[1]===clause&&stage.months!==undefined)return null;
    const value=scalarValue('months',term[1]!,true);if(typeof value!=='number')return null;edits.months=value;continue;
   }
   const reserve=/^(?:отдельный резерв|финансовый резерв|резерв)\s*[:=]?\s*(.+)$/u.exec(clause);
   if(reserve){const value=scalarValue('principalRubles',reserve[1]!,true);if(typeof value!=='string'||edits.reserveRubles!==undefined)return null;edits.reserveRubles=value;continue;}
   if(clause==='без отдельного резерва'||clause==='резерва нет'){
    if(edits.reserveRubles!==undefined)return null;edits.reserveRubles='0';continue;
   }
   return null;
  }
  if(stage.kind==='rate_stress'){
   const event=depositRateClause(clause,!!(edits.firstRateThrough||stage.firstRateThrough||edits.depositRateChanges?.length||stage.depositRateChanges?.length));
   if(event){
    if(edits.alternateRatePercent!==undefined)return null;
    if(event.kind==='initial'){
     if(edits.ratePercent!==undefined||edits.firstRateThrough!==undefined)return null;
     edits.ratePercent=event.annualRatePercent;edits.firstRateThrough=event.through;continue;
    }
    if(edits.depositRateChanges?.some(e=>e.month===event.month))return null;
    (edits.depositRateChanges??=[]).push({month:event.month,annualRatePercent:event.annualRatePercent});continue;
   }
   if(clause==='без изменения ставки'){if(edits.depositRateChanges||edits.alternateRatePercent!==undefined||edits.firstRateThrough!==undefined)return null;edits.depositRateChanges=[];continue;}
   const alt=/^(?:альтернативная ставка|другая ставка|пониженная ставка)\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
   if(alt){const val=scalarValue('annualRatePercent',alt[1]!,true);if(typeof val!=='string'||edits.alternateRatePercent!==undefined||edits.depositRateChanges!==undefined||edits.firstRateThrough!==undefined)return null;edits.alternateRatePercent=val;continue;}
  }
  if(stage.kind==='investment'){
   const tax=/^налог на положительный (?:финансовый )?результат (портфеля|инвестиций|вклада)\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(clause);
   const inflation=/^(?:условная )?годовая инфляция\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(clause);
   if(tax||inflation){
    const field=tax?(tax[1]==='вклада'?'depositTaxRatePercent':'investmentTaxRatePercent'):'inflationPercent',raw=tax?.[2]??inflation![1]!;
    const val=scalarValue('annualRatePercent',raw+'%',true);if(typeof val!=='string'||m(val)>10000n||edits[field]!==undefined)return null;edits[field]=val;continue;
   }
   const depositFee=/^(?:комиссия|издержки) (?:по )?вклад[ау]\s*[:=]?\s*(.+)$/u.exec(clause);
   if(depositFee){const val=scalarValue('principalRubles',depositFee[1]!,true);if(typeof val!=='string'||edits.depositFeesRubles!==undefined)return null;edits.depositFeesRubles=val;continue;}
   const periodic=/^купон(?:ная выплата)? каждые (\d{1,3}) месяц(?:а|ев)?(?: с (\d{1,3})(?:-го)? месяца)?\s*(?:по )?[:=]?\s*(.+)$/u.exec(clause);
   if(periodic){
    const everyMonths=Number(periodic[1]),firstMonth=periodic[2]===undefined?everyMonths:Number(periodic[2]),amountRubles=scalarValue('principalRubles',periodic[3]!,true);
    if(everyMonths<1||everyMonths>600||firstMonth<1||firstMonth>600||typeof amountRubles!=='string'||m(amountRubles)===0n||Object.hasOwn(edits,'couponSchedule')||edits.couponPayments?.length===0)return null;
    edits.couponSchedule={everyMonths,firstMonth,amountRubles};continue;
   }
   if(clause==='без периодических купонов'){
    if(Object.hasOwn(edits,'couponSchedule'))return null;edits.couponSchedule=null;continue;
   }
   const coupon=/^купон(?:ная выплата)? в (\d{1,3})(?:-м)? месяц[е]?\s*[:=]?\s*(.+)$/u.exec(clause);
   if(coupon){
    const month=Number(coupon[1]),amountRubles=scalarValue('principalRubles',coupon[2]!,true);
    if(month<1||month>600||typeof amountRubles!=='string'||m(amountRubles)===0n||edits.couponPayments?.length===0||edits.couponPayments?.some(e=>e.month===month))return null;
    (edits.couponPayments??=[]).push({month,amountRubles});continue;
   }
   if(clause==='без купонных выплат'||clause==='без купонов'){
    if(edits.couponPayments!==undefined||Object.hasOwn(edits,'couponSchedule'))return null;edits.couponPayments=[];edits.couponSchedule=null;continue;
   }
   if(/^(?:реинвестируй купоны|купоны реинвестируются|купоны с реинвестированием|купоны выплачиваются отдельно|купоны без реинвестирования|не реинвестируй купоны)$/u.test(clause)){
    if(edits.couponTreatment!==undefined)return null;
    edits.couponTreatment=/^(?:реинвестируй|купоны реинвестируются|купоны с реинвестированием)/u.test(clause)?'reinvest':'cash';continue;
   }
   if(/^(?:годовая доходность портфеля без купонов|годовая доходность инвестиций без купонов|ставки портфеля только по изменению цены)$/u.test(clause)){
    if(edits.investmentReturnBasis!==undefined)return null;edits.investmentReturnBasis='price';continue;
   }
   const price=/^изменение цены(?: портфеля)? в (\d{1,3})(?:-м)? месяц[е]?\s*[:=]?\s*([+-]?\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(clause);
   if(price){
    const month=Number(price[1]),raw=price[2]!,val=scalarValue('annualRatePercent',raw.replace(/^[+-]/u,'')+'%',true);
    if(month<1||month>600||typeof val!=='string'||m(val)>10000n||edits.priceShocks?.length===0||edits.priceShocks?.some(e=>e.month===month))return null;
    (edits.priceShocks??=[]).push({month,changePercent:raw.startsWith('-')&&m(val)!==0n?'-'+val:val});continue;
   }
   if(clause==='без изменений цены по месяцам'){if(edits.priceShocks!==undefined)return null;edits.priceShocks=[];continue;}
   const annual=/^(?:годовая доходность (?:портфеля|инвестиций) (?:в )?(оптимистичном|негативном|позитивном|пессимистичном) сценарии|(?:оптимистичная|позитивная) годовая доходность (портфеля|инвестиций)|(?:пессимистичная|негативная) годовая доходность (портфеля|инвестиций))\s*[:=]?\s*([+-]?\d+(?:[.,]\d{1,2})?)\s*%$/u.exec(clause);
   if(annual){
    const positive=!!annual[2]||annual[1]==='оптимистичном'||annual[1]==='позитивном',field=positive?'gainPercent':'lossPercent',raw=annual[4]!;
    if(positive&&raw.startsWith('-')||!positive&&!raw.startsWith('-')&&Number(raw.replace(',','.'))!==0||edits[field]!==undefined||edits.investmentMode==='terminal')return null;
    const value=scalarValue('annualRatePercent',raw.replace(/^[+-]/u,'')+'%',true);if(typeof value!=='string'||m(value)>10000n)return null;
    edits[field]=value;edits.investmentMode='annual';continue;
   }
   const management=/^(?:годовая комиссия за управление|годовая комиссия инвестиций)\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
   if(management){const val=scalarValue('annualRatePercent',management[1]!,true);if(typeof val!=='string'||m(val)>10000n||edits.investmentAnnualFeePercent!==undefined||edits.investmentMode==='terminal')return null;edits.investmentMode='annual';edits.investmentAnnualFeePercent=val;continue;}
   const shock=/^(рост|падение) стоимости портфеля\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
   if(shock){
    const val=scalarValue('annualRatePercent',shock[2]!,true),field=shock[1]==='рост'?'gainPercent':'lossPercent';
    if(typeof val!=='string'||edits[field]!==undefined||m(val)>10000n||edits.investmentMode==='annual')return null;
    edits[field]=val;edits.investmentMode='terminal';continue;
   }
   const fees=/^(?:издержки инвестиций|комиссии инвестиций|комиссия при выходе)\s*[:=]?\s*(.+)$/u.exec(clause);
   if(fees){const val=scalarValue('principalRubles',fees[1]!,true);if(typeof val!=='string'||edits.investmentFeesRubles!==undefined)return null;edits.investmentFeesRubles=val;continue;}
  }
  const rate=/^(?:(?:условная )?(?:годовая ставка|ставка|доходность)(?: (?:ипотеки|вклада|накоплений|по ипотеке|по вкладу))?\s*[:=]?\s*)?(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
  if(rate){
   if(stage.kind==='mortgage'&&/вклад|накоплен/u.test(clause)||stage.kind!=='mortgage'&&/ипотек/u.test(clause)||edits.ratePercent!==undefined)return null;
   // Bare percent only when the rate is the outstanding role.
   if(clause===rate[1]&&stage.ratePercent!==undefined)return null;
   const val=scalarValue('annualRatePercent',rate[1]!,true);if(typeof val!=='string')return null;edits.ratePercent=val;continue;
  }
  const term=/^(?:(?:срок(?: (?:ипотеки|накопления|накоплений|сравнения))?|горизонт сравнения)\s*[:=]?\s*(?:на )?)?(\d{1,3}\s*(?:лет|год(?:а)?|месяц(?:а|ев)?|мес\.?))$/u.exec(clause);
  if(term){
   if(stage.kind==='mortgage'&&/накоплен|сравнен/u.test(clause)||stage.kind!=='mortgage'&&/ипотек/u.test(clause)||edits.months!==undefined||clause===term[1]&&stage.months!==undefined)return null;
   const val=scalarValue('months',term[1]!,true);if(typeof val!=='number')return null;edits.months=val;continue;
  }
  if(stage.kind==='mortgage'){
   if(stage.mortgageProgram==='family'){
    const profile=familyProfileClause(clause);
    if(profile){if(Object.keys(profile).some(key=>Object.hasOwn(edits.familyProfile??{},key)))return null;edits.familyProfile={...edits.familyProfile,...profile};continue;}
   }
   if(isSubsidizedSplit(stage)){
    const split=/^(?:льготная часть|льготная сумма кредита)\s*[:=]?\s*(.+)$/u.exec(clause);
    const market=/^(?:рыночная ставка|ставка рыночной части|ставка по рыночной части)\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
    if(split){const val=scalarValue('principalRubles',split[1]!,true);if(typeof val!=='string'||m(val)<=0n||edits.combinedSubsidizedRubles!==undefined)return null;edits.combinedSubsidizedRubles=val;continue;}
    if(market){const val=scalarValue('annualRatePercent',market[1]!,true);if(typeof val!=='string'||edits.combinedMarketRatePercent!==undefined)return null;edits.combinedMarketRatePercent=val;continue;}
   }
   if(isMilitary(stage)){
    const nis=/^(?:взнос нис в месяц|ежемесячный платеж нис|ежемесячное покрытие нис)\s*[:=]?\s*(.+)$/u.exec(clause);
    if(nis){const val=scalarValue('principalRubles',nis[1]!,true);if(typeof val!=='string'||edits.nisMonthlyRubles!==undefined)return null;edits.nisMonthlyRubles=val;continue;}
    if(clause==='без покрытия нис'){if(edits.nisMonthlyRubles!==undefined)return null;edits.nisMonthlyRubles='0';continue;}
   }
   const after=/^(?:ставка (?:после льготного периода|после 15 лет|с 181 месяца)|ставка после окончания субсидирования)\s*[:=]?\s*(\d+(?:[.,]\d{1,2})?\s*%)$/u.exec(clause);
   if(after){
    if(stage.mortgageProgram!=='family'||edits.postSubsidyRatePercent!==undefined)return null;
    const value=scalarValue('annualRatePercent',after[1]!,true);if(typeof value!=='string')return null;edits.postSubsidyRatePercent=value;continue;
   }
   const down=/^(?:первоначальный взнос|взнос по ипотеке)\s*[:=]?\s*(.+)$/u.exec(clause);
   const costs=/^(?:дополнительные расходы на жилье|расходы на содержание жилья|страховка и содержание)\s*[:=]?\s*(.+?)(?: в месяц)?$/u.exec(clause);
   const match=down??costs;
   if(match){
    const field=down?'downPaymentRubles':'housingCostsRubles';
    if(edits[field]!==undefined)return null;
    const value=scalarValue('principalRubles',match[1]!,true);if(typeof value!=='string')return null;edits[field]=value;continue;
   }
  }
  return null;
 }
 return Object.keys(edits).length?edits:null;
}
export function updateRelated(question:string,draft:GoalDraft,kind:RelatedKind|'cancel'){
 const q=source(question);
 if(kind==='cancel'){
  if(!draft.related||!cancel.test(q))throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  if(/^(?:вернись к накоплениям|продолжим накопление)$/u.test(q))archiveRelated(draft);
  else delete draft.relatedDrafts?.[draft.related.kind];
  delete draft.related;return;
 }
 const inline=inlineScenario(q,draft);
 if(inline){
  if(inline.kind!==kind)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  // Apply the same stage transition and the same role validation as two turns.
  // Work on a copy so a rejected inline condition never changes the draft.
  const next=structuredClone(draft);
  updateRelated(inline.command,next,kind);updateRelated(inline.remainder,next,kind);
  Object.assign(draft,next);return;
 }
 const entry=scenarioEntry(q);
 if(entry){
  if(entry!==kind)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  const program=kind==='mortgage'?mortgageProgramChoice(q):null;
  if(program)chooseMortgageProgram(draft,program);else enterRelated(draft,kind);
  return;
 }
 if(compareFollowup.test(q)&&draft.related?.completed&&draft.related.kind===kind)return;
 if(draft.related?.kind!==kind)throw new TypeError('TASK_GOAL_RELATED_REQUIRED');
 const edits=relatedEdits(q,draft.related);
 if(!edits)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
 const stage=draft.related;
 if(edits.familyProfile){
  edits.familyProfile={...stage.familyProfile,...edits.familyProfile};
  if(stage.rateSource?.selection==='family_rule'){delete stage.ratePercent;delete stage.rateSource;delete stage.familyCapRubles;stage.familyRuleRequested=true;}
 }
 if(edits.downPaymentRubles!==undefined&&stage.rateSource?.selection==='family_rule'){delete stage.ratePercent;delete stage.rateSource;delete stage.familyCapRubles;stage.familyRuleRequested=true;}
 if(edits.depositRateChanges!==undefined){
  const events=new Map((stage.depositRateChanges??[]).map(e=>[e.month,e]));
  for(const event of edits.depositRateChanges)events.set(event.month,event);
  edits.depositRateChanges=edits.depositRateChanges.length?[...events.values()].sort((a,b)=>a.month-b.month):[];
  if(edits.depositRateChanges.length>60)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  delete stage.alternateRatePercent;
 }
 if(edits.alternateRatePercent!==undefined||edits.depositRateChanges?.length===0){delete stage.depositRateChanges;delete stage.firstRateThrough;}
 if(edits.firstRateThrough!==undefined)delete stage.alternateRatePercent;
 if(edits.investmentMode!==undefined&&edits.investmentMode!==(stage.investmentMode??'terminal')){
  delete stage.gainPercent;delete stage.lossPercent;delete stage.investmentAnnualFeePercent;
 }
 for(const field of ['couponPayments','priceShocks'] as const){
  const events=edits[field];if(events===undefined)continue;
  const saved=new Map((stage[field]??[]).map(e=>[e.month,e]));
  for(const event of events)saved.set(event.month,event);
  const merged=events.length?[...saved.values()].sort((a,b)=>a.month-b.month):[];
  if(merged.length>120)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  Object.assign(edits,{[field]:merged});
 }
 Object.assign(stage,edits);
 if(edits.ratePercent!==undefined){delete stage.rateSource;delete stage.refreshRateSelection;delete stage.familyCapRubles;delete stage.familyRuleRequested;}
 if(edits.nisMonthlyRubles!==undefined){delete stage.nisSource;delete stage.nisRefreshRequired;}
 delete draft.related.completed;
 if(edits.months!==undefined){delete draft.related.derivedMonths;delete draft.related.monthsFromGoal;}
 if(edits.downPaymentRubles!==undefined)delete draft.related.downPaymentFromGoal;
}
function advancedInvestment(s:RelatedStage){
 return s.kind==='investment'&&(s.investmentTaxRatePercent!==undefined||s.depositTaxRatePercent!==undefined||s.depositFeesRubles!==undefined||s.inflationPercent!==undefined||!!s.couponPayments?.length||!!s.couponSchedule||!!s.priceShocks?.length);
}
/** Generate recurring payments against the *current* comparison horizon.
 * Preserve explicit schedules on the stage, not a stale expanded list. */
function expandedCoupons(s:RelatedStage,horizon:number):CouponPayment[]|null{
 const events=new Map((s.couponPayments??[]).map(e=>[e.month,e]));
 if(events.size!==(s.couponPayments??[]).length||[...events.keys()].some(month=>month<1||month>horizon))return null;
 const periodic=s.couponSchedule;
 if(periodic){
  if(periodic.firstMonth>horizon||!Number.isInteger(periodic.everyMonths)||periodic.everyMonths<1||!Number.isInteger(periodic.firstMonth)||periodic.firstMonth<1)return null;
  for(let month=periodic.firstMonth;month<=horizon;month+=periodic.everyMonths){
   if(events.has(month)||events.size>=120)return null;
   events.set(month,{month,amountRubles:periodic.amountRubles});
  }
 }
 return events.size<=120?[...events.values()].sort((a,b)=>a.month-b.month):null;
}
function investmentCashflow(s:RelatedStage,instrument:InvestmentCashflow['instrument'],coupons:CouponPayment[]):InvestmentCashflow{
 return {instrument,...(s.inflationPercent!==undefined?{inflationPercent:s.inflationPercent}:{}),
  ...(instrument==='deposit'&&s.depositTaxRatePercent!==undefined?{taxRatePercent:s.depositTaxRatePercent}:{}),
  ...(instrument==='portfolio'?{...(s.investmentTaxRatePercent!==undefined?{taxRatePercent:s.investmentTaxRatePercent}:{}),
   ...(coupons.length?{coupons:structuredClone(coupons),couponTreatment:s.couponTreatment!,returnBasis:s.investmentReturnBasis!}:{}),
   ...(s.priceShocks?.length?{priceShocks:structuredClone(s.priceShocks)}:{})}:{})};
}
export function relatedPlan(draft:GoalDraft,date?:string):Plan{
 if(date)expireGoalMarketEvidence(draft,date);
 const v=draft.values,s=draft.related!;
 const wait=(missing:string[],message:string):Plan=>({missing,message:message+' Исходные условия накопления сохранены. Для возврата напишите «вернись к накоплениям».'});
 if(draft.ambiguousTerms)return wait(['goal_terms_role'],'Сначала уточните ранее введённые неоднозначные условия.');
 if(s.refreshRateSelection&&s.ratePercent===undefined)return wait([s.kind==='mortgage'?'mortgage_rate':'comparison_rate'],'Ранее полученная ставка требует повторной проверки. Напишите «обнови ставку» для того же источника и выбранного вида ставки либо укажите свою условную ставку.');
 if(s.nisRefreshRequired&&s.nisMonthlyRubles===undefined)return wait(['mortgage_nis_refresh'],'Ранее полученный взнос НИС больше не подтверждён для нового расчёта. Напишите «обнови взнос НИС», укажите условную месячную сумму или «без покрытия НИС».');
 if(s.kind==='income_stress'){
  const income=disposableIncome(draft),missing:string[]=[];
  if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome)missing.push('goal_net_income');
  if(v.monthlyLivingRubles===undefined)missing.push('monthlyLivingRubles');
  if(s.incomeDropPercent===undefined)missing.push('income_drop');
  if(s.months===undefined)missing.push('income_stress_months');
  if(s.reserveRubles===undefined)missing.push('income_reserve');
  if(missing.length)return wait(missing,'Для проверки устойчивости бюджета уточните: '+missing.map(f=>({goal_net_income:'доход на руки',monthlyLivingRubles:'бюджет на жизнь и обязательства',income_drop:'на сколько процентов снизится доход (например, «снижение дохода 20%»)',income_stress_months:'сколько продлится снижение (например, «период 6 месяцев»)',income_reserve:'отдельный доступный резерв, не включающий накопления на цель (например, «отдельный резерв 100000 рублей» или «резерва нет»)'})[f]??f).join(', ')+'.');
  const base={kind:'income_stress' as const,initialRubles:s.reserveRubles!,monthlyIncomeRubles:income!,monthlyExpensesRubles:v.monthlyLivingRubles!,months:s.months!};
  const inputs=[{...base,incomeDropPercent:'0'},{...base,incomeDropPercent:s.incomeDropPercent!}];
  for(const input of inputs)parseCalculatorInput(input);
  return {kind:'calculation_comparison',inputs,scenarios:['Доход без снижения','Сценарий снижения дохода']};
 }
 if(s.kind!=='mortgage'){
  const income=disposableIncome(draft),missing:string[]=[];
  if(v.targetRubles===undefined)missing.push('targetRubles');
  if(v.initialRubles===undefined)missing.push('initialRubles');
  if(income===undefined||v.incomeBasis==='gross'&&!draft.netIncome)missing.push('goal_net_income');
  if(v.monthlyLivingRubles===undefined)missing.push('monthlyLivingRubles');
  if(s.ratePercent===undefined)missing.push('comparison_rate');
  if(s.kind==='rate_stress'&&s.alternateRatePercent===undefined&&!s.depositRateChanges?.length)missing.push('alternate_rate');
  if(s.kind==='investment'&&s.gainPercent===undefined)missing.push('investment_gain');
  if(s.kind==='investment'&&s.lossPercent===undefined)missing.push('investment_loss');
  if(s.kind==='rate_stress'&&s.firstRateThrough!==undefined&&s.depositRateChanges?.length&&Math.min(...s.depositRateChanges.map(e=>e.month))!==s.firstRateThrough+1)return wait(['alternate_rate'],'Первый период задан до '+s.firstRateThrough+'-го месяца включительно, но первая смена ставки с ним не согласуется. Уточните начало следующего периода.');
  if(missing.length)return wait(missing,'Для сравнения накоплений нужны: '+missing.map(f=>({targetRubles:'сумма цели',initialRubles:'уже накопленная сумма',goal_net_income:'доход на руки',monthlyLivingRubles:'бюджет на жизнь и обязательства',comparison_rate:'условная годовая ставка вклада (например, «ставка вклада 10%»)',alternate_rate:'другая условная ставка (например, «альтернативная ставка 5%») или изменение по сроку («с 7 месяца ставка вклада 5%»)',investment_gain:s.investmentMode==='annual'?'положительная условная годовая доходность («оптимистичная годовая доходность портфеля 12%»)':'условный рост портфеля за весь период или годовая доходность («оптимистичная годовая доходность портфеля 12%»)',investment_loss:s.investmentMode==='annual'?'отрицательная условная годовая доходность («негативная годовая доходность портфеля -12%»)':'условное падение портфеля за весь период или годовой негативный сценарий («негативная годовая доходность портфеля -12%»)'})[f]??f).join(', ')+'. Если ставка вклада неизвестна, можно запросить опубликованный рыночный ориентир.');
  const available=m(income!)-m(v.monthlyLivingRubles!);
  const fixed=s.monthlyContributionRubles!=null;
  const contribution=fixed?m(s.monthlyContributionRubles!):available;
  if(available<0n||!fixed&&available===0n)return wait(['goal_budget_choice'],'Свободных денег для регулярного пополнения нет. Сначала нужно изменить условия бюджета.');
  if(contribution>available)return wait(['comparison_contribution'],'Заданный ежемесячный взнос '+fmt(contribution)+' превышает свободный бюджет '+fmt(available)+'. Уточните взнос или бюджет. Взнос не уменьшен автоматически.');
  if(contribution===0n&&m(v.initialRubles!)===0n)return wait(['comparison_contribution'],'Начальная сумма и ежемесячный взнос равны нулю. Уточните доступный капитал или размер взноса.');
  if(s.monthsFromGoal){s.months=v.months;delete s.derivedMonths;}
  if(m(v.initialRubles!)>=m(v.targetRubles!))return wait(['goal_target_choice'],'По указанным условиям целевая сумма уже накоплена; для нового сравнения уточните цель.');
  let horizon=s.derivedMonths?undefined:s.months;
  if(horizon===undefined){
   try{
    const result=calculateFinancial({kind:'goal_term',targetRubles:v.targetRubles!,initialRubles:v.initialRubles!,annualRatePercent:'0',monthlyAdditionRubles:rub(contribution)});
    if('metrics' in result){horizon=Number(metric(result,'months'));s.derivedMonths=true;}
   }catch{/* ask rather than invent horizon */}
  }
  if(!horizon)return wait(['comparison_months'],'Без процентов цель не достигается в пределах 600 месяцев. Укажите горизонт сравнения, например «срок сравнения 60 месяцев».');
  const inputs:GeneralCalculatorInput[]=[],scenarios:string[]=[];
  const initial=m(v.initialRubles!);
  if(advancedInvestment(s)){
   if(s.investmentMode!=='annual')return wait(['investment_annual_mode'],'Для помесячных выплат, комиссий, налога и инфляции задайте условные годовые доходности оптимистичного и негативного сценариев. Изменение стоимости за весь срок нельзя автоматически превратить в годовую ставку.');
   const coupons=expandedCoupons(s,horizon);
   if(!coupons)return wait(['investment_coupon_schedule'],'Проверьте график купонов: выплаты должны попадать в выбранный горизонт, не дублировать один месяц и занимать не более 120 месяцев. Измените срок или задайте новый график.');
   if(coupons.length&&s.investmentReturnBasis!=='price')return wait(['investment_return_basis'],'Уточните, что заданные ставки портфеля не включают купоны: «годовая доходность портфеля без купонов». Иначе купоны могут учитываться дважды.');
   if(coupons.length&&!s.couponTreatment)return wait(['investment_coupon_treatment'],'Уточните, реинвестировать купоны или сохранять их отдельно: «реинвестируй купоны» или «купоны выплачиваются отдельно».');
   if((s.priceShocks??[]).some(e=>e.month>horizon!))return wait(['comparison_months'],'В графике есть изменение цены за пределами выбранного горизонта. Уточните срок или график.');
   const entries:readonly [string,InvestmentCashflow['instrument'],string,string,string][]=[
    ['Без процентов','cash','0','0','0'],
    ['Вклад с капитализацией','deposit',s.ratePercent!,s.depositFeesRubles??'0','0'],
    ['Портфель: рост','portfolio',s.gainPercent!,s.investmentFeesRubles??'0',s.investmentAnnualFeePercent??'0'],
    ['Портфель: падение','portfolio',m(s.lossPercent!)===0n?'0':'-'+s.lossPercent!,s.investmentFeesRubles??'0',s.investmentAnnualFeePercent??'0'],
   ];
   for(const [label,instrument,changePercent,feesRubles,annualFeePercent]of entries){
    const input={kind:'investment_change' as const,initialRubles:v.initialRubles!,changePercent,feesRubles,
     trajectory:{months:horizon,monthlyAdditionRubles:rub(contribution),annualFeePercent,cashflow:investmentCashflow(s,instrument,coupons)}};
    parseRelatedCalculatorInput(input);inputs.push(input);scenarios.push(label);
   }
   s.months=horizon;return {kind:'calculation_comparison',inputs,scenarios};
  }
  if(initial===0n){
   // The existing deposit calculator requires positive opening principal.
   // First end-of-month contribution starts the deposit; do not invent
   // interest on an empty first month. A one-month horizon has no yield.
   if(horizon===1)return wait(['comparison_months'],'При нулевом начальном капитале за один месяц в этой модели проценты ещё не начисляются. Укажите более длинный горизонт сравнения.');
  }
  if(s.kind==='rate_stress'&&s.depositRateChanges?.some(e=>e.month>horizon!))return wait(['comparison_months'],'В графике изменения ставки есть событие после выбранного горизонта. Уточните срок сравнения или задайте альтернативную постоянную ставку.');
  const base={kind:'deposit' as const,principalRubles:initial===0n?rub(contribution):v.initialRubles!,months:initial===0n?horizon-1:horizon,monthlyAdditionRubles:rub(contribution)};
  const variants:readonly (readonly [string,string,boolean])[]=s.kind==='savings'?
   [['Без процентов','0',false],['Вклад без капитализации',s.ratePercent!,false],['Вклад с капитализацией',s.ratePercent!,true]]:
   s.kind==='rate_stress'?[['Без процентов','0',false],['Вклад: исходная ставка',s.ratePercent!,true],[s.depositRateChanges?.length?'Вклад: изменение ставки по месяцам':'Вклад: альтернативная ставка',s.depositRateChanges?.length?s.ratePercent!:s.alternateRatePercent!,true]]:
    [['Без процентов','0',false],['Вклад с капитализацией',s.ratePercent!,true]];
  for(const [label,rate,cap]of variants){
   let input:Extract<GeneralCalculatorInput,{kind:'deposit'}>={...base,annualRatePercent:rate,capitalization:cap};
   if(s.kind==='rate_stress'&&label==='Вклад: изменение ставки по месяцам'){
    // When the opening balance is zero, the first contribution starts the
    // deposit after month one. Shift event indices but keep goal month labels.
    const offset=initial===0n?1:0,events=s.depositRateChanges!.map(e=>({...e,month:e.month-offset}));
    const first=events.find(e=>e.month===1);
    const rest=events.filter(e=>e.month>1);
    input={...input,annualRatePercent:first?.annualRatePercent??input.annualRatePercent,...(rest.length?{rateChanges:rest}:{})};
   }
   parseRelatedCalculatorInput(input);inputs.push(input);scenarios.push(label);
  }
  if(s.kind==='investment'){
   // An end-of-period price shock on total contributed capital. No
   // annualized investment yield, timing, coupon or market forecast implied.
   const cost=initial+contribution*BigInt(horizon);
   for(const [label,changePercent]of [['Портфель: рост',s.gainPercent!],['Портфель: падение',m(s.lossPercent!)===0n?'0':'-'+s.lossPercent!]] as const){
    const input={kind:'investment_change' as const,initialRubles:s.investmentMode==='annual'?rub(initial):rub(cost),changePercent,feesRubles:s.investmentFeesRubles??'0',...(s.investmentMode==='annual'?{trajectory:{months:horizon,monthlyAdditionRubles:rub(contribution),annualFeePercent:s.investmentAnnualFeePercent??'0'}}:{})};
    parseRelatedCalculatorInput(input);inputs.push(input);scenarios.push(label);
   }
  }
  // Record actual common horizon separately from the bank placement duration.
  s.months=horizon;
  return {kind:'calculation_comparison',inputs,scenarios};
 }
 if(s.downPaymentFromGoal)s.downPaymentRubles=/(?<!\p{L})первоначальный взнос(?!\p{L})/u.test(foldSource(draft.evidence.targetRubles??''))?v.targetRubles:undefined;
 if(s.mortgageProgram==='family'&&s.familyRuleRequested){
  const profile=familyRuleMissing(draft);
  if(profile)return wait(profile.missing,profile.message);
  if(s.ratePercent===undefined)return wait(['mortgage_rate'],'Профиль для обычной шкалы задан. Напишите «подбери по условиям программы», если нужно повторно проверить источник.');
 }
 const missing:string[]=[];
 if(v.priceRubles===undefined)missing.push('priceRubles');
 if(s.downPaymentRubles===undefined)missing.push('mortgage_down_payment');
 if(s.ratePercent===undefined)missing.push('mortgage_rate');
 if(s.months===undefined)missing.push('mortgage_months');
 if(s.mortgageProgram==='family'&&s.months!==undefined&&s.months>180&&s.postSubsidyRatePercent===undefined)missing.push('mortgage_post_subsidy_rate');
 if(missing.length)return wait(missing,'Для условного расчёта ипотеки уточните: '+missing.map(f=>({priceRubles:'цена покупки',mortgage_down_payment:'первоначальный взнос',mortgage_rate:'номинальная ставка'+(s.mortgageProgram?' ('+mortgageProgramLabels[s.mortgageProgram]+')':'')+'; если не знаете, напишите «возьми среднюю»',mortgage_months:'срок ипотеки',mortgage_post_subsidy_rate:'условная ставка после 15 лет (например, «ставка после льготного периода 10%»); для новых договоров с 01.10.2026 субсидирование ограничено 15 годами, не предполагаю неизменную ставку'})[f]??f).join(', ')+'.');
 const principal=m(v.priceRubles!)-m(s.downPaymentRubles!);
 if(principal<=0n)return wait(['mortgage_down_payment'],'Первоначальный взнос должен быть меньше цены покупки для расчёта кредита. Проверьте сумму.');
 const rateChanges=s.mortgageProgram==='family'&&s.months!>180?[{month:181,annualRatePercent:s.postSubsidyRatePercent!}]:[];
 const cap=s.familyCapRubles===undefined?undefined:m(s.familyCapRubles);
 const explicit=s.combinedSubsidizedRubles===undefined?undefined:m(s.combinedSubsidizedRubles);
 if(explicit!==undefined&&(explicit>=principal||explicit<=0n||cap!==undefined&&explicit>cap))return wait(['mortgage_subsidized_part'],'Льготная часть должна быть положительной, меньше всей суммы кредита и не выше проверенного лимита программы. Уточните льготную часть.');
 const subsidized=explicit??(cap!==undefined&&principal>cap?cap:undefined);
 if(subsidized!==undefined){
  if(s.combinedMarketRatePercent===undefined)return wait(['mortgage_market_part_rate'],'Сумма льготной части '+fmt(subsidized)+', рыночной части '+fmt(principal-subsidized)+'. Для условного комбинированного кредита укажите «ставка рыночной части 18%» со своим значением или измените взнос/сумму. Не считаю весь кредит по льготной ставке.');
  const inputs=combinedLoanInputs(principal,subsidized,s,rateChanges);for(const i of inputs)parseCalculatorInput(i);
  return {kind:'loan',input:{},inputs};
 }
 if(s.combinedMarketRatePercent!==undefined)return wait(['mortgage_subsidized_part'],'Чтобы сравнить комбинированный кредит, укажите сумму льготной части, например «льготная часть 6 млн».');
 const input={principalRubles:rub(principal),annualRatePercent:s.ratePercent!,months:s.months!,rateChanges};
 const inputs=(['annuity','differentiated'] as const).map(payment=>({kind:'loan' as const,...input,payment,prepayments:[]}));
 for(const i of inputs)parseCalculatorInput(i);
 return {kind:'loan',input,inputs};
}
/** Keep only completed scenario inputs; drafts may be cancelled without adopting them. */
export function rememberRelated(draft:GoalDraft){
 if(!draft.related)return;
 draft.related.completed=true;
 draft.relatedScenarios={...draft.relatedScenarios,[draft.related.kind]:structuredClone(draft.related)};
 delete draft.relatedDrafts?.[draft.related.kind];
}
function relatedTextCore(related:GoalRelated,results:CalculatorResult[]){
 const d=related.draft,s=d.related!,v=d.values;
 if(related.kind==='income_stress'){
  if(results.length!==2||results.some(r=>r.kind!=='income_stress'||!('metrics' in r)))throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  const lines=results.map((r,i)=>{
   if(r.kind!=='income_stress'||!('metrics' in r))throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   const changed=BigInt(metric(r,'monthly_income')),flow=BigInt(metric(r,'cashflow')),end=BigInt(metric(r,'ending')),needed=flow<0n?-flow*BigInt(s.months!):0n;
   return (i===0?'Без снижения дохода':'Снижение дохода на '+s.incomeDropPercent+'%')+': доход '+fmt(changed)+'/мес., '+(flow>=0n?'свободный остаток '+fmt(flow)+'/мес.':'дефицит '+fmt(-flow)+'/мес.')+', остаток свободных средств в конце периода '+fmt(end)+'. '+
    (needed>0n?'Для покрытия этого дефицита за весь период нужен отдельный резерв не менее '+fmt(needed)+'. '+(end<0n?'Имеющегося резерва не хватит на '+fmt(-end)+'.':'Заданного резерва достаточно в пределах сценария.'): 'Положительный остаток можно распределить между резервом и целью, но не направлять полностью в оба одновременно.')+
    (financialMetric(r,'first_shortage')!==null?' Первый месяц нехватки свободных средств — '+metric(r,'first_shortage')+'.':'');
  });
  const stress=results[1]!;
  const deficit='metrics' in stress&&BigInt(metric(stress,'cashflow'))<0n;
  return 'Проверка устойчивости бюджета на '+s.months+' мес. Отдельный резерв '+fmt(m(s.reserveRubles!))+'. Накопления на исходную цель в этот резерв не включены. '+(!d.netIncome&&v.incomeBasis!=='net'?'Предполагается, что указанный доход — на руки. ':'')+'\n\n'+lines.join('\n\n')+'\n\nДоходы и расходы постоянны внутри условного периода; сценарий не предсказывает увольнение или будущий доход и не проверяет даты платежей. Исходная цель не изменена. '+(deficit?'Следующий шаг — проверить сокращаемые расходы («на чем можно сэкономить?») и отдельный резерв.':'Можно отдельно проверить, как изменение ежемесячных накоплений повлияет на срок цели.');
 }
 if(related.kind==='investment'&&advancedInvestment(s)){
  const labels=['Без процентов','Вклад с капитализацией','Портфель: рост','Портфель: падение'];
  const target=m(v.targetRubles!);
  const lines=results.map((r,i)=>{
   if(r.kind!=='investment_change'||!('metrics'in r)||r.input.kind!=='investment_change'||!r.input.trajectory?.cashflow)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   const end=BigInt(metric(r,'ending')),tax=BigInt(metric(r,'tax')),coupons=BigInt(metric(r,'coupons')),cf=r.input.trajectory.cashflow;
   return labels[i]+': итог '+fmt(end)+', финансовый результат '+fmt(BigInt(metric(r,'net_result')))+
    (cf.instrument==='cash'?'':', налог '+(cf.taxRatePercent===undefined?'не учтён':fmt(tax)))+
    (cf.instrument==='portfolio'?', купоны '+fmt(coupons)+', комиссии '+fmt(BigInt(metric(r,'management_fees'))+BigInt(metric(r,'exit_fee')))+', максимальный дефицит относительно внесённых средств '+fmt(BigInt(metric(r,'capital_shortfall'))):'')+
    (cf.inflationPercent!==undefined?', итог в ценах начала периода '+fmt(BigInt(metric(r,'real_ending')))+', реальный результат '+fmt(BigInt(metric(r,'real_result'))):'')+
    (end>=target?', номинальная цель достигнута на конец срока':', до номинальной цели не хватает '+fmt(target-end))+'.';
  });
  const first=results[0];
  if(first?.kind!=='investment_change'||first.input.kind!=='investment_change'||!first.input.trajectory)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  return 'Сопоставимые сценарии на '+s.months+' мес.: одинаковый начальный капитал и ежемесячный взнос '+fmt(m(first.input.trajectory.monthlyAdditionRubles))+'.\n\n'+lines.join('\n\n')+
   '\n\n'+(s.couponPayments?.length||s.couponSchedule?'Купоны заданы суммами по месяцам; '+(s.couponTreatment==='reinvest'?'реинвестируются':'сохраняются отдельно без процентов')+'. ':'Купонные выплаты не заданы. ')+
   (s.priceShocks?.length?'Изменения цены применяются в заданные месяцы в обоих сценариях портфеля. ':'')+
   'Налог, где задан, условно вычитается из положительного результата после комиссий в конце срока; это не налоговый расчёт по закону. '+
   (s.inflationPercent!==undefined?'Инфляция '+s.inflationPercent+'% годовых / 12: итог и каждый взнос приведены к ценам начала периода, реальный результат не является годовой доходностью. ':'Инфляция не задана и не учтена. ')+
   'Сценарии не предсказывают цены, вероятность убытка, ликвидность или выплаты конкретного эмитента. Цель сравнивается номинально; будущая цена покупки не прогнозируется. Исходная цель и бюджет сохранены.';
 }
 if(related.kind==='rate_stress'||related.kind==='investment'){
  const target=m(v.targetRubles!),offset=m(v.initialRubles!)===0n?1:0;
  const lines=results.map((r,i)=>{
   if(r.kind==='deposit'){
    const first=r.rows.find(row=>BigInt(row.closingMinor)>=target);
    const reached=offset&&m(r.input.principalRubles)>=target?1:first?first.month+offset:null;
    const label=i===0?'Без процентов':related.kind==='investment'?'Вклад с капитализацией':i===1?'Вклад по исходной ставке':s.depositRateChanges?.length?'Вклад с изменением ставки':'Вклад по альтернативной ставке';
    return label+' ('+(i===2&&related.kind==='rate_stress'&&s.depositRateChanges?.length?s.ratePercent+'% годовых изначально; '+s.depositRateChanges.map(e=>'с '+e.month+'-го месяца '+e.annualRatePercent+'%').join('; '):r.input.annualRatePercent+'% годовых')+'): итог '+fmt(BigInt(r.endingMinor))+', проценты '+fmt(BigInt(r.interestMinor))+
     (reached!==null?', цель достигнута на '+reached+'-м месяце':', цель не достигнута за горизонт')+'.';
   }
   if(r.kind!=='investment_change'||!('metrics' in r)||r.input.kind!=='investment_change')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   const end=BigInt(metric(r,'ending'));
   return (i===2?'Рост портфеля':'Падение портфеля')+' ('+r.input.changePercent+(r.input.trajectory?'% годовых условно':'% за весь период')+'): итог после заданных издержек '+fmt(end)+', результат '+fmt(BigInt(metric(r,'net_result')))+
    (end>=target?', цель достигнута на конец горизонта':', до цели не хватает '+fmt(target-end))+'.';
  });
  const deposit=results.find(r=>r.kind==='deposit');
  const allocation=deposit?.kind==='deposit'?' Ежемесячный взнос во всех вариантах — '+fmt(m(deposit.input.monthlyAdditionRubles??'0'))+'.'+(s.monthlyContributionRubles!=null?' Это выбранная часть свободного бюджета, не весь остаток.':''):'';
  const intro='Сравнение на общем горизонте '+s.months+' мес. с одинаковыми собственными взносами.'+allocation+' '+(!d.netIncome&&v.incomeBasis!=='net'?'Предполагается, что указанный доход — на руки. ':'');
  const limits=related.kind==='rate_stress'?
   (s.depositRateChanges?.length?'Ставка меняется по заданным месяцам до начисления процентов, остаток и пополнения сохраняются. Это условная траектория реинвестирования, а не прогноз ставок. ':'Обе ставки условны и постоянны на весь горизонт. Это чувствительность к ставке, а не прогноз её изменения по датам. ')+'Налоги, комиссии, ограничения пополнения и досрочного снятия не включены.':
   (s.investmentMode==='annual'?'В инвестиционной траектории условная годовая номинальная доходность / 12 применяется только к капиталу на начало месяца. Результат реинвестируется, затем удерживается комиссия за управление '+(s.investmentAnnualFeePercent??'0')+'% годовых / 12, потом поступает взнос. Разовая комиссия вычитается при выходе. Не прогноз и не оценка вероятности убытка. Налоги и инфляция не включены. ':'Для портфеля применено заданное изменение стоимости ко всей внесённой сумме в конце горизонта. Это стресс-сценарий, не годовая доходность и не модель динамики цен, купонов или ежемесячных доходов. '+(s.investmentFeesRubles===undefined?'Издержки портфеля условно равны нулю. ':'Издержки портфеля учтены по заданной сумме. ')+'Налоги не включены. Возможен убыток; вероятность этих вариантов не оценена. Ликвидность и пригодность конкретного инструмента требуют отдельных условий.');
  return intro+'\n\n'+lines.join('\n\n')+'\n\n'+limits+' Исходная цель и бюджет сохранены.'+(v.priceRubles!==undefined?' Можно перейти к ипотечному сценарию.':'');
 }
 if(related.kind==='savings'){
  const target=m(v.targetRubles!),offset=m(v.initialRubles!)===0n?1:0;
  const ending=results.map(r=>r.kind==='deposit'?BigInt(r.endingMinor):0n);
  const best=ending.reduce((a,b)=>a>b?a:b,0n);
  const names=['Без процентов','Вклад без капитализации','Вклад с капитализацией'];
  const winners=ending.flatMap((n,i)=>n===best?[names[i]!]:[]);
  const lines=results.map((r,i)=>{
   if(r.kind!=='deposit')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   let interest=0n,first:number|null=null;
   for(const row of r.rows){
    interest+=BigInt(row.interestMinor);
    const total=BigInt(row.closingMinor)+(r.input.capitalization?0n:interest);
    if(first===null&&total>=target)first=row.month+offset;
   }
   if(offset&&BigInt(r.input.principalRubles?calculatorRublesMinor(r.input.principalRubles):'0')>=target)first=1;
   return ['Без процентов','Вклад без капитализации','Вклад с капитализацией'][i]+': собственные средства '+fmt(BigInt(r.contributedMinor))+', проценты '+fmt(BigInt(r.interestMinor))+', итог '+fmt(BigInt(r.endingMinor))+(first===null?', цель не достигнута за этот период':', цель достигнута на '+first+'-м месяце')+'.';
  });
  const firstDeposit=results[0];
  const allocation=firstDeposit?.kind==='deposit'?' Ежемесячный взнос — '+fmt(m(firstDeposit.input.monthlyAdditionRubles??'0'))+'.'+(s.monthlyContributionRubles!=null?' Это выбранная часть свободного бюджета, не весь остаток.':''):'';
  return 'Сравнение способов накопления на одинаковом горизонте '+s.months+' мес. и с одинаковым ежемесячным взносом.'+allocation+' '+(!d.netIncome&&v.incomeBasis!=='net'?'Предполагается, что указанный доход — на руки. ':'')+(offset?'При нулевом капитале первое пополнение в конце первого месяца становится начальной суммой размещения, без начисления процентов за этот месяц. ':'')+'\n\n'+lines.join('\n\n')+'\n\n'+(winners.length===3?'По итоговой сумме сценарии равны.':'Наибольший итог по заданным условиям: '+winners.join(', ')+'.')+' Это сравнение суммы, а не оценка пригодности банковского продукта.\n\nСтавка '+s.ratePercent+'% — условный сценарий, не актуальное банковское предложение. Без капитализации выплаченные проценты сохраняются отдельно и учитываются в общем итоге; предполагаются пополнение и неизменная ставка, без налогов и комиссий. Реальная доступность денег зависит от условий снятия и срока договора. Накопительный счёт обычно гибче по доступу к деньгам, но ставка может измениться. Облигации и фонды денежного рынка несут риск потерь и не гарантируют доходность. Для условного сравнения риска напишите «сравни вклад и инвестиции», для чувствительности к ставкам — «сравни ставки вклада». Исходная цель и бюджет не изменены.'+(v.priceRubles!==undefined?' Следующий шаг — «рассчитай ипотеку».':'');
 }
 const income=disposableIncome(d),living=v.monthlyLivingRubles;
 const known=income!==undefined&&living!==undefined&&(v.incomeBasis!=='gross'||!!d.netIncome);
 const housing=s.housingCostsRubles===undefined?0n:m(s.housingCostsRubles);
 const loanResults=results.filter((r):r is Extract<CalculatorResult,{kind:'loan'}>=>r.kind==='loan');
 if(loanResults.length===4){
  const groups=[loanResults.slice(0,2),loanResults.slice(2,4)];
  const totals=groups.map(g=>loanScheduleTotals(g));
  const lines=totals.map((t,i)=>(i===0?'Аннуитетный':'Дифференцированный')+' комбинированный график: первый общий платёж '+fmt(t.first)+', максимальный общий платёж '+fmt(t.peak)+', проценты '+fmt(t.interest)+', всего выплат '+fmt(t.total)+(known?'. Остаток бюджета при максимальном платеже '+fmt(m(income!)-m(living!)-housing-t.peak):'. Для оценки бюджета нужны доход на руки и расходы')+'.');
  const diff=totals[0]!.total-totals[1]!.total;
  return 'Условный комбинированный кредит: льготная часть '+fmt(BigInt(loanResults[0]!.principalMinor))+' под '+s.ratePercent+'%, рыночная часть '+fmt(BigInt(loanResults[1]!.principalMinor))+' под '+s.combinedMarketRatePercent+'%, срок '+s.months+' мес.'+(s.mortgageProgram==='family'&&s.months!>180?' Льготная часть: с 181-го месяца условная ставка '+s.postSubsidyRatePercent+'%.':'')+'\n\n'+lines.join('\n\n')+'\n\n'+(diff===0n?'Общая сумма выплат одинакова.':'Разница общих выплат '+fmt(diff<0n?-diff:diff)+'.')+' Два независимых параллельных графика с одинаковым сроком; максимальный платёж получен суммированием по каждому месяцу, а не сложением максимумов. Это модель, не банковский договор; право на программу, комиссии и страховки не подтверждены. '+(s.housingCostsRubles===undefined?'Расходы на жильё не указаны.':'Расходы на жильё учтены.')+' Исходная цель не изменена.';
 }
 const first=loanResults.find(r=>r.input.payment==='annuity'),second=loanResults.find(r=>r.input.payment==='differentiated');
 const difference=first&&second?BigInt(first.totalPaidMinor)-BigInt(second.totalPaidMinor):null;
 const conclusion=difference===null?'':difference===0n?'Общая сумма выплат одинакова.':'По общей сумме выплат '+(difference>0n?'дифференцированный':'аннуитетный')+' график дешевле на '+fmt(difference>0n?difference:-difference)+'. При выборе нужно учитывать максимальный платёж и остаток бюджета.';
 const lines=results.map(r=>{
  if(r.kind!=='loan')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  const first=BigInt(r.rows[0]!.paymentMinor),peak=r.rows.reduce((a,b)=>a>BigInt(b.paymentMinor)?a:BigInt(b.paymentMinor),0n);
  const remaining=known?m(income!)-m(living!)-housing-peak:null;
  const nis=isMilitary(s)&&s.nisMonthlyRubles!==undefined?loanScheduleTotals([r],m(s.nisMonthlyRubles),12):null;
  const nisText=nis?' При условном покрытии НИС '+fmt(m(s.nisMonthlyRubles!))+' в месяц только в первые 12 месяцев: личный первый платёж '+fmt(nis.firstPersonal)+', максимум личных платежей первого года '+fmt(nis.firstYearPersonalPeak)+(known?', остаток бюджета при этом максимуме '+fmt(m(income!)-m(living!)-housing-nis.firstYearPersonalPeak):'')+'. Излишек не считается личным доходом. Последующие годы без подтверждённых взносов показаны по полному платежу.':'';
  return (r.input.payment==='annuity'?'Аннуитетный':'Дифференцированный')+' график: первый платёж '+fmt(first)+', максимальный '+fmt(peak)+', проценты '+fmt(BigInt(r.interestMinor))+', всего выплат '+fmt(BigInt(r.totalPaidMinor))+
   (remaining===null?'. Для оценки бюджета нужны чистый доход и расходы на жизнь.':'. '+(remaining>=0n?'После максимального платежа и заданных расходов остаётся до '+fmt(remaining)+' в месяц на резерв и дальнейшие накопления.':'Дефицит при максимальном платеже — '+fmt(-remaining)+' в месяц.') )+nisText;
 });
 return 'Условный расчёт будущей ипотеки'+(s.mortgageProgram?' ('+mortgageProgramLabels[s.mortgageProgram]+', право на программу не проверено)':'')+': цена '+fmt(m(v.priceRubles!))+', первоначальный взнос '+fmt(m(s.downPaymentRubles!))+', кредит '+fmt(m(v.priceRubles!)-m(s.downPaymentRubles!))+', '+s.ratePercent+'% годовых'+(s.mortgageProgram==='family'&&s.months!>180?' первые 180 мес., затем заданные '+s.postSubsidyRatePercent+'% с 181-го месяца; общий срок ':' на ')+s.months+' мес. '+(s.mortgageProgram==='family'&&s.months!>180?'Ставка после льготного периода — пользовательский сценарий, не прогноз и не подтверждение условия договора; разъяснение Банка России: https://www.cbr.ru/press/event/?id=32901. ':'')+'Взнос рассматривается как будущий, не как уже имеющийся капитал. '+(!d.netIncome&&v.incomeBasis!=='net'?'Если указанный доход — на руки. ':'')+'\n\n'+lines.join('\n\n')+'\n\n'+conclusion+'\n\n'+(s.housingCostsRubles===undefined?'Расходы на содержание жилья и страховку не указаны: остаток предварительный и не учитывает их.':'Дополнительные ежемесячные расходы на жильё учтены в размере '+fmt(housing)+'.')+' Если часть прежнего бюджета (например, аренда) после покупки исчезнет, её нужно отдельно скорректировать. Не учтены разовые расходы сделки и другие неизвестные условия; это не одобрение и не официальная ПСК. Можно уточнить будущие расходы или вернуться к плану накоплений.';
}

export function relatedText(related:GoalRelated,results:CalculatorResult[]){
 const text=relatedTextCore(related,results),source=related.draft.related?.rateSource;
 const nis=related.draft.related?.nisSource;
 return text+(source?'\n\n'+goalMarketEvidenceText(source):'')+(nis?'\n\n'+nisEvidenceText(nis):'');
}
