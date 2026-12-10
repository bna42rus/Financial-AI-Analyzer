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
 scenarios.push(...extraScenarios());
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-review-quality',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}

function extraScenarios(){
 const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const result=[],vs=['baseline','conversational','structural','boundary'];
 const add=(id,link,i,turns)=>result.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const transfer=(text,count,inc,out,ownIn,ownOut,incomeIn,unknownIn,unknownOut,unknownCount)=>exp(text,has('count','Переводов в выбранной области: '+count+'.'),has('in','Входящий оборот: '+fmt(inc)),has('out','Исходящий оборот: '+fmt(out)),has('own','Подтверждённые связи своих переводов: входящие '+fmt(ownIn)+', исходящие '+fmt(ownOut)),has('income','Назначенная роль дохода: входящие '+fmt(incomeIn)+', исходящие '+fmt(0)),has('unknown','Неопределённый смысл: входящие '+fmt(unknownIn)+', исходящие '+fmt(unknownOut)),has('unknown-count','Операций с неопределённым остатком: '+unknownCount+'.'),has('not-inferred','Не угадываю по имени, знаку или сумме.'),has('unchanged','Ничего не изменено.'));
 add('transfer-meaning','N03',0,[transfer('Сам определи финансовый смысл переводов за апрель 2026',2,400,1000,0,0,0,400,1000,2)]);
 add('transfer-meaning','N03',1,[transfer('Разбери, что означают мои переводы за апрель 2026',2,400,1000,0,0,0,400,1000,2),transfer('А только по Т-Банку',1,0,1000,0,0,0,0,1000,1)]);
 add('transfer-meaning','N03',2,[transfer('Разбери смысл входящих и исходящих переводов за октябрь 2026',3,50000,5000,5000,5000,45000,0,0,0)]);
 add('transfer-meaning','N03',3,[transfer('Что известно о смысле переводов за январь 2025',0,0,0,0,0,0,0,0,0)]);
 const audit=(text,n,amount,candidates,candidateAmount,...checks)=>exp(text,has('conflict','Операций с сохранённым конфликтом назначения: '+n+'. Их сумма: '+fmt(amount)),has('candidates','Других кандидатов на проверку категории: '+candidates+'. Их сумма: '+fmt(candidateAmount)),has('unique','Уникальных операций с признаками: '+(n+candidates)+'.'),has('not-proof','Сохранённый конфликт не доказывает ошибку.'),has('manual','Ручные назначения не переопределяются'),has('unchanged','Ничего не изменено.'),...checks);
 add('category-audit','N07',0,[audit('Проверь, нет ли странных назначений категорий за апрель 2026',1,200,2,500,has('conflict-reason','конфликт категории'),has('low-reason','низкая уверенность в категории'),has('missing-reason','не определена категория'))]);
 add('category-audit','N07',1,[audit('Проверь, где категории выглядят странно за апрель 2026',1,200,2,500),audit('А только по Сберу',0,0,1,300)]);
 add('category-audit','N07',2,[audit('Покажи конфликты и кандидатов на проверку категорий с 2 по 3 апреля 2026',1,200,1,200)]);
 add('category-audit','N07',3,[audit('Найди сомнительные назначения категорий за январь 2025',0,0,0,0)]);
 const origin=(text,...checks)=>exp(text,...checks);
 add('category-conflict-explain','N06',0,[origin('Почему покупка в магазине «Учебный повтор» неверно отнесена к категории «Продукты» за 2 апреля 2026',has('source','назначена вручную'),has('conflict','Сохранён конфликт назначения категории или правил.'),has('caveat','не доказанная ошибка'),has('manual','Ручное подтверждение сохранено.'),has('no-guess','Без достаточного основания другую категорию не назначаю.'))]);
 add('category-conflict-explain','N06',1,[origin('Объясни, почему покупка в магазине «Учебный повтор» ошибочно отнесена к категории «Продукты» за 3 апреля 2026',has('source','назначена вручную'),has('low','Сохранён признак низкой уверенности в категории.'),has('no-guess','Без достаточного основания другую категорию не назначаю.'))]);
 add('category-conflict-explain','N06',2,[origin('Почему покупка в магазине «Магазин A» неверно отнесена к категории «Продукты» за октябрь 2026',has('source','назначена вручную'),has('caveat','нет доказательства неправильности категории'),has('no-guess','Без достаточного основания другую категорию не назначаю.'))]);
 add('category-conflict-explain','N06',3,[origin('Почему покупка в магазине «Магазин A» ошибочно отнесена к категории «Транспорт» за октябрь 2026',has('missing','Не нашёл однозначного списания с таким получателем и категорией.'),has('not-inferred','По совпадению названий причину назначения установить нельзя.'))]);
 return result;
}
