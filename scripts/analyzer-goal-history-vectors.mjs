/** Independent arithmetic over the fixed S-B goal-history ledger.
 * Income is 200k per observed month, cafe 20/25/30k, food 500.
 * No application calculator or category-selection implementation is imported.
 */
export function buildGoalHistoryScenarios(){
 const variants=['baseline','conversational','structural','boundary'];
 const eq=(id,path,value)=>({id,path,op:'eq',value}),abs=(id,path)=>({id,path,op:'absent'}),contains=(id,path,value)=>({id,path,op:'contains',value});
 const noWrite=abs('no-write','answer.proposal');
 const m=n=>BigInt(n)*100n;
 const rub=n=>String(n/100n)+'.'+String(n%100n).padStart(2,'0');
 const fmt=n=>(n/100n).toLocaleString('ru-RU')+(n%100n?','+String(n%100n).padStart(2,'0'):'')+' ₽';
 const living=[20500,25500,30500].map(m),max=living[2],average=living.reduce((a,b)=>a+b,0n)/3n;
 const gold=(target,initial,available)=>{
  const left=m(target)-m(initial);
  if(left<=0n||available<=0n)throw Error('nonpositive fixture');
  const months=(left+available-1n)/available;
  if(months>600n||available*months<left||available*(months-1n)>=left)throw Error('nonminimal duration');
  return [eq('kind','answer.calculation.kind','goal_term'),eq('target','answer.calculation.input.targetRubles',rub(m(target))),
   eq('initial','answer.calculation.input.initialRubles',rub(m(initial))),eq('contribution','answer.calculation.input.monthlyAdditionRubles',rub(available)),
   eq('term','answer.calculation.metrics.2.value',String(months)),eq('rate','answer.calculation.input.annualRatePercent','0')];
 };
 const turn=(text,checks,status='completed',route='server')=>({text,status,route,checks:[...checks,noWrite]});
 const opening=(t,s,i,b)=>'Хочу накопить '+t+' рублей, зарплата '+s+' рублей, накоплено '+i+' рублей'+(b===undefined?'':', на жизнь '+b+' рублей')+', сколько откладывать?';
 const budgetChecks=[contains('income','answer.text',fmt(m(200000))),contains('mean','answer.text',fmt(average)),contains('peak','answer.text',fmt(max)),contains('historical-remainder','answer.text',fmt(m(200000)-max)),contains('coverage','answer.text','полнота импорта не подтверждаются'),contains('not-double-counted','answer.text','повторно не прибавляется')];
 const scenarios=[];
 for(const [i,[t,s,initial,manual]] of [[500000,100000,10000,50000],[300000,90000,25000,45000],[600000,120000,100000,70000],[1000,31000,0,30000]].entries()){
  const available=m(s)-max;
  scenarios.push({id:'goal-history-budget-'+variants[i],links:['O043'],variant:variants[i],turns:[
   turn(opening(t,s,initial),[contains('need-budget','answer.text','на жизнь'),abs('no-calculation','answer.calculation')],'waiting','weak_review'),
   turn(['Проанализируй мои расходы','Посмотри мои фактические расходы','Рассчитай бюджет по моим операциям','Самостоятельно рассчитай бюджет'][i],[...budgetChecks,contains('conditional','answer.text','Это принятие условного сценария')]),
   turn(['Используй рассчитанный бюджет','Возьми предложенный бюджет','Прими этот бюджет','Используй этот бюджет на жизнь'][i],gold(t,initial,available)),
   turn('Теперь на жизнь '+manual+' рублей',gold(t,initial,m(s-manual)))
  ]});
 }
 for(const [i,[t,s,initial,b,percent]] of [[500000,100000,10000,85000,10],[300000,120000,25000,90000,20],[600000,80000,100000,50000,10],[100000,22000,10000,20500,20]].entries()){
  const base=m(s-b),saved=m(20000)*BigInt(percent)/100n;
  const apply=['Примени','Выбираю','Используй','Прими'][i]+' сценарий экономии '+percent+'%';
  scenarios.push({id:'goal-history-default-savings-'+variants[i],links:['A07-02','A07-05'],variant:variants[i],turns:[
   turn(opening(t,s,initial,b),gold(t,initial,base),'completed','weak_review'),
   turn(['Как сократить расходы?','Предложи варианты экономии','Посчитай сценарии экономии','На чем можно сэкономить?'][i],[...budgetChecks,contains('soft','answer.text','экономия '+fmt(m(2000))+'/мес.'),contains('strict','answer.text','экономия '+fmt(m(4000))+'/мес.'),contains('unchanged','answer.text','исходный бюджет не изменены')]),
   turn(apply,gold(t,initial,base+saved)),
   turn(apply,[eq('reject-repeat','result.code','TASK_GOAL_OPTIMIZATION_CONFIRMATION_REQUIRED'),abs('no-calculation','answer.calculation')],'failed'),
   turn('Теперь на жизнь '+b+' рублей',gold(t,initial,base))
  ]});
 }
 for(const [i,[t,s,initial,b,food,cafe,change]] of [[500000,100000,10000,50000,1250,3000,2000],[300000,120000,25000,90000,1500,1000,3000],[600000,80000,100000,50000,3333,5000,1000],[100000,22000,10000,20500,10000,1000,5000]].entries()){
  const percent=n=>String(n/100).replace('.',',');
  const foodSaving=m(500)*BigInt(food)/10000n,firstCafe=m(20000)*BigInt(cafe)/10000n,finalCafe=m(20000)*BigInt(change)/10000n,base=m(s-b);
  const request=[
   'Сократи продукты на '+percent(food)+'%, а кафе на '+percent(cafe)+'%',
   'Сократи категорию «Продукты» на '+percent(food)+'%; категорию «Еда вне дома» на '+percent(cafe)+'%',
   'Снизь траты на продукты на '+percent(food)+'% и на кафе на '+percent(cafe)+'%',
   'Урежь траты на продуктах на '+percent(food)+'%, а на кафе на '+percent(cafe)+'%'
  ][i];
  scenarios.push({id:'goal-history-category-savings-'+variants[i],links:['A07-02','O042'],variant:variants[i],turns:[
   turn(opening(t,s,initial,b),gold(t,initial,base),'completed','weak_review'),
   turn(request,[contains('food','answer.text','условная экономия '+fmt(foodSaving)),contains('cafe','answer.text','условная экономия '+fmt(firstCafe)),contains('combined','answer.text','экономия '+fmt(foodSaving+firstCafe)+'/мес.'),contains('unchanged','answer.text','исходный бюджет не изменены'),abs('no-calculation','answer.calculation')]),
   turn('А на кафе '+percent(change)+'%',[contains('food-retained','answer.text','условная экономия '+fmt(foodSaving)),contains('changed-cafe','answer.text','условная экономия '+fmt(finalCafe)),contains('combined','answer.text','экономия '+fmt(foodSaving+finalCafe)+'/мес.'),abs('no-calculation','answer.calculation')],'waiting'),
   turn('Да, учти эту экономию',gold(t,initial,base+foodSaving+finalCafe)),
   turn('Теперь на жизнь '+b+' рублей',gold(t,initial,base))
  ]});
 }
 return scenarios;
}
