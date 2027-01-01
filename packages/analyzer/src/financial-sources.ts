import {assertClosedSchema} from './closed-schema.ts';
import {programMarketProducts} from './next/mortgage-program.ts';
import type {ProgramMarketProduct} from './next/mortgage-program.ts';
import {dateFact} from '../../finance-core/src/model.ts';
import {bankOfferBanks,bankOfferProducts} from './bank-offer-directory.ts';
export {bankOfferBanks,bankOfferProducts} from './bank-offer-directory.ts';
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
export const financialSourceSchema={anyOf:[closed({kind:{type:'string',enum:['key_rate']},date:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}},['kind']),closed({kind:{type:'string',enum:['currency']},currency:{type:'string',pattern:'^[A-Z]{3}$'},date:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'},amount:{type:'string',pattern:'^(0|[1-9][0-9]{0,12})([.,][0-9]{1,2})?$'}},['kind','currency']),closed({kind:{type:'string',enum:['official_guidance']},topic:{type:'string',enum:['tax_deposits','tax_deductions','deposit_insurance','credit_insurance','investment_risks']}})]};
/** Local server-proven extension; legacy model wire fingerprints remain unchanged. */
export const marketReferenceSchema=closed({kind:{type:'string',enum:['market_reference']},product:{type:'string',enum:['deposit','mortgage_market','retail_credit','nis_contribution',...programMarketProducts]}});
export type MarketReferenceRequest={kind:'market_reference';product:'deposit'|'mortgage_market'|'retail_credit'|'nis_contribution'|ProgramMarketProduct};
export const bankOfferSchema=closed({kind:{type:'string',enum:['bank_offers']},product:{type:'string',enum:bankOfferProducts},banks:{type:'array',minItems:1,maxItems:bankOfferBanks.length,uniqueItems:true,items:{type:'string',enum:bankOfferBanks}}});
const en=(...values:string[])=>({type:'string',enum:values});
const quote={anyOf:[{type:'string',minLength:1,maxLength:160},{type:'null'}]};
const properties={kind:en('bank_offer_scenario'),bank:en(...bankOfferBanks),product:en(...bankOfferProducts),amountQuote:quote,termQuote:quote};
export const publicBankScenarioSchema={type:'object',additionalProperties:false,required:Object.keys(properties),properties};
export type BankOfferRequest={kind:'bank_offers';product:typeof bankOfferProducts[number];banks:(typeof bankOfferBanks[number])[]};
export type PublishedBankTerms={
 fromMinor:string;throughMinor:string;months:number;annualRatePercent:string;validFrom:string;validThrough:string;termsQuote:string;
}&({product:'deposit';capitalization:'none'|'monthly'}|{product:'cash_credit'|'credit_refinance';payment:'annuity'|'differentiated'}
 |{product:'secondary_mortgage'|'mortgage_refinance'|'family_mortgage'|'it_mortgage';payment:'annuity'|'differentiated';maxLtvPercent:string}
 |{product:'savings_account';
 balanceBasis:'daily'|'monthly_minimum';dayBasis:'act365'|'actact';accrualStart:'opening'|'following_day';accrualEnd:'before_closing'|'closing';rounding:'daily'|'at_credit';
 creditPeriod:'monthly'|'end';capitalization:'none'|'monthly';
 limitMinor:string|null;excessRatePercent:string|null;introductoryLength:number;introductoryUnit:'days'|'calendar_months'|'months_from_opening';introductoryRatePercent:string|null});
export const regulatedGuidanceSchema=closed({kind:{type:'string',enum:['official_guidance']},topic:{type:'string',enum:['consumer_credit_repayment']}});
export type FinancialSourceRequest=BankOfferRequest|MarketReferenceRequest|{kind:'key_rate';date?:string}|{kind:'currency';currency:string;date?:string;amount?:string}|{kind:'official_guidance';topic:'tax_deposits'|'tax_deductions'|'deposit_insurance'|'credit_insurance'|'investment_risks'|'consumer_credit_repayment'};
export type VerifiedSource={evidenceClass?:'directory';id:string;title:string;url:string;retrievedAt:string;publishedDate?:string;facts:{label:string;value:string;unit:'text'|'percent'|'money';minor?:string}[];notice?:string;publishedBankTerms?:PublishedBankTerms[];bankPdfEvidence?:{documentSha256:string;reviewSha256:string;captureManifestSha256:string;evidenceManifestSha256:string;sourceUrl:string}};
export type FinancialSourcesResult={version:'cashneuro-financial-sources/1';request:FinancialSourceRequest;sources:VerifiedSource[]};
export function parseFinancialSourceRequest(value:unknown):FinancialSourceRequest{assertClosedSchema(value,{anyOf:[...financialSourceSchema.anyOf,regulatedGuidanceSchema,marketReferenceSchema,bankOfferSchema]});const q=structuredClone(value) as FinancialSourceRequest;if('date'in q&&q.date)dateFact({precision:'day',date:q.date});return q;}

/** Source values must have exactly one label and the expected unit. A
 * contradictory duplicate with another unit is not an independent fact. */
export function uniqueSourceFact(source:VerifiedSource,label:string,unit:VerifiedSource['facts'][number]['unit']){
 const matches=source.facts.filter(f=>f.label===label);
 return matches.length===1&&matches[0]!.unit===unit?matches[0]:undefined;
}
export function validSourceDay(date:string):boolean{
 try{dateFact({precision:'day',date});return true;}catch{return false;}
}
/** A dated reference can only be used as evidence after publication and
 * actual retrieval. UTC timestamps are canonical at the source boundary. */
export function sourceEvidenceChronology(date:string,retrievedAt:string,publishedDate?:string):boolean{
 if(!validSourceDay(date))return false;
 try{dateFact({precision:'instant',instant:retrievedAt});}catch{return false;}
 const retrievedDay=retrievedAt.slice(0,10);
 return retrievedDay<=date&&(publishedDate===undefined||validSourceDay(publishedDate)&&publishedDate<=retrievedDay);
}
