import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionQuarterCoverage,isIssuedRecognitionQuarterCoverage,quarterWindows} from '../src/analyzer-recognition-quarter-coverage.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'owner',generation:'generation',chatId:'chat',chatEpoch:'epoch',accessRevision:'0',dataRevision:'0',
 globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:recognitionDigest({}),timezone:'Europe/Moscow',asOf:'2026-12-15T10:00:00.000Z',
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const issued=(text:string,context=basis)=>{
 const frame={requestId:'same-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(context)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 assert.equal(s.status,'issued');return s.source;
};
test('quarter windows are disjoint civil partitions and never label a clipped edge complete',()=>{
 assert.deepEqual(quarterWindows({start:'2025-11-17',end:'2026-07-14'}),[
  {key:'2025 Q4',complete:false,period:{start:'2025-11-17',end:'2026-01-01'}},
  {key:'2026 Q1',complete:true,period:{start:'2026-01-01',end:'2026-04-01'}},
  {key:'2026 Q2',complete:true,period:{start:'2026-04-01',end:'2026-07-01'}},
  {key:'2026 Q3',complete:false,period:{start:'2026-07-01',end:'2026-07-14'}},
 ]);
 assert.equal(quarterWindows({start:'2010-01-01',end:'2020-01-01'})?.length,40);
 assert.equal(quarterWindows({start:'2009-12-31',end:'2020-01-01'}),null);
 assert.equal(quarterWindows({start:'2025-02-29',end:'2025-04-01'}),null);
 assert.equal(quarterWindows({start:'2026-06-30',end:'2026-06-30'}),null);
});
test('quarter metric, bucket and proof of gaps consume an independent original closed period',()=>{
 for(const [text,start,end,count] of [
  ['Покажи расходы по кварталам с покрытием выписками с 2025-01-01 по 2026-11-30','2025-01-01','2026-12-01',8],
  ['Разбей расходы по кварталам и укажи пробелы с 2026-07-01 по 2026-11-30','2026-07-01','2026-12-01',2],
  ['Сравни квартальные расходы с проверкой покрытия с 2026-10-01 по 2026-10-31','2026-10-01','2026-11-01',1],
  ['Покажи расходы по кварталам с учётом полноты данных с 2025-01-01 по 2025-12-31','2025-01-01','2026-01-01',4],
  ['ПОСЧИТАЙ траты по кварталам с учётом полноты данных с 1 января по 31 марта 2024.','2024-01-01','2024-04-01',1],
 ] as const){
  const source=issued(text),proof=bindRecognitionQuarterCoverage(source,basis,budget());assert.ok(proof,text);
  assert.deepEqual(proof.period,{start,end});assert.equal(proof.quarters.length,count);
  assert.equal(proof.node.operation,'quarter_coverage');
  assert.deepEqual(proof.node.requestedOutputs,['result.display']);
  assert.ok(proof.obligations.every(o=>o.end>o.start&&text.slice(o.start,o.end)));
  const copy={...proof};assert.equal(isIssuedRecognitionQuarterCoverage(copy,source),false);
  retireRecognitionExtractionSource(source);assert.equal(isIssuedRecognitionQuarterCoverage(proof,source),false);
 }
});
test('quarter proof refuses missing explicit period, hidden global/previous scopes, future data and alternate metrics',()=>{
 for(const text of ['Покажи расходы по кварталам с покрытием выписками за декабрь 2026',
  'Покажи доходы по кварталам с покрытием выписками с 2023-01-01 по 2023-03-31',
  'Покажи расходы по кварталам с покрытием выписками с 2023-01-01 по 2023-03-31 только по Т-Банку',
  'Разбей расходы по кварталам и укажи пробелы с 2010-01-01 по 2023-12-31',
  'Покажи расходы по кварталам с покрытием выписками за следующий месяц',
  'Покажи расходы по кварталам с 2023-01-01 по 2023-03-31',
  'Покажи расходы по кварталам с покрытием выписками с 2023-01-01 по 2023-03-31 или май 2023',
  'Покажи расходы по кварталам с покрытием выписками за октябрь',
  'Если есть пробелы с 2023-01-01 по 2023-03-31, исправь выписки']){
  assert.equal(bindRecognitionQuarterCoverage(issued(text),basis,budget()),null,text);
 }
 const text='Покажи расходы по кварталам с покрытием выписками с 2023-01-01 по 2023-03-31';
 for(const context of [{...basis,checkpointHead:'previous',checkpointMac:'mac'},{...basis,globalScope:'filtered'}]){
  assert.equal(bindRecognitionQuarterCoverage(issued(text,context),context,budget()),null);
 }
 const skipped={...basis,timezone:'Pacific/Apia'},period='Покажи расходы по кварталам с покрытием выписками с 2011-12-29 по 2012-01-02';
 assert.equal(bindRecognitionQuarterCoverage(issued(period,skipped),skipped,budget()),null);
});
