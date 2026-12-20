import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {hasUnfilteredRecognitionComparisonOperand,hasCurrentRecognitionPeriodComparisonPolicy,verifiedRecognitionPeriodDeltaOperands} from '../src/analyzer-recognition-period-comparison-policy.ts';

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

test('an exact period delta requires the registered source even if the remaining signed arithmetic matches',()=>{
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'exact',value:'7500'})),false);
 for(const source of [undefined,null,'','another_registered_comparison']){
  const fact={...proven,provenance:{...proven.provenance,source}};
  assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt(fact)),false);
  assert.equal(hasCurrentRecognitionPeriodComparisonPolicy({outputs:[
   ...receipt(proven).outputs,...receipt(fact).outputs,
  ]}),false);
 }
});

test('the period display gate does not reinterpret planless or uncomputed results, formula subtraction, or credit comparison',()=>{
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(null),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'unavailable'})),true);
 // Both producers use the internal registered display key. Their distinct
 // results follow their own policy, not the ordinary period-delta contract.
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'exact',value:{result:'-7500'},
  provenance:{owner:'financial_expression',locator:'native_result'}},recognitionResultKey)),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({quality:'partial',value:{difference:'-7500'},
  provenance:{owner:'loan_modes',locator:'same_observed_loan_payments_two_hypothetical_modes'}},recognitionResultKey)),true);
 assert.equal(hasCurrentRecognitionPeriodComparisonPolicy(receipt({...proven,value:'-7500'},'report.total')),true);
});

test('comparison never strips unknown selectors from an authenticated leaf or its recipe',()=>{
 const period={start:'2026-01-01',end:'2026-02-01'},metric='expenses',recipe={metric,period};
 const row={field:'period',op:'eq',value:period},node={parameters:{'analysis.metric':metric},conditions:{rows:row}};
 assert.equal(hasUnfilteredRecognitionComparisonOperand(recipe,node),true);
 for(const changed of [{...recipe,bankId:'tbank'},{...recipe,category:'x'},{...recipe,period:{...period,account:'x'}}])
  assert.equal(hasUnfilteredRecognitionComparisonOperand(changed,node),false);
 for(const changed of [{...node,parameters:{...node.parameters,'analysis.grouping':'category'}},
   {...node,conditions:{rows:{and:[row,{field:'bank',op:'eq',value:'tbank'}]}}},
   {...node,conditions:{...node.conditions,account:'x'}},{...node,conditions:{}},undefined])
  assert.equal(hasUnfilteredRecognitionComparisonOperand(recipe,changed),false);
});
