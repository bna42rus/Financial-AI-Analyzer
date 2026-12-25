import {validatedNativeMoney} from './native-money.ts';
import {counterpartyEvidenceKinds,counterpartyNameHint,ownTransferEvidence} from './counterparty-evidence.ts';
import type {CounterpartyEvidence} from './counterparty-evidence.ts';
import {localBankAdapter,localParserVersions} from './bank-table.ts';
import {parseSafeSource,merchantSourceSanitizer,hasBankDescription,sourceSanitizer,localSourceSanitizer,sourceProfiles} from './safe-source.ts';
import type {SafeSource} from './safe-source.ts';
import {dateFact,object,uuid} from '../../finance-core/src/model.ts';
import type {BankDate} from '../../finance-core/src/model.ts';
import {parsePersistedMinor} from '../../finance-core/src/money.ts';
import {parseStatementPeriod,statementPeriodVersion2} from './statement-period.ts';
import type {StatementPeriod} from './statement-period.ts';
import {parseStatementTotals} from './statement-totals.ts';
import type {StatementTotals} from './statement-totals.ts';

/** A deliberately text-free first preparation profile, not a bank parser. */
export const versions=Object.freeze({pipeline:'local-prepare/1',normalizer:'strict-source/1',sanitizer:'text-free/1',hmac:'namespaced-hmac/1',adapter:'source-adapter/1'} as const);
export const adapterVersions=['source-adapter/1','bank-pdf/1','bank-pdf/2',localBankAdapter] as const;
export const normalizerVersions=['strict-source/1','strict-source/2','strict-source/3'] as const;
export type ProcessingVersions=Omit<typeof versions,'adapter'|'sanitizer'|'normalizer'>&{normalizer:typeof normalizerVersions[number]}&{adapter:typeof adapterVersions[number];sanitizer:typeof versions.sanitizer|typeof sourceProfiles[number]};
export {legacyBankIds as banks} from '../../finance-core/src/bank-directory.ts';
import {legacyBankIds,namedBank,validImportBank} from '../../finance-core/src/bank-directory.ts';
export type {ImportBank as Bank} from '../../finance-core/src/bank-directory.ts';
import type {ImportBank as Bank} from '../../finance-core/src/bank-directory.ts';
export const aliasKinds=['bank_account','card','loan_contract','bank_contract'] as const;
export type AliasKind=typeof aliasKinds[number];
export const issueCodes=['INVALID_DATE','INVALID_AMOUNT','INVALID_CURRENCY','INVALID_ACCOUNT','INVALID_DIRECTION','INVALID_BANK_REFERENCE','INVALID_PSEUDONYM'] as const;
export type IssueCode=typeof issueCodes[number];
export type RowIssue={ordinal:number;code:IssueCode};
export type Context={contextId:string;generation:string;keyVersion:string};
export type PreparedRow={ordinal:number;operationDate:BankDate;postedDate:BankDate|null;amountMinor:string;currency:'RUB';operationCurrency?:string;operationAmountMinor?:string;direction:'debit'|'credit'|'unknown';account:{kind:AliasKind;hmac:string};bankRefHmac:string|null;safeSource?:SafeSource|null;descriptionHmac?:string|null;counterpartyEvidence?:CounterpartyEvidence;transferAccounts?:{bank:Bank;kind:AliasKind;hmac:string}[];parser?:typeof localParserVersions[number]};
export type PreparedFile={fileId:string;fileHmac:string;bank:Bank;rowsFound:number;status:'prepared'|'blocked';error:'LOCAL_READ_FAILED'|null;rows:PreparedRow[];issues:RowIssue[];statementPeriod?:StatementPeriod;statementAccount?:PreparedRow['account'];statementTotals?:StatementTotals};
export type PreparedBatch={schemaVersion:1;versions:ProcessingVersions;context:Context;batchId:string;files:PreparedFile[]};
// Development contract guards; these do not promise supported bank file/device limits.
export const MAX_FILES=10,MAX_ROWS=1000;
export class ImportContractError extends Error {constructor(){super('INVALID_IMPORT_PAYLOAD');}}
function allowed(value:unknown,keys:string[]){try{return object(value,keys);}catch{throw new ImportContractError();}}
function closed(value:unknown,keys:string[]){const r=allowed(value,keys);if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))throw new ImportContractError();return r;}
function id(value:unknown){try{return uuid(value);}catch{throw new ImportContractError();}}
function count(value:unknown,min=0,max=MAX_ROWS):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new ImportContractError();return value;}
export function hmacValue(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);}
export function parseContext(value:unknown):Context{const r=closed(value,['contextId','generation','keyVersion']);return {contextId:id(r.contextId),generation:id(r.generation),keyVersion:id(r.keyVersion)};}
class InvalidRow extends Error {readonly code:IssueCode;constructor(code:IssueCode){super(code);this.code=code;}}
function rowDate(value:unknown){try{return dateFact(value);}catch{throw new InvalidRow('INVALID_DATE');}}
function rowAmount(value:unknown):string{try{if(typeof value!=='string'||value.length>20)throw new Error();parsePersistedMinor(value);return value;}catch{throw new InvalidRow('INVALID_AMOUNT');}}
function parseCounterpartyEvidence(value:unknown):CounterpartyEvidence{
 const data=allowed(value,['kind','hmac','name']);
 if(!counterpartyEvidenceKinds.includes(data.kind as CounterpartyEvidence['kind'])||!hmacValue(data.hmac)||data.name!==undefined&&(!data.name||counterpartyNameHint(data.name)!==data.name))throw new ImportContractError();
 return {kind:data.kind as CounterpartyEvidence['kind'],hmac:data.hmac,...(typeof data.name==='string'?{name:data.name}:{})};
}
function parseRow(value:unknown,profile:ProcessingVersions['sanitizer'],local=false):PreparedRow{
 const structured=profile!=='text-free/1',identity=profile===sourceSanitizer||profile===localSourceSanitizer||hasBankDescription(profile);
 const r=allowed(value,['ordinal','operationDate','postedDate','amountMinor','currency','direction','account','bankRefHmac',...(structured?['safeSource']:[]),...(identity?['descriptionHmac']:[]),...(local?['parser',...(profile===merchantSourceSanitizer?['counterpartyEvidence','transferAccounts','operationCurrency','operationAmountMinor']:[])]:[])]);
 if(r.transferAccounts!==undefined&&(!Array.isArray(r.transferAccounts)||r.transferAccounts.length>9||r.transferAccounts.some((v:unknown)=>{const p=allowed(v,['bank','kind','hmac']);return !legacyBankIds.some(b=>b===p.bank)||!aliasKinds.includes(p.kind as AliasKind)||!hmacValue(p.hmac);})))throw new ImportContractError();
 const ordinal=count(r.ordinal,1),operationDate=rowDate(r.operationDate),postedDate=r.postedDate===null||r.postedDate===undefined?null:rowDate(r.postedDate),amountMinor=rowAmount(r.amountMinor);
 if(!r.account||typeof r.account!=='object'||Array.isArray(r.account))throw new InvalidRow('INVALID_ACCOUNT');
 const account=allowed(r.account,['kind','hmac']);
 if(r.currency!=='RUB')throw new InvalidRow('INVALID_CURRENCY');
 if(!aliasKinds.includes(account.kind as AliasKind))throw new InvalidRow('INVALID_ACCOUNT');
 if(!hmacValue(account.hmac)||r.bankRefHmac!==null&&r.bankRefHmac!==undefined&&!hmacValue(r.bankRefHmac))throw new InvalidRow('INVALID_PSEUDONYM');
 if(!['debit','credit','unknown'].includes(r.direction as string)||r.direction==='debit'&&BigInt(amountMinor)>=0n||r.direction==='credit'&&BigInt(amountMinor)<=0n)throw new InvalidRow('INVALID_DIRECTION');
 const native=Object.hasOwn(r,'operationCurrency')||Object.hasOwn(r,'operationAmountMinor')?validatedNativeMoney(r.operationCurrency,r.operationAmountMinor,amountMinor):null;
 if((Object.hasOwn(r,'operationCurrency')||Object.hasOwn(r,'operationAmountMinor'))&&!native)throw new ImportContractError();
 let safeSource:SafeSource|null=null;if(structured){try{safeSource=parseSafeSource(r.safeSource,amountMinor,profile as typeof sourceProfiles[number]);}catch{throw new ImportContractError();}}
 return {ordinal,operationDate,postedDate,amountMinor,currency:'RUB',...(native??{}),direction:r.direction as PreparedRow['direction'],account:{kind:account.kind as AliasKind,hmac:account.hmac},bankRefHmac:(r.bankRefHmac??null) as string|null,...(r.transferAccounts!==undefined?{transferAccounts:r.transferAccounts as PreparedRow['transferAccounts']}:{}),...(r.counterpartyEvidence!==undefined?{counterpartyEvidence:parseCounterpartyEvidence(r.counterpartyEvidence)}:{}),...(structured?{safeSource}:{}),...(identity?{descriptionHmac:r.descriptionHmac as string|null}:{}),...(local?{parser:r.parser as PreparedRow['parser']}:{})};
}

/** The server independently validates; invalid facts become technical issues, never zero/date guesses. */
export function validatePreparedBatch(input:unknown){
 const r=closed(input,['schemaVersion','versions','context','batchId','files']),v=closed(r.versions,Object.keys(versions));
 if(r.schemaVersion!==1||Object.entries(versions).some(([k,value])=>k==='adapter'?!adapterVersions.includes(v[k] as ProcessingVersions['adapter']):k==='sanitizer'?![versions.sanitizer,...sourceProfiles].includes(v[k] as ProcessingVersions['sanitizer']):k==='normalizer'?!normalizerVersions.includes(v[k] as ProcessingVersions['normalizer']):v[k]!==value))throw new ImportContractError();
 const structured=v.sanitizer!=='text-free/1',identity=v.sanitizer===sourceSanitizer||v.sanitizer===localSourceSanitizer||hasBankDescription(v.sanitizer);if(structured&&!((v.sanitizer===localSourceSanitizer||hasBankDescription(v.sanitizer))?v.adapter===localBankAdapter:identity?v.adapter==='bank-pdf/2':v.adapter==='bank-pdf/1'))throw new ImportContractError();
 const local=v.adapter===localBankAdapter;
 if(local&&!identity)throw new ImportContractError();
 const context=parseContext(r.context),batchId=id(r.batchId);
 if(!Array.isArray(r.files)||r.files.length<1||r.files.length>MAX_FILES)throw new ImportContractError();
 const fileIds=new Set<string>();let totalRows=0;
 const files=r.files.map(value=>{
  const f=allowed(value,['fileId','fileHmac','bank','rowsFound','status','error','rows','issues','statementPeriod','statementAccount','statementTotals']),fileId=id(f.fileId),rowsFound=count(f.rowsFound);
  if(['fileId','fileHmac','bank','rowsFound','status','error','rows','issues'].some(k=>!Object.hasOwn(f,k))||fileIds.has(fileId)||!hmacValue(f.fileHmac)||!validImportBank(f.bank)||!Array.isArray(f.rows)||!Array.isArray(f.issues))throw new ImportContractError();
  fileIds.add(fileId);totalRows+=rowsFound;if(totalRows>MAX_ROWS)throw new ImportContractError();
  const generic=f.rows.some(row=>row&&typeof row==='object'&&(row.parser==='generic-table/1'||row.parser==='generic-pdf/1'));
  const genericParser=generic?(f.rows[0] as Record<string,unknown>)?.parser:undefined;
  if(namedBank(f.bank)&&!generic||generic&&(!local||v.normalizer!=='strict-source/3'||v.sanitizer!==merchantSourceSanitizer||f.bank==='other'||f.status!=='prepared'||f.rows.length===0||f.issues.length||f.statementPeriod!==undefined||f.statementTotals!==undefined||f.statementAccount!==undefined))throw new ImportContractError();
  if(f.status==='blocked'){
   if(f.error!=='LOCAL_READ_FAILED'||f.rows.length||f.issues.length||f.statementPeriod!==undefined||f.statementAccount!==undefined||f.statementTotals!==undefined)throw new ImportContractError();
   return {fileId,fileHmac:f.fileHmac,bank:f.bank as Bank,rowsFound,status:'blocked' as const,error:'LOCAL_READ_FAILED' as const,rows:[],issues:[]} as PreparedFile;
  }
  if(f.status!=='prepared'||f.error!==null||rowsFound!==f.rows.length+f.issues.length||structured&&f.bank==='other')throw new ImportContractError();
  const seen=new Set<number>(),issues:RowIssue[]=[],rows:PreparedRow[]=[];
  const ordinal=(value:unknown)=>{const n=count(value,1,rowsFound);if(seen.has(n))throw new ImportContractError();seen.add(n);return n;};
  for(const value of f.issues){const i=closed(value,['ordinal','code']);if(!issueCodes.includes(i.code as IssueCode))throw new ImportContractError();issues.push({ordinal:ordinal(i.ordinal),code:i.code as IssueCode});}
  for(const value of f.rows){
   // Inspect field names even on an invalid row: never silently ignore a raw identifier/text field.
   const item=allowed(value,['ordinal','operationDate','postedDate','amountMinor','currency','direction','account','bankRefHmac',...(structured?['safeSource']:[]),...(identity?['descriptionHmac']:[]),...(local?['parser',...(v.sanitizer===merchantSourceSanitizer?['counterpartyEvidence','transferAccounts','operationCurrency','operationAmountMinor']:[])]:[])]),n=ordinal(item.ordinal);
   if(item.account&&typeof item.account==='object'&&!Array.isArray(item.account))allowed(item.account,['kind','hmac']);
   // Nested date fields also have a closed schema, including rows with a different invalid fact.
   for(const d of [item.operationDate,item.postedDate])if(d!==null&&typeof d==='object'&&!Array.isArray(d)){
    const date=d as Record<string,unknown>;if(Object.keys(date).some(k=>!["precision","date","instant",...(v.normalizer!=='strict-source/1'?['sourceOffsetMinutes']:[]),...(v.normalizer==='strict-source/3'?['time']:[])].includes(k)))throw new ImportContractError();
   }
   if((Object.hasOwn(item,'operationCurrency')||Object.hasOwn(item,'operationAmountMinor'))&&(v.normalizer!=='strict-source/3'||v.sanitizer!==merchantSourceSanitizer||typeof item.parser!=='string'||!item.parser.endsWith('-table/1')||!validatedNativeMoney(item.operationCurrency,item.operationAmountMinor,item.amountMinor)))throw new ImportContractError();
   if(Object.hasOwn(item,'transferAccounts')&&(v.normalizer!=='strict-source/3'||!Array.isArray(item.transferAccounts)||item.transferAccounts.length>9))throw new ImportContractError();
   if(Object.hasOwn(item,'counterpartyEvidence')){
    if(typeof item.parser!=='string'||!(item.parser.endsWith('-table/1')||v.normalizer==='strict-source/3'&&item.parser.endsWith('-pdf/3'))||item.direction==='unknown')throw new ImportContractError();
    parseCounterpartyEvidence(item.counterpartyEvidence);
   }
   if(structured){try{
    const source=parseSafeSource(item.safeSource,undefined,v.sanitizer as typeof sourceProfiles[number]);
    if(Object.hasOwn(item,'counterpartyEvidence')&&(!source||!['transfer_in','transfer_out'].includes(source.event)||v.normalizer!=='strict-source/3'&&ownTransferEvidence(source.details?.description??'')))throw new ImportContractError();
   }catch{throw new ImportContractError();}}
   if(generic&&(!['generic-table/1','generic-pdf/1'].includes(String(genericParser))||item.parser!==genericParser||item.bankRefHmac!==null||item.counterpartyEvidence!==undefined||item.transferAccounts!==undefined||item.operationCurrency!==undefined||item.operationAmountMinor!==undefined||item.postedDate!==null||!item.account||typeof item.account!=='object'||(item.account as Record<string,unknown>).kind!=='bank_account'))throw new ImportContractError();
   if(local&&(!localParserVersions.includes(item.parser as typeof localParserVersions[number])||!generic&&!(item.parser as string).startsWith(f.bank+'-')||(item.parser as string).includes('-ocr/')&&(item.safeSource!==null||item.descriptionHmac!==null||item.bankRefHmac!==null)))throw new ImportContractError();
   if(identity&&(!Object.hasOwn(item,'descriptionHmac')||item.descriptionHmac!==null&&!hmacValue(item.descriptionHmac)))throw new ImportContractError();
   try{rows.push(parseRow(item,v.sanitizer as ProcessingVersions['sanitizer'],local));}catch(error){if(!(error instanceof InvalidRow))throw error;issues.push({ordinal:n,code:error.code});}
  }
  if(generic&&(issues.length||new Set(rows.map(r=>r.account.hmac)).size!==1||rows.some(r=>r.direction==='unknown'&&BigInt(r.amountMinor)!==0n)))throw new ImportContractError();
  rows.sort((a,b)=>a.ordinal-b.ordinal);issues.sort((a,b)=>a.ordinal-b.ordinal);
  let statementPeriod:StatementPeriod|undefined;
  if(f.statementPeriod!==undefined){try{if(f.bank==='other'||rows.some(row=>row.parser?.includes('-ocr/')))throw new Error();statementPeriod=parseStatementPeriod(f.statementPeriod);}catch{throw new ImportContractError();}}
  let statementAccount:PreparedRow['account']|undefined;
  if(f.statementAccount!==undefined){
   const a=closed(f.statementAccount,['kind','hmac']);
   if(statementPeriod?.version!==statementPeriodVersion2||statementPeriod.basis==='unspecified'||statementPeriod.declaredRows!==0||rowsFound!==0||!['bank_account','bank_contract'].includes(a.kind as string)||!hmacValue(a.hmac)||f.bank==='other')throw new ImportContractError();
   statementAccount={kind:a.kind as AliasKind,hmac:a.hmac};
  }
  if(statementPeriod?.version===statementPeriodVersion2&&statementPeriod.declaredRows===0&&rowsFound===0&&!statementAccount)throw new ImportContractError();
  let statementTotals:StatementTotals|undefined;
  if(f.statementTotals!==undefined){
   try{if(!statementPeriod||f.bank==='other'||rows.some(row=>row.parser?.includes('-ocr/')))throw new Error();statementTotals=parseStatementTotals(f.statementTotals);}catch{throw new ImportContractError();}
  }
  return {fileId,fileHmac:f.fileHmac,bank:f.bank as Bank,rowsFound,status:'prepared' as const,error:null,rows,issues,...(statementPeriod?{statementPeriod}:{}),...(statementAccount?{statementAccount}:{}),...(statementTotals?{statementTotals}:{})};
 });
 const reportFiles=files.map(f=>({fileId:f.fileId,status:f.status,error:f.error,rowsFound:f.rowsFound,validRows:f.rows.length,rowsNotPrepared:f.rowsFound-f.rows.length,issues:f.issues}));
 const report={schemaVersion:1 as const,batchId,stage:'validation_only' as const,files:reportFiles,counts:{files:files.length,blockedFiles:files.filter(f=>f.status==='blocked').length,rowsFound:totalRows,validRows:files.reduce((n,f)=>n+f.rows.length,0),rowsNotPrepared:files.reduce((n,f)=>n+f.rowsFound-f.rows.length,0)}};
 return {batch:{schemaVersion:1 as const,versions:{...versions,normalizer:v.normalizer as ProcessingVersions['normalizer'],adapter:v.adapter as ProcessingVersions['adapter'],sanitizer:v.sanitizer as ProcessingVersions['sanitizer']},context,batchId,files},report};
}
