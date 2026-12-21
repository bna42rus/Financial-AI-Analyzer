import {isDeepStrictEqual as same} from 'node:util';
import {parseCalculatorInput} from '../../../packages/analyzer/src/calculators.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator,recognitionNativeCalculatorVariant} from './analyzer-recognition-native-calculators.ts';
import {recognitionStepDescriptor} from './analyzer-recognition-plan.ts';
import type {RecognitionExecution,SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {loanTwoConfirmationsResolutionVersion} from './analyzer-recognition-loan-two-confirmations.ts';
import type {RecognitionLoanTwoConfirmationsResolution} from './analyzer-recognition-loan-two-confirmations.ts';

export const loanPaymentPairVersion='cashneuro-recognition-loan-payment-pair/1';
type Payment='annuity'|'differentiated';
export type RecognitionLoanPaymentTerms=Readonly<{
 version:'cashneuro-recognition-loan-terms-resolution/1';
 frame:RecognitionSourceFrame;parent:RecognitionSourceFrame;
 terms:Readonly<{'loan.principal':string;'loan.annualRate':string;'loan.months':string}>;
 payment:Readonly<{kind:'explicit';value:Payment}>|
   Readonly<{kind:'registered_policy';policy:'loan_payment_enumeration/1';values:readonly ['annuity','differentiated']}>;
}>;
export type RecognitionLoanPaymentPair=Readonly<{
 version:typeof loanPaymentPairVersion;frame:RecognitionSourceFrame;
 nodes:readonly [VerifiedRecognitionNode,VerifiedRecognitionNode];
}>;
type PlanFrame=Pick<SealedRecognitionPlan,'basisDigest'|'registryHash'|'requestId'|'sourceDigest'>;
const pairOrder=['annuity','differentiated'] as const;
const leaf=recognitionNativeCalculator('loan')!;
const issued=new WeakMap<RecognitionLoanPaymentPair,()=>boolean>();
const exact=(value:unknown,keys:readonly string[])=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype&&
 Reflect.ownKeys(value).length===keys.length&&keys.every(k=>{
  const d=Object.getOwnPropertyDescriptor(value,k);
  return !!d?.enumerable&&Object.hasOwn(d,'value');
 });
const frameKeys=['requestId','basisDigest','sourceDigest'] as const;
const hex=/^[a-f0-9]{64}$(?![\s\S])/u;
const wireTerms=['loan.principal','loan.annualRate','loan.months'] as const;
const positiveMinor=/^[1-9][0-9]{0,65}$(?![\s\S])/u;

/** C09 wiring for the independently proved ENUMERATE_SUPPORTED policy.
 * C04/C06 owns the input evidence (explicit RUB, annual cadence, duration
 * and absence of payment) and rechecks the unretired original proof. This
 * function cannot mint that authority from JSON, resolve a missing term or
 * calculate either schedule. The shared compiler and native ports do that. */
export function prepareRecognitionLoanPaymentPair<P extends RecognitionLoanPaymentTerms|RecognitionLoanTwoConfirmationsResolution>(proof:P,source:RecognitionExtractionSource,
 basis:JsonObject,isIssuedByC04:(proof:P,source:RecognitionExtractionSource)=>boolean,budget:RecognitionWorkBudget):RecognitionLoanPaymentPair|null{
 try{
  const valid=()=>isIssuedRecognitionExtractionSource(source)&&source.frame.basisDigest===recognitionDigest(basis)&&
   isIssuedByC04(proof,source)===true;
  if(!valid()||
     basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
     !recognitionHasUnfilteredLedgerScope(basis)||!exact(proof.frame,frameKeys)||!same(proof.frame,source.frame)||
     !exact(proof.parent,frameKeys)||!proof.parent.requestId||proof.parent.requestId===source.frame.requestId||
     !hex.test(proof.parent.basisDigest)||!hex.test(proof.parent.sourceDigest)||
     !exact(proof.terms,wireTerms))return null;
  const payment=proof.payment;
  if(proof.version==='cashneuro-recognition-loan-terms-resolution/1'){
   if(payment.kind!=='registered_policy'||!exact(payment,['kind','policy','values'])||
      payment.policy!=='loan_payment_enumeration/1'||!same(payment.values,pairOrder))return null;
  }else if(proof.version!==loanTwoConfirmationsResolutionVersion||payment.kind!=='confirmed_pair'||!exact(payment,['kind','values'])||
     !(same(payment.values,pairOrder)||same(payment.values,[...pairOrder].reverse())))return null;
  const [principal,rate,months]=wireTerms.map(key=>recognitionCalculatorSlot(leaf.key,leaf.variant,[key],budget));
  if(!principal||principal.slot.unit!=='RUB'||!rate||rate.slot.unit!=='percent_per_year'||rate.slot.cadence!=='year'||
     !months||months.slot.unit!=='month'||typeof proof.terms['loan.principal']!=='string'||
     !positiveMinor.test(proof.terms['loan.principal']))return null;
  // The actual registry slot codecs and native parser bound the fixed product;
  // no second numeric evaluator and no interpretation in C09.
  const principalRubles=principal.decode(proof.terms['loan.principal']),annualRatePercent=rate.decode(proof.terms['loan.annualRate']),
   term=months.decode(proof.terms['loan.months']);
  const parsed=parseCalculatorInput({kind:'loan',principalRubles,annualRatePercent,months:term,payment:'annuity'});
  if(parsed.kind!=='loan'||parsed.principalRubles!==principalRubles||parsed.annualRatePercent!==annualRatePercent||
     parsed.months!==term||parsed.payment!=='annuity'||!valid())return null;
  const node=(payment:Payment):VerifiedRecognitionNode=>({id:'loan-payment-'+payment,...leaf.leaf,
   visible:true,proof:'true',variant:leaf.variant,parameters:{...proof.terms,'loan.payment':payment},requestedOutputs:[recognitionResultKey]});
  const result=freezeRecognitionValue({version:loanPaymentPairVersion,frame:source.frame,nodes:[node(payment.values[0]),node(payment.values[1])]} as const);
  issued.set(result,valid);
  return result;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}

function current(p:RecognitionLoanPaymentPair,frame:PlanFrame){
 return issued.get(p)?.()===true&&frame.registryHash===recognitionWire.registryHash&&p.frame.basisDigest===frame.basisDigest&&
  p.frame.sourceDigest===frame.sourceDigest&&p.frame.requestId===frame.requestId;
}

export function verifyRecognitionLoanPaymentPairNode(p:RecognitionLoanPaymentPair,node:VerifiedRecognitionNode,
 descriptor:RecognitionExecution,frame:PlanFrame){
 return current(p,frame)&&recognitionNativeCalculatorVariant(descriptor,node.variant)===leaf&&p.nodes.some(n=>same(n,node));
}

/** Both alternatives are selected together; no dependencies, conditional
 * roots, filter, scope mutation or display-to-money/ref substitution.
 * For guarded current/claim and validation callbacks at the native executor. */
export function isIssuedRecognitionLoanPaymentPairPlan(p:RecognitionLoanPaymentPair,plan:SealedRecognitionPlan){
 try{
  if(!current(p,plan)||plan.bindings.length||plan.blocked.length||plan.pruned.length||
     !same(p.nodes,plan.nodes)||!same(plan.visibleRoots,p.nodes.map(n=>n.id))||plan.plan.steps.length!==2||
     !same(plan.plan.outputs,p.nodes.map(n=>({ref:n.id,output:recognitionResultKey}))))return false;
  return plan.plan.steps.every(step=>recognitionNativeCalculatorVariant(recognitionStepDescriptor(plan,step),leaf.variant)===leaf);
 }catch(error){if(error instanceof TypeError)return false;throw error;}
}
