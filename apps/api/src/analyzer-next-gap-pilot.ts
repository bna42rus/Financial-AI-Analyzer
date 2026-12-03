/** Independent Staging cases. Checks and synthetic operations never enter model prompts as instructions. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {catalog, food, id, rows} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {facet} from '../../../packages/finance-core/src/model.ts';
import type {Kind, Role} from '../../../packages/finance-core/src/model.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import type {DeliveryCase, DeliveryFixture} from './analyzer-next-delivery-pilot.ts';

export const gapVersion='cashneuro-analyzer-gaps-20261202/1';
export const gapDate='2026-11-25';
const groupBatches=[[1,2],[3,4],[5,6],[7,8],[9,10],[11,12],[13,14],[15,16,17],[18,19]];
export type GapCase=DeliveryCase&{
 batch:number; criterion:string; requiresReview:boolean; expectedStatus?:DeliveryCase['status'];
};
const source=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/gap-cases-20261202.json',import.meta.url),'utf8')) as Record<string,{question:string;criterion:string}>;
const taxi=id(6), reserve=id(311), card=id(312), cafes=id(320), coffee=id(321), delivery=id(322), transport=id(323),
 carsharing=id(324), phone=id(325), leisure=id(326), household=id(327), housing=id(328), landlord=id(330), employer=id(331);

const categories=[...catalog.categories, ...[
 [cafes,'Кафешки',null], [coffee,'Кофейни',cafes], [delivery,'Доставка еды',cafes], [transport,'Транспорт',null],
 [carsharing,'Каршеринг',null], [phone,'Мобильная связь',null], [leisure,'Отдых',null],
 [household,'Хозтовары',null], [housing,'Жильё',null],
].map(([categoryId,name,parentId])=>({id:categoryId!,name:name!,parentId:parentId??null,role:'expense' as const,hidden:false}))];
const accounts=[...catalog.accounts,
 {...catalog.accounts[0]!,id:card,name:'Запасная карта',bankId:'sber',type:'debit_card' as const},
 {...catalog.accounts[0]!,id:reserve,name:'Резервный счёт',analyticsEnabled:false,defaultVisible:false}];
const counterparties=[{id:landlord,name:'Арендодатель'},{id:employer,name:'Работодатель'}];
function operation(n:number,date:string,rubles:number,options:{
 kind?:Kind; role?:Role; category?:string; subcategory?:string; account?:string; merchant?:string;
 counterparty?:string; included?:boolean; posted?:string; reviewed?:boolean;
}={}):OperationRow{
 const amountMinor=String(BigInt(rubles)*100n),kind=options.kind??'purchase',role=options.role??'expense',included=options.included??true;
 return {id:id(n),date:{precision:'day',date},postedDate:options.posted?{precision:'day',date:options.posted}:null,
  accountId:options.account??catalog.accounts[0]!.id,amountMinor,analyticsRole:role,decompositionActive:false,
  reviewReasons:options.reviewed?['needs_kind_review']:[],unresolvedMinor:role==='unresolved'?amountMinor:'0',
  neutralMinor:role==='neutral'?amountMinor:'0',excludedMinor:included?'0':amountMinor,comment:'',
  parts:[{id:id(n+1000),componentId:null,allocationId:null,amountMinor,role,categoryId:options.category??null,
   subcategoryId:options.subcategory??null,basis:[],included}],
  classification:{kind:facet(kind),role:facet(role),category:facet(options.category??null),subcategory:facet(options.subcategory??null),
   merchant:facet(options.merchant??'Учебный магазин'),counterparty:facet(options.counterparty??null)}};
}
export const gapFixture:DeliveryFixture={
 catalog:{accounts,categories,counterparties},
 rows:[
  rows[0]!,rows[1]!,operation(12,'2025-10-10',-1550,{category:food,merchant:'ВкусВилл'}),rows[3]!,
  operation(401,'2025-10-11',-1000,{category:food,merchant:'ВкусВилл'}),
  operation(402,'2025-10-12',-1200,{category:food,account:card,merchant:'ВкусВилл'}),
  operation(403,'2025-10-14',-3700,{kind:'own_transfer',role:'neutral'}),
  operation(404,'2025-10-14',3700,{kind:'own_transfer',role:'neutral',account:card}),
  operation(405,'2025-10-15',-450,{kind:'transfer_out',role:'neutral',counterparty:landlord}),
  operation(406,'2025-10-18',-600,{kind:'transfer_out',role:'neutral',counterparty:landlord}),
  operation(407,'2025-10-16',-90,{kind:'transfer_out',role:'neutral'}),
  operation(408,'2025-10-17',800,{kind:'transfer_in',role:'income',counterparty:employer}),
  operation(409,'2025-10-17',-147,{kind:'other',role:'unresolved',reviewed:true}),
  operation(410,'2025-10-21',80,{kind:'refund',role:'neutral'}),
  operation(411,'2025-10-21',-170,{category:phone,merchant:'МегаФон'}),
  operation(412,'2025-10-22',-60,{category:cafes,subcategory:coffee}),
  operation(413,'2025-10-23',-45,{category:cafes,subcategory:delivery,included:false}),
  operation(414,'2025-10-24',-35,{category:transport}),
  operation(415,'2025-10-25',-125,{category:carsharing}),
  operation(416,'2025-10-26',-250,{category:food,account:reserve,included:false}),
  operation(417,'2025-11-10',-76,{category:cafes,subcategory:coffee}),
  operation(418,'2025-08-31',-37,{category:food,posted:'2025-09-02'}),
  operation(419,'2025-08-30',-2999,{category:food}),
  ...[['2026-08-27',27],['2026-08-28',28],['2026-09-01',51],['2026-10-31',174],['2026-11-01',81],
      ['2026-11-22',22],['2026-11-23',23],['2026-11-25',25],['2026-11-29',29],['2026-11-30',30]]
   .map(([date,rubles],i)=>operation(430+i,String(date),-Number(rubles),{category:food})),
 ],
};
type Expected=GapCase['expected'];
const period=(from:string,through:string,minor:string):Expected=>{
 return {'answer.query.filter.from':from,'answer.query.filter.through':through,'answer.analysis.value':minor};
};
const expected:Record<string,Expected>={
 'A02-02':period('2026-11-23','2026-11-29','7700'),
 'A02-03':{...period('2026-10-01','2026-10-31','17400'),'answer.query.metric':'expenses'},
 'A02-04':period('2026-08-01','2026-10-31','28000'),
 'A02-05':period('2026-08-28','2026-11-25','40400'),
 'A02-07':{...period('2025-11-01','2025-11-10','7600'),'answer.result.comparisonFilter.from':'2025-10-01',
  'answer.result.comparisonFilter.through':'2025-10-10','answer.analysis.comparison.difference':'-147400'},
 'A04-04':{'answer.query.filter.counterpartyIds.0':landlord,'answer.query.metric':'transfers_out','answer.analysis.value':'105000'},
 'A04-05':{'answer.query.filter.counterpartyIds.0':employer,'answer.query.metric':'transfers_in','answer.analysis.value':'80000'},
 'A04-06':{'answer.query.metric':'own_transfers','answer.analysis.value':'370000'},
 'A04-08':{'answer.query.filter.bankId':'tbank','answer.query.filter.categoryIds.0':food,'answer.query.filter.amountFrom':'100001',
  'answer.query.filter.from':'2025-10-01','answer.query.filter.through':'2025-10-31','answer.analysis.value':'155000'},
 'A05-05':{'answer.result.chart':'line','answer.result.granularity':'week','answer.query.filter.from':'2025-10-01','answer.query.filter.through':'2025-10-31'},
 'A05-09':{'answer.query.filter.categoryIds.0':cafes,'answer.query.filter.from':'2025-09-01','answer.query.filter.through':'2025-11-30',
  'answer.result.comparisonFilter.from':'2025-06-01','answer.result.comparisonFilter.through':'2025-08-31'},
 'A06-01':{'answer.query.filter.from':'2025-08-23','answer.query.filter.through':'2025-08-31','answer.query.filter.amountFrom':'290000',
  'answer.query.filter.amountThrough':'310000','answer.result.operationCount':1},
 'A06-05':{'answer.query.filter.refund':true,'answer.query.filter.linked':false,'answer.result.operationCount':1},
 'A10-03':{'answer.calculation.interestMinor':'6000'},
 'A10-04':{'answer.calculation.rows.length':1, 'answer.calculation.rows.0.paymentMinor':'606000',
  'answer.calculation.rows.0.principalMinor':'600000','answer.calculation.rows.0.interestMinor':'6000','answer.calculation.rows.0.closingMinor':'0'},
 'A10-05':{'answer.calculation.kind':'loan_capacity','answer.calculation.metrics.0.value':'1880000'},
 'A10-06':{'answer.calculation.kind':'loan_term','answer.calculation.metrics.0.value':'8'},
 'A14-04':{'answer.report.sections.0.calculation.input.capitalization':true,'answer.report.sections.0.calculation.interestMinor':'121204',
  'answer.report.sections.1.calculation.input.capitalization':false,'answer.report.sections.1.calculation.interestMinor':'120000'},
};
const reviewWithExact=new Set(['A05-05','A05-09','A10-05']);
const modelProbe=new Set(['A01-08','A01-10','A02-04','A02-05','A02-07','A02-10','A04-03','A05-02','A07-10','A09-08','A11-04','A14-04','A15-05','A19-10']);
export const gapCases:readonly GapCase[]=Object.entries(source).flatMap(([approved,{question,criterion}]):GapCase[]=>{
 const group=Number(approved.slice(1,3)),batch=1+groupBatches.findIndex(groups=>groups.includes(group));
 const expectedFields=expected[approved]??{};
 const row:GapCase={id:approved,approved,block:approved.slice(0,3),chain:['A10-03','A10-04'].includes(approved)?'loan-chart':approved,
  batch,question,criterion,requiresModel:modelProbe.has(approved),status:'completed',expected:expectedFields,
  requiresReview:!(approved in expected)||reviewWithExact.has(approved),expectedStatus:approved in expected?'completed':undefined};
 if(approved==='A09-10')row.chain='A09-09';
 if(approved!=='A10-03')return [row];
 return [{id:'setup-loan-chart',block:'A10',chain:'loan-chart',batch,question:'Кредит 6000 рублей под 12% годовых на 1 месяц, аннуитетный.',
  criterion:'Контекст кредита для проверок A10-03 и A10-04',requiresModel:false,status:'completed',expectedStatus:'completed',
  requiresReview:false,expected:{'answer.calculation.kind':'loan','answer.calculation.interestMinor':'6000'}},row];
});
export const gapSignature=createHash('sha256')
 .update(JSON.stringify({version:gapVersion,cases:gapCases,fixture:gapFixture,date:gapDate})).digest('hex');

export function assessGap(c:GapCase,outcome:{result:{status:string};answer:unknown},routeOk:boolean){
 if(!routeOk)return {status:'FAIL' as const,reason:'MODEL_ROUTE_MISMATCH'};
 if(c.expectedStatus?outcome.result.status!==c.expectedStatus:
    !['completed','explanation','waiting','ambiguous'].includes(outcome.result.status)){
  return {status:'FAIL' as const,reason:'UNEXPECTED_STATUS'};
 }
 const mismatches=Object.entries(c.expected).flatMap(([path,expected])=>{
  const actual=path.split('.').reduce<unknown>((value,key)=>value&&typeof value==='object'?(value as Record<string,unknown>)[key]:undefined,outcome);
  return actual===expected?[]:[{path,expected,actual:actual===undefined?null:actual}];
 });
 if(mismatches.length)return {status:'FAIL' as const,reason:'ORACLE_MISMATCH',mismatches};
 return c.requiresReview?{status:'REVIEW' as const,reason:'SEMANTIC_CRITERION'}:{status:'PASS' as const};
}

/** Rerun the observed first-party errors with numeric and evidence checks.
 * Baseline journals remain immutable. The new journal measures fresh responses. */
const firstPartyExpected:Record<string,Expected>={
 'A01-08':{...period('2025-10-01','2025-10-31','1372500'),'answer.query.metric':'turnover','answer.analysis.count':16},
 'A01-10':{...period('2025-10-01','2025-10-31','14700'),'answer.query.metric':'unresolved','answer.analysis.count':1},
 'A02-10':{'answer.text':'Дата операции — 2025-08-31. Дата проводки — 2025-09-02. В отчёте по умолчанию отбор идёт по дате операции. Дата проводки используется при явном выборе этого признака.'},
 'A03-04':{...period('2025-10-01','2025-10-31','375000'),'answer.query.filter.merchant':'ВкусВилл','answer.query.filter.merchantExact':true},
 'A03-06':{'answer.report.sections.0.answer.query.filter.categoryIds.0':transport,'answer.report.sections.0.answer.analysis.value':'3500',
  'answer.report.sections.1.answer.analysis.value':'415800','answer.report.sections.2.derived.value':'84','answer.report.sections.2.derived.unit':'percent'},
 'A03-07':{'answer.report.sections.0.answer.query.filter.categoryIds.0':taxi,'answer.report.sections.0.answer.analysis.value':'1800',
  'answer.report.sections.1.answer.query.filter.categoryIds.0':carsharing,'answer.report.sections.1.answer.analysis.value':'12500',
  'answer.report.sections.0.answer.query.filter.from':'2025-10-01','answer.report.sections.0.answer.query.filter.through':'2025-10-31',
  'answer.report.sections.1.answer.query.filter.from':'2025-10-01','answer.report.sections.1.answer.query.filter.through':'2025-10-31'},
 'A03-08':{'answer.text':'Дочерние категории: Кофейни, Доставка еды.'},
 'A03-10':{'answer.text':'В операции от 2025-10-21 категория «Мобильная связь» назначена системным правилом. Это сохранённый источник назначения. Подробное условие правила по одной операции не видно.'},
 'A04-03':{'answer.report.sections.0.answer.query.filter.accountIds.0':catalog.accounts[0]!.id,
  'answer.report.sections.0.answer.query.filter.accountIds.length':1,'answer.report.sections.0.answer.analysis.value':'295800',
  'answer.report.sections.1.answer.query.filter.accountIds.0':card,'answer.report.sections.1.answer.query.filter.accountIds.length':1,
  'answer.report.sections.1.answer.analysis.value':'120000','answer.report.sections.2.derived.value':'175800'},
 'A04-07':{'answer.query.filter.noCounterparty':true,'answer.query.metric':'other_transfers_out','answer.query.grouping':'operation',
  'answer.result.points.length':1,'answer.result.points.0.operationId':id(407),'answer.analysis.value':'9000'},
 'A04-09':{...period('2025-10-16','2025-10-31','60000'),'answer.query.filter.counterpartyIds.0':landlord,
  'answer.result.comparisonFilter.from':'2025-10-01','answer.result.comparisonFilter.through':'2025-10-15',
  'answer.result.comparisonFilter.counterpartyIds.0':landlord,'answer.analysis.comparison.previousValue':'45000',
  'answer.analysis.comparison.difference':'15000'},
 'A04-10':{...period('2025-10-01','2025-10-31','25000'),'answer.query.filter.accountIds.0':reserve,
  'answer.query.filter.inclusion':'excluded','answer.query.filter.includeExcluded':true,
  'answer.analysis.notes.0':'В этой выборке показаны исключённые операции. Обычная сводка их не учитывает.'},
};
export const gapRecheckVersion=gapVersion+'/grounded-ledger/1';
export const ledgerProbeCases=new Set(['A01-10-alt','A02-07','A02-10','A03-07','A04-05','A04-07-alt','A04-09','A04-10']);
const explanations=new Set(['A02-10','A03-08','A03-10']);
const repairedCases=gapCases.filter(c=>c.batch<=2).map((c):GapCase=>{
 const status=explanations.has(c.id)?'explanation':'completed';
 const checks=firstPartyExpected[c.id]??c.expected;
 if(!Object.keys(checks).length)throw Error('PILOT_GAP_ORACLE_MISSING');
 return {...c,status,expectedStatus:status,expected:checks,requiresModel:false,requiresReview:false};
});
const independentPhrasings:Record<string,string>={
 'A01-10':'Сведи в одну сумму неразобранные движения за октябрь 2025. Мне важно, чтобы они не смешивались с доходом.',
 'A02-02':'Каков итог расходов за всю текущую календарную неделю, включая воскресенье?',
 'A02-05':'Дай траты за последние 90 дней вместе с сегодняшним днём.',
 'A03-08':'Какие подкатегории находятся непосредственно под «Кафешки»?',
 'A04-04':'Итог исходящих по получателю «Арендодатель» интересует за октябрь 2025.',
 'A04-07':'Покажи чужие исходящие, у которых контрагент не указан, за октябрь 2025. Собственные переводы не бери.',
};
export const gapRecheckCases=repairedCases.flatMap(c=>{
 const question=independentPhrasings[c.id],id=c.id+'-alt';
 return question?[c,{...c,id,chain:id,question}]:[c];
});
export const gapRecheckSignature=createHash('sha256')
 .update(JSON.stringify({version:gapRecheckVersion,cases:gapRecheckCases,fixture:gapFixture,date:gapDate})).digest('hex');
