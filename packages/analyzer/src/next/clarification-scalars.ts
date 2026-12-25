import {assertClosedSchema} from '../closed-schema.ts';
/** Shared scalar role resolver. Complete utterances only; a bare value must
 * have exactly one compatible missing role. Never infer a missing unit. */
import {decisionMetadata,decisionFieldSchema} from './decision-scenario-calculators.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {localLoanRate} from '../loan-rate-literal.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {explicitFormulaOperation} from './explicit-decision-calculator.ts';
import {foldSource} from './source-literals.ts';
import {spokenDurationMonths,spokenMoneyLiteral,spokenPercentLiteral} from './spoken-numbers.ts';
export type ScalarEdit={field:string;op:'set';value:string|number|boolean;quote:string};
const aliases:Record<string,string[]>={
 monthlyCashExpensesRubles:['кассовые ежемесячные расходы','кассовые расходы в месяц'],monthlyOtherCommitmentsRubles:['дополнительные обязательства в месяц'],deliveryRubles:['стоимость доставки'],replacementRubles:['стоимость замены'],taxiRubles:['такси в месяц'],transitRubles:['проездной в месяц'],residualTaxiRubles:['оставшееся такси в месяц'],reserveTargetRubles:['взнос в резерв'],goalTargetRubles:['взнос на цель'],fixedFeeRubles:['фиксированная комиссия'],minimumFeeRubles:['минимальная комиссия','минимум'],maximumFeeRubles:['максимальная комиссия','максимум','ограничение на одну операцию','ограничение'],actualFeeRubles:['фактическая комиссия'],weeklyCount:['доставок в неделю'],weeks:['недель'],percentA:['первый процент'],percentB:['второй процент'],percentC:['третий процент'],
 principalRubles:['сумма кредита','сумма займа','сумма вклада','сумма депозита','основной долг','начальная сумма','сумма'],
 targetRubles:['целевая сумма','сумма цели','цель'],initialRubles:['накопления','уже накоплено','накоплено','начальный капитал','начальный остаток','начальная сумма'],
 priceRubles:['стоимость покупки','цена покупки','цена'],downPaymentRubles:['первоначальный взнос'],
 monthlyIncomeRubles:['ежемесячные доходы','ежемесячный доход','доход в месяц','зарплата','зп','чистый доход'],
 leisureRubles:['отдых','на отдых','сумма на отдых'],
 operandARubles:['a','операнд a'],operandBRubles:['b','операнд b'],operandACount:['a','операнд a'],operandBCount:['b','операнд b'],formulaOperation:['формула'],formulaName:['название показателя'],
 monthlyExpensesRubles:['обязательные месячные расходы','расходы','ежемесячные расходы','расходы в месяц','расходы на жизнь','обязательные расходы'],
 monthlyAdditionRubles:['ежемесячное пополнение','пополнение в месяц','ежемесячный взнос','пополнение'],
 monthlyPaymentRubles:['ежемесячный платеж','платеж в месяц'],monthlyBudgetRubles:['бюджет на месяц'],
 availableRubles:['доступная сумма','доступно'],reserveRubles:['сохраняемый резерв','резерв'],
 annualRatePercent:['ставка кредита','ставка вклада','ставка накоплений','годовая ставка','процентная ставка','ставка','под'],months:['срок кредита','срок вклада','срок накопления','срок','горизонт','на'],
 reserveMonths:['срок резерва','запас','горизонт резерва'],capitalization:['капитализация'],
 payment:['тип платежа','схема платежей','схема'],currentRatePercent:['текущая ставка'],newRatePercent:['новая ставка'],
 currentMonths:['оставшийся срок'],newMonths:['новый срок'],baseRubles:['сумма операции','исходная сумма','сумма'],percent:['процент комиссии','процент'],
 feesRubles:['комиссия','комиссии','издержки'],taxRubles:['налог','сумма налога'],
 paidInterestRubles:['выплачено','выплачено процентов','уже выплаченные проценты','ранее выплаченные проценты'],closeRatePercent:['ставка при закрытии','ставка пересчета','ставка при досрочном закрытии'],
 openingDate:['дата открытия','открытие'],maturityDate:['дата окончания','плановое окончание'],closingDate:['дата закрытия','дата досрочного закрытия'],dayBasis:['база дней','дневная база','база начисления'],
 netReturnPercent:['чистая доходность','номинальная доходность'],inflationPercent:['инфляция'],changePercent:['изменение стоимости'],
 incomeDropPercent:['снижение дохода'],elapsedMonths:['прошедший срок','прошло'],earlyRatePercent:['ставка при закрытии'],
 earlyCapitalization:['капитализация при закрытии'],cashRubles:['доступная сумма','доступно'],depositRatePercent:['ставка вклада'],
 currentRentRubles:['прежняя аренда','текущая аренда'],newRentRubles:['новая аренда'],
 upfrontFeesRubles:['разовые комиссии','разовые расходы'],monthlyInsuranceRubles:['ежемесячная страховка','страховка в месяц'],
 statementRubles:['сумма выписки','по выписке'],alreadyPaidRubles:['уже внесено','уже оплачено'],
 premiumRubles:['страховая премия','премия'],insuredLimitRubles:['страховой лимит','лимит'],deductibleRubles:['франшиза'],
 lossRubles:['убыток','ущерб'],deductibleKind:['вид франшизы'],incomeRubles:['доход'],exemptionRubles:['необлагаемая сумма'],
 depositPayoutRubles:['выплаты по вкладу'],depositCostsRubles:['расходы по вкладу'],bondPayoutRubles:['выплаты по облигациям'],
 bondCostsRubles:['расходы по облигациям'],daysBefore:['до изменения'],daysAfter:['после изменения'],yearDays:['база','дней в году'],
 asOf:['на дату','начиная с'],through:['по дату'],graceThrough:['оплатить до'],rounding:['округление'],
 purchaseDate:['дата покупки'],exitDate:['дата выхода'],quantity:['количество','число бумаг'],
 nominalRubles:['номинал','оставшийся номинал'],purchasePricePercent:['чистая цена покупки'],
 exitPricePercent:['чистая цена выхода'],purchaseAccruedRubles:['нкд при покупке'],exitAccruedRubles:['нкд при выходе'],
 entryFeesRubles:['комиссия покупки'],exitFeesRubles:['комиссия выхода'],referencePricePercent:['базовая чистая цена'],
 priceDropPercent:['падение цены'],recoveryPercent:['возмещение при дефолте'],
 couponTaxPercent:['условный налог с купонов'],capitalTaxPercent:['условный налог с результата'],
 annualFeePercent:['годовая комиссия'],taxYear:['налоговый год'],residency:['статус','налоговый статус'],
 eligibleInterestRubles:['учитываемые проценты по всем банкам'],eligibleCarryoverRubles:['применимый остаток превышения'],
 appliedDeductionRubles:['подтвержденный применимый вычет'],withheldRubles:['удержано по этой базе'],
 otherAggregateBaseRubles:['прочая соответствующая налоговая база','прочая налоговая база по пункту 6 статьи 210'],
 exitKind:['выход'],planCoverage:['полнота плана'],
};
// Qualified aliases have financial roles, not just matching scalar types.
const loanRoles=['loan','loan_term','loan_capacity','secured_loan','refinance','deposit_or_prepay','loan_budget'];
const depositRoles=['deposit','deposit_net','deposit_early_close','deposit_bond','deposit_contract_daily','deposit_contract_monthly'];
const savingRoles=['savings_goal','goal_term','savings_schedule','bonus_goal','goal_budget_gap'];
// Explicit noun-object inflections are still the same financial role.
function aliasForms(label:string){
 const forms=[label];
 const accusative=label.replace(/^(?:(годовая|процентная|целевая|начальная|доступная|текущая|новая|прежняя|ежемесячная|необлагаемая) )?(сумма|ставка|аренда|страховка|комиссия|цена|франшиза|премия)(?=$| )/u,(_match,adj:string|undefined,noun:string)=>(adj?adj.replace(/ая$/u,'ую')+' ':'')+noun.replace(/а$/u,'у').replace(/я$/u,'ю'));
 if(accusative!==label)forms.push(accusative);
 return forms;
}
function aliasAllowed(calculator:string|undefined,field:string,label:string){
 if(!calculator)return true;
 if(decisionMetadata(calculator)?.fields[field]?.includes(label))return true;
 if(['сумма кредита','сумма займа','срок кредита','ставка кредита','основной долг'].includes(label))return loanRoles.includes(calculator);
 if(['сумма вклада','сумма депозита','срок вклада','ставка вклада'].includes(label))
  return depositRoles.includes(calculator)||calculator==='deposit_or_prepay'&&field==='depositRatePercent';
 if(['срок накопления','ставка накоплений'].includes(label))return savingRoles.includes(calculator);
 return true;
}
export function scalarValue(field:string,literal:string,explicit:boolean):ScalarEdit['value']|null{
 if(field==='maximumFeeRubles'&&explicit&&/^(?:нет|без ограничения|без максимума)$/u.test(literal))return 'none';
 if(field==='monthlyExpensesRubles'&&explicit)literal=literal.replace(/ в месяц$/u,'');
 if(field==='formulaOperation')return explicitFormulaOperation(literal);
 if(field==='formulaName')return explicit&&/^"[^"\r\n]{1,120}"$/u.test(literal)?literal.slice(1,-1):null;
 if(field==='operandACount'||field==='operandBCount'){const m=/^(\d{1,10})\s*(?:операци(?:й|я|и)|шт\.?)$/u.exec(literal);return m&&Number(m[1])<=1000000000?Number(m[1]):null;}
 if(field==='operandARubles'||field==='operandBRubles'){
  if(!/(?:руб(?:лей|ля|ль)?\.?|₽)$/u.test(literal))return null;
  try{const n=BigInt(parseMoneyLiteral(literal)),a=n<0n?-n:n;return a<=1000000000000000n?(n<0n?'-':'')+(a/100n).toString()+(a%100n?'.'+(a%100n).toString().padStart(2,'0'):''):null;}catch{return null;}
 }
 if(field.endsWith('Rubles')){
  if(field==='monthlyAdditionRubles'&&(/^(?:без (?:ежемесячных |дополнительных )?пополнений|пополнений (?:нет|не будет))$/u.test(literal)||explicit&&/^(?:нет|не будет)$/u.test(literal)))return '0';
  const spoken=spokenMoneyLiteral(literal,explicit);
  if(spoken!==null)literal=spoken;
  if(!explicit&&!/^\d[\d ,.]*\s*(?:[кk]|тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*|руб(?:лей|ля|ль)?\.?|р\.?|₽)$/u.test(literal))return null;
  try{const n=BigInt(parseMoneyLiteral(literal.replace(/(?<=\d)\s*[кk]$/u,' тыс')));return n<0n||n>1000000000000000n?null:(n/100n).toString()+(n%100n?'.'+(n%100n).toString().padStart(2,'0'):'');}catch{return null;}
 }
 if(['weeklyCount','weeks'].includes(field)){
  const match=/^(\d{1,4})(?: (?:недел\p{L}*|раз|достав\p{L}*))?$/u.exec(literal),n=match?Number(match[1]):NaN;return Number.isSafeInteger(n)&&n>=(field==='weeks'?1:0)&&n<=(field==='weeks'?520:1000)?n:null;
 }
 if(field==='percent'||field.endsWith('Percent')||['percentA','percentB','percentC'].includes(field)){
  // The field's declared schema still validates signed/unsigned values.
  const sign=/^(?:минус |[-−])/u.exec(literal),unsigned=literal.slice(sign?.[0].length??0),rate=localLoanRate(unsigned)??localLoanRate(spokenPercentLiteral(unsigned)??'');
  if(sign&&!['netReturnPercent','inflationPercent','changePercent'].includes(field))return null;
  return rate===null?null:sign?'-'+rate:rate;
 }
 if(field==='months'||field.endsWith('Months')){
  const term=explicit?literal.replace(/^на\s+/u,''):literal;
  const m=/^(\d{1,3})\s*(месяц(?:а|ев|ам|ем|ами|у)?|мес\.?|год(?:а|ам|ами|у)?|лет)$/u.exec(term);
  const n=m?Number(m[1])*(m[2]!.startsWith('мес')?1:12):spokenDurationMonths(term);
  return n!==null&&n>=1&&n<=600?n:null;
 }
 if(field==='capitalization'||field==='earlyCapitalization'){
  if(/^(?:с (?:ежемесячной )?капитализацией)$/u.test(literal)||explicit&&/^(?:да|ежемесячная|ежемесячно)$/u.test(literal))return true;
  if(literal==='без капитализации'||explicit&&literal==='нет')return false;
 }
 if(field==='payment'){
  if(/^(?:аннуитетный|аннуитетная)(?: платеж)?$/u.test(literal))return 'annuity';
  if(/^(?:дифференцированный|дифференцированная)(?: платеж)?$/u.test(literal))return 'differentiated';
 }
 if(['daysBefore','daysAfter','yearDays'].includes(field)){
  const match=/^(\d{1,4})\s*(?:день|дня|дней)$/u.exec(literal),n=match?Number(match[1]):explicit&&field==='yearDays'&&/^(365|366)$/u.test(literal)?Number(literal):null;
  return n!==null&&n>=0&&n<=3660&&(field!=='yearDays'||n===365||n===366)?n:null;
 }
 if(field==='dayBasis')return /^act\s*\/\s*365(?: fixed)?$/u.test(literal)?'act365':/^act\s*\/\s*act$/u.test(literal)?'actact':null;
 if(['openingDate','maturityDate','closingDate'].includes(field)){
  const ru=/^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(literal);
  if(ru)literal=ru[3]+'-'+ru[2]+'-'+ru[1];
 }
 if(['asOf','through','graceThrough','purchaseDate','exitDate','openingDate','maturityDate','closingDate'].includes(field)&&/^\d{4}-\d{2}-\d{2}$/u.test(literal)){
  const d=new Date(literal+'T00:00:00Z');
  return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===literal?literal:null;
 }
 if(field==='rounding')return literal==='до копеек'||literal==='до копейки'?'kopeck':literal==='до рубля'||literal==='до рублей'?'ruble':null;
 if(field==='deductibleKind')return literal==='условная'?'conditional':literal==='безусловная'?'unconditional':null;
 if(field==='taxYear')return explicit&&/^20\d{2}$/u.test(literal)?Number(literal):null;
 if(field==='quantity'){const match=/^(\d{1,8})(?:\s+(?:шт\.?|бумаг|облигаций))?$/u.exec(literal);return match&&(explicit||literal!==match[1])&&Number(match[1])>0?Number(match[1]):null;}
 if(field==='residency')return /^(?:налоговый )?резидент рф$/u.test(literal)?'resident':/^(?:налоговый )?нерезидент рф$/u.test(literal)?'nonresident':null;
 if(field==='exitKind')return literal==='продажа'?'sale':literal==='погашение'?'redemption':null;
 if(field==='planCoverage')return literal==='частичный'?'partial':literal==='все события указаны'?'declared_complete':null;
 return null;
}

/** Exact value identity also handles signed rates without float coercion. */
export function sameScalar(field:string,a:unknown,b:unknown){
 if(typeof a==='string'&&typeof b==='string'&&/(?:Rubles|Percent)$|^percent$/u.test(field)){
  try{
   const canonical=(s:string)=>{const negative=s.startsWith('-');const n=BigInt(calculatorRublesMinor(negative?s.slice(1):s));return negative?-n:n;};
   return canonical(a)===canonical(b);
  }catch{/* Non-scalar or invalid literal: exact identity only. */}
 }
 return JSON.stringify(a)===JSON.stringify(b);
}
const correction=/^(?:(?:а )?(?:теперь|если)|исправь(?:те)?|измени(?:те)?|поменяй(?:те)?|замени(?:те)?|добавь(?:те)?|поправка|на самом деле)[:, ]+/u;
export function scalarCorrectionSignal(question:string){const q=foldSource(question);return correction.test(q)||/^не\s+.+?,\s*а\s+/u.test(q);}
type Candidate={field:string;value:ScalarEdit['value']};
/** Preserve a contrast pair as one clause instead of treating its negated
 * value as an independent answer. All other clauses must be consumed. */
function scalarClauses(body:string):string[]|null{
 const parts:string[]=[];let start=0,join=false;
 const append=(segment:string)=>{
  const part=segment.trim();if(!part)return false;
  if(join)parts[parts.length-1]+=', а '+part;else parts.push(part);
  return true;
 };
 for(const match of body.matchAll(/;\s*|,\s+(?:[аи]\s+)?|\s+[аи]\s+|\s+(?=но\s+)/gu)){
  if(!append(body.slice(start,match.index)))return null;
  const last=parts.at(-1)!;
  join=/(?:^|[\s,])а\s*$/u.test(match[0])&&/(?:^|\s)не\s+\S/u.test(last)&&!last.includes(', а ');
  start=match.index!+match[0].length;
 }
 return append(body.slice(start))&&parts.length<=8?parts:null;
}
/** Registered fields use exactly the same typed parser as clarification,
 * corrections and initial labelled inputs. Special enum meanings are explicit. */
export function registeredScalarValue(calculator:string|undefined,field:string,literal:string,explicit:boolean):ScalarEdit['value']|null{
 const meta=calculator?decisionMetadata(calculator):undefined;
 if(!meta||!calculator)return scalarValue(field,literal,explicit);
 const schema=decisionFieldSchema(calculator,field) as {type?:string;enum?:unknown[]}|undefined;
 if(!schema)return null;
 const labels=meta.enumLabels?.[field];
 let value:ScalarEdit['value']|null=labels&&Object.hasOwn(labels,literal)?labels[literal]!:scalarValue(field,literal,explicit);
 if(value===null&&schema.type==='integer'&&field!=='months'&&!field.endsWith('Months')){
  const m=/^(\d{1,4})\s*(?:день|дня|дней)$/u.exec(literal);
  if(m)value=Number(m[1]);
  else if(explicit&&/^\d{1,4}$/u.test(literal))value=Number(literal);
 }
 if(value===null)return null;
 try{assertClosedSchema(value,schema);return value;}catch{return null;}
}
function scalarContrast(field:string,literal:string,explicit:boolean,calculator?:string){
 const m=/^не\s+(.+?),\s*а\s+(.+)$/u.exec(literal);
 if(!m)return null;
 const old=registeredScalarValue(calculator,field,m[1]!,explicit),value=registeredScalarValue(calculator,field,m[2]!,explicit);
 return old===null||value===null||sameScalar(field,old,value)?null:{old,value};
}
/** A bounded unique matching of clauses to fields. Named fields can resolve
 * otherwise ambiguous bare values regardless of word order. Never choose a
 * positional interpretation when two complete assignments remain possible. */
function uniqueAssignment(candidates:Candidate[][]):Candidate[]|null{
 if(candidates.some(c=>!c.length))return null;
 const order=candidates.map((_,i)=>i).sort((a,b)=>candidates[a]!.length-candidates[b]!.length);
 const used=new Set<string>(),assignment:Candidate[]=[],solutions:Candidate[][]=[];let visits=0;
 function visit(depth:number){
  if(solutions.length>1||++visits>2048)return;
  if(depth===order.length){solutions.push([...assignment]);return;}
  const index=order[depth]!;
  for(const candidate of candidates[index]!){
   if(used.has(candidate.field))continue;
   assignment[index]=candidate;used.add(candidate.field);visit(depth+1);used.delete(candidate.field);
   if(solutions.length>1||visits>2048)return;
  }
 }
 visit(0);
 return visits<=2048&&solutions.length===1?solutions[0]!:null;
}
export type ScalarResolution={kind:'resolved';edits:ScalarEdit[]}|{kind:'conflict'}|{kind:'unrecognized'};
/** Distinguish a fully understood but inconsistent reply from a reply that
 * needs semantic interpretation. A conflict is not permission to guess. */
export function resolveScalarClarification(question:string,fields:readonly string[],missing:readonly string[],known?:Readonly<Record<string,unknown>>,calculator?:string):ScalarResolution{
 const q=foldSource(question).replace(/^без ии[.!?;,:]\s*/u,'').replace(/[.!?]+$/u,'').trim();
 const unknown:ScalarResolution={kind:'unrecognized'},conflict:ScalarResolution={kind:'conflict'};
 if(!q||q.length>1000)return unknown;
 const globalCorrection=correction.exec(q);
 let body=globalCorrection?q.slice(globalCorrection[0].length):q;
 body=body.replace(/(?:[,;]\s*|\s+)(?:остальные условия (?:те же|оставь|сохрани)|остальное (?:оставь|не меняй))$/u,'');
 const alternative=/\s+или\s+/u.test(body);
 const clauses=scalarClauses(alternative?body.replace(/\s+или\s+/gu,'; '):body);if(!clauses)return unknown;
 const candidates:Candidate[][]=[];let blocked=false;
 // A contrast can update a *named*, unit-checked existing input alongside an answer
 // to the current clarification. Never treat a free-standing "но" or a bare number
 // as permission to overwrite a stored value. The entire utterance must match.
 let hasContrastEdit=false;
 for(const [index,raw] of clauses.entries()){
  const contrastEdit=index>0&&missing.length>0&&/^но\s+/u.test(raw);
  if(contrastEdit)hasContrastEdit=true;
  let clause=(contrastEdit?raw.replace(/^но\s+/u,''):raw).replace(/^(?:а|и)\s+/u,'').trim();
  const localCorrection=correction.exec(clause);
  if(localCorrection)clause=clause.slice(localCorrection[0].length);
  const labels=[...new Set(fields)].flatMap(field=>((calculator?decisionMetadata(calculator)?.fields[field]:undefined)??aliases[field]??[]).flatMap(role=>aliasForms(role).map(label=>({field,label,role})))).filter(({label})=>clause.startsWith(label+' ')||clause.startsWith(label+':')||clause.startsWith(label+'=')).sort((a,b)=>b.label.length-a.label.length);
  const names=labels.filter(l=>l.label.length===labels[0]?.label.length);
  let options:Candidate[]=[],recognized=false;
  if(names.length)for(const {field,label,role} of names){
   let literal=clause.slice(label.length).replace(/^\s*[:=]?\s*/u,'');
   const inlineCorrection=correction.exec(literal);
   if(inlineCorrection)literal=literal.slice(inlineCorrection[0].length);
   if(calculator==='fee_tariff_bounded'&&field==='maximumFeeRubles')literal=literal.replace(/ на одну операцию$/u,'');
   literal=literal.replace(/^(?:будет|составит|составляет|равен|равна|равно)\s+/u,'').replace(/^на\s+/u,'');
   const contrast=scalarContrast(field,literal,true,calculator),value=contrast?.value??registeredScalarValue(calculator,field,literal,true);
   if(value===null){
    // A negated alternative with two valid literals is understood even
    // when the proposed replacement equals the negated value.
    const pair=/^не\s+(.+?),\s*а\s+(.+)$/u.exec(literal);
    if(pair&&registeredScalarValue(calculator,field,pair[1]!,true)!==null&&registeredScalarValue(calculator,field,pair[2]!,true)!==null)recognized=true;
    continue;
   }
   recognized=true;
   if(!aliasAllowed(calculator,field,role))continue;
   if(contrast&&known&&known[field]!==undefined&&!sameScalar(field,known[field],contrast.old))continue;
   if(!missing.includes(field)&&!globalCorrection&&!localCorrection&&!inlineCorrection&&!contrast&&!contrastEdit&&
      (!known||known[field]!==undefined&&!sameScalar(field,known[field],value)))continue;
   options.push({field,value});
  }
  else for(const field of [...new Set(fields)]){
   const contrast=scalarContrast(field,clause,false,calculator);
   if(contrast){
    if(missing.includes(field)||known&&known[field]!==undefined&&sameScalar(field,known[field],contrast.old)){
     recognized=true;
     if(!known||known[field]===undefined||sameScalar(field,known[field],contrast.old))options.push({field,value:contrast.value});
    }
    continue;
   }
   const value=registeredScalarValue(calculator,field,clause,false);
   if(value===null)continue;
   if(missing.includes(field)){recognized=true;options.push({field,value});}
   // A bare repeated value in a reply must never be treated as an
   // unrequested change to a confirmed field. Keep it as a conflict
   // when another typed clause establishes that this is a scalar reply.
   else if(clauses.length>1)recognized=true;
  }
  if(!recognized)return unknown;
  if(!options.length)blocked=true;
  candidates.push(options.filter((candidate,i)=>!options.slice(0,i).some(other=>other.field===candidate.field&&sameScalar(candidate.field,other.value,candidate.value))));
 }
 if(blocked||alternative)return conflict;
 const assignment=uniqueAssignment(candidates);
 if(hasContrastEdit&&(!assignment||!assignment.some(entry=>missing.includes(entry.field))))return conflict;
 return assignment?{kind:'resolved',edits:assignment.map(candidate=>({...candidate,op:'set' as const,quote:question.trim()}))}:conflict;
}
export function scalarClarificationEdits(question:string,fields:readonly string[],missing:readonly string[],known?:Readonly<Record<string,unknown>>,calculator?:string):ScalarEdit[]|null{
 const result=resolveScalarClarification(question,fields,missing,known,calculator);
 return result.kind==='resolved'?result.edits:null;
}
