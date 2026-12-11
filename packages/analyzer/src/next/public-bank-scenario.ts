import {calculateFinancial,parseCalculatorInput} from '../calculators.ts';
import type {CalculatorInput,CalculatorResult} from '../calculators.ts';
import {bankOfferBanks,officialBankProducts,sourceEvidenceChronology,validSourceDay} from '../financial-sources.ts';
import type {BankOfferRequest,FinancialSourcesResult,PublishedBankTerms} from '../financial-sources.ts';
import {parseQuotedMoney} from '../money-literals.ts';
import {questionQuote} from '../task-literals.ts';
import {canonicalFinancial} from './financial-equality.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {spokenDurationMonths,spokenMoneyLiteral} from './spoken-numbers.ts';
import type {SpecializedEditSubject} from './specialized-revision.ts';

type Bank=BankOfferRequest['banks'][number];
type Product=BankOfferRequest['product'];
export type PublicBankScenarioSubject={kind:'bank_offer_scenario';bank:Bank;product:Product;amountQuote:string|null;termQuote:string|null};
export type PublicBankScenario={request:BankOfferRequest;amountMinor:string|null;months:number|null};
export type PublicBankApplication={kind:'missing';message:string}|{kind:'calculation';result:CalculatorResult;terms:PublishedBankTerms};
const en=(...values:string[])=>({type:'string',enum:values});
const quote={anyOf:[{type:'string',minLength:1,maxLength:160},{type:'null'}]};
const properties={kind:en('bank_offer_scenario'),bank:en(...bankOfferBanks),product:en('deposit','cash_credit','secondary_mortgage'),amountQuote:quote,termQuote:quote};
export const publicBankScenarioSchema={type:'object',additionalProperties:false,required:Object.keys(properties),properties};
const bankPatterns:Record<Bank,RegExp>={
 sber:/(?<![\p{L}\p{N}])сбер(?:банк)?(?:е|а|у|ом)?(?![\p{L}\p{N}])/u,
 vtb:/(?<![\p{L}\p{N}])втб(?![\p{L}\p{N}])/u,
 domrf:/(?<![\p{L}\p{N}])дом[. ]рф(?![\p{L}\p{N}])/u,
};
const productPatterns:Record<Product,RegExp>={
 deposit:/(?<!\p{L})(?:вклад|депозит)\p{L}*/u,
 cash_credit:/(?<!\p{L})(?:кредит\p{L}* наличными|потребительск\p{L}* кредит\p{L}*)/u,
 secondary_mortgage:/ипотек\p{L}*.{0,30}вторич/u,
};
function publicBankIdentity(question:string){
 const text=foldSource(question);
 if(!/официальн|публичн|опубликован|сайт\p{L}* банк/u.test(text)||
    !/рассчита|посчита|сколько|какой.{0,30}платеж|как\p{L}* доход/u.test(text))return null;
 const banks=bankOfferBanks.filter(bank=>bankPatterns[bank].test(text));
 const products=(Object.keys(productPatterns) as Product[]).filter(product=>productPatterns[product].test(text));
 return banks.length===1&&products.length===1?{bank:banks[0]!,product:products[0]!}:null;
}
export function publicBankScenarioSignal(question:string){return publicBankIdentity(question)!==null;}
export function publicBankCalculator(product:Product){return product==='deposit'?'deposit':'loan';}
export function publicBankScenarioSelection(subject:PublicBankScenarioSubject,question:string):PublicBankScenario{
 const identity=publicBankIdentity(question);
 if(!identity||identity.bank!==subject.bank||identity.product!==subject.product)throw new TypeError('TASK_EVIDENCE_MISSING');
 return bankScenarioInputs(subject.amountQuote,subject.termQuote,question,{request:{kind:'bank_offers',banks:[identity.bank],product:identity.product},amountMinor:null,months:null});
}
export function revisePublicBankScenario(prior:PublicBankScenario,subject:SpecializedEditSubject,question:string):PublicBankScenario{
 const bank=prior.request.banks[0]!,product=prior.request.product;
 if(bankOfferBanks.some(other=>other!==bank&&bankPatterns[other].test(foldSource(question)))||
   (Object.keys(productPatterns) as Product[]).some(other=>other!==product&&productPatterns[other].test(foldSource(question))))
  throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
 const fields=new Map<string,string>();
 for(const {field,quotes} of subject.edits){
  if((field!=='amount'&&field!=='term')||fields.has(field)||quotes.length!==1)throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
  fields.set(field,quotes[0]!);
 }
 return bankScenarioInputs(fields.get('amount')??null,fields.get('term')??null,question,prior);
}
function bankScenarioInputs(amountQuote:string|null,termQuote:string|null,question:string,prior:PublicBankScenario){
 const amount=amountQuote===null?null:questionQuote(amountQuote,question);
 const term=termQuote===null?null:questionQuote(termQuote,question);
 let {amountMinor,months}=prior;
 if(amount!==null){
  if(!/(?:руб\p{L}*|₽|тысяч\p{L}*|миллион\p{L}*|тыс\.?|млн\.?)$/u.test(foldSource(amount)))throw new TypeError('TASK_AMOUNT_LITERAL_REQUIRED');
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
 return {...prior,amountMinor,months};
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
export function applyPublicBankScenario(selection:PublicBankScenario,result:FinancialSourcesResult|undefined,date:string):PublicBankApplication{
 const missingInput=publicBankScenarioMissing(selection);
 if(missingInput)return missing(missingInput);
 const request=selection.request,bank=request.banks[0]!,amount=BigInt(selection.amountMinor!),months=selection.months!;
 if(result?.version!=='cashneuro-financial-sources/1'||canonicalFinancial(result.request)!==canonicalFinancial(request)||result.sources.length!==1)
  throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 const source=result.sources[0]!;
 const confirm='Для расчёта подтвердите точную годовую ставку для вашей суммы и срока';
 const extras=request.product==='deposit'?', периодичность начисления, капитализацию и ограничения по вкладу.':', график, комиссии, страхование и условия доступа.';
 if(source.url!==officialBankProducts[bank][request.product]||!sourceEvidenceChronology(date,source.retrievedAt,source.publishedDate)||
    Date.parse(date)-Date.parse(source.retrievedAt.slice(0,10))>86400000)
  return missing('Актуальные условия выбранного продукта не подтверждены. '+confirm+extras);
 const matched=(source.publishedBankTerms??[]).filter(terms=>terms.product===request.product&&applicable(terms,amount,months,date));
 if(matched.length!==1)return missing('В первичном источнике не подтверждён единственный применимый тариф для указанной суммы и срока. '+confirm+extras);
 const terms=matched[0]!;
 const base={principalRubles:rubles(amount),months,annualRatePercent:terms.annualRatePercent};
 let input:CalculatorInput;
 if(terms.product==='deposit')input={kind:'deposit',...base,capitalization:terms.capitalization==='monthly'};
 else input={kind:'loan',...base,payment:terms.payment};
 return {kind:'calculation',result:calculateFinancial(parseCalculatorInput(input)),terms};
}
export function publicBankApplicationText(application:PublicBankApplication){
 if(application.kind==='missing')return application.message;
 const {terms}=application;
 return 'Условный расчёт по опубликованному тарифу, действующему с '+terms.validFrom+' по '+terms.validThrough+'. Использована номинальная ставка '+terms.annualRatePercent+'% годовых. '+
  (terms.product==='deposit'?'Проценты рассчитаны до налога по месячной модели.':'Фактическая выдача и индивидуальный договор зависят от решения банка.')+
  ' Источник и дата проверки указаны ниже.';
}
