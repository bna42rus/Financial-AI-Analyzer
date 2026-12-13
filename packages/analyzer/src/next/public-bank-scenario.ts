import {calculateFinancial} from '../calculators.ts';
import type {CalculatorInput,CalculatorResult} from '../calculators.ts';
import {bankOfferPage,namedOfferBanks} from '../bank-offer-directory.ts';
import {approvedBankPdfs,approvedPdfSourceMatches} from '../bank-pdf-approval.ts';
import type {ApprovedBankPdf} from '../bank-pdf-approval.ts';
import {sourceEvidenceChronology,validSourceDay} from '../financial-sources.ts';
import type {BankOfferRequest,FinancialSourcesResult,PublishedBankTerms} from '../financial-sources.ts';
import {parseQuotedMoney} from '../money-literals.ts';
import {questionQuote} from '../task-literals.ts';
import {canonicalFinancial} from './financial-equality.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {spokenDurationMonths,spokenMoneyLiteral} from './spoken-numbers.ts';
import type {SpecializedEditSubject} from './specialized-edit-schema.ts';

type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
const mortgageProduct=(p:Product)=>p==='secondary_mortgage'||p==='mortgage_refinance'||p==='family_mortgage'||p==='it_mortgage';
const refinanceProduct=(p:Product)=>p==='credit_refinance'||p==='mortgage_refinance';
export type PublicBankScenarioSubject={kind:'bank_offer_scenario';bank:Bank;product:Product;amountQuote:string|null;termQuote:string|null};
type SavingsMovements={contributions:{date:string;amountRubles:string}[];withdrawals:{date:string;amountRubles:string}[]};
type BankConstraints={capitalization?:'none'|'monthly';payment?:'annuity'|'differentiated';restrictedTerms?:true;savingsMovements?:SavingsMovements;newSavingsAccount?:true;savingsBalanceBasis?:'daily'|'monthly_minimum';eligibilityAssumed?:true;
 mortgageValueMinor?:string;rolePrincipalMinor?:string;oldRatePercent?:string;oldMonths?:number;newMonths?:number;upfrontFeesMinor?:string;oldPayment?:'annuity'|'differentiated';oldMonthlyCostsMinor?:string};
export type PublicBankScenario={request:BankOfferRequest & {product:Product};amountMinor:string|null;months:number|null;constraints?:BankConstraints};
export type PublicBankApplication={kind:'missing';message:string}|{kind:'calculation';result:CalculatorResult;terms:PublishedBankTerms};
const productPatterns:Record<Product,RegExp>={
 deposit:/(?<!\p{L})(?:вклад|депозит)\p{L}*/u,
 cash_credit:/(?<!\p{L})(?:кредит\p{L}* наличными|потребительск\p{L}* кредит\p{L}*)/u,
 secondary_mortgage:/ипотек\p{L}*.{0,30}вторич/u,
 savings_account:/накопительн\p{L}*\s+счет\p{L}*/u,
 credit_refinance:/рефинансир\p{L}*\s+(?:(?:потребительск\p{L}*\s+)?кредит\p{L}*(?:\s+наличными)?)/u,
 mortgage_refinance:/рефинансир\p{L}*\s+ипотек\p{L}*/u,
 family_mortgage:/семейн\p{L}*\s+ипотек\p{L}*/u,
 it_mortgage:/(?:(?:ит|it)[ -]ипотек\p{L}*|ипотек\p{L}*\s+для\s+(?:ит|it)[ -]специалист\p{L}*)/u,
};
function bankProductsIn(text:string):Product[]{
 const specific:Product[]=['credit_refinance','mortgage_refinance','family_mortgage','it_mortgage'];
 const selected=specific.filter(p=>productPatterns[p].test(text));
 let rest=text;
 for(const product of selected)rest=rest.replace(new RegExp(productPatterns[product].source,'gu'),' ');
 return [...selected,...(['deposit','cash_credit','secondary_mortgage','savings_account'] as const).filter(p=>productPatterns[p].test(rest))];
}
function publicBankIdentity(question:string){
 const text=foldSource(question);
 if(!/официальн|публичн|опубликован|сайт\p{L}* банк/u.test(text)||
    !/рассчита|посчита|сколько|какой.{0,30}платеж|как\p{L}* доход/u.test(text))return null;
 const banks=namedOfferBanks(text);
 const products=bankProductsIn(text);
 return banks.length===1&&products.length===1?{bank:banks[0]!,product:products[0]!}:null;
}
export function publicBankScenarioSignal(question:string){return publicBankIdentity(question)!==null;}
export function publicBankCalculator(product:Product){return product==='deposit'?'deposit':product==='savings_account'?'savings_account_contract':refinanceProduct(product)?'refinance_contract':'loan';}
export function publicBankScenarioSelection(subject:PublicBankScenarioSubject,question:string):PublicBankScenario{
 const identity=publicBankIdentity(question);
 if(!identity||identity.bank!==subject.bank||identity.product!==subject.product)throw new TypeError('TASK_EVIDENCE_MISSING');
 return bankScenarioInputs(subject.amountQuote,subject.termQuote,question,{request:{kind:'bank_offers',banks:[identity.bank],product:identity.product},amountMinor:null,months:null});
}
export function revisePublicBankScenario(prior:PublicBankScenario,subject:SpecializedEditSubject,question:string):PublicBankScenario{
 const bank=prior.request.banks[0]!,product=prior.request.product;
 if(namedOfferBanks(foldSource(question)).some(other=>other!==bank)||
   bankProductsIn(foldSource(question)).some(other=>other!==product))
  throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
 const fields=new Map<string,string>();
 for(const {field,quotes} of subject.edits){
  if((field!=='amount'&&field!=='term')||fields.has(field)||quotes.length!==1)throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
  fields.set(field,quotes[0]!);
 }
 return bankScenarioInputs(fields.get('amount')??null,fields.get('term')??null,question,prior,true);
}
function bankScenarioInputs(amountQuote:string|null,termQuote:string|null,question:string,prior:PublicBankScenario,pinConstraints=false){
 const amount=amountQuote===null?null:exactScenarioQuote(amountQuote,question);
 const term=termQuote===null?null:exactScenarioQuote(termQuote,question);
 let {amountMinor,months}=prior;
 if(amount!==null){
  if(!/(?:руб\p{L}*\.?|₽|тысяч\p{L}*|миллион\p{L}*|тыс\.?|млн\.?)$/u.test(foldSource(amount)))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
  try{amountMinor=parseQuotedMoney(amount,question);}catch{
   const spoken=spokenMoneyLiteral(foldSource(amount),false);
   if(!spoken||!sourceOccurrences(amount,question).length)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
   amountMinor=parseQuotedMoney(spoken,spoken);
  }
  if(BigInt(amountMinor)<=0n)throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
 }
 if(term!==null){
  if(!sourceOccurrences(term,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  const text=foldSource(term).replace(/^(?:на|сроком на) /u,'');
  const number=/^(\d{1,3}) (месяц(?:а|ев)?|год(?:а)?|лет)$/u.exec(text);
  months=number?Number(number[1])*(number[2]!.startsWith('месяц')?1:12):spokenDurationMonths(text);
  if(!months||months>600)throw new TypeError('TASK_PERIOD_UNSUPPORTED');
 }
 const conditions=bankConstraints(question,prior.request.product);
 if(pinConstraints&&Object.entries(conditions).some(([field,value])=>canonicalFinancial(prior.constraints?.[field as keyof BankConstraints])!==canonicalFinancial(value)))throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
 return {...prior,amountMinor,months,...(!pinConstraints&&Object.keys(conditions).length?{constraints:conditions}:{})};
}
function exactScenarioQuote(quote:string,question:string){
 const literal=questionQuote(quote,question),source=foldSource(question);
 const bounded=/(?:^|[^\p{L}])(?:от|до|не (?:более|менее)|около|порядка|примерно|минимум|максимум)\s*$|\d\s*[–—-]\s*$/u;
 if(!sourceOccurrences(literal,question).some(span=>!bounded.test(source.slice(0,span.start))&&
    !/^\s*(?:[–—-]\s*\d|или\s+\d)/u.test(source.slice(span.end))))throw new TypeError('TASK_EVIDENCE_MISSING');
 return literal;
}
// Additional roles must have distinct, explicit literals.
const roleMoneyLiteral='((?:\\d{1,3}(?: \\d{3})+|\\d+)(?:[.,]\\d{1,2})?\\s*(?:(?:тыс(?:яч\\p{L}*)?\\.?|млн\\.?|миллион\\p{L}*)\\s*)?(?:руб\\p{L}*\\.?|₽))';
function roleValue(question:string,role:string,value:string){
 const text=foldSource(question);
 const pattern=new RegExp('(?:^|[;,.]\\s*|\\s)('+role+')\\s*[:=]?\\s*'+value+'(?=$|[;,.!?]|\\s)','gu');
 const matches=[...text.matchAll(pattern)];
 const mentions=[...text.matchAll(new RegExp('(?<!\\p{L})(?:'+role+')(?!\\p{L})','gu'))];
 if(matches.length!==1||mentions.length!==1)return undefined;
 const before=text.slice(0,matches[0]!.index!);
 if(/(?:не|примерно|около|если|либо|или)\s*$/u.test(before))return undefined;
 return matches[0]![2];
}
function roleMoney(question:string,role:string){
 const quote=roleValue(question,role,roleMoneyLiteral);
 if(!quote)return undefined;
 try{return parseQuotedMoney(quote,question);}catch{return undefined;}
}
function roleMonths(question:string,role:string){
 const value=roleValue(question,role,'(\\d{1,3} (?:месяц(?:а|ев)?|год(?:а)?|лет))');
 if(!value)return undefined;
 const m=/^(\d{1,3}) (.+)$/u.exec(value)!;
 const n=Number(m[1])*(m[2]!.startsWith('мес')?1:12);
 return n>=1&&n<=600?n:undefined;
}
function roleRate(question:string,role:string){
 const v=roleValue(question,role,'(\\d{1,3}(?:[.,]\\d{1,2})?)\\s*%\\s*годовых');
 if(!v||Number(v.replace(',','.'))>100)return undefined;
 return v.replace(',','.');
}
// Both movement roles must be explicit, including a zero-event schedule.
// A labelled dated list can be extracted without model-generated amounts.
function savingsMovementPlan(question:string):{movements?:SavingsMovements;conflict:boolean}{
 const text=foldSource(question);
 const movementWords=/пополн|сняти|сним|снять|снят|внесу|внести|вывод средств/u;
 const without=/без пополнени\p{L}* и (?:частичн\p{L}* )?сняти\p{L}*/gu;
 const zero=[...text.matchAll(without)];
 const clauses=[...text.matchAll(/(?:^|;)\s*(пополнения|снятия)\s*[:=]\s*([^;]+)(?=;|$)/gu)];
 if(zero.length===1&&clauses.length===0){
  const remaining=text.replace(without,' ');
  return movementWords.test(remaining)?{conflict:true}:{movements:{contributions:[],withdrawals:[]},conflict:false};
 }
 if(zero.length||clauses.length!==2||new Set(clauses.map(m=>m[1])).size!==2)
  return {conflict:movementWords.test(text)};
 let rest=text;
 for(const clause of clauses)rest=rest.replace(clause[0],' ');
 rest=rest.replace(/с пополнениями и снятиями|с пополнениями|с частичными снятиями/gu,' ');
 if(movementWords.test(rest))return {conflict:true};
 const movements:SavingsMovements={contributions:[],withdrawals:[]};
 for(const clause of clauses){
  const key=clause[1]==='пополнения'?'contributions':'withdrawals',body=clause[2]!.trim().replace(/[.!?]$/u,'');
  if(body==='нет')continue;
  const entries=body.split(/\s*\/\s*/u);
  if(entries.length>600)return {conflict:true};
  const seen=new Set<string>();
  for(const entry of entries){
   const parts=/^(\d{4}-\d{2}-\d{2})\s*[:=–—]\s*(.+)$/u.exec(entry);
   if(!parts||!validSourceDay(parts[1]!)||seen.has(parts[1]!)||!/(?:руб\p{L}*\.?|₽)$/u.test(parts[2]!))return {conflict:true};
   let amount:string;
   try{amount=parseQuotedMoney(parts[2]!,question);}catch{return {conflict:true};}
   if(BigInt(amount)<=0n)return {conflict:true};
   seen.add(parts[1]!);
   movements[key].push({date:parts[1]!,amountRubles:rubles(BigInt(amount))});
  }
 }
 for(const events of Object.values(movements))events.sort((a,b)=>a.date.localeCompare(b.date));
 return {movements,conflict:false};
}
function bankConstraints(question:string,product:Product):BankConstraints{
 const text=foldSource(question),constraints:BankConstraints={};
 const noCapitalization=/без (?:(?:еже)?месячн\p{L}* )?капитализац|не капитализир/u.test(text);
 const monthly=/месячн\p{L}* капитализац|капитализац\p{L}* раз в месяц|с капитализаци/u.test(text.replace(/без (?:еже)?месячн\p{L}* капитализац\p{L}*/gu,''));
 if(product==='savings_account'){
  if(/(?:новый накопительн\p{L}* счет|нового накопительн\p{L}* счета|открываю накопительн\p{L}* счет)/u.test(text)&&!/уже открыт|ранее открыт|существующ\p{L}* счет/u.test(text))constraints.newSavingsAccount=true;
  const plan=savingsMovementPlan(question);
  if(plan.movements)constraints.savingsMovements=plan.movements;
  if(plan.conflict)constraints.restrictedTerms=true;
  if(plan.movements&&(plan.movements.contributions.length||plan.movements.withdrawals.length)){
   const initial=roleMoney(question,'(?:начальная сумма|начальный остаток|первоначальная сумма)');
   if(initial!==undefined)constraints.rolePrincipalMinor=initial;
  }
  const daily=/на ежедневн\p{L}* остат/u.test(text),min=/на минимальн\p{L}* остат/u.test(text);
  if(daily||min)constraints.savingsBalanceBasis=daily?'daily':'monthly_minimum';
  if(daily&&min)constraints.restrictedTerms=true;
 }
 if(mortgageProduct(product)||refinanceProduct(product)){
  if(/условно при соответствии (?:требованиям банка|условиям программы)/u.test(text)&&!/не соответству|не подхож|отказ/u.test(text))constraints.eligibilityAssumed=true;
  const principal=roleMoney(question,refinanceProduct(product)?'остаток (?:старого )?долга':'сумма (?:кредита|ипотеки)');
  if(principal!==undefined)constraints.rolePrincipalMinor=principal;
  if(mortgageProduct(product)){
   const property=roleMoney(question,'(?:стоимость (?:объекта|жилья|квартиры|залога)|цена (?:объекта|квартиры))');
   if(property!==undefined)constraints.mortgageValueMinor=property;
  }
  if(refinanceProduct(product)){
   const oldRate=roleRate(question,'(?:старая|текущая) фиксированная ставка'),oldTerm=roleMonths(question,'(?:оставшийся|старый) срок'),newTerm=roleMonths(question,'новый срок');
   const fees=roleMoney(question,'(?:разовые расходы|расходы на переоформление)');
   const oldMonthlyCosts=roleMoney(question,'ежемесячные расходы по старому кредиту');
   if(oldRate!==undefined)constraints.oldRatePercent=oldRate;
   if(oldTerm!==undefined)constraints.oldMonths=oldTerm;
   if(newTerm!==undefined)constraints.newMonths=newTerm;
   if(fees!==undefined)constraints.upfrontFeesMinor=fees;
   if(oldMonthlyCosts!==undefined)constraints.oldMonthlyCostsMinor=oldMonthlyCosts;
   const oldSchedule=roleValue(question,'(?:старый|текущий) график','(аннуитетн\\p{L}*|дифференцированн\\p{L}*)');
   if(oldSchedule)constraints.oldPayment=oldSchedule.startsWith('аннуитет')?'annuity':'differentiated';
  }
 }
 const paymentText=refinanceProduct(product)?text.replace(/(?:старый|текущий) график\s*[:=]?\s*(?:аннуитетн|дифференцированн)\p{L}*/gu,''):text;
 const annuity=/аннуитет/u.test(paymentText),differentiated=/дифференцир/u.test(paymentText);
 if(noCapitalization||monthly)constraints.capitalization=monthly?'monthly':'none';
 if(annuity||differentiated)constraints.payment=annuity?'annuity':'differentiated';
 if(noCapitalization&&monthly||annuity&&differentiated||
    /ежедневн\p{L}* капитализац|с (?:страховани|комисси)|льготн\p{L}* ставк|промоставк|по рекламн\p{L}* акци/u.test(text)||
    product!=='savings_account'&&/с (?:пополнени|частичн\p{L}* сняти)/u.test(text))constraints.restrictedTerms=true;
 return constraints;
}

function missing(message:string):PublicBankApplication{return {kind:'missing',message};}
export function publicBankScenarioMissing(selection:PublicBankScenario){
 if(selection.amountMinor===null&&selection.months===null)return 'Укажите сумму в рублях и срок в месяцах.';
 if(selection.amountMinor===null)return 'Укажите сумму в рублях.';
 if(selection.months===null)return 'Укажите срок в месяцах.';
 return null;
}
function applicable(terms:PublishedBankTerms,amount:bigint,months:number,date:string){
 return /^\d{1,28}$/u.test(terms.fromMinor)&&/^\d{1,28}$/u.test(terms.throughMinor)&&BigInt(terms.fromMinor)>0n&&
  amount>=BigInt(terms.fromMinor)&&amount<=BigInt(terms.throughMinor)&&terms.months===months&&
  /^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/u.test(terms.annualRatePercent)&&Number(terms.annualRatePercent)<=100&&
  validSourceDay(terms.validFrom)&&validSourceDay(terms.validThrough)&&terms.validFrom<=date&&date<=terms.validThrough&&
  typeof terms.termsQuote==='string'&&terms.termsQuote.length>0&&terms.termsQuote.length<=400;
}
const rubles=(minor:bigint)=>String(minor/100n)+'.'+String(minor%100n).padStart(2,'0');
/** Rates are taken only from current, applicable full tariff cells of one
 * official product. The personal amount and term never enter the fetcher. */
export function applyPublicBankScenario(selection:PublicBankScenario,result:FinancialSourcesResult|undefined,date:string,approvals:readonly ApprovedBankPdf[]=approvedBankPdfs):PublicBankApplication{
 const missingInput=publicBankScenarioMissing(selection);
 if(missingInput)return missing(missingInput);
 const request=selection.request,bank=request.banks[0]!,amount=BigInt(selection.amountMinor!),months=selection.months!;
 if(result?.version!=='cashneuro-financial-sources/1'||canonicalFinancial(result.request)!==canonicalFinancial(request)||result.sources.length!==1)
  throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 const source=result.sources[0]!;
 const confirm='Для расчёта подтвердите точную годовую ставку для вашей суммы и срока';
 const extras=request.product==='deposit'?', периодичность начисления, капитализацию и ограничения по вкладу.':request.product==='savings_account'?', базовую и повышенную ставки, даты надбавки, лимит, метод остатка, календарь и порядок выплаты.':', график, комиссии, страхование и условия доступа.';
 const page=bankOfferPage(bank,request.product);
 const requiresPdf=approvals.some(a=>a.bank===bank&&a.product===request.product);
 const trustedSource=requiresPdf?approvedPdfSourceMatches(source,bank,request.product,date,approvals):
  page?.kind==='product'&&source.url===page.url&&source.bankPdfEvidence===undefined;
 if(!trustedSource||!sourceEvidenceChronology(date,source.retrievedAt,source.publishedDate)||
    Date.parse(date)-Date.parse(source.retrievedAt.slice(0,10))>86400000)
  return missing('Актуальные условия выбранного продукта не подтверждены. '+confirm+extras);
 const constraints=selection.constraints;
 if(mortgageProduct(request.product)||refinanceProduct(request.product)){
  if(!constraints?.eligibilityAssumed)return missing('Право на условия банка или программы не установлено. Можно рассчитать условный сценарий при соответствии требованиям банка или условиям программы; подтвердите это допущение.');
  if(constraints.rolePrincipalMinor!==String(amount))return missing('Уточните отдельной суммой '+(refinanceProduct(request.product)?'остаток старого долга':'сумму кредита')+' в рублях. Не подставляю стоимость жилья вместо кредита.');
  if(mortgageProduct(request.product)&&(!constraints.mortgageValueMinor||BigInt(constraints.mortgageValueMinor)<amount))return missing('Укажите подтверждённую стоимость объекта или залога отдельно от суммы кредита.');
  if(refinanceProduct(request.product)&&(constraints.oldRatePercent===undefined||!constraints.oldMonths||constraints.newMonths!==months||constraints.upfrontFeesMinor===undefined||constraints.oldMonthlyCostsMinor===undefined||!constraints.oldPayment))
   return missing('Для сравнения нужны остаток долга, текущая фиксированная годовая ставка, оставшийся срок, новый срок, тип текущего графика, ежемесячные расходы по старому кредиту и все разовые расходы на переход. Укажите ноль, если расходов нет.');
 }
 if(request.product==='savings_account'){
  const plan=constraints?.savingsMovements;
  if(!plan)return missing('Уточните движения: без пополнений и снятий либо задайте отдельно пополнения и снятия с датами и суммами. Например: пополнения: 2026-12-20: 10000 рублей; снятия: нет.');
  if((plan.contributions.length||plan.withdrawals.length)&&constraints?.rolePrincipalMinor!==String(amount))
   return missing('Укажите начальную сумму отдельно от графика пополнений и снятий.');
 }
 const matched=(source.publishedBankTerms??[]).filter(terms=>terms.product===request.product&&applicable(terms,amount,months,date)&&!constraints?.restrictedTerms&&
  (!constraints?.capitalization||(terms.product==='deposit'||terms.product==='savings_account')&&terms.capitalization===constraints.capitalization)&&
  (!constraints?.payment||'payment'in terms&&terms.payment===constraints.payment)&&
  (!constraints?.savingsBalanceBasis||terms.product==='savings_account'&&terms.balanceBasis===constraints.savingsBalanceBasis));
 if(matched.length!==1)return missing('В первичном источнике не подтверждён единственный применимый тариф для указанной суммы и срока. '+confirm+extras);
 const terms=matched[0]!;
 if(mortgageProduct(terms.product)&&!('maxLtvPercent'in terms))return missing('Предельная доля кредита не подтверждена.');
 if('maxLtvPercent'in terms){
  const rate=terms.maxLtvPercent;
  if(!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/u.test(rate)||Number(rate)<=0||Number(rate)>100)return missing('Предельная доля кредита не подтверждена.');
  const [whole,fraction='']=rate.split('.');
  const bps=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));
  if(!constraints?.mortgageValueMinor||amount*10000n>BigInt(constraints.mortgageValueMinor)*bps)
   return missing('Сумма кредита превышает подтверждённую максимальную долю от стоимости объекта. Проверьте первоначальный взнос или сумму кредита.');
 }
 const base={principalRubles:rubles(amount),months,annualRatePercent:terms.annualRatePercent};
 let input:CalculatorInput;
 if(terms.product==='deposit')input={kind:'deposit',...base,capitalization:terms.capitalization==='monthly'};
 else if(terms.product==='savings_account'){
  if(months>120)return missing('Сценарий накопительного счёта ограничен десятью годами.');
  const opening=new Date(date+'T00:00:00Z');
  const advanceMonths=(count:number,calendar:boolean)=>{
   const next=new Date(opening);next.setUTCDate(1);next.setUTCMonth(next.getUTCMonth()+count);
   if(!calendar){const last=new Date(next);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);next.setUTCDate(Math.min(opening.getUTCDate(),last.getUTCDate()));}
   return next;
  };
  const closing=advanceMonths(months,false);
  const end=closing.toISOString().slice(0,10),lastDay=new Date(closing.getTime()-(terms.accrualEnd==='closing'?0:86400000)).toISOString().slice(0,10);
  if(lastDay>terms.validThrough)return missing('Опубликованный тариф не охватывает весь срок сценария. Уточните ставки после окончания его действия.');
  if(!['days','calendar_months','months_from_opening'].includes(terms.introductoryUnit)||
     !Number.isSafeInteger(terms.introductoryLength)||terms.introductoryLength<0||terms.introductoryLength>(terms.introductoryUnit==='days'?3660:120)||
     (terms.introductoryLength===0)!==(terms.introductoryRatePercent===null)||
     terms.limitMinor!==null&&!/^\d{1,16}$/u.test(terms.limitMinor))return missing('Не подтверждён полный график ставок и лимитов.');
  const limitRubles=terms.limitMinor===null?null:rubles(BigInt(terms.limitMinor)),extra={limitRubles,excessRatePercent:terms.excessRatePercent};
  if(terms.introductoryLength>0&&!constraints?.newSavingsAccount)
   return missing('Повышенная ставка отсчитывается от открытия. Уточните, что рассчитывается новый накопительный счёт, а не ранее открытый.');
  const introEnd=(terms.introductoryUnit==='days'?new Date(opening.getTime()+terms.introductoryLength*86400000):
   advanceMonths(terms.introductoryLength,terms.introductoryUnit==='calendar_months')).toISOString().slice(0,10);
  const rateSchedule=[{date,annualRatePercent:terms.introductoryRatePercent??terms.annualRatePercent,...extra}];
  if(terms.introductoryLength>0&&introEnd<=lastDay)rateSchedule.push({date:introEnd,annualRatePercent:terms.annualRatePercent,...extra});
  input={kind:'savings_account_contract',principalRubles:base.principalRubles,openingDate:date,closingDate:end,
   balanceBasis:terms.balanceBasis,dayBasis:terms.dayBasis,accrualStart:terms.accrualStart,accrualEnd:terms.accrualEnd,rounding:terms.rounding,creditPeriod:terms.creditPeriod,
   capitalization:terms.capitalization==='monthly',rateSchedule,...constraints!.savingsMovements!};
 }else if(terms.product==='credit_refinance'||terms.product==='mortgage_refinance'){
  input={kind:'refinance_contract',principalRubles:base.principalRubles,currentRatePercent:constraints!.oldRatePercent!,currentMonths:constraints!.oldMonths!,
   currentPayment:constraints!.oldPayment!,currentMonthlyCostsRubles:rubles(BigInt(constraints!.oldMonthlyCostsMinor!)),
   newRatePercent:terms.annualRatePercent,newMonths:months,newPayment:terms.payment,newMonthlyCostsRubles:'0',
   upfrontFeesRubles:rubles(BigInt(constraints!.upfrontFeesMinor!))};
 }else input={kind:'loan',...base,payment:terms.payment};
 try{
  const result=calculateFinancial(input);
  if(terms.product==='savings_account'){
   if(result.kind!=='savings_account_contract'||!('metrics'in result))throw new TypeError('TASK_RESULT_KIND_MISMATCH');
   const min=result.metrics.find(m=>m.metricId==='min_balance')?.value,max=result.metrics.find(m=>m.metricId==='max_balance')?.value;
   if(min===undefined||max===undefined||BigInt(min)<BigInt(terms.fromMinor)||BigInt(max)>BigInt(terms.throughMinor))
    return missing('Движения или капитализация выводят остаток за подтверждённый диапазон тарифа. Нужны условия для остальных сумм.');
  }
  return {kind:'calculation',result,terms};
 }
 catch(error){if((terms.product==='savings_account'||mortgageProduct(terms.product)||refinanceProduct(terms.product))&&error instanceof TypeError)return missing('Не подтверждена совместимость опубликованного тарифа и заданных условий расчёта.');throw error;}
}
export function publicBankApplicationText(application:PublicBankApplication){
 if(application.kind==='missing')return application.message;
 const {terms}=application;
 return 'Условный расчёт по опубликованному тарифу, действующему с '+terms.validFrom+' по '+terms.validThrough+'. '+(terms.product==='savings_account'?'Базовая ставка ':'Использована номинальная ставка ')+terms.annualRatePercent+'% годовых. '+
  (terms.product==='deposit'?'Проценты рассчитаны до налога по месячной модели.':terms.product==='savings_account'?'Базовая и повышенная ставки применены по календарным дням с явно заданным графиком движений. Будущая ставка не гарантирована.':mortgageProduct(terms.product)||refinanceProduct(terms.product)?'Условие: соответствие требованиям банка/программы принято как допущение, не как установленное право. Индивидуальная выдача не подтверждена.':'Фактическая выдача и индивидуальный договор зависят от решения банка.')+
  ' Источник и дата проверки указаны ниже.';
}
