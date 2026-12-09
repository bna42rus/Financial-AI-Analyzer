// Independent frozen S-A expectations; no product imports.
export function buildContextFixture(){
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),eq=(id,path,value)=>({id,path,op:'eq',value});
 const noWrite={id:'no-write',path:'answer.proposal',op:'absent'};
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[eq('mode','answer.mode','deterministic'),...checks,noWrite]});
 const clar=(text,value)=>({text,status:'ambiguous',route:'server',checks:[eq('mode','answer.mode','clarification'),has('clarification',value),noWrite]});
 const money=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const median=(text,amount,above,count,sum)=>exp(text,has('median','Медианный чек: '+money(amount)),has('count','Покупок строго дороже: '+above+' из '+count+'.'),has('sum','Их сумма до возвратов: '+money(sum)));
 const top=(text,net,gross,remaining,count,refund=0)=>exp(text,has('original','Исходные чистые расходы: '+money(net)),has('count','Исключаем покупок: '+count+'.'),has('gross','Их валовая сумма: '+money(gross)),has('refund','Связанные уменьшения расходов в выбранном периоде: '+money(refund)),has('remaining','Чистые расходы без них: '+money(remaining)));
 const freq=(text,n,m,a,b,delta)=>exp(text,has('counts','Покупок: '+n+' → '+m+'.'),has('totals','Сумма покупок до возвратов: '+money(a)+' → '+money(b)),has('delta','Изменение: '+(delta<0?'−'+money(-delta):money(delta))));
 const merchant=text=>exp(text,has('matches','Магазинов с ростом чистых расходов и снижением числа покупок: 0.'));
 const total=(text,value)=>({text,status:'completed',route:'server',checks:[eq('metric','answer.query.metric','expenses'),eq('total','answer.analysis.value',String(value)),noWrite]});
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-purchase-context',dataSet:'standard_ledger',corpus:'public_dev',scenarios:[
  {id:'median-period-category-bank',links:['N20'],variant:'conversational',turns:[
   median('Какие покупки дороже медианного чека за октябрь 2026',1000,2,5,4000),
   median('А теперь за ноябрь',1050,3,6,6200),
   median('А только по продуктам?',2500,1,2,3000),
   median('А теперь только по Т-Банку',3000,0,1,0),
   median('По всем банкам',2500,1,2,3000),
   median('А теперь за декабрь',800,0,1,0),
   total('А теперь покажи расходы за октябрь 2026',610000),
   total('А теперь за ноябрь',740000)
  ]},
  {id:'top-three-period-compare',links:['N21'],variant:'conversational',turns:[
   top('Посчитай расходы без трёх самых дорогих покупок за октябрь 2026',6100,5000,1100,3),
   top('А теперь за ноябрь',7400,6200,1200,3),
   exp('Сравни полученный результат с декабрём',has('first','Чистые расходы без них: 1\u00a0200,00 ₽'),has('second','Чистые расходы без них: 0,00 ₽'),has('delta','Разница второго результата относительно первого: −1\u00a0200,00 ₽')),
   clar('А теперь за октябрь','Уточните, какой период изменить'),
   exp('Замени базовый период на октябрь 2026',has('first','Чистые расходы без них: 1\u00a0100,00 ₽'),has('second','Чистые расходы без них: 0,00 ₽'),has('delta','Разница второго результата относительно первого: −1\u00a0100,00 ₽'))
  ]},
  {id:'frequency-retains-scope',links:['N60'],variant:'structural',turns:[
   freq('Сравни влияние количества покупок и среднего чека на расходы за октябрь 2026 и за ноябрь 2026',5,6,6100,7800,1700),
   freq('А только по продуктам',2,2,4000,5000,1000),
   freq('Замени целевой период на декабрь 2026',2,1,4000,800,-3200),
   freq('По всем категориям',5,2,6100,1100,-5000)
  ]},
  {id:'merchant-pair-choice',links:['N16'],variant:'boundary',turns:[
   merchant('В каких магазинах траты выросли, а покупок стало меньше за октябрь 2026 и за ноябрь 2026'),
   merchant('А теперь по Т-Банку'),
   clar('А теперь за декабрь','Уточните, какой период изменить'),
   merchant('Замени целевой период на декабрь 2026'),
   merchant('По всем банкам')
  ]},
  {id:'median-to-frequency',links:['N20','N60'],variant:'structural',turns:[
   median('Покажи покупки дороже медианы покупок за октябрь 2026',1000,2,5,4000),
   exp('Сравни результат с ноябрём',has('first','Медианный чек: 1\u00a0000,00 ₽'),has('second','Медианный чек: 1\u00a0050,00 ₽'),has('delta','Разница медианных чеков: 50,00 ₽')),
   freq('Почему так сильно выросли расходы?',5,6,6100,7800,1700),
   freq('А только по продуктам?',2,2,4000,5000,1000)
  ]},
  {id:'context-error-preservation',links:['N20'],variant:'boundary',turns:[
   median('Найди покупки строго дороже медианного чека за октябрь 2026',1000,2,5,4000),
   clar('А только по категории «Неизвестная учебная категория»','Не удалось однозначно определить категорию'),
   median('А теперь за ноябрь',1050,3,6,6200),
   median('А теперь за октябрь; только по продуктам',2000,1,2,2400),
   median('По всем категориям',1000,2,5,4000)
  ]}
 ]};
}
