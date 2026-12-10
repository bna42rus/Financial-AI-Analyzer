// Independent saved scenario and later actual arithmetic.
export function buildSavingsFollowupFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const eq=(id,path,value)=>({id,path,op:'eq',value}),has=(id,value)=>({id,path:'answer.text',op:'contains',value}),no={id:'no-write',path:'answer.proposal',op:'absent'};
 const scenarios=[],vs=['baseline','conversational','structural','boundary'];
 const add=(id,link,i,turns)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns});
 const plan=(period,category,base,pct,labels)=>({text:period+' посчитай экономию, если сократить расходы по категории «'+category+'» на '+pct+'%',status:'completed',route:'server',selection:labels,checks:[eq('purpose','answer.query.options.purpose','savings'),eq('base','answer.analysis.savings.0.baseMinor',String(base*100)),eq('saving','answer.analysis.savings.0.savingMinor',String(base*pct)),eq('percent','answer.analysis.savings.0.reductionPercent',pct),no]});
 const explain=(text,category,base,count,pct,saving)=>({text,status:'completed',route:'server',checks:[eq('mode','answer.mode','deterministic'),has('category','Сохранённая статья «'+category+'»'),has('base','база '+fmt(base)+', операций '+count),has('percent','условное сокращение '+pct+'%'),has('saving','план экономии '+fmt(saving)),has('reason','Категория и процент заданы в исходном запросе'),has('no-necessity','не доказательство регулярности или ненужности'),no]});
 const clarify=(text,phrase)=>({text,status:'ambiguous',route:'server',checks:[eq('mode','answer.mode','clarification'),has('reason',phrase),no]});
 const compare=(text,actual,target,saved,variance,reason,dependencySelection)=>({text,status:'completed',route:'server',dependencySelection,checks:[eq('mode','answer.mode','deterministic'),has('target','Целевые расходы: '+fmt(target)),has('actual','Сохранённые фактические расходы: '+fmt(actual)),has('observed','Наблюдаемая экономия относительно исходного плана: '+fmt(saved)),has('variance','Отклонение от плановой экономии: '+fmt(variance)),has('outcome',reason),has('coverage','Полнота выписок не подтверждена'),no]});
 add('savings-rationale','A07-07',0,[plan('За октябрь 2026','Еда вне дома',1000,20,[4]),explain('Почему ты выбрал эту статью для сокращения?','Еда вне дома',1000,1,20,200)]);
 add('savings-rationale','A07-07',1,[plan('За ноябрь 2026','Продукты',4600,10,[10,12,13]),explain('Объясни основание экономии по категории «Продукты»','Продукты',4600,3,10,460)]);
 add('savings-rationale','A07-07',2,[plan('За сентябрь 2026','Еда вне дома',1600,30,[21]),explain('Почему ты выбрал категорию «Еда вне дома» для сокращения?','Еда вне дома',1600,1,30,480)]);
 add('savings-rationale','A07-07',3,[clarify('Почему ты выбрал эту статью для сокращения?','Нужен сохранённый план экономии')]);
 add('savings-review','A07-09',0,[plan('За октябрь 2026','Еда вне дома',1000,20,[4]),compare('Проверь, сработал ли прошлый план экономии через месяц',1200,800,-200,-400,'целевое сокращение не достигнуто',[4,16])]);
 add('savings-review','A07-09',1,[plan('За сентябрь 2026','Еда вне дома',1600,20,[21]),compare('Сравни фактическую экономию с прошлым планом через месяц',1000,1280,600,280,'Арифметически цель достигается',[4,21])]);
 add('savings-review','A07-09',2,[plan('За октябрь 2026','Продукты',4000,15,[1,3]),compare('Проверь экономию по категории «Продукты» через месяц',4600,3400,-600,-1200,'целевое сокращение не достигнуто',[1,3,10,12,13])]);
 add('savings-review','A07-09',3,[plan('За 2026-10-01 — 2026-10-15','Еда вне дома',1000,20,[4]),clarify('Проверь, сработал ли предыдущий план экономии через месяц','Исходный план не охватывает ровно один полный календарный месяц')]);
 const saved=scenarios.find(s=>s.id==='savings-review-baseline');
 saved.turns.push(structuredClone(scenarios.find(s=>s.id==='savings-rationale-baseline').turns[1]),{...structuredClone(saved.turns[1]),text:'Сравни фактическую экономию с прошлым планом через месяц'});
 const mixed={...structuredClone(saved.turns[1]),text:saved.turns[1].text+'; Процент от суммы: сумма из раздела 1 (плановая экономия), процент 10%'};
 mixed.checks=mixed.checks.map(c=>c.path==='answer.text'?{...c,path:'answer.report.narrative.0.text'}:c);
 mixed.checks.push(eq('bound-kind','answer.report.sections.1.calculation.kind','percentage'),eq('bound-base','answer.report.sections.1.calculation.input.baseRubles','200.00'),eq('bound-share','answer.report.sections.1.calculation.metrics.1.value','2000'));
 saved.turns.push(mixed);

 const baseline=saved.turns[0],review=saved.turns[1],rationale=saved.turns[2];
 const narrative=(turn,index)=>turn.checks.filter(c=>c.id!=='mode'&&c.id!=='no-write').map(c=>({...c,path:'answer.report.narrative.'+index+'.text'}));
 const common=[eq('mode','answer.mode','deterministic'),eq('base','answer.report.sections.0.answer.analysis.savings.0.baseMinor','100000'),eq('planned','answer.report.sections.0.answer.analysis.savings.0.savingMinor','20000'),no];
 scenarios.push({id:'fresh-savings-review-single-turn',links:['A07-07','A07-09'],variant:'structural',turns:[
  {text:baseline.text+'; Проверь этот план экономии через месяц; Объясни основание этого плана экономии',status:'completed',route:'server',dependencySelection:[4,16],checks:[...common,...narrative(review,0).map(c=>({...c,id:'compare-'+c.id})),...narrative(rationale,1).map(c=>({...c,id:'explain-'+c.id}))]},
  structuredClone(review),structuredClone(rationale),{...structuredClone(review),text:'Сравни фактическую экономию с этим планом через месяц'}
 ]});
 scenarios.push({id:'fresh-savings-review-conjunction',links:['A07-09'],variant:'conversational',turns:[{text:baseline.text+' и затем проверь этот план экономии через месяц',status:'completed',route:'server',dependencySelection:[4,16],checks:[...common,...narrative(review,0)]}]});
 scenarios.push({id:'fresh-savings-review-incomplete-month',links:['A07-09'],variant:'boundary',turns:[{text:scenarios.find(s=>s.id==='savings-review-boundary').turns[0].text+'; Проверь этот план экономии через месяц',status:'completed',route:'server',checks:[...common,eq('unavailable','answer.report.sections.1.error.code','TASK_SAVINGS_REVIEW_INPUT_REQUIRED')]}]});

 const food=scenarios.find(s=>s.id==='savings-review-structural'),opening=baseline.text+'; '+food.turns[0].text;
 const multiCommon=[eq('mode','answer.mode','deterministic'),eq('meal-plan','answer.report.sections.0.answer.analysis.savings.0.savingMinor','20000'),eq('food-plan','answer.report.sections.1.answer.analysis.savings.0.savingMinor','60000'),no];
 const tagged=(turn,index,prefix)=>narrative(turn,index).map(c=>({...c,id:prefix+c.id}));
 scenarios.push({id:'fresh-savings-multiple-plans',links:['A07-07','A07-09'],variant:'structural',turns:[
  {text:opening+'; Проверь этот план экономии через месяц по категории «Продукты»; Проверь план экономии №1 через месяц',status:'completed',route:'server',dependencySelection:[1,3,4,10,12,13,16],checks:[...multiCommon,...tagged(food.turns[1],0,'food-'),...tagged(review,1,'meal-')]},
  {...structuredClone(review),text:'Проверь план экономии №1 через месяц'},{...structuredClone(food.turns[1]),text:'Проверь план экономии №2 через месяц'}
 ]});
 scenarios.push({id:'fresh-savings-multiple-ambiguous',links:['A07-09'],variant:'boundary',turns:[
  {text:opening+'; Проверь этот план экономии через месяц',status:'completed',route:'server',checks:[...multiCommon,eq('ambiguous','answer.report.sections.2.error.code','TASK_SAVINGS_PLAN_SELECTION_REQUIRED')]},
  {...structuredClone(food.turns[1]),text:'Проверь план экономии №2 через месяц'}
 ]});
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-savings-followup',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
