import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { isRecognitionQuotedReply, partitionRecognitionQuotedReply, partitionRecognitionReply } from '../src/analyzer-recognition-cases.ts';
import { projectRecognition } from '../src/analyzer-recognition-catalogue.ts';
import { preparePublishedRecognitionQuestion } from '../src/analyzer-recognition-source-admission.ts';
import { prepareRecognitionDispatch, recognitionContract, recognitionDispatchBody } from '../src/analyzer-recognition-dispatch.ts';
import type { RecognitionCertificate } from '../src/analyzer-recognition-dispatch.ts';
import { decodeRecognitionSemantic, recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import { callRecognitionPrimary } from '../src/assistant-transport.ts';
import type { AssistantJournal } from '../src/assistant-workflow.ts';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const original = 'Сравни условия, в том числе комиссию и итоговую стоимость.';
const context = [{ alias: 'h1', display: 'Сохранённый итог' }];
const basis = { requestId: 'turn-test', sourceDigest: hash(JSON.stringify(original)),
  basisDigest: hash('authorized fixture'), contextDigest: recognitionDigest(context) };
const maxBytes = 262144;
const certificate: RecognitionCertificate = {
  contract: recognitionContract, primaryProfileId: 'offline-primary', revision: 'offline-certificate',
  provider: 'cloud', endpoint: 'https://foundation-models.api.cloud.ru/v1/chat/completions',
  model: 'offline-finance-model', counterId: 'test-counter', templateHash: 'test-template', deploymentScope: 'test',
  pathMaxRequestBytes: maxBytes, maxRequestBytes: maxBytes, contextLimit: 32768, outputLimit: 2400,
  p95Ms: 2000, timeoutMs: 10000, features: ['registry_compact'],
  price: { version: 'test-price', currency: 'RUB', inputRubPerMillion: '10', outputRubPerMillion: '20' },
};
const credentials = { apiKey: 'offline-synthetic-credential' };
const narrow = projectRecognition({ candidates: ['calc:fee_assessment'], complete: true }, basis, context, maxBytes);
const broad = projectRecognition({ candidates: [], complete: false }, basis, context, maxBytes);
assert.equal(narrow.status, 'projection_ready');
assert.equal(broad.status, 'projection_ready');
const input = { original, context, projection: narrow.projection, basis, deploymentScope: 'test',
  primaryProfileId: 'offline-primary', requiredFeatures: [], maxOutputTokens: 200, tailMs: 10000 };

function ports(inputBound = 1500) {
  let counted = 0;
  return {
    get counted() { return counted; },
    now: () => performance.now(),
    current: async () => true,
    async countTokens(body: string, wireDigest: string) {
      counted++;
      assert.equal(hash(body), wireDigest);
      return { wireDigest, templateHash: certificate.templateHash, counterId: certificate.counterId,
        model: certificate.model, method: 'certified_upper' as const, inputBound };
    },
  };
}
const prepare = (profile: RecognitionCertificate | null = certificate, draft = input, controls = ports()) =>
  prepareRecognitionDispatch({ ...draft, deadline: performance.now() + 30000 }, profile, controls);

function journal() {
  let reserves = 0, settlements = 0;
  const record: AssistantJournal = {
    receipt: { fingerprint: 'f'.repeat(64), calls: [] },
    async persist() { assert.fail('legacy persistence path'); },
    async reserve() { assert.fail('legacy reservation path'); },
    async settle() { assert.fail('legacy settlement path'); },
    async recordDispatch(index, bound, call) {
      assert.equal(index, 0);
      assert.equal(record.receipt.calls.length, 0);
      assert.deepEqual(bound, { modelVersion: certificate.model, inputTokens: 1500, outputTokens: 200 });
      record.receipt.calls[index] = call;
      reserves++;
    },
    async recordSettlement(index, call) {
      assert.equal(record.receipt.calls[index]?.state, 'sent');
      record.receipt.calls[index] = call;
      settlements++;
    },
  };
  return { record, get reserves() { return reserves; }, get settlements() { return settlements; } };
}

test('semantic body binds the complete input, one prompt, original schema and certified token bound', async () => {
  const count = ports();
  const result = await prepare(certificate, input, count);
  assert.equal(result.status, 'ready');
  const { quote } = result;
  const body = JSON.parse(recognitionDispatchBody(quote, certificate));
  assert.equal(body.model, certificate.model);
  assert.equal(body.messages.length, 2);
  assert.match(body.messages[0].content, /^Protocol cashneuro-semantic-http\/2\nТы переводишь/);
  assert.equal(JSON.parse(body.messages[0].content.split('\nJSON Schema:\n')[1]).$id, 'urn:cashneuro:semantic:9');
  const user = JSON.parse(body.messages[1].content);
  assert.deepEqual(user, { original, registry: JSON.parse(narrow.projection.payload), context });
  assert.equal(quote.bytes, Buffer.byteLength(quote.body));
  assert.equal(count.counted, 1);
  assert.equal(quote.reserveAtoms, 19000000n);
  assert.equal(quote.representation, 'plain');
  assert.throws(() => recognitionDispatchBody({ ...quote, body: quote.body + ' ' }, certificate), /ANALYZER_DISPATCH_MISMATCH/);
  assert.throws(() => recognitionDispatchBody(quote, { ...certificate, revision: 'other' }), /ANALYZER_DISPATCH_MISMATCH/);
});

test('one quote closes one immutable reply under the exact projected catalogue and current frame', async () => {
  const ready = await prepare();
  assert.equal(ready.status, 'ready');
  const same = projectRecognition({ candidates: ['calc:fee_assessment'], complete: true }, basis, context, maxBytes);
  assert.equal(same.status, 'projection_ready');
  assert.equal(same.projection.payload, narrow.projection.payload);
  const raw = JSON.stringify({ tasks: [{
    action: 'compute', subject: 'fee', operation: 'fee_assessment', parameters: { 'scenario.base': '100000 рублей' }
  }] });
  const work = { tick() {} };
  assert.throws(() => partitionRecognitionQuotedReply(raw, ready.quote, same.projection, work),
    /ANALYZER_REPLY_QUOTE_MISMATCH/u);
  assert.throws(() => partitionRecognitionQuotedReply(raw, { ...ready.quote }, narrow.projection, work),
    /ANALYZER_REPLY_QUOTE_MISMATCH/u);
  const closed = partitionRecognitionQuotedReply(raw, ready.quote, narrow.projection, work, () => 'fee_tariff_bounded');
  const structural = partitionRecognitionReply(raw, narrow.projection, basis, work, () => 'fee_tariff_bounded');
  assert.deepEqual(closed, structural);
  assert.equal(isRecognitionQuotedReply(closed, narrow.projection, basis), true);
  assert.equal(isRecognitionQuotedReply(structural, narrow.projection, basis), false);
  assert.equal(isRecognitionQuotedReply(structuredClone(closed), narrow.projection, basis), false);
  assert.equal(isRecognitionQuotedReply(closed, same.projection, basis), false);
  for (const key of ['requestId', 'sourceDigest', 'basisDigest'] as const) {
    assert.equal(isRecognitionQuotedReply(closed, narrow.projection, { ...basis, [key]: 'different' }), false);
  }
  for (const obj of [closed.frame, closed.frame.tasks, closed.rows, closed.rows[0], closed.candidateTasks,
    closed.blocked, closed.rows[0]!.task.parameters]) assert.equal(Object.isFrozen(obj), true);
  assert.throws(() => { closed.frame.tasks[0]!.parameters = {}; }, TypeError);
  assert.throws(() => partitionRecognitionQuotedReply(raw, ready.quote, narrow.projection, work),
    /ANALYZER_REPLY_QUOTE_MISMATCH/u);

  const other = await prepare();
  assert.equal(other.status, 'ready');
  assert.throws(() => partitionRecognitionQuotedReply('not JSON', other.quote, narrow.projection, work),
    /ANALYZER_WIRE_JSON_INVALID/u);
  assert.throws(() => partitionRecognitionQuotedReply(raw, other.quote, narrow.projection, work),
    /ANALYZER_REPLY_QUOTE_MISMATCH/u);
});

test('byte and profile guards run before counting; compact is only used when necessary and certified', async () => {
  const draft = { ...input, projection: broad.projection };
  const plain = await prepare(certificate, draft);
  assert.equal(plain.status, 'ready');
  const exact = { ...certificate, maxRequestBytes: plain.quote.bytes, pathMaxRequestBytes: plain.quote.bytes };
  assert.equal((await prepare(exact, draft)).status, 'ready');
  const lower = { ...exact, maxRequestBytes: plain.quote.bytes - 1, pathMaxRequestBytes: plain.quote.bytes - 1 };
  const count = ports();
  const refused = await prepare({ ...lower, features: [] }, draft, count);
  assert.equal(refused.status, 'request_bytes_limit');
  assert.equal(count.counted, 0);
  const compact = await prepare(lower, draft);
  assert.equal(compact.status, 'ready');
  assert.equal(compact.quote.representation, 'registry-compact/1');
  assert.ok(compact.quote.bytes < plain.quote.bytes);
  assert.equal((await prepare(null)).status, 'profile_not_ready');
  assert.equal((await prepare({ ...certificate, endpoint: 'https://example.test/other' })).status, 'profile_not_ready');
  assert.equal((await prepare({ ...certificate, maxRequestBytes: 131072 })).status, 'profile_not_ready');
  assert.equal((await prepare({ ...certificate, contextLimit: 1000 })).status, 'context_limit');
  assert.equal((await prepare(certificate, input, { ...ports(), current: async () => false })).status, 'before_admission_stale_or_deadline');
});

test('actual HTTP code sends the exact quoted bytes after reservation and replays without another send', async () => {
  const result = await prepare();
  assert.equal(result.status, 'ready');
  const { quote } = result;
  const ledger = journal();
  const raw = JSON.stringify({ tasks: [], issues: [{ kind: 'ambiguous', quote: 'комиссию' }] });
  let sends = 0;
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(url, certificate.endpoint);
    assert.equal(init?.body, quote.body);
    assert.equal(ledger.reserves, 1);
    assert.equal(ledger.record.receipt.calls[0]?.state, 'sent');
    sends++;
    return Response.json({ model: certificate.model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: raw } }],
      usage: { prompt_tokens: 1200, completion_tokens: 20, total_tokens: 1220 } });
  };
  const first = await callRecognitionPrimary(credentials, fetcher, certificate, quote, ledger.record, 'allow');
  assert.equal(first.replayed, false);
  assert.deepEqual(decodeRecognitionSemantic(String(first.value)), JSON.parse(raw));
  const second = await callRecognitionPrimary(credentials, fetcher, certificate, quote, ledger.record, 'replay_only');
  assert.equal(second.replayed, true);
  assert.equal(sends, 1);
  assert.equal(ledger.reserves, 1);
  assert.equal(ledger.settlements, 1);
});

test('unknown HTTP delivery retains one reservation and refuses a resend', async () => {
  const result = await prepare();
  assert.equal(result.status, 'ready');
  const ledger = journal();
  let sends = 0;
  const fail: typeof fetch = async () => {
    sends++;
    throw new Error('test network failure');
  };
  for (let i = 0; i < 2; i++) {
    await assert.rejects(callRecognitionPrimary(credentials, fail, certificate, result.quote, ledger.record, 'allow'),
      /ASSISTANT_DELIVERY_UNKNOWN/);
  }
  assert.equal(ledger.reserves, 1);
  assert.equal(sends, 1);
  assert.equal(ledger.record.receipt.calls[0]?.state, 'unknown');
});

test('semantic transport never starts HTTP if the deadline expires during admission',async()=>{
 const result=await prepare();
 assert.equal(result.status,'ready');
 const ledger=journal(),dispatch=ledger.record.recordDispatch!;
 ledger.record.recordDispatch=async (...args)=>{
  await dispatch(...args);
  const deadline=args[3]!;
  // Deterministically simulate a delayed admission callback without waiting
  // for the original test certificate deadline, or changing the sealed quote.
  const real=performance.now;
  const override=Object.getOwnPropertyDescriptor(performance,'now');
  Object.defineProperty(performance,'now',{configurable:true,value:()=>deadline+1});
  restore=()=>{if(override)Object.defineProperty(performance,'now',override);else Reflect.deleteProperty(performance,'now');};
  assert.notEqual(performance.now,real);
 };
 let restore=()=>{},sends=0;
 const dispositions:unknown[]=[];
 const settle=ledger.record.recordSettlement!;
 ledger.record.recordSettlement=async(index,call,disposition)=>{
  dispositions.push(disposition);await settle(index,call,disposition);
 };
 try{
  for(let i=0;i<2;i++)await assert.rejects(callRecognitionPrimary(credentials,async()=>{sends++;throw Error('expired HTTP request');},certificate,result.quote,ledger.record,'allow'),
   /ASSISTANT_TURN_DEADLINE/);
  assert.equal(sends,0);
  assert.equal(ledger.reserves,1);
  assert.deepEqual(dispositions,['not_sent']);
  assert.equal(ledger.record.receipt.calls.length,1);
  assert.equal(ledger.record.receipt.calls[0]?.state,'failed');
 }finally{restore();}
});

test('validated numeric space never sends altered input or borrows normalized byte limits',async()=>{
 const raw='Посчитай 10% от 1\u00a0234\u202f567 рублей';
 const original=await preparePublishedRecognitionQuestion(raw);
 assert.equal(original,raw);
 const basis={...input.basis,sourceDigest:hash(JSON.stringify(original))};
 const projection=projectRecognition({candidates:['calc:fee_assessment'],complete:true},basis,context,maxBytes);
 assert.equal(projection.status,'projection_ready');
 const exact={...input,original,basis,projection:projection.projection};
 const result=await prepare(certificate,exact);
 assert.equal(result.status,'ready');
 const body=recognitionDispatchBody(result.quote,certificate);
 assert.equal(JSON.parse(JSON.parse(body).messages[1].content).original,raw);
 assert.equal(result.quote.bytes,Buffer.byteLength(body,'utf8'));
 const normalized=raw.replace(/[\u00a0\u202f]/gu,' ');
 assert.equal(Buffer.byteLength(body,'utf8')-Buffer.byteLength(body.replace(raw,normalized),'utf8'),3);
 assert.equal((await prepare(certificate,{...exact,original:normalized})).status,'projection_or_proof_incomplete');
 const justUnder={...certificate,features:[],maxRequestBytes:result.quote.bytes-1,pathMaxRequestBytes:result.quote.bytes-1};
 const notCounted=ports();
 assert.equal((await prepare(justUnder,exact,notCounted)).status,'request_bytes_limit');
 assert.equal(notCounted.counted,0);
});
