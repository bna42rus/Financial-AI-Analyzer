import {assertClosedSchema} from '../closed-schema.ts';
import {readCapability,type Query} from '../registry.ts';
import type {Answer} from '../types.ts';
import {sectionFacts,evidenceSectionFacts} from '../report.ts';
import {canonicalQuery} from '../next/financial-equality.ts';
import {assertSameAgentBasis,type AgentBasis,type NewFact,type AmountPart} from './facts.ts';
import {resultSummary,type ToolAdapter} from './registry.ts';
import {budgetViews,budgetScopedReadSchema,type BudgetReadResult,type BudgetTaskRequest} from '../budget-read.ts';
import {metricNames} from '../../../finance-core/src/overview.ts';
import {dateFact} from '../../../finance-core/src/model.ts';

type Coverage='exact'|'partial';
type ReadFact=ReturnType<typeof sectionFacts>[number];
type Ports={
 /** Must execute through the existing owner's authorized read transaction AND
  * register data dependencies for later erasure before the answer is published. */
 ledger?:(query:Query)=>Promise<{answer:Answer;coverage:Coverage;parts?:AmountPart[]}>;
 budgets?:(q:BudgetTaskRequest)=>Promise<BudgetReadResult>;
};
const refuse=(s:string):never=>{throw new TypeError(s);};
const empty=(warning:string)=>({status:'unavailable' as const,facts:[],warnings:[warning]});
function fact(f:ReadFact,coverage:Coverage,period?:{from:string;through:string}):NewFact{
 return {outputKey:f.ref.slice('s1.'.length),label:({minimum:'Наименьшая сумма операции',maximum:'Наибольшая сумма операции',mean:'Средняя сумма операции',median:'Медианная сумма операции'} as Record<string,string>)[f.label]??f.label,value:f.value,unit:f.unit,coverage,sourceKind:'ledger',dependencies:[],sourceRefs:[],...(period?{period}:{})};
}
// Axis is a property of the registered native measure and authorised query,
 // not a guess based on the word «разбивка». Operation rows are not a tool result.
export const componentEligible=(q:Query)=>q.metric==='loan_payments'&&['none','category'].includes(q.grouping)&&q.comparison==='none'&&!q.options&&(q.filter.kind===undefined||q.filter.kind==='loan_payment')&&Object.keys(q.filter).every(k=>['from','through','kind'].includes(k));
export const ledgerAxis=(q:Query)=>q.grouping==='none'?'total':q.grouping==='category'?'categories':q.grouping==='time'?'periods':q.grouping==='operation'?'operation_statistics':q.grouping;
/** A named read scope holds server-resolved filters and versions. Neither a
 * prompt nor a tool result may supply replacement UUIDs, set another user's
 * ID, change the reporting interval, or turn a flow into available capital. */
export class LedgerScopeBook{
 readonly #basis:AgentBasis;readonly #scopes=new Map<string,{query:Query;label:string;exploratory:boolean}>();
 constructor(basis:AgentBasis){this.#basis=Object.freeze({...basis});}
 issue(b:AgentBasis,label:string,q:Query,exploratory=false){
  assertSameAgentBasis(this.#basis,b);if(this.#scopes.size>=40||!label.trim()||label.length>160)throw new TypeError('AGENT_LEDGER_SCOPE_LIMIT');
  const id='r'+(this.#scopes.size+1);this.#scopes.set(id,{label,exploratory,query:structuredClone(readCapability.parse(q))});return id;
 }
 handles(b:AgentBasis){assertSameAgentBasis(this.#basis,b);return [...this.#scopes.entries()].map(([id,{label,exploratory,query}])=>({id,label,exploratory:exploratory&&!query.options&&query.comparison==='none',metric:query.metric,grouping:query.grouping,axis:ledgerAxis(query),...(componentEligible(query)?{availableDetail:['components','categories']}:exploratory&&componentEligible({...query,metric:'loan_payments'})?{componentMetrics:['loan_payments']}:{} )}));}
 resolve(b:AgentBasis,ref:string){assertSameAgentBasis(this.#basis,b);const q=this.#scopes.get(ref);if(!q)throw new TypeError('AGENT_LEDGER_SCOPE_UNKNOWN');return structuredClone(q);}
}
const {overrunOnly:_legacyOverrun,...budgetArgs}=budgetScopedReadSchema.properties;
const viewSchema={...budgetScopedReadSchema,properties:{...budgetArgs,view:{type:'string',enum:[...budgetViews]}},required:['view']};
export function nativeReadAdapters(basis:AgentBasis,book:LedgerScopeBook,ports:Ports,allowedBudget:(r:BudgetTaskRequest)=>boolean,budgetScope?:{name:string;date:string}):ToolAdapter[]{
 const adapters:ToolAdapter[]=[];
 if(ports.ledger){
  const read=ports.ledger,scopes=book.handles(basis);
  if(scopes.length){
   const mayDetail=(q:Query)=>['none','category','time'].includes(q.grouping)&&q.comparison==='none'&&(!q.options||Object.entries(q.options).every(([k,v])=>v===undefined||k==='purpose'&&v==='summary'||k==='statistic'&&v==='sum'||k==='chart'));
   const signatures=new Map<string,{refs:string[];metrics:readonly string[];groups:readonly string[]}>();
   for(const s of scopes){const q=book.resolve(basis,s.id).query,metrics=s.exploratory?readCapability.metrics:[q.metric],groups=s.exploratory?readCapability.groupings:[...new Set([q.grouping,...(mayDetail(q)?['category']:[])])],key=JSON.stringify([metrics,groups]);const group=signatures.get(key)??{refs:[],metrics,groups};group.refs.push(s.id);signatures.set(key,group);}
   const forms=[...signatures.values()].map(s=>({type:'object',additionalProperties:false,required:['scopeRef'],properties:{scopeRef:{type:'string',enum:s.refs},metric:{type:'string',enum:s.metrics},grouping:{type:'string',enum:s.groups}}}));
   const schema=forms.length===1?forms[0]!:{anyOf:forms};
   adapters.push({descriptor:{id:'ledger.query',version:'1',title:'Доходы и расходы',description:'Данные выбранной области: grouping=none — итог; category — категории; time — интервалы с фактическим шагом в ledgerPresentation.granularity; operation — статистика, не строки выписки. Когда доступны компоненты суммы, они в parts итога, не в категориях.',effect:'read',inputSchema:schema,outputSchema:resultSummary},
    parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)refuse('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);const owned=book.resolve(x.basis,c.args.scopeRef as string);if(c.args.metric!==undefined||c.args.grouping!==undefined){
     // Closed per-scope schema above is authoritative. Locked scopes only accept the identical metric and the same safe category projection as ledger.details.
     const query=readCapability.parse({...owned.query,metric:c.args.metric??owned.query.metric,grouping:c.args.grouping??owned.query.grouping});return {label:[metricNames[query.metric],...owned.label.split(' · ').slice(1)].join(' · '),query};}return owned;},
    async execute(raw){
     const {query,label}=raw as {query:Query;label:string};const {answer,coverage,parts}=await read(query);
     if(answer.generation!==basis.generation||answer.revision!==basis.dataRevision)refuse('AGENT_BASIS_CHANGED');
     if(!answer.query||canonicalQuery(answer.query)!==canonicalQuery(query)||!answer.result)throw new TypeError('AGENT_LEDGER_RESULT_MISMATCH');
     if(coverage!=='exact'&&coverage!=='partial')throw new TypeError('AGENT_COVERAGE_REQUIRED');
     const {from,through}=query.filter,period=from&&through?{from,through}:undefined;
     if(!answer.result.operationCount&&coverage!=='exact')return {status:'partial',ledgerPresentation:{axis:ledgerAxis(query),components:componentEligible(query)?'not_established':'not_applicable'},facts:[{label:'Подходящие учтённые операции',outputKey:'recorded_match_count',meaning:'observation',method:'count',scopeLabel:label,value:'0',unit:'count',sourceKind:'ledger',coverage:'partial',period,dependencies:[],sourceRefs:[]}],warnings:['AGENT_NO_MATCHING_RECORDED_ROWS','AGENT_LEDGER_COVERAGE_PARTIAL']};
     const facts=evidenceSectionFacts({index:1,label,answer}).map(f=>fact(f,coverage,period));
     for(const f of facts)if(f.unit==='money')f.meaning=parts&&f.outputKey==='total'?'payment':['expenses','income','loan_costs','loan_payments','fees','loan_principal'].includes(query.metric)?'flow':'observation';
     // The selected amount and the denominator come from this same owned,
     // one-period additive query, never from matching labels/units across scopes.
     const additive=query.grouping==='category'&&query.comparison==='none'&&(!query.options||Object.keys(query.options).every(k=>k==='statistic'&&query.options?.statistic==='sum'||k==='chart'||k==='purpose'&&query.options?.purpose==='summary'))&&
      (!answer.analysis||answer.analysis.statistic==='sum')&&!!period;
     for(const f of facts){
      f.scopeLabel=label;if(f.meaning==='flow'&&(query.metric==='expenses'||query.metric==='income'))f.direction=query.metric==='expenses'?'expense':'income';const k=f.outputKey;
      if(k==='sum')f.method='sum';
      else if(k==='total'&&additive)f.method='sum';
      else if(k==='minimum'||k==='maximum'||k==='mean'||k==='median'||k==='count')f.method=k;
      else if(additive&&/^group[1-9]\d*$/u.test(k??'')&&f.unit==='money'&&facts.some(o=>o.outputKey==='sum'&&o.unit===f.unit)){f.method='group_sum';f.withinBatchWhole='sum';}
     }
     const hash=async(t:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),n=>n.toString(16).padStart(2,'0')).join('');const queryKey=await hash(canonicalQuery(query));
     for(const f of facts)if(f.outputKey){f.queryKey=queryKey;const id=JSON.stringify([queryKey,f.outputKey,f.label,f.method,f.meaning,f.unit,f.value,f.coverage,f.period,f.sourceRefs]);f.observationKey=await hash(id);}
     const total=facts.find(f=>f.outputKey==='total');if(total&&parts&&total.unit==='money'&&total.value===answer.result.totals[query.metric])total.parts=parts;
     return {status:coverage==='exact'?'ok':'partial',ledgerPresentation:{axis:ledgerAxis(query),...(query.grouping==='time'&&answer.result.granularity?{granularity:answer.result.granularity}:{}),components:total?.parts?'available':componentEligible(query)?'not_established':'not_applicable'},facts,warnings:[...(coverage==='exact'?[]:['AGENT_LEDGER_COVERAGE_PARTIAL']),...(componentEligible(query)&&!total?.parts?['AGENT_COMPONENTS_NOT_ESTABLISHED']:[])]};
    }});
   const summary=adapters.at(-1)!;
   const eligible=scopes.filter(({id})=>{const {query:q}=book.resolve(basis,id);const o=q.options;
    return ['none','category','time'].includes(q.grouping)&&q.comparison==='none'&&(!o||Object.entries(o).every(([k,v])=>v===undefined||k==='purpose'&&v==='summary'||k==='statistic'&&v==='sum'||k==='chart'));});
   if(eligible.length){
    const categories=eligible.map(s=>({type:'object',additionalProperties:false,properties:{scopeRef:{type:'string',enum:[s.id]},view:{type:'string',enum:['categories']},metric:{type:'string',enum:s.exploratory?readCapability.metrics:[s.metric]}},required:['scopeRef']}));
    const parts=eligible.flatMap(s=>{const q=book.resolve(basis,s.id).query;if(!componentEligible(q)&&!(s.exploratory&&componentEligible({...q,metric:'loan_payments'})))return [];return [{type:'object',additionalProperties:false,properties:{scopeRef:{type:'string',enum:[s.id]},view:{type:'string',enum:['components']},metric:{type:'string',enum:['loan_payments']}},required:componentEligible(q)?['scopeRef','view']:['scopeRef','view','metric']}];});
    // Combine identical signatures; bound input size independently of the number of accessible scopes.
    const grouped=new Map<string,typeof categories[number]|typeof parts[number]>();for(const form of [...categories,...parts]){const key=JSON.stringify([form.properties.view,form.properties.metric,form.required]);const old=grouped.get(key);if(old)old.properties.scopeRef.enum.push(form.properties.scopeRef.enum[0]!);else grouped.set(key,form);}
    const forms=[...grouped.values()],detail=forms.length===1?forms[0]!:{anyOf:forms};
    adapters.push({descriptor:{...summary.descriptor,id:'ledger.details',title:'Детализация суммы',description:'view=components — состав общей суммы по выбранному показателю; categories — категории операций. Укажи metric, если область допускает несколько показателей. Нет категории не значит, что нет состава платежа. Для общего итога — ledger.query.',inputSchema:detail},
     parse(c,x){assertClosedSchema(c.args,detail);const {query,label}=summary.parse({...c,args:{scopeRef:c.args.scopeRef,...(c.args.metric?{metric:c.args.metric}:{})}},x) as {query:Query;label:string};return {label,query:readCapability.parse({...query,grouping:c.args.view==='components'?'none':'category'})};},
     execute:summary.execute});
   }

  }
 }
 if(ports.budgets){const read=ports.budgets;
  const shape=budgetScope?{type:'object',additionalProperties:false,properties:{view:{type:'string',enum:[...budgetViews]},names:{type:'array',minItems:1,maxItems:1,items:{type:'string',enum:[budgetScope.name]}},date:{type:'string',enum:[budgetScope.date]}},required:['view','names','date']}:viewSchema;
  adapters.push({descriptor:{id:'analytics.read',version:'1',title:'Исполнение бюджетов',description:'Чтение выбранных бюджетов и их показателей; прогноз не является фактически потраченной суммой.',effect:'read',inputSchema:shape,outputSchema:resultSummary},
   parse(c,x){assertSameAgentBasis(basis,x.basis);if(c.bindings.length)refuse('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,shape);
    const r=structuredClone(c.args) as BudgetTaskRequest;if(r.date)dateFact({precision:'day',date:r.date});
    if(!allowedBudget(r))throw new TypeError('AGENT_BUDGET_SCOPE_DENIED');return r;
   },async execute(raw){
    const r=raw as BudgetTaskRequest,result=await read(r);
    if(result.generation!==basis.generation||result.revision!==basis.dataRevision)refuse('AGENT_BASIS_CHANGED');
    if(!result.items.length)return empty('AGENT_NO_BUDGET_DATA');
    // Without a separately verified statement window actual spending is a
    // booked-data subtotal, not proof of total personal spending.
    if(result.view&&result.view!==r.view)refuse('AGENT_BUDGET_VIEW_MISMATCH');
    const facts:NewFact[]=sectionFacts({index:1,label:'Бюджет',budgets:result}).map(f=>{
     const out=fact(f,'partial'),m=/^budget([1-9]\d*)_(limit|used|remaining|over)$/u.exec(out.outputKey??''),item=m&&result.items[Number(m[1])-1];
     if(!m||!item){out.coverage='exact';return out;}
     // Dates belong to the individual saved budget, not to a shared headline.
     out.label=out.label.slice(0,160);out.scopeLabel=item.name.slice(0,120);out.period={from:item.period.from,through:item.period.through};
     if(m[2]==='limit'){out.coverage='exact';out.meaning='input';}if(m[2]==='remaining')out.label=item.name.slice(0,100)+' · остаток лимита бюджета';return out;});
    let missing=false;
    for(const [i,b] of result.items.slice(0,10).entries()){
     const label=b.name.slice(0,85),period={from:b.period.from,through:b.period.through};
     const amount=(key:string,description:string,value:string)=>facts.push({outputKey:'budget'+(i+1)+'_'+key,label:label+' · '+description,scopeLabel:label,period,value,unit:'money',meaning:'forecast',coverage:'conditional',sourceKind:'ledger',dependencies:[],sourceRefs:[]});
     if((r.view==='forecast'||r.view==='weekly')&&b.scenarioQuality){
      const c=b.scenarioQuality;facts.push({outputKey:'budget'+(i+1)+'_coverage',label:label+' · сверка данных для оценки',scopeLabel:label,period:{from:c.from,through:c.through},value:({reconciled:'Указанный интервал сверён',partial:'Часть данных за интервал не сверена',unverified:'Полнота данных за интервал не подтверждена'})[c.status],unit:'text',coverage:'partial',sourceKind:'ledger',dependencies:[],sourceRefs:[]});}
     if(r.view==='forecast'){if(b.projection){amount('forecast','условный прогноз расходов на конец периода (на '+b.projection.asOf+')',b.projection.projectedMinor);amount('forecast_over','возможное превышение к концу периода',b.projection.overMinor);}else missing=true;}
     if(r.view==='weekly'){if(b.weeklyMinor!==undefined)amount('weekly','ориентир на следующие семь дней или до конца периода',b.weeklyMinor);else missing=true;}
    }
    return {status:'partial',facts,warnings:['AGENT_LEDGER_COVERAGE_PARTIAL',...(result.items.length>10?['AGENT_TRUNCATED']:[]),...(r.view==='forecast'||r.view==='weekly'?['AGENT_BUDGET_ORIENTATIONS_NOT_ACTUAL']:[]),...(missing?['AGENT_REQUESTED_BUDGET_VIEW_INCOMPLETE']:[])]};
   }});
 }
 return adapters;
}
