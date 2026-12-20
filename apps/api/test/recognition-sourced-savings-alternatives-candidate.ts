/** Read-only proposal. The registered savings calculator is literal-only.
 * This module executes only the ledger leaf and never projects an Answer. */
import {isDeepStrictEqual as same} from 'node:util';
import {calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import {recognitionCalculatorSlot} from '../src/analyzer-recognition-calculators.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionExactLedgerReferenceIssuer,recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {proposeRecognitionScalarAt,savingsAlternativesLiteral} from '../src/analyzer-recognition-literal.ts';
import {readNamedBarePercent,splitNamedSource,trimNamedSource} from '../src/analyzer-recognition-named-source.ts';
import type {NamedSourceSpan as Span} from '../src/analyzer-recognition-named-source.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {isRecognitionPeriodMinor,hasUnfilteredRecognitionComparisonOperand} from '../src/analyzer-recognition-period-comparison-policy.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from '../src/analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

export const draftSourcedSavingsVersion='cashneuro-proposal-sourced-savings-alternatives/1' as const;
const noAdmission=Object.freeze(['NATIVE_SAVINGS_ALTERNATIVES_LITERAL_ONLY','PROTECTED_SPEND_PARTITION_UNPROVED','C10_SOURCED_SAVINGS_NOT_ADMITTED'] as const);
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const cap=recognitionNativeCalculator('savings_alternatives')!;
const variant='registered',total='report.total',base='scenario.base',role=savingsAlternativesLiteral.role;
const [producer,consumer]=['expense-base','hypothetical-alternatives'] as const;
const labels=['первый процент','второй процент','третий процент'] as const;
const head=/^(?:затем|потом)\s+(?:сравни|сопоставь|рассчитай)\s+три\s+(?:независимых|отдельных)\s+(?:варианта|сценария)\s+экономии\s*:\s*/iu;
const baseReference=/^(?:база|исходная сумма)\s+из результата\s*:\s*/iu;
const whole=/^область\s*:\s*вся (?:исходная )?сумма (?:только )?условно$/iu;
const terminal=/[.!?]/u;
type Ledger=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Candidate=Readonly<{version:typeof draftSourcedSavingsVersion;semantic:ReturnType<typeof decodeRecognitionSemantic>;
 scope:'whole_historical_total_as_hypothesis';baseline:Readonly<{start:string;end:string}>;
 orderedRates:readonly {index:number;rate:string;span:Span}[];output:Span;assumption:Span}>;
const issued=new WeakMap<Candidate,{source:RecognitionExtractionSource;report:Ledger}>();
const slice=(t:string,s:Span)=>t.slice(s.start,s.end);

/** A complete original with one exact historical aggregate and three
 * independent literal reduction rates. `scenario.base` remains a proposed
 * typed reference, not a copied number or a currently admitted input. */
export function bindDraftSourcedSavings(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Candidate|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  basis.certificate!==recognitionDigest(null)||basis.checkpointHead!==null||basis.checkpointMac!==null||
  !recognitionHasUnfilteredLedgerScope(basis)||!cap.displayOnly||cap.key!==savingsAlternativesLiteral.executionKey||cap.variant!==variant)return null;
 try{
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>1024||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  const bounds=trimNamedSource(text,0,text.length),end=terminal.test(text[bounds.end-1]??'')?bounds.end-1:bounds.end;
  const parts=splitNamedSource(text,{start:bounds.start,end},';',6,budget);
  if(parts?.length!==6)return null;
  const [opening,first,...fields]=parts as [Span,Span,...Span[]];
  const leading=head.exec(slice(text,first));
  if(!leading)return null;
  const start=first.start+leading[0].length,assignment=baseReference.exec(text.slice(start,first.end));
  if(!assignment)return null;
  const output={start:start+assignment[0].length,end:first.end};
  const named=lexical.filter(x=>x.start===output.start&&x.end===output.end&&x.kind==='output');
  if(named.length!==1||named[0]!.key!==total)return null;
  const assumption=fields.filter(f=>whole.test(slice(text,f)));
  if(assumption.length!==1)return null;
  const rates=new Map<number,{index:number;rate:string;span:Span}>(),values=new Set<number>();
  for(const field of fields){
   if(field===assumption[0])continue;
   const raw=slice(text,field),keys=labels.map((label,i)=>({i,match:new RegExp('^'+label+'(?:\\s*:\\s*|\\s+)','iu').exec(raw)})).filter(x=>x.match);
   if(keys.length!==1)return null;
   const {i,match}=keys[0]!;
   const rhs={start:field.start+match![0].length,end:field.end};
   if(rates.has(i)||/^(?:[+−-]|плюс\s|минус\s)/iu.test(slice(text,rhs)))return null;
   // In a closed named percent only, the shared lexical reader may
   // canonicalize trailing decimal zeroes; validate the real indexed slot.
   const slot=recognitionCalculatorSlot(cap.key,variant,[role,i],budget);
   if(slot?.slot.type!=='percentage'||slot.slot.role!==role||slot.slot.unit!=='percent'||slot.slot.cadence!=='specified_by_slot')return null;
   const decimal=readNamedBarePercent(source,rhs,budget);
   const literal=decimal?null:proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant,path:[role,i],mode:'hypothesis'},budget,rhs);
   const value=decimal?.value??(literal?.status==='scalar_proposal'&&literal.sourceUnit==='percent'&&literal.slotUnit==='percent'&&
    literal.cadence==='specified_by_slot'&&typeof literal.normalizedValue==='string'?literal.normalizedValue:null);
   if(value===null||slot.decode(value)!==value)return null;
   const bp=calculatorRateBasisPoints(value);
   if(bp<0n||bp>10_000n||values.has(Number(bp)))return null;
   values.add(Number(bp));rates.set(i,{index:i,rate:value,span:rhs});
  }
  if(rates.size!==3)return null;
  const orderedRates=[rates.get(0)!,rates.get(1)!,rates.get(2)!];
  const slot=recognitionCalculatorSlot(cap.key,variant,[base],budget);
  if(slot?.slot.type!=='money'||slot.slot.unit!=='RUB'||slot.slot.cadence!=='specified_by_slot')return null;
  const report=bindRecognitionLedgerQuery(source,basis,budget,{...opening,id:producer},'explicit_or_bound_relative');
  if(report.status!=='proven'||report.mode!=='standalone'||!verifyRecognitionLedgerCandidate(report,report.expectedTask,budget)||
   recognitionExecutionKey(report.node)!==ledgerKey||!same(report.node.requestedOutputs,[total]))return null;
  const rows=report.node.conditions?.rows,operand={metric:'expenses',period:rows?.value};
  if(!hasUnfilteredRecognitionComparisonOperand(operand,report.node))return null;
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...report.expectedTask,emit:false},
   {id:consumer,...cap.leaf,parameters:{[base]:{ref:producer,output:total},[role]:orderedRates.map(x=>x.rate)}}]}));
  const candidate:Candidate=freezeRecognitionValue({version:draftSourcedSavingsVersion,semantic,scope:'whole_historical_total_as_hypothesis',
   baseline:operand.period,orderedRates,output,assumption:assumption[0]!});
  issued.set(candidate,{source,report});return candidate;
 }catch(error){
  if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&
   ['ANALYZER_SEMANTIC_SCHEMA_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','CALCULATOR_INPUT_INVALID'].includes(error.message))return null;
  throw error;
 }
}

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** Stage only the already supported (visible in this private evidence) ledger
 * leaf, under the authenticated request. No savings step or binding is compiled. */
export async function inspectDraftSourcedSavings(candidate:Candidate,source:RecognitionExtractionSource,context:Context,budget:RecognitionWorkBudget){
 const grant=issued.get(candidate);
 const live=()=>grant?.source===source&&isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(context.basis);
 if(!live()||!context.readExactLedgerCalendar)return null;
 const report=grant!.report;
 const ledger=recognitionLedgerExecutionPorts(context,false,source),issuer=recognitionExactLedgerReferenceIssuer(ledger);
 if(!issuer?.owns(source))return null;
 const current=async()=>live()&&await context.within(async()=>true)&&live();
 const denied=async()=>false;
 const {envelope}=await compileRecognitionPlan({...source.frame,basis:context.basis,nodes:[report.node],bindings:[]},{current,
  verifyBinding:denied,async verifyNode(node,d,frame,work){
   return live()&&frame.requestId===source.frame.requestId&&frame.basisDigest===source.frame.basisDigest&&
    frame.sourceDigest===source.frame.sourceDigest&&d.owner==='ledger'&&d.key===ledgerKey&&same(node,report.node)&&
    verifyRecognitionLedgerCandidate(report,report.expectedTask,work);
  }},budget);
 if(!envelope)return null;
 const step=envelope.plan.steps[0]!,ledgerDescriptor=recognitionStepDescriptor(envelope,step);
 const observed=await executeRecognitionPlan(envelope,{...ledger,current,claimExecution:current,verifyResultBinding:denied,
  async materialize(){throw new TypeError('DRAFT_SOURCED_SAVINGS_MATERIALIZATION_NOT_ADMITTED');},
  async validateMaterialized(actual,descriptor,sources,plan){
   return plan===envelope&&descriptor===ledgerDescriptor&&!sources.length&&same(step,actual);
  },classifyError:async()=> 'global'},budget);
 const answer=observed.outputs[0]?.outputs[0];
 const fact=answer?.key===total?answer.fact:undefined;
 return Object.freeze({metrics:observed.metrics,async verifySource(work:RecognitionWorkBudget){
  if(!await current())return null;
  if(!fact||fact.quality!=='exact'||!fact.referenceEligible||!isRecognitionPeriodMinor(fact.value)||fact.value.startsWith('-'))
   return {status:'source_not_eligible' as const,quality:fact?.quality??'unavailable',blockers:noAdmission};
  const lineage=issuer.matches(envelope,fact)?await issuer.currentLineage(envelope,fact,work):null;
  if(!lineage||!lineage.statements.length||!await current())return null;
  return {status:'source_confirmed_calculation_held' as const,blockers:noAdmission,
   evidence:{period:candidate.baseline,totalDigest:recognitionDigest(fact.value),sourceFileCount:lineage.statements.length}};
 }});
}
