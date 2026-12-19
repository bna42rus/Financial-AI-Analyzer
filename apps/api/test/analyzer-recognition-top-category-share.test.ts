import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {facet,initialSemantics} from '../../../packages/finance-core/src/model.ts';
import type {Graph,Operation} from '../../../packages/finance-core/src/model.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {reconcile} from '../../../packages/finance-core/src/graph.ts';
import {calculateWidget} from '../../../packages/finance-core/src/overview.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionTopCategoryShare,currentRecognitionTopCategoryScope} from '../src/analyzer-recognition-top-category-source.ts';
import {inspectTopCategorySharePartition,topCategoryShareDisplayRate} from '../src/analyzer-recognition-top-category-share.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const u=(id:number)=>'721d46b8-e6b4-4cca-9fa3-e95ab88'+String(id).padStart(5,'0');
const now=new Date('2026-12-19T23:00:00.000Z'),zone='Europe/Moscow';
const basis={ownerId:'synthetic-top-category',generation:u(4),dataRevision:'7',accessRevision:'3',timezone:zone,asOf:now.toISOString(),
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',
 globalSnapshotDigest:'1'.repeat(64),checkpointHead:null,checkpointMac:null} satisfies JsonObject;
const budget=()=>recognitionWorkBudget(1000,()=>0);
const q='Какая доля всех расходов приходится на три крупнейшие категории за октябрь 2026?';
const issue=(text=q,current:JsonObject=basis)=>{
 const d=recognitionDigest(current),s=issueRecognitionExtractionSource({requestId:u(1),sourceDigest:recognitionDigest(text),basisDigest:d},
 text,{basisDigest:d,complete:true,entities:[]},budget());assert.equal(s.status,'issued');return s.source;
};
const proof=(text=q)=>{const s=issue(text),p=bindRecognitionTopCategoryShare(s,basis,budget());assert.ok(p,text);return p;};

test('closed C04 roles prove counts from R22 and bind the same all-scope metric to one explicit past period',()=>{
 for(const [text,top,metric] of [[q,3,'expenses'],['Какая доля всех валовых расходов приходится на 3 самые крупные категории за прошлый месяц',3,'gross_expenses'],
  ['Рассчитайте долю сорока пяти крупнейших категорий в общих чистых расходах с 1 по 3 декабря 2026',45,'expenses'],
  ['Какой процент расходов забирают две самые крупные категории за декабрь 2025',2,'expenses'],
  ['Покажи долю одной крупнейшей категории во всех расходах за февраль 2024',1,'expenses']] as const){
  const p=proof(text);assert.equal(p.topN,top,text);assert.equal(p.metric,metric);assert.equal(p.denominator,'all_in_same_scope');
  assert.ok(text.slice(p.spans.base.start,p.spans.base.end).includes('расход'));
 }
 const s=issue(),p=bindRecognitionTopCategoryShare(s,basis,budget());assert.ok(p);
 assert.equal(currentRecognitionTopCategoryScope(structuredClone(p),s,basis),false);
 assert.equal(currentRecognitionTopCategoryScope(p,s,{...basis,dataRevision:'8'}),false);
 retireRecognitionExtractionSource(s);assert.equal(currentRecognitionTopCategoryScope(p,s,basis),false);
});

test('no guessed period, denominator, count, inherited scope, ratio direction or unused modifier',()=>{
 for(const text of [q.replace('три','0'),q.replace('три','51'),q.replace('три','3,0'),q.replace('три','−3'),q.replace('три','три с половиной'),
  q.replace('три','3 или 4'),q.replace('три','три тысячи'),q.replace('всех расходов','только расходов этих категорий'),q.replace('на три','не на три'),
  q.replace('октябрь 2026','октябрь'),q.replace(' за октябрь 2026',''),q.replace('2026','2089'),q+' Прибавь транспорт',
  q.replace('расходов','доходов'),q.replace('всех расходов','валовых и чистых расходов'),q.replace('категории','категории при условии расходов выше 300 ₽'),
  q.replace('категории','категории «Еда»'),q.replace('категории','категории Сбера'),q.replace('приходится на','делить на сумму'),
 ])assert.equal(bindRecognitionTopCategoryShare(issue(text),basis,budget()),null,text);
 for(const b of [{...basis,globalScope:'restricted'},{...basis,checkpointHead:u(3),checkpointMac:'f'.repeat(64)}])
  assert.equal(bindRecognitionTopCategoryShare(issue(q,b),b,budget()),null);
});

const categories=[{id:u(12),name:'Транспорт',parentId:null,role:'expense',hidden:false},
 {id:u(11),name:'Книги',parentId:null,role:'expense',hidden:false},{id:u(13),name:'Еда',parentId:null,role:'expense',hidden:false}] satisfies Graph['categories'];
const account={id:u(20),bankId:'tbank',name:'Учебный счёт',type:'bank_account',analyticsEnabled:true,defaultVisible:true,loanMode:null} satisfies Graph['accounts'][number];
function row(id:number,minor:string,categoryId:string|null,opts:{refund?:true;excluded?:true;day?:string}={}):Operation{
 const semantics=initialSemantics(opts.refund?'refund':'purchase','Учебный продавец');semantics.category=facet(categoryId,'user',true);
 return {id:u(id),source:{accountId:account.id,operationDate:{precision:'day',date:opts.day??'2026-10-10'},postedDate:null,
  amountMinor:minor,currency:'RUB',merchantText:'Учебный продавец',description:'Синтетический',bankCategory:'',bankRefHmac:null,versions:{}},
  corrections:{},semantics,comment:'',analyticsOverride:opts.excluded?'exclude':'default',decomposition:false,reviewReasons:[]};
}
function snapshot(operations:Operation[],links:Graph['links']=[]){
 const g:Graph={accounts:[account],categories:structuredClone(categories),operations,components:[],links,loanMode:'cashflow'};
 const rows:OperationRow[]=reconcile(g).operations.map(op=>({...op,classification:operations.find(o=>o.id===op.id)!.semantics,comment:''}));
 return {rows,catalog:{accounts:g.accounts,categories:g.categories,counterparties:[]}};
}

test('same terminal metric includes null buckets and every non-top group, with stable Russian label ties',()=>{
 const ops=[row(22,'-60000',u(12)),row(21,'-60000',u(11)),row(23,'-5000',u(13)),row(24,'-25000',null),row(25,'-750000',u(13),{excluded:true})];
 const n=proof(q.replace('три','1').replace('крупнейшие категории','крупнейшую категорию'));
 for(const sequence of [ops,[...ops].reverse()]){
  const {rows,catalog}=snapshot(sequence),r=inspectTopCategorySharePartition(n,rows,catalog,now,zone,budget());
  assert.ok(r?.assessment.kind==='domain_ratio');
  assert.equal(r.grouped.points.length,1);assert.equal(r.grouped.tablePoints?.length,4);
  assert.deepEqual(r.assessment.math,{totalMinor:'150000',topMinor:'60000',percentageBps:'4000',uncategorizedMinor:'25000',top:[{key:u(11),label:'Книги',amountMinor:'60000'}]});
  assert.deepEqual(r.operationIds,[u(21),u(22),u(23),u(24)]);
 }
});

test('reject missing partition even when totals agree, tolerate cosmetic preview, explicitly refuse zero or negative-only ratios',()=>{
 const nowScope=proof(),{rows,catalog}=snapshot([row(21,'-60000',u(11)),row(22,'-40000',null),row(23,'-50000',u(13),{excluded:true})]);
 for(const edit of [
  (r:ReturnType<typeof calculateWidget>)=>({...r,tablePoints:r.tablePoints!.filter(x=>x.key!==u(13)),groupCount:r.groupCount-1}),
  (r:ReturnType<typeof calculateWidget>)=>({...r,tablePoints:r.tablePoints!.map(x=>x.key==='uncategorized'?{...x,label:'Еда'}:x)}),
  (r:ReturnType<typeof calculateWidget>)=>({...r,tablePoints:r.tablePoints!.map(x=>x.key==='uncategorized'?{...x,key:u(13)}:x)}),
  (r:ReturnType<typeof calculateWidget>)=>({...r,filter:{...r.filter,categoryIds:[u(11)]}}),
  (r:ReturnType<typeof calculateWidget>)=>({...r,totals:{expenses:'60000'}}),
 ])assert.equal(inspectTopCategorySharePartition(nowScope,rows,catalog,now,zone,budget(),(...a)=>edit(calculateWidget(...a))),null);
 assert.ok(inspectTopCategorySharePartition(nowScope,rows,catalog,now,zone,budget(),(...a)=>({...calculateWidget(...a),points:[]}))?.assessment.kind==='domain_ratio');
 const empty=snapshot([]),zero=inspectTopCategorySharePartition(nowScope,empty.rows,empty.catalog,now,zone,budget());
 assert.deepEqual(zero?.assessment,{kind:'undefined_ratio',reason:'nonpositive_denominator'});
 const mixed=snapshot([row(21,'-60000',u(11)),row(22,'-40000',u(13),{day:'2026-09-10'}),row(23,'20000',null,{refund:true})],
  [{id:u(31),sourceId:u(23),targetId:u(22),kind:'refund',amountMinor:'20000',sourceComponentId:null,targetComponentId:null,status:'confirmed',confidence:100,createdBy:'user'}]);
 assert.deepEqual(inspectTopCategorySharePartition(nowScope,mixed.rows,mixed.catalog,now,zone,budget())?.assessment,{kind:'undefined_ratio',reason:'negative_net_group'});
 const gross=inspectTopCategorySharePartition(proof(q.replace('всех расходов','всех валовых расходов')),mixed.rows,mixed.catalog,now,zone,budget());
 assert.ok(gross?.assessment.kind==='domain_ratio');assert.equal(gross.assessment.math.totalMinor,'60000');
 const unclassified=snapshot([row(24,'-10000',null)]);
 assert.deepEqual(inspectTopCategorySharePartition(nowScope,unclassified.rows,unclassified.catalog,now,zone,budget())?.assessment,
  {kind:'undefined_ratio',reason:'no_named_positive_group'});
});

test('one split operation enters the common denominator once, exact amounts above Number precision survive',()=>{
 const purchase=row(41,'-90071992547409951',u(11));purchase.decomposition=true;
 const g:Graph={accounts:[account],categories:structuredClone(categories),operations:[purchase],links:[],loanMode:'cashflow',components:[
  {id:u(42),transactionId:purchase.id,type:'other',amountMinor:'-60000000000000001',role:facet('expense','user',true),category:facet(u(11),'user',true),subcategory:facet(null,'user',true)},
  {id:u(43),transactionId:purchase.id,type:'other',amountMinor:'-10000000000000001',role:facet('expense','user',true),category:facet(null,'user',true),subcategory:facet(null,'user',true)},
  {id:u(44),transactionId:purchase.id,type:'other',amountMinor:'-20071992547409949',role:facet('neutral','user',true),category:facet(null,'user',true),subcategory:facet(null,'user',true)},
 ]};
 const rows=reconcile(g).operations.map(op=>({...op,classification:purchase.semantics,comment:''}));
 const r=inspectTopCategorySharePartition(proof(),rows,{accounts:g.accounts,categories:g.categories,counterparties:[]},now,zone,budget());
 assert.ok(r?.assessment.kind==='domain_ratio');assert.deepEqual(r.operationIds,[purchase.id]);assert.equal(r.terminals.length,2);
 assert.equal(r.assessment.math.totalMinor,'70000000000000002');assert.equal(r.assessment.math.topMinor,'60000000000000001');
 assert.equal(r.assessment.math.uncategorizedMinor,'10000000000000001');assert.equal(r.assessment.math.percentageBps,'8571');
});

test('same displayed name does not erase identity or money from the ranking base',()=>{
 const {rows,catalog}=snapshot([row(21,'-60000',u(11)),row(22,'-40000',null)]);
 catalog.categories.find(c=>c.id===u(11))!.name='Без категории';
 const r=inspectTopCategorySharePartition(proof(),rows,catalog,now,zone,budget());
 assert.ok(r?.assessment.kind==='domain_ratio');
 assert.equal(r.assessment.math.totalMinor,'100000');
 assert.equal(r.assessment.math.topMinor,'60000');
 assert.equal(r.assessment.math.uncategorizedMinor,'40000');
 assert.equal(r.assessment.math.percentageBps,'6000');
 assert.equal(r.assessment.math.top[0]!.key,u(11));
});
test('basis-point rounding cannot turn a nonzero share into an exact zero or an incomplete share into exact full',()=>{
 assert.deepEqual(topCategoryShareDisplayRate(1n,1_000_000n),{roundedPercentageBps:'0',shareKind:'below_display_precision',share:'меньше 0,01%'});
 assert.deepEqual(topCategoryShareDisplayRate(999_999n,1_000_000n),{roundedPercentageBps:'10000',shareKind:'near_full',share:'больше 99,99%, но меньше 100%'});
 assert.deepEqual(topCategoryShareDisplayRate(1_000_000n,1_000_000n),{roundedPercentageBps:'10000',shareKind:'exact_full',share:'100,00%'});
 assert.equal(topCategoryShareDisplayRate(0n,100n),null);
 assert.equal(topCategoryShareDisplayRate(101n,100n),null);
});
