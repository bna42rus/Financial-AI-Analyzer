/** Independent numerical oracles; no production calculation imports. */
export function buildFinancialDecisionAcceptance(){
 const variants=['baseline','conversational','structural','boundary'],scenarios=[];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),len=(id,path,value)=>({id,path,op:'length',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const base='answer.calculation',minor=x=>BigInt(Math.round(x*100)),round=(a,b)=>(a*2n+b)/(2n*b),min=(a,b)=>a<b?a:b,max=(a,b)=>a>b?a:b;
 const rub=x=>x+' рублей',fmt=(heading,fields,i)=>(i===1?'Посчитай ':i===2?'Рассчитай ':'')+heading+': '+(i===2?[...fields].reverse():fields).join('; ');
 const turn=(text,checks,status='completed')=>({text,status,route:'server',checks:[...checks,abs('no-write','answer.proposal')]});
 const add=(id,links,i,turns)=>scenarios.push({id:id+'-'+variants[i],links,variant:variants[i],turns});
 const gold=(kind,input,values,rows=[])=>[eq('kind',base+'.kind',kind),...Object.entries(input).map(([k,v])=>eq('input-'+k.toLowerCase(),base+'.input.'+k,v)),...values.map((v,i)=>eq('metric-'+i,base+'.metrics.'+i+'.value',String(v))),len('metric-count',base+'.metrics',values.length),eq('rows',base+'.rows',rows)];
 const pair=(a,b)=>[len('sections','answer.report.sections',2),...[a,b].flatMap((checks,i)=>checks.map(c=>({...c,id:'v'+(i+1)+'-'+c.id,path:c.path.replace(base,'answer.report.sections.'+i+'.calculation')})))];
 const compare=(a,b)=>'Сравни новые варианты: вариант 1: '+a+'; вариант 2: '+b;
 const noInterest=(p,n)=>{let b=minor(p);const ordinary=max(1n,round(b,BigInt(n))),rows=[];
  for(let m=1;m<=n&&b>0n;m++){const opening=b,pay=m===n?b:min(b,ordinary);b-=pay;rows.push({month:m,openingMinor:String(opening),annualRateBps:0,interestMinor:'0',principalMinor:String(pay),paymentMinor:String(pay),extraMinor:'0',unusedExtraMinor:'0',closingMinor:String(b)});}
  if(b!==0n||rows.reduce((s,r)=>s+BigInt(r.paymentMinor),0n)!==minor(p))throw Error('zero-interest conservation');
  return [eq('kind',base+'.kind','loan'),eq('scheme',base+'.input.payment','annuity'),eq('rate',base+'.input.annualRatePercent','0'),eq('term',base+'.input.months',n),eq('principal',base+'.principalMinor',String(minor(p))),eq('interest',base+'.interestMinor','0'),eq('payment',base+'.regularPaymentMinor',rows[0].paymentMinor),eq('total',base+'.totalPaidMinor',String(minor(p))),eq('months',base+'.months',rows.length),eq('rows',base+'.rows',rows)];
 };
 for(const [i,[p,n]] of [[25000,6],[12999,7],[12345.67,9],[1000,1]].entries()){
  const q=['Посчитай беспроцентную рассрочку на ','Рассчитай беспроцентную рассрочку ','Беспроцентная рассрочка ','Посчитай беспроцентную рассрочку '][i]+rub(p)+' на '+n+' месяцев';
  add('interest-free-installment',['A10-08'],i,[turn(q,noInterest(p,n))]);
  const d=['Посчитай график возврата личного долга ','Рассчитай личного долга ','Рассчитай график возврата личного долга ','Посчитай график возврата личного долга '][i]+rub(p+100)+' без процентов на '+n+' месяцев';
  add('personal-debt-schedule',['A13-07'],i,[turn(d,noInterest(p+100,n))]);
 }
 const repay=(p,r,c)=>{let b=minor(p),interest=0n;const cap=minor(c),rows=[];
  for(let m=1;m<=600&&b>0n;m++){const charge=round(b*minor(r),120000n);if(cap<=charge)throw Error('invalid fixed payment');const paid=min(cap,b+charge);b+=charge-paid;interest+=charge;rows.push({month:m,amountMinor:String(paid),closingMinor:String(b)});}
  if(b)throw Error('unpaid fixed loan');
  return gold('loan_term',{principalRubles:String(p),annualRatePercent:String(r),monthlyPaymentRubles:String(c)},[rows.length,interest,minor(p)+interest],rows);
 };
 for(const [i,[p,r,c]] of [[20000,24,3000],[15000,18,2000],[10000,12,1200],[10001,0,1000]].entries()){
  add('card-fixed-minimum',['A13-03'],i,[turn(fmt('Кредитка с фиксированным минимальным платежом',['сумма '+rub(p),'ставка '+r+'%','ежемесячный платеж '+rub(c)],i),repay(p,r,c)),turn('Теперь ежемесячный платеж '+rub(c+100),repay(p,r,c+100))]);
 }
 const bond=(p,n,dp,dc,bp,bc)=>gold('deposit_bond',{principalRubles:String(p),months:n,depositPayoutRubles:String(dp),depositCostsRubles:String(dc),bondPayoutRubles:String(bp),bondCostsRubles:String(bc)},[minor(p),n,minor(dp)-minor(dc)-minor(p),minor(bp)-minor(bc)-minor(p),minor(bp)-minor(bc)-minor(dp)+minor(dc)]);
 for(const [i,[p,n,dp,dc,bp,bc]] of [[100000,12,112000,1000,114000,1500],[80000,6,84000,0,82000,200],[50000,9,56000,500,48000,1000],[1000,1,1000,0,1000,0]].entries()){
  add('deposit-bond-net-comparison',['A23-02'],i,[turn(fmt('Вклад и облигации',['сумма '+rub(p),'срок '+n+' месяцев','выплаты по вкладу '+rub(dp),'расходы по вкладу '+rub(dc),'выплаты по облигациям '+rub(bp),'расходы по облигациям '+rub(bc)],i),bond(p,n,dp,dc,bp,bc)),turn('Теперь расходы по облигациям '+rub(bc+100),bond(p,n,dp,dc,bp,bc+100))]);
 }
 const investment=(p,r,f)=>{const a=minor(p),rate=minor(r),fee=minor(f),gross=round(a*(10000n+rate),10000n),net=gross-fee;
  return gold('investment_change',{initialRubles:String(p),changePercent:String(r),feesRubles:String(f)},[a,rate,gross,fee,net,net-a]);
 };
 const invText=(p,r,f,i)=>fmt('Сценарий вложения',['начальная сумма '+rub(p),'изменение стоимости '+r+'%','комиссии '+rub(f)],i);
 for(const [i,[p,up,down,f]] of [[100000,15,-20,500],[50000,7.5,-12,300],[12345,25,-25,19],[1000,0,-100,100]].entries()){
  add('investment-growth-and-loss',['A23-05'],i,[turn(compare(invText(p,up,f,i),invText(p,down,f,i)),pair(investment(p,up,f),investment(p,down,f)))]);
  add('investment-fee-impact',['A23-04'],i,[turn(invText(p,up,f,i),investment(p,up,f)),turn('Теперь комиссии '+rub(f+100),investment(p,up,f+100))]);
 }
 const real=(r,inf)=>{const d=minor(r)-minor(inf),v=round((d<0n?-d:d)*10000n,10000n+minor(inf));return [eq('kind',base+'.kind','real_return'),eq('nominal',base+'.input.netReturnPercent',String(r)),eq('inflation',base+'.input.inflationPercent',String(inf)),eq('real',base+'.realReturnPercent',(d<0n&&v?'-':'')+String(v/100n)+'.'+String(v%100n).padStart(2,'0'))];};
 const realText=(r,inf,i)=>fmt('Реальная доходность',['чистая доходность '+r+'%','инфляция '+inf+'%'],i);
 for(const [i,[a,b,inf]] of [[12,8,10],[4,15,12],[-5,0,3],[0,-100,0]].entries())add('real-return-two-scenarios',['A23-09'],i,[turn(compare(realText(a,inf,i),realText(b,inf,i)),pair(real(a,inf),real(b,inf)))]);
 add('identical-real-return-conflict',['A23-09'],3,[turn(compare(realText(0,0,3),realText(0,0,3)),[abs('no-report','answer.report'),abs('no-calculation',base)],'unsupported')]);
 const insurance=(premium,limit,ded,kind,loss)=>{const a=minor(loss),d=minor(ded),l=minor(limit),p=minor(premium),eligible=kind==='conditional'?(a>d?a:0n):max(0n,a-d),paid=min(l,eligible);
  return gold('insurance_case',{premiumRubles:String(premium),insuredLimitRubles:String(limit),deductibleRubles:String(ded),deductibleKind:kind,lossRubles:String(loss)},[a,paid,a-paid,p,p+a-paid]);};
 const insuranceText=(premium,limit,ded,kind,loss,i)=>fmt('Страховой сценарий',['премия '+rub(premium),'лимит '+rub(limit),'франшиза '+rub(ded),'вид франшизы '+(kind==='conditional'?'условная':'безусловная'),'убыток '+rub(loss),'событие признано страховым','других исключений нет'],i);
 for(const [i,[p1,p2,limit,d,loss]] of [[1000,2000,50000,5000,10000],[500,1000,10000,2000,20000],[300,500,10000,1000,1000],[0,0,1000,0,0]].entries()){
  add('insurance-contract-comparison',['A24-04'],i,[turn(compare(insuranceText(p1,limit,d,'conditional',loss,i),insuranceText(p2,limit,d,'unconditional',loss,i)),pair(insurance(p1,limit,d,'conditional',loss),insurance(p2,limit,d,'unconditional',loss)))]);
 }
 const tax=(income,exempt,threshold,r1,r2,rounding)=>{const a=minor(income),e=minor(exempt),b=max(0n,a-e),first=min(b,minor(threshold));let total=round(first*minor(r1),10000n)+round((b-first)*minor(r2),10000n);if(rounding==='ruble')total=round(total,100n)*100n;
  return gold('tax_by_rules',{incomeRubles:String(income),exemptionRubles:String(exempt),rounding,bands:[{upToRubles:String(threshold),ratePercent:String(r1)},{upToRubles:null,ratePercent:String(r2)}]},[a,e,b,total]);};
 const bands=(t,r1,r2)=>'до '+rub(t)+' '+r1+'% / остальное '+r2+'%';
 for(const [i,[income,exempt,t,r1,r2]] of [[1000,100,500,10,20],[1234,50,1000,13,15],[2500,100,500,5,30],[100,100,50,0,20]].entries()){
  add('tax-rule-change',['A24-10'],i,[turn(fmt('Налог по заданным правилам',['доход '+rub(income),'необлагаемая сумма '+rub(exempt),'ступени '+bands(t,r1,r2),'округление до копеек'],i),tax(income,exempt,t,r1,r2,'kopeck')),turn('Теперь необлагаемая сумма '+rub(exempt+10),tax(income,exempt+10,t,r1,r2,'kopeck')),turn('Теперь новые ступени налога: '+bands(t,r1+1,r2+1),tax(income,exempt+10,t,r1+1,r2+1,'kopeck')),turn('Теперь округляй налог до рубля',tax(income,exempt+10,t,r1+1,r2+1,'ruble'))]);
 }
 // Zero-rate loans isolate the effect of monthly insurance and up-front fees
 // from interest. Unlike a comparison based on monthly price alone, check all costs.
 const secured=(p,d,n,f,ins)=>{const b=minor(p)-minor(d),s=noInterest(p-d,n).find(c=>c.id==='rows').value,all=minor(ins)*BigInt(s.length),fees=minor(f);
  return gold('secured_loan',{priceRubles:String(p),downPaymentRubles:String(d),annualRatePercent:'0',months:n,upfrontFeesRubles:String(f),monthlyInsuranceRubles:String(ins)},[b,BigInt(s[0].paymentMinor)+minor(ins),0n,all,fees,all+fees,minor(p)+all+fees],s.map(r=>({month:r.month,amountMinor:String(BigInt(r.paymentMinor)+minor(ins)),closingMinor:r.closingMinor})));};
 const securedText=(p,d,n,f,ins,i)=>fmt('Автокредит',['цена '+rub(p),'первоначальный взнос '+rub(d),'ставка 0%','срок '+n+' месяцев','разовые комиссии '+rub(f),'ежемесячная страховка '+rub(ins)],i);
 for(const [i,[p,d,n,f,ins]] of [[1000000,300000,12,10000,1500],[500000,100000,24,5000,750],[123000,23000,9,1000,250],[10000,5000,1,0,0]].entries()){
  add('credit-insurance-full-cost',['A24-05'],i,[turn(securedText(p,d,n,f,ins,i),secured(p,d,n,f,ins)),turn('Теперь без страховки',secured(p,d,n,f,0))]);
 }
 const concepts=['Что такое диверсификация простыми словами?','Объясни диверсификацию простыми словами.','Что означает диверсификация?','Расскажи про диверсификацию.'];
 for(let i=0;i<4;i++)add('diversification-risk-explanation',['A23-06'],i,[turn(concepts[i],[contains('risk','answer.text','риск'),contains('loss','answer.text','убыт'),abs('no-calculation',base),abs('no-report','answer.report'),abs('no-query','answer.query')],'explanation')]);
 const fixture={version:'cashneuro-acceptance-fixture/1',id:'empty-financial-decision-variants',dataSet:'empty_workspace',corpus:'public_dev',scenarios};
 if(scenarios.length>80||scenarios.reduce((n,s)=>n+s.turns.length,0)>128)throw Error('fixture bounds');
 return fixture;
}
