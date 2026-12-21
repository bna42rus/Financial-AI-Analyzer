import {isDeepStrictEqual as same} from 'node:util';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource as Source,RecognitionSourceFrame as Frame} from './analyzer-recognition-extraction-source.ts';
import {loanTwoConfirmationsPreflightVersion,proveLoanTwoConfirmationsPreflight,
  proposeLoanTwoConfirmationsPreflightReply} from './analyzer-recognition-loan-two-confirmations-preflight.ts';
import type {LoanTwoConfirmationsPreflight} from './analyzer-recognition-loan-two-confirmations-preflight.ts';
import {loanTwoConfirmationsVersion} from './analyzer-recognition-read-contract.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

export const loanTwoConfirmationsResolutionVersion='cashneuro-recognition-loan-two-confirmations-resolution/1' as const;
export const loanTwoConfirmationsNotice='ANALYZER_LOAN_CURRENCY_AND_RATE_CADENCE_REQUIRED';
export const loanTwoConfirmationsPrompt='Подтвердите сумму кредита в рублях и годовой период ставки двумя полями. «Сумма кредита: … ₽; ставка кредита: …% годовых».';
type Payment='annuity'|'differentiated';
export type RecognitionLoanTwoConfirmationsGap=Readonly<{
 version:typeof loanTwoConfirmationsVersion;frame:Frame;proof:LoanTwoConfirmationsPreflight;
}>;
export type RecognitionLoanTwoConfirmationsResolution=Readonly<{
 version:typeof loanTwoConfirmationsResolutionVersion;frame:Frame;parent:Frame;targetDigest:string;
 terms:Readonly<{'loan.principal':string;'loan.annualRate':string;'loan.months':string}>;
 payment:Readonly<{kind:'confirmed_pair';values:readonly [Payment,Payment]}>;
}>;
const gaps=new WeakMap<RecognitionLoanTwoConfirmationsGap,Source>();
const completions=new WeakMap<RecognitionLoanTwoConfirmationsResolution,{source:Source;original:Source}>();
const plain=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>plain(value)&&
 Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.getOwnPropertyDescriptor(value,key)?.enumerable===true&&
  Object.hasOwn(Object.getOwnPropertyDescriptor(value,key)!,'value'));

/** A cheap rejection only. Exact source authority still requires the complete shared grammar. */
export function possibleLoanTwoConfirmations(text:string){
 return text.length<=1024&&/кредит|за[её]м|займ/iu.test(text)&&/\sпод\s/iu.test(text);
}

export function proveLoanTwoConfirmationsGap(source:Source,basis:JsonObject,budget:RecognitionWorkBudget){
 const result=proveLoanTwoConfirmationsPreflight(source,basis,budget,'signed_open');
 if(result.status!=='two_confirmations_required')return null;
 const gap=freezeRecognitionValue({version:loanTwoConfirmationsVersion,frame:source.frame,proof:result.proof});
 gaps.set(gap,source);
 return gap;
}

export function matchesLoanTwoConfirmationsGap(value:unknown,frame:Frame,originalLength:number):value is RecognitionLoanTwoConfirmationsGap{
 if(!fields(value,['version','frame','proof'])||value.version!==loanTwoConfirmationsVersion||!same(value.frame,frame))return false;
 const proof=value.proof;
 if(!fields(proof,['version','frame','authority','intent','product','duration','principalMagnitude','rateMagnitude','schemes','missing'])||
    proof.version!==loanTwoConfirmationsPreflightVersion||proof.authority!=='source_only_not_signed'||!same(proof.frame,frame)||
    !fields(proof.duration,['months','sourceUnit','span'])||typeof proof.duration.months!=='string'||
    !/^[1-9][0-9]{0,2}$/u.test(proof.duration.months)||Number(proof.duration.months)>600||
    !['month','year'].includes(String(proof.duration.sourceUnit)))return false;
 const bounded=(span:unknown)=>fields(span,['start','end'])&&typeof span.start==='number'&&typeof span.end==='number'&&
  Number.isSafeInteger(span.start)&&Number.isSafeInteger(span.end)&&span.start>=0&&span.start<span.end&&span.end<=originalLength;
 const principal=proof.principalMagnitude,rate=proof.rateMagnitude,selection=proof.schemes;
 if(!bounded(proof.intent)||!bounded(proof.product)||!bounded(proof.duration.span)||
    !fields(principal,['value','span','currency'])||principal.currency!=='unspecified'||!bounded(principal.span)||
    typeof principal.value!=='string'||principal.value==='0'||!/^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,2})?$/u.test(principal.value)||
    !fields(rate,['value','unit','cadence','spans'])||rate.unit!=='percent'||rate.cadence!=='unknown'||
    typeof rate.value!=='string'||!/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(rate.value)||
    !fields(rate.spans,['value','unit'])||!bounded(rate.spans.value)||!bounded(rate.spans.unit)||
    !same(proof.missing,[{path:['loan.principal'],requires:'explicit_RUB_currency'},
      {path:['loan.annualRate'],requires:'explicit_nominal_annual_cadence'}]))return false;
 if(fields(selection,['kind','values'])&&selection.kind==='registered_default_enumeration')
  return same(selection.values,['annuity','differentiated']);
 if(!fields(selection,['kind','choices'])||selection.kind!=='two_named_hypothetical_schemes'||
    !Array.isArray(selection.choices)||selection.choices.length!==2)return false;
 const [first,second]=selection.choices;
 return [first,second].every(choice=>fields(choice,['mode','span'])&&
  (choice.mode==='annuity'||choice.mode==='differentiated')&&bounded(choice.span))&&first.mode!==second.mode;
}

export const isIssuedLoanTwoConfirmationsGap=(gap:RecognitionLoanTwoConfirmationsGap,source:Source)=>
 gaps.get(gap)===source&&isIssuedRecognitionExtractionSource(source);
export function isIssuedLoanTwoConfirmationsResolution(result:RecognitionLoanTwoConfirmationsResolution,source:Source){
 const scope=completions.get(result);
 return scope?.source===source&&isIssuedRecognitionExtractionSource(source)&&isIssuedRecognitionExtractionSource(scope.original);
}

export function confirmLoanTwoDimensions(stored:RecognitionLoanTwoConfirmationsGap,original:Source,originalBasis:JsonObject,
 source:Source,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionLoanTwoConfirmationsResolution|null{
 const gap=proveLoanTwoConfirmationsGap(original,originalBasis,budget);
 if(!gap||!same(gap,stored))return null;
 const targetDigest=recognitionDigest(gap);
 const result=proposeLoanTwoConfirmationsPreflightReply(gap.proof,original,source,basis,budget,targetDigest);
 if(result.status!=='explicit_reply_consistent_source_only')return null;
 const [first,second]=result.proposedSchemeOrder;
 if(!first||!second||first===second||result.proposedSchemeOrder.length!==2)return null;
 const resolution=freezeRecognitionValue({version:loanTwoConfirmationsResolutionVersion,frame:source.frame,parent:original.frame,targetDigest,
  terms:{'loan.principal':result.confirmed.principalMinor,'loan.annualRate':result.confirmed.annualRate,'loan.months':result.confirmed.months},
  payment:{kind:'confirmed_pair',values:[first,second]}} as const);
 completions.set(resolution,{source,original});
 return resolution;
}
