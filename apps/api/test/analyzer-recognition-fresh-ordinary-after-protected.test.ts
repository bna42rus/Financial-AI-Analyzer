import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {readRecognitionFreshOrdinaryAfterProtected as read} from '../src/analyzer-recognition-fresh-ordinary-after-protected.ts';
import {selectRecognitionPrivateComparisonRoute as choose,type RecognitionPrivateComparisonRoute} from '../src/analyzer-recognition-private-comparison-route.ts';
import {recognitionProtectedExpenseEntityComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const id=(n:number)=>'da22b98d-d5a4-4a14-9c88-'+String(n).padStart(12,'0');
// Pure tests express only the shape of the preceding pin in the request
// basis. No protected predecessor, MAC proof, amount or authorization is
// minted by this fixture.
const basis:JsonObject={ownerId:'opaque-owner',chatId:'opaque-chat',chatEpoch:'one-epoch',generation:'one-generation',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:id(50),checkpointMac:'c'.repeat(64),registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-22T11:00:00.000Z',certificate:recognitionDigest(null)};
const frame=(text:string,b:JsonObject)=>({requestId:id(100),basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)});
function issue(text:string,b:JsonObject=basis){
 const accounts=[{id:id(2),name:'Кошелёк'},{id:id(3),name:'Расчётный резерв'}];
 const categories=[{id:id(4),name:'Транспорт',parentId:null,role:'expense'},{id:id(5),name:'Еда вне дома',parentId:null,role:'expense'}];
 const out=issueRecognitionCatalogSource(frame(text,b),text,{catalog:{accounts,categories,counterparties:[]},exactNames:{
  accounts:new Set(accounts.map(x=>x.id)),categories:new Set(categories.map(x=>x.id)),counterparties:new Set(),
 }},budget());
 assert.equal(out.status,'issued');return out.source;
}
const scalar='Покажи сумму расходов за октябрь 2026 года';
const grouped='Покажи доходы по категориям за ноябрь 2026 года';
const native=({text,b=basis}:{text:string;b?:JsonObject})=>{const source=issue(text,b);return {source,route:choose(source,b,budget())};};

test('reuses the exact ordinary plan for independent sum or category reports without a magic opening',()=>{
 for(const specimen of [
  {text:scalar,mode:'standalone',month:['2026-10-01','2026-11-01']},
  {text:grouped,mode:'category_groups',month:['2026-11-01','2026-12-01']},
  {text:'Расходы по категориям за сентябрь 2026.',mode:'category_groups',month:['2026-09-01','2026-10-01']},
  {text:'Сколько я потратил за октябрь 2026 года?',mode:'standalone',month:['2026-10-01','2026-11-01']},
  {text:'Посчитай сумму доходов с 2026-11-02 по 2026-11-18.',mode:'standalone',month:['2026-11-02','2026-11-19']},
  {text:'Покажи сумму расходов за 2026-10-12.',mode:'standalone',month:['2026-10-12','2026-10-13']},
 ] as const){
  const {source,route}=native(specimen);
  assert.equal(route.status,'ordinary',specimen.text);
  const out=read(source,basis,route,budget());assert.equal(out,route,specimen.text);
  assert.equal(out!.proof.mode,specimen.mode);
  assert.equal(out!.proof.frame,source.frame);
  assert.deepEqual(out!.proof.node.conditions?.rows,{field:'period',op:'eq',value:{start:specimen.month[0],end:specimen.month[1]}});
  assert.equal(Object.hasOwn(out!.proof.expectedTask,'context'),false);
 }
});

test('hold even old ordinary shortcuts if they omit a dated window or report type; never reinterpret an ambiguous continuation',()=>{
 for(const text of ['Расходы за октябрь 2026','Сумма расходов за октябрь','Покажи расходы по категориям за прошлый месяц','Покажи сумму расходов за вчера']){
  const {source,route}=native({text});
  assert.equal(route.status,'ordinary',text);
  assert.equal(read(source,basis,route,budget()),null,text);
 }
 for(const text of [
  'Теперь за октябрь 2026','А за ноябрь 2026?','Покажи расходы за октябрь 2026','Те же категории за октябрь 2026',
  'Пересчитай этот отчёт по текущим данным','Только по Т-Банку','Покажи сумму расходов за октябрь 2026 по тем же счетам',
  'Покажи расходы по категориям по тем же счетам за октябрь 2026',
  'Покажи сумму расходов за октябрь 2026 по Т-Банку','Покажи список расходов за октябрь 2026',
  'Покажи сумму расходов за октябрь 2026 и перенеси платеж',
  'Покажи сумму расходов за октябрь 2026, и объясни, что такое инфляция',
  'Сравни два последних месяца из нашего разговора. По каким категориям рост?',
  'Сравни расходы по счетам «Кошелёк» и «Расчётный резерв» за октябрь 2026',
 ]) {
  const {source,route}=native({text});
  assert.equal(read(source,basis,route,budget()),null,text);
 }
});

test('the fresh guard cannot lift a copied proof, stale scope, spent budget, or the absence of a structural predecessor',()=>{
 const {source,route}=native({text:scalar});
 assert.equal(route.status,'ordinary');
 const imitation:RecognitionPrivateComparisonRoute=structuredClone(route);
 assert.equal(read(source,basis,imitation,budget()),null);
 assert.equal(read(issue(scalar),basis,route,budget()),null);
 assert.equal(read(source,basis,route,budget(3)),null);
 const badScopes:readonly JsonObject[]=[{checkpointHead:null,checkpointMac:null},{checkpointHead:source.frame.requestId},
  {checkpointMac:'wrong'},{accessRevision:'12'},{protectedLedgerView:recognitionProtectedExpenseEntityComparisonView}];
 for(const p of badScopes){
  const b={...basis,...p},sourceInScope=issue(scalar,b);
  if(p.checkpointHead!==null&&p.checkpointMac!=='wrong'&&p.checkpointHead!==source.frame.requestId&&p.protectedLedgerView===undefined){
   assert.equal(read(sourceInScope,b,route,budget()),null);
   continue;
  }
  assert.equal(read(sourceInScope,b,choose(sourceInScope,b,budget()),budget()),null);
 }
 retireRecognitionExtractionSource(source);
 assert.equal(read(source,basis,route,budget()),null);
});
