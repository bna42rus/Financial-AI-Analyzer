export function buildSimilarCategoryFixtures(){
 const eq=(id,path,value)=>({id,path,op:'eq',value}),no={id:'no-write',path:'answer.proposal',op:'absent'};
 const scenarios=[
 ['baseline','2026-04-01',[21,22],[22],'Проставь такую же категорию похожим покупкам, правило не создавай'],
 ['conversational','2026-04-02',[23,24,25],[24,25],'Назначь категорию образца похожим покупкам, без правила на будущее'],
 ['structural','2026-04-03',[26,27,28],[27],'Перенеси категорию подтверждённого образца на похожие покупки из этой выборки, правило не создавай'],
 ['boundary','2026-04-01',[21,22],[22],'Поставь похожим покупкам такую же категорию, только существующим операциям, без правила']
 ].map(([variant,day,selection,labels,text])=>({id:'similar-category-'+variant,links:['N12'],variant,turns:[
 {text:'Покажи операции за '+day,status:'completed',route:'server',selection,checks:[eq('metric','answer.query.metric','operation_count'),eq('count','answer.analysis.value',String(selection.length)),no]},
 {text,status:'completed',route:'server',checks:[eq('kind','answer.proposal.intent.kind',labels.length===1?'operation':'bulk_operations'),{id:'no-future-rule',path:'answer.proposal.description.2',op:'contains',value:'Правило на будущее не создаётся'}],proposalOracle:{source:'previous_read',labels,impact:labels,references:[{path:'answer.proposal.intent.patch.categoryId',kind:'category',name:'Продукты'}]}}
 ]}));
 return [{version:'cashneuro-acceptance-fixture/1',id:'standard-ledger-isolated-similar-category',dataSet:'standard_ledger',corpus:'public_dev',execution:'isolated_proposal',scenarios}];
}
