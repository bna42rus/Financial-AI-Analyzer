import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {compileRecognitionProposalPreview} from '../src/analyzer-recognition-proposal-operand.ts';
import {recognitionCatalogueDraftOutput,recognitionProposalDraftOutput,recognitionTermsDraftOutput,recognitionBudgetDecisionPreview,recognitionManagementPreview,recognitionStructuredCataloguePreview,validRecognitionProposalPreviewScope} from '../src/analyzer-recognition-read-contract.ts';
import {explicitRecognitionCatalogueChange,recognitionCataloguePreviewNode,recognitionStructuredCatalogueNode} from '../src/analyzer-recognition-proposal-catalog.ts';
const work=()=>recognitionWorkBudget(performance.now()+5000);
const samples=[
 ['Переименуй счет «Старая, банковская» в «На поездку».','account'],
 ['Переименовать категорию «А и Б» в «Новое имя».','category'],
 ['Переименуй контрагента «А и Б» в «Новое имя»','counterparty'],
 ['Добавить категорию расходов и доходов «А» в категории «Б»!','create_category'],
 ['Создай нового контрагента «Клиент»','create_counterparty'],
 ['Отключи правило «Новое имя»','rule'],
 ['Установи общую модель учёта кредитов: «экономический смысл»','analytics'],
] as const;
test('seven frozen nonselection proposal families: bound current text, registry-owned slots and isolated authority',async()=>{
 for(const [text,kind] of samples){
  const node=recognitionCataloguePreviewNode(text);assert.equal(node?.operation,kind);
  for(const [v,allowed] of [[recognitionCatalogueDraftOutput,true],[recognitionProposalDraftOutput,false],[recognitionTermsDraftOutput,false]] as const){
   const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:v};
   const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
   const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.equal(r.status,'issued');
   if(r.status!=='issued')throw Error('missing source');const s=r.source;
   try{const p=await compileRecognitionProposalPreview(s,basis,work());assert.equal(!!p,allowed,kind);
    if(p){assert.equal(p.plan.steps[0]!.operation,'exec:propose_change:change:'+kind);assert.deepEqual(p.plan.steps[0]!.inputs,node?.parameters);}
    assert.equal(await compileRecognitionProposalPreview(structuredClone(s),basis,work()),null);
   }finally{retireRecognitionExtractionSource(s);}
   assert.equal(await compileRecognitionProposalPreview(s,basis,work()),null);
  }
 }
 for(const text of ['Переименуй «А» в «Б»','Переименуй счёт «А» в «Б» и добавь ещё','Не создай контрагента «Б»','Создай категорию «Без роли»','Отключи правило «Б»\n','Включи правило «А» для прошлого года','Переименуй магазин «А» в «Б»','Переименуй счет «А» в «Б» и примени изменения'])
  assert.equal(explicitRecognitionCatalogueChange(text),null);
});

test('separate catalogue-terms grant: typed (kopeck) budget slots are not decimal rubles; conditions never supply assignments',async()=>{
 for(const [text,kind,minor] of [
  ['Добавь правило «Магазин»: если описание содержит «доставка», то назначь категорию «Покупки»','create_rule',null],
  ['Создай бюджет «Поездки» с лимитом 1 234,05 ₽ на квартал, за вычетом возвратов, с текущего периода','create_budget','123405'],
  ['Задай лимит бюджета «Питание»: 0,01 RUB с последующего периода','budget_limit',null],
  ['Установи лимит бюджета «Питание»: 0,01 RUB с текущего периода','budget_limit','1'],
 ] as const){
  const n=recognitionCataloguePreviewNode(text);
  if(text.includes('последующего')){assert.equal(n,null);continue;}
  assert.equal(n?.operation,kind);if(minor!==null)assert.equal(n!.parameters['change.amountRubles'],minor);
  else {assert.deepEqual(n!.parameters['change.conditions'],{'change.conditions.descriptionContains':'доставка'});assert.deepEqual(n!.parameters['change.assignments'],{'change.assignments.categoryName':'Покупки'});}
  for(const [v,allowed] of [[recognitionTermsDraftOutput,true],[recognitionCatalogueDraftOutput,false],[recognitionProposalDraftOutput,false]] as const){
   const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:v},frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
   const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(r.status==='issued');
   try{const p=await compileRecognitionProposalPreview(r.source,basis,work());assert.equal(!!p,allowed,kind);if(p)assert.deepEqual(p.plan.steps[0]!.inputs,n!.parameters);}
   finally{retireRecognitionExtractionSource(r.source);}
  }
 }
 for(const text of ['Создай бюджет «А»: 10 USD на год, без вычета возвратов, с текущего периода','Создай бюджет «А»: 5 ₽ на месяц с текущего периода',
  'Задай лимит бюджета «А»: 0,001 ₽ с текущего периода','Задай лимит бюджета «А»: 9999999999999999 ₽ с текущего периода',
  'Создай правило «Р»: если магазин равен «М», назначь категорию «Еда», счёт «А»','Создай правило «Р»: назначь категорию «Еда»'])
  assert.equal(explicitRecognitionCatalogueChange(text),null);
});

test('budget redistribution uses proven RUB minor inputs and has its own capability',async()=>{
 for(const [text,kind,minor] of [
  ['Уменьши лимит бюджета «А» до 0,01 ₽ с текущего периода','reduce_budget_limit','1'],
  ['Перенеси 0,20 RUB из бюджета «А» в бюджет «Б» со следующего периода','transfer_budget_limit','20']
 ] as const){
  const n=recognitionCataloguePreviewNode(text);assert.equal(n?.operation,kind);assert.equal(n?.parameters['change.amountMinor'],minor);
  for(const [v,allowed] of [[recognitionBudgetDecisionPreview,true],[recognitionCatalogueDraftOutput,false],[recognitionTermsDraftOutput,false],[recognitionProposalDraftOutput,false]] as const){
   const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:v},frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
   const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(r.status==='issued');
   try{const p=await compileRecognitionProposalPreview(r.source,basis,work());assert.equal(!!p,allowed);if(p)assert.deepEqual(p.plan.steps[0]!.inputs,n!.parameters);}
   finally{retireRecognitionExtractionSource(r.source);}
  }
 }
 for(const text of ['Перенеси 0 ₽ из бюджета «А» в бюджет «Б» с текущего периода','Перенеси 5 USD из бюджета «А» в бюджет «Б» с текущего периода',
   'Уменьши лимит бюджета «А» на 5 ₽ с текущего периода','Уменьши лимит бюджета «А» до 5 ₽'])
  assert.equal(explicitRecognitionCatalogueChange(text),null);
});

test('management grant keeps exact entity and destination roles, independent registry labels and distinct history kinds',async()=>{
 for(const [text,kind] of [
  ['Объедини контрагента «А» с контрагентом «Б»','manage'],
  ['Удали категорию «Старая» со снятием назначений','manage'],
  ['Перенеси подкатегорию «А» в категорию «Б»','manage'],
  ['Измени условие магазина в правиле «Р» на «М»','revise_rule_merchant'],
  ['Добавь категории из справочника: «Стоматология»','add_catalog_categories'],
  ['Привяжи распознаваемую категорию «Такси» к категории «Транспорт»','category_binding'],
  ['Отмени последнее подтверждённое изменение в этом чате','undo_chat_change'],
  ['Отмени последнее объединение контрагентов в этом чате','undo_chat_counterparty_merge'],
 ] as const){
  const n=recognitionCataloguePreviewNode(text);assert.equal(n?.operation,kind,text);
  for(const [v,allowed] of [[recognitionManagementPreview,true],[recognitionCatalogueDraftOutput,false],[recognitionTermsDraftOutput,false],[recognitionProposalDraftOutput,false]] as const){
   const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:v},frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
   const r=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(r.status==='issued');
   try{const p=await compileRecognitionProposalPreview(r.source,basis,work());assert.equal(!!p,allowed,text+' '+v);if(p)assert.deepEqual(p.plan.steps[0]!.inputs,n!.parameters);}
   finally{retireRecognitionExtractionSource(r.source);}
  }
 }
 for(const text of ['Объедини категорию «А» с контрагентом «Б»','Привяжи распознаваемую категорию «taxi» к категории «Транспорт»','Удали категорию «А»',
  'Добавь категории из справочника: «Стоматология» и «Стоматология»','Отмени последнее объединение контрагентов в другом чате'])
  assert.equal(explicitRecognitionCatalogueChange(text),null);
});

// Standalone preview is a separate authority; no prior signed parent is promoted
// or borrowed. The same compiled catalogue operands remain registry-owned.
test('structured catalogue /1 scope and compilation remain separate from parent-bound inert drafts',async()=>{
 const e={checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1 as const,globalRevision:3,dataRevision:'7',accessRevision:'1',erasureRevision:'0',timezone:'Europe/Moscow'};
 const pin={checkpointHead:randomUUID(),checkpointMac:'a'.repeat(64)};
 assert.equal(validRecognitionProposalPreviewScope({...e,proposalPreview:recognitionStructuredCataloguePreview}),true);
 assert.equal(validRecognitionProposalPreviewScope({...e,...pin,proposalPreview:recognitionStructuredCataloguePreview}),false);
 assert.equal(validRecognitionProposalPreviewScope({...e,proposalPreview:recognitionCatalogueDraftOutput}),false);
 assert.equal(validRecognitionProposalPreviewScope({...e,...pin,proposalPreview:recognitionCatalogueDraftOutput}),true);
 for(const [text,kind] of samples){
  const n=recognitionStructuredCatalogueNode(text),old=recognitionCataloguePreviewNode(text);assert.equal(n?.operation,kind);assert.deepEqual(n?.parameters,old?.parameters);assert.notEqual(n?.id,old?.id);
  const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:recognitionStructuredCataloguePreview};
  const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(s.status==='issued');
  try{const p=await compileRecognitionProposalPreview(s.source,basis,work());assert.equal(p?.plan.steps[0]!.operation,'exec:propose_change:change:'+kind);assert.deepEqual(p?.plan.steps[0]!.inputs,n?.parameters);}
  finally{retireRecognitionExtractionSource(s.source);}
 }
 for(const text of ['Отмени последнее изменение','Отмени последнее объединение контрагентов','Переименуй «А» в «Б»','Переименуй счёт «А» в «Б» и примени изменения'])assert.equal(recognitionStructuredCatalogueNode(text),null);
});
