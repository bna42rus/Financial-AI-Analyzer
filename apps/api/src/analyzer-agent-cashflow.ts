import {wholePlanCandidate,conversationPolicy} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {sourceOccurrences} from '../../../packages/analyzer/src/next/source-literals.ts';
import type {PoolClient} from 'pg';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {goalBudgetQueries,buildGoalBudget} from '../../../packages/analyzer/src/next/goal-budget.ts';
import {assessMonthlyFlow,fullCalendarMonths} from '../../../packages/finance-core/src/monthly-flow-evidence.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {resultSummary,type ToolAdapter} from '../../../packages/analyzer/src/agent/registry.ts';
import type {NewFact,AgentBasis} from '../../../packages/analyzer/src/agent/facts.ts';
import type {AgentLineage} from './analyzer-agent-lineage.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {operationsDataset} from './operations.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
type Input={mixedSummary?:boolean;periodCandidates?:readonly {source:string;period:{from?:string;through?:string}}[];env:Environment;basis:AgentBasis;calendar:{now:Date;timezone:string};within:<T>(fn:(db:PoolClient)=>Promise<T>)=>Promise<T>;keepLineage:(l:AgentLineage,db:PoolClient)=>void|Promise<void>};
const unavailable=(code:string)=>({status:'unavailable' as const,facts:[],warnings:[code]});
export function cashflowAdapter({mixedSummary,periodCandidates,env,basis,calendar,within,keepLineage}:Input,planOnly?:{question:string}):ToolAdapter|null{
 // A filtered/partial account is not a household. Do not silently widen the
 // user's global scope to compute a household plan.
 if(Object.keys(env.global.filter).some(k=>!['from','through'].includes(k)))return null;
 if(planOnly&&(env.question!==planOnly.question||!wholePlanCandidate(env.question)||conversationPolicy(env.question).deny))return null;
 // Select a full historical period only from an actual date span in this request.
 // No routing by words, date supplied by the model, widening of account scope or extra read.
 let dated:{from:string;through:string}|undefined;
 if(periodCandidates?.length===1){const {source,period:{from,through}}=periodCandidates[0]!;
  if(from&&through&&/(?<![0-9])[0-9]{4}(?![0-9])/u.test(source)&&sourceOccurrences(source,env.question).length===1&&through<env.date.slice(0,7)+'-01'&&fullCalendarMonths({from,through})===3)dated={from,through};}
 if(planOnly&&dated||mixedSummary&&!dated)return null;
 const datedKey=dated?dated.from+'/'+dated.through:null;
 const plain={type:'object',properties:{window:{type:'string',enum:datedKey?[datedKey]:['three_closed_months','twelve_closed_months']}},required:['window'],additionalProperties:false};
 const schema=planOnly?{type:'object',properties:{purpose:{type:'string',enum:['compare_own_monthly_capacity']},quote:{type:'string',minLength:3,maxLength:320}},required:['purpose','quote'],additionalProperties:false}:plain;
 return {descriptor:{id:planOnly?'analytics.planbasis':'analytics.cashflow',version:'1',title:'Средние доходы, расходы и запас',description:planOnly?'Для индивидуального плана: по необходимости запроси ТОЛЬКО средний и наименьший наблюдавшийся поток за 3 закрытых месяца. quote — точная фраза о задаче из текущего вопроса; местоимение внутри цитаты не требуется. Не нужен для общего примера, справки, другого лица или узкого фильтра.': 'Период выбирается из window; две даты через / — ровно этот интервал. Даёт средний остаток и самый слабый месяц со всеми совпадениями; для этого не дублируй месяцы отдельными ledger.query. За три месяца включает обязательные оттоки по операциям, но не расписание будущих платежей; неполная история не подтверждает отсутствие дохода. Категории и стресс; годовой оборот не выдаётся за доступный капитал.',effect:'read',inputSchema:schema,outputSchema:resultSummary},
  parse(c){if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schema);
   if(planOnly){const q=c.args.quote;if(typeof q!=='string'||sourceOccurrences(q,env.question).length!==1)throw Error('AGENT_PERSONAL_BASIS_NOT_GROUNDED');return 'three_closed_months';}
   return c.args.window;},
  async execute(w){return within(async db=>{
   const dataset=await operationsDataset(db,basis.ownerId);if(dataset.state.generation!==basis.generation||dataset.state.revision!==basis.dataRevision)throw new Error('AGENT_BASIS_CHANGED');
   const scope=async(from:string,through:string)=>{
    const lineage=await readStatementCoverageWithLineage(db,basis.ownerId,dataset,{from,through});
    await keepLineage({transactionIds:[],fileIds:lineage.fileIds},db);return lineage.coverage;
   };
   const facts:NewFact[]=[];
   if(w==='twelve_closed_months'){
    const end=new Date(env.date.slice(0,7)+'-01T00:00:00Z'),start=new Date(end);start.setUTCFullYear(start.getUTCFullYear()-1);end.setUTCDate(0);const period={from:start.toISOString().slice(0,10),through:end.toISOString().slice(0,10)};
    if(env.global.filter.from&&env.global.filter.from>period.from||env.global.filter.through&&env.global.filter.through<period.through)return unavailable('AGENT_PERIOD_OUTSIDE_SCOPE');
    const cov=await scope(period.from,period.through);let any=false;
    for(const [metric,label,role] of [['income','Средний доход в месяц за год','monthlyIncomeRubles'],['expenses','Средние расходы в месяц за год','monthlyExpensesRubles']] as const){
     const q=readCapability.parse({name:'query_finances',metric,grouping:'time',comparison:'none',filter:period,options:{granularity:'month'}});
     const v=await calculateAnalyzerQuery(db,basis.ownerId,q,calendar.now,{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:calendar.timezone,monthlyEvidence:true},dataset);
     const r=v.answer.result;if(!r||v.answer.revision!==basis.dataRevision)throw new Error('AGENT_BASIS_CHANGED');
     await keepLineage({transactionIds:v.dependencyIds,fileIds:[]},db);const evidence=assessMonthlyFlow(period,r.operationCount,r.monthlyObservations,cov);
     if(!r.operationCount&&evidence?.status!=='reconciled')continue;any=true;
     const n=fullCalendarMonths(period),total=r.totals[metric];if(n!==12||total===undefined)continue;
     if(evidence?.status!=='reconciled'){const count=r.monthlyObservations?.filter(m=>m.count>0).length;if(count!==undefined)facts.push({outputKey:'observed_'+metric+'_months',label:'Месяцев с зарегистрированными '+(metric==='income'?'доходами':'расходами')+' в годовом интервале',value:String(count),unit:'count',coverage:'partial',sourceKind:'ledger',period,dependencies:[],sourceRefs:[]});facts.push({meaning:'flow',method:'sum',label:'Наблюдаемые '+(metric==='income'?'доходы':'расходы')+' за год',value:total,unit:'money',coverage:'partial',sourceKind:'ledger',period,dependencies:[],sourceRefs:[]});continue;}
     // Round the exact recorded year sum to a minor-unit mean, symmetrically.
     const t=BigInt(total),a=t<0n?-t:t,vv=(a+6n)/12n;facts.push({meaning:'flow',method:'mean',label,value:String(t<0n?-vv:vv),unit:'money',coverage:'exact',sourceKind:'ledger',period,dependencies:[],sourceRefs:[],bindFields:[role]});
    }
    if(!any||!facts.length)return unavailable('AGENT_NO_CONFIRMED_LEDGER_DATA');
    return {status:facts.every(f=>f.coverage==='exact')?'ok':'partial',facts,warnings:['AGENT_FLOWS_NOT_TOTAL_ASSETS']};
   }
   const range=datedKey&&w===datedKey?dated:undefined;const queries=goalBudgetQueries(env,!planOnly&&!mixedSummary,range);if(!queries)return unavailable('AGENT_HOUSEHOLD_SCOPE_REQUIRED');
   const {from,through}=queries[0]!.query.filter;if(!from||!through||env.global.filter.from&&env.global.filter.from>from||env.global.filter.through&&env.global.filter.through<through)return unavailable('AGENT_PERIOD_OUTSIDE_SCOPE');
   const cover=await scope(from,through);const results=[];
   for(const {query} of queries){const v=await calculateAnalyzerQuery(db,basis.ownerId,query,calendar.now,{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:calendar.timezone},dataset);
    if(!v.answer.result||v.answer.revision!==basis.dataRevision)throw new Error('AGENT_BASIS_CHANGED');
    await keepLineage({transactionIds:v.dependencyIds,fileIds:[]},db);results.push(v.answer.result);}
   results[0]!.statementCoverage=cover;
   const h=buildGoalBudget(queries,results,{dataRevision:env.dataRevision,accessRevision:env.accessRevision,global:{revision:env.global.revision},date:env.date,timezone:env.timezone},range);
   if(h.months.every(m=>m.operationCount==='0')&&h.coverageAssessment?.status!=='reconciled')return unavailable('AGENT_NO_CONFIRMED_LEDGER_DATA');
   const exact=h.eligible&&h.coverageAssessment?.status==='reconciled',coverage=exact?'exact':'partial',period={from,through};
   const eligibleMonths=h.months.filter((m,i)=>m.operationCount!=='0'||h.monthlyCoverage?.[i]?.status==='reconciled');
   if(eligibleMonths.length<3){
    const info={unit:'money' as const,meaning:'flow' as const,sourceKind:'ledger' as const,coverage:'partial' as const,period,dependencies:[],sourceRefs:[]};
    const partial:NewFact[]=[{...info,outputKey:'observed_flow_months',label:'Месяцев с записями или подтверждённым пустым интервалом',value:String(eligibleMonths.length),unit:'count'}];
    const noIncome=eligibleMonths.every(m=>m.incomeMinor==='0');
    if(eligibleMonths.length){
     const minimum=eligibleMonths.map(m=>BigInt(m.remainingMinor)).reduce((a,b)=>a<b?a:b);
     partial.push({...info,outputKey:'monthly_net_flow',label:'Учтённая разница поступлений и оттоков за период, разделённая на три месяца; не средний фактический доход',method:'mean',value:h.averageRemainingMinor,statisticInLabel:true},
      {...info,outputKey:'monthly_net_flow_minimum',label:'Наименьший учтённый поток среди месяцев с записями или сверкой; не минимум всей истории',method:'minimum',value:String(minimum),statisticInLabel:true,extremumMonths:eligibleMonths.filter(m=>BigInt(m.remainingMinor)===minimum).map(m=>m.month.slice(0,7))});}
    if(noIncome&&!planOnly&&!mixedSummary)partial.push({...info,meaning:'observation',unit:'text',outputKey:'income_not_established',label:'Доход за выбранные месяцы',value:'Записей недостаточно, чтобы установить фактический доход.'});
    return {status:'partial',facts:partial,warnings:['AGENT_CLOSED_MONTHS_NOT_ALL_OBSERVED','AGENT_FLOWS_NOT_TOTAL_ASSETS',...(noIncome?['AGENT_ACTUAL_INCOME_UNKNOWN']:[])]};}
   const add=(label:string,value:string,bindFields:string[]=[],meaning:NewFact['meaning']='flow',method:NewFact['method']='mean')=>facts.push({meaning,method,...(['mean','minimum','maximum'].includes(method)?{statisticInLabel:true as const}:{}),scopeLabel:'По записям выбранного периода с учётом обязательных платежей',...(meaning==='reserve_target'?{reserveBasis:{purpose:'emergency',asOf:env.date}}:{}),label,value,unit:'money',sourceKind:'ledger',coverage,period,dependencies:[],sourceRefs:[],bindFields:exact?bindFields:[]});
   // A zero observed aggregate on incomplete statements is not the user's
   // actual zero income. Offset/zero entries are not evidence of no entries.
   const observedIncomeUnknown=!exact&&h.averageIncomeMinor==='0'&&h.months.every(m=>m.incomeMinor==='0');
   if(observedIncomeUnknown)facts.push({outputKey:'income_not_established',label:'Доход за выбранные месяцы',value:'Фактический доход неизвестен: по неполным записям положительный доход не подтверждён.',unit:'text',sourceKind:'ledger',coverage:'partial',period,dependencies:[],sourceRefs:[]});
   else add('Средний доход в месяц за три месяца',h.averageIncomeMinor,['monthlyIncomeRubles']);add('Средний обязательный и наблюдаемый отток в месяц',h.averageOutflowMinor,['monthlyExpensesRubles']);
   // Unknown empty months cannot be nominated as the weakest month.
   // Calculate the same two metrics on observed (or reconciled explicitly empty)
   // months; the period remains the requested period, never a proxy for a balance.
   add('В среднем за месяц после расходов оставалось',h.averageRemainingMinor);facts[facts.length-1]!.outputKey='monthly_net_flow';
   const ties=eligibleMonths.filter(m=>m.remainingMinor===h.minimumRemainingMinor).map(m=>m.month.slice(0,7));
   add('Меньше всего за месяц после расходов оставалось',h.minimumRemainingMinor,[],'flow','minimum');Object.assign(facts[facts.length-1]!,{outputKey:'monthly_net_flow_minimum',extremumMonths:ties});
   if(h.stress)for(const v of h.stress.reserveScenarios)if(v.months===1||v.months===3){add('Сценарный запас на '+v.months+' мес. наблюдаемого пикового оттока',v.targetMinor,[],'reserve_target','target');facts[facts.length-1]!.scenarioMonths=v.months;}
   for(const [i,c] of (h.optimization?.recurring.slice(0,6)??[]).entries()){
    add('Повторяющиеся расходы для разбора: '+c.label+' (минимум за месяц)',c.minimumMinor,[],'flow','minimum');
    if(c.monthlyMinor.length===h.months.length)facts[facts.length-1]!.extremumMonths=h.months.filter((_,j)=>c.monthlyMinor[j]===c.minimumMinor).map(m=>m.month.slice(0,7));
    if(!h.optimization?.loanProtectionIncomplete)facts[facts.length-1]!.outputKey='adjustable_min_'+i;
    if(c.monthlyMinor.length){const vs=c.monthlyMinor.map(BigInt),n=BigInt(vs.length);add('Средний расход за месяц: '+c.label,String((vs.reduce((a,b)=>a+b,0n)+n/2n)/n),[],'flow','mean');if(!h.optimization?.loanProtectionIncomplete)facts[facts.length-1]!.outputKey='adjustable_mean_'+i;}
   }
   // No automatic binding of all remaining money as a monthly pledge.
   return {status:exact?'ok':'partial',facts:planOnly||mixedSummary?facts.filter(f=>f.outputKey==='monthly_net_flow'||f.outputKey==='monthly_net_flow_minimum'||f.outputKey==='observed_flow_months'):facts,warnings:['AGENT_OBSERVED_OBLIGATORY_OUTFLOW_INCLUDED','AGENT_RESERVE_AND_OTHER_GOALS_NOT_DEDUCTED',...(observedIncomeUnknown?['AGENT_ACTUAL_INCOME_UNKNOWN']:[]),...(!exact?['AGENT_LEDGER_COVERAGE_PARTIAL']:[])]};
  });}};
}
