/** Public, independently transcribed synthetic ledger. No production calculation imports. */
export function buildLedgerAcceptance(){
 const rows=[
 ['2026-10-02','T','purchase',-2400,'Магазин A','Продукты'],['2026-10-05','T','purchase',-600,'Такси C','Транспорт'],['2026-10-08','S','purchase',-1600,'Магазин B','Продукты'],['2026-10-11','S','purchase',-1000,'Кафе D','Еда вне дома'],['2026-10-15','T','income',45000,'Работодатель F','Зарплата'],['2026-10-20','T','own_out',-5000],['2026-10-20','S','own_in',5000],['2026-10-22','T','purchase',-500,'Связь E','Связь и интернет'],['2026-10-28','S','income',300,'Банковский кэшбэк','Кэшбэк и бонусы'],['2026-11-02','T','purchase',-3000,'Магазин A','Продукты'],['2026-11-04','S','purchase',-900,'Такси C','Транспорт'],['2026-11-06','S','purchase',-2000,'Магазин B','Продукты'],['2026-11-10','T','refund',400,'Магазин A','Продукты'],['2026-11-15','T','income',47000,'Работодатель F','Зарплата'],['2026-11-20','S','purchase',-500,'Связь E','Связь и интернет'],['2026-11-23','T','purchase',-1200,'Кафе D','Еда вне дома'],['2026-11-29','S','purchase',-200,'Учебная покупка','Без категории'],['2026-12-01','T','purchase',-800,'Магазин A','Продукты'],['2026-12-02','S','purchase',-300,'Такси C','Транспорт'],['2026-12-03','T','unresolved',-700]
 ].map(([date,bank,role,amount,merchant,category],i)=>({id:i+1,date,bank,role,minor:BigInt(amount)*100n,merchant,category}));
 const variants=['baseline','conversational','structural','boundary'],scenarios=[];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value}),points=(id,metric,values)=>({id,path:'answer.result.points',op:'point_values',value:{metric,values:values.map(String)}});
 const add=(id,links,i,turns)=>scenarios.push({id:id+'-'+variants[i],links,variant:variants[i],turns});
 const finish=(q,checks,extra={},status='completed')=>({text:q,status,route:'server',checks:[...checks,abs('no-write','answer.proposal')],...extra});
 const exp=r=>r.role==='purchase'?-r.minor:r.role==='refund'?-r.minor:0n;
 const metricValue=(r,m)=>m==='expenses'?exp(r):m==='income'?r.role==='income'?r.minor:0n:m==='gross_expenses'?r.role==='purchase'?-r.minor:0n:m==='refunds'?r.role==='refund'?r.minor:0n:m==='unresolved'?r.role==='unresolved'?-r.minor:0n:m==='own_transfers'?r.role==='own_out'?-r.minor:0n:m==='turnover'?r.minor<0n?-r.minor:r.minor:m==='difference'?(r.role==='income'?r.minor:0n)-exp(r):0n;
 const dates=['2026-10','2026-11','2026-12','2025-01'],names=['октябрь 2026','ноябрь 2026','декабрь 2026','январь 2025'];
 const month=i=>[dates[i]+'-01',new Date(Date.UTC(+dates[i].slice(0,4),+dates[i].slice(5,7),0)).toISOString().slice(0,10)];
 const total=(sel,m)=>sel.reduce((a,r)=>a+metricValue(r,m),0n);
 const select=(from,through,m,predicate=()=>true)=>rows.filter(r=>r.date>=from&&r.date<=through&&metricValue(r,m)!==0n&&predicate(r));
 const read=(q,from,through,m='expenses',group='none',predicate=()=>true,extra=[],selection=true)=>{
  const sel=select(from,through,m,predicate);
  return finish(q,[eq('metric','answer.query.metric',m),eq('from','answer.query.filter.from',from),eq('through','answer.query.filter.through',through),eq('total','answer.analysis.value',String(total(sel,m))),eq('group','answer.query.grouping',group),...extra],selection?{selection:sel.map(r=>r.id)}:{});
 };
 const groupValues=(sel,m,key)=>{const a=new Map();for(const r of sel)a.set(r[key],(a.get(r[key])??0n)+metricValue(r,m));return [...a.values()];};
 const groupChecks=(from,through,key,m='expenses',pred=()=>true)=>{const a=groupValues(select(from,through,m,pred),m,key);return [len('group-count','answer.result.points',a.length),points('point-values',m,a)];};
 for(let i=0;i<4;i++){
  const [from,through]=month(i),p='за '+names[i];
  const q=['Покажи доходы '+p,'Сколько заработал в '+names[i].replace('ноябрь','ноябре'),'Покажи доходы '+p,'Покажи доходы '+p][i];
  // Fixed three-month range is a companion check, not a relative-date oracle.
  const ranges=[['2026-10-01','2026-12-31','с 1 октября по 31 декабря 2026'],['2026-09-01','2026-11-30','с 1 сентября по 30 ноября 2026'],['2026-08-01','2026-10-31','с 1 августа по 31 октября 2026'],['2025-01-01','2025-03-31','с 1 января по 31 марта 2025']][i];
  add('three-month-income',['A01-02'],i,[read('Покажи доходы '+ranges[2],ranges[0],ranges[1],'income')]);
  const all=read('Покажи расходы '+p,from,through);
  add('merchant-and-drilldown',['A06-03','A22-01'],i,[all,read(['А теперь по магазинам?','Разбей ту же сумму по магазинам','Покажи по магазинам','А по магазинам?'][i],from,through,'expenses','merchant',()=>true,groupChecks(from,through,'merchant')),read('Покажи операции, из которых получился итог',from,through,'expenses','operation')]);
  add('exclude-taxi-context',['A22-02'],i,[all,read('То же самое, но без Такси',from,through,'expenses','none',r=>r.category!=='Транспорт')]);
  add('start-new-question',['A22-10'],i,[all,read('Начнём новый вопрос: мои доходы за '+names[(i+1)%4],...month((i+1)%4),'income')]);
  const timeBucket=(date,unit)=>{if(unit==='month')return date.slice(0,7);const d=new Date(date+'T00:00:00Z');if(unit==='week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10);};
  const b=new Map(),d=new Date(from+'T00:00:00Z');while(d.toISOString().slice(0,10)<=through){b.set(timeBucket(d.toISOString().slice(0,10),'week'),0n);d.setUTCDate(d.getUTCDate()+1);}
  for(const r of select(from,through,'expenses')){const k=timeBucket(r.date,'week');b.set(k,b.get(k)+exp(r));}
  add('weekly-chart',['A05-05'],i,[read(i%2?'Покажи расходы по неделям '+p+' линейным графиком':'Покажи линейный график расходов по неделям '+p,from,through,'expenses','time',()=>true,[eq('granularity','answer.query.options.granularity','week'),eq('chart','answer.result.chart','line'),eq('format','answer.presentation.format','chart'),points('weeks','expenses',[...b.values()])])]);
  const sel=select(from,through,'turnover',r=>r.minor<0n);
  add('clock-unknown',['A02-09'],i,[finish(['Найди платежи после 22 часов ','Покажи списания с 22:01 ','Найди списания после 21:30 ','Покажи платежи после 23 часов '][i]+p,[eq('time-from','answer.query.filter.timeFrom',['22:01','22:01','21:31','23:01'][i]),eq('from','answer.query.filter.from',from),eq('through','answer.query.filter.through',through),eq('value','answer.analysis.value','0'),eq('unknown-time','answer.analysis.missingTemporalCount',sel.length)],{selection:[]})]);
  const next=(i+1)%4, [f2,t2]=month(next),start=from<f2?i:next,end=from<f2?next:i,[bf,bt]=month(start),[tf,tt]=month(end);
  const a=select(bf,bt,'expenses'),z=select(tf,tt,'expenses'),keys=[...new Set([...a,...z].map(r=>r.category))];
  const changes=keys.map(label=>({label,delta:total(z.filter(r=>r.category===label),'expenses')-total(a.filter(r=>r.category===label),'expenses')})).sort((a,b)=>a.delta>b.delta?-1:a.delta<b.delta?1:0);
  const largest=changes.find(x=>x.delta>0n),lowest=changes.findLast(x=>x.delta<0n);
  const compareChecks=[eq('comparison','answer.query.comparison','custom'),eq('base-from','answer.result.comparisonFilter.from',bf),eq('base-through','answer.result.comparisonFilter.through',bt),eq('prior','answer.result.previousTotals.expenses',String(total(a,'expenses'))),eq('difference','answer.analysis.comparison.difference',String(total(z,'expenses')-total(a,'expenses'))),...(largest?[eq('growth','answer.analysis.comparison.largestIncrease.difference',String(largest.delta)),eq('growth-label','answer.analysis.comparison.largestIncrease.label',largest.label)]:[abs('no-growth','answer.analysis.comparison.largestIncrease')]),...(lowest?[eq('decline','answer.analysis.comparison.largestDecrease.difference',String(lowest.delta))]:[abs('no-decline','answer.analysis.comparison.largestDecrease')])];
  add('category-growth-comparison',['A05-02'],i,[read('Покажи расходы '+p+' по категориям',from,through,'expenses','category',()=>true,groupChecks(from,through,'category')),read('Покажи расходы за '+names[next]+' по категориям',f2,t2,'expenses','category',()=>true,groupChecks(f2,t2,'category')),read('Сравни два последних месяца из нашего разговора. По каким категориям рост?',tf,tt,'expenses','category',()=>true,compareChecks,false)]);
  const calendar=(metric,analysis)=>({calendarOracle:{period:'last_three_complete_months',metric,analysis}});
  add('recurring-evidence',['A16-01','A16-02'],i,[finish(['Какие подписки можно найти в моей истории?','Сколько стоят регулярные платежи в месяц и в год?','Покажи повторные платежи','Покажи регулярные платежи'][i],[eq('purpose','answer.query.options.purpose','recurring'),eq('group','answer.query.grouping','none')],calendar('gross_expenses','recurring'))]);
  add('savings-actual-base',['A07-01','A07-05','A07-06'],i,[finish(['Как мне снизить расходы?','Где можно сэкономить?','Составь мягкий и строгий варианты сокращения расходов','Как сократить расходы?'][i],[eq('purpose','answer.query.options.purpose','savings'),eq('group','answer.query.grouping','category')],calendar('expenses','savings')),finish('«Еда вне дома» не трогай: где ещё можно сэкономить?',[eq('purpose','answer.query.options.purpose','savings'),len('protected-category','answer.query.options.savingsProtectedCategoryIds',1),abs('no-filter-exclusion','answer.query.filter.excludedCategoryIds')],calendar('expenses','savings_without_cafe'))]);
 }

 // Protection changes only advice candidates, never recorded amounts or IDs.
 for(let i=0;i<4;i++){
  const [from,through]=month(i),p='за '+names[i],base=total(select(from,through,'expenses',r=>r.category==='Еда вне дома'),'expenses');
  const suggestion=[eq('purpose','answer.query.options.purpose','savings'),len('suggestion-count','answer.analysis.savings',base>0n?1:0),...(base>0n?[eq('label','answer.analysis.savings.0.label','Еда вне дома'),eq('base','answer.analysis.savings.0.baseMinor',String(base)),eq('soft','answer.analysis.savings.0.savingMinor',String(base/10n)),eq('strict','answer.analysis.savings.0.strictSavingMinor',String(base/5n))]:[])];
  const habit=['Что можно сократить без изменения основных привычек','На чем можно сэкономить без изменения привычек','Предложи варианты экономии без изменения основных привычек','Как уменьшить расходы без изменения привычек'][i];
  const protectedChecks=[eq('purpose','answer.query.options.purpose','savings'),len('protected','answer.query.options.savingsProtectedCategoryIds',1),abs('unchanged-filter','answer.query.filter.excludedCategoryIds'),len('no-suggestions','answer.analysis.savings',0)];
  add('savings-habits-conditional',['A07-03'],i,[read(habit+' '+p,from,through,'expenses','category',()=>true,suggestion),read('«Еда вне дома» не трогай: где ещё можно сэкономить?',from,through,'expenses','category',()=>true,protectedChecks)]);
  const q=['Как сократить расходы','Где можно сэкономить','Составь мягкий и строгий варианты сокращения расходов','Как снизить расходы'][i];
  add('savings-fixed-period',['A07-01','A07-05'],i,[read(q+' '+p,from,through,'expenses','category',()=>true,suggestion)]);
  const reduction=[15,30,100,20][i],food=total(select(from,through,'expenses',r=>r.category==='Продукты'),'expenses');
  const money=(food*BigInt(reduction)+50n)/100n;
  add('savings-explicit-net',['A07-01'],i,[read(p[0].toUpperCase()+p.slice(1)+' посчитай экономию, если сократить расходы по категории «Продукты» на '+reduction+'%',from,through,'expenses','category',r=>r.category==='Продукты',[eq('purpose','answer.query.options.purpose','savings'),eq('reduction','answer.query.options.reductionPercent',reduction),len('suggestions','answer.analysis.savings',food>0n?1:0),...(food>0n?[eq('label','answer.analysis.savings.0.label','Продукты'),eq('base','answer.analysis.savings.0.baseMinor',String(food)),eq('saving','answer.analysis.savings.0.savingMinor',String(money)),abs('no-strict','answer.analysis.savings.0.strictSavingMinor')]:[])])]);
 }
 const budgetPath='answer.report.sections.0.budgets.items';
 const budgetChecks=(monthIndex,day)=>{
  const month=monthIndex===0?'10':'11',end=monthIndex===0?31:30,limit=monthIndex===0?500000n:450000n,from=`2026-${month}-01`,asOf=`2026-${month}-${String(day).padStart(2,'0')}`;
  const used=total(select(from,asOf,'expenses',r=>r.category==='Продукты'),'expenses');
  return [len('single-budget',budgetPath,1),eq('budget-name',budgetPath+'.0.name','Продукты '+month+'.2026'),eq('basis',budgetPath+'.0.basis','net'),eq('limit',budgetPath+'.0.indicator.limitMinor',String(limit)),eq('used',budgetPath+'.0.indicator.usedMinor',String(used)),eq('remaining',budgetPath+'.0.indicator.remainingMinor',String(limit-used))];
 };
 for(const [i,[mi,day]] of [[0,8],[1,6],[1,15],[0,31]].entries()){
  const m=mi===0?'10':'11',end=mi===0?31:30,lim=mi===0?500000n:450000n,date=`2026-${m}-${String(day).padStart(2,'0')}`,name=`Продукты ${m}.2026`,used=total(select(`2026-${m}-01`,date,'expenses',r=>r.category==='Продукты'),'expenses'),projection=(used*BigInt(end)*2n+BigInt(day))/(BigInt(day)*2n);
  const actual=finish(`Сколько осталось по бюджету «${name}» на ${date}?`,budgetChecks(mi,end));
  add('budget-actual',['A08-02'],i,[actual]);
  const remainingDays=end-day,remaining=lim>used?lim-used:0n;
  add('budget-weekly',['A08-09'],i,[finish(`Покажи недельный ориентир по бюджету «${name}» на ${date}`,[...budgetChecks(mi,day),...(remainingDays>0?[eq('weekly',budgetPath+'.0.weeklyMinor',String(remaining*BigInt(Math.min(7,remainingDays))/BigInt(remainingDays)))]:[abs('no-future-days',budgetPath+'.0.weeklyMinor')])])]);
  add('budget-forecast',['A08-07'],i,[finish(`Покажи прогноз по бюджету «${name}» на ${date}`,[...budgetChecks(mi,day),eq('observed',budgetPath+'.0.projection.observedMinor',String(used)),eq('elapsed',budgetPath+'.0.projection.elapsedDays',day),eq('period-days',budgetPath+'.0.projection.periodDays',end),eq('projected',budgetPath+'.0.projection.projectedMinor',String(projection)),eq('over',budgetPath+'.0.projection.overMinor',String(projection>lim?projection-lim:0n)),eq('coverage',budgetPath+'.0.scenarioQuality.status','unverified')])]);
 }
 const explain=(q,checks)=>finish(q,[...checks.map(([id,value])=>contains(id,'answer.text',value)),abs('no-query','answer.query'),abs('no-calculation','answer.calculation')],{},'explanation');
 const concepts=[
 ['own-transfer-explanation','A20-10','Почему нельзя признать перевод своим только по одинаковому имени',['Одинаковые имена','подтверждённая привязка','статус перевода остаётся прежним']],
 ['category-type-explanation','A18-10','Объясни простыми словами разницу между категорией и типом операции',['Тип описывает','Категория показывает','учитываться по-разному']],
 ['category-rebuild-explanation','A18-05','Как распределить покупки, если я удалил все стандартные категории',['Создайте свои расходные категории','отдельно разобрать','с подтверждением']],
 ['rule-explanation','A21-09','Объясни, как работает личное правило в CashNeuro',['условия операции','ручные правки','предпросмотр']],
 ['balance-evidence','N37','Сколько реально денег на всех моих счетах?',['подтверждённый остаток','полная история','Разница доходов и расходов не является остатком']],
 ['refund-explanation','A21-07','Как учитывать возврат покупки?',['первоначальной покупкой','валовых расходов','фактически возвращённую сумму']],
 ['transfer-explanation','A21-08','Почему перевод между моими счетами не является доходом?',['уже имеющиеся деньги','не увеличивается','комиссию']],
 ['prepayment-explanation','A21-02','Почему досрочное погашение уменьшает проценты?',['основной долг уменьшается','меньший остаток','условий договора']],
 ['cashflow-explanation','A21-03','Чем денежный поток отличается от финансового результата?',['приходят и уходят','доходы за вычетом расходов','не становится доходом']]
 ];
 for(const [id,link,q,checks] of concepts){add(id,[link],0,[explain(q,checks.map((value,i)=>['meaning-'+i,value]))]);}
 // Explicitly check that date-only statements do not prove specific clock time,
 // an unclassified transfer is not an expense and excluded amounts remain zero.
 const excluded=[eq('metric','answer.query.metric','expenses'),eq('inclusion','answer.query.filter.inclusion','excluded'),eq('total','answer.analysis.value','0')];
 add('excluded-empty',['A01-09'],3,[finish('Сколько расходов исключено из аналитики?',excluded,{selection:[]})]);
 add('unlinked-refunds-empty',['A06-05'],3,[finish('Какие возвраты ещё не связаны с покупками?',[eq('metric','answer.query.metric','operation_count'),eq('total','answer.analysis.value','0'),eq('group','answer.query.grouping','operation'),eq('refund-kind','answer.query.filter.kind','refund'),eq('refund-remainder','answer.query.filter.refundRemainder',true)],{selection:[]})]);
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-deep-analytics',dataSet:'standard_ledger',corpus:'public_dev',scenarios};
}
