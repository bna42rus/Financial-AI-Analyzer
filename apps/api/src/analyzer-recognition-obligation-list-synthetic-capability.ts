import { isDeepStrictEqual as same } from 'node:util';
import type { Pool,PoolClient } from 'pg';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { isRecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import type { RecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import { isVerifiedRecognitionPlannedObligationReplay } from './analyzer-recognition-obligation-list-replay.ts';
import type { VerifiedRecognitionPlannedObligationReplay } from './analyzer-recognition-obligation-list-replay.ts';

type DbStamp={database:string;oid:string;started:string};
export type SyntheticPlannedObligationCapability=Readonly<{readonly purpose:'synthetic-planned-obligation/1'}>;
type Candidate=Readonly<{head:RecognitionCheckpoint;fingerprint:string;token:string}>;
type Issued={pool:Pool;socket:string;scope:Readonly<TaskScope>;requestId:string;stamp:DbStamp;open:()=>boolean;
 candidate?:Candidate;confirmed:boolean};
const issued=new WeakMap<SyntheticPlannedObligationCapability,Issued>();
const fixturePools=new WeakSet<Pool>(), sealedPools=new WeakMap<Pool,Issued>();
const digest=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const exactId=(id:unknown)=>{try{return typeof id==='string'&&id.length===36&&uuid(id)===id;}catch{return false;}};
function matchesSocket(pool:Pool,socket:string,database:string){
 const options=pool.options;
 return options?.host===socket&&options.database===database&&options.connectionString===undefined&&
  options.stream===undefined&&options.Client===undefined;
}
const isOpen=(e:Issued,pool:Pool,scope:Readonly<TaskScope>)=>
 e.open()&&e.pool===pool&&same(scope,e.scope)&&matchesSocket(pool,e.socket,e.stamp.database);
async function stamp(db:Pick<Pool,'query'>|PoolClient):Promise<DbStamp|null>{
 const {rows}=await db.query<DbStamp>(`SELECT current_database() AS database,oid::text AS oid,
  pg_postmaster_start_time()::text AS started
  FROM pg_catalog.pg_database WHERE datname=current_database() AND current_user='finance_api'
  AND inet_server_addr() IS NULL AND inet_client_addr() IS NULL
  AND current_setting('server_version_num') ~ '^18[0-9]{4}$'`);
 return rows.length===1?rows[0]!:null;
}

/** Internal test setup only: the existing private-socket PG bootstrap calls
 * this once immediately after applying migrations to a fresh random database.
 * Nothing in a receipt/DB archive mints the opaque object. A restart, copied
 * object, different database/connection/scope, or teardown retires authority.
 * This is not a restoration gate on a restored or real deployment. */
export async function createSyntheticPlannedObligationFixture(pool:Pool,privateSocket:string,database:string){
 // The fixture owner already verified that the postmaster listens only on
 // this private socket. Its directory setting is intentionally not readable
 // by finance_api. Bind the runtime pool and the observed local postmaster.
 if(fixturePools.has(pool)||!/^finance_security_test_[a-f0-9]{16}$/u.test(database)||!privateSocket.startsWith('/')||
   !matchesSocket(pool,privateSocket,database))return null;
 const pinned=await stamp(pool);
 if(fixturePools.has(pool)||pinned?.database!==database||!pinned.started||!pinned.oid)return null;
 fixturePools.add(pool);
 let open=true,minted=false;
 return Object.freeze({
  seal(scope:Readonly<TaskScope>,requestId:string):SyntheticPlannedObligationCapability|null{
   if(!open||minted||!matchesSocket(pool,privateSocket,database)||!exactId(requestId)||!exactId(scope.chatId)||!exactId(scope.chatEpoch)||!exactId(scope.generation)||
    typeof scope.ownerId!=='string'||!scope.ownerId.length||scope.ownerId.length>256||/[\x00-\x1f\x7f]/u.test(scope.ownerId))return null;
   const cap=Object.freeze({purpose:'synthetic-planned-obligation/1' as const});minted=true;
   const e={pool,socket:privateSocket,scope:Object.freeze({...scope}),requestId,stamp:pinned,open:()=>open,confirmed:false};
   issued.set(cap,e);sealedPools.set(pool,e);return cap;
  },
  retire(){open=false;},
 });
}
function forRequest(value:SyntheticPlannedObligationCapability|undefined,pool:Pool,scope:Readonly<TaskScope>,requestId:string){
 const e=value&&issued.get(value);
 return e&&isOpen(e,pool,scope)&&requestId===e.requestId?e:null;
}
export async function verifySyntheticPlannedObligationCapability(value:SyntheticPlannedObligationCapability|undefined,
 pool:Pool,db:PoolClient,scope:Readonly<TaskScope>,requestId:string,head?:RecognitionCheckpoint){
 const e=forRequest(value,pool,scope,requestId);
 return !!e&&(!head||same(e.candidate?.head,head))&&same(await stamp(db),e.stamp)&&isOpen(e,pool,scope);
}

/** A different request cannot close the valid original same-basis slot merely
 * because its own HTTP request did not carry the original test runtime. */
export async function activeSyntheticPlannedObligationRequest(pool:Pool,db:PoolClient,scope:Readonly<TaskScope>){
 const e=sealedPools.get(pool);
 return e&&isOpen(e,pool,scope)&&same(await stamp(db),e.stamp)&&isOpen(e,pool,scope)?e.requestId:null;
}

/** Record only the expected redacted checkpoint of this process's exact
 * original dispatch. Called after the guarded live-lease transition has
 * succeeded inside its transaction but BEFORE COMMIT acknowledgement.
 * A replacement is only an exact retry of that fingerprint with a new lease;
 * the store can reach this call only for a pristine pending same-ID row. */
export function expectSyntheticPlannedObligationCommit(value:SyntheticPlannedObligationCapability|undefined,
 pool:Pool,scope:Readonly<TaskScope>,requestId:string,head:RecognitionCheckpoint,fingerprint:string,token:string){
 const e=forRequest(value,pool,scope,requestId);
 if(!e||e.confirmed||!isRecognitionCheckpoint(head)||head.head!==requestId||!digest(fingerprint)||!exactId(token)||
  e.candidate&&(e.candidate.fingerprint!==fingerprint||e.candidate.token===token))return false;
 e.candidate=Object.freeze({head:Object.freeze({...head}),fingerprint,token});return true;
}
export function acknowledgeSyntheticPlannedObligationCommit(value:SyntheticPlannedObligationCapability|undefined,
 pool:Pool,scope:Readonly<TaskScope>,requestId:string,head:RecognitionCheckpoint,token:string){
 const e=forRequest(value,pool,scope,requestId);
 if(!e||e.confirmed||e.candidate?.token!==token||!same(e.candidate?.head,head))return false;
 e.confirmed=true;return true;
}

/** The early current-head check only permits attempting validation. It cannot
 * confirm the provisional candidate. Only the reader's temporary witness
 * after durable C10, cleared lease, live scope and financial read can do so. */
export async function confirmSyntheticPlannedObligationReplay(value:SyntheticPlannedObligationCapability|undefined,
 pool:Pool,db:PoolClient,scope:Readonly<TaskScope>,requestId:string,proof:VerifiedRecognitionPlannedObligationReplay){
 const e=forRequest(value,pool,scope,requestId),expected=e?.candidate;
 if(!e||!expected||!isVerifiedRecognitionPlannedObligationReplay(proof,db,scope)||
  !same(expected.head,proof.head)||expected.fingerprint!==proof.requestFingerprint||
  !same(await stamp(db),e.stamp)||!isOpen(e,pool,scope)||e.candidate!==expected||
  !isVerifiedRecognitionPlannedObligationReplay(proof,db,scope))return false;
 e.confirmed=true;return true;
}
