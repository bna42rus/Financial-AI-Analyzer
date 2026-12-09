// Independent oracle on declared synthetic streams, not production arithmetic.
export function buildRecurringAuditFixtures(){
 const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const growth=(text,n,...checks)=>exp(text,has('count','Потоков с ростом суммы: '+n+'.'),has('not-price','Рост суммы не доказывает изменение тарифа.'),...checks);
 const increased=has('increase','2026-03-08 '+fmt(100)+' → 2026-03-15 '+fmt(150)+', рост '+fmt(50));
 add('recurring-growth','A16-03',0,[growth('Какие регулярные платежи подорожали за март 2026',1,increased)]);
 add('recurring-growth','A16-03',1,[growth('Покажи рост регулярных списаний за март 2026',1,increased),growth('А только по Сберу',0)]);
 add('recurring-growth','A16-03',2,[growth('Где выросла сумма повторяющихся платежей с 1 по 14 марта 2026',0)]);
 add('recurring-growth','A16-03',3,[growth('Были ли увеличения регулярных платежей за январь 2025',0)]);
 const close=(text,n,...checks)=>exp(text,has('count','Потоков с близкими одинаковыми суммами: '+n+'.'),has('not-duplicate','Близкие списания не доказывают дубль.'),has('no-delete','Ничего не удалено.'),...checks);
 const pair=has('pair','2026-03-03 и 2026-03-04, по '+fmt(50));
 add('recurring-close','A16-04',0,[close('Найди похожие повторные списания за март 2026',1,pair)]);
 add('recurring-close','A16-04',1,[close('Покажи близкие одинаковые списания за март 2026',1,pair),close('А только по Т-Банку',0)]);
 add('recurring-close','A16-04',2,[close('Какие повторные платежи прошли почти одновременно с 3 по 4 марта 2026',1,pair)]);
 add('recurring-close','A16-04',3,[close('Были ли близкие одинаковые платежи за январь 2025',0)]);
 const subs=(text,n,...checks)=>exp(text,has('count','Кандидатов на проверку подписок: '+n+'.'),has('not-contract','Категория и повторы не доказывают действующую подписку'),...checks);
 const a=has('subscription-a','3 спис., '+fmt(350)),b=has('subscription-b','2 спис., '+fmt(100)),c=has('subscription-c','1 спис., '+fmt(70)+'. Одного наблюдения недостаточно для регулярности.');
 add('subscription-audit','A16-05',0,[subs('Какие подписки проверить за март 2026',3,a,b,c)]);
 add('subscription-audit','A16-05',1,[subs('Покажи кандидатов на проверку подписок за март 2026',3,a,b,c),subs('А только по Сберу',2,b,c)]);
 add('subscription-audit','A16-05',2,[subs('Какие расходы отмечены как подписки с 6 по 6 марта 2026',1,c)]);
 add('subscription-audit','A16-05',3,[subs('Есть ли подписки для проверки за январь 2025',0)]);
 const next=(text,...checks)=>exp(text,has('count','Потоков с возможной следующей датой:'),has('conditional','Даты условны, просроченные потоки не переносятся автоматически.'),has('not-contract','Это не обязательства.'),...checks);
 const active=has('active','Учебный актуальный ритм'),pattern=has('pattern','наблюдений 3, типичная сумма '+fmt(120)),empty=has('zero','Потоков с возможной следующей датой: 0.');
 add('recurring-next','A16-06',0,[next('Когда следующий возможный регулярный платёж за последние 90 дней',active,pattern)]);
 add('recurring-next','A16-06',1,[next('Покажи предполагаемые следующие даты регулярных платежей за последние 90 дней',active,pattern),next('А за январь 2025',empty)]);
 add('recurring-next','A16-06',2,[next('Спрогнозируй следующие даты повторных платежей за март 2026',empty)]);
 add('recurring-next','A16-06',3,[next('Есть ли ожидаемые даты повторных списаний за январь 2025',empty)]);
 const split=(text,u,s,o,x)=>exp(text,has('utilities','Коммунальные услуги: '+fmt(u)),has('subscriptions','Подписки: '+fmt(s)),has('other','Прочие категории: '+fmt(o)),has('unknown','Не размечено или неоднозначно: '+fmt(x)),has('total','Всего чистых расходов: '+fmt(u+s+o+x)),has('parts','Возвраты уменьшают свою категорию; части учтены один раз.'));
 add('utility-subscription','A16-08',0,[split('Раздели коммунальные платежи и подписки за март 2026',600,500,400,300)]);
 add('utility-subscription','A16-08',1,[split('Сколько ушло на коммуналку и подписки отдельно за март 2026',600,500,400,300),split('А только по Сберу',0,170,400,300)]);
 add('utility-subscription','A16-08',2,[split('Покажи отдельно коммунальные расходы подписки и прочее с 1 по 7 марта 2026',200,270,400,0)]);
 add('utility-subscription','A16-08',3,[split('Сопоставь коммунальные расходы и подписки за январь 2025',0,0,0,0)]);
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-recurring-audit',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
