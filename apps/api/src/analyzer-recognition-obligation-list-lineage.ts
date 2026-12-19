import { isDeepStrictEqual } from 'node:util';
import { uuid } from '../../../packages/finance-core/src/model.ts';
import { calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import { obligationLabelKey, parseObligationEntry, selectRegistry } from '../../../packages/analyzer/src/obligations.ts';
import type { Obligation, ObligationBook } from '../../../packages/analyzer/src/obligations.ts';
import type { TaskScope } from '../../../packages/analyzer/src/task-context.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { verifyRecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import type { RecognitionPlannedObligationSource } from './analyzer-recognition-obligation-list-source.ts';
import { pgRevision, recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

const version='cashneuro-planned-obligation-lineage/1';
type Pin=Readonly<TaskScope & {dataRevision:string;accessRevision:string;erasureRevision:string;globalRevision:number;globalSnapshotDigest:string;timezone:string}>;
/** Load from one locked, initialized owner-qualified workspace and one complete
 * `obligationBook` read in the protected transaction. `complete` is a server
 * assertion; this DTO, a book revision, or a request field grants no authority.
 * Do not use the legacy obligationRead/RegistrySnapshot (can initialize and
 * consult bank operations and settlements). */
export type PlannedObligationBookRead=Readonly<{pin:Pin;complete:true;book:ObligationBook}>;
const pinKeys=['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalRevision','globalSnapshotDigest','timezone'] as const;
function ownFields(value:unknown,keys:readonly string[]):value is Record<string,unknown>{
  return value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype&&
    Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
}
const maxRevision=9_223_372_036_854_775_807n;
const validRevision=(v:unknown):v is string=>pgRevision(v)&&BigInt(v)<=maxRevision;
const uuidExact=(x:unknown):x is string=>typeof x==='string'&&x.length===36&&uuid(x)===x;
function pinMatches(read:PlannedObligationBookRead,basis:JsonObject){
  if(!ownFields(read,['pin','complete','book'])||read.complete!==true||!ownFields(read.pin,pinKeys)||
     !ownFields(read.book,['generation','entries']))return false;
  const p=read.pin;
  if(typeof p.ownerId!=='string'||!p.ownerId.length||p.ownerId.length>256||/[\x00-\x1f\x7f]/u.test(p.ownerId)||
     !uuidExact(p.chatId)||!uuidExact(p.chatEpoch)||!uuidExact(p.generation)||p.generation!==read.book.generation||
     !validRevision(p.dataRevision)||!validRevision(p.accessRevision)||!validRevision(p.erasureRevision)||
     basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||
     typeof p.timezone!=='string'||!p.timezone.length||p.timezone.length>100)return false;
  try{new Intl.DateTimeFormat('ru-RU',{timeZone:p.timezone});}catch{return false;}
  return pinKeys.every(key=>Object.hasOwn(basis,key)&&p[key]===basis[key]);
}
/** One checked schedule book for saved-term projections. No payment or
 * history channel can be inferred from these entries. */
export function validateRecognitionPlannedObligationBook(read:PlannedObligationBookRead,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!pinMatches(read,basis)||!Array.isArray(read.book.entries)||read.book.entries.length>120)return null;
  const ids=new Set<string>(),labels=new Set<string>(),entries:Obligation[]=[];
  for(const row of read.book.entries){
    budget.tick();
    if(!ownFields(row,['id','revision','enabled','entry'])||!uuidExact(row.id)||ids.has(row.id)||
       !validRevision(row.revision)||typeof row.enabled!=='boolean')return null;
    const entry=parseObligationEntry(row.entry),key=obligationLabelKey(entry.label);
    if(entry.firstDate.startsWith('0000-')||entry.endDate?.startsWith('0000-')||!key||labels.has(key))return null;
    ids.add(row.id);labels.add(key);entries.push({id:row.id,revision:row.revision,enabled:row.enabled,entry});
  }
  return entries;
}
export function materializeRecognitionPlannedObligationList(proof:RecognitionPlannedObligationSource,source:RecognitionExtractionSource,basis:JsonObject,
  read:PlannedObligationBookRead,budget:RecognitionWorkBudget){
  if(!verifyRecognitionPlannedObligationSource(proof,source,basis))return null;
  try{
    budget.tick();
    const entries=validateRecognitionPlannedObligationBook(read,basis,budget);
    if(!entries)return null;
    const {scope,names,settlementMode}=proof.selection;
    // Shared selector verifies exact normalized unique labels. No default to
    // all and no hit on a guessed ID, near label or failed exclusion. Paused
    // terms remain visible; even a paused exclusion needs its witness edge.
    budget.tick(entries.length*(names.length+1));
    const selected=selectRegistry({revision:read.pin.dataRevision,entries,settlements:[]},{scope,names:[...names],settlementMode},false);
    const includedIds=new Set(selected.map(r=>r.id));
    const excluded=scope==='exclude'?entries.filter(r=>!includedIds.has(r.id)):[];
    const rows=selected.map(({enabled,entry:e})=>{
      budget.tick();
      return {label:e.label,kind:e.kind,certainty:e.certainty,enabled,amountMinor:calculatorRublesMinor(e.amountRubles),
        firstDate:e.firstDate,repeat:e.repeat,...(e.repeat==='once'?{}:{interval:e.interval!,endDate:e.endDate!}),
        ...(e.repeat==='months'?{dayRule:e.dayRule!}:{})};
    });
    const edges=[...selected.map(({id,revision})=>({id,revision,role:'display' as const})),
      ...excluded.map(({id,revision})=>({id,revision,role:'selector_witness' as const}))].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
    const display={kind:'saved_obligation_list' as const,scope,rows};
    const lineage={version,requestId:proof.frame.requestId,basisDigest:proof.frame.basisDigest,pin:{...read.pin},
      selectionDigest:recognitionDigest({scope,names:[...names],settlementMode}),displayDigest:recognitionDigest(display),edges};
    return freezeRecognitionValue({display,lineage});
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

/** Compare exact private edges and bound display against the live, authorized
 * complete planned-schedule snapshot, not against an input DTO or a legacy
 * replay. Edge equality alone does not close delete/re-create id@0 ABA. A
 * workspace mutation must retire the old data revision; before C10 replay a
 * server-held restore barrier must also prove monotonic erasure/auth scope.
 * This function neither authenticates stored signatures nor installs/restores
 * dependencies, and must never be used to enable persistence by itself. */
export function matchesRecognitionPlannedObligationLineage(stored:unknown,proof:RecognitionPlannedObligationSource,source:RecognitionExtractionSource,
  basis:JsonObject,read:PlannedObligationBookRead,budget:RecognitionWorkBudget){
  const current=materializeRecognitionPlannedObligationList(proof,source,basis,read,budget);
  return current!==null&&isDeepStrictEqual(stored,current.lineage);
}
