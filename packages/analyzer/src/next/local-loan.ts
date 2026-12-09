import {calculatorRublesMinor,parseCalculatorInput,uniformPrepaymentStrategy} from '../calculators.ts';
import type {LoanInput} from '../calculators.ts';
import {localLoanTerms,localLoanRate,localLoanMonths} from '../local-plan.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {intentVersion} from './intent.ts';
import type {Binding,CalculationParameters,SimpleIntent} from './intent.ts';
import type {LoanTask,State} from './tasks.ts';
import {compositionPendingTarget} from './tasks.ts';
import {resolveLexeme} from './lexicon.ts';
import {chartTarget,paymentChoice} from './source-intent.ts';
import {foldSource} from './source-literals.ts';
import {contextualRate} from './contextual-rate.ts';
import {explicitNewTaskBody,freshTaskParsingState} from './independent-composition.ts';
import {stripLoanCapitalization,ordinaryLoanTreatment,interestTreatmentField} from './loan-interest-treatment.ts';

type LoanEdit=Extract<CalculationParameters,{calculator:'loan'}>['edits'][number];
const frame={version:intentVersion} as const;
const keep={mode:'continue',conditions:'pin'} as const;
const newLoan={mode:'new'} as const;
function calculation(binding:Binding,edits:LoanEdit[],format:'auto'|'chart'='auto'):SimpleIntent{
 return {...frame,action:'calculate',binding,parameters:{calculator:'loan',edits},presentation:{format,detail:'normal'}};
}
function exactPayment(phrase:string):LoanInput['payment']|null{
 const word=resolveLexeme('payment',phrase);
 return word.status==='known'&&(word.key==='annuity'||word.key==='differentiated')?word.key:null;
}
function sameTerms(a:LoanInput,b:LoanInput){
 const changedFields=(input:LoanInput)=>JSON.stringify([
  calculatorRublesMinor(input.principalRubles),calculatorRublesMinor(input.annualRatePercent),input.months,
  input.prepayments??[],input.rateChanges??[],
 ]);
 return changedFields(a)===changedFields(b);
}
const monthOrdinals='первого второго третьего четвертого пятого шестого седьмого восьмого девятого десятого одиннадцатого двенадцатого тринадцатого четырнадцатого пятнадцатого шестнадцатого семнадцатого восемнадцатого девятнадцатого двадцатого'.split(' ');
const locativeMonths='первом втором третьем четвертом пятом шестом седьмом восьмом девятом десятом одиннадцатом двенадцатом тринадцатом четырнадцатом пятнадцатом шестнадцатом семнадцатом восемнадцатом девятнадцатом двадцатом'.split(' ');
function loanMonth(literal:string){return Number.parseInt(literal,10)||Math.max(monthOrdinals.indexOf(literal),locativeMonths.indexOf(literal))+1;}
export const asksForLoanOverpaymentDifference=(question:string)=>
 /(?:^|[.;] )(?:посчитай|рассчитай|покажи) оба вида платежей и разницу (?:в )?переплат[ые]$/u.test(foldSource(question).replace(/[.!?]+$/u,''));
function extraRubles(literal:string){
 try{
  const minor=BigInt(parseMoneyLiteral(literal));
  return minor>0n&&minor<=1_000_000_000_000_000n?String(minor/100n)+'.'+String(minor%100n).padStart(2,'0'):null;
 }catch{return null;}
}
function previousPrepaymentPair(state:State,active:LoanTask){
 const [earlier,later]=state.history.slice(-2);
 if(earlier?.kind!=='loan'||later?.handle!==active.handle||earlier.results.length!==1||active.results.length!==1)return null;
 const a=earlier.results[0]!.input,b=active.results[0]!.input;
 const first=uniformPrepaymentStrategy(a),second=uniformPrepaymentStrategy(b);
 if(!first||!second||first===second||a.payment!==b.payment)return null;
 const withSameStrategy={...a,prepayments:a.prepayments!.map(event=>({...event,strategy:second}))};
 return sameTerms(withSameStrategy,b)?[earlier.handle,active.handle]:null;
}
/** A complete literal or an unambiguous reply to this chat's active loan. */
export function localLoanIntent(question:string,state:State):SimpleIntent|null{
 const fresh=explicitNewTaskBody(question);
 if(fresh!==null){
  const result=localLoanIntent(fresh,freshTaskParsingState(state));
  return result?.binding.mode==='new'?result:null;
 }
 const quote=question.trim();
 if(!quote||quote.length>1000)return null;
 const phrase=foldSource(quote).replace(/[?!.]+$/u,'').trimEnd();
 if(state.pending?.draft.kind==='loan'&&state.pending.draft.unresolvedFields?.includes(interestTreatmentField)&&ordinaryLoanTreatment(quote))return calculation({mode:'answer',clarification:state.pending.handle,option:null},[]);
 // A clearly specified duration alone opens a normal loan draft.
 const partial=/^(?:(?:посчитай|рассчитай) )?кредит(?: на)? (\d{1,3} (?:лет|года?|месяц(?:а|ев)?))(?: (аннуитетный|дифференцированный))?$/u.exec(phrase);
 if(partial){
  const months=localLoanMonths(partial[1]!),payment=partial[2]?exactPayment(partial[2]):null;
  if(months!==null&&months>=1&&months<=600)return calculation(newLoan,[{field:'months',op:'set',value:months,quote},...(payment?[{field:'payment',op:'set',value:payment,quote} as const]:[])]);
 }
 // Amount and duration can be explicit while interest is absent. Zero below
 // is a parser placeholder only; it is never emitted as a supplied rate.
 const partialTerms=/^(?:(?:посчитай|рассчитай) )?кредит (.+?) на (\d{1,3}|один|два|три|четыре|пять|шесть|семь|восемь|девять|десять)?\s*(лет|года?|месяц(?:а|ев)?)$/u.exec(phrase);
 if(partialTerms){
  const terms=localLoanTerms('кредит '+partialTerms[1]+' под 0% на '+(partialTerms[2]??'1')+' '+partialTerms[3]);
  if(terms&&terms.months>=1&&terms.months<=600&&BigInt(calculatorRublesMinor(terms.principalRubles))>0n)
   return calculation(newLoan,[{field:'principalRubles',op:'set',value:terms.principalRubles,quote},{field:'months',op:'set',value:terms.months,quote}]);
 }
 const installment=/^(?:(?:посчитай|рассчитай) )?(?:беспроцентную рассрочку|беспроцентная рассрочка) (?:на )?(.+?) на (.+)$/u.exec(phrase);
 const personal=/^(?:посчитай|рассчитай) (?:график возврата )?личного долга (.+?) без процентов на (.+)$/u.exec(phrase);
 const noInterest=installment??personal;
 const withoutRate=/^(.+?) на (\d{1,3}|один|два|три|четыре|пять|шесть|семь|восемь|девять|десять) (лет|года?|месяц(?:а|ев)?)\s*[—–-]\s*(?:посчитай|рассчитай) кредит,? ставку (?:пока )?не знаю$/u.exec(phrase);
 if(withoutRate){
  const terms=localLoanTerms('кредит '+withoutRate[1]+' под 0% на '+withoutRate[2]+' '+withoutRate[3]);
  if(terms&&terms.months>=1&&terms.months<=600&&BigInt(calculatorRublesMinor(terms.principalRubles))>0n)
   return calculation(newLoan,[{field:'principalRubles',op:'set',value:terms.principalRubles,quote},{field:'months',op:'set',value:terms.months,quote}]);
 }
 const both=asksForLoanOverpaymentDifference(quote);
 const scheduled=/^(.+?)[.;] в(?:о)? (\d{1,3}(?:-м)?|[а-я]+) месяце (?:досрочно(?: внесу| погашу)?|внесу досрочно) (.+?) с (сокращением срока|уменьшением платежа)$/u.exec(phrase);
 const [principal,rate,duration,...extra]=scheduled?.[1]?.split(/, +/u)??[];
 const scheduledTerms=principal&&rate&&duration&&!extra.length&&localLoanRate(rate)!==null&&localLoanMonths(duration)!==null?
  principal.replace(/(^| )кредит: /u,'$1кредит ')+' под '+rate+' на '+duration:scheduled?.[1];
 const base=both?phrase.replace(/^(?:условный кредит[:,]? (?:беру )?)/u,'кредит ').replace(/[.;] (?:посчитай|рассчитай|покажи) оба вида платежей и разницу (?:в )?переплат[ые]$/u,''):
  scheduledTerms??quote.replace(/[?!.]\s+(?:сколько платить (?:каждый месяц|в месяц)|какой ежемесячный платеж)[?!.]*$/iu,'');
 const terms=localLoanTerms(noInterest?'кредит '+noInterest[1]+' под 0% на '+noInterest[2]+' аннуитетный':stripLoanCapitalization(base)??base,exactPayment);
 if(terms){
  let prepayments:LoanInput['prepayments'];
  if(scheduled){
   const month=loanMonth(scheduled[2]!),amountRubles=extraRubles(scheduled[3]!);
   if(month<1||month>terms.months||amountRubles===null)return null;
   prepayments=[{month,amountRubles,strategy:scheduled[4]==='сокращением срока'?'reduce_term':'reduce_payment'}];
  }
  try{parseCalculatorInput({kind:'loan',...terms,payment:terms.payment??'annuity',...(prepayments?{prepayments}:{})});}catch{return null;}
  return calculation(newLoan,[
   {field:'principalRubles',op:'set',value:terms.principalRubles,quote},
   {field:'annualRatePercent',op:'set',value:terms.annualRatePercent,quote},
   {field:'months',op:'set',value:terms.months,quote},
   ...(!both&&terms.payment?[{field:'payment',op:'set',value:terms.payment,quote} as const]:[]),
   ...(prepayments?[{field:'prepayments',op:'set',value:prepayments,quote} as const]:[]),
  ]);
 }
 if(state.running||state.failure)return null;
 const pending=state.pending,active=state.history.find(t=>t.handle===state.active);
 const pinnedChoice=/^(.+?) с теми же (?:вводными|условиями)$/u.exec(phrase);
 const payment=paymentChoice(quote)??(pinnedChoice?paymentChoice(pinnedChoice[1]!):null);
 if(pending){
  if(pending.draft.kind!=='loan')return null;
  const {input,unresolvedFields}=pending.draft;
  if(unresolvedFields?.length)return null;
  const binding={mode:'answer',clarification:pending.handle,option:null} as const;
  if(payment)return calculation(binding,[{field:'payment',op:'set',value:payment.payment,quote:payment.quote}]);
  if(input.annualRatePercent===undefined&&input.principalRubles!==undefined&&input.months!==undefined){
   const rate=localLoanRate(phrase.replace(/^(?:ставка|под) /u,''));
   if(rate!==null)return calculation(binding,[{field:'annualRatePercent',op:'set',value:rate,quote}]);
  }
  if(input.months===undefined&&input.principalRubles!==undefined&&input.annualRatePercent!==undefined){
   const months=localLoanMonths(phrase.replace(/^(?:срок|на) /u,''));
   if(months!==null&&months>=1&&months<=600)return calculation(binding,[{field:'months',op:'set',value:months,quote}]);
  }
  return null;
 }

 const chart=chartTarget(quote,state);
 if(chart&&!chart.loan.unresolvedFields?.length)
  return calculation({mode:'reference',handle:chart.loan.handle,conditions:'pin'},chart.both?[{field:'payment',op:'clear'}]:[],'chart');
 if(active?.kind!=='loan')return null;
 const comparePrepayments=/^сравни (?:сокращение|уменьшение) срока и (?:(?:снижение|уменьшение) )?платежа(?: по процентам)?$/u.test(phrase);
 if(comparePrepayments){
  const scenarios=previousPrepaymentPair(state,active);
  if(scenarios)return {...frame,action:'compare',binding:newLoan,parameters:{scenarios,criterion:'interest',objective:'min'},
   presentation:{format:'auto',detail:'normal'}};
  return null;
 }
 if(active.unresolvedFields?.length)return null;
 const pinnedPayment=/^(?:сделай|оставь|выбери|переключи на) (аннуитетный|дифференцированный)(?: платеж)?(?: и|[.,]) (?:больше ничего не меняй|остальные условия сохрани)$/u.exec(phrase);
 const scheme=pinnedPayment?exactPayment(pinnedPayment[1]!):payment?.payment;
 if(scheme)return calculation(keep,[{field:'payment',op:'set',value:scheme,quote:payment?.quote??quote}]);
 const single=/^после (\d{1,3}(?:-го)?|[а-я]+) (?:обычного|ежемесячного) платежа (?:отдельно )?внесу (?:еще )?(.+?) в счет долга[.;] прежний (?:обычный|ежемесячный) платеж сохрани(?:[.;] сколько месяцев останется по пересчитанному графику всего от начала кредита)?$/u.exec(phrase);
 if(single&&active.results.length===1&&!active.input.prepayments?.length&&!active.input.rateChanges?.length){
  const month=loanMonth(single[1]!),amountRubles=extraRubles(single[2]!);
  if(month>=1&&month<=active.results[0]!.months&&amountRubles!==null)
   return calculation(keep,[{field:'prepayments',op:'set',value:[{month,amountRubles,strategy:'reduce_term'}],quote}]);
 }
 const recurring=/^(?:(?:посчитай|рассчитай|добавь) )?(?:ежемесячно досрочно по (.+?)|регулярное досрочное погашение по (.+?))(?: (?:в месяц|ежемесячно))?,? (?:с (\d{1,3})(?:-го)? по (\d{1,3})(?:-й)? месяц,? )?после обычного платежа,? (уменьши срок|уменьши платеж)$/u.exec(phrase);
 if(recurring&&!active.input.prepayments?.length){
  const first=recurring[3]?Number(recurring[3]):1,last=recurring[4]?Number(recurring[4]):active.input.months??0;
  const amountRubles=extraRubles(recurring[1]??recurring[2]!);
  if(first>=1&&last>=first&&last<=(active.input.months??0)&&last-first<120&&amountRubles!==null){
    const strategy=recurring[5]==='уменьши срок'?'reduce_term':'reduce_payment';
    const value:NonNullable<LoanInput['prepayments']>=Array.from({length:last-first+1},(_,i)=>({month:first+i,amountRubles,strategy}));
    return calculation(keep,[{field:'prepayments',op:'set',value,quote}]);
  }
 }
 const preserve=/^(?:оставь|сохрани) сумму (?:займа|кредита) и (?:общий )?срок как были[.;] первые (\d{1,3}) месяц(?:а|ев)? оставь из прошлого расчета,? с (\d{1,3}(?:-го)?|[а-я]+) месяца ставка будет (.+?)[.;] пересчитай график (аннуитетных|дифференцированных) платежей$/u.exec(phrase);
 if(preserve&&!active.input.rateChanges?.length&&!active.input.prepayments?.length){
  const month=loanMonth(preserve[2]!),annualRatePercent=localLoanRate(preserve[3]!);
  const scheme=preserve[4]==='аннуитетных'?'annuity':'differentiated';
  const prior=active.results.find(result=>result.input.payment===scheme);
  if(Number(preserve[1])>=1&&month===Number(preserve[1])+1&&prior&&month<=prior.months&&annualRatePercent!==null)
   return calculation(keep,[{field:'payment',op:'set',value:scheme,quote},{field:'rateChanges',op:'set',value:[{month,annualRatePercent}],quote}]);
 }
 const repricing=/^(?:(?:пересчитай(?: кредит)?,? )?если |а если |теперь )?ставка (?:изменится|будет|составит) с (\d{1,3}(?:-го)?|[а-я]+) месяца(?: на)?(?: (.+))?$/u.exec(phrase)
  ?? /^(?:(?:пересчитай(?: кредит)?,? )?если |а если |теперь )?с (\d{1,3}(?:-го)?|[а-я]+) месяца ставка (?:будет|составит) (.+)$/u.exec(phrase);
 if(repricing&&!active.input.rateChanges?.length){
  const month=loanMonth(repricing[1]!);
  const annualRatePercent=repricing[2]?localLoanRate(repricing[2]):null;
  if(month>=1&&month<=(active.input.months??0)&&annualRatePercent!==null)
   return calculation(keep,[{field:'rateChanges',op:'set',value:[{month,annualRatePercent}],quote}]);
 }
 const strategy=active.input.prepayments?.length?
  /^(?:для всех досрочных взносов|с теми же досрочными взносами) (?:уменьши|сократи|снизь) (срок|платеж)$/u.exec(phrase):null;
 if(strategy){
  const value=active.input.prepayments!.map(event=>({...event,strategy:strategy[1]==='срок'?'reduce_term' as const:'reduce_payment' as const}));
  return calculation(keep,[{field:'prepayments',op:'set',value,quote}]);
 }

 const unchangedSchedule=!active.input.prepayments?.length&&!active.input.rateChanges?.length;
 if(unchangedSchedule){
  if(active.input.annualRatePercent!==undefined){
   const next=contextualRate(quote,active.input.annualRatePercent);
   if(next?.kind==='set')return calculation(keep,[{field:'annualRatePercent',op:'set',value:next.value,quote}]);
  }
  const change=phrase.replace(/^(?:а если|теперь|тогда) /u,'');
  const rate=/^(?:ставка|ставку на|со ставкой) (.+?)(?:, (?:все прочее то же|остальное без изменений))?$/u.exec(change);
  const annual=!rate?null:/^нулев(?:ая|ой|ую)(?: ставка)?$/u.test(rate[1]!)?'0':localLoanRate(rate[1]!);
  if(annual!==null)return calculation(keep,[{field:'annualRatePercent',op:'set',value:annual,quote}]);
  const term=/^(?:срок|на) (.+)$/u.exec(change);
  const schemeAndTerm=/^(?:оставь|выбери) (аннуитетный|дифференцированный)(?: платеж)?,? а срок (?:сделай |установи |поставь )?(.+?)(?:[.;] (?:сумму и (?:процент|ставку) не трогай|остальное сохрани))?$/u.exec(phrase);
  const months=term||schemeAndTerm?localLoanMonths(term?.[1]??schemeAndTerm![2]!):null;
  const nextPayment=schemeAndTerm?exactPayment(schemeAndTerm[1]!):null;
  if(months!==null&&months>=1&&months<=600&&nextPayment)
   return calculation(keep,[{field:'payment',op:'set',value:nextPayment,quote},{field:'months',op:'set',value:months,quote}]);
  if(months!==null&&months>=1&&months<=600)return calculation(keep,[{field:'months',op:'set',value:months,quote}]);
 }

 const comparative=/^(?:а )?(?:(?:что|какой из (?:них|этих вариантов)) (?:выгоднее|дешевле)(?: по процентам)?|сравни (?:эти варианты|оба варианта|эти два варианта и объясни,? чего не хватает))$/u.test(phrase);
 const [first,second]=active.results;
 if(comparative&&active.results.length===2&&first&&second&&first.input.payment!==second.input.payment&&sameTerms(first.input,second.input)){
  return {...frame,action:'compare',binding:keep,parameters:{scenarios:[active.handle+'_v1',active.handle+'_v2'],criterion:'interest',objective:'min'},
   presentation:{format:'auto',detail:phrase.includes('чего не хватает')?'detailed':'normal'}};
 }
 return null;
}

/** A saved composed loan accepts only an unambiguous missing field with
 * an explicit unit. Reuse the standalone parsers; no payment or condition
 * change is inferred from a reply to a different question. */
export function localComposedLoanClarification(question:string,state:State):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||pending.draft.kind!=='composed_report'||state.running||state.failure)return null;
 const target=compositionPendingTarget(pending.draft);
 if(!target||target.section.kind!=='pending_loan'&&target.section.kind!=='bound_loan'||target.missing.length!==1)return null;
 const field=target.missing[0],quote=question.trim(),phrase=foldSource(quote).replace(/[.!?]+$/u,'');
 const binding={mode:'answer',clarification:pending.handle,option:null} as const;
 if(field==='annualRatePercent'){
  const literal=phrase.replace(/^(?:ставка[: ]+|под )/u,'');
  if(!/^\d+(?:[.,]\d{1,2})?\s*%(?: годовых)?$/u.test(literal))return null;
  const rate=localLoanRate(literal);
  return rate===null?null:calculation(binding,[{field,op:'set',value:rate,quote}]);
 }
 if(field==='months'){
  const literal=phrase.replace(/^(?:срок[: ]+|на )/u,'');
  if(!/^\d+\s*(?:месяц(?:а|ев)?|год(?:а)?|лет)$/u.test(literal))return null;
  const months=localLoanMonths(literal);
  return months===null||months<1||months>600?null:calculation(binding,[{field,op:'set',value:months,quote}]);
 }
 if(field==='principalRubles'){
  const literal=phrase.replace(/^сумма[: ]+/u,'');
  if(!/^\d[\d ,.]*\s*(?:руб(?:лей|ля|ль)?|₽)$/u.test(literal))return null;
  const principal=extraRubles(literal);
  return principal===null?null:calculation(binding,[{field,op:'set',value:principal,quote}]);
 }
 return null;
}
