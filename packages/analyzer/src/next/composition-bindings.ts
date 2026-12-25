import {specialReportFacts} from './special-report-facts.ts';
import {expressionFactKeys,extendedDecisionFactKeys,specialReportFactDescriptors} from './composition-fact-registry.ts';
import {financialMetric} from '../financial-metrics.ts';
import {selectedGroupTotalFact,selectedGroupTotalLabel} from '../group-filter.ts';
import {cohortRefundFacts,validRefundCohortResult} from './aggregate-read.ts';
import {specializedFacts,specializedFields,validSpecializedResult} from './specialized-read.ts';
import {contractFact,contractField,contractScenarioMatches,contractTermsFact,isContractTerms} from './composition-contract-terms.ts';
import {goalPlan} from './goal-context.ts';
import {canonicalFinancial} from './financial-equality.ts';
import {cohortRefundFactDescriptors} from './composition-fact-registry.ts';
/** Bounded report fact dependencies. The model names a semantic fact;
 * only the existing financial executor supplies its value. No inferred
 * bank balance, placeholder money, arbitrary formula, or runtime tool. */
import {bindReportValues,deriveReportFact,factDisplay,sectionFacts} from '../report.ts';
import type {Fact,ReportSection} from '../report.ts';
import {readCapability,registryVersion,parseTool} from '../registry.ts';
import type {Query} from '../registry.ts';
import {parseCalculatorInput} from '../calculators.ts';
import {assertReadResultScope} from './composition-errors.ts';
import {assessMonthlyFlow,fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
import type {MonthlyFlowEvidence} from '../../../finance-core/src/monthly-flow-evidence.ts';
import {runtimeCalendarScheduleFacts} from '../cashflow-calendar.ts';
import {supportsCalendarSchedule,resolveCalendarSchedules} from './calendar-schedule-bindings.ts';
import type {LoanInput} from '../calculators.ts';
import type {GeneralCalculatorInput,GeneralCalculatorKind} from './calculation.ts';
import type {CompositionSection,CompositionDraftSection,CompositionResult} from './tasks.ts';
import type {Presentation,ReportStep} from './intent.ts';
import {calculatorCompositionFacts,registeredScenarioFactKeys,compositionLoanFacts,compositionFactAccepts,isMonthlyCompositionFact,compositionExtraFactKeys,compositionExtraBindingFields,standaloneInvestmentFactKeys,investmentDiagnosticFactKeys,cashflowCalendarFactKeys,depositContractFactKeys,explicitDecisionFactKeys,explicitCapitalFields,explicitCapitalFact} from './composition-fact-registry.ts';
import type {CompositionFactDescriptor as Descriptor} from './composition-fact-registry.ts';
import {publicBankCalculator} from './public-bank-scenario.ts';
export {compositionExtraFactKeys,compositionExtraBindingFields} from './composition-fact-registry.ts';

export const compositionBindingFields=['baseRubles','monthlyExpensesRubles','monthlyIncomeRubles','targetRubles','reserveRubles'] as const;
export const compositionReadBindingFields=['amountAtLeast','amountAtMost','amountAbove','amountBelow'] as const;
export type ReadBindingField=typeof compositionReadBindingFields[number];
export const compositionLoanBindingFields=['principalRubles'] as const;
export const compositionFactKeys=['total','monthly_average','ending','interest','contributed','principal','payment','total_paid','target','shortfall','share'] as const;
export type CompositionBinding=ReportStep['bindings'][number]&{explicitCapital?:true};
export type BoundCalculationSection={key:string;kind:'bound_calculation';presentation:Presentation;calculator:GeneralCalculatorKind;
 input:Record<string,unknown>;bindings:CompositionBinding[];asOf:string;obligationSource?:import('../obligations.ts').RegistrySource};

export type BoundLoanSection={key:string;kind:'bound_loan';presentation:Presentation;calculator:'loan';
 input:Partial<Omit<LoanInput,'kind'>>&{payment:LoanInput['payment']};bindings:CompositionBinding[];asOf:string};

function completedMonths(query:Query,asOf:string):number|null{
 const {from,through,postedFrom,postedThrough}=query.filter;
 if(!from||!through||postedFrom||postedThrough||query.filter.calendarBasis==='posted'||query.options?.dateBasis==='posted'||through>=asOf||!from.endsWith('-01'))return null;
 const months=fullCalendarMonths({from,through});
 return months!==null&&months>0&&months<=600?months:null;
}
/** Static fact/type/role check. Unknown output capabilities fail closed.
 * Generic money is not automatically an available balance or monthly flow. */
function descriptor(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):Descriptor|null{
 const {field,fact}=binding;
 if(section.kind==='contract_terms')return null;
 if(section.kind==='goal'){
  const outputs=calculatorCompositionFacts(section.draft.values.months===undefined?'goal_term':'savings_goal');
  const d=fact==='goal_monthly_capacity'?{key:fact,label:'Расчётная сумма для накоплений в месяц',unit:'money',role:'monthly_money'} as const:
   outputs&&Object.hasOwn(outputs,fact)?outputs[fact]:null;
  return d&&compositionFactAccepts(d,field)?d:null;
 }
 if(section.kind==='refund_cohort'){
  const d=Object.hasOwn(cohortRefundFactDescriptors,fact)?cohortRefundFactDescriptors[fact]:null;
  return d&&compositionFactAccepts(d,field)?d:null;
 }
 if(section.kind==='specialized_read'){
  const fields=specializedFields(section.request.mode);
  const output=Object.hasOwn(fields,fact)?fields[fact]:null;
  if(output?.unit!=='money'||field==='principalRubles'&&output.flowRole==='daily_rate')return null;
  const d:Descriptor={key:fact,label:output.label,unit:'money',role:output.flowRole==='monthly_rate'?'monthly_money':'money'};
  return compositionFactAccepts(d,field)?d:null;
 }
 if(section.kind==='monthly_report'||section.kind==='savings_review'){
  const d=specialReportFactDescriptors[section.kind][fact];
  return field==='baseRubles'&&d?d:null;
 }
 if(section.kind==='public_bank_scenario'){
  const calculator=publicBankCalculator(section.scenario.request.product);
  const fields=calculator==='loan'?compositionLoanFacts:calculatorCompositionFacts(calculator);
  const d=fields&&Object.hasOwn(fields,fact)?fields[fact]:null;
  return d&&compositionFactAccepts(d,field)?d:null;
 }
 if(![...compositionBindingFields,...compositionLoanBindingFields,...compositionExtraBindingFields,...explicitCapitalFields].includes(field as never)||
    ![...compositionFactKeys,...compositionExtraFactKeys,...standaloneInvestmentFactKeys,...investmentDiagnosticFactKeys,...cashflowCalendarFactKeys,...registeredScenarioFactKeys,...depositContractFactKeys,...explicitDecisionFactKeys,...extendedDecisionFactKeys,...expressionFactKeys,selectedGroupTotalFact].includes(fact))return null;
 if(section.kind==='pending_read'||section.kind==='explanation'||section.kind==='unavailable'||section.kind==='blocked')return null;
 if(section.kind==='read'){
  const q=section.query;
  if(q.comparison!=='none'||q.options?.statistic&&q.options.statistic!=='sum'||
   q.options?.purpose&&q.options.purpose!=='summary'||readCapability.factUnit(q.metric)!=='minor_rub')return null;
  if(fact===selectedGroupTotalFact){
   const d:Descriptor={key:fact,label:selectedGroupTotalLabel,unit:'money',role:'money'};
   return q.options?.groupFilter&&compositionFactAccepts(d,field)?d:null;
  }
  if(q.grouping!=='none')return null;
  if(fact==='total'){
   const d:Descriptor={key:'total',label:'Сумма по выбранным операциям',unit:'money',role:'money'};
   return compositionFactAccepts(d,field)?d:null;
  }
  if(fact!=='monthly_average'||!completedMonths(q,asOf))return null;
  const expense=q.metric==='expenses'||q.metric==='gross_expenses',income=q.metric==='income';
  if(!expense&&!income)return null;
  const d:Descriptor={key:'monthly_average',label:expense?'Среднемесячные расходы':'Среднемесячные доходы',unit:'money',role:expense?'monthly_expenses':'monthly_income',monthly:true};
  return compositionFactAccepts(d,field)?d:null;
 }
 if(section.kind==='loan'||section.kind==='pending_loan'||section.kind==='bound_loan'){
  // An incomplete source exposes only its declared output capability.
  // The actual value is resolved from the completed, guarded calculation.
  if(section.kind==='loan'?section.inputs.length!==1:!section.input.payment)return null;
  const d=Object.hasOwn(compositionLoanFacts,fact)?compositionLoanFacts[fact]!:null;
  return d&&compositionFactAccepts(d,field)?d:null;
 }
 const kind=section.kind==='bound_calculation'?section.calculator:section.input.kind;
 const supported=calculatorCompositionFacts(kind);
 const result=supported&&Object.hasOwn(supported,fact)?supported[fact]!:null;
 if(result&&explicitCapitalFact(kind,fact,field))return binding.explicitCapital===true&&!section.obligationSource?result:null;
 return result&&compositionFactAccepts(result,field)?result:null;
}
export function supportsCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 if(binding.field===contractField)return section.kind==='contract_terms'&&binding.fact===contractFact;
 return binding.field==='entries'?(runtimeCalendarScheduleFacts as readonly string[]).includes(binding.fact)&&supportsCalendarSchedule(section,binding.fact):descriptor(section,binding,asOf)!==null;
}
/** Explicitly selected monetary amount, not evidence of affordability,
 * availability of funds or bank approval. No generic unit coercion. */
export function supportsReadCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 return (compositionReadBindingFields as readonly string[]).includes(binding.field)&&descriptor(section,{...binding,field:'baseRubles'},asOf)!==null;
}
export function supportsLoanCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 if(binding.field===contractField)return section.kind==='contract_terms'&&section.terms.kind==='loan'&&binding.fact===contractFact;
 return ['principalRubles','months'].includes(binding.field)&&descriptor(section,binding,asOf)!==null;
}
const goalBindingFields={targetRubles:'baseRubles',monthlyIncomeRubles:'monthlyIncomeRubles',monthlyLivingRubles:'monthlyExpensesRubles'} as const;
function goalBinding(binding:CompositionBinding){
 const field=goalBindingFields[binding.field as keyof typeof goalBindingFields];
 return Object.hasOwn(goalBindingFields,binding.field)?{...binding,field}:null;
}
export function supportsGoalCompositionBinding(section:CompositionDraftSection,binding:CompositionBinding,asOf:string):boolean{
 const mapped=goalBinding(binding);
 const output=mapped&&descriptor(section,mapped,asOf);
 return !!output&&(binding.field!=='targetRubles'||!isMonthlyCompositionFact(output)&&
  (section.kind!=='specialized_read'||specializedFields(section.request.mode)[binding.fact]?.flowRole!=='daily_rate'));
}
const unavailable=():never=>{throw new TypeError('TASK_COMPOSITION_FACT_UNAVAILABLE');};
function sourceFact(section:CompositionSection,result:CompositionResult,binding:CompositionBinding,index:number,asOf:string):Fact{
 const d=descriptor(section,binding,asOf);
 if(!d||result.key!==section.key||result.kind!==section.kind)return unavailable();
 const prefix='s'+index+'.';
 if(result.kind==='monthly_report'||result.kind==='savings_review')return specialReportFacts(result,index).find(f=>f.ref===prefix+binding.fact)??unavailable();
 if(result.kind==='refund_cohort')return validRefundCohortResult(result.result)?cohortRefundFacts(result.result,index).find(f=>f.ref===prefix+binding.fact)??unavailable():unavailable();
 if(result.kind==='specialized_read'&&section.kind==='specialized_read'){
  if(!validSpecializedResult(section.request.mode,result.result))return unavailable();
  return specializedFacts(section.request.mode,result.result,index).find(f=>f.ref===prefix+binding.fact)??unavailable();
 }
 let report:ReportSection;
 let evidence:MonthlyFlowEvidence[]=[];
 if(section.kind==='read'&&result.kind==='read'){
  const query=result.query??section.query;
  const value=result.result.totals[query.metric];
  if(typeof value!=='string'||! /^-?(?:0|[1-9]\d*)$/u.test(value)||result.result.comparisonFilter!==null)return unavailable();
  // Check returned period before trusting a flow. Empty ledger coverage is
  // not evidence of a complete month's spending.
  if(result.result.filter.from!==query.filter.from||result.result.filter.through!==query.filter.through||
   result.result.filter.postedFrom!==query.filter.postedFrom||result.result.filter.postedThrough!==query.filter.postedThrough||
   section.bindings?.length&&(result.result.filter.amountFrom!==query.filter.amountFrom||result.result.filter.amountThrough!==query.filter.amountThrough||result.result.filter.amountBasis!==query.filter.amountBasis))return unavailable();
  assertReadResultScope(query,result.result);
  if(d.monthly){
   const {from,through}=query.filter;
   const quality=from&&through?assessMonthlyFlow({from,through},result.result.operationCount,result.result.monthlyObservations,result.result.statementCoverage):null;
   if(!quality)return unavailable();
   evidence.push(quality);
  }
  report={index,label:d.label,answer:{registryVersion,mode:'deterministic',text:'',query,result:result.result}};
 }else if(section.kind==='goal'&&result.kind==='goal'){
  if(binding.fact==='goal_monthly_capacity'&&result.execution.monthlyAvailableMinor===null)return unavailable();
  if(binding.fact==='goal_monthly_capacity'&&result.execution.monthlyAvailableMinor!==null)return {ref:prefix+binding.fact,label:d.label,unit:'money',value:result.execution.monthlyAvailableMinor,display:factDisplay(result.execution.monthlyAvailableMinor,'money'),flow:true,flowRole:'monthly_rate',periodMonths:1};
  report={index,label:d.label,calculation:result.result};
  evidence=result.facts.flatMap(fact=>fact.monthlyFlowEvidence??[]);
 }else if(result.kind==='public_bank_scenario'){
  if(result.application.kind!=='calculation')return unavailable();
  report={index,label:d.label,calculation:result.application.result};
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
 if(result.kind==='bound_calculation'||result.kind==='bound_loan'||result.kind==='read')evidence.push(...(result.facts??[]).flatMap(f=>f.monthlyFlowEvidence??[]));
 const facts=sectionFacts(report);
 let fact:Fact|undefined;
 if(d.monthly){
  const months=facts.find(f=>f.ref===prefix+'full_months'),total=facts.find(f=>f.ref===prefix+'sum');
  if(!months||!total||!total.flow||total.periodMonths!==Number(months.value)||!Number(months.value))return unavailable();
  // Existing exact minor-unit arithmetic and monthly period propagation.
  fact=deriveReportFact({kind:'derive',label:d.label,operation:'divide',left:total.ref,right:{ref:months.ref}},index,facts);
  if(fact.periodMonths!==1)return unavailable();
 }else if((d.key.startsWith('metric')||d.key.startsWith('semantic:'))&&report.calculation){
  const value=financialMetric(report.calculation,binding.fact,d.unit);
  if(value!==null)fact={ref:prefix+d.key,label:d.label,value,unit:d.unit,display:factDisplay(value,d.unit)};
 }else fact=facts.find(f=>f.ref===prefix+d.key);
 if(!fact||fact.unit!==d.unit||! /^-?(?:0|[1-9]\d*)$/u.test(fact.value))return unavailable();
 // A calculated monthly amount has the same temporal dimension as a
 // historical monthly average. A percentage of a flow preserves that
 // dimension, including across several percentage nodes.
 const base=section.kind==='bound_calculation'&&result.kind==='bound_calculation'&&section.calculator==='percentage'&&binding.fact==='share'?
  result.facts.find((_,i)=>section.bindings[i]?.field==='baseRubles'):undefined;
 // A total for one calendar month is still a one-time selected sum.
 // Do not turn it into a monthly rate merely because its span equals one.
 const periodic:Pick<Fact,'flow'|'periodMonths'|'flowRole'>=isMonthlyCompositionFact(d)?{flow:true,periodMonths:1,flowRole:'monthly_rate'}:
  section.kind==='read'&&(binding.fact==='total'||binding.fact===selectedGroupTotalFact)?{flow:true,flowRole:'period_total'}:
  base?.flow?{flow:true,flowRole:base.flowRole??(base.periodMonths===1?'monthly_rate':'period_total'),...(base.periodMonths!==undefined?{periodMonths:base.periodMonths}:{})}:{};
 if(binding.field==='principalRubles'&&(periodic.flowRole==='monthly_rate'||periodic.flowRole==='daily_rate'))return unavailable();
 return {...fact,...periodic,ref:prefix+binding.fact,label:d.label,display:factDisplay(fact.value,d.unit),...(evidence.length?{monthlyFlowEvidence:[...new Map(evidence.map(e=>[JSON.stringify(e),e])).values()]}:{})};
}
/** Called on already completed preceding sections only. All facts remain
 * server-owned; the final calculator uses the original closed schema. */
function boundValues(section:BoundCalculationSection|BoundLoanSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const facts:Fact[]=[],bindings:{field:string;ref:string}[]=[];
 const fields=new Set<string>();
 for(const binding of section.bindings){
  // Never rely on last-write-wins even when called with a saved graph.
  if(fields.has(binding.field))return unavailable();fields.add(binding.field);
  const index=previous.findIndex(part=>part.key===binding.step);
  const source=previous[index],result=results[index];
  if(!source||!result||Object.hasOwn(section.input,binding.field))return unavailable();
  if(section.kind==='bound_loan'&&!supportsLoanCompositionBinding(source,binding,section.asOf))return unavailable();
  const fact=sourceFact(source,result,binding,index+1,section.asOf);
  facts.push(fact);bindings.push({field:binding.field,ref:fact.ref});
 }
 return {bindings,facts};
}
export function resolveGoalCompositionInput(section:Extract<CompositionSection,{kind:'goal'}>,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const draft=structuredClone(section.draft),facts:Fact[]=[],fields=new Set<string>();
 for(const binding of section.bindings){
  const mapped=goalBinding(binding),index=previous.findIndex(node=>node.key===binding.step),node=previous[index],result=results[index];
  if(!mapped||!node||!result||fields.has(binding.field)||Object.hasOwn(draft.values,binding.field)||!supportsGoalCompositionBinding(node,binding,section.asOf))return unavailable();
  const fact=sourceFact(node,result,mapped,index+1,section.asOf);
  if(fact.monthlyFlowEvidence?.some(evidence=>evidence.status!=='reconciled'))return unavailable();
  if(BigInt(fact.value)<0n||binding.field==='targetRubles'&&(fact.flowRole==='daily_rate'||fact.flowRole==='monthly_rate'))
   throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  const scalar=bindReportValues({},[{field:mapped.field,ref:fact.ref}],[fact]) as Record<string,unknown>;
  Object.assign(draft.values,{[binding.field]:scalar[mapped.field]});
  fields.add(binding.field);
  facts.push(fact);
 }
 const plan=goalPlan(draft);
 if('missing' in plan)throw new TypeError('TASK_COMPOSITION_GOAL_UNAVAILABLE');
 return {draft,execution:plan.execution,facts};
}

function boundContract(section:BoundLoanSection|BoundCalculationSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const binding=section.bindings.find(binding=>binding.field===contractField);
 if(!binding)return null;
 const index=previous.findIndex(node=>node.key===binding.step),source=previous[index],result=results[index];
 if(section.bindings.length!==1||binding.fact!==contractFact||source?.kind!=='contract_terms'||result?.kind!=='contract_terms'||result.key!==source.key)return unavailable();
 const input=parseCalculatorInput({kind:section.calculator,...section.input});
 if(!isContractTerms(input)||!contractScenarioMatches(source.terms,input)||canonicalFinancial(source.terms)!==canonicalFinancial(result.terms))return unavailable();
 return {input,facts:[contractTermsFact(index+1)]};
}
export function resolveBoundCompositionInput(section:BoundCalculationSection,previous:readonly CompositionSection[],results:readonly CompositionResult[],executed?:ReadonlySet<CompositionResult>){
 const contract=boundContract(section,previous,results);
 if(contract){
  if(contract.input.kind==='loan')return unavailable();
  return {...contract,input:contract.input};
 }
 const schedules=section.bindings.filter(binding=>binding.field==='entries');
 const scalar=section.bindings.filter(binding=>binding.field!=='entries');
 // The same declared future deposit cannot also be opening liquid capital
 // in the calendar that schedules its contributions or maturity payout.
 if(section.calculator==='cashflow_calendar'&&scalar.some(b=>b.field==='initialRubles'&&b.fact==='ending'&&schedules.some(s=>s.step===b.step)))return unavailable();
 const {bindings,facts}=boundValues({...section,bindings:scalar},previous,results);
 try{
  let raw:Record<string,unknown>=bindReportValues({kind:section.calculator,...section.input},bindings,facts);
  let orderedFacts=facts;
  if(schedules.length){
   if(section.calculator!=='cashflow_calendar')return unavailable();
   const resolved=resolveCalendarSchedules(raw,schedules,previous,results,executed);
   raw=resolved.raw;
   let s=0,f=0;orderedFacts=section.bindings.map(binding=>binding.field==='entries'?resolved.facts[s++]!:facts[f++]!);
  }
  const input=parseCalculatorInput(raw);
  if(input.kind==='loan'||input.kind!==section.calculator)throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');
  return {input:input as GeneralCalculatorInput,facts:orderedFacts};
 }catch(error){
  if(error instanceof TypeError){if(error.message==='TASK_COMPOSITION_FACT_UNAVAILABLE')throw error;throw new TypeError('TASK_COMPOSITION_VALUE_INVALID');}
  throw error;
 }
}

export function resolveBoundLoanInput(section:BoundLoanSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]){
 const contract=boundContract(section,previous,results);
 if(contract){
  if(contract.input.kind!=='loan')return unavailable();
  return {...contract,input:contract.input};
 }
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
