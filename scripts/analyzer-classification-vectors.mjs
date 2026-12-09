/** Independent queued-state and dated candidate gold. */
export function buildClassificationFixtures(){
 const vs=['baseline','conversational','structural','boundary'];
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const base=[has('queued','Распределение уже поставлено в очередь.'),has('unavailable','Общий запуск сейчас недоступен.'),has('read-only','Никаких изменений не сделано.'),{id:'no-write',path:'answer.proposal',op:'absent'},{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'}];
 const scenarios=[];
 const add=(id,link,i,q,checks=[],labels)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns:[{text:q,status:'explanation',route:'server',checks:[...base,...checks],...(labels!==undefined?{dependencySelection:labels}:{})}]});
 ['Сам распредели мои операции по категориям','Распредели категории моих операций','Классифицируй операции по категориям','Назначь категории для моих операций'].forEach((q,i)=>add('classification-start','N01',i,q,[has('button','кнопку «Распределить категории»'),has('manual','Ручные подтверждённые назначения не заменяются автоматически')]));
 [
 ['Распредели категории только за март 2026','2026-03-01','2026-03-31',[21,22]],
 ['Распредели мои операции по категориям за апрель 2026','2026-04-01','2026-04-30',[23]],
 ['Классифицируй операции по категориям с 31 марта по 1 апреля 2026','2026-03-31','2026-04-01',[22,23]],
 ['Назначь категории только за январь 2025','2025-01-01','2025-01-31',[]]
 ].forEach(([q,from,through,labels],i)=>add('classification-scope','N02',i,q,[has('period','Период: '+from+' — '+through+'.'),has('scope','Запуск распределения только по выбранному периоду недоступен.'),has('count','Операций в области возможной проверки за период: '+labels.length+'.')],labels));
 ['Что мешает запустить распределение категорий?','Почему не могу распределить категории?','Доступно ли распределение категорий?','Покажи статус распределения категорий'].forEach((q,i)=>add('classification-blocker','N14',i,q,[has('button','кнопку «Распределить категории»')]));
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-classification',corpus:'public_dev',dataSet:'standard_ledger',execution:'isolated_proposal',scenarios}];
}
