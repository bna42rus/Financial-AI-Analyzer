import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileGroupFilter,groupPredicate} from '../src/group-filter.ts';
import {amountLiteral} from '../src/task-literals.ts';
import {catalog,id,rows} from './fixtures/next-finances.ts';
import {calculateWidget,parseWidget} from '../../finance-core/src/overview.ts';
import {parseOperationsQuery,queryOperations} from '../../finance-core/src/operations.ts';
import type {OperationRow,OperationsFilter} from '../../finance-core/src/operations.ts';

test('group threshold literals preserve currency scale, sign, negation and unit',()=>{
 const leaf={statistic:'sum',operator:'gte',population:'metric',quote:'не меньше 2,5 тыс. рублей',valueQuote:'2,5 тыс. рублей'} as const;
 const compile=(changes:Partial<typeof leaf>|{quote:string;valueQuote:string},question:string)=>
  compileGroupFilter({operation:'set',anyOf:[[{...leaf,...changes}]]},question,'income');
 assert.equal(compile({},'Оставь группы не меньше 2,5 тыс. рублей.')?.[0]?.[0]?.threshold,'250000');
 assert.throws(()=>compile({quote:'меньше 2,5 тыс. рублей',valueQuote:'2,5 тыс. рублей'},'Оставь группы не меньше 2,5 тыс. рублей.'),/TASK_GROUP_THRESHOLD_LITERAL_REQUIRED/);
 assert.throws(()=>compile({quote:'не меньше 2,5',valueQuote:'2,5'},'Оставь группы не меньше 2,5 тыс. рублей.'),/TASK_GROUP_THRESHOLD_LITERAL_REQUIRED/);
 assert.throws(()=>compile({quote:'больше 5',valueQuote:'5'},'Оставь группы больше 5%.'),/TASK_GROUP_THRESHOLD_LITERAL_REQUIRED/);
 assert.throws(()=>compile({quote:'больше 5',valueQuote:'5'},'Оставь группы больше 5 долларов.'),/TASK_GROUP_THRESHOLD_LITERAL_REQUIRED/);
 assert.throws(()=>compile({},'Оставь группы свыше 5 рублей.'),/TASK_EVIDENCE_MISSING/);
});

test('a threshold edit changes one saved clause and requires evidence for a new comparator',()=>{
 const previous=[[{statistic:'sum',operator:'gt',population:'metric',threshold:'200000'},
  {statistic:'max',operator:'lte',population:'whole_purchase',threshold:'250000'}]] as const;
 const saved=structuredClone(previous) as import('../src/group-filter.ts').GroupFilter;
 const quote='подними денежный порог до 3500 рублей';
 const edit={operation:'replace_threshold',alternative:1,condition:1,operator:null,quote,valueQuote:'3500 рублей'} as const;
 assert.deepEqual(compileGroupFilter(edit,quote,'expenses',saved),[[{...saved[0]![0]!,threshold:'350000'},saved[0]![1]]]);
 assert.deepEqual(saved,previous);
 assert.throws(()=>compileGroupFilter({...edit,operator:'lt'},quote,'expenses',saved),/TASK_GROUP_COMPARATOR_CONFLICT/);
 assert.throws(()=>compileGroupFilter({...edit,condition:3},quote,'expenses',saved),/TASK_GROUP_FILTER_CONTEXT_REQUIRED/);
});

function purchase(index:number,merchant:string,cents:bigint):OperationRow{
 const row=rows[index%rows.length]!;
 return {...row,id:id(900+index),amountMinor:String(-cents),classification:{...row.classification,
  kind:{...row.classification.kind,value:'purchase'},merchant:{...row.classification.merchant,value:merchant}},
  parts:[{...row.parts[0]!,amountMinor:String(-cents),role:'expense',included:true}]};
}
test('aggregate predicates evaluate exact fractions and do not treat clipped purchases as whole',()=>{
 const data=[purchase(1,'A',100n),purchase(2,'A',101n),purchase(3,'B',101n),purchase(4,'C',200n)];
 const filter=groupPredicate([[{statistic:'mean',operator:'lt',population:'whole_purchase',threshold:'101'}]],'expenses');
 const widget=parseWidget({id:id(999),name:'Тест',metrics:['expenses'],grouping:'merchant',chart:'table',topN:1});
 const result=calculateWidget(widget,data,catalog,{},new Date('2026-12-11T00:00:00Z'),'Europe/Moscow',true,false,undefined,filter);
 assert.equal(result.groupCount,1);
 assert.deepEqual(result.points.map(p=>[p.key,p.values.expenses]),[['A','201']]);
 assert.equal(result.totals.expenses,'502');
 assert.equal(result.selectedGroupTotalMinor,'201');
 const clipped={...data[0]!,parts:[{...data[0]!.parts[0]!,amountMinor:'-50'}]};
 assert.equal(filter([clipped],false),null);
 const partial=calculateWidget(widget,[clipped,...data.slice(1)],catalog,{},new Date('2026-12-11T00:00:00Z'),'Europe/Moscow',true,false,undefined,filter);
 assert.equal(partial.undeterminedGroupCount,1);
 assert.equal(partial.selectedGroupTotalMinor,undefined);
});

// An independent synthetic contrast to the frozen legacy S40/S41 examples:
// the same amount at three levels deliberately yields three different answers.
test('legacy purchase thresholds use whole rows to the kopeck, not visible contributions, group totals or the overall total',()=>{
 const over=purchase(1,'Частично учтённая',100026n),exact=purchase(2,'На границе',100025n);
 const below=purchase(3,'Ниже границы',100024n);
 over.decompositionActive=true;
 over.analyticsRole='mixed';
 over.neutralMinor='60026';
 const part=over.parts[0]!;
 over.parts=[{...part,amountMinor:'-40000'},{...part,id:id(997),amountMinor:'-60026',role:'neutral',categoryId:null,included:false}];
 const small=[purchase(4,'Две мелкие',50012n),purchase(5,'Две мелкие',50014n)];
 const nonPurchase=purchase(6,'Комиссия',190000n);
 nonPurchase.classification.kind={...nonPurchase.classification.kind,value:'fee'};
 const ledger=[over,exact,below,...small,nonPurchase],original=structuredClone(ledger);
 const minor=(text:string,basis='absolute_operation')=>amountLiteral(text,'Покажи покупки '+text+'.',basis);
 const filter:OperationsFilter={kind:'purchase'};
 const read=(condition:OperationsFilter,onlyPurchases=true)=>queryOperations(ledger,catalog,
  parseOperationsQuery({filter:{...(onlyPurchases?filter:{}),metric:'expenses',...condition}}));
 const gt=minor('строго дороже 1 000,25 рубля'),gte=minor('от 1 000,25 рубля');
 const lt=minor('строго дешевле 1 000,25 рубля'),eq=minor('ровно 1 000,25 рубля');
 assert.deepEqual([gt.amountFrom,gte.amountFrom,lt.amountThrough,eq.amountFrom,eq.amountThrough],['100026','100025','100024','100025','100025']);
 const selected=(condition:OperationsFilter,onlyPurchases=true)=>{const r=read(condition,onlyPurchases);return {ids:r.operations.map(x=>x.id).sort(),total:r.summary.metricMinor};};
 assert.deepEqual(selected(gt),{ids:[over.id],total:'40000'});
 assert.deepEqual(selected(gt,false),{ids:[over.id,nonPurchase.id].sort(),total:'230000'});
 assert.deepEqual(selected(gte),{ids:[over.id,exact.id].sort(),total:'140025'});
 assert.deepEqual(selected(lt),{ids:[below.id,...small.map(row=>row.id)].sort(),total:'200050'});
 assert.deepEqual(selected(eq),{ids:[exact.id],total:'100025'});
 assert.deepEqual(selected(minor('больше 1 000,25 рубля','signed_operation')),{ids:[],total:'0'});
 assert.deepEqual(selected(minor('меньше -1 000,25 рубля','signed_operation')),selected(gt));

 const valueQuote='1 000,25 рубля',quote='общие расходы больше '+valueQuote;
 const question='Оставь магазины, где '+quote+'.';
 const groups=compileGroupFilter({operation:'set',anyOf:[[{statistic:'sum',operator:'gt',population:'metric',quote,valueQuote}]]},question,'expenses');
 assert.ok(groups);
 assert.equal(groups[0]?.[0]?.threshold,'100025');
 const widget=parseWidget({id:id(999),name:'Тест',metrics:['expenses'],grouping:'merchant',chart:'table',filter});
 const shown=calculateWidget(widget,ledger,catalog,{},new Date('2026-12-11T00:00:00Z'),'Europe/Moscow',true,false,undefined,groupPredicate(groups,'expenses'));
 assert.deepEqual(shown.points.map(p=>[p.key,p.values.expenses]),[['Две мелкие','100026']]);
 assert.equal(shown.selectedGroupTotalMinor,'100026');
 assert.equal(shown.totals.expenses,'340075');
 assert.equal(read({}).summary.metricMinor,shown.totals.expenses);
 assert.equal(shown.filter.amountFrom,undefined);
 assert.deepEqual(ledger,original);
});
