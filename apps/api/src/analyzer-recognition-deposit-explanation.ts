import {isDeepStrictEqual as same} from 'node:util';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {exactRecognitionDepositReply} from './analyzer-recognition-deposit-edit.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {matchesCurrentRecognitionNativeParentBasis} from './analyzer-recognition-native-view-parent.ts';
import {isAuthenticatedRecognitionPublication} from './analyzer-recognition-publication-reader.ts';
import type {recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionDepositExplanationView,recognitionHasUnfilteredLedgerScope,type RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import {recognitionSavedViewVersion,type RecognitionSavedViewReceipt} from './analyzer-recognition-saved-view-receipt.ts';
import {freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject} from './analyzer-recognition-wire.ts';

type Deposit=Extract<CalculatorResult,{kind:'deposit'}>;
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
const h='[ \\t\\u00a0\\u202f]';
const result='(?:(?:этот|данный|последний|сохран[её]нный)'+h+'+)?(?:расч[её]т|результат)(?:'+h+'+вклада)?';
const method='(?:формулу(?:'+h+'+расч[её]та)?|метод'+h+'+расч[её]та)';
const noChange='(?:без'+h+'+пересч[её]та|не'+h+'+пересчитывай(?:те)?'+h+'+и'+h+'+не'+h+'+меняй(?:те)?'+h+'+данные)';
const grammar=new RegExp('^'+h+'*(?<action>объясни(?:те)?|поясни(?:те)?)'+h+'+(?:(?<plain>'+result+')'+
 '(?:'+h+'+(?:без'+h+'+формул|простыми'+h+'+словами))?|(?<formula>'+method+'))'+
 '(?:'+h+'*(?:[,;]'+h+'*|'+h+'+)'+noChange+')?'+h+'*[.!?]?'+h+'*$(?![\\s\\S])','diu');
const rights=recognitionWire.registry.canonicalFamilies as Record<string,{signatures?:unknown;slots?:Record<string,{type?:string;required?:boolean}>;rules?:string[]} >|undefined;
const declared=rights?.explanation;
const registered=Array.isArray(declared?.signatures)&&declared.signatures.some(s=>same(s,{action:'explain',subject:'financial_concept'}))&&
 declared.slots?.financial_question?.type==='source_literal'&&declared.slots.financial_question.required===true&&
 declared.rules?.includes('dedicated_result_context_view')&&declared.rules.includes('exact_financial_clause')&&declared.rules.includes('no_new_data_or_effect');
const speech=(text:string)=>text.length>256||/[\p{Cf}\p{Cs}\r\n]/u.test(text)?null:grammar.exec(text);
/** Only a closed affirmative view request. A 'why changed', new number,
 * financial object, condition, edit, or proposed action never becomes a view. */
export function potentialRecognitionDepositExplanation(text:string){
 const m=speech(text);
 return m?m.groups?.formula?'deposit_result_formula' as const:'deposit_result_plain' as const:null;
}
export function recognitionDepositExplanationIntent(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !recognitionHasUnfilteredLedgerScope(basis)||basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash)return null;
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence,m=speech(text),action=m?.indices?.groups?.action;
 if(!m||!action||syntax.length||numbers.length||wordNumbers.length||incomplete.length)return null;
 try{
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined)||
   !lexical.some(x=>x.kind==='action'&&x.key==='explain'&&x.start===action[0]&&x.end===action[1]))return null;
  return m.groups?.formula?'deposit_result_formula' as const:'deposit_result_plain' as const;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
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
