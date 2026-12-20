import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {candidateReadDialogueSupported,publicCandidateDialogueLane,selectedPublicReadDialogues,candidateDiagnosticSupported,selectedPublicCandidates,candidateFreshTopicPercentSupported,candidateClosedExpenseOpeningSupported,selectedPublicClosedExpenseOpenings} from './recognition-public-10a-candidate-input.ts';
import {literalPercentDiagnosticLane,publicCandidateLiteralPercent,freshTopicPercentDiagnosticLane,publicCandidateFreshTopicPercent} from './recognition-public-10a-candidate-percent.ts';
import {publicCandidateArchiveClosedExpense,publicCandidateClosedExpenseWindow,inspectPublicCandidateClosedExpense} from './recognition-public-10a-closed-window.ts';
import type {CandidateInput} from './recognition-public-10a-candidate-input.ts';
import {matchesPublicCandidateClosedWindowReport,parsePublicCandidateArguments} from '../../../scripts/run-recognition-public-candidate.mjs';
test('only fixed single-turn public diagnostic excerpts cannot be relabelled to alternate dataset',()=>{
 assert.equal(candidateDiagnosticSupported('CAN-O01-02-1'),true);
 for(const id of ['CAN-D01-02-1','CAN-O01-02-3','CAN-O03-01-1','CAN-O10-01-1','open-unknown'])assert.equal(candidateDiagnosticSupported(id),false);
 const rows=[{id:'CAN-O01-02-1',dataset:'candidate-1' as const,family:1,turns:['frozen'],lane:'LOCAL_HTTP_DIAGNOSTIC_ONLY'},
  {id:'CAN-O01-02-2',dataset:'candidate-2' as const,family:1,turns:['frozen'],lane:'LOCAL_HTTP_DIAGNOSTIC_ONLY'}];
 const input={datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],cases:rows,factSources:{}};
 assert.deepEqual(selectedPublicCandidates(input,'candidate-1',['CAN-O01-02-1']),[rows[0]]);
 for(const ids of [['CAN-O01-02-2'],['CAN-O01-02-1','CAN-O01-02-1'],['CAN-O10-01-1'],[]])
   assert.throws(()=>selectedPublicCandidates(input,'candidate-1',ids),/INPUT_CHANGED/u);
});
test('candidate operator does not accept a URL, relative archive, more than seven rows, clock, output or extra commands',()=>{
 const sha='a'.repeat(40),ok=['--observe','--package','/tmp/approved.zip',sha,'--dataset=candidate-1','CAN-O01-02-1'];
 assert.deepEqual(parsePublicCandidateArguments(ok)?.rest,ok.slice(3));
 for(const argv of [[...ok,'--clock=2026-12-17T09:00:00Z'],[...ok,'CAN-O01-02-1'],ok.map(a=>a.replace('/tmp/approved.zip','./relative.zip')),
  ok.map(a=>a.replace('/tmp/approved.zip','https://invalid.test/archive.zip')),ok.map(a=>a.replace('candidate-1','credit_ledger')),
  ok.map(a=>a.replace('CAN-O01-02-1','CAN-D01-02-1')),['--inventory','--package','/tmp/approved.zip','--emit-expectations']])
   assert.throws(()=>parsePublicCandidateArguments(argv),/USAGE/u);
});

test('literal percentage diagnostic admits complete source text, not an ID, expectation or omitted context',()=>{
 const literal='Рассчитай 17% от 23001 рубля.';
 assert.deepEqual(publicCandidateLiteralPercent(literal),{percent:'17',rubles:'23001',baseMinor:'2300100',shareMinor:'391017'});
 assert.equal(publicCandidateLiteralPercent('Посчитай 0% от 0 рублей')?.shareMinor,'0');
 assert.equal(publicCandidateLiteralPercent('Посчитай 100% от 9999999999999 рублей')?.shareMinor,'999999999999900');
 for(const bad of [
  'Посчитай 101% от 100 рублей','Посчитай -1% от 100 рублей','Посчитай 10% от 100','Посчитай 10% от 100 USD',
  'Посчитай 10% от 100 рублей в месяц','Посчитай 10% от 100 рублей. Установи лимит.',
  'Посчитай 10% от расходов','Теперь новый вопрос: 10% от 9000 ₽.','Не используй нейросеть. 10% от 10000 ₽.',
  'Посчитай 10% от 100 рублей\n',
 ])assert.equal(publicCandidateLiteralPercent(bad),null,bad);
 const row={id:'CAN-O05-06-1',dataset:'candidate-1' as const,family:5,turns:[literal],lane:literalPercentDiagnosticLane};
 const input={datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],cases:[row],factSources:{}};
 assert.deepEqual(selectedPublicCandidates(input,'candidate-1',[row.id]),[row]);
 for(const rejected of [{...row,turns:['неподдержанный источник']},{...row,turns:[literal,literal]},
  {...row,lane:'HOLD_OUTCOME_FACT_AND_EFFECT_ORACLE'},{...row,dataset:'candidate-2' as const}]){
  assert.throws(()=>selectedPublicCandidates({...input,cases:[rejected]},'candidate-1',[row.id]),/INPUT_CHANGED/u);
 }
});

test('candidate batches keep one transport without changing either homogeneous lane',()=>{
 const dataset='candidate-1' as const;
 const legacy=(id:string)=>({id,dataset,family:1,turns:['frozen legacy'],lane:'LOCAL_HTTP_DIAGNOSTIC_ONLY'});
 const literal=(id:string)=>({id,dataset,family:5,turns:['Посчитай 15% от 2000 рублей.'],lane:literalPercentDiagnosticLane});
 const [legacyA,legacyB]=[legacy('CAN-O01-02-1'),legacy('CAN-O02-01-1')];
 const [tcpA,tcpB]=[literal('CAN-O05-05-1'),literal('CAN-O05-06-1')];
 const other={...tcpB,id:'CAN-O05-05-2',dataset:'candidate-2' as const};
 const input={datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],cases:[legacyA,legacyB,tcpA,tcpB,other],factSources:{}};
 assert.deepEqual(selectedPublicCandidates(input,dataset,[legacyA.id,legacyB.id]),[legacyA,legacyB]);
 assert.deepEqual(selectedPublicCandidates(input,dataset,[tcpA.id,tcpB.id]),[tcpA,tcpB]);
 for(const ids of [[legacyA.id,tcpA.id],[tcpA.id,legacyA.id],[legacyA.id,legacyB.id,tcpA.id]])
  assert.throws(()=>selectedPublicCandidates(input,dataset,ids),/^Error: MIXED_TRANSPORT$/u);
 assert.throws(()=>selectedPublicCandidates(input,dataset,[tcpA.id,other.id]),/INPUT_CHANGED/u);
});

test('read-dialogue operator keeps frozen corpus, sequence and single dataset, not an arbitrary supplied four-turn script',()=>{
 const ids=['CAN-D07-01-1','CAN-D07-02-1','CAN-D07-03-1'];
 assert.ok([...ids,'CAN-D05-03-1'].every(candidateReadDialogueSupported));
 assert.equal(candidateReadDialogueSupported('CAN-D05-02-1'),false);
 for(const id of ['CAN-D07-04-1','CAN-D09-01-1','CAN-O07-01-1','CAN-D07-01-3','CAN-D07-01-1\n'])assert.equal(candidateReadDialogueSupported(id),false);
 const ok=['--observe-dialogue','--package','/tmp/approved.zip','a'.repeat(40),'--dataset=candidate-1',...ids];
 assert.deepEqual(parsePublicCandidateArguments(ok)?.rest,ok.slice(3));
 for(const id of ['CAN-D09-01-1','CAN-O07-01-1','--clock','CAN-D07-01-1']){
  assert.throws(()=>parsePublicCandidateArguments([...ok.slice(0,-1),id]),/USAGE/u);
 }
 const forged={cases:[{id:ids[0]!,dataset:'candidate-1' as const,family:7,turns:['fake1','fake2','fake3','fake4'],lane:publicCandidateDialogueLane}],
  datasets:{} as Parameters<typeof selectedPublicReadDialogues>[0]['datasets'],factSources:{}};
 assert.throws(()=>selectedPublicReadDialogues(forged,'candidate-1',[ids[0]!]),/INPUT_CHANGED/u);
});

test('fresh whole literal is a separate pinned archive lane, never permission to copy a parent or alter the frozen request',()=>{
 const text='Теперь новый вопрос: 10% от 9000 ₽.';
 assert.deepEqual(publicCandidateFreshTopicPercent(text),{prefixEnd:'Теперь новый вопрос: '.length,percent:'10',rubles:'9000',
  baseMinor:'900000',shareMinor:'90000'});
 assert.equal(publicCandidateFreshTopicPercent('Другая тема: Вычисли 17% от 23001 рубля.')?.shareMinor,'391017');
 for(const bad of [
  'Теперь 10% от 9000 ₽.', 'Не новый вопрос: 10% от 9000 ₽.', 'Новый вопрос: 10% от доходов.',
  'Новый вопрос: 10% от той же суммы.', 'Новый вопрос: 10% от 9000 USD.', 'Новый вопрос: 101% от 9000 ₽.',
  'Новый вопрос: 10% от 9000 ₽. Сохрани.', 'Новый вопрос: 10% от 9000 ₽\n',
 ])assert.equal(publicCandidateFreshTopicPercent(bad),null,bad);
 const candidate={id:'CAN-O07-06-1',family:7,dataset:'candidate-1' as const,turns:[{text,expect:{facts:{},sideEffects:[]}}]};
 assert.equal(candidateFreshTopicPercentSupported('cases',candidate),true);
 assert.equal(candidateFreshTopicPercentSupported('dialogues',candidate),false);
 assert.equal(candidateFreshTopicPercentSupported('cases',{...candidate,id:'CAN-D07-06-1'}),false);
 assert.equal(candidateFreshTopicPercentSupported('cases',{...candidate,turns:[{text,expect:{facts:{},sideEffects:['budget']}}]}),false);
 assert.equal(candidateFreshTopicPercentSupported('cases',{...candidate,turns:[{text,expect:{facts:{}}}]}),false);
 const row={...candidate,turns:[text],lane:freshTopicPercentDiagnosticLane};
 const forged={cases:[row],datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],factSources:{}};
 assert.throws(()=>selectedPublicCandidates(forged,'candidate-1',[row.id]),/INPUT_CHANGED/u);
});

const closedClock='2026-12-17T12:00:00+03:00',zone='Europe/Moscow';
const closedQuestion='С 2 по 6 октября включительно: сколько потратила?';
const closedFixture={
 clock:closedClock,timezone:zone,currency:'RUB',coverage:['2026-10-01/2026-11-30'],accounts:{S:'one',T:'two'},
 initialBalance:'unknown',rows:[
  {id:'owned',day:'2026-10-03',bank:'T',category:'food',signedRubles:-273,role:'expense'},
  {id:'later',day:'2026-11-15',bank:'T',category:'food',signedRubles:11,role:'refund'},
 ],links:{transfer:['unrelated-a','unrelated-b'],refund:{later:'owned'}},
 otherOwnerRows:[{id:'foreign',day:'2026-10-03',bank:'T',category:'food',signedRubles:-99999,role:'expense'}],
} as const satisfies CandidateInput;

test('closed day-range preflight resolves both clocks independently and refuses any current, incomplete, or altered range',()=>{
 const window={from:'2026-10-02',through:'2026-10-06',exclusiveEnd:'2026-10-07'};
 assert.deepEqual(publicCandidateClosedExpenseWindow(closedQuestion,closedClock,zone),window);
 assert.deepEqual(publicCandidateClosedExpenseWindow(closedQuestion,'2026-12-21T11:27:31.123Z',zone),window);
 assert.deepEqual(publicCandidateClosedExpenseWindow('Расходы с 7 по 14 августа включительно.','2026-07-01T04:30:27Z',zone),
  {from:'2025-08-07',through:'2025-08-14',exclusiveEnd:'2025-08-15'});
 assert.ok(publicCandidateClosedExpenseWindow('Расходы с 29 по 29 февраля включительно.','2024-03-01T00:00:00+03:00',zone));
 for(const [text,clock,timezone] of [
  [closedQuestion,closedClock,'Etc/UTC'],[closedQuestion,'2026-10-05T21:59:59+03:00',zone],
  [closedQuestion,'2026-12-17T24:00:00+03:00',zone],[closedQuestion,'2026-02-30T12:00:00+03:00',zone],
  ['Расходы с 29 по 29 февраля включительно.','2026-03-01T00:00:00+03:00',zone],
  ['Расходы с 6 по 2 октября включительно.',closedClock,zone],[closedQuestion+' И по Сберу.',closedClock,zone],
  [closedQuestion+'\n',closedClock,zone],['Последние 30 дней, включая сегодня: все расходы.',closedClock,zone],
  ['Расходы за октябрь без продуктов.',closedClock,zone],
 ])assert.equal(publicCandidateClosedExpenseWindow(text!,clock!,timezone!),null);
});

test('pinned observed expense preflight uses only owned in-window debits and rejects a refund moved into scope',()=>{
 const expected=publicCandidateArchiveClosedExpense(closedQuestion,closedFixture);
 assert.deepEqual(expected,{window:{from:'2026-10-02',through:'2026-10-06',exclusiveEnd:'2026-10-07'},
  labels:['owned'],sum:'27300',laterRefunds:1});
 assert.equal(publicCandidateArchiveClosedExpense(closedQuestion,{...closedFixture,coverage:['2026-10-03/2026-11-30']}),null);
 assert.equal(publicCandidateArchiveClosedExpense(closedQuestion,{...closedFixture,rows:[closedFixture.rows[0],
  {...closedFixture.rows[1],day:'2026-10-04'}]}),null);
 assert.equal(publicCandidateArchiveClosedExpense(closedQuestion,{...closedFixture,rows:[{...closedFixture.rows[0],signedRubles:0}]}),null);
 const onlyForeign={...closedFixture,rows:[]};
 assert.equal(publicCandidateArchiveClosedExpense(closedQuestion,onlyForeign),null,'foreign rows cannot substitute for a zero or missing own amount');
 const evidence=(clock:string)=>({request:{clock,timezone:zone},visibleResponse:{body:{}},stageJournal:{}}) as never;
 const inspect=(clock:string)=>inspectPublicCandidateClosedExpense(closedQuestion,closedFixture,evidence(clock),false,false,()=>undefined,()=>false);
 assert.equal(inspect('2027-12-18T12:00:00+03:00'),'RUNTIME_AND_ARCHIVE_WINDOW_DIFFERENT');
 assert.equal(inspect('2026-12-19T12:00:00+03:00'),'SIGNED_OBSERVED_WINDOW_NOT_CAPTURED');
});

test('date-window operator cannot run an arbitrary dialogue, promoted archive fixture, cursor, or mixed dataset',()=>{
 const turn={text:closedQuestion,expect:{facts:{},sideEffects:[]}},row={id:'CAN-O03-03-1',family:3,dataset:'candidate-1' as const,turns:[turn]};
 assert.equal(candidateClosedExpenseOpeningSupported(row,closedFixture),true);
 assert.equal(candidateClosedExpenseOpeningSupported({...row,turns:[{...turn,expect:{facts:{},sideEffects:['budget']}}]},closedFixture),false);
 assert.equal(candidateClosedExpenseOpeningSupported({...row,id:'CAN-D03-03-1'},closedFixture),false);
 assert.equal(candidateClosedExpenseOpeningSupported({...row,id:'CAN-D03-03-1',turns:[turn,turn,turn,turn]},closedFixture),true);
 const forged={datasets:{'candidate-1':closedFixture,'candidate-2':closedFixture},factSources:{},
  cases:[{...row,turns:[closedQuestion],lane:'HOLD_FROZEN_CLOCK_AND_SOURCE'}]};
 assert.throws(()=>selectedPublicClosedExpenseOpenings(forged,'candidate-1',[row.id]),/INPUT_CHANGED/u);
 const argv=['--observe-closed-window','--package','/tmp/approved.zip','a'.repeat(40),'--dataset=candidate-1',row.id,'CAN-D03-03-1'];
 assert.deepEqual(parsePublicCandidateArguments(argv)?.rest,argv.slice(3));
 for(const bad of ['CAN-D02-01-1','--turn=3','--clock=2026-12-17','CAN-D03-03-1'])
  assert.throws(()=>parsePublicCandidateArguments([...argv,bad]),/USAGE/u);
});

test('closed window export cannot count a forged qualification, hold handoff, or private contributor field',()=>{
 const id='CAN-D03-03-1',dataset='candidate-1',outcome={caseId:id,turn:1,heldFollowUpTurns:3,
  closedExpenseEvidence:'SIGNED_OBSERVED_EXPENSES_NOT_GRADED',usesArchivedClock:false,httpStatus:200,status:'LOCAL_ROUTE_CAPTURED_NOT_GRADED',
  publicationBound:true,sourceClockMatched:false,structuralEvidenceCaptured:true,executionCaptured:true,contributorEvidence:'ACTUAL_AUTHORIZED_ROWS_ONLY',
  contributorCount:1,financialTablesUnchanged:true,readEffectsCaptured:true,authenticatedReplay:true,unauthenticatedReplayDenied:true};
 const report={status:'CLOSED_EXPENSE_OPENING_DIAGNOSTIC_NOT_ACCEPTED',scope:'FIRST_TURN_ONLY',formalUse:'NONE',dataset,
  transport:'LOOPBACK_HTTP_TCP',model:'NOT_RUN',admission:'BLOCKED',paidCalls:0,grader:'NOT_RUN',exactClock:'NOT_ATTESTED',
  coverage:'ARCHIVED_INTERVAL_NOT_ATTESTED',workspaceRowsBound:true,foreignRowsExcludedByRls:true,outcomes:[outcome],admittedCases:1,
  observedTurns:1,verifiedObservedClosedExpenseTurns:1,heldFollowUpTurns:3};
 assert.equal(matchesPublicCandidateClosedWindowReport(report,dataset,[id]),true);
 for(const wrong of [
  {...outcome,turn:2},{...outcome,status:'PASS'},{...outcome,authenticatedReplay:false},{...outcome,unauthenticatedReplayDenied:false},
  {...outcome,contributorCount:0},{...outcome,caseId:'CAN-D03-03-2'},{...outcome,operationIds:['not for export']},
  {...outcome,closedExpenseEvidence:'SIGNED_OBSERVED_WINDOW_OR_ROWS_DISAGREE'}, {...outcome,usesArchivedClock:true},
 ])assert.equal(matchesPublicCandidateClosedWindowReport({...report,outcomes:[wrong]},dataset,[id]),false);
 assert.equal(matchesPublicCandidateClosedWindowReport({...report,grader:'PASS'},dataset,[id]),false);
 assert.equal(matchesPublicCandidateClosedWindowReport({...report,observedTurns:0},dataset,[id]),false);
});
