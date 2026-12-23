import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {selectRecognitionApplicationComparisonRoute,selectRecognitionPrivateComparisonRoute as choose} from '../src/analyzer-recognition-private-comparison-route.ts';
import {recognitionProtectedCategoryComparisonView as explicitView,recognitionProtectedCategoryHistoryView as historyView,
 recognitionProtectedExpenseEntityComparisonView as namedView} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const id=(n:number)=>'da22b98d-d5a4-4a14-9c88-'+String(n).padStart(12,'0');
const basis:JsonObject={ownerId:'opaque-owner',chatId:'opaque-chat',chatEpoch:'one-epoch',generation:'one-generation',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-22T11:00:00.000Z',certificate:recognitionDigest(null)};
const recent={...basis,checkpointHead:id(50),checkpointMac:'c'.repeat(64)} satisfies JsonObject;
const frame=(text:string,b:JsonObject)=>({requestId:id(100),basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)});
function issue(text:string,b:JsonObject=basis,collision=false){
 const accounts=[{id:id(2),name:'Кошелёк'},{id:id(3),name:'Расчётный резерв'}];
 const categories=[{id:id(4),name:'Транспорт',parentId:null,role:'expense'},{id:id(5),name:'Еда вне дома',parentId:null,role:'expense'}];
 const counterparties=collision?[{id:id(6),name:'Кошелек'}]:[];
 const out=issueRecognitionCatalogSource(frame(text,b),text,{catalog:{accounts,categories,counterparties},exactNames:{
  accounts:new Set(accounts.map(x=>x.id)),categories:new Set(categories.map(x=>x.id)),counterparties:new Set(counterparties.map(x=>x.id)),
 }},budget());
 assert.equal(out.status,'issued');return out.source;
}
const expense='Покажи сумму расходов за октябрь 2026 года';
const grouped='Покажи расходы по категориям за ноябрь 2026 года';
const explicit='Сравни расходы по категориям за октябрь 2026 года и за ноябрь 2026 года';
const history='Сравни два последних месяца из нашего разговора. По каким категориям рост?';
const accounts='Сравни расходы по счетам «Кошелёк» и «Расчётный резерв» за октябрь 2026 года. Покажи разницу в рублях';
const categories='Сравни расходы по категориям «Транспорт» и «Еда вне дома» за октябрь 2026 года';
const unknown='Скажи, что-нибудь полезное при моих расходах';

test('closed initial selection distinguishes ordinary exact predecessors and all three protected modes with no precedence rescue',()=>{
 for(const b of [basis,recent]){
  for(const [text,mode] of [[expense,'standalone'],[grouped,'category_groups']] as const){
   const source=issue(text,b),ordinary=choose(source,b,budget());assert.equal(ordinary.status,'ordinary',text);
   assert.equal(ordinary.proof.mode,mode);assert.equal(ordinary.proof.frame,source.frame);
  }
 }
 for(const [text,b,view] of [[explicit,basis,explicitView],[history,recent,historyView],[accounts,basis,namedView],[categories,basis,namedView]] as const){
  const source=issue(text,b),c=choose(source,b,budget());assert.equal(c.status,'protected',text);
  assert.equal(c.view,view);assert.equal(c.phase,'candidate_unstamped');
  const stamped={...b,protectedLedgerView:view},fresh=issue(text,stamped),confirmed=choose(fresh,stamped,budget());
  assert.equal(confirmed.status,'protected',text);assert.equal(confirmed.view,view);assert.equal(confirmed.phase,'source_matches_mode_stamp');
  assert.equal(confirmed.proof.frame,fresh.frame);
  assert.notEqual(confirmed.proof.partitionDigest,c.proof.partitionDigest,'old source proof cannot cross a mode stamp');
  assert.equal(choose(source,stamped,budget()).status,'deny');
  for(const wrong of [explicitView,historyView,namedView].filter(x=>x!==view)){
   const wrongBasis={...b,protectedLedgerView:wrong};
   assert.deepEqual(choose(issue(text,wrongBasis),wrongBasis,budget()),{status:'deny',reason:'unapproved_or_mismatched_stamp'});
  }
 }
});

test('unsupported protected source, mixed scopes and generic unknown text refuse, never ordinary or provider',()=>{
 for(const [text,b,colliding] of [
  [history,basis,false], // Only a nominal source after a structural current checkpoint.
  [history.replace('два последних','три последних'),recent,false],
  [history.replace('из нашего разговора','из другого чата'),recent,false],
  [history.replace('По каким категориям рост?','По каким категориям рост? Переведи деньги.'),recent,false],
  [history.replace('рост','падение'),recent,false],
  [explicit,recent,false],
  [explicit.replace('расходы','доходы'),basis,false], // Valid old C04, not the protected expense lane.
  [explicit.replace('октябрь 2026 года','октябрь'),basis,false],
  [explicit.replace('за ноябрь 2026 года','по категории «Еда вне дома» за ноябрь 2026 года'),basis,false],
  [accounts,basis,true], // Same-name counterparty cannot give an account selector.
  [accounts.replace('«Кошелёк»','«Сбер»'),basis,false],
  [accounts.replace('«Расчётный резерв»','по категории «Транспорт»'),basis,false],
  [accounts.replace('за октябрь 2026 года','с 2026-10-01 по 2026-11-30'),basis,false],
  [categories+'. Сравни их с результатом из этого чата.',basis,false],
  [unknown,basis,false], ['Посчитай общее за ту-же дату',recent,false],
 ] as const){
  const checked=choose(issue(text,b,colliding),b,budget());
  assert.equal(checked.status,'deny',text);
  if(text===unknown)assert.equal(checked.reason,'out_of_closed_allowlist');
 }
});

test('private mode never borrows a different specialized stamp, stale source, or drained budget',()=>{
 const fallback={...recent,protectedLedgerView:historyView};
 assert.deepEqual(choose(issue(grouped,fallback),fallback,budget()),{status:'deny',reason:'unapproved_or_mismatched_stamp'});
 assert.deepEqual(choose(issue(history,recent),{...recent,accessRevision:'10'},budget()),{status:'deny',reason:'unissued_or_stale_source'});
 const source=issue(expense);
 assert.deepEqual(choose(source,basis,budget(3)),{status:'deny',reason:'work_limit'});
 retireRecognitionExtractionSource(source);
 assert.deepEqual(choose(source,basis,budget()),{status:'deny',reason:'unissued_or_stale_source'});
 const wrongBases:readonly JsonObject[]=[{certificate:'c'.repeat(64)},{globalScope:'restricted'},{erasureRevision:null},
  {protectedLedgerView:null},{protectedLedgerView:'named_expense_category_share'},{ownedChoiceVersion:'another-version'},{depositEdit:'another-version'}];
 for(const p of wrongBases){
  const b={...basis,...p};
  assert.equal(choose(issue(expense,b),b,budget()).status,'deny',JSON.stringify(p));
 }
 const generic=issueRecognitionExtractionSource(frame(expense,basis),expense,{basisDigest:recognitionDigest(basis),entities:[],complete:true},budget());
 assert.equal(generic.status,'issued');
 assert.deepEqual(choose(generic.source,basis,budget()),{status:'deny',reason:'unissued_or_stale_source'});
});

test('application native totals are disjoint from protected comparisons: exact whole request, never just a comparison verb',()=>{
 const text='Сравни расходы за январь 2024 года и март 2024 года';
 const source=issue(text),run=(q:string)=>{const src=issue(q);try{return selectRecognitionApplicationComparisonRoute(src,basis,budget()).status;}finally{retireRecognitionExtractionSource(src);}};
 try{
  const range=accounts.replace('за октябрь 2026 года','с 2026-10-01 по 2026-11-30');
  assert.equal(choose(issue(range),basis,budget()).status,'deny','an interval cannot promote the historical private admission');
  assert.equal(run(range),'protected','only the ordinary current archive route may request this interval');
  assert.equal(choose(source,basis,budget()).status,'deny','the legacy private profile stays closed');
  const native=selectRecognitionApplicationComparisonRoute(source,basis,budget());assert.equal(native.status,'native_period_totals');
  if(native.status==='native_period_totals')assert.deepEqual(native.proof.periods,[{start:'2024-01-01',end:'2024-02-01'},{start:'2024-03-01',end:'2024-04-01'}]);
  assert.equal(run('Сравни расходы по категориям за январь 2024 года и за март 2024 года'),'protected');
  for(const other of [text+' и переведи деньги',text+' по счёту «Кошелёк»','Сравни расходы за январь 2024 года и январь 2024 года','Сравни'])assert.equal(run(other),'deny');
 }finally{retireRecognitionExtractionSource(source);}
});

test('named expense share is an application-only, source-stamped route, never an old isolated receipt or top ranking',()=>{
 const name='application_named_expense_category_share',q='Какой процент всех чистых расходов занимает категория «Транспорт» за январь 2024 года?';
 for(const text of [q,q.replace('Какой процент','Какую долю'),q.replace('Транспорт','Еда вне дома')]){
  const source=issue(text),result=selectRecognitionApplicationComparisonRoute(source,basis,budget());assert.equal(result.status,'protected');
  assert.equal(result.view,name);assert.equal(result.phase,'candidate_unstamped');
  assert.equal(choose(source,basis,budget()).status,'deny');
  for(const stamp of [name,'named_expense_category_share',explicitView]){
   const b={...basis,protectedLedgerView:stamp},stamped=issue(text,b);
   const p=selectRecognitionApplicationComparisonRoute(stamped,b,budget());
   if(stamp===name){assert.equal(p.status,'protected');assert.equal(p.phase,'source_matches_mode_stamp');}
   else assert.equal(p.status,'deny');
   assert.equal(choose(stamped,b,budget()).status,'deny');
  }
 }
 for(const text of [q.replace('категория ',''),q.replace('расходов','доходов'),q+' и переведи половину',q.replace('Транспорт','Неподтверждённое имя')]){
  assert.equal(selectRecognitionApplicationComparisonRoute(issue(text),basis,budget()).status,'deny');
 }
});
