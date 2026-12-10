// Independently specified fixed allocation and arithmetic expectations.
export function buildExplicitDecisionFixtures(){
 const fmt=n=>(n<0?'−':'')+String(Math.floor(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+','+String(Math.round(Math.abs(n)*100)%100).padStart(2,'0')+' ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),scenarios=[],vs=['baseline','conversational','structural','boundary'];
 const add=(id,link,i,text,clarify,...checks)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns:[{text,status:clarify?'ambiguous':'explanation',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:clarify?'clarification':'deterministic'},...checks,{id:'no-write',path:'answer.proposal',op:'absent'}]}]});
 const alloc=(i,q,income,essential,r,g,l,left,deficit)=>add('salary-allocation','A08-04',i,q,false,has('income','чистый доход: '+fmt(income)),has('essential','Обязательные расходы: '+fmt(essential)),has('deficit','Дефицит обязательств: '+fmt(deficit)),has('reserve','В резерв: '+fmt(r)),has('goal','на цель: '+fmt(g)),has('leisure','на отдых: '+fmt(l)),has('left','нераспределено: '+fmt(left)),has('no-balance',deficit?'сначала устраните дефицит':'не является подтверждённым остатком'));
 alloc(0,'Распредели зарплату: чистый доход 100000 рублей в месяц; обязательные расходы 60000 рублей; резерв 10000 рублей; цель 15000 рублей; отдых 10000 рублей',100000,60000,10000,15000,10000,5000,0);
 alloc(1,'Как поделить зарплату: зарплата 60000 рублей, обязательные расходы 45000 рублей, взнос в резерв 10000 рублей, взнос на цель 10000 рублей, на отдых 5000 рублей',60000,45000,10000,5000,0,0,0);
 alloc(2,'Распредели доход: доход 50000 рублей; обязательные расходы 65000 рублей; резерв 5000 рублей; цель 5000 рублей; отдых 5000 рублей',50000,65000,0,0,0,0,15000);
 add('salary-allocation','A08-04',3,'Как разумно поделить зарплату между обязательствами и отдыхом?',true,has('ask','чистый ежемесячный доход, обязательные расходы'),has('no-guess','Без сумм не назначаю произвольные доли'));
 add('custom-financial-formula','N54',0,'Объясни и посчитай мой коэффициент «Мой индекс»: формула A / B; A = 1500 рублей; B = 600 рублей',false,has('formula','A / B — отношение A к B'),has('answer','Результат: 2,5000.'),has('units','безразмерная величина'));
 add('custom-financial-formula','N54',1,'Объясни и рассчитай показатель «Доля покупок»: формула A / B * 100%; A = 3 операции; B = 8 операций',false,has('formula','A / B × 100%'),has('answer','Результат: 37,50%.'),has('meaning','доля A относительно B'));
 add('custom-financial-formula','N54',2,'Что означает и чему равен показатель «Разница»: формула A − B; A = 1200,50 рублей; B = 1700 рублей',false,has('formula','A − B — разность'),has('answer','Результат: '+fmt(-499.5)));
 add('custom-financial-formula','N54',3,'Объясни и посчитай коэффициент «Мой индекс»: формула A / B; A = 1500 рублей; B = 0 рублей',true,has('zero','Деление на ноль: результат не определён'),has('no-guess','ноль или бесконечность не подставляю'));
 return [{version:'cashneuro-acceptance-fixture/1',id:'empty-explicit-financial-decisions',dataSet:'empty_workspace',corpus:'public_dev',scenarios}];
}
