import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import {
  matchesRecognitionPublication, prepareRecognitionPublication, recognitionPublicationVersion,
} from '../src/analyzer-recognition-publication.ts';
import type { RecognitionPublicationEvidence } from '../src/analyzer-recognition-publication.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const key = new Uint8Array(32).fill(17);
const requestId = 'c0d56f0b-cf0a-4362-aa63-046c78ae9a44';
const scope = {
  ownerId: 'private-test-owner',
  chatId: '9925b78a-ba33-4111-b2a8-6c8c0d02cf8a',
  chatEpoch: '7c7c75fe-92d2-48ad-b9e7-fb5c8600273e',
  generation: 'f13defcf-eb10-48be-835c-e7798aa5b71e',
};
const syntheticSource = 'Условный тестовый вклад, без реальных данных.';
const frame = { requestId, sourceDigest: digest(JSON.stringify(syntheticSource)),
  basis: { ...scope, registryVersion: String(recognitionWire.registry.version), dataRevision: '7', accessRevision: '3' } };

const seed: RecognitionPublicationEvidence = {
  requestId, scope, requestFingerprint: digest('existing authenticated request fingerprint'),
  sourceDigest: frame.sourceDigest, basisDigest: recognitionDigest(frame.basis), planDigest: null,
  resultDigest: recognitionDigest({ outcomes: [{ id: 'one', status: 'unresolved' }] }),
  dependencyDigest: recognitionDigest([]),
};
const work = () => {
  let units = 0;
  return { tick(amount = 1) { units += amount; assert.ok(units <= 65536); } };
};

test('publication binds a genuine compiled Plan and verified calculator execution without retaining source or output bytes', async () => {
  // Synthetic DB authority/authorization only. Calculator, compiler and
  // result verification are the actual implementation; no provider/DB here.
  const { envelope } = await compileRecognitionPlan({ ...frame, nodes: [{
    action: 'compute', visible: true, proof: 'true', variant: 'registered', id: 'deposit',
    subject: 'deposit', operation: 'deposit', parameters: { 'deposit.principal': '1000000', 'deposit.annualRate': '5',
      'deposit.months': '12', 'deposit.capitalization': false },
  }], bindings: [] }, {
    current: async () => true,
    verifyNode: async (_node, descriptor) => descriptor.adapter === 'calculator',
    verifyBinding: async () => false,
  }, work());
  assert.ok(envelope);
  const execution = await executeRecognitionPlan(envelope, {
    ...recognitionCalculatorExecutionPorts(),
    claimExecution: async () => true,
    current: async () => true,
    verifyResultBinding: async () => false,
    materialize: async () => assert.fail('Unexpected materialization'),
    validateMaterialized: async (step, registered) => step.operation === registered.key,
    classifyError: async () => 'global',
  }, work());
  assert.equal(execution.status, 'ok');
  assert.equal(execution.metrics.invocations, 1);
  assert.ok(execution.outputs.length > 0);
  const evidence: RecognitionPublicationEvidence = {
    ...seed, basisDigest: envelope.basisDigest, planDigest: envelope.planDigest,
    resultDigest: recognitionDigest(execution), dependencyDigest: recognitionDigest([]),
  };
  const receipt = prepareRecognitionPublication(evidence, key);
  assert.ok(Object.isFrozen(receipt));
  assert.equal(receipt.version, recognitionPublicationVersion);
  assert.equal(receipt.planDigest, envelope.planDigest);
  const serialized = JSON.stringify(receipt);
  assert.ok(serialized.length < 1024);
  for (const privateValue of [syntheticSource, scope.ownerId, scope.chatId, scope.chatEpoch, scope.generation,
    JSON.stringify(execution.outputs)]) assert.ok(!serialized.includes(privateValue));
  // JSONB object key order is irrelevant; all typed fields must still match.
  const restored = Object.fromEntries(Object.entries(JSON.parse(serialized)).reverse());
  assert.equal(matchesRecognitionPublication(restored, evidence, key), true);
  assert.equal(matchesRecognitionPublication(restored, { ...evidence, planDigest: null }, key), false);
  assert.equal(matchesRecognitionPublication(restored, { ...evidence, resultDigest: recognitionDigest({ ...execution, status: 'partial' }) }, key), false);
});

test('planless receipt is explicit and bound to the exact authorized request, life cycle and dependency set', () => {
  const receipt = prepareRecognitionPublication(seed, key);
  assert.equal(receipt.planDigest, null);
  assert.equal(matchesRecognitionPublication(receipt, seed, key), true);
  const changes: Partial<RecognitionPublicationEvidence>[] = [
    { requestId: 'd99cd95b-1e1e-473f-a23f-933a4425c391' },
    { requestFingerprint: digest('updated authenticated payload') },
    { sourceDigest: digest('changed exact safe text') },
    ...Object.keys(scope).map(field => ({ scope: { ...scope, [field]: scope[field as keyof typeof scope] === scope.ownerId
      ? 'other-test-owner' : '5bab9c99-6ab7-404f-ab46-fbbe2cf6970d' } })),
    { basisDigest: recognitionDigest({ ...frame.basis, dataRevision: '8' }) },
    { basisDigest: recognitionDigest({ ...frame.basis, accessRevision: '4' }) },
    { planDigest: digest('different compiled plan') },
    { dependencyDigest: recognitionDigest(['ef25067b-0ed0-434d-9610-7188a2857a1f']) },
  ];
  for (const changed of changes) assert.equal(matchesRecognitionPublication(receipt, { ...seed, ...changed }, key), false);
});

test('unknown purpose, malformed storage and other wrapping key are rejected; issuing needs valid fixed-width evidence', () => {
  const receipt = prepareRecognitionPublication(seed, key);
  const wrongKey = new Uint8Array(32).fill(19);
  for (const invalid of [null, [], { result: receipt }, { ...receipt, version: 'cashneuro-recognition-publication/0' },
    { ...receipt, mac: 'a'.repeat(64) }, { ...receipt, mac: receipt.mac.toUpperCase() },
    { ...receipt, mac: receipt.mac + '\n' }, { ...receipt, resultDigest: digest('other') },
    { ...receipt, details: 'not an allowed field' }]) assert.equal(matchesRecognitionPublication(invalid, seed, key), false);
  assert.equal(matchesRecognitionPublication(receipt, seed, wrongKey), false);
  assert.throws(() => prepareRecognitionPublication({ ...seed, planDigest: '' }, key), /ANALYZER_PUBLICATION_EVIDENCE_INVALID/);
  assert.throws(() => prepareRecognitionPublication({ ...seed, dependencyDigest: 'a'.repeat(65) }, key), /ANALYZER_PUBLICATION_EVIDENCE_INVALID/);
  assert.throws(() => prepareRecognitionPublication(seed, key.subarray(0, 31)), /ANALYZER_PUBLICATION_KEY_INVALID/);
});

// The SQL port mirrors already authorized immutable rows, signed afresh with
// this test's key; no mutation of a real journal or bypass of a DB trigger.
test('signed C06 /2 and saved-view markers are checked before same-ID and transcript interpretation',async()=>{
  const {recognitionPublicationReader}=await import('../src/analyzer-recognition-publication-reader.ts');
  const {projectRecognitionTranscript}=await import('../src/analyzer-recognition-transcript-state.ts');
  const {nextStoreVersion,recognitionCheckpointVersion,savingsHorizonClarificationNotice,savingsHorizonClarificationVersion}=await import('../src/analyzer-recognition-read-contract.ts');
  const {stableJSON}=await import('../src/finance-history.ts');
  const {issueRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
  const {bindRecognitionCalculatorWithSavingsHorizon,recognitionCalculatorClarificationPrompt}=await import('../src/analyzer-recognition-calculator-binding.ts');
  const text='Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых';
  const sourceDigest=digest(JSON.stringify(text)), reader=recognitionPublicationReader(scope,key);
  const expected={checkpointMac:null,checkpointHead:null,recognitionScopeVersion:1 as const,erasureRevision:'0',globalRevision:0,
    dataRevision:'7',accessRevision:'3',timezone:'Europe/Moscow'};
  const now='2026-12-18T19:00:00.000Z', global={revision:0,filter:{},touched:{}};
  const request={version:nextStoreVersion,body:{id:requestId,text,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0},
    recognition:{certificate:recognitionDigest(null),publication:recognitionCheckpointVersion}};
  const rowTemplate={id:requestId,chat_id:scope.chatId,chat_epoch:scope.chatEpoch,generation:scope.generation,state:'completed',
    request,expected,input:{now,global},anchorExact:now,periodExact:now};
  const basis=reader.recognitionBasis(rowTemplate,true),basisDigest=recognitionDigest(basis);
  const extracted=issueRecognitionExtractionSource({requestId,sourceDigest,basisDigest},text,{basisDigest,complete:true,entities:[]},work());
  assert.equal(extracted.status,'issued');
  const draft=bindRecognitionCalculatorWithSavingsHorizon(extracted.source,basis,work());
  assert.equal(draft.status,'savings_horizon_pending');
  const gap=draft.gap;
  const prompt=recognitionCalculatorClarificationPrompt(gap);
  const requestFingerprint=digest(nextStoreVersion+'\0'+stableJSON(request));
  const template={reply:{id:requestId,answer:{registryVersion:'test',mode:'clarification',notice:{kind:'clarification',code:prompt.code},
    text:prompt.text,generation:scope.generation,revision:expected.dataRevision,computedAt:now},result:{version:recognitionCheckpointVersion,
    status:'planless',planDigest:null as string|null,replayed:false,asOfRevision:expected.dataRevision,understandingCalls:0}},
    staged:{outcomes:[{id:'request',status:'clarify',nodes:[] as unknown[],pendingClarification:gap as unknown}],
      execution:null as unknown,planDigest:null as string|null}};
  assert.equal(prompt.code,savingsHorizonClarificationNotice);
  type Candidate=typeof template;
  async function check(mutate:(x:Candidate)=>void,invalid:boolean,withDependencies=false,parent:'none'|'v1'|'v2'='none'){
    const result=structuredClone(template);
    const otherExpected:Parameters<typeof reader.recognitionBasis>[0]['expected']=parent==='none'?expected:{...expected,checkpointHead:scope.chatId,checkpointMac:digest('authenticated parent'),
      clarificationTargetDigest:digest('authenticated parent target'),...(parent==='v2'?{clarificationProtocol:savingsHorizonClarificationVersion}:{})};
    const otherRow={...rowTemplate,expected:otherExpected};
    const otherBasisDigest=recognitionDigest(reader.recognitionBasis(otherRow,true));
    if(parent!=='none')result.staged.outcomes[0]!.pendingClarification={...gap,frame:{...gap.frame,basisDigest:otherBasisDigest}};
    mutate(result);
    const transaction='5bab9c99-6ab7-404f-ab46-fbbe2cf6970d';
    const transactions=withDependencies?[transaction]:[];
    const evidence={requestId,scope,requestFingerprint,sourceDigest,basisDigest:otherBasisDigest,planDigest:result.staged.planDigest,
      resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest({transactions,statementFiles:[]})};
    const publication=prepareRecognitionPublication(evidence,key);
    assert.equal(matchesRecognitionPublication(publication,evidence,key),true,'negative fixture must still authenticate');
    const checkpoint={version:recognitionCheckpointVersion,head:requestId,mac:publication.mac};
    const row={...otherRow,reply:result.reply};
    const db={async query(sql:string){
      if(sql.includes('FROM finance.analyzer_chat c JOIN'))return {rows:[{conversation:checkpoint,headChatEpoch:scope.chatEpoch,
        headGeneration:scope.generation,accessRevision:expected.accessRevision,erasureRevision:expected.erasureRevision,timezone:expected.timezone}]};
      if(sql.includes('AS recognized,'))return {rows:[{id:requestId,recognized:true,current:true}]};
      if(sql.includes('FROM finance.analyzer_task_request'))return {rows:[row]};
      if(sql.includes('FROM finance.analyzer_message'))return {rows:[{chat_id:scope.chatId,question:text,answer:result.reply.answer,
        request:request.body,context:null,action_id:null}]};
      if(sql.includes('FROM finance.assistant_run'))return {rows:[{workflow:nextStoreVersion,
        receipt:{fingerprint:requestFingerprint,calls:[],result,conversation:{publication,checkpoint}}}]};
      if(sql.includes('FROM finance.analyzer_statement_dependency'))return {rows:[]};
      if(sql.includes('FROM finance.analyzer_dependency'))return {rows:transactions.map(transaction_id=>({transaction_id}))};
      if(sql.includes('FROM finance.transaction'))return {rows:transactions.map(id=>({id})),rowCount:transactions.length};
      if(sql.includes('FROM finance.analyzer_globals'))return {rows:[{revision:0,invalidated:false,snapshot:global,generation:scope.generation}]};
      throw Error('Unexpected readonly query: '+sql);
    }} as unknown as Parameters<typeof reader.readPublication>[0];
    if(invalid)await assert.rejects(reader.readPublication(db,row),/AI_STATE_CHANGED/);
    else assert.equal((await reader.readPublication(db,row)).stored.reply.answer.notice?.code,result.reply.answer.notice.code);
    const state={registryVersion:'test',chats:[{id:scope.chatId,chatEpoch:scope.chatEpoch,messages:[{
      id:requestId,question:text,answer:result.reply.answer,actionId:null,createdAt:now,
    }]}]} as unknown as Parameters<typeof projectRecognitionTranscript>[3];
    const snapshot=await projectRecognitionTranscript(db,scope.ownerId,{generation:scope.generation,revision:expected.dataRevision},state,key,true);
    assert.equal(snapshot.chats[0]?.messages[0]?.answer.mode,invalid?'unavailable':'clarification');
    assert.equal(snapshot.chats[0]?.messages[0]?.answer.notice?.code,invalid?undefined:result.reply.answer.notice.code);
  }
  await check(()=>{},false);
  await check(x=>{x.staged.outcomes[0]!.pendingClarification={...draft.gap,frame:{...draft.gap.frame,sourceDigest:digest('different utterance')}};},true);
  await check(x=>{x.staged.outcomes[0]!.id='unrelated';},true);
  await check(x=>{x.staged.outcomes[0]!.status='unresolved';},true);
  await check(x=>{x.staged.planDigest=x.reply.result.planDigest=digest('unexpected sealed plan');},true);
  await check(x=>{x.staged.outcomes=[];},true);
  await check(x=>{x.reply.result.status='partial';},true);
  await check(x=>{x.reply.answer.notice.code='ANALYZER_DEPOSIT_TERM_REQUIRED';},true);
  await check(x=>{Object.assign(x.reply.answer.notice,{details:'not allowed'});},true);
  await check(x=>{x.reply.answer.generation=scope.chatEpoch;},true);
  await check(x=>{x.reply.answer.revision='6';},true);
  await check(x=>{x.reply.answer.computedAt='2026-12-17T19:00:00.000Z';},true);
  await check(()=>{},true,false,'v1');
  await check(()=>{},true,false,'v2');
  await check(()=>{},true,true);

  // The signed envelope is genuine in each case. Use the same non-C06
  // control before introducing any saved-view marker: the /2 checker must
  // not be the reason the negative controls are rejected.
  const {recognitionSavedCashViewPlaceholder,recognitionSavedViewVersion}=await import('../src/analyzer-recognition-saved-view-receipt.ts');
  const ordinary=(x:Candidate)=>{
    x.reply.answer.notice.code='ANALYZER_DEPOSIT_TERM_REQUIRED';
    x.reply.answer.text='Обычное уточнение';
    Object.assign(x.staged,{outcomes:[{id:'request',status:'clarify',nodes:[]}]});
  };
  const output={version:recognitionSavedViewVersion,view:'cash_shortage_days',frame:{requestId,sourceDigest,basisDigest},
    parent:{version:recognitionCheckpointVersion,head:scope.chatId,mac:digest('native checkpoint')},parentPlanDigest:digest('native plan')};
  await check(ordinary,false);
  for(const branch of [{id:'request',status:'view_ready',output},
    {id:'request',status:'semantic_ready',output:{...output,version:'cashneuro-recognition-saved-view/9'}},
    {id:'request',status:'view_ready',output:null}]){
    await check(x=>{ordinary(x);Object.assign(x.staged,{outcomes:[branch]});},true);
  }
  await check(x=>{ordinary(x);x.reply.answer.text=recognitionSavedCashViewPlaceholder;},true);
});
