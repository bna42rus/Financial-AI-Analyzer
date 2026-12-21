import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionNamedCategoryShare,currentRecognitionNamedCategoryShare,needsRecognitionNamedShareRestatement} from '../src/analyzer-recognition-named-category-share-source.ts';
import {bindRecognitionTopCategoryShare} from '../src/analyzer-recognition-top-category-source.ts';
import {namedExpenseCategoryShareRate} from '../src/analyzer-recognition-top-category-share.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import type {YandexCatalogNameEvidence} from '../src/yandex-runtime.ts';

import {compileRecognitionPlan,recognitionStepDescriptor,type VerifiedRecognitionNode} from '../src/analyzer-recognition-plan.ts';
import {recognitionLedgerExecutionPorts} from '../src/analyzer-recognition-ledger-execution.ts';

const work=()=>recognitionWorkBudget(1000,()=>0);
const basis:JsonObject={ownerId:'named-category-share-test',generation:'f9719be0-7325-4e8f-a429-9ef6755826ab',
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'1'.repeat(64),
 checkpointHead:null,checkpointMac:null,certificate:recognitionDigest(null),registryVersion:recognitionWire.registry.version!,
 registryHash:recognitionWire.registryHash,asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
const id='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef0',id2='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef1';
const label='Лыжи и ботинки',expense={id,name:label,role:'expense',parentId:null},data={accounts:[],counterparties:[],categories:[expense]};
const question=`Какой процент всех чистых расходов занимает категория «${label}» за январь 2024 года?`;
function issue(text=question,catalog:YandexCatalogNameEvidence['catalog']=data,b:JsonObject=basis){
 const s=issueRecognitionCatalogSource({requestId:'private-share-test',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)},text,
  {catalog,exactNames:{categories:new Set(catalog.categories.map(row=>row.id)),accounts:new Set(catalog.accounts.map(row=>row.id)),counterparties:new Set(catalog.counterparties.map(row=>row.id))}},work());
 assert.equal(s.status,'issued',text);return s.source;
}
test('closed C04 roles bind one exact category, all net expenses and a completed explicit civil interval',()=>{
 for(const q of [question,`Какая доля совокупных расходов приходится на категорию «${label}» с 1 января по 31 января 2024`,
  `Вычислите процент общих расходов в категории «${label}» за январь 2024`]){
  const s=issue(q),p=bindRecognitionNamedCategoryShare(s,basis,work());assert.ok(p,q);
  assert.deepEqual(p.period,{start:'2024-01-01',end:'2024-02-01'});assert.deepEqual(p.category,{id,name:label});
  assert.equal(p.denominator,'all_in_same_scope');assert.equal(p.metric,'expenses');
  assert.match(q.slice(p.spans.role.start,p.spans.role.end),/^категори[яию]$/u);
  assert.equal(bindRecognitionTopCategoryShare(s,basis,work()),null,'not the largest category');
  assert.equal(currentRecognitionNamedCategoryShare(p,s,basis),true);
  assert.equal(currentRecognitionNamedCategoryShare(structuredClone(p),s,basis),false);
  retireRecognitionExtractionSource(s);assert.equal(currentRecognitionNamedCategoryShare(p,s,basis),false);
 }
});
test('no guessed name roles, scopes, date, other category/owner or mixed metric',()=>{
 for(const q of [question.replace('категория ',''),question.replace('всех чистых','валовых'),question.replace('всех чистых','только этих'),
  question.replace('расходов','доходов'),question.replace('категория','счёт'),question.replace(label,id),question.replace(label,label.toLowerCase()),
  question.replace('январь 2024 года','январь'),question.replace('январь 2024 года','январь 2080 года'),question.replace('январь 2024 года','январь 2024 без возвратов'),
  question.replace('январь 2024 года','январь 2024 по Т-Банку'),question+' и сравни с мартом',question.replace('за январь','или «Такси» за январь')])
  assert.equal(bindRecognitionNamedCategoryShare(issue(q),basis,work()),null,q);
 for(const c of [{...data,categories:[{...expense,role:'income'}]},
  {...data,categories:[{...expense,parentId:id2},{...expense,id:id2,name:'Прочее'}]},
  {...data,categories:[expense,{...expense,id:id2,name:label.toLowerCase()}]}, {...data,accounts:[{id:id2,name:label}]}])
  assert.equal(bindRecognitionNamedCategoryShare(issue(question,c),basis,work()),null);
 const other={...basis,globalScope:'restricted'};assert.equal(bindRecognitionNamedCategoryShare(issue(question,data,other),other,work()),null);
});
test('the exact public A03-06 bytes bind only an explicit category role; no legacy acceptance is promoted',()=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
 const originals=JSON.parse(String(raw)).scenarios.filter((c:{links:string[]})=>c.links.includes('A03-06')) as {variant:string;turns:{text:string}[]}[];
 assert.equal(originals.length,4);
 const catalog={...data,categories:['Транспорт','Продукты','Еда вне дома'].map(name=>({id:({'Транспорт':id,'Продукты':id2,'Еда вне дома':'17bb4d10-0d33-4cd7-8fa4-b17c4d334ef2'})[name]!,name,role:'expense',parentId:null}))};
 for(const {variant,turns} of originals){
  const got=bindRecognitionNamedCategoryShare(issue(turns[0]!.text,catalog),basis,work());
  assert.equal(needsRecognitionNamedShareRestatement(turns[0]!.text,'2026-12-19','Europe/Moscow',work()),variant!=='conversational',variant);
  if(variant==='conversational'){
   assert.deepEqual(got?.category,{id:id2,name:'Продукты'});assert.deepEqual(got?.period,{start:'2026-11-01',end:'2026-12-01'});
  }else assert.equal(got,null,variant);
 }
});
test('a complete quote-only share question can ask the author to edit; it never binds an operand',()=>{
 const original='Какую долю всех расходов занимает «Учебная лавка» за январь 2024 года?';
 const check=(q:string)=>needsRecognitionNamedShareRestatement(q,'2026-12-19','Europe/Moscow',work());
 for(const q of [original,original.replace('Учебная лавка','На вокзале'),original.replace('январь 2024 года','июнь 2023'),
   original.replace('«Учебная лавка»','"За январь 1967 года"'),original.replace('«Учебная лавка»','„А“'),
   'Какая доля совокупных расходов относится к «Молочная кухня» с 2 марта по 9 мая 2024?']){
  assert.equal(check(q),true,q);assert.equal(bindRecognitionNamedCategoryShare(issue(q),basis,work()),null,q);
 }
 for(const q of [original.replace('всех расходов','доходов'),original.replace('«Учебная лавка»','категория «Учебная лавка»'),
   original.replace('«Учебная лавка»','«А» и «Б»'),original.replace('«Учебная лавка»','«»'),original.replace('»','"'),
   original.replace('всех расходов','расходов по карте'),original.replace('«','(«'),original.replace('«','« '),
   original.replace('лавка','«лавка»'),original.replace('лавка','ла\u200dвка'),
   original.replace('январь 2024 года','январь'),original.replace('январь 2024 года','январь 2088'),
   original.replace('январь 2024 года','январь 2024 по счёту'),original+' И проверь переводы.',
   'Категория',original.replace('Учебная лавка','а'.repeat(121))])assert.equal(check(q),false,q);
 assert.equal(needsRecognitionNamedShareRestatement(original,'2026-12-19','Europe/Moscow',recognitionWorkBudget(1000,()=>0,1)),false);
});
test('true zero, below precision, near full and true full remain distinct; no invalid division',()=>{
 assert.deepEqual(namedExpenseCategoryShareRate(60000n,610000n),{roundedPercentageBps:'984',shareKind:'rounded_basis_points',share:'9,84%'});
 assert.equal(namedExpenseCategoryShareRate(0n,1n)?.shareKind,'exact_zero');
 assert.equal(namedExpenseCategoryShareRate(1n,1_000_000n)?.shareKind,'below_display_precision');
 assert.equal(namedExpenseCategoryShareRate(999_999n,1_000_000n)?.shareKind,'near_full');
 assert.equal(namedExpenseCategoryShareRate(1n,1n)?.shareKind,'exact_full');
 assert.equal(namedExpenseCategoryShareRate(0n,0n),null);assert.equal(namedExpenseCategoryShareRate(-1n,100n),null);
 assert.equal(namedExpenseCategoryShareRate(101n,100n),null);
});


test('current ledger C09 cannot interpret generic report.share as the verified named ratio',async()=>{
 const s=issue(),bound=bindRecognitionNamedCategoryShare(s,basis,work());assert.ok(bound);
 const node:VerifiedRecognitionNode={id:'named-share-shape-only',action:'compute',subject:'report',operation:'sum',visible:true,proof:'true',
  parameters:{'analysis.metric':'expenses'},requestedOutputs:['report.share'],conditions:{rows:{and:[
   {field:'period',op:'eq',value:bound.period},{field:'category',op:'eq',value:bound.category.id},
  ]}}};
 // A domain-only descriptor probe. Syntactic acceptance by the compiler
 // cannot supply either the registered share adapter or the denominator.
 const {envelope}=await compileRecognitionPlan({...s.frame,basis,nodes:[node],bindings:[]},{
  async current(){return currentRecognitionNamedCategoryShare(bound,s,basis);},async verifyNode(){return true;},
  async verifyBinding(){return false;},
 },work());assert.ok(envelope);
 const step=envelope.plan.steps[0]!,descriptor=recognitionStepDescriptor(envelope,step);
 const ports=recognitionLedgerExecutionPorts({basis,async readRecognitionExtraction(){return {status:'issued',source:s};},
  async within(){return assert.fail('an unsupported named share must not read the ledger');}});
 const refused=await ports.invoke(step,descriptor,[],envelope,work());
 assert.equal(refused.status,'unavailable');
 assert.deepEqual(refused.outputs['report.share'],{quality:'unavailable',reason:'ledger_scope_not_supported'});
});
