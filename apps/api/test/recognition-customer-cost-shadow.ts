/** Test/diagnostic only. No mounted route, entitlement setter or admission data. */
import type {PoolClient} from 'pg';
import {baseMonthlyCost} from '../../../packages/analyzer/src/cost.ts';

export const customerCostShadowVersion='cashneuro-recognition-customer-cost-shadow/1';
export const customerCostShadowMonthVersion='cashneuro-recognition-customer-cost-shadow-month/1';
const readOnly=Object.freeze({version:customerCostShadowVersion,admission:'NOT_AUTHORITY'} as const);
const denied=(reason:'CALENDAR_NOT_PINNED'|'READ_SCOPE_UNAVAILABLE'|'LEDGER_INCOMPLETE')=>
 ({...readOnly,status:'NOT_OBSERVED' as const,reason});
const ownRecord=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const keys=(x:Record<string,unknown>,expected:readonly string[])=>Reflect.ownKeys(x).length===expected.length&&
 expected.every(k=>Object.hasOwn(Object.getOwnPropertyDescriptor(x,k)??{},'value'));
const instant=/^(?:20[0-9]{2}|[2-9][0-9]{3})-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.000Z$(?![\s\S])/u;
const isInstant=(x:unknown):x is string=>typeof x==='string'&&instant.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const atom=/^(?:0|[1-9][0-9]{0,62})$(?![\s\S])/u;
const isAtom=(x:unknown):x is string=>typeof x==='string'&&atom.test(x);

export type ExplicitCustomerCostMonth=Readonly<{version:typeof customerCostShadowMonthVersion;month:string;timezone:string;
 startInclusive:string;endExclusive:string}>;
/** Timezone is a required evidence input, never a site or profile default.
 * SQL independently checks the selected real instants down to the microsecond. */
export function proveCustomerCostShadowMonth(raw:unknown){
 if(!ownRecord(raw)||!keys(raw,['version','month','timezone','startInclusive','endExclusive']))return null;
 const {version,month,timezone,startInclusive,endExclusive}=raw;
 if(version!==customerCostShadowMonthVersion||typeof month!=='string'||
    !/^(?:20[0-9]{2}|[2-9][0-9]{3})-(?:0[1-9]|1[0-2])$(?![\s\S])/u.test(month)||typeof timezone!=='string'||timezone.length>64||
    !/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$(?![\s\S])/u.test(timezone)||
    !isInstant(startInclusive)||!isInstant(endExclusive)||startInclusive>=endExclusive)return null;
 try{
  const civilStart=month+'-01',next=new Date(civilStart+'T00:00:00.000Z');
  next.setUTCMonth(next.getUTCMonth()+1);
  const civilEnd=next.toISOString().slice(0,10);
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:timezone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const isBoundary=(at:string,day:string)=>{
   const values=(ms:number)=>Object.fromEntries(fmt.formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
   const t=Date.parse(at),before=values(t-1),target=Date.parse(day+'T00:00:00.000Z');
   const date=(v:Record<string,string>)=>v.year+'-'+v.month+'-'+v.day;
   const civil=(v:Record<string,string>)=>Date.parse(date(v)+'T'+v.hour+':'+v.minute+':'+v.second+'.000Z');
   // A local midnight fold must not be resolved by picking whichever offset
   // JS/PostgreSQL defaults to. Check candidate offsets on both sides.
   const candidates=new Set<number>();
   for(const hours of [-36,-12,0,12,36]){
    const sample=t+hours*3_600_000,offset=civil(values(sample))-sample;
    const candidate=target-offset;
    if(Number.isFinite(candidate)&&civil(values(candidate))===target)candidates.add(candidate);
   }
   return candidates.size===1&&candidates.has(t)&&date(before)<day;
  };
  if(!isBoundary(startInclusive,civilStart)||!isBoundary(endExclusive,civilEnd))return null;
  const window:ExplicitCustomerCostMonth=Object.freeze({version,month,timezone,startInclusive,endExclusive});
  return {window,civilStart,civilEnd};
 }catch{return null;}
}

const scopes=['assistant','classification'] as const;
const states=['settled','reserved','unknown','released'] as const;
type Scope=typeof scopes[number];
type State=typeof states[number];
type Bucket={rows:string;atoms:string};
type Totals={settled:Bucket;reserved:Bucket;unknown:Bucket;released:Bucket};
type ReadGuard={scope_ok:boolean;calendar_ok:boolean};
type Accounting={buckets:unknown;unjoinedAttempts:string;invalidReceipts:string;observation:string;entitlement:unknown};

// A single copy of each immutable commercial slot. The exact receipt/request
// pair can only contribute once; paid allowance/usage/project totals must not
// enter this multiplication. Missing potentially billed history blocks a sum.
const accountingSql=`
 WITH p AS (
  SELECT $1::text AS owner,$2::timestamptz AS start_at,$3::timestamptz AS end_at
  WHERE current_setting('app.user_id',true)=$1 AND current_user='finance_api' AND session_user='finance_api'
 ), receipts AS MATERIALIZED (
  SELECT c.state,c.reserved_atoms,c.settled_atoms,
   CASE WHEN c.step='classification' THEN 'classification'
    WHEN c.step IN ('gate','plan','assistant_0','assistant_1','assistant_2') THEN 'assistant' END AS scope,
   (r.dispatched_at IS NOT NULL AND c.reserved_atoms>0 AND CASE
    WHEN c.state IN ('reserved','unknown') THEN r.usage_state='unknown' AND
     c.settled_atoms IS NULL AND c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL AND c.reported_model_version IS NULL
    WHEN c.state='settled' THEN r.usage_state='reported' AND c.settled_atoms>=0 AND
     c.reported_input_tokens IS NOT NULL AND c.reported_output_tokens IS NOT NULL AND
     (c.reported_input_tokens,c.reported_output_tokens,c.reported_model_version) IS NOT DISTINCT FROM
      (r.input_tokens,r.output_tokens,r.model_version)
    WHEN c.state='released' THEN r.usage_state='not_sent' AND r.state='failed' AND c.settled_atoms=0 AND
     c.reported_input_tokens IS NULL AND c.reported_output_tokens IS NULL AND c.reported_model_version IS NULL
    ELSE false END) AS valid
  FROM p JOIN commerce.ai_cost_reservation c ON c.user_id=p.owner AND c.created_at>=p.start_at AND c.created_at<p.end_at
  LEFT JOIN commerce.analyzer_request r USING(user_id,request_id,step)
 ), grouped AS (
  SELECT scope,state,count(*)::text AS rows,sum(CASE WHEN state IN('settled','released') THEN settled_atoms ELSE reserved_atoms END)::text AS atoms
  FROM receipts GROUP BY scope,state
 )
 SELECT (SELECT coalesce(jsonb_agg(to_jsonb(g)),'[]'::jsonb) FROM grouped g) AS buckets,
  (SELECT count(*)::text FROM receipts WHERE valid IS NOT TRUE OR scope IS NULL) AS "invalidReceipts",
  (SELECT count(*)::text FROM commerce.analyzer_request r
   WHERE r.user_id=p.owner AND coalesce(r.dispatched_at,r.created_at)>=p.start_at AND coalesce(r.dispatched_at,r.created_at)<p.end_at
   AND (r.usage_state<>'not_sent' OR r.state<>'failed')
   AND NOT EXISTS(SELECT 1 FROM commerce.ai_cost_reservation c WHERE (c.user_id,c.request_id,c.step)=(r.user_id,r.request_id,r.step))) AS "unjoinedAttempts",
  CASE WHEN transaction_timestamp()<p.end_at THEN 'IN_PROGRESS' ELSE 'PAST_WINDOW' END AS observation,
  (SELECT jsonb_build_object('periodEnd',w.period_end::text,'baseUnits',w.quota,
   'baseRemainingAtoms',w.base_remaining::text,'purchasedRemainingAtoms',w.purchased_remaining::text)
   FROM commerce.finance_customer_allowance() w) AS entitlement
 FROM p`;

function summarize(row:Accounting){
 if(row.unjoinedAttempts!=='0'||row.invalidReceipts!=='0'||!Array.isArray(row.buckets)||
    (row.observation!=='IN_PROGRESS'&&row.observation!=='PAST_WINDOW'))return null;
 const zero=():Totals=>({settled:{rows:'0',atoms:'0'},reserved:{rows:'0',atoms:'0'},unknown:{rows:'0',atoms:'0'},released:{rows:'0',atoms:'0'}});
 const components={assistant:zero(),classification:zero()},seen=new Set<string>();
 for(const b of row.buckets){
  if(!ownRecord(b)||!keys(b,['scope','state','rows','atoms'])||!scopes.includes(b.scope as Scope)||!states.includes(b.state as State)||
   !isAtom(b.rows)||b.rows==='0'||!isAtom(b.atoms)||(b.state==='released'&&b.atoms!=='0'))return null;
  const scope=b.scope as Scope,state=b.state as State,key=scope+':'+state;
  if(seen.has(key))return null;
  seen.add(key);components[scope][state]={rows:b.rows,atoms:b.atoms};
 }
 const entitlement=row.entitlement;
 if(!ownRecord(entitlement)||!keys(entitlement,['periodEnd','baseUnits','baseRemainingAtoms','purchasedRemainingAtoms'])||
  (entitlement.periodEnd!==null&&(typeof entitlement.periodEnd!=='string'||!Number.isFinite(Date.parse(entitlement.periodEnd))))||
  typeof entitlement.baseUnits!=='number'||!Number.isSafeInteger(entitlement.baseUnits)||entitlement.baseUnits<0||
  !isAtom(entitlement.baseRemainingAtoms)||!isAtom(entitlement.purchasedRemainingAtoms))return null;
 const sum=(state:State)=>BigInt(components.assistant[state].atoms)+BigInt(components.classification[state].atoms);
 const settled=sum('settled'),reserved=sum('reserved'),unknown=sum('unknown'),occupied=settled+reserved+unknown;
 return {observation:row.observation,components,combined:{
   chargedAtoms:String(settled),reservedAtoms:String(reserved),unknownHeldAtoms:String(unknown),releasedAtoms:String(sum('released')),
   occupiedAtoms:String(occupied),businessReferenceAtoms:String(baseMonthlyCost),
   aboveReferenceCharged:settled>baseMonthlyCost,aboveReferenceIncludingHolds:occupied>baseMonthlyCost,
   hasUnresolvedHolds:reserved+unknown>0n,
  },customerEntitlement:{scope:'CURRENT_ACCESS_WINDOW_NOT_SHADOW_MONTH' as const,periodEnd:entitlement.periodEnd,baseUnits:entitlement.baseUnits,
   baseRemainingAtoms:entitlement.baseRemainingAtoms,purchasedRemainingAtoms:entitlement.purchasedRemainingAtoms}};
}

/** Uses only an already authenticated, owner-scoped read-only snapshot on a
 * disposable migrated fixture, with existing finance_api rights. It never
 * sets session identity, locks/reserves, changes grants or touches a live DB.
 * The reported spend is attributed to the immutable reservation time, not
 * settlement/replay time. Active holds outside this window still exist. */
export async function inspectCustomerCostShadow(db:Pick<PoolClient,'query'>,expectedOwner:string,rawMonth:unknown){
 const month=proveCustomerCostShadowMonth(rawMonth);
 if(!month)return denied('CALENDAR_NOT_PINNED');
 if(typeof expectedOwner!=='string'||!expectedOwner||expectedOwner.length>160)return denied('READ_SCOPE_UNAVAILABLE');
 const {window,civilStart,civilEnd}=month;
 let guard:ReadGuard|undefined;
 try{
  guard=(await db.query<ReadGuard>(`
   SELECT current_user='finance_api' AND session_user='finance_api'
     AND current_database() ~ '^finance_security_test_[a-f0-9]{16}$'
     AND current_setting('app.user_id',true)=$1 AND current_setting('transaction_read_only')='on'
     AND current_setting('transaction_isolation') IN ('repeatable read','serializable') AS scope_ok,
   CASE WHEN EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=$2) THEN
     $3::timestamptz=($5::date::timestamp AT TIME ZONE $2)
     AND $4::timestamptz=($6::date::timestamp AT TIME ZONE $2)
     AND ($3::timestamptz AT TIME ZONE $2)=$5::date
     AND ($4::timestamptz AT TIME ZONE $2)=$6::date
     AND (($3::timestamptz-interval '1 microsecond') AT TIME ZONE $2)::date<$5::date
     AND (($4::timestamptz-interval '1 microsecond') AT TIME ZONE $2)::date<$6::date
     AND $3::timestamptz<=transaction_timestamp()
   ELSE false END AS calendar_ok`,[expectedOwner,window.timezone,window.startInclusive,window.endExclusive,civilStart,civilEnd])).rows[0];
 }catch{return denied('READ_SCOPE_UNAVAILABLE');}
 if(guard?.scope_ok!==true)return denied('READ_SCOPE_UNAVAILABLE');
 if(guard.calendar_ok!==true)return denied('CALENDAR_NOT_PINNED');
 try{
  const {rows}=await db.query<Accounting>(accountingSql,[expectedOwner,window.startInclusive,window.endExclusive]);
  const aggregate=rows.length===1?summarize(rows[0]!):null;
  return aggregate?{...readOnly,status:'OBSERVED_LEDGER_NOT_POLICY' as const,window,...aggregate}:denied('LEDGER_INCOMPLETE');
 }catch{return denied('READ_SCOPE_UNAVAILABLE');}
}
