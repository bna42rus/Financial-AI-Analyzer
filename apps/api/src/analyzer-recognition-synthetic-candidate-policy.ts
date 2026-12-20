import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {assertRecognitionLocalComposition,isRecognitionLocalDatabase,recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';
import {recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import {isRecognitionCheckpoint,pgRevision,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import type {Config} from './types.ts';

import {recognitionSyntheticCandidateVersion} from './analyzer-recognition-deterministic-runtime.ts';
import {inspectSyntheticCreditDataset,readSyntheticCreditDataset} from './analyzer-recognition-synthetic-credit-dataset.ts';
const policy='synthetic_empty_workspace_only',creditPolicy='synthetic_approved_s_c_credit_only',modelPolicy='disabled';
const denied=():never=>{throw new TypeError('ANALYZER_SYNTHETIC_CANDIDATE_DENIED');};
const digest=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/u.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:v,mac:'0'.repeat(64)});
// The existing disposable CI cluster uses 55432; local isolated runs use
// 56xxx. The selected port must still equal the actual role connection.
const port=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&(v===55432||(v>=56000&&v<=56999));
const exact=(value:unknown,keys:readonly string[])=>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return denied();
 return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(value,k);
  if(!d?.enumerable||!Object.hasOwn(d,'value'))return denied();return [k,d.value];}));
};
const artifacts=(v:unknown)=>{
 const {revision,tree,sourceSha256}=exact(v,['revision','tree','sourceSha256']);
 if(!digest(revision,40)||!digest(tree,40)||!digest(sourceSha256,64))return denied();
 return {revision,tree,sourceSha256};
};

/** This prototype loads nothing from production startup or environment. Local
 * branch/contents are facts to compare, not delegated approval to deploy. */
export async function inspectSyntheticCandidateArtifact(){
 const cwd=fileURLToPath(new URL('../../../',import.meta.url));
 const git=(...args:string[])=>execFileSync('git',['--no-optional-locks',...args],{cwd,encoding:'utf8',timeout:4500,maxBuffer:64000,stdio:['ignore','pipe','ignore']}).trim();
 const pair=()=>({revision:git('rev-parse','--verify','HEAD'),tree:git('rev-parse','--verify','HEAD^{tree}')});
 const clean=()=>git('status','--porcelain=v1','--untracked-files=normal')==='';
 try{
  const first=pair();if(!clean())return denied();
  const {sourceSha256}=await assistantRuntimeManifest();
  if(!same(first,pair())||!clean())return denied();return artifacts({...first,sourceSha256});
 }catch{return denied();}
}

export function assertSyntheticCandidateComposition(config:Config){
 // The local composition check also refuses providers, payments, KMS,
 // alternate task/legacy flags and non-loopback origins independently.
 if(config.environment!=='test')return denied();
 assertRecognitionLocalComposition(config);
}
export function readSyntheticCandidateSettings(raw:unknown,nowMs=Date.now()){
 const credit=!!raw&&typeof raw==='object'&&Object.getOwnPropertyDescriptor(raw,'policy')?.value===creditPolicy;
 const x=exact(raw,['version','policy','modelPolicy','artifact','database','owner','permitId','validUntilMs',...(credit?['dataset']:[])]);
 const a=artifacts(x.artifact),db=exact(x.database,['name','port']);
 const o=exact(x.owner,['id','generation','dataRevision','accessRevision']);
 if(x.version!==recognitionSyntheticCandidateVersion||x.policy!==(credit?creditPolicy:policy)||x.modelPolicy!==modelPolicy||
  !isRecognitionLocalDatabase(db.name)||!port(db.port)||!uuid(x.permitId)||typeof x.validUntilMs!=='number'||
  !Number.isSafeInteger(x.validUntilMs)||x.validUntilMs<=nowMs||x.validUntilMs>nowMs+86_400_000||
  typeof o.id!=='string'||!o.id.startsWith('synthetic-recognition-candidate-')||!uuid(o.id.slice('synthetic-recognition-candidate-'.length))||
  !uuid(o.generation)||!pgRevision(o.dataRevision)||!pgRevision(o.accessRevision))return denied();
 const base={version:recognitionSyntheticCandidateVersion,modelPolicy,artifact:Object.freeze(a),database:Object.freeze({name:db.name,port:db.port}),
  owner:Object.freeze({id:o.id,generation:o.generation,dataRevision:o.dataRevision,accessRevision:o.accessRevision}),
  permitId:x.permitId,validUntilMs:x.validUntilMs} as const;
 return credit?Object.freeze({...base,policy:creditPolicy,dataset:readSyntheticCreditDataset(x.dataset)}):Object.freeze({...base,policy});
}
export type SyntheticCandidateSettings=ReturnType<typeof readSyntheticCandidateSettings>;

/** Same auth transaction and RLS context as C10. An empty workspace and the
 * two-operation approved S-C proof are separate policies; neither attests an
 * exact statement history or grants access to ordinary accounts. */
export async function verifySyntheticCandidateOwner(db:PoolClient,p:SyntheticCandidateSettings,userId:string){
 if(userId!==p.owner.id||Date.now()>=p.validUntilMs)return false;
 // A ledger permit verifies scope and physical source rows in one snapshot.
 if(p.policy===creditPolicy)return await inspectSyntheticCreditDataset(db,userId,p.dataset.identities,p)===p.dataset.snapshotSha256&&Date.now()<p.validUntilMs;
 const result=await db.query<{ok:boolean}>(`SELECT current_database()=$2 AND inet_server_port()=$3
  AND current_user='finance_api' AND session_user='finance_api' AND current_setting('app.user_id',true)=$1
  AND ${recognitionLocalConnectionSql}
  AND w.generation::text=$4 AND w.revision::text=$5 AND s.epoch::text=$6 AND s.status='active'
  AND NOT EXISTS (SELECT 1 FROM finance.account WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.transaction WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.source_observation WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.rule WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.counterparty WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.payment_plan_series WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.budget WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.obligation WHERE user_id=$1) AS ok
  FROM finance.workspace w JOIN identity.security_state s USING(user_id) WHERE w.user_id=$1`,
  [userId,p.database.name,p.database.port,p.owner.generation,p.owner.dataRevision,p.owner.accessRevision]);
 return result.rowCount===1&&result.rows[0]?.ok===true&&Date.now()<p.validUntilMs;
}
export function syntheticCandidateNamespace(p:SyntheticCandidateSettings){
 // Only the digest enters the private signed receipt. No allowlist or source
 // inspection is returned to the browser or delegated to a model.
 return recognitionDigest({settings:p,registry:recognitionWire.registryHash,plan:recognitionWire.planHash,
  semantic:recognitionWire.semanticHash,prompt:recognitionWire.promptHash,bytePolicy:recognitionWire.bytePolicy});
}
