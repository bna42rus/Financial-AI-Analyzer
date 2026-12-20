import type { PoolClient } from 'pg';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { obligationOccurrences } from '../../../packages/analyzer/src/obligations.ts';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { OperationRow } from '../../../packages/finance-core/src/operations.ts';
import { HttpError } from './types.ts';
import { maxUpcomingDueLinks,storedSettlements,verifySettlements } from './obligations.ts';
import { operationsDataset } from './operations.ts';
import { projectRecognitionDirectSettlementRowsLocked } from './analyzer-recognition-direct-settlement-projection.ts';
import { readRecognitionDirectSettlementSourcesLocked } from './analyzer-recognition-obligation-reconcile-live-inputs.ts';
import { upcomingPaymentRequest } from './analyzer-next-upcoming.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionCatalogSource } from './analyzer-recognition-entity-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { validateRecognitionPlannedObligationBook } from './analyzer-recognition-obligation-list-lineage.ts';
import { readRecognitionPlannedObligationBookLocked } from './analyzer-recognition-obligation-list-reader.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

const version='cashneuro-upcoming-planned-candidate/1';
const maxDays=90,maxRows=240,dayMs=86_400_000;
type Span=Readonly<{start:number;end:number}>;
type Horizon=Readonly<{kind:'numeric_days'|'two_weeks';span:Span}|{kind:'approved_default'}>;
export type UpcomingPlannedSource=Readonly<{frame:RecognitionSourceFrame;scope:'mandatory_outgoing'|'all_outgoing';
 days:number;horizon:Horizon}>;
const issued=new WeakMap<UpcomingPlannedSource,RecognitionExtractionSource>();
const unavailable=(reason:'source_unproved'|'horizon_outside_domain'|'current_snapshot_unavailable'|'projection_unavailable'|'payment_lineage_unavailable')=>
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
async function upcomingReadLocked(db:PoolClient,scope:TaskScope,proof:UpcomingPlannedSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,requireRepeatable=false){
 const live=()=>issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&proof.frame===source.frame&&
   source.frame.basisDigest===recognitionDigest(basis);
 if(!live())return unavailable('source_unproved');
 try{
  if(requireRepeatable&&((await db.query('SHOW transaction_isolation')).rows[0]?.transaction_isolation!=='repeatable read'||!live()))
   return unavailable('current_snapshot_unavailable');
  if(typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return unavailable('source_unproved');
  const window=upcomingCivilWindow(basis.asOf,basis.timezone,proof.days);
  if(!window)return unavailable('source_unproved');
  const snapshot=await readRecognitionPlannedObligationBookLocked(db,scope,basis,budget,requireRepeatable?true:undefined);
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
  return {status:'terms' as const,window,selected,rows,snapshotAt:snapshot.observedAt,configRevision:snapshot.configRevision,live};
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof RangeError)return unavailable('projection_unavailable');throw error;}
}

/** Ephemeral display projection for an already authorized, fresh read. It
 * consults neither settlement rows nor bank history, so a link (valid, stale,
 * duplicate or missing) cannot be interpreted as paid, unpaid, or remaining
 * money here. Nothing is signed, cached, registered or exposed by API boot. */
export async function readRecognitionUpcomingPlannedLocked(db:PoolClient,scope:TaskScope,proof:UpcomingPlannedSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const current=await upcomingReadLocked(db,scope,proof,source,basis,budget);
 if(current.status!=='terms')return current;
 const {selected,window,rows}=current;
 try{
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
  if(error&&typeof error==='object'&&'code' in error&&error.code==='40001')return unavailable('current_snapshot_unavailable');
  if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof RangeError)return unavailable('projection_unavailable');
  throw error;
 }
}

const actualVersion='cashneuro-upcoming-linked-payments-staged/1';
const maxGraphRows=512;
const dueKey=(id:string,due:string)=>JSON.stringify([id,due]);
// The legacy graph fallback is only for a proved direct credit-card
// repayment whose fingerprint has a whole-graph review bit. Never use it to
// turn incomplete source evidence into a result. Bounds rows, not query time.
// Tables are fixed application identifiers, never request strings.
const graphTables=['account','category','transaction','source_observation','component','link','observation_account',
 'observation_peer_account','observation_counterparty','ingestion_row','ingestion_file','category_binding','account_alias',
 'counterparty','counterparty_alias','rule','duplicate_candidate'] as const;
const smallGraph=`SELECT ${graphTables.map(table=>`(SELECT count(*)::int FROM (SELECT 1 FROM finance.${table} WHERE user_id=$1 LIMIT ${maxGraphRows+1}) x)`).join('+')} AS n`;
const filePair=(fileId:string,batchId:string)=>JSON.stringify([fileId,batchId]);
const orderedUnique=(list:readonly string[])=>[...new Set(list)].sort();

/** Dormant combined read: a single database-observed present cutoff, one
 * owner/book/finance snapshot and matching due occurrences. Not a signed Plan,
 * no history detector, persistent display, replay, payment assertion or edit. */
export async function readRecognitionUpcomingLinkedPaymentsLocked(db:PoolClient,scope:TaskScope,proof:UpcomingPlannedSource,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionCatalogSource(source)||basis.registryVersion!==recognitionWire.registry.version||
    basis.registryHash!==recognitionWire.registryHash)return unavailable('source_unproved');
 try{
  const live=await upcomingReadLocked(db,scope,proof,source,basis,budget,true);
  if(live.status!=='terms')return live;
  const {selected,rows,window,snapshotAt,configRevision}=live;
  if(configRevision===undefined)return unavailable('current_snapshot_unavailable');
  // Conditional plans remain separate and unexamined. An actual within
  // the date range doesn't count toward a different due occurrence.
  const confirmedTerms=new Map(selected.filter(t=>t.entry.certainty==='confirmed').map(t=>[t.id,t]));
  const slots=new Set(rows.filter(r=>confirmedTerms.has(r.obligationId)).map(r=>dueKey(r.obligationId,r.dueDate)));
  const dueIds=new Set(rows.filter(r=>confirmedTerms.has(r.obligationId)).map(r=>r.obligationId));
  const byTerm=new Map(selected.map(t=>[t.id,t]));
  const terms=selected.filter(t=>dueIds.has(t.id));
  const stored=terms.length?(await storedSettlements(db,scope.ownerId,terms,window.from,window.through,true)).filter(r=>{
   budget.tick();return slots.has(dueKey(r.obligation_id,r.due_date));
  }):[];
  if(stored.length>maxUpcomingDueLinks||!live.live())return unavailable('payment_lineage_unavailable');
  const receipts=await readRecognitionDirectSettlementSourcesLocked(db,scope.ownerId,scope.generation,stored.map(s=>s.id),budget,snapshotAt);
  if(!receipts||!live.live())return unavailable('payment_lineage_unavailable');
  const actualRecords=new Map(receipts.map(r=>[r.id,r]));
  const parents=new Map(stored.map(r=>[r.id,r]));
  const unsafeTime=new Set<string>();
  const financeRows:OperationRow[]=[];
  if(stored.length){
   if(typeof basis.dataRevision!=='string')return unavailable('payment_lineage_unavailable');
   const projection=await projectRecognitionDirectSettlementRowsLocked(db,scope.ownerId,scope.generation,basis.dataRevision,receipts,budget);
   if(!projection||!live.live())return unavailable('payment_lineage_unavailable');
   let candidates:readonly OperationRow[];
   if(projection.kind==='exact')candidates=projection.rows;
   else{
    const graph=(await db.query<{n:number}>(smallGraph,[scope.ownerId])).rows[0]?.n;
    if(!Number.isSafeInteger(graph)||graph===undefined||graph>maxGraphRows)return unavailable('payment_lineage_unavailable');
    budget.tick(graph);
    const data=await operationsDataset(db,scope.ownerId);
    if(data.state.generation!==scope.generation||data.state.revision!==basis.dataRevision||!live.live())
     return unavailable('payment_lineage_unavailable');
    candidates=data.operations;
   }
   for(const op of candidates){
    budget.tick();
    const source=actualRecords.get(op.id);if(!source)continue;
    const stored=parents.get(op.id)!;
    // Independently prove the import projection exactly matches both proved
    // directions and matches the same direct operation (no split/allocation).
    const files=orderedUnique(source.observations.flatMap(o=>o.source==='live_import'?[filePair(o.edge.fileId,o.edge.batchId)]:[]));
    const viewFiles=orderedUnique((op.imports??[]).map(edge=>filePair(edge.fileId,edge.batchId)));
    if(files.length!==viewFiles.length||files.some((f,i)=>f!==viewFiles[i])||op.linked!==false||op.decompositionActive||
       op.parts.length!==1||op.parts[0]?.componentId!==null||op.parts[0]?.allocationId!==null||op.parts[0]?.basis.length!==0||
       op.parts[0]?.amountMinor!==op.amountMinor)return unavailable('payment_lineage_unavailable');
    const d=op.date,t=d.precision==='instant'?Date.parse(d.instant):NaN;
    const separation=Math.abs(Date.parse(stored.actual_date)-Date.parse(stored.due_date))/dayMs;
    if(d.precision!=='instant'||d.sourceOffsetMinutes==null||!Number.isFinite(t)||t>snapshotAt.getTime()||
       stored.actual_date>window.from||!Number.isFinite(separation)||separation>31||op.reviewReasons.includes('source_timezone_conflict'))unsafeTime.add(op.id);
    financeRows.push(op);
   }
   if(financeRows.length!==stored.length)return unavailable('payment_lineage_unavailable');
  }
  const verified=verifySettlements(stored,terms,financeRows).map(s=>unsafeTime.has(s.id)?{...s,valid:false}:s);
  budget.tick(stored.length+rows.length);
  const verifiedIds=new Set(verified.filter(s=>s.valid).map(s=>s.id));
  const combined=obligationOccurrences(selected,window.from,window.through,verified);
  const plan=combined.map(r=>{
   const certainty=confirmedTerms.has(r.obligationId)?'confirmed':'conditional';
   const base={dueDate:r.dueDate,label:r.label,kind:r.kind,plannedMinor:r.plannedMinor,certainty};
   if(certainty==='conditional')return {...base,payment:{kind:'not_evaluated' as const}};
   if(r.actualMinor==='0')return {...base,payment:{kind:r.staleCount?'unverified_links' as const:'no_verified_link' as const}};
   if(r.staleCount)return {...base,payment:{kind:'some_verified_links' as const,observedMinor:r.actualMinor}};
   return {...base,payment:{kind:'verified_links_only' as const,observedMinor:r.actualMinor,
    uncoveredByVerifiedPaymentsMinor:r.remainingMinor,...(r.status==='overpaid'?{overpaymentOnLinksMinor:r.deltaMinor}:{})}};
  });
  if(!live.live())return unavailable('source_unproved');
  const display={version:actualVersion,quality:'partial' as const,referenceEligible:false as const,window,asObservedAt:snapshotAt.toISOString(),
   rows:plan,historicalForecast:'not_evaluated' as const,coverage:'saved_terms_and_verified_links_only' as const,
   notice:'Связанные операции показывают только подтверждённую часть. Остаток к сверке не означает долг; отсутствие связи не означает неоплату.'};
  const lineage={...proof.frame,displayDigest:recognitionDigest(display),version:actualVersion,
   owner:scope.ownerId,generation:scope.generation,configRevision,window,asObservedAt:display.asObservedAt,
   occurrences:combined.map(r=>({id:r.obligationId,dueDate:r.dueDate,revision:byTerm.get(r.obligationId)!.revision})),
   settlements:stored.map(r=>({id:r.id,obligationId:r.obligation_id,dueDate:r.due_date,actualDate:r.actual_date,verified:verifiedIds.has(r.id),recordDigest:recognitionDigest(r)})),
   operations:receipts};
  return freezeRecognitionValue({status:'ephemeral_linked_payments_only' as const,display,lineage});
 }catch(error){
  if(error&&typeof error==='object'&&'code' in error&&error.code==='40001')return unavailable('current_snapshot_unavailable');
  if(error instanceof RecognitionWorkLimit||error instanceof TypeError||error instanceof RangeError||
     error instanceof HttpError&&[400,409].includes(error.status))return unavailable('payment_lineage_unavailable');
  throw error;
 }
}
