/** Independent synthetic linked-operation and identity acceptance vectors. */
export function buildLinkedProposalAcceptance(){
 const variants=['baseline','conversational','structural','boundary'],scenarios=[];
 const p='answer.proposal.intent',eq=(id,path,value)=>({id,path,op:'eq',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const ref=(path,kind,name)=>({path:p+'.'+path,kind,name}),party=(path,name)=>ref(path,'counterparty',name),cat=(path,name)=>ref(path,'category',name);
 const read=(text,metric,value,selection)=>({text,status:'completed',route:'server',selection,checks:[eq('metric','answer.query.metric',metric),eq('value','answer.analysis.value',String(value)),abs('no-write','answer.proposal')]});
 const prop=(text,kind,checks=[],oracle={source:'none'})=>({text,status:'completed',route:'server',checks:[eq('kind',p+'.kind',kind),...checks],proposalOracle:oracle});
 const no=(text,code,notice=code)=>({text,status:'failed',route:'server',checks:[eq('code','result.code',code),abs('no-write','answer.proposal'),eq('notice','answer.notice.code',notice)]});
 const explain=(text,checks)=>({text,status:'explanation',route:'server',checks:[...checks,abs('no-write','answer.proposal')]});
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+variants[i],links:Array.isArray(link)?link:[link],variant:variants[i],turns});
 const patch=(id,key,value)=>eq(id,p+'.patch.'+key,value);
 for(let i=0;i<4;i++){
  const pair=[{day:'2026-03-01',labels:[21,22],amount:25000},{day:'2026-03-02',labels:[23,24],amount:15000},{day:'2026-03-03',labels:[25,26]},{day:'2026-03-04',labels:[27]}][i];
  const q=['Свяжи этот возврат с выбранной покупкой','Свяжи этот возврат с выбранной покупкой на сумму 150 рублей','Свяжи этот возврат с выбранной покупкой','Свяжи этот возврат с выбранной покупкой на сумму 100 рублей'][i];
  add('link-refund','A17-07',i,[read('Покажи операции за '+pair.day,'operation_count',pair.labels.length,pair.labels),i<2?
   prop(q,'link',[eq('refund-kind',p+'.link.kind','refund'),eq('confirmed-link',p+'.link.status','confirmed'),eq('amount',p+'.link.amountMinor',String(pair.amount)),eq('source-whole',p+'.link.sourceComponentId',null),eq('target-whole',p+'.link.targetComponentId',null)],{source:'previous_read',labels:pair.labels}):no(q,i===2?'ASSISTANT_REFUND_PAIR_REQUIRED':'ASSISTANT_CHANGE_SCOPE_REQUIRED',i===2?'ASSISTANT_REFUND_PAIR_REQUIRED':'TASK_CHANGE_SCOPE_REQUIRED')]);
  const own=i%2===0?{text:'Покажи исходящие переводы за 2026-03-05',metric:'transfers_out',label:28}:{text:'Покажи входящие переводы за 2026-03-06',metric:'transfers_in',label:29};
  add('mark-own-transfer','A17-06',i,[read(own.text,own.metric,70000,[own.label]),prop(i<2?'Этот перевод был себе':'Этот перевод был себе: подготовь исправление','operation',[patch('transfer-kind','kind','own_transfer'),patch('role','role','neutral')],{source:'previous_read',labels:[own.label]})]);
  const ownReads=[
   read('Покажи переводы с 5 по 6 марта 2026','transfers',0,[28,29]),
   read('Покажи исходящие переводы за 2026-03-05','transfers_out',70000,[28]),
   read('Покажи входящие переводы за 2026-03-06','transfers_in',70000,[29]),
   read('Покажи исходящие переводы за 2026-03-07','transfers_out',80000,[30])
  ];
  ownReads[0].checks.push(eq('grouping','answer.query.grouping','operation'));
  const ownRule='Запомни '+(i%2?'эти ':'')+'переводы по этим собственным реквизитам в обоих направлениях как правило «Собственные переводы '+(i+1)+'»';
  add('remember-own-transfer','A19-03',i,[ownReads[i],i===3?no(ownRule,'ASSISTANT_CHANGE_NEEDS_CHOICE'):prop(ownRule,'rule',[eq('create',p+'.create',true),patch('transfer-kind','assignments.kind','own_transfer'),patch('role','assignments.role','neutral'),abs('both-directions',p+'.patch.conditions.direction'),abs('no-one-account',p+'.patch.conditions.accountId')],{source:'none',references:[party('patch.conditions.bankCounterpartyId','Учебный арендодатель')],impact:[]})]);
  const source=i===3?read('Покажи исходящие переводы за 2026-03-07','transfers_out',80000,[30]):read('Покажи исходящие переводы за 2026-03-04','transfers_out',150000,[27]);
  const target=['Учебная карточка','Учебный арендодатель','Учебная карточка','Учебный получатель'][i],remember='Запомни этого получателя как контрагента «'+target+'» для будущих переводов';
  add('remember-recipient','A20-03',i,[source,i===3?no(remember,'ASSISTANT_CHANGE_NEEDS_CHOICE'):prop(remember,'rule',[eq('create',p+'.create',true),patch('direction','conditions.direction','out'),patch('transfer-kind','conditions.kind','transfer_out')],{source:'none',references:[party('patch.conditions.bankCounterpartyId','Учебный получатель'),party('patch.assignments.counterpartyId',target)],impact:[]})]);
  const who=[['Учебный получатель',1,1],['Учебный арендодатель',2,1],['Учебная карточка',0,0],['Учебный получатель',1,1]][i];
  add('counterparty-evidence','A20-05',i,[explain('Почему двум людям присвоен один контрагент «'+who[0]+'»',[contains('assigned','answer.text','отнесено операций: '+who[1]),contains('bank-identities','answer.text','банковских соответствий: '+who[2]),contains('not-identity-proof','answer.text','сверьте нужные операции')])]);
  const peer=['Учебный счёт Т-Банка','Учебный счёт Сбера','Synthetic assistant account','Учебный счёт Т-Банка'][i],n=i===0||i===3?2:0;
  add('own-account-impact','A20-08',i,[explain('Это мой счёт «'+peer+'»: как это повлияет на переводы',[contains('candidate-count','answer.text','по банковским соответствиям: '+n),contains('neutrality','answer.text','учитывается отдельно от доходов и расходов')])]);
  add('own-account-review','A20-09',i,[explain('Какие переводы можно пересмотреть по моему счёту «'+peer+'»',[contains('candidate-count','answer.text','по банковским соответствиям: '+n),contains('neutrality','answer.text','учитывается отдельно от доходов и расходов')])]);
  const sample=[['2026-10-05',2,false],['2026-10-02',1,true],['2026-11-02',10,true],['2026-11-04',11,false]][i];
  const one=read('Покажи операции за '+sample[0],'operation_count',1,[sample[1]]);
  const ruleName=i%2?'Второе правило':'Учебное правило';
  add('explain-rule-match','A19-06',i,[one,explain('Почему '+(i%2?'это ':'')+'правило «'+ruleName+'» не сработало для этой операции',[contains('condition-evidence','answer.text',sample[2]?'условия совпадают':'условия не совпадают (магазин)'),contains('manual-priority','answer.text','ручные правки')])]);
  add('explain-rule-overlap','A19-07',i,[one,explain('Почему одновременно подходят '+(i%2?'два ':'')+'правила «Учебное правило» и «Второе правило» для этой операции',[contains('first-evidence','answer.text','«Учебное правило» — '+(sample[2]?'условия совпадают':'условия не совпадают')),contains('second-evidence','answer.text','«Второе правило» — '+(sample[2]?'условия совпадают':'условия не совпадают')),contains('no-history-edit','answer.text','само по себе не меняет сохранённые операции')])]);
  const category=['Продукты','Транспорт','Связь и интернет','Еда вне дома'][i];
  const bind='Привяжи '+(i%2?'распознаваемые ':'')+'рестораны к '+(i%2?'моей ':'')+'категории «'+category+'» после подтверждения';
  add('bind-restaurant-category','A18-06',i,[prop(bind,'set_category_binding',[eq('target-key',p+'.targetKey','cafe'),eq('no-child',p+'.subcategoryId',null)],{source:'none',references:[cat('categoryId',category)],impact:[]})]);
  const undo=i%2?'Отмени последнее объединение контрагентов в этом чате':'Раздели ошибочно объединённого контрагента';
  add('undo-merge-without-receipt','A20-07',i,[no(undo,'ASSISTANT_COUNTERPARTY_SPLIT_REQUIRED')]);
 }
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-linked-proposals',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios};
}
