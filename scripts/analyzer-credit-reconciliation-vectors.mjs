/** Independent S-C oracle, fixed in kopecks, with mixed loan accounting modes. */
export function buildCreditReconciliationScenarios(){
 const variants=['baseline','conversational','structural','boundary'];
 const scopes=[
  ['за октябрь 2026','2026-10-01','2026-10-31'],
  ['за 10 октября 2026','2026-10-10','2026-10-10'],
  ['с 1 октября по 30 ноября 2026','2026-10-01','2026-11-30'],
  ['за ноябрь 2026','2026-11-01','2026-11-30']
 ];
 const rows=[
  {id:1,date:'2026-10-10',principal:1500000,interest:400000,fee:100000,mode:'cashflow'},
  {id:2,date:'2026-10-10',principal:1500000,interest:400000,fee:100000,mode:'economic'}
 ];
 const eq=(id,path,value)=>({id,path,op:'eq',value});
 return scopes.map(([period,from,through],i)=>{
  const selected=rows.filter(r=>r.date>=from&&r.date<=through),selection=selected.map(r=>r.id);
  const sum=fn=>selected.reduce((n,r)=>n+fn(r),0);
  const total=sum(r=>r.principal+r.interest+r.fee),principal=sum(r=>r.principal),costs=sum(r=>r.interest+r.fee),fees=sum(r=>r.fee),expenses=sum(r=>r.interest+r.fee+(r.mode==='cashflow'?r.principal:0));
  if(total!==principal+costs||expenses!==costs+sum(r=>r.mode==='cashflow'?r.principal:0))throw Error('loan conservation');
  const read=(q,metric,value)=>({text:q+' '+period,status:'completed',route:'server',selection,checks:[
   eq('metric','answer.query.metric',metric),eq('from','answer.query.filter.from',from),eq('through','answer.query.filter.through',through),
   eq('total','answer.analysis.value',String(value)),eq('grouping','answer.query.grouping','none'),{id:'no-write',path:'answer.proposal',op:'absent'}
  ]});
  return {id:'credit-component-reconciliation-'+variants[i],links:['N27'],variant:variants[i],turns:[
   read(['Покажи выплаты по кредиту','Посчитай все списания по кредиту','Покажи кредитные платежи','Покажи выплаты по кредиту'][i],'loan_payments',total),
   read('Покажи погашение тела кредита','loan_principal',principal),
   read('Покажи затраты по кредиту','loan_costs',costs),
   read('Покажи комиссии','fees',fees),
   read('Покажи расходы','expenses',expenses)
  ]};
 });
}
