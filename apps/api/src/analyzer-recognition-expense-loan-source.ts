import { isDeepStrictEqual as same } from 'node:util';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { isRecognitionLoanPrincipalRefSource, proveRecognitionLoanPrincipalRefSource } from './analyzer-recognition-calculator-binding.ts';
import { recognitionExecutionKey, recognitionLeafSignature, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { recognitionExpenseLoanEdgeVersion } from './analyzer-recognition-expense-loan-materialization.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from './analyzer-recognition-ledger-binding.ts';
import type { compileRecognitionPlan, RecognitionBinding, VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue, RecognitionSemantic } from './analyzer-recognition-wire.ts';

const loan = recognitionLeafSignature('loan'), loanKey = recognitionExecutionKey(loan);
const ledgerKey = recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const total = 'report.total', principal = 'loan.principal', ids = ['t1','t2'] as const;
const hard = {schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
  presentation:'pass',effects:'pass'} as const;
type Span = Readonly<{start:number;end:number}>;
type Cover = Parameters<typeof compareRecognitionCoverage>[0];
type Ledger = Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Loan = NonNullable<ReturnType<typeof proveRecognitionLoanPrincipalRefSource>>;
type PlanProof = Parameters<typeof compileRecognitionPlan>[1];
type Proof = Readonly<{frame:RecognitionSourceFrame;nodes:readonly VerifiedRecognitionNode[];binding:RecognitionBinding;
  semantic:RecognitionSemantic;obligations:Cover['obligations']}>;
const issued = new WeakMap<Proof,{source:RecognitionExtractionSource;read:Ledger;calc:Loan;segment:Span&{id:string}}>();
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

/** Closed, issued original-source proof only. No account data is read, no
 * number is fabricated for the missing principal, and no route is enabled. */
export function bindRecognitionExpenseLoanSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Proof|null{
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
    const calc=proveRecognitionLoanPrincipalRefSource(source,basis,budget,part.right);
    if(!calc||!isRecognitionLoanPrincipalRefSource(calc,source,part.right))return null;
    const ref={ref:ids[0],output:total};
    const parameters={...calc.draft.parameters as JsonObject,[principal]:ref};
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{...read.expectedTask,emit:false},{...calc.draft,parameters}]}));
    const nodes:readonly VerifiedRecognitionNode[]=[{...read.node,visible:false},
      {id:ids[1],...loan,parameters,variant:'registered',visible:true,proof:'true',requestedOutputs:[recognitionResultKey]}];
    const binding:RecognitionBinding={consumer:ids[1],producer:ids[0],output:total,path:['inputs',principal],
      proof:{version:recognitionExpenseLoanEdgeVersion,sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest}};
    const relation:Cover['obligations'][number][]=[];
    const witness=(id:string,span:Span,role:string)=>relation.push({
      id:ids[1]+':'+id,start:span.start,end:span.end,
      atom:{branch:ids[1],owner:'loan',kind:'reference',path:['parameters',principal],normalized:ref,role,unit:'RUB',
        polarity:'positive',scope:'hypothetical'},
    });
    witness('ordered-relation',part.sequence,'present_turn_predecessor');
    witness('principal-role',calc.reference.role,principal);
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
    const result:Proof=freezeRecognitionValue({frame:source.frame,nodes,binding,semantic,obligations});
    issued.set(result,{source,read,calc,segment:part.right});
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
  return {
    async verifyNode(node,descriptor,frame,budget){
      if(!live(frame)||descriptor.key!==recognitionExecutionKey(node))return false;
      if(node.id===ids[0])return descriptor.owner==='ledger'&&same(node,proof.nodes[0])&&
        verifyRecognitionLedgerCandidate(grant.read,grant.read.expectedTask,budget);
      return node.id===ids[1]&&descriptor.owner==='loan'&&descriptor.adapter==='calculator'&&same(node,proof.nodes[1])&&
        isRecognitionLoanPrincipalRefSource(grant.calc,grant.source,grant.segment);
    },
    async verifyBinding(edge,output,consumer,frame){
      return live(frame)&&same(edge,proof.binding)&&output.key===total&&output.type==='quantity_from_metric'&&
        output.reference==='conditional'&&consumer.key===loanKey&&consumer.owner==='loan'&&consumer.adapter==='calculator';
    },
  };
}
