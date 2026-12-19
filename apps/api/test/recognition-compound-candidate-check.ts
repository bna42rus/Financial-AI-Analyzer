// Read-only composition prototype. Deliberately not imported by the HTTP
// coordinator; this does not enable a model, authorize a route or issue a Plan.
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {partitionRecognitionReply} from '../src/analyzer-recognition-cases.ts';
import {projectRecognition,recognitionExecutionDescriptors,recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import type {RecognitionProjection,RecognitionProjectionBasis} from '../src/analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from '../src/analyzer-recognition-coverage.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionSectionChain} from '../src/analyzer-recognition-section-chain.ts';
import type {RecognitionSectionChain} from '../src/analyzer-recognition-section-chain.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from '../src/analyzer-recognition-wire.ts';

type Frame=RecognitionExtractionSource['frame'];
type Offer=Readonly<{frame:Frame;lookup:'fresh_proved_section_chain'}>;
type Support=Readonly<{
 witness:RecognitionSectionChain; byId:ReadonlyMap<string,string>;
 projection:RecognitionProjection; projectionBasis:RecognitionProjectionBasis;
}>;
const issued=new WeakMap<Offer,Support>();
const descriptor=new Map(recognitionExecutionDescriptors().filter(({adapter,internal})=>adapter==='calculator'&&!internal)
 .map(d=>[recognitionExecutionKey(d.signature),d]));
const registeredHard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',
 dependencies:'pass',presentation:'pass',effects:'pass'} as const;

const live=(w:RecognitionSectionChain,basis:JsonObject)=>isIssuedRecognitionSectionChain(w)&&
 typeof basis.ownerId==='string'&&basis.ownerId.length>0&&basis.checkpointHead===null&&basis.checkpointMac===null&&
 recognitionDigest(basis)===w.source.frame.basisDigest;
const at=(object:JsonValue|undefined,path:readonly (string|number)[],budget:RecognitionWorkBudget)=>{
 let value=object;
 for(const part of path){
  budget.tick();
  if(!value||typeof value!=='object'||!Object.hasOwn(value,part))return undefined;
  if(Array.isArray(value)){
   if(typeof part!=='number'||!Number.isSafeInteger(part)||part<0)return undefined;
   value=value[part];
  }else{
   if(typeof part!=='string')return undefined;
   value=value[part];
  }
 }
 return value;
};

/** Phase 1: the currently supported adapter must already have consumed the
 * entire original, established ownership/outputs and uniquely issued all Ref
 * occurrences. Neither valid JSON nor "no unknown lexemes" can open this lane.
 * This intentionally has no historical input; a live old candidate would first
 * require separate, authenticated current-parent C10 reissuance. */
export function prepareDraftCompoundCandidate(witness:RecognitionSectionChain,basis:JsonObject,budget:RecognitionWorkBudget):Offer|null{
 if(!live(witness,basis)||witness.nodes.length<2||witness.nodes.length!==witness.semantic.tasks.length||witness.semantic.issues?.length)return null;
 try{
  const byId=new Map<string,string>();
  for(const node of witness.nodes){
   budget.tick();
   const d=descriptor.get(recognitionExecutionKey(node));
   if(!d||!node.visible||node.proof!=='true'||typeof node.variant!=='string'||byId.has(node.id))return null;
   byId.set(node.id,d.owner);
  }
  const projectionBasis=Object.freeze({...witness.source.frame,contextDigest:recognitionDigest([])});
  const candidates=[...new Set([...byId.values()].map(owner=>'calc:'+owner))].sort();
  const result=projectRecognition({candidates,complete:true},projectionBasis,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
  if(result.status!=='projection_ready'||!same(result.projection.leafCandidates,candidates))return null;
  const offer=Object.freeze({frame:witness.source.frame,lookup:'fresh_proved_section_chain' as const});
  issued.set(offer,Object.freeze({witness,byId,projection:result.projection,projectionBasis}));
  return offer;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

/** Phase 2: one actual decoded Semantic/9 response, never one per root.
 * The decoder/partition remain structural APIs. Decode its actual claims,
 * snapshot once, reject every missing/extra/change and check typed O→C and
 * C→O against the immutable independently issued graph. IDs are the fixed
 * source section addresses for this adapter and are not an authorization
 * channel. No model-only badge is earned by confirming a fully local proof.
 * Returns consistency only, not nodes, a dispatch permission or a Plan. */
export function checkDraftCompoundCandidate(offer:Offer,source:RecognitionExtractionSource,basis:JsonObject,wire:string,budget:RecognitionWorkBudget):
 Readonly<{status:'consistent_candidate';frame:Frame;rootCount:number;dependencyCount:number}>|null {
 const s=issued.get(offer);
 if(!s||s.witness.source!==source||!same(s.witness.source.frame,offer.frame)||!live(s.witness,basis))return null;
 try{
  budget.tick();
  const decoded=freezeRecognitionValue(partitionRecognitionReply(wire,s.projection,s.projectionBasis,budget,id=>s.byId.get(id)??null));
  // Full exact field/key equality is a conservative checked backward rule;
  // it restricts a shape that is already source-authorized, it cannot issue
  // or replace the live source/basis/ownership proof above.
  if(decoded.blocked.length||decoded.rows.length!==s.byId.size||decoded.frame.issues?.length||
   !same(decoded.frame,s.witness.semantic))return null;
  const rawTasks=new Map<string,JsonObject>();
  for(const [i,row] of decoded.rows.entries()){
   budget.tick();
   const expected=s.witness.nodes[i]!;
   if(row.id!==expected.id||row.status!=='candidate'&&row.status!=='leaf'||row.status==='candidate'&&row.owner!==s.byId.get(row.id)||
    recognitionExecutionKey(row.task as unknown as Parameters<typeof recognitionExecutionKey>[0])!==recognitionExecutionKey(expected))return null;
   rawTasks.set(row.id,decoded.frame.tasks[i]!);
  }
  const claims:Parameters<typeof compareRecognitionCoverage>[0]['claims'][number][]=[];
  for(const o of s.witness.obligations){
   budget.tick();
   const value=at(rawTasks.get(o.atom.branch),o.atom.path,budget);
   if(value===undefined)return null;
   claims.push({occurrence:o.id,atom:{...o.atom,normalized:value},sourceObligations:[o.id]});
  }
  // These facts come only from the registered, live chain authorization,
  // not from the transport or its free text. Separate actual plan/result
  // validation still has to run; this detached checker never calls a model.
  if(compareRecognitionCoverage({original:source.evidence.text,obligations:s.witness.obligations,claims,
   origins:[],issues:[],hard:registeredHard,grammarComplete:true,model:false,readOnlyInterpretation:true,
   materialAlternative:false},budget).proof!=='true'||!live(s.witness,basis))return null;
  return Object.freeze({status:'consistent_candidate',frame:offer.frame,rootCount:s.byId.size,dependencyCount:s.witness.links.length});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
