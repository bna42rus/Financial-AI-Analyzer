import {recognitionApplicationArchiveDatabase} from './analyzer-recognition-deterministic-runtime.ts';
import {isRecognitionCertifiedCivilComparisonExecution,certifiedCivilComparisonBody} from './analyzer-recognition-matched-month.ts';
export {isRecognitionCertifiedCivilComparisonExecution} from './analyzer-recognition-matched-month.ts';
import {inspectQuarterCoverageExecution,isQuarterCoverageExecution,quarterCoverageUnavailable} from './analyzer-recognition-quarter-coverage.ts';
import {isDeepStrictEqual} from 'node:util';
import {isRecognitionLedgerBank,type RecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';
import type {PoolClient} from 'pg';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {assessStatementCoverage,statementCoverage,maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {DayRange,StatementCoverageAssessment} from '../../../packages/finance-core/src/statement-coverage.ts';
import {isAssistantProvider} from './analyzer-assistant-provider.ts';
import type {AssistantProvider} from './analyzer-assistant-provider.ts';
import {readStatementCoverageWithLineage} from './import-statement-coverage.ts';
import {operationsDataset} from './operations.ts';
import {statementSourceRowsDigest,verifyStatementCalendarReceipt} from './analyzer-statement-calendar-proof.ts';
import {recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import type {OperatorStatementArchive} from './analyzer-statement-source-archive.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';

type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
type Reconciliation=Awaited<ReturnType<typeof readStatementCoverageWithLineage>>;
type Gate=Parameters<typeof verifyStatementCalendarReceipt>[1];
type Identity=Gate['statement'];
type WindowBasis=Readonly<{ownerId:string;generation:string;timezone:string;asOf:string}>;
type TestTrust=Readonly<{read(fileId:string):unknown;key:Gate['key'];profiles:Gate['profiles']}>;
type WindowTrust=TestTrust|OperatorStatementArchive;
export type RecognitionLedgerWindow=Readonly<DayRange & {bankId?:RecognitionLedgerBank}>;
type Manifest=Readonly<RecognitionLedgerWindow & {digest:string;fileIds:readonly string[]}>;
export type RecognitionLedgerWindows=readonly Manifest[];
type SourceRow=Readonly<{ordinal:number;accountId:string;operationDate:unknown;postedDate:unknown;currency:string;amountMinor:string}>;
type Snapshot=Readonly<{statement:Identity;liveRows:readonly SourceRow[];transactions:readonly string[]}>;
const fixtures=new WeakMap<object,TestTrust>();
const syntheticTestTrusts=new WeakSet<TestTrust>();
const archiveFixtures=new WeakMap<AssistantProvider,OperatorStatementArchive>();
const day=86_400_000;
const hash=/^[a-f0-9]{64}$(?![\s\S])/u;

function isTestProvider(provider:AssistantProvider|undefined):provider is AssistantProvider{
 return !!provider&&isAssistantProvider(provider)&&provider.environment==='test'&&provider.policy.projectId.startsWith('test/');
}
/** No production issuer is configured. This trusted IN-PROCESS seam exists
 * only for the authenticated isolated synthetic provider, not an HTTP/env
 * switch and not a way to directly claim that a period was reconciled. The
 * fixture independently signs normalized synthetic source material. */
export function attachSyntheticRecognitionCalendar(provider:AssistantProvider,authority:TestTrust){
 if(!isTestProvider(provider)||fixtures.has(provider.pool)||authority.key.byteLength!==32)
  throw new TypeError('RECOGNITION_SYNTHETIC_CALENDAR_CONFIGURATION_DENIED');
 const testTrust={read:authority.read,key:Uint8Array.from(authority.key),profiles:new Map(authority.profiles)};
 fixtures.set(provider.pool,Object.freeze(testTrust));syntheticTestTrusts.add(testTrust);
}
/** Test project only, exact issued provider, one isolated loopback fixture
 * database. No config knob, network caller or DTO can install an archive.
 * The existing stub map is not modified or used as an archive fallback. */
export async function attachSyntheticRecognitionOperatorArchive(provider:AssistantProvider,key:Uint8Array,
 scope:Parameters<typeof import('./analyzer-statement-source-archive.ts').openSyntheticStatementArchiveForHttp>[1]){
 const deny=()=>{throw new TypeError('RECOGNITION_SYNTHETIC_ARCHIVE_CONFIGURATION_DENIED');};
 if(!isTestProvider(provider)||provider.policy.projectId!=='test/statement-source-archive-http'||
    archiveFixtures.has(provider)||!scope||!Array.isArray(scope.files)||scope.files.length>20)return deny();
 const pinned=Object.freeze({ownerId:scope.ownerId,generation:scope.generation,
  files:Object.freeze(scope.files.map(f=>Object.freeze({fileId:f.fileId,accountId:f.accountId})))});
 if(!provider.allowed(pinned.ownerId+'@example.test'))return deny();
 const result=await provider.pool.query("SELECT current_database() AS name,current_user AS role,host(inet_server_addr()) AS addr");
 const row=result.rows[0];
 if(!row||row.role!=='finance_api'||row.addr!=='127.0.0.1'||!/^finance_security_test_[a-f0-9]{16}$/u.test(row.name)||
    archiveFixtures.has(provider))return deny();
 const archive=await import('./analyzer-statement-source-archive.ts');
 if(archiveFixtures.has(provider))return deny();
 const handle=archive.openSyntheticStatementArchiveForHttp(key,pinned);
 archiveFixtures.set(provider,handle);
 return Object.freeze({retire(){archive.retireOperatorStatementArchive(handle);}});
}
export function recognitionCalendarTrust(provider?:AssistantProvider){
 return isTestProvider(provider)?archiveFixtures.get(provider)??fixtures.get(provider.pool):undefined;
}

function readRange(x:unknown):DayRange|null {
 if(!x||typeof x!=='object'||Array.isArray(x))return null;
 const {start,end}=x as {start?:unknown;end?:unknown};
 if(typeof start!=='string'||typeof end!=='string'||start.startsWith('0000-')||end<=start)return null;
 try{
  dateFact({precision:'day',date:start});dateFact({precision:'day',date:end});
  const span=(Date.parse(end)-Date.parse(start))/day;
  return span<=maxStatementCoverageDays?{from:start,through:new Date(Date.parse(end)-day).toISOString().slice(0,10)}:null;
 }catch{return null;}
}
const order=(a:RecognitionLedgerWindow,b:RecognitionLedgerWindow)=>a.from.localeCompare(b.from)||a.through.localeCompare(b.through)||
 (a.bankId??'').localeCompare(b.bankId??'');
export const recognitionLedgerWindowKey=(r:RecognitionLedgerWindow)=>r.from+'/'+r.through+(r.bankId?'/bank:'+r.bankId:'');
/** Only this quarter scope selector is accepted by the statement reader.
 * Re-evaluate the current owned account membership before sealing/replay. */
export function recognitionCalendarBankDataset(dataset:Dataset,bankId:RecognitionLedgerBank):Dataset|null{
 if(!isRecognitionLedgerBank(bankId))return null;
 const accounts=dataset.state.accounts.filter(a=>!a.mergedIntoId&&a.bankId===bankId);
 if(!accounts.length)return null;
 const ids=new Set(accounts.map(a=>a.id));
 return {...dataset,state:{...dataset.state,accounts},operations:dataset.operations.filter(o=>ids.has(o.accountId))};
}

/** Old financial replies can remain authenticated checkpoints but cannot
 * supply outputs without today's exactness policy. Registered calculators
 * have distinct output owners/keys; they do not depend on statements. */
export function requiredRecognitionLedgerWindows(execution:NextRecognitionStaged['execution']):readonly RecognitionLedgerWindow[]|null{
 const required=new Map<string,RecognitionLedgerWindow>();
 if(isRecognitionCertifiedCivilComparisonExecution(execution)){
  const decoded=certifiedCivilComparisonBody(execution);
  return decoded?(decoded.kind==='exact'?[...decoded.windows].sort(order):[]):null;
 }
 if(isQuarterCoverageExecution(execution)){
  const decoded=inspectQuarterCoverageExecution(execution);
  // A partial report can contain an exact quarter. Do not ignore its source.
  if(decoded){
   for(const period of decoded.verified){
    const plain=readRange(period);if(!plain)return null;
    const bankId=decoded.recipe.scope.bankId,range={...plain,...(bankId?{bankId}:{})};
    required.set(recognitionLedgerWindowKey(range),range);
   }
   return [...required.values()].sort(order);
  }
  return quarterCoverageUnavailable(execution)?[]:null;
 }
 for(const row of execution?.outputs??[])for(const {key,fact} of row.outputs){
  if(fact.quality!=='exact')continue;
  const p=fact.provenance;
  let periods:readonly unknown[];
  // Native sourced loans have a hidden ledger predecessor; the generic
  // visible-only path must never classify that as zero required windows.
  // An explicit private causal publication branch must verify it instead.
  if(key===recognitionResultKey&&p?.owner==='loan'&&(!Array.isArray(p.sourceReceipts)||p.sourceReceipts.length))return null;
  if(key==='comparison.delta'){
   if(!Array.isArray(p?.periods)||p.periods.length!==2)return null;
   periods=p.periods;
  }else if(key==='report.total'||p?.owner==='ledger'||p?.source==='workspace_ledger')periods=[p?.period];
  else continue;
  for(const period of periods){
   const range=readRange(period);
   if(!range)return null;
   required.set(recognitionLedgerWindowKey(range),range);
  }
 }
 return [...required.values()].sort(order);
}

/** Private authoritative SQL projection, not a calendar grant. The matched
 * schema is used only when there is an independently signed cert to verify.
 * Payload, headers and identifiers supplied by the user are never selected. */
export async function readRecognitionCalendarSnapshots(db:PoolClient,basis:Pick<WindowBasis,'ownerId'|'generation'>,fileIds:readonly string[]){
 const result=new Map<string,Snapshot>();
 if(!fileIds.length||fileIds.length>1000)return result;
 const files=(await db.query<{
  id:string;batch_id:string;statement_account_id:string|null;bank:string;file_hmac:string;rows_found:number;from:string;through:string;axis:string;
  declared_rows:number|null;rows_reconciled:boolean;totals_status:string|null;opening:string|null;closing:string|null;debit:string|null;credit:string|null;
  request_digest:string;versions:unknown;status:string;
 }>(`SELECT f.id,f.batch_id,f.statement_account_id,f.bank,f.file_hmac,f.rows_found,
    f.statement_from::text AS "from",f.statement_through::text AS through,f.statement_basis AS axis,
    f.statement_declared_rows AS declared_rows,f.statement_rows_reconciled AS rows_reconciled,f.statement_totals_status AS totals_status,
    f.statement_opening_minor::text AS opening,f.statement_closing_minor::text AS closing,
    f.statement_debit_minor::text AS debit,f.statement_credit_minor::text AS credit,b.request_digest,b.versions,b.status
   FROM finance.ingestion_file f JOIN finance.ingestion_batch b ON (b.user_id,b.id)=(f.user_id,f.batch_id)
   WHERE f.user_id=$1 AND f.id=ANY($2::uuid[]) AND b.generation=$3 AND NOT f.blocked
    AND f.cancelled_at IS NULL AND b.status IN ('completed','partial')`,[basis.ownerId,fileIds,basis.generation])).rows;
 const members=(await db.query<{file_id:string;row_id:string;ordinal:number;status:string;source_id:string|null;
  source_account:string|null;bound_account:string|null;versions:unknown;transaction_id:string|null;
  operation_date:unknown;posted_date:unknown;amount_minor:string;currency:string;}>(`
  SELECT r.file_id,r.id AS row_id,r.ordinal,r.status,o.id AS source_id,o.account_id AS source_account,
   a.account_id AS bound_account,o.versions,o.transaction_id,o.operation_date,o.posted_date,o.amount_minor::text,o.currency
  FROM finance.ingestion_row r
  LEFT JOIN finance.source_observation o ON (o.user_id,o.id)=(r.user_id,r.observation_id)
  LEFT JOIN finance.observation_account a ON (a.user_id,a.observation_id)=(o.user_id,o.id)
  WHERE r.user_id=$1 AND r.file_id=ANY($2::uuid[]) ORDER BY r.file_id,r.ordinal LIMIT 10001`,[basis.ownerId,fileIds])).rows;
 if(members.length>10000)return result;
 const byFile=new Map<string,typeof members>();
 for(const row of members){
  const found=byFile.get(row.file_id);
  if(found)found.push(row);else byFile.set(row.file_id,[row]);
 }
 for(const f of files){
  const rows=byFile.get(f.id)??[];
  const accountId=f.statement_account_id??rows[0]?.source_account;
  if(f.axis!=='operation'||!accountId||!f.rows_reconciled||!f.file_hmac||!f.from||!f.through||
   f.declared_rows!==f.rows_found||rows.length!==f.rows_found||rows.some(r=>r.status!=='imported'||!r.source_id||
   !r.transaction_id||r.source_account!==accountId||r.bound_account!==accountId))continue;
  const liveRows=rows.map(r=>({ordinal:r.ordinal,accountId,operationDate:r.operation_date,postedDate:r.posted_date,
   currency:r.currency,amountMinor:r.amount_minor}));
  const contents=statementSourceRowsDigest(liveRows,accountId);
  if(!contents)continue;
  result.set(f.id,{statement:{ownerId:basis.ownerId,generation:basis.generation,batchId:f.batch_id,fileId:f.id,accountId,
   basis:'operation',from:f.from,through:f.through,declaredRows:f.rows_found,sourceStateDigest:recognitionDigest({
    file:f,contents,members:rows.map(r=>({id:r.row_id,ordinal:r.ordinal,source:r.source_id,account:r.bound_account,
     transaction:r.transaction_id,versions:r.versions}))})},liveRows,transactions:rows.map(r=>r.transaction_id!)});
 }
 return result;
}

// The synthetic test lane previously accepted preloaded data from its own guarded
// coordinator. A newly enrolled source never accepts caller-shaped coverage or
// a prefabricated dataset; replay can reuse one internally read, authorized dataset.
async function mayReadOperatorScope(db:PoolClient,owner:string,generation:string,h:OperatorStatementArchive,accountId?:string){
 const a=await import('./analyzer-statement-source-archive.ts');
 return a.operatorStatementArchiveAllowsWindow(h,owner,generation,accountId)&&(await db.query(`SELECT 1 WHERE current_user='finance_api'
  AND current_setting('app.user_id',true)=$1 AND current_setting('transaction_isolation')='read committed'
  AND has_table_privilege(to_regclass('finance.statement_source_attestation'),'SELECT')`,[owner])).rowCount===1;
}
export async function readExactRecognitionCalendarWindow(
 db:PoolClient,basis:WindowBasis,range:RecognitionLedgerWindow,trust:WindowTrust|undefined,dataset?:Dataset,declared?:Reconciliation,
):Promise<Readonly<{assessment:StatementCoverageAssessment;manifest:Manifest}>|null>{
 if(!trust)return null;
 if('archiveVersion' in trust){
  if(!await mayReadOperatorScope(db,basis.ownerId,basis.generation,trust))return null;
  return readLockedWindow(db,basis,range,trust);
 }
 return readLockedWindow(db,basis,range,trust,dataset,declared);
}

async function readLockedWindow(db:PoolClient,basis:WindowBasis,range:RecognitionLedgerWindow,trust:WindowTrust,dataset?:Dataset,declared?:Reconciliation){
 dataset??=await operationsDataset(db,basis.ownerId);
 if(dataset.state.generation!==basis.generation)return null;
 if(range.bankId){
  // Never reuse caller-provided unscoped reconciliation to certify an
  // account subset. Build its own scope from the current authorized rows.
  const scoped=recognitionCalendarBankDataset(dataset,range.bankId);
  if(!scoped)return null;
  dataset=scoped;declared=undefined;
 }
 declared??=await readStatementCoverageWithLineage(db,basis.ownerId,dataset,range);
 if(assessStatementCoverage(declared.coverage,range).status!=='reconciled')return null;
 const certificates=new Map<string,Readonly<{digest:string;verify(gate:Omit<Gate,'key'|'profiles'>):boolean}>>();
 const candidates=declared.intervals.filter(i=>i.reconciled&&!i.balanceConflict);
 // The ordinary runtime never loads or queries the private archive. An operator
 // handle is process-local, not an environment field, DTO or provider setting.
 if('archiveVersion' in trust){
  const archive=await import('./analyzer-statement-source-archive.ts');
  if(!archive.isOperatorStatementArchive(trust))return null;
  for(const [id,e] of await archive.readOperatorStatementArchive(trust,db,basis.ownerId,basis.generation,candidates.map(i=>i.fileId)))
   certificates.set(id,e);
 }else{
  for(const i of candidates){
   const value=trust.read(i.fileId);
   if(value!==undefined)certificates.set(i.fileId,{get digest(){return recognitionDigest(value as JsonObject);},
    verify:gate=>verifyStatementCalendarReceipt(value,{...gate,key:trust.key,profiles:trust.profiles}).status==='matched'});
  }
 }
 if(!certificates.size)return null;
 const live=await readRecognitionCalendarSnapshots(db,basis,[...certificates.keys()]);
 const effective=new Map(dataset.operations.map(op=>[op.id,op]));
 const exact=declared.intervals.filter(i=>{
  const current=live.get(i.fileId);
  if(!current||i.accountId!==current.statement.accountId||i.from!==current.statement.from||i.through!==current.statement.through||
   new Set(current.transactions).size!==current.liveRows.length)return false;
  if(!certificates.get(i.fileId)?.verify({...current,queryBasis:'operation',queryZone:basis.timezone,queryAsOf:basis.asOf}))return false;
  // A correct original source row does not certify a manually corrected or
  // merged effective row. Classification/financial graph transformations
  // still run in the ledger; source money/account/date must match first.
  return current.liveRows.every((source,n)=>{
   const op=effective.get(current.transactions[n]!);
   return !!op&&op.accountId===source.accountId&&op.amountMinor===source.amountMinor&&
    isDeepStrictEqual(op.date,dateFact(source.operationDate))&&
    isDeepStrictEqual(op.postedDate??null,source.postedDate===null?null:dateFact(source.postedDate))&&
    !!op.imports?.some(link=>link.fileId===i.fileId&&link.batchId===current.statement.batchId);
  });
 });
 const assessment=assessStatementCoverage(statementCoverage(range,dataset.state.accounts.filter(a=>!a.mergedIntoId),exact),range);
 if(assessment.status!=='reconciled')return null;
 const fileIds=exact.map(i=>i.fileId).sort();
 const digest=recognitionDigest({policy:'recognition-ledger-window/1',range,ownerId:basis.ownerId,generation:basis.generation,
  zone:basis.timezone,certificates:fileIds.map(fileId=>({fileId,evidence:certificates.get(fileId)!.digest,
   liveDigest:live.get(fileId)!.statement.sourceStateDigest}))});
 return {assessment,manifest:Object.freeze({...range,digest,fileIds:Object.freeze(fileIds)})};
}

/** One transaction, one immutable application source, one complete monthly
 * window per explicitly selected owned account. Unlike the fixture reader,
 * the dataset is NEVER supplied by the caller: load it from authorized SQL
 * and keep it only inside this one comparison. No bank/whole-owner evidence
 * is substituted if an account has no independently certified declaration. */
export function applicationOwnedAccountWindowReader(db:PoolClient,basis:WindowBasis,revision:string,
 archive:OperatorStatementArchive,binding:unknown){
 const database=recognitionApplicationArchiveDatabase(binding,archive);
 let authorizedSnapshot:Dataset|undefined,transaction:string|undefined;
 return async(connection:PoolClient,range:DayRange,accountId:string)=>{
  if(connection!==db||!database||recognitionApplicationArchiveDatabase(binding,archive)!==database||
   typeof revision!=='string'||!/^(0|[1-9]\d*)$(?![\s\S])/u.test(revision)||
   !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u.test(accountId)||
   !range||Object.getPrototypeOf(range)!==Object.prototype||Reflect.ownKeys(range).length!==2||
   !Object.hasOwn(range,'from')||!Object.hasOwn(range,'through')||
   !/^\d{4}-\d{2}-01$(?![\s\S])/u.test(range.from)||!/^\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(range.through))return null;
  const first=new Date(range.from);
  if(!Number.isFinite(+first)||first.toISOString().slice(0,10)!==range.from)return null;
  first.setUTCMonth(first.getUTCMonth()+1);
  if(Date.parse(range.through)+day!==+first||!await mayReadOperatorScope(db,basis.ownerId,basis.generation,archive,accountId))return null;
  const owned=await db.query<{tx:string}>(`SELECT pg_current_xact_id()::text AS tx FROM finance.account a JOIN finance.workspace w ON w.user_id=a.user_id
   WHERE a.user_id=$1 AND w.generation=$2 AND w.revision::text=$3 AND a.id=$4 AND a.merged_into_id IS NULL
    AND a.analytics_enabled AND current_database()=$5 AND current_user='finance_api' AND session_user='finance_api'
    AND current_setting('app.user_id',true)=$1 AND ${recognitionLocalConnectionSql} FOR SHARE OF a,w`,
   [basis.ownerId,basis.generation,revision,accountId,database]);
  const tx=owned.rows[0]?.tx;
  if(owned.rowCount!==1||!tx||transaction!==undefined&&transaction!==tx)return null;
  transaction=tx;
  authorizedSnapshot??=await operationsDataset(db,basis.ownerId);
  const dataset=authorizedSnapshot;
  if(dataset.operations.length>10_000||dataset.state.generation!==basis.generation||dataset.state.revision!==revision)return null;
  const accounts=dataset.state.accounts.filter(a=>a.id===accountId&&!a.mergedIntoId&&a.analyticsEnabled);
  if(accounts.length!==1)return null;
  const scoped={...dataset,state:{...dataset.state,accounts},operations:dataset.operations.filter(o=>o.accountId===accountId)};
  const exact=await readLockedWindow(db,basis,range,archive,scoped);
  if(!exact||!exact.manifest.fileIds.length||recognitionApplicationArchiveDatabase(binding,archive)!==database)return null;
  return {assessment:exact.assessment,manifest:Object.freeze({...exact.manifest,digest:recognitionDigest({
   version:'cashneuro-application-owned-account-window/1',ownerId:basis.ownerId,generation:basis.generation,
   accountId,revision,range:{from:range.from,through:range.through},windowDigest:exact.manifest.digest})})};
 };
}

/** Private same-month comparison only. An account is not a bank or a
 * permission to read the entire owner's period. Reuse the live calendar
 * certification, but never a declaration from a wider account set. */
export async function readSyntheticExactOwnedAccountCalendarWindow(db:PoolClient,basis:WindowBasis,range:DayRange,
 trust:WindowTrust|undefined,dataset:Dataset,accountId:string){
 if(!trust||'archiveVersion' in trust||!syntheticTestTrusts.has(trust)||Object.keys(range).length!==2||
   !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u.test(accountId)||
   dataset.state.generation!==basis.generation)return null;
 const owned=await db.query(`SELECT a.id FROM finance.account a JOIN finance.workspace w ON w.user_id=a.user_id
  WHERE a.user_id=$1 AND w.generation=$2 AND w.revision::text=$3 AND a.id=$4 AND a.merged_into_id IS NULL
   AND current_database() ~ '^finance_security_test_[0-9a-f]{16}$'
   AND current_user='finance_api' AND session_user='finance_api'
   AND current_setting('app.user_id',true)=$1 AND ${recognitionLocalConnectionSql}
  FOR SHARE OF a,w`,[basis.ownerId,basis.generation,dataset.state.revision,accountId]);
 if(owned.rowCount!==1)return null;
 const accounts=dataset.state.accounts.filter(a=>a.id===accountId&&!a.mergedIntoId&&a.analyticsEnabled);
 if(accounts.length!==1)return null;
 const scoped={...dataset,state:{...dataset.state,accounts},operations:dataset.operations.filter(o=>o.accountId===accountId)};
 return readLockedWindow(db,basis,range,trust,scoped);
}

/** All required visible ledger windows, including both hidden comparison
 * operands. The immutable journal pins their exact source evidence set. */
export async function verifiesRecognitionLedgerWindows(db:PoolClient,basis:WindowBasis,
 required:readonly RecognitionLedgerWindow[]|null,manifests:unknown,trust:WindowTrust|undefined,alreadyLockedDataset?:Dataset):Promise<boolean>{
 if(!required)return false;
 if(!required.length)return manifests===undefined;
 if(!trust||!Array.isArray(manifests)||manifests.length!==required.length)return false;
 const operator='archiveVersion' in trust;
 if(operator&&!await mayReadOperatorScope(db,basis.ownerId,basis.generation,trust))return false;
 const dataset=(!operator&&alreadyLockedDataset)||await operationsDataset(db,basis.ownerId);
 for(const [index,range] of required.entries()){
  const m=manifests[index] as Manifest|undefined;
  if(!m||m.from!==range.from||m.through!==range.through||m.bankId!==range.bankId||!hash.test(m.digest)||!Array.isArray(m.fileIds))return false;
  const fresh=await readLockedWindow(db,basis,range,trust,dataset);
  if(!fresh||!isDeepStrictEqual(fresh.manifest,m))return false;
 }
 return true;
}
