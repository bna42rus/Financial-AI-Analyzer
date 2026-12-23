import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {ledgerOperationListCap,type ObserveLedgerOperationList,type ExpenseCategoryTerminal} from '../../../packages/analyzer/src/analysis.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionOperationListRange} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {recognitionOperationListKey} from './analyzer-recognition-ledger-operation-list.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';
import {bindApplicationScopedList,currentApplicationScopedList,type ApplicationScopedListGrant} from './analyzer-recognition-scoped-list-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import {isRecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
export const scopedOperationListVersion='cashneuro-recognition-operation-list/2' as const;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,amount=/^(?:0|-?[1-9][0-9]{0,22})$/u;
const clean=(ids:readonly string[])=>ids.length<=1000&&ids.every((id,i)=>uuid.test(id)&&(i===0||ids[i-1]!<id));
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readExactLedgerCalendar'>;
type Seen={result:Parameters<ObserveLedgerOperationList>[0];rows:Parameters<ObserveLedgerOperationList>[1]};
type Dataset=Parameters<Parameters<typeof withOperationsDatasetGraph>[2]>[0];
const fold=(s:string)=>s.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/gu,' ').trim();
function filterFor(grant:ApplicationScopedListGrant,range:NonNullable<ReturnType<typeof recognitionOperationListRange>>,dataset:Dataset):OperationsFilter|null{
 const {kind,value,label}=grant.scope;
 if(kind==='bank')return isRecognitionLedgerBank(value)&&dataset.state.accounts.some(a=>!a.mergedIntoId&&a.bankId===value)?{...range,bankId:value}:null;
 if(kind==='category'){
  const matching=dataset.state.categories.filter(c=>c.id===value&&!c.hidden&&c.name===label&&c.parentId===null&&c.role===(grant.metric==='income'?'income':'expense'));
  return matching.length===1?{...range,categoryIds:[value]}:null;
 }
 // An authored exact merchant is not a substring, normalized alias, or
 // counterparty. A collision with a different spelling is unproved.
 if(kind==='merchant'&&dataset.operations.every(op=>fold(op.classification.merchant.value)!==fold(value)||op.classification.merchant.value===value))
  return {...range,merchant:value,merchantExact:true};
 return null;
}
/** Independent terminal scan over the complete current workspace, not a
 * widget preview, current filter, operationIds supplied by a caller or /1
 * list authority. A row is included exactly when at least one signed terminal
 * actually contributes to the declared metric and scope. */
export function inspectScopedListPopulation(dataset:Dataset,grant:ApplicationScopedListGrant,filter:OperationsFilter,range:{from:string;through:string},timezone:string,budget:RecognitionWorkBudget){
 const active=new Map(dataset.state.accounts.filter(a=>!a.mergedIntoId).map(a=>[a.id,a])),ids=new Set<string>(),rows:Seen['rows'][number][]=[],terminals:ExpenseCategoryTerminal[]=[];
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',era:'short',year:'numeric',month:'2-digit',day:'2-digit'});
 const a=Date.parse(range.from)-86400000,z=Date.parse(range.through)+2*86400000;
 let sum=0n;
 for(const op of dataset.operations){
  budget.tick(1+op.parts.length);
  if(!uuid.test(op.id)||ids.has(op.id))return null;ids.add(op.id);
  const account=active.get(op.accountId);
  if(!account)return null;
  if(filter.bankId&&account.bankId!==filter.bankId)continue;
  const day=operationDay(op.date);
  if(op.date.precision==='instant'){
   const instant=new Date(op.date.instant);
   if(instant.getTime()>=a&&instant.getTime()<z){
    const parts=formatter.formatToParts(instant),part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(x=>x.type===type)?.value;
    if(op.date.sourceOffsetMinutes==null||part('era')!=='AD'||part('year')?.padStart(4,'0')+'-'+part('month')+'-'+part('day')!==day)return null;
   }
  }
  if(day<range.from||day>range.through||filter.merchantExact&&op.classification.merchant.value!==filter.merchant)continue;
  let contribution=0n,matched=false;const seen=new Set<string>();
  for(const p of op.parts){
   if(seen.has(p.id))return null;seen.add(p.id);
   if(!p.included||!metricMatches(grant.metric,p,op)||filter.categoryIds&&!filter.categoryIds.some(id=>p.categoryId===id||p.subcategoryId===id))continue;
   matched=true;contribution+=metricAmount(grant.metric,p,op);terminals.push({operationId:op.id,componentId:p.componentId,allocationId:p.allocationId});
   if(terminals.length>4000)return null;
  }
  if(matched){if(rows.length>=ledgerOperationListCap||!amount.test(String(contribution)))return null;rows.push({operationId:op.id,day,contributionMinor:String(contribution)});sum+=contribution;}
 }
 return {rows:rows.sort((a,b)=>order(a.operationId,b.operationId)),terminals,totalMinor:String(sum)};
}
async function readScopedList(context:Context,grant:ApplicationScopedListGrant,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis,readExactLedgerCalendar}=context,{ownerId,generation,dataRevision,timezone,asOf}=basis,range=recognitionOperationListRange(grant.period);
 const live=()=>currentApplicationScopedList(grant,source,basis);
 if(!live()||!range||!readExactLedgerCalendar||typeof ownerId!=='string'||typeof generation!=='string'||typeof timezone!=='string'||typeof asOf!=='string')return null;
 return context.within(db=>withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
  if(!live()||dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return null;
  budget.tick(dataset.operations.length+dataset.state.accounts.length+dataset.state.categories.length+1);
  const filter=filterFor(grant,range,dataset);if(!filter)return null;
  const population=inspectScopedListPopulation(dataset,grant,filter,range,timezone,budget);if(!population)return null;
  const ids=population.rows.map(r=>r.operationId);if(!clean(ids))return null;
  const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:grant.metric,filter});
  const observed:Seen[]=[];
  const {answer}=await calculateAnalyzerQuery(db,ownerId,query,new Date(asOf),{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone,
   observeScopedLedgerOperationList:(result,rows)=>observed.push({result,rows})},dataset);
  const seen=observed[0],{analysis,result}=answer;
  if(!live()||observed.length!==1||!seen||!same(seen.result.operationIds,ids)||!same([...seen.rows].sort((a,b)=>order(a.operationId,b.operationId)),population.rows)||
   !analysis||!result||!same(answer.query,query)||!same(result.filter,filter)||result.comparisonFilter!==null||answer.generation!==generation||answer.revision!==dataRevision||
   analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.count!==ids.length||analysis.sum!==population.totalMinor||analysis.value!==analysis.sum||
   seen.result.metric!==grant.metric||seen.result.statistic!=='sum'||seen.result.from!==range.from||seen.result.through!==range.through||seen.result.sum!==analysis.sum||
   !same(result.totals,{[grant.metric]:population.totalMinor}))return null;
  const bank=filter.bankId;if(bank!==undefined&&!isRecognitionLedgerBank(bank))return null;
  const window={...range,...(bank?{bankId:bank}:{})};
  const certified=await readExactLedgerCalendar(db,window,dataset,bank?undefined:await readStatementCoverageWithLineage(db,ownerId,dataset,range));
  if(!live()||!certified||certified.assessment.status!=='reconciled'||certified.manifest.from!==range.from||certified.manifest.through!==range.through||certified.manifest.bankId!==bank||
   !certified.manifest.fileIds.length||!clean(certified.manifest.fileIds))return null;
  const causallyNeeded=ids.length?recognitionExpenseCategoryLineage(ids,population.terminals,graph.links,dataset.state.links,budget):[];
  if(!causallyNeeded||!clean(causallyNeeded))return null;
  const manifest=new Set(certified.manifest.fileIds),required=new Set(causallyNeeded);
  const active=new Set(dataset.state.links.filter(x=>x.active).map(x=>x.id)),links=dataset.links.filter(x=>active.has(x.id));
  const dependencies=connectedDependencies(ids,links).sort(),pending=new Set(dependencies),files=new Set(manifest);
  // Invalidation peers are not all causally necessary. Preserve their file
  // retirement links but do not require a separate window unless a changed
  // terminal depends on their source. A material outside-window dependency
  // cannot be certified by current-window coverage alone.
  if(!clean(dependencies)||links.length!==active.size||causallyNeeded.some(id=>!pending.has(id)))return null;
  for(const op of dataset.operations){
   budget.tick();if(!pending.delete(op.id))continue;
   const imports=op.imports??[];budget.tick(imports.length);
   if(required.delete(op.id)&&!imports.some(i=>manifest.has(i.fileId)))return null;
   for(const i of imports){files.add(i.fileId);if(files.size>1000)return null;}
  }
  const statementFiles=[...files].sort();
  if(required.size||pending.size||!clean(statementFiles)||!live())return null;
  const check=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
   WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id FOR SHARE OF f,b`,[ownerId,statementFiles,generation]);
  if(check.rowCount!==statementFiles.length||!live())return null;
  const rows=population.rows.map(({day,contributionMinor})=>({day,contributionMinor})).sort((a,b)=>a.day>b.day?-1:a.day<b.day?1:
   BigInt(a.contributionMinor)<BigInt(b.contributionMinor)?-1:BigInt(a.contributionMinor)>BigInt(b.contributionMinor)?1:0);
  return freezeRecognitionValue({display:{version:scopedOperationListVersion,metric:grant.metric,...range,scope:{kind:grant.scope.kind,label:grant.scope.label},rows,totalMinor:population.totalMinor},
   transactions:dependencies,statementFiles,proof:{claimsDigest:grant.claimsDigest,queryDigest:recognitionDigest(query),populationDigest:recognitionDigest(ids),
    terminalDigest:recognitionDigest(population.terminals),causalDigest:recognitionDigest(causallyNeeded),manifestDigest:certified.manifest.digest}});
 }));
}
/** Compile and execute one registered read/filter node, bound to an issued
 * source and the stock C10 presentation subtype. No executable Ref, proposal,
 * mutation, fallback or alternative interpretation can consume its receipt. */
export async function executeApplicationScopedList(context:Context,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis}=context,grant=bindApplicationScopedList(source,basis,budget);if(!grant)return null;
 const live=()=>currentApplicationScopedList(grant,source,basis),current=async()=>live(),no=async()=>false,n=grant.node;
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[n],bindings:[]},{current,verifyBinding:no,
  async verifyNode(node,d,f){return live()&&same(node,n)&&d.owner==='ledger'&&d.key===recognitionExecutionKey(n)&&f.requestId===source.frame.requestId&&f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest;}},budget);
 if(!envelope||!same(envelope.visibleRoots,[n.id])||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==1)return null;
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
 let claimed=false,witness:Awaited<ReturnType<typeof readScopedList>>=null,receipt:Awaited<ReturnType<RecognitionPlanPorts['invoke']>>|undefined;
 const executed=await executeRecognitionPlan(envelope,{current,claimExecution:async p=>{if(claimed||p!==envelope||!live())return false;claimed=true;return true;},
  verifyResultBinding:no,materialize:async()=>{throw new TypeError('SCOPED_LIST_HAS_NO_REF');},
  validateMaterialized:async(s,d,links,p)=>claimed&&p===envelope&&d===descriptor&&!links.length&&same(step,s),
  invoke:async(s,d,links,p,work)=>{
   if(!live()||!claimed||receipt||p!==envelope||d!==descriptor||d.key!==recognitionOperationListKey||links.length||!same(s,step))throw new TypeError('SCOPED_LIST_EXECUTION');
   witness=await readScopedList(context,grant,source,work);
   receipt=freezeRecognitionValue({stepId:n.id,executionKey:d.key,basisDigest:source.frame.basisDigest,status:witness?'ok':'unavailable',outputs:{[recognitionResultKey]:witness?{
    quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:witness.display as unknown as JsonObject,provenance:{owner:'ledger',flow:'operation_contributions',source:'workspace_ledger',scope:'known_workspace_accounts',unit:'RUB',locator:'ledger.operation_contributions/2',metric:grant.metric,period:grant.period,
     basisDigest:source.frame.basisDigest,planDigest:p.planDigest,registryHash:p.registryHash,stepId:n.id,queryDigest:witness.proof.queryDigest,inputDigest:recognitionDigest(step),accessRevision:basis.accessRevision!,dataRevision:basis.dataRevision!,populationDigest:witness.proof.populationDigest,scopeDigest:recognitionDigest(grant.scope),coverageManifestDigest:witness.proof.manifestDigest,dependencyDigest:recognitionDigest(witness.transactions),fileDigest:recognitionDigest(witness.statementFiles)}
   }:{quality:'unavailable',reason:'scoped_ledger_list_unavailable'}}});return receipt;
  },verifyResult:async(r,s,d,p)=>live()&&p===envelope&&d===descriptor&&same(s,step)&&same(r,receipt),
  verifyOutput:async(f,o,r,d,p)=>live()&&p===envelope&&d===descriptor&&same(r,receipt)&&o.key===recognitionResultKey&&f===r.outputs[recognitionResultKey]&&f.quality==='exact'&&!f.referenceEligible,
  verifyIndependentOutput:no,classifyError:async()=>'global'},budget);
 const result=witness as Awaited<ReturnType<typeof readScopedList>>,f=executed.outputs[0]?.outputs[0]?.fact;
 if(!live()||!result||executed.status!=='ok'||!same(executed.metrics,{invocations:1,materializations:0})||f?.quality!=='exact'||f.referenceEligible||!same(f.value,result.display))return null;
 return {...result,proof:{...result.proof,planDigest:envelope.planDigest}};
}
