/** Independent fixed history and scenario costs; no comparison for missing history. */
export function buildTransportFixtures(){
 const vs=['baseline','conversational','structural','boundary'];
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const scenarios=[
  ['Сравни покупку машины за 600000 рублей и мои нынешние расходы на транспорт за 12 месяцев, расходы на машину в месяц 10000 рублей; история за октябрь 2026','720\u00a0000,00 ₽','600,00 ₽','7\u00a0200,00 ₽','712\u00a0800,00 ₽',[2]],
  ['Сравни покупку машины за 120000 рублей и мои нынешние расходы на транспорт за 6 месяцев; расходы на машину в месяц 2500 рублей; история за ноябрь 2026','135\u00a0000,00 ₽','900,00 ₽','5\u00a0400,00 ₽','129\u00a0600,00 ₽',[11]],
  ['Сравни покупку машины за 100000 рублей и мои нынешние расходы на транспорт за 3 месяца; расходы на машину в месяц 3000 рублей; период истории с 1 октября по 30 ноября 2026','109\u00a0000,00 ₽','1\u00a0500,00 ₽','2\u00a0250,00 ₽','106\u00a0750,00 ₽',[2,11]],
  ['Сравни покупку машины за 50000 рублей и мои нынешние расходы на транспорт за 1 месяц, расходы на машину в месяц 0 рублей; история за январь 2025','50\u00a0000,00 ₽',null,null,null,[]]
 ].map(([text,car,actual,projected,delta,labels],i)=>({id:'transport-ownership-'+vs[i],links:['A15-05'],variant:vs[i],turns:[{text,status:'explanation',route:'server',dependencySelection:labels,checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},has('car','составят '+car),...(actual?[has('actual','учтено '+actual),has('projection','получится '+projected),has('difference','машина минус текущий транспорт): '+delta)]:[has('missing','В выбранном периоде нет операций категории «Транспорт» для сравнения.')]),has('limitation','не полная стоимость владения'),has('coverage','незагруженные операции не считаю нулём'),{id:'no-write',path:'answer.proposal',op:'absent'}]}]}));
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-transport-ownership',corpus:'public_dev',dataSet:'standard_ledger',execution:'isolated_proposal',scenarios}];
}
