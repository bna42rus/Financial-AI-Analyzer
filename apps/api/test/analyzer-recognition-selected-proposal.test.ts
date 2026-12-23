import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {compileRecognitionProposalPreview} from '../src/analyzer-recognition-proposal-operand.ts';
import {recognitionCatalogueDraftOutput,recognitionProposalDraftOutput,recognitionFixedProposalPreview,recognitionRelationProposalPreview,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {explicitRecognitionFixedProposal,recognitionFixedProposalNode,isRelationSelectionParent} from '../src/analyzer-recognition-selected-proposal.ts';
const work=()=>recognitionWorkBudget(performance.now()+5000);
test('registered fixed proposals require a complete current list instruction and never use the old assignment capability',async()=>{
 for(const [text,kind] of [
  ['Проверь правило «Магазин» для операций из последнего списка','apply_rule'],
  ['Назначь покупкам из последнего списка категорию «Транспорт» и подкатегорию «Поездки»','categorize_purchases'],
  ['Назначь покупкам из последнего списка категорию «Транспорт»','categorize_purchases'],
  ['Будущие покупки в магазине из последнего списка относить к категории «Продукты»','selected_shop_rule'],
  ['Раздели покупку из последнего списка: «Дом» — 3,04 ₽; «Дорога» — 105 ₽','split_purchase'],
  ['Свяжи возврат с покупкой из последнего списка на сумму 20,33 ₽','link_refund'],
  ['Свяжи возврат с покупкой из последнего списка на полную сумму возврата','link_refund'],
  ['Назначь похожим покупкам из последнего списка категорию подтверждённого образца','similar_purchase_category'],
  ['Создай будущее правило «Доставка» по операциям из последнего списка: назначь категорию «Транспорт»','remember_answer'],
  ['Зарегистрируй получателя «Мои» для переводов из последнего списка и создай правило для будущих переводов','register_selected_counterparty']
 ] as const){
  const n=recognitionFixedProposalNode(text);assert.equal(n?.operation,kind,text);
  if(kind==='split_purchase')assert.deepEqual(n!.parameters['change.parts'],[{'change.parts.category':'Дом','change.parts.amountMinor':'304'},{'change.parts.category':'Дорога','change.parts.amountMinor':'10500'}]);
  const relation=kind==='link_refund'||kind==='register_selected_counterparty';
  for(const [v,allowed] of [[recognitionRelationProposalPreview,relation],[recognitionFixedProposalPreview,!relation],[recognitionCatalogueDraftOutput,false],[recognitionProposalDraftOutput,false]] as const){
   const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:v},frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
   const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(r.status==='issued');
   try{const p=await compileRecognitionProposalPreview(r.source,basis,work());assert.equal(!!p,allowed,text+' '+v);if(p)assert.deepEqual(p.plan.steps[0]!.inputs,n!.parameters);}
   finally{retireRecognitionExtractionSource(r.source);}
  }
 }
 for(const text of ['Примени правило «А» к операциям за месяц','Назначь покупкам из последнего списка категорию «А» и всем остальным тоже',
  'Раздели покупку из последнего списка: «Дом» — 0 ₽; «Дорога» — 105 ₽','Свяжи возврат с покупкой из последнего списка',
  'Создай будущее правило «Доставка» по операциям из последнего списка: назначь категорию «Транспорт» и примени к прошлому',
  'Зарегистрируй получателя «Мои» для переводов из последнего списка'])
  assert.equal(explicitRecognitionFixedProposal(text),null);
});

// Metadata is merely a prefilter, never a nominal selection authorization.
test('relation parent marker rejects old views and partial profile combinations',()=>{
 assert.equal(isRelationSelectionParent({protectedLedgerView:'application_relation_selection'}),false);
 assert.equal(isRelationSelectionParent({protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile}),false);
 assert.equal(isRelationSelectionParent({protectedLedgerView:'ledger_total_operations',protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile}),false);
 assert.equal(isRelationSelectionParent({protectedLedgerView:'application_relation_selection',protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile}),true);
});
