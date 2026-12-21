import assert from 'node:assert/strict';
import test from 'node:test';
import {createRecognitionHttpTestRuntime,isUnifiedRecognitionLedgerComparisonRuntime} from '../src/analyzer-recognition-engine.ts';
import {permitsRecognitionProtectedLedgerProfile,validProtectedLedgerViewExpected,validUnifiedRecognitionOrdinaryExpected,
 validUnifiedRecognitionProtectedFreshTopicExpected}
 from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView,
 recognitionUnifiedProtectedComparisonProfile,recognitionProtectedComparisonFreshTopic,type Expected} from '../src/analyzer-recognition-read-contract.ts';
const bare:Expected={checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1,erasureRevision:'0',
 dataRevision:'8',accessRevision:'0',globalRevision:0,timezone:'Europe/Moscow'};
const views=[recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView] as const;
const namedShare='named_expense_category_share';
test('only an exact exclusive in-process runtime issues the unified comparison profile',()=>{
 const runtime=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeUnifiedLedgerComparisonViews:true});
 assert.equal(isUnifiedRecognitionLedgerComparisonRuntime(runtime),true);
 assert.equal(isUnifiedRecognitionLedgerComparisonRuntime({...runtime}),false);
 assert.equal(isUnifiedRecognitionLedgerComparisonRuntime(createRecognitionHttpTestRuntime()),false);
 assert.equal(isUnifiedRecognitionLedgerComparisonRuntime(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonView:true})),false);
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{
  writeUnifiedLedgerComparisonViews:true,writeCategoryComparisonView:true}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,
  {get writeUnifiedLedgerComparisonViews():true{return true;}}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
});
test('existing and unified signed profile markers cannot substitute for each other, even with the same /3-/5 subtype',()=>{
 for(const [i,view] of views.entries()){
  const head=view===recognitionProtectedCategoryHistoryView?{checkpointHead:'f5ca4276-2c36-4982-bead-fb57f21d3861',checkpointMac:'a'.repeat(64)}:{};
  const old={...bare,...head,protectedLedgerView:view};
  const unified={...old,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
  assert.equal(validProtectedLedgerViewExpected(old),true);
  assert.equal(validProtectedLedgerViewExpected(unified),true);
  assert.equal(permitsRecognitionProtectedLedgerProfile(view,old,true,false,false,false),false);
  assert.equal(permitsRecognitionProtectedLedgerProfile(view,unified,true,false,false,false),true);
  assert.equal(permitsRecognitionProtectedLedgerProfile(view,old,false,i===0,i===1,i===2),true);
  assert.equal(permitsRecognitionProtectedLedgerProfile(view,unified,false,i===0,i===1,i===2),false);
  assert.equal(permitsRecognitionProtectedLedgerProfile(view,unified,true,true,true,true),false);
 }
 const unsupported={...bare,protectedLedgerView:namedShare,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile} as const;
 assert.equal(validProtectedLedgerViewExpected(unsupported),false);
 assert.equal(permitsRecognitionProtectedLedgerProfile(namedShare,unsupported,true,false,false,false),false);
 assert.equal(validUnifiedRecognitionOrdinaryExpected(bare),true);
 assert.equal(validUnifiedRecognitionOrdinaryExpected(unsupported),false);
});

test('a fresh ordinary successor marker is structurally distinct and requires one exact predecessor pin',()=>{
 const pending={...bare,protectedComparisonFreshTopic:recognitionProtectedComparisonFreshTopic};
 assert.equal(validUnifiedRecognitionProtectedFreshTopicExpected(pending),false);
 const child={...pending,checkpointHead:'f5ca4276-2c36-4982-bead-fb57f21d3861',checkpointMac:'a'.repeat(64)};
 assert.equal(validUnifiedRecognitionProtectedFreshTopicExpected(child),true);
 assert.equal(validUnifiedRecognitionOrdinaryExpected(child),false);
 assert.equal(validProtectedLedgerViewExpected({...child,protectedLedgerView:recognitionProtectedCategoryHistoryView}),false);
 assert.equal(validUnifiedRecognitionProtectedFreshTopicExpected({...child,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile}),false);
 assert.equal(validUnifiedRecognitionProtectedFreshTopicExpected({...child,checkpointMac:'a'.repeat(63)}),false);
});
