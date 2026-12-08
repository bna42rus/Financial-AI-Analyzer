import type {OperationsFilter} from '../../finance-core/src/operations.ts';
import type {calculateBudget} from '../../finance-core/src/budgets.ts';
export type BudgetReadRequest={names?:string[];overrunOnly?:boolean;date?:string;relatedMonth?:string};
export const budgetReadSchema={type:'object',additionalProperties:false,required:[],properties:{names:{type:'array',minItems:1,maxItems:30,uniqueItems:true,items:{type:'string',minLength:1,maxLength:160}},overrunOnly:{type:'boolean'},date:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}}};
/** The legacy read schema stays unchanged. Related month is a compiled,
 * evidence-checked next-task request, not an unrestricted new filter. */
export const budgetScopedReadSchema={...budgetReadSchema,properties:{...budgetReadSchema.properties,relatedMonth:{type:'string',pattern:'^\\d{4}-(?:0[1-9]|1[0-2])$'}}};
export type BudgetForecastQuality={status:'reconciled'|'partial'|'unverified';from:string;through:string;knownAccounts:number;reconciledAccounts:number;historical?:{periods:{from:string;through:string;usedMinor:string}[];minimumMinor:string;maximumMinor:string;stressMinor:string;overMinor:string};seasonal?:{periods:{from:string;through:string;usedMinor:string}[];minimumMinor:string;medianMinor:string;maximumMinor:string;typicalScenarioMinor:string;stressMinor:string;overMinor:string};notice:string};
export type BudgetReadResult={version:'cashneuro-budget-read/1';generation:string;revision:string;view?:BudgetView;items:({id:string;name:string;enabled:boolean;dependencyStatus:string;basis?:'net'|'gross';upcomingLimit?:{from:string;limitMinor:string};projection?:BudgetProjection;weeklyMinor?:string;scenarioQuality?:BudgetForecastQuality}&ReturnType<typeof calculateBudget>)[];notice:string};
export const budgetViews=['actual','exceeded','forecast','weekly'] as const;
export type BudgetView=typeof budgetViews[number];
export type BudgetTaskRequest=Pick<BudgetReadRequest,'names'|'date'|'relatedMonth'>&{view:BudgetView};
export type BudgetProjection={asOf:string;observedMinor:string;elapsedDays:number;periodDays:number;projectedMinor:string;overMinor:string};
export type BudgetReadExecution={value:BudgetReadResult;dependencyIds:string[]};
export type BudgetScope=OperationsFilter;
