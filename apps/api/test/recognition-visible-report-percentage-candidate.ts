/** D26: nonactive preflight only. No application import, Answer, C10
 * publication, replay, independent acceptance, or model authority. */
import {isDeepStrictEqual as same} from 'node:util';
import {calculatorRateBasisPoints} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {NextRecognitionStoreContext} from '../src/analyzer-next-store.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import type {RecognitionPlanPorts} from '../src/analyzer-recognition-execute.ts';
import {recognitionExpenseCalculation} from '../src/analyzer-recognition-exact-expense-calculation.ts';
import {verifiedRecognitionExactExpenseOperand} from '../src/analyzer-recognition-expense-loan-materialization.ts';
import {isIssuedRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionExactLedgerReferenceIssuer,recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';
import {proposeRecognitionScalarAt} from '../src/analyzer-recognition-literal.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import type {RecognitionBinding,RecognitionExecution,SealedRecognitionPlan,VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from '../src/analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
type Ledger=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
type Ref=Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Candidate=Readonly<{nodes:readonly VerifiedRecognitionNode[];edge:RecognitionBinding;
  semantic:ReturnType<typeof decodeRecognitionSemantic>}>;
const issued=new WeakMap<Candidate,{source:RecognitionExtractionSource;reports:readonly Ledger[]}>();
const ids=['t1','t2','t3'] as const, percentage=recognitionExpenseCalculation('percentage');
const total='report.total',rateKey='scenario.percent',baseKey='scenario.base';
const ledgerKey=recognitionExecutionKey({action:'compute',subject:'report',operation:'sum'});
const trim=(t:string,a:number,b:number)=>{while(a<b&&/\s/u.test(t[a]!))a++;while(a<b&&/\s/u.test(t[b-1]!))b--;return {start:a,end:b};};
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const textAt=(text:string,span:Span)=>text.slice(span.start,span.end);

/** Two separate, explicit, closed ledger totals, then one typed section
 * reference. Neither visible position nor a matching number alone is enough. */
export function proveVisibleExpensePercentageCandidate(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Candidate|null{
  if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.checkpointHead!==null||basis.checkpointMac!==null||!recognitionHasUnfilteredLedgerScope(basis))return null;
  try{
    const {text,lexical,syntax}=source.evidence;
    budget.tick(text.length+lexical.length+syntax.length);
    if(text.length>4096||/[\p{Cf}\p{Cs}\x00-\x1f\x7f\u2028\u2029]/u.test(text)||
      lexical.some(l=>l.quoted||l.kind==='entity'||l.entityRef!==undefined)||syntax.length)return null;
    const end=trim(text,0,text.length).end,last=/[.!?]/u.test(text[end-1]??'')?trim(text,0,end-1).end:end;
    const heads=lexical.filter(l=>l.kind==='operation'&&l.key==='percentage'&&l.start>0&&l.end<last&&
      [';', '.'].includes(text[trim(text,0,l.start).end-1]??'')&&text[trim(text,l.end,last).start]===':');
    if(heads.length!==1)return null;
    const head=heads[0]!,prefixEnd=trim(text,0,head.start).end-1;
    const delimiters=[...text.slice(0,prefixEnd).matchAll(/[;.](?=\s)/gu)];
    // Decimal points inside ISO-safe or numeric grammar are not section markers.
    if(delimiters.length!==1)return null;
    const delimiter=delimiters[0]!.index!, segments=[trim(text,0,delimiter),trim(text,delimiter+1,prefixEnd)];
    const reports:Ledger[]=[];
    for(const [i,span] of segments.entries()){
      const report=bindRecognitionLedgerQuery(source,basis,budget,{...span,id:ids[i]!},'explicit_or_bound_relative');
      if(report.status!=='proven'||report.mode!=='standalone'||recognitionExecutionKey(report.node)!==ledgerKey||
        !same(report.node.requestedOutputs,[total])||!['income','expenses'].some(m=>same(report.node.parameters,{'analysis.metric':m}))||
        !Object.hasOwn(report.node.conditions?.rows??{},'value'))return null;
      reports.push(report);
    }
    if(same(reports[0]!.node.parameters,reports[1]!.node.parameters)&&same(reports[0]!.node.conditions,reports[1]!.node.conditions))return null;
    // Candidate only: colon notation permits an explicit section address
    // without globally relaxing the live ledger binder's group prohibition.
    const start=trim(text,head.end,last).start+1,body=text.slice(start,last);
    const separators=[...body.matchAll(/;|,\s+/gu)];
    if(separators.length!==1)return null;
    const separator=separators[0]!, cut=start+separator.index!;
    const fields=[trim(text,start,cut),trim(text,cut+separator[0].length,last)];
    const cell=fields.find(field=>/^(?:сумма|базовая\s+сумма|исходная\s+сумма)(?:\s*[:=]\s*|\s+)из\s+раздела\s/iu.test(textAt(text,field)));
    if(!cell)return null;
    const assignment=/^(?:сумма|базовая\s+сумма|исходная\s+сумма)(?:\s*[:=]\s*|\s+)из\s+раздела\s+(?<index>[12])\s*:\s*(?<output>\S[^:]*?)$/diu.exec(textAt(text,cell));
    if(!assignment?.indices?.groups)return null;
    const [a,b]=assignment.indices.groups.output!,output=trim(text,cell.start+a,cell.start+b);
    const names=lexical.filter(l=>l.kind==='output'&&l.start===output.start&&l.end===output.end);
    if(names.length!==1||names[0]!.key!==total)return null;
    const index=Number(assignment.groups!.index)-1,root=reports[index]!.node;
    if(root.parameters?.['analysis.metric']!=='expenses')return null;
    const rates=fields.find(field=>field!==cell)!;
    const role=lexical.filter(l=>l.kind==='parameter'&&l.key===rateKey&&l.start===rates.start&&l.end<rates.end);
    if(role.length!==1||fold(textAt(text,role[0]!))!=='процент')return null;
    const tail=trim(text,role[0]!.end,rates.end);
    if(tail.start===role[0]!.end&&text[tail.start]!==':')return null;
    const literal=text[tail.start]===':'?trim(text,tail.start+1,tail.end):tail;
    const rate=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:percentage.key,variant:'registered',
      path:[rateKey],mode:'hypothesis'},budget,literal);
    if(rate.status!=='scalar_proposal')return null;
    calculatorRateBasisPoints(rate.normalizedValue);
    const producer=ids[index]!,consumer=ids[2],parameters={[rateKey]:rate.normalizedValue,[baseKey]:{ref:producer,output:total}};
    const {operation,...signature}=percentage.signature;
    const calc={id:consumer,...signature,operation:operation!,parameters};
    const nodes=[...reports.map((report,i)=>({...report.node,id:ids[i]!})),{...calc,variant:'registered',
      visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey]}];
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[...reports.map((r,i)=>({...r.expectedTask,id:ids[i]!})),calc]}));
    const edge={producer,consumer,output:total,path:['inputs',baseKey],proof:{version:'draft-visible-expense-percentage/1',
      sourceDigest:source.frame.sourceDigest,basisDigest:source.frame.basisDigest,sourceSection:index+1,
      sourceOutput:output,reference:cell,rate:literal}};
    const result:Candidate=freezeRecognitionValue({nodes,edge,semantic});
    issued.set(result,{source,reports});return result;
  }catch(error){
    if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&
      ['CALCULATOR_INPUT_INVALID','ANALYZER_SEMANTIC_SCHEMA_INVALID'].includes(error.message))return null;
    throw error;
  }
}

type Context=Pick<NextRecognitionStoreContext,'basis'|'within'|'readRecognitionExtraction'|'readExactLedgerCalendar'>;
/** This can stage under the real guarded request and live signed manifest, but
 * explicitly does not take a C10 commit port or project a public Answer. */
export function visibleExpensePercentagePreflight(candidate:Candidate,source:RecognitionExtractionSource,context:Context){
  const grant=issued.get(candidate);
  const live=()=>grant?.source===source&&isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(context.basis);
  if(!live()||!context.readExactLedgerCalendar)return null;
  const ledger=recognitionLedgerExecutionPorts(context,false,source), issuer=recognitionExactLedgerReferenceIssuer(ledger);
  if(!issuer?.owns(source))return null;
  const native=recognitionCalculatorExecutionPorts();
  let plan:SealedRecognitionPlan|undefined,edge:RecognitionBinding|undefined,materialized:Ref|undefined,claim=false;
  const approved=new WeakSet<Ref>();
  const current=async()=>live()&&await context.within(async()=>true);
  const frameOK=(frame:RecognitionExtractionSource['frame'])=>live()&&frame.requestId===source.frame.requestId&&
    frame.sourceDigest===source.frame.sourceDigest&&frame.basisDigest===source.frame.basisDigest;
  const proof:Parameters<typeof compileRecognitionPlan>[1]={
    current,
    async verifyNode(node,d,frame,budget){
      if(!frameOK(frame)||d.key!==recognitionExecutionKey(node))return false;
      const i=candidate.nodes.findIndex(n=>n.id===node.id);
      if(i<0||!same(candidate.nodes[i],node))return false;
      if(i===2)return d.owner==='percentage'&&d.key===percentage.key&&d.adapter==='calculator';
      const report=grant!.reports[i]!;
      return d.owner==='ledger'&&d.key===ledgerKey&&verifyRecognitionLedgerCandidate(report,report.expectedTask,budget);
    },
    async verifyBinding(chosen,output,to,frame){
      return frameOK(frame)&&same(chosen,candidate.edge)&&output.key===total&&output.type==='quantity_from_metric'&&
        output.reference==='conditional'&&to.key===percentage.key&&to.owner==='percentage';
    },
  };
  const requirePlan=(p:SealedRecognitionPlan)=>live()&&p===plan;
  const selected=(b:RecognitionBinding,d:RecognitionExecution,p:SealedRecognitionPlan)=>
    requirePlan(p)&&!!edge&&same(b,edge)&&d.key===percentage.key&&d.owner==='percentage';
  const check=(r:Ref,work:RecognitionWorkBudget)=>plan&&edge?
    verifiedRecognitionExactExpenseOperand(source,ledger,plan,edge,r,work,'percentage'):null;
  const deny=()=>{throw new TypeError('DRAFT_VISIBLE_EXPENSE_PERCENTAGE_NOT_PROVED');};
  const implementation:RecognitionPlanPorts={
    current,
    async claimExecution(p){
      if(claim||!live()||!same(p.nodes,candidate.nodes)||!same(p.bindings,[candidate.edge])||
        !same(p.visibleRoots,ids)||p.sourceDigest!==source.frame.sourceDigest||p.basisDigest!==source.frame.basisDigest||
        p.requestId!==source.frame.requestId)return false;
      claim=true;
      if(!await current())return false;
      plan=p;edge=p.bindings[0];return true;
    },
    async verifyResultBinding(b,r,d,p,w){
      if(!selected(b,d,p)||check(r,w)===null)return false;
      approved.add(r);return true;
    },
    async materialize(b,r,d,p,w){
      if(!selected(b,d,p)||!approved.has(r)||materialized)return deny();
      const value=check(r,w),receiptDigest=recognitionDigest(r);
      if(value===null||!await issuer.currentLineage(p,r,w)||!selected(b,d,p)||materialized||receiptDigest!==recognitionDigest(r))return deny();
      materialized=r;return {value,basisDigest:p.basisDigest,receiptDigest};
    },
    async validateMaterialized(step,d,links,p,w){
      if(!requirePlan(p))return false;
      const initial=p.plan.steps.find(row=>row.id===step.id);
      if(!initial||recognitionStepDescriptor(p,initial)!==d)return false;
      if(d.owner==='ledger')return links.length===0&&same(step,initial);
      const link=links[0];
      if(!link||links.length!==1||link.receipt!==materialized||!selected(link.binding,d,p))return false;
      const value=check(link.receipt,w);
      return value!==null&&same(step,{...initial,inputs:{...initial.inputs as JsonObject,[baseKey]:value}});
    },
    async invoke(step,d,links,p,w){
      return await implementation.validateMaterialized(step,d,links,p,w)?
        (d.owner==='ledger'?ledger:native).invoke(step,d,links,p,w):deny();
    },
    verifyResult:(r,s,d,p,w)=>requirePlan(p)?(d.owner==='ledger'?ledger:native).verifyResult(r,s,d,p,w):Promise.resolve(false),
    async verifyOutput(f,o,r,d,p,w){
      if(!requirePlan(p))return false;
      if(d.owner==='ledger')return ledger.verifyOutput(f,o,r,d,p,w);
      return !!materialized&&o.key===recognitionResultKey&&!f.referenceEligible&&f.quality==='exact'&&
        same(f.provenance.sourceReceipts,[recognitionDigest(materialized)])&&await native.verifyOutput(f,o,r,d,p,w);
    },
    verifyIndependentOutput:async()=>false,classifyError:async()=> 'global',
  };
  return Object.freeze({proof,implementation,
    async inspect(work:RecognitionWorkBudget){
      const built=await compileRecognitionPlan({...source.frame,basis:context.basis,nodes:candidate.nodes,bindings:[candidate.edge]},proof,work);
      if(!built.envelope)return null;
      const observed=await executeRecognitionPlan(built.envelope,implementation,work);
      const ancestry=materialized&&await issuer.currentLineage(built.envelope,materialized,work);
      if(!await current()||materialized&&!ancestry)return null;
      return {plan:built.envelope.plan,observed,causalFiles:ancestry?.statements??[]};
    },
  });
}
