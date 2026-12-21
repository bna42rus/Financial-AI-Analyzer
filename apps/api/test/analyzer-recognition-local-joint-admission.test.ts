import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readRecognitionExplicitExpenseCompoundWriterSource as checkWriter} from '../src/analyzer-recognition-explicit-expense-compound-writer-source.ts';
import {recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,recognitionProtectedExpenseEntityComparisonView}
 from '../src/analyzer-recognition-read-contract.ts';
import {admitRecognitionScopedPublicConcept,readRecognitionScopedPublicConcept} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {probeRecognitionLocalJointAdmission as probe} from './recognition-local-joint-admission.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const id=(n:number)=>'da22b98d-d5a4-4a14-9c88-'+String(n).padStart(12,'0');
const basis:JsonObject={ownerId:'opaque-owner',chatId:'opaque-chat',chatEpoch:'one-epoch',generation:'one-generation',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-22T11:00:00.000Z',certificate:recognitionDigest(null)};
const recent={...basis,checkpointHead:id(50),checkpointMac:'c'.repeat(64)} satisfies JsonObject;
const frame=(text:string,b:JsonObject)=>({requestId:id(100),basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)});
function issue(text:string,b:JsonObject=basis,overlap=false){
 const accounts=[{id:id(2),name:'Кошелёк'},{id:id(3),name:'Расчётный резерв'},...(overlap?[{id:id(6),name:'аннуитетный платёж'}]:[])];
 const categories=[{id:id(4),name:'Транспорт',parentId:null,role:'expense'},{id:id(5),name:'Еда вне дома',parentId:null,role:'expense'}];
 const out=issueRecognitionCatalogSource(frame(text,b),text,{catalog:{accounts,categories,counterparties:[]},exactNames:{
  accounts:new Set(accounts.map(x=>x.id)),categories:new Set(categories.map(x=>x.id)),counterparties:new Set(),
 }},budget());
 assert.equal(out.status,'issued');return out.source;
}
const scalar='Покажи сумму расходов за октябрь 2026 года';
const grouped='Покажи расходы по категориям за ноябрь 2026 года';
const publicInquiry='Термин: аннуитетный платёж. О чём тут вообще речь?';
const compact=scalar+'; отдельно: '+publicInquiry;
const local=scalar+'; отдельно: Что такое инфляция?';

test('closed joint preflight nominates each deterministic source and only the independent public part of one scoped candidate',()=>{
 for(const [text,b,view] of [
  [scalar,basis,null],[grouped,basis,null],[grouped,recent,null],
  ['Сравни расходы по категориям за октябрь 2026 года и за ноябрь 2026 года',basis,recognitionProtectedCategoryComparisonView],
  ['Сравни два последних месяца из нашего разговора. По каким категориям рост?',recent,recognitionProtectedCategoryHistoryView],
  ['Сравни расходы по категориям «Транспорт» и «Еда вне дома» за октябрь 2026 года',basis,recognitionProtectedExpenseEntityComparisonView],
 ] as const){
  const checked=probe(issue(text,b),b,budget());assert.equal(checked.status,'deterministic_candidate',text);
  assert.equal(checked.route.status==='protected'?checked.route.view:null,view);
  assert.deepEqual(Object.keys(checked).sort(),['route','status']);
 }
 const source=issue(compact),picked=probe(source,basis,budget());assert.equal(picked.status,'scoped_mock_candidate');
 const proof=readRecognitionScopedPublicConcept(picked.proof,source,basis);assert.ok(proof);
 assert.equal(checkWriter(picked.proof,source,basis,budget()),proof);
 assert.equal(checkWriter(structuredClone(picked.proof),source,basis,budget()),null);
 assert.equal(proof.glossaryOffer.route,'interpret');
 assert.equal(proof.glossarySource.evidence.text,publicInquiry);
 assert.equal(proof.nativeSource,source);
 assert.equal(proof.native.node.parameters?.['analysis.metric'],'expenses');
 assert.notEqual(proof.glossarySource.frame.sourceDigest,source.frame.sourceDigest);
 assert.deepEqual(Object.keys(picked).sort(),['proof','status']); // No fetcher, pool, reserve or dispatch authority.
 assert.equal(readRecognitionScopedPublicConcept(picked.proof,issue(compact),basis),null);
 assert.equal(readRecognitionScopedPublicConcept(picked.proof,source,recent),null);
 retireRecognitionExtractionSource(source);
 assert.equal(readRecognitionScopedPublicConcept(picked.proof,source,basis),null);
});

test('reject non-writable C04 scope, known local concept, unknown/ambiguous terms and attempts at context or composition misuse',()=>{
 const income=compact.replace('расходов','доходов'),incomeSource=issue(income);
 const otherwise=admitRecognitionScopedPublicConcept(incomeSource,basis,budget());assert.ok(otherwise,'old generic C04 still recognizes income');
 assert.deepEqual(probe(incomeSource,basis,budget()),{status:'deny',reason:'unapproved_scoped_writer_source'});
 assert.deepEqual(probe(issue(local),basis,budget()),{status:'deny',reason:'unapproved_scoped_writer_source'});
 const localSource=issue(local),localDefinition=admitRecognitionScopedPublicConcept(localSource,basis,budget());assert.ok(localDefinition);
 assert.equal(checkWriter(localDefinition,localSource,basis,budget()),null);
 assert.equal(checkWriter(otherwise,incomeSource,basis,budget()),null);
 for(const text of [compact.replace('октябрь 2026 года','октябрь'),compact.replace('Покажи сумму расходов','Расходы')]){
  const source=issue(text),looser=admitRecognitionScopedPublicConcept(source,basis,budget());assert.ok(looser,text);
  assert.equal(checkWriter(looser,source,basis,budget()),null);
  assert.deepEqual(probe(source,basis,budget()),{status:'deny',reason:'unapproved_scoped_writer_source'});
 }
 for(const [text,b,overlap] of [
  [compact,recent,false], // Scoped model lane is a fresh standalone birth, not an edit or continuation.
  [compact,basis,true], // Same-name owned label in public text must not be interpreted by mock.
  [compact.replace('сумму расходов','расходы'),basis,false], // Undecided sum/list intent.
  [compact.replace('октябрь 2026 года','октябрь'),basis,false],
  [compact.replace('; отдельно: ',' и '),basis,false],
  [compact.replace('Термин: аннуитетный платёж','Термин: сторонний расчёт'),basis,false],
  [compact.replace('О чём тут вообще речь?','Переведи платёж на наш счёт'),basis,false],
  [compact+' И покажи реквизиты.',basis,false],
  [grouped+'; отдельно: '+publicInquiry,basis,false], // D48 native side is one scalar, not categorization.
  ['На что хватит моих денег через несколько месяцев?',basis,false],
  ['Сравни позднюю осень и зимние траты сразу по тем же счетам.',basis,false],
 ] as const){
  assert.equal(probe(issue(text,b,overlap),b,budget()).status,'deny',text);
 }
});

test('no source probe can use unauthenticated, altered, stamped, guessed, or work-limited evidence',()=>{
 const source=issue(compact);
 assert.deepEqual(probe(source,basis,budget(3)),{status:'deny',reason:'work_limit'});
 const variations:readonly JsonObject[]=[{ownerId:'foreign'},{chatId:'different'},{checkpointHead:id(99)},{generation:'new'}];
 for(const p of variations)assert.deepEqual(probe(source,{...basis,...p},budget()),{status:'deny',reason:'invalid_probe'});
 const forbidden:readonly JsonObject[]=[{certificate:'f'.repeat(64)},{protectedLedgerView:recognitionProtectedCategoryComparisonView},{protectedComparisonProfile:'claimed'}];
 for(const p of forbidden){
  const b={...basis,...p};
  assert.deepEqual(probe(issue(compact,b),b,budget()),{status:'deny',reason:'invalid_probe'});
 }
 const raw=issueRecognitionExtractionSource(frame(compact,basis),compact,{basisDigest:recognitionDigest(basis),entities:[],complete:true},budget());
 assert.equal(raw.status,'issued');
 assert.deepEqual(probe(raw.source,basis,budget()),{status:'deny',reason:'invalid_probe'});
});
