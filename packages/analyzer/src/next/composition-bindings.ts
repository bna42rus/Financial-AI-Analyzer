/** Bounded report fact dependencies. The model names a semantic fact;
 * only the existing financial executor supplies its value. No inferred
 * bank balance, placeholder money, arbitrary formula, or runtime tool. */
import {bindReportValues,deriveReportFact,factDisplay,sectionFacts} from '../report.ts';
import type {Fact,ReportSection} from '../report.ts';
import {readCapability,registryVersion,parseTool} from '../registry.ts';
import type {Query} from '../registry.ts';
import {parseCalculatorInput} from '../calculators.ts';
import type {LoanInput} from '../calculators.ts';
import type {GeneralCalculatorInput,GeneralCalculatorKind} from './calculation.ts';
import type {CompositionSection,CompositionDraftSection,CompositionResult} from './tasks.ts';
import type {Presentation,ReportStep} from './intent.ts';

export const compositionBindingFields=['baseRubles','monthlyExpensesRubles','monthlyIncomeRubles','targetRubles','reserveRubles'] as const;
export const compositionReadBindingFields=['amountAtLeast','amountAtMost','amountAbove','amountBelow'] as const;
export type ReadBindingField=typeof compositionReadBindingFields[number];
export const compositionLoanBindingFields=['principalRubles'] as const;
export const compositionFactKeys=['total','monthly_average','ending','interest','contributed','principal','payment','total_paid','target','shortfall','share'] as const;
export type CompositionBinding=ReportStep['bindings'][number];
export type BoundCalculationSection={key:string;kind:'bound_calculation';presentation:Presentation;calculator:GeneralCalculatorKind;
 input:Record<string,unknown>;bindings:CompositionBinding[];asOf:string};

export type BoundLoanSection={key:string;kind:'bound_loan';presentation:Presentation;calculator:'loan';
 input:Partial<Omit<LoanInput,'kind'>>&{payment:LoanInput['payment']};bindings:CompositionBinding[];asOf:string};

function completedMonths(query:Query,asOf:string):number|null{
 const {from,through,postedFrom,postedThrough}=query.filter;
 if(!from||!through||postedFrom||postedThrough||query.options?.dateBasis==='posted'||through>=asOf||!from.endsWith('-01'))return null;
 const year=Number(through.slice(0,4)),month=Number(through.slice(5,7));
 if(through!==new Date(Date.UTC(year,month,0)).toISOString().slice(0,10))return null;
 const months=(year-Number(from.slice(0,4)))*12+month-Number(from.slice(5,7))+1;
 return Number.isSafeInteger(months)&&months>0&&months<=600?months:null;
}
type Descriptor={key:string;label:string;monthly?:true;targetFields?:readonly string[]};
const financialFacts:Partial<Record<GeneralCalculatorKind,Record<string,Descriptor>>>={
 deposit:{ending:{key:'ending',label:'Итог вклада'},interest:{key:'interest',label:'Проценты по вкладу'},contributed:{key:'contributed',label:'Внесено во вклад'}},
 reserve:{target:{key:'metric1',label:'Целевой финансовый резерв',targetFields:['targetRubles','reserveRubles']},shortfall:{key:'metric3',label:'Недостающая сумма резерва',targetFields:['targetRubles']}},
 // Scenario metrics are existing stable outputs, not additional formulas.
 // Only goal-like quantities may populate a new target. None imply that
 // the user already holds the money or can actually borrow it.
 savings_goal:{target:{key:'metric1',label:'Цель накопления',targetFields:['targetRubles']},ending:{key:'metric4',label:'Расчётный итог накоплений'}},
 goal_term:{target:{key:'metric1',label:'Цель накопления',targetFields:['targetRubles']},ending:{key:'metric4',label:'Расчётный итог накоплений'}},
 loan_capacity:{principal:{key:'metric1',label:'Расчётная сумма кредита'},payment:{key:'metric2',label:'Расчётный обычный платёж'},interest:{key:'metric3',label:'Проценты по расчётному кредиту'}},
 loan_term:{interest:{key:'metric2',label:'Проценты по расчётному кредиту'},total_paid:{key:'metric3',label:'Всего выплат по расчётному кредиту'}},
 percentage:{share:{key:'metric2',label:'Доля от суммы'}},
};
const loanFacts:Record<string,Descriptor>={
 principal:{key:'principal',label:'Сумма кредита'},payment:{key:'payment',label:'Обычный платёж'},
 interest:{key:'interest',label:'Проценты по кредиту'},total_paid:{key:'total_paid',label:'Всего выплат по кредиту'},
};
/** Static fact/type/role check. Unknown output capabilities fail closed.
 * Generic money is not automatically an available balance or monthly flow. */
function descriptor(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):Descriptor|null{
 const {field,fact}=binding;
 if(!(compositionBindingFields as readonly string[]).includes(field)||!(compositionFactKeys as readonly string[]).includes(fact))return null;
 if(section.kind==='pending_read')return null;
 if(section.kind==='read'){
  const q=section.query;
  if(q.grouping!=='none'||q.comparison!=='none'||q.options?.statistic&&q.options.statistic!=='sum'||
   q.options?.purpose&&q.options.purpose!=='summary'||readCapability.factUnit(q.metric)!=='minor_rub')return null;
  if(fact==='total'&&field==='baseRubles')return {key:'total',label:'Сумма по выбранным операциям'};
  if(fact!=='monthly_average'||!completedMonths(q,asOf))return null;
  const expense=q.metric==='expenses'||q.metric==='gross_expenses',income=q.metric==='income';
  if(!expense&&!income||field!=='baseRubles'&&!(expense&&field==='monthlyExpensesRubles')&&!(income&&field==='monthlyIncomeRubles'))return null;
  return {key:'monthly_average',label:expense?'Среднемесячные расходы':'Среднемесячные доходы',monthly:true};
 }
 if(section.kind==='loan'||section.kind==='pending_loan'||section.kind==='bound_loan'){
  // An incomplete source exposes only its declared output capability.
  // The actual value is resolved from the completed, guarded calculation.
  if((section.kind==='loan'?section.inputs.length!==1:!section.input.payment)||field!=='baseRubles')return null;
  return Object.hasOwn(loanFacts,fact)?loanFacts[fact]!:null;
 }
 const kind=section.kind==='bound_calculation'?section.calculator:section.input.kind;
 const supported=financialFacts[kind];
 const result=supported&&Object.hasOwn(supported,fact)?supported[fact]!:null;
 return result&&(field==='baseRubles'||result.targetFields?.includes(field))?result:null;
}
export function supportsCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 return descriptor(section,binding,asOf)!==null;
}
/** Explicitly selected monetary amount, not evidence of affordability,
 * availability of funds or bank approval. No generic unit coercion. */
export function supportsReadCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 return (compositionReadBindingFields as readonly string[]).includes(binding.field)&&descriptor(section,{...binding,field:'baseRubles'},asOf)!==null;
}
export function supportsLoanCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 return binding.field==='principalRubles'&&binding.fact!=='monthly_average'&&
  descriptor(section,{...binding,field:'baseRubles'},asOf)!==null;
}
const unavailable=():never=>{throw new TypeError('TASK_COMPOSITION_FACT_UNAVAILABLE');};
function sourceFact(section:CompositionSection,result:CompositionResult,binding:CompositionBinding,index:number,asOf:string):Fact{
 const d=descriptor(section,binding,asOf);
 if(!d||result.key!==section.key||result.kind!==section.kind)return unavailable();
 const prefix='s'+index+'.';
 let report:ReportSection;
 if(section.kind==='read'&&result.kind==='read'){
  const query=result.query??section.query;
  const value=result.result.totals[query.metric];
  if(typeof value!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(value)||result.result.comparisonFilter!==null)return unavailable();
  // Check returned period before trusting a flow. Empty ledger coverage is
  // not evidence of a complete month's spending.
  if(result.result.filter.from!==query.filter.from||result.result.filter.through!==query.filter.through||
   result.result.filter.postedFrom!==query.filter.postedFrom||result.result.filter.postedThrough!==query.filter.postedThrough||
   section.bindings?.length&&(result.result.filter.amountFrom!==query.filter.amountFrom||result.result.filter.amountThrough!==query.filter.amountThrough||result.result.filter.amountBasis!==query.filter.amountBasis))return unavailable();
  if(d.monthly&&result.result.operationCount===0)return unavailable();
  report={index,label:d.label,answer:{registryVersion,mode:'deterministic',text:'',query,result:result.result}};
 }else if(result.kind==='bound_loan'){
  if(section.kind!=='bound_loan')return unavailable();
  report={index,label:d.label,calculation:result.result};
 }else if(result.kind==='loan'){
  if(result.results.length!==1)return unavailable();
  report={index,label:d.label,calculation:result.results[0]!};
 }else if(result.kind==='calculation'||result.kind==='bound_calculation'){
  if(section.kind!=='calculation'&&section.kind!=='bound_calculation'||result.result.kind!==(section.kind==='calculation'?section.input.kind:section.calculator))return unavailable();
  report={index,label:d.label,calculation:result.result};
 }else return unavailable();
 const facts=sectionFacts(report);
 let fact:Fact|undefined;
 if(d.monthly){
  const months=facts.find(f=>f.ref===prefix+'full_months'),total=facts.find(f=>f.ref===prefix+'sum');
  if(!months||!total||!total.flow||total.periodMonths!==Number(months.value)||!Number(months.value))return unavailable();
  // Existing exact minor-unit arithmetic and monthly period propagation.
  fact=deriveReportFact({kind:'derive',label:d.label,operation:'divide',left:total.ref,right:{ref:months.ref}},index,facts);
  if(fact.periodMonths!==1)return unavailable();
 }else fact=facts.find(f=>f.ref===prefix+d.key);
 if(!fact||fact.unit!=='money'||! /^-?(?:0|[1-9]\d*)$/u.test(fact.value))return unavailable();
 return {...fact,ref:prefix+binding.fact,label:d.label,display:factDisplay(fact.value,'money')};
}
/** Called on already completed preceding sections only. All facts remain
 * server-owned; the final calculator uses the original closed schema. */
function boundValues(section:BoundCalculationSection|BoundLoanSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const facts:Fact[]=[],bindings:{field:string;ref:string}[]=[];
 for(const binding of section.bindings){
  const index=previous.findIndex(part=>part.key===binding.step);
  const source=previous[index],result=results[index];
  if(!source||!result||Object.hasOwn(section.input,binding.field))return unavailable();
  if(section.kind==='bound_loan'&&!supportsLoanCompositionBinding(source,binding,section.asOf))return unavailable();
  const fact=sourceFact(source,result,section.kind==='bound_loan'?{...binding,field:'baseRubles'}:binding,index+1,section.asOf);
  facts.push(fact);bindings.push({field:binding.field,ref:fact.ref});
 }
 return {bindings,facts};
}
export function resolveBoundCompositionInput(section:BoundCalculationSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const {bindings,facts}=boundValues(section,previous,results);
 try{
  const input=parseCalculatorInput(bindReportValues({kind:section.calculator,...section.input},bindings,facts));
  if(input.kind==='loan'||input.kind!==section.calculator)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  return {input:input as GeneralCalculatorInput,facts};
 }catch(error){
  if(error instanceof TypeError)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  throw error;
 }
}

export function resolveBoundLoanInput(section:BoundLoanSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const {bindings,facts}=boundValues(section,previous,results);
 try{
  const input=parseCalculatorInput(bindReportValues({kind:'loan',...section.input,prepayments:section.input.prepayments??[],rateChanges:section.input.rateChanges??[]},bindings,facts));
  if(input.kind!=='loan'||input.payment!==section.input.payment)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  return {input,facts};
 }catch(error){
  if(error instanceof TypeError)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  throw error;
 }
}

/** Bind only a monetary threshold. Original scope and literal limits are
 * intersected, never replaced; absolute amounts are explicit in this contract. */
export function resolveBoundRead(section:Extract<CompositionSection,{kind:'read'}>,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const query=structuredClone(section.query),facts:Fact[]=[];
 if(!section.bindings?.length||!section.asOf)return unavailable();
 if(query.filter.amountBasis==='signed_operation')throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
 const f=query.filter;
 if([f.amountFrom,f.amountThrough].some(v=>v!==undefined&&BigInt(v)<0n))throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
 for(const binding of section.bindings){
  const index=previous.findIndex(part=>part.key===binding.step),source=previous[index],result=results[index];
  if(!source||!result||!supportsReadCompositionBinding(source,binding,section.asOf))return unavailable();
  const fact=sourceFact(source,result,{...binding,field:'baseRubles'},index+1,section.asOf);
  const n=BigInt(fact.value);if(n<0n)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  const lower=binding.field==='amountAtLeast'||binding.field==='amountAbove';
  const limit=n+(binding.field==='amountAbove'?1n:binding.field==='amountBelow'?-1n:0n);
  if(limit<0n)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  const key=lower?'amountFrom':'amountThrough',old=f[key];
  f[key]=(old===undefined||(lower?limit>BigInt(old):limit<BigInt(old))?limit:BigInt(old)).toString();
  facts.push(fact);
 }
 f.amountBasis='absolute_operation';
 try{return {query:parseTool(query) as Query,facts};}catch(error){if(error instanceof TypeError)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');throw error;}
}
