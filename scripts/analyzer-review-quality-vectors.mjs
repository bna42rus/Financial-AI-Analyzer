// Frozen isolated April observations. Numerical gold uses declared amounts,
// not the finance engine. Includes overlapping reasons and excluded parts.
export function buildReviewQualityFixtures(){
 const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const review=(text,n,total,included,excluded,unresolved,...checks)=>exp(text,has('count','Уникальных операций на проверку: '+n+'.'),has('total','Сумма на проверку: '+fmt(total)),has('included','Включённых в аналитику частей: '+fmt(included)),has('excluded','Исключённых частей: '+fmt(excluded)),has('unresolved','Неопределённые части в расчётной области: '+fmt(unresolved)),has('overlap','итог по причинам не складывается'),has('coverage','Пустая очередь не доказывает полноту выписок.'),...checks);
 const all=(text,...checks)=>review(text,6,2700,2100,600,1400,...checks);
 const t=(text)=>review(text,4,2000,1400,600,1000);
 const s=(text)=>review(text,2,700,700,0,400);
 const empty=(text)=>review(text,0,0,0,0,0);
 add('review-amounts','A06-06',0,[all('Какие суммы требуют моего решения за апрель 2026',has('duplicate','возможный дубль: 2 оп., '+fmt(400)),has('manual','отмечено пользователем: 6 оп., '+fmt(2700)))]);
 add('review-amounts','A06-06',1,[all('Сколько денег в операциях на проверку за апрель 2026'),t('А только по Т-Банку')]);
 add('review-amounts','A06-06',2,[review('Покажи операции с причинами проверки и суммами с 1 по 3 апреля 2026',3,1400,1400,0,1000)]);
 add('review-amounts','A06-06',3,[empty('Какие операции требуют моего решения за январь 2025')]);
 add('review-queue','N04',0,[all('Что ещё надо разобрать и на какую сумму за апрель 2026',has('manual','отмечено пользователем: 6 оп., '+fmt(2700)))]);
 add('review-queue','N04',1,[all('Сколько операций осталось на проверку за апрель 2026'),s('А теперь только по Сберу')]);
 add('review-queue','N04',2,[review('Покажи очередь проверки без двойного подсчёта с 2 по 5 апреля 2026',4,1100,1100,0,400,has('duplicate','возможный дубль: 2 оп., '+fmt(400)))]);
 add('review-queue','N04',3,[empty('Покажи суммы по причинам проверки за январь 2025')]);
 const reliable=(text,expense,income,unresolved,assigned,count,...checks)=>exp(text,has('expenses','Чистые расходы по сохранённым назначениям: '+fmt(expense)),has('income','Доходы по сохранённым назначениям: '+fmt(income)),has('unknown','Неопределённые части в расчётной области: '+fmt(unresolved)),has('assigned','Учтённые доходные и расходные части операций с причинами проверки (по модулю): '+fmt(assigned)),has('count','Операций на проверку в выбранной области: '+count+'.'),has('coverage','Покрытие заявленными сверенными интервалами не подтверждено.'),has('no-add','их нельзя целиком прибавлять к расходам'),...checks);
 add('reliability','A06-10',0,[reliable('Могу ли я доверять итогу, если часть операций ещё не разобрана за апрель 2026',1200,0,1400,700,6)]);
 add('reliability','A06-10',1,[reliable('Насколько достоверен итог расходов и доходов за апрель 2026',1200,0,1400,700,6),reliable('А только по Т-Банку',400,0,1000,400,4)]);
 add('reliability','A06-10',2,[reliable('Покажи учтённые и неопределённые суммы отдельно с 4 по 6 апреля 2026',800,0,400,300,2)]);
 add('reliability','A06-10',3,[reliable('Можно ли считать отчёт полным за январь 2025',0,0,0,0,0)]);
 const duplicate=(text,n,total,...checks)=>exp(text,has('count','Операций с признаком возможного дубля: '+n+'.'),has('total','Сумма кандидатов: '+fmt(total)),has('not-proof','не является доказательством'),has('no-merge','Ничего не объединено и не удалено.'),...checks);
 add('duplicate-review','A06-04',0,[duplicate('Почему здесь две похожие операции за апрель 2026',2,400,has('first','2026-04-02 Учебный повтор: '+fmt(200)),has('second','2026-04-03 Учебный повтор: '+fmt(200)))]);
 add('duplicate-review','A06-04',1,[duplicate('Покажи возможные дубли и причины проверки за апрель 2026',2,400),duplicate('А только по Сберу',0,0)]);
 add('duplicate-review','A06-04',2,[duplicate('Найди операции с признаком возможного дубля с 2 по 2 апреля 2026',1,200)]);
 add('duplicate-review','A06-04',3,[duplicate('Есть ли возможные дубли за январь 2025',0,0)]);
 const gaps=(text,n,from,through,...checks)=>exp(text,has('days','подтверждено дней 0 из '+n+'.'),has('range','Непроверенные интервалы: '+from+' — '+through),has('not-missing','Пропуски не означают отсутствие операций или потерянные файлы.'),...checks);
 add('statement-quality','A06-07',0,[gaps('Есть ли дни или счета, по которым могла отсутствовать выписка за апрель 2026',30,'2026-04-01','2026-04-30')]);
 add('statement-quality','A06-07',1,[gaps('Покажи возможные пробелы в выписках за апрель 2026',30,'2026-04-01','2026-04-30'),gaps('А только по Т-Банку',30,'2026-04-01','2026-04-30')]);
 add('statement-quality','A06-07',2,[gaps('Найди непроверенные дни по счетам с 1 по 7 апреля 2026',7,'2026-04-01','2026-04-07')]);
 add('statement-quality','A06-07',3,[gaps('Проверь, где полнота выписок не подтверждена за январь 2025',31,'2025-01-01','2025-01-31')]);
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-review-quality',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
