import {isDeepStrictEqual} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {checkRecognitionBranchIsolation,isRecognitionBranchIsolationReceipt} from './analyzer-recognition-branch-isolation.ts';
import type {RecognitionBranchIsolationReceipt,RecognitionBranchStructure} from './analyzer-recognition-branch-isolation.ts';
import {bindRecognitionCalculatorQuery,isRecognitionSavingsHorizonBranchSourceProof,
  proveRecognitionSavingsHorizonBranchSource,verifyRecognitionCalculatorCandidate} from './analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Segment=Readonly<{id:string;start:number;end:number}>;
type Ready=Extract<ReturnType<typeof bindRecognitionCalculatorQuery>,{status:'proven'}>;
type Gap=Extract<ReturnType<typeof proveRecognitionSavingsHorizonBranchSource>,{status:'savings_horizon_source_proof'}>['proof'];
export type RecognitionIsolatedLocalPair=Readonly<{isolation:RecognitionBranchIsolationReceipt;ready:Ready;blockedId:string}>;
const issuedPairs=new WeakMap<RecognitionIsolatedLocalPair,RecognitionExtractionSource>();

export function isRecognitionIsolatedLocalPair(pair:RecognitionIsolatedLocalPair,source:RecognitionExtractionSource){
  return issuedPairs.get(pair)===source&&isRecognitionBranchIsolationReceipt(pair.isolation,source);
}

/** First actual consumer of the independent partition proof. A v4 separator
 * alone never gives the right to ignore a sibling: both exact source scopes
 * must be separately proved, including the typed gap in the blocked branch. */
export function bindRecognitionIsolatedLocalPair(source:RecognitionExtractionSource,basis:JsonObject,
  segments:readonly Segment[],budget:RecognitionWorkBudget):RecognitionIsolatedLocalPair|null{
  if(!isIssuedRecognitionExtractionSource(source)||segments.length!==2||Object.hasOwn(basis,'clarificationTargetDigest'))return null;
  try{
    const [left,right]=segments;
    if(!left||!right||left.id!=='part-1'||right.id!=='part-2')return null;
    const markers=source.evidence.lexical.filter(x=>{
      budget.tick();return x.kind==='marker'&&x.key==='parallel'&&!x.quoted&&x.start>=left.end&&x.end<=right.start;
    });
    if(markers.length!==1)return null;
    const bound:Array<{segment:Segment;structure:RecognitionBranchStructure;ready?:Ready;gap?:Gap}>=[];
    for(const segment of segments){
      const calc=bindRecognitionCalculatorQuery(source,basis,budget,segment);
      const leaf=calc.status==='proven'&&typeof calc.node.operation==='string'?
        recognitionNativeCalculator(calc.node.operation):undefined;
      const ready=calc.status==='proven'&&leaf&&calc.node.id===segment.id&&calc.node.visible&&
        calc.node.proof==='true'&&!calc.node.internal&&!calc.node.blocked&&
        leaf.key===recognitionExecutionKey(calc.node)&&leaf.variant===calc.node.variant&&
        !calc.node.requestedOutputs?.length?calc:undefined;
      const lack=ready?null:proveRecognitionSavingsHorizonBranchSource(source,basis,budget,segment);
      const gap=lack?.status==='savings_horizon_source_proof'?lack.proof:undefined;
      if(!ready&&!gap)return null;
      const {id,start,end}=segment;
      const obligations=ready?ready.obligations:gap!.obligations;
      const structure:RecognitionBranchStructure={id,start,end,frame:source.frame,effect:'read_only',
        consumed:[{start,end}],scope:obligations.map(o=>({occurrence:o.id,start:o.start,end:o.end,owners:[id]})),
        // A private typed occurrence only; not a financial Plan node.
        nodes:[{id,start,end,visible:true,...(gap?{blocked:'known_missing' as const}:{})}],dependencies:[]};
      bound.push({segment,structure,ready,gap});
    }
    const ready=bound.find(x=>x.ready)?.ready,blocked=bound.find(x=>x.gap)?.segment.id;
    if(!ready||!blocked)return null;
    const checked=checkRecognitionBranchIsolation(source,bound.map(x=>x.structure),
      [{start:left.end,end:right.start,marker:markers[0]!}],(group,issued,allowance)=>{
        const exact=bound.find(x=>x.segment.id===group.id);
        return issued===source&&!!exact&&isDeepStrictEqual(group,exact.structure)&&
          (exact.ready?verifyRecognitionCalculatorCandidate(exact.ready,exact.ready.expectedTask,allowance):
            !!exact.gap&&isRecognitionSavingsHorizonBranchSourceProof(exact.gap,source,exact.segment));
      },budget);
    if(checked.status!=='checked'||!isDeepStrictEqual(checked.receipt.order,[ready.node.id])||
      !isDeepStrictEqual(checked.receipt.blocked,[blocked])||checked.receipt.pruned.length)return null;
    const pair=Object.freeze({isolation:checked.receipt,ready,blockedId:blocked});
    issuedPairs.set(pair,source);
    return pair;
  }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
