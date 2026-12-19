import type { PoolClient } from 'pg';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { obligationOccurrences } from '../../../packages/analyzer/src/obligations.ts';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { upcomingPaymentRequest } from './analyzer-next-upcoming.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { validateRecognitionPlannedObligationBook } from './analyzer-recognition-obligation-list-lineage.ts';
import { readRecognitionPlannedObligationBookLocked } from './analyzer-recognition-obligation-list-reader.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

const version='cashneuro-upcoming-planned-candidate/1';
const maxDays=90,maxRows=240,dayMs=86_400_000;
type Span=Readonly<{start:number;end:number}>;
type Horizon=Readonly<{kind:'numeric_days'|'two_weeks';span:Span}|{kind:'approved_default'}>;
export type UpcomingPlannedSource=Readonly<{frame:RecognitionSourceFrame;scope:'mandatory_outgoing'|'all_outgoing';
 days:number;horizon:Horizon}>;
const issued=new WeakMap<UpcomingPlannedSource,RecognitionExtractionSource>();
const unavailable=(reason:'source_unproved'|'horizon_outside_domain'|'current_snapshot_unavailable'|'projection_unavailable')=>
 freezeRecognitionValue({status:'unavailable' as const,reason});

function exactCivilDay(v:string){
 return v.length===10&&!v.startsWith('0000-')&&(dateFact({precision:'day',date:v}) as {date:string}).date===v;
}
export function upcomingCivilWindow(asOf:string,timezone:string,days:number){
 try{
  if(typeof asOf!=='string'||asOf.length!==24||!Number.isSafeInteger(days)||days<1||days>maxDays)return null;
  const instant=new Date(asOf);
  if(!Number.isFinite(instant.getTime())||instant.toISOString()!==asOf||asOf.startsWith('0000-')||
     typeof timezone!=='string'||!timezone||timezone.length>100)return null;
  const from=calendarDay(instant,timezone);
  if(!exactCivilDay(from))return null;
  // Move on the civil Gregorian calendar, not across local hours/DST.
  const through=new Date(Date.parse(from+'T00:00:00.000Z')+(days-1)*dayMs).toISOString().slice(0,10);
  return exactCivilDay(through)?Object.freeze({from,through}):null;
 }catch(error){if(error instanceof TypeError||error instanceof RangeError)return null;throw error;}
}

/** Bound the old whole-turn reading to the intact source; this is not a
 * registry leaf or generic model answer. Neither an unproved calendar repair
 * nor the legacy double horizon (two weeks AND N days) can produce a plan. */
export function bindRecognitionUpcomingPlannedSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
    basis.checkpointHead!==null||basis.checkpointMac!==null)return unavailable('source_unproved');
 try{
  const {text,syntax,lexical,numbers,wordNumbers,incomplete}=source.evidence;
  if(text.length>512||syntax.length||incomplete.length)return unavailable('source_unproved');
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length+1);
  if(lexical.some(x=>x.kind==='entity'))return unavailable('source_unproved');
  const folded=foldRecognitionText(text),q=folded.value.replace(/[.!?]$/u,'');
  const recognized=upcomingPaymentRequest(q);
  if(!recognized)return unavailable('source_unproved');
  const span=(at:number,length:number)=>({start:folded.spans[at]!.start,end:folded.spans[at+length-1]!.end});
  const numeric=/([0-9]{1,3}) (день|дня|дней)$/du.exec(q);
  const twoWeeks=/(?:две недели)$/u.exec(q);
  let horizon:Horizon;
  if(numeric){
   const [start,end]=numeric.indices![1]!,raw=span(start,end-start);
   const v=numbers[0];
   if(q.includes('две недели')||numbers.length!==1||!v||v.start!==raw.start||v.end!==raw.end||v.quoted||
      !/^(?:0|[1-9][0-9]{0,2})$/u.test(v.raw)||!v.alternatives.some(n=>n.kind==='decimal'&&n.value===v.raw)||
      Number(v.raw)!==recognized.days)return unavailable('source_unproved');
   horizon={kind:'numeric_days',span:span(numeric.index,numeric[0].length)};
  }else if(twoWeeks){
   if(numbers.length||recognized.days!==14)return unavailable('source_unproved');
   horizon={kind:'two_weeks',span:span(twoWeeks.index,twoWeeks[0].length)};
  }else{
   if(numbers.length||wordNumbers.length||recognized.days!==14)return unavailable('source_unproved');
   horizon={kind:'approved_default'};
  }
  if(recognized.days<1||recognized.days>maxDays)return unavailable('horizon_outside_domain');
  const proof=freezeRecognitionValue<UpcomingPlannedSource>({frame:source.frame,scope:recognized.mandatoryOnly?'mandatory_outgoing':'all_outgoing',
   days:recognized.days,horizon});
  issued.set(proof,source);
  return {status:'proved' as const,proof};
 }catch(error){if(error instanceof RecognitionWorkLimit)return unavailable('source_unproved');throw error;}
}

type DisplayRow=Readonly<{date:string;label:string;kind:'mandatory'|'discretionary';plannedMinor:string}>;
/** Ephemeral display projection for an already authorized, fresh read. It
 * consults neither settlement rows nor bank history, so a link (valid, stale,
 * duplicate or missing) cannot be interpreted as paid, unpaid, or remaining
 * money here. Nothing is signed, cached, registered or exposed by API boot. */
export async function readRecognitionUpcomingPlannedLocked(db:PoolClient,scope:TaskScope,proof:UpcomingPlannedSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const live=()=>issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&proof.frame===source.frame&&
   source.frame.basisDigest===recognitionDigest(basis);
 if(!live())return unavailable('source_unproved');
 try{
  if(typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return unavailable('source_unproved');
  const window=upcomingCivilWindow(basis.asOf,basis.timezone,proof.days);
  if(!window)return unavailable('source_unproved');
  const snapshot=await readRecognitionPlannedObligationBookLocked(db,scope,basis,budget);
  if(!snapshot||!live()||!(snapshot.observedAt instanceof Date)||!Number.isFinite(snapshot.observedAt.getTime())||
     Date.parse(basis.asOf)>snapshot.observedAt.getTime()||
     calendarDay(snapshot.observedAt,basis.timezone)!==window.from)return unavailable('current_snapshot_unavailable');
  const entries=validateRecognitionPlannedObligationBook(snapshot.read,basis,budget);
  if(!entries)return unavailable('current_snapshot_unavailable');
  const selected=entries.filter(r=>r.enabled&&(r.entry.kind==='mandatory'||proof.scope==='all_outgoing'&&r.entry.kind==='discretionary'));
  budget.tick(selected.length*(proof.days+1));
  // Existing occurrence and recurrence engine. These rows are *terms only*;
  // the empty settlement argument is not an assertion that no payments exist.
  const rows=obligationOccurrences(selected,window.from,window.through,[]);
  if(rows.length>maxRows||!live())return unavailable('projection_unavailable');
  const terms=new Map(selected.map(r=>[r.id,r]));
  const confirmed:DisplayRow[]=[],conditional:DisplayRow[]=[],displayed=new Set<string>();
  for(const row of rows){
   budget.tick();
   const term=terms.get(row.obligationId);
   if(!term||row.kind!=='mandatory'&&row.kind!=='discretionary'||displayed.has(row.obligationId+'\0'+row.dueDate))
    return unavailable('projection_unavailable');
   displayed.add(row.obligationId+'\0'+row.dueDate);
   const displayRow={date:row.dueDate,label:row.label,kind:row.kind,plannedMinor:row.plannedMinor};
   (term.entry.certainty==='confirmed'?confirmed:conditional).push(displayRow);
  }
  const display={version,quality:'partial' as const,scope:proof.scope,days:proof.days,window,confirmed,conditional,
   paymentProgress:'not_evaluated' as const,historicalForecast:'not_evaluated' as const,coverage:'saved_terms_only' as const,
   notice:'Это сохранённые планы, не подтверждение банка и не остаток к оплате. Фактические платежи и возможные повторения по истории не проверены. Отсутствие записей не доказывает отсутствие будущих платежей.'};
  const shownIds=new Set(rows.map(r=>r.obligationId));
  const edges=selected.filter(r=>shownIds.has(r.id)).map(({id,revision})=>({id,revision,role:'display' as const})).sort((a,b)=>a.id.localeCompare(b.id));
  const lineage={version,requestId:proof.frame.requestId,basisDigest:proof.frame.basisDigest,sourceDigest:proof.frame.sourceDigest,
   displayDigest:recognitionDigest(display),window,obligations:edges};
  return freezeRecognitionValue({status:'planned_only' as const,display,lineage});
 }catch(error){
  if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof RangeError)return unavailable('projection_unavailable');
  throw error;
 }
}
