import {isDeepStrictEqual as same} from 'node:util';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {exactRecognitionDepositReply} from './analyzer-recognition-deposit-edit.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {matchesCurrentRecognitionNativeParentBasis} from './analyzer-recognition-native-view-parent.ts';
import {isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionDepositExplanationView,type RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {potentialRecognitionResultExplanation,recognitionResultExplanationIntent} from './analyzer-recognition-explanation-intent.ts';
import {recognitionSavedViewVersion,type RecognitionSavedViewReceipt} from './analyzer-recognition-saved-view-receipt.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

type Deposit=Extract<CalculatorResult,{kind:'deposit'}>;
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
export function potentialRecognitionDepositExplanation(text:string){
 const view=potentialRecognitionResultExplanation(text,'deposit');
 return isRecognitionDepositExplanationView(view)?view:null;
}
export function recognitionDepositExplanationIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const view=recognitionResultExplanationIntent(source,basis,budget,'deposit');
 return isRecognitionDepositExplanationView(view)?view:null;
}
const decimal=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(v);
const minor=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,20})$(?![\s\S])/u.test(v);
/** Formatting only. This function grants no permission, does not calculate
 * interest again and may never parse financial values from an answer's text. */
export function renderRecognitionDepositExplanation(calculation:Deposit,view:NonNullable<ReturnType<typeof potentialRecognitionDepositExplanation>>){
 const {input,interestMinor,contributedMinor,endingMinor,rows}=calculation;
 if(calculation.version!=='cashneuro-calculator/1'||calculation.kind!=='deposit'||input?.kind!=='deposit'||
    !decimal(input.principalRubles)||!decimal(input.annualRatePercent)||!Number.isSafeInteger(input.months)||input.months<1||input.months>600||
    typeof input.capitalization!=='boolean'||input.rateChanges!==undefined||input.monthlyAdditionRubles!==undefined&&!decimal(input.monthlyAdditionRubles)||
    !minor(interestMinor)||!minor(contributedMinor)||!minor(endingMinor)||!Array.isArray(rows)||rows.length!==input.months)return null;
 const money=(x:string)=>factDisplay(x,'money'),rubles=(x:string)=>x.replace('.',',')+' ₽';
 const header='Это сохранённый расчёт по введённым условиям, не сведения о реальном вкладе. Начальная сумма: '+
  rubles(input.principalRubles)+', ставка: '+input.annualRatePercent.replace('.',',')+'% годовых, срок: '+input.months+' мес.';
 const base=input.capitalization?'При капитализации начисленные проценты остаются во вкладе и входят в базу следующего месяца.':
  'Без капитализации проценты выплачиваются отдельно, не увеличивают базу следующего месяца, но входят в итоговую сумму.';
 const action=view==='deposit_result_formula'?
  ' Модель считает месяцы равными. Проценты за месяц = остаток на начало месяца × (годовая ставка / 100) / 12. Проценты округляются до копейки каждый месяц.':
  ' Проценты начислялись ежемесячно на остаток в начале месяца с округлением до копейки.';
 const addition=input.monthlyAdditionRubles!==undefined&&!/^0(?:\.0+)?$/u.test(input.monthlyAdditionRubles)?
  ' Ежемесячное пополнение: '+rubles(input.monthlyAdditionRubles)+'. Пополнение учитывается после начисления процентов за этот месяц.':
  view==='deposit_result_formula'?' Пополнение учитывается после начисления, если оно задано. В этом расчёте пополнений нет.':' Пополнений в этом расчёте не было.';
 return header+action+' '+base+addition+' Внесено: '+money(contributedMinor)+', проценты: '+money(interestMinor)+', итог: '+money(endingMinor)+
  '. Налоги, комиссии и ежедневный календарь банка в сценарий не включены.';
}

/** Current scoped *signed* native root only. No raw text, result copied
 * into a calculator input, client-selected parent or new execution graph. */
export function prepareRecognitionDepositExplanation(source:RecognitionExtractionSource,basis:JsonObject,pin:RecognitionCheckpoint,prior:Prior,budget:RecognitionWorkBudget,verifiedOwnedDepositChoice=false){
 // Only the reader's authenticated completed-lineage witness can enable
 // this separate basis shape; standalone receipts keep their old fence.
 const {depositExplanationView,...base}=basis;
 if(!isAuthenticatedRecognitionPublication(prior)||!isRecognitionDepositExplanationView(depositExplanationView)||
    source.frame.requestId===pin.head||base.certificate!==recognitionDigest(null)||
    !matchesCurrentRecognitionNativeParentBasis(prior,pin,{...base,checkpointHead:pin.head,checkpointMac:pin.mac},
     false,false,verifiedOwnedDepositChoice)||
    (verifiedOwnedDepositChoice?Object.keys(prior.stored).length!==3||!Object.hasOwn(prior.stored,'ownedChoice'):
     Object.keys(prior.stored).length!==2)||prior.stored.reply.id!==pin.head)return null;
 const view=recognitionDepositExplanationIntent(source,basis,budget),calculation=prior.stored.reply.answer.calculation;
 if(view!==depositExplanationView||calculation?.kind!=='deposit'||calculation.input.kind!=='deposit')return null;
 try{
  const native=exactRecognitionDepositReply(prior.stored.staged,prior.stored.reply,prior.recordedBasis,
    prior.recordedBasisDigest,calculation.input.capitalization,budget);
  if(!native)return null;
  const text=renderRecognitionDepositExplanation(calculation,view);
  if(!text)return null;
  return {receipt:freezeRecognitionValue({version:recognitionSavedViewVersion,view,frame:source.frame,parent:pin,
    parentPlanDigest:native.planDigest} satisfies RecognitionSavedViewReceipt),
   presentation:freezeRecognitionValue({text,calculation:structuredClone(calculation)})};
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
