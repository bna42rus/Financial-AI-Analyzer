/** Independent public candidate gold; no production calculation imports. */
export function buildRemainingFixtures(){
 const vs=['baseline','conversational','structural','boundary'];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),has=(id,path,value)=>({id,path,op:'contains',value}),abs=(id,path)=>({id,path,op:'absent'}),len=(id,path,value)=>({id,path,op:'length',value});
 const turn=(text,checks,status='completed',extra={})=>({text,status,route:'server',checks:[...checks,abs('no-write','answer.proposal')],...extra});
 const fixture=(id,dataSet,scenarios,execution)=>({version:'cashneuro-acceptance-fixture/1',id,dataSet,corpus:'public_dev',...(execution?{execution}:{}),scenarios});
 const deposits=[],recurring=[],isolated=[];
 const add=(out,kind,links,i,turns)=>out.push({id:kind+'-'+vs[i],links,variant:vs[i],turns});
 // Compare exactly the same principal, rate, term and cash contribution;
 // independent integer gold, including zero-rate and one-month boundaries.
 const inputs=[[100000,12,6,0],[12500,6,4,1500],[39000,24,3,250],[5000,0,1,1000]];
 for(const [i,[p,r,n,a]] of inputs.entries()){
  const oracle=cap=>{
   let balance=BigInt(p)*100n,interest=0n,contributed=balance;
   for(let m=0;m<n;m++){const earned=(balance*BigInt(r)+600n)/1200n;interest+=earned;contributed+=BigInt(a)*100n;balance+=BigInt(a)*100n+(cap?earned:0n);}
   const x='answer.calculation.';
   return [eq('kind',x+'kind','deposit'),eq('principal',x+'input.principalRubles',String(p)),eq('rate',x+'input.annualRatePercent',String(r)),eq('term',x+'input.months',n),eq('capitalization',x+'input.capitalization',cap),eq('addition',x+'input.monthlyAdditionRubles',String(a)),eq('contributed',x+'contributedMinor',String(contributed)),eq('interest',x+'interestMinor',String(interest)),eq('ending',x+'endingMinor',String(contributed+interest)),len('rows',x+'rows',n)];
  };
  add(deposits,'capitalization-paired',['A14-04'],i,[turn('Вклад: сумма '+p+' рублей; ставка '+r+'%; срок '+n+' месяцев; капитализация да; ежемесячное пополнение '+a+' рублей',oracle(true)),turn('Без капитализации',oracle(false))]);
 }
 // The sealed S-A ledger has no confirmed subscriptions and no reliably
 // fixed charge in these windows. Check the full candidate selection and
 // refuse invented cancellation or savings for the chosen services.
 const ledger=[
 [1,'2026-10-02','Магазин A',2400],[2,'2026-10-05','Такси C',600],[3,'2026-10-08','Магазин B',1600],[4,'2026-10-11','Кафе D',1000],[8,'2026-10-22','Связь E',500],
 [10,'2026-11-02','Магазин A',3000],[11,'2026-11-04','Такси C',900],[12,'2026-11-06','Магазин B',2000],[15,'2026-11-20','Связь E',500],[16,'2026-11-23','Кафе D',1200],[17,'2026-11-29','Учебная покупка',200],
 [18,'2026-12-01','Магазин A',800],[19,'2026-12-02','Такси C',300]];
 const cases=[
 ['2026-10-01','2026-11-30','с 1 октября по 30 ноября 2026',['Связь E']],
 ['2026-10-01','2026-12-31','с 1 октября по 31 декабря 2026',['Магазин A']],
 ['2026-10-01','2026-11-30','с 1 октября по 30 ноября 2026',['Такси C','Кафе D']],
 ['2026-11-01','2026-12-31','с 1 ноября по 31 декабря 2026',['Такси C','Магазин A']]
 ];
 for(const [i,[from,through,period,names]] of cases.entries()){
  const rows=ledger.filter(r=>r[1]>=from&&r[1]<=through),groups=new Map();
  for(const row of rows){const a=groups.get(row[2])??[];a.push(row);groups.set(row[2],a);}
  const repeated=[...groups].filter(([,a])=>a.length>=2).map(([name,a])=>({name,n:a.length,total:a.reduce((s,r)=>s+r[3],0)})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name,'ru'));
  const check=[eq('purpose','answer.query.options.purpose','recurring'),eq('metric','answer.query.metric','gross_expenses'),eq('from','answer.query.filter.from',from),eq('through','answer.query.filter.through',through),eq('total','answer.analysis.value',String(rows.reduce((s,r)=>s+r[3]*100,0))),len('groups','answer.analysis.recurring',repeated.length),...repeated.flatMap((r,j)=>[eq('merchant-'+j,'answer.analysis.recurring.'+j+'.merchant',r.name),eq('count-'+j,'answer.analysis.recurring.'+j+'.count',r.n),eq('sum-'+j,'answer.analysis.recurring.'+j+'.totalMinor',String(r.total*100)),abs('estimate-'+j,'answer.analysis.recurring.'+j+'.estimate')])];
  const seed=turn(['Покажи повторные платежи ','Покажи регулярные платежи ','Найди повторные списания ','Покажи кандидатов на регулярные платежи '][i]+period,check,'completed',{selection:rows.map(r=>r[0])});
  const namesText=names.map(n=>'«'+n+'»').join(' и '),list=names.map(n=>n+' — для оценки суммы пока мало данных').join('. ');
  const askList=['Составь список для проверки отмены сервисов ','Покажи список для самостоятельной проверки отмены сервисов ','Составь список для проверки отмены сервисов ','Покажи список для самостоятельной проверки отмены сервисов '][i]+namesText;
  const askSaving=['Сколько освободится, если я отменю платежи сервисам ','Сколько денег освободится, если я перестану платить сервисам ','Оцени экономию, если я отменю платежи сервисам ','Сколько освободится, если я отменю платежи сервисам '][i]+namesText;
  add(recurring,'selected-service-checklist',['A16-09'],i,[seed,turn(askList,[eq('selected-only','answer.text','Для самостоятельной проверки — '+list+'. Проверьте действующие условия в самом сервисе.')],'explanation')]);
  add(recurring,'selected-service-savings',['A16-10'],i,[seed,turn(askSaving,[eq('no-invented-savings','answer.text','Общую экономию пока нельзя надёжно оценить. '+list+'. Проверьте действующие условия в самом сервисе.')],'explanation')]);
 }
 const budgets=[['Кафе новый месяц','Еда вне дома',3000,'net'],['Продукты будущий месяц','Продукты',4500,'gross'],['Транспорт новый лимит','Транспорт',1200,'net'],['Кафе минимальный лимит','Еда вне дома',1,'gross']];
 const rules=[['Новая история','Изменились бы назначения в 1 операциях.','Учебная неразмеченная A'],['Другая новая история','Изменились бы назначения в 1 операциях.','Учебная неразмеченная B'],['Нет истории','Изменились бы назначения в 0 операциях.',''],['Выключенная история','Правило выключено или требует настройки.','']];
 for(let i=0;i<4;i++){
  const [name,category,amount,basis]=budgets[i],p='answer.proposal.intent.';
  const q=(i%2?'Подготовь':'Создай')+' месячный бюджет «'+name+'» на категорию «'+category+'» с лимитом '+amount+' рублей со следующего месяца '+(basis==='net'?'с учётом возвратов':'без вычета возвратов');
  add(isolated,'next-month-budget',['A08-05'],i,[{text:q,status:'completed',route:'server',checks:[eq('kind',p+'kind','save_budget'),eq('create',p+'create',true),eq('enabled',p+'enabled',true),eq('name',p+'name',name),eq('next',p+'applyFrom','next'),eq('limit',p+'limitMinor',String(amount*100)),eq('basis',p+'definition.basis',basis),eq('period',p+'definition.period.kind','month'),len('one-category',p+'definition.filter.categoryIds',1),has('no-history','answer.proposal.description.1','со следующего периода')],proposalOracle:{source:'none',references:[{path:p+'definition.filter.categoryIds.0',kind:'category',name:category}],impact:[]}}]);
  const [rule,summary,merchant]=rules[i];
  const questions=['Покажи старые операции, к которым можно применить правило «'+rule+'»','Сколько операций реально изменится, если применить правило «'+rule+'» к истории','Покажи, сколько старых операций изменит правило «'+rule+'»','Сколько операций изменится, если применить правило «'+rule+'» к истории'];
  add(isolated,'historical-rule-changed-only',i===1?['N62','X25']:['N62'],i,[turn(questions[i],[has('count','answer.text',summary),has('unchanged','answer.text','История пока сохранена без правок.'),...(merchant?[has('merchant','answer.text',merchant)]:[])],'explanation',i===1?{dependencySelection:[22]}:{})]);
  const overlap=['Какие мои категории пересекаются по смыслу','Проверь, какие категории у меня дублируют друг друга по смыслу','Найди смысловые пересечения моих категорий','Покажи пересекающиеся по смыслу категории'][i];
  add(isolated,'category-overlap-review',['A18-04'],i,[turn(overlap,[has('overlap','answer.text','пересекаются'),has('root','answer.text','Такси'),has('leaf','answer.text','Транспорт / Такси')],'explanation')]);
 }
 return [fixture('empty-deposit-capitalization-comparison','empty_workspace',deposits),fixture('standard-ledger-recurring-selection','standard_ledger',recurring),fixture('standard-ledger-isolated-budget-history','standard_ledger',isolated,'isolated_proposal')];
}
