import {isDeepStrictEqual as same} from 'node:util';
import {calculatorText} from '../../../packages/analyzer/src/calculators.ts';
import type {BasicCalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {sectionFacts} from '../../../packages/analyzer/src/report.ts';
import type {ReportSection} from '../../../packages/analyzer/src/report.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {loanGapInformationBranch,loanGapInformationText,loanGapInformationNotice} from './analyzer-recognition-loan-terms-information.ts';
import {loanTermsGapVersion,matchesRecognitionLoanTermsGapShape,recognitionLoanTermsGapPrompt,
 isIssuedRecognitionLoanTermsGap,isIssuedRecognitionLoanTermsResolution} from './analyzer-recognition-loan-terms-gap.ts';
import type {RecognitionLoanTermsGap,RecognitionLoanTermsResolution} from './analyzer-recognition-loan-terms-gap.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedLoanTwoConfirmationsGap,isIssuedLoanTwoConfirmationsResolution,loanTwoConfirmationsNotice,
 loanTwoConfirmationsPrompt,matchesLoanTwoConfirmationsGap} from './analyzer-recognition-loan-two-confirmations.ts';
import type {RecognitionLoanTwoConfirmationsGap,RecognitionLoanTwoConfirmationsResolution} from './analyzer-recognition-loan-two-confirmations.ts';
import {isRecognitionLoanTermsVersion,loanTwoConfirmationsVersion} from './analyzer-recognition-read-contract.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {Expected,RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {recognitionHasUnfilteredLedgerScope,pgRevision,isRecognitionCheckpoint,recognitionCheckpointVersion} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';

type TermsGap=RecognitionLoanTermsGap|RecognitionLoanTwoConfirmationsGap;
type TermsResolution=RecognitionLoanTermsResolution|RecognitionLoanTwoConfirmationsResolution;
type ReadParent=Readonly<{gap:TermsGap;digest:string;basis:JsonObject;text:string;checkpoint:RecognitionCheckpoint}>;
export type RecognitionLoanTermsC10=Readonly<{source:RecognitionExtractionSource}&(
 {kind:'open';gap:TermsGap}|
 {kind:'information';branch:string;parent:ReadParent;original:RecognitionExtractionSource;gap:RecognitionLoanTermsGap}|
 {kind:'currency';parent:ReadParent;original:RecognitionExtractionSource;gap:RecognitionLoanTermsGap}|
 {kind:'complete';parent:ReadParent;original:RecognitionExtractionSource;result:TermsResolution}
)>;
export type RecognitionLoanTermsParent=ReadParent;
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(x);
// A new adapter/authority marker must never be accepted merely because this
// version predates it. Both opening and continuation use the same closed base.
const termsKeys=new Set(['checkpointMac','checkpointHead','recognitionScopeVersion','erasureRevision',
 'globalRevision','dataRevision','accessRevision','timezone','loanTermsVersion','loanTermsTargetDigest']);
const currencyAnswer:Answer={registryVersion,mode:'clarification',notice:{kind:'clarification',code:'ANALYZER_LOAN_CURRENCY_REQUIRED'},
 text:'Укажите сумму кредита с валютой, например «500 000 ₽». Без валюты не могу рассчитать график.'};
const loan=recognitionNativeCalculator('loan')!;
export function loanTermsResolutionCurrent(result:TermsResolution,source:RecognitionExtractionSource){
 return result.version==='cashneuro-recognition-loan-terms-resolution/1'
  ?isIssuedRecognitionLoanTermsResolution(result,source):isIssuedLoanTwoConfirmationsResolution(result,source);
}
export function loanTermsCurrent(a:RecognitionLoanTermsC10){
 if(a.kind==='complete')return loanTermsResolutionCurrent(a.result,a.source);
 const source=a.kind==='open'?a.source:a.original;
 return a.gap.version===loanTermsGapVersion?isIssuedRecognitionLoanTermsGap(a.gap,source):isIssuedLoanTwoConfirmationsGap(a.gap,source);
}
export const loanTermsParentPin=(e:Expected)=>{
 const pin={version:recognitionCheckpointVersion,head:e.checkpointHead,mac:e.checkpointMac};
 return isRecognitionCheckpoint(pin)?pin:null;
};
export function validLoanTermsExpected(e:Expected,publication:boolean){
 const versionMarked=Object.hasOwn(e,'loanTermsVersion'),targetMarked=Object.hasOwn(e,'loanTermsTargetDigest');
 if(!versionMarked&&!targetMarked)return true;
 return publication && isRecognitionLoanTermsVersion(e.loanTermsVersion) && e.recognitionScopeVersion===1&&pgRevision(e.erasureRevision)&&
  Reflect.ownKeys(e).every(k=>typeof k==='string'&&termsKeys.has(k))&&(targetMarked?hash(e.loanTermsTargetDigest)&&!!loanTermsParentPin(e):
  e.checkpointHead===null&&e.checkpointMac===null);
}
export function explicitLoanTermsNode(result:TermsResolution):VerifiedRecognitionNode|null{
 return result.payment.kind==='explicit'?{...loan.leaf,id:'loan-payment-'+result.payment.value,proof:'true',visible:true,variant:loan.variant,
  requestedOutputs:[recognitionResultKey],parameters:{...result.terms,'loan.payment':result.payment.value}}:null;
}
const permittedPayments=['annuity','differentiated'] as const;
const dimensionKeys=['loan.principal','loan.annualRate','loan.months','loan.payment'] as const;
const resultMinor=/^(?:0|[1-9][0-9]*)$(?![\s\S])/u;
const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const minor=(x:unknown):x is string=>typeof x==='string'&&x.length<=66&&resultMinor.test(x);
function modelTerms(node:VerifiedRecognitionNode){
 const p=node.parameters;
 if(!p||Object.keys(p).length!==dimensionKeys.length||dimensionKeys.some(k=>!Object.hasOwn(p,k)))return null;
 const [principal,rate,months,payment]=dimensionKeys.map(k=>p[k]);
 if(!minor(principal)||principal==='0'||typeof rate!=='string'||typeof months!=='string'||
   !/^[1-9][0-9]{0,2}$/u.test(months)||Number(months)>600||
   !permittedPayments.some(x=>x===payment))return null;
 const principalBig=BigInt(principal),fraction=(principalBig%100n).toString().padStart(2,'0').replace(/0+$/u,'');
 return {principalMinor:principal,principalRubles:String(principalBig/100n)+(fraction?'.'+fraction:''),
  annualRatePercent:rate,months:Number(months),payment:payment as typeof permittedPayments[number]};
}

export function loanTermsAnswerFromStage(staged:NextRecognitionStaged,frame:RecognitionSourceFrame,marker:Pick<Expected,'loanTermsVersion'|'loanTermsTargetDigest'>,
 originalText:string){
 const originalLength=originalText.length;
 const two=marker.loanTermsVersion===loanTwoConfirmationsVersion;
 if(staged.execution===null){
  if(staged.planDigest!==null||staged.outcomes.length!==1)return null;
  const branch=staged.outcomes[0];
  if(!branch||branch.status!=='clarify'||!same(branch.nodes,[]))return null;
  if(branch.id!=='request'){
   if(two||!marker.loanTermsTargetDigest||Object.keys(branch).length!==3)return null;
   const text=loanGapInformationText(originalText,branch.id);
   return text?{kind:'information' as const,branch:branch.id,answer:{registryVersion,mode:'clarification',text,
    notice:{kind:'clarification',code:loanGapInformationNotice}} satisfies Answer}:null;
  }
  const pending=branch.pendingClarification;
  if(marker.loanTermsTargetDigest!==undefined)
   return !two&&!pending&&Object.keys(branch).length===3?{kind:'currency' as const,answer:currencyAnswer}:null;
  if(two){
   if(Object.keys(branch).length!==4||!matchesLoanTwoConfirmationsGap(pending,frame,originalLength))return null;
   return {kind:'open' as const,pending,answer:{registryVersion,mode:'clarification',text:loanTwoConfirmationsPrompt,
    notice:{kind:'clarification',code:loanTwoConfirmationsNotice}} satisfies Answer};
  }
  if(Object.keys(branch).length!==4||!matchesRecognitionLoanTermsGapShape(pending,
    recognitionWorkBudget(performance.now()+1000,()=>performance.now()),originalLength)||!same(pending.frame,frame))return null;
  const {code,text}=recognitionLoanTermsGapPrompt(pending);
  return {kind:'open' as const,pending,answer:{registryVersion,mode:'clarification',text,notice:{kind:'clarification',code}} satisfies Answer};
 }
 if(!marker.loanTermsTargetDigest||!hash(staged.planDigest)||staged.execution.status!=='ok')return null;
 const n=staged.outcomes.length, roots=staged.execution.outputs;
 if((two?n!==2:n!==1&&n!==2)||roots.length!==n)return null;
 const sections:ReportSection[]=[], calculations:BasicCalculatorResult[]=[],nodes:VerifiedRecognitionNode[]=[];
 let core:Omit<NonNullable<ReturnType<typeof modelTerms>>,'payment'>|undefined;
 for(const [i,branch] of staged.outcomes.entries()){
  const node=branch.nodes?.[0],root=roots[i],entry=root?.outputs[0];
  if(branch.status!=='semantic_ready'||Object.keys(branch).length!==3||branch.nodes?.length!==1||!node||root?.outputs.length!==1||
    !entry||entry.key!==recognitionResultKey||node.id!==branch.id||root.id!==node.id)return null;
  const terms=modelTerms(node);
  if(!terms)return null;
  const {payment,...common}=terms;
  if(!same(node,{...loan.leaf,id:'loan-payment-'+payment,visible:true,proof:'true',variant:loan.variant,parameters:node.parameters,
    requestedOutputs:[recognitionResultKey]})||(!two&&n===2&&payment!==permittedPayments[i])||core&&!same(core,common)||nodes.some(prior=>prior.id===node.id))return null;
  core=common;
  const fact=entry.fact;
  if(fact.quality!=='exact'||fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible||
    fact.provenance.owner!=='loan'||fact.provenance.locator!=='native_result'||fact.provenance.stepId!==node.id||
    fact.provenance.variant!==loan.variant||fact.provenance.basisDigest!==frame.basisDigest||
    fact.provenance.planDigest!==staged.planDigest||!same(fact.provenance.sourceReceipts,[]))return null;
  const native=fact.value;
  if(!object(native)||native.kind!=='loan'||!same(native.input,{kind:'loan',principalRubles:terms.principalRubles,
     annualRatePercent:terms.annualRatePercent,months:terms.months,payment})||native.principalMinor!==terms.principalMinor||
     !minor(native.totalPaidMinor)||!minor(native.regularPaymentMinor)||!minor(native.interestMinor)||
     native.months!==terms.months||!Array.isArray(native.rows)||native.rows.length!==terms.months||
     !same(native.unappliedPrepayments,[])||!Array.isArray(native.assumptions))return null;
  const calculation=native as unknown as BasicCalculatorResult;
  const label=payment==='annuity'?'Аннуитетные платежи':'Дифференцированные платежи';
  calculations.push(calculation);nodes.push(node);sections.push({index:i+1,label,calculation});
 }
 const answer:Answer=n===1?{registryVersion,mode:'deterministic',text:calculatorText(calculations[0]!),calculation:calculations[0]}:
  {registryVersion,mode:'deterministic',
   text:(two?'Сравнение двух вариантов при подтверждённых условиях.\n':
    'Тип платежей не задан. Сравнение двух вариантов при одинаковых сумме, ставке и сроке.\n')+
    sections.map((s,i)=>s.label+': '+calculatorText(calculations[i]!)).join('\n'),
   report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative:[]}};
 return {kind:'complete' as const,nodes,answer};
}

export function matchLoanTermsAdmission(a:RecognitionLoanTermsC10,staged:NextRecognitionStaged,basis:JsonObject,expected:Expected){
 if(!loanTermsCurrent(a)||!recognitionHasUnfilteredLedgerScope(basis)||basis.certificate!==recognitionDigest(null)||
    !isRecognitionLoanTermsVersion(expected.loanTermsVersion)||a.source.frame.basisDigest!==recognitionDigest(basis))return null;
 const observed=loanTermsAnswerFromStage(staged,a.source.frame,expected,a.source.evidence.text);
 if(!observed||observed.kind!==a.kind)return null;
 if(a.kind==='open')return observed.kind==='open'&&a.gap.version===expected.loanTermsVersion&&same(a.gap,observed.pending)?observed.answer:null;
 if(a.parent.gap.version!==expected.loanTermsVersion||a.parent.digest!==expected.loanTermsTargetDigest||!same(a.parent.checkpoint,loanTermsParentPin(expected)))return null;
 if(a.kind==='information')return observed.kind==='information'&&observed.branch===a.branch&&a.branch===loanGapInformationBranch(a.gap.missing)?observed.answer:null;
 if(a.kind==='currency')return observed.kind==='currency'?observed.answer:null;
 if(observed.kind!=='complete'||a.result.targetDigest!==a.parent.digest)return null;
 const modes=a.result.payment.kind==='explicit'?[a.result.payment.value]:a.result.payment.values;
 return observed.nodes.length===modes.length&&observed.nodes.every((node,i)=>
  same(node.parameters,{...a.result.terms,'loan.payment':modes[i]}))?observed.answer:null;
}
