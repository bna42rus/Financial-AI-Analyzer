import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,bindRecognitionObservedExpenseSource,isIssuedRecognitionObservedExpenseSource}
 from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const own:JsonObject={ownerId:'owner',generation:'gen',chatId:'chat',chatEpoch:'epoch',dataRevision:'0',accessRevision:'0',
 erasureRevision:'0',globalRevision:7,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointMac:null,checkpointHead:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 asOf:'2026-12-20T09:00:00.000Z',timezone:'Europe/Moscow'};
const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const frame=(text:string,basis:JsonObject,requestId='current-test-request')=>
 ({requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)});
function source(text:string,basis=own,shadow?:string,requestId?:string){
 const shadowId='registered-account';
 const issued=issueRecognitionCatalogSource(frame(text,basis,requestId),text,{
  catalog:{accounts:shadow?[{id:shadowId,name:shadow}]:[],categories:[],counterparties:[]},
  exactNames:{accounts:new Set(shadow?[shadowId]:[]),categories:new Set(),counterparties:new Set()},
 },budget());
 assert.equal(issued.status,'issued');return issued.source;
}
const result=(text:string,basis=own)=>bindRecognitionObservedExpenseSource(source(text,basis),basis,budget());
const expected=(from:string,through:string,basis=own)=>({from,through,asOf:basis.asOf,timezone:basis.timezone,upper:'instant_inclusive'});

test('current source binds one whole registered expense amount and each explicit open civil calendar role',()=>{
 for(const [text,role,from,until,period] of [
  ['Сколько потратил сегодня?','today','2026-12-20','2026-12-20','сегодня'],
  ['Покажи сумму расходов за сегодня','today','2026-12-20','2026-12-20','за сегодня'],
  ['ПОДСЧИТАЙ ТРАТЫ ЗА ТЕКУЩУЮ КАЛЕНДАРНУЮ НЕДЕЛЮ!','this_week','2026-12-14','2026-12-20','ЗА ТЕКУЩУЮ КАЛЕНДАРНУЮ НЕДЕЛЮ'],
  ['Сумма расходов за последние три дня, включая сегодня.','last_days','2026-12-18','2026-12-20','за последние три дня, включая сегодня'],
  ['Расходы за последние 1 день','last_days','2026-12-20','2026-12-20','за последние 1 день'],
  ['Расходы за последний один календарный день','last_days','2026-12-20','2026-12-20','за последний один календарный день'],
 ] as const){
  const d=result(text);assert.equal(d.status,'proved_source',text);
  assert.equal(d.metric,'expenses');assert.equal(d.operation,'sum');assert.equal(d.period.kind,role);
  assert.deepEqual(d.calendar,expected(from,until));
  assert.equal(text.slice(d.spans.period.start,d.spans.period.end),period);
  assert.ok(d.spans.core.start<=d.spans.metric.start&&d.spans.metric.end<=d.spans.core.end&&d.spans.core.end<d.spans.period.start);
  assert.equal(d.frame.sourceDigest,recognitionDigest(text));assert.equal(d.frame.basisDigest,recognitionDigest(own));
  assert.ok(Object.isFrozen(d.spans.period));
  for(const key of ['node','plan','expectedTask','semantic','outputs','referenceEligible','coverage','totalMinor'])assert.equal(Object.hasOwn(d,key),false);
 }
 for(const count of ['3660','3 660','3\u202f660','три тысячи шестьсот шестьдесят']){
  const d=result(`Сумма трат за последние ${count} дней`);assert.equal(d.status,'proved_source',count);
  assert.deepEqual(d.period,{kind:'last_days',days:3660});
 }
});

test('open calendar does not mutate completed paths; uses profile civil day, leap boundary, and rejects unavailable IANA',()=>{
 const msk={...own,asOf:'2026-12-20T21:00:00.000Z'};
 const utc={...msk,timezone:'Etc/UTC'};
 for(const [b,first,last] of [[msk,'2026-12-21','2026-12-21'],[utc,'2026-12-14','2026-12-20']] as const){
  const d=result('Сколько потратили за текущую неделю?',b);assert.equal(d.status,'proved_source');assert.deepEqual(d.calendar,expected(first,last,b));
 }
 const leap={...own,asOf:'2024-02-29T22:30:00.000Z'};
 const d=result('Сумма расходов за последние три календарных дня',leap);
 assert.equal(d.status,'proved_source');assert.deepEqual(d.calendar,expected('2024-02-28','2024-03-01',leap));
 const year={...own,asOf:'2027-01-01T10:00:00.000Z'};
 const y=result('Расходы за последние пять дней',year);assert.equal(y.status,'proved_source');assert.deepEqual(y.calendar,expected('2026-12-28','2027-01-01',year));
 for(const [basis,text,reason] of [
  [{...own,timezone:'No/Such_Zone'},'Сумма расходов сегодня','invalid_ledger_calendar'],
  [{...own,asOf:'2026-12-20T09:00:00Z'},'Сумма расходов сегодня','invalid_ledger_calendar'],
  [{...own,asOf:'2026-11-01T15:00:00.000Z',timezone:'America/Havana'},'Сумма расходов сегодня','ambiguous_ledger_calendar_boundary'],
  [{...own,asOf:'2011-12-30T12:00:00.000Z',timezone:'Pacific/Apia'},'Сумма расходов за последние 2 дня','ambiguous_ledger_calendar_boundary'],
 ] as const)assert.deepEqual(result(text,basis),{status:'unresolved',reason});
 for(const text of ['Сколько потратил вчера?','Расходы за прошлую неделю','Расходы за последние три полных месяца']){
  const q=source(text);assert.equal(bindRecognitionObservedExpenseSource(q,own,budget()).status,'unresolved');
  assert.equal(bindRecognitionLedgerQuery(q,own,budget()).status,'proven');
 }
});

test('whole-turn grammar refuses activity lists, different metrics, history, negation, filters and noncardinal/mixed shapes',()=>{
 for(const q of ['Покажи расходы сегодня','Сколько расходов сегодня?','Сколько было покупок сегодня?',
   'Список расходов на сегодня','Сколько осталось сегодня?','Сколько заработал за эту неделю?','Расходы на сегодня',
   'Средние расходы за текущую неделю','Сколько потратил за всю неделю по воскресенье включительно?',
   'Расходы за последние 7 рабочих дней','Расходы за прошедшие 3 дня','Расходы за 3 дня','Расходы за последние 3 месяца',
   'Расходы за последние 3 дня, не включая сегодня','Расходы за эту неделю или сегодня','Сколько потратил сегодня и вчера?',
   'Расходы за последние 0 дней','Расходы за последние 3661 день','Расходы за последние 9999 дней','Расходы за последние 2 день',
   'Расходы за последние −3 дня','Расходы за последние +3 дня','Расходы за последние 3,0 дня','Расходы за последние 3.0 дня',
   'Расходы за последние 1/2 дня','Расходы за последние 2–3 дня','Расходы за последние два три дня',
   'Расходы за последние полтора дня','Расходы за последние полтысячи дней',
   'Расходы за последние три целых ноль десятых дня','Расходы за последние 3 тысячи дней',
   'Сумма расходов «сегодня»','Сумма расходов (сегодня)','Расходы только по карте сегодня','Расходы за эту неделю по категориям',
   'Вычисли расходы сегодня без возвратов','Не считай расходы сегодня','А теперь сколько потратил сегодня?',
   'Сколько потратил сегодня? Ещё открой операции','Расходы сегодня покажи списком',
 ])assert.equal(result(q).status,'unresolved',q);
});

test('proof is exact server-issued catalog source and basis, not portable JSON or authorization to compute',()=>{
 const q='Сколько потратил сегодня?',s=source(q);
 const a=bindRecognitionObservedExpenseSource(s,own,budget());assert.equal(a.status,'proved_source');
 assert.ok(isIssuedRecognitionObservedExpenseSource(a,s,own));
 assert.equal(isIssuedRecognitionObservedExpenseSource(structuredClone(a),s,own),false);
 assert.equal(isIssuedRecognitionObservedExpenseSource(a,source(q,own,undefined,'different'),own),false);
 assert.equal(isIssuedRecognitionObservedExpenseSource(a,source(q),own),false);
 const revisions:JsonObject[]=[{dataRevision:'1'},{asOf:'2026-12-20T09:00:00.001Z'},{timezone:'UTC'},{globalRevision:8},
  {ownerId:'foreign'},{generation:'other'},{chatEpoch:'other'},{globalScope:'restricted'},{erasureRevision:'1'}];
 for(const revision of revisions)
  assert.equal(bindRecognitionObservedExpenseSource(s,{...own,...revision},budget()).status,'unresolved');
 const retro:JsonObject={...own,globalRevision:0};delete retro.globalSnapshotDigest;delete retro.globalScope;
 for(const b of [retro,{...own,globalScope:'restricted'},{...own,checkpointHead:'deferred-head'},
   {...own,checkpointMac:'prior-answer'},{...own,erasureRevision:null},{...own,globalSnapshotDigest:'not-a-digest'}])
  assert.equal(result(q,b).status,'unresolved');
 const synthetic=issueRecognitionExtractionSource(frame(q,own),q,{basisDigest:recognitionDigest(own),entities:[],complete:true},budget());
 assert.equal(synthetic.status,'issued');assert.equal(bindRecognitionObservedExpenseSource(synthetic.source,own,budget()).status,'unresolved');
 assert.equal(bindRecognitionObservedExpenseSource(source(q,own,'Сегодня'),own,budget()).status,'unresolved');
 assert.equal(bindRecognitionObservedExpenseSource(structuredClone(s),own,budget()).status,'unresolved');
 assert.deepEqual(bindRecognitionObservedExpenseSource(s,own,budget(1)),{status:'unresolved',reason:'work_limit'});
 retireRecognitionExtractionSource(s);assert.equal(isIssuedRecognitionObservedExpenseSource(a,s,own),false);
 assert.equal(bindRecognitionObservedExpenseSource(s,own,budget()).status,'unresolved');
});

test('B080 public fixture compared at all 28 turns; source-only bindings do not rewrite or pass the closed monetary oracle',()=>{
 type Fixture=Readonly<{scenarios:readonly {id:string;turns:readonly {text:string;calendarOracle:{period:string;metric:string}}[]}[]}>;
 const fixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-calendar.json',import.meta.url),'utf8')) as Fixture;
 const sourceOnly=new Set(['current-week-conversational','current-week-structural','current-week-boundary',
  'rolling-days-conversational','rolling-days-structural','day-pair-conversational','day-pair-structural','day-pair-boundary']);
 const ambiguousDisplay=new Set(['current-week-baseline','rolling-days-baseline','rolling-days-boundary','day-pair-baseline']);
 const totals={sourceOnly:0,unprovedOpen:0,outside:0};
 for(const dialog of fixture.scenarios)for(const t of dialog.turns){
  const {period,metric}=t.calendarOracle;
  const role=metric!=='expenses'?null:period==='today'?'today':period==='current_week'?'this_week':period==='last_90_days'?'last_days':null;
  const s=source(t.text),got=bindRecognitionObservedExpenseSource(s,own,budget());
  if(role&&sourceOnly.has(dialog.id)){
   assert.equal(got.status,'proved_source',t.text);assert.equal(got.period.kind,role,t.text);
   assert.equal(got.calendar.from,role==='today'?'2026-12-20':role==='this_week'?'2026-12-14':'2026-09-22');
   assert.equal(got.calendar.through,'2026-12-20');totals.sourceOnly++;
  }else{
   if(role){assert.ok(ambiguousDisplay.has(dialog.id),dialog.id);totals.unprovedOpen++;}else totals.outside++;
   assert.equal(got.status,'unresolved',t.text);
  }
  if(role)assert.equal(bindRecognitionLedgerQuery(s,own,budget()).status,'unresolved','never becomes a closed ledger plan');
 }
 assert.deepEqual(totals,{sourceOnly:8,unprovedOpen:4,outside:16});
});
