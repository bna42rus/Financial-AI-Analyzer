import type {FinancialSourceRequest,FinancialSourcesResult} from '../financial-sources.ts';
import {uniqueSourceFact,sourceEvidenceChronology} from '../financial-sources.ts';
import type {GoalDraft} from './goal-context.ts';
import {mortgageMarketProduct} from './mortgage-program.ts';
import {foldSource} from './source-literals.ts';
import {isMilitary,selectFamilyRule,selectNISContribution,familyRuleUrl,nisContributionUrl,familyTierLabel,familyRuleMissing} from './goal-mortgage.ts';
type MarketRequest=Extract<FinancialSourceRequest,{kind:'market_reference'}>;
export type MarketRateSelection='mortgage'|'short'|'long'|'family_rule'|'nis';
export type GoalMarketEvidence={product:MarketRequest['product'];selection:MarketRateSelection;ratePercent:string;label:string;url:string;publishedDate:string;period:string;retrievedAt:string;familyCapRubles?:string};
const normalize=(question:string)=>foldSource(question).replace(/[.!?]+$/u,'');
const delegation=/^(?:не знаю(?: ставку| процентную ставку)?|возьми среднюю(?: ставку)?|возьмите среднюю(?: ставку)?|подбери среднюю ставку|используй среднюю ставку|найди среднюю ставку|посмотри актуальную ставку|используй рыночную ставку)$/u;
const familyChoice=/^(?:подбери|подберите|возьми|возьмите|используй|используйте) (?:ставку )?по условиям (?:семейной ипотеки|программы)$/u;
const nisChoice=/^(?:учти|учтите|используй|используйте|возьми|возьмите) (?:текущий|официальный|ежемесячный) взнос нис$/u;
const refreshRate=/^(?:обнови(?:те)?|перепроверь(?:те)?|проверь(?:те)? заново) (?:среднюю |рыночную |ранее полученную )?ставку$/u;
const refreshNIS=/^(?:обнови(?:те)?|перепроверь(?:те)?|проверь(?:те)? заново) (?:текущий |официальный )?взнос нис$/u;
export function goalMarketRefreshRequested(question:string){const q=normalize(question);return refreshRate.test(q)||refreshNIS.test(q);}
const depositChoice=/^(?:возьми|возьмите|используй|используйте|подбери) среднюю ставку (?:по вкладам )?(до года|до 1 года|до одного года|свыше года|свыше 1 года|больше года)$/u;
export function goalMarketRequest(question:string,draft:GoalDraft):MarketRequest|null{
 const q=normalize(question),s=draft.related;
 if(!s||s.kind==='income_stress')return null;
 if(s.kind==='mortgage'&&isMilitary(s)&&((s.nisMonthlyRubles===undefined&&nisChoice.test(q))||(refreshNIS.test(q)&&(s.nisSource||s.nisRefreshRequired))))return {kind:'market_reference',product:'nis_contribution'};
 if(refreshRate.test(q)&&(s.rateSource||s.refreshRateSelection)){
  return {kind:'market_reference',product:s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit'};
 }
 if(s.ratePercent!==undefined)return null;
 if(s.mortgageProgram==='family'&&familyChoice.test(q))return {kind:'market_reference',product:'mortgage_family'};
 if(q==='не знаю'&&!(draft.questionFields?.length===1&&['comparison_rate','mortgage_rate'].includes(draft.questionFields[0]!)))return null;
 if(!delegation.test(q)&&!(/^(?:найди среднюю ставку|посмотри актуальную ставку)$/u.test(q))&&!(s.kind!=='mortgage'&&depositChoice.test(q)))return null;
 return {kind:'market_reference',product:s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit'};
}
export function goalMarketSelection(question:string,draft:GoalDraft):MarketRateSelection|null{
 const q=normalize(question),request=goalMarketRequest(question,draft);
 if(!request)return null;
 if(request.product==='nis_contribution')return 'nis';
 if(refreshRate.test(q))return draft.related?.rateSource?.selection??draft.related?.refreshRateSelection??null;
 if(draft.related?.kind==='mortgage')return request.product==='mortgage_family'&&(delegation.test(q)||familyChoice.test(q))?'family_rule':delegation.test(q)?'mortgage':null;
 const choice=depositChoice.exec(q);
 return choice?(choice[1]!.startsWith('до ')?'short':'long'):null;
}
/** Saved evidence can be viewed historically but must not be used for a
 * newly prepared calculation after its source-specific validity window. */
export function goalMarketEvidenceFresh(e:GoalMarketEvidence,date:string){
 if(!sourceEvidenceChronology(date,e.retrievedAt,e.publishedDate)||typeof e.publishedDate!=='string'||
    !/^\d{1,3}(?:\.\d{1,2})?$/u.test(e.ratePercent)||Number(e.ratePercent)>100)return false;
 const today=Date.parse(date),publication=Date.parse(e.publishedDate);
 if(e.selection==='family_rule')return e.product==='mortgage_family'&&e.url===familyRuleUrl&&e.publishedDate==='2026-09-24'&&e.period==='2026-10-01'&&date>=e.period&&today-publication<=100*86400000&&Number(e.ratePercent)>0&&Number(e.ratePercent)<=30&&typeof e.familyCapRubles==='string'&&/^[1-9]\d{0,10}\.\d{2}$/u.test(e.familyCapRubles);
 if(!['mortgage','short','long'].includes(e.selection)||!/^https:\/\/www\.cbr\.ru\/statistics\/bank_sector\/int_rat\/(?:0[1-9]|1[0-2])\d{2}\/$/u.test(e.url)||!/^20\d{2}-(?:0[1-9]|1[0-2])$/u.test(e.period))return false;
 if(e.selection==='mortgage'?e.product!=='mortgage_market':e.product!=='deposit')return false;
 if(e.label!==marketRateLabel(e.selection))return false;
 const [year,month]=e.period.split('-').map(Number),end=Date.UTC(year!,month!,0);
 return end<=publication&&end<=today&&today-end<=100*86400000&&e.url.slice(-5,-1)===e.period.slice(5)+e.period.slice(2,4);
}
function marketRateLabel(selection:MarketRateSelection){
 return selection==='mortgage'?'Средневзвешенная ставка по рыночным ИЖК':selection==='short'?'Средневзвешенная ставка: до 1 года':'Средневзвешенная ставка: свыше 1 года';
}
export function clearGoalMarketSelection(draft:GoalDraft,selection:MarketRateSelection){
 const s=draft.related;if(!s)return;
 if(selection==='nis'){delete s.nisMonthlyRubles;delete s.nisSource;s.nisRefreshRequired=true;}
 else{delete s.ratePercent;delete s.rateSource;delete s.familyCapRubles;s.refreshRateSelection=selection;if(selection==='family_rule')s.familyRuleRequested=true;}
 delete s.completed;
}
export function expireGoalMarketEvidence(draft:GoalDraft,date:string){
 const s=draft.related;if(!s)return;
 if(s.rateSource){
  const expected=s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit';
  const familyMismatch=s.rateSource.selection==='family_rule'&&(s.kind!=='mortgage'||!s.familyRuleRequested||familyRuleMissing(draft)!==null||
   s.rateSource.label!==familyTierLabel(s.familyProfile)||s.rateSource.familyCapRubles!==s.familyCapRubles);
  if(familyMismatch||s.rateSource.product!==expected||s.rateSource.ratePercent!==s.ratePercent||!goalMarketEvidenceFresh(s.rateSource,date)){
   const selection=s.rateSource.selection;
   if(selection==='nis'){delete s.rateSource;delete s.ratePercent;delete s.completed;}
   else clearGoalMarketSelection(draft,selection);
  }
 }
 if(s.nisSource&&(!isMilitary(s)||s.nisSource.year!==date.slice(0,4)||s.nisSource.url!==nisContributionUrl||s.nisSource.monthlyRubles!==s.nisMonthlyRubles||
  !sourceEvidenceChronology(date,s.nisSource.retrievedAt)||!/^\d{1,9}\.\d{2}$/u.test(s.nisSource.monthlyRubles)||Number(s.nisSource.monthlyRubles)<=0))clearGoalMarketSelection(draft,'nis');
}
/** Only the server's dated, exact nominal rate fact may enter a calculation.
 * Neither a source title, PСК, a marketing maximum nor a different program
 * is a numeric substitute. Deposit placement band is explicitly selected. */
export function applyGoalMarket(draft:GoalDraft,request:MarketRequest,result:FinancialSourcesResult,selection:MarketRateSelection,date:string):GoalDraft|null{
 const s=draft.related;
 if(!s||s.kind==='income_stress'||draft.ambiguousTerms)return null;
 if(selection==='nis'){
  if(s.kind!=='mortgage'||!isMilitary(s)||s.nisMonthlyRubles!==undefined||request.product!=='nis_contribution')return null;
  const evidence=selectNISContribution(result,date);if(!evidence)return null;
  const next=structuredClone(draft);next.related!.nisMonthlyRubles=evidence.monthlyRubles;next.related!.nisSource=evidence;delete next.related!.nisRefreshRequired;delete next.related!.completed;return next;
 }
 if(s.ratePercent!==undefined)return null;
 if(selection==='family_rule'){
  if(s.kind!=='mortgage'||s.mortgageProgram!=='family'||request.product!=='mortgage_family'||!s.familyRuleRequested)return null;
  const tier=selectFamilyRule(draft,result,date);if(!tier)return null;
  const next=structuredClone(draft);next.related!.ratePercent=tier.value;next.related!.familyCapRubles=tier.capRubles;next.related!.rateSource={product:'mortgage_family',selection,ratePercent:tier.value,label:tier.label,url:tier.url,publishedDate:tier.publishedDate,period:tier.period,retrievedAt:tier.retrievedAt,familyCapRubles:tier.capRubles};delete next.related!.refreshRateSelection;delete next.related!.completed;return next;
 }
 const product=s.kind==='mortgage'?mortgageMarketProduct(s.mortgageProgram??'market'):'deposit';
 if(request.product!==product||result.version!=='cashneuro-financial-sources/1'||result.request.kind!=='market_reference'||result.request.product!==product||result.sources.length!==1)return null;
 // Currently connected quantitative CBR adapters only. Program-specific
 // qualitative guidance must never be treated as a numerical reference.
 if(!['mortgage','short','long'].includes(selection)||(selection==='mortgage'?product!=='mortgage_market':product!=='deposit'))return null;
 const source=result.sources[0]!,label=marketRateLabel(selection);
 const period=uniqueSourceFact(source,'Период наблюдения','text')?.value;
 const value=/^(\d{1,3}(?:[.,]\d{1,2})?)% годовых$/u.exec(uniqueSourceFact(source,label,'percent')?.value??'')?.[1]?.replace(',','.');
 if(value===undefined||!period||!source.publishedDate)return null;
 const evidence:GoalMarketEvidence={product,selection,ratePercent:value,label,url:source.url,publishedDate:source.publishedDate,period,retrievedAt:source.retrievedAt};
 if(!goalMarketEvidenceFresh(evidence,date))return null;
 const next=structuredClone(draft);
 next.related!.ratePercent=value;
 next.related!.rateSource=evidence;
 delete next.related!.refreshRateSelection;
 delete next.related!.completed;
 return next;
}
export function goalMarketEvidenceText(evidence:GoalMarketEvidence):string{
 if(evidence.selection==='family_rule')return 'Использована опубликованная шкала семейной ипотеки для выбранного условного профиля: '+evidence.label+', '+evidence.ratePercent+'% годовых. Публикация '+evidence.publishedDate+', условия с '+evidence.period+'. Источник: '+evidence.url+'. Это не средневзвешенная ставка, не подтверждение права на льготу и не персональное предложение.';
 return 'Использован исторический ориентир Банка России: '+evidence.label+', '+evidence.ratePercent+'% годовых за '+evidence.period+' (публикация '+evidence.publishedDate+'). Источник: '+evidence.url+'. Это не персональная ставка договора и не прогноз; для вклада предполагается сохранение ставки или реинвестирование на условиях сценария.';
}
