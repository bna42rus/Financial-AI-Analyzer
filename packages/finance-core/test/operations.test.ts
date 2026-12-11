import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {facet} from '../src/model.ts';
import {queryOperations,createOperationSelector,parseOperationsQuery,parseOperationsView,parseOperationsFilter,periodFilter,defaultColumns} from '../src/operations.ts';
import type {OperationRow,OperationsFilter} from '../src/operations.ts';
const account=randomUUID(),cat=randomUUID(),sub=randomUUID(),party=randomUUID(),rule=randomUUID(),batch=randomUUID(),file=randomUUID();
const catalog={accounts:[{id:account,bankId:'tbank',name:'Тестовый счёт',type:'bank_account' as const,analyticsEnabled:true,defaultVisible:true,loanMode:null}],categories:[{id:cat,name:'Продукты',parentId:null,role:'expense' as const,hidden:false},{id:sub,name:'Магазины',parentId:cat,role:'expense' as const,hidden:false}],counterparties:[{id:party,name:'Тестовый получатель'}]};
function row():OperationRow{return {id:randomUUID(),date:{precision:'instant',instant:'2026-09-01T22:00:00Z',sourceOffsetMinutes:180},postedDate:{precision:'day',date:'2026-09-03'},accountId:account,amountMinor:'-12345',analyticsRole:'expense',decompositionActive:false,reviewReasons:['possible_duplicate'],unresolvedMinor:'0',neutralMinor:'0',excludedMinor:'0',parts:[{id:'part',componentId:null,allocationId:null,amountMinor:'-12345',role:'expense',categoryId:cat,subcategoryId:sub,basis:[],included:true}],classification:{kind:facet('purchase','bank'),role:facet('expense','user',true),category:{...facet(cat,'personal_rule',false,82),ruleId:rule},subcategory:facet(sub),counterparty:facet(party),merchant:facet('Тестовый магазин')},comment:'Тестовый комментарий',description:'Очищенная покупка',bankCategory:'Банковская категория',linked:true,imports:[{batchId:batch,fileId:file}]};}
function query(rows:OperationRow[],filter:OperationsFilter={},options={}){return queryOperations(rows,catalog,parseOperationsQuery({filter,...options}));}
test('logical alternatives intersect on the same terminal part and overlapping branches do not duplicate it',()=>{
 const purchase=row();
 purchase.amountMinor='-30000';purchase.analyticsRole='mixed';purchase.decompositionActive=true;
 const food={...purchase.parts[0]!,amountMinor:'-12000'};
 purchase.parts=[food,{...food,id:'other',amountMinor:'-18000',categoryId:null,subcategoryId:null}];
 const ref={negated:false,filter:{categoryIds:[cat]}};
 const rowSelection=[[ref],[{negated:false,filter:{bankId:'tbank'}},{negated:true,filter:{uncategorized:true}}]];
 const result=query([purchase],{rowSelection,metric:'expenses'});
 assert.deepEqual(result.operations[0]?.parts,[food]);
 assert.equal(result.summary.metricMinor,'12000');
 assert.equal(result.total,1);
 assert.equal(purchase.parts.length,2);
 assert.equal(query([purchase],{rowSelection,uncategorized:true}).total,0);
 assert.throws(()=>parseOperationsFilter({rowSelection:[[{negated:true,filter:{operationIds:[purchase.id]}}]]}),/invalid|INVALID|UNKNOWN/u);
});
test('absolute operation thresholds are explicit; legacy signed filters, refund signs and mixed-part totals retain their meaning',()=>{
 const debit=row(),refund=structuredClone(debit),mixed=structuredClone(debit);refund.id=randomUUID();refund.amountMinor='12345';refund.parts[0]!.amountMinor='12345';refund.classification.kind=facet('refund');
 mixed.id=randomUUID();mixed.amountMinor='-20000';mixed.analyticsRole='mixed';mixed.decompositionActive=true;mixed.parts[0]!.amountMinor='-5000';mixed.parts.push({...mixed.parts[0]!,id:'neutral',amountMinor:'-15000',role:'neutral',categoryId:null,subcategoryId:null});
 assert.deepEqual(query([debit,refund,mixed],{amountFrom:'12000'}).operations.map(o=>o.id),[refund.id]);
 const absolute=query([debit,refund,mixed],{amountBasis:'absolute_operation',amountFrom:'12000',amountThrough:'20000'});
 assert.equal(absolute.total,3);assert.equal(absolute.summary.netExpensesMinor,'5000');
 assert.equal(query([mixed],{amountBasis:'absolute_operation',amountFrom:'15000'}).summary.netExpensesMinor,'5000');
 assert.equal(query([mixed],{amountBasis:'absolute_operation',amountThrough:'10000'}).total,0);
 for(const value of [{amountBasis:'metric_part'},{amountBasis:'absolute_operation',amountFrom:'-1'},{amountBasis:'absolute_operation',amountFrom:'10',amountThrough:'5'}])assert.throws(()=>parseOperationsFilter(value));
});
test('each additional filter includes matching evidence and excludes a different value',()=>{const o=row();const pairs:[OperationsFilter,OperationsFilter][]=[
 [{from:'2026-09-02',through:'2026-09-02'},{through:'2026-09-01'}],[{bankId:'tbank'},{bankId:'sber'}],[{accountIds:[account]},{accountIds:[]}],[{categoryIds:[cat]},{categoryIds:[]}],[{subcategoryIds:[sub]},{subcategoryIds:[]}],[{kind:'purchase'},{kind:'refund'}],[{role:'expense'},{role:'income'}],[{amountFrom:'-12345',amountThrough:'-12345'},{amountFrom:'-12344'}],[{search:'ОЧИЩЕННАЯ'},{search:'Неизвестное'}],[{merchant:'магазин'},{merchant:'другое'}],[{counterpartyIds:[party]},{counterpartyIds:[]}],[{reason:'possible_duplicate'},{reason:'dependency_conflict'}],[{status:'required'},{status:'verified'}],[{facet:'category',confidenceFrom:82,confidenceThrough:82},{confidenceFrom:83}],[{source:'personal_rule'},{source:'bank'}],[{inclusion:'included'},{inclusion:'excluded'}],[{refund:false},{refund:true}],[{transfer:false},{transfer:true}],[{linked:true},{linked:false}],[{comment:'комментарий'},{comment:'другое'}],[{ruleId:rule},{ruleId:randomUUID()}],[{postedFrom:'2026-09-03',postedThrough:'2026-09-03'},{postedThrough:'2026-09-02'}],[{batchId:batch,fileId:file},{batchId:randomUUID()}],[{possibleDuplicate:true},{possibleDuplicate:false}],[{attention:true},{attention:false}],[{operationIds:[o.id]},{operationIds:[]}]];
 for(const [yes,no]of pairs){assert.equal(query([o],yes).total,1,JSON.stringify(yes));assert.equal(query([o],no).total,0,JSON.stringify(no));}
});
test('mixed terminal portions use one joint category/role/subcategory/inclusion condition, never the parent twice',()=>{const o=row();o.analyticsRole='mixed';o.amountMinor='-20000';o.decompositionActive=true;o.parts=[{...o.parts[0]!,amountMinor:'-12000'},{...o.parts[0]!,id:'other',amountMinor:'-8000',role:'neutral',categoryId:null,subcategoryId:null,included:false}];assert.equal(query([o],{categoryIds:[cat]}).summary.netExpensesMinor,'12000');assert.equal(query([o],{categoryIds:[cat],role:'neutral'}).total,0);const excluded=query([o],{inclusion:'excluded'});assert.equal(excluded.total,1);assert.equal(excluded.summary.netExpensesMinor,'0');assert.equal(excluded.summary.excludedMinor,'8000');assert.equal(query([o],{role:'mixed'}).summary.netExpensesMinor,'12000');});
test('whole-result exact totals, BigInt sort and deterministic UUID ties on 15,001 rows',()=>{const first=row(),rows=Array.from({length:15001},(_,i)=>({...structuredClone(first),id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,amountMinor:i%2?'-9007199254740993':'-9007199254740992',parts:[{...first.parts[0]!,amountMinor:'-12345'}]}));const r=query(rows,{}, {sort:'amount',direction:'asc'});assert.equal(r.total,15001);assert.equal(r.summary.netExpensesMinor,(15001n*12345n).toString());assert.equal(r.operations[0]!.amountMinor,'-9007199254740993');assert.equal(r.operations[0]!.id,rows[1]!.id);assert.deepEqual(query(rows.toReversed(),{},{sort:'amount',direction:'asc'}).operations.map(o=>o.id),r.operations.map(o=>o.id));});
test('all sort and grouping modes are deterministic and source facts remain unchanged',()=>{const a=row(),b={...structuredClone(a),id:randomUUID(),comment:'Другой',amountMinor:'-20000',date:{precision:'day' as const,date:'2026-09-03'}};const before=structuredClone([a,b]);for(const sort of ['date','amount','merchant','category','confidence','status'])for(const group of ['none','date','category','subcategory','merchant','counterparty','account','kind']){const q={sort,group,direction:'asc'};assert.deepEqual(query([a,b],{},q).operations,query([b,a],{},q).operations);}assert.deepEqual([a,b],before);});
test('dynamic periods use profile timezone without shifting bank dates, including leap month and year rollover',()=>{const view=parseOperationsView({columns:defaultColumns,period:'current_month'});assert.deepEqual(periodFilter(view,new Date('2026-10-01T00:30:00Z'),'Pacific/Honolulu'),{from:'2026-09-01',through:'2026-09-30'});assert.deepEqual(periodFilter({...view,period:'previous_month'},new Date('2024-03-31T12:00:00Z')),{from:'2024-02-01',through:'2024-02-29'});assert.deepEqual(periodFilter({...view,period:'last_30_days'},new Date('2026-01-05T12:00:00Z')),{from:'2025-12-07',through:'2026-01-05'});});
test('closed filters reject malformed amounts, dates, boolean coercion, range order, injected properties and identifiers',()=>{for(const f of [{amountFrom:'1.1'},{from:'2026-02-30'},{confidenceFrom:100.1},{linked:'true'},{amountFrom:'2',amountThrough:'1'},{confidenceFrom:90,confidenceThrough:80},{postedFrom:'2026-09-02',postedThrough:'2026-09-01'},{sql:'SELECT'},{search:'person@example.test'},{accountIds:[account,account]},{fileId:'anything'}])assert.throws(()=>parseOperationsQuery({filter:f}));assert.throws(()=>parseOperationsView({columns:['date']}));assert.throws(()=>parseOperationsView({columns:defaultColumns,period:'fixed'}));assert.throws(()=>parseOperationsView({columns:defaultColumns,widths:{date:999}}));});

test('operator search and multiple filters agree on the exact matching operations and financial total',()=>{
 const a=row(),b=row(),c=row();
 a.description='Такси из аэропорта';b.description='Такси по городу';c.description='Поезд';
 b.classification.kind=facet('transfer_out');c.classification.kind=facet('refund');
 a.classification.category=facet(cat,'personal_rule',false,82);a.classification.category.ruleId=rule;
 b.classification.category=facet(cat,'bank');c.classification.category=facet(cat,'bank');b.classification.role=facet('expense','bank',false,55);
 assert.deepEqual(query([a,b,c],{description:'такси & аэропорт | поезд',kinds:['purchase','refund']}).operations.map(x=>x.id).sort(),[a.id,c.id].sort());
 const narrowed=query([a,b,c],{search:'такси | поезд',kinds:['purchase','transfer_out'],roles:['expense','income'],facets:['category','role'],sources:['personal_rule','ai'],ruleIds:[rule],confidenceFrom:80});
 assert.deepEqual(narrowed.operations.map(o=>o.id),[a.id]);assert.equal(narrowed.summary.netExpensesMinor,'12345');
 for(const search of ['такси &','| поезд','такси || поезд'])assert.throws(()=>parseOperationsFilter({search}),/INVALID_SEARCH_EXPRESSION/);
 assert.doesNotThrow(()=>parseOperationsFilter({merchant:'Shop |',merchantExact:true}));
});

test('one type filter combines refunds, transfers and confirmed reimbursement portions',()=>{
 const purchase=row(),refund=row(),transfer=row(),reimbursement=row(),link=randomUUID();
 refund.classification.kind=facet('refund');transfer.classification.kind=facet('transfer_in');
 reimbursement.classification.kind=facet('other');reimbursement.amountMinor='1500';reimbursement.allocationKinds={[link]:'expense_reimbursement'};
 reimbursement.parts=[{...reimbursement.parts[0]!,amountMinor:'1000',basis:[link]},{...reimbursement.parts[0]!,id:'income',amountMinor:'500',role:'income'}];
 const all=[purchase,refund,transfer,reimbursement];
 assert.deepEqual(new Set(query(all,{kinds:['refund','transfer_in','expense_reimbursement']}).operations.map(o=>o.id)),new Set([refund.id,transfer.id,reimbursement.id]));
 const selected=query(all,{kinds:['expense_reimbursement']});assert.equal(selected.total,1);assert.equal(selected.summary.netExpensesMinor,'-1000');assert.equal(selected.summary.incomeMinor,'0');
 assert.equal(query(all,{kinds:['expense_reimbursement'],roles:['income']}).total,0);
});


test('snapshot selection matches the exact public query across dates, metrics, linked portions and exclusions',()=>{
 const a=row(),b=structuredClone(a),c=structuredClone(a),d=structuredClone(a);
 b.id=randomUUID();b.date={precision:'day',date:'2026-09-02',time:'00:30:00'};
 c.id=randomUUID();c.date={precision:'instant',instant:'2026-09-01T22:00:00Z',sourceOffsetMinutes:60};
 d.id=randomUUID();d.date={precision:'day',date:'2026-09-02'};
 b.parts[0]!.included=false;c.classification.kind=facet('refund');c.amountMinor='12345';c.parts[0]!.amountMinor='12345';
 const rows=[a,b,c,d],before=structuredClone(rows),select=createOperationSelector(rows,catalog);
 const filters:OperationsFilter[]=[{}, {from:'2026-09-02',through:'2026-09-02'}, {metric:'expenses'}, {metric:'refunds'},
  {categoryIds:[cat]}, {categoryIds:[]}, {includeExcluded:true}, {inclusion:'excluded'}, {search:'Тестовый'}, {operationIds:[b.id]}, {operationIds:[]},
  {amountBasis:'absolute_operation',amountFrom:'12000'}, {postedFrom:'2026-09-03'}, {weekdays:[3],timeFrom:'00:00',timeThrough:'01:00'}];
 for(const filter of filters)assert.deepEqual(select(filter),query(rows,filter,{sort:'date',direction:'asc',group:'none'}).operations,JSON.stringify(filter));
 const asc=query(rows,{}, {sort:'date',direction:'asc'}).operations.map(o=>o.id);
 assert.deepEqual(asc,[c.id,d.id,b.id,a.id]);
 const desc=query(rows,{}, {sort:'date',direction:'desc'}).operations.map(o=>o.id);
 assert.deepEqual(desc,[a.id,b.id,d.id,c.id]);
 const first=select({from:'2026-09-02',through:'2026-09-02'});
 assert.equal(select({through:'2026-09-02',from:'2026-09-02'}),first);
 assert.notEqual(select({through:'2026-09-01',from:'2026-09-01'}),first);
 assert.deepEqual(rows,before);
});

test('one snapshot amortizes repeated selections without recomputing page aggregates on 10000 rows',t=>{
 const base=row(),rows=Array.from({length:10000},(_,i)=>({...base,id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
  date:{precision:'instant' as const,instant:new Date(Date.UTC(2026,8,1,0,i)).toISOString(),sourceOffsetMinutes:180}}));
 const filters:OperationsFilter[]=[{}, {metric:'expenses'}, {categoryIds:[cat]}, {from:'2026-09-03',through:'2026-09-05'}];
 const old=()=>{let n=0;for(let i=0;i<3;i++)for(const filter of filters)n+=query(rows,filter,{sort:'date',direction:'asc',group:'none'}).total;return n;};
 const next=()=>{const select=createOperationSelector(rows,catalog);let n=0;for(let i=0;i<3;i++)for(const filter of filters)n+=select(filter).length;return n;};
 assert.equal(next(),old());
 const measure=(run:()=>number)=>{const start=performance.now(),count=run();return {count,ms:Math.round((performance.now()-start)*10)/10};};
 const baseline=measure(old),optimized=measure(next);assert.equal(baseline.count,optimized.count);
 t.diagnostic('R11_SELECTION_BENCH '+JSON.stringify({rows:rows.length,reads:12,distinctFilters:4,baselineMs:baseline.ms,optimizedMs:optimized.ms,count:optimized.count}));
 const select=createOperationSelector(rows,catalog),first=select({});
 for(let i=0;i<8;i++)select({operationIds:[rows[i]!.id]});
 assert.notEqual(select({}),first);
});

test('metric selection contains only financially contributing parts while explicit excluded and count queries remain accessible',()=>{
 const included=row(),excluded=row(),mixed=row();
 excluded.parts[0]!.included=false;excluded.excludedMinor='12345';
 mixed.amountMinor='-20000';mixed.decompositionActive=true;mixed.parts=[
  {...mixed.parts[0]!,amountMinor:'-12000'},
  {...mixed.parts[0]!,id:'excluded-part',amountMinor:'-8000',included:false}
 ];
 const rows=[included,excluded,mixed],ids=(f:OperationsFilter)=>query(rows,f).operations.map(o=>o.id).sort();
 assert.deepEqual(ids({}),rows.map(o=>o.id).sort());
 assert.deepEqual(ids({metric:'expenses'}),[included.id,mixed.id].sort());
 assert.equal(query(rows,{metric:'expenses'}).summary.metricMinor,'24345');
 assert.deepEqual(ids({metric:'expenses',inclusion:'excluded',includeExcluded:true}),[excluded.id,mixed.id].sort());
 assert.equal(query(rows,{metric:'expenses',inclusion:'excluded',includeExcluded:true}).summary.metricMinor,'20345');
 assert.deepEqual(ids({metric:'expenses',includeExcluded:true}),rows.map(o=>o.id).sort());
 assert.deepEqual(ids({metric:'operation_count'}),rows.map(o=>o.id).sort());
 assert.deepEqual(ids({metric:'attention'}),rows.map(o=>o.id).sort());
 assert.deepEqual(createOperationSelector(rows,catalog)({metric:'expenses'}).map(o=>o.id).sort(),[included.id,mixed.id].sort());
});
