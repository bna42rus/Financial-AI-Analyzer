import {strict as assert} from 'node:assert';
import test from 'node:test';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {matchedCivilMonthPeriods} from '../../../packages/analyzer/src/civil-day-window.ts';
import {matchedMonthPeriods} from '../../../packages/analyzer/src/next/period.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionMatchedMonth,deriveMatchedMonthCalendar,halfOpenMatchedMonthRange,isIssuedRecognitionMatchedMonth,
 readMatchedMonthInput,sameMatchedMonthOperandDay} from '../src/analyzer-recognition-matched-month.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
const inclusive='Сопоставь траты за текущий неполный месяц с таким же количеством дней предыдущего месяца';
const complete='Сравни расходы за завершённые дни этого месяца с таким же числом дней прошлого месяца';
const base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
 checkpointHead:null,checkpointMac:null,timezone:'Europe/Moscow',asOf:'2025-03-31T12:00:00.000Z'};
function extraction(text:string,basis:JsonObject=base,entities:{id:string;name:string;role:string}[]=[]){
 const frame={requestId:'synthetic-matched-month',basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(text)};
 const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(x.status,'issued');return {source:x.source,frame};
}

test('matched civil arithmetic caps both windows at the previous month, including February/leap and January rollover',()=>{
 for(const [clock,days,current,previous] of [
  ['2025-03-31',28,'2025-03-28','2025-02-28'],
  ['2024-03-31',29,'2024-03-29','2024-02-29'],
  ['2026-01-17',17,'2026-01-17','2025-12-17'],
  ['2026-05-31',30,'2026-05-30','2026-04-30'],
  ['2024-02-29',29,'2024-02-29','2024-01-29'],
 ]) {
  const match=matchedCivilMonthPeriods(clock as string);
  assert.deepEqual(match,{days,current:{from:(current as string).slice(0,7)+'-01',through:current},base:{from:(previous as string).slice(0,7)+'-01',through:previous}});
  assert.deepEqual(matchedMonthPeriods(clock as string),{current:match?.current,base:match?.base});
 }
 assert.equal(matchedCivilMonthPeriods('2025-02-29'),null);
 assert.equal(matchedCivilMonthPeriods('2026-01-01','completed'),null);
 assert.equal(matchedCivilMonthPeriods('0001-01-09'),null);
 assert.equal(matchedCivilMonthPeriods('2024-03-30','completed')?.days,29);
});

test('one authorized anchor projects different civil days by timezone without shifting a row between compared operands',()=>{
 const clock='2024-03-31T22:30:00.000Z';
 assert.equal(deriveMatchedMonthCalendar({asOf:clock,timezone:'Europe/Moscow'},'inclusive')?.today,'2024-04-01');
 assert.equal(deriveMatchedMonthCalendar({asOf:clock,timezone:'America/New_York'},'inclusive')?.today,'2024-03-31');
 const p=matchedCivilMonthPeriods('2025-03-31')!;
 const periods=[p.current,p.base].map(halfOpenMatchedMonthRange);
 const edge=new Date('2025-02-28T22:30:00.000Z');
 const sourceDay=profileCalendar(edge,'UTC').currentDate, profileDay=profileCalendar(edge,'Europe/Moscow').currentDate;
 assert.equal(sourceDay,'2025-02-28');assert.equal(profileDay,'2025-03-01');
 assert.equal(periods.some(p=>sourceDay>=p.start&&sourceDay<p.end),true);
 assert.equal(periods.some(p=>profileDay>=p.start&&profileDay<p.end),true);
 assert.equal(sameMatchedMonthOperandDay(periods,sourceDay,profileDay),false);
 assert.equal(sameMatchedMonthOperandDay(periods,'2025-02-26','2025-02-27'),true);
});

test('registered custom comparison plan is one visible read calculation with both exact windows and one scope',async()=>{
 for(const [text,bank] of [[inclusive,undefined],[complete+'; только по Т-Банку','tbank']] as const){
  const {source,frame}=extraction(text);
  const proof=bindRecognitionMatchedMonth(source,base,budget());
  assert.equal(proof?.status,'proven',text);
  assert.equal(proof.calendar.current.through,'2025-03-28');assert.equal(proof.calendar.base.through,'2025-02-28');
  assert.equal(proof.query.comparison,'custom');
  assert.equal(proof.query.filter.bankId,bank);
  assert.deepEqual(proof.query.options?.comparisonPeriod,{from:'2025-02-01',through:'2025-02-28'});
  assert.deepEqual(proof.expectedTask.parameters,{'analysis.metric':'expenses','analysis.comparison':'custom',
    'analysis.comparisonPeriod':{start:'2025-02-01',end:'2025-03-01'}});
  const result=await compileRecognitionPlan({nodes:[proof.node],bindings:[],...frame,basis:base},
   {current:async()=>true,verifyNode:async()=>true,verifyBinding:async()=>false},budget());
  assert.ok(result.envelope);
  assert.equal(result.envelope.plan.steps.length,1);
  assert.deepEqual(result.envelope.plan.outputs,[{ref:'matched-civil-months',output:'result.display'}]);
  assert.equal(isIssuedRecognitionMatchedMonth(proof,source),true);
  assert.equal(isIssuedRecognitionMatchedMonth(structuredClone(proof),source),false);
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedRecognitionMatchedMonth(proof,source),false);
 }
});

test('unclosed day, no complete day, unknown prior scope and unsupported phrases never broaden a read',()=>{
 const mid={...base,asOf:'2026-12-20T12:00:00.000Z'},start={...base,asOf:'2026-12-01T12:00:00.000Z'};
 const parent={...base,checkpointHead:'head',checkpointMac:'checkpoint'};
 for(const [text,basis,reason] of [[inclusive,mid,'open_day'],[complete,start,'month_start'],[complete,parent,'unknown_prior_scope']] as const){
  const proof=bindRecognitionMatchedMonth(extraction(text,basis).source,basis,budget());
  assert.equal(proof?.status,'guide');assert.equal(proof.reason,reason);assert.ok(!('node'in proof));
 }
 for(const text of [
  'Сопоставь текущий неполный месяц с таким же количеством дней предыдущего месяца',
  complete+' без такси',complete+' по Сберу и Т-Банку',complete+' по категории «Продукты»',
  complete+' по счету «Карта»',complete+'. Спиши 100 рублей',complete+' и начисли комиссию',
  complete.replace('таким же','всем'),complete.replace('дней','недель'),
 ])assert.equal(readMatchedMonthInput(text),null,text);
 assert.equal(bindRecognitionMatchedMonth(extraction(complete,base,[{id:'collision',name:'Расходы',role:'account'}]).source,base,budget()),null);
});
