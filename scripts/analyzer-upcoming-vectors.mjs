// Relative dates are independently seeded around acceptanceClockDay in the
// isolated HTTP harness. Day boundaries are separately asserted by the harness.
export function buildUpcomingFixtures(){
 const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+',00 ₽';
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value});
 const noWrite={id:'no-write',path:'answer.proposal',op:'absent'};
 const exp=(text,days,count,total,conditional,conditionalTotal,forecast,...extra)=>({text,status:'explanation',route:'server',checks:[{id:'days',path:'answer.text',op:'contains',value:'Ближайшие '+days+' календарных дней (включая сегодня)'},has('known','Подтверждённые пользователем плановые события: '+count+'.'),has('planned','План по этим событиям: '+fmt(total)),has('remaining','Остаток по подтверждённым связям оплаты: '+fmt(total)),has('conditional','Условные события: '+conditional+'.'),has('conditional-total','Условная плановая сумма: '+fmt(conditionalTotal)),has('forecast','Отдельно, только возможные повторения по истории: '+forecast+'.'),has('no-sum','совпадение с сохранённым графиком не суммируется'),has('no-fact','Отсутствие связи оплаты не доказывает, что платёж не сделан.'),has('no-action','Напоминания и платежи не создавались.'),...extra,noWrite]});
 const vs=['baseline','conversational','structural','boundary'],scenarios=[];
 const add=(id,link,i,t)=>scenarios.push({id:id+'-'+vs[i],links:[link],variant:vs[i],turns:[t]});
 const mandatory=(q,days=14,count=3,total=1400,conditional=1,condTotal=300,forecast=1)=>exp(q,days,count,total,conditional,condTotal,forecast,...(forecast?[has('forecast-sum','типичная сумма '+fmt(120)),has('forecast-count','наблюдалось 3 раз')]:[]));
 add('known-obligation','A13-08',0,mandatory('Покажи ближайшие обязательные платежи по известным графикам'));
 add('known-obligation','A13-08',1,mandatory('Что из обязательных платежей предстоит в ближайшие 7 дней',7,2,1200));
 add('known-obligation','A13-08',2,mandatory('Покажи обязательные платежи на ближайшие 14 дней'));
 add('known-obligation','A13-08',3,mandatory('Покажи обязательные платежи на ближайшие 1 день',1,0,0,0,0,0));
 const outgoing=q=>exp(q,14,4,1550,1,300,1,has('forecast-sum','типичная сумма '+fmt(120)));
 add('upcoming-two-weeks','N39',0,outgoing('Какие выплаты предстоят через две недели?'));
 add('upcoming-two-weeks','N39',1,outgoing('Что из платежей предстоит в ближайшие две недели?'));
 add('upcoming-two-weeks','N39',2,outgoing('Покажи предстоящие платежи на ближайшие 14 дней'));
 add('upcoming-two-weeks','N39',3,{text:'Покажи предстоящие платежи на ближайшие 0 дней',status:'ambiguous',route:'server',checks:[{id:'mode',path:'answer.mode',op:'eq',value:'clarification'},has('range','от 1 до 90 календарных дней'),noWrite]});
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-upcoming-payments',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
