import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import {potentialRecognitionDepositExplanation,recognitionDepositExplanationIntent,renderRecognitionDepositExplanation,prepareRecognitionDepositExplanation}
 from '../src/analyzer-recognition-deposit-explanation.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionCheckpointVersion} from '../src/analyzer-recognition-read-contract.ts';

const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'b'.repeat(64),
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
function issue(text:string,scope:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:'synthetic-deposit-explanation',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(scope)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(source.status,'issued');return source.source;
}
test('closed source distinguishes a read-only result and formula from causation, new inputs and changes',()=>{
 for(const [text,view] of [['Объясни этот расчёт без формул','deposit_result_plain'],['Поясните сохраненный результат вклада простыми словами.','deposit_result_plain'],
  ['Объясни формулу, не пересчитывай и не меняй данные','deposit_result_formula'],['Поясни формулу расчёта без пересчёта','deposit_result_formula']] as const){
  const source=issue(text),recognized=recognitionDepositExplanationIntent(source,basis,b());
  assert.equal(potentialRecognitionDepositExplanation(text),view,text);assert.equal(recognized,view,text);
  assert.equal(recognitionDepositExplanationIntent(structuredClone(source),basis,b()),null);
  assert.equal(prepareRecognitionDepositExplanation(source,{...basis,depositExplanationView:view},
   {version:recognitionCheckpointVersion,head:'fake',mac:'b'.repeat(64)},{} as never,b()),null);
  retireRecognitionExtractionSource(source);assert.equal(recognitionDepositExplanationIntent(source,basis,b()),null);
 }
 for(const text of ['Почему вырос доход?','Почему сумма изменилась?','Объясни формулу без формул','Объясни формулу и пересчитай','Объясни формулу, если ставка 17%',
  'Объясни расчёт по Т-Банку','Объясни «этот расчёт»','Не объясняй формулу','Объясни этот расчёт и измени данные','Объясни предыдущий кредит','Объясни формулу #2'])
  assert.equal(recognitionDepositExplanationIntent(issue(text),basis,b()),null,text);
 assert.equal(recognitionDepositExplanationIntent(issue('Объясни формулу',basis,[{role:'category',name:'формулу',id:'owned'}]),basis,b()),null);
 const other={...basis,globalScope:'restricted'};assert.equal(recognitionDepositExplanationIntent(issue('Объясни формулу',other),other,b()),null);
});
test('explanation formats existing verified output and distinguishes fixed deposit capitalization and payment timing',()=>{
 for(const capitalization of [true,false]){
  const result=calculateFinancial({kind:'deposit',principalRubles:'1000',annualRatePercent:'12',months:2,capitalization,monthlyAdditionRubles:'25'});
  assert.equal(result.kind,'deposit');const literal=renderRecognitionDepositExplanation(result,'deposit_result_formula');assert.ok(literal);
  assert.match(literal,/25 ₽.*Пополнение учитывается после начисления/u);
  assert.match(literal,/годовая ставка \/ 100\) \/ 12/u);
  assert.match(literal,capitalization?/входят в базу следующего месяца/u:/не увеличивают базу следующего месяца/u);
  assert.match(literal,/не сведения о реальном вкладе/u);
  const plain=renderRecognitionDepositExplanation(result,'deposit_result_plain');assert.ok(plain);
  assert.doesNotMatch(plain,/\/ 12| = /u);
  assert.equal(renderRecognitionDepositExplanation({...result,input:{...result.input,rateChanges:[{month:1,annualRatePercent:'12'}]}},'deposit_result_formula'),null);
  assert.equal(renderRecognitionDepositExplanation({...result,endingMinor:'1000 USD'},'deposit_result_formula'),null);
 }
});
