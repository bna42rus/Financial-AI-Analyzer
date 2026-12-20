import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest,decodeRecognitionSemantic} from '../src/analyzer-recognition-wire.ts';
import {isAuthenticatedRecognitionPublication} from '../src/analyzer-recognition-publication-reader.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionCheckpointVersion,recognitionPercentageEditVersion,recognitionPercentageHistoryVersion} from '../src/analyzer-recognition-read-contract.ts';
import {percentageHistoryPin,potentialRecognitionPercentageHistory,prepareRecognitionPercentageHistory,recognitionPercentageHistoryPorts} from '../src/analyzer-recognition-percentage-history.ts';

test('closed history intent only subtracts one explicit RUB operand from the uniquely authorized previous result',()=>{
 for(const t of ['От результата вычти 500 рублей.','Вычтите 900,10 ₽ из предыдущего результата.',
  'Из полученного результата вычти 2 000 рублей'])assert.equal(potentialRecognitionPercentageHistory(t),true,t);
 for(const t of ['Вычти 500','От той же суммы вычти 500 ₽','От результата вычти -500 рублей',
  'От результата вычти 500 долларов','От результата вычти 500 ₽ и сохрани бюджет',
  'Из результата другого чата вычти 500 ₽','От результата вычти 500 ₽\n','От итога вычисли процент'])assert.equal(potentialRecognitionPercentageHistory(t),false,t);
});
test('Semantic sees h1/share, not the reserved compiler namespace; raw source and copied scope cannot mint a history pin',()=>{
 const task={id:'difference',action:'compute',subject:'financial_concept',operation:'custom_formula_money',
  parameters:{'formula.operandA':{ref:'h1',output:'percentage.share'},'formula.operandB':'50000','formula.operation':'difference','formula.name':'Разница'}};
 assert.equal(decodeRecognitionSemantic(JSON.stringify({tasks:[task]})).tasks.length,1);
 assert.throws(()=>decodeRecognitionSemantic(JSON.stringify({tasks:[{...task,parameters:{...task.parameters,
  'formula.operandA':{ref:'_ctx1',output:'history.value'}}}]})),/SEMANTIC_SCHEMA_INVALID/u);
 const pin={version:recognitionCheckpointVersion,head:'88d04c1f-6a1e-4e2b-9d8c-650269153ab1',mac:'1'.repeat(64)} as const;
 const basis={depositEdit:recognitionPercentageHistoryVersion,certificate:recognitionDigest(null),checkpointHead:pin.head,checkpointMac:pin.mac};
 assert.deepEqual(percentageHistoryPin(basis),pin);assert.equal(percentageHistoryPin({...basis,depositEdit:recognitionPercentageEditVersion}),null);
 const text='От результата вычти 500 рублей.',basisDigest=recognitionDigest(basis),frame={requestId:'unit-current',basisDigest,sourceDigest:recognitionDigest(text)};
 const budget=()=>recognitionWorkBudget(1000,()=>0,65536),res=issueRecognitionExtractionSource(frame,text,{basisDigest,entities:[],complete:true},budget());
 assert.equal(res.status,'issued');
 const copiedParent={pin,planDigest:'2'.repeat(64),parentBasis:'3'.repeat(64),share:{value:'350000',factDigest:'4'.repeat(64)}};
 assert.equal(isAuthenticatedRecognitionPublication(copiedParent),false);
 assert.equal(prepareRecognitionPercentageHistory(res.source,basis,copiedParent,budget()),null);
 assert.throws(()=>recognitionPercentageHistoryPorts({} as Parameters<typeof recognitionPercentageHistoryPorts>[0]),/UNISSUED_HISTORY/u);
});
