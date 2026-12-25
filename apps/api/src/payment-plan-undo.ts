import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {HttpError} from './types.ts';

// One short-lived receipt per editor. No client-supplied row is ever restored;
// no undo payload in browser storage, logs, backups, or a new persistent table.
type Receipt={key:string;generation:string;session:string;family:string;revision:string;before:{series:string;exceptions:string};expires:number};
const receipts=new Map<string,Receipt>(),ttl=60_000;
const stale=():never=>{throw new HttpError(409,'PAYMENT_PLAN_UNDO_CHANGED');};
export async function planFamily(db:PoolClient,user:string,id:string){
 const r=await db.query('SELECT coalesce(family_id,id)::text AS family FROM finance.payment_plan_series WHERE user_id=$1 AND id=$2',[user,id]);
 return r.rows[0]?.family as string|undefined;
}
const matches='s.user_id=$1 AND coalesce(s.family_id,s.id)=$2';
export async function capturePlanFamily(db:PoolClient,user:string,family:string){
 const r=await db.query<{series:string;exceptions:string;n:number}>(`WITH family AS (SELECT * FROM finance.payment_plan_series s WHERE ${matches} LIMIT 513),
 exceptions AS (SELECT e.* FROM finance.payment_plan_exception e JOIN family f ON f.user_id=e.user_id AND f.id=e.series_id LIMIT 513)
 SELECT coalesce((SELECT jsonb_agg(f)::text FROM family f),'[]') series,
 coalesce((SELECT jsonb_agg(e)::text FROM exceptions e),'[]') exceptions,
 ((SELECT count(*) FROM family)+(SELECT count(*) FROM exceptions))::int n`,[user,family]);
 const row=r.rows[0]!;
 return row.n<=512&&Buffer.byteLength(row.series)+Buffer.byteLength(row.exceptions)<=256_000?{series:row.series,exceptions:row.exceptions}:null;
}
export async function fencePlanWrite(db:PoolClient,user:string){
 // Keep financial revision unchanged, but give each committed plan write its own
 // row-version fence. Resets, unrelated workspace writes and other workers invalidate it.
 return (await db.query<{stamp:string}>('UPDATE finance.workspace SET revision=revision WHERE user_id=$1 RETURNING xmin::text AS stamp',[user])).rows[0]!.stamp;
}
export function keepPlanUndo(user:string,session:string,generation:string,family:string,revision:string,before:NonNullable<Awaited<ReturnType<typeof capturePlanFamily>>>){
 const key=randomUUID();
 receipts.delete(user);
 if(receipts.size>=64)receipts.delete(receipts.keys().next().value!);
 receipts.set(user,{key,session,generation,family,revision,before,expires:Date.now()+ttl});
 setTimeout(()=>{if(receipts.get(user)?.key===key)receipts.delete(user);},ttl).unref();
 return key;
}
export async function undoPaymentPlan(db:PoolClient,user:string,session:string,generation:string,key:string){
 const item=receipts.get(user);
 if(!item||item.key!==key||item.session!==session||item.generation!==generation||Date.now()>=item.expires)return stale();
 const r=await db.query('SELECT xmin::text stamp FROM finance.workspace WHERE user_id=$1 AND generation=$2 FOR UPDATE',[user,generation]);
 if(r.rows[0]?.stamp!==item.revision)return stale();
 const params=[user,item.family];
 // Exact family image, including superseded segments, exceptions and split bounds.
 await db.query(`DELETE FROM finance.payment_plan_exception e USING finance.payment_plan_series s WHERE ${matches} AND e.user_id=s.user_id AND e.series_id=s.id`,params);
 await db.query(`DELETE FROM finance.payment_plan_series s WHERE ${matches} AND NOT EXISTS(SELECT 1 FROM jsonb_to_recordset($3::jsonb) b(id uuid) WHERE b.id=s.id)`,[...params,item.before.series]);
 const cols='kind,amount_minor,title,comment,anchor_day,start_day,recurrence,end_day,cutoff_day,family_id,segment_depth,chain_stop,split_day';
 await db.query(`INSERT INTO finance.payment_plan_series(user_id,id,revision,${cols})
 SELECT user_id,id,revision+1,${cols} FROM jsonb_populate_recordset(NULL::finance.payment_plan_series,$2::jsonb) WHERE user_id=$1
 ON CONFLICT(user_id,id) DO UPDATE SET ${cols.split(',').map(col=>col+'=excluded.'+col).join(',')}`,[user,item.before.series]);
 await db.query(`INSERT INTO finance.payment_plan_exception SELECT * FROM jsonb_populate_recordset(NULL::finance.payment_plan_exception,$2::jsonb) WHERE user_id=$1`,[user,item.before.exceptions]);
 await fencePlanWrite(db,user);
 return {ok:true};
}
