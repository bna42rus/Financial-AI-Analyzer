import {repaymentRule} from './reference-rule.ts';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {parseFinancialSourceRequest,validSourceDay,type FinancialSourcesResult} from '../../../packages/analyzer/src/financial-sources.ts';
import {attachCurrencyAmount,FinancialSourceError} from './financial-sources.ts';
import {collectReference,type ReferenceValues,type Attempt} from './reference-collect.ts';
import {directory,type SourceSpec} from './reference-directory-spec.ts';
import type {DB} from './types.ts';
const specs=new Map(directory.map(s=>[s.id,s]));
type Snapshot={observed_at:Date;target:string;quality:'values'|'guidance';facts:ReferenceValues};
const asIso=(v:Date|null|undefined)=>v?.toISOString()??null;
const unavailable=(code='FINANCIAL_SOURCE_UNAVAILABLE'):never=>{throw new FinancialSourceError(code);};
const days=(a:string,b:string)=>(Date.parse(a)-Date.parse(b))/86400000;
function ageOK(spec:SourceSpec,s:Snapshot,date:string){
 if(spec.numericThrough&&s.quality==='values'&&date>spec.numericThrough)return false;
 if(s.target>date||days(date,s.target)>spec.maxAgeDays)return false;
 const sources=Object.values(s.facts).flat();
 if(!sources.length)return false;
 if(spec.id==='mortgage_family'&&(!sources[0]?.publishedDate||days(date,sources[0].publishedDate)>100))return false;
 if(spec.id==='nis_contribution'&&s.target.slice(0,4)!==date.slice(0,4))return false;
 if(['deposit','retail_credit','mortgage_market'].includes(spec.id)){
  const period=sources[0]!.facts.find(f=>f.label==='Период наблюдения')?.value;
  if(!period||!/^\d{4}-\d{2}$/u.test(period))return false;
  const end=new Date(period+'-01T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1,0);if(days(date,end.toISOString().slice(0,10))>100)return false;
 }
 return sources.every(s=>(!s.publishedDate||s.publishedDate<=date)&&s.facts.every(f=>
  f.label==='Окончание действия программы'?validSourceDay(f.value)&&date<=f.value:f.label==='Начало действия программы'?validSourceDay(f.value)&&date>=f.value:true));

}
export async function readReference(db:DB,raw:unknown,currentDate:string,queueHistory=true):Promise<FinancialSourcesResult>{
 const r=parseFinancialSourceRequest(raw);
 if(r.kind==='bank_offers')return unavailable('FINANCIAL_SOURCE_BANK_PRODUCT_OUT_OF_SCOPE');
 const id=r.kind==='market_reference'?r.product:r.kind==='official_guidance'?r.topic:r.kind;
 const date='date' in r&&r.date?r.date:currentDate,spec=specs.get(id);
 if(!spec||!validSourceDay(currentDate)||date>currentDate)return unavailable('FINANCIAL_SOURCE_FUTURE_DATE');
 const historical=date<currentDate&&'date' in r&&!!r.date;
 const result=await db.query<Snapshot&{incident_since:Date|null;program_blocked_urls:string[]|null}>(`SELECT s.observed_at,to_char(s.target_day,'YYYY-MM-DD') target,s.quality,s.facts,h.incident_since,h.program_blocked_urls FROM public_reference.refresh h
 LEFT JOIN LATERAL(SELECT * FROM public_reference.snapshot WHERE source_id=h.id AND target_day<= $2::date
 AND (CASE WHEN $3 THEN target_day=$2::date ELSE target_day=(observed_at AT TIME ZONE 'UTC')::date END)
 AND ($3 OR h.program_usable_since IS NULL OR observed_at>=h.program_usable_since)
 ORDER BY CASE WHEN quality=$4 THEN 0 ELSE 1 END,target_day DESC,observed_at DESC LIMIT 1)s ON true WHERE h.id=$1`,[id,date,historical,spec.wanted]);
 const s=result.rows[0];
 if(!historical&&s?.program_blocked_urls!=null)return unavailable(s.program_blocked_urls.length?'FINANCIAL_SOURCE_PROGRAM_INACTIVE':'FINANCIAL_SOURCE_UNAVAILABLE');
 if(!s?.observed_at){
  if(historical&&['key_rate','currency'].includes(id)){if(!queueHistory)return unavailable('FINANCIAL_SOURCE_HISTORY_NOT_CACHED');const q=await db.query('SELECT public_reference.request_history($1,$2::date) AS queued',[id,date]);return unavailable(q.rows[0]?.queued?'FINANCIAL_SOURCE_HISTORY_PENDING':'FINANCIAL_SOURCE_UNAVAILABLE');}
  return unavailable();
 }
 if(id===repaymentRule.topic&&(s.incident_since||s.facts.default?.length!==1||s.facts.default?.[0]?.url!==repaymentRule.url||!s.facts.default?.[0]?.publishedDate||s.facts.default?.[0]?.facts.length!==1||s.facts.default[0].facts[0]?.value!==repaymentRule.scope+' '+repaymentRule.statement))return unavailable('FINANCIAL_SOURCE_RULE_NOT_VERIFIED');
 if(!ageOK(spec,s,date))return unavailable('FINANCIAL_SOURCE_STALE');
 const sources=structuredClone(r.kind==='currency'?s.facts[r.currency]:s.facts.default);if(!sources?.length)return unavailable('FINANCIAL_SOURCE_CURRENCY_UNKNOWN');
 // Keep source evidence dates intact; never mark an old quote retrieved today.
 const label='Справочник: проверено '+s.observed_at.toISOString().slice(0,10)+'.'+(s.incident_since&&!historical?' Новые данные не подтверждены. Используется последняя проверенная версия.':'');
 for(const item of sources){item.notice=label+' '+(item.notice??'');}
 return attachCurrencyAmount(r,sources);
}
export async function referenceReport(db:DB,now=new Date()){
 const result=await db.query(`SELECT h.*,s.observed_at,to_char(s.target_day,'YYYY-MM-DD') target,s.quality,s.facts
 FROM public_reference.refresh h LEFT JOIN LATERAL(SELECT * FROM public_reference.snapshot WHERE source_id=h.id AND target_day=(observed_at AT TIME ZONE 'UTC')::date
 AND (h.program_usable_since IS NULL OR observed_at>=h.program_usable_since)
 ORDER BY (quality='values') DESC,observed_at DESC LIMIT 1)s ON true`);
 const rows=new Map(result.rows.map(r=>[r.id,r]));
 return {version:'cashneuro-reference-status/1',checkedAt:now.toISOString(),sources:directory.map(spec=>{
  const r=rows.get(spec.id),s=r?.observed_at?r as Snapshot:null;
  const hold=r?.program_blocked_urls==null?null:r.program_blocked_urls.length?'withdrawn':'confirmation_required';
  const stale=!!s&&(hold!==null||!ageOK(spec,s,now.toISOString().slice(0,10)));
  return {id:spec.id,title:spec.title,checkedAt:asIso(r?.checked_at),lastSnapshot:asIso(s?.observed_at),stale,
   incidentSince:asIso(r?.incident_since),recoveredAt:asIso(r?.recovered_at),quality:s?.quality??null,
   expected:spec.wanted,hold,holdSince:asIso(r?.program_blocked_at),status:!r?.checked_at?'pending':hold??(r.incident_since?'outage':stale?'stale':'ok'),
   attempts:(r?.attempts?.length?r.attempts:[{role:'primary',url:spec.primary,status:'pending'},...(spec.reserve?[{role:'reserve',url:spec.reserve,status:'pending'}]:[]),...(spec.independent?[{role:'independent',url:spec.independent,status:'pending'}]:[])]) as Attempt[],
   // Always show the exact saved values, clearly separated from stale/unusable ones.
   documents:s?Object.entries(s.facts).flatMap(([code,sources])=>sources.map(x=>({code:code==='default'?null:code,title:x.title,url:x.url,at:x.retrievedAt,published:x.publishedDate??null,facts:x.facts.map(({label,value})=>({label,value})),notice:x.notice}))):[]};
 })};
}
export async function requestReferenceRefresh(db:DB,id:unknown){
 if(typeof id!=='string'||!specs.has(id))return false;
 const r=await db.query(`INSERT INTO public_reference.refresh(id,manual_at) VALUES($1,now()) ON CONFLICT(id) DO UPDATE SET due_at=least(public_reference.refresh.due_at,now()),manual_at=now()
 WHERE public_reference.refresh.manual_at IS NULL OR public_reference.refresh.manual_at<now()-interval '1 minute' RETURNING id`,[id]);return !!r.rowCount;
}
async function runClaim(pool:Pool,job:{id:string;day?:string;lease:string;program_blocked_urls?:string[]|null},fetcher:typeof fetch){
 const spec=specs.get(job.id);if(!spec)return;
 const at=new Date().toISOString(),day=job.day??at.slice(0,10);
 const prior=job.program_blocked_urls??null;
 const c=await collectReference(spec,at,fetcher,day,prior);
 const withdrawn=c.attempts.filter(a=>a.error==='FINANCIAL_SOURCE_PROGRAM_INACTIVE').map(a=>a.url);
 const publisherResponded=c.attempts.some(a=>a.error==='FINANCIAL_SOURCE_PROGRAM_INACTIVE'||(!a.error&&(a.status==='verified'||a.status==='guidance'&&spec.wanted==='guidance')));
 const db=await pool.connect();try{
  await db.query('BEGIN');
  const held=job.day?await db.query('SELECT id FROM public_reference.backfill WHERE id=$1 AND day=$2 AND lease=$3 FOR UPDATE',[job.id,day,job.lease]):
   await db.query('SELECT id FROM public_reference.refresh WHERE id=$1 AND lease=$2 FOR UPDATE',[job.id,job.lease]);
  if(held.rowCount){
   if(c.observed)await db.query('INSERT INTO public_reference.snapshot(source_id,observed_at,target_day,quality,facts) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT DO NOTHING',[job.id,at,day,c.quality,JSON.stringify(c.observed)]);
   if(job.day)await db.query('UPDATE public_reference.backfill SET attempted_at=now(),lease=NULL,lease_until=NULL WHERE id=$1 AND day=$2',[job.id,day]);
   else await db.query(`UPDATE public_reference.refresh SET checked_at=$2,attempts=$3::jsonb,
    program_blocked_urls=CASE WHEN cardinality($5::text[])>0 THEN ARRAY(SELECT DISTINCT u FROM unnest(coalesce(program_blocked_urls,'{}')||$5::text[]) u ORDER BY u)
      WHEN $7 AND program_blocked_urls IS NULL THEN '{}'::text[] WHEN $4 THEN NULL ELSE program_blocked_urls END,
    program_blocked_at=CASE WHEN cardinality($5::text[])>0 OR $7 THEN coalesce(program_blocked_at,$2::timestamptz) WHEN $4 THEN NULL ELSE program_blocked_at END,
    program_usable_since=CASE WHEN program_blocked_urls IS NOT NULL AND $4 THEN $2::timestamptz ELSE program_usable_since END,
    recovered_at=CASE WHEN $6 AND incident_since IS NOT NULL THEN $2::timestamptz ELSE recovered_at END,
    incident_since=CASE WHEN $6 THEN NULL ELSE coalesce(incident_since,$2::timestamptz) END,
    due_at=now()+CASE WHEN $6 THEN interval '6 hours' ELSE interval '30 minutes' END,lease=NULL,lease_until=NULL WHERE id=$1`,[job.id,at,JSON.stringify(c.attempts),c.healthy,withdrawn,publisherResponded,c.attempts.some(a=>a.error==='FINANCIAL_SOURCE_RULE_CONFLICT')]);
  }
  await db.query('COMMIT');
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}
// A short SQL lease, not an open transaction, spans external I/O. Restart is safe.
export async function refreshReferenceTick(pool:Pool,fetcher:typeof fetch=fetch){
 await pool.query('INSERT INTO public_reference.refresh(id) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING',[[...specs.keys()]]);
 const q=await pool.query(`WITH sel AS (SELECT id FROM public_reference.refresh WHERE due_at<=now() AND (lease_until IS NULL OR lease_until<now())
 ORDER BY due_at,id LIMIT 2 FOR UPDATE SKIP LOCKED) UPDATE public_reference.refresh h SET lease=$1,lease_until=now()+interval '3 minutes' FROM sel WHERE h.id=sel.id RETURNING h.id,h.lease,h.program_blocked_urls`,[randomUUID()]);
 await Promise.all(q.rows.map(j=>runClaim(pool,{id:j.id,lease:j.lease,program_blocked_urls:j.program_blocked_urls},fetcher)));
 const hist=await pool.query(`WITH sel AS (SELECT id,day FROM public_reference.backfill WHERE attempted_at IS NULL AND (lease_until IS NULL OR lease_until<now()) ORDER BY day DESC LIMIT 1 FOR UPDATE SKIP LOCKED)
 UPDATE public_reference.backfill b SET lease=$1,lease_until=now()+interval '3 minutes' FROM sel WHERE b.id=sel.id AND b.day=sel.day RETURNING b.id,to_char(b.day,'YYYY-MM-DD') AS day,b.lease`,[randomUUID()]);
 if(hist.rowCount){const j=hist.rows[0]!;await runClaim(pool,{id:j.id,day:j.day,lease:j.lease},fetcher);}
 // Keep recent versions plus the newest snapshot of EACH quality even during a prolonged outage.
 if(q.rowCount){await pool.query(`DELETE FROM public_reference.snapshot old WHERE observed_at<now()-interval '93 days' AND EXISTS
 (SELECT 1 FROM public_reference.snapshot n WHERE n.source_id=old.source_id AND n.quality=old.quality AND n.observed_at>old.observed_at AND n.target_day>=old.target_day)`);
 await pool.query("DELETE FROM public_reference.backfill WHERE attempted_at<now()-interval '1 day'");}
}
