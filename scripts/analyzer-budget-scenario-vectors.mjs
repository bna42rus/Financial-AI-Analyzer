// Independent integer oracles. No analyzer imports.
export function buildBudgetScenarioFixtures(){
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const eq=(id,path,value)=>({id,path,op:'eq',value});
 const rub=x=>String(x)+' рублей',rate=x=>String(x)+'%',term=x=>String(x)+' месяцев';
 const turn=(q,kind,input,values,rows=[])=>({text:q,status:'completed',route:'server',checks:[eq('kind','answer.calculation.kind',kind),...Object.entries(input).map(([k,v])=>eq('input-'+k.toLowerCase(),'answer.calculation.input.'+k,v)),...values.map((v,i)=>eq('metric-'+i,'answer.calculation.metrics.'+i+'.value',String(v))),{id:'metric-count',path:'answer.calculation.metrics',op:'length',value:values.length},eq('schedule','answer.calculation.rows',rows),{id:'no-write',path:'answer.proposal',op:'absent'}]});
 const add=(id,link,i,t)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns:[t]});
 const minor=x=>Math.round(x*100);
 const savings=(target,initial,r,n,bonuses={})=>{
  const simulate=c=>{let b=initial,interest=0,rows=[];for(let m=1;m<=n;m++){const earned=Math.floor((b*r+60000)/120000),a=c+(bonuses[m]??0);interest+=earned;b+=earned+a;rows.push({month:m,amountMinor:String(a),closingMinor:String(b)});}return {b,interest,rows};};
  let l=0,h=target;while(l<h){const mid=Math.floor((l+h)/2);if(simulate(mid).b>=target)h=mid;else l=mid+1;}const out=simulate(l);if(out.b<target||l&&simulate(l-1).b>=target)throw Error('minimality');return {...out,c:l};
 };
 const heads=['','Посчитай ','Рассчитай ',''];
 for(const [i,[t,b,r,n,inc,ex,other]] of [[120000,0,0,12,100000,70000,5000],[360000,60000,12,12,95000,60000,12000],[400000,0,0,10,50000,55000,0],[10000,15000,0,1,10000,10000,0]].entries()){
  const a=savings(minor(t),minor(b),minor(r),n),free=minor(inc-ex-other);
  add('goal-budget','N28',i,turn(heads[i]+'Цель и бюджет: цель '+rub(t)+'; начальная сумма '+rub(b)+'; ставка '+rate(r)+'; срок '+term(n)+'; ежемесячные доходы '+rub(inc)+'; ежемесячные расходы '+rub(ex)+'; дополнительные обязательства в месяц '+rub(other),'goal_budget_gap',{targetRubles:String(t),initialRubles:String(b),annualRatePercent:String(r),months:n,monthlyIncomeRubles:String(inc),monthlyExpensesRubles:String(ex),monthlyOtherCommitmentsRubles:String(other)},[minor(t),a.c,a.b,free,Math.max(0,a.c-free),free-a.c],a.rows));
 }
 for(const [i,[principal,r,n,inc,ex,ins,fee,scheme]] of [[120000,0,12,80000,50000,500,1000,'annuity'],[60000,0,3,30000,20000,0,5000,'differentiated'],[10000,12,1,15000,5000,100,200,'annuity'],[12000,0,1,10000,10000,0,0,'annuity']].entries()){
  let b=minor(principal),free=minor(inc-ex),costs=[],rows=[];for(let m=1;m<=n;m++){let part=minor(principal)/n,interest=Math.floor((b*minor(r)+60000)/120000);b-=part;const cost=part+interest+minor(ins)+(m===1?minor(fee):0);costs.push(cost);rows.push({month:m,amountMinor:String(cost),closingMinor:String(b)});}
  add('loan-budget','N29',i,turn(heads[i]+'Новый кредит и бюджет: сумма '+rub(principal)+'; ставка '+rate(r)+'; срок '+term(n)+'; ежемесячные доходы '+rub(inc)+'; кассовые ежемесячные расходы '+rub(ex)+'; ежемесячная страховка '+rub(ins)+'; разовые комиссии '+rub(fee)+'; схема '+(scheme==='annuity'?'аннуитетная':'дифференцированная'),'loan_budget',{principalRubles:String(principal),annualRatePercent:String(r),months:n,monthlyIncomeRubles:String(inc),monthlyCashExpensesRubles:String(ex),monthlyInsuranceRubles:String(ins),upfrontFeesRubles:String(fee),payment:scheme},[free,costs[0],free-costs[0],free-Math.max(...costs),costs.filter(c=>c>free).length,costs.reduce((x,y)=>x+y,0)],rows));
 }
 for(const [i,[old,rep,count,weeks]] of [[700,0,1,52],[1200,300,2,26],[500,650,1,12],[700,300,0,1]].entries()){
  const c=count*weeks;
  add('delivery-savings','N30',i,turn(heads[i]+'Экономия на доставке: стоимость доставки '+rub(old)+'; стоимость замены '+rub(rep)+'; доставок в неделю '+count+'; недель '+weeks,'delivery_savings',{deliveryRubles:String(old),replacementRubles:String(rep),weeklyCount:count,weeks},[c,minor((old-rep)*count),minor(old*c),minor(rep*c),minor((old-rep)*c)]));
 }
 for(const [i,[taxi,pass,residual,n]] of [[8000,2000,1000,12],[5000,3000,500,6],[1500,2000,0,3],[0,0,0,1]].entries()){
  const after=pass+residual;add('transit-savings','N31',i,turn(heads[i]+'Такси или проездной: такси в месяц '+rub(taxi)+'; проездной в месяц '+rub(pass)+'; оставшееся такси в месяц '+rub(residual)+'; срок '+term(n),'transit_savings',{taxiRubles:String(taxi),transitRubles:String(pass),residualTaxiRubles:String(residual),months:n},[minor(taxi),minor(after),minor(taxi-after),minor((taxi-after)*n)]));
 }
 for(const [i,[base,a,b,c]] of [[10000,10,20,30],[45000,5,15,35],[101,33.33,66.67,100],[0,0,50,100]].entries()){
  const vals=[minor(base)];for(const p of [a,b,c]){const saving=Math.floor((minor(base)*minor(p)+5000)/10000);vals.push(minor(p),saving,minor(base)-saving);}
  add('savings-alternatives','N32',i,turn(heads[i]+'Три сценария экономии: сумма '+rub(base)+'; первый процент '+rate(a)+'; второй процент '+rate(b)+'; третий процент '+rate(c),'savings_alternatives',{baseRubles:String(base),percentA:String(a),percentB:String(b),percentC:String(c)},vals));
 }
 for(const [i,[t,b,r,n,bonus]] of [[120000,0,0,12,[[6,24000]]],[300000,30000,12,12,[[3,15000],[9,40000]]],[100000,50000,0,2,[[1,50000]]],[10000,15000,0,1,[]]].entries()){
  const a=savings(minor(t),minor(b),minor(r),n,Object.fromEntries(bonus.map(([m,v])=>[m,minor(v)])));
  add('bonus-goal','N33',i,turn(heads[i]+'Ежемесячный взнос с премиями: цель '+rub(t)+'; начальная сумма '+rub(b)+'; ставка '+rate(r)+'; срок '+term(n)+'; премии в конце месяца '+(bonus.length?bonus.map(([m,v])=>m+': '+rub(v)).join(' / '):'нет'),'bonus_goal',{targetRubles:String(t),initialRubles:String(b),annualRatePercent:String(r),months:n,additions:bonus.map(([month,v])=>({month,amountRubles:String(v)}))},[minor(t),a.c,a.b,bonus.reduce((s,[,v])=>s+minor(v),0),a.interest],a.rows));
 }
 for(const [i,[inc,ex,res,goal]] of [[100000,70000,10000,15000],[60000,45000,10000,20000],[50000,65000,5000,5000],[10000,10000,0,0]].entries()){
  const f=inc-ex,a=Math.max(0,f),r=Math.min(a,res),g=Math.min(a-r,goal);
  add('income-allocation','N34',i,turn(heads[i]+'Распределение дохода по целям: ежемесячные доходы '+rub(inc)+'; ежемесячные расходы '+rub(ex)+'; взнос в резерв '+rub(res)+'; взнос на цель '+rub(goal),'income_allocation',{monthlyIncomeRubles:String(inc),monthlyExpensesRubles:String(ex),reserveTargetRubles:String(res),goalTargetRubles:String(goal)},[minor(f),minor(r),minor(g),minor(a-r-g),minor(Math.max(0,-f)),minor(res-r),minor(goal-g)]));
 }
 for(const [i,[base,p,factFixed,actual]] of [[10000,1,50,150],[25000,2.5,0,700],[350,1.25,10,10],[0,0,0,0]].entries()){
  const expected=Math.floor((minor(base)*minor(p)+5000)/10000)+minor(factFixed);
  add('fee-tariff','N45',i,turn(heads[i]+'Сверка комиссии по тарифу: сумма операции '+rub(base)+'; процент комиссии '+rate(p)+'; фиксированная комиссия '+rub(factFixed)+'; фактическая комиссия '+rub(actual),'fee_tariff',{baseRubles:String(base),percent:String(p),fixedFeeRubles:String(factFixed),actualFeeRubles:String(actual)},[expected,minor(actual),minor(actual)-expected]));
 }
 return [{version:'cashneuro-acceptance-fixture/1',id:'empty-budget-scenario-adapters',dataSet:'empty_workspace',corpus:'public_dev',scenarios},buildNaturalBudgetFixture(scenarios)];
}

function naturalQuestion(kind,p,i){
 const rub=v=>v+" рублей", pct=v=>v+"%",term=v=>v+" месяцев", verb=i%2?"получаю":"зарабатываю";
 switch(kind){
 case "goal_budget_gap":return `${i%2?"Планирую":"Хочу"} накопить ${rub(p.targetRubles)} за ${term(p.months)}, ${i%2?"уже накоплено":"сейчас есть"} ${rub(p.initialRubles)}, ставка ${pct(p.annualRatePercent)}, ${verb} ${rub(p.monthlyIncomeRubles)} в месяц, трачу ${rub(p.monthlyExpensesRubles)} в месяц и ещё плачу ${rub(p.monthlyOtherCommitmentsRubles)} в месяц отдельно от этих расходов, ${i%2?"сравни с моим бюджетом":"хватит ли денег на цель"}?`;
 case "loan_budget":return `${i%2?"Планирую взять":"Беру"} новый кредит на ${rub(p.principalRubles)} под ${pct(p.annualRatePercent)} на ${term(p.months)} с ${p.payment==="annuity"?"аннуитетными":"дифференцированными"} платежами, ${verb} ${rub(p.monthlyIncomeRubles)} в месяц, все текущие кассовые расходы ${rub(p.monthlyCashExpensesRubles)} в месяц, страховка по новому кредиту ${rub(p.monthlyInsuranceRubles)} в месяц, разовая комиссия ${rub(p.upfrontFeesRubles)}, сколько денег останется?`;
 case "delivery_savings":return `Если заменять ${p.weeklyCount} доставок в неделю в течение ${p.weeks} недель, один заказ стоит ${rub(p.deliveryRubles)}, замена ${i%2?"обойдётся в":"стоит"} ${rub(p.replacementRubles)}, сколько сэкономлю?`;
 case "transit_savings":return `Сейчас на такси уходит ${rub(p.taxiRubles)} в месяц, проездной стоит ${rub(p.transitRubles)} в месяц, на оставшиеся поездки на такси уйдёт ${rub(p.residualTaxiRubles)} в месяц, сколько я сэкономлю за ${term(p.months)}?`;
 case "savings_alternatives":return `Сравни три независимых варианта сокращения расходов на ${pct(p.percentA)}, ${pct(p.percentB)} и ${pct(p.percentC)} от одной суммы ${rub(p.baseRubles)}`;
 case "bonus_goal":return `${i%2?"Планирую":"Хочу"} накопить ${rub(p.targetRubles)} за ${term(p.months)} с учётом премий, ${i%2?"уже накоплено":"сейчас есть"} ${rub(p.initialRubles)}, ставка ${pct(p.annualRatePercent)}, ${p.additions.length?p.additions.map(e=>`в конце ${e.month}-го месяца ${i%2?"ожидаю":"получу"} ${rub(e.amountRubles)}`).join(" и "):"премий не будет"}, сколько откладывать ежемесячно?`;
 case "income_allocation":return `${i%2?"Получаю":"Зарабатываю"} ${rub(p.monthlyIncomeRubles)} в месяц, обязательные расходы ${rub(p.monthlyExpensesRubles)} в месяц, хочу откладывать ${rub(p.reserveTargetRubles)} в резерв и ${rub(p.goalTargetRubles)} на цель каждый месяц, как распределить деньги?`;
 case "fee_tariff":return `С операции на ${rub(p.baseRubles)} по тарифу берут ${pct(p.percent)} плюс ${rub(p.fixedFeeRubles)}, фактически списали ${rub(p.actualFeeRubles)} комиссии, совпадает ли комиссия с тарифом?`;
 default:throw Error("unknown natural scenario");
 }
}
function buildNaturalBudgetFixture(scenarios){
 return {version:"cashneuro-acceptance-fixture/1",id:"empty-budget-natural-scenarios",dataSet:"empty_workspace",corpus:"public_dev",scenarios:scenarios.map((s,i)=>{
  const t=s.turns[0],p=Object.fromEntries(t.checks.filter(c=>c.path.startsWith("answer.calculation.input.")).map(c=>[c.path.slice("answer.calculation.input.".length),c.value]));
  const kind=t.checks.find(c=>c.id==="kind").value;
  return {...s,id:"natural-"+s.id,turns:[{...t,text:naturalQuestion(kind,p,i)}]};
 })};
}
