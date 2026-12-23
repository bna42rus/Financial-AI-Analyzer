import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindApplicationScopedList,currentApplicationScopedList} from '../src/analyzer-recognition-scoped-list-source.ts';
import {recognitionApplicationScopedListView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,permitsRecognitionProtectedLedgerProfile} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {bindRecognitionExplicitOperationList} from '../src/analyzer-recognition-ledger-output-choice-c06.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {selectRecognitionApplicationComparisonRoute,selectRecognitionPrivateComparisonRoute} from '../src/analyzer-recognition-private-comparison-route.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const category={name:'Учебный транспорт',id:'9d7eadde-31cc-4641-b94c-000000000001',parentId:null,role:'expense' as const};
const income={...category,name:'Учебная зарплата',id:'9d7eadde-31cc-4641-b94c-000000000002',role:'income' as const};
const basis={ownerId:'ledger-owner',generation:'same-generation',chatId:'same-chat',chatEpoch:'same-epoch',certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',checkpointHead:null,
 checkpointMac:null,asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const stamped={...basis,protectedLedgerView:recognitionApplicationScopedListView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function issue(text:string,current:JsonObject=basis){const categories=[category,income],frame={requestId:'same-request',basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 const source=issueRecognitionCatalogSource(frame,text,{catalog:{categories,accounts:[],counterparties:[]},exactNames:{categories:new Set(categories.map(r=>r.id)),accounts:new Set(),counterparties:new Set()}},b());assert.equal(source.status,'issued');return source.source;}
const q=(scope:string,metric='расходных')=>`Покажи список ${metric} операций по ${scope} за январь 2024 года`;
test('closed scoped list binds explicit single category/bank/merchant in either position without widening /1',()=>{
 for(const [text,kind,value] of [[q('категории «Учебный транспорт»'),'category',category.id],
  [q('категории «Учебная зарплата»','доходных'),'category',income.id],
  [q('банку «Т-Банк»'),'bank','tbank'],[q('продавцу «Учебный магазин»'),'merchant','Учебный магазин'],
  ['Выведи список операций по расходам за январь 2024 года по магазину «Учебный магазин».','merchant','Учебный магазин']]){
  const s=issue(text!),g=bindApplicationScopedList(s,basis,b());assert.ok(g,text+': '+JSON.stringify(s.evidence));assert.equal(g.scope.kind,kind);assert.equal(g.scope.value,value);
  assert.deepEqual(g.period,{start:'2024-01-01',end:'2024-02-01'});assert.equal(g.node.operation,'filter');assert.equal(g.node.action,'read');assert.equal(bindRecognitionExplicitOperationList(s,basis,b()),null);
  assert.equal(currentApplicationScopedList(g,s,basis),false);assert.equal(selectRecognitionPrivateComparisonRoute(s,basis,b()).status,'deny');
  assert.equal(selectRecognitionApplicationComparisonRoute(s,basis,b()).status,'protected');
  const final=issue(text!,stamped),proof=bindApplicationScopedList(final,stamped,b());assert.ok(proof);assert.equal(currentApplicationScopedList(proof,final,stamped),true);
  assert.equal(currentApplicationScopedList({...proof},final,stamped),false);assert.equal(currentApplicationScopedList(proof,final,{...stamped,dataRevision:'99'}),false);
  retireRecognitionExtractionSource(final);assert.equal(currentApplicationScopedList(proof,final,stamped),false);
 }
 const all=issue('Список расходных операций за январь 2024 года');assert.ok(bindRecognitionExplicitOperationList(all,basis,b()));assert.equal(bindApplicationScopedList(all,basis,b()),null);
});
test('unsupported/extra selectors do not yield a list grant or historical /1 data',()=>{
 for(const text of [q('категории «Учебный транспорт»','доходных'),q('категории «Чужой»'),q('категории «УЧЕБНЫЙ ТРАНСПОРТ»'),q('банку «Неизвестный банк»'),
  q('продавцу «Учебный транспорт»'),q('категории «Учебный транспорт» и по банку «Т-Банк»'),q('категории «Учебный транспорт»')+' кроме такси',
  q('магазину «Учебный магазин»')+' и сумма',q('магазину «Учебный магазин»')+' за февраль',q('категории Учебный транспорт'),q('банку «Т-Банк»').replace('2024','2027')])
  assert.equal(bindApplicationScopedList(issue(text),basis,b()),null,text);
 const source=issue(q('магазину «Учебный магазин»'),stamped);assert.equal(bindApplicationScopedList(source,stamped,b(1)),null);
 const receipt={version:'cashneuro-recognition-protected-ledger-view/9',view:recognitionApplicationScopedListView,frame:source.frame,parent:null,proofDigest:'a'.repeat(64),projectionDigest:'b'.repeat(64),transactionsDigest:'c'.repeat(64),statementFilesDigest:'d'.repeat(64)};
 const stage=(output:object)=>({outcomes:[{id:'request',status:'view_ready',output}],execution:null,planDigest:null});
 assert.equal(inspectProtectedLedgerViewStage(stage(receipt),source.frame).status,'protected_view');
 assert.equal(inspectProtectedLedgerViewStage(stage({...receipt,version:'cashneuro-recognition-protected-ledger-view/1'}),source.frame).status,'invalid');
 assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,true),true);
 assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,stamped,true,false,false,false,false),false);
 assert.equal(permitsRecognitionProtectedLedgerProfile(receipt.view,basis,false,false,false,false),false);
});
