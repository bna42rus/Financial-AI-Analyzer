/** Public developer corpus. Formulae are independent of Analyzer implementation; never import runtime calculators here. */
export function buildFinancialAcceptance(){
 const variants=['baseline','conversational','structural','boundary'];
 const scenarios=[],den=120000n,minor=x=>BigInt(Math.round(Number(x)*100)),min=(a,b)=>a<b?a:b;
 const rounded=(a,b)=>(a*2n+b)/(b*2n);
 const interest=(balance,bps)=>rounded(balance*bps,den);
 const payment=(balance,bps,n)=>{
  if(n<1)throw Error('invalid term');
  if(bps===0n)return rounded(balance,BigInt(n))||1n;
  // Discount the future payment stream independently, then cross-check the exact rational result.
  const rate=Number(bps)/Number(den),pv=Array.from({length:n},(_,i)=>(1+rate)**(-i-1)).reduce((a,b)=>a+b,0);
  const approx=BigInt(Math.round(Number(balance)/pv));
  const power=(den+bps)**BigInt(n),base=den**BigInt(n);
  const exact=rounded(balance*bps*power,den*(power-base));
  if(exact!==approx)throw Error('annuity oracle rounding disagreement');
  const floor=interest(balance,bps)+1n;
  return exact>floor?exact:floor;
 };
 const noWrite={id:'no-write',path:'answer.proposal',op:'absent'};
 const eq=(id,path,value)=>({id:id.toLowerCase(),path,op:'eq',value});
 const len=(id,path,value)=>({id,path,op:'length',value});
 const abs=(id,path)=>({id,path,op:'absent'});
 const turn=(text,checks)=>({text,status:'completed',route:'server',checks:[...checks,noWrite]});
 const add=(id,links,i,turns)=>scenarios.push({id:id+'-'+variants[i],links,variant:variants[i],turns});
 const desc=(p,r,n,scheme,extra='',order=false)=>{
  const fields=['сумма '+p+' рублей','ставка '+r+'%','срок '+n+' месяцев',...(scheme?['схема '+(scheme==='annuity'?'аннуитетная':'дифференцированная')]:[]),...(extra?[extra]:[])];
  if(order)fields.reverse();
  return 'Кредит: '+fields.join('; ');
 };
 const label=(title,fields,i)=>(i===1?'Посчитай ':i===2?'Рассчитай ':'')+title+': '+(i===2?[...fields].reverse():fields).join('; ');
 const loan=(p,r,n,scheme,events=[],rates=[])=>{
  const principal=minor(p);let balance=principal,bps=minor(r),regular=payment(balance,bps,n),equalPrincipal=rounded(balance,BigInt(n))||1n,rows=[];
  for(let m=1;m<=n&&balance>0n;m++){
   const change=rates.find(e=>e.month===m);if(change){bps=minor(change.rate);regular=payment(balance,bps,n-m+1);}
   const opening=balance,charge=interest(opening,bps);
   const amortization=m===n?balance:scheme==='annuity'?min(balance,regular-charge):min(balance,equalPrincipal);
   if(amortization<=0n)throw Error('oracle nonamortizing');
   balance-=amortization;
   const event=events.find(e=>e.month===m),requested=event?minor(event.amount):0n,extra=min(balance,requested);
   balance-=extra;
   rows.push({month:m,openingMinor:String(opening),annualRateBps:Number(bps),interestMinor:String(charge),principalMinor:String(amortization),paymentMinor:String(amortization+charge),extraMinor:String(extra),unusedExtraMinor:String(requested-extra),closingMinor:String(balance)});
   if(event&&balance&&event.strategy==='reduce_payment'){
    regular=payment(balance,bps,n-m);equalPrincipal=rounded(balance,BigInt(n-m))||1n;
   }
  }
  if(balance!==0n)throw Error('loan not settled');
  const sum=key=>rows.reduce((a,x)=>a+BigInt(x[key]),0n);
  const total=sum('paymentMinor')+sum('extraMinor'),accrued=sum('interestMinor');
  if(total!==principal+accrued||sum('principalMinor')+sum('extraMinor')!==principal)throw Error('loan invariant');
  return {principalMinor:String(principal),regularPaymentMinor:rows[0].paymentMinor,interestMinor:String(accrued),totalPaidMinor:String(total),months:rows.length,rows,unappliedPrepayments:events.filter(e=>e.month>rows.length).map(e=>e.month)};
 };
 const loanGold=(p,r,n,scheme,events=[],rates=[])=>{
  const value=loan(p,r,n,scheme,events,rates),baseline=loan(p,r,n,scheme,[],rates);
  return {...value,interestSavedMinor:String(BigInt(baseline.interestMinor)-BigInt(value.interestMinor)),monthsSaved:baseline.months-value.months};
 };
 const loanChecks=(p,r,n,scheme,events=[],rates=[],prefix='answer.calculation',id='loan')=>{
  const v=loanGold(p,r,n,scheme,events,rates);
  const check=(key,value)=>eq(id+'-'+key.replaceAll('.','-'),prefix+'.'+key,value);
  return [check('kind','loan'),check('input.payment',scheme),check('input.months',n),
   ...['principalMinor','regularPaymentMinor','interestMinor','totalPaidMinor','months','interestSavedMinor','monthsSaved','unappliedPrepayments'].map(k=>check(k,v[k])),
   ...(v.rows.length<=100?[check('rows',v.rows)]:[len(id+'-schedule',prefix+'.rows',v.rows.length),check('rows.0',v.rows[0]),check('rows.12',v.rows[12]),check('rows.59',v.rows[59]),check('rows.99',v.rows[99])]),
   ...(events.length?[check('input.prepayments',events.map(e=>({month:e.month,amountRubles:String(e.amount),strategy:e.strategy})))]:[]),
   ...(rates.length?[check('input.rateChanges',rates.map(e=>({month:e.month,annualRatePercent:String(e.rate)})))]:[])
  ];
 };
 const section=(i)=>'answer.report.sections.'+i+'.calculation';
 const pair=(a,b)=>[len('sections','answer.report.sections',2),...a,...b];
 const compare=(a,b)=>'Сравни новые варианты: вариант 1: '+a+'; вариант 2: '+b;
 const eventText=events=>'досрочные взносы '+events.map(e=>e.month+':'+e.amount+' рублей '+(e.strategy==='reduce_term'?'уменьшить срок':'уменьшить платеж')).join(' / ');
 const basicCases=[[1000000,20,60],[150000,17,18],[120000,12,24],[1000,12,1]];
 for(const [i,[p,r,n]] of basicCases.entries()){
  const a=loanGold(p,r,n,'annuity'),b=loanGold(p,r,n,'differentiated'),ai=BigInt(a.interestMinor),bi=BigInt(b.interestMinor);
  const question=i===0?'Рассчитай кредит на миллион под 20 процентов на пять лет':i===1?'Кредит '+p+' рублей под '+r+'% на '+n+' месяцев.':desc(p,r,n,null,'',i===2);
  const gold=pair(loanChecks(p,r,n,'annuity',[],[],section(0),'a'),loanChecks(p,r,n,'differentiated',[],[],section(1),'b'));
  add('loan-two-schemes',['A10-01','A10-02'],i,[turn(question,gold),turn('Что выгоднее?',[...gold,eq('comparison','result.outcome.kind','loan_comparison'),eq('winners','result.outcome.winnerIndexes',ai===bi?[0,1]:ai<bi?[0]:[1]),eq('interest-difference','result.outcome.deltasFromFirstMinor',['0',String(bi-ai)])])]);
  const scheme=i%2?'differentiated':'annuity',single=loanChecks(p,r,n,scheme);
  add('loan-monthly-graph',['A10-03','A10-04'],i,[turn(desc(p,r,n,scheme,'',i===2),single),turn('Покажи график платежей и процентов', [...single,eq('chart','answer.presentation.format','chart')])]);
 }
 for(const [i,[p,r,n,r2,n2]] of [[120000,12,12,18,24],[200000,20,24,12,36],[250000,14,18,10,30],[12000,0,12,0,6]].entries()){
  const a=desc(p,r,n,'annuity','',i===2),b=desc(p,r2,n2,'annuity','',i===2);
  add('loan-different-offers',['A10-07'],i,[turn(compare(a,b),pair(loanChecks(p,r,n,'annuity',[],[],section(0),'a'),loanChecks(p,r2,n2,'annuity',[],[],section(1),'b')))]);
 }
 for(const [i,[p,r,n,next,m]] of [[150000,12,24,18,13],[230000,24,36,12,13],[90000,10,18,15,13],[12000,12,13,0,13]].entries()){
  const base=desc(p,r,n,'annuity','',i===2);
  add('loan-rate-transition',['A10-10'],i,[turn(base,loanChecks(p,r,n,'annuity')),turn('Теперь изменения ставки '+m+':'+next+'%',loanChecks(p,r,n,'annuity',[],[{month:m,rate:next}]))]);
 }
 for(const [i,[p,r,n,amount]] of [[120000,12,12,20000],[210000,18,24,50000],[95000,14,18,10000],[12000,0,12,500]].entries()){
  const shorten=[{month:6,amount,strategy:'reduce_term'}],reduce=[{month:6,amount,strategy:'reduce_payment'}];
  const a=desc(p,r,n,'annuity',eventText(shorten),i===2),b=desc(p,r,n,'annuity',eventText(reduce),i===2);
  add('prepayment-two-strategies',['A12-01'],i,[turn(compare(a,b),pair(loanChecks(p,r,n,'annuity',shorten,[],section(0),'a'),loanChecks(p,r,n,'annuity',reduce,[],section(1),'b')))]);
  add('prepayment-sixth-month',['A12-02','A12-04'],i,[turn(desc(p,r,n,'annuity','',i===2),loanChecks(p,r,n,'annuity')),turn('Теперь '+eventText(shorten),loanChecks(p,r,n,'annuity',shorten))]);
  const recurring=[1,2,3,4].map(month=>({month,amount:5000,strategy:i%2?'reduce_payment':'reduce_term'}));
  add('prepayment-recurring',['A12-03'],i,[turn(desc(p,r,n,'annuity',eventText(recurring),i===2),loanChecks(p,r,n,'annuity',recurring))]);
  const overshoot=[{month:1,amount:p+1000,strategy:'reduce_term'},{month:3,amount:100,strategy:'reduce_term'}];
  add('prepayment-over-balance',['A12-09'],i,[turn(desc(p,r,n,'annuity',eventText(overshoot),i===2),loanChecks(p,r,n,'annuity',overshoot))]);
  const now=[{month:1,amount,strategy:'reduce_term'}],later=[{month:3,amount,strategy:'reduce_term'}];
  add('prepayment-timing',['A12-10'],i,[turn(compare(desc(p,r,n,'annuity',eventText(now),i===2),desc(p,r,n,'annuity',eventText(later),i===2)),pair(loanChecks(p,r,n,'annuity',now,[],section(0),'a'),loanChecks(p,r,n,'annuity',later,[],section(1),'b')))]);
 }
 const mortgage=(p,down,r,n,fee,insurance)=>{
  const a=loanGold(p-down,r,n,'annuity'),insuranceTotal=minor(insurance)*BigInt(a.months),cost=BigInt(a.interestMinor)+insuranceTotal+minor(fee);
  return {metrics:[BigInt(a.principalMinor),BigInt(a.regularPaymentMinor)+minor(insurance),BigInt(a.interestMinor),insuranceTotal,minor(fee),cost,minor(p)+cost].map(String),rows:a.rows.map(row=>({month:row.month,amountMinor:String(BigInt(row.paymentMinor)+minor(insurance)),closingMinor:row.closingMinor}))};
 };
 const mortgageText=(p,down,r,n,fee,insurance,i,title='Ипотека')=>label(title,['цена '+p+' рублей','первоначальный взнос '+down+' рублей','ставка '+r+'%','срок '+n+' месяцев','разовые комиссии '+fee+' рублей','ежемесячная страховка '+insurance+' рублей'],i);
 const metricChecks=(id,prefix,kind,values)=>[eq(id+'-kind',prefix+'.kind',kind),...values.map((v,i)=>eq(id+'-metric-'+i,prefix+'.metrics.'+i+'.value',String(v)))];
 const mortgageChecks=(p,down,r,n,fee,insurance,prefix='answer.calculation',id='mortgage')=>{
  const v=mortgage(p,down,r,n,fee,insurance);
  return [...metricChecks(id,prefix,'secured_loan',v.metrics),eq(id+'-duration',prefix+'.input.months',n),eq(id+'-rate',prefix+'.input.annualRatePercent',String(r)),eq(id+'-price',prefix+'.input.priceRubles',String(p)),eq(id+'-down',prefix+'.input.downPaymentRubles',String(down)),eq(id+'-fee',prefix+'.input.upfrontFeesRubles',String(fee)),eq(id+'-insurance',prefix+'.input.monthlyInsuranceRubles',String(insurance)),...(v.rows.length<=100?[eq(id+'-rows',prefix+'.rows',v.rows)]:[len(id+'-schedule',prefix+'.rows',v.rows.length),...[0,11,12,59,99].map(k=>eq(id+'-row-'+k,prefix+'.rows.'+k,v.rows[k]))])];
 };
 for(const [i,[p,down,r,fee,insurance]] of [[10000000,3500000,10,15000,1000],[6000000,1500000,12,20000,1200],[8500000,2000000,8,0,750],[1200000,200000,0,0,0]].entries()){
  const a=mortgageText(p,down,r,240,fee,insurance,i),b=mortgageText(p,down,r,360,fee,insurance,i);
  add('mortgage-twenty-vs-thirty',['A11-03'],i,[turn(compare(a,b),pair(mortgageChecks(p,down,r,240,fee,insurance,section(0),'a'),mortgageChecks(p,down,r,360,fee,insurance,section(1),'b')))]);
  const d=down+Math.floor((p-down)/3),n=24;
  add('mortgage-down-payment-edit',['A11-07'],i,[turn(mortgageText(p,down,r,n,fee,insurance,i),mortgageChecks(p,down,r,n,fee,insurance)),turn('Теперь первоначальный взнос '+d+' рублей',mortgageChecks(p,d,r,n,fee,insurance))]);
 }
 for(const [i,[p,down,r,r2,n,fee,ins]] of [[1500000,300000,10,14,36,1500,3500],[900000,150000,12,18,24,2000,4500],[2000000,500000,8,11,48,0,6000],[120000,20000,0,0,12,0,500]].entries()){
  add('car-insurance-alternatives',['A11-06'],i,[turn(compare(mortgageText(p,down,r,n,fee,ins,i,'Автокредит'),mortgageText(p,down,r2,n,fee,0,i,'Автокредит')),pair(mortgageChecks(p,down,r,n,fee,ins,section(0),'a'),mortgageChecks(p,down,r2,n,fee,0,section(1),'b')))]);
 }
 for(const [i,[p,r,n,r2,n2,fee]] of [[120000,18,12,6,12,500],[300000,20,24,14,36,2000],[80000,24,18,8,12,1000],[12000,0,12,0,12,0]].entries()){
  const old=loanGold(p,r,n,'annuity'),next=loanGold(p,r2,n2,'annuity');
  const saved=BigInt(old.totalPaidMinor)-BigInt(next.totalPaidMinor)-minor(fee);
  let cumulative=-minor(fee),all=[cumulative];
  for(let m=0;m<Math.max(old.rows.length,next.rows.length);m++){cumulative+=BigInt(old.rows[m]?.paymentMinor??0)-BigInt(next.rows[m]?.paymentMinor??0);all.push(cumulative);}
  if(cumulative!==saved)throw Error('refinance invariant');
  const payback=all.findIndex((_,k)=>all.slice(k).every(x=>x>=0n));
  const values=[old.regularPaymentMinor,next.regularPaymentMinor,String(BigInt(old.regularPaymentMinor)-BigInt(next.regularPaymentMinor)),String(saved),String(minor(fee)),...(payback<0?[]:[String(payback)])];
  const text=label('Рефинансирование',['остаток '+p+' рублей','текущая ставка '+r+'%','оставшийся срок '+n+' месяцев','новая ставка '+r2+'%','новый срок '+n2+' месяцев','разовые расходы '+fee+' рублей'],i);
  add('refinance-break-even',['A11-05'],i,[turn(text,[...metricChecks('refinance','answer.calculation','refinance',values),len('metric-count','answer.calculation.metrics',values.length),...(payback<0?[abs('no-fake-payback','answer.calculation.metrics.5')]:[])])]);
 }
 const debtPlan=(budget,debtData,method)=>{
  const active=debtData.map(([b,r,m],i)=>({balance:minor(b),rate:minor(r),minimum:minor(m),i})),rows=[];let accrued=0n;
  for(let month=1;month<=100;month++){
   let cash=minor(budget);
   for(const d of active){if(d.balance){const charge=interest(d.balance,d.rate);d.balance+=charge;accrued+=charge;const paid=min(d.minimum,d.balance);d.balance-=paid;cash-=paid;}}
   if(cash<0n)throw Error('oracle budget insufficient');
   const ordered=active.filter(d=>d.balance>0n).sort((a,b)=>method==='rate'?Number(b.rate-a.rate)||a.i-b.i:Number(a.balance-b.balance)||a.i-b.i);
   for(const d of ordered){const x=min(cash,d.balance);d.balance-=x;cash-=x;}
   const balance=active.reduce((a,d)=>a+d.balance,0n);
   rows.push({month,amountMinor:String(minor(budget)-cash),closingMinor:String(balance)});
   if(!balance){
    if(rows.reduce((a,x)=>a+BigInt(x.amountMinor),0n)!==debtData.reduce((a,d)=>a+minor(d[0]),0n)+accrued)throw Error('debt invariant');
    return {rows,accrued:String(accrued)};
   }
  }throw Error('debt oracle too long');
 };
 const debtChecks=(budget,debts)=>{
  const expensive=debtPlan(budget,debts,'rate'),small=debtPlan(budget,debts,'balance');
  return [...metricChecks('debt','answer.calculation','debt_strategies',[expensive.accrued,expensive.rows.length,small.accrued,small.rows.length]),
   eq('budget','answer.calculation.input.monthlyBudgetRubles',String(budget)),eq('all-debts','answer.calculation.input.debts',debts.map(([b,r,m])=>({balanceRubles:String(b),annualRatePercent:String(r),minimumRubles:String(m)}))),
   eq('avalanche','answer.calculation.debtSchedules.0.rows',expensive.rows),eq('snowball','answer.calculation.debtSchedules.1.rows',small.rows)];
 };
 for(const [i,[budget,held,debts]] of [[5000,1000,[[10000,24,1000],[3000,6,500]]],[7000,1500,[[25000,20,1000],[6000,12,1000],[9000,8,500]]],[6000,1000,[[20000,30,1200],[8000,10,500]]],[2000,500,[[2000,0,500],[3000,0,500]]]].entries()){
  const text=label('Очередность погашения долгов',['бюджет на месяц '+budget+' рублей','долги '+debts.map(([b,r,m])=>b+' рублей под '+r+'% минимум '+m+' рублей').join(' / ')],i);
  add('multiple-debt-strategies',['A12-06','A12-07'],i,[turn(text,debtChecks(budget,debts))]);
  add('debt-budget-reduction',['A12-08'],i,[turn(text,debtChecks(budget,debts)),turn('Теперь бюджет на месяц '+(budget-held)+' рублей',debtChecks(budget-held,debts))]);
 }
 const deposit=(p,r,n,capital,addition)=>{
  let balance=minor(p),contributed=balance,total=0n;const rows=[];
  for(let m=1;m<=n;m++){const opening=balance,earned=interest(balance,minor(r)),extra=minor(addition);balance+=extra+(capital?earned:0n);contributed+=extra;total+=earned;rows.push({month:m,openingMinor:String(opening),interestMinor:String(earned),additionMinor:String(extra),closingMinor:String(balance)});}
  return {contributedMinor:String(contributed),interestMinor:String(total),endingMinor:String(balance+(capital?0n:total)),rows};
 };
 const depositText=(p,r,n,cap,add,i)=>label('Вклад',['сумма '+p+' рублей','ставка '+r+'%','срок '+n+' месяцев','капитализация '+(cap?'да':'нет'),'ежемесячное пополнение '+add+' рублей'],i);
 const depositChecks=(p,r,n,capital,add,prefix,id)=>{const v=deposit(p,r,n,capital,add);return [eq(id+'-kind',prefix+'.kind','deposit'),eq(id+'-duration',prefix+'.input.months',n),eq(id+'-rate',prefix+'.input.annualRatePercent',String(r)),eq(id+'-cap',prefix+'.input.capitalization',capital),...Object.entries(v).map(([k,value])=>eq(id+'-'+k,prefix+'.'+k,value))];};
 for(const [i,[p,r,n,r2,n2,monthly]] of [[100000,12,6,14,12,0],[150000,8,3,10,9,5000],[70000,16,12,12,18,1000],[1200,0,1,0,2,0]].entries()){
  add('deposits-different-terms',['A14-02'],i,[turn(compare(depositText(p,r,n,true,monthly,i),depositText(p,r2,n2,false,monthly,i)),pair(depositChecks(p,r,n,true,monthly,section(0),'a'),depositChecks(p,r2,n2,false,monthly,section(1),'b')))]);
 }
 const cashChecks=(initial,events)=>{
  const byDay=new Map();for(const [date,kind,value] of events){byDay.set(date,(byDay.get(date)??0n)+(kind==='доход'?minor(value):-minor(value)));}
  let balance=minor(initial),lowest=balance,days=[];
  for(const [date,amount] of [...byDay].sort(([a],[b])=>a.localeCompare(b))){balance+=amount;lowest=min(balance,lowest);days.push({date,amountMinor:String(amount),closingMinor:String(balance)});}
  return [...metricChecks('cash','answer.calculation','cash_schedule',[balance,lowest,lowest<0n?-lowest:0n,minor(initial)-lowest]),eq('daily-rows','answer.calculation.days',days),eq('opening','answer.calculation.input.initialRubles',String(initial))];
 };
 for(const [i,[initial,events]] of [[5000,[['2026-12-10','расход',6000],['2026-12-15','доход',15000],['2026-12-17','расход',3000]]],[10000,[['2026-12-12','расход',12000],['2026-12-12','доход',1000],['2026-12-16','доход',8000],['2026-12-18','расход',900]]],[8000,[['2026-12-18','доход',5000],['2026-12-10','расход',4500],['2026-12-13','расход',5000]]],[1000,[['2026-12-10','расход',1000],['2026-12-15','доход',1000],['2026-12-15','расход',1000]]]].entries()){
  const text=label('Кассовый план',['начальная сумма '+initial+' рублей','начиная с 2026-12-10','по дату 2026-12-20','события '+events.map(e=>e[0]+' '+e[1]+' '+e[2]+' рублей').join(' / ')],i);
  const checks=cashChecks(initial,events);
  add('cash-plan-and-shortage',['A15-06','A15-07','A15-08','N36'],i,[turn(text,checks),turn('В какие дни может не хватить денег на известные платежи',checks),turn('Сколько нужно держать на счете с учетом ближайших обязательств',checks)]);
  const index=events.findIndex(e=>e[1]==='расход'),removed=events[index],kept=events.filter((_,k)=>k!==index);
  add('cash-cancel-expense',['A15-09'],i,[turn(text,checks),turn('Отмени в расчете расход '+removed[2]+' рублей на '+removed[0],cashChecks(initial,kept))]);
 }

 // A zero annual rate must be treated as supplied, not missing.
 // Every instalment, final balance and both schemes are checked.
 for(const [i,[p,n]] of [[120000,12],[60000,6],[150000,12],[1001,3]].entries()){
  const q=i===0?'Кредит 120000 рублей под 0% на 12 месяцев.':desc(p,0,n,null,'',i===2);
  const gold=pair(loanChecks(p,0,n,'annuity',[],[],section(0),'a'),loanChecks(p,0,n,'differentiated',[],[],section(1),'b'));
  add('open-zero-interest-both-schemes',['X35','A10-01','A10-02'],i,[turn(q,gold),turn('Что выгоднее?',[...gold,eq('comparison','result.outcome.kind','loan_comparison'),eq('winners','result.outcome.winnerIndexes',[0,1]),eq('interest-difference','result.outcome.deltasFromFirstMinor',['0','0'])])]);
 }
 const fixture={version:'cashneuro-acceptance-fixture/1',id:'empty-finance-deep-variants',dataSet:'empty_workspace',corpus:'public_dev',scenarios};
 const ids=new Set(),turnCount=scenarios.reduce((a,s)=>a+s.turns.length,0);
 if(scenarios.length>80||turnCount>128)throw Error('fixture bounds '+scenarios.length+'/'+turnCount);
 for(const s of scenarios){if(ids.has(s.id)||s.id.length>60)throw Error('bad scenario id '+s.id);ids.add(s.id);
  for(const t of s.turns){const keys=t.checks.map(c=>c.id);if(new Set(keys).size!==keys.length||keys.length>60||keys.some(k=>!(/^[a-z0-9][a-z0-9-]{0,59}$/u.test(k))))throw Error('bad checks '+s.id+' '+keys.join(','));
   // IDs are case-sensitive paths, but the fixture id grammar is lowercase.
  }
 }
 return fixture;
}
