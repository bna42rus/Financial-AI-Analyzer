import {requiredFinancialMetric as metric} from '../financial-metrics.ts';
/** Chat-owned saving objective; the calculator is an execution choice.
 * Literal evidence is independently checked by role, not just by number. */
import {calculatorRublesMinor,calculateFinancial} from '../calculators.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {localLoanRate} from '../loan-rate-literal.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {asksGoalBudget,acceptsGoalBudget,genericBudgetDelegation,asksGoalOptimization} from './goal-budget.ts';
import type {GoalBudgetEvidence} from './goal-budget.ts';
import {relatedRequest} from './goal-related.ts';
import type {RelatedStage} from './goal-related.ts';
import {optimizationChoice,categoryOptimizationForDraft,acceptsCategoryOptimization} from './goal-optimization.ts';
import type {CategoryReduction} from './goal-optimization.ts';
import {goalMarketRequest} from './goal-market.ts';
export const moneyFields=['targetRubles','initialRubles','priceRubles','monthlyIncomeRubles','monthlyLivingRubles'] as const;
type MoneyField=typeof moneyFields[number];
export type GoalValues=Partial<Record<MoneyField,string>>&{months?:number;annualRatePercent?:string;incomeBasis?:'net'|'gross'};
type GoalField=keyof GoalValues;
export type GoalEdit={[K in GoalField]-?:{field:K;value:NonNullable<GoalValues[K]>;quote:string}}[GoalField];
export type GoalParameters={purpose:string|null;edits:GoalEdit[]};
export type GoalDraft={kind:'goal';version:'cashneuro-goal-context/1';purpose:string;opening:string;values:GoalValues;evidence:Partial<Record<GoalField,string>>;questionFields?:string[];related?:RelatedStage;relatedScenarios?:Partial<Record<RelatedStage['kind'],RelatedStage>>;relatedDrafts?:Partial<Record<RelatedStage['kind'],RelatedStage>>;budgetCandidate?:GoalBudgetEvidence;optimizationBasis?:string;optimizationSelection?:CategoryReduction[];budgetSource?:{calculationBasis?:string;from:string;through:string;dataRevision:string;accessRevision?:string;globalRevision?:number;date?:string;timezone?:string|null;coverage?:'unverified'|'partial'|'reconciled';amountRubles:string;optimizationPercent?:10|20;optimizationCategories?:CategoryReduction[]};monthlyPledge?:{amountRubles:string;quote:string};netIncome?:{amountRubles:string;quote:string};ambiguousTerms?:GoalTermsCandidate;mortgageTerms?:{annualRatePercent:string;months:number;quote:string}};
type GoalTermsCandidate={amountRubles:string;annualRatePercent:string;months:number;quote:string;role?:'mortgage'|'saving';amountConfirmed?:true};
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const en=(values:readonly string[])=>({type:'string',enum:values});
const text={type:'string',minLength:1,maxLength:1000};
const decimal={type:'string',minLength:1,maxLength:40,pattern:'^[0-9][0-9 ]*(?:[.,][0-9]{1,2})?$'};
export const goalParametersSchema=closed({purpose:{anyOf:[text,{type:'null'}]},edits:{type:'array',maxItems:8,items:{anyOf:[
 closed({field:en(moneyFields),value:decimal,quote:text}),closed({field:en(['annualRatePercent']),value:decimal,quote:text}),
 closed({field:en(['months']),value:{type:'integer',minimum:1,maximum:600},quote:text}),closed({field:en(['incomeBasis']),value:en(['net','gross']),quote:text})
]}}});
/** Closed, standalone request for a saving goal. Purpose is open vocabulary;
 * price, contribution and horizon must have distinct, literal grammatical roles.
 * Never use a price as a down payment or a term as a historical window. */
// The goal calculator only operates in RUB. A free-form purpose must not
// silently absorb a foreign currency qualifier and turn its numbers into RUB.
const nonRubleCodes=new Set<string>(Intl.supportedValuesOf('currency').filter(x=>x!=='RUB'));
export function foreignGoalUnit(q:string){
 const folded=foldSource(q);
 return /[$€£¥₴₿₺₾₹₩₸]|(?<!\p{L})(?:доллар\p{L}*|евро|юан\p{L}*|тенге|фунт\p{L}*|гривн\p{L}*|рупи\p{L}*|иен\p{L}*)(?!\p{L})/u.test(folded)||
  [...folded.matchAll(/(?<![a-z])([a-z]{3})(?![a-z])/gu)].some(x=>nonRubleCodes.has(x[1]!.toUpperCase()));
}
export function simpleGoalOpening(question:string):GoalParameters|null{
 const q=question.trim().replace(/[.!?]+$/u,'').trimEnd();if(q.length>220||foreignGoalUnit(q))return null;
 const h=/^(?:(?:подскажите|подскажи),?\s+)?(?:как\s+(?:(?:мне|нам|лучше|можно)\s+){0,2}(?:накопить|собрать|отложить)|(?:хочу|хотим|планирую|нужно)\s+накопить)\s+на\s+(.+)$/iu.exec(q);
 if(!h)return null;let rest=h[1]!;const edits:GoalEdit[]=[];
 for(let i=0;i<2;i++){
  const term=/(?:,?\s+)((?:за|в течение)\s+(\d{1,3})\s*(месяц(?:а|ев)?|мес\.?|год(?:а)?|лет))$/iu.exec(rest);
  if(term){const months=Number(term[2])*(term[3]!.toLowerCase().startsWith('мес')?1:12);if(months<1||months>600||edits.some(e=>e.field==='months'))return null;edits.push({field:'months',value:months,quote:term[1]!});rest=rest.slice(0,term.index);continue;}
  const price=new RegExp('(?:,?\\s+)(((?:стоимостью|стоимость|ценой|цена|целевая сумма))\\s*[:=]?\\s*('+amount+'))$','iu').exec(rest);
  if(price){const rub=money(foldSource(price[3]!)),field=foldSource(price[2]!)==='целевая сумма'?'targetRubles':'priceRubles';if(rub===null||BigInt(calculatorRublesMinor(rub))<=0n||edits.some(e=>e.field===field))return null;edits.push({field,value:rub,quote:price[1]!});rest=rest.slice(0,price.index);continue;}
  break;
 }
 const purpose=rest.trim();
 if(!/^[\p{L}][\p{L} -]{0,62}$/u.test(purpose)||/(?:^| )(?:если|чтобы|без|кроме|но|или|и|не|под|за|стоимост\p{L}*|ценой|вместо|затем|сравни\p{L}*|удали\p{L}*)(?: |$)/iu.test(purpose))return null;
 return {purpose,edits};
}
type SimplePatch={field:'months'|'monthly'|'initialRubles'|'targetRubles';value:string|number;quote:string};
function simpleAnswer(question:string,draft:GoalDraft):SimplePatch|null{
 if(!simpleGoalOpening(draft.opening)||draft.related||draft.ambiguousTerms)return null;
 const q=foldSource(question).trim().replace(/[.!?]+$/u,'').trimEnd(),asked=draft.questionFields?.length===1?draft.questionFields[0]:null;
 const term=/^(?:(?:за|срок(?: накопления)?\s*[:—-]?|в течение)\s+)?(\d{1,3})\s*(месяц(?:а|ев)?|мес\.?|год(?:а)?|лет)$/u.exec(q);
 if(term){const n=Number(term[1])*(term[2]!.startsWith('мес')?1:12);if(n>=1&&n<=600)return {field:'months',value:n,quote:question.trim()};return null;}
 const monthly=new RegExp('^(?:(?:могу|готов[аы]?|планирую) от(?:кладывать|ложить) |(?:ежемесячный взнос|взнос в месяц)\\s*[:=]?\\s*)?('+amount+') (?:в месяц|ежемесячно)$','u').exec(q);
 if(monthly){const r=money(monthly[1]!);return r===null?null:{field:'monthly',value:r,quote:question.trim()};}
 const down=new RegExp('^(?:(?:на |только на )?первоначальный взнос)\\s*[:=,—-]?\\s*('+amount+')$','u').exec(q);
 if(down){const r=money(down[1]!);return r===null?null:{field:'targetRubles',value:r,quote:question.trim()};}
 if(asked==='initialRubles'&&/^(?:пока ничего|пока нет|ничего не накоплено|с нуля)$/u.test(q))return {field:'initialRubles',value:'0.00',quote:question.trim()};
 if((asked==='initialRubles'||asked==='targetRubles')&&new RegExp('^'+amount+'$','u').test(q)){
  const r=money(q);return r===null?null:{field:asked,value:r,quote:question.trim()};
 }
 return null;
}

export function goalRequestSignal(question:string){
 if(simpleGoalOpening(question))return true;
 const q=foldSource(question).replace(/"[^"]*"|'[^']*'/gu,' ');
 return /(?<!\p{L})(?:накопить|откладывать|отложить|план накоплен\p{L}*|цель накоплен\p{L}*)(?!\p{L})/u.test(q)&&
  /(?:сколько|как|план|хочу|нужно|цель)/u.test(q)&&
  /(?<!\p{L})(?:зарплат\p{L}*|зп|доход(?:а|ы|ов|ом|ами)?|расход(?:ы|ов|ами|ам)?|бюджет\p{L}*|на жизнь|хватал\p{L}*)(?!\p{L})/u.test(q);
}
const amount='(?:\\d{1,3}(?: \\d{3})+|\\d+)(?:[.,]\\d{1,2})?\\s*(?:[кk](?!\\p{L})|(?:тыс\\.?|тысяч[а-я]*)|млн\\.?|миллион[а-я]*)?(?:\\s*(?:руб\\.?|руб(?:лей|ля|ль)|₽))?';
const boundary='(?<![\\p{L}\\p{N}.,+\\-])',end='(?![\\p{L}\\p{N}%+\\-]|[.,]\\d)';
// Accusative purchase object → genitive used by the independent price label.
// These are the existing priced-asset nouns, not goal IDs or request templates.
export const pricedObjects = {
 квартиру:'квартиры', жилье:'жилья', дом:'дома', машину:'машины',
 автомобиль:'автомобиля', покупку:'покупки', объект:'объекта'
} as const;
const labels:Record<MoneyField,string>={
 targetRubles:'(?:целевая сумма|сумма цели|цель накопления|цель|первоначальный взнос|(?:нужно|хочу|планирую) накопить(?: на [\\p{L}][\\p{L} -]{0,80})?[,;]\\s*(?:нужно|понадобится|требуется)|(?:нужно|хочу|планирую) накопить(?: на (?:первоначальный взнос|квартиру|машину|автомобиль|отпуск|ремонт|резерв))?)',
 initialRubles:'(?:(?:уже )?накоплено|(?:уже )?накопил(?:а)?|начальный капитал|начальная сумма|уже есть|текущие накопления)',
 priceRubles:'(?:(?:цена|стоимость)(?: (?:'+Object.values(pricedObjects).join('|')+'))?)',
 monthlyIncomeRubles:'(?:зп|зарплата|ежемесячный доход|доход в месяц|доход|получаю)',
 monthlyLivingRubles:'(?:ежемесячные расходы|расходы в месяц|расходы|на жизнь(?: нужно| оставляю)?|бюджет на жизнь|оставлять на жизнь)'
};
const suffix:Partial<Record<MoneyField,string>>={initialRubles:'(?:уже )?(?:накоплено|накопил(?:а)?|есть в накоплениях)',monthlyLivingRubles:'(?:в месяц )?на жизнь',monthlyIncomeRubles:'(?:в месяц )?(?:зарплата|доход)'};
type Evidence=GoalEdit&{start:number;end:number};
const rubles=(minor:bigint)=>(minor/100n).toString()+'.'+(minor%100n).toString().padStart(2,'0');
const goalMoney=(s:string)=>{const n=BigInt(calculatorRublesMinor(s));return (n/100n).toLocaleString('ru-RU')+(n%100n?','+(n%100n).toString().padStart(2,'0'):'')+' ₽';};
const fmt=(n:bigint)=>rubles(n).replace('.',',')+' ₽';
function money(literal:string){
 try{const v=BigInt(parseMoneyLiteral(literal.trim().replace(/(?<=\d)\s*[кk]$/u,' тыс')));return v>=0n&&v<=1_000_000_000_000_000n?rubles(v):null;}catch{return null;}
}
export function goalEvidence(question:string):Evidence[]{
 const q=foldSource(question),result:Evidence[]=[];
 for(const edit of simpleGoalOpening(question)?.edits??[]){const start=q.indexOf(foldSource(edit.quote));if(start>=0)result.push({...edit,start,end:start+foldSource(edit.quote).length});}
 const add=(field:GoalField,value:unknown,m:RegExpExecArray)=>{
  if(value!==null&&value!==undefined)result.push({field,value,quote:m[0].trim(),start:m.index,end:m.index+m[0].length} as Evidence);
 };
 for(const field of moneyFields){
  const before=new RegExp(boundary+labels[field]+'(?:\\s+(?:составляет|составит|будет|нужно|это|уже|на руки|после налогов|до налогов))*\\s*[:=—–-]?\\s*('+amount+')'+end,'gu');
  for(const m of q.matchAll(before)){
   const tail=q.slice(m.index+m[0].length);
   // Annual, weekly or daily figures must not be used as monthly budget.
   if((field==='monthlyIncomeRubles'||field==='monthlyLivingRubles')&&/^\s*(?:в|за|на)\s+(?:год|недел\p{L}*|день|сутки)(?!\p{L})/u.test(tail))continue;
   if(/^\s*(?:%|процент\p{L}*)/u.test(tail))continue;
   add(field,money(m[1]!),m);
  }
  if(suffix[field])for(const m of q.matchAll(new RegExp(boundary+'('+amount+')\\s+'+suffix[field]+'(?!\\p{L})','gu')))add(field,money(m[1]!),m);
 }
 // An asset's purchase price and cash already held are different roles.
 // Bare possession is eligible only inside a savings goal, as a whole
 // affirmative, own-money clause. Do not consume recurring income, debts,
 // earmarked reserves, alternatives, someone else's money or hypotheses.
 if(result.some(f=>f.field==='targetRubles')&&!foreignGoalUnit(q)&&
    !/(?:если|предположим|допустим|вместо|кроме|либо|(?:^| )или |(?:у (?:него|нее|них|брата|сестры|друга|родителей))|в долг|в кредит|заемн|занял|не трогать|не тратить|не учитыва|подушк|неприкосновенн|чужи)/u.test(q)){
  const object=Object.keys(pricedObjects).join('|');
  for(const m of q.matchAll(new RegExp('(?<![\\p{L}])(?:на |купить )?(?:'+object+') (?:за|стоимостью|по цене) ('+amount+')'+end+'(?=\\s*(?:[,.!?;]|$))','gu'))){const before=q.slice(0,m.index).split(/[;.!?,]/u).at(-1)??'';if(!/(?:^| )(?:не|вместо|без)(?: |$)/u.test(before))add('priceRubles',money(m[1]!),m);}
  for(const m of q.matchAll(new RegExp('(?:^|(?<=[.;,!])\\s*)(?:у меня |у нас )?(?:сейчас |на сегодня )?есть\\s+('+amount+')'+end+'(?=\\s*(?:[,.!?;]|$))','gu')))add('initialRubles',money(m[1]!),m);
 }
 for(const m of q.matchAll(/(?<!\p{L})(?:срок накопления(?:\s+на)?|накопить за)\s*[:=—–-]?\s*(\d{1,3})\s*(лет|год(?:а)?|месяц(?:а|ев)?|мес\.?)(?!\p{L})/gu)){
  const n=Number(m[1])*(m[2]!.startsWith('мес')?1:12);if(n>=1&&n<=600)add('months',n,m);
 }
 for(const m of q.matchAll(/(?<!\p{L})(?:доходность накоплений|доходность вклада|ставка (?:по )?вклад(?:а|у|е)?|процент по вкладу)\s*[:=—–-]?\s*(\d+(?:[.,]\d{1,2})?\s*(?:%|процент(?:а|ов)?)(?: годовых)?)(?!\p{L})/gu))add('annualRatePercent',localLoanRate(m[1]!),m);
 // Income basis must be attached to a recognized income literal.
 for(const e of result.filter(f=>f.field==='monthlyIncomeRubles')){
  const basis=/(на руки|после налогов|до налогов|до вычета налогов)/u.exec(e.quote)??/^\s+(на руки|после налогов|до налогов|до вычета налогов)(?!\p{L})/u.exec(q.slice(e.end));
  if(basis){const start=e.end+(basis.index??0);result.push({field:'incomeBasis',value:basis[1]!.startsWith('до ')?'gross':'net',quote:basis[1]!,start:sourceOccurrences(basis[1]!,e.quote).length?e.start:start,end:sourceOccurrences(basis[1]!,e.quote).length?e.end:start+basis[0].length});}
 }
 return result;
}
function equal(field:GoalField,a:unknown,b:unknown){
 if(typeof a==='string'&&typeof b==='string'&&field!=='incomeBasis'){try{return calculatorRublesMinor(a)===calculatorRublesMinor(b);}catch{return false;}}
 return a===b;
}
export function goalProjection(draft:GoalDraft){return {purpose:draft.purpose,values:structuredClone(draft.values),...(draft.related?{related:structuredClone(draft.related)}:{}),...(draft.budgetSource?{budgetSource:{from:draft.budgetSource.from,through:draft.budgetSource.through,amountRubles:draft.budgetSource.amountRubles}}:{}),...(draft.netIncome?{netIncome:structuredClone(draft.netIncome)}:{}),...(draft.ambiguousTerms?{ambiguousTerms:structuredClone(draft.ambiguousTerms)}:{}),...(draft.mortgageTerms?{mortgageTerms:structuredClone(draft.mortgageTerms)}:{})};}
export const disposableIncome=(draft:GoalDraft)=>draft.netIncome?.amountRubles??draft.values.monthlyIncomeRubles;
export function goalMissing(draft:GoalDraft):string[]{
 const v=draft.values;
 if(draft.ambiguousTerms)return [draft.ambiguousTerms.role?'goal_terms_amount':'goal_terms_role'];
 const missing=moneyFields.filter(f=>f!=='priceRubles'&&f!=='monthlyLivingRubles'&&(f==='monthlyIncomeRubles'?disposableIncome(draft)===undefined:v[f]===undefined)) as string[];
 if(v.incomeBasis==='gross'&&!draft.netIncome)missing.push('goal_net_income');
 if(v.monthlyLivingRubles===undefined&&v.months===undefined)missing.push('monthlyLivingRubles');
 return missing;
}
const correction=/^(?:исправь|исправьте|измени|измените|поменяй|поменяйте|уточняю|поправка|на самом деле|а теперь|теперь)(?:[,: ]|$)/u;
/** Unassigned facts stay separate from confirmed values. */
function termsCandidate(question:string):GoalTermsCandidate|null{
 const m=/^(\d[\d ]*(?:[.,]\d{1,2})?\s*(?:[кk]|тыс(?:яч[а-я]*)?|млн|миллион[а-я]*|руб(?:лей|ля|ль)?|₽))\s*,\s*(\d+(?:[.,]\d{1,2})?\s*%)\s*,\s*(\d{1,3})\s*(лет|год(?:а)?|месяц(?:а|ев)?)[.!?]*$/u.exec(foldSource(question));
 if(!m)return null;
 const amountRubles=money(m[1]!),annualRatePercent=localLoanRate(m[2]!),months=Number(m[3])*(m[4]!.startsWith('мес')?1:12);
 return amountRubles===null||annualRatePercent===null||months<1||months>600?null:{amountRubles,annualRatePercent,months,quote:question.trim()};
}
function termsChoice(question:string):'mortgage'|'saving'|'skip'|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(/^(?:это (?:ипотека|условия ипотеки)|(?:ставка и срок|срок и ставка) (?:относятся к ипотеке|ипотеки)|для ипотеки|ипотека)$/u.test(q))return 'mortgage';
 if(/^(?:это (?:накопления|условия накопления|условия накоплений)|(?:ставка и срок|срок и ставка) (?:относятся к накоплениям|накопления|накоплений|вклада)|для накоплений|для вклада|накопления)$/u.test(q))return 'saving';
 if(/^(?:пока не учитывай (?:ставку и срок|эти условия)|не учитывай (?:ставку и срок|эти условия)|пока без процентов и срока|пропусти эти условия)$/u.test(q))return 'skip';
 return null;
}
function netIncomeAnswer(question:string):{amountRubles:string;quote:string}|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').replace(correction,'').trim();
 const before=new RegExp('^(?:(?:зарплата|доход) )?(?:на руки|после налогов|чистыми|чистый доход)\\s*[:=—–-]?\\s*('+amount+')(?: в месяц| ежемесячно)?$','u');
 const after=new RegExp('^(?:(?:зарплата|доход) )?('+amount+')\\s+(?:на руки|после налогов|чистыми)(?: в месяц| ежемесячно)?$','u');
 const m=before.exec(q)??after.exec(q),amountRubles=m?money(m[1]!):null;
 return amountRubles===null?null:{amountRubles,quote:question.trim()};
}
function resolveTermsChoice(draft:GoalDraft,choice:'mortgage'|'saving'|'skip'){
 const candidate=draft.ambiguousTerms!;
 if(choice==='skip'){delete draft.ambiguousTerms;return;}
 if(!candidate.amountConfirmed&&!(draft.values.initialRubles!==undefined&&equal('initialRubles',draft.values.initialRubles,candidate.amountRubles))){
  draft.ambiguousTerms={...candidate,role:choice};return;
 }
 const {annualRatePercent,months,quote}=candidate;
 if(choice==='saving'){
  for(const [field,value]of [['annualRatePercent',annualRatePercent],['months',months]] as const){
   const old=draft.values[field];if(old!==undefined&&!equal(field,old,value))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
   Object.assign(draft.values,{[field]:value});draft.evidence[field]=quote;
  }
 }else{
  const old=draft.mortgageTerms;
  if(old&&(!equal('annualRatePercent',old.annualRatePercent,annualRatePercent)||old.months!==months))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
  draft.mortgageTerms={annualRatePercent,months,quote};
 }
 delete draft.ambiguousTerms;
}

function uniqueEvidence(question:string){
 const facts=new Map<GoalField,Evidence>(),source=foldSource(question);
 for(const fact of goalEvidence(question)){
  // Do not turn a negated value or a proposed alternative into a fact.
  if(/(?:^|[\s,;])(?:не|неверно|не именно)\s*$/u.test(source.slice(0,fact.start))||
     /^\s*(?:или|либо)\s+\d/u.test(source.slice(fact.end)))throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  const old=facts.get(fact.field);if(old&&!equal(fact.field,old.value,fact.value))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
  if(!old)facts.set(fact.field,fact);
 }
 return facts;
}
export function mergeGoal(params:GoalParameters,question:string,previous?:GoalDraft):GoalDraft{
 const q=foldSource(question);if(foreignGoalUnit(q))throw new TypeError('TASK_GOAL_RUBLES_REQUIRED');
 if(previous&&params.purpose===null&&!params.edits.length){
  const patch=simpleAnswer(question,previous);if(patch){const next=structuredClone(previous);
   if(patch.field==='monthly'){if(next.monthlyPledge&&!equal('initialRubles',next.monthlyPledge.amountRubles,patch.value))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');next.monthlyPledge={amountRubles:String(patch.value),quote:patch.quote};}
   else{const old=next.values[patch.field];if(old!==undefined&&!equal(patch.field,old,patch.value))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');Object.assign(next.values,{[patch.field]:patch.value});next.evidence[patch.field]=patch.quote;}
   return next;}
 }
 if(previous&&q===foldSource(previous.opening)&&params.purpose===null&&!params.edits.length)return structuredClone(previous);
 if(previous&&params.purpose===null&&!params.edits.length){
  const next=structuredClone(previous),candidate=termsCandidate(question),choice=termsChoice(question),net=netIncomeAnswer(question);
  if(candidate){
   if(next.ambiguousTerms){
    const old=next.ambiguousTerms;
    if(!equal('initialRubles',old.amountRubles,candidate.amountRubles)||!equal('annualRatePercent',old.annualRatePercent,candidate.annualRatePercent)||old.months!==candidate.months)throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
    return next;
   }
   next.ambiguousTerms=candidate;return next;
  }
  if(choice&&next.ambiguousTerms){resolveTermsChoice(next,choice);return next;}
  if(net){
   const confirmed=next.netIncome?.amountRubles??(next.values.incomeBasis==='net'?next.values.monthlyIncomeRubles:undefined);
   if(confirmed!==undefined&&!equal('monthlyIncomeRubles',confirmed,net.amountRubles)&&!correction.test(q))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
   next.netIncome=net;return next;
  }
 }
 const facts=uniqueEvidence(question);
 if(params.purpose!==null&&!sourceOccurrences(params.purpose,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
 if(previous&&params.purpose!==null&&!sourceOccurrences(params.purpose,previous.opening).length)throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
 const draft:GoalDraft=previous?structuredClone(previous):{kind:'goal',version:'cashneuro-goal-context/1',purpose:params.purpose??'накопления',opening:question,values:{},evidence:{}};
 const missing=goalMissing(draft);
 const bare=previous&&missing.length===1&&moneyFields.includes(missing[0] as MoneyField)&&/^\d[\d ]*(?:[.,]\d{1,2})?\s*(?:[кk]|тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*|руб(?:лей|ля|ль)?\.?|₽)[.!?]*$/u.test(q)?money(q.replace(/[.!?]+$/u,'')):null;
 for(const edit of params.edits){
  if(!sourceOccurrences(edit.quote,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  const actual=facts.get(edit.field);
  if(actual){
   if(!equal(edit.field,actual.value,edit.value)||!sourceOccurrences(edit.quote,actual.quote).length&&!sourceOccurrences(actual.quote,edit.quote).length)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
  }else if(bare!==null&&edit.field===missing[0]&&equal(edit.field,bare,edit.value))facts.set(edit.field,{...edit,start:0,end:q.length});
  else throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
 }
 for(const fact of facts.values()){
  const old=draft.values[fact.field];
  if(old!==undefined&&!equal(fact.field,old,fact.value)&&!correction.test(q))throw new TypeError('TASK_GOAL_FIELD_CONFLICT');
  if(fact.field==='monthlyIncomeRubles'&&old!==undefined&&!equal(fact.field,old,fact.value))delete draft.netIncome;
  if(fact.field==='monthlyLivingRubles'){delete draft.budgetSource;delete draft.budgetCandidate;delete draft.optimizationBasis;delete draft.optimizationSelection;}
  Object.assign(draft.values,{[fact.field]:fact.value});draft.evidence[fact.field]=fact.quote;
 }
 if(draft.ambiguousTerms){
  const candidate=draft.ambiguousTerms;
  if([...facts.values()].some(f=>moneyFields.includes(f.field as MoneyField)&&equal(f.field,f.value,candidate.amountRubles))){
   candidate.amountConfirmed=true;if(candidate.role)resolveTermsChoice(draft,candidate.role);
  }
 }
 return draft;
}
export type GoalExecution={input:{kind:'goal_term';targetRubles:string;initialRubles:string;annualRatePercent:string;monthlyAdditionRubles:string}|{kind:'savings_goal';targetRubles:string;initialRubles:string;annualRatePercent:string;months:number};monthlyAvailableMinor:string|null;incomeConditional:boolean};
type GoalPlan={missing:string[];code:string;message:string}|{execution:GoalExecution};
export function goalPlan(draft:GoalDraft):GoalPlan{
 const v=draft.values,missing=goalMissing(draft),m=(value:string)=>BigInt(calculatorRublesMinor(value));
 const summary=[v.targetRubles!==undefined?'Цель — '+fmt(m(v.targetRubles)):null,v.initialRubles!==undefined?'уже накоплено '+fmt(m(v.initialRubles)):null,
  v.monthlyIncomeRubles!==undefined?'указанный доход '+fmt(m(v.monthlyIncomeRubles))+' в месяц':null,draft.netIncome?'доход после налогов '+fmt(m(draft.netIncome.amountRubles))+' в месяц':null,v.priceRubles!==undefined?'цена покупки '+fmt(m(v.priceRubles)):null].filter(Boolean).join('; ');
 const prefix=summary?summary+'. ':'';
 if(draft.ambiguousTerms){
  const c=draft.ambiguousTerms;
  return {missing,code:'TASK_GOAL_TERMS_ROLE_REQUIRED',message:prefix+(c.role?'Назначение ставки и срока уточнено. Прежде чем применить эти условия, уточните, что означает сумма '+fmt(BigInt(calculatorRublesMinor(c.amountRubles)))+'.':'Уточните, к чему относятся ставка '+c.annualRatePercent.replace('.',',')+'% и срок '+c.months+' мес.: к накоплениям или будущей ипотеке?')+' Ранее подтверждённые условия не изменены. Можно сказать «пока не учитывай эти условия».'};
 }
 const opening=simpleGoalOpening(draft.opening);
 if(opening&&!draft.related&&!draft.budgetSource&&disposableIncome(draft)===undefined&&v.monthlyLivingRubles===undefined&&!draft.ambiguousTerms){
  const target=v.targetRubles??v.priceRubles,months=v.months,monthly=draft.monthlyPledge?.amountRubles;
  const sumNotice=v.targetRubles!==undefined?'Цель — '+goalMoney(v.targetRubles)+'. ':v.priceRubles!==undefined?'Цена покупки — '+goalMoney(v.priceRubles)+'. ':'';
  const ask=(field:string,msg:string):GoalPlan=>({missing:[field],code:'TASK_GOAL_INPUT_REQUIRED',message:sumNotice+msg});
  if(target===undefined||m(target)===0n)return ask('targetRubles',(months?'Срок уже указан: '+months+' мес. ':'')+
   (/квартир|жиль|дом(?:$|а|\s)|ипотек/u.test(foldSource(draft.purpose))?'Сколько хотите накопить: всю стоимость жилья или только первоначальный взнос? Назовите сумму в рублях.':'Какую сумму хотите накопить на '+draft.purpose+'?'));
  if(months===undefined&&monthly===undefined)return ask('goal_schedule_choice','Сколько вы готовы откладывать в месяц? Посчитаю, когда накопите сумму. Или назовите желаемый срок, например «3 месяца», чтобы узнать нужный взнос.'+(v.targetRubles===undefined?' Для полной покупки ориентируюсь на указанную цену; если нужен только взнос, назовите его сумму.':''));
  if(v.initialRubles===undefined)return ask('initialRubles',(months?'Срок — '+months+' мес. ':'Планируемый взнос — '+fmt(m(monthly!))+' в месяц. ')+'Сколько уже отложено? Если начинаете с нуля, так и напишите.');
  if(!months&&monthly!==undefined&&m(monthly)===0n&&m(v.initialRubles)<m(target))return ask('goal_schedule_choice','Без пополнений цель пока не достигается. Какой ежемесячный взнос или срок хотите рассмотреть?');
  const input:GoalExecution['input']=months!==undefined?{kind:'savings_goal',targetRubles:target,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',months}:
   {kind:'goal_term',targetRubles:target,initialRubles:v.initialRubles,annualRatePercent:v.annualRatePercent??'0',monthlyAdditionRubles:monthly!};
  return {execution:{input,monthlyAvailableMinor:null,incomeConditional:false}};
 }
 if(missing.length){
  const labels:Record<string,string>={targetRubles:'сколько всего нужно накопить',initialRubles:'сколько уже накоплено',monthlyIncomeRubles:'доход в месяц',monthlyLivingRubles:'сколько нужно оставлять на жизнь в месяц с учётом обязательных расходов',goal_net_income:'доход после налогов (на руки)'};
  return {missing,code:'TASK_GOAL_INPUT_REQUIRED',message:prefix+'Уточните '+missing.map(f=>labels[f]??f).join(' и ')+'. Для базового плана ставку можно не указывать: рассчитаю без процентов.'+(missing.includes('monthlyLivingRubles')?' Если не знаете бюджет на жизнь, могу проанализировать ваши сохранённые расходы за три полных месяца.':'')};
 }
 const target=m(v.targetRubles!),initial=m(v.initialRubles!),income=m(disposableIncome(draft)!),available=income-(v.monthlyLivingRubles===undefined?0n:m(v.monthlyLivingRubles));
 const conflict=(message:string):GoalPlan=>({missing:['goal_budget_choice'],code:'TASK_GOAL_BUDGET_CONFLICT',message:prefix+message+' Могу отдельно проанализировать потенциально сокращаемые расходы: напишите «на чем можно сэкономить?». Цель и остальные условия сохранены.'});
 if(available<0n)return conflict('Указанные расходы превышают доход на '+fmt(-available)+' в месяц. Сначала нужно устранить дефицит. Уточните, какую статью бюджета или источник дохода можно изменить.');
 if(target>initial&&available===0n&&v.months===undefined)return conflict('Свободных денег для регулярных накоплений сейчас нет. Уточните, какое условие бюджета можно изменить.');
 const rate=v.annualRatePercent??'0',input:GoalExecution['input']=v.months!==undefined?{kind:'savings_goal',targetRubles:v.targetRubles!,initialRubles:v.initialRubles!,annualRatePercent:rate,months:v.months}:
  {kind:'goal_term',targetRubles:v.targetRubles!,initialRubles:v.initialRubles!,annualRatePercent:rate,monthlyAdditionRubles:rubles(target<=initial?0n:available)};
 try{
  const result=calculateFinancial(input);
  if(!('metrics' in result)||result.kind!=='savings_goal'&&result.kind!=='goal_term')throw new TypeError('TASK_GOAL_PLAN_INVALID');
  const addition=BigInt(metric(result,'monthly_addition'));
  if(BigInt(metric(result,'ending'))<target||addition>available)return conflict('Для заданного срока нужно откладывать '+fmt(addition)+' в месяц, а доступно не более '+fmt(available)+'. Уточните, можно ли увеличить взнос или продлить срок.');
 }catch(error){if(!(error instanceof TypeError)||!/^CALCULATOR_/u.test(error.message))throw error;return conflict('При заданных условиях цель не достигается в пределах поддерживаемого срока расчёта. Уточните бюджет или срок накопления.');}
 return {execution:{input,monthlyAvailableMinor:available.toString(),incomeConditional:!draft.netIncome&&v.incomeBasis!=='net'}};
}
export function goalLocalEdits(question:string,draft:GoalDraft):GoalParameters|null{
 const q=foldSource(question),facts=goalEvidence(question);
 if(simpleAnswer(question,draft))return {purpose:null,edits:[]};
 if(relatedRequest(question,draft)||optimizationChoice(question)!==null||categoryOptimizationForDraft(question,draft)||acceptsCategoryOptimization(question,draft)||goalMarketRequest(question,draft))return {purpose:null,edits:[]};
 if(q===foldSource(draft.opening)||asksGoalBudget(question)&&(!genericBudgetDelegation(question)||(draft.questionFields??goalMissing(draft)).some(f=>f==='monthlyLivingRubles'||f==='goal_budget_choice'))||asksGoalOptimization(question)||acceptsGoalBudget(question)||termsCandidate(question)||draft.ambiguousTerms&&termsChoice(question)||netIncomeAnswer(question))return {purpose:null,edits:[]};
 if(!facts.length){
  const missing=goalMissing(draft);
  if(missing.length===1&&moneyFields.includes(missing[0] as MoneyField)&&/^\d[\d ]*(?:[.,]\d{1,2})?\s*(?:[кk]|тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*|руб(?:лей|ля|ль)?\.?|₽)[.!?]*$/u.test(q)){
   const value=money(q.replace(/[.!?]+$/u,''));if(value!==null)return {purpose:null,edits:[{field:missing[0] as MoneyField,value,quote:question.trim()}]};
  }
  return null;
 }
 const rest=q.split('').map((c,i)=>facts.some(f=>i>=f.start&&i<f.end)?' ':c).join('').replace(/[\s,.;:!?—–-]+/gu,' ').trim();
 if(rest&&!/^(?:(?:исправь|исправьте|измени|измените|поменяй|поменяйте|уточняю|поправка|на самом деле|а теперь|теперь) )?(?:(?:и|в месяц|ежемесячно)(?: |$))*$/u.test(rest+' '))return null;
 if(new Set(facts.map(f=>f.field)).size!==facts.length)return null;
 return {purpose:null,edits:facts.map(({field,value,quote})=>({field,value,quote}) as GoalEdit)};
}
export function goalAmbiguousTuple(question:string){return termsCandidate(question)!==null;}
export function goalResultText(draft:GoalDraft,execution:GoalExecution,result:{metrics:{value:string}[]}){
 const contribution=BigInt(metric(result,'monthly_addition'));
 if(execution.monthlyAvailableMinor===null)return 'По введённому плану: '+(draft.values.targetRubles===undefined?'ориентир — полная цена покупки ':'цель — ')+fmt(BigInt(calculatorRublesMinor(execution.input.targetRubles)))+
  ', уже отложено '+fmt(BigInt(calculatorRublesMinor(execution.input.initialRubles)))+'. '+(execution.input.kind==='savings_goal'?
  'Чтобы накопить за '+execution.input.months+' мес., нужно откладывать '+fmt(contribution)+' в месяц.':'При взносе '+fmt(contribution)+' в месяц срок составит '+metric(result,'months')+' мес.')+
  (draft.values.annualRatePercent===undefined?' Расчёт без процентов.':' Доходность условная.')+' Подходит ли этот взнос вашему бюджету, можно проверить отдельно по доходам и расходам.';
 const income=BigInt(calculatorRublesMinor(disposableIncome(draft)!));
 return 'Цель: '+fmt(BigInt(calculatorRublesMinor(draft.values.targetRubles!)))+'. '+(execution.incomeConditional?'Если указанный доход — сумма на руки, ': '')+ (execution.input.kind==='goal_term'?'ежемесячно можно откладывать до ':'для заданного срока ежемесячно нужно откладывать ')+fmt(contribution)+', останется '+fmt(income-contribution)+' на жизнь и другие расходы. Срок накопления — '+metric(result,'months')+' мес. '+(draft.values.monthlyLivingRubles===undefined?'Достаточность остатка на жизнь не проверена: бюджет не указан. ':'Сумма на жизнь сохранена по указанному бюджету; неучтённые обязательства могут изменить результат. ')+(draft.budgetSource?'Бюджет на жизнь принят как согласованный сценарий '+(draft.budgetSource.optimizationCategories?'экономии по выбранным категориям ('+draft.budgetSource.optimizationCategories.map(c=>c.label+' −'+c.percent+'%').join(', ')+') по операциям за ':draft.budgetSource.optimizationPercent?'экономии '+draft.budgetSource.optimizationPercent+'% по операциям за ':'по операциям за ')+draft.budgetSource.from+' — '+draft.budgetSource.through+'. ':'')+(draft.values.annualRatePercent===undefined?'Базовый сценарий без процентов. Можно отдельно сравнить способы накопления: напишите «сравни способы накопления».':'Ставка — условие сценария, не гарантированная доходность.')+(draft.values.priceRubles!==undefined?' Можно также рассчитать будущую ипотеку.':'')+' Чтобы проверить устойчивость плана, можно рассчитать сценарий снижения дохода.';
}
