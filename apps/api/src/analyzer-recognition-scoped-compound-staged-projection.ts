import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {matchesRecognitionDurableScopedCompoundPresentation} from './analyzer-recognition-scoped-compound-durable-presentation.ts';
import type {RecognitionDurableScopedCompoundAnswer,RecognitionDurableScopedCompoundManifest} from './analyzer-recognition-scoped-compound-durable-presentation.ts';
import {readRecognitionDurablyScopedCompoundResult,recheckRecognitionDurablyScopedCompoundResult} from './analyzer-recognition-scoped-compound-plan.ts';
import type {ScopedDurableCompoundPlanProof,ScopedDurableCompoundResultProof} from './analyzer-recognition-scoped-compound-plan.ts';
import {readRecognitionDurableScopedConcept} from './analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionDurableScopedConceptWitness} from './analyzer-recognition-scoped-concept-durable.ts';
import type {RecognitionScopedPublicConceptGrant} from './analyzer-recognition-scoped-public-concept.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const recognitionScopedCompoundStagedMarkerVersion='cashneuro-recognition-scoped-compound-staged-marker/1';
export const recognitionScopedCompoundStagedPresentationVersion='cashneuro-recognition-scoped-compound-staged-presentation/1';

export type RecognitionScopedCompoundStagedMarker=Readonly<{
 version:typeof recognitionScopedCompoundStagedMarkerVersion;
 manifest:RecognitionDurableScopedCompoundManifest;presentationDigest:string;
}>;
export type RecognitionScopedCompoundStagedPresentation=Readonly<{
 version:typeof recognitionScopedCompoundStagedPresentationVersion;
 answer:RecognitionDurableScopedCompoundAnswer;text:string;
}>;
export type RecognitionScopedCompoundPublicationDependencies=Readonly<{
 transactions:readonly string[];statementFiles:readonly string[];
}>;
export type RecognitionScopedCompoundStagedProjection=Readonly<{
 marker:RecognitionScopedCompoundStagedMarker;presentation:RecognitionScopedCompoundStagedPresentation;
 dependencies:RecognitionScopedCompoundPublicationDependencies;
}>;
export type RecognitionScopedCompoundStagedReceipt=Readonly<{
 version:typeof recognitionScopedCompoundStagedMarkerVersion;markerDigest:string;
}>;
type Issued=Readonly<{
 source:RecognitionExtractionSource;grant:RecognitionScopedPublicConceptGrant;witness:RecognitionDurableScopedConceptWitness;
 plan:ScopedDurableCompoundPlanProof;result:ScopedDurableCompoundResultProof;projection:RecognitionScopedCompoundStagedProjection;
}>;
const issued=new WeakMap<RecognitionScopedCompoundStagedReceipt,Issued>();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const hex=/^[a-f0-9]{64}$/u;
const dayMs=86_400_000;

function record(o:unknown,keys:readonly string[]):o is Record<string,unknown>{
 return !!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype&&
  Reflect.ownKeys(o).length===keys.length&&keys.every(key=>{
   const d=Object.getOwnPropertyDescriptor(o,key);return !!d?.enumerable&&Object.hasOwn(d,'value');
  });
}
function ids(values:unknown):values is readonly string[]{
 return Array.isArray(values)&&Object.getPrototypeOf(values)===Array.prototype&&values.length>0&&values.length<=1000&&
  Reflect.ownKeys(values).length===values.length+1&&Array.from({length:values.length},(_unused,i)=>i).every(i=>{
   const d=Object.getOwnPropertyDescriptor(values,String(i));return !!d?.enumerable&&Object.hasOwn(d,'value')&&
    typeof d.value==='string'&&d.value.length===36&&uuid.test(d.value)&&(i===0||values[i-1]<d.value);
  });
}

/** Fixed civil-date conversion of the exact signed half-open period. This
 * protocol supports the certified expense lane only; the wider C09 schema is
 * not permission to promote income or other drafted metrics. */
export function recognitionScopedCompoundNativeWindow(answer:RecognitionDurableScopedCompoundAnswer){
 const native=answer.sections[0];
 const {start,end}=native.period;
 const days=(Date.parse(end)-Date.parse(start))/dayMs;
 if(native.metric!=='expenses'||start<'0001-01-01'||!Number.isInteger(days)||days<1||days>maxStatementCoverageDays)return null;
 return {from:start,through:new Date(Date.parse(end)-dayMs).toISOString().slice(0,10)};
}

/** Only after exact manifest/answer structural validation. A deterministic
 * display of the stored integer and public catalog definition, not an engine,
 * model-generated prose, financial Ref, or a separately editable answer. */
function render(answer:RecognitionDurableScopedCompoundAnswer){
 const range=recognitionScopedCompoundNativeWindow(answer);
 if(!range)return null;
 const [native,definition]=answer.sections;
 const magnitude=BigInt(native.totalMinor),absolute=magnitude<0n?-magnitude:magnitude;
 const whole=(absolute/100n).toString().replace(/\B(?=(?:[0-9]{3})+(?![0-9]))/gu,'\u00a0');
 const minor=(absolute%100n).toString().padStart(2,'0');
 const amount=`${magnitude<0n?'−':''}${whole},${minor}\u00a0₽`;
 const date=(day:string)=>day.split('-').reverse().join('.');
 const period=range.from===range.through?date(range.from):`${date(range.from)}–${date(range.through)}`;
 return `Расходы за ${period}: ${amount}.\n\n${definition.concept}: ${definition.definition}`;
}

/** Data-only parser. Copying (or correctly regenerating) the shape does not
 * authenticate C09, C08, a saved journal, owner access or current sources. */
export function matchesRecognitionScopedCompoundStagedProjection(marker:unknown,presentation:unknown,basis:JsonObject):boolean{
 if(!record(marker,['version','manifest','presentationDigest'])||marker.version!==recognitionScopedCompoundStagedMarkerVersion||
    typeof marker.presentationDigest!=='string'||marker.presentationDigest.length!==64||!hex.test(marker.presentationDigest)||
    !record(presentation,['version','answer','text'])||presentation.version!==recognitionScopedCompoundStagedPresentationVersion||
    typeof presentation.text!=='string'||presentation.text.length>8192||
    !matchesRecognitionDurableScopedCompoundPresentation(marker.manifest,presentation.answer,basis))return false;
 const canonical=render(presentation.answer as RecognitionDurableScopedCompoundAnswer);
 if(canonical===null||canonical!==presentation.text)return false;
 return recognitionDigest(presentation as JsonObject)===marker.presentationDigest;
}

/** The existing owned dependency tables stay authoritative for native row
 * identities. These data pins never grant access to either table. */
export function matchesRecognitionScopedCompoundDependencyPins(manifest:RecognitionDurableScopedCompoundManifest,
 dependencies:unknown):dependencies is RecognitionScopedCompoundPublicationDependencies{
 return record(dependencies,['transactions','statementFiles'])&&ids(dependencies.transactions)&&ids(dependencies.statementFiles)&&
  recognitionDigest(dependencies.transactions)===manifest.native.transactionsDigest&&
  recognitionDigest(dependencies.statementFiles)===manifest.native.statementFilesDigest;
}

function currentOrigin(s:Omit<Issued,'projection'>,basis:JsonObject){
 const current=readRecognitionDurablyScopedCompoundResult(s.result,s.plan,s.source,basis);
 const settled=readRecognitionDurableScopedConcept(s.witness,s.grant,s.source,basis);
 if(!current||!settled)return null;
 const {manifest,native,glossary}=current;
 if(!same(manifest.frame,s.source.frame)||!same(manifest.frame,s.plan.frame)||!same(manifest.frame,settled.parentFrame)||
    manifest.partitionDigest!==s.grant.partitionDigest||manifest.partitionDigest!==s.plan.partitionDigest||
    manifest.outerPlanDigest!==s.plan.outerPlanDigest||manifest.registryHash!==s.plan.registryHash||
    manifest.resultDigest!==s.result.resultDigest||s.plan.settlementDigest!==settled.settlementDigest||
    !same(manifest.settlement,{bindingVersion:settled.bindingVersion,bindingDigest:settled.bindingDigest,
     settlementDigest:settled.settlementDigest,requestFingerprint:settled.requestFingerprint,
     quoteWireDigest:settled.quoteWireDigest,callFingerprint:settled.callFingerprint,
     bindingScopeDigest:settled.scopeDigest,acceptedSemanticDigest:settled.acceptedSemanticDigest})||
    native.planDigest!==s.plan.native.planDigest||native.nodeId!==s.plan.native.nodeId||
    native.planDigest!==manifest.native.planDigest||native.nodeId!==manifest.native.nodeId||
    native.receiptDigest!==manifest.native.receiptDigest||native.windowDigest!==manifest.native.windowDigest||
    native.contributorDigest!==manifest.native.contributorDigest||glossary.route!=='interpret'||
    glossary.planDigest!==s.plan.glossary.planDigest||glossary.nodeId!==s.plan.glossary.nodeId||glossary.sourceDigest!==s.plan.glossary.sourceDigest||
    glossary.planDigest!==manifest.glossary.planDigest||glossary.nodeId!==manifest.glossary.nodeId||glossary.sourceDigest!==manifest.glossary.sourceDigest||
    glossary.receiptDigest!==manifest.glossary.receiptDigest||glossary.definitionDigest!==manifest.glossary.definitionDigest)return null;
 const dependencies=freezeRecognitionValue({transactions:[...native.transactions],statementFiles:[...native.statementFiles]});
 return matchesRecognitionScopedCompoundDependencyPins(manifest,dependencies)?{current,dependencies}:null;
}

/** Carries an actually executed, nominal C09 into the dedicated test C10
 * writer. No ordinary coordinator stage is synthesized. The live C09 recheck
 * already rejoins actual C08 before/after reloading the native lineage. */
export async function prepareRecognitionScopedCompoundStagedProjection(witness:RecognitionDurableScopedConceptWitness,
 grant:RecognitionScopedPublicConceptGrant,source:RecognitionExtractionSource,basis:JsonObject,plan:ScopedDurableCompoundPlanProof,
 result:ScopedDurableCompoundResultProof,budget:RecognitionWorkBudget):Promise<RecognitionScopedCompoundStagedReceipt|null>{
 const bindings={witness,grant,source,plan,result};
 const before=currentOrigin(bindings,basis);
 if(!before||await recheckRecognitionDurablyScopedCompoundResult(result,plan,source,basis,budget)!==before.current||
    currentOrigin(bindings,basis)?.current!==before.current)return null;
 const {manifest,answer}=before.current;
 if(!matchesRecognitionDurableScopedCompoundPresentation(manifest,answer,basis))return null;
 const text=render(answer);
 if(text===null)return null;
 const presentation=freezeRecognitionValue({version:recognitionScopedCompoundStagedPresentationVersion,answer,text} as const);
 const marker=freezeRecognitionValue({version:recognitionScopedCompoundStagedMarkerVersion,manifest,presentationDigest:recognitionDigest(presentation)} as const);
 const receipt=Object.freeze({version:recognitionScopedCompoundStagedMarkerVersion,markerDigest:recognitionDigest(marker)} as const);
 const projection=Object.freeze({marker,presentation,dependencies:before.dependencies});
 if(!matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis))return null;
 issued.set(receipt,Object.freeze({...bindings,projection}));
 return receipt;
}

/** Inspection only, not currentness or permission to write/disclose. */
export function readRecognitionScopedCompoundStagedProjection(receipt:RecognitionScopedCompoundStagedReceipt,
 source:RecognitionExtractionSource,basis:JsonObject):RecognitionScopedCompoundStagedProjection|null{
 const s=issued.get(receipt);
 return s?.source===source&&currentOrigin(s,basis)?.current.manifest===s.projection.marker.manifest?s.projection:null;
}

/** The writer must use this in its same locked guarded transaction. The
 * supplied C09 scope must use that exact client, not take a second lock. */
export async function recheckRecognitionScopedCompoundStagedProjection(receipt:RecognitionScopedCompoundStagedReceipt,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Promise<RecognitionScopedCompoundStagedProjection|null>{
 const s=issued.get(receipt),before=readRecognitionScopedCompoundStagedProjection(receipt,source,basis);
 if(!s||!before)return null;
 const fresh=await recheckRecognitionDurablyScopedCompoundResult(s.result,s.plan,source,basis,budget);
 return !!fresh&&fresh.manifest===before.marker.manifest&&readRecognitionScopedCompoundStagedProjection(receipt,source,basis)===before?before:null;
}
