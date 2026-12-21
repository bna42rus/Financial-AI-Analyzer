import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {financialGlossaryVersion,findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource,
 type RecognitionExtractionSource,type RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionCatalogSource} from './analyzer-recognition-entity-source.ts';
import {bindRecognitionGlossary,isLiveRecognitionGlossaryOffer,projectRecognitionGlossaryOffer,verifyRecognitionGlossary,
 type RecognitionGlossaryOffer,type RecognitionGlossaryProof} from './analyzer-recognition-glossary.ts';
import {bindRecognitionLedgerQuery} from './analyzer-recognition-ledger-binding.ts';
import {bindRecognitionLedgerOutputChoiceOpeningSegment,type RecognitionLedgerOutputChoiceSelector} from './analyzer-recognition-ledger-output-choice-c06.ts';
import {readRecognitionLedgerRows,recognitionHasUnfilteredLedgerScope,pgRevision} from './analyzer-recognition-read-contract.ts';
import {projectRecognition,type RecognitionProjection} from './analyzer-recognition-catalogue.ts';
import {prepareRecognitionDispatch,recognitionContract,recognitionDispatchBody,type RecognitionDispatch,type RecognitionCertificate} from './analyzer-recognition-dispatch.ts';
import {partitionRecognitionQuotedReply,isRecognitionQuotedReply} from './analyzer-recognition-cases.ts';
import {completionEndpoints} from './benchmark-transport.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

/** Inactive C04 capability. This module has no route, provider or durable slot. */
export const recognitionScopedPublicConceptVersion='cashneuro-recognition-scoped-public-concept/1';
export const recognitionCoordinatedPublicConceptVersion='cashneuro-recognition-scoped-public-concept-coordinated-local/1';
export const recognitionCoordinatedLedgerOutputChoiceVersion='cashneuro-recognition-coordinated-ledger-choice/1';
type PartitionVersion=typeof recognitionScopedPublicConceptVersion|typeof recognitionCoordinatedPublicConceptVersion;
export type RecognitionScopedConceptExtent=Readonly<{start:number;end:number}>;
type Native=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
export type RecognitionScopedPublicConceptGrant=Readonly<{
 version:PartitionVersion;frame:RecognitionSourceFrame;partitionDigest:string;
}>;
type Partition=Readonly<{
 nativeExtent:RecognitionScopedConceptExtent;separatorExtent:RecognitionScopedConceptExtent;glossaryExtent:RecognitionScopedConceptExtent;
 nativeSource:RecognitionExtractionSource;glossarySource:RecognitionExtractionSource;
 native:Native;glossaryOffer:RecognitionGlossaryOffer;
}>;
const scopedGrants=new WeakMap<RecognitionScopedPublicConceptGrant,Partition>();
export type RecognitionScopedPublicConceptProof=Readonly<{
 version:PartitionVersion;frame:RecognitionSourceFrame;partitionDigest:string;
 kind:'local'|'test_only_interpretation';
}>;
type Proven=Readonly<Partition&{glossary:RecognitionGlossaryProof;glossaryObligations:RecognitionGlossaryProof['obligations']}>;
const scopedProofs=new WeakMap<RecognitionScopedPublicConceptProof,{grant:RecognitionScopedPublicConceptGrant;read:Proven}>();

const left=/[ \t\u00a0\u202f]*;[ \t\u00a0\u202f]*$/u,right=/^[ \t\u00a0\u202f]*:[ \t\u00a0\u202f]+/u;
const overlap=(range:RecognitionScopedConceptExtent,o:RecognitionScopedConceptExtent)=>o.start<range.end&&o.end>range.start;
const inside=(range:RecognitionScopedConceptExtent,o:RecognitionScopedConceptExtent)=>range.start<=o.start&&range.end>=o.end;
const fresh=(source:RecognitionExtractionSource,basis:JsonObject)=>isIssuedRecognitionCatalogSource(source)&&
 source.frame.basisDigest===recognitionDigest(basis)&&[basis.ownerId,basis.chatId,basis.chatEpoch,basis.generation].every(x=>typeof x==='string'&&x.length>0)&&
 [basis.dataRevision,basis.accessRevision,basis.erasureRevision].every(pgRevision)&&basis.globalScope==='unfiltered'&&
 basis.checkpointHead===null&&basis.checkpointMac===null&&recognitionHasUnfilteredLedgerScope(basis);
type Lexical=RecognitionExtractionSource['evidence']['lexical'][number];
type Boundary=Readonly<{
 nativeEnd:number;glossaryStart:number;allowsSeparator:(token:Lexical)=>boolean;
}>;
function explicitBoundary(source:RecognitionExtractionSource):Boundary|null{
 const {text,lexical}=source.evidence;
 const split=lexical.filter(token=>!token.quoted&&token.kind==='marker'&&token.key==='parallel');
 if(split.length!==1)return null;
 const mark=split[0]!,before=left.exec(text.slice(0,mark.start)),after=right.exec(text.slice(mark.end));
 return before&&after?{nativeEnd:before.index,glossaryStart:mark.end+after[0].length,allowsSeparator:token=>token===mark}:null;
}
const h='[ \\t\\u00a0\\u202f]';
const horizontal=/[ \t\u00a0\u202f]/u;
// One physically adjacent, closed public interrogative. The small reporting
// wrapper is a grammatical operator, not a glossary word or an example prompt.
// This pattern never scans until a late keyword or across a clause. The
// question still must independently bind to one exact catalog definition.
const coordinatedInquiry=new RegExp(`^${h}+(?:(расскажи|объясни|поясни|скажи)(?:${h}+мне)?${h}*,${h}+)?(?=(?:что${h}+(?:такое|значит|означает)|как${h}+работает)${h}+)`,'diu');
function coordinatedBoundary(source:RecognitionExtractionSource,budget:RecognitionWorkBudget):Boundary|null{
 const {text,lexical}=source.evidence;
 if(lexical.some(token=>token.kind==='marker'&&token.key==='parallel'))return null;
 let boundary:Boundary|null=null;
 for(const token of lexical){
  budget.tick();
  if(token.quoted||token.kind!=='marker'||token.key!=='and'||!/^и$/iu.test(text.slice(token.start,token.end))||
     text.length-token.end>260||!horizontal.test(text.charAt(token.start-1)))continue;
  const head=coordinatedInquiry.exec(text.slice(token.end));
  if(!head)continue;
  let nativeEnd=token.start;
  while(nativeEnd>0&&horizontal.test(text[nativeEnd-1]!)){budget.tick();nativeEnd--;}
  if(text[nativeEnd-1]===','){
   nativeEnd--;
   while(nativeEnd>0&&horizontal.test(text[nativeEnd-1]!)){budget.tick();nativeEnd--;}
  }
  if(boundary)return null; // No priority or guessing between possible extents.
  const verb=head.indices?.[1],glossaryStart=token.end+head[0].length;
  boundary={nativeEnd,glossaryStart,allowsSeparator:lexeme=>lexeme===token||!!verb&&
   lexeme.kind==='action'&&lexeme.key==='explain'&&lexeme.start===token.end+verb[0]&&lexeme.end===token.end+verb[1]};
 }
 return boundary;
}
export function admitRecognitionScopedPublicConcept(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionScopedPublicConceptGrant|null{
 return admit(source,basis,budget,recognitionScopedPublicConceptVersion);
}

/** Explicit isolated callable capability, not a replacement for the existing
 * parallel marker or an ordinary route. Independent question + a whole exact
 * native scalar only. This version cannot produce an interpreted offer. */
export function admitRecognitionCoordinatedPublicConcept(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionScopedPublicConceptGrant|null{
 return admit(source,basis,budget,recognitionCoordinatedPublicConceptVersion);
}
type Extents=Readonly<{nativeExtent:RecognitionScopedConceptExtent;separatorExtent:RecognitionScopedConceptExtent;
 glossaryExtent:RecognitionScopedConceptExtent}>;
function partition(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,explicit=false):Extents|null{
 if(!fresh(source,basis))return null;
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
 if(syntax.length||incomplete.length||/[\p{Cc}\p{Cf}]/u.test(text.replaceAll('\t','')))return null;
 budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
 const boundary=explicit?explicitBoundary(source):coordinatedBoundary(source,budget);
 if(!boundary)return null;
 const nativeExtent={start:0,end:boundary.nativeEnd},glossaryExtent={start:boundary.glossaryStart,end:text.length};
 const separatorExtent={start:nativeExtent.end,end:glossaryExtent.start};
 if(nativeExtent.end<1||glossaryExtent.start>=glossaryExtent.end||glossaryExtent.end-glossaryExtent.start>220)return null;
 for(const token of lexical){
  budget.tick();
  if(!token.quoted&&inside(separatorExtent,token)&&boundary.allowsSeparator(token))continue;
  if(overlap(separatorExtent,token)||token.quoted||
     !inside(nativeExtent,token)&&!inside(glossaryExtent,token)||
     token.kind==='entity'&&inside(glossaryExtent,token))return null;
 }
 for(const literal of [...numbers,...wordNumbers]){
  budget.tick();
  if(!inside(nativeExtent,literal))return null;
 }
 return freezeRecognitionValue({nativeExtent,separatorExtent,glossaryExtent});
}
function publicClause(source:RecognitionExtractionSource,extent:RecognitionScopedConceptExtent,budget:RecognitionWorkBudget){
 // The complete outer lexical evidence already proved that this physical
 // public extent contains no names or cross-extent tokens. This derived
 // extraction cannot replace the original ledger source or its frame.
 const phrase=source.evidence.text.slice(extent.start,extent.end);
 return issueRecognitionExtractionSource({...source.frame,sourceDigest:recognitionDigest(phrase)},phrase,
  {basisDigest:source.frame.basisDigest,entities:[],complete:true},budget);
}
export type RecognitionCoordinatedLedgerOutputChoiceDraft=Readonly<{
 version:typeof recognitionCoordinatedLedgerOutputChoiceVersion;frame:RecognitionSourceFrame;
 selector:RecognitionLedgerOutputChoiceSelector;alternatives:readonly ['total','rows'];
 partitionDigest:string;claimsDigest:string;publicSourceDigest:string;definitionDigest:string;
 definition:Readonly<{concept:string;definition:string}>;
}>;
type ChoiceProof=Readonly<Extents&{source:RecognitionExtractionSource;child:RecognitionExtractionSource;
 offer:RecognitionGlossaryOffer;operator:RecognitionScopedConceptExtent;mention:RecognitionScopedConceptExtent;
 periodSpan:RecognitionScopedConceptExtent}>;
const coordinatedChoices=new WeakMap<RecognitionCoordinatedLedgerOutputChoiceDraft,ChoiceProof>();

/** A complete but unresolved C04 compound. Only C06 may ask and later
 * authorize one of these two outputs. No Plan, private calculation, public
 * interpretation, persisted context, provider slot, or guessed total. */
export function bindRecognitionCoordinatedLedgerOutputWithDefinition(source:RecognitionExtractionSource,basis:JsonObject,
 budget:RecognitionWorkBudget):RecognitionCoordinatedLedgerOutputChoiceDraft|null{
 let child:RecognitionExtractionSource|undefined;
 try{
  const split=partition(source,basis,budget);
  if(!split)return null;
  const native=bindRecognitionLedgerOutputChoiceOpeningSegment(source,basis,{...split.nativeExtent,id:'finance'},budget);
  if(!native)return null;
  const extracted=publicClause(source,split.glossaryExtent,budget);
  if(extracted.status!=='issued')return null;
  child=extracted.source;
  const offer=bindRecognitionGlossary(child,basis,budget);
  if(offer?.route!=='local')return null;
  const glossary=verifyRecognitionGlossary(offer,child,null,budget);
  const term=findFinancialGlossaryTerm(offer.concept),publicLength=child.evidence.text.length;
  if(!term||term.term!==offer.concept||!glossary||glossary.frame!==child.frame||glossary.node.id!=='definition'||
     glossary.node.proof!=='true'||glossary.expectedTask.action!=='explain'||glossary.expectedTask.subject!=='financial_concept'||
     !glossary.obligations.length||glossary.obligations.some(o=>o.start<0||o.start>=o.end||o.end>publicLength))return null;
  const {selector,operator,mention,periodSpan}=native;
  const version=recognitionCoordinatedLedgerOutputChoiceVersion,alternatives=['total','rows'] as const;
  const publicSourceDigest=child.frame.sourceDigest,definitionDigest=recognitionDigest(term.definition);
  const partitionDigest=recognitionDigest({version,frame:source.frame,...split,nativeClaims:native.claimsDigest,
   publicSourceDigest,publicProof:recognitionDigest(glossary),glossaryVersion:financialGlossaryVersion,definitionDigest});
  const claimsDigest=recognitionDigest({version,frame:source.frame,partitionDigest,selector,alternatives});
  const draft=freezeRecognitionValue({version,frame:source.frame,selector,alternatives,partitionDigest,claimsDigest,publicSourceDigest,
   definitionDigest,definition:{concept:term.term,definition:term.definition}} satisfies RecognitionCoordinatedLedgerOutputChoiceDraft);
  coordinatedChoices.set(draft,Object.freeze({...split,source,child,offer,operator,mention,periodSpan}));
  child=undefined;
  return draft;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
 finally{if(child)retireRecognitionExtractionSource(child);}
}

/** Read only a live exact draft from its issuer; a copied/saved DTO never
 * grants C04 or C06 authority. Rebuild under exact current owned scope. */
export function readRecognitionCoordinatedLedgerOutputChoiceDraft(draft:RecognitionCoordinatedLedgerOutputChoiceDraft,
 source:RecognitionExtractionSource,basis:JsonObject){
 const proof=coordinatedChoices.get(draft);
 if(!proof||proof.source!==source||!fresh(source,basis)||!isLiveRecognitionGlossaryOffer(proof.offer,proof.child))return null;
 const {nativeExtent,separatorExtent,glossaryExtent,operator,mention,periodSpan}=proof;
 return Object.freeze({draft,nativeExtent,separatorExtent,glossaryExtent,operator,mention,periodSpan});
}
function admit(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,version:PartitionVersion):RecognitionScopedPublicConceptGrant|null{
 let child:RecognitionExtractionSource|undefined;
 try{
  const split=partition(source,basis,budget,version===recognitionScopedPublicConceptVersion);
  if(!split)return null;
  const {nativeExtent,separatorExtent,glossaryExtent}=split;
  const native=bindRecognitionLedgerQuery(source,basis,budget,{...nativeExtent,id:'finance'});
  if(native.status!=='proven'||native.mode!=='standalone'||native.node.action!=='compute'||
    native.node.subject!=='report'||native.node.operation!=='sum'||native.node.proof!=='true'||
    Object.keys(native.node.parameters??{}).join(',')!=='analysis.metric'||
    !['expenses','income'].includes(String(native.node.parameters?.['analysis.metric']))||
    version===recognitionCoordinatedPublicConceptVersion&&native.node.parameters?.['analysis.metric']!=='expenses'||
    native.node.requestedOutputs?.length!==1||native.node.requestedOutputs[0]!=='report.total'||
    !native.obligations.length||native.obligations.some(o=>!inside(nativeExtent,o)||o.atom.branch!==native.node.id))return null;
  const rows=readRecognitionLedgerRows(native.node.conditions?.rows);
  if(!rows||rows.bank||source.evidence.lexical.some(x=>x.kind==='marker'&&['ref','current'].includes(x.key)&&inside(nativeExtent,x)))return null;
  const extracted=publicClause(source,glossaryExtent,budget);
  if(extracted.status!=='issued')return null;
  child=extracted.source;
  const glossaryOffer=bindRecognitionGlossary(child,basis,budget);
  if(!glossaryOffer||version===recognitionCoordinatedPublicConceptVersion&&glossaryOffer.route!=='local')return null;
  const partitionDigest=recognitionDigest({version,frame:source.frame,
   nativeExtent,separatorExtent,glossaryExtent,native:recognitionDigest(native.node),publicSource:child.frame.sourceDigest,
   concept:glossaryOffer.concept,route:glossaryOffer.route});
  const grant=freezeRecognitionValue({version,frame:source.frame,partitionDigest});
  scopedGrants.set(grant,Object.freeze({nativeExtent:Object.freeze(nativeExtent),separatorExtent:Object.freeze(separatorExtent),
   glossaryExtent:Object.freeze(glossaryExtent),nativeSource:source,glossarySource:child,native,glossaryOffer}));
  child=undefined;
  return grant;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
 finally{if(child)retireRecognitionExtractionSource(child);}
}
export function readRecognitionScopedPublicConcept(grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,basis:JsonObject):Partition|null{
 const issued=scopedGrants.get(grant);
 return issued?.nativeSource===source&&fresh(source,basis)&&isLiveRecognitionGlossaryOffer(issued.glossaryOffer,issued.glossarySource)?issued:null;
}
function checkedProof(grant:RecognitionScopedPublicConceptGrant,issued:Partition,glossary:RecognitionGlossaryProof|null){
 if(!glossary||glossary.frame!==issued.glossarySource.frame||glossary.node.id!=='definition'||
    !glossary.obligations.length||glossary.obligations.some(o=>o.start<0||o.start>=o.end||
     o.end>issued.glossaryExtent.end-issued.glossaryExtent.start))return null;
 const proof=freezeRecognitionValue({version:grant.version,frame:grant.frame,partitionDigest:grant.partitionDigest,
  kind:issued.glossaryOffer.route==='local'?'local':'test_only_interpretation'} as const);
 const glossaryObligations=freezeRecognitionValue(glossary.obligations.map(o=>({...o,
  start:o.start+issued.glossaryExtent.start,end:o.end+issued.glossaryExtent.start})));
 scopedProofs.set(proof,{grant,read:Object.freeze({...issued,glossary,glossaryObligations})});
 return proof;
}
export function proveRecognitionScopedPublicConceptLocal(grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,
 basis:JsonObject,budget:RecognitionWorkBudget):RecognitionScopedPublicConceptProof|null{
 const issued=readRecognitionScopedPublicConcept(grant,source,basis);
 if(issued?.glossaryOffer.route!=='local')return null;
 try{return checkedProof(grant,issued,verifyRecognitionGlossary(issued.glossaryOffer,issued.glossarySource,null,budget));}
 catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function readRecognitionScopedPublicConceptProof(proof:RecognitionScopedPublicConceptProof,grant:RecognitionScopedPublicConceptGrant,
 source:RecognitionExtractionSource,basis:JsonObject):Proven|null{
 const issued=scopedProofs.get(proof);
 return issued?.grant===grant&&readRecognitionScopedPublicConcept(grant,source,basis)?issued.read:null;
}

export type RecognitionScopedConceptOfflineQuote=Readonly<{
 version:'cashneuro-recognition-scoped-public-concept-offline-quote/1';quoteFingerprint:string;partitionDigest:string;
}>;
export type RecognitionScopedConceptOfflineClaim=Readonly<{
 version:'cashneuro-recognition-scoped-public-concept-offline-claim/1';partitionDigest:string;
}>;
export type RecognitionScopedConceptOfflineReceipt=Readonly<{
 version:'cashneuro-recognition-scoped-public-concept-offline-receipt/1';authority:'synthetic_in_process_only';
 parent:RecognitionSourceFrame;partitionDigest:string;quoteFingerprint:string;proofDigest:string;digest:string;
 status:'settled_verified';reservations:1;dispatches:1;
}>;
type Phase='open'|'sent'|'settled_verified'|'settled_refused'|'delivery_unknown';
type Slot={
 grant:RecognitionScopedPublicConceptGrant;source:RecognitionExtractionSource;basis:JsonObject;phase:Phase;reserved:0|1;dispatches:0|1;
};
const offlineReceipts=new WeakMap<RecognitionScopedPublicConceptProof,RecognitionScopedConceptOfflineReceipt>();
export function readRecognitionScopedPublicConceptOfflineReceipt(proof:RecognitionScopedPublicConceptProof,
 grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,basis:JsonObject):RecognitionScopedConceptOfflineReceipt|null{
 return readRecognitionScopedPublicConceptProof(proof,grant,source,basis)?offlineReceipts.get(proof)??null:null;
}
const bytesLimit=recognitionWire.bytePolicy.semanticMaxRequestBytes;
const offlineCertificate:RecognitionCertificate=freezeRecognitionValue({
 contract:recognitionContract,primaryProfileId:'scoped-public-concept/offline-only',revision:'fixed-synthetic',
 provider:'cloud',endpoint:completionEndpoints.cloud,model:'synthetic-scope-only',counterId:'synthetic-scoped-counter',
 templateHash:'synthetic-scoped-template',deploymentScope:'test',pathMaxRequestBytes:bytesLimit,maxRequestBytes:bytesLimit,
 contextLimit:8192,outputLimit:900,p95Ms:30,timeoutMs:1000,features:[],
 price:{version:'test-only-price',currency:'RUB',inputRubPerMillion:'1',outputRubPerMillion:'1'},
});
/**
 * Isolated C07–C08 fixture, not a primary provider or a reservation adapter.
 * A caller may supply a canned reply or a delivery fault, not a transport,
 * endpoint, certificate, cost provider or credential. The only settlement
 * is one synthetic claim in this instance. Never infer a durable slot from
 * it. All quote internals remain private; copy/changed request/duplicate
 * quotes cannot dispatch with another grant or reservation.
 */
export function createRecognitionScopedPublicConceptOfflineInterpreter(controls:Readonly<{
 now:()=>number;current:(source:RecognitionExtractionSource,basis:JsonObject)=>Promise<boolean>;
}>){
 const claims=new WeakMap<RecognitionScopedConceptOfflineClaim,Slot>();
 const quotes=new WeakMap<RecognitionScopedConceptOfflineQuote,{slot:Slot;quote:RecognitionDispatch;projection:RecognitionProjection}>();
 // Keep only the spent request keys in the instance fence. Claims and quotes
 // retain real source handles only while their opaque objects are live.
 const seenRequests=new Set<string>();
 const current=async(slot:Slot)=>{
  if(!readRecognitionScopedPublicConcept(slot.grant,slot.source,slot.basis))return false;
  try{return await controls.current(slot.source,slot.basis)===true&&!!readRecognitionScopedPublicConcept(slot.grant,slot.source,slot.basis);}
  catch{return false;}
 };
 return Object.freeze({
  open(grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,basis:JsonObject):RecognitionScopedConceptOfflineClaim|null{
   const issued=readRecognitionScopedPublicConcept(grant,source,basis);
   if(issued?.glossaryOffer.route!=='interpret'||seenRequests.has(source.frame.requestId))return null;
   const slot:Slot={grant,source,basis:freezeRecognitionValue(structuredClone(basis)),phase:'open',reserved:0,dispatches:0};
   const claim=freezeRecognitionValue({version:'cashneuro-recognition-scoped-public-concept-offline-claim/1',partitionDigest:grant.partitionDigest} as const);
   seenRequests.add(source.frame.requestId);claims.set(claim,slot);return claim;
  },
  async quote(claim:RecognitionScopedConceptOfflineClaim,deadline:number):Promise<RecognitionScopedConceptOfflineQuote|null>{
   const slot=claims.get(claim);
   if(!slot||slot.phase!=='open'||!await current(slot))return null;
   const issued=readRecognitionScopedPublicConcept(slot.grant,slot.source,slot.basis);
   if(!issued)return null;
   const {glossarySource,glossaryOffer}=issued,original=glossarySource.evidence.text;
   const slice=projectRecognitionGlossaryOffer(glossaryOffer,glossarySource,[{id:'request'}]);
   if(!slice?.canValidate||!slice.fullSource)return null;
   const basis=Object.freeze({...glossarySource.frame,contextDigest:recognitionDigest(slice.context)});
   const selected=projectRecognition(slice,basis,slice.context,bytesLimit);
   if(selected.status!=='projection_ready')return null;
   const prepared=await prepareRecognitionDispatch({original,context:slice.context,projection:selected.projection,basis,
    deploymentScope:'test',primaryProfileId:offlineCertificate.primaryProfileId,requiredFeatures:slice.requiredFeatures,
    maxOutputTokens:300,deadline,tailMs:100},offlineCertificate,{
     now:controls.now,current:async()=>slot.phase==='open'&&await current(slot),
     async countTokens(_body,wireDigest,active){
      return {wireDigest,counterId:active.counterId,templateHash:active.templateHash,model:active.model,method:'certified_upper',inputBound:3500};
     },
    });
   if(prepared.status!=='ready'||slot.phase!=='open')return null;
   const {quote}=prepared;
   const quoteFingerprint=recognitionDigest({parent:slot.grant.frame,partitionDigest:slot.grant.partitionDigest,
    clause:glossarySource.frame.sourceDigest,extent:issued.glossaryExtent,wire:quote.wireDigest,deadline,
    costAtoms:quote.reserveAtoms.toString(),bound:quote.bound,purpose:'test-only-public-concept'});
   const view=freezeRecognitionValue({version:'cashneuro-recognition-scoped-public-concept-offline-quote/1',quoteFingerprint,
    partitionDigest:slot.grant.partitionDigest} as const);
   quotes.set(view,{slot,quote,projection:selected.projection});
   return view;
  },
  inspect(claim:RecognitionScopedConceptOfflineClaim){
   const slot=claims.get(claim);
   return slot?Object.freeze({phase:slot.phase,reservations:slot.reserved,dispatches:slot.dispatches}):null;
  },
  async dispatch(view:RecognitionScopedConceptOfflineQuote,script:Readonly<{reply:string}|{deliveryUnknown:true}>,budget:RecognitionWorkBudget){
   const entry=quotes.get(view);
   if(!entry||!script||Object.getPrototypeOf(script)!==Object.prototype||Reflect.ownKeys(script).length!==1)return null;
   const fault=Object.getOwnPropertyDescriptor(script,'deliveryUnknown')?.value===true;
   const reply=Object.getOwnPropertyDescriptor(script,'reply')?.value;
   if(!fault&&typeof reply!=='string')return null;
   const {slot,quote,projection}=entry;
   const live=()=>controls.now()+quote.tailMs<=quote.deadline;
   if(slot.phase!=='open'||!live()||!await current(slot)||slot.phase!=='open'||!live())return null;
   const issued=readRecognitionScopedPublicConcept(slot.grant,slot.source,slot.basis);
   if(!issued||quote.basis.sourceDigest!==issued.glossarySource.frame.sourceDigest||
      quote.basis.requestId!==slot.grant.frame.requestId||quote.basis.basisDigest!==slot.grant.frame.basisDigest)return null;
   const wire=recognitionDispatchBody(quote,offlineCertificate);
   // Exact one shared local reservation/dispatch is taken before the canned
   // transport outcome. This transition has no await split or retry.
   slot.reserved=1;slot.dispatches=1;slot.phase='sent';
   if(fault){slot.phase='delivery_unknown';return Object.freeze({wire,proof:null});}
   if(!live()||!await current(slot)||!live()){slot.phase='settled_refused';return Object.freeze({wire,proof:null});}
   try{
    const decoded=partitionRecognitionQuotedReply(reply,quote,projection,budget);
    const row=decoded.rows[0];
    if(isRecognitionQuotedReply(decoded,projection,issued.glossarySource.frame)&&decoded.frame.tasks.length===1&&
       !decoded.frame.issues?.length&&decoded.rows.length===1&&!decoded.blocked.length&&decoded.candidateTasks.length===1&&
       row&&(row.status==='leaf'||row.status==='candidate')){
     const proof=checkedProof(slot.grant,issued,verifyRecognitionGlossary(issued.glossaryOffer,issued.glossarySource,row.task,budget));
     if(proof&&readRecognitionScopedPublicConceptProof(proof,slot.grant,slot.source,slot.basis)){
      const read=scopedProofs.get(proof)!.read;
      const fields={version:'cashneuro-recognition-scoped-public-concept-offline-receipt/1',authority:'synthetic_in_process_only',
       parent:slot.grant.frame,partitionDigest:slot.grant.partitionDigest,quoteFingerprint:view.quoteFingerprint,
       proofDigest:recognitionDigest({frame:proof.frame,glossary:read.glossary.node,obligations:read.glossaryObligations}),
       status:'settled_verified',reservations:1,dispatches:1} as const;
      offlineReceipts.set(proof,freezeRecognitionValue({...fields,digest:recognitionDigest(fields)}));
      slot.phase='settled_verified';return Object.freeze({wire,proof});
     }
    }
   }catch(error){if(!(error instanceof TypeError)&&!(error instanceof RecognitionWorkLimit)&&!(error instanceof SyntaxError))throw error;}
   slot.phase='settled_refused';return Object.freeze({wire,proof:null});
  },
 });
}

/** This proves only exact child meaning, not delivery, billing or publication.
 * The durable isolated adapter supplies the joined authority separately. */
export function proveRecognitionScopedPublicConceptQuotedReply(grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,
 basis:JsonObject,quote:RecognitionDispatch,projection:RecognitionProjection,value:string,budget:RecognitionWorkBudget){
 const issued=readRecognitionScopedPublicConcept(grant,source,basis);
 if(issued?.glossaryOffer.route!=='interpret'||quote.basis.sourceDigest!==issued.glossarySource.frame.sourceDigest||
    quote.basis.requestId!==source.frame.requestId||quote.basis.basisDigest!==source.frame.basisDigest)return null;
 try{
  const decoded=partitionRecognitionQuotedReply(value,quote,projection,budget),row=decoded.rows[0];
  return isRecognitionQuotedReply(decoded,projection,issued.glossarySource.frame)&&decoded.frame.tasks.length===1&&
   !decoded.frame.issues?.length&&decoded.rows.length===1&&!decoded.blocked.length&&decoded.candidateTasks.length===1&&
   row&&(row.status==='leaf'||row.status==='candidate')?
   checkedProof(grant,issued,verifyRecognitionGlossary(issued.glossaryOffer,issued.glossarySource,row.task,budget)):null;
 }catch(error){if(error instanceof TypeError||error instanceof RecognitionWorkLimit||error instanceof SyntaxError)return null;throw error;}
}
