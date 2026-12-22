import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveRecognitionExactExpenseEntityComparisonSource as prove,readRecognitionExactExpenseEntityComparisonSource as read,
 recognitionExactExpenseEntityComparisonSourceVersion as version}
 from '../src/analyzer-recognition-exact-expense-entity-comparison-source.ts';
import {proveRecognitionExactCategoryComparisonSource} from '../src/analyzer-recognition-exact-category-comparison-source.ts';
import {proveRecognitionExactCategoryComparisonHistorySource} from '../src/analyzer-recognition-exact-category-comparison-history-source.ts';
import type {YandexCatalogNameEvidence} from '../src/yandex-runtime.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis:JsonObject={ownerId:'opaque-owner',chatId:'opaque-chat',chatEpoch:'one-epoch',generation:'one-generation',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-22T11:00:00.000Z',certificate:recognitionDigest(null)};
const requestId='cc24b98d-d5a4-4a14-9c88-98e80a6bacf6';
const id=(n:number)=>'ba5b54e4-6164-43db-b7fa-'+String(n).padStart(12,'0');
const accounts=[{id:id(1),name:'Личный резерв №2'},{id:id(2),name:'Семейный кошелёк'}];
const categories=[{id:id(3),name:'Ремонт',role:'expense',parentId:null},{id:id(4),name:'Связь и интернет',role:'expense',parentId:null}];
const defaultCatalog={accounts,categories,counterparties:[]};
const buildNames=(catalog:YandexCatalogNameEvidence['catalog'],missing?:string):YandexCatalogNameEvidence=>({
 catalog,exactNames:{accounts:new Set(catalog.accounts.map(x=>x.id).filter(x=>x!==missing)),
  categories:new Set(catalog.categories.map(x=>x.id).filter(x=>x!==missing)),
  counterparties:new Set(catalog.counterparties.map(x=>x.id).filter(x=>x!==missing))},
});
const frame=(text:string,b:JsonObject)=>({requestId,basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)});
const issue=(text:string,b:JsonObject=basis,catalog:YandexCatalogNameEvidence['catalog']=defaultCatalog,missing?:string)=>{
 const out=issueRecognitionCatalogSource(frame(text,b),text,buildNames(catalog,missing),budget());
 assert.equal(out.status,'issued');return out.source;
};
const simple='Сравни расходы по счетам «Личный резерв №2» и «Семейный кошелёк» за октябрь 2026';
const group='Сравни расходы по категориям «Ремонт» и «Связь и интернет» за октябрь 2026';
const slice=(t:string,{start,end}:{start:number;end:number})=>t.slice(start,end);

test('one net metric and one explicitly dated closed interval select separately named, same-role operands in original order',()=>{
 for(const specimen of [
  {text:simple.replace('за октябрь 2026','с 2026-10-02 по 2026-10-31'),role:'account',names:accounts,display:'pair',from:'2026-10-02',to:'2026-11-01'},
  {text:group.replace('за октябрь 2026','с 29 февраля по 2 марта 2024'),role:'category',names:categories,display:'pair',from:'2024-02-29',to:'2024-03-03'},
  {text:simple.replace('за октябрь 2026','с 2026-10-01 по 2026-11-30'),role:'account',names:accounts,display:'pair',from:'2026-10-01',to:'2026-12-01'},
  {text:simple+'. Покажи разницу в рублях',role:'account',names:accounts,display:'pair_and_ruble_difference',from:'2026-10-01',to:'2026-11-01'},
  {text:'Сопоставить траты по счёту "Семейный кошелёк" и по счёту "Личный резерв №2" за ноябрь 2026 года.',
   role:'account',names:[accounts[1]!,accounts[0]!],display:'pair',from:'2026-11-01',to:'2026-12-01'},
  {text:group,role:'category',names:categories,display:'pair',from:'2026-10-01',to:'2026-11-01'},
  {text:'Сравнить расходы по категории «Связь и интернет» и по категории «Ремонт» с 2024-02-01 по 2024-02-29; покажи разницу в рублях.',
   role:'category',names:[categories[1]!,categories[0]!],display:'pair_and_ruble_difference',from:'2024-02-01',to:'2024-03-01'},
 ] as const){
  const {text,role,names,display,from,to}=specimen,source=issue(text),proof=prove(source,basis,budget());assert.ok(proof,text);
  assert.equal(proof.version,version);assert.equal(proof.frame,source.frame);
  assert.deepEqual(proof.selector,{metric:'expenses',role,period:{start:from,end:to},
   operands:names.map(({id,name})=>({id,name})),result:display});
  assert.equal(slice(text,proof.spans.join),'и');
  assert.equal(Boolean(proof.spans.difference),display==='pair_and_ruble_difference');
  assert.ok(proof.spans.quotes.every((span,i)=>slice(text,span).slice(1,-1)===names[i]!.name));
  assert.deepEqual(Object.keys(proof).sort(),['frame','partitionDigest','selector','spans','version']);
  assert.doesNotMatch(JSON.stringify(proof),/opaque-owner|opaque-chat|one-generation|statement|amount|signed_|first_minus_second|second_minus_first/u);
  assert.equal(read(proof,source,basis,budget()),proof);
  assert.equal(read(structuredClone(proof),source,basis,budget()),null);
  assert.equal(read(proof,issue(text),basis,budget()),null);
  const changes:readonly JsonObject[]=[{ownerId:'foreign'},{chatId:'elsewhere'},{dataRevision:'9'},{accessRevision:'1'},
   {erasureRevision:'11'},{checkpointHead:requestId},{globalScope:'restricted'}];
  for(const changed of changes)assert.equal(read(proof,source,{...basis,...changed},budget()),null);
  retireRecognitionExtractionSource(source);
  assert.equal(read(proof,source,basis,budget()),null);
 }
});

test('reject differing or absent roles, guessed aliases and dates, ambiguous catalogs, and nonread effects',()=>{
 for(const text of [
  'Сравни расходы «Личный резерв №2» и «Семейный кошелёк» за октябрь 2026',
  simple.replace('«Семейный кошелёк»','по категории «Ремонт»'),
  simple.replace('счетам','счёту'),
  simple.replace('«Семейный кошелёк»','«Личный резерв №2»'),
  simple.replace('«Семейный кошелёк»','«Семейный кошелек»'),
  simple.replace('«Семейный кошелёк»','«Семейный»'),
  simple.replace('«Семейный кошелёк»','Семейный кошелёк'),
  simple.replace('«Семейный кошелёк»','«Чужой баланс»'),
  simple.replace('Личный резерв №2',id(1)),
  simple.replace(' и ',' или '),
  simple.replace(' и ',' без '),
  simple.replace(' за октябрь 2026',''),
  simple.replace('октябрь 2026','октябрь'),
  simple.replace('октябрь 2026','прошлый месяц'),
  simple.replace('октябрь 2026','декабрь 2026'),
  simple.replace('за октябрь 2026','с 28 февраля по 29 февраля 2025'),
  simple.replace('за октябрь 2026','с 1 марта по 28 февраля 2024'),
  simple.replace('за октябрь 2026','с 1 марта по 28 апреля'),
  simple.replace('за октябрь 2026','с 2026-10-01 по 2027-01-03'),
  simple.replace('за октябрь 2026','с 1900-01-01 по 2026-01-01'),
  simple.replace('за октябрь 2026','за октябрь 2026 и ноябрь 2026'),
  simple.replace('расходы','валовые расходы'),
  simple.replace('расходы','доходы'),
  simple.replace('расходы','расходы по Т-Банку'),
  simple.replace(' и ',' и «Третий счёт» и '),
  simple.replace('«Личный резерв №2»','«Личный резерв №2\u200b»'),
  simple+'. Покажи разницу в процентах',
  simple+'. Перемести деньги',
  group+'. Только расходы на карте',
  group.replace('«Ремонт»','«Семейный кошелёк»'),
 ])assert.equal(prove(issue(text),basis,budget()),null,text);
 for(const catalog of [
  {...defaultCatalog,accounts:[...accounts,{id:id(5),name:'семейный кошелек'}]},
  {...defaultCatalog,counterparties:[{id:id(5),name:'Семейный кошелек'}]},
  {...defaultCatalog,counterparties:[{id:id(5),name:'Расходы'}]},
 ])assert.equal(prove(issue(simple,basis,catalog),basis,budget()),null);
 assert.equal(prove(issue(simple,basis,defaultCatalog,id(2)),basis,budget()),null,'not exact name even if a unique match');
 assert.equal(prove(issue(group,basis,{...defaultCatalog,categories:[{...categories[0]!,role:'income'},categories[1]!]}),basis,budget()),null);
 assert.equal(prove(issue(group,basis,{...defaultCatalog,categories:[{...categories[0]!,parentId:id(4)},categories[1]!]}),basis,budget()),null);
 const unscoped={...basis,checkpointHead:requestId,checkpointMac:'c'.repeat(64)};
 assert.equal(prove(issue(simple,unscoped),unscoped,budget()),null);
 const generic=issueRecognitionExtractionSource(frame(simple,basis),simple,{basisDigest:recognitionDigest(basis),entities:[],complete:true},budget());
 assert.equal(generic.status,'issued');
 assert.equal(prove(generic.source,basis,budget()),null);
 assert.equal(prove(issue(simple),basis,budget(3)),null);
});

test('unchanged A04-03/A03-07 originals preserve names, difference request, same explicit interval and immutable grades',()=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
 const fixture=parseAcceptanceFixture(raw.toString('utf8')),scenarios=fixture.scenarios.filter(s=>/^expenses-two-(?:accounts|categories)-/u.test(s.id));
 assert.equal(scenarios.length,8);
 // Independent catalog witness for source recognition only; it does not
 // contain any amounts, period coverage, expected records or grade checker.
 const catalog={accounts:[{id:id(21),name:'Учебный счёт Т-Банка'},{id:id(22),name:'Учебный счёт Сбера'}],
  categories:[{id:id(23),name:'Транспорт',parentId:null,role:'expense'},{id:id(24),name:'Еда вне дома',parentId:null,role:'expense'}],
  counterparties:[]};
 for(const scenario of scenarios){
  assert.equal(scenario.turns.length,1);
  const text=scenario.turns[0]!.text,source=issue(text,basis,catalog),proof=prove(source,basis,budget());
  assert.ok(proof,scenario.id);
  if(scenario.id.endsWith('-structural'))assert.deepEqual(proof.selector.period,{start:'2026-10-01',end:'2026-12-01'});
  const isAccount=scenario.id.includes('-accounts-');
  assert.equal(proof.selector.role,isAccount?'account':'category');
  assert.equal(proof.selector.result,isAccount?'pair_and_ruble_difference':'pair');
  assert.deepEqual(proof.selector.operands,(isAccount?catalog.accounts:catalog.categories).map(({id,name})=>({id,name})));
 }
 const grouped='Сравни расходы по категориям за январь 2024 года и за март 2024 года';
 const groupedSource=issue(grouped);
 assert.ok(proveRecognitionExactCategoryComparisonSource(groupedSource,basis,budget()));
 assert.equal(prove(groupedSource,basis,budget()),null);
 const contextual='Сравни два последних месяца из нашего разговора. По каким категориям рост?';
 const recent={...basis,checkpointHead:id(31),checkpointMac:'c'.repeat(64)};
 const contextualSource=issue(contextual,recent);
 assert.ok(proveRecognitionExactCategoryComparisonHistorySource(contextualSource,recent,budget()));
 assert.equal(prove(contextualSource,recent,budget()),null);
});
