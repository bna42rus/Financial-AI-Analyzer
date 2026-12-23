import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindApplicationSubcategory,bindRecognitionExpenseCategoryGrant,bindRecognitionProtectedSubcategory,expenseCategoryGrantCurrent} from '../src/analyzer-recognition-expense-category-publication.ts';
import {recognitionApplicationSubcategoryView,recognitionUnifiedProtectedComparisonProfile,expenseCategoryAdapterVersion,recognitionProtectedSubcategoryView} from '../src/analyzer-recognition-read-contract.ts';
import {inspectProtectedLedgerViewStage,potentialProtectedLedgerView,validProtectedLedgerViewExpected} from '../src/analyzer-recognition-protected-ledger-view.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindRecognitionSubcategoryBreakdownScope} from '../src/analyzer-recognition-subcategory-breakdown-scope.ts';
import {expenseSubcategoryTerminalSums,observedExpenseSubcategoryGroups,verifiedExpenseSubcategoryGroupValues} from '../src/analyzer-recognition-subcategory-breakdown-display.ts';
import {readRecognitionSubcategoryBreakdownPeriod} from '../src/analyzer-recognition-ledger-binding.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {facet} from '../../../packages/finance-core/src/model.ts';
import type {WidgetResult} from '../../../packages/finance-core/src/overview.ts';
import type {OperationsCatalog} from '../../../packages/finance-core/src/operations.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>s.id.startsWith('expense-subcategory-breakdown-'));
const categories=['Еда вне дома','Продукты','Транспорт'].map((name,i)=>({name,id:`9d7eadde-31cc-4641-b94c-00000000000${i}`,parentId:null,role:'expense' as const}));
const basis={ownerId:'ledger-owner',generation:'same-generation',chatId:'same-chat',chatEpoch:'same-epoch',certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',
 checkpointHead:null,checkpointMac:null,expenseCategoryAdapter:expenseCategoryAdapterVersion,
 asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function issue(text:string,current:JsonObject=basis,rows:readonly {name:string;id:string;parentId:string|null;role:'expense'|'income'}[]=categories){
 const frame={requestId:'same-request',basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 const source=issueRecognitionCatalogSource(frame,text,{catalog:{categories:[...rows],accounts:[],counterparties:[]},
  exactNames:{categories:new Set(rows.map(r=>r.id)),accounts:new Set(),counterparties:new Set()}},b());
 assert.equal(source.status,'issued');return source.source;
}

test('all unchanged public breakdown surfaces bind one owned root, a grouping, and an exact closed period',()=>{
 assert.equal(cases.length,4);
 const periods=[['2026-10-01','2026-11-01'],['2026-11-01','2026-12-01'],['2026-10-01','2026-12-01'],['2025-01-01','2025-02-01']];
 for(const [i,scenario] of cases.entries()){
  const text=scenario.turns[0]!.text,source=issue(text),scope=bindRecognitionSubcategoryBreakdownScope(source,basis,b());assert.ok(scope,text);
  const [start,end]=periods[i]!,category=categories[i===3?1:i]!,g=bindRecognitionExpenseCategoryGrant(source,basis,b());assert.ok(g,text);
  assert.deepEqual(scope.category,{id:category.id,name:category.name});assert.ok('period' in g);assert.deepEqual(g.period,{start,end});
  assert.deepEqual(g.node.parameters,{'analysis.metric':'expenses','analysis.grouping':'subcategory'});
  assert.deepEqual(g.node.conditions?.rows,{and:[{field:'period',op:'eq',value:{start,end}},{field:'category',op:'eq',value:category.id}]});
  assert.deepEqual(g.node.requestedOutputs,['result.display']);assert.equal(g.proof.kind,'breakdown');
  retireRecognitionExtractionSource(source);
 }
});

test('no guessed parent, unquoted category, modified scope, competing predicates, or truncated/misleading display',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const wrong of [text+' только по Сберу',text+' и по магазинам',text+' кроме такси',text.replace('Еда вне дома','Неизвестный раздел'),
  text.replace('категории','подкатегории'),text.replace('«Еда вне дома»','Еда вне дома'),text.replace('октябрь 2026','октябрь'),
  text.replace('октябрь 2026','декабрь 2026'),text.replace('расходы','доходы'),text.replace('по подкатегориям','по категориям')])
  assert.equal(bindRecognitionExpenseCategoryGrant(issue(wrong),basis,b()),null,wrong);
 assert.equal(bindRecognitionExpenseCategoryGrant(issue(text,basis,categories.map((c,i)=>i===0?{...c,role:'income'}:c)),basis,b()),null);
 const source=issue(text),scope=bindRecognitionSubcategoryBreakdownScope(source,basis,b());assert.ok(scope);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod({...source},basis,scope,b()),null);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,basis,{...scope},b()),null);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,{...basis,dataRevision:'99'},scope,b()),null);
 assert.equal(bindRecognitionSubcategoryBreakdownScope(source,basis,b(1)),null);
 retireRecognitionExtractionSource(source);assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,basis,scope,b()),null);
 const group={label:'Кафе',amountMinor:'500'},other={label:'Без подкатегории',amountMinor:'-100'};
 assert.deepEqual(verifiedExpenseSubcategoryGroupValues([group,other],'400'),[group,other]);
 for(const invalid of [[group],[other,group],[group,{...other,label:'КАФЕ'}],[group,{...other,filter:{}}],[group,{...other,label:categories[0]!.id}]])
  assert.equal(verifiedExpenseSubcategoryGroupValues(invalid,'400'),null);
 assert.equal(verifiedExpenseSubcategoryGroupValues([], '0'),null);
});

test('same-total swapped buckets, duplicate or omitted terminals and an excluded child never attest the breakdown',()=>{
 const categoryId=categories[0]!.id,one=categories[1]!.id,two=categories[2]!.id;
 const term=(id:string,amountMinor:string,subcategoryId:string|null,included=true,root=categoryId)=>({
  id,componentId:id,allocationId:null,amountMinor,subcategoryId,categoryId:root,included,basis:[] as string[],role:'expense' as const});
 const a=term('a','-4000',one),refund=term('alloc','1000',one),x={...refund,componentId:null,allocationId:'refund-alloc',basis:['refund-alloc']};
 const rows=[
  {id:'debit',parts:[a,term('b','-3000',two),term('c','-2000',null),term('off','-9900',two,false),term('foreign','-8800',one,true,two)]},
  {id:'refund',parts:[x]},
 ].map(o=>({...o,date:{precision:'day' as const,date:'2026-10-03'},reviewReasons:[],classification:{
  kind:facet(o.id==='refund'?'refund' as const:'purchase' as const),role:facet('expense' as const),
  category:facet(categoryId),subcategory:facet(null),merchant:facet(''),counterparty:facet(null)}}));
 const ids=rows.map(o=>o.id),terminals=rows.flatMap(o=>o.parts.filter(p=>p.included&&p.categoryId===categoryId)
  .map(p=>({operationId:o.id,componentId:p.componentId,allocationId:p.allocationId})));
 const range={from:'2026-10-01',through:'2026-10-31'},filter={...range,categoryIds:[categoryId]};
 const scopes={...range,categoryId};
 const money=expenseSubcategoryTerminalSums(rows,ids,terminals,scopes,b());
 assert.deepEqual(money,new Map([[one,3000n],[two,3000n],['no_subcategory',2000n]]));
 assert.equal(expenseSubcategoryTerminalSums(rows,ids,terminals.slice(1),scopes,b()),null);
 assert.equal(expenseSubcategoryTerminalSums(rows,['debit'],terminals.filter(t=>t.operationId==='debit'),scopes,b()),null);
 assert.equal(expenseSubcategoryTerminalSums(rows,ids,[...terminals,terminals[0]!],scopes,b()),null);
 assert.equal(expenseSubcategoryTerminalSums([...rows,rows[0]!],ids,terminals,scopes,b()),null);
 assert.equal(expenseSubcategoryTerminalSums(rows,ids,[...terminals,{operationId:'debit',componentId:'off',allocationId:null}],scopes,b()),null);
 assert.equal(expenseSubcategoryTerminalSums(rows,ids,terminals,{...scopes,from:'2026-10-04'},b()),null);
 const internal:OperationsCatalog['categories']=[{id:one,role:'expense',parentId:categoryId,name:'Лавка',hidden:false},
  {id:two,role:'expense',parentId:categoryId,name:'Зал',hidden:false}];
 const point=(key:string,label:string,n:string)=>({key,label,values:{expenses:n},previous:{},
  filter:{...filter,metric:'expenses' as const,...(key==='no_subcategory'?{noSubcategory:true}:{subcategoryIds:[key]})},previousFilter:null});
 const widget:WidgetResult={id:'synthetic',points:[point(one,'Лавка','3000'),point(two,'Зал','3000'),point('no_subcategory','Без подкатегории','2000')],
  groupCount:3,totals:{expenses:'8000'},previousTotals:{},filter,comparisonFilter:null,granularity:'none',operationCount:2,
  previousOperationCount:0,chart:'bar',chartNotice:null,analysis:'',warning:null};
 assert.ok(observedExpenseSubcategoryGroups(widget,'8000',categoryId,internal,money!));
 // Both previous public shape checks (non-increasing amounts and sum) pass.
 // Only exact child-vs-terminal ownership rejects the different split.
 const redistributed={...widget,points:[point(one,'Лавка','3400'),point(two,'Зал','2600'),widget.points[2]!]};
 assert.ok(verifiedExpenseSubcategoryGroupValues(redistributed.points.map(x=>({label:x.label,amountMinor:x.values.expenses!})),'8000'));
 assert.equal(observedExpenseSubcategoryGroups(redistributed,'8000',categoryId,internal,money!),null);
 assert.equal(observedExpenseSubcategoryGroups(widget,'8000',categoryId,internal.map(c=>c.id===one?{...c,hidden:true}:c),money!),null);
});

test('protected breakdown /2 uses a separately issued root proof; /1 and fixture markers cannot attest it',()=>{
 const {expenseCategoryAdapter:_,...fixtureFree}=basis;
 const bound={...fixtureFree,protectedLedgerView:recognitionProtectedSubcategoryView};
 const text='Разбей расходы по подкатегориям категории «Еда вне дома» за октябрь 2026 года';
 const source=issue(text,bound),grant=bindRecognitionProtectedSubcategory(source,bound,b());
 assert.ok(grant&&expenseCategoryGrantCurrent(grant,bound));
 assert.equal(potentialProtectedLedgerView(text),recognitionProtectedSubcategoryView);
 for(const metric of ['траты','чистые расходы'])assert.equal(potentialProtectedLedgerView(text.replace('расходы',metric)),recognitionProtectedSubcategoryView);
 assert.equal(potentialProtectedLedgerView(text.replace('расходы','доходы')),null);
 assert.equal(potentialProtectedLedgerView(text.replace('расходы','валовые расходы')),null);
 assert.equal(potentialProtectedLedgerView(text.replace(' по подкатегориям категории',' по магазинам категории')),null);
 assert.equal(bindRecognitionExpenseCategoryGrant(source,bound,b()),null);
 assert.equal(bindRecognitionProtectedSubcategory(issue(text),basis,b()),null);
 const crossed={...bound,expenseCategoryAdapter:expenseCategoryAdapterVersion};
 assert.equal(bindRecognitionProtectedSubcategory(issue(text,crossed),crossed,b()),null);
 assert.equal(expenseCategoryGrantCurrent({...grant},bound),false);
 for(const wrong of [text.replace('Еда вне','Еда  вне'),text.replace('Еда вне','Еда вне'),text.replace('Еда','ЕДА'),
  text.replace('октябрь 2026 года','октябрь'),text.replace('октябрь','декабрь'),text+' и по магазинам'])
  assert.equal(bindRecognitionProtectedSubcategory(issue(wrong,bound),bound,b()),null,wrong);
 const expected={protectedLedgerView:recognitionProtectedSubcategoryView,checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1 as const,
  erasureRevision:'0',globalRevision:0,dataRevision:'8',accessRevision:'3',timezone:'Europe/Moscow'};
 assert.equal(validProtectedLedgerViewExpected(expected),true);
 assert.equal(validProtectedLedgerViewExpected({...expected,checkpointHead:'parent',checkpointMac:'a'.repeat(64)}),false);
 const digest='a'.repeat(64),stage=(output:object)=>({outcomes:[{id:'request',status:'view_ready',output}],execution:null,planDigest:null});
 const common={version:'cashneuro-recognition-protected-ledger-view/2',view:recognitionProtectedSubcategoryView,frame:source.frame,parent:null,
  proofDigest:digest,projectionDigest:digest,transactionsDigest:digest,statementFilesDigest:digest};
 assert.equal(inspectProtectedLedgerViewStage(stage(common),source.frame).status,'protected_view');
 for(const invalid of [{...common,version:'cashneuro-recognition-protected-ledger-view/1'},{...common,view:'named_expense_category_share'},
  {...common,groups:[{label:'Лавка',amountMinor:'500'}]},{...common,parent:{head:'other'}}])
  assert.equal(inspectProtectedLedgerViewStage(stage(invalid),source.frame).status,'invalid');
 assert.equal(inspectProtectedLedgerViewStage(stage({...common,version:'cashneuro-recognition-protected-ledger-view/1',
  view:'named_expense_category_share'}),source.frame).status,'protected_view');
 retireRecognitionExtractionSource(source);
 assert.equal(expenseCategoryGrantCurrent(grant,bound),false);
});

test('the same four original complete sources select the stock profile only after a new mode-stamped admission',()=>{
 const {expenseCategoryAdapter:_,...ordinary}=basis;
 for(const scenario of cases){
  const text=scenario.turns[0]!.text,src=issue(text,ordinary),candidate=bindApplicationSubcategory(src,ordinary,b());
  assert.ok(candidate,text);assert.equal(expenseCategoryGrantCurrent(candidate,ordinary),false);
  const stamped={...ordinary,protectedLedgerView:recognitionApplicationSubcategoryView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
  const source=issue(text,stamped),grant=bindApplicationSubcategory(source,stamped,b());assert.ok(grant);
  assert.deepEqual(grant.period,candidate.period);assert.deepEqual(grant.scope,candidate.scope);
  assert.equal(expenseCategoryGrantCurrent(candidate,stamped),false);assert.equal(expenseCategoryGrantCurrent(grant,stamped),true);
  assert.equal(bindRecognitionProtectedSubcategory(source,stamped,b()),null);
  const privateStamp={...ordinary,protectedLedgerView:recognitionProtectedSubcategoryView};
  assert.equal(bindApplicationSubcategory(issue(text,privateStamp),privateStamp,b()),null);
  retireRecognitionExtractionSource(source);assert.equal(expenseCategoryGrantCurrent(grant,stamped),false);
 }
});
