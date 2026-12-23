/** Source-only calculator partitions; a registry descriptor or even a sealed pair is not an
 * execution/transport/C10 grant. Work strictly within client-stated terms. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {checkRecognitionBranchIsolation,isRecognitionBranchIsolationReceipt,recognitionIndependentSegments,isIssuedRecognitionIndependentSegment,recognitionLocalDisplayGroupLimit,
 type RecognitionBranchStructure,type RecognitionIndependentSegment} from './analyzer-recognition-branch-isolation.ts';
import {bindRecognitionCalculatorQuery,bindRecognitionPrivateNativeSegment,proveStatedIntentExtent,readStatedExtentScope,verifyRecognitionCalculatorCandidate,statedExtentCanonicalRow,type StatedIntentExtent} from './analyzer-recognition-calculator-binding.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';
import {pairProfileForPolicy,statedProfiles,declaredPairVersion,declaredOutputLimit,declaredRowsOutputBound,type StatedPairPolicy,type PairLane} from './analyzer-recognition-stated-profiles.ts';
type Ready=Extract<ReturnType<typeof bindRecognitionCalculatorQuery>,{status:'proven'}>;
type Item=Readonly<{kind:'native';proof:Ready;segment:RecognitionIndependentSegment;privateNative?:true}|{kind:'interpret';proof:StatedIntentExtent;segment:RecognitionIndependentSegment}>;
export type StatedPair=Readonly<{version:typeof statedProfiles[PairLane]['version'];partition:string}>;
const pairs=new WeakMap<StatedPair,{source:RecognitionExtractionSource;basis:string;items:readonly Item[];bound:NonNullable<ReturnType<typeof checkedCalculatorPartition>>}>();
function checkedCalculatorPartition(source:RecognitionExtractionSource,items:readonly Item[],budget:RecognitionWorkBudget,privateScope=false){
 if(items.length<2||items.length>recognitionLocalDisplayGroupLimit)return null;
 const separators=[];
 for(let i=1;i<items.length;i++){
  const a=items[i-1]!,b=items[i]!;
  const between=source.evidence.lexical.filter(m=>{if(items.length>2)budget.tick();return m.kind==='marker'&&m.key==='parallel'&&!m.quoted&&m.start>=a.segment.end&&m.end<=b.segment.start;});
  if(between.length!==1)return null;
  separators.push({start:a.segment.end,end:b.segment.start,marker:between[0]!});
 }
 const groups:RecognitionBranchStructure[]=[];
 for(const row of items){const {id,start,end}=row.segment,scope=row.kind==='native'?row.proof.obligations.map(o=>({occurrence:id+':'+o.id,start:o.start,end:o.end,owners:[id]})):readStatedExtentScope(row.proof,source,row.segment);
  if(!scope)return null;groups.push({id,start,end,frame:source.frame,effect:'read_only',consumed:[{start,end}],scope,nodes:[{id,start,end,visible:true}],dependencies:[]});}
 const checked=checkRecognitionBranchIsolation(source,groups,separators,(g,s,work)=>{
  const i=groups.findIndex(candidate=>same(g,candidate)),row=items[i];return s===source&&!!row&&(row.kind==='native'?
   verifyRecognitionCalculatorCandidate(row.proof,row.proof.expectedTask,work):!!readStatedExtentScope(row.proof,s,row.segment));},budget,
  privateScope?(literal,g,s,work)=>{
   const row=items.find(x=>x.segment.id===g.id);
   if(s!==source||row?.kind!=='native'||!row.privateNative||!verifyRecognitionCalculatorCandidate(row.proof,row.proof.expectedTask,work))return false;
   // This is a physical authored display label, not a quotation containing
   // instructions or an interpreted entity. A proof for another field cannot
   // discharge it merely because the same text appears there.
   return row.proof.obligations.some(o=>o.start===literal.start&&o.end===literal.end&&o.atom.branch===g.id&&
    o.atom.kind==='parameter'&&((o.atom.role==='display_name_only'&&o.atom.path.join('.')==='parameters.formula.name')||
      (o.atom.role==='stated_allocation_label'&&o.atom.path[0]==='parameters'&&o.atom.path[1]==='budget.allocationTargets'&&
       typeof o.atom.path[2]==='number'&&o.atom.path[3]==='budget.allocationTargets.label')));
  }:undefined);
 if(checked.status!=='checked'||!same(checked.receipt.order,items.map(x=>x.segment.id))||checked.receipt.blocked.length||checked.receipt.pruned.length)return null;
 return checked.receipt;
}
function validNativeReady(p:Ready,segment:RecognitionIndependentSegment,budget:RecognitionWorkBudget){
 const leaf=typeof p.node.operation==='string'?recognitionNativeCalculator(p.node.operation):null;
 return !!leaf&&leaf.key===recognitionExecutionKey(p.node)&&leaf.variant===p.node.variant&&p.node.id===segment.id&&p.node.proof==='true'&&
  !p.node.internal&&!p.node.blocked&&p.node.visible&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget);
}

/** Same R17 partition and native verification as a scoped interpreted pair,
 * with absolutely no interpretation authority, reservation, C07 or guessed
 * partial group. A normal local calculator sibling may coexist with a
 * source-proved private formula, ordered allocation or indexed bonus plan. */
export type PrivateNativeCalculatorGroup=Readonly<{version:'cashneuro-private-native-calculator-group/1';proofs:readonly Ready[]}>;
export type StagingNativeCalculatorGroup=Readonly<{version:'cashneuro-staging-hypothetical-native-group/1';proofs:readonly Ready[]}>;
type CompleteNativeGroup=PrivateNativeCalculatorGroup|StagingNativeCalculatorGroup;
const nativeGroups=new WeakMap<CompleteNativeGroup,{source:RecognitionExtractionSource;basis:string;bound:NonNullable<ReturnType<typeof checkedCalculatorPartition>>}>();
function bindCompleteNativeCalculatorGroup(source:RecognitionExtractionSource,basis:JsonObject,segments:readonly RecognitionIndependentSegment[],budget:RecognitionWorkBudget,stage:boolean){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||
  basis.checkpointHead!==null||basis.checkpointMac!==null||segments.length<2||segments.length>recognitionLocalDisplayGroupLimit||
  segments.some((seg,i)=>seg.id!=='part-'+(i+1)||!isIssuedRecognitionIndependentSegment(seg,source))||
  !stage&&!source.evidence.syntax.length&&!source.evidence.lexical.some(l=>l.kind==='operation'&&!l.quoted&&
      ['bonus_goal','income_allocation','salary_allocation','priority_allocation'].includes(l.key)))return null;
 try{
  const items:Array<Extract<Item,{kind:'native'}>>=[];
  for(const segment of segments){
   const scoped=bindRecognitionPrivateNativeSegment(source,basis,segment,budget);
   const p=scoped??bindRecognitionCalculatorQuery(source,basis,budget,segment);
   if(p.status!=='proven'||!validNativeReady(p,segment,budget))return null;
   items.push(Object.freeze({kind:'native',proof:p,segment,...(scoped?{privateNative:true as const}:{})}));
  }
  const privateScope=items.some(x=>x.privateNative);
  // Preserve old group ownership. Only the separate stage-hypothetical
  // scope may positively prove an entirely scalar group here, no ledger data.
  if(!stage&&!privateScope)return null;
  const bound=checkedCalculatorPartition(source,items,budget,privateScope);
  if(!bound)return null;
  const group=Object.freeze({version:stage?'cashneuro-staging-hypothetical-native-group/1' as const:'cashneuro-private-native-calculator-group/1' as const,proofs:Object.freeze(items.map(x=>x.proof))});
  nativeGroups.set(group,{source,basis:source.frame.basisDigest,bound});return group;
 }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
export function bindPrivateNativeCalculatorGroup(source:RecognitionExtractionSource,basis:JsonObject,segments:readonly RecognitionIndependentSegment[],budget:RecognitionWorkBudget){
 const group=bindCompleteNativeCalculatorGroup(source,basis,segments,budget,false);return group?.version==='cashneuro-private-native-calculator-group/1'?group as PrivateNativeCalculatorGroup:null;
}
export function bindStagingNativeCalculatorGroup(source:RecognitionExtractionSource,basis:JsonObject,segments:readonly RecognitionIndependentSegment[],budget:RecognitionWorkBudget){
 const group=bindCompleteNativeCalculatorGroup(source,basis,segments,budget,true);return group?.version==='cashneuro-staging-hypothetical-native-group/1'?group as StagingNativeCalculatorGroup:null;
}
export function livePrivateNativeCalculatorGroup(group:CompleteNativeGroup,source:RecognitionExtractionSource,basis:JsonObject){
 const record=nativeGroups.get(group);return !!record&&record.source===source&&record.basis===recognitionDigest(basis)&&
  isRecognitionBranchIsolationReceipt(record.bound,source)&&same(record.bound.order,group.proofs.map(x=>x.node.id));
}

export function offerStatedPair(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,policy:StatedPairPolicy='original'){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||basis.globalScope!=='unfiltered'||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 const profile=pairProfileForPolicy(policy);if(!profile)return null;
 try{const segments=recognitionIndependentSegments(source,budget);if(segments?.length!==2)return null;
  const items:Item[]=[];
  for(const segment of segments){
   const scoped=policy==='private_native'?bindRecognitionPrivateNativeSegment(source,basis,segment,budget):null;
   const native=scoped??bindRecognitionCalculatorQuery(source,basis,budget,segment);
   if(native.status==='proven'){
    if(!validNativeReady(native,segment,budget))return null;
    items.push({kind:'native',proof:native,segment,...(scoped?{privateNative:true as const}:{})});
   }else{const offered=proveStatedIntentExtent(source,basis,segment,budget,policy==='declared_finance'||policy==='alternative_finance'||policy==='private_native'?policy:policy==='registered_scalar');if(!offered)return null;items.push({kind:'interpret',proof:offered,segment});}
  }
  if(items.every(x=>x.kind==='native'))return null; // Existing shared deterministic native route wins.
  if(policy==='private_native'&&!items.some(x=>x.kind==='native'&&x.privateNative))return null;
  const bound=checkedCalculatorPartition(source,items,budget,policy==='private_native');if(!bound)return null;
  const handle=freezeRecognitionValue({version:profile.version,partition:recognitionDigest({...(policy!=='original'?{policy}:{}),frame:source.frame,
    items:items.map(x=>({kind:x.kind,source:x.segment,id:x.segment.id,route:x.kind==='native'?recognitionExecutionKey(x.proof.node):x.proof.candidate})),order:bound.order})});
  pairs.set(handle,{source,basis:source.frame.basisDigest,items:Object.freeze(items.map(x=>Object.freeze(x))),bound});return handle;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
/** Source projection, *not* a wire or a signed plan. Do not send unresolved
 * values together with the text/amounts of an independently local branch. */
export function readStatedPairProjection(pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject){
 const d=pairs.get(pair);if(!d||d.source!==source||d.basis!==recognitionDigest(basis)||!isRecognitionBranchIsolationReceipt(d.bound,source))return null;
 return freezeRecognitionValue({sections:d.items.flatMap(x=>x.kind==='interpret'?[{id:x.segment.id,candidate:x.proof.candidate,
  original:source.evidence.text.slice(x.segment.start,x.segment.end).trim()}]:[]),native:d.items.flatMap(x=>x.kind==='native'?[x.segment.id]:[])});
}

import {bindCheckedStatedExtentRow} from './analyzer-recognition-calculator-binding.ts';
import {projectRecognition,type RecognitionProjection} from './analyzer-recognition-catalogue.ts';
import {partitionRecognitionQuotedReply,isRecognitionQuotedReply,type RecognitionQuotedReply} from './analyzer-recognition-cases.ts';
import {prepareRecognitionDispatch,type RecognitionCertificate,type RecognitionDispatch} from './analyzer-recognition-dispatch.ts';
export type StatedPairQuote=Readonly<{version:'cashneuro-stated-pair-quote/1';partition:string;wireDigest:string}>;
const pairQuotes=new WeakMap<StatedPairQuote,{pair:StatedPair;source:RecognitionExtractionSource;quote:RecognitionDispatch;projection:RecognitionProjection}>();
const usedPairOffers=new WeakSet<StatedPair>();
export async function quoteStatedPair(pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject,certificate:RecognitionCertificate,
 deadline:number,ports:Parameters<typeof prepareRecognitionDispatch>[2],maxOutputTokens=declaredPairVersion(pair.version)?declaredOutputLimit:200,tailMs=2000,deploymentScope:'test'|'staging'='test'){
 const o=readStatedPairProjection(pair,source,basis);
 if(!o||!o.sections.length||certificate.deploymentScope!==deploymentScope||usedPairOffers.has(pair))return null;
 // A mixed request sends only the one unresolved source clause, unchanged.
 // Two ambiguous clauses send the intact parent, including its validated cut.
 const original=o.sections.length===2?source.evidence.text:o.sections[0]!.original;
 const qb={...source.frame,sourceDigest:recognitionDigest(original),contextDigest:recognitionDigest([])};
 const plan=projectRecognition({candidates:[...new Set(o.sections.map(x=>x.candidate))],complete:true},qb,[],certificate.maxRequestBytes);
 if(plan.status!=='projection_ready')return null;
 let output=Math.min(maxOutputTokens,certificate.outputLimit);
 // The new local fixture counts completion bytes as synthetic token units.
 // Reserve only for the actual unresolved rows (+32 for JSON spacing); do
 // not call a model if not even its canonical reply fits the operator cap.
 if(deploymentScope==='test'&&declaredPairVersion(pair.version)){
  const rows=pairs.get(pair)!.items.flatMap(x=>x.kind==='interpret'?[statedExtentCanonicalRow(x.proof,source,x.segment)]:[]);
  if(!rows.length||rows.some(x=>x===null))return null;
  const needed=declaredRowsOutputBound(rows as readonly object[]);
  if(needed>output)return null;output=needed;
 }
 usedPairOffers.add(pair);
 const q=await prepareRecognitionDispatch({original,context:[],projection:plan.projection,basis:qb,deploymentScope,primaryProfileId:certificate.primaryProfileId,
  requiredFeatures:[],maxOutputTokens:output,deadline,tailMs},certificate,ports);
 if(q.status!=='ready'||!readStatedPairProjection(pair,source,basis))return null;
 const token=Object.freeze({version:'cashneuro-stated-pair-quote/1' as const,partition:pair.partition,wireDigest:q.quote.wireDigest});
 pairQuotes.set(token,{pair,source,quote:q.quote,projection:plan.projection});return token;
}
export function readStatedPairQuote(token:StatedPairQuote,pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject){
 const q=pairQuotes.get(token);return q?.pair===pair&&q.source===source&&readStatedPairProjection(pair,source,basis)?q.quote:null;
}
export type CheckedStatedExtentRow=Readonly<{version:'cashneuro-quoted-stated-extent/1'}>;
const quotedRows=new WeakMap<CheckedStatedExtentRow,{handle:StatedIntentExtent;source:RecognitionExtractionSource;selected:RecognitionQuotedReply['rows'][number];wire:JsonObject}>();
export function readCheckedStatedExtentRow(token:CheckedStatedExtentRow,source:RecognitionExtractionSource,handle:StatedIntentExtent){
 const d=quotedRows.get(token);return d?.handle===handle&&d.source===source&&isIssuedRecognitionExtractionSource(source)?d:null;
}
export type CheckedStatedPair=Readonly<{version:'cashneuro-checked-stated-pair/1';partition:string}>;
const checkedPairs=new WeakMap<CheckedStatedPair,{pair:StatedPair;proofs:readonly Ready[]}>();
/** Decodes once using the genuine C07 quote. The graph is all-or-nothing;
 * native siblings never inherit model proof or any unverified parameter. */
export function admitStatedPairReply(token:StatedPairQuote,pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject,text:string,budget:RecognitionWorkBudget){
 const q=pairQuotes.get(token),d=pairs.get(pair),o=readStatedPairProjection(pair,source,basis);
 if(!q||!d||!o||!readStatedPairQuote(token,pair,source,basis))return null;
 pairQuotes.delete(token);
 try{
  const needs=d.items.filter((item):item is Extract<Item,{kind:'interpret'}>=>item.kind==='interpret');
  const decoded=partitionRecognitionQuotedReply(text,q.quote,q.projection,budget,id=>{const i=needs.findIndex((x,n)=>id===x.segment.id||id==='@'+n);
    return i<0?null:needs[i]!.proof.owner;});
  if(!isRecognitionQuotedReply(decoded,q.projection,q.quote.basis)||Object.keys(decoded.frame).length!==1||decoded.blocked.length||
   [decoded.frame.tasks,decoded.rows,decoded.candidateTasks].some(list=>list.length!==needs.length))return null;
  const ready:Ready[]=[];let i=0;
  for(const item of d.items){if(item.kind==='native'){if(!verifyRecognitionCalculatorCandidate(item.proof,item.proof.expectedTask,budget))return null;ready.push(item.proof);continue;}
   const selected=decoded.rows[i]!,wire=decoded.frame.tasks[i]!,id=item.segment.id;if(wire.id!==undefined&&wire.id!==id||selected.id!==(wire.id??'@'+i)||!same(selected.task,decoded.candidateTasks[i]))return null;
   const key=Object.freeze({version:'cashneuro-quoted-stated-extent/1' as const});quotedRows.set(key,{handle:item.proof,source,selected,wire});
   let p:Ready|null;try{p=bindCheckedStatedExtentRow(key,item.proof,source,budget);}finally{quotedRows.delete(key);}
   if(!p||p.node.id!==id||p.node.proof!=='model_only')return null;ready.push(p);i++;
  }
  if(i!==needs.length||!readStatedPairProjection(pair,source,basis))return null;
  const check=Object.freeze({version:'cashneuro-checked-stated-pair/1' as const,partition:pair.partition});checkedPairs.set(check,{pair,proofs:Object.freeze(ready)});return check;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export function readCheckedStatedPair(check:CheckedStatedPair,pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject){
 const q=checkedPairs.get(check);return q?.pair===pair&&readStatedPairProjection(pair,source,basis)?q.proofs:null;
}

/** Return only already-proved native siblings. Recheck the live original and basis before reuse. */
export function statedPairNative(pair:StatedPair,source:RecognitionExtractionSource,basis:JsonObject){
 if(!readStatedPairProjection(pair,source,basis))return null;
 return Object.freeze(pairs.get(pair)!.items.flatMap(item=>item.kind==='native'?[item.proof]:[]));
}
