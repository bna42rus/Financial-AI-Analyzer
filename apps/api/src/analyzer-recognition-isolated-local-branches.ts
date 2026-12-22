import {isDeepStrictEqual} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {checkRecognitionBranchIsolation,isRecognitionBranchIsolationReceipt} from './analyzer-recognition-branch-isolation.ts';
import type {RecognitionBranchIsolationReceipt,RecognitionBranchStructure} from './analyzer-recognition-branch-isolation.ts';
import {bindRecognitionCalculatorQuery,isRecognitionLoanRateCadenceBranchSourceProof,isRecognitionSavingsHorizonBranchSourceProof,
  proveRecognitionLoanRateCadenceBranchSource,proveRecognitionSavingsHorizonBranchSource,verifyRecognitionCalculatorCandidate}
  from './analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Segment=Readonly<{id:string;start:number;end:number}>;
type Ready=Extract<ReturnType<typeof bindRecognitionCalculatorQuery>,{status:'proven'}>;
type Gap=Readonly<
  {kind:'savings_horizon';proof:Extract<ReturnType<typeof proveRecognitionSavingsHorizonBranchSource>,{status:'savings_horizon_source_proof'}>['proof']}|
  {kind:'loan_rate_cadence';proof:NonNullable<ReturnType<typeof proveRecognitionLoanRateCadenceBranchSource>>}>;
export const recognitionLocalDisplayGroupLimit=5; // Preserve the existing Report/1 partition bound.
type Group=Readonly<{id:string;ready:Ready}|{id:string;blocked:Gap['kind']}>;
export type RecognitionIsolatedLocalBranches=Readonly<{isolation:RecognitionBranchIsolationReceipt;
  groups:readonly Group[];ready:readonly Ready[]}>;
const issuedBranches=new WeakMap<RecognitionIsolatedLocalBranches,RecognitionExtractionSource>();

const readyExtents=new WeakMap<Ready,Readonly<{source:RecognitionExtractionSource;segment:Segment}>>();

/** The reusable hint itself attests the exact physical extent, not just
 * the in-memory source. Otherwise an issued proof for a shorter clause
 * could silently cover important unparsed text when used as a hint. */
export function bindRecognitionLocalCalculatorExtent(source:RecognitionExtractionSource,basis:JsonObject,
  segment:Segment,budget:RecognitionWorkBudget):Ready|null{
  const result=bindRecognitionCalculatorQuery(source,basis,budget,segment);
  if(result.status!=='proven')return null;
  readyExtents.set(result,Object.freeze({source,segment:Object.freeze({...segment})}));
  return result;
}

export function isRecognitionIsolatedLocalBranches(mixed:RecognitionIsolatedLocalBranches,source:RecognitionExtractionSource){
  return issuedBranches.get(mixed)===source&&isRecognitionBranchIsolationReceipt(mixed.isolation,source);
}

function bindMissingRole(source:RecognitionExtractionSource,basis:JsonObject,segment:Segment,budget:RecognitionWorkBudget):Gap|null{
  const savings=proveRecognitionSavingsHorizonBranchSource(source,basis,budget,segment);
  if(savings.status==='savings_horizon_source_proof')return {kind:'savings_horizon',proof:savings.proof};
  const loan=proveRecognitionLoanRateCadenceBranchSource(source,basis,budget,segment);
  return loan?{kind:'loan_rate_cadence',proof:loan}:null;
}

function matchesMissingRole(gap:Gap,source:RecognitionExtractionSource,segment:Segment){
  return gap.kind==='savings_horizon'?isRecognitionSavingsHorizonBranchSourceProof(gap.proof,source,segment):
    isRecognitionLoanRateCadenceBranchSourceProof(gap.proof,source,segment);
}

/** A detected separator cannot grant permission to ignore a sibling. Each
 * extent needs its own closed native calculation or typed source gap. The
 * latter is display-only, not an active C06 target or a substitute Plan node.
 * The HTTP caller may reuse already-bound calculator proofs for this source. */
export function bindRecognitionIsolatedLocalBranches(source:RecognitionExtractionSource,basis:JsonObject,
  segments:readonly Segment[],budget:RecognitionWorkBudget,readyHints?:ReadonlyMap<string,Ready>):RecognitionIsolatedLocalBranches|null{
  if(!isIssuedRecognitionExtractionSource(source)||segments.length<2||segments.length>recognitionLocalDisplayGroupLimit||
    Object.hasOwn(basis,'clarificationTargetDigest')||Object.hasOwn(basis,'clarificationProtocol'))return null;
  try{
    type Marker=RecognitionExtractionSource['evidence']['lexical'][number];
    const markers:Marker[]=[];
    for(const x of source.evidence.lexical){
      budget.tick();if(x.kind==='marker'&&x.key==='parallel'&&!x.quoted)markers.push(x);
    }
    const separators=[],bound:Array<{segment:Segment;structure:RecognitionBranchStructure;ready?:Ready;gap?:Gap}>=[];
    const ready:Ready[]=[],blocked:string[]=[],groups:Group[]=[];
    for(const [i,segment] of segments.entries()){
      budget.tick();
      const {id,start,end}=segment;
      if(id!=='part-'+(i+1))return null;
      const next=segments[i+1];
      if(next){
        const owned=markers.filter(x=>{budget.tick();return x.start>=end&&x.end<=next.start;});
        if(owned.length!==1)return null;
        separators.push({start:end,end:next.start,marker:owned[0]!});
      }
      const calc=readyHints?readyHints.get(id):bindRecognitionLocalCalculatorExtent(source,basis,segment,budget);
      const extent=calc&&readyExtents.get(calc);
      if(calc&&(!extent||extent.source!==source||!isDeepStrictEqual(extent.segment,segment)))return null;
      const leaf=calc&&typeof calc.node.operation==='string'?
        recognitionNativeCalculator(calc.node.operation):undefined;
      const result=calc&&leaf&&calc.node.id===id&&calc.node.visible&&
        calc.node.proof==='true'&&!calc.node.internal&&!calc.node.blocked&&
        leaf.key===recognitionExecutionKey(calc.node)&&leaf.variant===calc.node.variant&&
        !calc.node.requestedOutputs?.length?calc:undefined;
      const gap=result?null:bindMissingRole(source,basis,segment,budget);
      if(!result&&!gap)return null;
      const obligations=result?result.obligations:gap!.proof.obligations;
      const structure:RecognitionBranchStructure={id,start,end,frame:source.frame,effect:'read_only',
        consumed:[{start,end}],scope:obligations.map(o=>({occurrence:o.id,start:o.start,end:o.end,owners:[id]})),
        // A private typed occurrence only; not a financial Plan node.
        nodes:[{id,start,end,visible:true,...(gap?{blocked:'known_missing' as const}:{})}],dependencies:[]};
      bound.push({segment,structure,ready:result,gap:gap??undefined});
      if(result){ready.push(result);groups.push(Object.freeze({id,ready:result}));}
      else{blocked.push(id);groups.push(Object.freeze({id,blocked:gap!.kind}));}
    }
    if(!ready.length||!blocked.length)return null;
    const checked=checkRecognitionBranchIsolation(source,bound.map(x=>x.structure),
      separators,(group,issued,allowance)=>{
        const exact=bound.find(x=>x.segment.id===group.id);
        return issued===source&&!!exact&&isDeepStrictEqual(group,exact.structure)&&
          (exact.ready?verifyRecognitionCalculatorCandidate(exact.ready,exact.ready.expectedTask,allowance):
            !!exact.gap&&matchesMissingRole(exact.gap,source,exact.segment));
      },budget);
    if(checked.status!=='checked'||!isDeepStrictEqual(checked.receipt.order,ready.map(r=>r.node.id))||
      !isDeepStrictEqual(checked.receipt.blocked,blocked)||checked.receipt.pruned.length)return null;
    const mixed=Object.freeze({isolation:checked.receipt,ready:Object.freeze(ready),groups:Object.freeze(groups)});
    issuedBranches.set(mixed,source);
    return mixed;
  }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
