/** Frozen public scenarios; no production calculator imports. */
export function buildPlanningAcceptance(){
 const variants=['baseline','conversational','structural','boundary'],scenarios=[];
 const minor=x=>BigInt(Math.round(Number(x)*100)),round=(a,b)=>(a*2n+b)/(b*2n),interest=(b,r)=>round(b*minor(r),120000n),min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const base='answer.calculation',money=x=>x+' рублей',rate=x=>x+'%',term=n=>n+' месяцев',field=(name,x)=>name+' '+x;
 const fmt=(title,fields,i)=>(i===1?'Посчитай ':i===2?'Рассчитай ':'')+title+': '+(i===2?[...fields].reverse():fields).join('; ');
 const checkInput=input=>Object.entries(input).map(([k,v])=>eq('input-'+k.toLowerCase(),base+'.input.'+k,v));
 const checks=(kind,values,input={},rows)=>[eq('kind',base+'.kind',kind),...checkInput(input),...values.map((v,i)=>eq('metric-'+i,base+'.metrics.'+i+'.value',String(v))),len('metric-count',base+'.metrics',values.length),...(rows?[eq('rows',base+'.rows',rows)]:[])];
 const completed=(text,checks,route='server')=>({text,status:'completed',route,checks:[...checks,abs('no-write','answer.proposal')]});
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+variants[i],links:Array.isArray(link)?link:[link],variant:variants[i],turns});
 const growth=(initial,r,n,contribution)=>{let b=initial;const rows=[];for(let m=1;m<=n;m++){let c=typeof contribution==='function'?contribution(m):contribution;b+=interest(b,r)+c;rows.push({month:m,amountMinor:String(c),closingMinor:String(b)});}return {b,rows};};
 const savings=(target,initial,r,n)=>{
  const t=minor(target),b=minor(initial);
  // Search the minimum whole-kopeck contribution; verify the adjacent lower amount.
  let lo=0n,hi=t;
  while(lo<hi){const mid=(lo+hi)/2n;if(growth(b,r,n,mid).b>=t)hi=mid;else lo=mid+1n;}
  const plan=growth(b,r,n,lo);
  if(plan.b<t||lo&&growth(b,r,n,lo-1n).b>=t)throw Error('savings minimality');
  return checks('savings_goal',[t,lo,n,plan.b],{targetRubles:String(target),initialRubles:String(initial),annualRatePercent:String(r),months:n},plan.rows);
 };
 for(const [i,[t,b,r,n]] of [[3500000,50000,10,36],[200000,10000,7.5,12],[70000,25000,15,7],[10000,12000,0,3]].entries()){
  const q=fmt('Ежемесячный взнос на цель',[field('цель',money(t)),field('начальная сумма',money(b)),field('ставка',rate(r)),field('срок',term(n))],i);
  add('minimum-saving-contribution','A09-02',i,[completed(q,savings(t,b,r,n)),completed('Теперь срок '+term(n+2),savings(t,b,r,n+2))]);
 }
 const goalTerm=(t,b,r,c)=>{let balance=minor(b),n=0;const target=minor(t),addition=minor(c);while(balance<target&&n<600){balance+=interest(balance,r)+addition;n++;}if(balance<target)throw Error('unreachable oracle');const plan=growth(minor(b),r,n,addition);if(n&&growth(minor(b),r,n-1,addition).b>=target)throw Error('nonminimal term');return checks('goal_term',[target,addition,n,plan.b],{targetRubles:String(t),initialRubles:String(b),annualRatePercent:String(r),monthlyAdditionRubles:String(c)},plan.rows);};
 for(const [i,[t,b,r,c]] of [[350000,50000,10,15000],[200000,50000,9,10000],[50000,20000,12,4500],[10000,10000,0,0]].entries()){
  const q=fmt('Срок накопления',[field('цель',money(t)),field('начальная сумма',money(b)),field('ставка',rate(r)),field('ежемесячное пополнение',money(c))],i);
  add('minimum-goal-term','A09-03',i,[completed(q,goalTerm(t,b,r,c))]);
 }
 const reserve=(e,n,b)=>checks('reserve',[minor(e)*BigInt(n),minor(b),max(0n,minor(e)*BigInt(n)-minor(b))],{monthlyExpensesRubles:String(e),reserveMonths:n,availableRubles:String(b)},[]);
 for(const [i,[e,n,b]] of [[75000,6,150000],[40000,3,20000],[55000,9,490000],[15000,3,45000]].entries()){
  add('emergency-reserve','A09-04',i,[completed(fmt('Финансовая подушка',[field('ежемесячные расходы',money(e)),field('запас',term(n)),field('доступно',money(b))],i),reserve(e,n,b)),completed('Теперь доступно '+money(b+10000),reserve(e,n,b+10000))]);
 }
 const irregular=(b,r,n,t,events)=>{
  const contributions=new Map(events.map(([m,v])=>[m,minor(v)])),plan=growth(minor(b),r,n,m=>contributions.get(m)??0n),paid=minor(b)+events.reduce((a,[,v])=>a+minor(v),0n);
  return checks('savings_schedule',[paid,plan.b-paid,plan.b,max(0n,minor(t)-plan.b)],{initialRubles:String(b),annualRatePercent:String(r),months:n,targetRubles:String(t),additions:events.map(([m,v])=>({month:m,amountRubles:String(v)}))},plan.rows);
 };
 for(const [i,[b,r,n,t,events]] of [[10000,12,6,90000,[[1,10000],[3,20000],[6,30000]]],[50000,9.5,8,130000,[[2,12000],[4,15000],[7,20000]]],[25000,8,12,120000,[[1,2000],[6,30000],[12,40000]]],[10000,0,4,10000,[[1,0],[4,0]]]].entries()){
  add('irregular-savings','A09-08',i,[completed(fmt('График накоплений',[field('начальная сумма',money(b)),field('ставка',rate(r)),field('срок',term(n)),field('цель',money(t)),field('пополнения в конце месяца',events.map(([m,v])=>m+':'+money(v)).join(' / '))],i),irregular(b,r,n,t,events))]);
 }
 const loanTerm=(p,r,c)=>{
  let b=minor(p),accrued=0n,rows=[],cap=minor(c);
  for(let m=1;b&&m<=600;m++){const charge=interest(b,r),paid=min(b+charge,cap);if(paid<=charge)throw Error('invalid loan oracle');b+=charge-paid;accrued+=charge;rows.push({month:m,amountMinor:String(paid),closingMinor:String(b)});}
  if(b)throw Error('unsettled loan oracle');
  return checks('loan_term',[rows.length,accrued,minor(p)+accrued],{principalRubles:String(p),annualRatePercent:String(r),monthlyPaymentRubles:String(c)},rows);
 };
 for(const [i,[p,r,c]] of [[150000,19,10000],[250000,14,18000],[80000,24,5000],[10001,0,1000]].entries()){
  add('payment-limited-loan-term','A10-06',i,[completed(fmt('Срок погашения кредита',[field('сумма',money(p)),field('ставка',rate(r)),field('ежемесячный платеж',money(c))],i),loanTerm(p,r,c)),completed('Теперь ежемесячный платеж '+money(c+1000),loanTerm(p,r,c+1000))]);
 }
 const affordability=(p,b,y,e,res,n)=>{
  const initial=minor(b)-minor(p),flow=minor(y)-minor(e),reserve=minor(res),rows=Array.from({length:n},(_,i)=>({month:i+1,amountMinor:String(flow),closingMinor:String(initial+flow*BigInt(i+1))}));
  const safe=initial>=reserve&&rows.every(row=>BigInt(row.closingMinor)>=reserve);
  return [...checks('affordability',[initial,flow,reserve,initial+flow*BigInt(n)],{priceRubles:String(p),availableRubles:String(b),monthlyIncomeRubles:String(y),monthlyExpensesRubles:String(e),reserveRubles:String(res),months:n},rows),contains('reserve-conclusion',base+'.assumptions.1',safe?'резерв сохраняется':'резерв нарушается')];
 };
 for(const [i,[p,b,y,e,res,n]] of [[100000,250000,100000,65000,120000,6],[130000,200000,80000,75000,90000,4],[80000,100000,60000,85000,10000,3],[30000,30000,30000,30000,0,2]].entries()){
  const q=fmt('Доступность покупки',[field('цена',money(p)),field('доступно',money(b)),field('ежемесячные доходы',money(y)),field('ежемесячные расходы',money(e)),field('резерв',money(res)),field('горизонт',term(n))],i);
  add('purchase-budget-and-reserve','A15-01',i,[completed(q,affordability(p,b,y,e,res,n)),completed('Теперь цена '+money(p+10000),affordability(p+10000,b,y,e,res,n))]);
 }
 const stress=(b,y,e,d,n)=>{
  const changed=round(minor(y)*(10000n-minor(d)),10000n),flow=changed-minor(e),start=minor(b),rows=Array.from({length:n},(_,i)=>({month:i+1,amountMinor:String(flow),closingMinor:String(start+flow*BigInt(i+1))})),short=rows.find(row=>BigInt(row.closingMinor)<0n);
  return checks('income_stress',[changed,flow,start+flow*BigInt(n),...(short?[short.month]:[])],{initialRubles:String(b),monthlyIncomeRubles:String(y),monthlyExpensesRubles:String(e),incomeDropPercent:String(d),months:n},rows);
 };
 for(const [i,[b,y,e,d,n]] of [[50000,100000,70000,20,6],[25000,85000,75000,35,6],[10000,65000,60000,10.5,5],[20000,20000,10000,100,3]].entries()){
  add('income-shock-shortage','A15-02',i,[completed(fmt('Сценарий снижения дохода',[field('начальная сумма',money(b)),field('ежемесячные доходы',money(y)),field('ежемесячные расходы',money(e)),field('снижение дохода',rate(d)),field('срок',term(n))],i),stress(b,y,e,d,n))]);
 }
 for(const [i,[b,e]] of [[350000,75000],[100000,90000],[10000,30000],[10000,0]].entries()){
  const vals=[minor(b),minor(e),...(e?[minor(b)/minor(e),minor(b)%minor(e)]:[])];
  const q=i===1?'На сколько месяцев хватит накоплений в размере '+money(b)+' при ежемесячных расходах '+money(e)+'?':fmt('Накопления без дохода',[field('начальная сумма',money(b)),field('ежемесячные расходы',money(e))],i);
  add('cash-runway-no-income','A15-03',i,[completed(q,checks('cash_runway',vals,{initialRubles:String(b),monthlyExpensesRubles:String(e)},[]))]);
 }
 const rent=(b,y,e,a,z,n)=>{const change=minor(z)-minor(a),flow=minor(y)-minor(e);return checks('rent_increase',[minor(e)+change,-change,minor(b)+flow*BigInt(n),minor(b)+(flow-change)*BigInt(n)],{initialRubles:String(b),monthlyIncomeRubles:String(y),monthlyExpensesRubles:String(e),currentRentRubles:String(a),newRentRubles:String(z),months:n},[]);};
 for(const [i,[b,y,e,a,z,n]] of [[100000,150000,110000,40000,55000,12],[0,90000,85000,35000,50000,6],[60000,100000,70000,20000,30000,5],[0,60000,60000,60000,60000,2]].entries()){
  add('rent-increase-budget','A15-04',i,[completed(fmt('Повышение аренды',[field('начальная сумма',money(b)),field('ежемесячные доходы',money(y)),field('ежемесячные расходы',money(e)),field('прежняя аренда',money(a)),field('новая аренда',money(z)),field('срок',term(n))],i),rent(b,y,e,a,z,n)),completed('Теперь новая аренда '+money(z+5000),rent(b,y,e,a,z+5000,n))]);
 }
 const deposit=(p,r,n,cap,c)=>{let b=minor(p),income=0n,rows=[];for(let m=1;m<=n;m++){const opening=b,earned=interest(b,r);income+=earned;b+=minor(c)+(cap?earned:0n);rows.push({month:m,openingMinor:String(opening),interestMinor:String(earned),additionMinor:String(minor(c)),closingMinor:String(b)});}return {contributed:minor(p)+minor(c)*BigInt(n),income,ending:b+(cap?0n:income),rows};};
 const depositChecks=(p,r,n,cap,c)=>{const v=deposit(p,r,n,cap,c);return [eq('kind',base+'.kind','deposit'),...checkInput({principalRubles:String(p),annualRatePercent:String(r),months:n,capitalization:cap,monthlyAdditionRubles:String(c)}),eq('contributed',base+'.contributedMinor',String(v.contributed)),eq('interest',base+'.interestMinor',String(v.income)),eq('ending',base+'.endingMinor',String(v.ending)),eq('rows',base+'.rows',v.rows)];};
 for(const [i,[p,r,n,c]] of [[100000,12,6,5000],[150000,9,9,2500],[70000,14.5,12,3500],[10000,0,3,0]].entries()){
  const q=i===1?'Вклад '+money(p)+' под '+rate(r)+' на '+term(n)+' с капитализацией и пополнением '+money(c)+' в конце каждого месяца.':fmt('Вклад',[field('сумма',money(p)),field('ставка',rate(r)),field('срок',term(n)),field('капитализация','да'),field('ежемесячное пополнение',money(c))],i);
  add('capitalized-deposit-contributions',['A14-01','A14-03'],i,[completed(q,depositChecks(p,r,n,true,c)),completed('Без капитализации',depositChecks(p,r,n,false,c))]);
 }
 for(const [i,[p,r,n,c,fees,tax,cap]] of [[100000,12,12,5000,700,1400,true],[250000,8,6,10000,2000,1000,false],[90000,15,9,0,0,300,true],[1000,0,2,0,100,0,false]].entries()){
  const v=deposit(p,r,n,cap,c),net=v.income-minor(fees)-minor(tax),percent=round((net<0n?-net:net)*10000n,v.contributed)*(net<0n?-1n:1n);
  add('deposit-net-with-costs','A14-05',i,[completed(fmt('Чистый доход по вкладу',[field('сумма',money(p)),field('ставка',rate(r)),field('срок',term(n)),field('капитализация',cap?'да':'нет'),field('ежемесячное пополнение',money(c)),field('комиссии',money(fees)),field('налог',money(tax))],i),checks('deposit_net',[v.income,minor(fees),minor(tax),net,v.contributed+net,percent],{principalRubles:String(p),annualRatePercent:String(r),months:n,capitalization:cap,monthlyAdditionRubles:String(c),feesRubles:String(fees),taxRubles:String(tax)},[]))]);
 }
 // Exhaustive inverse-loan oracle in bounded artificial cases: every larger
 // principal up to cap*n is excluded by a real simulated adjusted instalment.
 const capacity=(c,r,n)=>{
  const cap=minor(c),bps=minor(r),den=120000n,pow=(den+bps)**BigInt(n),basePower=den**BigInt(n);
  const simulate=p=>{let b=p,accrued=0n;const ordinary=bps?max(round(p*bps*pow,den*(pow-basePower)),interest(p,r)+1n):max(1n,round(p,BigInt(n)));let first=0n;
   for(let m=1;m<=n&&b;m++){const charge=interest(b,r),principal=m===n?b:min(b,ordinary-charge),pay=principal+charge;if(pay>cap||principal<=0n)return null;if(!m||m===1)first=pay;b-=principal;accrued+=charge;}return b===0n?{first,accrued}:null;};
  for(let p=cap*BigInt(n);p>0n;p--){const result=simulate(p);if(result)return checks('loan_capacity',[p,result.first,result.accrued],{monthlyPaymentRubles:String(c),annualRatePercent:String(r),months:n},[]);}
  throw Error('capacity oracle');
 };
 for(const [i,[c,r,n]] of [[20,12,12],[35,18,8],[50,24,10],[0.03,0,6]].entries()){
  add('maximum-loan-capacity','A10-05',i,[completed(fmt('Доступная сумма кредита',[field('ежемесячный платеж',money(c)),field('ставка',rate(r)),field('срок',term(n))],i),capacity(c,r,n))]);
 }

 // Open-scope controls: concrete, independently frozen cash-runway and
 // capitalization comparisons. These are public regression, not holdout.
 for(const [i,[b,e]] of [[120000,30000],[150000,40000],[30000,60000],[90000,30000]].entries()){
  const vals=[minor(b),minor(e),minor(b)/minor(e),minor(b)%minor(e)];
  const q=i===0?'На сколько месяцев хватит накоплений в размере 120000 рублей при ежемесячных расходах 30000 рублей?':fmt('Накопления без дохода',[field('начальная сумма',money(b)),field('ежемесячные расходы',money(e))],i);
  add('open-reserve-months',['X31','A15-03'],i,[completed(q,checks('cash_runway',vals,{initialRubles:String(b),monthlyExpensesRubles:String(e)},[]))]);
 }
 for(const [i,[p,r,n]] of [[100000,12,2],[125000,12,3],[200000,6,2],[100000,0,2]].entries()){
  const q=i===0?'Вклад 100000 рублей под 12% годовых на 2 месяца с капитализацией.':fmt('Вклад',[field('сумма',money(p)),field('ставка',rate(r)),field('срок',term(n)),field('капитализация','да'),field('ежемесячное пополнение',money(0))],i);
  const a=deposit(p,r,n,true,0),b=deposit(p,r,n,false,0);
  if(i===0&&(a.ending!==10201000n||b.ending!==10200000n))throw Error('capitalization public control');
  // Omitted optional top-ups remain absent in the input; the full schedule
  // independently proves that the effective addition is zero each month.
  const oracle=cap=>depositChecks(p,r,n,cap,0).map(c=>i===0&&c.id==='input-monthlyadditionrubles'?abs(c.id,c.path):c);
  add('open-deposit-capitalization',['X36','A14-01'],i,[completed(q,oracle(true)),completed('Без капитализации',oracle(false))]);
 }
 const fixture={version:'cashneuro-acceptance-fixture/1',id:'empty-planning-deep-variants',dataSet:'empty_workspace',corpus:'public_dev',scenarios};
 const turns=scenarios.flatMap(s=>s.turns);if(scenarios.length>80||turns.length>128||new Set(scenarios.map(s=>s.id)).size!==scenarios.length)throw Error('fixture bounds');
 for(const t of turns){if(new Set(t.checks.map(c=>c.id)).size!==t.checks.length||t.checks.some(c=>!/^[a-z0-9][a-z0-9-]{0,59}$/.test(c.id)))throw Error('check ids');}
 return fixture;
}
