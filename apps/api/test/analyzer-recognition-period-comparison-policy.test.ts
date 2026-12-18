import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {hasCurrentRecognitionPeriodComparisonPolicy,verifiedRecognitionPeriodDeltaOperands} from '../src/analyzer-recognition-period-comparison-policy.ts';

const proven={ quality:'exact',value:'7500',provenance:{owner:'compare_values',
 source:'fresh_ledger_comparison',orderedMinor:['12500','20000'],deltaOrder:'second_minus_first'} };
const receipt=(fact:typeof proven|{quality:string;value?:unknown;provenance?:Record<string,unknown>},key='comparison.delta')=>
 ({outputs:[{outputs:[{key,fact}]}]});

test('same receipt gate refuses an obsolete first-minus-second fact even with authentic original provenance',()=>{
 const old={...proven,value:'-7500',provenance:{...proven.provenance,deltaOrder:undefined}};
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt(old)),false);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...old,provenance:proven.provenance})),false);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...proven,provenance:{...proven.provenance,orderedMinor:['12500','020000']}})),false);
 assert.deepEqual(verifiedRecognitionPeriodDeltaOperands(proven),['12500','20000']);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt(proven)),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...proven,value:'-7500',
  provenance:{...proven.provenance,orderedMinor:['20000','12500']}})),true);
});

test('the period display gate does not reinterpret planless or uncomputed results, formula subtraction, or credit comparison',()=>{
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(null),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'unavailable'})),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'exact',value:'7500'})),false);
 for(const source of ['financial_expression','credit_mode_comparison','another_registered_comparison']){
  assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...proven,value:'-7500',provenance:{...proven.provenance,source}})),true);
 }
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...proven,value:'-7500'},'report.total')),true);
});
