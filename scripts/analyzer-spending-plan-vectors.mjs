// Independent S-A amounts and synthetic purchases. No runtime imported.
export function buildSpendingPlanFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const exp=(text,dependencySelection,...checks)=>({text,status:'explanation',route:'server',dependencySelection,checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...checks,has('read-only','Никаких изменений не сделано.'),{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const range=' с 1 октября по 30 ноября 2026';
 const oct=[1,2,3,4,21,23],nov=[10,11,12,13,16,17,22,24,25];
 const target=(q,labels,requested,cap,actual)=>exp(q,labels,has('target','Цель экономии: '+fmt(requested)+'/мес.'),has('capacity','Доступно в сценарии: '+fmt(cap)+'/мес.'),has('actual','Предлагаемая экономия: '+fmt(actual)+'/мес.'),has('gap','Не покрыто: '+fmt(requested-actual)+'/мес.'),has('conditional','условная экономия, не обещание'));
 add('monthly-savings-target','A07-04',0,[target('Как освободить десять тысяч в месяц'+range,[2,4,11,16],10000,320,320)]);
 add('monthly-savings-target','A07-04',1,[target('Как сэкономить 300 рублей ежемесячно'+range,[2,4,11,16],300,320,300)]);
 add('monthly-savings-target','A07-04',2,[target('Рассчитай план экономии 150 рублей в месяц по категориям «Такси» и «Доставка продуктов»'+range,[2,11,21,22],150,220,150)]);
 add('monthly-savings-target','A07-04',3,[target('Предложи план экономии 1000 рублей в месяц за январь 2025',[],1000,0,0)]);
 const alternative=(q,labels,a,b,p1,p2,sa,sb,decision)=>exp(q,labels,has('first','Такси: база '+fmt(a)+'/мес., сокращение '+p1+'%, условная экономия '+fmt(sa)+'/мес.'),has('second','Доставка: база '+fmt(b)+'/мес., сокращение '+p2+'%, условная экономия '+fmt(sb)+'/мес.'),has('decision',decision),has('not-sum','Альтернативы не складываются.'));
 add('taxi-delivery-alternatives','A07-10',0,[alternative('Что выгоднее для моего бюджета: реже пользоваться такси или отказаться от части доставок'+range,[2,11,21,22],600,500,20,20,120,100,'больше экономия: Такси; разница '+fmt(20))]);
 add('taxi-delivery-alternatives','A07-10',1,[alternative('Сравни экономию на такси и доставках, если сократить такси на 10% и доставки на 30%'+range,[2,11,21,22],600,500,10,30,60,150,'больше экономия: Доставка; разница '+fmt(90))]);
 add('taxi-delivery-alternatives','A07-10',2,[exp('Сравни экономию при сокращении категории «Такси» на 25% и категории «Доставка продуктов» на 30%'+range,[2,11,21,22],has('equal','Условные варианты дают одинаковую экономию.'),has('not-sum','Альтернативы не складываются.'))]);
 add('taxi-delivery-alternatives','A07-10',3,[exp('Что выгоднее для бюджета: такси или доставки за январь 2025',[],has('unknown','Данных недостаточно для числового сравнения обеих альтернатив.'),has('not-sum','Альтернативы не складываются.'))]);
 const partition=(q,ids,a,b,c,kind='necessity',...checks)=>exp(q,ids,has('first',(kind==='purpose'?'Рабочие по заданному критерию':'Условно обязательные')+': '+fmt(a)),has('second',(kind==='purpose'?'Личные по заданному критерию':'Условно необязательные')+': '+fmt(b)),has('unknown',(kind==='purpose'?'Назначение не подтверждено':'Неопределённые')+': '+fmt(c)),has('total','Всего чистых расходов: '+fmt(a+b+c)),has('invariant','Группы и неопределённый остаток в сумме равны итогу.'),...checks);
 // Standard S-A excluding phone plus synthetic delivery/pharmacy purchases.
 // Oct net: 4000+600+1000+500+200=6300; Nov net:
 // 4600+900+1200+200+700+800=8400.
 add('necessity-partition','N09',0,[partition('Разнеси на обязательные и необязательные, сам выбери критерий за октябрь 2026'.replace('Разнеси на','Разнеси расходы на'),oct,4500,1000,800,'necessity',has('method','Условный критерий по категориям'))]);
 add('necessity-partition','N09',1,[partition('Раздели мои траты на обязательные и необязательные за ноябрь 2026',nov,5300,1200,1900)]);
 add('necessity-partition','N09',2,[partition('Распредели расходы на обязательные и необязательные, считая «Такси» обязательными, а «Продукты» необязательными за октябрь 2026',oct,600,4500,1200,'necessity',has('method','Критерий задан вами'))]);
 add('necessity-partition','N09',3,[partition('Разнеси расходы на обязательные и необязательные за январь 2025',[],0,0,0)]);
 const purpose=(q,ids,a,b,c,...checks)=>partition(q,ids,a,b,c,'purpose',has('no-persist','Категории и правила не созданы.'),...checks);
 add('work-personal-partition','N10',0,[purpose('Раздели траты на работу и личные, в будущем запомни группу за октябрь 2026',oct,0,0,6300,has('clarify','Рабочую или личную цель по выписке установить нельзя.'))]);
 add('work-personal-partition','N10',1,[purpose('Раздели траты на работу и личные, считая «Такси» рабочими, а «Продукты» личными, запомни группы за октябрь 2026',oct,600,4500,1200)]);
 add('work-personal-partition','N10',2,[purpose('Распредели расходы на рабочие и личные, считай «Такси» и «Еда вне дома» рабочими, а «Продукты» личными за ноябрь 2026',nov,2100,5300,1000)]);
 add('work-personal-partition','N10',3,[purpose('Разнеси расходы на работу и личные за январь 2025',[],0,0,0)]);
 const comparison=(q,ids,a,b,n,m,mean1,mean2)=>exp(q,ids,has('first','чистые расходы '+fmt(a)+', покупки '+n+', валовая сумма покупок '+fmt(a)+', средний чек '+(n?fmt(mean1):'не определён')),has('second','чистые расходы '+fmt(b)+', покупки '+m+', валовая сумма покупок '+fmt(b)+', средний чек '+(m?fmt(mean2):'не определён')),has('delta','Разница сохранённых чистых расходов: '+fmt(b-a)),has('no-health','нельзя выводить диагноз, состояние здоровья, причины покупки или личные мотивы.'));
 add('pharmacy-evidence','A07-08',0,[comparison('В аптеках выросли расходы: что можно выяснить по выписке, а что нельзя за октябрь 2026 и за ноябрь 2026',[23,24,25],200,800,1,2,200,400)]);
 add('pharmacy-evidence','A07-08',1,[comparison('Почему выросли расходы в аптеках по данным выписок за ноябрь 2026 и за октябрь 2026',[23,24,25],200,800,1,2,200,400)]);
 add('pharmacy-evidence','A07-08',2,[comparison('Сравни расходы, число покупок и средний чек по категории «Аптеки» с 1 по 3 октября 2026 и с 1 по 3 ноября 2026',[23,24],200,300,1,1,200,300)]);
 add('pharmacy-evidence','A07-08',3,[comparison('Проверь изменение расходов в аптеках без предположений о здоровье за январь 2025 и за февраль 2025',[],0,0,0,0,0,0)]);
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-spending-plans',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
