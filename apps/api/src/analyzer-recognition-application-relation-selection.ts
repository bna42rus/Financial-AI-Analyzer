import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {ledgerOperationListCap} from '../../../packages/analyzer/src/analysis.ts';
import {queryOperations} from '../../../packages/finance-core/src/operations.ts';
import {effective,operationDay,type Graph} from '../../../packages/finance-core/src/model.ts';
import {reviewRuleConditions} from '../../../packages/finance-core/src/rules.ts';
import {recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan,type RecognitionPlanPorts} from './analyzer-recognition-execute.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionOperationListRange} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {recognitionOperationListKey} from './analyzer-recognition-ledger-operation-list.ts';
import {bindApplicationRelationSelection,currentApplicationRelationSelection,type RelationSelectionGrant,type RelationSelectionKind} from './analyzer-recognition-relation-selection-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {withOperationsDatasetGraph} from './operations.ts';
import type {NextRecognitionPublicationContext} from './analyzer-next-store.ts';
const version='cashneuro-recognition-relation-selection/1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,amount=/^-?[1-9][0-9]{0,22}$/u;
const clean=(ids:readonly string[])=>ids.length>0&&ids.length<=1000&&ids.every((id,i)=>uuid.test(id)&&(i===0||ids[i-1]!<id));
const order=(a:string,b:string)=>a<b?-1:a>b?1:0;
type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readExactLedgerCalendar'>;
type Dataset=Parameters<Parameters<typeof withOperationsDatasetGraph>[2]>[0];
export type ApplicationRelationSelection=Readonly<{kind:RelationSelectionKind;selected:readonly string[];dependencies:readonly string[];
 statementFiles:readonly string[];populationDigest:string}>;
/** Independent raw physical operand scan. Never filter by net contribution,
 * merchant strings, recent head,/display ordering, or a proposed link amount. */
export function inspectRelationSelection(dataset:Dataset,graph:Graph,grant:RelationSelectionGrant,range:{from:string;through:string},timezone:string,budget:RecognitionWorkBudget){
 const active=new Set(dataset.state.accounts.filter(a=>!a.mergedIntoId).map(a=>a.id)),all=new Map(dataset.operations.map(o=>[o.id,o])),ids=new Set<string>();
 const rows:{id:string;day:string;accountId:string;kind:string;amountMinor:string}[]=[],conditions:NonNullable<ReturnType<typeof reviewRuleConditions>>[]=[];
 const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',era:'short',year:'numeric',month:'2-digit',day:'2-digit'});
 const a=Date.parse(range.from)-86400000,z=Date.parse(range.through)+2*86400000;
 if(all.size!==dataset.operations.length)return null;
 for(const op of graph.operations){
  budget.tick();if(!uuid.test(op.id)||ids.has(op.id))return null;ids.add(op.id);
  const fact=effective(op),day=operationDay(fact.operationDate),kind=op.semantics.kind.value,d=all.get(op.id);
  if(!d||day!==operationDay(d.date)||fact.accountId!==d.accountId||fact.amountMinor!==d.amountMinor||kind!==d.classification.kind.value||!active.has(fact.accountId))return null;
  if(fact.operationDate.precision==='instant'){
   const at=new Date(fact.operationDate.instant);
   if(at.getTime()>=a&&at.getTime()<z){
    const parts=formatter.formatToParts(at),get=(p:Intl.DateTimeFormatPartTypes)=>parts.find(x=>x.type===p)?.value;
    if(fact.operationDate.sourceOffsetMinutes==null||get('era')!=='AD'||get('year')?.padStart(4,'0')+'-'+get('month')+'-'+get('day')!==day)return null;
   }
  }
  if(day<range.from||day>range.through||!grant.kinds.some(k=>k===kind))continue;
  if(rows.length>=ledgerOperationListCap||!amount.test(fact.amountMinor)||fact.currency!=='RUB'||op.decomposition||op.reviewReasons.includes('possible_duplicate'))return null;
  const n=BigInt(fact.amountMinor);
  if(grant.kind==='purchase_refund'){
   if(kind==='purchase'&&(n>=0n||op.semantics.role.value!=='expense')||kind==='refund'&&n<=0n)return null;
  }else{
   const identity=reviewRuleConditions(op);
   if((kind!=='transfer_in'&&kind!=='transfer_out')||!op.bankCounterpartyId||!uuid.test(op.bankCounterpartyId)||!identity?.bankCounterpartyId||identity.kind!==kind||
    identity.accountId!==fact.accountId||identity.direction!==(n<0n?'out':'in')||identity.bankCounterpartyId!==op.bankCounterpartyId||kind==='transfer_in'!==(n>0n))return null;
   conditions.push(identity);
  }
  rows.push({id:op.id,day,kind,accountId:fact.accountId,amountMinor:fact.amountMinor});
 }
 if(ids.size!==all.size||!rows.length)return null;
 if(grant.kind==='purchase_refund'&&(rows.length!==2||rows.filter(r=>r.kind==='purchase').length!==1||rows.filter(r=>r.kind==='refund').length!==1))return null;
 if(grant.kind==='bank_transfer'&&(conditions.length!==rows.length||conditions.some(x=>!same(x,conditions[0]))))return null;
 const selected=rows.map(r=>r.id).sort(),set=new Set(selected);
 // The first nominal relation authority is a complete *unlinked* selection.
 // Already linked or decomposed rows require another explicit operand proof;
 // never expand the selected population to a neighbouring operation.
 if(graph.links.some(l=>l.status==='confirmed'&&(set.has(l.sourceId)||set.has(l.targetId))))return null;
 return {rows:rows.sort((a,b)=>order(a.id,b.id)),selected,conditions:conditions[0]??null};
}
async function readRelation(context:Context,source:RecognitionExtractionSource,grant:RelationSelectionGrant,budget:RecognitionWorkBudget){
 const {basis,readExactLedgerCalendar}=context,{ownerId,generation,dataRevision,timezone}=basis,range=recognitionOperationListRange(grant.period),live=()=>currentApplicationRelationSelection(grant,source,basis);
 if(!live()||!range||!readExactLedgerCalendar||typeof ownerId!=='string'||typeof generation!=='string'||typeof timezone!=='string')return null;
 return context.within(db=>withOperationsDatasetGraph(db,ownerId,async (dataset,graph)=>{
  if(!live()||dataset.state.generation!==generation||dataset.state.revision!==dataRevision)return null;
  budget.tick(dataset.operations.length+graph.links.length+dataset.state.accounts.length+1);
  const observed=inspectRelationSelection(dataset,graph,grant,range,timezone,budget);if(!observed||!clean(observed.selected))return null;
  const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'operation_count',filter:{...range,kinds:[...grant.kinds]}});
  const native=queryOperations(dataset.operations,dataset.state,{filter:{...query.filter,metric:query.metric},sort:'date',direction:'asc',group:'none'});
  const nativeRows=native.operations.map(o=>({id:o.id,day:operationDay(o.date),accountId:o.accountId,kind:o.classification.kind.value,amountMinor:o.amountMinor})).sort((a,b)=>order(a.id,b.id));
  if(native.total!==observed.selected.length||native.summary.metricMinor!==String(native.total)||!same(nativeRows,observed.rows))return null;
  const certified=await readExactLedgerCalendar(db,range,dataset,await readStatementCoverageWithLineage(db,ownerId,dataset,range));
  if(!live()||certified?.assessment.status!=='reconciled'||certified.manifest.from!==range.from||certified.manifest.through!==range.through||
   certified.manifest.bankId!==undefined||!clean(certified.manifest.fileIds))return null;
  const files=new Set(certified.manifest.fileIds),required=new Set(observed.selected),retirement=new Set(files);
  for(const op of dataset.operations){
   budget.tick();if(!required.delete(op.id))continue;
   const imports=op.imports??[];if(!imports.some(x=>files.has(x.fileId)))return null;budget.tick(imports.length);
   for(const imp of imports){retirement.add(imp.fileId);if(retirement.size>1000)return null;}
  }
  const statementFiles=[...retirement].sort();if(required.size||!clean(statementFiles))return null;
  // Transfer identity comes from a signed-window actual bank observation,
  // explicitly typed importer evidence and an owned live alias, not a local
  // caption or a generic transaction classifier. Identity values stay private.
  let identityDigest:string|null=null;
  if(grant.kind==='bank_transfer'){
   const party=observed.conditions?.bankCounterpartyId;if(!party)return null;
   const {rows}=await db.query<{tx:string;source:string;file:string;party:string;alias:string}>(`SELECT DISTINCT finance.canonical_operation(o.user_id,o.transaction_id) AS tx,
    o.id AS source,r.file_id AS file,b.counterparty_id AS party,b.alias_id AS alias
    FROM finance.ingestion_row r JOIN finance.source_observation o ON (o.user_id,o.id)=(r.user_id,r.observation_id)
    JOIN finance.observation_counterparty b ON (b.user_id,b.observation_id)=(o.user_id,o.id)
    JOIN finance.counterparty_alias a ON (a.user_id,a.id,a.counterparty_id)=(b.user_id,b.alias_id,b.counterparty_id)
    JOIN finance.counterparty p ON (p.user_id,p.id)=(b.user_id,b.counterparty_id)
    WHERE o.user_id=$1 AND r.file_id=ANY($2::uuid[]) AND finance.canonical_operation(o.user_id,o.transaction_id)=ANY($3::uuid[])
     AND r.status='imported' AND p.merged_into_id IS NULL AND o.versions->>'counterpartyEvidence'='counterparty-identity/1'
    ORDER BY tx,source,file,party,alias LIMIT 1001`,[ownerId,certified.manifest.fileIds,observed.selected]);
   const covered=new Set(rows.map(r=>r.tx));budget.tick(rows.length+1);
   if(rows.length>1000||covered.size!==observed.selected.length||rows.some(r=>r.party!==party||!uuid.test(r.alias)||!files.has(r.file)))return null;
   identityDigest=recognitionDigest({conditions:observed.conditions,observations:rows});
  }
  const active=await db.query(`SELECT f.id FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
   WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked AND f.cancelled_at IS NULL AND b.status IN ('completed','partial') ORDER BY f.id FOR SHARE OF f,b`,[ownerId,statementFiles,generation]);
  if(active.rowCount!==statementFiles.length||!live())return null;
  const populationDigest=recognitionDigest(observed.selected),selection:ApplicationRelationSelection={kind:grant.kind,selected:observed.selected,dependencies:observed.selected,statementFiles,populationDigest};
  const display={version,kind:grant.kind,...range,rows:observed.rows.map(({day,kind,amountMinor})=>({day,kind,amountMinor})).sort((a,b)=>order(a.day,b.day)||order(a.kind,b.kind)||order(a.amountMinor,b.amountMinor))};
  return freezeRecognitionValue({display,selection,proof:{claimsDigest:grant.claimsDigest,queryDigest:recognitionDigest(query),populationDigest,
   physicalDigest:recognitionDigest(observed.rows),identityDigest,manifestDigest:certified.manifest.digest}});
 }));
}
export async function executeApplicationRelationSelection(context:Context,source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {basis}=context,grant=bindApplicationRelationSelection(source,basis,budget);if(!grant)return null;
 const live=()=>currentApplicationRelationSelection(grant,source,basis),current=async()=>live(),no=async()=>false,n=grant.node;
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:[n],bindings:[]},{current,verifyBinding:no,
  async verifyNode(node,d,f){return live()&&same(node,n)&&d.owner==='ledger'&&d.key===recognitionExecutionKey(n)&&f.requestId===source.frame.requestId&&f.sourceDigest===source.frame.sourceDigest&&f.basisDigest===source.frame.basisDigest;}},budget);
 if(!envelope||!same(envelope.visibleRoots,[n.id])||envelope.bindings.length||envelope.blocked.length||envelope.pruned.length||envelope.plan.steps.length!==1)return null;
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
 let claimed=false,witness:Awaited<ReturnType<typeof readRelation>>=null,receipt:Awaited<ReturnType<RecognitionPlanPorts['invoke']>>|undefined;
 const executed=await executeRecognitionPlan(envelope,{current,claimExecution:async p=>{if(claimed||p!==envelope||!live())return false;claimed=true;return true;},
  verifyResultBinding:no,materialize:async()=>{throw new TypeError('RELATION_SELECTION_HAS_NO_REF');},validateMaterialized:async(s,d,links,p)=>claimed&&p===envelope&&d===descriptor&&!links.length&&same(step,s),
  invoke:async(s,d,links,p,work)=>{
   if(!live()||!claimed||receipt||p!==envelope||d!==descriptor||d.key!==recognitionOperationListKey||links.length||!same(s,step))throw new TypeError('RELATION_SELECTION_EXECUTION');
   witness=await readRelation(context,source,grant,work);
   receipt=freezeRecognitionValue({stepId:n.id,executionKey:d.key,basisDigest:source.frame.basisDigest,status:witness?'ok':'unavailable',outputs:{[recognitionResultKey]:witness?{
    quality:'exact',type:'display_result',role:'display',referenceEligible:false,value:witness.display as unknown as JsonObject,provenance:{owner:'ledger',flow:'physical_relation_selection',source:'workspace_ledger',scope:'known_workspace_accounts',unit:'RUB',locator:'ledger.physical_relation_selection/1',metric:'operation_count',period:grant.period,
     basisDigest:source.frame.basisDigest,planDigest:p.planDigest,registryHash:p.registryHash,stepId:n.id,queryDigest:witness.proof.queryDigest,inputDigest:recognitionDigest(step),accessRevision:basis.accessRevision!,dataRevision:basis.dataRevision!,populationDigest:witness.selection.populationDigest,coverageManifestDigest:witness.proof.manifestDigest,dependencyDigest:recognitionDigest(witness.selection.dependencies),fileDigest:recognitionDigest(witness.selection.statementFiles)}
   }:{quality:'unavailable',reason:'relation_selection_unavailable'}}});return receipt;
  },verifyResult:async(r,s,d,p)=>live()&&p===envelope&&d===descriptor&&same(s,step)&&same(r,receipt),
  verifyOutput:async(f,o,r,d,p)=>live()&&p===envelope&&d===descriptor&&same(r,receipt)&&o.key===recognitionResultKey&&f===r.outputs[recognitionResultKey]&&f.quality==='exact'&&!f.referenceEligible,
  verifyIndependentOutput:no,classifyError:async()=>'global'},budget);
 const result=witness as Awaited<ReturnType<typeof readRelation>>,f=executed.outputs[0]?.outputs[0]?.fact;
 if(!live()||!result||executed.status!=='ok'||!same(executed.metrics,{invocations:1,materializations:0})||f?.quality!=='exact'||f.referenceEligible||!same(f.value,result.display))return null;
 return {...result,proof:{...result.proof,planDigest:envelope.planDigest}};
}
