import {capturePlanFamily,fencePlanWrite,keepPlanUndo,planFamily,undoPaymentPlan} from './payment-plan-undo.ts';
import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { choice, dateFact, object, uuid } from '../../../packages/finance-core/src/model.ts';
import { parsePersistedMinor } from '../../../packages/finance-core/src/money.ts';
import { paymentKinds, paymentRecurrences, paymentOccurrences } from '../../../packages/analyzer/src/payment-plan.ts';
import type { PaymentFields, PaymentPlan, PaymentPlanEntry, PaymentPlanEvent } from '../../../packages/analyzer/src/payment-plan.ts';
import { financialTimezone } from './finance-profile.ts';
import { HttpError } from './types.ts';

type Series = Omit<PaymentPlanEntry, 'date'> & {
  id: string; revision: string; family: string | null; depth: number; splitDay: string | null; chainStop: string | null; anchor: string; start: string; cutoff: string | null;
};
type Exception = { id: string; occurrenceDate: string; date: string | null } & PaymentFields;
type CalendarSeries = Pick<Series, 'id'|'anchor'|'start'|'repeat'|'endDate'|'cutoff'>;
type CalendarException = Pick<Exception, 'id'|'occurrenceDate'|'date'>;

// Both the calendar and the bounded scenario read use the same physical
// occurrence identities. A moved override suppresses its original day;
// distinct same-day rows remain distinct and are never deduplicated by amount.
function calendarOccurrences<S extends CalendarSeries,E extends CalendarException>(series:S[],exceptions:E[]){
  const suppressed=new Set(exceptions.map(row=>eventKey(row.id,row.occurrenceDate)));
  const byId=new Map(series.map(row=>[row.id,row]));
  function* between(from:string,through:string){
    for(const row of series)for(const date of paymentOccurrences(row,from,through))
      if(!suppressed.has(eventKey(row.id,date)))yield {series:row,date,occurrenceDate:date,override:undefined};
    for(const row of exceptions){
      const parent=byId.get(row.id);
      if(parent&&row.date&&row.date>=from&&row.date<=through)
        yield {series:parent,date:row.date,occurrenceDate:row.occurrenceDate,override:row};
    }
  }
  return {between,suppressed,byId};
}

const dayMillis = 86_400_000;
const upcomingLimit = 12;
const lastDay = '9999-12-31';
const fields = 'kind,amount_minor::text AS "amountMinor",title,comment';
const columns = `id,revision::text,family_id AS family,segment_depth AS depth,split_day::text AS "splitDay",chain_stop::text AS "chainStop",${fields},anchor_day::text AS anchor,start_day::text AS start,
 recurrence AS repeat,end_day::text AS "endDate",cutoff_day::text AS cutoff`;
const invalid = (): never => { throw new HttpError(400, 'INVALID_INPUT'); };
const changed = (): never => { throw new HttpError(409, 'PAYMENT_PLAN_CHANGED'); };
const maxDate = (a: string, b: string) => a > b ? a : b;
const eventKey = (id: string, date: string) => id + ':' + date;
const earlier = (a: string | null, b: string | null) => a && b ? (a < b ? a : b) : a ?? b;
const outsideSeries = (value: PaymentPlanEntry | null, stop: string | null) =>
  !!value && !!stop && (value.date >= stop || (!!value.endDate && value.endDate >= stop));

function day(value: unknown): string {
  const parsed = dateFact({ precision: 'day', date: value });
  if (parsed.precision !== 'day' || parsed.date.startsWith('0000-')) return invalid();
  return parsed.date;
}

function text(value: unknown, limit: number, optional = false): string {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return invalid();
  const trimmed = value.trim();
  if (!trimmed && !optional) return invalid();
  return trimmed;
}

function entry(value: unknown, single = false): PaymentPlanEntry {
  const row = object(value, ['kind', 'amountMinor', 'title', 'comment', 'date', 'repeat', 'endDate']);
  if (typeof row.amountMinor !== 'string' || !/^[1-9]\d{0,18}$/u.test(row.amountMinor) || /\D/u.test(row.amountMinor)) return invalid();
  const amountMinor = String(parsePersistedMinor(row.amountMinor));
  const date = day(row.date), repeat = choice(row.repeat, paymentRecurrences);
  const endDate = row.endDate == null ? null : day(row.endDate);
  if ((single && repeat !== 'once') || (endDate && (repeat === 'once' || endDate < date))) return invalid();
  return { kind: choice(row.kind, paymentKinds), amountMinor, title: text(row.title, 80),
    comment: text(row.comment ?? '', 240, true), date, repeat, endDate };
}

async function localToday(db: PoolClient, userId: string): Promise<string> {
  const { rows: [row] } = await db.query<{ now: Date }>('SELECT transaction_timestamp() AS now');
  return calendarDay(row!.now, await financialTimezone(db, userId) ?? 'Etc/UTC');
}

function event(series: Series, date: string, occurrenceDate: string, value: PaymentFields = series): PaymentPlanEvent {
  const stop = series.repeat === 'once' ? earlier(series.chainStop, series.cutoff) :
    series.family ? series.chainStop : series.cutoff;
  const last = stop ? new Date(Date.parse(stop) - dayMillis).toISOString().slice(0, 10) : null;
  const endDate = series.repeat === 'once' ? null : last && (!series.endDate || last < series.endDate) ? last : series.endDate;
  return { id: series.id, revision: series.revision, occurrenceDate, date, repeat: series.repeat, endDate, repeatFrom: series.repeat === 'once' ? series.splitDay : null,
    repeatLocked: series.repeat === 'once' && !!series.family && series.depth > 0 && !series.splitDay, seriesThrough: last,
    kind: value.kind, title: value.title, amountMinor: value.amountMinor, comment: value.comment };
}

export async function readPaymentPlan(db: PoolClient, userId: string, generation: string, raw: unknown): Promise<PaymentPlan> {
  const range = object(raw, ['from', 'through']);
  const from = day(range.from), through = day(range.through);
  if (through < from || Date.parse(through) - Date.parse(from) >= 42 * dayMillis) return invalid();
  const today = await localToday(db, userId);
  const { rows: exceptions } = await db.query<Exception>(`SELECT series_id AS id,occurrence_day::text AS "occurrenceDate",
   event_day::text AS date,${fields} FROM finance.payment_plan_exception
   WHERE user_id=$1 AND (occurrence_day BETWEEN $2 AND $3 OR event_day BETWEEN $2 AND $3 OR occurrence_day >= $4 OR event_day >= $4)`,
  [userId, from, through, today]);
  const { rows: series } = await db.query<Series>(`SELECT ${columns} FROM finance.payment_plan_series
   WHERE user_id=$1 AND ((start_day <= $3 AND (end_day IS NULL OR end_day >= $2) AND (cutoff_day IS NULL OR cutoff_day > $2))
     OR (COALESCE(end_day, DATE '9999-12-31') >= $4 AND (cutoff_day IS NULL OR cutoff_day > $4)
       AND (recurrence <> 'once' OR start_day >= $4)) OR id=ANY($5::uuid[]))`,
  [userId, from, through, today, [...new Set(exceptions.map(row => row.id))]]);

  const {between,suppressed,byId}=calendarOccurrences(series,exceptions);
  const events=[...between(from,through)].map(row=>event(row.series,row.date,row.occurrenceDate,row.override));
  const upcoming: PaymentPlanEvent[] = [];
  for (const row of series) {
    let remaining = upcomingLimit;
    for (const date of paymentOccurrences(row, today, lastDay)) {
      if (suppressed.has(eventKey(row.id, date))) continue;
      upcoming.push(event(row, date, date));
      if (--remaining === 0) break;
    }
  }
  for (const row of exceptions) {
    const parent = byId.get(row.id);
    if (!parent || !row.date) continue;
    const shown = event(parent, row.date, row.occurrenceDate, row);
    if (row.date >= today) upcoming.push(shown);
  }
  const order = (a: PaymentPlanEvent, b: PaymentPlanEvent) => a.date.localeCompare(b.date) ||
    a.title.localeCompare(b.title, 'ru') || a.id.localeCompare(b.id) || a.occurrenceDate.localeCompare(b.occurrenceDate);
  return { generation, today, events: events.sort(order), upcoming: upcoming.sort(order).slice(0, upcomingLimit) };
}

const scenarioSourceLimit=128;
export const scenarioPaymentEventLimit=64;
/** Internal candidate only. Caller must hold the same owned workspace lock
 * as the real calendar; no titles, comments, upcoming list or other tables. */
export async function readBoundedPaymentScenarioWindow(db:PoolClient,userId:string,start:string,end:string){
  const from=day(start),through=day(end);
  if(through<from||Date.parse(through)-Date.parse(from)>=42*dayMillis)return invalid();
  type SourceSeries=CalendarSeries&Pick<Series,'revision'|'kind'|'amountMinor'>;
  type SourceException=CalendarException&{kind:PaymentFields['kind']|null;amountMinor:string|null};
  const {rows:exceptions}=await db.query<SourceException>(`SELECT series_id AS id,occurrence_day::text AS "occurrenceDate",
   event_day::text AS date,kind,amount_minor::text AS "amountMinor" FROM finance.payment_plan_exception
   WHERE user_id=$1 AND (occurrence_day BETWEEN $2 AND $3 OR event_day BETWEEN $2 AND $3)
   ORDER BY series_id,occurrence_day LIMIT $4`,[userId,from,through,scenarioSourceLimit+1]);
  if(exceptions.length>scenarioSourceLimit)return null;
  const {rows:series}=await db.query<SourceSeries>(`SELECT id,revision::text,kind,amount_minor::text AS "amountMinor",
   anchor_day::text AS anchor,start_day::text AS start,recurrence AS repeat,end_day::text AS "endDate",cutoff_day::text AS cutoff
   FROM finance.payment_plan_series WHERE user_id=$1 AND ((start_day<=$3 AND (end_day IS NULL OR end_day>=$2)
   AND (cutoff_day IS NULL OR cutoff_day>$2)) OR id=ANY($4::uuid[])) ORDER BY id LIMIT $5`,
  [userId,from,through,[...new Set(exceptions.map(row=>row.id))],scenarioSourceLimit+1]);
  if(series.length>scenarioSourceLimit||exceptions.some(row=>!series.some(parent=>parent.id===row.id)))return null;
  const events:{date:string;kind:PaymentFields['kind'];amountMinor:string}[]=[];
  for(const row of calendarOccurrences(series,exceptions).between(from,through)){
    const value=row.override??row.series;
    if(!value.kind||!value.amountMinor||events.length>=scenarioPaymentEventLimit)return null;
    events.push({date:row.date,kind:value.kind,amountMinor:value.amountMinor});
  }
  return {events,source:{series,exceptions}};
}

/** The finance HTTP handler owns the authenticated transaction and locks the workspace. */
export async function changePaymentPlan(db: PoolClient,userId:string,generation:string,raw:unknown,session=''){
  if (typeof raw!=='object'||!raw||Array.isArray(raw))return invalid();
  const v=raw as Record<string,unknown>;
  if(v.kind==='undo'){
    const r=object(v,['kind','generation','undoId']);
    if(!session||uuid(r.generation)!==generation)return changed();
    return undoPaymentPlan(db,userId,session,generation,uuid(r.undoId));
  }
  const {withUndo,...mutation}=v;
  if(withUndo!==undefined&&withUndo!==true)return invalid();
  if(uuid(mutation.generation)!==generation)throw new HttpError(409,'GENERATION_CHANGED');
  const id=uuid(mutation.id),existing=withUndo&&session?await planFamily(db,userId,id):undefined;
  const family=existing??id;
  const before=withUndo&&session&&!(mutation.kind==='create'&&existing)?await capturePlanFamily(db,userId,family):null;
  const result=await applyPaymentPlan(db,userId,generation,mutation);
  const stamp=await fencePlanWrite(db,userId);
  return before?{...result,undoId:keepPlanUndo(userId,session,generation,family,stamp,before)}:result;
}
async function applyPaymentPlan(db: PoolClient, userId: string, generation: string, raw: unknown) {
  const r = object(raw, ['kind', 'generation', 'id', 'revision', 'occurrenceDate', 'scope', 'entry', 'newId']);
  if (uuid(r.generation) !== generation) throw new HttpError(409, 'GENERATION_CHANGED');
  const id = uuid(r.id);
  const { rows: [old] } = await db.query<Series>(`SELECT ${columns} FROM finance.payment_plan_series WHERE user_id=$1 AND id=$2 FOR UPDATE`, [userId, id]);

  async function insert(seriesId: string, value: PaymentPlanEntry, anchor = value.date,
    family = seriesId, depth = 0, chainStop: string | null = null, splitDay: string | null = null) {
    const result = await db.query(`INSERT INTO finance.payment_plan_series
      (user_id,id,kind,amount_minor,title,comment,anchor_day,start_day,recurrence,end_day,family_id,segment_depth,chain_stop,cutoff_day,split_day)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14) ON CONFLICT(user_id,id) DO NOTHING`,
    [userId, seriesId, value.kind, value.amountMinor, value.title, value.comment, anchor, value.date, value.repeat, value.endDate, family, depth, chainStop, splitDay]);
    if (!result.rowCount) return changed();
    return { ok: true };
  }

  if (r.kind === 'create') {
    object(raw, ['kind', 'generation', 'id', 'entry']);
    const value = entry(r.entry);
    if (!old) return insert(id, value);
    return old.revision === '0' && old.anchor === old.start && old.cutoff === null &&
      isDeepStrictEqual(value, { kind: old.kind, amountMinor: old.amountMinor, title: old.title, comment: old.comment,
        date: old.start, repeat: old.repeat, endDate: old.endDate }) ? { ok: true } : changed();
  }
  const kind = choice(r.kind, ['edit', 'delete']);
  object(raw, kind === 'edit' ? ['kind', 'generation', 'id', 'revision', 'occurrenceDate', 'scope', 'entry', 'newId'] :
    ['kind', 'generation', 'id', 'revision', 'occurrenceDate', 'scope']);
  const occurrence = day(r.occurrenceDate), scope = choice(r.scope, ['single', 'following']);
  if (!old || old.revision !== r.revision) return changed();
  const value = kind === 'edit' ? entry(r.entry, old.repeat !== 'once' && scope === 'single') : null;
  const baseExists = !paymentOccurrences(old, occurrence, occurrence).next().done;
  // The form's revision is local to the selected segment. Changes further
  // along its timeline must invalidate an old "this and following" editor.
  const closingTail = kind === 'delete' && scope === 'following' ? occurrence : null;
  if (old.family && old.depth > 0) await db.query(
    `UPDATE finance.payment_plan_series SET revision=revision+1,
     chain_stop=CASE WHEN $4::date IS NULL THEN chain_stop ELSE LEAST(chain_stop,$4) END
     WHERE user_id=$1 AND family_id=$2 AND segment_depth<$3`,
    [userId,old.family,old.depth,closingTail]);

  if (old.repeat === 'once') {
    if (!baseExists || scope !== 'single' || r.newId !== undefined) return invalid();
    if (outsideSeries(value, earlier(old.chainStop, old.cutoff))) throw new HttpError(409, 'PAYMENT_PLAN_SERIES_BOUNDARY');
    // A linked one-time entry can be moved by itself. That move must not
    // change the original floor if it is later expanded back to a series.
    if (value && value.repeat !== 'once') {
      if (old.family && old.depth > 0 && !old.splitDay) throw new HttpError(409, 'PAYMENT_PLAN_REPEAT_HISTORY_UNKNOWN');
      if (old.splitDay && value.date < old.splitDay) throw new HttpError(409, 'PAYMENT_PLAN_BEFORE_OCCURRENCE');
    }
    if (value) {
      await db.query(`UPDATE finance.payment_plan_series SET kind=$3,amount_minor=$4,title=$5,comment=$6,
        anchor_day=$7,start_day=$7,recurrence=$8,end_day=$9 WHERE user_id=$1 AND id=$2`,
      [userId, id, value.kind, value.amountMinor, value.title, value.comment, value.date, value.repeat, value.endDate]);
    } else await db.query('DELETE FROM finance.payment_plan_series WHERE user_id=$1 AND id=$2', [userId, id]);
    return { ok: true };
  }
  const { rows: [override] } = await db.query<{ date: string | null }>(`SELECT event_day::text AS date FROM finance.payment_plan_exception
    WHERE user_id=$1 AND series_id=$2 AND occurrence_day=$3`, [userId, id, occurrence]);
  if ((override ? !override.date : !baseExists)) return changed();
  if (scope === 'single') {
    if (r.newId !== undefined) return invalid();
    if (!baseExists && !value) {
      await db.query('DELETE FROM finance.payment_plan_exception WHERE user_id=$1 AND series_id=$2 AND occurrence_day=$3', [userId, id, occurrence]);
    } else {
      await db.query(`INSERT INTO finance.payment_plan_exception(user_id,series_id,occurrence_day,event_day,kind,amount_minor,title,comment)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id,series_id,occurrence_day) DO UPDATE SET
        event_day=excluded.event_day,kind=excluded.kind,amount_minor=excluded.amount_minor,title=excluded.title,comment=excluded.comment`,
      [userId, id, occurrence, value?.date ?? null, value?.kind ?? null, value?.amountMinor ?? null, value?.title ?? null, value?.comment ?? null]);
    }
    await db.query('UPDATE finance.payment_plan_series SET revision=revision+1 WHERE user_id=$1 AND id=$2', [userId, id]);
    return { ok: true };
  }

  const today = await localToday(db, userId);
  const displayedDay = override?.date ?? occurrence;
  if (!baseExists || occurrence < today || displayedDay < today || (value && value.date < today))
    throw new HttpError(409, 'PAYMENT_PLAN_PAST_SERIES');
  // The cut is at the original scheduled occurrence even if a one-time
  // override displays it on another day. A replacement starting before the
  // cut would overlap the retained part of the old series.
  if (value && value.date < occurrence) throw new HttpError(409, 'PAYMENT_PLAN_BEFORE_OCCURRENCE');
  const family = old.family ?? old.id;
  // A pre-0076 segment may have an unknown successor or cancellation. Never
  // extend a replacement past that known boundary or guess a relationship.
  const inheritedStop = old.family ? old.chainStop : old.cutoff;
  // A prior 'delete this and following' is also an intentional boundary:
  // an amount-only edit on an earlier occurrence must not restore deleted dates.
  const chainStop = closingTail && (!inheritedStop || closingTail < inheritedStop) ? closingTail : inheritedStop;
  if (outsideSeries(value, chainStop)) throw new HttpError(409, 'PAYMENT_PLAN_SERIES_BOUNDARY');
  // Supersede all known successor segments of this same user's schedule.
  // Leave their past base occurrences and past display overrides unchanged.
  await db.query(`UPDATE finance.payment_plan_exception e SET event_day=NULL,kind=NULL,amount_minor=NULL,title=NULL,comment=NULL
    FROM finance.payment_plan_series s WHERE e.user_id=$1 AND s.user_id=e.user_id AND s.id=e.series_id AND s.family_id=$2
    AND s.segment_depth>$3 AND e.event_day >= $4`, [userId, family, old.depth, today]);
  await db.query(`UPDATE finance.payment_plan_series SET cutoff_day=GREATEST(start_day,$4::date)
    WHERE user_id=$1 AND family_id=$2 AND segment_depth>$3 AND (cutoff_day IS NULL OR cutoff_day>GREATEST(start_day,$4::date))`,
  [userId, family, old.depth, today]);
  await db.query('UPDATE finance.payment_plan_series SET cutoff_day=$3,family_id=$4,chain_stop=$5 WHERE user_id=$1 AND id=$2',
    [userId, id, occurrence, family, chainStop]);
  await db.query(`DELETE FROM finance.payment_plan_exception WHERE user_id=$1 AND series_id=$2
    AND occurrence_day >= $3 AND (event_day IS NULL OR event_day >= $4)`, [userId, id, occurrence, today]);
  if (!value) return { ok: true };
  // Editing amounts in a clamped February occurrence must keep the original
  // day number even though this new segment starts in February.
  const keepAnchor = value.repeat === old.repeat && value.date === occurrence;
  return insert(uuid(r.newId), value, keepAnchor ? old.anchor : value.date, family, old.depth + 1, chainStop, occurrence);
}
