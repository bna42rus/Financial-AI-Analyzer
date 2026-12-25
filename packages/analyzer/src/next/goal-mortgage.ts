/** Local, source-bound mortgage scenario roles. No personal data in a source request. */
import {calculatorRublesMinor} from '../calculators.ts';
import type {LoanInput,CalculatorResult} from '../calculators.ts';
import type {GoalDraft} from './goal-context.ts';
import type {RelatedStage} from './goal-related.ts';
import type {FinancialSourcesResult} from '../financial-sources.ts';
import {uniqueSourceFact,sourceEvidenceChronology} from '../financial-sources.ts';
import {foldSource} from './source-literals.ts';
export const familyRuleUrl='https://xn--90aivcdt6dxbc.xn--p1ai/articles/news/v-programmu-semeynaya-ipoteka-vneseny-izmeneniya/';
export const nisContributionUrl='https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi';
export const familyRuleReserve='https://minfin.gov.ru/ru/press-center/?id_4=40636-utverzhdeny_izmeneniya_v_programmu_semeinaya_ipoteka';
export const nisReserve='https://www.rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi';
export const familyRuleSource=(url:string)=>url===familyRuleUrl||url===familyRuleReserve;
export const nisOfficialSource=(url:string)=>url===nisContributionUrl||url===nisReserve;
export type FamilyProfile={children?:number;youngAtContract?:boolean;region?:'capital'|'other';housing?:'primary'|'construction'|'other';ordinary?:true};
export type NISEvidence={year:string;monthlyRubles:string;url:string;retrievedAt:string};
const minor=(value:string)=>BigInt(calculatorRublesMinor(value));
export const decimalRubles=(n:bigint)=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
export const isMilitary=(s:RelatedStage)=>s.mortgageProgram==='military'||s.mortgageProgram==='military_family';
export const isSubsidizedSplit=(s:RelatedStage)=>['family','it','rural','far_east_arctic'].includes(s.mortgageProgram??'');
/** Only unambiguous bounded answers, not guesses about a family or its location. */
export function familyProfileClause(q:string):Partial<FamilyProfile>|null{
 const count=/^(?:(?:у меня|у нас|в семье|количество детей) )?(\d{1,2}) (?:ребенок|ребенка|детей)$/u.exec(q);
 if(count&&Number(count[1])<=30)return {children:Number(count[1])};
 const word=/^(?:(?:у меня|у нас|в семье) )?(один ребенок|двое детей|трое детей|четверо детей|пятеро детей)$/u.exec(q);
 if(word)return {children:['один ребенок','двое детей','трое детей','четверо детей','пятеро детей'].indexOf(word[1]!)+1};
 const age=/^(?:младшему|ребенку) на дату договора (?:будет )?(\d{1,2}) (?:год|года|лет)$/u.exec(q);
 if(age&&Number(age[1])<=30)return {youngAtContract:Number(age[1])<7};
 if(/^(?:на дату договора (?:есть|будет) ребенок (?:младше|до) 7 лет|младшему на дату договора (?:меньше|до) 7 лет)$/u.test(q))return {youngAtContract:true};
 if(/^(?:на дату договора нет детей младше 7 лет|на дату договора все дети 7 лет или старше)$/u.test(q))return {youngAtContract:false};
 if(/^(?:(?:регион(?: покупки)?|покупка в) )?(?:москва|в москве|московская область|московской области|мо|санкт-петербург|санкт-петербурге|спб|ленинградская область|ленинградской области|ло)$/u.test(q))return {region:'capital'};
 if(/^(?:(?:регион(?: покупки)?|покупка в) )?(?:другой регион|остальные регионы|не столичный регион|в другом регионе)$/u.test(q))return {region:'other'};
 if(/^(?:новостройка|первичный рынок|покупка новостройки|тип жилья новостройка)$/u.test(q))return {housing:'primary'};
 if(/^(?:строительство дома|строительство частного дома|ижс)$/u.test(q))return {housing:'construction'};
 if(/^(?:вторичка|вторичное жилье|вторичный рынок)$/u.test(q))return {housing:'other'};
 if(/^(?:обычная шкала|обычные условия|по обычной шкале|без особых условий)$/u.test(q))return {ordinary:true};
 return null;
}
export function familyRuleMissing(draft:GoalDraft):{missing:string[];message:string}|null{
 const s=draft.related!,p=s.familyProfile??{},v=draft.values;
 const downRubles=s.downPaymentFromGoal?(/(?<!\p{L})первоначальный взнос(?!\p{L})/u.test(foldSource(draft.evidence.targetRubles??''))?v.targetRubles:undefined):s.downPaymentRubles;
 const missing:string[]=[];
 if(p.children===undefined)missing.push('family_children');
 if(p.youngAtContract===undefined)missing.push('family_age_at_contract');
 if(p.region===undefined)missing.push('family_region');
 if(p.housing===undefined)missing.push('family_housing');
 if(p.ordinary!==true)missing.push('family_rule_scope');
 if(v.priceRubles===undefined)missing.push('priceRubles');
 if(downRubles===undefined)missing.push('mortgage_down_payment');
 if(missing.length)return {missing,message:'Для подбора условной ставки по опубликованной шкале уточните: '+missing.map(f=>({family_children:'число детей (например, «двое детей»)',family_age_at_contract:'будет ли хотя бы один ребёнок младше 7 лет именно на дату договора (например, «младшему на дату договора 3 года»)',family_region:'регион покупки (Москва/МО/СПб/ЛО или «другой регион»)',family_housing:'новостройка, строительство дома или вторичка',family_rule_scope:'обычная шкала без особых условий (напишите «обычная шкала»; можно вместо этого указать свою условную ставку)',priceRubles:'цена покупки',mortgage_down_payment:'первоначальный взнос'})[f]??f).join('; ')+'.'};
 // Exceptions, construction, secondary-market and large-down-payment options
 // need their own cap and verified conditions; do not silently select a tier.
 if(!p.children||!p.youngAtContract||p.housing!=='primary')return {missing:['mortgage_rate'],message:'Эта конфигурация не покрыта обычной шкалой покупки новостройки. Возможны особые условия. Укажите условную ставку по подходящей программе или смените программу; право на льготу не установлено.'};
 const price=minor(v.priceRubles!),down=minor(downRubles!);
 if(price<=0n||down>=price)return {missing:['mortgage_down_payment'],message:'Первоначальный взнос должен быть меньше цены покупки.'};
 if(down*2n>=price)return {missing:['mortgage_rate'],message:'Взнос составляет не менее 50% стоимости. Для семейной ипотеки возможна отдельная базовая ставка; обычную шкалу без проверки этого исключения не подставляю. Укажите условную ставку после проверки условий банка.'};
 return null;
}
export function familyTierLabel(p:FamilyProfile|undefined){
 if(!p||!Number.isInteger(p.children)||p.children!<1||p.children!>30||!['capital','other'].includes(p.region??''))return null;
 const n=Math.min(p.children!,5);
 return (p.region==='capital'?'Москва, МО, Санкт-Петербург, ЛО':'Другие регионы')+', '+(n===5?'5+ детей':n+' '+(n===1?'ребёнок':'детей'))+' — номинальная ставка по шкале';
}
export function selectFamilyRule(draft:GoalDraft,result:FinancialSourcesResult,date:string){
 if(familyRuleMissing(draft)||result.request.kind!=='market_reference'||result.request.product!=='mortgage_family'||result.version!=='cashneuro-financial-sources/1')return null;
 const matches=result.sources.filter(s=>familyRuleSource(s.url));
 if(matches.length!==1||matches[0]!.publishedDate!=='2026-09-24')return null;
 const source=matches[0]!,effective='2026-10-01',age=Date.parse(date)-Date.parse(source.publishedDate!);
 if(!sourceEvidenceChronology(date,source.retrievedAt,source.publishedDate)||date<effective||age>100*86400000)return null;
 const exactly=(label:string,unit:'text'|'percent'|'money')=>uniqueSourceFact(source,label,unit);
 if(exactly('Дата начала применения к новым договорам','text')?.value!==effective||exactly('Максимальный срок субсидирования','text')?.value!=='15 лет')return null;
 const label=familyTierLabel(draft.related!.familyProfile);
 if(!label)return null;
 const rate=exactly(label,'percent'),cap=exactly(label.replace(' — номинальная ставка по шкале',' — максимальная льготная сумма'),'money');
 const value=/^(\d{1,2}(?:[.,]\d{1,2})?)% годовых$/u.exec(rate?.value??'')?.[1]?.replace(',','.');
 if(!value||Number(value)<=0||Number(value)>30||!cap?.minor||!/^[1-9]\d{0,12}$/u.test(cap.minor))return null;
 return {value,capRubles:decimalRubles(BigInt(cap.minor)),label:rate!.label,url:source.url,publishedDate:source.publishedDate!,retrievedAt:source.retrievedAt,period:effective};
}
export function selectNISContribution(result:FinancialSourcesResult,date:string):NISEvidence|null{
 if(result.version!=='cashneuro-financial-sources/1'||result.request.kind!=='market_reference'||result.request.product!=='nis_contribution'||result.sources.length!==1)return null;
 const s=result.sources[0]!,year=date.slice(0,4);
 if(!nisOfficialSource(s.url)||!sourceEvidenceChronology(date,s.retrievedAt,s.publishedDate))return null;
 const match=(label:string,unit:'text'|'money')=>uniqueSourceFact(s,label,unit);
 if(match('Год','text')?.value!==year)return null;
 const annual=match('Ежегодный накопительный взнос НИС','money')?.minor,monthly=match('Условный месячный эквивалент (1/12 годового взноса)','money')?.minor;
 if(!annual||!monthly||!/^[1-9]\d{0,10}$/u.test(annual)||!/^[1-9]\d{0,10}$/u.test(monthly)||BigInt(monthly)!==(BigInt(annual)+6n)/12n)return null;
 return {year,monthlyRubles:decimalRubles(BigInt(monthly)),url:s.url,retrievedAt:s.retrievedAt};
}
export function nisEvidenceText(e:NISEvidence){return 'Условный месячный эквивалент взноса НИС за '+e.year+' год: '+e.monthlyRubles+' ₽. Источник: '+e.url+'. Это не подтверждённое поступление по вашему договору и не прогноз будущих взносов.';}
export type LoanResult=Extract<CalculatorResult,{kind:'loan'}>;
export function loanScheduleTotals(results:readonly LoanResult[],supportMinor=0n,supportMonths=0){
 const flows=new Map<number,bigint>();
 let total=0n,interest=0n,principal=0n;
 for(const r of results){total+=BigInt(r.totalPaidMinor);interest+=BigInt(r.interestMinor);principal+=BigInt(r.principalMinor);for(const row of r.rows)flows.set(row.month,(flows.get(row.month)??0n)+BigInt(row.paymentMinor)+BigInt(row.extraMinor));}
 const rows=[...flows].sort(([a],[b])=>a-b).map(([month,payment])=>({month,payment,personal:month<=supportMonths?(payment>supportMinor?payment-supportMinor:0n):payment}));
 const peak=rows.reduce((n,r)=>r.payment>n?r.payment:n,0n),firstYearPersonalPeak=rows.filter(r=>r.month<=12).reduce((n,r)=>r.personal>n?r.personal:n,0n);
 return {principal,total,interest,rows,first:rows[0]?.payment??0n,peak,firstYearPersonalPeak,firstPersonal:rows[0]?.personal??0n};
}
export function combinedLoanInputs(principal:bigint,subsidized:bigint,stage:RelatedStage,rateChanges:LoanInput['rateChanges']):LoanInput[]{
 if(!isSubsidizedSplit(stage)||subsidized<=0n||subsidized>=principal||stage.combinedMarketRatePercent===undefined||stage.ratePercent===undefined||stage.months===undefined)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
 return (['annuity','differentiated'] as const).flatMap(payment=>[
 {kind:'loan' as const,principalRubles:decimalRubles(subsidized),annualRatePercent:stage.ratePercent!,months:stage.months!,payment,prepayments:[],rateChanges:rateChanges??[]},
 {kind:'loan' as const,principalRubles:decimalRubles(principal-subsidized),annualRatePercent:stage.combinedMarketRatePercent!,months:stage.months!,payment,prepayments:[],rateChanges:[]}
 ]);
}
export function relatedLoanLabel(index:number,count:number,payment:LoanInput['payment']){
 const label=payment==='annuity'?'Аннуитетный':'Дифференцированный';
 return count===4?label+' · '+(index%2===0?'льготная часть':'рыночная часть'):label+' график';
}
