/** Root-issued, release-bound permission for one genuinely synthetic workspace.
 * Normal populated accounts never become eligible merely through an email,
 * merchant name or row count. The runtime cannot write the root permit. */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open} from 'node:fs/promises';
import type {PoolClient} from 'pg';
import {financeView} from './finance.ts';
import {stableJSON} from './finance-history.ts';
import {yandexCatalog} from './yandex-runtime.ts';
import {financialTimezonePreference} from './finance-profile.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';

export const acceptanceSealDirectory='/etc/cashneuro-analyzer-acceptance';
export const acceptanceSealPath=acceptanceSealDirectory+'/standard-ledger.json';
const version='cashneuro-standard-acceptance-seal/1' as const;
const goalVersion='cashneuro-goal-history-acceptance-seal/1' as const;
const creditVersion='cashneuro-credit-ledger-acceptance-seal/1' as const;
export type SealedDataSet='standard_ledger'|'goal_history'|'credit_ledger';
export function acceptanceSealPathFor(dataSet:SealedDataSet,userId?:string){
 const legacy=dataSet==='standard_ledger'?acceptanceSealPath:acceptanceSealDirectory+(dataSet==='goal_history'?'/goal-history.json':'/credit-ledger.json');
 return userId===undefined?legacy:legacy.slice(0,-5)+'-'+createHash('sha256').update(userId).digest('hex')+'.json';
}
const month=(now:Date)=>calendarDay(now,'Europe/Moscow').slice(0,7);
const hash=/^[a-f0-9]{64}$/u,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
type SealBase={sourceSha256:string;userId:string;generation:string;revision:string;snapshotSha256:string;labels:string[];expiresAt:string};
export type AcceptanceSeal=SealBase&({version:typeof version}|{version:typeof creditVersion}|{version:typeof goalVersion;anchorMonth:string});
export const sealDataSet=(seal:AcceptanceSeal):SealedDataSet=>seal.version===goalVersion?'goal_history':seal.version===creditVersion?'credit_ledger':'standard_ledger';
export type AcceptanceWorkspace={generation:string;revision:string;labels:string[];sealSha256:string}&({dataSet:'standard_ledger';workspaceTotal:20}|{dataSet:'credit_ledger';workspaceTotal:2}|{dataSet:'goal_history';workspaceTotal:9;anchorMonth:string});
export function parseAcceptanceSeal(raw:unknown):AcceptanceSeal{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('ACCEPTANCE_SEAL_INVALID');
 const x=raw as Record<string,unknown>,goal=x.version===goalVersion,keys=['version','sourceSha256','userId','generation','revision','snapshotSha256','labels','expiresAt',...(goal?['anchorMonth']:[])],count=goal?9:x.version===creditVersion?2:20;
 if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k))||x.version!==version&&x.version!==creditVersion&&!goal||goal&&(typeof x.anchorMonth!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])$/u.test(x.anchorMonth))||
  typeof x.sourceSha256!=='string'||!hash.test(x.sourceSha256)||typeof x.snapshotSha256!=='string'||!hash.test(x.snapshotSha256)||
  typeof x.userId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/u.test(x.userId)||typeof x.generation!=='string'||!uuid.test(x.generation)||
  typeof x.revision!=='string'||!/^(?:0|[1-9]\d{0,19})$/u.test(x.revision)||!Array.isArray(x.labels)||x.labels.length!==count||
  x.labels.some(v=>typeof v!=='string'||!uuid.test(v))||new Set(x.labels).size!==count||typeof x.expiresAt!=='string'||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(x.expiresAt)||!Number.isFinite(Date.parse(x.expiresAt)))throw Error('ACCEPTANCE_SEAL_INVALID');
 return x as AcceptanceSeal;
}
/** Only the dedicated root-owned path. ENOENT is ordinary unconfigured mode.
 * Malformed/unsafe files do not silently become permission to use data. */
export async function readAcceptanceSeal(dataSet:SealedDataSet,userId:string):Promise<AcceptanceSeal|undefined>{
 let directory;
 try{directory=await lstat(acceptanceSealDirectory);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}
 if(!directory.isDirectory()||directory.uid!==0||(directory.mode&0o022)!==0)throw Error('ACCEPTANCE_SEAL_DIRECTORY_DENIED');
 const scoped=acceptanceSealPathFor(dataSet,userId);
 for(const path of [scoped,acceptanceSealPathFor(dataSet)]){
  let fd;
  try{fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')continue;throw e;}
  try{
   const stat=await fd.stat();
   if(!stat.isFile()||stat.uid!==0||(stat.mode&0o022)!==0||stat.nlink!==1||stat.size>16384)throw Error('ACCEPTANCE_SEAL_FILE_DENIED');
   const parsed=parseAcceptanceSeal(JSON.parse(await fd.readFile('utf8')));
   if(sealDataSet(parsed)!==dataSet||path===scoped&&parsed.userId!==userId)throw Error('ACCEPTANCE_SEAL_INVALID');
   if(parsed.userId===userId)return parsed;
  }finally{await fd.close();}
 }
 return undefined;
}
const digest=(v:unknown)=>createHash('sha256').update(stableJSON(v)).digest('hex');
/** Bound the reads before projecting. All hashes and identifiers stay inside
 * Staging; the model receives only its ordinary authorized request/context. */
async function acceptanceSnapshot(db:PoolClient,userId:string,labels:readonly string[],dataSet:SealedDataSet,archiveMonths?:readonly string[]){
 const total=dataSet==='goal_history'?9:dataSet==='credit_ledger'?2:20,accountCount=dataSet==='goal_history'?1:2,budgetCount=dataSet==='standard_ledger'?2:0;
 if(labels.length!==total||new Set(labels).size!==total)return null;
 const count=(await db.query(`SELECT
  (SELECT count(*) FROM finance.transaction WHERE user_id=$1)::int AS transactions,
  (SELECT count(*) FROM finance.account WHERE user_id=$1)::int AS accounts,
  (SELECT count(*) FROM finance.budget WHERE user_id=$1)::int AS budgets,
  (SELECT count(*) FROM finance.obligation WHERE user_id=$1)::int AS obligations,
  (SELECT count(*) FROM finance.rule WHERE user_id=$1)::int AS rules,
  (SELECT count(*) FROM finance.counterparty WHERE user_id=$1)::int AS parties,
  (SELECT count(*) FROM finance.ingestion_batch WHERE user_id=$1)::int AS ingestions`,[userId])).rows[0];
 if(!count||count.transactions!==total||count.accounts!==accountCount||count.budgets!==budgetCount||count.obligations!==0||count.rules!==0||count.parties!==0||count.ingestions!==0)return null;
 const view=await financeView(db,userId);
 if(view.operationCount!==total||view.operations.length!==total||view.mergedAccounts.length||view.operationAliases.length||
  !view.operations.every(op=>labels.includes(op.id)))return null;
 if(archiveMonths){
  // Positive observed history, not merely three calendar names: the unchanged
  // December seed has three labelled operations in each claimed month.
  const observed=view.operations.map(op=>op.date.precision==='day'?op.date.date.slice(0,7):null);
  if(dataSet!=='goal_history'||archiveMonths.some(m=>observed.filter(v=>v===m).length!==3))return null;
 }
 const timezone=await financialTimezonePreference(db,userId);
 if(timezone.timezone!=='Europe/Moscow'||timezone.followsDevice)return null;
 const catalog=await yandexCatalog(db,userId,true);
 const budgets=(await db.query('SELECT * FROM finance.budget WHERE user_id=$1 ORDER BY id',[userId])).rows;
 if(budgets.length!==budgetCount)return null;
 return {generation:view.generation,revision:view.revision,snapshotSha256:digest({view,catalog,timezone,budgets})};
}
export async function makeAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,labels:string[],now=new Date()):Promise<AcceptanceSeal>{
 const snapshot=await acceptanceSnapshot(db,userId,labels,'standard_ledger');
 if(!snapshot)throw Error('ACCEPTANCE_STANDARD_DATASET_MISMATCH');
 return parseAcceptanceSeal({version,userId,sourceSha256,labels,...snapshot,expiresAt:new Date(now.getTime()+24*3600000).toISOString()});
}
export async function makeCreditAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,labels:string[],now=new Date()):Promise<AcceptanceSeal>{
 const snapshot=await acceptanceSnapshot(db,userId,labels,'credit_ledger');
 if(!snapshot)throw Error('ACCEPTANCE_CREDIT_DATASET_MISMATCH');
 return parseAcceptanceSeal({version:creditVersion,userId,sourceSha256,labels,...snapshot,expiresAt:new Date(now.getTime()+24*3600000).toISOString()});
}
export async function makeGoalHistoryAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,labels:string[],now=new Date()):Promise<AcceptanceSeal>{
 const snapshot=await acceptanceSnapshot(db,userId,labels,'goal_history');
 if(!snapshot)throw Error('ACCEPTANCE_GOAL_HISTORY_DATASET_MISMATCH');
 return parseAcceptanceSeal({version:goalVersion,userId,sourceSha256,labels,...snapshot,anchorMonth:month(now),expiresAt:new Date(now.getTime()+24*3600000).toISOString()});
}
export async function inspectAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,seal:AcceptanceSeal,now=new Date()):Promise<AcceptanceWorkspace|null>{
 if(seal.version===goalVersion&&seal.anchorMonth!==month(now))return null;
 if(seal.userId!==userId||seal.sourceSha256!==sourceSha256||Date.parse(seal.expiresAt)<=now.getTime()||Date.parse(seal.expiresAt)>now.getTime()+24*3600000)return null;
 const state=(await db.query('SELECT generation,revision FROM finance.workspace WHERE user_id=$1',[userId])).rows[0];
 if(state?.generation!==seal.generation||state?.revision!==seal.revision)return null;
 const snapshot=await acceptanceSnapshot(db,userId,seal.labels,sealDataSet(seal));
 if(!snapshot||snapshot.generation!==seal.generation||snapshot.revision!==seal.revision||snapshot.snapshotSha256!==seal.snapshotSha256)return null;
 const base={generation:seal.generation,revision:seal.revision,labels:[...seal.labels],sealSha256:digest(seal)};
 return seal.version===goalVersion?{...base,dataSet:'goal_history',workspaceTotal:9,anchorMonth:seal.anchorMonth}:seal.version===creditVersion?{...base,dataSet:'credit_ledger',workspaceTotal:2}:{...base,dataSet:'standard_ledger',workspaceTotal:20};
}

/** Historical content attestation, NOT a renewed ordinary seal. The caller must
 * separately possess a current date-bound targeted proof and exact spending grant.
 * No change to the original seal, no pretend clock and no new source of enrollment. */
export async function inspectPrismArchive(db:PoolClient,userId:string,source:string,read=readAcceptanceSeal){
 const seals=(await Promise.all((['standard_ledger','goal_history','credit_ledger'] as const).map(d=>read(d,userId)))).filter(s=>s!==undefined);
 const old=seals[0];if(seals.length!==1||old?.version!==goalVersion||old.userId!==userId||old.anchorMonth!=='2026-12'||!hash.test(source))return null;
 const s=await acceptanceSnapshot(db,userId,old.labels,'goal_history',['2026-09','2026-10','2026-11']);
 if(!s||s.generation!==old.generation||s.revision!==old.revision||s.snapshotSha256!==old.snapshotSha256)return null;
 return {dataSet:'goal_history' as const,sealSha256:digest({policy:'prism-december-2026',source,originalSeal:digest(old),from:'2026-09-01',through:'2026-11-30'})};
}
