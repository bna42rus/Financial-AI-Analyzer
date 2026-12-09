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
   eq('view','answer.report.sections.0.budgets.view','actual'),len('budget-count',bp,1),eq('name',bp+'.0.name',name),eq('used',bp+'.0.indicator.usedMinor',String(used)),eq('limit',bp+'.0.indicator.limitMinor',String(limit)),eq('exceeded',bp+'.0.indicator.exceeded',exceeded)
  ])]);
  add('budget-exceeded','A08-03',i,[turn('Покажи превышение по бюджету «'+name+'» на '+date,[
   eq('view','answer.report.sections.0.budgets.view','exceeded'),len('budget-count',bp,exceeded?1:0),...(exceeded?[eq('name',bp+'.0.name',name),eq('over',bp+'.0.indicator.overMinor',String(used-limit))]:[])
  ])]);
 }
 return {version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-analytical-comparison',dataSet:'standard_ledger',corpus:'public_dev',scenarios};
}
