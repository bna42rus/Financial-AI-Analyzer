import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileGroupFilter,groupPredicate} from '../src/group-filter.ts';
import {catalog,id,rows} from './fixtures/next-finances.ts';
import {calculateWidget,parseWidget} from '../../finance-core/src/overview.ts';
import type {OperationRow} from '../../finance-core/src/operations.ts';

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
