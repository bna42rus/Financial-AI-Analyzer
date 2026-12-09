// Independent, small-number arithmetic fixtures. No production calculator imports.
export function buildDecisionScenarioFixtures(){
 const scenarios=[],variants=['baseline','conversational','structural','boundary'];
 const eq=(id,path,value)=>({id,path,op:'eq',value});
 const rub=x=>x+' рублей',pct=x=>x+'%',term=x=>x+' месяцев',minor=x=>Math.round(x*100);
 const row=(month,amount,closing)=>({month,amountMinor:String(amount),closingMinor:String(closing)});
 const add=(id,link,kind,i,title,fields,metrics,rows=[],schedules)=>{
  const input=Object.fromEntries(fields.map(([k,v])=>[k,v]));
  const clauses=fields.map(([,v,label,render])=>label+' '+render(v));
  if(i===2)clauses.reverse();
  const text=(i===1?'Посчитай ':i===2?'Рассчитай ':'')+title+': '+clauses.join(i===2?', ':'; ')+(i===1?'?':'');
  const checks=[eq('kind','answer.calculation.kind',kind),...Object.entries(input).map(([k,v])=>eq('input-'+k.toLowerCase(),'answer.calculation.input.'+k,v)),...metrics.map((v,j)=>eq('metric-'+j,'answer.calculation.metrics.'+j+'.value',String(v))),{id:'metric-count',path:'answer.calculation.metrics',op:'length',value:metrics.length},eq('schedule','answer.calculation.rows',rows),{id:'no-write',path:'answer.proposal',op:'absent'}];
  if(schedules)checks.push(eq('comparison-schedules','answer.calculation.debtSchedules',schedules));
  scenarios.push({id:id+'-'+variants[i],links:[link],variant:variants[i],turns:[{text,status:'completed',route:'server',checks}]});
 };
 const M=(key,v,label)=>[key,String(v),label,rub],R=(key,v,label)=>[key,String(v),label,pct],N=(key,v,label)=>[key,v,label,term],D=(key,v,label)=>[key,v,label,String],E=(key,v,label,display)=>[key,v,label,()=>display];
 const fixed=(p,r,c,n)=>{let b=p,paid=0,cost=0;const rows=[];for(let i=1;i<=n;i++){const f=Math.round(b*r/1200),x=Math.min(b+f,c);b+=f-x;cost+=f;paid+=x;rows.push(row(i,x,b));}return {b,paid,cost,rows};};
 // These loan cases use a single interest-bearing month or exact zero-rate
 // instalments; no replication of the production annuity capacity algorithm.
 const simple=(p,rate,n,ins=0,fee=0)=>{if(!p)return {rows:[],paid:0,interest:0,maximum:0,fee:0};if(rate&&n!==1)throw Error('oracle domain');if(p%n)throw Error('nonexact zero rate');let b=p;const rows=[];let paid=fee,interest=0;for(let i=1;i<=n;i++){const f=Math.round(b*rate/1200),x=p/n+f+ins;b-=p/n;paid+=x;interest+=f;rows.push(row(i,x,b));}return {rows,paid,interest,maximum:Math.max(...rows.map(y=>Number(y.amountMinor))),fee};};
 for(const [i,[cash,rc,rt,vc,vt,n]] of [[50000,20000,50000,10000,50000,5],[20000,1000,50000,0,30000,3],[80000,60000,50000,30000,40000,2],[0,100,100,200,200,1]].entries()){
  const x=Math.min(cash,Math.max(0,rt-rc)),y=Math.min(cash-x,Math.max(0,vt-vc)),gap=Math.max(0,vt-vc-y);
  add('reserve-vacation','A09-05','reserve_vacation_split',i,i%2?'Подушка и отпуск':'Резерв и отпуск',[M('availableRubles',cash,'доступно'),M('reserveCurrentRubles',rc,'уже в резерве'),M('reserveTargetRubles',rt,'цель резерва'),M('vacationCurrentRubles',vc,'уже на отпуск'),M('vacationTargetRubles',vt,'цель отпуска'),N('months',n,'срок')],[... [x,y,cash-x-y,Math.max(0,rt-rc-x),gap].map(minor),Math.ceil(minor(gap)/n)]);
 }
 for(const [i,[cash,res,p,r,pay,n]] of [[40000,30000,100000,12,10000,3],[10000,30000,50000,24,5000,2],[80000,20000,30000,0,10000,3],[0,10000,0,12,0,1]].entries()){
  const metrics=[],schedules=[];for(const [label,x] of [['Сначала резерв',Math.min(p,Math.max(0,cash-res))],['Сначала долг',Math.min(p,cash)]]){const f=fixed(minor(p-x),r,minor(pay),n);metrics.push(minor(x),minor(cash-x),minor(Math.max(0,res-cash+x)),f.cost,f.b);schedules.push({label,rows:f.rows});}
  add('reserve-debt','A09-06','reserve_debt_compare',i,i%2?'Подушка или досрочное погашение':'Резерв или долг',[M('availableRubles',cash,'доступно'),M('reserveRubles',res,'целевой резерв'),M('principalRubles',p,'сумма'),R('annualRatePercent',r,'ставка'),M('monthlyPaymentRubles',pay,'ежемесячный платеж'),N('months',n,'срок')],metrics,[],schedules);
 }
 for(const [i,[price,cap,r,n,ins,fee,principal]] of [[100000,21000,0,4,1000,500,80000],[101000,10200,12,1,100,200,10000],[50000,30000,0,2,1000,300,50000],[50000,1000,0,12,1000,100,0]].entries()){
  const p=minor(principal),x=simple(p,r,n,minor(ins),minor(fee));
  add('minimum-down','A11-02','minimum_down_payment',i,i%2?'Взнос под лимит платежа':'Минимальный первоначальный взнос',[M('priceRubles',price,'цена'),M('monthlyPaymentRubles',cap,'ежемесячный платеж'),R('annualRatePercent',r,'ставка'),N('months',n,'срок'),M('monthlyInsuranceRubles',ins,'ежемесячная страховка'),M('upfrontFeesRubles',fee,'разовые комиссии')],[minor(price)-p,p,x.maximum,minor(price)-p+x.fee,x.interest],x.rows);
 }
 for(const [i,[price,initial,rate,save,n,ins,fee]] of [[100000,20000,0,0,4,200,1000],[10000,5000,12,12,1,100,50],[60000,0,0,0,3,0,0],[1000,1500,0,0,2,0,0]].entries()){
  const p=minor(price),b0=Math.min(p,minor(initial)),x=simple(p-b0,rate,n,minor(ins),minor(fee)),c=Math.max(0,Math.ceil((p-b0-(save?Math.round(b0*save/1200):0))/n));let b=b0;const rows=[];
  for(let m=1;m<=n;m++){b+=Math.round(b*save/1200)+c;rows.push(row(m,c,b));}
  add('credit-save','A11-08','credit_or_save',i,i%2?'Купить в кредит или накопить':'Кредит или накопление',[M('priceRubles',price,'цена'),M('initialRubles',initial,'начальная сумма'),R('annualRatePercent',rate,'ставка'),R('savingsRatePercent',save,'ставка накоплений'),N('months',n,'срок'),M('monthlyInsuranceRubles',ins,'ежемесячная страховка'),M('upfrontFeesRubles',fee,'разовые комиссии')],[b0+x.paid,x.maximum,b0+x.paid-p,c,b0+c*n,b,b-p,x.paid-c*n],rows,[{label:'Кредит',rows:x.rows},{label:'Накопления',rows}]);
 }
 for(const [i,[p,r,n,h,next,mode,fee]] of [[10000,12,1,2,1,'capitalized',10],[10000,12,1,2,1,'accrued_once',0],[10000,12,1,2,1,'interest_paid',0],[12000,0,3,2,3,'capitalized',0]].entries()){
  const P=minor(p),old=simple(P,r,n),rows=[];let b=P,cost=0,paid=0;
  // Fixed examples: 1% monthly with two holiday months, or zero interest.
  for(let j=1;j<=h;j++){const f=Math.round((mode==='capitalized'?b:P)*r/1200);cost+=f;if(mode==='capitalized')b+=f;if(j===h&&mode==='accrued_once')b+=cost;const v=mode==='interest_paid'?f:0;paid+=v;rows.push(row(j,v,b));}
  const x=simple(b,r,next),total=paid+x.paid+minor(fee);rows.push(...x.rows.map(y=>({...y,month:y.month+h})));
  add('credit-holiday','A11-09','credit_holiday',i,i%2?'Стоимость кредитных каникул':'Кредитные каникулы',[M('principalRubles',p,'сумма'),R('annualRatePercent',r,'ставка'),N('months',n,'срок'),N('holidayMonths',h,'каникулы'),N('newMonths',next,'срок после каникул'),E('interestTreatment',mode,'проценты',({capitalized:'капитализируются ежемесячно',accrued_once:'прибавляются в конце',interest_paid:'плачу ежемесячно'})[mode]),M('feesRubles',fee,'комиссии')],[old.paid,cost,b,Number(x.rows[0].amountMinor),total,total-old.paid],rows);
 }
 for(const [i,[p,r,pay,first,last,n,extra]] of [[120000,0,20000,'2026-10-31','2026-12-31',3,60000],[10100,12,10100,'2026-12-31','2026-12-31',1,100],[12000,0,6000,'2026-11-30','2026-12-31',2,0],[10000,0,0,'2026-12-31','2026-12-31',1,10000]].entries()){
  const f=fixed(minor(p-extra),r,minor(pay),n);if(f.b)throw Error('bad payoff');
  add('payoff-deadline','A12-05','payoff_deadline',i,i%2?'Досрочный взнос к сроку':'Закрыть долг к дате',[M('principalRubles',p,'сумма'),R('annualRatePercent',r,'ставка'),M('monthlyPaymentRubles',pay,'ежемесячный платеж'),D('asOf',first,'первый платеж'),D('through',last,'закрыть до')],[n,minor(extra),f.cost,minor(extra)+f.paid,0],f.rows);
 }
 for(const [i,[cash,cb,cr,cp,lb,lr,lp,n]] of [[20000,50000,24,5000,100000,12,10000,2],[100000,30000,12,5000,50000,6,5000,3],[10000,40000,0,10000,40000,0,10000,1],[0,0,0,0,10000,12,1000,1]].entries()){
  const metrics=[],schedules=[];
  for(const first of [true,false]){const x=first?Math.min(cb,cash):Math.min(cb,Math.max(0,cash-lb)),y=first?Math.min(lb,cash-x):Math.min(lb,cash),c=fixed(minor(cb-x),cr,minor(cp),n),l=fixed(minor(lb-y),lr,minor(lp),n),label=first?'Сначала карта':'Сначала кредит';metrics.push(minor(x),minor(y),c.cost+l.cost,c.b+l.b,minor(x+y)+c.paid+l.paid);schedules.push({label:label+' — карта',rows:c.rows},{label:label+' — кредит',rows:l.rows});}
  add('card-loan','A13-04','card_loan_compare',i,i%2?'Очередность погашения карты и кредита':'Кредитка или кредит',[M('availableRubles',cash,'доступно'),M('cardBalanceRubles',cb,'долг по карте'),R('cardRatePercent',cr,'ставка карты'),M('cardPaymentRubles',cp,'платеж карты'),M('loanBalanceRubles',lb,'долг по кредиту'),R('loanRatePercent',lr,'ставка кредита'),M('loanPaymentRubles',lp,'платеж кредита'),N('months',n,'срок')],metrics,[],schedules);
 }
 for(const [i,[p,inc,ex,base,r,d,yr,fee,int]] of [[10000,50000,30000,10000,36.5,10,365,100,200],[15000,60000,45000,15000,36.6,20,366,0,100],[10000,50000,10000,20000,18.25,2,365,0,0],[0,1000,2000,0,0,0,365,0,0]].entries()){
  const f=minor(inc-ex),pay=minor(p),pen=Math.round(minor(base)*r*d/yr/100),cost=pen+minor(fee+int);
  add('missed-payment','A13-09','missed_payment_budget',i,i%2?'Пропуск платежа и бюджет':'Пропуск платежа',[M('monthlyPaymentRubles',p,'ежемесячный платеж'),M('monthlyIncomeRubles',inc,'ежемесячные доходы'),M('monthlyExpensesRubles',ex,'ежемесячные расходы'),M('penaltyBaseRubles',base,'база неустойки'),R('penaltyRatePercent',r,'годовая неустойка'),E('daysLate',d,'дней просрочки',d+' дней'),E('yearDays',yr,'база года',yr+' дней'),M('feesRubles',fee,'комиссии'),M('additionalInterestRubles',int,'дополнительные проценты')],[f-pay,f,pen,cost,f-2*pay-cost,Math.max(0,2*pay+cost-f),2*f-2*pay-cost],[row(1,f,f),row(2,f-2*pay-cost,2*f-2*pay-cost)]);
 }
 for(const [i,[cash,commit,res,first,last,basis,d]] of [[10000,2000,1000,'2026-12-09','2026-12-19','cash',10],[1000,1500,500,'2026-12-09','2026-12-12','budget',3],[1000,0,0,'2026-12-09','2026-12-12','cash',3],[1000,0,0,'2026-12-09','2026-12-09','budget',0]].entries()){
  const free=minor(Math.max(0,cash-commit-res));
  add('daily-allowance','N64','daily_allowance',i,i%2?'Сколько тратить до зарплаты':'Дневной лимит до зарплаты',[M('availableRubles',cash,'доступно'),M('commitmentsRubles',commit,'обязательства'),M('reserveRubles',res,'резерв'),D('asOf',first,'сегодня'),D('through',last,'зарплата'),E('availabilityBasis',basis,'основа',basis==='cash'?'остаток средств':'остаток бюджета')],[d,free,minor(Math.max(0,commit+res-cash)),d?Math.floor(free/d):0]);
 }
 return {version:'cashneuro-acceptance-fixture/1',id:'empty-decision-scenario-adapters',dataSet:'empty_workspace',corpus:'public_dev',scenarios};
}
