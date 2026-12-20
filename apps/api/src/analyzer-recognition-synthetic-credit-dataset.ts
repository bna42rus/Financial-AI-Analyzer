import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {uuid} from '../../../packages/finance-core/src/model.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {recognitionLocalConnectionSql} from './analyzer-recognition-local-policy.ts';

// Standard S-C from the approved synthetic baseline, not a financial data
// source, a user-selectable recipe, or a completeness claim. A is the
// cashflow override; B inherits the workspace economic mode.
export const syntheticCreditDatasetId='cashneuro-approved-s-c-credit/1' as const;
const types=['principal','interest','fee'] as const;
type Component=typeof types[number];
const amounts={principal:-1500000,interest:-400000,fee:-100000} as const;
const denied=():never=>{throw new TypeError('ANALYZER_SYNTHETIC_CREDIT_DATASET_DENIED');};
function fields(value:unknown,keys:readonly string[]){
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return denied();
 return Object.fromEntries(keys.map(k=>{const d=Object.getOwnPropertyDescriptor(value,k);
  if(!d?.enumerable||!Object.hasOwn(d,'value'))return denied();return [k,d.value];}));
}
function id(x:unknown){try{if(typeof x==='string'&&uuid(x)===x)return x;}catch{/* Fail closed. */}return denied();}
function identity(v:unknown){
 const d=fields(v,['accountId','transactionId','observationId','components']),c=fields(d.components,types);
 return Object.freeze({accountId:id(d.accountId),transactionId:id(d.transactionId),observationId:id(d.observationId),
  components:Object.freeze({principal:id(c.principal),interest:id(c.interest),fee:id(c.fee)})});
}
function identities(v:unknown){
 if(!Array.isArray(v)||Object.getPrototypeOf(v)!==Array.prototype||Reflect.ownKeys(v).length!==3||Object.getOwnPropertyDescriptor(v,'length')?.value!==2)return denied();
 const row=(i:string)=>{const d=Object.getOwnPropertyDescriptor(v,i);if(!d?.enumerable||!Object.hasOwn(d,'value'))return denied();return identity(d.value);};
 const a=row('0'),b=row('1');
 const distinct=[a,b].flatMap(r=>[r.accountId,r.transactionId,r.observationId,...Object.values(r.components)]);
 if(new Set(distinct).size!==distinct.length)return denied();
 return Object.freeze([a,b] as const);
}
export function readSyntheticCreditDataset(raw:unknown){
 const row=fields(raw,['id','identities','snapshotSha256']);
 if(row.id!==syntheticCreditDatasetId||typeof row.snapshotSha256!=='string'||row.snapshotSha256.length!==64||!/^[a-f0-9]+$/u.test(row.snapshotSha256))return denied();
 return Object.freeze({id:syntheticCreditDatasetId,identities:identities(row.identities),snapshotSha256:row.snapshotSha256});
}
export type SyntheticCreditDataset=ReturnType<typeof readSyntheticCreditDataset>;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const match=(v:unknown,expected:Record<string,unknown>)=>record(v)&&Object.entries(expected).every(([k,x])=>same(v[k],x));
const marked=(value:unknown,source='deterministic_system_rule')=>({value,source,confidence:100,userVerified:false});
type Rows={slot:number;account:string;operation:string;observation:string;assignment:string;category:string;subcategory:string;principal:string;interest:string;fee:string};
function sanctioned(row:Rows,i:number){
 const a=JSON.parse(row.account),t=JSON.parse(row.operation),o=JSON.parse(row.observation),s=JSON.parse(row.assignment);
 const cat=JSON.parse(row.category),sub=JSON.parse(row.subcategory);
 if(!match(a,{bank_id:i===0?'tbank':'sber',account_type:'loan',analytics_enabled:true,default_visible:true,merged_into_id:null,
  currency:'RUB',loan_mode:i===0?'cashflow':null,system_name:'Учебный кредит '+(i+1),display_name:'Учебный кредит '+(i+1)})||
  !match(t,{corrections:{},comment:'',analytics_override:'default',decomposition:true,review_reasons:[],corrected_account_id:null,merged_into_id:null,counterparty_id:null})||
  !match(t.semantics,{kind:marked('loan_payment','bank'),role:marked('expense'),merchant:marked('Учебный кредитный платеж','bank'),counterparty:marked(null)})||
  !match(o,{source_kind:'loan_payment',currency:'RUB',amount_minor:-2000000,operation_date:{precision:'day',date:'2026-10-10'},
   posted_date:null,operation_amount_minor:null,operation_currency:null,bank_ref_hmac:null,import_row_id:null,
   merchant_text:'Учебный кредитный платеж',description:'Synthetic S-C',bank_category:'Учебная категория',
   versions:{parser:'synthetic-credit-1',normalizer:'1',sanitizer:'1'}})||!match(s,{account_id:a.id,observation_id:o.id})||
  !match(cat,{name:'Кредиты и долги',parent_id:null,role:'expense',hidden:false})||
  !match(sub,{name:'Платежи по кредитам',parent_id:cat.id,role:'expense',hidden:false}))return false;
 return types.every(k=>match(JSON.parse(row[k]),{type:k,transaction_id:t.id,amount_minor:amounts[k],active:true,
  role:marked('unresolved'),category:marked(null),subcategory:marked(null)}));
}

/** A bounded proof over precisely two current account/transaction/source
 * tuples and six terminal components. At most expected+1 owner keys are
 * inspected per relation; existence/identity is never inferred from a count.
 * Raw JSONB text is hashed without lossy JS bigint conversion. */
type CurrentSyntheticScope=Readonly<{owner:Readonly<{id:string;generation:string;dataRevision:string;accessRevision:string}>;
 database:Readonly<{name:string;port:number}>}>;
export async function inspectSyntheticCreditDataset(db:PoolClient,userId:string,raw:unknown,scope?:CurrentSyntheticScope){
 if(scope&&scope.owner.id!==userId)return null;
 const pins=identities(raw);
 const bound=scope&&{database:scope.database.name,port:scope.database.port,generation:scope.owner.generation,
  dataRevision:scope.owner.dataRevision,accessRevision:scope.owner.accessRevision};
 const result=await db.query<Rows>(`WITH wanted AS (
  SELECT ordinality::int AS slot,(p->>'accountId')::uuid AS account_id,(p->>'transactionId')::uuid AS transaction_id,
   (p->>'observationId')::uuid AS observation_id,(p->'components'->>'principal')::uuid AS principal_id,
   (p->'components'->>'interest')::uuid AS interest_id,(p->'components'->>'fee')::uuid AS fee_id
  FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS x(p,ordinality)
 ) SELECT w.slot,to_jsonb(a)::text AS account,to_jsonb(t)::text AS operation,to_jsonb(o)::text AS observation,to_jsonb(s)::text AS assignment,
   to_jsonb(cat)::text AS category,to_jsonb(sub)::text AS subcategory,
   to_jsonb(p)::text AS principal,to_jsonb(i)::text AS interest,to_jsonb(f)::text AS fee
 FROM wanted w
 JOIN finance.workspace own ON own.user_id=$1 AND own.loan_mode='economic' AND current_setting('app.user_id',true)=$1
 JOIN identity.security_state live ON live.user_id=own.user_id AND live.status='active'
 JOIN finance.account a ON (a.user_id,a.id)=(own.user_id,w.account_id)
 JOIN finance.transaction t ON (t.user_id,t.id,t.source_observation_id)=(a.user_id,w.transaction_id,w.observation_id)
 JOIN finance.source_observation o ON (o.user_id,o.id,o.transaction_id,o.account_id)=(t.user_id,w.observation_id,t.id,a.id)
 JOIN finance.observation_account s ON (s.user_id,s.observation_id,s.account_id)=(o.user_id,o.id,a.id)
 JOIN finance.category cat ON (cat.user_id,cat.id)=(t.user_id,t.category_id)
 JOIN finance.category sub ON (sub.user_id,sub.id,sub.parent_id)=(t.user_id,t.subcategory_id,cat.id)
 JOIN finance.component p ON (p.user_id,p.id,p.transaction_id)=(t.user_id,w.principal_id,t.id)
 JOIN finance.component i ON (i.user_id,i.id,i.transaction_id)=(t.user_id,w.interest_id,t.id)
 JOIN finance.component f ON (f.user_id,f.id,f.transaction_id)=(t.user_id,w.fee_id,t.id)
 WHERE ($7::jsonb IS NULL OR (current_database()=$7->>'database' AND inet_server_port()=($7->>'port')::int
  AND current_user='finance_api' AND session_user='finance_api' AND ${recognitionLocalConnectionSql}
  AND own.generation::text=$7->>'generation' AND own.revision::text=$7->>'dataRevision' AND live.epoch::text=$7->>'accessRevision'))
  AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM finance.account WHERE user_id=$1 ORDER BY id LIMIT 3) x WHERE NOT x.id=ANY($3::uuid[]))
  AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM finance.transaction WHERE user_id=$1 ORDER BY id LIMIT 3) x WHERE NOT x.id=ANY($4::uuid[]))
  AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM finance.source_observation WHERE user_id=$1 ORDER BY id LIMIT 3) x WHERE NOT x.id=ANY($5::uuid[]))
  AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM finance.component WHERE user_id=$1 ORDER BY id LIMIT 7) x WHERE NOT x.id=ANY($6::uuid[]))
  AND NOT EXISTS (SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.rule WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.counterparty WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.link WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.category_binding WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.account_alias WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.payment_plan_series WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.budget WHERE user_id=$1)
  AND NOT EXISTS (SELECT 1 FROM finance.obligation WHERE user_id=$1)
 ORDER BY w.slot`,[userId,JSON.stringify(pins),pins.map(p=>p.accountId),pins.map(p=>p.transactionId),pins.map(p=>p.observationId),
  pins.flatMap(p=>Object.values(p.components)),bound?JSON.stringify(bound):null]);
 if(result.rowCount!==2||!result.rows.every((row,i)=>row.slot===i+1&&sanctioned(row,i)))return null;
 return recognitionDigest({id:syntheticCreditDatasetId,ownerId:userId,identities:pins,rows:result.rows});
}
