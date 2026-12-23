import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {compileRecognitionProposalPreview} from '../src/analyzer-recognition-proposal-operand.ts';
import {recognitionCatalogueDraftOutput,recognitionProposalDraftOutput,recognitionTermsDraftOutput,recognitionBudgetDecisionPreview,recognitionManagementPreview,recognitionStructuredCataloguePreview,validRecognitionProposalPreviewScope} from '../src/analyzer-recognition-read-contract.ts';
import {explicitRecognitionCatalogueChange,recognitionCataloguePreviewNode,recognitionStructuredCatalogueNode,recognitionStandaloneCatalogueCandidate,resolveRecognitionStandaloneCatalogueChange} from '../src/analyzer-recognition-proposal-catalog.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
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

test('standalone catalogue variant grammar preserves whole source and declared roles/conditions, without upgrading inert versions',async()=>{
 const samples=[
  ['Создай доходную категорию «Премия»','create_category',{'change.name':'Премия','change.role':'income'}],
  ['Скрой подкатегорию «Покупки / Провизия»','category',{'change.name':'Покупки / Провизия','change.patch':{'change.patch.hidden':true}}],
  ['Перенеси подкатегорию «Старое» в категорию «Новое» и покажи последствия','manage',{'change.entity':'category','change.action':'move','change.name':'Старое','change.parentName':'Новое'}],
  ['Подготовь объединение контрагента «Первый» с контрагентом «Второй» и покажи затронутые операции','manage',{'change.entity':'counterparty','change.action':'merge','change.name':'Второй','change.sourceNames':['Первый']}],
  ['Создай контрагента Алексей','create_counterparty',{'change.name':'Алексей'}],
  ['Создай правило «Р»: все будущие покупки в магазине «М» относить к категории «К»','create_rule',{'change.name':'Р','change.conditions':{'change.conditions.merchantEquals':'М','change.conditions.kind':'purchase'},'change.assignments':{'change.assignments.categoryName':'К'}}],
  ['Добавь правило «Р»: входящие переводы контрагенту «К» с описанием, содержащим «Т», относить к категории «Доход»','create_rule',{'change.name':'Р','change.conditions':{'change.conditions.counterpartyName':'К','change.conditions.descriptionContains':'Т','change.conditions.direction':'in','change.conditions.kind':'transfer_in'},'change.assignments':{'change.assignments.categoryName':'Доход'}}],
  ['Измени правило «Правило»: магазин равен «Лавка» и покажи новые совпадения','revise_rule_merchant',{'change.name':'Правило','change.merchant':'Лавка'}],
  ['Подготовь квартальный бюджет «Лимит» на категорию «Еда» с лимитом 3,45 рублей со следующего квартала с учётом возвратов','create_budget',{'change.name':'Лимит','change.categoryName':'Еда','change.amountRubles':'345','change.period':'quarter','change.applyFrom':'next','change.basis':'net'}],
 ] as const;
 for(const [text,kind,fields] of samples){const n=recognitionStructuredCatalogueNode(text);assert.equal(n?.operation,kind,text);assert.deepEqual(n?.parameters,fields,text);assert.equal(recognitionCataloguePreviewNode(text),null,text);
  const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:recognitionStructuredCataloguePreview};const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());assert.ok(s.status==='issued');
  try{const p=await compileRecognitionProposalPreview(s.source,basis,work());assert.ok(p,text);assert.deepEqual(p.plan.steps[0]!.inputs,n?.parameters,text);}finally{retireRecognitionExtractionSource(s.source);}
 }
 for(const text of ['Скрой категорию «А»','Создай подкатегорию «А» в категории «Б» и примени изменения','Переименуй категорию «А» в «Б» и покажи последствия, затем примени','Создай доходную категорию «А» и доходную категорию «Б»','Создай месячный бюджет «П» на категорию «Еда» с лимитом 10 RUB со следующего квартала с учётом возвратов','Создай правило «Р»: все прошлые покупки в магазине «М» относить к категории «К»'])assert.equal(recognitionStandaloneCatalogueCandidate(text),null,text);
});

test('implicit child creation derives one exact own quoted root role from live issued catalogue, never from text or copied evidence',async()=>{
 const text='Создай подкатегорию «Новая» в категорию «Корневая»',basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:recognitionStructuredCataloguePreview};
 const frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},id=randomUUID();
 assert.equal(recognitionStandaloneCatalogueCandidate(text)?.kind,'category_parent_role');assert.equal(recognitionStructuredCatalogueNode(text),null);
 for(const [role,exact,ambiguous,empty,allowed] of [['income',true,false,false,true],['expense',true,false,false,true],['both',true,false,false,false],['expense',false,false,false,false],['expense',true,true,false,false],['expense',true,false,true,false]] as const){
  const other=randomUUID(),categories=empty?[]:[{id,name:'Корневая',role,parentId:null},...(ambiguous?[{id:other,name:'Корневая',role:'income',parentId:null}]:[])];
  const s=issueRecognitionCatalogSource(frame,text,{catalog:{accounts:[],categories,counterparties:[]},exactNames:{accounts:new Set(),categories:new Set(exact?categories.map(c=>c.id):[]),counterparties:new Set()}},work());assert.ok(s.status==='issued');
  try{const change=resolveRecognitionStandaloneCatalogueChange(text,s.source,work());assert.equal(!!change,allowed,role+' '+exact+' '+ambiguous+' '+empty);
   assert.equal(await compileRecognitionProposalPreview(structuredClone(s.source),basis,work()),null);
   const plan=await compileRecognitionProposalPreview(s.source,basis,work());assert.equal(!!plan,allowed);if(plan){assert.deepEqual(plan.plan.steps[0]!.inputs,{'change.name':'Новая','change.parentName':'Корневая','change.role':role});assert.ok(!JSON.stringify(plan.plan).includes(id));}
  }finally{retireRecognitionExtractionSource(s.source);}assert.equal(resolveRecognitionStandaloneCatalogueChange(text,s.source,work()),null);
 }
});

test('a saved-population exact scope is disjoint from ordinary proposals and binds the whole current request',async()=>{
 const {recognitionRuleMatchPopulation:v}=await import('../src/analyzer-recognition-read-contract.ts');
 const {explicitlyRequestsRuleMatchPopulation:wants}=await import('../src/analyzer-recognition-proposal-catalog.ts');
 const base='Измени правило «Каталог»: магазин равен «Новый»';
 const e={checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1 as const,globalRevision:0,dataRevision:'1',erasureRevision:'0',accessRevision:'0',timezone:'Europe/Moscow',proposalPreview:recognitionStructuredCataloguePreview};
 assert.ok(validRecognitionProposalPreviewScope({...e,ruleMatchPopulation:v}));assert.ok(validRecognitionProposalPreviewScope(e));
 assert.equal(validRecognitionProposalPreviewScope({...e,ruleMatchPopulation:v,proposalPreview:recognitionManagementPreview}),false);
 for(const [text,allowed] of [[base,false],[base+' и покажи результат',false],[base+' и посчитай количество новых совпадений среди сохранённых операций',true],
  [base+' и покажи новые совпадения',true],[base+' и покажи новые совпадения по полной банковской выписке',false],['Отключи правило «Каталог» и покажи новые совпадения',false]] as const){
  assert.equal(wants(text),allowed,text);
  const basis={registryVersion:String(recognitionWire.registry.version),proposalPreview:recognitionStructuredCataloguePreview,ruleMatchPopulation:v},
   frame={requestId:randomUUID(),sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,{complete:true,basisDigest:frame.basisDigest,entities:[]},work());
  assert.ok(s.status==='issued');try{assert.equal(!!await compileRecognitionProposalPreview(s.source,basis,work()),allowed,text);}finally{retireRecognitionExtractionSource(s.source);}
 }
});
