import {isDeepStrictEqual as same} from 'node:util';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import type {ObserveExpenseCategoryContributors} from '../../../packages/analyzer/src/analysis.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import type {NextRecognitionStoreContext} from './analyzer-next-store.ts';
import {bindRecognitionExpenseCategoryScope,isIssuedRecognitionExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import {expenseCategoryGrantCurrent} from './analyzer-recognition-expense-category-publication.ts';
import type {ExpenseCategoryGrant} from './analyzer-recognition-expense-category-publication.ts';
import {readRecognitionExpenseCategoryPeriod} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';

export const expenseCategoryDisplayVersion='cashneuro-recognition-expense-category-display/1';
type ScopedDisplay=Readonly<{version:typeof expenseCategoryDisplayVersion;quality:'observed';label:string;from:string;through:string;
 count:number;unit:'RUB';totalMinor:string}>;
type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'>;
type Selection=Parameters<ObserveExpenseCategoryContributors>[0];
const unavailable=(reason:'source_unproved'|'category_unavailable'|'calendar_unverified'|'amount_unverified'|'selection_unverified'|'work_limit')=>
 freezeRecognitionValue({status:'unavailable' as const,reason});
const dayMs=86_400_000;
const amount=/^-?[1-9][0-9]{0,62}$(?![\s\S])/u;
const civilDay=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;

/** Category calculation through the existing terminal selector. There is
 * no route, C10 signing, coverage or Ref authority here. Only the matching
 * issued grant can reuse prebound proof; a test diagnostic may bind anew. */
export async function readRecognitionExpenseCategory(context:Context,budget:RecognitionWorkBudget,grant?:ExpenseCategoryGrant):Promise<
 ReturnType<typeof unavailable>|Readonly<{status:'observed';display:ScopedDisplay;dependencies:readonly string[];statementFiles:readonly string[];contributors:readonly string[];queryDigest:string}>>{
 const {basis}=context,{ownerId,generation,dataRevision,accessRevision,asOf,timezone}=basis;
 if(typeof ownerId!=='string'||!ownerId||typeof generation!=='string'||!pgRevision(dataRevision)||
    !pgRevision(accessRevision)||typeof asOf!=='string'||typeof timezone!=='string')return unavailable('source_unproved');
 try{
  const extracted=await context.readRecognitionExtraction(budget);
  if(extracted.status!=='issued')return unavailable('source_unproved');
  const source=extracted.source;
  if(grant&&(source!==grant.source||!expenseCategoryGrantCurrent(grant,basis)))return unavailable('source_unproved');
  const scope=grant?.scope??bindRecognitionExpenseCategoryScope(source,basis,budget);
  const period=grant?.period??(scope&&readRecognitionExpenseCategoryPeriod(source,basis,scope,budget));
  if(!scope||!period)return unavailable('source_unproved');
  const live=()=>isIssuedRecognitionExpenseCategoryScope(scope,source,basis);
  const now=new Date(asOf);
  const range={from:period.start,through:new Date(Date.parse(period.end)-dayMs).toISOString().slice(0,10)};
  return await context.within(db=>withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
   if(!live())return unavailable('source_unproved');
   if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return unavailable('source_unproved');
   budget.tick(dataset.operations.length+dataset.state.categories.length+1);
   const category=dataset.state.categories.find(c=>c.id===scope.category.id);
   if(!category||category.hidden||category.name!==scope.category.name||category.parentId!==null||category.role!=='expense')
    return unavailable('category_unavailable');
   const inPeriod=(s:string)=>s>=period.start&&s<period.end;
   const lower=Date.parse(period.start)-dayMs,upper=Date.parse(period.end)+dayMs;
   // Check source date vs. profile civil day before using the canonical
   // selector. A row just across a timezone boundary must not be excluded
   // as an apparent exact observation. Ignore genuinely distant instants.
   let formatter:Intl.DateTimeFormat|undefined;
   for(const op of dataset.operations){
    if(op.date.precision!=='instant')continue;
    const instant=new Date(op.date.instant);
    if(instant.getTime()<lower||instant.getTime()>=upper)continue;
    budget.tick();
    formatter??=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',era:'short',
     year:'numeric',month:'2-digit',day:'2-digit'});
    const parts=formatter.formatToParts(instant),part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(x=>x.type===type)?.value??'';
    const local=part('year').padStart(4,'0')+'-'+part('month')+'-'+part('day'),actual=operationDay(op.date);
    if(op.date.sourceOffsetMinutes==null||part('era')!=='AD'||!civilDay.test(actual)||!civilDay.test(local)||inPeriod(actual)!==inPeriod(local))
     return unavailable('calendar_unverified');
   }
   const query=readCapability.parse({name:'query_finances',metric:'expenses',comparison:'none',grouping:'none',
    filter:{...range,categoryIds:[category.id]}});
   const seen:{current?:Selection;duplicate?:true}={};
   const {answer}=await calculateAnalyzerQuery(db,ownerId,query,now,
    {mode:'deterministic',periodFromQuestion:true,followUp:false,timezone,observeExpenseCategoryContributors:value=>{
     if(seen.current)seen.duplicate=true;else seen.current=value;
    }},dataset);
   if(!live()||answer.generation!==generation||answer.revision!==dataRevision)return unavailable('source_unproved');
   const {analysis,result}=answer,selected=seen.current,sum=analysis?.sum;
   if(!analysis||!result||!same(answer.query,query)||!same(result.filter,query.filter)||result.comparisonFilter!==null||
      Object.keys(result.totals).length!==1||analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.value!==sum||
      sum!==result.totals.expenses||typeof sum!=='string')return unavailable('selection_unverified');
   // A bare declaration or cancellation cannot certify zero, even if some
   // matching rows are known and their contributions net to no expense.
   if(!amount.test(sum))return unavailable('amount_unverified');
   if(!selected||seen.duplicate||selected.metric!=='expenses'||selected.statistic!=='sum'||selected.categoryId!==category.id||selected.from!==range.from||
      selected.through!==range.through||selected.sum!==sum||selected.operationIds.length!==analysis.count||
      !Number.isSafeInteger(analysis.count)||analysis.count<1)return unavailable('selection_unverified');
   const dependencies=recognitionExpenseCategoryLineage(selected.operationIds,selected.terminals,graph.links,dataset.state.links,budget);
   if(!dependencies)return unavailable('selection_unverified');
   const files=new Set<string>(),outstanding=new Set(dependencies);
   for(const operation of dataset.operations){
    budget.tick();
    if(!outstanding.delete(operation.id))continue;
    for(const imported of operation.imports??[]){
     budget.tick();files.add(imported.fileId);
     if(files.size>1000)return unavailable('selection_unverified');
    }
   }
   if(outstanding.size)return unavailable('selection_unverified');
   const display:ScopedDisplay={version:expenseCategoryDisplayVersion,quality:'observed',label:category.name,
    ...range,count:analysis.count,unit:'RUB',totalMinor:sum};
   return freezeRecognitionValue({status:'observed' as const,display,dependencies,statementFiles:[...files].sort(),contributors:[...selected.operationIds].sort(),queryDigest:recognitionDigest(query)});
  }));
 }catch(error){if(error instanceof RecognitionWorkLimit)return unavailable('work_limit');throw error;}
}
