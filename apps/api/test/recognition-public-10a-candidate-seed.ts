import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {Kind} from '../../../packages/finance-core/src/model.ts';
import {acceptAccount,acceptObservation,commitFinance,editFinance,financeView,importEpoch,previewFinance} from '../src/finance.ts';
import {financeProfile,financialTimezonePreference} from '../src/finance-profile.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {CandidateInput,CandidateRow,CandidateDataset} from './recognition-public-10a-candidate-input.ts';
import {publicCandidatesDatasetPin,isPinnedPublicCandidateDataset} from './recognition-public-10a-candidate-input.ts';

const banks={T:'tbank',S:'sber'} as const;
const categories={
 food:['Продукты','Магазины'],transport:['Транспорт','Такси'],delivery:['Еда вне дома','Доставка готовой еды'],salary:['Зарплата',null],
} as const;
const invalid=():never=>{throw Error('DATASET_CHANGED');};
type PublicCandidateRowsWitness=Readonly<{dataset:CandidateDataset;actor:string;generation:string;rows:number;sourceClock:string;
 timezone:'Europe/Moscow';seal:string;foreign:boolean}>;
const inspectedRows=new WeakSet<PublicCandidateRowsWitness>();
export function isPublicCandidateRowsWitness(value:unknown):value is PublicCandidateRowsWitness{
 return !!value&&typeof value==='object'&&inspectedRows.has(value as PublicCandidateRowsWitness);
}
const rowKind=(r:CandidateRow):Kind=>r.role==='refund'?'refund':r.role==='expense'?'purchase':r.signedRubles<0?'transfer_out':'transfer_in';
const minor=(r:CandidateRow)=>String(BigInt(r.signedRubles)*100n);
const order=<T>(values:readonly T[])=>values.map(v=>JSON.stringify(v)).sort();
type RowJoin={operation: string; account:string;day:string;signed:string;currency:string;kind:string;bank:string;root:string|null;leaf:string|null;role:string};
type LinkJoin={kind:string;source:string;target:string;amount:string;status:string};

/* Synthetic fixture preparation uses the ordinary business editors. There
 * are no invented bank statements, opening balances or provider records.
 * Immutable rows and the exact relation of refund/transfer observations are
 * the verified subset, not attestations of authenticated statement coverage. */
export async function provisionPublicCandidate(db:PoolClient, actor:string,name:CandidateDataset, input:CandidateInput, foreign:boolean){
 if(!isPinnedPublicCandidateDataset(input,name))return invalid();
 const initial=await financeView(db,actor),before=await db.query('SELECT 1 FROM finance.ingestion_batch WHERE user_id=$1 LIMIT 1',[actor]);
 if(initial.accounts.length||initial.revision!=='0'||before.rowCount)return invalid();
 await financeProfile(db,actor,{timezone:input.timezone,followsDevice:false});
 const accounts={T:randomUUID(),S:randomUUID()};
 for(const bank of ['T','S'] as const)await acceptAccount(db,actor,importEpoch(initial),{
  id:accounts[bank],bankId:banks[bank],type:'bank_account',systemName:input.accounts[bank],
 });
 const archiveRows=foreign?input.otherOwnerRows:input.rows;
 const labels=new Map<string,string>();
 for(const r of archiveRows){
  const date={precision:'day',date:r.day};
  const {transactionId}=await acceptObservation(db,actor,importEpoch(initial),randomUUID(),null,{
   accountId:accounts[r.bank],operationDate:date,postedDate:null,amountMinor:minor(r),currency:input.currency,
   merchantText:'Учебный источник',description:'Учебная операция',bankCategory:'Учебная категория',bankRefHmac:null,
   versions:{parser:'synthetic-public-candidate-1',normalizer:'1',sanitizer:'1'},
  },rowKind(r));
  if(labels.has(r.id))return invalid();
  labels.set(r.id,transactionId);
  if(r.role==='expense'||r.role==='income'){
   if(r.category==='own')return invalid();
   const [rootName,leafName]=categories[r.category],root=initial.categories.find(c=>c.name===rootName&&c.parentId===null);
   const leaf=leafName?initial.categories.find(c=>c.name===leafName&&c.parentId===root?.id):null;
   if(!root||(leafName&&!leaf))return invalid();
   const current=await financeView(db,actor);
   await editFinance(db,actor,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
    intent:{kind:'operation',id:transactionId,patch:{role:r.role,categoryId:root.id,subcategoryId:leaf?.id??null}}});
  }
 }
 const expectedLinks:LinkJoin[]=[];
 async function link(source:string,target:string,kind:'refund'|'own_transfer'){
  const r=archiveRows.find(r=>r.id===source),from=labels.get(source),to=labels.get(target);
  if(!r||!from||!to)return invalid();
  const amount=String(BigInt(Math.abs(r.signedRubles))*100n);
  const current=await financeView(db,actor),actionId=randomUUID();
  await previewFinance(db,actor,{actionId,generation:current.generation,revision:current.revision,intent:{kind:'link',
   link:{sourceId:from,targetId:to,kind,amountMinor:amount,status:'confirmed'}}});await commitFinance(db,actor,{actionId});
  expectedLinks.push({kind,source:from,target:to,amount,status:'confirmed'});
 }
 if(!foreign){
  await link(...input.links.transfer,'own_transfer');
  for(const [a,b] of Object.entries(input.links.refund))await link(a,b,'refund');
 }
 const labelsByOperation=new Map([...labels].map(([label,id])=>[id,label]));
 const expectedIds=new Set(labels.values());
 async function inspect(actorDb:PoolClient){
  // Deliberately omit a caller-supplied owner filter on this query: the
  // finance role has RLS, and must see only this signed-in actor's rows.
  const ops=(await actorDb.query<RowJoin>(`SELECT t.id AS operation,o.account_id AS account,o.operation_date->>'date' AS day,
   o.amount_minor::text AS signed,o.currency,o.source_kind AS kind,a.bank_id AS bank,cat.name AS root,sub.name AS leaf,
   t.semantics->'role'->>'value' AS role FROM finance.transaction t JOIN finance.source_observation o
   ON (o.user_id,o.id)=(t.user_id,t.source_observation_id) JOIN finance.account a ON (a.user_id,a.id)=(o.user_id,o.account_id)
   LEFT JOIN finance.category cat ON (cat.user_id,cat.id)=(t.user_id,t.category_id)
   LEFT JOIN finance.category sub ON (sub.user_id,sub.id)=(t.user_id,t.subcategory_id) ORDER BY t.id`)).rows;
  if(ops.length!==archiveRows.length||new Set(ops.map(o=>o.operation)).size!==archiveRows.length||
   ops.some(o=>!expectedIds.has(o.operation)))return invalid();
  for(const r of archiveRows){
   const o=ops.find(o=>o.operation===labels.get(r.id));
   if(!o||o.account!==accounts[r.bank]||o.day!==r.day||o.signed!==minor(r)||o.currency!==input.currency||
     o.kind!==rowKind(r)||o.bank!==banks[r.bank])return invalid();
   if(r.role==='expense'||r.role==='income'){
    if(r.category==='own')return invalid();
    const [root,leaf]=categories[r.category];
    if(o.role!==r.role||o.root!==root||o.leaf!==leaf)return invalid();
   }
  }
  const links=(await actorDb.query<LinkJoin>('SELECT kind,source_id AS source,target_id AS target,amount_minor::text AS amount,status FROM finance.link')).rows;
  if(JSON.stringify(order(links))!==JSON.stringify(order(expectedLinks)))return invalid();
  const workspace=await financeView(actorDb,actor),profile=await financialTimezonePreference(actorDb,actor);
  if(profile.timezone!==input.timezone||profile.followsDevice||workspace.accounts.length!==2||
    workspace.accounts.some(a=>a.id!==accounts.T&&a.id!==accounts.S)||
    (await actorDb.query('SELECT 1 FROM finance.ingestion_file LIMIT 1')).rowCount)return invalid();
  const witness:PublicCandidateRowsWitness=Object.freeze({dataset:name,actor,generation:workspace.generation,rows:ops.length,
   sourceClock:input.clock,timezone:input.timezone,foreign,seal:recognitionDigest({version:'public-candidate-local-rows/1',
   dataset:name,pin:publicCandidatesDatasetPin,actor,foreign,revision:workspace.revision,generation:workspace.generation,
   sourceClock:input.clock,timezone:profile.timezone,ops,links})});
  inspectedRows.add(witness);
  return witness;
 }
 return {inspect,labelsByOperation};
}
