import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {calculateDraftOwnedExpenseAlternatives} from './recognition-owned-expense-savings-math.ts';
const work=()=>recognitionWorkBudget(1000,()=>0);
const rates=(...values:string[])=>values.map((rate,index)=>({rate,index}));
const series=(r:NonNullable<ReturnType<typeof calculateDraftOwnedExpenseAlternatives>>|null)=>r?.alternatives.map(x=>
 [x.index,x.rateBasisPoints,x.savingMinor,x.remainingEligibleMinor,x.remainingTotalMinor]);

test('private exact arithmetic rounds ties once and never shrinks the two excluded expense parts',()=>{
 const p={eligibleMinor:'103',protectedMinor:'0',unassignedMinor:'700',totalMinor:'803'};
 assert.deepEqual(series(calculateDraftOwnedExpenseAlternatives(p,rates('0','50','100'),work())),[
  [0,'0','0','103','803'],[1,'5000','52','51','751'],[2,'10000','103','0','700'],
 ]);
 const q={eligibleMinor:'99884',protectedMinor:'73211',unassignedMinor:'2012',totalMinor:'175107'};
 const small=calculateDraftOwnedExpenseAlternatives(q,rates('33.33','0.01','100'),work());assert.deepEqual(small?.opening,q);
 assert.deepEqual(series(small),[[0,'3333','33291','66593','141816'],[1,'1','10','99874','175097'],[2,'10000','99884','0','75223']]);
 const edge={eligibleMinor:'1000000000000000',protectedMinor:'9007199254740993',unassignedMinor:'20',totalMinor:'10007199254741013'};
 assert.deepEqual(series(calculateDraftOwnedExpenseAlternatives(edge,rates('0','0.01','100'),work())),[
  [0,'0','0','1000000000000000','10007199254741013'],[1,'1','100000000000','999900000000000','10007099254741013'],
  [2,'10000','1000000000000000','0','9007199254741013'],
 ]);
});
test('private candidate rejects zero/negative base, negative excluded portions, different scale and ambiguous rates',()=>{
 const p={eligibleMinor:'103',protectedMinor:'0',unassignedMinor:'700',totalMinor:'803'},r=rates('0','50','100');
 for(const source of [{...p,eligibleMinor:'0',totalMinor:'700'},{...p,eligibleMinor:'-1',totalMinor:'699'},
  {...p,protectedMinor:'-1',totalMinor:'802'},{...p,unassignedMinor:'-700',totalMinor:'-597'},
  {...p,totalMinor:'804'},{...p,eligibleMinor:'1.03'},{...p,eligibleMinor:'00103'},
  {...p,eligibleMinor:'1000000000000001',totalMinor:'1000000000000701'}])assert.equal(calculateDraftOwnedExpenseAlternatives(source,r,work()),null);
 for(const invalid of [rates('0','00','100'),rates('0','100.01','100'),rates('0','-1','100'),rates('0','1.001','100'),
  rates('0','50','50'),r.slice(1),[r[1]!,r[0]!,r[2]!]])assert.equal(calculateDraftOwnedExpenseAlternatives(p,invalid,work()),null);
});

test('actual Plan rejects converting grouped display into a Ref and actual C09 refuses a changed sealed literal',async()=>{
 const basis={registryVersion:recognitionWire.registry.version!};
 const sourceDigest=recognitionDigest('independent typed negative gate');
 const budget=work(),native=recognitionNativeCalculator('savings_alternatives')!;assert.equal(native.displayOnly,true);
 const rates=['0','50','100'];
 const literal={...native.leaf,id:'n32',proof:'true',visible:true,variant:native.variant,
  parameters:{'scenario.base':'100007','budget.alternativePercent':rates}} as const;
 const grouped={id:'grouped',action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
  parameters:{'analysis.metric':'expenses','analysis.grouping':'category'},conditions:{rows:{field:'period',op:'eq',value:{start:'2024-01-01',end:'2024-02-01'}}},
  requestedOutputs:[recognitionResultKey]} as const;
 // A structural unit probe at the compiler boundary, not a runtime issuance
 // of the invented linkage. The binding proof must never be reached.
 const proof={current:async()=>true,verifyNode:async()=>true,verifyBinding:async()=>assert.fail('display cannot reach a binding')};
 await assert.rejects(compileRecognitionPlan({basis,requestId:'unit-gate',sourceDigest,
  nodes:[grouped,{...literal,parameters:{...literal.parameters,'scenario.base':{ref:grouped.id,output:recognitionResultKey}}}],
  bindings:[{consumer:literal.id,producer:grouped.id,output:recognitionResultKey,path:['inputs','scenario.base'],proof:{}}]},proof,budget),
  e=>e instanceof TypeError&&e.message==='ANALYZER_GRAPH_DISPLAY_REFERENCE');
 const {envelope}=await compileRecognitionPlan({basis,requestId:'unit-literal',sourceDigest,nodes:[literal],bindings:[]},proof,budget);
 assert.ok(envelope);const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
 const ports=recognitionCalculatorExecutionPorts();
 const wrong=await ports.invoke({...step,inputs:{...literal.parameters,'scenario.base':'103'}},descriptor,[],envelope,budget);
 assert.equal(wrong.status,'unavailable');
 assert.deepEqual(wrong.outputs[recognitionResultKey],{quality:'unavailable',reason:'calculator_output_not_certified'});
 assert.equal((await ports.invoke(step,descriptor,[],envelope,budget)).status,'ok');
});
