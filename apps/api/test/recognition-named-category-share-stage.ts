/** Test-only named-share staging. This file cannot mint a coordinator
 * result, activate a reader, publish an Answer, or sign a durable marker. */
import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {namedExpenseCategoryShareRate,namedExpenseCategoryShareVersion,readRecognitionNamedCategoryShare} from '../src/analyzer-recognition-top-category-share.ts';
import {freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {HttpError} from '../src/types.ts';

export const namedShareStageVersion='cashneuro-proposal-named-category-share-stage/1' as const;
export const namedShareWriterHeld='NAMED_CATEGORY_SHARE_DRAFT_CANNOT_PUBLISH' as const;
type Context=Parameters<typeof readRecognitionNamedCategoryShare>[0];
type Observation=Extract<Awaited<ReturnType<typeof readRecognitionNamedCategoryShare>>,{status:'verified_preflight_only'}>;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u,minor=/^(?:0|[1-9][0-9]{0,62})$(?![\s\S])/u;
const digest=(v:unknown)=>typeof v==='string'&&hex.test(v);

const record=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&!Array.isArray(o);
const minorString=(o:unknown):o is string=>typeof o==='string'&&minor.test(o);
/** A structural fence only: even a valid shape and equal digest cannot
 * establish an authenticated owner, an active lease, or a signed receipt. */
export function inspectNamedShareStageShape(value:unknown):value is Observation{
 if(!record(value)||value.version!==namedExpenseCategoryShareVersion||value.status!=='verified_preflight_only'||
  !same(Object.keys(value).sort(),['display','evidence','status','version']))return false;
 const {display,evidence}=value;
 if(!record(display)||!record(evidence)||!record(evidence.twoSelections))return false;
 const {numerator,denominator}=evidence.twoSelections;
 if(!record(numerator)||!record(denominator)||!same(Object.keys(evidence).sort(),['denominatorDigest','fileDigest','numeratorDigest','requestDigest','retirementDigest','twoSelections','windowDigest'])||
  !same(Object.keys(evidence.twoSelections).sort(),['denominator','numerator'])||
  ![evidence.denominatorDigest,evidence.fileDigest,evidence.numeratorDigest,evidence.requestDigest,evidence.retirementDigest,evidence.windowDigest].every(digest)||
  numerator.role!=='named_category_net_expense'||denominator.role!=='all_workspace_net_expense'||
  numerator.selectorDigest===denominator.selectorDigest||numerator.snapshotDigest!==denominator.snapshotDigest||
  denominator.terminalsDigest!==evidence.denominatorDigest||typeof numerator.terminalCount!=='number'||typeof denominator.terminalCount!=='number'||
  numerator.terminalCount>denominator.terminalCount||!denominator.terminalCount)return false;
 for(const row of [numerator,denominator])if(!same(Object.keys(row).sort(),['dependencyDigest','role','selectorDigest','snapshotDigest','terminalCount','terminalsDigest'])||
  ![row.selectorDigest,row.snapshotDigest,row.terminalsDigest,row.dependencyDigest].every(digest)||typeof row.terminalCount!=='number'||
  !Number.isSafeInteger(row.terminalCount)||row.terminalCount<0||row.terminalCount>4000)return false;
 if(!same(Object.keys(display).sort(),['category','denominatorMinor','metric','numeratorMinor','period','roundedPercentageBps','share','shareKind','unit'])||
  display.metric!=='expenses'||display.unit!=='RUB'||!minorString(display.numeratorMinor)||!minorString(display.denominatorMinor)||
  !numerator.terminalCount&&display.numeratorMinor!=='0'||!record(display.period)||!same(Object.keys(display.period).sort(),['end','start'])||
  typeof display.period.start!=='string'||typeof display.period.end!=='string'||display.period.start>=display.period.end||
  typeof display.category!=='string'||!display.category||display.category.length>120||display.category.trim()!==display.category||/[\p{Cc}\p{Cf}]/u.test(display.category))return false;
 const rate=namedExpenseCategoryShareRate(BigInt(display.numeratorMinor),BigInt(display.denominatorMinor));
 return !!rate&&rate.shareKind===display.shareKind&&rate.share===display.share&&rate.roundedPercentageBps===display.roundedPercentageBps;
}

type Stage=Readonly<{version:typeof namedShareStageVersion;stageDigest:string;release:'not_published'}>;
const requests=new WeakSet<RecognitionExtractionSource>();
const stages=new WeakMap<Stage,Readonly<{context:Context;source:RecognitionExtractionSource;observed:Observation}>>();
const withheld=(reason:'not_issued'|'source_no_longer_current'|'manifest_changed'|'work_limit')=>Object.freeze({status:'withheld' as const,reason});
const frameCurrent=(context:Context,source:RecognitionExtractionSource)=>isIssuedRecognitionExtractionSource(source)&&
 source.frame.requestId===context.environment.requestId&&source.frame.basisDigest===recognitionDigest(context.basis);
const refusal=(error:unknown)=>error instanceof RecognitionWorkLimit||error instanceof HttpError&&[401,403,404,409].includes(error.status);

export async function preparePrivateNamedShareStage(context:Context,budget:RecognitionWorkBudget):Promise<Stage|null>{
 try{
  const extracted=await context.readRecognitionExtraction(budget);
  if(extracted.status!=='issued'||!frameCurrent(context,extracted.source)||requests.has(extracted.source))return null;
  requests.add(extracted.source);
  const observed=await readRecognitionNamedCategoryShare(context,budget);
  if(observed.status!=='verified_preflight_only'||!inspectNamedShareStageShape(observed)||!frameCurrent(context,extracted.source))return null;
  const stage=freezeRecognitionValue({version:namedShareStageVersion,stageDigest:recognitionDigest({version:namedShareStageVersion,
   frame:extracted.source.frame,observed}),release:'not_published' as const});
  stages.set(stage,{context,source:extracted.source,observed});return stage;
 }catch(error){if(refusal(error))return null;throw error;}
}

/** Independently reopen/reconcile the exact two selections. No historic
 * display or amount is returned from staging, even when both manifests match.
 * A failed current check retires this handle rather than allowing a later
 * certificate or request to revive it. The protected store independently
 * remains the only C10 publication authority. */
export async function revalidatePrivateNamedShareStage(stage:Stage,context:Context,budget:RecognitionWorkBudget){
 const staged=stages.get(stage);
 if(!staged||staged.context!==context)return withheld('not_issued');
 const refuse=(reason:Parameters<typeof withheld>[0])=>{stages.delete(stage);return withheld(reason);};
 try{
  if(!frameCurrent(context,staged.source))return refuse('source_no_longer_current');
  const extracted=await context.readRecognitionExtraction(budget);
  if(extracted.status!=='issued'||extracted.source!==staged.source)return refuse('source_no_longer_current');
  const fresh=await readRecognitionNamedCategoryShare(context,budget);
  if(stages.get(stage)!==staged||!frameCurrent(context,staged.source)||fresh.status!=='verified_preflight_only')return refuse('source_no_longer_current');
  if(!inspectNamedShareStageShape(fresh)||!same(fresh,staged.observed))return refuse('manifest_changed');
  return Object.freeze({status:'current_not_published' as const,blocker:namedShareWriterHeld,stageDigest:stage.stageDigest});
 }catch(error){if(refusal(error))return refuse(error instanceof RecognitionWorkLimit?'work_limit':'source_no_longer_current');throw error;}
}
