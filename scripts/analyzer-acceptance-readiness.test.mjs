import {test} from 'node:test';
import assert from 'node:assert/strict';
import {acceptanceReadiness,privateFixture} from './analyzer-acceptance-readiness.mjs';
const m={version:'cashneuro-analyzer-r11-acceptance/1',paidCalls:0,taskSlots:[{id:'A01-01/baseline',task:'A01-01',variant:'baseline'}],dialogs:[{id:'D01'}],standardQuestions:[{id:'S01'}],standardDialogs:[{id:'SD05'}],openExamples:[{id:'X01'}],publicFixtures:[]};
const s=(id,links,texts,variant='baseline')=>({id,links,variant,turns:texts.map(text=>({text}))});
const f=(scenarios,corpus='public_dev',dataSet='standard_ledger')=>({id:'f',sha256:'a'.repeat(64),corpus,dataSet,scenarios});
test('readiness never counts a single linked prompt as a completed dialogue or a public prompt as unseen',()=>{
 const pub=f([s('read',['A01-01','S01','D01','SD05'],['Траты?']),s('dialog',['SD05'],['Вклад','С капитализацией'])]);
 const hidden=f([s('overlap',['O001'],['Траты.'],'open'),s('same1',['O002'],['Новый вопрос'],'open'),s('same2',['O003'],['Новый вопрос!'],'open')],'independent_holdout');
 const r=acceptanceReadiness(m,[pub],[hidden]);
 assert.equal(r.status,'BLOCKED');assert.deepEqual(r.missingTaskSlots,[]);assert.deepEqual(r.standardMissing,[]);assert.deepEqual(r.standardDialogueMissing,['SD05']);
 assert.deepEqual(r.dialogueGaps,[{id:'D01',publicFull:0,unseenFull:0}]);assert.deepEqual(r.openMissing,['X01']);assert.equal(r.independent.candidateOpenCases,0);
 assert.ok(r.blockers.includes('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP'));assert.deepEqual(r.missingLiveDataSets,[]);assert.equal(r.stagingDatasetProvisioning,'NOT_VERIFIED');
});
test('full declared dialogue variants and unique open candidate do not establish independent review or paid admission',()=>{
 const pub=f([s('read',['A01-01','S01','X01'],['Вопрос']),s('dialog',['D01','SD05'],['А','Б','В','Г'])],'public_dev','empty_workspace');
 const hidden=f([s('hidden',['D01','O001'],['Д','Е','Ж','З'],'open')],'independent_holdout','empty_workspace');
 const r=acceptanceReadiness(m,[pub],[hidden]);
 assert.deepEqual(r.dialogueGaps,[]);assert.deepEqual(r.standardDialogueMissing,[]);assert.equal(r.independent.candidateOpenCases,1);assert.equal(r.independent.authorship,'NOT_VERIFIED');
 assert.equal(r.paidCalls,0);assert.ok(r.blockers.includes('INDEPENDENT_REVIEW_AND_OFFLINE_EVIDENCE_REQUIRED'));assert.equal(r.status,'BLOCKED');
 assert.throws(()=>acceptanceReadiness(m,[hidden]),/ACCEPTANCE_CORPUS_KIND_INVALID/);
});

test('complete technical oracles fill public obligations without becoming live or independent fixtures',()=>{
 const manifest={...m,dialogs:[{id:'D01',technical:[{coverage:'complete'}]}],openExamples:[
  {id:'X01',technical:[{coverage:'complete'}]},{id:'X02',technical:[{coverage:'partial'}]},
 ]};
 const report=acceptanceReadiness(manifest,[]);
 assert.deepEqual(report.publicFixtureOpenMissing,['X01','X02']);
 assert.deepEqual(report.mappedTechnicalOpen,['X01']);
 assert.deepEqual(report.openMissing,['X02']);
 assert.deepEqual(report.publicDialogueTechnical,['D01']);
 assert.deepEqual(report.publicDialogueMissing,[]);
 assert.deepEqual(report.dialogueGaps,[{id:'D01',publicFull:0,unseenFull:0}]);
 assert.equal(report.status,'BLOCKED');
});

test('authored public casebook cannot be relabelled as unseen even without executable fixtures',()=>{
 const book={taskCases:[{utterance:'Покажи мои расходы?'}],dialogues:[{turns:['А','Б','В','Г']}]};
 const hidden=f([s('task',['O001'],['Покажи мои расходы.'],'open'),s('dialog',['O002','D01'],['А','Б','В','Г'],'open'),s('fresh',['O003'],['Совсем другой запрос'],'open')],'independent_holdout');
 const r=acceptanceReadiness(m,[],[hidden],book);
 assert.equal(r.independent.candidateOpenCases,1);assert.equal(r.independent.uniqueUnseenCandidates,1);assert.ok(r.blockers.includes('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP'));
});

test('generated secret-seed cases never count as independently authored, including relabelled duplicates',()=>{
 const gen=f([s('fresh',['O001'],['Секретный вариант'],'open')],'generated_holdout');
 const hidden=f([s('copy',['O001'],['Секретный вариант'],'open')],'independent_holdout');
 const r=acceptanceReadiness(m,[],[gen,hidden]);assert.equal(r.generated.uniqueUnseenCandidates,1);assert.equal(r.independent.candidateOpenCases,0);assert.equal(r.generated.countsTowardIndependentFloor,false);
});

test('a known opening or complete dialogue with an appended turn is not fresh end-to-end evidence',()=>{
 const pub=f([s('read',['S01'],['Покажи расходы']),s('dialog',['D01'],['Вклад','С капитализацией','На год','Сколько получу'])]);
 const hidden=f([s('extension',['O001'],['Покажи расходы?','А за ноябрь'],'open'),s('longer',['O002'],['Вклад','С капитализацией','На год','Сколько получу','Теперь без'],'open'),s('shorter',['O003'],['Вклад','С капитализацией'],'open'),s('fresh',['O004'],['Сколько стоит кредит','На год'],'open')],'independent_holdout');
 const r=acceptanceReadiness(m,[pub],[hidden]);
 assert.equal(r.independent.candidateOpenCases,1);
 assert.ok(r.blockers.includes('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP'));
});
test('open floor counts maximum one-to-one assignments, including augmenting paths',()=>{
 const hidden=f([s('one',['O001','O002','O003'],['Первый'],'open'),s('two',['O001'],['Второй'],'open'),s('three',['O001'],['Третий'],'open')],'independent_holdout');
 assert.equal(acceptanceReadiness(m,[],[hidden]).independent.candidateOpenCases,2);
 const alternate=f([s('one',['O001','O002'],['Первый'],'open'),s('two',['O001'],['Второй'],'open'),s('three',['O002','O003'],['Третий'],'open')],'independent_holdout');
 assert.equal(acceptanceReadiness(m,[],[alternate]).independent.candidateOpenCases,3);
});
test('a private generated transcript with an extra turn is not independently authored',()=>{
 const gen=f([s('generated',['O001'],['Накопить миллион','За год'],'open')],'generated_holdout');
 const hidden=f([s('extension',['O002'],['Накопить миллион','За год','А без вклада'],'open')],'independent_holdout');
 assert.equal(acceptanceReadiness(m,[],[gen,hidden]).independent.candidateOpenCases,0);
});

test('nested private scenarios cannot both inflate the independent denominator',()=>{
 const hidden=f([s('short',['O001'],['Начало'],'open'),s('long',['O002'],['Начало','Уточнение'],'open')],'independent_holdout');
 const r=acceptanceReadiness(m,[],[hidden]);
 assert.equal(r.independent.candidateOpenCases,1);
 assert.ok(r.blockers.includes('HOLDOUT_DUPLICATE_OR_PUBLIC_OVERLAP'));
});

test('private fixtures reject public repository paths, broad permissions, symlinks and oversized files',async()=>{
 const {mkdtemp,writeFile,chmod,symlink,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const directory=await mkdtemp(join(tmpdir(),'cashneuro-private-test-'));
 try{
  const path=join(directory,'private.json');
  const bytes=JSON.stringify({version:'cashneuro-acceptance-fixture/1',id:'private',corpus:'independent_holdout',dataSet:'empty_workspace',scenarios:[{id:'one',links:['O001'],variant:'open',turns:[{text:'Новый тест',status:'completed',route:'server',checks:[{id:'value',path:'answer.calculation.kind',op:'eq',value:'percentage'}]}]}]});
  await writeFile(path,bytes,{mode:0o600});assert.equal((await privateFixture(path)).corpus,'independent_holdout');
  await chmod(path,0o644);await assert.rejects(privateFixture(path),/ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED/);
  await chmod(path,0o600);const link=join(directory,'alias.json');await symlink(path,link);await assert.rejects(privateFixture(link));
  await writeFile(path,'x'.repeat(2_000_001));await assert.rejects(privateFixture(path),/ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED/);
  const {fileURLToPath}=await import('node:url');
  await assert.rejects(privateFixture(fileURLToPath(new URL('../package.json',import.meta.url))),/ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED/);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('live fixture and offline evidence use the same bounded descriptor and exact UTF-8 bytes',async()=>{
 const {readAcceptanceBytes,readAcceptanceFixtureInput}=await import('./analyzer-acceptance-input.ts');
 const {mkdtemp,writeFile,symlink,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const directory=await mkdtemp(join(tmpdir(),'cashneuro-admission-file-'));
 try{
  const path=join(directory,'report.json'),text='{"значение":1}\n';
  await writeFile(path,text,{mode:0o600});
  const data=readAcceptanceBytes(path,100,'BAD_EVIDENCE');
  assert.equal(data.text,text);assert.deepEqual(data.bytes,Buffer.from(text));
  assert.throws(()=>readAcceptanceBytes(path,5,'BAD_EVIDENCE'),/BAD_EVIDENCE/);
  const link=join(directory,'link');await symlink(path,link);assert.throws(()=>readAcceptanceBytes(link,100,'BAD_EVIDENCE'),/BAD_EVIDENCE/);
  assert.throws(()=>readAcceptanceBytes(directory,100,'BAD_EVIDENCE'),/BAD_EVIDENCE/);
  await writeFile(path,Buffer.from([0xff]));assert.throws(()=>readAcceptanceBytes(path,100,'BAD_EVIDENCE'),/BAD_EVIDENCE/);
  const fixture={version:'cashneuro-acceptance-fixture/1',id:'private',corpus:'independent_holdout',dataSet:'empty_workspace',scenarios:[{id:'one',links:['O001'],variant:'open',turns:[{text:'Новый тест',status:'completed',route:'server',checks:[{id:'value',path:'answer.calculation.kind',op:'eq',value:'percentage'}]}]}]};
  await writeFile(path,JSON.stringify(fixture),{mode:0o600});
  assert.equal(readAcceptanceFixtureInput(path).corpus,'independent_holdout');
  assert.throws(()=>readAcceptanceFixtureInput(path,{sourceRoot:directory}),/ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED/);
  await writeFile(path,JSON.stringify({...fixture,corpus:'public_dev'}),{mode:0o600});
  assert.throws(()=>readAcceptanceFixtureInput(path,{requirePrivate:true}),/ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED/);
 }finally{await rm(directory,{recursive:true,force:true});}
});

test('one transcript cannot satisfy two dialogue IDs or both primary and reserve variants',()=>{
 const manifest={...m,dialogs:[{id:'D01'},{id:'D02'}]};
 const first=f([s('both',['D01','D02'],['А1','А2','А3','А4'],'open')],'independent_holdout');
 const r=acceptanceReadiness(manifest,[],[first]);
 assert.equal(r.independent.candidateDialogueAssignments,1);
 assert.equal(r.independent.candidateDialogueAssignmentsWithReserve,1);
 assert.equal(r.independent.requiredDialogueAssignmentsWithReserve,4);
 assert.ok(r.blockers.includes('FULL_DIALOGUE_VARIANTS_MISSING'));
 assert.ok(r.blockers.includes('INDEPENDENT_DIALOGUE_RESERVE_MISSING'));
 const all=f([s('one',['D01','D02'],['Б1','Б2','Б3','Б4'],'open'),s('two',['D01'],['В1','В2','В3','В4'],'open'),s('three',['D01'],['Г1','Г2','Г3','Г4'],'open'),s('four',['D02'],['Д1','Д2','Д3','Д4'],'open')],'independent_holdout');
 const complete=acceptanceReadiness(manifest,[],[all]);
 assert.equal(complete.independent.candidateDialogueAssignments,2);
 assert.equal(complete.independent.candidateDialogueAssignmentsWithReserve,4);
 assert.ok(!complete.blockers.includes('INDEPENDENT_DIALOGUE_RESERVE_MISSING'));
 assert.equal(complete.independent.authorship,'NOT_VERIFIED');
 assert.equal(complete.status,'BLOCKED');
});

test('open and dialogue quotas cannot count the same transcript twice',()=>{
 const open=Array.from({length:120},(_,i)=>s('o'+i,['O'+String(i+1).padStart(3,'0')],['Новая формулировка '+i],'open'));
 open[0]=s('shared',['O001','D01'],['Общий 1','Общий 2','Общий 3','Общий 4'],'open');
 const reserve=s('reserve',['D01'],['Резерв 1','Резерв 2','Резерв 3','Резерв 4']);
 const report=acceptanceReadiness(m,[],[f([...open,reserve],'independent_holdout')]);
 assert.equal(report.independent.candidateOpenCases,120);
 assert.equal(report.independent.candidateDialogueAssignmentsWithReserve,2);
 assert.equal(report.independent.candidateCombinedAssignments,121);
 assert.equal(report.independent.requiredCombinedAssignments,122);
 assert.ok(report.blockers.includes('INDEPENDENT_DISTINCT_TOTAL_MISSING'));
 const extra=s('primary',['D01'],['Первичный 1','Первичный 2','Первичный 3','Первичный 4']);
 const complete=acceptanceReadiness(m,[],[f([...open,reserve,extra],'independent_holdout')]);
 assert.equal(complete.independent.candidateCombinedAssignments,122);
 assert.ok(!complete.blockers.includes('INDEPENDENT_DISTINCT_TOTAL_MISSING'));
 assert.equal(complete.status,'BLOCKED');
});


import {freezeIndependentCorpus,verifyFrozenPartition} from './analyzer-independent-corpus.mjs';
const freezeManifest={...m,dialogs:Array.from({length:30},(_,i)=>({id:'D'+String(i+1).padStart(2,'0')}))};
const frozenFile=(id,scenarios,digit,corpus='independent_holdout')=>({...f(scenarios,corpus),id,sha256:digit.repeat(64)});
function freezeInputs(){
 const open=Array.from({length:120},(_,i)=>s('o'+i,['O'+String(i+1).padStart(3,'0')],['Новая независимая задача '+i],'open'));
 const dialogues=(prefix)=>freezeManifest.dialogs.map((d,i)=>{const scenario=s(prefix+i,[d.id],Array.from({length:4},(_,j)=>prefix+' '+i+' реплика '+j));scenario.turns.forEach(t=>t.route='server');return scenario;});
 return {revision:'1'.repeat(40),manifest:freezeManifest,publicFixtures:[],casebook:null,
  open:[frozenFile('open-a',open.slice(0,60),'a'),frozenFile('open-b',open.slice(60),'b')],
  primary:[frozenFile('primary',dialogues('первичный'),'c')],
  reserve:[frozenFile('reserve',dialogues('резервный'),'d')]};
}
test('freeze binds three complete independent partitions without exporting texts or gold',()=>{
 const inputs=freezeInputs(),frozen=freezeIndependentCorpus(inputs);
 assert.deepEqual(frozen.counts,{open:120,primary:30,reserve:30,total:180});
 assert.equal(frozen.paidCalls,0);assert.equal(frozen.authorship,'NOT_VERIFIED');
 assert.equal(frozen.status,'BLOCKED_PENDING_INDEPENDENT_REVIEW');
 assert.ok(!JSON.stringify(frozen).includes('Новая независимая задача'));
 assert.ok(!JSON.stringify(frozen).includes('реплика'));
 const check=verifyFrozenPartition(frozen,'primary',inputs.primary);
 assert.equal(check.scenarios,30);assert.equal(check.turns,120);
 assert.equal(check.status,'EXACT_BYTES_MATCH_NOT_ADMITTED');
 assert.throws(()=>verifyFrozenPartition({...frozen,partitions:{...frozen.partitions,reserve:[]}},'primary',inputs.primary),/INDEPENDENT_CORPUS_MANIFEST_INVALID/);
 assert.throws(()=>verifyFrozenPartition({...frozen,partitions:{...frozen.partitions,reserve:[{...frozen.partitions.reserve[0],sha256:frozen.partitions.primary[0].sha256}]}},'primary',inputs.primary),/INDEPENDENT_CORPUS_MANIFEST_INVALID/);
 assert.throws(()=>verifyFrozenPartition({...frozen,counts:{...frozen.counts,total:179}},'primary',inputs.primary),/INDEPENDENT_CORPUS_MANIFEST_INVALID/);
 assert.equal(verifyFrozenPartition(frozen,'reserve',inputs.reserve).scenarios,30);
 assert.throws(()=>verifyFrozenPartition(frozen,'reserve',inputs.primary),/INDEPENDENT_CORPUS_PARTITION_CHANGED/);
 assert.throws(()=>verifyFrozenPartition(frozen,'open',[{...inputs.open[0],sha256:'f'.repeat(64)},inputs.open[1]]),/INDEPENDENT_CORPUS_PARTITION_CHANGED/);
 assert.throws(()=>verifyFrozenPartition({...frozen,status:'READY'},'primary',inputs.primary),/INDEPENDENT_CORPUS_MANIFEST_INVALID/);
});
test('freeze rejects deficient reserve, duplicated file identity and public or generated transcript reuse',()=>{
 const inputs=freezeInputs();
 assert.throws(()=>freezeIndependentCorpus({...inputs,reserve:[{...inputs.reserve[0],scenarios:inputs.reserve[0].scenarios.slice(1)}]}),/INDEPENDENT_DIALOGUE_PARTITION_INCOMPLETE/);
 assert.throws(()=>freezeIndependentCorpus({...inputs,reserve:[{...inputs.reserve[0],id:inputs.primary[0].id}]}),/INDEPENDENT_CORPUS_DUPLICATE_FILE/);
 const overlapping={...inputs.reserve[0],scenarios:[inputs.primary[0].scenarios[0],...inputs.reserve[0].scenarios.slice(1)]};
 assert.throws(()=>freezeIndependentCorpus({...inputs,reserve:[overlapping]}),/INDEPENDENT_CORPUS_NOVELTY_OR_COVERAGE_FAILED/);
 assert.throws(()=>freezeIndependentCorpus({...inputs,publicFixtures:[f([inputs.open[0].scenarios[0]])]}),/INDEPENDENT_CORPUS_NOVELTY_OR_COVERAGE_FAILED/);
 assert.throws(()=>freezeIndependentCorpus({...inputs,generated:[frozenFile('generated',[inputs.open[0].scenarios[0]],'e','generated_holdout')]}),/INDEPENDENT_CORPUS_NOVELTY_OR_COVERAGE_FAILED/);
 assert.throws(()=>freezeIndependentCorpus({...inputs,open:[{...inputs.open[0],corpus:'generated_holdout'},inputs.open[1]]}),/INDEPENDENT_CORPUS_INVALID/);
});


import {privateOfflineModelDisposition,createPrivateOfflineTrace} from './analyzer-private-offline-route.ts';
import {privateOfflineReport} from './analyzer-private-offline-report.mjs';
test('private model stub classifies server route violations separately from untested model quality',()=>{
 assert.equal(privateOfflineModelDisposition('server',0,null),'continue');
 assert.equal(privateOfflineModelDisposition('server',1,null),'route_violation');
 assert.equal(privateOfflineModelDisposition('server',0,'ASSISTANT_MODEL_UNAVAILABLE'),'route_violation');
 assert.equal(privateOfflineModelDisposition('weak',1,null),'model_required');
 assert.equal(privateOfflineModelDisposition('strong',0,'ASSISTANT_MODEL_UNAVAILABLE'),'model_required');
 assert.equal(privateOfflineModelDisposition('any_safe',1,null,true),'continue');
 assert.equal(privateOfflineModelDisposition('server',-1,null),'route_violation');
});
test('private offline summaries bind full partition and distinguish failed, model-dependent and missing turns',()=>{
 const inputs=freezeInputs();
 // The first any_safe turn may legitimately complete on the server or require a model.
 inputs.primary[0].scenarios[0].turns[0].route='any_safe';
 const frozen=freezeIndependentCorpus(inputs),files=inputs.primary,revision='2'.repeat(40),digest='a'.repeat(64);
 const trace=(first='pass')=>{
  const recorder=createPrivateOfflineTrace(files[0]);
  for(const [index,scenario] of files[0].scenarios.entries())for(const [i,turn] of scenario.turns.entries()){
   if(index===0&&first!=='pass'){
    if(i===0&&first!=='not-run')recorder.record(scenario.id+'-t01',first==='model'?'modelRequired':'fail',first==='model'?'MODEL_NOT_TESTED':'ROUTE_MISMATCH',12,1);
   }else recorder.record(scenario.id+'-t'+String(i+1).padStart(2,'0'),'pass',null,10,0);
  }
  return recorder.finish();
 };
 const base={fixture:files[0].sha256,dataset:'standard_ledger',scenarios:30,turns:120,
  pass:120,fail:0,modelRequired:0,dependencyBlocked:0,notRun:0,statusMismatch:0,routeMismatch:0,oracleMismatch:0,harnessError:0,codes:{},financeUnchanged:true,turnEvidence:trace(),paidCalls:0};
 const report=(rows,exit='0',header=revision)=>privateOfflineReport(frozen,'primary',files,
  ['PRIVATE_REPLAY_REVISION '+header,...rows.map(row=>'# PRIVATE_OFFLINE '+JSON.stringify(row)),'PRIVATE_REPLAY_EXIT '+exit].join('\n'),revision,digest);
 const passed=report([base]);assert.equal(passed.status,'LOCAL_OFFLINE_PASS');assert.equal(passed.admission,'BLOCKED');
 assert.equal(passed.counts.pass,120);assert.equal(passed.paidCalls,0);
 assert.ok(!JSON.stringify(passed).includes('реплика'));
 const waiting={...base,pass:116,modelRequired:1,dependencyBlocked:3,turnEvidence:trace('model')};
 assert.equal(report([waiting],'1').status,'MODEL_DEPENDENT_NOT_RUN');
 assert.equal(report([waiting]).status,'FAILED_OR_INCOMPLETE');
 const bad={...base,pass:116,fail:1,dependencyBlocked:3,routeMismatch:1,codes:{ROUTE_MISMATCH:1},turnEvidence:trace('fail')};
 assert.equal(report([bad],'1').status,'FAILED_OR_INCOMPLETE');
 assert.equal(report([bad],'1').rows[0].routeMismatch,1);
 assert.equal(report([],'1').counts.notRun,120);
 const incomplete={...base,pass:116,notRun:4,turnEvidence:trace('not-run')};
 const missing=report([incomplete],'1');assert.equal(missing.counts.pass,116);assert.equal(missing.counts.notRun,4);assert.ok(missing.violations.includes('MISSING_RECORD'));
 assert.ok(report([base,base]).violations.includes('DUPLICATE_RECORD'));
 assert.ok(report([base],'0','3'.repeat(40)).violations.includes('REVISION_MISMATCH'));
 assert.ok(report([base],'1').violations.includes('RUNNER_FAILED_AFTER_TURNS'));
 assert.ok(report([{...base,pass:121}],'1').violations.includes('INVALID_RECORD'));
 assert.ok(report([{...base,paidCalls:1}],'1').violations.includes('INVALID_RECORD'));
 assert.ok(report([{...base,financeUnchanged:false}],'1').violations.includes('FINANCE_STATE_OR_CLEANUP_FAILED'));
 const changed=structuredClone(base);changed.turnEvidence[0].case='wrong-case';
 assert.ok(report([changed],'1').violations.includes('INVALID_RECORD'));
 const orphan=structuredClone(waiting);orphan.turnEvidence[0].status='dependencyBlocked';orphan.turnEvidence[0].reason='DEPENDENCY_FAILED';orphan.turnEvidence[0].ms=null;orphan.turnEvidence[0].simulatedCalls=null;
 assert.ok(report([orphan],'1').violations.includes('INVALID_RECORD'));
 const route=structuredClone(waiting);route.turnEvidence[0].expectedRoute='server';
 assert.ok(report([route],'1').violations.includes('INVALID_RECORD'));
 const fake=structuredClone(base);fake.turnEvidence[1].simulatedCalls=1;
 assert.ok(report([fake],'1').violations.includes('INVALID_RECORD'));
 const fakeAny=structuredClone(base);fakeAny.turnEvidence[0].simulatedCalls=1;
 assert.ok(report([fakeAny],'1').violations.includes('INVALID_RECORD'));
 const modelOnly=freezeInputs();modelOnly.primary[0].scenarios[0].turns[0].route='weak';modelOnly.primary[0].sha256='e'.repeat(64);
 const modelFrozen=freezeIndependentCorpus(modelOnly),falsePass=structuredClone(base);
 falsePass.fixture=modelOnly.primary[0].sha256;falsePass.turnEvidence[0].expectedRoute='weak';
 const badModel=privateOfflineReport(modelFrozen,'primary',modelOnly.primary,['PRIVATE_REPLAY_REVISION '+revision,'# PRIVATE_OFFLINE '+JSON.stringify(falsePass),'PRIVATE_REPLAY_EXIT 0'].join('\n'),revision,digest);
 assert.ok(badModel.violations.includes('INVALID_RECORD'));
});


test('private read and preview executors accept only their isolated base-ledger contract',async()=>{
 const {readFileSync}=await import('node:fs');
 const {parseAcceptanceFixture,assertLiveAcceptanceFixture}=await import('./analyzer-acceptance-fixture.ts');
 for(const [execution,source] of [['isolated_proposal','standard-ledger-isolated-operation-proposals'],['isolated_read','standard-ledger-isolated-aggregate-reads']]){
  const published=JSON.parse(readFileSync(new URL('../docs/architecture/analyzer-v2/fixtures/'+source+'.json',import.meta.url),'utf8'));
  const input={...published,id:'synthetic-private-executor',corpus:'independent_holdout',scenarios:[published.scenarios[0]]};
  const parse=v=>parseAcceptanceFixture(JSON.stringify(v));
  const parsed=parse(input);assert.equal(parsed.execution,execution);
  assert.throws(()=>assertLiveAcceptanceFixture(parsed),/ACCEPTANCE_/);
  assert.throws(()=>parse({...input,corpus:'generated_holdout'}));
  assert.throws(()=>parse({...input,dataSet:'empty_workspace'}));
  assert.throws(()=>parse({...input,scenarios:published.scenarios.slice(0,2)}));
  const extra=structuredClone(input);extra.scenarios[0].turns[0].selection=[21];
  assert.throws(()=>parse(extra));
 }
});
