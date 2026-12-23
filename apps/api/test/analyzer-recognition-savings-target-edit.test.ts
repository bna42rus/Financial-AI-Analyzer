import {strict as assert} from 'node:assert';
import {isDeepStrictEqual as same} from 'node:util';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionLeafSignature,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionSavingsScheduleFixtureCapability,resolveRecognitionSavingsScheduleFixture} from '../src/analyzer-recognition-native-calculators.ts';
import {stageSavingsTargetEditStorage,savingsTargetEditPlaceholder}
 from '../src/analyzer-recognition-savings-target-edit-publication.ts';
import type {NextRecognitionPublicationReply,NextRecognitionStaged} from '../src/analyzer-next-store.ts';
import {proveRecognitionSavingsScheduleSource} from '../src/analyzer-recognition-savings-schedule-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {prepareRecognitionPublication} from '../src/analyzer-recognition-publication.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionSavingsTargetEditAdmission} from '../src/analyzer-recognition-savings-target-edit-admission.ts';
import {nextStoreVersion,recognitionCheckpointVersion} from '../src/analyzer-recognition-read-contract.ts';
import {isPreparedRecognitionSavingsTargetEdit,prepareRecognitionSavingsTargetEdit as prepare,proveRecognitionSavingsTargetEditSource as prove,
 recognitionSavingsTargetEditVersion}
 from '../src/analyzer-recognition-savings-target-edit.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {stableJSON} from '../src/finance-history.ts';

const id=(n:number)=>`a0072026-0020-4187-8138-${String(n).padStart(12,'0')}`;
const scope={ownerId:'goal-edit-synthetic',chatId:id(1),chatEpoch:id(2),generation:id(3)};
const key=Buffer.alloc(32,79),reader=recognitionPublicationReader(scope,key);
const allowance=(steps=65_536)=>recognitionWorkBudget(1000,()=>0,steps);
const hex=(text:string)=>createHash('sha256').update(text).digest('hex');
const global={revision:0,filter:{},touched:{}};
const leaf=recognitionLeafSignature('savings_schedule'),executionKey=recognitionExecutionKey(leaf),variant='registered',output=recognitionResultKey;
const parameters:JsonObject={'savings.initialCapital':'1000000','savings.annualRate':'0','savings.months':'4','savings.target':'5000000',
 'savings.additions':[1,2,3,4].map(month=>({'savings.additions.month':String(month),'savings.additions.amount':'1000000'}))};
const previousTime='2026-12-19T13:00:00.000Z',childTime='2026-12-19T13:01:00.000Z';
const priorId=id(4),childId=id(5);
const previousText='Синтетический график с четырьмя взносами';
const originalExpected={checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1 as const,
 erasureRevision:'2',globalRevision:0,dataRevision:'7',accessRevision:'5',timezone:'Europe/Moscow'};
const request={version:nextStoreVersion,body:{id:priorId,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,
 globalRevision:0,text:previousText},recognition:{certificate:recognitionDigest(null),publication:recognitionCheckpointVersion}};
const row={id:priorId,chat_id:scope.chatId,chat_epoch:scope.chatEpoch,generation:scope.generation,state:'completed',request,
 expected:originalExpected,input:{now:previousTime,global},anchorExact:previousTime,periodExact:previousTime};

function issued(text:string,basis:JsonObject,requestId=childId,entities:{name:string;id:string;role:string}[]=[]){
 const basisDigest=recognitionDigest(basis),frame={requestId,sourceDigest:recognitionDigest(text),basisDigest};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest,complete:true,entities},allowance());
 assert.equal(result.status,'issued',text);return result.source;
}
async function recognizedParent(params:JsonObject=parameters,badMac=false,originalText=previousText){
 const persistedRequest={...request,body:{...request.body,text:originalText}};
 const persistedRow={...row,request:persistedRequest};
 // Assemble a signed in-memory parent envelope from the actual registered
 // native calculator. This is not a claim that its initial HTTP writer exists.
 const basis=reader.recognitionBasis(persistedRow,true),basisDigest=recognitionDigest(basis),sourceDigest=recognitionDigest(originalText);
 const node={id:'calculator',...leaf,visible:true,variant,proof:'true',parameters:params,requestedOutputs:[output]};
 const step={id:node.id,action:node.action,operation:executionKey,inputs:params};
 const planDigest=recognitionDigest({steps:[step],outputs:[{ref:node.id,output}]});
 const value=JSON.parse(JSON.stringify(invokeRecognitionCalculator(executionKey,variant,params,allowance()))) as JsonObject;
 const fact={quality:'exact',type:'display_result',role:'display',referenceEligible:false,value,producer:node.id,output,basisDigest,
  provenance:{basisDigest,planDigest,registryHash:basis.registryHash,stepId:node.id,owner:'savings_schedule',variant,
   inputDigest:recognitionDigest(step),calculatorVersion:value.version,sourceReceipts:[],locator:'native_result'}};
 const staged={outcomes:[{id:'request',status:'semantic_ready',nodes:[node]}],planDigest,execution:{status:'ok',
  outputs:[{id:node.id,status:'ok',outputs:[{key:output,fact}]}],nodeStates:[[node.id,'ok']],metrics:{invocations:1,materializations:0}}};
 const answer={registryVersion,mode:'deterministic',text:'Отдельный сохранённый результат.',calculation:value,generation:scope.generation,revision:'7',computedAt:previousTime};
 const reply={id:priorId,answer,quota:{},result:{version:recognitionCheckpointVersion,status:'ok',planDigest,
  replayed:false,asOfRevision:'7',historical:false,understandingCalls:0}};
 const result={reply,staged},requestFingerprint=hex(nextStoreVersion+'\0'+stableJSON(persistedRequest));
 const publication=prepareRecognitionPublication({requestId:priorId,requestFingerprint,sourceDigest,scope,basisDigest,planDigest,
  resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest({transactions:[],statementFiles:[]})},key);
 const signed=badMac?{...publication,mac:'b'.repeat(64)}:publication;
 const checkpoint={version:recognitionCheckpointVersion,head:priorId,mac:signed.mac} as const;
 const data={
  live:{conversation:checkpoint,dataRevision:'7',accessRevision:'5',erasureRevision:'2',timezone:'Europe/Moscow',
   globalRevision:'0',invalidated:false,globalSnapshot:global},
  cycle:{anchorExact:previousTime,startExact:previousTime},
  row:{...persistedRow,reply,expected:{...row.expected}},parentExists:true,
  message:{chat_id:scope.chatId,question:originalText,answer,request:persistedRequest.body,context:null,action_id:null},
  journal:{workflow:nextStoreVersion,receipt:{fingerprint:requestFingerprint,calls:[],
    result,conversation:{publication:signed,checkpoint}}},
 };
 const reads:string[]=[];
 const db={async query(sql:string,args:unknown[]){
  reads.push(sql);
  if(sql.includes('FROM finance.assistant_conversation a')){
   assert.match(sql,/a\.chat_epoch=\$3.*c\.epoch=\$3/u);
   assert.match(sql,/w\.generation=\$4 AND g\.generation=\$4 FOR SHARE OF a,c,g/u);
   return {rows:same(args,[scope.ownerId,scope.chatId,scope.chatEpoch,scope.generation])?[data.live]:[]};
  }
  if(sql.includes('FROM commerce.access_cycle')){
   assert.deepEqual(args,[scope.ownerId]);return {rows:[data.cycle]};
  }
  if(sql.includes('FROM finance.analyzer_task_request')){
   assert.deepEqual(args,[scope.ownerId,priorId]);return {rows:data.parentExists?[data.row]:[]};
  }
  if(sql.includes('FROM finance.analyzer_message')){
   assert.deepEqual(args,[scope.ownerId,priorId]);return {rows:[data.message]};
  }
  if(sql.includes('FROM finance.assistant_run')){
   assert.deepEqual(args,[scope.ownerId,priorId]);return {rows:[data.journal]};
  }
  if(sql.includes('FROM finance.analyzer_statement_dependency')||sql.includes('FROM finance.analyzer_dependency'))return {rows:[]};
  throw Error('Unexpected readonly query: '+sql);
 }} as unknown as Parameters<typeof reader.readPublicationHead>[0];
 const prior=await reader.readPublicationHead(db,checkpoint);
 assert.ok(prior);
 const next=reader.recognitionBasis({...persistedRow,expected:{...originalExpected,checkpointHead:priorId,checkpointMac:checkpoint.mac},input:{now:childTime,global}},true);
 return {prior,checkpoint,next,db,data,reads};
}

test('whole issued target edit binds a RUB scalar using independent natural constructions and original UTF-16 spans',async()=>{
 const {next}=await recognizedParent();
 for(const [text,edit,role,value,unit,minor] of [
  [' Теперь цель 60\u202f000 рублей. ','Теперь','цель','60\u202f000','рублей','6000000'],
  ['Измените целевую сумму на шестьдесят тысяч рублей!','Измените','целевую сумму','шестьдесят тысяч','рублей','6000000'],
  ['Сумма цели теперь составляет 61 200,50 ₽','теперь','Сумма цели','61 200,50','₽','6120050'],
  ['Пусть цель накопления будет 62500 рублей','Пусть','цель накопления','62500','рублей','6250000'],
  ['Отныне целевая сумма: 70001 рубль','Отныне','целевая сумма','70001','рубль','7000100'],
 ] as const){
  const source=issued(text,next),proof=prove(source,next,allowance());assert.ok(proof,text);
  assert.deepEqual(proof.path,['savings.target']);assert.equal(proof.operation,'replace_absolute');
  assert.equal(proof.amountMinor,minor);
  assert.deepEqual(['edit','role','value','unit'].map(k=>{const s=proof.spans[k as 'edit'|'role'|'value'|'unit'];return text.slice(s.start,s.end);}),
    [edit,role,value,unit]);
  assert.ok(Object.isFrozen(proof.spans));
 }
});

test('signed target edit accepts one exact explicit scale and preserves its original unit punctuation',async()=>{
 const {next}=await recognizedParent(),text='Теперь цель 60,00051 тыс. руб.';
 const proof=prove(issued(text,next),next,allowance());assert.ok(proof);
 assert.equal(proof.amountMinor,'6000051');assert.ok(proof.spans.scale);
 assert.equal(text.slice(proof.spans.scale.start,proof.spans.scale.end),'тыс.');
 assert.equal(text.slice(proof.spans.unit.start,proof.spans.unit.end),'руб.');
 for(const wrong of ['Теперь цель 60 тысяч тыс. рублей','Теперь цель 60,00051 тыс. рублей в месяц',
   'Теперь цель 60,000511 тыс. рублей','Теперь цель 60,00051 тыс. долларов'])
  assert.equal(prove(issued(wrong,next),next,allowance()),null,wrong);
});

test('unsupported purpose, relative/mixed edit, unsupported unit, alternative and fake source cannot borrow a goal',async()=>{
 const {next}=await recognizedParent(),gold='Теперь цель 60000 рублей';
 for(const text of ['Цель 60000 рублей','Теперь цель 60000 рублей?','Теперь новая цель 60000 рублей',
  'Увеличь цель на 60000 рублей','Измени начальную сумму на 60000 рублей','Теперь ежемесячный взнос 60000 рублей',
  'Измени срок на 6 месяцев','Измени целевую сумму на 60000 рублей и срок на 6 месяцев','Теперь цель 60000 рублей, если получится',
  'Теперь цель 60000 рублей в месяц','Теперь цель 600 долларов','Теперь цель 60%','Теперь цель 0 рублей','Теперь цель 60000',
  'Теперь цель минус 60000 рублей','Теперь цель 60000–80000 рублей','Теперь цель «60000 рублей»','Теперь не цель 60000 рублей',
  'Теперь цель из первого результата','Теперь цель 60000 рублей; переведи со счёта','Теперь цель 60000 рублей\n',
  'Теперь цель 10000000000001 рублей']){
  assert.equal(prove(issued(text,next),next,allowance()),null,text);
 }
 const sound=issued(gold,next);
 assert.equal(prove(structuredClone(sound),next,allowance()),null);
 assert.equal(prove(sound,next,allowance(1)),null);
 const restricted={...next,globalScope:'restricted'};
 assert.equal(prove(issued(gold,restricted),restricted,allowance()),null);
 const collision=issued(gold,next,childId,[{name:'цель',id:id(6),role:'account'}]);
 assert.equal(prove(collision,next,allowance()),null);
});

test('A09-10 changes only the target: preserve all authoritatively signed money and schedule inputs',async()=>{
 const {prior,checkpoint,next}=await recognizedParent(),source=issued('Измени сумму цели на 60000 рублей',next);
 const proof=prove(source,next,allowance());assert.ok(proof);
 const out=prepare(proof,source,next,checkpoint,prior,allowance());assert.ok(out);
 const expected:JsonObject={...parameters,'savings.target':'6000000'};
 assert.deepEqual(out.parameters,expected);
 assert.deepEqual(Object.keys(out.descriptor).sort(),['version','frame','parent','parentPlanDigest'].sort());
 assert.equal(out.descriptor.frame.requestId,childId);
 assert.equal(out.descriptor.parent.head,priorId);assert.equal(out.descriptor.parentPlanDigest,prior.stored.staged.planDigest);
 assert.ok(Object.isFrozen(out.parameters['savings.additions']));
 assert.notEqual(out.parameters['savings.additions'],parameters['savings.additions']);
 assert.equal(isPreparedRecognitionSavingsTargetEdit(out,source),true);
 assert.equal(isPreparedRecognitionSavingsTargetEdit(structuredClone(out),source),false);
 const result=invokeRecognitionCalculator(executionKey,variant,out.parameters,allowance());
 assert.equal(result.kind,'savings_schedule');assert.ok('metrics' in result);
 assert.deepEqual(result.input,{kind:'savings_schedule',initialRubles:'10000',annualRatePercent:'0',months:4,targetRubles:'60000',
  additions:[1,2,3,4].map(month=>({month,amountRubles:'10000'}))});
 assert.deepEqual(result.metrics.map(x=>[x.metricId,x.value]),[['contributed','5000000'],['interest','0'],['ending','5000000'],['shortfall','1000000']]);
 // Check capability neither on a clone nor after revocation.
 retireRecognitionExtractionSource(source);
 assert.equal(isPreparedRecognitionSavingsTargetEdit(out,source),false);
 assert.equal(prepare(proof,source,next,checkpoint,prior,allowance()),null);
});

function set(value:unknown,path:string,to:unknown){
 const names=path.split('.');let cursor=value;
 for(const name of names.slice(0,-1)){assert.ok(cursor&&typeof cursor==='object');cursor=Reflect.get(cursor,name);}
 assert.ok(cursor&&typeof cursor==='object');Reflect.set(cursor,names.at(-1)!,to);
}
test('missing, foreign, stale, re-signed wrong-shape, partial or tampered parents cannot donate the unchanged inputs',async()=>{
 const {prior,checkpoint,next}=await recognizedParent(),text='Теперь цель 60000 рублей',source=issued(text,next);
 const proof=prove(source,next,allowance());assert.ok(proof);
 assert.equal(prepare(proof,source,next,null,prior,allowance()),null);
 assert.equal(prepare(proof,source,next,checkpoint,null,allowance()),null);
 assert.equal(prepare(structuredClone(proof),source,next,checkpoint,prior,allowance()),null);
 assert.equal(prepare(proof,source,next,{...checkpoint,head:id(6)},prior,allowance()),null);
 for(const [field,value] of [['ownerId','other'],['chatId',id(6)],['chatEpoch',id(7)],['generation',id(8)],['accessRevision','6'],
  ['dataRevision','8'],['erasureRevision','3'],['globalSnapshotDigest','d'.repeat(64)],['globalRevision',2],['timezone','Etc/UTC'],
  ['certificate','e'.repeat(64)],['anchorAt','changed'],['periodStart','changed'],['asOf','2026-12-18T13:00:00.000Z']] as const){
  const moved={...next,[field]:value},own=issued(text,moved),claimed=prove(own,moved,allowance());assert.ok(claimed,field);
  assert.equal(prepare(claimed,own,moved,checkpoint,prior,allowance()),null,field);
 }
 const self=issued(text,next,priorId),selfProof=prove(self,next,allowance());assert.ok(selfProof);
 assert.equal(prepare(selfProof,self,next,checkpoint,prior,allowance()),null);
 const node='stored.staged.outcomes.0.nodes.0.',fact='stored.staged.execution.outputs.0.outputs.0.fact.';
 for(const [path,to] of [
  ['callState','unknown'],['hasDependencies',true],['currentLedgerWindowPolicy',false],['currentPeriodComparisonPolicy',false],
  ['stored.ledgerWindows',[]],['expected.recognitionScopeVersion',undefined],['expected.erasureRevision','1'],
  ['recordedBasis.ownerId','someone_else'],[node+'variant','model'],[node+'visible',false],
  [node+'parameters',{'savings.target':'5000000'}],[fact+'quality','partial'],[fact+'referenceEligible',true],
  [fact+'provenance.inputDigest','b'.repeat(64)],['stored.reply.result.historical',true],['stored.reply.answer.calculation',{}],
 ] as const){
  const changed=structuredClone(prior);set(changed,path,to);
  assert.equal(prepare(proof,source,next,checkpoint,changed,allowance()),null,path);
 }
 // Mutate the same native value in both copies; shape equality and Math
 // cannot be replaced with agreement between two copies of a wrong result.
 const coTampered=structuredClone(prior);
 set(coTampered,fact+'value.rows.0.closingMinor','0');
 set(coTampered,'stored.reply.answer.calculation.rows.0.closingMinor','0');
 assert.equal(prepare(proof,source,next,checkpoint,coTampered,allowance()),null);
 const {['savings.target']:_target,...withoutTarget}=parameters;
 const unset=await recognizedParent(withoutTarget),unsetSource=issued(text,unset.next),unsetProof=prove(unsetSource,unset.next,allowance());
 assert.ok(unsetProof);
 assert.equal(prepare(unsetProof,unsetSource,unset.next,unset.checkpoint,unset.prior,allowance()),null);
 await assert.rejects(recognizedParent(parameters,true),/AI_STATE_CHANGED/);
});


test('locked admission selects a single active signed original, emits one exact target delta, and rechecks without recalculating it',async()=>{
 const {checkpoint,next,db,reads}=await recognizedParent();
 const lane=recognitionSavingsTargetEditAdmission(scope,key),basis={...next,savingsTargetEdit:recognitionSavingsTargetEditVersion};
 const text='Теперь цель 60 000 рублей',source=issued(text,basis);
 const admitted=await lane.admitLocked(db,source,basis,allowance());assert.ok(admitted);
 assert.deepEqual(admitted.descriptor.parent,checkpoint);
 assert.equal(admitted.target.operation,'replace_absolute');
 assert.equal(admitted.target.path[0],'savings.target');
 assert.equal(text.slice(admitted.target.spans.value.start,admitted.target.spans.value.end),'60 000');
 assert.deepEqual(admitted.node.parameters,{...parameters,'savings.target':'6000000'});
 assert.deepEqual(admitted.node.requestedOutputs,[recognitionResultKey]);
 assert.equal(admitted.node.variant,'registered');assert.equal(admitted.node.proof,'true');
 assert.deepEqual(Object.keys(admitted.descriptor).sort(),['frame','parent','parentPlanDigest','version']);
 assert.equal(lane.matchesNode(admitted,source,basis,structuredClone(admitted.node)),true,'compiler clones the exact node');
 assert.equal(lane.matchesNode(admitted,source,basis,{...admitted.node,requestedOutputs:['savings_schedule.ending']}),false);
 assert.equal(lane.matchesNode(admitted,source,basis,{...admitted.node,parameters:{...admitted.node.parameters,'savings.months':'6'}}),false);
 assert.equal(lane.matchesNode(admitted,issued(text,basis),basis,admitted.node),false);
 assert.equal(await lane.recheckLocked(db,structuredClone(admitted),source,basis,allowance()),null);
 assert.equal(await recognitionSavingsTargetEditAdmission(scope,key).recheckLocked(db,admitted,source,basis,allowance()),null);
 assert.deepEqual(await lane.recheckLocked(db,admitted,source,basis,allowance(2)),checkpoint,
  'the end fence only checks stored authenticated evidence, not the earlier financial calculation');
 assert.ok(reads.every(sql=>/^(?:SELECT|WITH cycle)/u.test(sql.trim())));
 retireRecognitionExtractionSource(source);
 assert.equal(await lane.recheckLocked(db,admitted,source,basis,allowance()),null);
});

test('wrong source, scope, certificate or marker and missing or changed authority do not open a former parent',async()=>{
 const {checkpoint,next,db,data,reads}=await recognizedParent();
 const lane=recognitionSavingsTargetEditAdmission(scope,key),basis={...next,savingsTargetEdit:recognitionSavingsTargetEditVersion};
 const text='Теперь цель 60000 рублей',source=issued(text,basis);
 const reject=async(b:JsonObject,s=issued(text,b))=>{
  const before=reads.length;
  assert.equal(await lane.admitLocked(db,s,b,allowance()),null);
  assert.ok(reads.slice(before).every(sql=>!sql.includes('FROM finance.analyzer_task_request')),'cannot open historical/private row');
 };
 await reject(next);
 await reject({...basis,savingsTargetEdit:'unknown'});
 await reject({...basis,certificate:'d'.repeat(64)});
 for(const [field,v] of [['ownerId','other'],['chatId',id(22)],['chatEpoch',id(23)],['generation',id(24)]] as const)
  await reject({...basis,[field]:v});
 await reject(basis,issued('Теперь цель 60000 рублей и срок 6 месяцев',basis));
 await reject(basis,issued('Теперь цель 60000 долларов',basis));
 await reject(basis,structuredClone(source));
 await reject(basis,issued(text,basis,priorId));
 const admitted=await lane.admitLocked(db,source,basis,allowance());assert.ok(admitted);
 for(const [field,to] of [['conversation',{...checkpoint,head:id(6)}],['conversation',{...checkpoint,mac:'b'.repeat(64)}],
  ['conversation',{version:'cashneuro-recognition-head-retired/1'}],['conversation',null],
  ['dataRevision','8'],['accessRevision','6'],['erasureRevision','3'],['globalRevision','1'],
  ['globalSnapshot',{...global,touched:{scope:1}}],['invalidated',true],['timezone','Etc/UTC']] as const){
  const before=structuredClone(data.live);
  Reflect.set(data.live,field,to);
  await reject(basis);assert.equal(await lane.recheckLocked(db,admitted,source,basis,allowance()),null,field);
  Object.assign(data.live,before);
 }
 const before={...data.cycle};
 data.cycle.startExact='2026-12-20T13:00:00.000Z';
 await reject(basis);assert.equal(await lane.recheckLocked(db,admitted,source,basis,allowance()),null);
 Object.assign(data.cycle,before);
 assert.deepEqual(await lane.recheckLocked(db,admitted,source,basis,allowance()),checkpoint);
});

test('both locked phases require authentic stored bytes and reject a marked parent even before the reader knows that marker',async()=>{
 const {checkpoint,next,db,data}=await recognizedParent();
 const lane=recognitionSavingsTargetEditAdmission(scope,key),basis={...next,savingsTargetEdit:recognitionSavingsTargetEditVersion};
 const source=issued('Измени сумму цели на 62000 рублей',basis);
 const original=await lane.admitLocked(db,source,basis,allowance());assert.ok(original);
 const reject=async()=>{
  assert.equal(await lane.admitLocked(db,source,basis,allowance()),null);
  assert.equal(await lane.recheckLocked(db,original,source,basis,allowance()),null);
 };
 data.parentExists=false;await reject();data.parentExists=true;
 const {question}=data.message;
 data.message.question='Иное исходное сообщение';await reject();data.message.question=question;
 const {text}=data.message.answer;
 // Test-local in-memory copies conflict with authenticated published bytes.
 data.message.answer={...data.message.answer,text:'Неподтверждённый текст'};
 await reject();data.message.answer={...data.message.answer,text};
 const {publication}=data.journal.receipt.conversation;
 data.journal.receipt.conversation.publication={...publication,sourceDigest:'f'.repeat(64)};
 await reject();data.journal.receipt.conversation.publication=publication;
 Reflect.set(data.row.expected,'savingsTargetEdit',recognitionSavingsTargetEditVersion);
 await reject();Reflect.deleteProperty(data.row.expected,'savingsTargetEdit');
 assert.deepEqual(await lane.recheckLocked(db,original,source,basis,allowance()),checkpoint);
});


test('four unchanged A09-10 second-turn target literals fit the common sealed native output, without claiming an HTTP result',async()=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1');
 const cases=parseAcceptanceFixture(raw.toString('utf8')).scenarios.filter(row=>row.id.startsWith('goal-price-change-'));
 assert.equal(cases.length,4);let checked=0;
 for(const scenario of cases){
  const first=scenario.turns[0]!,second=scenario.turns[1]!,parentBasis=reader.recognitionBasis(row,true);
  const original=proveRecognitionSavingsScheduleSource(issued(first.text,parentBasis,priorId),parentBasis,allowance());
  assert.ok(original?.node.parameters);
  const {next,db,checkpoint}=await recognizedParent(original.node.parameters,false,first.text);
  const lane=recognitionSavingsTargetEditAdmission(scope,key),basis={...next,savingsTargetEdit:recognitionSavingsTargetEditVersion};
  const source=issued(second.text,basis),admitted=await lane.admitLocked(db,source,basis,allowance());assert.ok(admitted,scenario.id);
  const current=async()=>true,reject=async()=>false,compiled=await compileRecognitionPlan({...source.frame,basis,nodes:[admitted.node],bindings:[]},
   {current,verifyBinding:reject,verifyNode:async(node,descriptor,frame)=>descriptor.key===executionKey&&
     frame.basisDigest===source.frame.basisDigest&&frame.sourceDigest===source.frame.sourceDigest&&
     lane.matchesNode(admitted,source,frame.basis,node)},allowance());
  const plan=compiled.envelope;assert.ok(plan);
  const result=await executeRecognitionPlan(plan,{...recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture),
   current,claimExecution:current,verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_REF');},
   validateMaterialized:async(_step,_d,sources)=>sources.length===0,classifyError:async()=>'global'},allowance());
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  assert.equal(result.outputs[0]?.outputs.length,1);
  const fact=result.outputs[0]?.outputs[0]?.fact;
  assert.equal(fact?.quality,'exact');assert.equal(fact.referenceEligible,false);
  const checks=second.checks.filter(row=>row.path.startsWith('answer.calculation.'));
  assert.equal(checks.length,22);checked+=checks.length;
  assert.deepEqual(evaluateChecks({answer:{calculation:fact.value}},checks),[],scenario.id);
  assert.deepEqual(await lane.recheckLocked(db,admitted,source,basis,allowance(2)),checkpoint);
 }
 assert.equal(checked,88);
});


test('the actual signed deferred reader reproduces the exact native reply only while its direct owned source is available',async()=>{
 const {checkpoint,next,db,data}=await recognizedParent();
 const lane=recognitionSavingsTargetEditAdmission(scope,key),basis={...next,savingsTargetEdit:recognitionSavingsTargetEditVersion};
 const text='Теперь цель 65000 рублей',source=issued(text,basis),admitted=await lane.admitLocked(db,source,basis,allowance());
 assert.ok(admitted);
 const current=async()=>true,reject=async()=>false,compiled=await compileRecognitionPlan({...source.frame,basis,nodes:[admitted.node],bindings:[]},
  {current,verifyBinding:reject,verifyNode:async(node)=>lane.matchesNode(admitted,source,basis,node)},allowance());
 const envelope=compiled.envelope;assert.ok(envelope);
 const execution=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture),
  current,claimExecution:current,verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_REF');},
  validateMaterialized:async(_step,_d,sources)=>sources.length===0,classifyError:async()=>'global'},allowance());
 const calculation=invokeRecognitionCalculator(executionKey,variant,admitted.node.parameters!,allowance());
 const answer={calculation,registryVersion,mode:'deterministic' as const,text:recognitionSavingsScheduleFixtureCapability().render(calculation)};
 const stage:NextRecognitionStaged={planDigest:envelope.planDigest,execution,outcomes:[{id:'request',status:'semantic_ready',nodes:[admitted.node]}]};
 const detached=stageSavingsTargetEditStorage(admitted,stage,answer);assert.ok(detached);
 assert.equal(stageSavingsTargetEditStorage(admitted,stage,{...answer,text:'Другой результат'}),null);
 assert.doesNotMatch(JSON.stringify(detached),/"calculation"|"rows"|"savings\.initialCapital"|"savings\.additions"/u);
 const childExpected:Parameters<typeof reader.recognitionBasis>[0]['expected']={...originalExpected,checkpointHead:checkpoint.head,checkpointMac:checkpoint.mac,savingsTargetEdit:recognitionSavingsTargetEditVersion};
 const childRequest={...request,body:{...request.body,id:childId,text}};
 const childRow={...row,id:childId,request:childRequest,expected:childExpected,input:{now:childTime,global}};
 assert.deepEqual(reader.recognitionBasis(childRow,true),basis);
 const reply:NextRecognitionPublicationReply={id:childId,answer:{...detached.answer,generation:scope.generation,revision:'7',computedAt:childTime},
  quota:{available:false,limit:null,used:0,remaining:null,periodStart:null,resetAt:null,warning:null},
  result:{version:recognitionCheckpointVersion,status:'planless',planDigest:null,replayed:false,asOfRevision:'7',
   historical:false,understandingCalls:0}};
 const fingerprint=hex(nextStoreVersion+'\0'+stableJSON(childRequest));
 const stored={reply,staged:detached.stage,savingsTargetEdit:detached.receipt};
 const publication=prepareRecognitionPublication({requestId:childId,requestFingerprint:fingerprint,sourceDigest:source.frame.sourceDigest,
  basisDigest:source.frame.basisDigest,scope,planDigest:null,resultDigest:recognitionDigest(stored),
  dependencyDigest:recognitionDigest({transactions:[],statementFiles:[]})},key);
 const child={version:recognitionCheckpointVersion,head:childId,mac:publication.mac} as const;
 const childDb={async query(sql:string,args:unknown[]){
  if(sql.includes('FROM finance.analyzer_globals'))return {rows:[{revision:'0',invalidated:false,snapshot:global,generation:scope.generation}]};
  if(/FROM finance\.(account|category|counterparty) WHERE/u.test(sql))return {rows:[]};
  if(args[1]!==childId)return db.query(sql,args);
  if(sql.includes('FROM finance.analyzer_task_request'))return {rows:[{...childRow,reply}]};
  if(sql.includes('FROM finance.analyzer_message'))return {rows:[{chat_id:scope.chatId,question:text,answer:reply.answer,
   request:childRequest.body,context:null,action_id:null}]};
  if(sql.includes('FROM finance.assistant_run'))return {rows:[{workflow:nextStoreVersion,receipt:{fingerprint,calls:[],
   result:stored,conversation:{publication,checkpoint:child}}}]};
  if(sql.includes('FROM finance.analyzer_statement_dependency')||sql.includes('FROM finance.analyzer_dependency'))return {rows:[]};
  throw Error('Unexpected readonly query: '+sql);
 }} as unknown as Parameters<typeof reader.readPublicationHead>[0];
 const verified=await reader.readPublicationHead(childDb,child);assert.ok(verified);
 const now={workspace:{revision:'7'},accessRevision:'5',erasureRevision:'2',timezone:'Europe/Moscow'};
 const projected=await reader.savingsTargetEditAnswer(childDb,child,verified,now);
 assert.deepEqual(projected,{...answer,generation:scope.generation,revision:'7',computedAt:childTime});
 assert.equal(verified.stored.reply.answer.text,savingsTargetEditPlaceholder);
 assert.equal(verified.stored.reply.answer.calculation,undefined);
 await assert.rejects(reader.savingsTargetEditAnswer(childDb,checkpoint,verified,now),/AI_STATE_CHANGED/);
 await assert.rejects(reader.savingsTargetEditAnswer(childDb,child,structuredClone(verified),now),/AI_STATE_CHANGED/);
 await assert.rejects(reader.savingsTargetEditAnswer(childDb,child,verified,{...now,erasureRevision:'3'}),/AI_STATE_CHANGED/);
 const original=data.message.question;
 data.message.question='Иное исходное сообщение';
 await assert.rejects(reader.savingsTargetEditAnswer(childDb,child,verified,now),/AI_STATE_CHANGED/);
 data.message.question=original;
 data.parentExists=false;
 await assert.rejects(reader.savingsTargetEditAnswer(childDb,child,verified,now),/AI_STATE_CHANGED/);
});

test('correction of a model horizon binds only source-proved positive months, never a loan term or an achieved duration',async()=>{
 const {proveContributionHorizon}=await import('../src/analyzer-recognition-contribution-horizon.ts');
 const {recognitionContributionHorizonEditVersion:version}=await import('../src/analyzer-recognition-read-contract.ts');
 const {next}=await recognizedParent(),basis={...next,savingsTargetEdit:version};
 for(const [text,months] of [['Исправь срок накопления на 36 месяцев','36'],['Теперь горизонт накопления: восемь месяцев','8']] as const){
  const found=proveContributionHorizon(issued(text,basis),basis,allowance());assert.ok(found,text);
  assert.equal(found.months,months);assert.deepEqual(found.path,['savings.months']);
  assert.match(text.slice(found.spans.unit.start,found.spans.unit.end),/^месяц/u);
 }
 for(const text of ['Срок накопления 36 месяцев','Исправь срок кредита на 2 месяца','Исправь срок накопления на 601 месяц',
  'Исправь срок накопления на 0 месяцев','Исправь срок накопления на 1 год','Исправь срок накопления на 7–8 месяцев',
  'Исправь срок накопления на 3 месяца и ставку на 8%','Теперь горизонт накопления: 12 рублей'])assert.equal(proveContributionHorizon(issued(text,basis),basis,allowance()),null,text);
});

test('inverse goal transfer demands a newly stated input horizon and exactly the compatible source owner',async()=>{
 const api=await import('../src/analyzer-recognition-goal-tool-switch.ts');
 const {recognitionGoalToolReverseVersion:version,recognitionGoalToolSwitchVersion:old}=await import('../src/analyzer-recognition-read-contract.ts');
 const {next}=await recognizedParent(),basis={...next,savingsTargetEdit:version},prefix='Для той же цели рассчитай ежемесячный взнос на цель: ';
 const source=issued(prefix+'срок накопления восемь месяцев',basis),proof=api.proveGoalToolSwitch(source,basis,allowance());assert.ok(proof);assert.equal(proof.target,'savings_goal');
 const prior={'savings.target':'12000000','savings.initialCapital':'2400000','savings.annualRate':'12','savings.monthlyAddition':'1600000'};
 const expected={'savings.target':'12000000','savings.initialCapital':'2400000','savings.annualRate':'12','savings.months':'8'};
 assert.deepEqual(api.transferGoalInputs(proof,source,prior,allowance(),'goal_term'),expected);
 assert.equal(api.transferGoalInputs(proof,source,prior,allowance(),'savings_goal'),null);
 assert.equal(api.transferGoalInputs(structuredClone(proof),source,prior,allowance(),'goal_term'),null);
 assert.equal(api.transferGoalInputs(proof,source,{...prior,'savings.annualRate':null},allowance(),'goal_term'),null);
 assert.equal(api.goalSwitchTarget('savings_goal',old),false);assert.equal(api.goalSwitchTarget('deposit',version),false);
 assert.equal(api.proveGoalToolSwitch(issued(prefix+'срок накопления 8 месяцев',{...basis,savingsTargetEdit:old}),{...basis,savingsTargetEdit:old},allowance()),null);
 for(const body of ['используй рассчитанный срок','срок накопления 0 месяцев','срок накопления 601 месяц','срок накопления 2 года','срок накопления 8 рублей','срок кредита 8 месяцев','срок накопления 8 месяцев; ставка накоплений 18% годовых'])assert.equal(api.proveGoalToolSwitch(issued(prefix+body,basis),basis,allowance()),null,body);
});
test('financial goal transitions carry only registered compatible inputs, never a displayed result or a yield for another instrument',async()=>{
 const api=await import('../src/analyzer-recognition-goal-tool-switch.ts');
 const {recognitionGoalToolSwitchVersion:version}=await import('../src/analyzer-recognition-read-contract.ts');
 const {next}=await recognizedParent(),basis={...next,savingsTargetEdit:version};
 const parent={'savings.target':'12000000','savings.initialCapital':'2400000','savings.annualRate':'0','savings.months':'12'};
 const home='Для той же цели рассчитай ';
 const term='срок накопления: ежемесячный взнос 16000 рублей в месяц';
 const dep='вклад: используй её начальный капитал и срок; ставка вклада 12% годовых; без капитализации; без пополнений';
 for(const [cmd,wanted] of [[term,{'savings.initialCapital':'2400000','savings.target':'12000000','savings.annualRate':'0','savings.monthlyAddition':'1600000'}],
  [dep,{'deposit.principal':'2400000','deposit.months':'12','deposit.annualRate':'12','deposit.capitalization':false}]] as const){
  const source=issued(home+cmd,basis),proof=api.proveGoalToolSwitch(source,basis,allowance());assert.ok(proof,cmd);
  assert.deepEqual(api.transferGoalInputs(proof,source,parent,allowance()),wanted);
  assert.equal(api.transferGoalInputs(structuredClone(proof),source,parent,allowance()),null);
  assert.equal(api.transferGoalInputs(proof,source,{},allowance()),null);
 }
 const permuted=issued('По этой же цели посчитайте вклад: без пополнений; без капитализации; используйте срок и начальный капитал; ставка вклада 12% годовых',basis);
 assert.ok(api.proveGoalToolSwitch(permuted,basis,allowance()));
 for(const cmd of [dep.replace('без пополнений','без капитализации'),term.replace('в месяц','в год'),term.replace('16000 рублей в месяц','прошлый результат'),
  dep.replace('ставка вклада 12% годовых','ставка как у цели'),dep.replace('без пополнений','с пополнениями'),dep.replace('вклад','кредит')]){
  assert.equal(api.proveGoalToolSwitch(issued(home+cmd,basis),basis,allowance()),null,cmd);
 }
});
