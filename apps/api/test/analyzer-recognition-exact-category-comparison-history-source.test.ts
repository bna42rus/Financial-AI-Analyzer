import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveRecognitionExactCategoryComparisonHistorySource as prove,readRecognitionExactCategoryComparisonHistorySource as read,
 potentialRecognitionExactCategoryComparisonHistorySource as potential,recognitionExactCategoryComparisonHistorySourceVersion as version}
 from '../src/analyzer-recognition-exact-category-comparison-history-source.ts';
import {proveRecognitionExactCategoryComparisonSource} from '../src/analyzer-recognition-exact-category-comparison-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const anchor='abbde32d-5b13-46c9-9738-8ba4814e77f5';
const basis:JsonObject={ownerId:'owned-synthetic-private',chatId:'owned-private-chat',chatEpoch:'epoch-private',generation:'gen-private',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:anchor,checkpointMac:'c'.repeat(64),registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-22T11:00:00.000Z',certificate:recognitionDigest(null)};
const requestId='cc24b98d-d5a4-4a14-9c88-98e80a6bacf6';
const original='Сравни два последних месяца из нашего разговора. По каким категориям рост?';
const selector={count:2,recency:'immediately_preceding_same_chat',grain:'calendar_month',metric:'expenses',grouping:'category',
 direction:'earlier_calendar_month_to_later_calendar_month',result:'positive_growth'};
const frame=(text:string,b:JsonObject,id=requestId)=>({requestId:id,basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)});
function issue(text:string,b:JsonObject=basis,name?:string,id=requestId){
 const result=issueRecognitionCatalogSource(frame(text,b,id),text,{
  catalog:{accounts:[],counterparties:name?[{id:'owner-private-entity',name}]:[],categories:[]},
  exactNames:{accounts:new Set(),counterparties:new Set(name?['owner-private-entity']:[]),categories:new Set()},
 },budget());
 assert.equal(result.status,'issued');return result.source;
}
const bytes=(text:string,span:{start:number;end:number}|undefined)=>span?text.slice(span.start,span.end):undefined;

test('one nominal history selector binds physical registered roles, not an amount, record, query, date or authority',()=>{
 for(const specimen of [
  {text:original,command:'Сравни',count:'два',recency:'последних',month:'месяца',chat:'из нашего разговора',
   category:'категориям',growth:'рост',metric:undefined},
  {text:'Сопоставить последние 2 календарных месяца из этого чата: в каких категориях выросли расходы?',
   command:'Сопоставить',count:'2',recency:'последние',month:'месяца',chat:'из этого чата',
   category:'категориях',growth:'выросли',metric:'расходы'},
  {text:'\tСопоставь два последних календарных месяца из текущего диалога; в каких категориях траты увеличились. ',
   command:'Сопоставь',count:'два',recency:'последних',month:'месяца',chat:'из текущего диалога',
   category:'категориях',growth:'увеличились',metric:'траты'},
  {text:'Сравнить последние два месяца из разговора. По каким категориям был рост расходов?',
   command:'Сравнить',count:'два',recency:'последние',month:'месяца',chat:'из разговора',
   category:'категориям',growth:'рост',metric:'расходов'},
  {text:'Сравни два последних месяца в этом чате; по каким категориям рост?',
   command:'Сравни',count:'два',recency:'последних',month:'месяца',chat:'в этом чате',
   category:'категориям',growth:'рост',metric:undefined},
 ]){
  const {text,...roles}=specimen,source=issue(text),proof=prove(source,basis,budget());assert.ok(proof,text);
  assert.equal(potential(text),true);
  assert.equal(proof.frame,source.frame);
  assert.deepEqual(proof.selector,selector);
  assert.equal(proof.version,version);
  for(const [role,literal] of Object.entries(roles))assert.equal(bytes(text,proof.spans[role as keyof typeof proof.spans]),literal,role);
  assert.deepEqual(Object.keys(proof).sort(),['frame','partitionDigest','selector','spans','version']);
  assert.doesNotMatch(JSON.stringify(proof),new RegExp(anchor+'|c{64}|owned-synthetic-private|gen-private|amount|operationIds|window|checkpoint|period','iu'));
  assert.equal(read(proof,source,basis,budget()),proof);
  assert.equal(read(structuredClone(proof),source,basis,budget()),null);
  assert.equal(read(proof,issue(text),basis,budget()),null);
  const liveDrifts:readonly JsonObject[]=[{ownerId:'foreign'},{chatId:'different'},{chatEpoch:'changed'},{generation:'new'},{dataRevision:'0'},{erasureRevision:'11'},
    {accessRevision:'10'},{checkpointHead:requestId},{checkpointMac:'d'.repeat(64)},{asOf:'2026-12-22T11:01:00.000Z'}];
  for(const drift of liveDrifts)assert.equal(read(proof,source,{...basis,...drift},budget()),null);
  retireRecognitionExtractionSource(source);
  assert.equal(read(proof,source,basis,budget()),null);
 }
});

test('refuse alternative history selectors, inferred calendar dates, unavailable owner pin, conflicting roles, and effects',()=>{
 for(const text of [
  'Сравни эти месяцы из нашего разговора. По каким категориям рост?',
  'Сравни последние месяцы из нашего разговора. По каким категориям рост?',
  'Сравни три последних месяца из нашего разговора. По каким категориям рост?',
  'Сравни последние 2,0 месяца из нашего разговора. По каким категориям рост?',
  'Сравни последние 02 месяца из нашего разговора. По каким категориям рост?',
  'Сравни последние два месяца. По каким категориям рост?',
  'Сравни два последних месяца из другого разговора. По каким категориям рост?',
  'Сравни два последних месяца из любого чата. По каким категориям рост?',
  'Сравни два последних месяца по моим выпискам. По каким категориям рост?',
  'Сравни два последних отчёта из нашего разговора. По каким категориям рост?',
  'Сравни два последних периода из нашего разговора. По каким категориям рост?',
  'Сравни два последних месяца, пропустив неточные. По каким категориям рост?',
  'Сравни последние два месяца из этого чата в 2026. По каким категориям рост?',
  'Сравни октябрь и ноябрь из этого разговора. По каким категориям рост?',
  'Сравни два последних месяца из нашего разговора. По каким продавцам рост?',
  'Сравни два последних месяца из нашего разговора. По каким категориям рост по Т-Банку?',
  'Сравни два последних месяца из нашего разговора. По какой категории «Продукты» рост?',
  'Сравни два последних месяца из нашего разговора. В каких категориях выросли доходы?',
  'Сравни два последних месяца из нашего разговора. В каких категориях снизились расходы?',
  'Сравни два последних месяца из нашего разговора. Где выросли расходы?',
  'Сравни два последних месяца из нашего разговора. По каким категориям рост в процентах?',
  'Сравни два последних месяца из нашего разговора. Не показывай рост, измени категории.',
  'Сравни два последних месяца из нашего разговора. По каким категориям рост? Оплати аренду.',
  'Сравни два последних месяца из нашего разговора. По каким категориям\u200b рост?',
 ]){assert.equal(potential(text),false,text);assert.equal(prove(issue(text),basis,budget()),null,text);}
 const badBases:readonly JsonObject[]=[{checkpointHead:null},{checkpointMac:null},{checkpointHead:'garbage'},{checkpointMac:'Z'.repeat(64)},
   {checkpointHead:requestId},{erasureRevision:null},{certificate:'d'.repeat(64)},{globalScope:'restricted'},
   {registryHash:'f'.repeat(64)},{registryVersion:'wrong-registry'}];
 for(const drift of badBases){
  const altered={...basis,...drift};
  assert.equal(prove(issue(original,altered),altered,budget()),null,JSON.stringify(drift));
 }
 const rawFrame=frame(original,basis),source=issueRecognitionExtractionSource(rawFrame,original,
  {basisDigest:rawFrame.basisDigest,entities:[],complete:true},budget());
 assert.equal(source.status,'issued');
 assert.equal(potential(original),true);
 assert.equal(prove(source.source,basis,budget()),null);
 assert.equal(prove(issue(original,basis,'разговора'),basis,budget()),null);
 assert.equal(prove(issue(original,basis,'категориям'),basis,budget()),null);
 assert.equal(prove(issue(original),basis,budget(3)),null);
 const originalSource=issue(original),proved=prove(originalSource,basis,budget());assert.ok(proved);
 const spent=budget(1);spent.tick();
 assert.equal(read(proved,originalSource,basis,spent),null);
});

test('B088 original fixture is byte-pinned: only its third turns express the selector, not first/second dates or acceptance',()=>{
 const sourceBytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-deep-analytics.json',import.meta.url));
 assert.equal(createHash('sha256').update(sourceBytes).digest('hex'),'4c1b2687eabaf024d022f52d704d2d3547c2764df9d54d0301cc2b2f906cdfdb');
 const fixture=parseAcceptanceFixture(sourceBytes.toString('utf8')),cases=fixture.scenarios.filter(s=>s.id.startsWith('category-growth-comparison-'));
 assert.equal(cases.length,4);
 for(const scenario of cases){
  assert.equal(scenario.turns.length,3);
  assert.equal(scenario.turns[2]!.text,original);
  for(const {text} of scenario.turns.slice(0,2))assert.equal(prove(issue(text),basis,budget()),null);
  const proof=prove(issue(scenario.turns[2]!.text),basis,budget());assert.ok(proof);
  assert.deepEqual(proof.selector,selector); // No calendar operands or result.
 }
 const b={...basis,checkpointHead:null,checkpointMac:null} satisfies JsonObject;
 const absolute='Сравни расходы по категориям за январь 2024 года и расходы по категориям за март 2024 года';
 const source=issue(absolute,b),independent=proveRecognitionExactCategoryComparisonSource(source,b,budget());
 assert.ok(independent);
 assert.equal(potential(absolute),false);
 assert.equal(prove(source,b,budget()),null);
 assert.equal(proveRecognitionExactCategoryComparisonSource(issue(original),basis,budget()),null);
});
