import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindDraftSourcedSavings,inspectDraftSourcedSavings} from './recognition-sourced-savings-alternatives-candidate.ts';

const work=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis:JsonObject={ownerId:'synthetic',chatId:'one',chatEpoch:'first',generation:'gen',accessRevision:'0',dataRevision:'0',erasureRevision:'0',
 globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null,
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,certificate:recognitionDigest(null),
 asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
const initial='Рассчитай сумму расходов за январь 2024 года';
const relation='база из результата: итог отчёта';
const rest='; первый процент: 12,5%; второй процент: 0%; третий процент: 40%; область: вся сумма условно';
const question=initial+'; затем сравни три независимых варианта экономии: '+relation+rest;
function issue(text:string,b:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:'sourced-savings-draft',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},work());
 assert.equal(source.status,'issued');return source.source;
}

test('draft has one historical expense source and three independently labelled hypothetical rates, never an amount literal',async()=>{
 for(const q of [question, 'Подсчитай сумму трат с 2024-01-01 по 2024-01-31; потом сопоставь три отдельных сценария экономии: '+
  'исходная сумма из результата: итог отчёта; третий процент 40%; область: вся исходная сумма только условно; второй процент 0%; первый процент 12,50%']){
  const source=issue(q),candidate=bindDraftSourcedSavings(source,basis,work());assert.ok(candidate,q);
  assert.deepEqual(candidate.baseline,{start:'2024-01-01',end:'2024-02-01'});
  assert.equal(candidate.scope,'whole_historical_total_as_hypothesis');
  assert.equal(candidate.semantic.tasks[0]?.emit,false);
  const next=candidate.semantic.tasks[1]!;
  assert.equal(next.operation,'savings_alternatives');
  assert.deepEqual(next.parameters,{'scenario.base':{ref:'expense-base',output:'report.total'},'budget.alternativePercent':['12.5','0','40']});
  assert.deepEqual(candidate.orderedRates.map(x=>[x.index,x.rate]),[[0,'12.5'],[1,'0'],[2,'40']]);
  assert.equal(q.slice(candidate.output.start,candidate.output.end),'итог отчёта');
  assert.match(q.slice(candidate.assumption.start,candidate.assumption.end),/условно/u);
  assert.equal(bindRecognitionCalculatorQuery(source,basis,work()).status,'unresolved');
  const refuse=async():Promise<never>=>assert.fail('an unissued candidate must not read any data');
  const context={basis,within:refuse,readRecognitionExtraction:refuse,readExactLedgerCalendar:refuse};
  assert.equal(await inspectDraftSourcedSavings(structuredClone(candidate),source,context,work()),null);
  assert.equal(await inspectDraftSourcedSavings(candidate,issue(q),context,work()),null);
  assert.equal(await inspectDraftSourcedSavings(candidate,source,{...context,basis:{...basis,dataRevision:'1'}},work()),null);
  retireRecognitionExtractionSource(source);
  assert.equal(await inspectDraftSourcedSavings(candidate,source,context,work()),null);
 }
});

test('draft refuses altered scope, unowned or future period, and rates that can reorder, multiply, default or mutate',()=>{
 for(const q of [question.replace('январь 2024 года','январь'),question.replace('январь 2024 года','январь 2027 года'),
  question.replace('расходов','доходов'),question.replace('расходов','расходов по Т-Банку'),
  question.replace('расходов','расходов по категориям'),question.replace('итог отчёта','среднее за месяц'),
  question.replace(relation,'база 10 000 рублей'),question.replace(relation,'база из прошлого отчёта'),
  question.replace('вся сумма условно','без защищённых трат'),question.replace('вся сумма условно','будь реалистичным'),
  question.replace('; область: вся сумма условно',''),question+'; сохрани бюджет',question+'; сложи экономию',
  question.replace('три независимых','три последовательных'),question.replace('три независимых','два независимых'),
  question.replace('второй процент','первый процент'),question.replace('40%','12,50%'),question.replace('40%','100,01%'),
  question.replace('40%','15–40%'),question.replace('40%','40% годовых'),question.replace('0%','минус 0%'),
  question.replace('40%','40'),question.replace('40%','примерно 40%'),question.replace('январь 2024 года','«январь 2024 года»'),
 ])assert.equal(bindDraftSourcedSavings(issue(q),basis,work()),null,q);
 for(const b of [{...basis,checkpointHead:'previous',checkpointMac:'f'.repeat(64)},
  {...basis,globalScope:'restricted'},{...basis,certificate:'f'.repeat(64)}])
  assert.equal(bindDraftSourcedSavings(issue(question,b),b,work()),null);
 assert.equal(bindDraftSourcedSavings(issue(question,basis,[{name:'отчёта',id:'account-shadow',role:'account'}]),basis,work()),null);
 assert.equal(bindDraftSourcedSavings(issue(question),basis,work(1)),null);
});

test('independent registered literal scenario preserves absolute alternatives, shared base, rounding and boundaries',()=>{
 // A separate authored literal, not a ledger value or a replacement for the held Ref.
 const actual=invokeRecognitionCalculator('exec:compute:savings:savings_alternatives','registered',{
  'scenario.base':'100007','budget.alternativePercent':['0','12.5','100']},work());
 assert.equal(actual.kind,'savings_alternatives');
 assert.deepEqual(actual.metrics.map(x=>[x.metricId,x.value]),[
  ['base','100007'],['percent_1','0'],['saving_1','0'],['remaining_1','100007'],
  ['percent_2','1250'],['saving_2','12501'],['remaining_2','87506'],
  ['percent_3','10000'],['saving_3','100007'],['remaining_3','0'],
 ]);
 assert.ok(actual.assumptions.some(x=>x.includes('не складываются')));
 assert.ok(actual.assumptions.some(x=>x.includes('защищённые расходы')));
});
