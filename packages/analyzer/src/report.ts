import {budgetReadSchema} from './budget-read.ts';
import {fullCalendarMonths} from '../../finance-core/src/monthly-flow-evidence.ts';
import type {BudgetReadRequest,BudgetReadResult} from './budget-read.ts';
import {sanitizeText} from '../../privacy/src/text.ts';
import {assertClosedSchema} from './closed-schema.ts';
import {selectedGroupTotalFact,selectedGroupTotalLabel} from './group-filter.ts';
import {calculatorRublesMinor} from './calculators.ts';
import type {CalculatorInput,CalculatorResult} from './calculators.ts';
import type {AssistantPlan,PlanChange} from './assistant-plan.ts';
import type {AssistantChange} from './assistant-changes.ts';
import type {FinancialSourceRequest,FinancialSourcesResult} from './financial-sources.ts';
import type {Answer} from './types.ts';
export type Fact={monthlyFlowEvidence?:import('../../finance-core/src/monthly-flow-evidence.ts').MonthlyFlowEvidence[];flow?:boolean;flowRole?:'period_total'|'monthly_rate'|'daily_rate';periodMonths?:number;ref:string;label:string;value:string;display:string;unit:'money'|'count'|'percent'|'text'};
export type Binding={field:string;ref:string};
export type ReportStep={kind:'budgets';label:string;request:BudgetReadRequest}|{kind:'read';label:string;context:NonNullable<AssistantPlan['context']>;changes:PlanChange[];options?:AssistantPlan['options']}|{kind:'calculate';label:string;calculation:CalculatorInput;bindings?:Binding[]}|{kind:'derive';label:string;operation:'sum'|'difference'|'multiply'|'divide'|'ratio'|'percentage';left:string;right:{ref:string}|{literal:string;unit:'money'|'count'|'percent'}}|{kind:'external';label:string;external:FinancialSourceRequest}|{kind:'change';label:string;change:AssistantChange;fromStep?:number;bindings?:Binding[]};
export type ReportRequest={steps:ReportStep[];narration?:'short'|'simple'|'detailed'};
export type ReportSection={index:number;label:string;asOf?:string;budgets?:BudgetReadResult;answer?:Answer;calculation?:CalculatorResult;sources?:FinancialSourcesResult;derived?:Fact;derivation?:{operation:string;left:string;right:string};error?:{code:string;text:string}};
export type ReportResult={version:'cashneuro-report/1';sections:ReportSection[];facts:Fact[];narrative:{kind:'conclusion'|'explanation'|'recommendation'|'limitation';text:string}[]};
const closed=(properties:Record<string,unknown>,required=Object.keys(properties))=>({type:'object',additionalProperties:false,properties,required});
const en=(values:readonly string[])=>({type:'string',enum:values}),label={type:'string',minLength:1,maxLength:160},ref={type:'string',pattern:'^s[1-5]\\.[a-z][a-z0-9_]*$'},bindings={type:'array',maxItems:16,items:closed({field:{type:'string',enum:['principalRubles','monthlyPaymentRubles','initialRubles','targetRubles','monthlyAdditionRubles','availableRubles','monthlyIncomeRubles','monthlyExpensesRubles','reserveRubles','priceRubles','baseRubles','amountRubles','annualRatePercent','currentRatePercent','newRatePercent','percent','months','currentMonths','newMonths','reserveMonths']},ref})};
export function buildReportSchema(p:Record<string,unknown>){return closed({steps:{type:'array',minItems:1,maxItems:5,items:{anyOf:[closed({kind:en(['budgets']),label,request:budgetReadSchema}),closed({kind:en(['read']),label,context:p.context,changes:p.changes,options:p.options},['kind','label','context','changes']),closed({kind:en(['calculate']),label,calculation:p.calculation,bindings},['kind','label','calculation']),closed({kind:en(['derive']),label,operation:en(['sum','difference','multiply','divide','ratio','percentage']),left:ref,right:{anyOf:[closed({ref}),closed({literal:{type:'string',pattern:'^-?(0|[1-9][0-9]{0,15})([.,][0-9]{1,2})?$'},unit:en(['money','count','percent'])})]}}),closed({kind:en(['external']),label,external:p.external}),closed({kind:en(['change']),label,change:p.change,fromStep:{type:'integer',minimum:1,maximum:5},bindings},['kind','label','change'])]}},narration:en(['short','simple','detailed'])},['steps']);}
export function parseReport(raw:unknown,schema:unknown):ReportRequest{assertClosedSchema(raw,schema);const r=structuredClone(raw) as ReportRequest;for(const [i,s]of r.steps.entries()){
 if(s.kind==='change'&&s.fromStep!==undefined&&(s.fromStep>i||r.steps[s.fromStep-1]?.kind!=='read'))throw new TypeError('REPORT_REFERENCE_INVALID');
 for(const ref of [s.kind==='derive'?s.left:null,s.kind==='derive'&&'ref'in s.right?s.right.ref:null,...('bindings'in s?s.bindings??[]:[]).map(b=>b.ref)].filter(Boolean) as string[])if(Number(/^s(\d)/u.exec(ref)?.[1])>i)throw new TypeError('REPORT_REFERENCE_INVALID');
 if('bindings'in s&&new Set(s.bindings?.map(b=>b.field)).size!==(s.bindings?.length??0))throw new TypeError('REPORT_BINDING_DUPLICATE');
 }return r;}
const rounded=(n:bigint,d:bigint)=>{if(d<=0n)throw new TypeError('REPORT_DIVISION_INVALID');return n<0n?-((-n+d/2n)/d):(n+d/2n)/d;};
import {factDisplay} from './fact-display.ts';
export {factDisplay} from './fact-display.ts';
export function bindReportValues<T extends object>(input:T,bindings:Binding[]|undefined,facts:Fact[]):T{const value=structuredClone(input) as Record<string,unknown>;for(const b of bindings??[]){const fact=facts.find(f=>f.ref===b.ref);if(!fact||fact.unit==='text')throw new TypeError('REPORT_REFERENCE_MISSING');if(['initialRubles','availableRubles','reserveRubles'].includes(b.field)&&fact.flow)throw new TypeError('REPORT_BALANCE_UNCONFIRMED');if(/^monthly(?:Income|Expenses|Addition|Payment)Rubles$/u.test(b.field)&&fact.flow&&fact.periodMonths!==1)throw new TypeError('REPORT_PERIOD_MISMATCH');let unit:Fact['unit']=/Months$|^months$|^reserveMonths$/u.test(b.field)?'count':/Percent$|^percent$/u.test(b.field)?'percent':'money';if(fact.unit!==unit)throw new TypeError('REPORT_UNIT_MISMATCH');const n=BigInt(fact.value);if(n<0n)throw new TypeError('REPORT_NEGATIVE_PARAMETER');value[b.field]=unit==='count'?Number(n):(n/100n)+'.'+(n%100n).toString().padStart(2,'0');}return value as T;}
export function deriveReportFact(step:Extract<ReportStep,{kind:'derive'}>,index:number,facts:Fact[]):Fact{
 const left=facts.find(f=>f.ref===step.left);if(!left||left.unit==='text')throw new TypeError('REPORT_REFERENCE_MISSING');let right:Fact|undefined;
 if('ref'in step.right){const ref=step.right.ref;right=facts.find(f=>f.ref===ref);}
 else{const {literal,unit}=step.right;const negative=literal.startsWith('-'),positive=literal.replace(/^-/u,'');const value=unit==='count'?(/^\d+$/u.test(positive)?BigInt(positive):(()=>{throw new TypeError('REPORT_UNIT_MISMATCH');})()):BigInt(calculatorRublesMinor(positive));right={ref:'literal',label:'Явный параметр',value:((negative?-1n:1n)*value).toString(),display:literal,unit};}
 if(!right||right.unit==='text')throw new TypeError('REPORT_REFERENCE_MISSING');const a=BigInt(left.value),b=BigInt(right.value);let value:bigint,unit=left.unit;
 if(step.operation==='sum'||step.operation==='difference'){if(left.unit!==right.unit)throw new TypeError('REPORT_UNIT_MISMATCH');value=step.operation==='sum'?a+b:a-b;}
 else if(step.operation==='multiply'){if(left.unit!=='count'&&right.unit!=='count'||left.unit==='percent'||right.unit==='percent')throw new TypeError('REPORT_UNIT_MISMATCH');value=a*b;unit=left.unit==='count'?right.unit:left.unit;}
 else if(step.operation==='divide'){if(right.unit!=='count')throw new TypeError('REPORT_UNIT_MISMATCH');value=rounded(a,b);}
 else if(step.operation==='percentage'){if(right.unit!=='percent')throw new TypeError('REPORT_UNIT_MISMATCH');value=rounded(a*b,10000n);}
 else{if(left.unit!==right.unit)throw new TypeError('REPORT_UNIT_MISMATCH');value=rounded(a*10000n,b);unit='percent';}
 const span=step.operation==='sum'||step.operation==='difference'?(left.periodMonths===right.periodMonths?left.periodMonths:undefined):step.operation==='divide'&&left.periodMonths!==undefined&&right.unit==='count'?left.periodMonths/Number(b):step.operation==='percentage'?left.periodMonths:undefined;
 const evidence=[...new Map([...(left.monthlyFlowEvidence??[]),...(right.monthlyFlowEvidence??[])].map(e=>[JSON.stringify(e),e])).values()];
 return {ref:'s'+index+'.total',...(evidence.length?{monthlyFlowEvidence:evidence}:{}),label:step.label,value:value.toString(),unit,display:factDisplay(value.toString(),unit),...(left.flow||right.flow?{flow:true}:{}),...(span&&Number.isFinite(span)?{periodMonths:span}:{})};
}
export function sectionFacts(section:ReportSection):Fact[]{return projectSectionFacts(section,false);}
export function evidenceSectionFacts(section:ReportSection):Fact[]{return projectSectionFacts(section,true);}
function projectSectionFacts(section:ReportSection,evidence:boolean):Fact[]{
 const p='s'+section.index+'.',out:Fact[]=[],add=(key:string,label:string,value:string|undefined|null,unit:Fact['unit']='money')=>{if(value!==undefined&&value!==null)out.push({ref:p+key,label,value,unit,display:factDisplay(value,unit)});};
 const {answer:a,calculation:c,sources}=section;
 if(a?.query&&a.result){
  const m=a.query.metric,unit=m==='operation_count'||m==='attention'?'count':'money',groupFiltered=!!a.query.options?.groupFilter;
  add('total',groupFiltered?'Итог по исходной выборке':section.label,a.analysis?a.analysis.value:a.result.totals[m],unit);
  add('sum',groupFiltered?'Сумма по исходной выборке':'Сумма за период',a.analysis?.sum??a.result.totals[m],unit);
  add('count',groupFiltered?'Операций в исходной выборке':'Операций в области расчёта',String(a.analysis?.count??a.result.operationCount),'count');
  for(const key of ['mean','median','minimum','maximum'] as const)add(key,groupFiltered?key+' · исходная выборка':key,a.analysis?.[key],unit);
  if(groupFiltered){
   add('matching_groups','Групп, прошедших условия',String(a.result.groupCount),'count');
   if(a.result.undeterminedGroupCount)add('undetermined_groups','Групп с недостаточными данными',String(a.result.undeterminedGroupCount),'count');
   else if(unit==='money')add(selectedGroupTotalFact,selectedGroupTotalLabel,a.result.selectedGroupTotalMinor);
  }
  const points=a.result.points,cap=evidence&&a.query.grouping==='time'?36:10;
  if(evidence&&a.query.grouping==='time'&&a.result.monthlyObservations){const observed=a.result.monthlyObservations.filter(m=>m.count>0);
   add('observed_months','Месяцев с зарегистрированными операциями',String(observed.length),'count');
   if(observed.length&&observed.length<=36)add('observed_window','Месяцы с зарегистрированными операциями',observed.map(m=>m.month).join(', '),'text');}
  if(evidence&&a.query.grouping!=='operation'&&points.length>cap)add('omitted_groups','Групп не показано в детализации (итог включает всю выборку)',String(points.length-cap),'count');
  if(a.query.grouping!=='operation')for(const [i,g]of points.slice(0,cap).entries())add('group'+(i+1),a.query.grouping==='counterparty'?'Получатель '+(i+1):sanitizeText(g.label),g.values[m],unit);
  for(const [i,s]of (a.analysis?.savings??[]).entries())add('saving'+(i+1),'Сценарная экономия · '+s.label,s.savingMinor);
 }
 if(a?.analysis?.comparison){const c=a.analysis.comparison,unit=a.analysis.unit;add('previous_total','Значение периода сравнения',c.previousValue,unit);add('change','Изменение за период',c.difference,unit);if(c.largestIncrease)add('largest_increase',a.query?.grouping==='counterparty'?'Контрагент с наибольшим ростом':sanitizeText(c.largestIncrease.label),c.largestIncrease.difference,unit);if(c.largestDecrease)add('largest_decrease',a.query?.grouping==='counterparty'?'Контрагент с наибольшим снижением':sanitizeText(c.largestDecrease.label),c.largestDecrease.difference,unit);}
 if(a?.query&&a.result){const f=a.result.filter,from=f.from,through=f.through;let months:number|undefined;
  if(from&&through){const start=Date.parse(from+'T00:00:00Z'),end=Date.parse(through+'T00:00:00Z'),periodDays=Math.round((end-start)/86400000)+1;add('period_days','Дней в выбранном интервале',String(periodDays),'count');if(section.asOf){const elapsed=Math.max(0,Math.round((Math.min(end,Date.parse(section.asOf+'T00:00:00Z'))-start)/86400000)+1);add('elapsed_days','Прошедших дней выбранного интервала',String(elapsed),'count');}
   const complete=fullCalendarMonths({from,through});if(complete!==null){months=complete;add('full_months','Календарных месяцев в выбранном интервале',String(months),'count');}
  }
  for(const fact of out)if(fact.unit==='money'){fact.flow=true;if(months&&(fact.ref===p+'sum'||fact.ref===p+'total'&&(!a.analysis||a.analysis.statistic==='sum')))fact.periodMonths=months;}
  if(a.analysis?.missingTemporalCount)add('missing_time','Операций без достаточных данных времени',String(a.analysis.missingTemporalCount),'count');
 }
 if(c){if(c.kind==='loan'){add('payment','Обычный платёж',c.regularPaymentMinor);add('principal','Сумма кредита',c.principalMinor);add('interest','Проценты',c.interestMinor);add('total_paid','Всего выплат',c.totalPaidMinor);add('months','Срок, месяцев',String(c.months),'count');add('interest_saved','Экономия процентов',c.interestSavedMinor);}else if(c.kind==='deposit'){add('ending','Итог накоплений',c.endingMinor);add('interest','Проценты',c.interestMinor);add('contributed','Внесено',c.contributedMinor);}else if(c.kind==='real_return'){const [a,b='']=c.realReturnPercent.split('.');add('total','Реальная доходность',(BigInt(a!)*100n+(c.realReturnPercent.startsWith('-')?-1n:1n)*BigInt(b.padEnd(2,'0'))).toString(),'percent');}else c.metrics.forEach((m,i)=>add('metric'+(i+1),m.label,m.value,m.unit));}
 if(sources)for(const s of sources.sources)for(const [i,f]of s.facts.entries()){if(f.minor)add('conversion',f.label,f.minor);else if(sources.request.kind==='key_rate'&&f.unit==='percent'){const match=/^(\d+)(?:[.,](\d{1,2}))?%/u.exec(f.value);if(match)add('key_rate',f.label,(BigInt(match[1]!)*100n+BigInt((match[2]??'').padEnd(2,'0'))).toString(),'percent');}else add('source'+(i+1),f.label,f.value,'text');}
 if(section.budgets){add('count','Бюджетов в выборке',String(section.budgets.items.length),'count');for(const [i,b]of section.budgets.items.slice(0,10).entries()){add('budget'+(i+1)+'_limit',b.name+' · лимит',b.indicator?.limitMinor);add('budget'+(i+1)+'_used',b.name+' · учтено',b.indicator?.usedMinor);add('budget'+(i+1)+'_remaining',b.name+' · остаток',b.indicator?.remainingMinor);add('budget'+(i+1)+'_over',b.name+' · превышение',b.indicator?.overMinor);}}
 if(section.derived)out.push(section.derived);return out;
}
export const narrativeSchema=closed({blocks:{type:'array',maxItems:10,items:closed({kind:en(['conclusion','explanation','recommendation','limitation']),template:{type:'string',minLength:1,maxLength:1400}})}});
export function renderNarrative(raw:unknown,facts:Fact[]):ReportResult['narrative']{assertClosedSchema(raw,narrativeSchema);return (raw as {blocks:{kind:ReportResult['narrative'][number]['kind'];template:string}[]}).blocks.map(b=>{
 const stripped=b.template.replace(/\{\{s[1-5]\.[a-z][a-z0-9_]*(?:\.label)?\}\}/gu,'');if(/[\p{N}<>{}]|https?:|www\./iu.test(stripped))throw new TypeError('REPORT_UNVERIFIED_NARRATIVE');
 const text=b.template.replace(/\{\{(s[1-5]\.[a-z][a-z0-9_]*)(\.label)?\}\}/gu,(_,ref:string,label:string)=>{const f=facts.find(f=>f.ref===ref);if(!f)throw new TypeError('REPORT_REFERENCE_MISSING');return label?f.label:f.display;});return {kind:b.kind,text};
 });}
