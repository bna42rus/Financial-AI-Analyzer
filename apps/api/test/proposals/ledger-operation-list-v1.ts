// DRAFT acceptance model. Imported only by its pure proposal test. None of
// these checks authenticates a real publication or grants a ledger read.
import {isDeepStrictEqual as same} from 'node:util';
export const draftChoiceVersion='cashneuro-draft-ledger-output-choice/1' as const;
export const draftRowsVersion='cashneuro-draft-ledger-operation-list/1' as const;
export const choiceLifetimeMs=15*60*1000,maxWindowDays=366,maxRows=50,maxDependencies=1000;
type Metric='expenses'|'income';
type Choice='total'|'rows';
type Scope=Readonly<{
 ownerId:string;generation:string;chatId:string;chatEpoch:string;timezone:string;
 dataRevision:string;accessRevision:string;erasureRevision:string;globalRevision:string;
 globalSnapshotDigest:string;accountsDigest:string;registryDigest:string;policyDigest:string;
 kind:'unfiltered_owned_workspace';
}>;
type Window=Readonly<{axis:'operation_date';start:string;end:string}>;
type Selector=Readonly<{metric:Metric;window:Window}>;
export type DraftPending=Readonly<{
 version:typeof draftChoiceVersion;questionId:string;sourceDigest:string;scope:Scope;selector:Selector;
 choices:readonly ['total','rows'];openedAt:string;expiresAt:string;
}>;
type PrivateRow=Readonly<{operationId:string;day:string;contributionMinor:string}>;
type Dependencies=Readonly<{transactionIds:readonly string[];fileIds:readonly string[]}>;
export type DraftCompleteSelection=Readonly<{
 scope:Scope;selector:Selector;cutoff:string;sourceExpiresAt:string;
 quality:'complete_operation_window';coverageAccountsDigest:string;manifestDigest:string;populationIds:readonly string[];
 coverageFileIds:readonly string[];linkedTransactionIds:readonly string[];linkedFileIds:readonly string[];
 rows:readonly PrivateRow[];independentTotalMinor:string;
}>;
type LockedContext=Readonly<{scope:Scope;now:string;authorized:boolean}>;
type LockedChoice=LockedContext&Readonly<{activeHeadId:string;verifySignedActiveQuestion:(p:DraftPending)=>boolean}>;
type LockedSelection=LockedContext&Readonly<{selector:Selector;verifySameSnapshotEvidence:(e:DraftCompleteSelection)=>boolean}>;
const scopeKeys=['ownerId','generation','chatId','chatEpoch','timezone','dataRevision','accessRevision','erasureRevision','globalRevision',
 'globalSnapshotDigest','accountsDigest','registryDigest','policyDigest','kind'] as const;
const pendingKeys=['version','questionId','sourceDigest','scope','selector','choices','openedAt','expiresAt'] as const;
const observationKeys=['scope','selector','cutoff','sourceExpiresAt','quality','coverageAccountsDigest','manifestDigest',
 'populationIds','coverageFileIds','linkedTransactionIds','linkedFileIds','rows','independentTotalMinor'] as const;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u;
const revision=/^(?:0|[1-9][0-9]{0,18})$(?![\s\S])/u;
const identifier=/^[a-zA-Z0-9_-]{1,256}$(?![\s\S])/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const dayPattern=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;
const money=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const aggregate=/^(?:0|-?[1-9][0-9]{0,25})$(?![\s\S])/u;
const dayMs=86_400_000;
const matches=(x:unknown,p:RegExp):x is string=>typeof x==='string'&&p.test(x);
const keys=(x:unknown,names:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===names.length&&names.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
function array(x:unknown,max:number):x is readonly unknown[]{
 if(!Array.isArray(x)||x.length>max||Reflect.ownKeys(x).length!==x.length+1)return false;
 for(let i=0;i<x.length;i++){const d=Object.getOwnPropertyDescriptor(x,String(i));if(!d?.enumerable||!Object.hasOwn(d,'value'))return false;}
 return true;
}
function time(x:unknown){
 if(typeof x!=='string'||x.length!==24)return null;
 const n=Date.parse(x);return Number.isFinite(n)&&new Date(n).toISOString()===x?n:null;
}
function day(x:unknown):x is string{return matches(x,dayPattern)&&time(x+'T00:00:00.000Z')!==null;}
function localDay(at:number,timezone:string){
 try{
  const parts=new Intl.DateTimeFormat('en-CA-u-ca-iso8601-nu-latn',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(at));
  const field=(k:string)=>parts.find(p=>p.type===k)?.value;
  const d=field('year')?.padStart(4,'0')+'-'+field('month')+'-'+field('day');return day(d)?d:null;
 }catch{return null;}
}
function scope(x:unknown):x is Scope{
 return keys(x,scopeKeys)&&x.kind==='unfiltered_owned_workspace'&&matches(x.ownerId,identifier)&&['generation','chatId','chatEpoch'].every(k=>matches(x[k],uuid))&&
  ['dataRevision','accessRevision','erasureRevision','globalRevision'].every(k=>matches(x[k],revision)&&BigInt(x[k])<=9223372036854775807n)&&
  ['globalSnapshotDigest','accountsDigest','registryDigest','policyDigest'].every(k=>matches(x[k],hex))&&
  typeof x.timezone==='string'&&x.timezone.length<=64&&localDay(0,x.timezone)!==null;
}
const sameScope=(a:Scope,b:Scope)=>scope(a)&&scope(b)&&scopeKeys.every(k=>a[k]===b[k]);
function selector(x:unknown,at:number,basis:Scope):x is Selector{
 const today=localDay(at,basis.timezone);
 if(!today||!keys(x,['metric','window'])||(x.metric!=='expenses'&&x.metric!=='income')||
  !keys(x.window,['axis','start','end'])||x.window.axis!=='operation_date'||!day(x.window.start)||!day(x.window.end))return false;
 const {start,end}=x.window;
 return start<end&&end<=today&&(Date.parse(end)-Date.parse(start))/dayMs<=maxWindowDays;
}
const sameSelector=(a:Selector,b:Selector)=>a.metric===b.metric&&a.window.axis===b.window.axis&&
 a.window.start===b.window.start&&a.window.end===b.window.end;
const orderedIds=(x:unknown,max=maxDependencies):x is readonly string[]=>array(x,max)&&
 x.every((id,i)=>matches(id,uuid)&&(i===0||typeof x[i-1]==='string'&&x[i-1]!<id));
const union=(a:readonly string[],b:readonly string[])=>[...new Set([...a,...b])].sort();
const equalIds=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((id,i)=>id===b[i]);

// Observation of source wording in this design fixture, not a recognizer
// installed in C04. A full new utterance must go through its own source path.
function standaloneChoice(original:string):Choice|null{
 if(original.length>64||/[\r\n\v\f\p{Cf}]/u.test(original))return null;
 if(/^[ \t\u00a0\u202f]*(?:общ(ая|ую)[ \t\u00a0\u202f]+)?сумм[ау][.!?]?[ \t\u00a0\u202f]*$/iu.test(original))return 'total';
 if(/^[ \t\u00a0\u202f]*список(?:[ \t\u00a0\u202f]+операций)?[.!?]?[ \t\u00a0\u202f]*$/iu.test(original))return 'rows';
 return null;
}

/** A verified choice reconstructs only selector metadata. Each call models
 * one observation under chat lock. No calculation, reservation or consume. */
export function draftResolveOutputChoice(p:unknown,original:string,parentId:string,current:LockedChoice){
 const now=time(current.now),choice=standaloneChoice(original);
 if(now===null||!choice||!current.authorized||!keys(p,pendingKeys)||p.version!==draftChoiceVersion||
  !matches(p.questionId,uuid)||p.questionId!==parentId||p.questionId!==current.activeHeadId||!matches(p.sourceDigest,hex)||
  !scope(p.scope)||!sameScope(p.scope,current.scope)||!array(p.choices,2)||p.choices.length!==2||
  p.choices[0]!=='total'||p.choices[1]!=='rows')return null;
 const opened=time(p.openedAt),expires=time(p.expiresAt);
 if(opened===null||expires===null||now<opened||now>=expires||expires-opened!==choiceLifetimeMs||
  !selector(p.selector,opened,p.scope)||!current.verifySignedActiveQuestion(p as DraftPending))return null;
 return {version:draftChoiceVersion,choice,parentId,selector:p.selector};
}

/** Recheck the same typed selector, live proof and exact lineage before
 * projecting. The attestation callback stands for independently authenticated
 * C09 and C10 inputs; it is not replaceable by caller-supplied flags/digests. */
export function draftProjectOperationList(e:unknown,attached:unknown,current:LockedSelection){
 const now=time(current.now);
 if(now===null||!current.authorized||!keys(e,observationKeys)||!scope(e.scope)||!sameScope(e.scope,current.scope)||
  !selector(e.selector,now,e.scope)||!selector(current.selector,now,current.scope)||!sameSelector(e.selector,current.selector)||
  e.quality!=='complete_operation_window'||e.coverageAccountsDigest!==e.scope.accountsDigest||!matches(e.manifestDigest,hex)||
  !orderedIds(e.populationIds,maxRows)||!orderedIds(e.coverageFileIds)||!e.coverageFileIds.length||!orderedIds(e.linkedTransactionIds)||
  !orderedIds(e.linkedFileIds)||!array(e.rows,maxRows)||e.rows.length!==e.populationIds.length||
  !matches(e.independentTotalMinor,aggregate)||!keys(attached,['transactionIds','fileIds'])||!orderedIds(attached.transactionIds)||!orderedIds(attached.fileIds)||
  !equalIds(attached.transactionIds,union(e.populationIds,e.linkedTransactionIds))||!equalIds(attached.fileIds,union(e.coverageFileIds,e.linkedFileIds)))return null;
 const cutoff=time(e.cutoff),expires=time(e.sourceExpiresAt);
 if(cutoff===null||expires===null||cutoff>now||now>=expires||!selector(e.selector,cutoff,e.scope)||
  !current.verifySameSnapshotEvidence(e as DraftCompleteSelection))return null;
 const result:{day:string;contributionMinor:string}[]=[],seen=new Set<string>(),population=new Set(e.populationIds);
 const {start,end}=e.selector.window;
 let sum=0n;
 for(const row of e.rows){
  if(!keys(row,['operationId','day','contributionMinor'])||!matches(row.operationId,uuid)||!population.has(row.operationId)||
   seen.has(row.operationId)||!day(row.day)||row.day<start||row.day>=end||!matches(row.contributionMinor,money))return null;
  seen.add(row.operationId);sum+=BigInt(row.contributionMinor);
  result.push({day:row.day,contributionMinor:row.contributionMinor});
 }
 if(sum.toString()!==e.independentTotalMinor)return null;
 result.sort((a,b)=>a.day>b.day?-1:a.day<b.day?1:BigInt(a.contributionMinor)<BigInt(b.contributionMinor)?-1:a.contributionMinor===b.contributionMinor?0:1);
 return {version:draftRowsVersion,metric:e.selector.metric,from:start,through:new Date(Date.parse(end)-dayMs).toISOString().slice(0,10),rows:result};
}

/** Idempotency below models the post-verification display fence, not the
 * atomic journal. Commit must bind the choice, request bytes and active
 * parent once in the same transaction. Replay checks active *answer* here. */
type SavedList=Readonly<{requestId:string;requestDigest:string;answerId:string;scope:Scope;manifestDigest:string;publicProjection:unknown}>;
export function draftCanReplayList(saved:SavedList,repeat:Readonly<{requestId:string;requestDigest:string}>,
 current:LockedSelection&Readonly<{activeAnswerId:string;verifySignedResult:(s:SavedList)=>boolean}>,evidence:unknown,attached:unknown){
 if(!current.authorized||!matches(saved.requestId,uuid)||!matches(saved.requestDigest,hex)||!matches(saved.answerId,uuid)||
  !matches(saved.manifestDigest,hex)||!keys(evidence,observationKeys)||saved.manifestDigest!==evidence.manifestDigest||
  saved.answerId!==current.activeAnswerId||saved.requestId!==repeat.requestId||saved.requestDigest!==repeat.requestDigest||
  !sameScope(saved.scope,current.scope)||!current.verifySignedResult(saved))return false;
 const reconstructed=draftProjectOperationList(evidence,attached,current);
 return reconstructed!==null&&same(reconstructed,saved.publicProjection);
}
