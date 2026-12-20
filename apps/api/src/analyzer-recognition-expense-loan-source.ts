import { isDeepStrictEqual as same } from 'node:util';
import { calculatorRateBasisPoints } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { isRecognitionLoanPrincipalRefSource, proveRecognitionLoanPrincipalRefSource } from './analyzer-recognition-calculator-binding.ts';
import { recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { recognitionExpenseCalculation } from './analyzer-recognition-exact-expense-calculation.ts';
import type { RecognitionExpenseCalculationMode } from './analyzer-recognition-exact-expense-calculation.ts';
import { proposeRecognitionScalarAt } from './analyzer-recognition-literal.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from './analyzer-recognition-ledger-binding.ts';
import type { compileRecognitionPlan, RecognitionBinding, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';

const ledgerKey = recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const total = 'report.total', ids = ['t1','t2'] as const;
const hard = {schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
type Span = Readonly<{start:number;end:number}>;
type Cover = Parameters<typeof compareRecognitionCoverage>[0];
type Ledger = Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Calculation = Readonly<{draft:JsonObject;obligations:Cover['obligations'];reference:{role:Span;output:Span;connector?:Span};current:()=>boolean}>;
type PlanProof = Parameters<typeof compileRecognitionPlan>[1];
type Proof = Readonly<{frame:RecognitionSourceFrame;nodes:readonly VerifiedRecognitionNode[];binding:RecognitionBinding;
  semantic:RecognitionSemantic;obligations:Cover['obligations'];mode:RecognitionExpenseCalculationMode}>;
const issued = new WeakMap<Proof,{source:RecognitionExtractionSource;read:Ledger;calc:Calculation}>();
const ws = /\s/u;
const trim = (t:string,a:number,b:number) => {
  while(a<b&&ws.test(t[a]!))a++;
  while(a<b&&ws.test(t[b-1]!))b--;
  return {start:a,end:b};
};
const separator = (t:string,end:number) => [';',','].includes(t[end-1]!);

function split(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const {text,lexical,syntax,numbers,wordNumbers}=source.evidence;
  // No quoted/detached fragments, account or category alternative, or
  // extraction across a delimiter. A closing punctuation mark belongs only
  // to the explicit last display instruction.
  budget.tick(text.length+lexical.length+numbers.length+wordNumbers.length);
  if(syntax.length||lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  let whole=trim(text,0,text.length);
  if(/[.!?]/u.test(text[whole.end-1]??''))whole=trim(text,whole.start,whole.end-1);
  const sequence=lexical.filter(x=>x.kind==='marker'&&x.key==='sequence');
  const hide=lexical.filter(x=>x.kind==='marker'&&x.key==='without_output');
  let seq:typeof sequence[number]|undefined;
  for(const item of sequence)if(!seq||item.end-item.start>seq.end-seq.start)seq=item;
  if(!seq||sequence.some(r=>r.start<seq!.start||r.end>seq!.end)||hide.length!==1||
    hide[0]!.end!==whole.end||hide[0]!.start<=seq.end)return null;
  const visibility=hide[0]!, ordered=trim(text,whole.start,seq.start), loan=trim(text,seq.end,visibility.start);
  if(ordered.end===seq.start||loan.start===seq.end||loan.end===visibility.start||
    !separator(text,ordered.end)||!separator(text,loan.end))return null;
  const left=trim(text,ordered.start,ordered.end-1),right=trim(text,loan.start,loan.end-1);
  if(left.start>=left.end||right.start>=right.end)return null;
  const isCut=(r:Span)=>[left.start,left.end,right.start,right.end,visibility.start,visibility.end]
    .some(cut=>r.start<cut&&r.end>cut);
  if([...lexical,...numbers,...wordNumbers].some(isCut))return null;
  return {left:{...left,id:ids[0]},right:{...right,id:ids[1]},sequence:seq,visibility};
}

/** Explicit named report output is an entire original-source cell, never
 * 'the remainder', 'what is available' or an amount from chat history.
 * A percentage is itself the requested arithmetic, not a budget change. */
function explicitPercentage(source:RecognitionExtractionSource, right:Span, budget:RecognitionWorkBudget):Calculation|null{
  const {text,lexical}=source.evidence, policy=recognitionExpenseCalculation('percentage');
  const fold=(part:Span)=>text.slice(part.start,part.end).toLocaleLowerCase('ru').replaceAll('ё','е');
  const arithmetic=/^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?|подсчитай(?:те)?|рассчитать|посчитать|вычислить|подсчитать)$/u;
  const actions=lexical.filter(l=>l.kind==='action'&&l.key==='compute'&&l.start===right.start&&l.end<right.end&&arithmetic.test(fold(l)));
  if(actions.length!==1)return null;
  const action=actions[0]!, connectors=lexical.filter(l=>l.kind==='marker'&&l.key==='from_result'&&
    l.start>action.end&&l.end<right.end&&fold(l)==='из результата');
  if(connectors.length!==1)return null;
  const connector=connectors[0]!, tail=trim(text,connector.end,right.end);
  if(text[tail.start]!==':')return null;
  const value=trim(text,action.end,connector.start), output=trim(text,tail.start+1,right.end);
  const named=lexical.filter(l=>l.kind==='output'&&l.start===output.start&&l.end===output.end);
  if(value.start<=action.end||value.end>=connector.start||named.length!==1||named[0]!.key!==total)return null;
  const rateRole='scenario.percent';
  const percent=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:policy.key,variant:'registered',
    path:[rateRole],mode:'hypothesis'},budget,value);
  if(percent.status!=='scalar_proposal')return null;
  try{calculatorRateBasisPoints(percent.normalizedValue);}catch(error){
    if(error instanceof TypeError&&error.message==='CALCULATOR_INPUT_INVALID')return null;
    throw error;
  }
  const {action:verb,subject,operation}=policy.signature;
  const draft={id:ids[1],action:verb,subject,operation:operation!,parameters:{[rateRole]:percent.normalizedValue}};
  const obligations:Cover['obligations']=[
    {id:'t2:arithmetic',start:action.start,end:action.end,atom:{branch:ids[1],owner:policy.mode,kind:'intent',path:['action'],
      normalized:verb,role:'arithmetic_calculation',unit:null,polarity:'positive',scope:'hypothetical'}},
    {id:'t2:rate',start:value.start,end:value.end,atom:{branch:ids[1],owner:policy.mode,kind:'parameter',path:['parameters',rateRole],
      normalized:percent.normalizedValue,role:rateRole,unit:'percent',polarity:'positive',scope:'hypothetical'}},
  ];
  return {draft,obligations,reference:{role:connector,output},current:()=>isIssuedRecognitionExtractionSource(source)};
}

/** Closed, issued original-source proof only. No account data is read, no
 * number is fabricated for the destination, and no route is enabled. */
export function bindRecognitionExpenseLoanSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,mode:RecognitionExpenseCalculationMode='loan'):Proof|null{
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    ['clarificationTargetDigest','clarificationProtocol','cashInspectionView','loanScheduleView','plannedObligationView','savingsTargetEdit']
      .some(key=>Object.hasOwn(basis,key)))return null;
  try{
    const part=split(source,budget);
    if(!part)return null;
    // A direct display verb conflicts with hiding this intermediate. The
    // existing dual read/compute token class proves that conflict unambiguously.
    if(source.evidence.lexical.some(x=>x.start===part.left.start&&x.kind==='action'&&x.key==='read'))return null;
    const read=bindRecognitionLedgerQuery(source,basis,budget,part.left,'explicit_or_bound_relative');
    if(read.status!=='proven'||read.mode!=='standalone'||recognitionExecutionKey(read.node)!==ledgerKey||
      !same(read.node.parameters,{'analysis.metric':'expenses'})||!same(read.node.requestedOutputs,[total]))return null;
    const policy=recognitionExpenseCalculation(mode), destination=policy.slot;
    const loan=mode==='loan'?proveRecognitionLoanPrincipalRefSource(source,basis,budget,part.right):null;
    const calc=mode==='percentage'?explicitPercentage(source,part.right,budget):
      loan?{...loan,current:()=>isRecognitionLoanPrincipalRefSource(loan,source,part.right)}:null;
    if(!calc||!calc.current())return null;
    const ref={ref:ids[0],output:total};
    const parameters={...calc.draft.parameters as JsonObject,[destination]:ref};
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...read.expectedTask,emit:false},{...calc.draft,parameters}]}));
    const nodes:readonly VerifiedRecognitionNode[]=[{...read.node,visible:false},
      {id:ids[1],...policy.signature,parameters,variant:'registered',visible:true,proof:'true',requestedOutputs:[recognitionResultKey]}];
    const binding:RecognitionBinding={consumer:ids[1],producer:ids[0],output:total,path:['inputs',destination],
      proof:{version:policy.edgeVersion,sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest}};
    const relation:Cover['obligations'][number][]=[];
    const witness=(id:string,span:Span,role:string)=>relation.push({
      id:ids[1]+':'+id,start:span.start,end:span.end,
      atom:{branch:ids[1],owner:mode,kind:'reference',path:['parameters',destination],normalized:ref,role,unit:'RUB',
        polarity:'positive',scope:'hypothetical'},
    });
    witness('ordered-relation',part.sequence,'present_turn_predecessor');
    witness(mode==='loan'?'principal-role':'destination-role',calc.reference.role,destination);
    witness('named-output',calc.reference.output,'exact_named_expense_total');
    if(calc.reference.connector)witness('assignment-source',calc.reference.connector,'explicit_result_source');
    relation.push({id:ids[0]+':emit',start:part.visibility.start,end:part.visibility.end,
      atom:{branch:ids[0],owner:'ledger',kind:'presentation',path:['emit'],normalized:false,
        role:'intermediate_output_suppressed',unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
    const obligations=[...read.obligations,...calc.obligations,...relation];
    const byId=new Map([[ids[0],semantic.tasks[0]!],[ids[1],semantic.tasks[1]!]] as const);
    const claims:Cover['claims'][number][]=[];
    for(const o of obligations){
      let actual:JsonValue|undefined=byId.get(o.atom.branch as typeof ids[number]);
      for(const field of o.atom.path){
        budget.tick();
        if(!actual||typeof actual!=='object'||Array.isArray(actual)||!Object.hasOwn(actual,field))return null;
        actual=actual[String(field)];
      }
      if(actual===undefined)return null;
      claims.push({occurrence:o.id,atom:{...o.atom,normalized:actual},sourceObligations:[o.id]});
    }
    if(compareRecognitionCoverage({original:source.evidence.text,obligations,claims,origins:[],issues:[],hard,
      grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
    const result:Proof=freezeRecognitionValue({frame:source.frame,nodes,binding,semantic,obligations,mode});
    issued.set(result,{source,read,calc});
    return result;
  }catch(error){
    if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&error.message==='ANALYZER_SEMANTIC_SCHEMA_INVALID')return null;
    throw error;
  }
}

/** A new extraction with matching frame bytes cannot adopt a graph
 * proved using a different authorized catalogue or keep it alive after retirement. */
export function isRecognitionExpenseLoanSourceProof(proof:Proof,source:RecognitionExtractionSource):boolean{
  return issued.get(proof)?.source===source&&isIssuedRecognitionExtractionSource(source);
}

/** Only an issued C04 graph can supply these two proofs. Caller must still
 * bind current to the existing lease/source fence and use the exact C09. */
export function recognitionExpenseLoanSourcePlanProof(proof:Proof):Pick<PlanProof,'verifyNode'|'verifyBinding'>|null{
  const grant=issued.get(proof);
  if(!grant||!isIssuedRecognitionExtractionSource(grant.source))return null;
  const live=(frame:RecognitionSourceFrame)=>isIssuedRecognitionExtractionSource(grant.source)&&
    frame.requestId===proof.frame.requestId&&frame.basisDigest===proof.frame.basisDigest&&frame.sourceDigest===proof.frame.sourceDigest;
  const policy=recognitionExpenseCalculation(proof.mode);
  return {
    async verifyNode(node,descriptor,frame,budget){
      if(!live(frame)||descriptor.key!==recognitionExecutionKey(node))return false;
      if(node.id===ids[0])return descriptor.owner==='ledger'&&same(node,proof.nodes[0])&&
        verifyRecognitionLedgerCandidate(grant.read,grant.read.expectedTask,budget);
      return node.id===ids[1]&&descriptor.owner===policy.mode&&descriptor.adapter==='calculator'&&same(node,proof.nodes[1])&&
        grant.calc.current();
    },
    async verifyBinding(edge,output,consumer,frame){
      return live(frame)&&same(edge,proof.binding)&&output.key===total&&output.type==='quantity_from_metric'&&
        output.reference==='conditional'&&consumer.key===policy.key&&consumer.owner===policy.mode&&consumer.adapter==='calculator';
    },
  };
}
