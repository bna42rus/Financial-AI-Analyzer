/** Independent public proposal vectors, isolated PostgreSQL only. */
export function buildProposalAcceptance(){
 const variants=['baseline','conversational','structural','boundary'],ops=[],entities=[];
 const p='answer.proposal.intent',eq=(id,path,value)=>({id,path,op:'eq',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value}),len=(id,path,value)=>({id,path,op:'length',value});
 const ref=(path,kind,name)=>({path:p+'.'+path,kind,name});
 const cat=(path,name)=>ref(path,'category',name),party=(path,name)=>ref(path,'counterparty',name),rule=(path,name)=>ref(path,'rule',name);
 const read=(text,metric,value,selection)=>({text,status:'completed',route:'server',selection,checks:[eq('metric','answer.query.metric',metric),eq('value','answer.analysis.value',String(value)),abs('no-write','answer.proposal')]});
 const prop=(text,kind,checks=[],oracle={source:'none'})=>({text,status:'completed',route:'server',checks:[eq('kind',p+'.kind',kind),...checks],proposalOracle:oracle});
 const no=(text,code)=>({text,status:'failed',route:'server',checks:[eq('code','result.code',code),abs('no-write','answer.proposal'),eq('notice','answer.notice.code',code)]});
 const explain=(text,checks)=>({text,status:'explanation',route:'server',checks:[...checks,abs('no-write','answer.proposal')]});
 const add=(out,id,link,i,turns)=>out.push({id:id+'-'+variants[i],links:Array.isArray(link)?link:[link],variant:variants[i],turns});
 // Frozen labels match the independently specified S-A ledger. Exclude phone
 // rows 8/15 in this disposable fixture; all other source amounts stay fixed.
 const scopes=[
 {query:'Покажи расходы по категории «Такси» за октябрь 2026',labels:[2],total:60000},
 {query:'Покажи расходы по категории «Такси» за ноябрь 2026',labels:[11],total:90000},
 {query:'Покажи расходы по категории «Еда вне дома» с 1 октября по 30 ноября 2026',labels:[4,16],total:220000},
 {query:'Покажи расходы по категории «Транспорт» с 1 октября по 30 ноября 2026',labels:[2,11],total:150000}
 ];
 const scoped=(s,text,checks,refs=[],impact=s.labels)=>prop(text,s.labels.length===1?'operation':'bulk_operations',checks,{source:'previous_read',labels:s.labels,impact,...(refs.length?{references:refs}:{})});
 const patch=(id,key,value)=>eq(id,p+'.patch.'+key,value);
 const initial=s=>read(s.query,'expenses',s.total,s.labels);
 for(let i=0;i<4;i++){
  const s=scopes[i],name=['Кафе: разовая проверка','Комментарий, сохраняемый буквально','Два кафе — проверено','Такси: 0,01 ₽, без новых правил'][i];
  const comment=['Добавь этим операциям комментарий','Добавь выбранным операциям комментарий','Добавь выбранным операциям комментарий','Добавь этим операциям комментарий'][i]+' «'+name+'»';
  add(ops,'scoped-comment','A17-02',i,[initial(s),scoped(s,comment,[patch('comment','comment',name)])]);
  const exclude=i%2?'Исключи из аналитики только операции этого ответа':'Исключи эти операции из аналитики';
  add(ops,'scoped-exclude','A17-03',i,[initial(s),scoped(s,exclude,[patch('inclusion','analyticsOverride','exclude')])]);
  const excluded=[{query:'Покажи расходы, исключенные из аналитики за октябрь 2026',labels:[8],total:50000},{query:'Найди расходы, исключенные из аналитики за ноябрь 2026',labels:[15],total:50000},{query:'Сколько расходов исключено из аналитики?',labels:[8,15],total:100000},{query:'Покажи расходы, исключенные из аналитики с 1 октября по 30 ноября 2026',labels:[8,15],total:100000}][i];
  const restore=['Верни их в аналитику','Включи эти операции в аналитику','Верни эти операции в аналитику','Сними исключение с этих операций'][i];
  add(ops,'scoped-restore','A17-04',i,[initial(excluded),scoped(excluded,restore,[patch('inclusion','analyticsOverride',i===3?'default':'include')])]);
  add(ops,'scoped-mark','A17-05',i,[initial(s),scoped(s,i%2?'Пометь найденные операции для проверки':'Пометь эти операции для проверки',[patch('review','reviewRequested',true)])]);
  const catTarget=i===1?'Рестораны и кафе':'Продукты';
  if(i<3)add(ops,'purchase-category','A17-01',i,[initial(s),scoped(s,'Этим покупкам поставь категорию «'+catTarget+'»',[...(i===1?[]:[patch('root-only','subcategoryId',null)])],i===1?[cat('patch.categoryId','Еда вне дома'),cat('patch.subcategoryId','Еда вне дома / Рестораны и кафе')]:[cat('patch.categoryId','Продукты')])]);
  else add(ops,'purchase-category','A17-01',i,[read('Покажи расходы по категории «Продукты» за ноябрь 2026','expenses',460000,[10,12,13]),no('Этим покупкам поставь категорию «Такси»','ASSISTANT_CHANGE_NEEDS_CHOICE')]);
  const splits=[{day:'2026-10-05',label:2,total:600,a:200,b:400},{day:'2026-11-04',label:11,total:900,a:300,b:600},{day:'2026-10-11',label:4,total:1000,a:999,b:1},{day:'2026-12-02',label:19,total:300,a:299,b:0.99}][i];
  const split='Раздели эту покупку: «Продукты» — '+String(splits.a).replace('.',',')+' рублей; «Еда вне дома» — '+String(splits.b).replace('.',',')+' рублей';
  add(ops,'split-purchase','A17-08',i,[read('Покажи операции за '+splits.day,'operation_count',1,[splits.label]),i===3?no(split,'ASSISTANT_SPLIT_SUM_MISMATCH'):prop(split,'components',[len('parts',p+'.parts',2),eq('part-a',p+'.parts.0.amountMinor',String(-splits.a*100)),eq('part-b',p+'.parts.1.amountMinor',String(-splits.b*100)),eq('part-a-role',p+'.parts.0.role','expense'),eq('part-b-role',p+'.parts.1.role','expense')],{source:'previous_read',labels:[splits.label],impact:[splits.label],references:[cat('parts.0.categoryId','Продукты'),cat('parts.1.categoryId','Еда вне дома')]})]);
  add(ops,'explain-preview','A17-09',i,[initial(s),scoped(s,comment,[patch('comment','comment',name)]),explain('Покажи, какие операции изменятся, прежде чем сохранять',[contains('impact-count','answer.text','затронет '+s.labels.length+' операций')])]);
  // Explicit empty and mixed scopes are negative controls, not synthetic
  // successes disguised as the intended financial change.
  const undo=i%2?'Отмени последнее подтверждённое изменение в этом чате':'Отмени последнее подтверждённое изменение';
  add(ops,'undo-without-confirmation','A17-10',i,[initial(s),scoped(s,comment,[patch('comment','comment',name)]),no(undo,'ASSISTANT_CHAT_UNDO_UNAVAILABLE')]);
  const shop=[{day:'2026-10-02',label:1,merchant:'Магазин A'},{day:'2026-10-08',label:3,merchant:'Магазин B'},{day:'2026-10-11',label:4,merchant:'Кафе D'},{day:'2026-11-04',label:11,merchant:'Такси C'}][i];
  const selection=read('Покажи операции за '+shop.day,'operation_count',1,[shop.label]);
  add(ops,'future-selected-shop','A19-01',i,[selection,prop('Все будущие покупки в этом магазине относить к категории «Продукты»','rule',[eq('new',p+'.create',true),patch('shop','conditions.merchantEquals',shop.merchant),patch('purchase','conditions.kind','purchase')],{source:'none',references:[cat('patch.assignments.categoryId','Продукты')],impact:[]})]);
  const assignment=read('Покажи исходящие переводы за декабрь 2026','transfers_out',70000,[20]);
  const target=['Учебный получатель','Учебный арендодатель','Учебная карточка','Учебный получатель'][i];
  add(ops,'transfer-counterparty','A20-02',i,[assignment,prop((i%2?'Привяжи эти переводы':'Привяжи выбранные переводы')+' к контрагенту «'+target+'»','operation',[],{source:'previous_read',labels:[20],references:[party('patch.counterpartyId',target)]})]);
  const testName=['Учебное правило','Второе правило','Правило связи','Учебное правило'][i];
  const ruleScope=[
   {query:'Покажи расходы за октябрь 2026',total:560000,labels:[1,2,3,4],matching:[1]},
   {query:'Покажи расходы за ноябрь 2026',total:690000,labels:[10,11,12,13,16,17],matching:[10]},
   {query:'Сколько расходов исключено из аналитики?',total:100000,labels:[8,15],matching:[8,15]},
   {...s,matching:[]}
  ][i];
  const applyText=i%2?'Примени правило «'+testName+'» к этим операциям':'Покажи, на какие из этих операций сработает правило «'+testName+'»';
  add(ops,'apply-rule-preview','A19-05',i,[initial(ruleScope),ruleScope.matching.length?
   prop(applyText,'apply_rules',[contains('matched-count','answer.proposal.description.1','соответствуют '+ruleScope.matching.length)],{source:'previous_read',labels:ruleScope.matching,references:[rule('ruleId',testName)]}):no(applyText,'ASSISTANT_RULE_NO_MATCH')]);
  const categoryName=['Учебные расходы','Учебные доходы','Учебная категория 3','Покупки 0,01'][i],role=i===1?'income':'expense';
  add(entities,'create-category','A18-01',i,[prop('Создай '+(role==='income'?'доходную':'расходную')+' категорию «'+categoryName+'»','category',[eq('create',p+'.create',true),patch('name','name',categoryName),patch('role','role',role),patch('no-parent','parentId',null),patch('visible','hidden',false)],{source:'none',impact:[]})]);
  const parent=['Продукты','Транспорт','Еда вне дома','Зарплата'][i],child=['Сухие продукты','Поездки','Кофе с собой','Учебная премия'][i];
  add(entities,'create-child','A18-02',i,[prop((i%2?'Создай':'Добавь')+' подкатегорию «'+child+'» в категорию «'+parent+'»','category',[eq('create',p+'.create',true),patch('name','name',child),patch('inherited-role','role',i===3?'income':'expense')],{source:'none',references:[cat('patch.parentId',parent)],impact:[]})]);
  const old=['Продукты','Транспорт','Еда вне дома','Связь и интернет'][i],rename=['Продуктовый бюджет','Поездки и транспорт','Кафе и рестораны','Связь'][i];
  add(entities,'rename-category','A18-03',i,[prop('Переименуй категорию «'+old+'» в «'+rename+'»','category',[patch('name','name',rename),abs('not-create',p+'.create')],{source:'none',references:[cat('id',old)]})]);
  const leaf=['Продукты / Магазины','Транспорт / Такси','Еда вне дома / Рестораны и кафе','Связь и интернет / Мобильная связь'][i];
  add(entities,'hide-child','A18-07',i,[prop('Покажи, что изменится, если скрыть подкатегорию «'+leaf+'»','category',[patch('hidden','hidden',true)],{source:'none',references:[cat('id',leaf)]})]);
  const moveParent=['Еда вне дома','Продукты','Транспорт','Продукты'][i];
  add(entities,'move-child','A18-09',i,[prop('Перенеси подкатегорию «'+leaf+'» в категорию «'+moveParent+'» и покажи последствия','migrate_category',[eq('role',p+'.role','expense')],{source:'none',references:[cat('id',leaf),cat('parentId',moveParent)]})]);
  const removal=[['категории','Транспорт',3],['подкатегории','Рестораны и кафе',2],['категории','Связь и интернет',2],['категории','Зарплата',2]][i];
  add(entities,'inspect-category-removal','A18-08',i,[explain('Какие операции потеряют категорию при удалении '+removal[0]+' «'+removal[1]+'»',[contains('impact','answer.text','изменятся назначения в '+removal[2]+' операциях')])]);
  const partyName=['Арендодатель А','Учебный курьер','Новый получатель 3','Иван'][i];
  add(entities,'create-party','A20-01',i,[prop('Создай контрагента '+(i===3?partyName:'«'+partyName+'»'),'counterparty',[eq('create',p+'.create',true),patch('name','name',partyName),patch('state','state','registered'),patch('not-own','isSelf',false)],{source:'none',impact:[]})]);
  const parties=['Учебный получатель','Учебный арендодатель','Учебная карточка','Учебный получатель'],oldParty=parties[i],newParty=['Получатель новый','Аренда офиса','Карточка друга','Получатель 0'][i];
  add(entities,'rename-party','A20-04',i,[prop('Переименуй контрагента «'+oldParty+'» в «'+newParty+'»','counterparty',[patch('name','name',newParty),abs('not-create',p+'.create')],{source:'none',references:[party('id',oldParty)]})]);
  const mergeTarget=['Учебная карточка','Учебный получатель','Учебный арендодатель','Учебный арендодатель'][i];
  add(entities,'merge-party','A20-06',i,[prop((i%2?'Объедини контрагента':'Подготовь объединение контрагента')+' «'+oldParty+'» '+(i%2?'в контрагента':'с контрагентом')+' «'+mergeTarget+'» и покажи затронутые операции','merge_counterparties',[len('single-source',p+'.sourceIds',1)],{source:'none',references:[party('id',mergeTarget),party('sourceIds.0',oldParty)]})]);
  const futureName=['Покупки A','Покупки B','Кафе D на будущее','Такси C на будущее'][i],merchant=['Магазин A','Магазин B','Кафе D','Такси C'][i];
  add(entities,'future-rule',['A19-04','N13'],i,[prop('Создай правило «'+futureName+'»: все будущие покупки в магазине «'+merchant+'» относить к категории «Продукты»','rule',[eq('create',p+'.create',true),patch('name','name',futureName),patch('merchant','conditions.merchantEquals',merchant),patch('purchase','conditions.kind','purchase'),contains('no-history','answer.proposal.description.0','Сохранённые операции не меняются')],{source:'none',references:[cat('patch.assignments.categoryId','Продукты')],impact:[]})]);
  const rentName=['Аренда: будущие платежи','Платежи собственнику','Аренда офиса','Аренда с точным текстом'][i],description=['аренда','плата за помещение','офис','аренда 12/2026'][i],recipient=['Учебный арендодатель','Учебный получатель','Учебная карточка','Учебный арендодатель'][i];
  add(entities,'description-rule',['A19-02','A19-10'],i,[prop('Создай правило «'+rentName+'»: исходящие переводы контрагенту «'+recipient+'» с описанием, содержащим «'+description+'», относить к категории «Продукты»','rule',[eq('create',p+'.create',true),patch('description','conditions.descriptionContains',description),patch('direction','conditions.direction','out'),patch('transfer-kind','conditions.kind','transfer_out'),contains('human-description','answer.proposal.description.1','Описание содержит')],{source:'none',references:[party('patch.conditions.counterpartyId',recipient),cat('patch.assignments.categoryId','Продукты')],impact:[]})]);
  const reviseMerchant=['Такси C','Кафе D','Магазин B','Неизвестный магазин'][i],newCount=[3,2,2,0][i];
  add(entities,'revise-rule','A19-08',i,[prop('Измени правило «'+testName+'»: магазин равен «'+reviseMerchant+'» и покажи новые совпадения','rule',[patch('new-merchant','conditions.merchantEquals',reviseMerchant),patch('unchanged-kind','conditions.kind','purchase'),contains('new-count','answer.proposal.description.1','Новых совпадений в сохранённых операциях — '+newCount)],{source:'none',references:[rule('id',testName),cat('patch.assignments.categoryId','Продукты')],impact:[]})]);
  add(entities,'toggle-rule','A19-09',i,[prop((i===3?'Включи':'Отключи')+' правило «'+testName+'»','rule',[patch('enabled','enabled',i===3),patch('name','name',testName),contains('history-preserved','answer.proposal.description.0','Уже сохранённые операции останутся прежними')],{source:'none',references:[rule('id',testName)],impact:[]})]);
 }
 return [
 {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-operation-proposals',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios:ops},
 {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-entity-proposals',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios:entities}
 ];
}
