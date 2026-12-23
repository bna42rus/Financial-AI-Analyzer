import {isDeepStrictEqual as same} from 'node:util';
import type {PoolClient} from 'pg';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzerCycle} from './analyzer.ts';
import {recognitionLeafSignature,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionPublicationReader,snapshotProof} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionCheckpoint,isRecognitionSavingsEditVersion,recognitionContributionHorizonEditVersion,isRecognitionGoalToolSwitchVersion} from './analyzer-recognition-read-contract.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {isPreparedRecognitionSavingsTargetEdit,prepareRecognitionSavingsTargetEdit,proveRecognitionSavingsEditSource}
 from './analyzer-recognition-savings-target-edit.ts';
import type {PreparedRecognitionSavingsTargetEdit,RecognitionSavingsEditSource}
 from './analyzer-recognition-savings-target-edit.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {HttpError} from './types.ts';

type Scope=Parameters<typeof recognitionPublicationReader>[0];
type LiveRow={conversation:unknown;dataRevision:string;accessRevision:string;erasureRevision:string;timezone:string;
 globalRevision:string;invalidated:boolean;globalSnapshot:unknown};
export type RecognitionSavingsTargetEditAdmission=Readonly<{
 descriptor:PreparedRecognitionSavingsTargetEdit['descriptor'];
 // Source positions are only for the replacement. All other node inputs are
 // authorized parent context, not source spans or Ref values.
 target:RecognitionSavingsEditSource;
 node:VerifiedRecognitionNode;
}>;
const noModelCertificate=recognitionDigest(null);
const leaf=recognitionLeafSignature('savings_schedule');
const closed=(error:unknown)=>error instanceof RecognitionWorkLimit||error instanceof TypeError||
 error instanceof HttpError&&error.status===409;

/**
 * An isolated read-only lane. Every Locked method requires a transaction
 * that has already checked the authenticated session/scope and holds the
 * store's workspace lock. C10 additionally checks its request lease and CAS.
 * No arbitrary parent ID, preverified caller JSON, dispatch or persistence.
 */
export function recognitionSavingsTargetEditAdmission(boundScope:Scope,key:Uint8Array,
 activeReader?:Pick<ReturnType<typeof recognitionPublicationReader>,'readPublicationHead'>&Partial<Pick<ReturnType<typeof recognitionPublicationReader>,'contributionOrigin'>>){
 const scope=Object.freeze({...boundScope}),reader=activeReader??recognitionPublicationReader(scope,key);
 const issued=new WeakMap<RecognitionSavingsTargetEditAdmission,Readonly<{prepared:PreparedRecognitionSavingsTargetEdit;
   source:RecognitionExtractionSource;sourceDigest:string;basisDigest:string;parentBasisDigest:string}>>();

 async function currentParent(db:PoolClient,basis:JsonObject,budget:RecognitionWorkBudget){
  budget.tick();
  if(!isRecognitionSavingsEditVersion(basis.savingsTargetEdit)||basis.certificate!==noModelCertificate||
    basis.ownerId!==scope.ownerId||basis.chatId!==scope.chatId||basis.chatEpoch!==scope.chatEpoch||
    basis.generation!==scope.generation||basis.globalScope!=='unfiltered'||typeof basis.globalRevision!=='number')return null;
  const row=(await db.query<LiveRow>(`SELECT a.conversation,w.revision::text AS "dataRevision",s.epoch::text AS "accessRevision",
    c.erasure_revision::text AS "erasureRevision",p.timezone,g.revision::text AS "globalRevision",g.invalidated,g.snapshot AS "globalSnapshot"
    FROM finance.assistant_conversation a JOIN finance.analyzer_chat c ON (c.user_id,c.id)=(a.user_id,a.chat_id)
    JOIN finance.workspace w ON w.user_id=a.user_id JOIN identity.security_state s ON s.user_id=a.user_id
    JOIN finance.assistant_profile p ON p.user_id=a.user_id JOIN finance.analyzer_globals g ON g.user_id=a.user_id
    WHERE a.user_id=$1 AND a.chat_id=$2 AND a.chat_epoch=$3 AND c.epoch=$3 AND a.generation=$4
      AND w.generation=$4 AND g.generation=$4 FOR SHARE OF a,c,g`,
    [scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation])).rows[0];
  const active=row?.conversation;
  if(!row||!isRecognitionCheckpoint(active)||active.head!==basis.checkpointHead||active.mac!==basis.checkpointMac||
    row.dataRevision!==basis.dataRevision||row.accessRevision!==basis.accessRevision||row.erasureRevision!==basis.erasureRevision||
    row.timezone!==basis.timezone||row.invalidated||row.globalRevision!==String(basis.globalRevision))return null;
  const globals=snapshotProof(row.globalSnapshot,basis.globalRevision);
  if(globals.globalScope!=='unfiltered'||globals.globalSnapshotDigest!==basis.globalSnapshotDigest)return null;
  const cycle=await analyzerCycle(db,scope.ownerId);
  if(!cycle||cycle.anchorExact!==basis.anchorAt||cycle.startExact!==basis.periodStart)return null;
  const prior=await reader.readPublicationHead(db,active);
  budget.tick();
  // Also reject the raw marker before relying on future reader integration
  // to include that kind in the authenticated basis.
  if(!prior?.currentLedgerWindowPolicy||!prior.currentPeriodComparisonPolicy||prior.callState!==undefined||
    prior.hasDependencies||Object.hasOwn(prior.expected,'savingsTargetEdit'))return null;
  const horizon=basis.savingsTargetEdit===recognitionContributionHorizonEditVersion||isRecognitionGoalToolSwitchVersion(basis.savingsTargetEdit);
  const origin=horizon&&reader.contributionOrigin?await reader.contributionOrigin(db,prior,budget):undefined;
  return horizon&&!origin?null:{active,prior,origin:origin||undefined};
 }

 function matchesNode(value:RecognitionSavingsTargetEditAdmission,source:RecognitionExtractionSource,basis:JsonObject,node:VerifiedRecognitionNode){
  const record=issued.get(value);
  return !!record&&record.source===source&&isPreparedRecognitionSavingsTargetEdit(record.prepared,source)&&
   source.frame.basisDigest===recognitionDigest(basis)&&same(value.node,node);
 }

 return Object.freeze({
  async admitLocked(db:PoolClient,source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
   try{
    if(!isRecognitionSavingsEditVersion(basis.savingsTargetEdit)||basis.certificate!==noModelCertificate)return null;
    const target=proveRecognitionSavingsEditSource(source,basis,budget);
    if(!target||target.frame.requestId===basis.checkpointHead)return null;
    const current=await currentParent(db,basis,budget);
    if(!current)return null;
    const {prior,active}=current;
    const prepared=prepareRecognitionSavingsTargetEdit(target,source,basis,active,prior,budget,current.origin);
    if(!prepared)return null;
    const selected=target.operation==='switch_tool'?recognitionLeafSignature(target.target):target.operation==='replace_horizon'?recognitionLeafSignature('savings_goal'):leaf;
    const node:VerifiedRecognitionNode={id:'calculator',...selected,visible:true,variant:'registered',proof:'true',
     parameters:prepared.parameters,requestedOutputs:[recognitionResultKey]};
    const value=freezeRecognitionValue({descriptor:prepared.descriptor,target,node} satisfies RecognitionSavingsTargetEditAdmission);
    issued.set(value,{prepared,source,sourceDigest:prior.recordedSourceDigest,basisDigest:source.frame.basisDigest,
     parentBasisDigest:prior.recordedBasisDigest});
    return value;
   }catch(error){if(closed(error))return null;throw error;}
  },
  matchesNode,
  async recheckLocked(db:PoolClient,value:RecognitionSavingsTargetEditAdmission,source:RecognitionExtractionSource,
    basis:JsonObject,budget:RecognitionWorkBudget):Promise<RecognitionCheckpoint|null>{
   try{
    const record=issued.get(value);
    if(!record||source.frame.basisDigest!==record.basisDigest||!matchesNode(value,source,basis,value.node))return null;
    const current=await currentParent(db,basis,budget);
    if(!current||!same(current.active,value.descriptor.parent)||
      current.prior.recordedSourceDigest!==record.sourceDigest||current.prior.recordedBasisDigest!==record.parentBasisDigest||
      current.prior.stored.staged.planDigest!==value.descriptor.parentPlanDigest||!matchesNode(value,source,basis,value.node))return null;
    // The verified parent MAC also covers the exact result and dependency
    // digests. The common reader just recomputed and authenticated them;
    // never run the old calculator again here or issue a replacement witness.
    return Object.freeze({...current.active});
   }catch(error){if(closed(error))return null;throw error;}
  },
 });
}
