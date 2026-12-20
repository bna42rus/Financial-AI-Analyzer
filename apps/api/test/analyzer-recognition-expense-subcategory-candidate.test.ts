import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {analyzeFinancialRows} from '../../../packages/analyzer/src/analysis.ts';
import {facet} from '../../../packages/finance-core/src/model.ts';
import type {Kind} from '../../../packages/finance-core/src/model.ts';
import type {OperationRow,OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionExpenseSubcategoryCandidate,projectRecognitionExpenseSubcategoryCandidate} from '../src/analyzer-recognition-expense-subcategory-candidate.ts';
import {bindRecognitionLedgerQuery} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const id=(n:number)=>'71fb84e2-be55-448b-ac53-'+String(n).padStart(12,'0');
const banking=id(1),fees=id(2),broker=id(3),otherFees=id(4),service=id(5),account=id(6);
const categories=[
 {id:banking,name:'Банковские услуги',parentId:null,role:'expense' as const},
 {id:fees,name:'Комиссии',parentId:banking,role:'expense' as const},
 {id:broker,name:'Инвестиции',parentId:null,role:'expense' as const},
 {id:otherFees,name:'Комиссии',parentId:broker,role:'expense' as const},
 {id:service,name:'Обслуживание',parentId:banking,role:'expense' as const},
];
const basis={ownerId:'ledger-owner',generation:id(7),chatId:id(8),chatEpoch:id(9),dataRevision:'0',accessRevision:'0',erasureRevision:'0',
 globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
const text='Покажи сумму расходов за октябрь 2026 в подкатегории «Комиссии» категории «Банковские услуги»';
function issue(original=text,rows=categories,exact=new Set(rows.map(x=>x.id)),current=basis){
 const frame={requestId:id(10),basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(original)};
 const source=issueRecognitionCatalogSource(frame,original,{catalog:{categories:rows,accounts:[],counterparties:[]},
  exactNames:{categories:exact,accounts:new Set(),counterparties:new Set()}},b());
 assert.equal(source.status,'issued');
 return source.source;
}

test('closed current parent AND child selects an exact subcategory even when another parent has the same label',()=>{
 const source=issue(),candidate=bindRecognitionExpenseSubcategoryCandidate(source,basis,b());
 assert.ok(candidate);
 assert.deepEqual(candidate.period,{start:'2026-10-01',end:'2026-11-01'});
 assert.deepEqual([candidate.scope.categoryId,candidate.scope.subcategoryId],[banking,fees]);
 assert.deepEqual(candidate.scope.quotes.map(({start,end})=>text.slice(start,end)),['«Комиссии»','«Банковские услуги»']);
 const query=projectRecognitionExpenseSubcategoryCandidate(candidate,source,basis);
 assert.deepEqual(query,{name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',
  filter:{from:'2026-10-01',through:'2026-10-31',categoryIds:[banking],subcategoryIds:[fees]}});
 assert.equal(bindRecognitionLedgerQuery(source,basis,b()).status,'unresolved','candidate must never activate the generic ledger route');
 const other=issue(text.replace('Банковские услуги','Инвестиции'));
 assert.equal(bindRecognitionExpenseSubcategoryCandidate(other,basis,b())?.scope.subcategoryId,otherFees);
});

test('same name under the same parent, wrong parent, partial syntax, modified scope and copied candidate fail closed',()=>{
 for(const source of [issue(text,[...categories,{...categories[1]!,id:id(11)}]),
  issue(text,categories,new Set([banking,broker,otherFees,service])),issue(text,categories.filter(x=>x.id!==fees)),
  issue(text.replace('«Банковские услуги»','«Обслуживание»')),issue(text.replace('«Банковские услуги»','«Банковские Услуги»')),
  issue(text.replace(' категории «Банковские услуги»','')),issue(text.replace(' в подкатегории',' кроме подкатегории')),
  issue(text.replace('октябрь 2026','октябрь')),issue(text+' и за сентябрь'),issue(text.replace('сумму расходов','сумму комиссий'))])
  assert.equal(bindRecognitionExpenseSubcategoryCandidate(source,basis,b()),null,source.evidence.text);
 const source=issue(),candidate=bindRecognitionExpenseSubcategoryCandidate(source,basis,b());
 assert.ok(candidate);
 assert.equal(bindRecognitionExpenseSubcategoryCandidate(source,basis,b(1)),null);
 assert.equal(projectRecognitionExpenseSubcategoryCandidate({...candidate},source,basis),null);
 assert.equal(projectRecognitionExpenseSubcategoryCandidate(candidate,issue(),basis),null);
 assert.equal(projectRecognitionExpenseSubcategoryCandidate(candidate,source,{...basis,dataRevision:'1'}),null);
 const filtered={...basis,globalScope:'filtered'};
 assert.equal(bindRecognitionExpenseSubcategoryCandidate(issue(text,categories,undefined,filtered),filtered,b()),null);
 retireRecognitionExtractionSource(source);
 assert.equal(projectRecognitionExpenseSubcategoryCandidate(candidate,source,basis),null);
});

const catalog:OperationsCatalog={accounts:[{id:account,name:'Учебный счёт',bankId:'tbank',type:'bank_account',
  analyticsEnabled:true,defaultVisible:true,loanMode:null}],categories:categories.map(x=>({...x,hidden:false})),counterparties:[]};
function row(n:number,parent:string,child:string,amountMinor:string,kind:Kind='purchase',date='2026-10-10',included=true):OperationRow{
 return {id:id(n),date:{precision:'day',date},accountId:account,amountMinor,analyticsRole:'expense',decompositionActive:false,
  reviewReasons:[],unresolvedMinor:'0',neutralMinor:'0',excludedMinor:included?'0':amountMinor,comment:'',
  parts:[{id:id(n+100),componentId:null,allocationId:null,amountMinor,role:'expense',categoryId:parent,subcategoryId:child,basis:[],included}],
  classification:{kind:facet(kind),role:facet('expense'),category:facet(parent),subcategory:facet(child),merchant:facet('Учебный'),counterparty:facet(null)}};
}
test('candidate feeds the common accounting selector without counting the parent, other leaves or fee metric',()=>{
 const source=issue(),candidate=bindRecognitionExpenseSubcategoryCandidate(source,basis,b());
 assert.ok(candidate);
 const query=projectRecognitionExpenseSubcategoryCandidate(candidate,source,basis);
 assert.ok(query);
 const split=row(20,banking,fees,'-100000');
 split.parts[0]!.amountMinor='-10000';split.decompositionActive=true;
 split.parts.push({...split.parts[0]!,id:id(1234),subcategoryId:service,amountMinor:'-90000'});
 const rows=[split,row(21,banking,fees,'-300','fee'),row(22,banking,fees,'2200','refund'),
  row(23,broker,otherFees,'-123400'),row(24,broker,fees,'-33300'),row(25,banking,fees,'-9900','purchase','2026-10-10',false),
  row(26,banking,fees,'-400','purchase','2026-09-10')];
 const widget=parseWidget({id:id(1235),name:'Тест',metrics:['expenses','fees'],grouping:'none',filter:query.filter,comparison:{kind:'none'},chart:'table'});
 const result=calculateWidget(widget,rows,catalog,{},new Date(basis.asOf),basis.timezone,true);
 assert.equal(analyzeFinancialRows(query,rows,catalog,result).sum,'8100');
 assert.equal(result.totals.expenses,'8100');
 assert.equal(result.totals.fees,'300');
});
