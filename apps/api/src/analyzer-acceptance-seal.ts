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

export const acceptanceSealDirectory='/etc/cashneuro-analyzer-acceptance';
export const acceptanceSealPath=acceptanceSealDirectory+'/standard-ledger.json';
const version='cashneuro-standard-acceptance-seal/1' as const;
const hash=/^[a-f0-9]{64}$/u,uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/iu;
export type AcceptanceSeal={version:typeof version;sourceSha256:string;userId:string;generation:string;revision:string;snapshotSha256:string;labels:string[];expiresAt:string};
export type AcceptanceWorkspace={dataSet:'standard_ledger';generation:string;revision:string;workspaceTotal:20;labels:string[];sealSha256:string};
export function parseAcceptanceSeal(raw:unknown):AcceptanceSeal{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('ACCEPTANCE_SEAL_INVALID');
 const x=raw as Record<string,unknown>,keys=['version','sourceSha256','userId','generation','revision','snapshotSha256','labels','expiresAt'];
 if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k))||x.version!==version||
  typeof x.sourceSha256!=='string'||!hash.test(x.sourceSha256)||typeof x.snapshotSha256!=='string'||!hash.test(x.snapshotSha256)||
  typeof x.userId!=='string'||!/^[A-Za-z0-9_-]{1,256}$/u.test(x.userId)||typeof x.generation!=='string'||!uuid.test(x.generation)||
  typeof x.revision!=='string'||!/^(?:0|[1-9]\d{0,19})$/u.test(x.revision)||!Array.isArray(x.labels)||x.labels.length!==20||
  x.labels.some(v=>typeof v!=='string'||!uuid.test(v))||new Set(x.labels).size!==20||typeof x.expiresAt!=='string'||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(x.expiresAt)||!Number.isFinite(Date.parse(x.expiresAt)))throw Error('ACCEPTANCE_SEAL_INVALID');
 return x as AcceptanceSeal;
}
/** Only the dedicated root-owned path. ENOENT is ordinary unconfigured mode.
 * Malformed/unsafe files do not silently become permission to use data. */
export async function readAcceptanceSeal():Promise<AcceptanceSeal|undefined>{
 let directory;
 try{directory=await lstat(acceptanceSealDirectory);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}
 if(!directory.isDirectory()||directory.uid!==0||(directory.mode&0o022)!==0)throw Error('ACCEPTANCE_SEAL_DIRECTORY_DENIED');
 let fd;
 try{fd=await open(acceptanceSealPath,constants.O_RDONLY|constants.O_NOFOLLOW);}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return undefined;throw e;}
 try{
  const stat=await fd.stat();
  if(!stat.isFile()||stat.uid!==0||(stat.mode&0o022)!==0||stat.nlink!==1||stat.size>16384)throw Error('ACCEPTANCE_SEAL_FILE_DENIED');
  return parseAcceptanceSeal(JSON.parse(await fd.readFile('utf8')));
 }finally{await fd.close();}
}
const digest=(v:unknown)=>createHash('sha256').update(stableJSON(v)).digest('hex');
/** Bound the reads before projecting. All hashes and identifiers stay inside
 * Staging; the model receives only its ordinary authorized request/context. */
async function standardSnapshot(db:PoolClient,userId:string,labels:readonly string[]){
 const count=(await db.query(`SELECT
  (SELECT count(*) FROM finance.transaction WHERE user_id=$1)::int AS transactions,
  (SELECT count(*) FROM finance.account WHERE user_id=$1)::int AS accounts,
  (SELECT count(*) FROM finance.budget WHERE user_id=$1)::int AS budgets,
  (SELECT count(*) FROM finance.obligation WHERE user_id=$1)::int AS obligations,
  (SELECT count(*) FROM finance.rule WHERE user_id=$1)::int AS rules,
  (SELECT count(*) FROM finance.counterparty WHERE user_id=$1)::int AS parties,
  (SELECT count(*) FROM finance.ingestion_batch WHERE user_id=$1)::int AS ingestions`,[userId])).rows[0];
 if(!count||count.transactions!==20||count.accounts!==2||count.budgets!==2||count.obligations!==0||count.rules!==0||count.parties!==0||count.ingestions!==0)return null;
 const view=await financeView(db,userId);
 if(view.operationCount!==20||view.operations.length!==20||view.mergedAccounts.length||view.operationAliases.length||
  !view.operations.every(op=>labels.includes(op.id)))return null;
 const timezone=await financialTimezonePreference(db,userId);
 if(timezone.timezone!=='Europe/Moscow'||timezone.followsDevice)return null;
 const catalog=await yandexCatalog(db,userId,true);
 const budgets=(await db.query('SELECT * FROM finance.budget WHERE user_id=$1 ORDER BY id',[userId])).rows;
 if(budgets.length!==2)return null;
 return {generation:view.generation,revision:view.revision,snapshotSha256:digest({view,catalog,timezone,budgets})};
}
export async function makeAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,labels:string[],now=new Date()):Promise<AcceptanceSeal>{
 const snapshot=await standardSnapshot(db,userId,labels);
 if(!snapshot)throw Error('ACCEPTANCE_STANDARD_DATASET_MISMATCH');
 return parseAcceptanceSeal({version,userId,sourceSha256,labels,...snapshot,expiresAt:new Date(now.getTime()+24*3600000).toISOString()});
}
export async function inspectAcceptanceSeal(db:PoolClient,userId:string,sourceSha256:string,seal:AcceptanceSeal,now=new Date()):Promise<AcceptanceWorkspace|null>{
 if(seal.userId!==userId||seal.sourceSha256!==sourceSha256||Date.parse(seal.expiresAt)<=now.getTime()||Date.parse(seal.expiresAt)>now.getTime()+24*3600000)return null;
 const state=(await db.query('SELECT generation,revision FROM finance.workspace WHERE user_id=$1',[userId])).rows[0];
 if(state?.generation!==seal.generation||state?.revision!==seal.revision)return null;
 const snapshot=await standardSnapshot(db,userId,seal.labels);
 if(!snapshot||snapshot.generation!==seal.generation||snapshot.revision!==seal.revision||snapshot.snapshotSha256!==seal.snapshotSha256)return null;
 return {dataSet:'standard_ledger',generation:seal.generation,revision:seal.revision,workspaceTotal:20,labels:[...seal.labels],sealSha256:digest(seal)};
}
