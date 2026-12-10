// Independent saved debt balances, verified partial payments and paused record.
export function buildPersonalDebtFixtures(){
 const has=(id,value)=>({id,path:'answer.text',op:'contains',value}),abs=(id,value)=>({id,path:'answer.text',op:'not_contains',value});
 const scenarios=[
 ['baseline','Сколько я должен знакомым, а сколько они мне?','all',[21,22]],
 ['conversational','Сколько знакомые должны мне?','receivable',[22]],
 ['structural','Покажи мои долги перед людьми','payable',[21]],
 ['boundary','Покажи только подтверждённые личные долги и долги передо мной','all',[21,22]]
 ].map(([variant,text,direction,dependencySelection])=>({id:'personal-debt-'+variant,links:['A13-06'],variant,turns:[{text,status:'explanation',route:'server',dependencySelection,checks:[{id:'mode',path:'answer.mode',op:'eq',value:'deterministic'},...(direction!=='receivable'?[has('payable','Я должен: 10\u00a0500,00 ₽'),has('a','Анна · Долг A — я должен 7\u00a0500,00 ₽'),has('c','Вера · Долг C — я должен 3\u00a0000,00 ₽'),has('paused','поток приостановлен, долг не списан')]:[]),...(direction!=='payable'?[has('receivable','Мне должны: 4\u00a0000,00 ₽'),has('b','Борис · Долг B — мне должны 4\u00a0000,00 ₽')]:[]),has('evidence','Переводы без связи и обычные обязательства долгом не считаются'),{id:'no-write',path:'answer.proposal',op:'absent'}]}]}));
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-personal-debts',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
