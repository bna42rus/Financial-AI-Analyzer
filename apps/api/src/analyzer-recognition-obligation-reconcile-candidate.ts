import { isDeepStrictEqual as same } from 'node:util';
import { dateFact,uuid } from '../../../packages/finance-core/src/model.ts';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import type { OperationRow } from '../../../packages/finance-core/src/operations.ts';
import { obligationDates,obligationLabelKey,obligationOccurrences,parseObligationEntry,selectRegistry } from '../../../packages/analyzer/src/obligations.ts';
import type { Obligation,ObligationBook } from '../../../packages/analyzer/src/obligations.ts';
import type { RegistrySelection } from '../../../packages/analyzer/src/cashflow-calendar.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { verifySettlements } from './obligations.ts';
import type { StoredSettlement } from './obligations.ts';
import { pgRevision } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue,recognitionDigest } from './analyzer-recognition-wire.ts';

export type RecognitionObligationReconcilePin=Readonly<TaskScope & {dataRevision:string;accessRevision:string;erasureRevision:string;globalRevision:number;
 globalScope:'unfiltered';globalSnapshotDigest:string;timezone:string;asOf:string}>;
export type RecognitionObligationReconcileWindow=Readonly<{from:string;through:string}>;
type Pin=RecognitionObligationReconcilePin;
type Window=RecognitionObligationReconcileWindow;
type FileEdge=Readonly<{ownerId:string;observationId:string;rowId:string;fileId:string;batchId:string;
 rowStatus:'imported';fileBlocked:false;fileCancelledAt:null;batchStatus:'completed'|'partial'}>;
type OperationEdge=Readonly<{ownerId:string;transactionId:string;revision:string;
 // These source completeness assertions are only fixture inputs; SQL must
 // actually prove them. Empty imports never mean the lookup was skipped.
 sources:{kind:'no_applicable_imports'}|{kind:'imported';edges:readonly FileEdge[]}}>;
type SettlementCandidate=Readonly<{
 ownerId:string;row:StoredSettlement;canonicalId:string|null;component:readonly OperationEdge[];
 projection:{kind:'exact';operation:OperationRow}|{kind:'proved_absent'};
}>;
export type RecognitionObligationReconcileCandidate=Readonly<{pin:Pin;book:ObligationBook;settlements:readonly SettlementCandidate[]}>;

const pinFields=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision',
 'globalScope','globalSnapshotDigest','timezone','asOf'] as const;
const rowFields=['id','obligation_id','due_date','actual_date','amount_minor','entry_hash','operation_hash'] as const;
const fileFields=['ownerId','observationId','rowId','fileId','batchId','rowStatus','fileBlocked','fileCancelledAt','batchStatus'] as const;
const dayMs=86_400_000,maxInt64=9_223_372_036_854_775_807n;
function exact(v:unknown,keys:readonly string[]){
 return v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&
  keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d&&d.enumerable&&'value' in d;});
}
function orderedArray<T>(v:readonly T[],max:number){
 return Array.isArray(v)&&Object.getPrototypeOf(v)===Array.prototype&&v.length<=max&&Reflect.ownKeys(v).length===v.length+1&&
  Array.from({length:v.length},(_,i)=>Object.getOwnPropertyDescriptor(v,String(i))).every(d=>d?.enumerable&&'value' in d);
}
const isId=(v:unknown)=>typeof v==='string'&&v.length===36&&uuid(v)===v;
const digest=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/u.test(v);
const rev=(v:unknown)=>pgRevision(v)&&BigInt(v)<=maxInt64;
function day(value:unknown){
 return typeof value==='string'&&value.length===10&&!value.startsWith('0000-')&&
  (dateFact({precision:'day',date:value}) as {date:string}).date===value;
}
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const fileKey=(e:FileEdge)=>JSON.stringify([e.observationId,e.rowId,e.fileId,e.batchId]);
const ms=(d:string)=>Date.parse(d+'T00:00:00Z');
const between=(d:string,w:Window)=>d>=w.from&&d<=w.through;
const identity=(r:StoredSettlement)=>[r.id,r.obligation_id,r.due_date] as const;
const filePair=(pair:{batchId:string;fileId:string})=>pair.fileId+'\0'+pair.batchId;

function inspectPin(pin:Pin){
 return exact(pin,pinFields)&&typeof pin.ownerId==='string'&&pin.ownerId.length>0&&pin.ownerId.length<=256&&!/[\x00-\x1f\x7f]/u.test(pin.ownerId)&&
  isId(pin.chatId)&&isId(pin.chatEpoch)&&isId(pin.generation)&&rev(pin.dataRevision)&&rev(pin.accessRevision)&&rev(pin.erasureRevision)&&
  pin.globalScope==='unfiltered'&&Number.isSafeInteger(pin.globalRevision)&&pin.globalRevision>=0&&digest(pin.globalSnapshotDigest)&&
  typeof pin.timezone==='string'&&pin.timezone.length>0&&pin.timezone.length<=100&&typeof pin.asOf==='string'&&pin.asOf.length===24&&
  Number.isFinite(Date.parse(pin.asOf))&&new Date(pin.asOf).toISOString()===pin.asOf;
}
function exactBook(book:ObligationBook,pin:Pin,budget:RecognitionWorkBudget){
 if(!exact(book,['generation','entries'])||book.generation!==pin.generation||!orderedArray(book.entries,120))return null;
 const ids=new Set<string>(),names=new Set<string>(),entries:Obligation[]=[];
 for(const raw of book.entries){
  budget.tick();
  if(!exact(raw,['id','revision','enabled','entry'])||!isId(raw.id)||ids.has(raw.id)||!rev(raw.revision)||typeof raw.enabled!=='boolean')return null;
  const entry=parseObligationEntry(raw.entry),name=obligationLabelKey(entry.label);
  if(!day(entry.firstDate)||entry.endDate!==undefined&&!day(entry.endDate)||names.has(name))return null;
  ids.add(raw.id);names.add(name);entries.push({id:raw.id,revision:raw.revision,enabled:raw.enabled,entry});
 }
 return entries;
}
function exactSources(ownerId:string,edge:OperationEdge,budget:RecognitionWorkBudget,total:{edges:number}){
 const s=edge.sources;
 if(s?.kind==='no_applicable_imports')return exact(s,['kind'])?[]:null;
 if(s?.kind!=='imported'||!exact(s,['kind','edges'])||!orderedArray(s.edges,512)||!s.edges.length)return null;
 const seen=new Set<string>();
 for(const e of s.edges){
  budget.tick();if(++total.edges>16_000||!exact(e,fileFields)||e.ownerId!==ownerId||
   !isId(e.observationId)||!isId(e.rowId)||!isId(e.fileId)||!isId(e.batchId)||e.rowStatus!=='imported'||
   e.fileBlocked!==false||e.fileCancelledAt!==null||(e.batchStatus!=='completed'&&e.batchStatus!=='partial'))return null;
  const key=fileKey(e);
  if(seen.has(key))return null;seen.add(key);
 }
 return s.edges;
}

export function exactRecognitionReconcileRequest(pin:Pin,window:Window,selection:RegistrySelection){
 return inspectPin(pin)&&exact(window,['from','through'])&&day(window.from)&&day(window.through)&&window.through>=window.from&&
  (ms(window.through)-ms(window.from))/dayMs+1<=1096&&exact(selection,['scope','names','settlementMode'])&&selection.settlementMode==='actual'&&
  ['all','include','exclude'].includes(selection.scope)&&orderedArray(selection.names,120)&&
  selection.names.every(n=>typeof n==='string'&&n.length>0&&n.length<=80&&!!obligationLabelKey(n));
}
export function selectRecognitionReconcileTerms(book:ObligationBook,pin:Pin,selection:RegistrySelection,budget:RecognitionWorkBudget){
 const entries=exactBook(book,pin,budget);if(!entries)return null;
 budget.tick(entries.length*(selection.names.length+1));
 const selected=selectRegistry({revision:pin.dataRevision,entries,settlements:[]},selection,false);
 const own=new Map(selected.map(r=>[r.id,r]));
 const termEdges=entries.flatMap(r=>own.has(r.id)||selection.scope==='exclude'?[{id:r.id,revision:r.revision,
  role:own.has(r.id)?'display':'selector_witness'}]:[]).sort((a,b)=>a.id.localeCompare(b.id));
 return {selected,own,termEdges};
}

/** Bounded pure structural/financial fixture, not a C04 proof, C09 issuer,
 * capability, result Ref, DB lookup or permission to expose data. A caller
 * can fabricate a complete-looking candidate; no production consumer exists.
 * Exact current owner/operation/file/source reads must issue their own
 * DB-bound proof before this calculation is wired to any route. */
export function evaluateRecognitionObligationReconcileCandidate(
 current:Pin,window:Window,selection:RegistrySelection,candidate:RecognitionObligationReconcileCandidate,budget:RecognitionWorkBudget){
 try{
  budget.tick();
  if(!exactRecognitionReconcileRequest(current,window,selection)||!exact(candidate,['pin','book','settlements'])||
   !same(candidate.pin,current)||!orderedArray(candidate.settlements,4000))return null;
  const terms=selectRecognitionReconcileTerms(candidate.book,current,selection,budget);
  if(!terms)return null;
  const {selected,own,termEdges}=terms;
  const today=calendarDay(new Date(current.asOf),current.timezone);
  const seen=new Set<string>(),futureOrOutside=new Set<string>(),operations:OperationRow[]=[],stored:StoredSettlement[]=[];
  const settlementEdges:{identity:ReturnType<typeof identity>;recordDigest:string;canonicalId:string|null;effective:'exact'|'proved_absent';operationIds:string[]}[]=[];
  const operationEdges=new Map<string,{id:string;revision:string;files:readonly FileEdge[]}>();
  const projections=new Map<string,SettlementCandidate['projection']>(),fileRows=new Map<string,{transactionId:string;edge:FileEdge}>(),total={edges:0};
  for(const item of candidate.settlements){
   budget.tick();
   if(!exact(item,['ownerId','row','canonicalId','component','projection'])||item.ownerId!==current.ownerId||
    !orderedArray(item.component,512)||!item.component.length)return null;
   const r=item.row;
   if(!exact(r,rowFields)||!isId(r.id)||seen.has(r.id)||!isId(r.obligation_id)||!own.has(r.obligation_id)||
    !day(r.due_date)||!day(r.actual_date)||!between(r.due_date,window)&&!between(r.actual_date,window)||
    typeof r.amount_minor!=='string'||!(/^[1-9][0-9]{0,18}$/u.test(r.amount_minor))||BigInt(r.amount_minor)>maxInt64||
    !digest(r.entry_hash)||!digest(r.operation_hash)||(item.canonicalId!==null&&!isId(item.canonicalId)))return null;
   seen.add(r.id);const component=new Set<string>(),files=new Set<string>();
   for(const edge of item.component){
    budget.tick();if(!exact(edge,['ownerId','transactionId','revision','sources'])||edge.ownerId!==current.ownerId||
     !isId(edge.transactionId)||component.has(edge.transactionId)||!rev(edge.revision))return null;
    const source=exactSources(current.ownerId,edge,budget,total);if(!source)return null;
    const evidence={id:edge.transactionId,revision:edge.revision,files:source.map(e=>({...e})).sort((a,b)=>compare(fileKey(a),fileKey(b)))};
    const old=operationEdges.get(edge.transactionId);if(old&&!same(old,evidence))return null;
    operationEdges.set(edge.transactionId,evidence);component.add(edge.transactionId);
    for(const entry of source){
     budget.tick();
     const witnessed={transactionId:edge.transactionId,edge:entry},known=fileRows.get(entry.rowId);
     if(known&&!same(known,witnessed))return null;
     fileRows.set(entry.rowId,witnessed);files.add(filePair(entry));
    }
   }
   if(!component.has(r.id)||item.canonicalId&&!component.has(item.canonicalId))return null;
   const p=item.projection;
   if(p?.kind==='exact'){
    if(!exact(p,['kind','operation'])||!item.canonicalId||p.operation?.id!==item.canonicalId||
     typeof p.operation.amountMinor!=='string'||!(/^(?:0|-?[1-9][0-9]{0,18})$/u.test(p.operation.amountMinor))||
     !orderedArray(p.operation.parts,512)||!orderedArray(p.operation.reviewReasons,128)||
     !p.operation.imports||!orderedArray(p.operation.imports,512)||p.operation.imports.some(e=>!exact(e,['batchId','fileId'])||
      !isId(e.batchId)||!isId(e.fileId)||!files.has(filePair(e))))return null;
    // A verified canonical projection is still NOT the exact physical
    // settlement target of an old link. Keep that stale link as evidence.
    if(r.id===p.operation.id)operations.push(p.operation);
   }else if(p?.kind!=='proved_absent'||!exact(p,['kind']))return null;
   if(item.canonicalId){
    const previous=projections.get(item.canonicalId);if(previous&&!same(previous,p))return null;
    projections.set(item.canonicalId,p);
   }
   if(r.actual_date>today||Math.abs(ms(r.actual_date)-ms(r.due_date))/dayMs>31)futureOrOutside.add(r.id);
   stored.push(r);settlementEdges.push({identity:identity(r),recordDigest:recognitionDigest(r),canonicalId:item.canonicalId,
    effective:p.kind,operationIds:[...component].sort()});
  }
  const verified=verifySettlements(stored,selected,operations).map(s=>futureOrOutside.has(s.id)?{...s,valid:false}:s);
  budget.tick(verified.length+selected.length);
  const occurrences=obligationOccurrences(selected,window.from,window.through,verified);
  budget.tick(occurrences.length);
  const inWindowDue=occurrences.map(r=>({label:r.label,kind:r.kind,date:r.dueDate,plannedMinor:r.plannedMinor,
   confirmedLinkedMinor:r.actualMinor,remainingToReconcileMinor:r.remainingMinor,
   overpaidLinkedMinor:r.status==='overpaid'?r.deltaMinor:'0',linkStatus:r.actualMinor==='0'?'no_valid_links':'linked_progress_only',
   staleLinkCount:r.staleCount}));
  const inWindowActual=verified.filter(s=>s.valid&&between(s.actualDate,window)).sort((a,b)=>a.actualDate.localeCompare(b.actualDate)||a.id.localeCompare(b.id))
   .map(s=>{const entry=own.get(s.obligationId)!.entry;
    return {label:entry.label,kind:entry.kind,date:s.actualDate,linkedMinor:s.amountMinor,dueInWindow:between(s.dueDate,window)};
   });
  let orphaned=0;
  for(const s of verified){
   budget.tick();
   if(!obligationDates(own.get(s.obligationId)!.entry,s.dueDate,s.dueDate).length)orphaned++;
  }
  return freezeRecognitionValue({status:'unissued_candidate_only' as const,
   display:{scope:'confirmed_links_only' as const,window:{...window},inWindowDue,inWindowActual,
    staleLinkCount:verified.filter(s=>!s.valid).length,orphanedRecordedLinkCount:orphaned},
   lineage:{pinDigest:recognitionDigest({...current}),obligations:termEdges,
    settlements:settlementEdges.sort((a,b)=>a.identity[0].localeCompare(b.identity[0])),
    operations:[...operationEdges.values()].sort((a,b)=>a.id.localeCompare(b.id)),
    statementFileIds:[...new Set([...operationEdges.values()].flatMap(e=>e.files.map(f=>f.fileId)))].sort()},
  });
 }catch(error){if(error instanceof TypeError||error instanceof RangeError||error instanceof RecognitionWorkLimit)return null;throw error;}
}
