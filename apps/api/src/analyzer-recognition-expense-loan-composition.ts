import { isDeepStrictEqual as same } from 'node:util';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorExecutionPorts } from './analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { prepareRecognitionExpenseLoanMaterialization } from './analyzer-recognition-expense-loan-materialization.ts';
import { isRecognitionExpenseLoanSourceProof, recognitionExpenseLoanSourcePlanProof } from './analyzer-recognition-expense-loan-source.ts';
import type { bindRecognitionExpenseLoanSource } from './analyzer-recognition-expense-loan-source.ts';
import { recognitionExpenseLoanDependencyDigest,
  requireRecognitionExpenseLoanHiddenWindow } from './analyzer-recognition-expense-loan-window.ts';
import type { RecognitionExpenseLoanWindowReceipt } from './analyzer-recognition-expense-loan-window.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionExpenseCalculation } from './analyzer-recognition-exact-expense-calculation.ts';
import { recognitionExactLedgerReferenceIssuer } from './analyzer-recognition-ledger-execution.ts';
import type { recognitionLedgerExecutionPorts } from './analyzer-recognition-ledger-execution.ts';
import type { RecognitionLedgerWindows } from './analyzer-recognition-ledger-window.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { RecognitionExecution, SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { isIssuedRecognitionStaged } from './analyzer-recognition-turn.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import type { NextRecognitionStaged } from './analyzer-next-store.ts';

type Bound = NonNullable<ReturnType<typeof bindRecognitionExpenseLoanSource>>;
type Fact = Parameters<RecognitionPlanPorts['verifyOutput']>[0];
type Ref = Parameters<RecognitionPlanPorts['verifyResultBinding']>[1];
type Lifecycle = Pick<RecognitionPlanPorts,'current'|'claimExecution'>;
type Publication = Readonly<{
  receipt:RecognitionExpenseLoanWindowReceipt;
  transactions:readonly string[];
  statementFiles:readonly string[];
}>;

/** Dormant plan/execution slice only. The existing coordinator owns the
 * source partition, lease, budget and final C10 call. Never bootstrap these
 * ports from a public HTTP option or from stored/replayed stage JSON. */
export function prepareRecognitionExpenseLoanComposition(
  source:RecognitionExtractionSource, bound:Bound, ledger:ReturnType<typeof recognitionLedgerExecutionPorts>, lifecycle:Lifecycle,
){
  const c04=recognitionExpenseLoanSourcePlanProof(bound);
  const live=()=>isRecognitionExpenseLoanSourceProof(bound,source)&&same(source.frame,bound.frame);
  if(!c04||!live()||!recognitionExactLedgerReferenceIssuer(ledger)?.owns(source))return null;
  let plan:SealedRecognitionPlan|undefined;
  let c09:ReturnType<typeof prepareRecognitionExpenseLoanMaterialization>;
  let nativeFact:Fact|undefined, fromLedger:Ref|undefined;
  let claimStarted=false, nativeInvoked=false;
  const native=recognitionCalculatorExecutionPorts();
  const refused=()=>{throw new TypeError('ANALYZER_EXPENSE_LOAN_COMPOSITION_UNPROVED');};
  const matches=(p:SealedRecognitionPlan)=>live()&&p===plan;
  const current:RecognitionPlanPorts['current']=async p=>live()&&(!plan||matches(p))&&await lifecycle.current(p);
  function side(stepId:unknown,d:RecognitionExecution,p:SealedRecognitionPlan){
    if(!matches(p))return null;
    const step=p.plan.steps.find(row=>row.id===stepId);
    if(!step||recognitionStepDescriptor(p,step)!==d)return null;
    return stepId===bound.binding.producer?ledger:stepId===bound.binding.consumer?native:null;
  }
  async function accepts(step:JsonObject,d:RecognitionExecution,links:Parameters<RecognitionPlanPorts['invoke']>[2],
    p:SealedRecognitionPlan,budget:RecognitionWorkBudget){
    const adapter=side(step.id,d,p);
    if(adapter===ledger)return links.length===0&&same(step,p.plan.steps[0]);
    return adapter===native&&!!c09&&c09.validateMaterialized(step,d,links,p,budget);
  }
  const execution:RecognitionPlanPorts={
    current,
    async claimExecution(p){
      if(claimStarted||!live()||!same(bound.nodes,p.nodes)||!same([bound.binding],p.bindings)||
        p.sourceDigest!==source.frame.sourceDigest||p.basisDigest!==source.frame.basisDigest||p.requestId!==source.frame.requestId)return false;
      claimStarted=true;
      const prepared=prepareRecognitionExpenseLoanMaterialization(source,p,ledger,bound.mode);
      if(!prepared||!await lifecycle.claimExecution(p)||!live())return false;
      c09=prepared;plan=p;return true;
    },
    async verifyResultBinding(edge,r,d,p,budget){
      return matches(p)&&!!c09&&c09.verifyResultBinding(edge,r,d,p,budget);
    },
    async materialize(edge,r,d,p,budget){
      if(!matches(p)||!c09)return refused();
      return c09.materialize(edge,r,d,p,budget);
    },
    validateMaterialized:accepts,
    async invoke(step,d,links,p,budget){
      if(!await accepts(step,d,links,p,budget))return refused();
      if(side(step.id,d,p)===ledger)return ledger.invoke(step,d,links,p,budget);
      if(!matches(p)||nativeInvoked||links.length!==1)return refused();
      nativeInvoked=true;fromLedger=links[0]!.receipt;
      return native.invoke(step,d,links,p,budget);
    },
    async verifyResult(r,step,d,p,budget){
      const adapter=side(step.id,d,p);
      return !!adapter&&adapter.verifyResult(r,step,d,p,budget);
    },
    async verifyOutput(fact,output,r,d,p,budget){
      const adapter=side(r.stepId,d,p);
      if(!adapter||!await adapter.verifyOutput(fact,output,r,d,p,budget))return false;
      if(adapter===ledger)return true;
      if(nativeFact||!fromLedger||output.key!==recognitionResultKey||r.status!=='ok'||fact.quality!=='exact'||
        fact.referenceEligible||!same(fact.provenance.sourceReceipts,[recognitionDigest(fromLedger)]))return false;
      nativeFact=fact;return true;
    },
    verifyIndependentOutput:async()=>false,
    classifyError:async()=> 'global',
  };

  return Object.freeze({ planProof:c04, execution:Object.freeze(execution),
    async readPublicationEvidence(staged:NextRecognitionStaged, windows:RecognitionLedgerWindows|undefined,
      budget:RecognitionWorkBudget):Promise<Publication|null>{
      const sealed=plan, prepared=c09, ref=fromLedger, fact=nativeFact;
      if(!sealed||!prepared||!ref||!fact||!live()||staged.planDigest!==sealed.planDigest||
        !isIssuedRecognitionStaged(staged,source.frame)||!await current(sealed))return null;
      const visible=staged.execution?.outputs[0]?.outputs[0];
      if(!same(visible?.fact,{...fact,producer:bound.binding.consumer,output:recognitionResultKey,basisDigest:sealed.basisDigest}))return null;
      const ancestor=await prepared.readAncestry(ref,budget);
      if(!ancestor||!live()||!isIssuedRecognitionStaged(staged,source.frame)||!await current(sealed)||
        !same(fact.provenance.sourceReceipts,[ancestor.sourceReceiptDigest]))return null;
      const transactions=Object.freeze([...new Set(ancestor.transactions)].sort());
      const statementFiles=Object.freeze([...new Set(ancestor.statements)].sort());
      const receipt:RecognitionExpenseLoanWindowReceipt=Object.freeze({...source.frame,version:recognitionExpenseCalculation(bound.mode).windowVersion,
        planDigest:sealed.planDigest,sourceReceiptDigest:ancestor.sourceReceiptDigest,manifestDigest:ancestor.manifestDigest,contributorDigest:ancestor.contributorDigest,
        dependencyDigest:recognitionExpenseLoanDependencyDigest(transactions,statementFiles)});
      const range=requireRecognitionExpenseLoanHiddenWindow(staged,source.frame,receipt,windows,transactions,statementFiles);
      return same(range,ancestor.ledgerWindow)?Object.freeze({receipt,transactions,statementFiles}):null;
    },
  });
}
