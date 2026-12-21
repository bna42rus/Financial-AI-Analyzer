import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionHypotheticalClarificationScope} from './analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource as Source,RecognitionSourceFrame as Frame} from './analyzer-recognition-extraction-source.ts';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {proposeRecognitionFiniteRubleAmountAt,proposeRecognitionScalarAt,recognitionUnqualifiedLoanMagnitudeAt} from './analyzer-recognition-literal.ts';
import type {RecognitionUnqualifiedLoanRate} from './analyzer-recognition-literal.ts';
import {readRecognitionLoanComparisonSource} from './analyzer-recognition-loan-comparison-source.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {loanTwoConfirmationsVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

// The source proof and its signed clarification envelope have separate identities.
export const loanTwoConfirmationsPreflightVersion='cashneuro-recognition-loan-two-confirmations-preflight/1' as const;
const registered=recognitionNativeCalculator('loan')!;
const principal='loan.principal' as const,rate='loan.annualRate' as const,term='loan.months' as const;
const schemes=['annuity','differentiated'] as const;
type Scheme=typeof schemes[number];
type Span=Readonly<{start:number;end:number}>;
type Scope=NonNullable<ReturnType<typeof recognitionHypotheticalClarificationScope>>;
const nominal=/^(?:(рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?|подсчитай(?:те)?) )?(кредит|заем|займ|потребительский кредит) (?:на )?(.+) под (.+) на (.+)$/du;
const workCap=1024, whitespace=/[ \t\r\n\u00a0\u202f]/u;
const forbidden=/[\p{Cf}?!¿՞؟⁇⁈⁉？！]/u;
const scopeKeys=new Set(['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
 'globalSnapshotDigest','globalScope','globalRevision','timezone','anchorAt','periodStart','registryVersion','registryHash','semanticHash','planHash',
 'promptHash','policyVersion','certificate','asOf','contextVersion','checkpointHead','checkpointMac']);
function scope(basis:JsonObject,mode:'draft'|'signed_open'|'signed_reply'){
 if(Object.getPrototypeOf(basis)!==Object.prototype||basis.certificate!==recognitionDigest(null))return null;
 const fields=mode==='draft'?[]:mode==='signed_open'?['loanTermsVersion']:['loanTermsVersion','clarificationProtocol','clarificationTargetDigest'];
 if(Object.keys(basis).some(k=>!scopeKeys.has(k)&&!fields.includes(k))||
    mode!=='draft'&&basis.loanTermsVersion!==loanTwoConfirmationsVersion)return null;
 if(mode==='signed_reply'){
  if(basis.clarificationProtocol!==loanTwoConfirmationsVersion||
     typeof basis.clarificationTargetDigest!=='string'||typeof basis.checkpointHead!=='string'||
     typeof basis.checkpointMac!=='string')return null;
 }else if(basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 return recognitionHypotheticalClarificationScope(basis);
}
const missing=[{path:[principal],requires:'explicit_RUB_currency'},{path:[rate],requires:'explicit_nominal_annual_cadence'}] as const;
type Choice=Readonly<{mode:Scheme;span:Span}>;
type ModeSelection=Readonly<{kind:'registered_default_enumeration';values:typeof schemes}>|
 Readonly<{kind:'two_named_hypothetical_schemes';choices:readonly [Choice,Choice]}>;
export type LoanTwoConfirmationsPreflight=Readonly<{
 version:typeof loanTwoConfirmationsPreflightVersion;frame:Frame;authority:'source_only_not_signed';
 intent:Span;product:Span;duration:Readonly<{months:string;sourceUnit:'month'|'year';span:Span}>;
 principalMagnitude:NonNullable<ReturnType<typeof recognitionUnqualifiedLoanMagnitudeAt>>;
 rateMagnitude:RecognitionUnqualifiedLoanRate;schemes:ModeSelection;missing:typeof missing;
}>;
const issued=new WeakMap<LoanTwoConfirmationsPreflight,Readonly<{source:Source;scope:Scope}>>();
const invalid=(reason:string)=>({status:'unresolved' as const,reason});
const trimmed=(text:string,start:number,end:number)=>{
 while(start<end&&whitespace.test(text[start]!))start++;
 while(end>start&&whitespace.test(text[end-1]!))end--;
 return {start,end};
};
function contentEnd(source:Source){
 const {text,lexical}=source.evidence,{end}=trimmed(text,0,text.length);
 return text[end-1]==='.'&&!lexical.some(x=>x.kind==='unit'&&x.end===end)?end-1:end;
}
function clean(source:Source,budget:RecognitionWorkBudget){
 const {text,syntax,incomplete,lexical}=source.evidence;
 if(text.length>workCap||syntax.length||incomplete.length||forbidden.test(text))return false;
 budget.tick(text.length+lexical.length);
 return !lexical.some(l=>l.quoted||l.kind==='entity');
}
const modeFor=(source:Source,usage:string[])=>({frame:source.frame,executionKey:registered.key,variant:'registered',
 path:usage,mode:'hypothesis' as const,normalizationScope:'complete_nominal_fixed_product' as const});

/** Bounded spoken fixed-loan grammar with two independent unresolved facts.
 * The lexical amount, rate and written order survive. No casting to RUB or
 * percent/year occurs, and no existing subtype's stored JSON is redefined. */
export function proveLoanTwoConfirmationsPreflight(source:Source,basis:JsonObject,budget:RecognitionWorkBudget,mode:'draft'|'signed_open'='draft'){
 try{
  const authority=scope(basis,mode);
  if(!authority||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||!clean(source,budget))
   return invalid('unavailable_original_scope');
  const {text,lexical}=source.evidence,comparison=readRecognitionLoanComparisonSource(source,budget,true);
  let body:Span=trimmed(text,0,contentEnd(source)), selection:ModeSelection={kind:'registered_default_enumeration',values:schemes};
  let compareIntent:Span|undefined;
  if(comparison.status==='partition'){
   const [a,b]=comparison.rows;
   if(!('sharedPayment' in a)||!('sharedPayment' in b)||!a.sharedPayment||!b.sharedPayment||a.sharedPayment===b.sharedPayment||
      a.extent.start!==b.extent.start||a.extent.end!==b.extent.end||!a.comparisonIntent)return invalid('not_one_shared_fixed_hypothesis');
   body={start:a.extent.start,end:Math.min(a.extent.end,body.end)};
   compareIntent=a.comparisonIntent;
   selection={kind:'two_named_hypothetical_schemes',choices:[{mode:a.sharedPayment,span:a.label},{mode:b.sharedPayment,span:b.label}]};
  }else if(comparison.status!=='absent')return invalid('not_one_shared_fixed_hypothesis');
  const folded=foldRecognitionText(text.slice(body.start,body.end)),shape=nominal.exec(folded.value);
  if(!shape||!shape.indices||compareIntent&&shape[1])return invalid('unproved_whole_hypothetical_loan');
  const original=([start,end]:[number,number]):Span=>({start:body.start+folded.spans[start]!.start,end:body.start+folded.spans[end-1]!.end});
  const match=(i:number)=>original(shape.indices![i]!);
  const product=match(2),intent=compareIntent??(shape[1]?match(1):product);
  const exactRole=(s:Span,kind:string,key:string)=>lexical.filter(l=>l.start===s.start&&l.end===s.end&&l.kind===kind&&l.key===key).length===1;
  if(!exactRole(product,'subject','loan')||(shape[1]&&!exactRole(intent,'action','compute')))return invalid('unproved_whole_hypothetical_loan');
  const p=recognitionUnqualifiedLoanMagnitudeAt(source,match(3),budget);
  let r:RecognitionUnqualifiedLoanRate|undefined;
  const rateResult=proposeRecognitionScalarAt(source,modeFor(source,[rate]),budget,match(4),x=>{r=x;});
  const t=proposeRecognitionScalarAt(source,modeFor(source,[term]),budget,match(5));
  if(!p||!r||rateResult.status==='scalar_proposal'||t.status!=='scalar_proposal'||(t.sourceUnit!=='year'&&t.sourceUnit!=='month')||
     typeof t.normalizedValue!=='string'||typeof t.legacyValue!=='number'||t.legacyValue<1||t.legacyValue>600)
   return invalid('not_exactly_unqualified_currency_and_cadence');
  const proof:LoanTwoConfirmationsPreflight=freezeRecognitionValue({version:loanTwoConfirmationsPreflightVersion,frame:source.frame,
   authority:'source_only_not_signed',intent,product,duration:{months:t.normalizedValue,sourceUnit:t.sourceUnit,span:match(5)},
   principalMagnitude:p,rateMagnitude:r,schemes:selection,missing});
  issued.set(proof,{source,scope:authority});return {status:'two_confirmations_required' as const,proof};
 }catch(error){if(error instanceof RecognitionWorkLimit)return invalid('work_limit');throw error;}
}

/** A pure conditional response check, not an authority check against an
 * actual C10 active head. A caller must not execute this draft. The later
 * subtype would have to own the same authenticated parent and source again. */
export function proposeLoanTwoConfirmationsPreflightReply(proof:LoanTwoConfirmationsPreflight,prior:Source,reply:Source,
 basis:JsonObject,budget:RecognitionWorkBudget,signedDigest?:string){
 try{
  const stored=issued.get(proof),current=scope(basis,signedDigest===undefined?'draft':'signed_reply');
  if(signedDigest!==undefined&&(basis.checkpointHead!==prior.frame.requestId||basis.clarificationTargetDigest!==signedDigest))
   return invalid('unavailable_confirmation_scope');
  if(!stored||stored.source!==prior||!isIssuedRecognitionExtractionSource(prior)||!isIssuedRecognitionExtractionSource(reply)||
     !current||!same(stored.scope.stable,current.stable)||current.asOf<stored.scope.asOf||reply.frame.basisDigest!==recognitionDigest(basis)||
     reply.frame.requestId===prior.frame.requestId||!clean(reply,budget))return invalid('unavailable_confirmation_scope');
  const {text,lexical}=reply.evidence,end=contentEnd(reply);
  const breaks=[...text.slice(0,end).matchAll(/[;\n]/gu)].map(m=>m.index!);
  if(breaks.length!==1)return invalid('confirmation_requires_exactly_two_labeled_fields');
  const pieces=[trimmed(text,0,breaks[0]!),trimmed(text,breaks[0]!+1,end)];
  let principalMinor:string|undefined,annualRate:string|undefined;
  const evidence: {path:string;label:Span;value:Span;unit:Span}[]=[];
  for(const piece of pieces){
   const colon=text.indexOf(':',piece.start),next=colon<0?-1:text.indexOf(':',colon+1);
   if(colon<=piece.start||colon>=piece.end||(next>=0&&next<piece.end))
    return invalid('confirmation_requires_exactly_two_labeled_fields');
   const label=trimmed(text,piece.start,colon),rhs=trimmed(text,colon+1,piece.end);
   const roles=lexical.filter(l=>l.kind==='parameter'&&l.start===label.start&&l.end===label.end);
   if(roles.length!==1)return invalid('confirmation_requires_exact_registered_roles');
   const key=roles[0]!.key;
   if(key===principal&&principalMinor===undefined){
    const p=proposeRecognitionFiniteRubleAmountAt(reply,{executionKey:registered.key,path:[principal]},budget,rhs);
    const original=p&&recognitionCalculatorSlot(registered.key,'registered',[principal],budget)?.decode(p.normalizedValue);
    if(!p||original!==proof.principalMagnitude.value)return invalid('currency_or_prior_magnitude_not_confirmed');
    principalMinor=p.normalizedValue;evidence.push({path:key,label,value:p.spans.value,unit:p.spans.unit});
   }else if(key===rate&&annualRate===undefined){
    const r=proposeRecognitionScalarAt(reply,{...modeFor(reply,[rate]),confirmKnownLoanAnnualRate:true},budget,rhs);
    if(r.status!=='scalar_proposal'||r.sourceUnit!=='percent_per_year'||r.cadence!=='year'||r.normalizedValue!==proof.rateMagnitude.value)
     return invalid('cadence_or_prior_rate_not_confirmed');
    annualRate=r.normalizedValue;evidence.push({path:key,label,value:r.spans.value,unit:r.spans.unit});
   }else return invalid('confirmation_requires_exact_registered_roles');
  }
  if(!principalMinor||!annualRate)return invalid('confirmation_requires_both_facts');
  const order=proof.schemes.kind==='two_named_hypothetical_schemes'?proof.schemes.choices.map(x=>x.mode):proof.schemes.values;
  return freezeRecognitionValue({status:'explicit_reply_consistent_source_only' as const,authority:'source_only_not_signed' as const,
   origin:proof.frame,reply:reply.frame,targetDigest:recognitionDigest(proof),confirmed:{principalMinor,annualRate,months:proof.duration.months},
   proposedSchemeOrder:order,evidence});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return invalid('unproved_confirmation');throw error;}
}
