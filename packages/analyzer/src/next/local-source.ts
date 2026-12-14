import {bankOfferAlias} from '../bank-offer-directory.ts';
import {parseFinancialSourceRequest,bankOfferBanks} from '../financial-sources.ts';
import type {FinancialSourceRequest,BankOfferRequest} from '../financial-sources.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import {mortgageProgramRateQuestion,mortgageMarketProduct} from './mortgage-program.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import type {State} from './tasks.ts';



const currencies=[
 {code:'USD',words:/\bUSD\b|доллар/iu},
 {code:'EUR',words:/\bEUR\b|евро/iu},
 {code:'CNY',words:/\bCNY\b|юан/iu},
];
function topic(question:string):Extract<FinancialSourceRequest,{kind:'official_guidance'}>['topic']|null{
 const q=foldSource(question);
 if(/вычет/u.test(q))return 'tax_deductions';
 if(/налог|ндфл/u.test(q)&&/вклад|депозит/u.test(q))return 'tax_deposits';
 if(/страхован/u.test(q)&&/вклад|депозит/u.test(q))return 'deposit_insurance';
 if(/страхован|страховк/u.test(q)&&/кредит|ипотек/u.test(q))return 'credit_insurance';
 return /инвестиц|облигац/u.test(q)&&/риск/u.test(q)?'investment_risks':null;
}
export function asksForSourceDate(question:string){
 return /^(?:проверь дату актуальности информации(?:, на которую опираешься)?|на какую дату эти данные|на какую дату эта ставка)$/u
  .test(foldSource(question).replace(/[.?!]+$/u,''));
}
export function marketReferenceQuestion(question:string):Extract<FinancialSourceRequest,{kind:'market_reference'}>|null{
 const q=foldSource(question).replace(/[.?!]+$/u,'');
 if(/^(?:(?:какой|какая|сколько|покажи|найди)(?: сейчас)? )?(?:ежегодный взнос нис|ежегодный накопительный взнос нис|накопительный взнос по военной ипотеке|размер ежегодного взноса нис)(?: в этом году| на текущий год)?$/u.test(q))return {kind:'market_reference',product:'nis_contribution'};
 const offers=/^(?:(?:покажи|найди|сравни|какие) )?(?:банки|предложения банков|ставки банков) по (военной ипотеке|семейной военной ипотеке|военной семейной ипотеке)$/u.exec(q);
 if(offers)return {kind:'market_reference',product:offers[1]==='военной ипотеке'?'mortgage_military':'mortgage_military_family'};
 const program=mortgageProgramRateQuestion(question);
 if(program)return {kind:'market_reference',product:mortgageMarketProduct(program)};
 const prefix=/^(?:(?:покажи|покажите|найди|найдите|проверь|проверьте|посмотри|посмотрите|возьми|возьмите|используй|используйте) |какая (?:сейчас )?|какие (?:сейчас )?)?/u;
 const subject=q.replace(prefix,'').replace(/ (?:в россии|по данным цб|по данным банка россии|сейчас|на сегодня)$/u,'');
 if(/^(?:средняя ставка|средние ставки|рыночная ставка|рыночные ставки|актуальные средние ставки|актуальная средняя ставка|ставки|ставка) по (?:вкладам|вкладу|депозитам|депозиту)$/u.test(subject))return {kind:'market_reference',product:'deposit'};
 if(/^(?:средняя ставка|средние ставки|рыночная ставка|рыночные ставки|актуальная рыночная ставка) (?:по (?:рыночной )?ипотеке|рыночной ипотеки)$/u.test(subject))return {kind:'market_reference',product:'mortgage_market'};
 if(/^(?:средняя ставка|средние ставки|рыночная ставка|ставки|ставка) по (?:кредитам физическим лицам|розничным кредитам)$/u.test(subject))return {kind:'market_reference',product:'retail_credit'};
 return null;
}
/** Product and bank identity are separate roles. Do not silently drop a
 * user's term, amount, eligibility condition, historical date or extra action. */
export function bankOfferQuestion(question:string):BankOfferRequest|null{
 const q=foldSource(question).replace(/[.?!]+$/u,'').replace(/ (?:сейчас|на сегодня)$/u,'');
 const m=/^(?:(?:покажи(?:те)?|найди(?:те)?|сравни(?:те)?|проверь(?:те)?|посмотри(?:те)?|какие)(?: сейчас)? )?(?:актуальные |текущие )?(?:предложения|ставки|условия)(?: банков)? (?:по|на) (вкладам|депозитам|вклад|кредитам наличными|кредиту наличными|кредит наличными|ипотеке на вторичное жилье|ипотеку на вторичное жилье|ипотеке на вторичку|накопительным счетам|накопительному счету|накопительные счета|рефинансированию кредитов|рефинансированию кредита|рефинансированию ипотеки|семейной ипотеке|ит-ипотеке|it-ипотеке)(?: (?:в|у|банков) (.+))?$/u.exec(q);
 if(!m)return null;
 const subject=m[1]!;
 // Keep generic program-rate requests on the existing official-rule route.
 if(!m[2]&&/^(?:семейной|ит-|it-)/u.test(subject)&&!/предложения(?: банков)? по/u.test(q))return null;
 const product:BankOfferRequest['product']=subject.startsWith('накопительн')?'savings_account':subject.startsWith('рефинансированию ипотек')?'mortgage_refinance':subject.startsWith('рефинансированию')?'credit_refinance':subject.startsWith('семейной')?'family_mortgage':/^(?:ит|it)-/u.test(subject)?'it_mortgage':subject.startsWith('кредит')?'cash_credit':subject.startsWith('ипотек')?'secondary_mortgage':'deposit';
 if(!m[2]||m[2]==='банках')return {kind:'bank_offers',product,banks:[...bankOfferBanks]};
 const names=m[2].split(/\s*(?:,\s*|\s+и\s+)\s*/u);
 const ids=names.map(name=>bankOfferAlias.get(name.replace(/[‐‑–—]/gu,'-')));if(!ids.length||ids.some(id=>!id)||new Set(ids).size!==ids.length)return null;
 return {kind:'bank_offers',product,banks:bankOfferBanks.filter(id=>ids.includes(id))};
}
export function localSourceIntent(question:string,state:State,marketOnly=false):SimpleIntent|null{
 const q=foldSource(question).replace(/[.?!]+$/u,'');
 const key=/^(?:(?:какая (?:сейчас )?|покажи )?ключевая ставка(?: (?:цб|банка россии))?(?: (?:на )?сегодня| сейчас)?|какая сейчас ключевая ставка и откуда эти сведения)$/u.test(q);
 const currency=/^(?:покажи )?курс (usd|eur|cny) на сегодня$/u.exec(q);
 const deductions=/^какие (?:налоговые )?вычеты стоит проверить в моей ситуации в россии$/u.test(q);
 const parameters:FinancialSourceRequest|null=(marketOnly?null:bankOfferQuestion(question))??marketReferenceQuestion(question)??(key?{kind:'key_rate'}:currency?{kind:'currency',currency:currency[1]!.toUpperCase()}:deductions?{kind:'official_guidance',topic:'tax_deductions'}:null);
 if(asksForSourceDate(question)&&state.lastSource&&!state.running&&(!marketOnly||state.lastSource.request.kind!=='bank_offers'))
  return {version:intentVersion,action:'source',binding:{mode:'continue',conditions:'pin'},parameters:state.lastSource.request,presentation:{format:'auto',detail:'normal'}};
 return parameters?{version:intentVersion,action:'source',binding:{mode:'new'},parameters,presentation:{format:'auto',detail:'normal'}}:null;
}
export function resolveFinancialSource(raw:FinancialSourceRequest,question:string):FinancialSourceRequest|null{
 const request=parseFinancialSourceRequest(raw);
 if(request.kind==='bank_offers'){
  const actual=bankOfferQuestion(question);
  return actual&&actual.product===request.product&&actual.banks.length===request.banks.length&&actual.banks.every(id=>request.banks.includes(id))?actual:null;
 }
 if(request.kind==='market_reference')return marketReferenceQuestion(question)?.product===request.product?request:null;
 if(request.kind==='official_guidance')return request.topic===topic(question)?request:null;
 const dates=question.match(/\b\d{4}-\d{2}-\d{2}\b/gu)??[];
 if(request.date?!sourceOccurrences(request.date,question).length||dates.some(date=>date!==request.date):dates.length>0)return null;
 if(request.kind==='key_rate')return /ключев\p{L}* ставк/iu.test(question)?request:null;
 const selected=currencies.find(c=>c.code===request.currency);
 if(!selected||!selected.words.test(question)||currencies.some(c=>c!==selected&&c.words.test(question)))return null;
 if(request.amount){
  const source=foldSource(question),matches=sourceOccurrences(request.amount,question);
  if(!matches.some(span=>selected.words.test(source.slice(span.end).split(/[0-9,.;!?]/u)[0]!.slice(0,20))))return null;
 }
 return request;
}
