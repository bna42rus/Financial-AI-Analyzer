import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {namedExpenseCategoryShareVersion} from '../src/analyzer-recognition-top-category-share.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {inspectNamedShareStageShape,namedShareStageVersion,revalidatePrivateNamedShareStage} from './recognition-named-category-share-stage.ts';
const work=()=>recognitionWorkBudget(1000,()=>0);
const hex=(n:number)=>n.toString(16).repeat(64);
const evidence={windowDigest:hex(1),numeratorDigest:hex(2),denominatorDigest:hex(3),fileDigest:hex(4),retirementDigest:hex(5),requestDigest:hex(6),
 twoSelections:{numerator:{role:'named_category_net_expense',selectorDigest:hex(7),snapshotDigest:hex(8),terminalCount:1,terminalsDigest:hex(9),dependencyDigest:hex(10)},
  denominator:{role:'all_workspace_net_expense',selectorDigest:hex(11),snapshotDigest:hex(8),terminalCount:2,terminalsDigest:hex(3),dependencyDigest:hex(12)}}};
const display={metric:'expenses',unit:'RUB',period:{start:'2024-01-01',end:'2024-02-01'},category:'Учебные перевозки',
 numeratorMinor:'1',denominatorMinor:'200',roundedPercentageBps:'50',shareKind:'rounded_basis_points',share:'0,50%'};
const record={status:'verified_preflight_only',version:namedExpenseCategoryShareVersion,evidence,display};

test('closed named-share stage requires two independent roles, one snapshot, exact rate and immutable projection',()=>{
 assert.equal(inspectNamedShareStageShape(record),true);
 const replace=(numerator:unknown=record.evidence.twoSelections.numerator,denominator:unknown=record.evidence.twoSelections.denominator)=>
  ({...record,evidence:{...evidence,twoSelections:{numerator,denominator}}});
 for(const invalid of [null,{},[],{...record,display:null},{...record,evidence:null},replace(undefined,{}),
  replace(evidence.twoSelections.denominator,evidence.twoSelections.numerator),
  replace({...evidence.twoSelections.numerator,selectorDigest:evidence.twoSelections.denominator.selectorDigest}),
  replace({...evidence.twoSelections.numerator,snapshotDigest:hex(5)}),replace({...evidence.twoSelections.numerator,terminalCount:3}),
  {...record,evidence:{...evidence,denominatorDigest:hex(9)}},{...record,display:{...display,unit:'USD'}},
  {...record,display:{...display,numeratorMinor:'0',shareKind:'exact_zero',roundedPercentageBps:'0'}},
  {...record,display:{...display,denominatorMinor:'0'}},{...record,display:{...display,share:'0,49%'}},
  {...record,display:{...display,categoryId:'not a visible field'}}])assert.equal(inspectNamedShareStageShape(invalid),false);
});
test('a serialized candidate digest cannot open an unissued stage or call any storage',async()=>{
 const ok=inspectNamedShareStageShape(record);assert.ok(ok);
 const proposed={version:namedShareStageVersion,stageDigest:recognitionDigest(record),release:'not_published'} as const;
 const denied=async():Promise<never>=>assert.fail('an unissued stage may not read the datastore');
 const context={basis:{},environment:{} as Parameters<typeof revalidatePrivateNamedShareStage>[1]['environment'],within:denied,readRecognitionExtraction:denied};
 assert.deepEqual(await revalidatePrivateNamedShareStage(proposed,context,work()),{status:'withheld',reason:'not_issued'});
});
