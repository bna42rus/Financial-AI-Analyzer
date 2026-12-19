import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {metricAmount,metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import type {Account,BankDate,Graph,Operation,Semantics} from '../../../packages/finance-core/src/model.ts';
import {recognitionObservedPrefixMaxDays} from './analyzer-recognition-read-contract.ts';

type Scope=Readonly<{
 ownerId:string;generation:string;dataRevision:string;configRevision:string;accessRevision:string;
 timezone:string;from:string;
}>;
type Unavailable='scope_unverified'|'calendar_unverified'|'workspace_limit'|'source_unverified'|
 'unsafe_financial_dependency'|'no_nonzero_observation';
type Window=Readonly<{timezone:string;from:string;through:string;start:string;asOf:string}>;
type Result=Readonly<{status:'unavailable';reason:Unavailable;unprovedTimeCount?:number}>|
 Readonly<{status:'partial';source:'owned_ordinary_expenses';window:Window;totalMinor:string;count:number;
  unprovedTimeCount:number;referenceEligible:false;coverage:'unverified';
  /** Private computation witness; not a publishable DTO or RLS grant. */
  contributorIds:readonly string[];digest:string}>;
const day=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/u,revision=/^(?:0|[1-9][0-9]{0,18})$/u;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,limit=1000,dayMs=86_400_000;
const inst=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/u;
const unavailable=(reason:Unavailable,unprovedTimeCount?:number):Result=>Object.freeze({
 status:'unavailable',reason,...(unprovedTimeCount===undefined?{}:{unprovedTimeCount}),
});
const validInstant=(s:string)=>inst.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const validDay=(s:string)=>day.test(s)&&validInstant(s+'T00:00:00.000Z');
function wallClock(zone:string){
 const format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',era:'short',
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 return (date:number)=>{
  const p=Object.fromEntries(format.formatToParts(new Date(date)).map(x=>[x.type,x.value]));
  return p.era==='AD'?p.year!.padStart(4,'0')+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second:null;
 };
}
/** Verify the current IANA start independently of the DB's default choice
 * for midnight in DST folds/gaps. Accept exactly one round trip. */
export function proveRecognitionObservedPrefixWindow(scope:Readonly<{timezone:string;from:string;asOf:string}>,
 pgDay:string,pgStart:Date):Window|null{
 try{
  if(!validDay(scope.from)||!validDay(pgDay)||!validInstant(scope.asOf))return null;
  const wall=wallClock(scope.timezone),asOf=Date.parse(scope.asOf),until=wall(asOf)?.slice(0,10);
  if(until!==pgDay||scope.from>pgDay||(Date.parse(pgDay)-Date.parse(scope.from))/dayMs>=recognitionObservedPrefixMaxDays)return null;
  const midnight=scope.from+'T00:00:00',nominal=Date.parse(midnight+'Z'),offsets=new Set<number>();
  for(let h=-36;h<=36;h+=3){
   const at=nominal+h*3_600_000,local=wall(at);
   if(!local)return null;
   offsets.add(Date.parse(local+'Z')-at);
  }
  const exact=[...offsets].map(o=>nominal-o).filter(at=>wall(at)===midnight);
  if(exact.length!==1||exact[0]!==pgStart?.getTime()||exact[0]!>asOf)return null;
  return Object.freeze({timezone:scope.timezone,from:scope.from,through:pgDay,start:new Date(exact[0]!).toISOString(),asOf:scope.asOf});
 }catch(error){if(error instanceof RangeError)return null;throw error;}
}
type Row={
 id:string;source_id:string;source_transaction:string;source_account:string;bound_account:string|null;
 account_type:Account['type']|null;analytics_enabled:boolean|null;account_current:boolean|null;
 operation_date:unknown;corrections:Operation['corrections'];decomposition:boolean;semantics:Semantics;
 analytics_override:Operation['analyticsOverride'];review_reasons:string[];amount:string;currency:'RUB';
 source_kind:Operation['source']['sourceKind'];versions:Record<string,string>;merchant:string;description:string;bank_category:string;
 before_snapshot:boolean;merged_alias:boolean;components:boolean;linked:boolean;pending_duplicate:boolean;import_attached:boolean;
 source_at:string;transaction_revision:string;
};
function observedDate(value:unknown):BankDate|null{
 try{const d=dateFact(value);return (d.precision==='day'?d.date:d.instant).startsWith('0000-')?null:d;}
 catch(error){if(error instanceof TypeError)return null;throw error;}
}
/** Pure date logic only: not a read, authorization argument or fact proof. */
export function recognitionObservedPrefixMembership(window:Window){
 const start=Date.parse(window.start),asOf=Date.parse(window.asOf);
 if(!Number.isFinite(start)||!Number.isFinite(asOf)||start>asOf)return (_:BankDate)=>false;
 const wall=wallClock(window.timezone);
 return (d:BankDate)=>{
  if(d.precision!=='instant')return false;
  const at=Date.parse(d.instant);
  if(!Number.isFinite(at)||at<start||at>asOf)return false;
  const local=wall(at)?.slice(0,10);
  return !!local&&local>=window.from&&local<=window.through;
 };
}

/**
 * Dormant current-snapshot kernel, not HTTP authorization, sealed execution
 * or a historical snapshot API. The caller must hold the existing locked
 * finance context. Request/scope/registry sealing is a future separate gate.
 * No value passed by the caller controls the database cutoff A.
 */
export async function readCurrentRecognitionObservedExpensePrefix(db:PoolClient,raw:Scope):Promise<Result>{
 const keys=['ownerId','generation','dataRevision','configRevision','accessRevision','timezone','from'];
 if(!raw||Object.getPrototypeOf(raw)!==Object.prototype||Reflect.ownKeys(raw).length!==keys.length||
  !keys.every(key=>Object.hasOwn(raw,key)))return unavailable('scope_unverified');
 const s=Object.freeze({...raw});
 if(typeof s.ownerId!=='string'||!s.ownerId.length||s.ownerId.length>256||
    typeof s.generation!=='string'||!uuid.test(s.generation)||
    ![s.dataRevision,s.configRevision,s.accessRevision].every(v=>typeof v==='string'&&revision.test(v))||
    typeof s.timezone!=='string'||!s.timezone.length||s.timezone.length>100||
    typeof s.from!=='string'||!validDay(s.from))return unavailable('scope_unverified');
 const identity=(await db.query(`SELECT current_user='finance_api' AND current_setting('app.user_id',true)=$1 AND NOT EXISTS (
   SELECT 1 FROM (VALUES (hashtextextended('access-cycle:'||$1,0)),(hashtextextended('finance-workspace:'||$1,0))) AS wanted(k)
   WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_locks l
    WHERE l.locktype='advisory' AND l.pid=pg_backend_pid() AND l.granted AND l.mode='ExclusiveLock' AND l.objsubid=1
     AND l.classid::bigint=((wanted.k >> 32) & 4294967295::bigint) AND l.objid::bigint=(wanted.k & 4294967295::bigint))
  ) AS owned`,[s.ownerId])).rows[0];
 if(identity?.owned!==true)return unavailable('scope_unverified');
 // Acquire the scoped rows before observing time. Materialize A exactly once
 // for the permission cutoff, civil day and every row in the money query.
 const guard=(await db.query<{generation:string;revision:string;config_revision:string;epoch:string;timezone:string;allowed:boolean;
  as_of:string;local_day:string|null;start:Date|null}>(`WITH owned AS MATERIALIZED (
    SELECT w.generation,w.revision::text,w.config_revision::text,s.epoch::text,p.timezone,u.email_verified,s.status,
     CASE WHEN c.user_id IS NOT NULL THEN c.indefinite ELSE s.indefinite END AS indefinite,
     CASE WHEN c.user_id IS NOT NULL THEN c.access_end ELSE s.access_end END AS access_end
    FROM finance.workspace w JOIN finance.assistant_profile p ON p.user_id=w.user_id
    JOIN identity.auth_user u ON u.id=w.user_id JOIN identity.security_state s ON s.user_id=w.user_id
    LEFT JOIN commerce.access_cycle c ON c.user_id=w.user_id WHERE w.user_id=$1 FOR SHARE OF w,p,u,s
   ), fixed AS MATERIALIZED (
    SELECT *,clock_timestamp() AS at FROM owned
   )
   SELECT fixed.generation,fixed.revision,fixed.config_revision,fixed.epoch,fixed.timezone,
    fixed.email_verified AND fixed.status='active' AND (fixed.indefinite OR fixed.access_end>fixed.at) AS allowed,
    to_char(fixed.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS as_of,
    to_char(fixed.at AT TIME ZONE zone.name,'YYYY-MM-DD') AS local_day,
    ($2::date::timestamp AT TIME ZONE zone.name) AS start
   FROM fixed LEFT JOIN pg_timezone_names zone ON zone.name=fixed.timezone`,
  [s.ownerId,s.from])).rows[0];
 if(!guard||guard.allowed!==true||guard.generation!==s.generation||guard.revision!==s.dataRevision||
    guard.config_revision!==s.configRevision||guard.epoch!==s.accessRevision||guard.timezone!==s.timezone)return unavailable('scope_unverified');
 const window=guard.local_day&&guard.start&&proveRecognitionObservedPrefixWindow({...s,asOf:guard.as_of},guard.local_day,guard.start);
 if(!window)return unavailable('calendar_unverified');

 // Authoritative current canonical observation, not postedAt, a client
 // supplied operation ID or the first observation on the same transaction.
 // No prefilter by source-local civil day; that could hide a true UTC edge.
 const rows=(await db.query<Row>(`SELECT t.id,s.id AS source_id,s.transaction_id AS source_transaction,s.account_id AS source_account,
   oa.account_id AS bound_account,a.account_type,a.analytics_enabled,(a.id IS NOT NULL AND a.merged_into_id IS NULL) AS account_current,
   s.operation_date,t.corrections,t.decomposition,t.semantics,t.analytics_override,t.review_reasons,s.amount_minor::text AS amount,
   s.currency,s.source_kind,s.versions,s.merchant_text AS merchant,s.description,s.bank_category,
   to_char(s.observed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS source_at,t.revision::text AS transaction_revision,
   (t.created_at<=$2::timestamptz AND t.updated_at<=$2::timestamptz AND s.observed_at<=$2::timestamptz) AS before_snapshot,
   EXISTS(SELECT 1 FROM finance.transaction m WHERE (m.user_id,m.merged_into_id)=(t.user_id,t.id)) AS merged_alias,
   EXISTS(SELECT 1 FROM finance.component x WHERE (x.user_id,x.transaction_id)=(t.user_id,t.id)) AS components,
   (EXISTS(SELECT 1 FROM finance.link l WHERE l.user_id=t.user_id AND l.source_id=t.id) OR
    EXISTS(SELECT 1 FROM finance.link l WHERE l.user_id=t.user_id AND l.target_id=t.id)) AS linked,
   EXISTS(SELECT 1 FROM finance.duplicate_candidate d WHERE d.user_id=t.user_id AND d.status='candidate'
      AND (d.left_id=t.id OR d.right_id=t.id)) AS pending_duplicate,
   (s.import_row_id IS NOT NULL OR EXISTS(SELECT 1 FROM finance.ingestion_row i
      WHERE i.user_id=t.user_id AND i.observation_id=s.id)) AS import_attached
  FROM finance.transaction t LEFT JOIN finance.source_observation s ON (s.user_id,s.id)=(t.user_id,t.source_observation_id)
  LEFT JOIN finance.observation_account oa ON (oa.user_id,oa.observation_id)=(s.user_id,s.id)
  LEFT JOIN finance.account a ON (a.user_id,a.id)=(t.user_id,oa.account_id)
  WHERE t.user_id=$1 AND t.merged_into_id IS NULL ORDER BY t.id LIMIT $3`,[s.ownerId,window.asOf,limit+1])).rows;
 if(rows.length>limit)return unavailable('workspace_limit');
 const member=recognitionObservedPrefixMembership(window);
 const operations:Operation[]=[],accounts=new Map<string,Account>();
 const witnesses:(readonly string[])[]=[];
 let unprovedTimeCount=0;
 for(const row of rows){
  const original=observedDate(row.operation_date),hasCorrection=Object.hasOwn(row.corrections,'operationDate');
  const corrected=hasCorrection?observedDate(row.corrections.operationDate):original;
  if(!original||!corrected)return unavailable('source_unverified');
  if(hasCorrection&&(original.precision==='day'||corrected.precision==='day'||member(original)||member(corrected)))
   return unavailable('source_unverified');
  if(corrected.precision==='day'){
   // Neither source civil date nor HH:MM:SS supplies an authenticated
   // instant. Count diagnostics across this bounded workspace, not as rows
   // certainly inside the requested dates; never insert their amounts.
   unprovedTimeCount++;
   continue;
  }
  if(!member(corrected))continue;
  // The DB's canonical root may choose an observation originally belonging
  // to a merged child. Do not lose that relevant amount in an INNER JOIN or
  // certify it as a disjoint ordinary purchase without merge evidence.
  if(row.merged_alias||row.id!==row.source_transaction||row.linked||row.components||row.decomposition||row.pending_duplicate)
   return unavailable('unsafe_financial_dependency');
  if(Object.keys(row.corrections).length||!row.before_snapshot||row.import_attached||!row.account_current||
     !row.bound_account||row.bound_account!==row.source_account||row.id!==row.source_transaction||
     typeof row.source_at!=='string'||!revision.test(row.transaction_revision)||
     row.source_kind!=='purchase'||row.semantics?.kind?.value!=='purchase'||row.semantics?.role?.value!=='expense'||
     !['bank_account','debit_card'].includes(row.account_type??'')||row.currency!=='RUB'||!/^-[1-9][0-9]{0,18}$/u.test(row.amount))
   return unavailable('source_unverified');
  if(row.analytics_override==='exclude'||row.analytics_override==='default'&&row.analytics_enabled!==true)continue;
  accounts.set(row.bound_account,{id:row.bound_account,bankId:'',name:'',type:row.account_type!,analyticsEnabled:row.analytics_enabled===true,
   defaultVisible:true,loanMode:null});
  operations.push({id:row.id,source:{accountId:row.source_account,operationDate:original,postedDate:null,
   amountMinor:row.amount,currency:row.currency,sourceKind:row.source_kind,merchantText:row.merchant,description:row.description,
   bankCategory:row.bank_category,bankRefHmac:null,versions:row.versions},accountAssignmentId:row.bound_account,
   corrections:{},semantics:row.semantics,comment:'',analyticsOverride:row.analytics_override,decomposition:false,reviewReasons:row.review_reasons});
  witnesses.push([row.id,row.source_id,row.source_at,row.transaction_revision,row.bound_account,
   original.precision==='instant'?original.instant:original.date,row.amount]);
 }
 if(!operations.length)return unavailable('no_nonzero_observation',unprovedTimeCount);
 const graph:Graph={accounts:[...accounts.values()],categories:[],operations,components:[],links:[],loanMode:'cashflow'};
 const projection=reconcile(graph);
 let net=0n;
 for(const [i,p] of projection.operations.entries()){
  const source=operations[i]!,part=p.parts[0],metricRow={classification:source.semantics,reviewReasons:p.reviewReasons};
  if(p.id!==source.id||p.financialContract||p.parts.length!==1||!part?.included||part.componentId||part.allocationId||
     part.amountMinor!==source.source.amountMinor||!metricMatches('expenses',part,metricRow))return unavailable('source_unverified');
  net+=metricAmount('expenses',part,metricRow);
 }
 if(net<=0n)return unavailable('no_nonzero_observation',unprovedTimeCount);
 const contributorIds=Object.freeze(operations.map(r=>r.id).sort()),totalMinor=net.toString();
 const digest=createHash('sha256').update('cashneuro-observed-ordinary-expenses/1\0').update(JSON.stringify([
  s.ownerId,s.generation,s.dataRevision,s.configRevision,s.accessRevision,window,totalMinor,unprovedTimeCount,
  witnesses,
 ])).digest('hex');
 return Object.freeze({status:'partial',source:'owned_ordinary_expenses',window,totalMinor,count:contributorIds.length,
  unprovedTimeCount,referenceEligible:false,coverage:'unverified',contributorIds,digest});
}
