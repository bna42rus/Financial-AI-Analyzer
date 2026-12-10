// Independent exact operation identities and category paths.
export function buildContextSelectionFixtures(){
 const eq=(id,path,value)=>({id,path,op:'eq',value}),has=(id,value)=>({id,path:'answer.text',op:'contains',value}),no={id:'no-write',path:'answer.proposal',op:'absent'};
 const scenarios=[],vs=['baseline','conversational','structural','boundary'];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const read=(text,metric,from,through,total,selection,...checks)=>({text,status:'completed',route:'server',selection,checks:[eq('metric','answer.query.metric',metric),eq('from','answer.query.filter.from',from),eq('through','answer.query.filter.through',through),eq('value','answer.analysis.value',String(total)),...checks,no]});
 const unresolved=(q,from,through,total,selection)=>read(q,'unresolved',from,through,total,selection);
 const opening=(q,from,through,total,selection)=>read(q,'unresolved',from,through,total,selection,has('exact','точную выборку неопределённых операций из предыдущего отчёта'),has('no-expand','другие операции не добавлены'));
 for(const [i,[q,o,from,through,total,labels]] of [
  ['Покажи неопределённые суммы за декабрь 2026','Открой мне только непонятные операции из этого отчёта','2026-12-01','2026-12-31',70000,[20]],
  ['Покажи сумму с неопределенным финансовым смыслом с 1 по 3 декабря 2026','Покажи только эти неопределённые операции из предыдущего ответа','2026-12-01','2026-12-03',70000,[20]],
  ['Покажи неопределённые суммы за декабрь 2026','Открой операции с неопределённым смыслом из этого расчёта','2026-12-01','2026-12-31',70000,[20]],
  ['Покажи неопределённые суммы за ноябрь 2026','Открой только неопределённые операции из этого отчёта','2026-11-01','2026-11-30',0,[]]
 ].entries())add('open-exact-unresolved','N05',i,[unresolved(q,from,through,total,labels),opening(o,from,through,total,labels)]);
 const cat=(q,total,labels)=>read(q,'expenses','2026-10-01','2026-10-31',total,labels);
 const ask=q=>({text:q,status:'ambiguous',route:'server',checks:[eq('mode','answer.mode','clarification'),has('food','Еда вне дома / Кафе'),has('leisure','Развлечения и хобби / Кафе'),has('choice','Укажите полный путь категории'),no]});
 const first='Покажи расходы по категории «Еда вне дома / Кафе» за октябрь 2026',second='Покажи расходы по категории «Развлечения и хобби / Кафе» за октябрь 2026';
 add('duplicate-category-correction','A22-04',0,[cat(first,100000,[4]),ask('Я говорил про другую категорию Кафе.'),cat('Я имел в виду категорию «Развлечения и хобби / Кафе»',60000,[2])]);
 add('duplicate-category-correction','A22-04',1,[cat(second,60000,[2]),ask('Я говорила про другую категорию «Кафе»'),cat('Я имела в виду категорию «Еда вне дома / Кафе»',100000,[4])]);
 add('duplicate-category-correction','A22-04',2,[cat(first,100000,[4]),cat('Не та категория, нужна категория «Развлечения и хобби / Кафе»',60000,[2])]);
 add('duplicate-category-correction','A22-04',3,[cat(second,60000,[2]),ask('Выбери другую категорию «Кафе»')]);
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-context-selection',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
