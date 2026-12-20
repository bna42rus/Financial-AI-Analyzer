/** Public 10A only. Independent, test-owned observation of committed durable
 * effects in the disposable DB. No test hooks in the production service. */
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const version='cashneuro-public-10a-readonly-effects/1';
const auditSchema='public_10a_effect_audit';
const dbName=/^finance_security_test_[a-f0-9]{16}$/u;
const actorName=/^public-10a-[a-f0-9-]{36}$/u;
const relation=/^(?:finance|commerce)\.[a-z][a-z0-9_]{0,62}$/u;
const sha=/^[a-f0-9]{64}$/u;
const uint=/^(?:0|[1-9][0-9]{0,19})$/u;
// Only protocol state explicitly written to deliver the current read. The
// actor's preferences, finance action/preview/confirmation, ingestion/review,
// classifier, read-cache, payments, access and model/usage budgets are NOT
// exceptions. Authentication and rate buckets are outside finance/commerce.
const bookkeeping=Object.freeze([
  'finance.analyzer_chat','finance.analyzer_dependency','finance.analyzer_message','finance.analyzer_statement_dependency',
  'finance.analyzer_task_book','finance.analyzer_task_request','finance.assistant_conversation','finance.assistant_run',
]);
const alwaysProtect=Object.freeze([
  'commerce.access_checkout','commerce.access_cycle','commerce.ai_cost_reservation','commerce.ai_project_budget',
  'commerce.ai_topup_order','commerce.ai_user_budget','commerce.analyzer_request','commerce.analyzer_usage',
  'commerce.autorenewal','commerce.payment_card','finance.account','finance.account_alias','finance.action',
  'finance.analyzer_global_change','finance.analyzer_globals','finance.assistant_profile','finance.budget','finance.category',
  'finance.category_binding','finance.classification_assignment','finance.classification_dispatch','finance.component',
  'finance.counterparty','finance.counterparty_alias','finance.ingestion_batch','finance.ingestion_file','finance.ingestion_row',
  'finance.link','finance.obligation','finance.obligation_settlement','finance.operations_view','finance.overview_view',
  'finance.review_command','finance.rule','finance.source_observation','finance.transaction','finance.workspace',
]);
export const public10aReadEffectsPolicy=Object.freeze({version,excluded:bookkeeping,alwaysProtect});
const record=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x:unknown,names:readonly string[]):x is JsonObject=>record(x)&&Object.keys(x).length===names.length&&names.every(k=>Object.hasOwn(x,k));
const digest=(x:unknown):x is string=>typeof x==='string'&&sha.test(x);
const whole=(x:unknown):x is string=>typeof x==='string'&&uint.test(x);
const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const sortedUnique=(s:readonly string[])=>s.length>0&&s.every((item,i)=>i===0||s[i-1]!<item);
const fail=():never=>{throw Error('PUBLIC_10A_EFFECTS_OBSERVER_UNAVAILABLE');};
type Reader=Pick<Pool,'connect'>;

const sqlInventory=`
  SELECT n.nspname||'.'||c.relname AS relation
  FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname IN ('finance','commerce') AND c.relkind IN ('r','p')
  ORDER BY (n.nspname||'.'||c.relname) COLLATE "C"
`;
async function inventory(db:Pick<PoolClient,'query'>){
  const found=(await db.query<{relation:string}>(sqlInventory)).rows.map(x=>x.relation);
  if(!validInventory(found))return fail();
  return found;
}
function validInventory(names:unknown):names is string[]{
  if(!Array.isArray(names)||names.length<alwaysProtect.length+bookkeeping.length||names.length>200||
    !names.every(x=>typeof x==='string'&&relation.test(x))||!sortedUnique(names))return false;
  const set=new Set(names);
  return [...bookkeeping,...alwaysProtect].every(name=>set.has(name));
}
const protectedTables=(names:readonly string[])=>names.filter(name=>!bookkeeping.includes(name));
function ident(x:string){
  if(!relation.test(x))return fail();
  return x.split('.').map(part=>'"'+part+'"').join('.');
}

type RowProof=Readonly<{relation:string;rows:string;digest:string}>;
type Snapshot=Readonly<{relations:readonly RowProof[];events:string}>;
type Request=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Scope=Readonly<{requestId:string;basisDigest:string;sourceDigest:string;resultDigest:string;planDigest:string;
  actorDigest:string;chatId:string;chatEpoch:string;generation:string}>;
type Joined=Readonly<{request:unknown;visibleResponse:unknown;stageJournal:unknown;execution?:unknown}>;
type EffectsObserved=Joined&Readonly<{financialBeforeHash:unknown;financialAfterHash:unknown}>;
type Journal=Readonly<{messages:number;actorActions:number;actionLinks:number;legacyContexts:number;
  modelRequests:number;reservations:number;usage:number;calls:number}>;
type ReadAttestation=Readonly<{version:string;scope:Scope;inventory:readonly string[];excluded:readonly string[];
  before:Snapshot;after:Snapshot;journal:Journal}>;
function scopeOf(o:Joined):Scope|undefined{
  const {request,visibleResponse,stageJournal,execution}=o;
  if(!record(request)||!record(visibleResponse)||visibleResponse.httpStatus!==200||!record(visibleResponse.body)||
    !record(visibleResponse.body.result)||!record(visibleResponse.body.answer)||!record(stageJournal)||!record(execution))return;
  const {body}=visibleResponse, result=body.result;
  if(!record(result))return;
  const p=stageJournal.publication,t=stageJournal.localRouteTrace;
  if(!record(p)||!record(t)||!Array.isArray(stageJournal.outcomes)||
    stageJournal.requestState!=='completed'||stageJournal.observedLane!=='local'||stageJournal.observedCallReceipts!==0||
    stageJournal.observedReservations!==0||t.path!=='local'||t.localProof!==true||t.dispatches!==0||
    t.delivery!=='none'||t.modelId!==null||t.tokenIn!==0||t.tokenOut!==0||!['0',0].includes(t.costRub as string|number)||t.replayOf!==null||
    !Array.isArray(execution.outputs)||!execution.outputs.length||typeof request.actor!=='string'||!actorName.test(request.actor)||typeof request.httpRequestId!=='string'||
    typeof request.chatId!=='string'||typeof request.chatEpoch!=='string'||typeof request.generation!=='string'||
    typeof request.text!=='string'||p.version!==recognitionPublicationVersion||p.requestId!==request.httpRequestId||
    t.requestId!==request.httpRequestId||body.id!==request.httpRequestId||result.replayed!==false||result.understandingCalls!==0||
    (execution.status!=='ok'&&execution.status!=='partial')||result.status!==execution.status||result.planDigest!==p.planDigest||
    !digest(p.mac)||!digest(p.resultDigest)||!digest(p.basisDigest)||!digest(p.planDigest)||
    !digest(p.sourceDigest)||p.sourceDigest!==recognitionDigest(request.text)||
    p.resultDigest!==recognitionDigest({reply:body,staged:{outcomes:stageJournal.outcomes,execution,planDigest:p.planDigest}}))return;
  return {requestId:request.httpRequestId,basisDigest:p.basisDigest,sourceDigest:p.sourceDigest,resultDigest:p.resultDigest,
    planDigest:p.planDigest,actorDigest:recognitionDigest(request.actor),chatId:request.chatId,chatEpoch:request.chatEpoch,generation:request.generation};
}
function validSnapshot(v:unknown,expected:readonly string[]):v is Snapshot{
  return fields(v,['relations','events'])&&whole(v.events)&&Array.isArray(v.relations)&&v.relations.length===expected.length&&
    v.relations.every((r,i)=>fields(r,['relation','rows','digest'])&&r.relation===expected[i]&&whole(r.rows)&&digest(r.digest));
}
const journalKeys=['messages','actorActions','actionLinks','legacyContexts','modelRequests','reservations','usage','calls'] as const;

/** Adjudicate the original read-only side-effects gate, not application
 * semantics. Caller has authenticated the immutable private capture and must
 * use this only for an original read-only case (never a proposal/mutation).
 * Missing authority is NOT_RUN; an observed protected mutation is FAIL. */
export function gradePublic10aReadEffects(effects:unknown,observed:EffectsObserved):'PASS'|'FAIL'|'NOT_RUN'{
  try{
    if(!record(effects))return 'NOT_RUN';
    const a=effects.readOnlyAttestation, scope=scopeOf(observed), req=observed.request;
    if(!scope||!record(req)||!fields(a,['version','scope','inventory','excluded','before','after','journal'])||a.version!==version||
      !isDeepStrictEqual(a.scope,scope)||!isDeepStrictEqual(a.excluded,bookkeeping))return 'NOT_RUN';
    const names=a.inventory,j=a.journal,legacyScope=effects.scope;
    if(!validInventory(names)||!fields(j,journalKeys)||journalKeys.some(k=>!count(j[k]))||
      !fields(legacyScope,['actor','relations'])||legacyScope.actor!==req.actor||
      !Array.isArray(legacyScope.relations)||!legacyScope.relations.length||
      legacyScope.relations.some(name=>typeof name!=='string'||!names.includes('finance.'+name)||bookkeeping.includes('finance.'+name))||
      !digest(effects.beforeHash)||!digest(effects.afterHash)||effects.beforeHash!==observed.financialBeforeHash||
      effects.afterHash!==observed.financialAfterHash)return 'NOT_RUN';
    const expected=protectedTables(names), b=a.before, c=a.after;
    if(!validSnapshot(b,expected)||!validSnapshot(c,expected)||BigInt(c.events)<BigInt(b.events)||j.messages!==1)return 'NOT_RUN';
    const visible=observed.visibleResponse;
    if(!record(visible)||!record(visible.body)||!record(visible.body.answer))return 'NOT_RUN';
    if(effects.beforeHash!==effects.afterHash||b.events!==c.events||!isDeepStrictEqual(b.relations,c.relations)||
      j.actorActions!==0||j.actionLinks!==0||j.legacyContexts!==0||j.modelRequests!==0||j.reservations!==0||j.usage!==0||j.calls!==0||
      Object.hasOwn(visible.body.answer,'proposal'))return 'FAIL';
    return 'PASS';
  }catch{return 'NOT_RUN';}
}

async function transaction<T>(pool:Reader,write:boolean,f:(db:PoolClient)=>Promise<T>){
  const db=await pool.connect();
  try{
    await db.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result=await f(db);await db.query('COMMIT');return result;
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
}

/** Attach only to postgresFixture()'s private disposable database, never to a
 * user's DB. Whole finance/commerce tables are in scope, not just operations
 * selected for the answer. The DB returns only count+digest, no record values.
 * Append-only AFTER triggers catch committed writes even if reverted within
 * the turn. Rolled-back uncommitted changes are not a durable side effect. */
export async function installPublic10aReadEffectsObserver(owner:Reader){
  const tables=await transaction(owner,true,async db=>{
    const checked=(await db.query<{name:string;superuser:boolean}>(
      "SELECT current_database() AS name,(SELECT rolsuper FROM pg_catalog.pg_roles WHERE rolname=current_user) AS superuser")).rows[0];
    if(!checked?.superuser||!dbName.test(checked.name))return fail();
    const names=await inventory(db);
    await db.query(`
      CREATE SCHEMA ${auditSchema};
      REVOKE ALL ON SCHEMA ${auditSchema} FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
      CREATE TABLE ${auditSchema}.events (relation text NOT NULL,operation text NOT NULL);
      REVOKE ALL ON TABLE ${auditSchema}.events FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
      CREATE FUNCTION ${auditSchema}.record_change() RETURNS trigger
       LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $audit$
       BEGIN
        INSERT INTO ${auditSchema}.events VALUES(TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME,TG_OP);
        RETURN NULL;
       END $audit$;
      REVOKE ALL ON FUNCTION ${auditSchema}.record_change() FROM PUBLIC,finance_api,control_api,mail_finance,mail_control;
    `);
    for(const name of protectedTables(names)){
      const table=ident(name);
      await db.query(`CREATE TRIGGER public_10a_row AFTER INSERT OR UPDATE OR DELETE ON ${table}
        FOR EACH ROW EXECUTE FUNCTION ${auditSchema}.record_change();
        CREATE TRIGGER public_10a_truncate AFTER TRUNCATE ON ${table}
        FOR EACH STATEMENT EXECUTE FUNCTION ${auditSchema}.record_change()`);
    }
    return Object.freeze(names);
  });
  const targets=protectedTables(tables);
  const aggregates=targets.map(name=>`SELECT '${name}' AS relation,count(*)::text AS rows,
    pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
      coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C")::text,'[]'),'UTF8')),'hex') AS digest
    FROM ${ident(name)} t`).join(' UNION ALL ');
  const snapshot=async(db:PoolClient):Promise<Snapshot>=>{
    // A changed schema or a missing/disabled observer cannot yield PASS.
    if(!isDeepStrictEqual(await inventory(db),tables))return fail();
    const triggers=await db.query<{name:string;verify:number}>(`
      SELECT n.nspname||'.'||c.relname AS name,count(*)::int AS verify
      FROM pg_catalog.pg_trigger tr JOIN pg_catalog.pg_class c ON c.oid=tr.tgrelid
      JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
      WHERE tr.tgfoid='${auditSchema}.record_change()'::regprocedure AND tr.tgenabled='O'
       AND ((tr.tgname='public_10a_row' AND tr.tgtype=29) OR (tr.tgname='public_10a_truncate' AND tr.tgtype=32))
      GROUP BY n.nspname,c.relname ORDER BY (n.nspname||'.'||c.relname) COLLATE "C"`);
    if(triggers.rows.length!==targets.length||triggers.rows.some((r,i)=>r.name!==targets[i]||r.verify!==2))return fail();
    const before=(await db.query<RowProof>('SELECT * FROM ('+aggregates+') q ORDER BY q.relation COLLATE "C"')).rows;
    const {events}=(await db.query<{events:string}>('SELECT count(*)::text AS events FROM '+auditSchema+'.events')).rows[0]!;
    const result={relations:before,events};
    if(!validSnapshot(result,targets))return fail();
    return result;
  };
  return Object.freeze({
    async begin(actor:string,request:Request){
      if(!actorName.test(actor))return fail();
      const tracked=Object.freeze({...request});
      const before=await transaction(owner,false,snapshot);
      let finished=false;
      const finish=async (observation:Joined):Promise<ReadAttestation|undefined>=>{
        if(finished)return fail();
        finished=true;
        const scope=scopeOf(observation);
        if(!scope)return;
        if(scope.actorDigest!==recognitionDigest(actor)||scope.requestId!==tracked.id||scope.chatId!==tracked.chatId||
          scope.chatEpoch!==tracked.chatEpoch||scope.generation!==tracked.generation||
          scope.sourceDigest!==recognitionDigest(tracked.text))return fail();
        const {after,journal}=await transaction(owner,false,async db=>{
          const after=await snapshot(db);
          const journal=(await db.query<Journal>(`
            SELECT
              (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2 AND chat_id=$3) AS messages,
              (SELECT count(*)::int FROM finance.action WHERE user_id=$1 AND id=$2) AS "actorActions",
              (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2 AND action_id IS NOT NULL) AS "actionLinks",
              (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2 AND context IS NOT NULL) AS "legacyContexts",
              (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2) AS "modelRequests",
              (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2) AS reservations,
              (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS usage,
              (SELECT jsonb_array_length(receipt->'calls') FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2) AS calls
          `,[actor,tracked.id,tracked.chatId])).rows[0];
          if(!journal||journalKeys.some(k=>!count(journal[k])))return fail();
          return {after,journal};
        });
        return {version,scope,inventory:tables,excluded:bookkeeping,before,after,journal};
      };
      // Refused transport may have no valid proof/Plan to grade. A separate
      // protected whole-table/event check can still attest no business write.
      return Object.assign(finish,{async refusalLeftProtectedStateUnchanged(){
        if(finished)return fail();
        finished=true;
        return isDeepStrictEqual(before,await transaction(owner,false,snapshot));
      }});
    },
  });
}
