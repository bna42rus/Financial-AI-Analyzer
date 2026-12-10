// Independent exact operation labels and historical rename date.
export function buildCatalogAnalysisFixtures(){
 const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,dependencySelection,...checks)=>({text,status:'explanation',route:'server',dependencySelection,checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,has('read-only','Никаких изменений не сделано.'),{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const add=(id,link,i,t)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns:[t]});
 const rename=(q,labels,a,b,c)=>exp(q,labels,has('rename','подтверждённое переименование «Учебный старый получатель» → «Учебный новый получатель», дата 2026-03-05'),has('stable','по одному сохранённому идентификатору контрагента'),has('before','До даты переименования: '+fmt(a)),has('after','После даты переименования: '+fmt(b)),has('boundary','В день переименования (отдельно): '+fmt(c)));
 add('party-rename-history','A04-09',0,rename('Сколько переводил контрагенту «Учебный новый получатель» до и после изменения его имени за март 2026',[21,22,23],1500,2000,500));
 add('party-rename-history','A04-09',1,rename('Сравни исходящие переводы контрагенту «Учебный новый получатель» до и после переименования за март 2026',[21,22,23],1500,2000,500));
 add('party-rename-history','A04-09',2,rename('Покажи исходящие переводы контрагенту «Учебный новый получатель» до и после переименования с 5 по 9 марта 2026',[22,23],0,2000,500));
 add('party-rename-history','A04-09',3,exp('Сколько я переводил контрагенту «Учебная карточка» до и после переименования за март 2026',[],has('missing','Подтверждённой даты переименования этой карточки нет.'),has('no-guess','По похожим названиям границу сравнения не определяю.')));
 const structure=(q,labels,roots,unknown,...checks)=>exp(q,labels,has('project','Проект структуры расходных категорий.'),has('root-count','Используемые корневые категории: '+roots+'.'),has('duplicates','Такси'),has('path','Транспорт / Такси'),has('unknown','Неразмеченные расходные операции: '+unknown),has('preserve','Сохранить существующие идентификаторы и полные пути'),...checks);
 add('category-structure','N08',0,structure('Предложи новую структуру категорий за октябрь 2026',[1,2,3,4],3,0,has('food','Продукты: '+fmt(4000)),has('no-merge','не объединять автоматически')));
 add('category-structure','N08',1,structure('Предложи более удобную структуру моих категорий за ноябрь 2026',[10,11,12,13,16,17],3,1,has('food','Продукты: '+fmt(4600))));
 add('category-structure','N08',2,structure('Покажи проект новой структуры категорий с 1 по 5 октября 2026',[1,2],2,0));
 add('category-structure','N08',3,structure('Как улучшить мою структуру категорий за январь 2025',[],0,0,has('empty','Нет наблюдаемых корневых категорий.')));
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-catalog-analysis',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
