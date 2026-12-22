import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {ledgerOperationListCap,type ObserveLedgerOperationList} from '../../../packages/analyzer/src/analysis.ts';
import {connectedDependencies} from '../../../packages/analyzer/src/dependencies.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {readCapability,registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {dateFact,operationDay} from '../../../packages/finance-core/src/model.ts';
import {calculateAnalyzerQuery} from './analyzer.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionLedgerCategoryMetadata} from './analyzer-recognition-ledger-category.ts';
import {recognitionLedgerTotalMetadata} from './analyzer-recognition-ledger-display.ts';
import {isRecognitionLedgerOutputChoiceSelector,recognitionOperationListRange,type RecognitionLedgerOutputChoiceSelector,type RecognitionLedgerOutputSelection} from './analyzer-recognition-ledger-output-choice-c06.ts';
import type {NextRecognitionPublicationContext,NextRecognitionStaged} from './analyzer-next-store.ts';
import type {RecognitionLedgerWindows} from './analyzer-recognition-ledger-window.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {operationsDataset} from './operations.ts';

export const recognitionOperationListVersion='cashneuro-recognition-operation-list/1' as const;
export const recognitionOperationListNode='ledger-operation-list';
export const recognitionOutputChoiceMerchantNode='ledger-output-choice-merchant-groups';
export const recognitionOutputChoiceTotalNode='ledger-output-choice-total';
export const recognitionOperationListKey='exec:read:report:filter';
export const recognitionOperationListLocator='ledger.operation_contributions/1';
export const recognitionOperationListUnavailable='ledger_operation_list_unavailable';
export type RecognitionOperationList=Readonly<{version:typeof recognitionOperationListVersion;metric:'expenses'|'income';from:string;through:string;
 rows:readonly Readonly<{day:string;contributionMinor:string}>[]}>;
export type RecognitionOperationListAnswer=Answer&Readonly<{operationList?:RecognitionOperationList}>;
type Context=Pick<NextRecognitionPublicationContext,'basis'|'within'|'readExactLedgerCalendar'>;
type Lineage=Readonly<{transactions:readonly string[];statementFiles:readonly string[];windows?:RecognitionLedgerWindows}>;
type Seen=Readonly<{result:Parameters<ObserveLedgerOperationList>[0];rows:Parameters<ObserveLedgerOperationList>[1]}>;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const minor=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const matches=(v:unknown,p:RegExp):v is string=>typeof v==='string'&&p.test(v);
const cleanIds=(x:readonly string[])=>x.length<=1000&&x.every((id,i)=>uuid.test(id)&&(i===0||x[i-1]!<id));
function date(v:unknown):v is string{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(v)||v.startsWith('0000-'))return false;
 try{return dateFact({precision:'day',date:v}).precision==='day';}catch{return false;}
}
const order=(a:RecognitionOperationList['rows'][number],b:RecognitionOperationList['rows'][number])=>a.day>b.day?-1:a.day<b.day?1:
 a.contributionMinor===b.contributionMinor?0:BigInt(a.contributionMinor)<BigInt(b.contributionMinor)?-1:1;
export function ledgerOutputChoiceAccountsDigestFromIds(basis:JsonObject,ids:readonly string[]){
 return ids.length&&cleanIds(ids)?recognitionDigest({ownerId:basis.ownerId,generation:basis.generation,accountIds:ids}):null;
}
/** Same active-account filter as financeView and the exact statement reader,
 * without loading the graph. The caller already owns the guarded workspace lock. */
export async function recognitionLedgerOutputChoiceAccountsDigest(db:PoolClient,ownerId:string,basis:JsonObject){
 if(basis.ownerId!==ownerId||!recognitionHasUnfilteredLedgerScope(basis)||typeof basis.generation!=='string'||typeof basis.dataRevision!=='string')return null;
 const {rows}=await db.query<{id:string}>(`SELECT a.id FROM finance.account a JOIN finance.workspace w ON w.user_id=a.user_id
  WHERE a.user_id=$1 AND w.generation=$2 AND w.revision::text=$3 AND a.merged_into_id IS NULL ORDER BY a.id LIMIT 1001`,
  [ownerId,basis.generation,basis.dataRevision]);
 return ledgerOutputChoiceAccountsDigestFromIds(basis,rows.map(r=>r.id));
}
export function recognitionLedgerOutputChoiceNode(selector:RecognitionLedgerOutputChoiceSelector,selection:RecognitionLedgerOutputSelection):VerifiedRecognitionNode{
 const rows={field:'period',op:'eq',value:selector.period};
 return selection==='rows'?{id:recognitionOperationListNode,action:'read',subject:'report',operation:'filter',visible:true,proof:'true',
  parameters:{'analysis.metric':selector.metric},conditions:{rows},requestedOutputs:[recognitionResultKey]}:
  selection==='merchant_groups'?{id:recognitionOutputChoiceMerchantNode,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
   parameters:{'analysis.metric':selector.metric,'analysis.grouping':'merchant'},conditions:{rows},requestedOutputs:[recognitionResultKey]}:
  {id:recognitionOutputChoiceTotalNode,action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
   parameters:{'analysis.metric':selector.metric},conditions:{rows},requestedOutputs:['report.total']};
}

/** No Plan or request attestation is minted here; the executor supplies the
 * exact live C04/C06 authority. Rows and sum are from one existing calculation. */
export async function readRecognitionOperationList(context:Context,selector:RecognitionLedgerOutputChoiceSelector,
 accountsDigest:string,live:()=>boolean,budget:RecognitionWorkBudget){
 const {basis,readExactLedgerCalendar}=context,{ownerId,generation,dataRevision,timezone,asOf}=basis;
 const range=recognitionOperationListRange(selector.period);
 if(!isRecognitionLedgerOutputChoiceSelector(selector)||!range||!readExactLedgerCalendar||!live()||!recognitionHasUnfilteredLedgerScope(basis)||
  !matches(accountsDigest,hex)||typeof ownerId!=='string'||typeof timezone!=='string'||typeof generation!=='string'||typeof asOf!=='string')return null;
 return context.within(async db=>{
  if(!live())return null;
  const dataset=await operationsDataset(db,ownerId);
  const owned=new Set(dataset.state.accounts.filter(a=>!a.mergedIntoId).map(a=>a.id));
  if(dataset.state.generation!==generation||dataset.state.revision!==dataRevision||ledgerOutputChoiceAccountsDigestFromIds(basis,[...owned].sort())!==accountsDigest)return null;
  budget.tick(dataset.operations.length+owned.size+1);
  const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',era:'short',year:'numeric',month:'2-digit',day:'2-digit'});
  const from=Date.parse(range.from)-86400000,till=Date.parse(selector.period.end)+86400000;
  for(const op of dataset.operations){
   if(op.date.precision!=='instant')continue;
   const at=new Date(op.date.instant);
   if(at.getTime()<from||at.getTime()>=till)continue;
   const parts=formatter.formatToParts(at),get=(p:Intl.DateTimeFormatPartTypes)=>parts.find(x=>x.type===p)?.value;
   const day=get('year')?.padStart(4,'0')+'-'+get('month')+'-'+get('day');
   if(op.date.sourceOffsetMinutes==null||get('era')!=='AD'||!date(day)||day!==operationDay(op.date))return null;
  }
  const query=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:selector.metric,filter:range});
  const observed:{seen?:Seen;repeated?:true}={};
  const {answer}=await calculateAnalyzerQuery(db,ownerId,query,new Date(asOf),{mode:'deterministic',periodFromQuestion:true,
   followUp:false,timezone,observeLedgerOperationList:(result,rows)=>{
    if(observed.seen)observed.repeated=true;else observed.seen={result,rows};
   }},dataset);
  const {analysis,result}=answer,witness=observed.seen;
  if(!live()||!witness||observed.repeated||!analysis||!result||!same(answer.query,query)||!same(result.filter,range)||result.comparisonFilter!==null||
   answer.generation!==generation||answer.revision!==dataRevision||witness.result.metric!==selector.metric||witness.result.statistic!=='sum'||
   analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.sum!==analysis.value||analysis.sum!==result.totals[selector.metric]||
   analysis.sum!==witness.result.sum||witness.result.from!==range.from||witness.result.through!==range.through||
   witness.rows.length!==analysis.count||witness.rows.length!==witness.result.operationIds.length||analysis.count>ledgerOperationListCap||
   !cleanIds(witness.result.operationIds))return null;
  const population=new Set(witness.result.operationIds),seen=new Set<string>();
  let total=0n;
  for(const row of witness.rows){
   budget.tick();
   if(!population.has(row.operationId)||seen.has(row.operationId)||!date(row.day)||row.day<range.from||row.day>range.through||!minor.test(row.contributionMinor))return null;
   seen.add(row.operationId);total+=BigInt(row.contributionMinor);
  }
  if(total.toString()!==witness.result.sum)return null;
  const declared=await readStatementCoverageWithLineage(db,ownerId,dataset,range);
  const certified=await readExactLedgerCalendar(db,range,dataset,declared);
  if(!certified||!live()||certified.assessment.status!=='reconciled'||certified.manifest.from!==range.from||
   certified.manifest.through!==range.through||!certified.manifest.fileIds.length||!cleanIds(certified.manifest.fileIds))return null;
  const active=new Set(dataset.state.links.filter(x=>x.active).map(x=>x.id));
  budget.tick(dataset.links.length+1);
  const byLink=dataset.links.filter(x=>active.has(x.id));
  if(byLink.length!==active.size)return null;
  const transactions=connectedDependencies(witness.result.operationIds,byLink).sort();
  if(!cleanIds(transactions))return null;
  const missing=new Set(transactions),files=new Set(certified.manifest.fileIds);
  for(const operation of dataset.operations){
   budget.tick();
   if(!missing.delete(operation.id))continue;
   if(!owned.has(operation.accountId))return null;
   for(const imported of operation.imports??[]){budget.tick();files.add(imported.fileId);if(files.size>1000)return null;}
  }
  const statementFiles=[...files].sort();
  if(missing.size||!cleanIds(statementFiles)||!live())return null;
  const display:RecognitionOperationList={version:recognitionOperationListVersion,metric:selector.metric,...range,
   rows:witness.rows.map(({day,contributionMinor})=>({day,contributionMinor})).sort(order)};
  // Internal only: the exact terminal contributors are not the linked invalidation closure.
  // Never project these identifiers to an Answer, staged display, or browser.
  return freezeRecognitionValue({display,selectedOperationIds:[...witness.result.operationIds],transactions,statementFiles,manifestDigest:certified.manifest.digest,
   queryDigest:recognitionDigest(query),populationDigest:recognitionDigest(witness.result.operationIds)});
 });
}

function decodeList(v:unknown,selector:RecognitionLedgerOutputChoiceSelector):RecognitionOperationList|null{
 const range=recognitionOperationListRange(selector.period);
 if(!range||!record(v)||Object.keys(v).sort().join(',')!=='from,metric,rows,through,version'||v.version!==recognitionOperationListVersion||
  v.metric!==selector.metric||v.from!==range.from||v.through!==range.through||!Array.isArray(v.rows)||v.rows.length>ledgerOperationListCap)return null;
 let last:RecognitionOperationList['rows'][number]|undefined;
 for(const row of v.rows){
  if(!record(row)||Object.keys(row).sort().join(',')!=='contributionMinor,day'||!date(row.day)||row.day<range.from||row.day>range.through||!matches(row.contributionMinor,minor))return null;
  const current={day:row.day,contributionMinor:row.contributionMinor};if(last&&order(last,current)>0)return null;last=current;
 }
 return v as unknown as RecognitionOperationList;
}
export function recognitionLedgerOutputChoiceAnswer(staged:NextRecognitionStaged,selector:RecognitionLedgerOutputChoiceSelector,selection:RecognitionLedgerOutputSelection):RecognitionOperationListAnswer|null{
 if(!isRecognitionLedgerOutputChoiceSelector(selector)||!matches(staged.planDigest,hex)||staged.outcomes.length!==1)return null;
 const o=staged.outcomes[0],expected=recognitionLedgerOutputChoiceNode(selector,selection),e=staged.execution;
 const root=e?.outputs.length===1?e.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 if(o?.status!=='semantic_ready'||o.id!==expected.id||!same(o.nodes,[expected])||o.pendingClarification!==undefined||
  !e||root?.id!==expected.id||!out||out.key!==expected.requestedOutputs?.[0]||root.status!==e.status||
  !same(e.nodeStates,[[expected.id,e.status]])||!same(e.metrics,{invocations:1,materializations:0}))return null;
 const f=out.fact,n=selector.metric==='expenses'?'Расходы':'Доходы';
 if(f.quality==='unavailable'){
  if(selection==='merchant_groups'||e.status!=='unavailable'||selection==='rows'&&f.reason!==recognitionOperationListUnavailable)return null;
  return {registryVersion,mode:'unavailable',text:selection==='rows'?'Полный список операций за этот период не подтверждён или не помещается в одну выдачу.':'Не удалось подтвердить сумму за этот период.'};
 }
 if(f.provenance.metric!==selector.metric||!same(f.provenance.period,selector.period)||f.provenance.owner!=='ledger'||
  f.provenance.scope!=='known_workspace_accounts'||f.provenance.source!=='workspace_ledger'||f.producer!==expected.id||f.output!==out.key||
  f.provenance.planDigest!==staged.planDigest||f.provenance.registryHash!==recognitionWire.registryHash||f.provenance.stepId!==expected.id||
  e.status!==(f.quality==='exact'?'ok':'partial'))return null;
 if(selection==='rows'){
  if(f.referenceEligible||f.quality!=='exact'||f.role!=='display'||f.type!=='display_result'||f.provenance.locator!==recognitionOperationListLocator||
    f.provenance.flow!=='operation_contributions'||f.provenance.unit!=='RUB')return null;
  const operationList=decodeList(f.value,selector);
  return operationList?{registryVersion,mode:'deterministic',text:n+': список учтённых операций за '+operationList.from+' — '+operationList.through+'.',operationList}:null;
 }
 if(selection==='merchant_groups'){
  const grouped=recognitionLedgerCategoryMetadata(out,'merchant'),range=recognitionOperationListRange(selector.period);
  if(!grouped||f.quality!=='exact'||f.referenceEligible||grouped.display.sourceCoverage!=='reconciled'||
     grouped.display.metric!==selector.metric||!same(grouped.query.filter,range)||
     !grouped.display.groups.length||grouped.analysis.count<1)return null;
  const {query,analysis,display}=grouped;
  const groups=display.groups.map(g=>g.label+': '+factDisplay(g.amountMinor,'money')).join('; ');
  return {registryVersion,mode:'deterministic',query,analysis,merchantGroups:display,
   text:n+' по продавцам с '+query.filter.from+' по '+query.filter.through+' включительно. Итого: '+
    factDisplay(display.totalMinor,'money')+'. '+groups+'. Сверено по известным счетам.'};
 }
 const metadata=recognitionLedgerTotalMetadata(out);
 if(!metadata||metadata.query.metric!==selector.metric||metadata.analysis.value===null)return null;
 return {registryVersion,mode:'deterministic',...metadata,text:n+' ('+metadata.query.filter.from+' — '+metadata.query.filter.through+' включительно): '+
  factDisplay(metadata.analysis.value,'money')+'. '+(f.quality==='exact'?'Сверено по известным счетам.':'Полнота выписок не подтверждена; учтены только известные операции.')};
}

/** Structural subtype fence. C10 separately proves the signed head, account
 * set, lease, active statement calendar manifest and live dependencies. */
export function verifyRecognitionLedgerOutputChoicePublication(staged:NextRecognitionStaged,answer:Answer,basis:JsonObject,
 selector:RecognitionLedgerOutputChoiceSelector,selection:RecognitionLedgerOutputSelection,proof:Lineage,expectedAccountsDigest?:string){
 const expected=recognitionLedgerOutputChoiceAnswer(staged,selector,selection);
 if(!expected||!same(expected,answer)||(selection==='merchant_groups')!==(basis.ownedChoiceMerchantGroups===true)||
    !recognitionHasUnfilteredLedgerScope(basis)||!cleanIds(proof.transactions)||!cleanIds(proof.statementFiles))return false;
 const fact=staged.execution?.outputs[0]?.outputs[0]?.fact;
 if(!fact)return false;
 if(fact.quality==='unavailable')return !proof.transactions.length&&!proof.statementFiles.length&&!proof.windows?.length;
 const p=fact.provenance;
 if(fact.basisDigest!==recognitionDigest(basis)||p.basisDigest!==fact.basisDigest||p.dependencyDigest!==recognitionDigest(proof.transactions)||
  p.accessRevision!==basis.accessRevision||p.dataRevision!==basis.dataRevision)return false;
 if(fact.quality==='partial')return selection==='total'&&!proof.windows?.length;
 const window=proof.windows?.length===1?proof.windows[0]:undefined,range=recognitionOperationListRange(selector.period);
 if(!range||!window||window.bankId!==undefined||window.from!==range.from||window.through!==range.through||!window.fileIds.length||
  !window.fileIds.every(id=>proof.statementFiles.includes(id)))return false;
 if(selection==='merchant_groups')return matches(expectedAccountsDigest,hex)&&p.accountsDigest===expectedAccountsDigest&&proof.transactions.length>0&&
  p.queryDigest===recognitionDigest(answer.query!)&&p.coverageManifestDigest===window.digest&&p.fileDigest===recognitionDigest(proof.statementFiles);
 return selection==='total'||(matches(expectedAccountsDigest,hex)&&p.accountsDigest===expectedAccountsDigest&&matches(p.populationDigest,hex)&&p.fileDigest===recognitionDigest(proof.statementFiles)&&
  p.coverageManifestDigest===window.digest&&p.queryDigest===recognitionDigest(readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:selector.metric,filter:range})));
}
