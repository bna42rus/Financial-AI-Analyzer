import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {candidateReadDialogueSupported,publicCandidateDialogueLane,selectedPublicReadDialogues,candidateDiagnosticSupported,selectedPublicCandidates,candidateFreshTopicPercentSupported} from './recognition-public-10a-candidate-input.ts';
import {literalPercentDiagnosticLane,publicCandidateLiteralPercent,freshTopicPercentDiagnosticLane,publicCandidateFreshTopicPercent} from './recognition-public-10a-candidate-percent.ts';
import {parsePublicCandidateArguments} from '../../../scripts/run-recognition-public-candidate.mjs';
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
