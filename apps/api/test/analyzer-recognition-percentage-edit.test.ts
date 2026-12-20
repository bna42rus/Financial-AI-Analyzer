import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {potentialRecognitionPercentageEdit,percentageEditDelta,percentageEditPin} from '../src/analyzer-recognition-percentage-edit.ts';
import {hasExactRecognitionDepositEditScope,recognitionPercentageEditVersion,recognitionDepositEditVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';

test('closed percentage edit needs an explicit same base rather than a numeric prefix, prior output, or extra business action',()=>{
 for(const t of ['А теперь 25% от той же суммы.','Теперь 0% от этой же суммы!','Пересчитайте 5,25 % от прежней базы.',
  'Рассчитай 15.2% от исходной суммы','  Посчитай 25% от прежней исходной базы  '])assert.equal(potentialRecognitionPercentageEdit(t),true,t);
 for(const t of ['25%','А 25% от результата?','Посчитай 25% от 1000 рублей','А теперь 25% от базы и вычти 500 рублей',
  'А теперь 25% от той же суммы, 5% от другой','А теперь 25% годовых от той же суммы.','А теперь -5% от той же суммы',
  'А теперь 25% от той же суммы.\\n','А теперь 25% от той же суммы; сохрани бюджет','«А теперь 25% от той же суммы»'])
  assert.equal(potentialRecognitionPercentageEdit(t),false,t);
});
test('delta changes one registered input only, with an exact distinct scoped checkpoint version',()=>{
 const original:VerifiedRecognitionNode={id:'calculator',action:'compute',subject:'financial_concept',operation:'percentage',
  variant:'registered',visible:true,proof:'true',parameters:{'scenario.percent':'15','scenario.base':'1400000'}};
 assert.deepEqual(percentageEditDelta(original,'25'),{...original,parameters:{'scenario.percent':'25','scenario.base':'1400000'}});
 assert.equal(percentageEditDelta(original,'15'),null);assert.equal(percentageEditDelta(original,{ref:'old',output:'percentage.share'}),null);
 assert.deepEqual(original.parameters,{'scenario.percent':'15','scenario.base':'1400000'});
 const pin={depositEdit:recognitionPercentageEditVersion,certificate:recognitionDigest(null),
  checkpointHead:'cd9bbb51-d011-4caa-9ba9-657873507202',checkpointMac:'a'.repeat(64)};
 assert.ok(percentageEditPin(pin));assert.equal(percentageEditPin({...pin,depositEdit:recognitionDepositEditVersion}),null);
 assert.equal(percentageEditPin({...pin,certificate:recognitionDigest('model')}),null);
 const expected={depositEdit:pin.depositEdit,checkpointHead:pin.checkpointHead,checkpointMac:pin.checkpointMac,
  dataRevision:'0',accessRevision:'0',erasureRevision:'0',globalRevision:0,timezone:'Europe/Moscow',recognitionScopeVersion:1};
 assert.equal(hasExactRecognitionDepositEditScope(expected),true);
 assert.equal(hasExactRecognitionDepositEditScope({...expected,depositEdit:'paid'}),false);
 assert.equal(hasExactRecognitionDepositEditScope({...expected,loanTermsVersion:'outside'}),false);
});
