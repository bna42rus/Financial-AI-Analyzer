import {isDeepStrictEqual as same} from 'node:util';
import {observeRecognitionGoalBudget,recognitionGoalBudgetCandidateProfile} from './analyzer-recognition-goal-budget-observation.ts';
import type {GoalBudgetCandidateSource} from './analyzer-recognition-goal-budget-candidate-source.ts';
import type {PoolClient} from 'pg';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import type {ObserveMetricContributors} from '../../../packages/analyzer/src/analysis.ts';
import {readCapability,type Query} from '../../../packages/analyzer/src/registry.ts';
import {operationDay} from '../../../packages/finance-core/src/model.ts';
import type {Graph} from '../../../packages/finance-core/src/model.ts';
import type {Part} from '../../../packages/finance-core/src/graph.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {recognitionApplicationArchiveDatabase} from './analyzer-recognition-deterministic-runtime.ts';
import {recognitionExpenseCategoryLineage} from './analyzer-recognition-expense-category-lineage.ts';
import {expenseEntityWindowFromPeriod,expenseEntityWindowKind} from './analyzer-recognition-exact-civil-window.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {applicationOwnedAccountWindowReader,readExactRecognitionCalendarWindow,recognitionLedgerWindowKey,type RecognitionLedgerWindow} from './analyzer-recognition-ledger-window.ts';
import {recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {recognitionStepDescriptor,type SealedRecognitionPlan} from './analyzer-recognition-plan.ts';
import {recognitionApplicationGoalBudgetView,recognitionApplicationCausalUnionView,recognitionUnifiedProtectedComparisonProfile,isRecognitionLedgerSumMetric,readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope,pgRevision,type RecognitionLedgerSumMetric} from './analyzer-recognition-read-contract.ts';
import {isOperatorStatementArchive,type OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {withOperationsDatasetGraph} from './operations.ts';

/** New profile. Ordinary mounted C10 uses the separate /11 view stamp. Existing published /1–/10 readers,
 * Ref issuers and proposal authorities must not infer this marker. A future
 * writer must independently opt in, sign the evidence, and revalidate it. */
export const recognitionCausalSourceUnionProfile='cashneuro-application-ledger-causal-union/1' as const;
const version='cashneuro-recognition-causal-source-union/1' as const;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,hash=/^[a-f0-9]{64}$/u;
const maxRoots=16,maxWindows=32,maxMembers=1000,maxParts=4000;
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
const sorted=(ids:readonly string[])=>ids.length<=maxMembers&&ids.every((id,i)=>uuid.test(id)&&(i===0||ids[i-1]!<id));
const unique=(ids:Iterable<string>)=>[...new Set(ids)].sort(order);
const sumKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const rootKeys=new Set(['analysis.metric','analysis.statistic','analysis.grouping','analysis.comparison']);
type Dataset=Parameters<Parameters<typeof withOperationsDatasetGraph>[2]>[0];
type Calendar=NonNullable<Awaited<ReturnType<typeof readExactRecognitionCalendarWindow>>>;
export type CausalRootRecipe=Readonly<{stepId:string;visible:boolean;metric:RecognitionLedgerSumMetric;range:RecognitionLedgerWindow;query:Query}>;
type Terminal=Readonly<{operationId:string;partId:string;componentId:string|null;allocationId:string|null;role:Part['role'];categoryId:string|null;subcategoryId:string|null;
 included:boolean;amountMinor:string;basis:readonly string[];contributionMinor:string|null}>;
export type CausalRootSelection=Readonly<{recipe:CausalRootRecipe;scopedIds:readonly string[];contributorIds:readonly string[];
 terminals:readonly Terminal[];sum:string;causalIds:readonly string[];retirementIds:readonly string[]}>;
/** The compiler has already validated exact binding paths. Walk kept steps
 * reachable from the actual visible outputs, not just visible facts in C10.
 * This certifies *ledger* producers only; nonledger source/Ref authority is
 * intentionally outside this contract. No unsupported ledger recipe is skipped. */
export function collectCausalRootRecipes(plan:SealedRecognitionPlan,budget:RecognitionWorkBudget):readonly CausalRootRecipe[]|null{
 try{
  const kept=new Set(plan.plan.steps.map(s=>String(s.id))),required=new Set(plan.plan.outputs.map(o=>String(o.ref)));
  if(!kept.size||kept.size!==plan.plan.steps.length||!required.size||plan.blocked.length)return null;
  for(const id of required){
   budget.tick();if(!kept.has(id))return null;
   for(const binding of plan.bindings){budget.tick();if(binding.consumer===id)required.add(binding.producer);}
  }
  if(required.size!==kept.size)return null;
  const recipes:CausalRootRecipe[]=[];
  for(const step of plan.plan.steps){
   budget.tick();const d=recognitionStepDescriptor(plan,step); // nominal, rejects a structured copy
   if(d.owner!=='ledger')continue;
   const node=plan.nodes.find(n=>n.id===step.id),parameters=node?.parameters,rows=node&&readRecognitionLedgerRows(node.conditions?.rows);
   if(!node||node.proof!=='true'||node.internal||node.variant||!parameters||Object.keys(parameters).some(k=>!rootKeys.has(k))||
    node.conditions&&Object.keys(node.conditions).length!==1||!rows||d.key!==sumKey||!isRecognitionLedgerSumMetric(parameters['analysis.metric'])||
    Object.hasOwn(parameters,'analysis.statistic')&&parameters['analysis.statistic']!=='sum'||
    Object.hasOwn(parameters,'analysis.grouping')&&parameters['analysis.grouping']!=='none'||
    Object.hasOwn(parameters,'analysis.comparison')&&parameters['analysis.comparison']!=='none'||
    !same(node.requestedOutputs,['report.total'])||plan.bindings.some(b=>b.consumer===node.id))return null;
   const {start,end}=rows.period;if(typeof start!=='string'||typeof end!=='string')return null;
   const civil=expenseEntityWindowFromPeriod({start,end});if(!civil)return null;
   const metric=parameters['analysis.metric'],range={...civil,...(rows.bank?{bankId:rows.bank}:{})};
   const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric,filter:range});
   recipes.push({stepId:node.id,visible:node.visible,metric,range,query});
   if(recipes.length>maxRoots)return null;
  }
  return recipes.length?freezeRecognitionValue(recipes):null;
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
/** Independent physical/terminal scan of the native scope. Include every
 * in-scope operation and *all* its terminals in source causality, even when
 * the chosen metric contributes zero. E.g. an own-transfer allocation could
 * neutralize the only expense in a complete month; selectedIds=[] alone is
 * not proof of zero. An ordinary refund into an unchanged earlier purchase
 * remains invalidation-only when calculation uses the unchanged purchase. */
export function inspectCausalRootSelection(dataset:Dataset,graph:Graph,recipe:CausalRootRecipe,timezone:string,budget:RecognitionWorkBudget):CausalRootSelection|null{
 try{
  const accounts=new Map(dataset.state.accounts.filter(a=>!a.mergedIntoId).map(a=>[a.id,a])),all=new Set<string>(),scoped:string[]=[],contributors:string[]=[],terminals:Terminal[]=[];
  budget.tick(dataset.operations.length+graph.links.length+dataset.links.length+accounts.size+1);
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',era:'short',year:'numeric',month:'2-digit',day:'2-digit'});
  const lo=Date.parse(recipe.range.from)-86400000,hi=Date.parse(recipe.range.through)+2*86400000;
  let sum=0n;
  for(const op of dataset.operations){
   budget.tick();const account=accounts.get(op.accountId);
   if(!uuid.test(op.id)||all.has(op.id)||!account)return null;all.add(op.id);
   if(recipe.range.bankId&&account.bankId!==recipe.range.bankId)continue;
   const day=operationDay(op.date);
   if(op.date.precision==='instant'){
    const at=new Date(op.date.instant);
    if(at.getTime()>=lo&&at.getTime()<hi){
     const parts=formatter.formatToParts(at),get=(p:Intl.DateTimeFormatPartTypes)=>parts.find(x=>x.type===p)?.value;
     if(op.date.sourceOffsetMinutes==null||get('era')!=='AD'||get('year')?.padStart(4,'0')+'-'+get('month')+'-'+get('day')!==day)return null;
    }
   }
   if(day<recipe.range.from||day>recipe.range.through)continue;
   if(!op.parts.length||scoped.length>=maxMembers)return null;scoped.push(op.id);
   const seen=new Set<string>();let matches=false;
   for(const part of op.parts){
    budget.tick();if(seen.has(part.id)||terminals.length>=maxParts)return null;seen.add(part.id);
    const contribution=part.included&&metricMatches(recipe.metric,part,op)?metricAmount(recipe.metric,part,op):null;
    if(contribution!==null){sum+=contribution;matches=true;}
    terminals.push({operationId:op.id,partId:part.id,componentId:part.componentId,allocationId:part.allocationId,role:part.role,
     categoryId:part.categoryId,subcategoryId:part.subcategoryId,included:part.included,amountMinor:part.amountMinor,basis:[...part.basis],contributionMinor:contribution===null?null:String(contribution)});
   }
   if(matches)contributors.push(op.id);
  }
  scoped.sort(order);contributors.sort(order);terminals.sort((a,b)=>order(a.operationId,b.operationId)||order(a.partId,b.partId));
  // All raw links (including candidates) are retirement edges, whereas only
  // active, actual generating/consuming links can enter financial causality.
  const causalIds=scoped.length?recognitionExpenseCategoryLineage(scoped,terminals,graph.links,dataset.state.links,budget):[];
  const retirementIds=unique(connectedDependencies(scoped,dataset.links));
  if(!causalIds||!sorted(scoped)||!sorted(contributors)||!sorted(causalIds)||!sorted(retirementIds)||
   causalIds.some(id=>!all.has(id)||!retirementIds.includes(id))||retirementIds.some(id=>!all.has(id)))return null;
  return freezeRecognitionValue({recipe,scopedIds:scoped,contributorIds:contributors,terminals,sum:String(sum),causalIds,retirementIds});
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError||e instanceof RangeError)return null;throw e;}
}
/** Plan manifest assignments as data only. Callers must obtain actual live
 * certificates from the archive, never assert that this diagnostic is a grant. */
export type CausalSourceLocation=Readonly<{id:string;accountId:string;day:string;fileIds:readonly string[]}>;
export type CausalManifestPin=Readonly<{key:string;range:RecognitionLedgerWindow;accountId?:string;digest:string;fileIds:readonly string[]}>;
type RootSources=Readonly<{stepId:string;primaryKey:string;scopedIds:readonly string[];causalIds:readonly string[];retirementIds:readonly string[]}>;
type AccountDay=Readonly<{key:string;accountId:string;day:string}>;
const directKey=(range:RecognitionLedgerWindow)=>'scope:'+recognitionLedgerWindowKey(range);
const accountDayKey=(accountId:string,day:string)=>'account:'+accountId+'/'+day;
function manifestShape(p:CausalManifestPin){
 return hash.test(p.digest)&&p.fileIds.length>0&&sorted(p.fileIds)&&!!expenseEntityWindowKind(p.range.from,p.range.through)&&
  (p.accountId!==undefined?uuid.test(p.accountId)&&p.range.from===p.range.through&&p.range.bankId===undefined&&p.key===accountDayKey(p.accountId,p.range.from):p.key===directKey(p.range));
}
export function planCausalManifestAssignments(roots:readonly RootSources[],locations:readonly CausalSourceLocation[],primary:readonly CausalManifestPin[],extra:readonly CausalManifestPin[],budget:RecognitionWorkBudget){
 if(!roots.length||roots.length>maxRoots||primary.length+extra.length>maxWindows||locations.length>10_000)return null;
 try {
  const byId=new Map<string,CausalSourceLocation>(),manifests=new Map<string,CausalManifestPin>(),manifestFiles=new Map<string,Set<string>>(),byFile=new Map<string,Set<string>>(),requiredDays=new Map<string,AccountDay>();
  for(const l of locations){budget.tick(1+l.fileIds.length);if(!uuid.test(l.id)||!uuid.test(l.accountId)||!expenseEntityWindowKind(l.day,l.day)||!sorted(l.fileIds)||byId.has(l.id))return null;byId.set(l.id,l);}
  for(const p of [...primary,...extra]){
   budget.tick(p.fileIds.length+1);if(!manifestShape(p)||manifests.has(p.key))return null;manifests.set(p.key,p);manifestFiles.set(p.key,new Set(p.fileIds));
   for(const f of p.fileIds){const keys=byFile.get(f)??new Set<string>();keys.add(p.key);byFile.set(f,keys);}
  }
  const covers=(l:CausalSourceLocation|undefined,p:CausalManifestPin)=>{
   if(!l||p.accountId!==undefined&&(p.accountId!==l.accountId||l.day!==p.range.from))return false;
   const present=manifestFiles.get(p.key);return !!present&&l.fileIds.some(f=>{budget.tick();return present.has(f);});
  };
  const primaryKeys=new Set(primary.map(p=>p.key)),extraKeys=new Set(extra.map(p=>p.key));
  if(primary.some(p=>p.accountId!==undefined)||extra.some(p=>p.accountId===undefined))return null;
  const allocated:Readonly<{stepId:string;sources:readonly {id:string;manifestKey:string}[]}>[]=[];
  const usedExtra=new Set<string>(),usedPrimary=new Set<string>(),rootIds=new Set<string>(),retirementFiles=new Set<string>();
  for(const p of primary)for(const f of p.fileIds)retirementFiles.add(f);
  for(const root of roots){
   budget.tick(root.scopedIds.length+root.causalIds.length+root.retirementIds.length+1);
   const own=manifests.get(root.primaryKey),causalSet=new Set(root.causalIds),retirementSet=new Set(root.retirementIds);
   if(!own||!primaryKeys.has(root.primaryKey)||rootIds.has(root.stepId)||!sorted(root.scopedIds)||!sorted(root.causalIds)||!sorted(root.retirementIds)||
    root.scopedIds.some(id=>!causalSet.has(id)||!covers(byId.get(id)!,own))||root.causalIds.some(id=>!retirementSet.has(id)))return null;
   usedPrimary.add(own.key);rootIds.add(root.stepId);
   const sources:{id:string;manifestKey:string}[]=[];
   for(const id of root.causalIds){
    budget.tick();const location=byId.get(id);if(!location)return null;
    // The full independent statement is verified, not just its requested
    // intersection. A primary manifest already certifying the causal row
    // can serve multiple roots, even if the row is outside that root's range.
    const eligible=new Set<string>();
    for(const f of location.fileIds){budget.tick();for(const key of byFile.get(f)??[]){budget.tick();if(primaryKeys.has(key))eligible.add(key);}}
    const all=[...eligible].sort(order).filter(k=>covers(location,manifests.get(k)!));
    const found=covers(location,own)?own.key:all[0];
    if(found){sources.push({id,manifestKey:found});continue;}
    const key=accountDayKey(location.accountId,location.day),p=manifests.get(key);
    requiredDays.set(key,{key,accountId:location.accountId,day:location.day});
    if(p){if(!extraKeys.has(key)||!covers(location,p))return null;usedExtra.add(key);sources.push({id,manifestKey:key});}
   }
   for(const id of root.retirementIds){const location=byId.get(id);if(!location)return null;budget.tick(location.fileIds.length);for(const f of location.fileIds)retirementFiles.add(f);}
   allocated.push({stepId:root.stepId,sources});
  }
  if(usedPrimary.size!==primary.length||usedExtra.size!==extra.length||primary.length+requiredDays.size>maxWindows)return null;
  for(const p of extra)for(const f of p.fileIds)retirementFiles.add(f);
  const statementFiles=unique(retirementFiles);if(!sorted(statementFiles)||!statementFiles.length)return null;
  const missing=[...requiredDays.values()].filter(p=>!usedExtra.has(p.key)).sort((a,b)=>order(a.key,b.key));
  return freezeRecognitionValue({missing,allocated,statementFiles});
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}

type RootPin=Readonly<{stepId:string;visible:boolean;metric:RecognitionLedgerSumMetric;queryDigest:string;sum:string;count:number;
 scopeDigest:string;primaryManifestDigest:string;scopedPopulationDigest:string;contributorDigest:string;terminalDigest:string;
 causalDigest:string;retirementDigest:string;sourceAssignmentDigest:string}>;
export type CausalSourceUnionEvidence=Readonly<{version:typeof version;requestId:string;sourceDigest:string;basisDigest:string;planDigest:string;registryHash:string;
 roots:readonly RootPin[];windows:readonly Readonly<{scopeDigest:string;manifestDigest:string;fileDigest:string}>[];
 transactionDependencyDigest:string;statementDependencyDigest:string}>;
export type VerifiedCausalSourceUnion=Readonly<{evidence:CausalSourceUnionEvidence;transactions:readonly string[];statementFiles:readonly string[]}>;
const goalObservations=new WeakMap<VerifiedCausalSourceUnion,{candidate:GoalBudgetCandidateSource;observation:NonNullable<ReturnType<typeof observeRecognitionGoalBudget>>}>();
const issued=new WeakMap<VerifiedCausalSourceUnion,{source:RecognitionExtractionSource;plan:SealedRecognitionPlan;db:PoolClient;transaction:string;archive:OperatorStatementArchive;binding:unknown;database:string}>();
function matchingBasis(source:RecognitionExtractionSource,plan:SealedRecognitionPlan,basis:JsonObject){
 return isIssuedRecognitionExtractionSource(source)&&(basis.causalSourceUnionProfile===recognitionCausalSourceUnionProfile&&!Object.hasOwn(basis,'protectedLedgerView')||
  (basis.protectedLedgerView===recognitionApplicationCausalUnionView||basis.protectedLedgerView===recognitionApplicationGoalBudgetView&&
   basis.goalBudgetCandidateProfile===recognitionGoalBudgetCandidateProfile&&basis.causalSourceUnionProfile===recognitionCausalSourceUnionProfile)&&basis.protectedComparisonProfile===recognitionUnifiedProtectedComparisonProfile)&&
  source.frame.basisDigest===recognitionDigest(basis)&&plan.basisDigest===source.frame.basisDigest&&plan.sourceDigest===source.frame.sourceDigest&&plan.requestId===source.frame.requestId&&
  plan.registryHash===recognitionWire.registryHash&&basis.registryHash===recognitionWire.registryHash&&basis.registryVersion===recognitionWire.registry.version&&
  basis.certificate===recognitionDigest(null)&&basis.globalScope==='unfiltered'&&recognitionHasUnfilteredLedgerScope(basis)&&
  [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch,basis.timezone,basis.asOf].every(v=>typeof v==='string'&&v.length>0)&&
  [basis.accessRevision,basis.dataRevision,basis.erasureRevision].every(pgRevision);
}
function pinCalendar(exact:Calendar|null,range:RecognitionLedgerWindow,accountId?:string):CausalManifestPin|null{
 if(!exact||exact.assessment.status!=='reconciled'||exact.manifest.from!==range.from||exact.manifest.through!==range.through||
  exact.manifest.bankId!==range.bankId||accountId!==undefined&&(exact.assessment.knownAccounts!==1||exact.assessment.reconciledAccounts!==1))return null;
 const pin={key:accountId===undefined?directKey(range):accountDayKey(accountId,range.from),range,...(accountId?{accountId}:{}),digest:exact.manifest.digest,fileIds:exact.manifest.fileIds};
 return manifestShape(pin)?pin:null;
}
/** Local operator archive only. This is a distinct evidence issuer,
 * not a public route. The caller still owns C04/lease, live final session,
 * global filter guard and atomic C10 publication; no receipt or Ref grants
 * access by calling this function. Independent source checks occur inside
 * the *same* authenticated DB transaction as all native calculations. */
export async function verifyCausalSourceUnion(db:PoolClient,basis:JsonObject,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,
 archive:OperatorStatementArchive,binding:unknown,budget:RecognitionWorkBudget,goalCandidate?:GoalBudgetCandidateSource):Promise<VerifiedCausalSourceUnion|null>{
 const goal=Object.hasOwn(basis,'goalBudgetCandidateProfile');
 // A new profile with an issued parent, not an upgrade to /11 or a caller-
 // supplied twelve-root ledger plan. Never attach these observations to old receipts.
 if(goal!==!!goalCandidate)return null;
 const goalApi=goalCandidate?await import('./analyzer-recognition-goal-budget-candidate-source.ts'):undefined;
 const goalCurrent=()=>!goalCandidate||!!goalApi&&basis.goalBudgetCandidateProfile===recognitionGoalBudgetCandidateProfile&&
  goalCandidate.source===source&&goalApi.recognitionGoalBudgetCandidateSourceCurrent(goalCandidate,basis)&&
  same(plan.nodes,goalCandidate.nodes)&&!plan.bindings.length&&!plan.blocked.length&&!plan.pruned.length;
 if(!goalCurrent())return null;
 const database=recognitionApplicationArchiveDatabase(binding,archive),live=()=>matchingBasis(source,plan,basis)&&isOperatorStatementArchive(archive)&&
  !!database&&recognitionApplicationArchiveDatabase(binding,archive)===database;
 if(!live())return null;
 try{
  const recipes=collectCausalRootRecipes(plan,budget);if(!recipes)return null;
  const {ownerId,generation,dataRevision,accessRevision,erasureRevision,chatId,chatEpoch,timezone,asOf}=basis;
  if(typeof ownerId!=='string'||typeof generation!=='string'||typeof dataRevision!=='string'||typeof timezone!=='string'||typeof asOf!=='string'||!Number.isFinite(Date.parse(asOf)))return null;
  // Match current workspace, active chat, access epoch and exact local
  // archive binding. The preexisting final session/global guard remains
  // mandatory for publication and is deliberately not replaced here.
  const guard=async()=>(await db.query<{tx:string}>(`SELECT pg_current_xact_id()::text AS tx FROM finance.workspace w
   JOIN finance.analyzer_chat c ON c.user_id=w.user_id JOIN identity.security_state s ON s.user_id=w.user_id
   JOIN finance.assistant_profile p ON p.user_id=w.user_id
   WHERE w.user_id=$1 AND w.generation=$2 AND w.revision::text=$3 AND s.epoch::text=$4 AND c.id=$5 AND c.epoch=$6 AND c.erasure_revision::text=$7
    AND p.timezone=$8 AND current_database()=$9 AND current_user='finance_api' AND session_user='finance_api'
    AND current_setting('app.user_id',true)=$1 AND ${recognitionLocalConnectionSql} FOR SHARE OF w,c,s,p`,
   [ownerId,generation,dataRevision,accessRevision,chatId,chatEpoch,erasureRevision,timezone,database])).rows[0]?.tx;
  const transaction=await guard();if(!transaction||!live())return null;
  const windowBasis={ownerId,generation,timezone,asOf};
  return await withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
   if(!live()||dataset.state.generation!==generation||dataset.state.revision!==dataRevision||dataset.operations.length>10_000)return null;
   const selections:CausalRootSelection[]=[],primary=new Map<string,CausalManifestPin>(),extra:CausalManifestPin[]=[];
   const sharedQueries=new Map<string,CausalRootSelection>();
   for(const recipe of recipes){
    budget.tick();const queryDigest=recognitionDigest(recipe.query),previous=sharedQueries.get(queryDigest);
    // Same native typed query on a repeated hidden/visible root is one read;
    // retain distinct root step IDs in the signed union.
    let selected=previous?freezeRecognitionValue({...previous,recipe}):inspectCausalRootSelection(dataset,graph,recipe,timezone,budget);
    if(!selected)return null;
    if(!previous){
     const observed:Parameters<ObserveMetricContributors>[0][]=[];let bank:string|undefined;
     const {answer,dependencyIds}=await calculateAnalyzerQuery(db,ownerId,recipe.query,new Date(asOf),{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone,
      ...(recipe.range.bankId?{observeBankContributors:({bankId,...v})=>{bank=bankId;observed.push(v);}}:{observeMetricContributors:v=>observed.push(v)})},dataset);
     const seen=observed[0],{analysis,result}=answer;
     if(!live()||observed.length!==1||!seen||bank!==recipe.range.bankId||!analysis||!result||!same(answer.query,recipe.query)||!same(result.filter,recipe.range)||
      result.comparisonFilter!==null||answer.generation!==generation||answer.revision!==dataRevision||analysis.statistic!=='sum'||analysis.unit!=='money'||
      analysis.value!==analysis.sum||analysis.sum!==selected.sum||analysis.count!==selected.contributorIds.length||!same(result.totals,{[recipe.metric]:selected.sum})||
      seen.metric!==recipe.metric||seen.statistic!=='sum'||seen.from!==recipe.range.from||seen.through!==recipe.range.through||seen.sum!==selected.sum||
      !same(seen.operationIds,selected.contributorIds)||!same(unique(dependencyIds),selected.retirementIds))return null;
     sharedQueries.set(queryDigest,selected);
    }
    selections.push(selected);
    const key=directKey(recipe.range);
    if(!primary.has(key)){
     const certified=await readExactRecognitionCalendarWindow(db,windowBasis,recipe.range,archive,dataset);
     const pin=pinCalendar(certified,recipe.range);
     if(!pin||!live()||primary.size>=maxWindows)return null;primary.set(key,pin);
    }
   }
   const locations:CausalSourceLocation[]=[];
   // Only the union of relevant IDs enters private source membership. No
   // unrelated transaction or merchant is copied to the union evidence.
   const transactions=unique(selections.flatMap(s=>s.retirementIds)),needed=new Set(transactions);
   if(!sorted(transactions))return null;
   for(const op of dataset.operations){
    budget.tick();if(!needed.delete(op.id))continue;
    const imports=op.imports??[];budget.tick(imports.length+1);
    locations.push({id:op.id,accountId:op.accountId,day:operationDay(op.date),fileIds:unique(imports.map(r=>r.fileId))});
   }
   if(needed.size||!goalCurrent())return null;
   const rootSources=selections.map(s=>({stepId:s.recipe.stepId,primaryKey:directKey(s.recipe.range),scopedIds:s.scopedIds,causalIds:s.causalIds,retirementIds:s.retirementIds}));
   const primaryPins=[...primary.values()].sort((a,b)=>order(a.key,b.key));
   const work=planCausalManifestAssignments(rootSources,locations,primaryPins,extra,budget);if(!work||!live())return null;
   // This narrowly scoped account reader is already archive- and
   // transaction-bound. No wider bank source, another owner's account or
   // mere statement declaration substitutes an individually missing day.
   const readAccount=applicationOwnedAccountWindowReader(db,windowBasis,dataRevision,archive,binding);
   for(const req of work.missing){
    budget.tick();const range={from:req.day,through:req.day},exact=await readAccount(db,range,req.accountId),pin=pinCalendar(exact,range,req.accountId);
    if(!pin||!live())return null;extra.push(pin);
   }
   const assigned=planCausalManifestAssignments(rootSources,locations,primaryPins,extra,budget);
   if(!assigned||assigned.missing.length||!live()||await guard()!==transaction)return null;
   const statementFiles=assigned.statementFiles;
   const active=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
    WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial')
    ORDER BY f.id FOR SHARE OF f,b`,[ownerId,statementFiles,generation]);
   if(active.rowCount!==statementFiles.length||!live()||await guard()!==transaction)return null;
   const roots:RootPin[]=selections.map(s=>({stepId:s.recipe.stepId,visible:s.recipe.visible,metric:s.recipe.metric,queryDigest:recognitionDigest(s.recipe.query),
    sum:s.sum,count:s.contributorIds.length,scopeDigest:recognitionDigest(s.recipe.range),primaryManifestDigest:primary.get(directKey(s.recipe.range))!.digest,
    scopedPopulationDigest:recognitionDigest(s.scopedIds),contributorDigest:recognitionDigest(s.contributorIds),terminalDigest:recognitionDigest(s.terminals),
    causalDigest:recognitionDigest(s.causalIds),retirementDigest:recognitionDigest(s.retirementIds),
    sourceAssignmentDigest:recognitionDigest(assigned.allocated.find(a=>a.stepId===s.recipe.stepId)!.sources)}));
   const windows=[...primaryPins,...extra].sort((a,b)=>order(a.key,b.key)).map(p=>({scopeDigest:recognitionDigest({key:p.key,range:p.range,...(p.accountId?{accountId:p.accountId}:{})}),manifestDigest:p.digest,fileDigest:recognitionDigest(p.fileIds)}));
   const evidence:CausalSourceUnionEvidence={version,requestId:plan.requestId,sourceDigest:plan.sourceDigest,basisDigest:plan.basisDigest,planDigest:plan.planDigest,
    registryHash:plan.registryHash,roots,windows,transactionDependencyDigest:recognitionDigest(transactions),statementDependencyDigest:recognitionDigest(statementFiles)};
   const result=freezeRecognitionValue({evidence,transactions,statementFiles});
   if(goalCandidate){
    if(!goalCurrent()||primary.size!==3)return null;
    const observation=observeRecognitionGoalBudget(selections,dataset.operations,goalCandidate.periods,budget);
    if(!observation)return null;goalObservations.set(result,{candidate:goalCandidate,observation});
   }
   issued.set(result,{source,plan,db,transaction,archive,binding,database:database!});return result;
  });
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError||e instanceof RangeError)return null;throw e;}
}
/** Receipt comparison alone is not authority. Require a newly issued union
 * from a still-current original source/nominal Plan; old JSON is only the
 * equality target behind the caller's independent signed C10 opening. */
export async function isCurrentCausalSourceUnion(db:PoolClient,result:VerifiedCausalSourceUnion,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,basis:JsonObject){
 const owned=issued.get(result);
 if(!owned||owned.source!==source||owned.plan!==plan||owned.db!==db||!matchingBasis(source,plan,basis)||
  recognitionApplicationArchiveDatabase(owned.binding,owned.archive)!==owned.database)return false;
 // Same locked transaction as issuance, not a reused pool client after
 // COMMIT, another transaction, stale archive handle or copied receipt.
 const row=(await db.query<{tx:string|null}>(`SELECT pg_current_xact_id_if_assigned()::text AS tx
  WHERE current_database()=$1 AND current_user='finance_api' AND session_user='finance_api'
   AND current_setting('app.user_id',true)=$2 AND ${recognitionLocalConnectionSql}`,[owned.database,basis.ownerId])).rows[0];
 return row?.tx===owned.transaction&&matchingBasis(source,plan,basis)&&recognitionApplicationArchiveDatabase(owned.binding,owned.archive)===owned.database;
}
/** Only the freshly issued matching goal profile on its authenticated
 * transaction may retrieve the aggregate. Serialized copies are inert. */
/** Lifetime predicate only; no disclosure or finance read. Used after the
 * sources of a just-reconstructed predecessor have been retired. Exact DB
 * transaction and active archive are independently rechecked by the caller. */
export function goalBudgetUnionMatchesTransaction(db:PoolClient,tx:unknown,result:VerifiedCausalSourceUnion){
 const v=issued.get(result);
 return !!v&&goalObservations.has(result)&&v.db===db&&v.transaction===tx&&recognitionApplicationArchiveDatabase(v.binding,v.archive)===v.database;
}
export async function currentCausalGoalBudgetObservation(db:PoolClient,result:VerifiedCausalSourceUnion,candidate:GoalBudgetCandidateSource,plan:SealedRecognitionPlan,basis:JsonObject){
 const record=goalObservations.get(result);if(!record||record.candidate!==candidate||
  !(await import('./analyzer-recognition-goal-budget-candidate-source.ts')).recognitionGoalBudgetCandidateSourceCurrent(candidate,basis)||
  !await isCurrentCausalSourceUnion(db,result,candidate.source,plan,basis))return null;
 return record.observation;
}
export async function recheckedCausalSourceUnionMatches(db:PoolClient,result:VerifiedCausalSourceUnion,expected:unknown,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,basis:JsonObject){
 return await isCurrentCausalSourceUnion(db,result,source,plan,basis)&&same(result.evidence,expected);
}
const rootPins=(root:RootPin)=>freezeRecognitionValue({causalSourceUnionProfile:recognitionCausalSourceUnionProfile,causalSourceRootDigest:recognitionDigest(root),
 causalSourceContributorDigest:root.contributorDigest,causalSourceDigest:root.causalDigest,coverageManifestDigest:root.primaryManifestDigest});
/** A future C09 adapter can attach these root-specific pins only from this
 * nominal in-process union. The pins are not a financial result or a grant
 * to materialize a Ref; normal registered result verification still applies.
 * Their distinct marker prevents old-shaped receipts from being upgraded. */
export async function causalSourceRootPins(db:PoolClient,result:VerifiedCausalSourceUnion,stepId:string,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,basis:JsonObject){
 if(!await isCurrentCausalSourceUnion(db,result,source,plan,basis))return null;
 const root=result.evidence.roots.find(r=>r.stepId===stepId);return root?rootPins(root):null;
}
const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
/** Verify every visible and hidden ledger producer receipt against the same
 * current union. A list of only visible outputs, an old unmarked receipt,
 * one matching sum with the wrong population, or a duplicate root is not
 * complete evidence. No returned value may be used as a Ref authorization. */
export async function causalSourceUnionMatchesNativeProducers(db:PoolClient,result:VerifiedCausalSourceUnion,facts:readonly unknown[],source:RecognitionExtractionSource,plan:SealedRecognitionPlan,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!await isCurrentCausalSourceUnion(db,result,source,plan,basis)||facts.length!==result.evidence.roots.length)return false;
 try{
  const roots=new Map(result.evidence.roots.map(r=>[r.stepId,r]));
  for(const fact of facts){
   budget.tick();if(!object(fact)||typeof fact.producer!=='string'||!object(fact.provenance))return false;
   const root=roots.get(fact.producer),p=fact.provenance;if(!root)return false;roots.delete(fact.producer);
   const pins=rootPins(root),a=p.totalAnalysis;
   const period=object(p.period)&&typeof p.period.start==='string'&&typeof p.period.end==='string'?expenseEntityWindowFromPeriod({start:p.period.start,end:p.period.end}):null;
   if(!pins||!period||fact.output!=='report.total'||fact.quality!=='exact'||fact.type!=='money'||fact.role!=='money'||fact.value!==root.sum||
    fact.basisDigest!==result.evidence.basisDigest||p.owner!=='ledger'||p.source!=='workspace_ledger'||p.scope!=='known_workspace_accounts'||p.unit!=='RUB'||
    p.basisDigest!==result.evidence.basisDigest||p.planDigest!==result.evidence.planDigest||p.registryHash!==result.evidence.registryHash||p.stepId!==root.stepId||
    p.metric!==root.metric||p.queryDigest!==root.queryDigest||p.dependencyDigest!==root.retirementDigest||
    recognitionDigest({...period,...(p.bankId!==undefined?{bankId:p.bankId}: {})})!==root.scopeDigest||
    !object(a)||a.statistic!=='sum'||a.unit!=='money'||a.sum!==root.sum||a.count!==root.count||
    Object.entries(pins).some(([k,v])=>p[k]!==v))return false;
  }
  return roots.size===0&&await isCurrentCausalSourceUnion(db,result,source,plan,basis);
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return false;throw e;}
}
