import {continuedGroupFilterEditSchema} from '../group-filter.ts';
import {aggregateReadSubjectSchema,cohortReadSubjectSchema,cohortEditSubjectSchema} from './aggregate-read.ts';
import {specializedSubjectSchema} from './specialized-read.ts';
import {specializedEditSchema} from './specialized-revision.ts';
import {publicBankScenarioSchema} from './public-bank-scenario.ts';
import type {PublicBankScenarioSubject} from './public-bank-scenario.ts';
import type {SpecializedMode} from './specialized-read.ts';
import {rowSelectionEditSchema} from './row-selection.ts';
import type {RowSelectionEdit} from './row-selection.ts';
import type {GroupFilterEdit} from '../group-filter.ts';
import {maxCompositionSections} from './independent-composition.ts';
/** Next semantic wire contract. Parsing proves structure only. Preparation, semantic review and authorization
 * remain separate gates; never execute this value as a Registry command.
 */
import {budgetViews,budgetReadSchema} from '../budget-read.ts';
import type {BudgetTaskRequest} from '../budget-read.ts';
import {assertClosedSchema} from '../closed-schema.ts';
import {calculatorCapabilities,expressionCapabilities,extendedDecisionCapabilities,explicitDecisionCapabilities,depositContractCapabilities,legacyCalculatorCapabilities,baseWireCalculatorCapabilities,standaloneInvestmentCapabilities,standaloneInvestmentRuntimeCapabilities,cashflowCalendarCapabilities,cashflowCalendarRuntimeCapabilities} from '../calculators.ts';
import type {CalculatorInput} from '../calculators.ts';
import {assistantChangeSchema} from '../assistant-changes.ts';
import {localChangeSchema,legacyLocalChangeSchema} from './change.ts';
import type {NextChange} from './change.ts';
import {financialSourceSchema,marketReferenceSchema,bankOfferSchema} from '../financial-sources.ts';
import type {FinancialSourceRequest} from '../financial-sources.ts';
import {readCapability} from '../registry.ts';
import type {Query} from '../registry.ts';
import {conditionFields} from '../task-context.ts';
import type {Condition} from '../task-context.ts';
import {analysisOptionsSchema} from '../analysis.ts';
import type {AnalysisOptions} from '../analysis.ts';
import {registryReadSubjectSchema} from './registry-read.ts';
import type {RegistryReadSubject} from './registry-read.ts';
import type {LedgerSubject} from './ledger-evidence.ts';
import {purchaseSubjectSchema} from './purchase-analytics.ts';
import type {PurchaseSubject} from './purchase-analytics.ts';

import {goalParametersSchema} from './goal-context.ts';
import type {GoalParameters} from './goal-context.ts';

export const intentVersion = 'cashneuro-intent-prototype/1';
const en = (values: readonly string[]) => ({type:'string', enum:values});
const text = {type:'string', minLength:1, maxLength:1000};
const alias = {type:'string', pattern:'^[a-z][a-z0-9_]{0,31}$'};
const fieldName = {type:'string', pattern:'^[a-z][a-zA-Z0-9_]{0,63}$'};
const closed = (properties:Record<string, unknown>) => ({type:'object', additionalProperties:false, properties, required:Object.keys(properties)});
const list = (items:unknown, maxItems:number, minItems=0) => ({type:'array', items, minItems, maxItems});
const nullable = (schema:unknown) => ({anyOf:[schema,{type:'null'}]});
const bindingSchema = {anyOf:[
  closed({mode:en(['new'])}),
  closed({mode:en(['continue']), conditions:en(['merge_ui','pin'])}),
  closed({mode:en(['reference']), handle:alias, conditions:en(['pin'])}),
  closed({mode:en(['answer']), clarification:alias, option:nullable(alias)}),
]};
export type Binding = {mode:'new'} | {mode:'continue'; conditions:'merge_ui'|'pin'} |
  {mode:'reference'; handle:string; conditions:'pin'} | {mode:'answer'; clarification:string; option:string|null};
export type Presentation = {format:'auto'|'number'|'table'|'chart'|'operations'; detail:'short'|'normal'|'detailed'};
const presentationSchema = closed({format:en(['auto','number','table','chart','operations']), detail:en(['short','normal','detailed'])});
export type ConditionEdit = {field:Condition; op:'set'; expression:string} | {field:Condition; op:'clear'|'use_current'};
const conditionEditSchema = {anyOf:[
  closed({field:en(Object.keys(conditionFields)), op:en(['set']), expression:text}),
  closed({field:en(Object.keys(conditionFields)), op:en(['clear','use_current'])}),
]};
type Edits<T> = {[K in keyof Omit<T,'kind'>]-?:
  {field:K; op:'set'; value:Exclude<T[K],undefined>; quote:string} | {field:K; op:'clear'}
}[keyof Omit<T,'kind'>];
export type CalculationParameters = {[K in CalculatorInput['kind']]:
  {calculator:K; edits:Edits<Extract<CalculatorInput,{kind:K}>>[]}
}[CalculatorInput['kind']];
// Reuse existing per-calculator field schemas; do not duplicate monetary models.
const calculatorEdits=(capabilities:typeof legacyCalculatorCapabilities)=>({anyOf:capabilities.map(({kind,schema}) => {
  const props = schema.properties as Record<string,unknown>;
  return closed({calculator:en([kind]), edits:list({anyOf:Object.entries(props).filter(([field])=>field!=='kind').flatMap(([field,value])=>[
    closed({field:en([field]), op:en(['set']), value, quote:text}),
    closed({field:en([field]), op:en(['clear'])}),
  ])},32)});
})});
const calculationSchema=calculatorEdits(baseWireCalculatorCapabilities);
const runtimeCalculationSchema=calculatorEdits(legacyCalculatorCapabilities);
const standaloneInvestmentCalculationSchema=calculatorEdits(standaloneInvestmentCapabilities);
type Envelope<A extends string,P> = {version:typeof intentVersion; action:A; binding:Binding; parameters:P; presentation:Presentation};
export type SimpleIntent =
  | Envelope<'goal',GoalParameters>
  | Envelope<'contract',CalculationParameters>
  | Envelope<'read',{metric:Query['metric']|null; grouping:Query['grouping']|null; comparison:Query['comparison']|null; conditions:ConditionEdit[]; options:AnalysisOptions; groupFilter?:GroupFilterEdit;rowSelection?:RowSelectionEdit}>
  | Envelope<'budgets',BudgetTaskRequest>
  | Envelope<'monthly_report',{requestQuote:string}>
  | Envelope<'savings_review',{requestQuote:string}>
  | Envelope<'calculate',CalculationParameters>
  | Envelope<'compare',{scenarios:string[]; criterion:'interest'|'total_paid'|'payment'|'net_return'|'value'; objective:'min'|'max'}>
  | Envelope<'explain',{subject:{kind:'concept'; question:string}|{kind:'result'; handle:string}|LedgerSubject|RegistryReadSubject|PurchaseSubject}>
  | Envelope<'advise',{goal:string; constraints:string[]; evidence:string[]}>
  | Envelope<'propose',NextChange>
  | Envelope<'source',FinancialSourceRequest|PublicBankScenarioSubject>
  | Envelope<'interface',{command:string}>
  | Envelope<'clarify',{question:string; missing:string[]}>
  | Envelope<'unavailable',{reason:'outside_finance'|'capability_unavailable'}>
  | Envelope<'unrelated',{message:string}>;
export type ReportStep = {key:string; sourceQuote?:string; after:string[]; intent:SimpleIntent; bindings:{field:string; step:string; fact:string}[]};
export type Intent = SimpleIntent | Envelope<'report',{steps:ReportStep[];revision?:'edit'|'retry'|'replace'}>;
const envelope = (action:string, parameters:unknown) => closed({version:en([intentVersion]), action:en([action]), binding:bindingSchema, parameters, presentation:presentationSchema});
export const aggregateReadIntentSchema=envelope('explain',closed({subject:aggregateReadSubjectSchema}));
export const cohortReadIntentSchema=envelope('explain',closed({subject:cohortReadSubjectSchema}));
export const cohortEditIntentSchema=envelope('explain',closed({subject:cohortEditSubjectSchema}));
export const specializedReadIntentSchema=envelope('explain',closed({subject:specializedSubjectSchema}));
export const specializedEditIntentSchema=(mode?:SpecializedMode|'public_bank_scenario')=>envelope('explain',closed({subject:specializedEditSchema(mode)}));
const unavailableIntent=envelope('unavailable',closed({reason:en(['outside_finance','capability_unavailable'])}));
export const unavailableReportStepSchema={...unavailableIntent,properties:{...unavailableIntent.properties,
 binding:closed({mode:en(['new'])}),presentation:closed({format:en(['auto']),detail:en(['normal'])})}};
const legacyCalculationIntentSchema=envelope('calculate',calculationSchema);
export const runtimeCalculationIntentSchema=envelope('calculate',runtimeCalculationSchema);
export const goalIntentSchema=envelope('goal',goalParametersSchema);
export const standaloneInvestmentIntentSchema=envelope('calculate',standaloneInvestmentCalculationSchema);
export const standaloneInvestmentRuntimeIntentSchema=envelope('calculate',calculatorEdits(standaloneInvestmentRuntimeCapabilities));
export const expressionIntentSchema=envelope('calculate',calculatorEdits(expressionCapabilities));
export const extendedDecisionIntentSchema=envelope('calculate',calculatorEdits(extendedDecisionCapabilities));
export const explicitDecisionIntentSchema=envelope('calculate',calculatorEdits(explicitDecisionCapabilities));
export const depositContractIntentSchema=envelope('calculate',calculatorEdits(depositContractCapabilities));
export const contractTermsIntentSchema=envelope('contract',calculatorEdits([...depositContractCapabilities,...calculatorCapabilities.filter(capability=>capability.kind==='loan')]));
export const registryCalendarIntentSchema=envelope('calculate',calculatorEdits(cashflowCalendarCapabilities));
const registryCalendarRuntimeIntentSchema=envelope('calculate',calculatorEdits(cashflowCalendarRuntimeCapabilities));
export const cashflowCalendarIntentSchema=envelope('calculate',calculatorEdits(cashflowCalendarCapabilities.map(c=>({...c,schema:{...c.schema,properties:Object.fromEntries(Object.entries(c.schema.properties).filter(([field])=>field!=='registrySelection'))}}))));
export const registryReadIntentSchema=envelope('explain',closed({subject:registryReadSubjectSchema}));
export const purchaseIntentSchema=envelope('explain',closed({subject:purchaseSubjectSchema}));
export const savingsReviewIntentSchema=envelope('savings_review',closed({requestQuote:text}));
export const monthlyReportIntentSchema=envelope('monthly_report',closed({requestQuote:text}));
export const budgetIntentSchema=envelope('budgets',{...budgetReadSchema,required:['view'],properties:{names:budgetReadSchema.properties.names,date:budgetReadSchema.properties.date,relatedMonth:text,view:en(budgetViews)}});
export const proposalIntentSchema=envelope('propose',assistantChangeSchema);
export const sourceIntentSchema=envelope('source',financialSourceSchema);
export const bankOfferIntentSchema=envelope('source',bankOfferSchema);
export const publicBankScenarioIntentSchema=envelope('source',publicBankScenarioSchema);
const readSchema=envelope('read',closed({metric:nullable(en(readCapability.metrics)), grouping:nullable(en(readCapability.groupings)), comparison:nullable(en(readCapability.comparisons)), conditions:list(conditionEditSchema,32), options:analysisOptionsSchema}));
export const groupFilterReadSchema={...readSchema,properties:{...readSchema.properties,parameters:{
 ...readSchema.properties.parameters as ReturnType<typeof closed>,
 properties:{...(readSchema.properties.parameters as ReturnType<typeof closed>).properties,groupFilter:continuedGroupFilterEditSchema,rowSelection:rowSelectionEditSchema}
}}};
export const ledgerSubjectSchemas=[
  closed({kind:en(['scoped_selection']),questionQuote:text}),
  closed({kind:en(['category_children']),categoryQuote:text}),
  closed({kind:en(['operation_dates']),dateQuote:text,amountQuote:text}),
  closed({kind:en(['category_origin']),merchantQuote:text,categoryQuote:text,periodQuote:text}),
  closed({kind:en(['refund_origin']),purchaseQuote:text,refundQuote:text}),
];
const legacyLocalProposalIntentSchema=envelope('propose',legacyLocalChangeSchema);
const simpleSchemas = [
  readSchema,
  budgetIntentSchema,
  legacyCalculationIntentSchema,
  envelope('compare',closed({scenarios:list(alias,6,2), criterion:en(['interest','total_paid','payment','net_return','value']), objective:en(['min','max'])})),
  envelope('explain',closed({subject:{anyOf:[closed({kind:en(['concept']),question:text}),closed({kind:en(['result']),handle:alias}),...ledgerSubjectSchemas]}})),
  envelope('advise',closed({goal:text, constraints:list(text,20), evidence:list(alias,20)})),
  proposalIntentSchema,
  legacyLocalProposalIntentSchema,
  sourceIntentSchema,
  // command is parsed only by the existing finite interfaceAction registry.
  envelope('interface',closed({command:text})),
  envelope('clarify',closed({question:text, missing:list(text,20,1)})),
  envelope('unrelated',closed({message:text})),
];
const runtimeSimpleSchemas=simpleSchemas.map(schema=>schema===readSchema?groupFilterReadSchema:schema===legacyCalculationIntentSchema?runtimeCalculationIntentSchema:schema===legacyLocalProposalIntentSchema?envelope('propose',localChangeSchema):schema);
const reportSchema = (stepIntent:unknown,quoted=false) => envelope('report',closed({steps:list(closed({
  key:alias, after:list(alias,12), intent:stepIntent, bindings:list(closed({field:fieldName,step:alias,fact:fieldName}),20),...(quoted?{sourceQuote:text}:{}) ,
}),12,1)}));
export const intentSchema = {anyOf:[...simpleSchemas,reportSchema({anyOf:simpleSchemas})]};
// Separate continuation frame. Legacy report wire and paid receipts stay unchanged.
export function reportRevisionSchema(stepIntent:unknown,mode:'edit'|'retry'|'replace',limit=5){
 const binding={anyOf:[closed({mode:en(['continue']),conditions:en(['pin'])}),closed({mode:en(['reference']),handle:alias,conditions:en(['pin'])})]};
 const step=closed({key:alias,sourceQuote:text,after:mode==='replace'?list(alias,maxCompositionSections-1):list({type:'null'},0),bindings:mode==='replace'?list(closed({field:fieldName,step:alias,fact:fieldName}),20):list({type:'null'},0),intent:stepIntent});
 const frame=envelope('report',closed({revision:en([mode]),steps:list(step,mode==='retry'?0:limit,mode==='retry'?0:1)}));
 return {...frame,properties:{...frame.properties,binding,presentation:closed({format:en(['auto']),detail:en(['normal'])})}};
}
export const reportRevisionChildSchemas=[readSchema,legacyCalculationIntentSchema,standaloneInvestmentRuntimeIntentSchema,registryCalendarIntentSchema];
const independent={type:'array',maxItems:0,items:{type:'null'}};
const newBinding=closed({mode:en(['new'])});
export const independentReadReportSchema=closed({
 version:en([intentVersion]),action:en(['report']),binding:newBinding,
 parameters:closed({steps:list(closed({
  key:alias,after:independent,bindings:independent,intent:{...readSchema,properties:{...readSchema.properties,binding:newBinding}},
 }),5,2)}),
 presentation:presentationSchema,
});
function invalid():never {throw new TypeError('INTENT_PROTOTYPE_INVALID');}
function unique(values:string[]) {if(new Set(values).size!==values.length) invalid();}
function checkSimple(intent:SimpleIntent) {
  if(intent.action==='calculate'||intent.action==='goal'||intent.action==='contract') unique(intent.parameters.edits.map(e=>e.field));
  if(intent.action==='read') unique(intent.parameters.conditions.map(e=>e.field));
  if(intent.action==='compare') unique(intent.parameters.scenarios);
}
export function parseIntent(raw:unknown):Intent {
  try {
    // Validate the bounded report frame and each bounded simple intent separately.
    // A nested schedule must not consume the legacy validator's depth budget
    // merely because it belongs to a report. Never relax that shared boundary.
    if(raw && typeof raw==='object' && 'action' in raw && raw.action==='report') {
      const frame = structuredClone(raw) as Record<string,unknown>;
      const params = frame.parameters as {steps?:unknown[];revision?:unknown} | null;
      if(params && Array.isArray(params.steps)) for(const step of params.steps)
        if(step && typeof step==='object') (step as Record<string,unknown>).intent=null;
      const quoted=!!params?.steps?.some(step=>step&&typeof step==='object'&&Object.hasOwn(step,'sourceQuote'));
      if(params&&Object.hasOwn(params,'revision')){
       if(params.revision!=='edit'&&params.revision!=='retry'&&params.revision!=='replace')invalid();
       assertClosedSchema(frame,reportRevisionSchema({type:'null'},params.revision,maxCompositionSections));
      }else assertClosedSchema(frame,reportSchema({type:'null'},quoted));
      for(const step of (raw as Extract<Intent,{action:'report'}>).parameters.steps)
        assertClosedSchema(step.intent,{anyOf:params?.revision&&params.revision!=='replace'?[...reportRevisionChildSchemas.map(s=>s===readSchema?groupFilterReadSchema:s===registryCalendarIntentSchema?registryCalendarRuntimeIntentSchema:s===legacyCalculationIntentSchema?runtimeCalculationIntentSchema:s),depositContractIntentSchema,explicitDecisionIntentSchema,extendedDecisionIntentSchema,expressionIntentSchema,cohortEditIntentSchema,specializedEditIntentSchema(),goalIntentSchema]:[...runtimeSimpleSchemas,standaloneInvestmentRuntimeIntentSchema,registryCalendarRuntimeIntentSchema,depositContractIntentSchema,explicitDecisionIntentSchema,extendedDecisionIntentSchema,expressionIntentSchema,monthlyReportIntentSchema,savingsReviewIntentSchema,...(quoted?[unavailableReportStepSchema,aggregateReadIntentSchema,specializedReadIntentSchema,contractTermsIntentSchema,goalIntentSchema,publicBankScenarioIntentSchema]:[])]});
    } else assertClosedSchema(raw,{anyOf:[...runtimeSimpleSchemas,standaloneInvestmentRuntimeIntentSchema,registryCalendarRuntimeIntentSchema,depositContractIntentSchema,explicitDecisionIntentSchema,extendedDecisionIntentSchema,expressionIntentSchema,monthlyReportIntentSchema,savingsReviewIntentSchema,registryReadIntentSchema,purchaseIntentSchema,aggregateReadIntentSchema,specializedReadIntentSchema,cohortEditIntentSchema,goalIntentSchema,envelope('source',marketReferenceSchema),bankOfferIntentSchema,publicBankScenarioIntentSchema]});
  } catch {invalid();}
  const intent = structuredClone(raw) as Intent;
  if(intent.action!=='report') {checkSimple(intent); return intent;}
  const steps = intent.parameters.steps, byKey = new Map(steps.map(s=>[s.key,s]));
  unique(steps.map(s=>s.key));
  for(const step of steps) {
    checkSimple(step.intent); unique(step.after);
    const calendar=step.intent.action==='calculate'&&step.intent.parameters.calculator==='cashflow_calendar';
    unique(step.bindings.map(b=>calendar&&b.field==='entries'?'entries:'+b.step+':'+b.fact:b.field));
    if(step.after.some(key=>key===step.key||!byKey.has(key)&&intent.parameters.revision!=='replace')) invalid();
    // Facts can only originate in an explicitly declared prerequisite.
    if(step.bindings.some(b=>!step.after.includes(b.step))) invalid();
  }
  const visiting = new Set<string>(), complete = new Set<string>();
  const visit = (key:string) => {
    if(visiting.has(key)) invalid(); if(complete.has(key)) return;
    visiting.add(key); for(const dep of byKey.get(key)?.after??[]) visit(dep);
    visiting.delete(key); complete.add(key);
  };
  for(const step of steps) visit(step.key);
  return intent;
}
