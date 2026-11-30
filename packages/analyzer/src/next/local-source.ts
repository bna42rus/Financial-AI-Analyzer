import {parseFinancialSourceRequest} from '../financial-sources.ts';
import type {FinancialSourceRequest} from '../financial-sources.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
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
export function localSourceIntent(question:string,state:State):SimpleIntent|null{
 const q=foldSource(question).replace(/[.?!]+$/u,'');
 const key=/^(?:(?:какая (?:сейчас )?|покажи )?ключевая ставка(?: (?:цб|банка россии))?(?: (?:на )?сегодня| сейчас)?|какая сейчас ключевая ставка и откуда эти сведения)$/u.test(q);
 const currency=/^(?:покажи )?курс (usd|eur|cny) на сегодня$/u.exec(q);
 const deductions=/^какие (?:налоговые )?вычеты стоит проверить в моей ситуации в россии$/u.test(q);
 const parameters:FinancialSourceRequest|null=key?{kind:'key_rate'}:currency?{kind:'currency',currency:currency[1]!.toUpperCase()}:deductions?{kind:'official_guidance',topic:'tax_deductions'}:null;
 if(asksForSourceDate(question)&&state.lastSource&&!state.running)
  return {version:intentVersion,action:'source',binding:{mode:'continue',conditions:'pin'},parameters:state.lastSource.request,presentation:{format:'auto',detail:'normal'}};
 return parameters?{version:intentVersion,action:'source',binding:{mode:'new'},parameters,presentation:{format:'auto',detail:'normal'}}:null;
}
export function resolveFinancialSource(raw:FinancialSourceRequest,question:string):FinancialSourceRequest|null{
 const request=parseFinancialSourceRequest(raw);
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
