/** Independent dated ledger and arithmetic. Never import runtime Analyzer calculations. */
export function buildAnalyticalComparisonAcceptance(){
 const variants=['baseline','conversational','structural','boundary'],scenarios=[];
 const rows=[
 ['2026-10-02','T','purchase',2400,'Продукты','Магазины','Магазин A'],['2026-10-05','T','purchase',600,'Транспорт','Такси','Такси C'],['2026-10-08','S','purchase',1600,'Продукты','Магазины','Магазин B'],['2026-10-11','S','purchase',1000,'Еда вне дома','Рестораны и кафе','Кафе D'],['2026-10-15','T','income',0],['2026-10-20','T','own_out',0],['2026-10-20','S','own_in',0],['2026-10-22','T','purchase',500,'Связь и интернет','Мобильная связь','Связь E'],['2026-10-28','S','income',0],['2026-11-02','T','purchase',3000,'Продукты','Магазины','Магазин A'],['2026-11-04','S','purchase',900,'Транспорт','Такси','Такси C'],['2026-11-06','S','purchase',2000,'Продукты','Магазины','Магазин B'],['2026-11-10','T','refund',-400,'Продукты','Магазины','Магазин A'],['2026-11-15','T','income',0],['2026-11-20','S','purchase',500,'Связь и интернет','Мобильная связь','Связь E'],['2026-11-23','T','purchase',1200,'Еда вне дома','Рестораны и кафе','Кафе D'],['2026-11-29','S','purchase',200,null,null,'Учебная покупка'],['2026-12-01','T','purchase',800,'Продукты','Магазины','Магазин A'],['2026-12-02','S','purchase',300,'Транспорт','Такси','Такси C'],['2026-12-03','T','unresolved',0]
 ].map(([date,bank,kind,value,category,sub,merchant],i)=>({id:i+1,date,bank,kind,value:BigInt(value)*100n,category,sub,merchant}));
 const periods=[
 ['за октябрь 2026','2026-10-01','2026-10-31'],
 ['за ноябрь 2026','2026-11-01','2026-11-30'],
 ['с 1 октября по 30 ноября 2026','2026-10-01','2026-11-30'],
 ['за январь 2025','2025-01-01','2025-01-31'],
 ['за декабрь 2026','2026-12-01','2026-12-31'],
 ];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const points=(id,path,values,metric='expenses')=>({id,path,op:'point_values',value:{metric,values:values.map(String)}});
 const sum=rs=>rs.reduce((n,r)=>n+r.value,0n),labels=rs=>rs.map(r=>r.id),round=(a,b)=>(a*2n+b)/(b*2n);
 const select=(index,pred=()=>true,purchases=false)=>rows.filter(r=>r.date>=periods[index][1]&&r.date<=periods[index][2]&&(purchases?r.kind==='purchase':r.value!==0n)&&pred(r));
 const turn=(text,checks,extra={})=>({text,status:'completed',route:'server',checks:[...checks,abs('no-write','answer.proposal')],...extra});
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+variants[i],links:[link],variant:variants[i],turns});
 const scopeChecks=(prefix,base,index,rs,metric='expenses')=>[eq(prefix+'metric',base+'.query.metric',metric),eq(prefix+'from',base+'.query.filter.from',periods[index][1]),eq(prefix+'through',base+'.query.filter.through',periods[index][2]),eq(prefix+'value',base+'.analysis.value',String(sum(rs)))];
 const section=i=>'answer.report.sections.'+i+'.answer',sectionSelection=(i,rs)=>({path:section(i)+'.query',labels:labels(rs)});
 const report=(q,indices,left,right,extra=[],count=2)=>turn(q,[len('sections','answer.report.sections',count),...scopeChecks('left-',section(0),indices[0],left),...scopeChecks('right-',section(1),indices[1],right),...extra],{sectionSelections:[sectionSelection(0,left),sectionSelection(1,right)]});
 const names=['Транспорт','Продукты','Еда вне дома','Продукты'];
 for(let i=0;i<4;i++){
  const p=periods[i][0],cat=names[i],all=select(i),part=select(i,r=>r.category===cat),total=sum(all);
  const q=['Какую долю всех расходов занимает «'+cat+'» ','Покажи долю общих расходов по категории «'+cat+'» ','Какая доля всех расходов приходится на «'+cat+'» ','Какую долю общих расходов занимает «'+cat+'» '][i]+p;
  add('expense-category-share','A03-06',i,[report(q,[i,i],part,all,[
   len('numerator-category',section(0)+'.query.filter.categoryIds',1),abs('denominator-unrestricted',section(1)+'.query.filter.categoryIds'),
   ...(total===0n?[contains('undefined-share','answer.text','не определяется')]:[eq('share-bps','answer.report.sections.2.derived.value',String(round(sum(part)*10000n,total))),eq('share-unit','answer.report.sections.2.derived.unit','percent')])],total===0n?2:3)]);
  const groupName=['Еда вне дома','Продукты','Транспорт','Продукты'][i],sel=select(i,r=>r.category===groupName),groups=new Map();
  for(const r of sel)groups.set(r.sub,(groups.get(r.sub)??0n)+r.value);
  const groupQ=(i%2?'Покажи':'Разбей')+' расходы по подкатегориям категории «'+groupName+'» '+p;
  add('expense-subcategory-breakdown','A03-03',i,[turn(groupQ,[...scopeChecks('','answer',i,sel),eq('group','answer.query.grouping','subcategory'),len('selected-parent','answer.query.filter.categoryIds',1),points('subtotals','answer.result.points',[...groups.values()])],{selection:labels(sel)})]);
  const l=select(i,r=>r.bank==='T'),r=select(i,r=>r.bank==='S');
  const aq=(i%2?'Сопоставь':'Сравни')+' расходы по счетам «Учебный счёт Т-Банка» и «Учебный счёт Сбера» '+p+'. Покажи разницу в рублях';
  add('expenses-two-accounts','A04-03',i,[report(aq,[i,i],l,r,[len('left-account',section(0)+'.query.filter.accountIds',1),len('right-account',section(1)+'.query.filter.accountIds',1),eq('difference','answer.report.sections.2.derived.value',String(sum(l)-sum(r))),eq('unit','answer.report.sections.2.derived.unit','money')],3)]);
  const a=select(i,r=>r.category==='Транспорт'),b=select(i,r=>r.category==='Еда вне дома');
  add('expenses-two-categories','A03-07',i,[report((i%2?'Сопоставь':'Сравни')+' расходы по категориям «Транспорт» и «Еда вне дома» '+p,[i,i],a,b,[len('left-category',section(0)+'.query.filter.categoryIds',1),len('right-category',section(1)+'.query.filter.categoryIds',1)])]);
  const next=[1,4,0,0][i],c=select(i,r=>r.category==='Еда вне дома'),d=select(next,r=>r.category==='Еда вне дома');
  add('independent-expense-slices','A05-09',i,[report((i%2?'Сопоставь':'Сравни')+' расходы по категории «Еда вне дома» '+p+' и «Еда вне дома» '+periods[next][0],[i,next],c,d)]);
  const pair=[[0,1],[1,4],[0,4],[3,0]][i],old=select(pair[0],()=>true,true),now=select(pair[1],()=>true,true),mean=rs=>rs.length?String(round(sum(rs),BigInt(rs.length))):null;
  const oldMean=mean(old),currentMean=mean(now);
  add('mean-purchase-comparison','A05-04',i,[turn((i%2?'Сопоставь':'Сравни')+' среднюю сумму покупки '+periods[pair[0]][0]+' и '+periods[pair[1]][0],[
   eq('metric','answer.query.metric','gross_expenses'),eq('kind','answer.query.filter.kind','purchase'),eq('statistic','answer.analysis.statistic','mean'),
   eq('comparison','answer.query.comparison','custom'),eq('current-from','answer.query.filter.from',periods[pair[1]][1]),eq('current-through','answer.query.filter.through',periods[pair[1]][2]),
   eq('previous-from','answer.result.comparisonFilter.from',periods[pair[0]][1]),eq('previous-through','answer.result.comparisonFilter.through',periods[pair[0]][2]),
   eq('current','answer.analysis.value',currentMean),eq('previous','answer.analysis.previousValue',oldMean),
   ...(oldMean!==null&&currentMean!==null?[eq('delta','answer.analysis.comparison.difference',String(BigInt(currentMean)-BigInt(oldMean)))]:[abs('no-invented-delta','answer.analysis.comparison')])
  ],{selection:labels(now)})]);
  const rec=select(i,()=>true,true),by=new Map();
  for(const r of rec){const s=by.get(r.merchant)??[];s.push(r);by.set(r.merchant,s);}
  const repeated=[...by].filter(([,rs])=>rs.length>=2).sort((a,b)=>sum(a[1])===sum(b[1])?a[0].localeCompare(b[0],'ru'):sum(a[1])>sum(b[1])?-1:1);
  add('observed-recurring-scope','A16-02',i,[turn(['Покажи повторные платежи ','Найди повторные списания ','Покажи кандидатов на регулярные платежи ','Покажи повторные платежи '][i]+p,[
   ...scopeChecks('','answer',i,rec,'gross_expenses'),eq('purpose','answer.query.options.purpose','recurring'),len('count','answer.analysis.recurring',repeated.length),abs('no-fixed-bill','answer.analysis.recurringEstimate'),
   ...repeated.flatMap(([merchant,rs],j)=>[eq('merchant-'+j,'answer.analysis.recurring.'+j+'.merchant',merchant),eq('amount-'+j,'answer.analysis.recurring.'+j+'.totalMinor',String(sum(rs))),eq('count-'+j,'answer.analysis.recurring.'+j+'.count',rs.length),abs('no-estimate-'+j,'answer.analysis.recurring.'+j+'.estimate')])
  ],{selection:labels(rec)})]);
  const matched=['Сравни расходы за этот неполный месяц с таким же числом дней прошлого месяца','Сопоставь траты за текущий неполный месяц с таким же количеством дней предыдущего месяца','Сравни расходы за текущий неполный месяц с таким же количеством дней прошлого месяца','Сопоставь расходы за этот неполный месяц с таким же числом дней предыдущего месяца'][i];
  add('matched-calendar-month','A05-06',i,[turn(matched,[eq('comparison','answer.query.comparison','custom')],{calendarOracle:{period:'matched_current_month',metric:'expenses'}})]);
 }
 const bp='answer.report.sections.0.budgets.items',budgetCases=[['2026-10-31',0,400000,500000],['2026-11-30',1,460000,450000],['2026-11-15',1,460000,450000],['2026-10-08',0,400000,500000]];
 for(const [i,[date,mi,used,limit]] of budgetCases.entries()){
  const exceeded=used>limit,name='Продукты '+(mi===0?'10':'11')+'.2026';
  add('budget-plan-fact','A08-10',i,[turn('Покажи план и факт по бюджету «'+name+'» на '+date,[
   eq('view','answer.report.sections.0.label','Бюджеты'),len('budget-count',bp,1),eq('name',bp+'.0.name',name),eq('used',bp+'.0.indicator.usedMinor',String(used)),eq('limit',bp+'.0.indicator.limitMinor',String(limit)),eq('exceeded',bp+'.0.indicator.exceeded',exceeded)
  ])]);
  add('budget-exceeded','A08-03',i,[turn('Покажи превышение по бюджету «'+name+'» на '+date,[
   eq('view','answer.report.sections.0.budgets.view','exceeded'),len('budget-count',bp,exceeded?1:0),...(exceeded?[eq('name',bp+'.0.name',name),eq('over',bp+'.0.indicator.overMinor',String(used-limit))]:[])
  ])]);
 }

 // Independent physical ledger: signed amounts and semantic roles are not
 // interchangeable. Own transfer pairs must remain selectable even at zero net.
 const physical=[
  [1,'2026-10-02',-240000,'purchase'],[2,'2026-10-05',-60000,'purchase'],[3,'2026-10-08',-160000,'purchase'],[4,'2026-10-11',-100000,'purchase'],
  [5,'2026-10-15',4500000,'salary'],[6,'2026-10-20',-500000,'own'],[7,'2026-10-20',500000,'own'],[8,'2026-10-22',-50000,'purchase'],[9,'2026-10-28',30000,'cashback'],
  [10,'2026-11-02',-300000,'purchase'],[11,'2026-11-04',-90000,'purchase'],[12,'2026-11-06',-200000,'purchase'],[13,'2026-11-10',40000,'refund'],
  [14,'2026-11-15',4700000,'salary'],[15,'2026-11-20',-50000,'purchase'],[16,'2026-11-23',-120000,'purchase'],[17,'2026-11-29',-20000,'purchase'],
  [18,'2026-12-01',-80000,'purchase'],[19,'2026-12-02',-30000,'purchase'],[20,'2026-12-03',-70000,'unresolved']
 ].map(([id,date,amount,role])=>({id,date,amount,role}));
 const movements=(p)=>physical.filter(r=>r.date>=p[1]&&r.date<=p[2]);
 const signed=rs=>rs.reduce((total,r)=>total+r.amount,0);
 const transferRows=rs=>rs.filter(r=>['salary','own','unresolved'].includes(r.role));
 const scalar=(text,p,metric,value,rs,extra=[],group='none')=>turn(text,[
  eq('metric','answer.query.metric',metric),eq('from','answer.query.filter.from',p[1]),eq('through','answer.query.filter.through',p[2]),
  eq('grouping','answer.query.grouping',group),eq('total','answer.analysis.value',String(value)),...extra
 ],{selection:labels(rs)});
 const physicalFilter=dir=>[eq('sign','answer.query.filter.'+(dir==='out'?'amountThrough':'amountFrom'),dir==='out'?'-1':'1'),eq('basis','answer.query.filter.amountBasis','signed_operation')];
 const listPeriods=[periods[0],periods[1],periods[4],periods[3]];
 for(let i=0;i<4;i++){
  const p=listPeriods[i],rs=movements(p),debit=rs.filter(r=>r.amount<0),credit=rs.filter(r=>r.amount>0);
  const purchases=rs.filter(r=>r.role==='purchase'),refund=rs.filter(r=>r.role==='refund'),own=rs.filter(r=>r.role==='own'&&r.amount<0),unresolved=rs.filter(r=>r.role==='unresolved');
  const income=rs.filter(r=>['salary','cashback'].includes(r.role)),net=rs.filter(r=>['purchase','refund'].includes(r.role)),tr=transferRows(rs);
  if(signed(debit)!==signed(purchases)+signed(own)+signed(unresolved)||signed(net)!==signed(purchases)+signed(refund))throw Error('invalid physical ledger partition');
  add('physical-debit-reconciliation','S08',i,[
   scalar(['Покажи все списания ','Сколько всего списано ','Посчитай сумму списаний ','Покажи сумму списаний '][i]+p[0],p,'turnover',-signed(debit),debit,physicalFilter('out')),
   scalar('Покажи расходы до возвратов '+p[0],p,'gross_expenses',-signed(purchases),purchases),
   scalar('Покажи переводы между своими счетами '+p[0],p,'own_transfers',-signed(own),own),
   scalar('Покажи неопределённые суммы '+p[0],p,'unresolved',Math.abs(signed(unresolved)),unresolved),
   scalar('Покажи расходы '+p[0],p,'expenses',-signed(net),net)
  ]);
  add('physical-credit-versus-income','S07',i,[
   scalar(['Покажи все поступления ','Сколько всего поступило ','Посчитай сумму поступлений ','Покажи сумму поступлений '][i]+p[0],p,'turnover',signed(credit),credit,physicalFilter('in')),
   scalar('Покажи доходы '+p[0],p,'income',signed(income),income)
  ]);
  add('transfer-list-versus-net','O410',i,[
   scalar(['Покажи переводы ','Найди мои переводы ','Выведи переводы списком ','Покажи мои переводы списком '][i]+p[0],p,'transfers',signed(tr),tr,[],'operation'),
   scalar('Покажи сальдо переводов '+p[0],p,'transfers',signed(tr),tr)
  ]);
  const rp=[periods[0],periods[1],periods[2],['за 10 ноября 2026','2026-11-10','2026-11-10']][i],rr=movements(rp),g=rr.filter(r=>r.role==='purchase'),f=rr.filter(r=>r.role==='refund'),n=rr.filter(r=>['purchase','refund'].includes(r.role));
  add('refund-date-conservation','A01-04',i,[
   scalar('Покажи расходы до возвратов '+rp[0],rp,'gross_expenses',-signed(g),g),
   scalar('Покажи возвраты '+rp[0],rp,'refunds',signed(f),f),
   scalar('Покажи расходы '+rp[0],rp,'expenses',-signed(n),n)
  ]);
 }

 // Calendar means are computed over all elapsed calendar days, not over
 // the number of selected transactions. Gross purchase means are separate.
 const dailyPeriods=[periods[0],periods[1],['с 1 по 10 октября 2026','2026-10-01','2026-10-10'],periods[3]];
 for(let i=0;i<4;i++){
  const p=dailyPeriods[i],rs=rows.filter(r=>r.date>=p[1]&&r.date<=p[2]&&r.value!==0n),purchases=rs.filter(r=>r.kind==='purchase');
  const days=(Date.parse(p[2]+'T00:00:00Z')-Date.parse(p[1]+'T00:00:00Z'))/86400000+1;
  const daily=String(round(sum(rs),BigInt(days))),mean=purchases.length?String(round(sum(purchases),BigInt(purchases.length))):null;
  const common=(base,prefix)=>[eq(prefix+'mode',base+'.analysis.analysisMode','calendar_daily_mean'),eq(prefix+'statistic',base+'.analysis.statistic','mean'),eq(prefix+'days',base+'.analysis.calendarDays',days),eq(prefix+'sum',base+'.analysis.sum',String(sum(rs))),eq(prefix+'daily',base+'.analysis.value',daily),eq(prefix+'from',base+'.query.filter.from',p[1]),eq(prefix+'through',base+'.query.filter.through',p[2]),eq(prefix+'metric',base+'.query.metric','expenses'),eq(prefix+'group',base+'.query.grouping','none')];
  add('daily-calendar-mean','A05-07',i,[turn(['Сколько трачу в среднем за день с учётом дней без покупок','Посчитай средние расходы за календарный день включая дни без покупок','Рассчитай средние расходы на календарный день по всем календарным дням','Каковы средние расходы за день включая дни без расходов'][i]+' '+p[0],common('answer',''),{selection:labels(rs)})]);
  add('day-versus-purchase-mean','X13',i,[turn((i%2?'Средний день трат и средний чек — отдельно':['Покажи','Посчитай','Рассчитай','Покажи'][i]+' средние расходы за календарный день и среднюю сумму покупки отдельно')+' '+p[0],[
   len('sections','answer.report.sections',2),...common(section(0),'day-'),eq('purchase-metric',section(1)+'.query.metric','gross_expenses'),eq('purchase-kind',section(1)+'.query.filter.kind','purchase'),eq('purchase-mean',section(1)+'.analysis.value',mean),eq('purchase-count',section(1)+'.analysis.count',purchases.length),eq('purchase-sum',section(1)+'.analysis.sum',String(sum(purchases))),abs('purchase-no-calendar-denominator',section(1)+'.analysis.calendarDays')
  ],{sectionSelections:[sectionSelection(0,rs),sectionSelection(1,purchases)]})]);
  const pair=[[0,1],[1,4],[1,0],[3,0]][i],old=select(pair[0]),current=select(pair[1]),by=new Map();
  for(const r of [...old,...current])if(!by.has(r.category??'Без категории'))by.set(r.category??'Без категории',{current:0n,old:0n});
  for(const [which,rs] of [['old',old],['current',current]])for(const r of rs)by.get(r.category??'Без категории')[which]+=r.value;
  const declines=[...by].map(([label,v])=>({label,...v,delta:v.current-v.old})).filter(x=>x.delta<0n).sort((a,b)=>a.delta<b.delta?-1:a.delta>b.delta?1:a.label.localeCompare(b.label,'ru'));
  const left=periods[pair[0]],right=i===1?['с 1 по 3 декабря 2026','2026-12-01','2026-12-03']:periods[pair[1]];
  const question=['Покажи пять категорий с наибольшим снижением расходов '+left[0]+' и '+right[0],'Найди топ-5 категорий с самым большим снижением расходов '+left[0]+' и '+right[0],'Выведи 5 категорий с максимальным снижением расходов '+right[0]+' относительно ноября 2026','Покажи пять категорий с наибольшим снижением '+left[0]+' и '+right[0]][i];
  add('rank-category-declines','A05-03',i,[turn(question,[
   eq('metric','answer.query.metric','expenses'),eq('from','answer.query.filter.from',right[1]),eq('through','answer.query.filter.through',right[2]),eq('value','answer.analysis.value',String(sum(current))),eq('mode','answer.analysis.analysisMode','category_declines'),eq('base-from','answer.result.comparisonFilter.from',left[1]),eq('base-through','answer.result.comparisonFilter.through',left[2]),eq('base-sum','answer.analysis.comparison.previousValue',String(sum(old))),eq('delta','answer.analysis.comparison.difference',String(sum(current)-sum(old))),eq('group-count','answer.result.groupCount',declines.length),len('rank-count','answer.result.points',declines.length),
   ...declines.flatMap((d,j)=>[eq('label-'+j,'answer.result.points.'+j+'.label',d.label),eq('current-'+j,'answer.result.points.'+j+'.values.expenses',String(d.current)),eq('base-'+j,'answer.result.points.'+j+'.previous.expenses',String(d.old))]),
   ...(declines.length?[eq('largest','answer.analysis.comparison.largestDecrease.difference',String(declines[0].delta))]:[abs('no-decline','answer.analysis.comparison.largestDecrease')])
  ],{selection:labels(current)})]);

  const limit=[1,2,3,10][i],top=declines.slice(0,limit);
  const limitQuestion='Покажи '+limit+' категори'+(limit===1?'ю':limit<5?'и':'й')+' с наибольшим снижением расходов '+(i===2?right[0]+' относительно ноября 2026':left[0]+' и '+right[0]);
  add('rank-category-limit','A05-03',i,[turn(limitQuestion,[
   eq('top','answer.query.options.topN',limit),eq('mode','answer.analysis.analysisMode','category_declines'),eq('total','answer.analysis.value',String(sum(current))),eq('from','answer.query.filter.from',right[1]),eq('through','answer.query.filter.through',right[2]),eq('base-from','answer.result.comparisonFilter.from',left[1]),eq('base-through','answer.result.comparisonFilter.through',left[2]),eq('all-declining','answer.result.groupCount',declines.length),len('shown','answer.result.points',top.length),...top.flatMap((d,j)=>[eq('label-'+j,'answer.result.points.'+j+'.label',d.label),eq('current-'+j,'answer.result.points.'+j+'.values.expenses',String(d.current)),eq('base-'+j,'answer.result.points.'+j+'.previous.expenses',String(d.old))])
  ],{selection:labels(current)})]);
  const countDays=p=>(Date.parse(p[2]+'T00:00:00Z')-Date.parse(p[1]+'T00:00:00Z'))/86400000+1,oldDays=countDays(left),newDays=countDays(right);
  const oldDaily=round(sum(old),BigInt(oldDays)),newDaily=round(sum(current),BigInt(newDays));
  const pct=oldDaily>0n?(()=>{const n=(newDaily-oldDaily)*10000n/oldDaily,abs=n<0n?-n:n;return (n<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');})():null;
  add('compare-calendar-day-means','A05-07',i,[turn((i%2?'Сопоставь':'Сравни')+' средние расходы за календарный день '+(i===2?right[0]+' относительно ноября 2026':left[0]+' и '+right[0]),[
   eq('mode','answer.analysis.analysisMode','calendar_daily_mean'),eq('statistic','answer.analysis.statistic','mean'),eq('from','answer.query.filter.from',right[1]),eq('through','answer.query.filter.through',right[2]),eq('base-from','answer.result.comparisonFilter.from',left[1]),eq('base-through','answer.result.comparisonFilter.through',left[2]),eq('calendar-days','answer.analysis.calendarDays',newDays),eq('base-days','answer.analysis.previousCalendarDays',oldDays),eq('current-daily','answer.analysis.value',String(newDaily)),eq('base-daily','answer.analysis.previousValue',String(oldDaily)),eq('daily-difference','answer.analysis.comparison.difference',String(newDaily-oldDaily)),eq('percent-change','answer.analysis.comparison.percentageChange',pct)
  ],{selection:labels(current)})]);
  const year=[['с 1 января по 3 декабря 2026','2026-01-01','2026-12-03'],['с 1 октября по 30 ноября 2026','2026-10-01','2026-11-30'],['за 2025 год','2025-01-01','2025-12-31'],['за 2024 год','2024-01-01','2024-12-31']][i];
  const yearRows=rows.filter(r=>r.date>=year[1]&&r.date<=year[2]&&r.value!==0n),months=new Map();
  for(const r of yearRows){const key=r.date.slice(0,7)+'-01';months.set(key,(months.get(key)??0n)+r.value);}
  const ranked=[...months].sort((a,b)=>a[1]>b[1]?-1:a[1]<b[1]?1:a[0].localeCompare(b[0]));
  add('rank-expense-months','A05-08',i,[turn(['Какие месяцы были самыми дорогими','Покажи месяцы с самыми большими расходами','Отсортируй месяцы по убыванию расходов','Какие месяцы были наиболее затратными'][i]+' '+year[0],[
   eq('mode','answer.analysis.analysisMode','expense_month_ranking'),eq('metric','answer.query.metric','expenses'),eq('from','answer.query.filter.from',year[1]),eq('through','answer.query.filter.through',year[2]),eq('group','answer.query.grouping','time'),eq('month-step','answer.result.granularity','month'),eq('total','answer.analysis.value',String(sum(yearRows))),eq('group-count','answer.result.groupCount',ranked.length),len('rank-count','answer.result.points',ranked.length),
   ...ranked.flatMap(([label,value],j)=>[eq('month-'+j,'answer.result.points.'+j+'.label',label),eq('amount-'+j,'answer.result.points.'+j+'.values.expenses',String(value))])
  ],{selection:labels(yearRows)})]);
 }
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-analytical-comparison',dataSet:'standard_ledger',corpus:'public_dev',scenarios};
}
