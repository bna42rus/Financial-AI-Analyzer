import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {renderRecognitionLoanExplanation} from '../src/analyzer-recognition-loan-explanation.ts';
import {potentialRecognitionResultExplanation,recognitionResultExplanationIntent} from '../src/analyzer-recognition-explanation-intent.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);

test('the shared explanation clause respects its explicit or current signed product and does not admit a cause, edit or mixed output',()=>{
 assert.equal(potentialRecognitionResultExplanation('Поясни этот расчёт простыми словами','loan'),'loan_result_plain');
 assert.equal(potentialRecognitionResultExplanation('Объясни формулу расчёта кредита без пересчёта','loan'),'loan_result_formula');
 assert.equal(potentialRecognitionResultExplanation('Объясни формулу вклада','loan'),'deposit_result_formula');
 assert.equal(potentialRecognitionResultExplanation('Объясни метод расчёта займа','deposit'),'loan_result_formula');
 for(const text of ['Почему вырос платёж?','Объясни формулу кредита без формул','Объясни формулу кредита и пересчитай',
  'Объясни другой кредит','Объясни расчёт по Т-Банку','Покажи график кредита','Объясни формулу кредита, если ставка 17%',
  'Объясни расчёт кредита и формулу вклада','Объясни «расчёт кредита»','Объясни формулу продолжающегося кредита']){
  assert.equal(potentialRecognitionResultExplanation(text,'loan'),null,text);
 }
 const basis:JsonObject={globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'b'.repeat(64),
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
 const text='Поясни формулу кредита без пересчёта',frame={requestId:'synthetic-loan-explanation',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
 assert.equal(issued.status,'issued');
 assert.equal(recognitionResultExplanationIntent(issued.source,basis,b(),'loan'),'loan_result_formula');
 assert.equal(recognitionResultExplanationIntent(structuredClone(issued.source),basis,b(),'loan'),null);
 retireRecognitionExtractionSource(issued.source);
 assert.equal(recognitionResultExplanationIntent(issued.source,basis,b(),'loan'),null);
});

test('the loan explanation formats existing fixed inputs and exact signed field equivalents without another calculation or graph',()=>{
 for(const [scheme,interest,total,formula] of [
  ['annuity','18030','1218030',/сумма кредита × r \/ \(1 − \(1 \+ r\)⁻ⁿ\)/u],
  ['differentiated','18000','1218000',/доля основного долга = сумма кредита \/ число месяцев/u],
 ] as const){
  const c=calculateFinancial({kind:'loan',principalRubles:'12000',annualRatePercent:'12',months:2,payment:scheme});
  assert.equal(c.kind,'loan');assert.equal(c.interestMinor,interest);assert.equal(c.totalPaidMinor,total);
  const original=structuredClone(c),detailed=renderRecognitionLoanExplanation(c,'loan_result_formula');
  assert.ok(detailed);assert.match(detailed,formula);
  assert.match(detailed,/месяцы равными.*остаток основного долга/u);
  assert.match(detailed,/Последний платёж закрывает оставшийся основной долг/u);
  assert.match(detailed,/Комиссии, страховки, налоги и точный календарь банка в расчёт не включены/u);
  const plain=renderRecognitionLoanExplanation(c,'loan_result_plain');assert.ok(plain);assert.doesNotMatch(plain,/ = | \/ 12/u);
  assert.deepEqual(c,original);
  assert.equal(renderRecognitionLoanExplanation({...c,rows:[]},'loan_result_formula'),null);
  assert.equal(renderRecognitionLoanExplanation({...c,input:{...c.input,rateChanges:[{month:1,annualRatePercent:'12'}]}},'loan_result_formula'),null);
  assert.equal(renderRecognitionLoanExplanation({...c,input:{...c.input,prepayments:[{month:1,amountRubles:'1',strategy:'reduce_term'}]}},'loan_result_plain'),null);
  assert.equal(renderRecognitionLoanExplanation({...c,totalPaidMinor:'12000 USD'},'loan_result_formula'),null);
 }
 const tiny=calculateFinancial({kind:'loan',principalRubles:'0.01',annualRatePercent:'0',months:3,payment:'annuity'});
 assert.equal(tiny.kind,'loan');assert.equal(tiny.months,1);
 const zero=renderRecognitionLoanExplanation(tiny,'loan_result_formula');assert.ok(zero);
 assert.match(zero,/При нулевой ставке обычный платёж — сумма кредита, делённая на число месяцев/u);
 assert.match(zero,/платежей меньше заявленного числа месяцев: 1/u);
 assert.match(zero,/проценты за весь расчёт: 0,00 ₽/u);
});
