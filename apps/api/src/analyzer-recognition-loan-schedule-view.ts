import { calculatorRateBasisPoints, calculatorRublesMinor, calculatorVersion } from '../../../packages/analyzer/src/calculators.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { recognitionCalculatorSlot } from './analyzer-recognition-calculators.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionLoanScheduleViewSource, proveRecognitionLoanScheduleViewSource } from './analyzer-recognition-loan-schedule-view-source.ts';
import { currentRecognitionLoanScheduleParent } from './analyzer-recognition-native-view-parent.ts';
import type { RecognitionCheckpoint } from './analyzer-recognition-read-contract.ts';
import { decodeRecognitionSavedViewReceipt, recognitionSavedViewVersion } from './analyzer-recognition-saved-view-receipt.ts';
import type { RecognitionSavedViewReceipt } from './analyzer-recognition-saved-view-receipt.ts';
import { freezeRecognitionValue } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type NativeLoan=Extract<CalculatorResult,{kind:'loan'}>;
const exact=(v:unknown,keys:readonly string[]):v is JsonObject=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&
 Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const money=(v:unknown)=>typeof v==='string'&&v.length<=16&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(v)?BigInt(v):null;
const roles=['loan.principal','loan.annualRate','loan.months','loan.payment'] as const;
const chartMax=BigInt(Number.MAX_SAFE_INTEGER);
const fields=['month','openingMinor','annualRateBps','interestMinor','principalMinor','paymentMinor','extraMinor','unusedExtraMinor','closingMinor'] as const;

// Presentation never invokes the calculator. Its already authenticated
// output must reconcile with the closed registered input and visible rows.
function checkedSchedule(parameters:JsonObject,c:unknown,key:string,variant:string,budget:RecognitionWorkBudget):NativeLoan|null{
 if(!exact(parameters,roles)||!exact(c,['version','kind','input','principalMinor','regularPaymentMinor','totalPaidMinor',
   'interestMinor','months','interestSavedMinor','monthsSaved','unappliedPrepayments','rows','assumptions'])||
  c.version!==calculatorVersion||c.kind!=='loan'||!exact(c.input,['kind','principalRubles','annualRatePercent','months','payment'])||
  c.interestSavedMinor!=='0'||c.monthsSaved!==0||!Array.isArray(c.unappliedPrepayments)||c.unappliedPrepayments.length||
  !Array.isArray(c.assumptions)||c.assumptions.length!==2||!c.assumptions.every(a=>typeof a==='string'&&a.length>0&&a.length<=1000)||
  !Array.isArray(c.rows)||c.rows.length<1||c.rows.length>600||c.months!==c.rows.length)return null;
 const i=c.input, [principal,rate,months]=roles.slice(0,3).map(role=>recognitionCalculatorSlot(key,variant,[role],budget)?.decode(parameters[role]!));
 const payment=parameters['loan.payment'];
 if(i.kind!=='loan'||typeof principal!=='string'||typeof rate!=='string'||typeof months!=='number'||months<c.rows.length||months>600||
  (payment!=='annuity'&&payment!=='differentiated')||i.principalRubles!==principal||i.annualRatePercent!==rate||i.months!==months||i.payment!==payment||
  c.principalMinor!==calculatorRublesMinor(principal))return null;
 const bps=Number(calculatorRateBasisPoints(rate));
 const opening=money(c.principalMinor);
 if(opening===null||opening<=0n)return null;
 let remaining=opening,total=0n,interest=0n;
 for(const [index,row] of c.rows.entries()){
  budget.tick();
  if(!exact(row,fields)||row.month!==index+1||row.annualRateBps!==bps||row.openingMinor!==String(remaining)||remaining<=0n||
   row.extraMinor!=='0'||row.unusedExtraMinor!=='0'||(bps===0&&row.interestMinor!=='0'))return null;
  const p=money(row.principalMinor),n=money(row.interestMinor),sum=money(row.paymentMinor);
  if(p===null||n===null||sum===null||p<=0n||p>remaining||p+n!==sum||sum>chartMax)return null;
  remaining-=p;total+=sum;interest+=n;
  if(row.closingMinor!==String(remaining)||(!index&&row.paymentMinor!==c.regularPaymentMinor))return null;
 }
 if(remaining!==0n||c.totalPaidMinor!==String(total)||c.interestMinor!==String(interest)||total!==opening+interest)return null;
 return freezeRecognitionValue(structuredClone(c)) as NativeLoan;
}

type Candidate=Extract<ReturnType<typeof proveRecognitionLoanScheduleViewSource>,{status:'candidate'}>['candidate'];
type View=Readonly<{receipt:RecognitionSavedViewReceipt;presentation:Readonly<Pick<Answer,'text'|'calculation'|'presentation'>>}>;
/** Internal projection. The prior must come from the already authorized
 * locked reader at the ACTIVE head. Persist only the descriptor; the view
 * cannot authorize a stored answer, historical lookup, cache or money Ref. */
export function prepareRecognitionLoanScheduleView(
 source:RecognitionExtractionSource,basis:JsonObject,active:RecognitionCheckpoint,
 prior:Parameters<typeof currentRecognitionLoanScheduleParent>[0],budget:RecognitionWorkBudget,issued?:Candidate,
 lineage?:Parameters<typeof currentRecognitionLoanScheduleParent>[3],
):View|null {
 try{
  const verified=issued?{status:'candidate' as const,candidate:issued}:proveRecognitionLoanScheduleViewSource(source,basis,budget);
  if(verified.status!=='candidate'||!isIssuedRecognitionLoanScheduleViewSource(verified.candidate,source,basis))return null;
  const {candidate}=verified,{loanScheduleView:_view,...nativeBasis}=basis;
  const target=currentRecognitionLoanScheduleParent(prior,active,nativeBasis,lineage);
  if(!target)return null;
  const calculation=checkedSchedule(target.parameters,target.calculation,candidate.display.executionKey,candidate.display.variant,budget);
  if(!calculation)return null;
  const receipt=decodeRecognitionSavedViewReceipt({version:recognitionSavedViewVersion,view:'loan_payment_interest_chart',
   frame:source.frame,parent:active,parentPlanDigest:target.planDigest},source.frame);
  if(!receipt)return null;
  return freezeRecognitionValue({receipt,presentation:{text:'График платежей и процентов по сохранённому расчёту кредита. Суммы не пересчитывались.',
   calculation,presentation:candidate.presentation}});
 }catch(e){if(e instanceof RecognitionWorkLimit||e instanceof TypeError)return null;throw e;}
}
