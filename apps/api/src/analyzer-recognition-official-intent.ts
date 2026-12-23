/** Pure source-side selector. Patterns must consume the entire single request:
 * date/amount/currency carry a role, are never inferred from other clauses. */
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {resolveFinancialSource,marketReferenceQuestion} from '../../../packages/analyzer/src/next/local-source.ts';
import {validSourceDay,type FinancialSourceRequest} from '../../../packages/analyzer/src/financial-sources.ts';
export type OfficialRequest=Exclude<FinancialSourceRequest,{kind:'bank_offers'}>;
export type OfficialProfile='market/1'|'official/2';
const topics:readonly [Extract<OfficialRequest,{kind:'official_guidance'}>['topic'],RegExp][]=[
 ['tax_deposits',/^(?:налог(?:и)? (?:на|по) (?:вклады|вкладам|депозитам)|налогообложение вкладов)$/u],
 ['tax_deductions',/^(?:налоговые вычеты|налоговый вычет)$/u],
 ['deposit_insurance',/^страхование (?:вкладов|депозитов)$/u],
 ['credit_insurance',/^страхование (?:кредитов|кредита|ипотеки)$/u],
 ['investment_risks',/^(?:инвестиционные риски|риски инвестиций)$/u],
];
const units={usd:'USD',eur:'EUR',cny:'CNY',доллара:'USD',долларов:'USD',доллар:'USD',евро:'EUR',юаня:'CNY',юаней:'CNY',юань:'CNY'} as const;
const currency=(s:string)=>Object.hasOwn(units,s)?units[s as keyof typeof units]:undefined;
export function officialQuestion(text:string,profile:OfficialProfile):OfficialRequest|null{
 if(typeof text!=='string'||text.length>384)return null;
 const market=marketReferenceQuestion(text);
 if(market&&!/банк[аи]? по |предложени[яе] банк|ставки банков/iu.test(text))return market;
 if(profile!=='official/2')return null;
 const q=foldSource(text).replace(/[.?!]+$/u,'');
 let phrase=q.replace(/^(?:(?:покажи(?:те)?|укажи(?:те)?|найди(?:те)?) |как(?:ая|ой) (?:сейчас )?)/u,'');
 let date:string|undefined;
 const suffix=/ (?:на (\d{4}-\d{2}-\d{2})|на сегодня|сегодня|сейчас)$/u.exec(phrase);
 if(suffix){date=suffix[1];if(date&&!validSourceDay(date))return null;phrase=phrase.slice(0,suffix.index);}
 let r:OfficialRequest|undefined;
 if(/^(?:ключевая ставка|ключевую ставку)(?: (?:цб(?: рф)?|банка россии))?$/u.test(phrase))r={kind:'key_rate',...(date?{date}:{})};
 const fx=/^(?:официальный )?курс (\p{L}+)(?: (?:цб(?: рф)?|банка россии))?$/u.exec(phrase);
 const conversion=/^(?:пересчитай(?:те)?|переведи(?:те)?) ((?:0|[1-9]\d{0,12})(?:[,.]\d{1,2})?) (\p{L}+) в рубли по (?:официальному курсу|курсу (?:цб(?: рф)?|банка россии))$/u.exec(phrase);
 const fxCode=currency(fx?.[1]??conversion?.[2]??'');
 if(fxCode)r={kind:'currency',currency:fxCode,...(date?{date}:{}),...(conversion?{amount:conversion[1]!}:{})};
 if(!r&&!suffix){
  const guidance=phrase.replace(/^(?:(?:официальная справка|официальную справку|официальный источник)(?: по теме)?[: ]+|источник: )/u,'');
  const topic=topics.find(([,p])=>p.test(guidance))?.[0];
  if(topic)r={kind:'official_guidance',topic};
 }
 try{return r&&resolveFinancialSource(r,text)?r:null;}catch{return null;}
}
export function officialShape(r:OfficialRequest){
 const parameters:Record<string,string>={};
 if(r.kind==='market_reference')parameters['analysis.product']=r.product;
 if(r.kind==='official_guidance')parameters['analysis.topic']=r.topic;
 if(r.kind==='currency'){parameters['analysis.currency']=r.currency;if(r.amount!==undefined)parameters['analysis.amount']=r.amount;}
 if('date'in r&&r.date)parameters['analysis.date']=r.date;
 const subject=r.kind==='currency'?'currency':r.kind==='official_guidance'?'financial_concept':'market_rate';
 return {signature:{action:'read' as const,subject,operation:r.kind},parameters,adapter:r.kind==='market_reference'?'market_reference':'financial_source'} as const;
}
