// Independent frozen S-A and disposable March ledger values.
export function buildExtendedFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),eq=(id,path,value)=>({id,path,op:'eq',value});
 const noWrite={id:'no-write',path:'answer.proposal',op:'absent'};
 const exp=(text,...checks)=>({text,status:'explanation',route:'server',checks:[eq('mode','answer.mode','deterministic'),...checks,noWrite]});
 const clar=(text,value)=>({text,status:'ambiguous',route:'server',checks:[eq('mode','answer.mode','clarification'),has('clarification',value),noWrite]});
 const vs=['baseline','conversational','structural','boundary'];
 const std=[],iso=[];
 const add=(to,link,id,i,turns)=>to.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const income=(text,months,min,max,med,range,listed)=>exp(text,has('months','Полных календарных месяцев: '+months+'.'),...(months?[has('min','Минимум: '+fmt(min)),has('max','Максимум: '+fmt(max)),has('median','Медиана: '+fmt(med)),has('range','Размах: '+fmt(range))]:[]),has('values',listed),has('no-promise','История не гарантирует будущий доход.'));
 // Frozen income from S-A: October 45,000 salary + 300 cashback,
 // November 47,000 salary. Internal transfers are not income.
 add(std,'N56','income-stability',0,[income('Насколько стабилен мой доход по месяцам с 1 октября по 30 ноября 2026',2,45300,47000,46150,1700,'2026-10: '+fmt(45300)+'; 2026-11: '+fmt(47000))]);
 add(std,'N56','income-stability',1,[income('Оцени стабильность доходов по месяцам с 1 октября по 30 ноября 2026',2,45300,47000,46150,1700,'2026-10: '+fmt(45300)+'; 2026-11: '+fmt(47000)),income('А теперь только по Т-Банку',2,45000,47000,46000,2000,'2026-10: '+fmt(45000)+'; 2026-11: '+fmt(47000))]);
 add(std,'N56','income-stability',2,[income('Покажи помесячную статистику доходов с 15 октября по 30 ноября 2026',1,47000,47000,47000,0,'2026-10: '+fmt(45300)+' (неполный месяц); 2026-11: '+fmt(47000)),exp('А теперь за октябрь',has('one-month','Для оценки устойчивости необходимо минимум два полных месяца.'),has('recorded','2026-10: '+fmt(45300)))]);
 add(std,'N56','income-stability',3,[income('Сравни стабильность моих ежемесячных доходов за январь 2025',1,0,0,0,0,'2025-01: '+fmt(0))]);
 const refund=(text,count,remaining,...checks)=>exp(text,has('count','Частично возвращённых покупок: '+count+'.'),has('remaining','Невозвращённая часть: '+fmt(remaining)),has('not-debt','не означает, что продавец обязан её вернуть'),...checks);
 add(std,'N59','partial-refund',0,[refund('По каким покупкам возврат ещё не покрывает всю сумму с 1 октября по 30 ноября 2026',1,2000,has('exact-purchase','2026-10-02 Магазин A: покупка '+fmt(2400)+', подтверждённый возврат '+fmt(400)+', невозвращённая часть '+fmt(2000)))]);
 add(std,'N59','partial-refund',1,[refund('Покажи неполные возвраты по покупкам с 1 октября по 30 ноября 2026',1,2000),refund('А теперь за октябрь',0,0,has('cutoff','по состоянию на 2026-10-31'))]);
 add(std,'N59','partial-refund',2,[refund('Найди покупки с частичным подтверждённым возвратом с 2 октября по 10 ноября 2026',1,2000,has('cutoff','по состоянию на 2026-11-10')),refund('А только по Т-Банку',1,2000)]);
 add(std,'N59','partial-refund',3,[refund('Покажи покупки с частичным подтвержденным возвратом за ноябрь 2026',0,0,has('cohort','отбор периода относится к покупкам'))]);
 const event=(text,a,b,delta,...checks)=>exp(text,has('before','): '+fmt(a)+'.'),has('after','): '+fmt(b)+'. Разница чистых расходов'),has('delta','Разница чистых расходов: '+fmt(delta)),has('not-causal','Изменение не доказывает влияние события.'),...checks);
 add(std,'N23','event-expenses',0,[clar('Покажи расходы за время до и после смены работы','Укажите точную дату события'),clar('2026-11-04','Сколько календарных дней сравнить с каждой стороны'),event('По 3 дня',3000,2900,-100,has('date','Дата события 2026-11-04 включена'),has('windows','2026-11-01 — 2026-11-03'))]);
 add(std,'N23','event-expenses',1,[event('Сравни расходы до и после переезда 2026-10-10, по 7 дней',2200,1000,-1200,has('date','Дата события 2026-10-10 включена')),event('А только по продуктам',1600,0,-1600)]);
 add(std,'N23','event-expenses',2,[event('Сравни чистые расходы до и после смены работы за октябрь 2026 и с 1 по 29 ноября 2026',6100,7400,1300,has('unequal','Длительность интервалов различается'))]);
 add(std,'N23','event-expenses',3,[clar('Сравни расходы до и после события 2026-11-04, по 0 дней','Укажите от 1 до 366'),event('По 1 дню',0,900,900,has('date','Дата события 2026-11-04 включена'))]);
 const gaps=(text,count,from,through,...checks)=>exp(text,has('days','подтверждено дней 0 из '+count+'.'),has('range','Непроверенные интервалы: '+from+' — '+through),has('not-missing','Пропуски не означают отсутствие операций или потерянные файлы.'),...checks);
 add(std,'N46','statement-gaps',0,[gaps('Посмотри, каких выписок не хватает за октябрь 2026',31,'2026-10-01','2026-10-31',has('account','Учебный счёт Т-Банка'))]);
 add(std,'N46','statement-gaps',1,[gaps('Проверь полноту выписок за ноябрь 2026',30,'2026-11-01','2026-11-30'),gaps('А теперь по Т-Банку',30,'2026-11-01','2026-11-30',has('account','Учебный счёт Т-Банка'))]);
 add(std,'N46','statement-gaps',2,[gaps('Покажи непроверенные интервалы выписок с 1 по 10 октября 2026',10,'2026-10-01','2026-10-10'),gaps('А теперь за ноябрь',30,'2026-11-01','2026-11-30')]);
 add(std,'N46','statement-gaps',3,[gaps('Покажи покрытие выписками по счетам за январь 2025',31,'2025-01-01','2025-01-31',has('unverified','Покрытие заявленными сверенными интервалами не подтверждено.'))]);
 const currency=(text,n,booked,...checks)=>exp(text,has('purchases','Покупок: '+n+'.'),has('booked','Сумма учтённых покупок в рублях: '+fmt(booked)),has('no-rate','не текущие курсы'),...checks);
 add(iso,'N43','native-currency',0,[currency('Раздели мои покупки на валюты и покажи рублёвый эквивалент с 1 по 3 марта 2026',3,3300,has('usd','USD: покупок 1, учтено в расходах до возвратов '+fmt(1000)+'. Исходная сумма по 1 из 1: 10,00 USD.'),has('eur','EUR: покупок 1, учтено в расходах до возвратов '+fmt(2000)+'. Исходная сумма по 1 из 1: 20,00 EUR.'),has('unknown','не указана: покупок 1, учтено в расходах до возвратов '+fmt(300)+'. Исходная сумма не подтверждена.'))]);
 add(iso,'N43','native-currency',1,[currency('Покажи покупки по исходным валютам и суммам в рублях с 4 по 4 марта 2026',1,1200,has('native','Исходная сумма по 1 из 1: 12,00 USD.')),currency('А только по продуктам',1,400,has('partial','Исходная сумма не подтверждена.'))]);
 add(iso,'N43','native-currency',2,[currency('Сгруппируй покупки по валюте операции и сумме в рублях за март 2026',7,6500,has('usd','USD: покупок 3, учтено в расходах до возвратов '+fmt(2800)+'. Исходная сумма по 2 из 3: 22,00 USD.'))]);
 add(iso,'N43','native-currency',3,[currency('Покажи исходную валюту покупок и списания в рублях с 15 по 18 марта 2026',0,0,has('empty','Нет покупок в выбранной области.'))]);
 const split=(text,n,parts,selected,parents,...checks)=>exp(text,has('parents','Смешанных покупок с выбранными частями: '+n+'.'),has('parts','Выбранных частей: '+parts+'.'),has('selected','Сумма выбранных частей: '+fmt(selected)),has('full','Полные списания по этим покупкам: '+fmt(parents)),has('not-double','не добавляются к выбранным частям'),...checks);
 add(iso,'N61','mixed-parts',0,[split('Покажи отдельно части смешанных покупок, которые относятся к продуктам за март 2026',2,3,700,2100,has('first','Учебная смешанная A: банковское списание '+fmt(1200)+', выбранные части '+fmt(400)))]);
 add(iso,'N61','mixed-parts',1,[split('Покажи только части смешанных покупок по категории «Продукты» с 4 по 4 марта 2026',1,1,400,1200),split('А только по категории «Транспорт»',1,1,800,1200)]);
 add(iso,'N61','mixed-parts',2,[split('Выдели из смешанных покупок части категории «Продукты» с 6 по 6 марта 2026',1,2,300,900,has('part-one','Продукты '+fmt(100)),has('part-two','Продукты '+fmt(200)))]);
 add(iso,'N61','mixed-parts',3,[split('Покажи вклад частей смешанных покупок в категорию «Продукты» с 7 по 7 марта 2026',0,0,0,0,has('not-mixed','Размеченные смешанные покупки не найдены.'))]);
 return [
  {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-extended-analytics',dataSet:'standard_ledger',corpus:'public_dev',scenarios:std},
  {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-extended-analytics',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios:iso}
 ];
}
