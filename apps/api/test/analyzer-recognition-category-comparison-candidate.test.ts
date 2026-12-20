import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareCompleteRecognitionCategoryPartitions} from '../src/analyzer-recognition-category-comparison-evidence.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {inspectCandidateCategoryComparison,proveCategoryComparisonCandidate} from './recognition-category-comparison-candidate.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={ownerId:'synthetic',chatId:'one',chatEpoch:'first',generation:'gen',accessRevision:'0',dataRevision:'0',
 globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null,
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
const original='Сравни расходы по категориям за январь 2024 года и за март 2024 года.';
function issue(text:string,b:JsonObject=basis){
 const frame={requestId:'category-comparison-candidate',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
 assert.equal(result.status,'issued');return result.source;
}

test('two explicitly addressed category windows retain a fixed comparison direction and never claim history or ambiguous dates',async()=>{
 for(const [text,shape] of [
  [original,['2024-01-01','2024-03-01']],
  ['Сопоставь расходы по категориям за январь 2024 года относительно периода с 2024-03-01 по 2024-03-31!',['2024-03-01','2024-01-01']],
  ['Сравни доходы по категориям за январь 2024 и за март 2024',['2024-01-01','2024-03-01']],
 ] as const){
  const source=issue(text),proof=proveCategoryComparisonCandidate(source,basis,budget());assert.ok(proof,text);
  assert.deepEqual(proof.nodes.map(n=>((n.conditions?.rows as JsonObject).value as JsonObject).start),shape);
  assert.ok(proof.nodes.every(n=>n.visible&&n.proof==='true'&&n.parameters?.['analysis.grouping']==='category'));
  const deny=async():Promise<never>=>{assert.fail('preflight should not obtain any private access');};
  const context={basis,within:deny,readRecognitionExtraction:deny,readExactLedgerCalendar:deny};
  assert.equal(await inspectCandidateCategoryComparison(structuredClone(proof),source,context,budget()),null);
  assert.equal(await inspectCandidateCategoryComparison(proof,issue(text),context,budget()),null);
  assert.equal(await inspectCandidateCategoryComparison(proof,source,{...context,basis:{...basis,ownerId:'other'}},budget()),null);
  retireRecognitionExtractionSource(source);
  assert.equal(await inspectCandidateCategoryComparison(proof,source,context,budget()),null);
 }
 for(const text of [
  original.replace('январь 2024 года','январь'),original.replace('март 2024 года','март'),
  original.replace('март 2024 года','январь 2024 года'),original.replace('март 2024 года','с 2024-01-03 по 2024-02-02'),
  original.replace('по категориям','по магазинам'),original.replace('за март 2024 года','доходы за март 2024 года'),
  original.replace('расходы','расходы по Т-Банку'),original.replace('расходы','валовые расходы'),
  original.replace('и за март 2024 года','и за март 2024 года в процентах'),
  original.replace('и за март 2024 года','и за март 2024 года и за май 2024 года'),
  'Сравни два последних месяца из нашего разговора по категориям.',original+' Измени категории.',
 ])assert.equal(proveCategoryComparisonCandidate(issue(text),basis,budget()),null,text);
 assert.equal(proveCategoryComparisonCandidate(issue(original),basis,budget(3)),null);
});
const id=(n:number)=>'06ed37b4-0096-44af-9f65-23456789000'+n;
const cell=(idNumber:number,label:string,amountMinor:string)=>({key:id(idNumber),label,amountMinor});
const base={metric:'expenses' as const,window:{from:'2024-01-01',through:'2024-01-31'},
 totalMinor:'110000',rows:[cell(1,'Общая категория','50000'),cell(2,'Только январь','60000')]};
const march={metric:'expenses' as const,window:{from:'2024-03-01',through:'2024-03-31'},
 totalMinor:'100000',rows:[cell(1,'Общая категория','80000'),cell(3,'Только март','20000')]};

test('private stable keys isolate true category deltas, certified absence and caption collisions',()=>{
 const comparison=compareCompleteRecognitionCategoryPartitions(base,march,budget());assert.ok(comparison);
 assert.equal(comparison.totalDifferenceMinor,'-10000');
 assert.deepEqual(comparison.rows,[
  {label:'Общая категория',baseMinor:'50000',currentMinor:'80000',differenceMinor:'30000'},
  {label:'Только март',baseMinor:'0',currentMinor:'20000',differenceMinor:'20000'},
  {label:'Только январь',baseMinor:'60000',currentMinor:'0',differenceMinor:'-60000'},
 ]);
 assert.doesNotMatch(JSON.stringify(comparison),/06ed37b4|percent|percentage|ref/iu);
 for(const wrong of [
  {...march,rows:[cell(4,'Общая категория','80000'),march.rows[1]!]},
  {...march,rows:[cell(1,'Переименовано','80000'),march.rows[1]!]},
  {...march,rows:[march.rows[0]!,cell(1,'Другое имя','20000')]},
  {...march,metric:'income' as const},{...march,totalMinor:'100001'},
  {...march,window:{from:'2024-01-30',through:'2024-03-31'}},{...march,window:{from:'2024-02-30',through:'2024-03-31'}},
 ])assert.equal(compareCompleteRecognitionCategoryPartitions(base,wrong,budget()),null);
 const zero={...base,totalMinor:'0',rows:[]};
 const compared=compareCompleteRecognitionCategoryPartitions(zero,march,budget());assert.ok(compared);
 assert.ok(compared.rows.every(r=>r.baseMinor==='0'&&r.currentMinor===r.differenceMinor));
 assert.equal(compareCompleteRecognitionCategoryPartitions({...base,rows:Array.from({length:51},(_,i)=>cell(i,'x','1'))},march,budget()),null);
});
