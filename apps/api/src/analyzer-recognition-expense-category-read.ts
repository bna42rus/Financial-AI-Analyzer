import {isDeepStrictEqual as same} from 'node:util';
import type {ObserveExpenseCategoryContributors} from '../../../packages/analyzer/src/analysis.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import type {NextRecognitionStoreContext} from './analyzer-next-store.ts';
import {bindRecognitionExpenseCategoryScope,isIssuedRecognitionExpenseCategoryScope} from './analyzer-recognition-expense-category-scope.ts';
import {expenseCategoryGrantCurrent,isRecognitionProtectedSubcategoryGrant} from './analyzer-recognition-expense-category-publication.ts';
import type {ExpenseCategoryObservationGrant} from './analyzer-recognition-expense-category-publication.ts';
import {expenseCategoryQuery} from './analyzer-recognition-expense-subcategory-candidate.ts';
import {readRecognitionExpenseCategoryPeriod} from './analyzer-recognition-ledger-binding.ts';
import {pgRevision} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';
import {expenseSubcategoryTerminalSums,observedExpenseSubcategoryGroups} from './analyzer-recognition-subcategory-breakdown-display.ts';
import type {ExpenseSubcategoryGroup} from './analyzer-recognition-subcategory-breakdown-display.ts';
import {verifyRecognitionExpensePartitionCoverage} from './analyzer-recognition-top-category-share.ts';

export const expenseCategoryDisplayVersion='cashneuro-recognition-expense-category-display/1';
type ScopedDisplay=Readonly<{version:typeof expenseCategoryDisplayVersion;quality:'observed';label:string;from:string;through:string;
 count:number;unit:'RUB';totalMinor:string;categoryLabel?:string;groups?:readonly ExpenseSubcategoryGroup[]}>;
type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
type ExactBreakdownProof=Readonly<{windowDigest:string;terminalsDigest:string;fileDigest:string}>;
type Selection=Parameters<ObserveExpenseCategoryContributors>[0];
const unavailable=(reason:'source_unproved'|'category_unavailable'|'calendar_unverified'|'amount_unverified'|'selection_unverified'|'coverage_unverified'|'work_limit')=>
 freezeRecognitionValue({status:'unavailable' as const,reason});
const dayMs=86_400_000;
const amount=/^-?[1-9][0-9]{0,62}$(?![\s\S])/u;
const civilDay=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;

/** Category calculation through the existing terminal selector. There is
 * no route, C10 signing, coverage or Ref authority here. Only the matching
 * issued grant can reuse prebound proof; a test diagnostic may bind anew. */
export async function readRecognitionExpenseCategory(context:Context,budget:RecognitionWorkBudget,grant?:ExpenseCategoryObservationGrant):Promise<
 ReturnType<typeof unavailable>|Readonly<{status:'observed';display:ScopedDisplay;dependencies:readonly string[];statementFiles:readonly string[];contributors:readonly string[];queryDigest:string;exactBreakdown?:ExactBreakdownProof}>>{
 const {basis}=context,{ownerId,generation,dataRevision,accessRevision,asOf,timezone}=basis;
 if(typeof ownerId!=='string'||!ownerId||typeof generation!=='string'||!pgRevision(dataRevision)||
    !pgRevision(accessRevision)||typeof asOf!=='string'||typeof timezone!=='string')return unavailable('source_unproved');
 try{
  const extracted=await context.readRecognitionExtraction(budget);
  if(extracted.status!=='issued')return unavailable('source_unproved');
  const source=extracted.source;
  if(grant&&(source!==grant.source||!expenseCategoryGrantCurrent(grant,basis)))return unavailable('source_unproved');
  const diagnostic=grant?null:bindRecognitionExpenseCategoryScope(source,basis,budget);
  const scope=grant?.scope??diagnostic;
  const period=grant?.period??(diagnostic&&readRecognitionExpenseCategoryPeriod(source,basis,diagnostic,budget));
  if(!scope||!period)return unavailable('source_unproved');
  const subcategory=grant?.scope.subcategory,breakdown=grant?.proof.kind==='breakdown';
  const live=()=>grant?expenseCategoryGrantCurrent(grant,basis):!!diagnostic&&isIssuedRecognitionExpenseCategoryScope(diagnostic,source,basis);
  const now=new Date(asOf);
  const range={from:period.start,through:new Date(Date.parse(period.end)-dayMs).toISOString().slice(0,10)};
  return await context.within(db=>withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
   if(!live())return unavailable('source_unproved');
   if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return unavailable('source_unproved');
   budget.tick(dataset.operations.length+dataset.state.categories.length+1);
   const category=dataset.state.categories.find(c=>c.id===scope.category.id);
   if(!category||category.hidden||category.name!==scope.category.name||category.parentId!==null||category.role!=='expense')
    return unavailable('category_unavailable');
   if(subcategory){
    const child=dataset.state.categories.find(c=>c.id===subcategory.id);
    if(!child||child.hidden||child.name!==subcategory.name||child.parentId!==category.id||child.role!=='expense')return unavailable('category_unavailable');
   }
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
   const query=expenseCategoryQuery(period,category.id,subcategory?.id,breakdown);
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
   if(!selected||seen.duplicate||selected.metric!=='expenses'||selected.statistic!=='sum'||selected.categoryId!==category.id||
      selected.subcategoryId!==subcategory?.id||selected.grouping!==(breakdown?'subcategory':undefined)||selected.from!==range.from||
      selected.through!==range.through||selected.sum!==sum||selected.operationIds.length!==analysis.count||
      !Number.isSafeInteger(analysis.count)||analysis.count<1)return unavailable('selection_unverified');
   const partition=breakdown?expenseSubcategoryTerminalSums(dataset.operations,selected.operationIds,selected.terminals,
    {categoryId:category.id,...range},budget):null;
   const groups=partition?observedExpenseSubcategoryGroups(result,sum,category.id,dataset.state.categories,partition):null;
   if(breakdown&&!groups)return unavailable('selection_unverified');
   const protectedView=grant&&isRecognitionProtectedSubcategoryGrant(grant);
   const covered=protectedView&&await verifyRecognitionExpensePartitionCoverage(context,db,ownerId,range,dataset,graph,selected,live,budget);
   if(protectedView&&(!covered||covered.status!=='verified'))return unavailable('coverage_unverified');
   const dependencies=covered&&covered.status==='verified'?covered.transactions:
    recognitionExpenseCategoryLineage(selected.operationIds,selected.terminals,graph.links,dataset.state.links,budget);
   if(!dependencies)return unavailable('selection_unverified');
   let statementFiles:readonly string[],exactBreakdown:ExactBreakdownProof|undefined;
   if(covered&&covered.status==='verified'){
    statementFiles=covered.retirementStatementFiles;
    budget.tick(statementFiles.length);
    const active=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b
     ON (b.user_id,b.id)=(f.user_id,f.batch_id) WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3
     AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id FOR SHARE OF f,b`,[ownerId,statementFiles,generation]);
    if(active.rowCount!==statementFiles.length||!live())return unavailable('coverage_unverified');
    exactBreakdown={windowDigest:covered.windowDigest,terminalsDigest:recognitionDigest(selected.terminals),
     fileDigest:recognitionDigest(covered.attestedStatementFiles)};
   }else{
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
    statementFiles=[...files].sort();
   }
   const display:ScopedDisplay={version:expenseCategoryDisplayVersion,quality:'observed',label:(subcategory??category).name,...(subcategory?{categoryLabel:category.name}:{}),
    ...range,count:analysis.count,unit:'RUB',totalMinor:sum,...(groups?{groups}:{})};
   return freezeRecognitionValue({status:'observed' as const,display,dependencies,statementFiles,contributors:[...selected.operationIds].sort(),
    queryDigest:recognitionDigest(query),...(exactBreakdown?{exactBreakdown}:{})});
  }));
 }catch(error){if(error instanceof RecognitionWorkLimit)return unavailable('work_limit');throw error;}
}
