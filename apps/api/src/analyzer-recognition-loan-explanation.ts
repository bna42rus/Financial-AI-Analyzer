import {isDeepStrictEqual as same} from 'node:util';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery} from './analyzer-recognition-calculator-binding.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionResultExplanationIntent} from './analyzer-recognition-explanation-intent.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {currentRecognitionLoanScheduleParent} from './analyzer-recognition-native-view-parent.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isAuthenticatedRecognitionPublication,type recognitionPublicationReader} from './analyzer-recognition-publication-reader.ts';
import {isRecognitionLoanExplanationView,type RecognitionCheckpoint,type RecognitionLoanExplanationView} from './analyzer-recognition-read-contract.ts';
import {recognitionSavedViewVersion,type RecognitionSavedViewReceipt} from './analyzer-recognition-saved-view-receipt.ts';
import {freezeRecognitionValue,recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

type Loan=Extract<CalculatorResult,{kind:'loan'}>;
type Prior=NonNullable<Awaited<ReturnType<ReturnType<typeof recognitionPublicationReader>['readPublicationHead']>>>;
const decimal=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$(?![\s\S])/u.test(v);
const minor=(v:unknown):v is string=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,20})$(?![\s\S])/u.test(v);
const keys=['loan.principal','loan.annualRate','loan.months','loan.payment'] as const;
const sourceUnits:Readonly<Record<typeof keys[number],readonly (string|null)[]>>={
 'loan.principal':['RUB'],'loan.annualRate':['percent_per_year'],'loan.months':['month','year'],'loan.payment':[null],
};
const fmt=(x:string)=>factDisplay(x,'money');
/** Text-only projection of an existing signed fixed-loan result. No rates,
 * fees or new schedule are inferred and no amount becomes an input. */
export function renderRecognitionLoanExplanation(calculation:Loan,view:RecognitionLoanExplanationView){
 const {input,interestMinor,principalMinor,totalPaidMinor,regularPaymentMinor,rows,months}=calculation;
 if(calculation.version!=='cashneuro-calculator/1'||calculation.kind!=='loan'||input?.kind!=='loan'||
  !decimal(input.principalRubles)||!decimal(input.annualRatePercent)||!Number.isSafeInteger(input.months)||input.months<1||input.months>600||
  input.payment!=='annuity'&&input.payment!=='differentiated'||input.rateChanges!==undefined||input.prepayments!==undefined||
  !minor(principalMinor)||!minor(interestMinor)||!minor(totalPaidMinor)||!minor(regularPaymentMinor)||
  !Array.isArray(rows)||!Number.isSafeInteger(months)||months<1||months>input.months||rows.length!==months||
  rows[0]?.paymentMinor!==regularPaymentMinor||rows[0]?.openingMinor!==principalMinor||rows.at(-1)?.closingMinor!=='0')return null;
 const annuity=input.payment==='annuity',formula=view==='loan_result_formula',zero=/^0(?:\.0+)?$/u.test(input.annualRatePercent);
 const header='Это сохранённый расчёт по введённым условиям, не банковский график. Сумма кредита: '+fmt(principalMinor)+
  ', ставка: '+input.annualRatePercent.replace('.',',')+'% годовых, срок по условию: '+input.months+' мес. '+
  (annuity?'Платежи аннуитетные.':'Платежи дифференцированные.');
 const accrual=formula?
  ' Модель считает месяцы равными. Проценты за месяц = остаток основного долга на начало месяца × (годовая ставка / 100) / 12.'+
  ' Каждый месяц проценты округляются до копейки.':
  ' Каждый месяц проценты считают на оставшийся основной долг, а не на всю первоначальную сумму, и округляют до копейки.';
 const payment=annuity?
  (!formula?' Обычный платёж фиксирован: из него сначала выделяют проценты, остальное погашает основной долг.':
   zero?' При нулевой ставке обычный платёж — сумма кредита, делённая на число месяцев, с округлением до копейки (не меньше одной копейки).':
    ' При ненулевой ставке расчёт обычного платежа: сумма кредита × r / (1 − (1 + r)⁻ⁿ), где r = годовая ставка / 100 / 12, n — срок в месяцах.'+
    ' После округления обычный платёж должен покрыть проценты и хотя бы копейку основного долга.') :
  (formula?' Обычная доля основного долга = сумма кредита / число месяцев, с округлением до копейки (не меньше одной копейки).'+
    ' Платёж = доля основного долга + проценты за месяц.':
   ' Основной долг делят на равные части, к каждой прибавляют проценты за месяц. Если долг уменьшается, проценты не растут при той же ставке.');
 const end=' Последний платёж закрывает оставшийся основной долг и начисленные за месяц проценты.'+
  (months<input.months?' В сохранённом расчёте платежей меньше заявленного числа месяцев: '+months+'.':'')+
  ' Первый платёж: '+fmt(regularPaymentMinor)+', проценты за весь расчёт: '+fmt(interestMinor)+', всего выплат: '+fmt(totalPaidMinor)+
  '. Комиссии, страховки, налоги и точный календарь банка в расчёт не включены.';
 return header+accrual+payment+end;
}

/** Must be reached with a reissued original source obtained by the authenticated
 * publication reader, never a user/client selected old answer or parsed text. */
export function prepareRecognitionLoanExplanation(source:RecognitionExtractionSource,basis:JsonObject,pin:RecognitionCheckpoint,
 prior:Prior,originalSource:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {depositExplanationView,...base}=basis;
 if(!isAuthenticatedRecognitionPublication(prior)||!isRecognitionLoanExplanationView(depositExplanationView)||
  source.frame.requestId===pin.head||base.certificate!==recognitionDigest(null)||
  originalSource.frame.requestId!==pin.head||originalSource.frame.sourceDigest!==prior.recordedSourceDigest||
  originalSource.frame.basisDigest!==prior.recordedBasisDigest||recognitionResultExplanationIntent(source,basis,budget,'loan')!==depositExplanationView)
  return null;
 const native=currentRecognitionLoanScheduleParent(prior,pin,{...base,checkpointHead:pin.head,checkpointMac:pin.mac});
 const calculation=prior.stored.reply.answer.calculation;
 if(!native||calculation?.kind!=='loan'||Object.keys(native.parameters).length!==keys.length||
  !keys.every(key=>Object.hasOwn(native.parameters,key)))return null;
 try{
  const verified=bindRecognitionCalculatorQuery(originalSource,prior.recordedBasis,budget);
  if(verified.status!=='proven'||verified.node.operation!=='loan'||!same(verified.node.parameters,native.parameters)||
   !keys.every(key=>['role','value'].every(suffix=>verified.obligations.some(o=>o.id==='calculator:'+key+':'+suffix&&
    o.atom.kind==='parameter'&&o.atom.role===key&&sourceUnits[key].includes(o.atom.unit)))))return null;
  const {key,variant}=recognitionNativeCalculator('loan')!;
  if(!same(readRecognitionStandaloneCalculatorInput(key,variant,native.parameters,budget),calculation.input))return null;
  const text=renderRecognitionLoanExplanation(calculation,depositExplanationView);
  return text?{receipt:freezeRecognitionValue({version:recognitionSavedViewVersion,view:depositExplanationView,
    frame:source.frame,parent:pin,parentPlanDigest:native.planDigest} satisfies RecognitionSavedViewReceipt),
   presentation:freezeRecognitionValue({text})}:null;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError&&error.message==='ANALYZER_CALCULATOR_CODEC_INVALID')return null;throw error;}
}
