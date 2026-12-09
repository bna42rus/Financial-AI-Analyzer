/** Fixed S-A ledger gold; no production calculation imports. */
export function buildScopedLedgerAcceptance(){
 const variants=['baseline','conversational','structural','boundary'];
 const scopes=[
  {from:'2026-10-01',through:'2026-10-31',period:'за октябрь 2026'},
  {from:'2026-11-01',through:'2026-11-30',period:'за ноябрь 2026'},
  {from:'2026-10-01',through:'2026-11-30',period:'с 1 октября по 30 ноября 2026'},
  {from:'2025-01-01',through:'2025-01-31',period:'за январь 2025'}
 ];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'});
 const query='answer.query.',filter=query+'filter.',scenarios=[];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+variants[i],links:[link],variant:variants[i],turns});
 const read=(text,scope,metric,group,total,selection,extra)=>({text,status:'completed',route:'server',selection,checks:[
  eq('metric',query+'metric',metric),eq('from',filter+'from',scope.from),eq('through',filter+'through',scope.through),
  eq('group',query+'grouping',group),eq('value','answer.analysis.value',String(total)),...extra,abs('no-write','answer.proposal')
 ]});
 // Ledger S-A fixed facts. Independent labels and amounts, not engine imports.
 const food=[
  {label:1,day:'2026-10-02',bank:'tbank',amount:240000},
  {label:3,day:'2026-10-08',bank:'sber',amount:160000},
  {label:10,day:'2026-11-02',bank:'tbank',amount:300000},
  {label:12,day:'2026-11-06',bank:'sber',amount:200000},
  {label:18,day:'2026-12-01',bank:'tbank',amount:80000},
 ];
 const intersections=[
  ['Покажи расходы по категории «Продукты» по Т-Банку за октябрь 2026 строго дороже 1000 рублей',0,'tbank',100000],
  ['Посчитай траты по Сберу на продукты дороже 1600 рублей за ноябрь 2026',1,'sber',160000],
  ['Покажи расходы с 1 октября по 30 ноября 2026 в категории «Продукты» по Т-Банку больше 2000 рублей',2,'tbank',200000],
  ['Посчитай расходы по категории «Продукты» по Т-Банку строго больше 3000 рублей за ноябрь 2026',1,'tbank',300000],
 ];
 for(let i=0;i<4;i++){
  const [q,index,bank,threshold]=intersections[i],scope=scopes[index];
  const rows=food.filter(r=>r.day>=scope.from&&r.day<=scope.through&&r.bank===bank&&r.amount>threshold);
  add('bank-category-strict-amount','A04-08',i,[read(q,scope,'expenses','none',rows.reduce((n,r)=>n+r.amount,0),rows.map(r=>r.label),[
   eq('bank',filter+'bankId',bank),len('category-count',filter+'categoryIds',1),eq('strict-threshold',filter+'amountFrom',String(threshold+1))
  ])]);
  const s=scopes[i],p=s.period;
  add('excluded-expense-period','A01-09',i,[read([
   'Сколько расходов исключено из аналитики ','Покажи расходы, исключенные из аналитики ','Посчитай расходы исключенные из аналитики ','Найди расходы, исключенные из аналитики '
  ][i]+p,s,'expenses','none',0,[],[eq('inclusion',filter+'inclusion','excluded'),eq('include-excluded',filter+'includeExcluded',true)])]);
  add('unlinked-refund-period','A06-05',i,[read([
   'Какие возвраты ещё не связаны с покупками ','Покажи возвраты, не привязанные к покупкам ','Найди возвраты без связи ','Какие возвраты ещё не связаны с покупками '
  ][i]+p,s,'operation_count','operation',0,[],[eq('refund-kind',filter+'kind','refund'),eq('refund-remainder',filter+'refundRemainder',true)])]);
  add('category-without-child-period','A03-09',i,[read([
   'Найди расходы, у которых есть категория, но нет подкатегории ','Покажи расходы, у которых есть категория, но нет подкатегории ','Какие расходы, у которых есть категория, но нет подкатегории ','Покажи расходы, есть категория, но нет подкатегории '
  ][i]+p,s,'expenses','operation',0,[],[eq('no-subcategory',filter+'noSubcategory',true),eq('has-category',filter+'uncategorized',false)])]);
 }
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-scoped-conditions',dataSet:'standard_ledger',corpus:'public_dev',scenarios};
}
