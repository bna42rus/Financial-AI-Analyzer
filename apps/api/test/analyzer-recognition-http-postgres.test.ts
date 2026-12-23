import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {matchedCivilMonthPeriods} from '../../../packages/analyzer/src/civil-day-window.ts';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import {baseMonthlyCost,rubAmount,rubAtoms,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {customerCostShadowMonthVersion,inspectCustomerCostShadow} from './recognition-customer-cost-shadow.ts';
import {analyzerCycle} from '../src/analyzer.ts';
import {reserveAssistantCall,settleAssistantCall} from '../src/assistant-db-accounting.ts';
import {reserveCost,settleCost} from '../src/analyzer-cost.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import type { ReportSection } from '../../../packages/analyzer/src/report.ts';
import { strict as assert } from 'node:assert';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, test, type TestContext } from 'node:test';
import type { PoolClient } from 'pg';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { nextPublicationSessionGuard, withNextPublicationSession } from '../src/analyzer-next-session-latch.ts';
import type { NextRecognitionPublicationReply } from '../src/analyzer-next-store.ts';
import { recognitionContract } from '../src/analyzer-recognition-dispatch.ts';
import { verifiesRecognitionDisplayMetadata } from '../src/analyzer-recognition-display-policy.ts';
import type { RecognitionCertificate } from '../src/analyzer-recognition-dispatch.ts';
import { createRecognitionHttpCounterfactualParserProbe, createRecognitionHttpDepositIntentFixture, createRecognitionHttpTestRuntime, isDeliveredRecognitionHttpStages, matchesRecognitionHttpBasis } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { completionEndpoints } from '../src/benchmark-transport.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { acceptAccount, acceptObservation, commitFinance, editFinance, financeView, importEpoch, prepareFinance, previewFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import type { Config } from '../src/types.ts';
import { postgresFixture } from './postgres.ts';
import { beginLocalRecognitionHttpObservation, beginSyntheticParserRecognitionHttpObservation } from './recognition-independent-http-evidence.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import {seedSyntheticMetricStatementMonth,seedSyntheticMetricStatementWindow,seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

let pg: Awaited<ReturnType<typeof postgresFixture>>;
let config: Config;
let local: Awaited<ReturnType<typeof createServer>>;
let mock: Awaited<ReturnType<typeof createServer>>;
let firstCookie: string, foreignCookie: string, generation: string, foreignGeneration: string;
let legacyCalls = 0, mockCalls = 0;
let standardFixtureLabels:ReadonlyMap<number,string> = new Map();
const password = 'Synthetic recognition HTTP password 128!';
const localQuestion = 'Доходы за октябрь 2026 года';
const referenceTask = { action: 'compute', subject: 'report', operation: 'sum', parameters: { 'analysis.metric': 'income' },
  conditions: { rows: { field: 'period', op: 'eq', value: { start: '2026-10-01', end: '2026-11-01' } } } };
let syntheticSemantic: unknown = { tasks: [referenceTask] };
let syntheticQuestion = localQuestion;
let onMock: (() => Promise<void>) | undefined;
const observedStages = new Map<string, readonly RecognitionHttpStageObservation[]>();
const stageDeliveries = new Map<string, number>();
function rememberStages(observations: readonly RecognitionHttpStageObservation[]) {
  const requestId = observations[0]?.requestId;
  if (!requestId) throw Error('SYNTHETIC_OBSERVATION_WITHOUT_REQUEST');
  stageDeliveries.set(requestId, (stageDeliveries.get(requestId) ?? 0) + 1);
  observedStages.set(requestId, observations);
}


async function within<T>(user: string, fn: (db: PoolClient) => Promise<T>) {
  const db = await pg.finance.connect();
  try {
    await db.query('BEGIN');
    await prepareFinance(db, user);
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}

// Give each sequential case its own reserved test client IP, while the actual
// Postgres-backed endpoint and IP rate budgets still apply within each case.
// Sessions/cookies and cross-actor assertions are unchanged.
let clientIndex = 0;
beforeEach(() => { clientIndex++; });

function call(server: Awaited<ReturnType<typeof createServer>>, path: string, payload: unknown, cookie?: string,
  headers: Record<string, string> = {}) {
  return server.fastify.inject({ method: 'POST', url: path, remoteAddress: '192.0.2.' + (1 + clientIndex), payload: payload as Record<string, unknown>,
    headers: { origin: config.origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers } });
}
async function signIn(user: string) {
  const login = await call(local, '/auth/sign-in/email', { email: user + '@example.test', password });
  assert.equal(login.statusCode, 200, login.body);
  return login.cookies.map(c => c.name + '=' + c.value).join('; ');
}

function certificate(): RecognitionCertificate {
  const provider = config.assistantProvider!;
  return {
    contract: recognitionContract, primaryProfileId: 'authenticated-http-fixture', revision: 'fixed-local-certificate',
    provider: 'cloud', endpoint: completionEndpoints.cloud, model: provider.model.bound.modelVersion,
    counterId: 'synthetic-counter-exact-fixture', templateHash: 'synthetic-template-fixture', deploymentScope: 'test',
    pathMaxRequestBytes: 262144, maxRequestBytes: 262144, contextLimit: 32768, outputLimit: 1800,
    p95Ms: 200, timeoutMs: 5000, features: [], price: provider.policy.price,
  };
}
async function complete(body: string) {
  assert.ok(body.includes(syntheticQuestion) && body.includes(recognitionContract.transportVersion));
  mockCalls++;
  const reserved = Number((await pg.owner.query("SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE state='reserved'")).rows[0].n);
  assert.equal(reserved, 1, 'admission/reservation must commit before synthetic provider invocation');
  await onMock?.();
  return Response.json({ model: certificate().model,
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(syntheticSemantic) } }],
    usage: { prompt_tokens: 1200, completion_tokens: 30, total_tokens: 1230 } });
}
const mockRuntime = (card: RecognitionCertificate, callback = complete) => createRecognitionHttpCounterfactualParserProbe({
  certificate: card, complete: callback,
  async countTokens(_body, wireDigest, active) {
    return { wireDigest, model: active.model, counterId: active.counterId, templateHash: active.templateHash, inputBound: 3000, method: 'exact' };
  },
}, undefined, rememberStages);

function fixtureProvider(projectId: string,projectLimitRub='45') {
  return createTestAssistantProvider(pg.finance, async () => {
    legacyCalls++;
    throw new Error('Legacy and real provider routes are prohibited in this test');
  }, { projectId, projectPeriodStart: '2020-01-01T00:00:00Z',
    projectPeriodEnd: '2100-01-01T00:00:00Z', projectLimitRub });
}

function naturalPresentationConfig(scenario: 'verified-inputs' | 'reject-changes' | 'stale-uncertain' | 'unsent-quote'): Config {
  // Durable unknown dispatch deliberately quarantines an entire project. Keep
  // that receipt in place and use an independent synthetic project per probe.
  return { ...config, assistantProvider: fixtureProvider('test/recognition-http-natural/' + scenario) };
}

type SyntheticPaidWindow=Readonly<{anchor:string;months:1|2}>;
async function seedHttpActor(user: string, extra?: Parameters<typeof seedAnalyzerStandardLedger>[2], explicitProfile = false, empty = false,
 paidWindow?:SyntheticPaidWindow) {
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())", [user, user + '@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)', [user]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())", [user + '-account', user, await hashPassword(password)]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,COALESCE($2::timestamptz,clock_timestamp()-interval '1 day'),'Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')", [user,paidWindow?.anchor??null]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+make_interval(months=>$2),'calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1", [user,paidWindow?.months??1]);
  return within(user, async db => {
    if (explicitProfile) await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')", [user]);
    const seeded = empty ? new Map<number,string>() : await seedAnalyzerStandardLedger(db, user, extra);
    return { seeded, generation: (await financeView(db, user)).generation };
  });
}
async function naturalPresentationActor(scenario: Parameters<typeof naturalPresentationConfig>[0]) {
  const user = 'natural-style-' + scenario, email = user + '@example.test';
  // A durable unknown attempt also fences this user's other cost projects.
  // Provision an equivalent private S-A ledger and its own real session.
  const owner = await seedHttpActor(user, undefined, true);
  return { user, generation: owner.generation, cookie: await signIn(user),
    serverConfig: { ...naturalPresentationConfig(scenario), analyzerNextEmails: [email] } };
}

async function openStockFixture() {
  observedStages.clear(); stageDeliveries.clear(); clientIndex=0;
  legacyCalls=0; mockCalls=0; onMock=undefined; syntheticQuestion=localQuestion; syntheticSemantic={tasks:[referenceTask]};
  pg = await postgresFixture();
  const provider = fixtureProvider('test/recognition-http');
  config = { profile: 'finance', pool: pg.finance, baseURL: 'https://api.example.test', origin: 'https://app.example.test',
    authSecret: token(), wrappingKey: randomBytes(32), environment: 'test', assistantProvider: provider,
    analyzerNextEmails: ['first@example.test'] };
  const first = await seedHttpActor('first');
  generation = first.generation;
  standardFixtureLabels = first.seeded;
  const second = await seedHttpActor('second',
    ['2026-10-09', 'T', 'transfer_in', 99999, 'Постороннее учебное поступление', 'salary']);
  foreignGeneration = second.generation;
  await seedEmptyCoverage('2026-08-01', '2026-08-31');
  await seedEmptyCoverage('2025-10-01', '2025-10-31');
  local = await createServer(config, createRecognitionHttpTestRuntime(undefined, undefined, observations => {
    rememberStages(observations);
    // Failing observer is called only after settlement, and cannot change it.
    throw Error('SYNTHETIC_OBSERVATION_SINK_FAILED');
  }));
  mock = await createServer(config, mockRuntime(certificate()));
  firstCookie = await signIn('first');
  foreignCookie = await signIn('second');
  assert.equal((await call(local, '/finance/assistant-profile', { timezone: 'Europe/Moscow' }, firstCookie)).statusCode, 200);
}
async function closeStockFixture() {
  await Promise.all([local?.close(), mock?.close()]);
  await pg?.close();
}

async function request(server: Awaited<ReturnType<typeof createServer>>, text = localQuestion, cookie = firstCookie,
  ownerGeneration = cookie === firstCookie ? generation : foreignGeneration) {
  const chat = await call(server, '/finance/analyzer-chat', { id: randomUUID(), create: true }, cookie);
  assert.equal(chat.statusCode, 200, chat.body);
  const c = chat.json();
  return { id: randomUUID(), chatId: c.id as string, chatEpoch: c.chatEpoch as string, text, globalRevision: 0,
    generation: ownerGeneration };
}
const route = (server: Awaited<ReturnType<typeof createServer>>, body: Awaited<ReturnType<typeof request>>, cookie = firstCookie) =>
  call(server, '/finance/analyzer-task', body, cookie);
const count = async (q: string, values: unknown[] = []) => Number((await pg.owner.query(q, values)).rows[0].n);
const reservations = (id: string) => count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE request_id=$1', [id]);
const messages = (id: string) => count('SELECT count(*) AS n FROM finance.analyzer_message WHERE id=$1', [id]);
const nextTurn = (head: Awaited<ReturnType<typeof request>>, text: string) => ({ ...head, id: randomUUID(), text });

async function seedEmptyCoverage(from: string, through: string, signed=true, user='first',onlyBank?:'tbank'|'sber') {
  return within(user, async db => {
    const workspace = await financeView(db, user);
    const batch = randomUUID();
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
      [user, batch, workspace.generation, randomUUID()]);
    const files: string[] = [];
    const synthetic:Parameters<ReturnType<typeof syntheticRecognitionCalendar>['record']>[3][number][]=[];
    assert.equal(workspace.accounts.length, 2);
    const covered=onlyBank?workspace.accounts.filter(a=>a.bankId===onlyBank):workspace.accounts;
    assert.ok(covered.length);
    for (const [i, account] of covered.entries()) {
      const file = randomUUID();
      files.push(file);
      await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
         statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
         VALUES($1,$2,$3,$4,'tbank',$5,0,false,$6,$7,'operation',0,true,$8)`,
        [user, file, batch, i + 1, file.replace(/-/gu, '').repeat(2), from, through, account.id]);
      synthetic.push({fileId:file,accountId:account.id,from,through,rows:[]});
    }
    if(signed)await syntheticRecognitionCalendar(config.assistantProvider!).record(db,user,workspace.generation,synthetic);
    return files.sort();
  });
}

async function addCashflow(day:string,value:string,actor:string,role:'income'|'expense') {
  return within(actor, async db => {
    const workspace = await financeView(db, actor);
    const accountId = workspace.accounts[0]!.id;
    const date = { precision: 'day' as const, date: day };
    const { transactionId } = await acceptObservation(db, actor, importEpoch(workspace), randomUUID(), null, {
      accountId, operationDate: date, postedDate: date, amountMinor: value, currency: 'RUB',
      merchantText: 'Учебное поступление', description: 'Проверка периода', bankCategory: 'Учебная категория',
      bankRefHmac: null, versions: { parser: 'synthetic-period-edit-1', normalizer: '1', sanitizer: '1' },
    }, role==='income'?'transfer_in':'purchase');
    const current = await financeView(db,actor);
    await editFinance(db,actor, { actionId: randomUUID(), generation: current.generation, revision: current.revision,
      intent: { kind: 'operation', id: transactionId, patch: { role, categoryId: null, subcategoryId: null } } });
    return transactionId;
  });
}
const addIncome=(day:string,value:string,actor='first')=>addCashflow(day,value,actor,'income');

async function financeHash(user: string | null = null) {
  const { rows } = await pg.owner.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(t) ORDER BY t.user_id,t.id) FROM finance.transaction t WHERE $1::text IS NULL OR t.user_id=$1) AS transactions,
    (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.user_id,l.id) FROM finance.link l WHERE $1::text IS NULL OR l.user_id=$1) AS links,
    (SELECT jsonb_agg(to_jsonb(a) ORDER BY a.user_id,a.id) FROM finance.account a WHERE $1::text IS NULL OR a.user_id=$1) AS accounts,
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.user_id,c.id) FROM finance.category c WHERE $1::text IS NULL OR c.user_id=$1) AS categories`,[user]);
  return recognitionDigest(rows);
}

async function ensureUnfilteredRecognitionScope() {
  const row = (await pg.owner.query("SELECT revision, snapshot FROM finance.analyzer_globals WHERE user_id='first'")).rows[0];
  const revision = Number(row?.revision ?? 0);
  if (!row || Object.keys(row.snapshot.filter).length === 0) return revision;
  const changed = await call(local, '/finance/analyzer-context', {generation, change:{id:randomUUID(),
    revision, filter:{}, touched:['period']}}, firstCookie);
  assert.equal(changed.statusCode, 200, changed.body);
  return Number(changed.json().revision);
}

// The public admin feed is a bounded sample. A change to one pinned row is
// observable as an exact page delta only in its own unsaturated database.
// Keep the full stock projection and its privacy assertions unchanged; never
// clear shared receipts, enlarge the public page, or infer result membership.
describe('stock control projection in an independent disposable database', {concurrency:false}, () => {
 before(openStockFixture); after(closeStockFixture);
test('safe control diagnostics recognize an exact durable local calculation without exposing private evidence', async () => {
  const query = 'SELECT control.analyzer_diagnostics(1,false) AS projection';
  const project = async (client: Pick<PoolClient,'query'> = pg.control) => (await client.query(query)).rows[0].projection;
  const revision = await ensureUnfilteredRecognitionScope();
  const before = await project();
  assert.equal(before.summary.requests, 0);
  assert.equal(before.omitted, 0);
  const prompt = 'Вклад 700017 рублей под 12% годовых на 2 месяца без капитализации.';
  const body = {...await request(local, prompt), globalRevision: revision};
  const observe = await beginLocalRecognitionHttpObservation(pg.owner, 'first', body);
  const response = await route(local, body);
  assert.equal(response.statusCode, 200, response.body);
  const observation = await observe(response, observedStages.get(body.id));
  assert.equal(response.json().result.status, 'ok');
  assert.equal(observation.evidence.stageJournal.observedCallReceipts, 0);
  const after = await project();
  const server = (j: typeof after) => j.routeCounts.server ?? 0;
  assert.equal(after.summary.requests, before.summary.requests + 1);
  assert.equal(after.summary.completed, before.summary.completed + 1);
  assert.equal(after.summary.errors, before.summary.errors);
  assert.equal(server(after), server(before) + 1);
  assert.equal(after.summary.calls, before.summary.calls);
  assert.equal(after.monetary.paid_atoms, before.monetary.paid_atoms);
  assert.equal(after.monetary.held_atoms, before.monetary.held_atoms);
  assert.equal(after.records.filter((row: {status:string;route:string;server_ms:number|null}) =>
    row.status==='completed' && row.route==='server' && row.server_ms===null).length,
  before.records.filter((row: {status:string;route:string;server_ms:number|null}) =>
    row.status==='completed' && row.route==='server' && row.server_ms===null).length + 1);
  const json = JSON.stringify(after);
  for (const privateValue of [prompt,'700017',body.id,body.chatId,body.chatEpoch,body.generation,'first@example.test',
    observation.evidence.stageJournal.publication.mac,observation.evidence.stageJournal.publication.planDigest]) {
    assert.ok(privateValue);
    assert.equal(json.includes(privateValue),false);
  }
  await assert.rejects(pg.finance.query(query), /permission denied/u);
  await assert.rejects(pg.control.query('SELECT receipt FROM finance.assistant_run'), /permission denied/u);

  // A published success cannot be relabeled by editing its sealed receipt.
  await assert.rejects(pg.owner.query(`UPDATE finance.assistant_run SET receipt=
    jsonb_set(receipt,'{conversation,checkpoint,mac}',to_jsonb(repeat('f',64)),false) WHERE request_id=$1`,
  [body.id]), /IMMUTABLE_ASSISTANT_RECEIPT/u);

  // A real zero-cost planless answer has no local execution proof. A mere
  // completed lifecycle row and absence of reservations cannot imply server.
  const ambiguous = {...await request(local, 'Какой итог?'), globalRevision: revision};
  const unknown = await route(local, ambiguous);
  assert.equal(unknown.statusCode, 200, unknown.body);
  assert.equal(unknown.json().result.status, 'planless');
  assert.equal(unknown.json().result.understandingCalls, 0);
  const limited = await project();
  assert.equal(server(limited),server(after));
  assert.equal(limited.summary.completed,after.summary.completed);
  assert.equal(limited.summary.errors,after.summary.errors+1);
});
});

describe('stock recognition HTTP and PostgreSQL', {concurrency:false}, () => {
 before(openStockFixture); after(closeStockFixture);

test('authenticated HTTP -> proved Semantic -> sealed Plan -> real PG read -> durable receipt; replay sends no model', async () => {
  const body = await request(local), old = await financeHash();
  const observe = await beginLocalRecognitionHttpObservation(pg.owner, 'first', body);
  const result = await call(local, '/finance/analyzer-task', body, firstCookie, { 'x-recognition-mode': 'model' });
  assert.equal(result.statusCode, 200, result.body);
  const reply = result.json();
  const observed = await observe(result, observedStages.get(body.id));
  assert.equal(observed.requestId, body.id);
  assert.equal(observed.financialBeforeHash, observed.financialAfterHash);
  assert.equal(observed.evidence.stageJournal.publication.planDigest, reply.result.planDigest);
  assert.equal(observed.evidence.execution?.outputs.length, 1);
  assert.equal(observed.evidence.request.text, body.text);
  assert.equal(observed.evidence.request.httpRequestId, body.id);
  const compiled = observed.evidence.plan;
  assert.ok(compiled);
  assert.equal(compiled.stage, 'compiled_plan');
  assert.equal(compiled.planDigest, reply.result.planDigest);
  assert.equal(compiled.plan.steps[0]?.id, compiled.sourceProof.node.id);
  assert.ok(Object.isFrozen(compiled.plan.steps[0]));
  const semantic = observed.evidence.semantic;
  assert.ok(semantic?.stage === 'verified_local_semantic' && semantic.mode === 'standalone');
  assert.deepEqual(semantic.semantic.tasks, [referenceTask]);
  assert.ok(Object.isFrozen(semantic.semantic.tasks[0]));
  assert.equal('routing' in observed.evidence, false);
  assert.equal(reply.id, body.id);
  assert.equal(reply.answer.mode, 'deterministic');
  assert.match(reply.answer.text, /45\s300,00 ₽/u);
  assert.match(reply.answer.text, /Полнота выписок не подтверждена/u);
  assert.equal(reply.answer.query?.metric, 'income');
  assert.equal(reply.answer.query?.grouping, 'none');
  assert.deepEqual(reply.answer.query?.filter, { from:'2026-10-01', through:'2026-10-31' });
  assert.equal(reply.answer.analysis?.value, '4530000');
  assert.ok(!reply.answer.result && !reply.answer.proposal);
  assert.equal(reply.result.understandingCalls, 0);
  assert.match(reply.result.planDigest, /^[a-f0-9]{64}$/u);
  assert.equal(await reservations(body.id), 0);
  assert.equal(await messages(body.id), 1);
  assert.ok(await count("SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1 AND user_id='first'", [body.id]) > 0);
  assert.equal(await count("SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1 AND user_id<>'first'", [body.id]), 0);
  const replay = (await route(local, body)).json();
  assert.equal(replay.result.replayed, true);
  assert.deepEqual(replay.answer, reply.answer);
  assert.equal(replay.result.planDigest, reply.result.planDigest);
  assert.equal(stageDeliveries.get(body.id), 1, 'replay must not invent a fresh compile');
  assert.equal(await messages(body.id), 1);
  assert.equal(old, await financeHash());
  assert.equal(legacyCalls, 0);
  assert.equal(mockCalls, 0);
  assert.equal((await call(local, '/finance/analyzer-task', body)).statusCode, 401);
  assert.equal((await route(local, body, foreignCookie)).statusCode, 403);
});

test('unsupported task and unapproved mock certificate do not execute or switch to legacy', async () => {
  const before = await financeHash();
  const body = await request(local, 'Покажи список операций по дням за октябрь 2026 года');
  const response = await route(local, body);
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().result.planDigest, null);
  assert.equal(response.json().answer.mode, 'unavailable');
  assert.equal(await reservations(body.id), 0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1', [body.id]), 0);
  assert.equal(before, await financeHash());
  assert.equal(legacyCalls, 0);
  await assert.rejects(createServer(config, mockRuntime({ ...certificate(),
    contract: { ...recognitionContract, schemaHash: 'f'.repeat(64) } })), /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/);
});

test('counterfactual isolated mock sends one certified parse and only a fully rebound task can execute', async () => {
  const old = await financeHash(), calls = mockCalls, accepted = await request(mock);
  syntheticSemantic = { tasks: [referenceTask] };
  const observe = await beginSyntheticParserRecognitionHttpObservation(pg.owner, 'first', accepted);
  const yes = await route(mock, accepted);
  assert.equal(yes.statusCode, 200, yes.body);
  assert.equal(yes.json().answer.mode, 'ai');
  assert.match(yes.json().answer.text, /45\s300,00 ₽/u);
  assert.equal(yes.json().result.understandingCalls, 1);
  assert.match(yes.json().result.planDigest, /^[a-f0-9]{64}$/u);
  const stageBundle = observedStages.get(accepted.id);
  assert.ok(stageBundle && isDeliveredRecognitionHttpStages(stageBundle));
  assert.equal(isDeliveredRecognitionHttpStages([...stageBundle]), false);
  assert.deepEqual(stageBundle?.map(stage => stage.stage), ['verified_synthetic_semantic', 'compiled_plan', 'coordinator_trace']);
  const observed = await observe(yes, stageBundle);
  assert.deepEqual(observed.evidence.semantic?.semantic.tasks, [referenceTask]);
  assert.deepEqual(observed.evidence.semantic?.sourceProof.expectedTask, referenceTask);
  assert.equal(observed.evidence.plan?.planDigest, yes.json().result.planDigest);
  assert.equal(observed.evidence.plan?.plan.steps[0]?.id, observed.evidence.semantic?.sourceProof.node.id);
  assert.deepEqual(observed.evidence.stageJournal.simulationUsage, { tokenIn: null, tokenOut: null, costRub: null });
  assert.equal(observed.paidCalls, 0);
  assert.equal('routing' in observed.evidence, false);
  assert.equal(await reservations(accepted.id), 1);
  assert.equal(mockCalls, calls + 1);
  assert.deepEqual((await route(mock, accepted)).json().answer, yes.json().answer);
  assert.equal(mockCalls, calls + 1);
  // The confirmed recipe can seed a fresh read even when the previous
  // amount was coverage-limited. Never use that amount or send the edit.
  const afterPartial = nextTurn(accepted, 'А за ноябрь 2026 года?');
  const fromPartial = await route(mock, afterPartial);
  assert.equal(fromPartial.statusCode, 200, fromPartial.body);
  assert.equal(fromPartial.json().answer.mode, 'deterministic');
  assert.match(fromPartial.json().answer.text, /47\s000,00 ₽/u);
  assert.equal(fromPartial.json().result.understandingCalls, 0);
  assert.equal(await reservations(afterPartial.id), 0);
  assert.equal(mockCalls, calls + 1);
  // A separately reconciled head works with the same no-send contract.
  const exactBasis = await request(mock, 'Доходы за август 2026 года');
  syntheticQuestion = exactBasis.text;
  syntheticSemantic = { tasks: [{ ...referenceTask,
    conditions: { rows: { field: 'period', op: 'eq', value: { start: '2026-08-01', end: '2026-09-01' } } } }] };
  try {
    const exactPublication = await route(mock, exactBasis);
    assert.equal(exactPublication.statusCode, 200, exactPublication.body);
    assert.equal(exactPublication.json().result.status, 'ok');
    assert.equal(exactPublication.json().result.understandingCalls, 1);
    assert.match(exactPublication.json().answer.text, /0,00 ₽.*Сверено/u);
  } finally { syntheticQuestion = localQuestion; }
  // Verified follow-ups do not send history or their new source to a model,
  // even when a test explicitly enables the counterfactual parser fixture.
  const followup = nextTurn(exactBasis, 'А за ноябрь 2026 года?');
  const observeFollowup = await beginLocalRecognitionHttpObservation(pg.owner, 'first', followup);
  const continuation = await route(mock, followup);
  assert.equal(continuation.statusCode, 200, continuation.body);
  assert.equal(continuation.json().answer.mode, 'deterministic');
  assert.match(continuation.json().answer.text, /47\s000,00 ₽/u);
  assert.equal(continuation.json().result.understandingCalls, 0);
  assert.equal(await reservations(followup.id), 0);
  assert.equal(mockCalls, calls + 2);
  const followupStages = observedStages.get(followup.id);
  assert.deepEqual(followupStages?.map(stage => stage.stage),
    ['verified_local_semantic', 'compiled_plan', 'verified_metric_selection', 'coordinator_trace']);
  const followupProof = await observeFollowup(continuation, followupStages);
  const followupSelection = followupProof.evidence.selectionCoverage;
  assert.ok(followupSelection);
  assert.deepEqual(followupSelection.operationIds, [standardFixtureLabels.get(14)!]);
  assert.equal(followupSelection.binding.sum, '4700000');
  const followupFact = followupProof.evidence.execution!.outputs[0]!.outputs[0]!.fact;
  assert.ok(followupFact.quality !== 'unavailable');
  assert.equal(followupFact.provenance.metricContributorsDigest, followupSelection.digest);

  const refused = await request(mock);
  syntheticSemantic = { tasks: [{ ...referenceTask, parameters: { 'analysis.metric': 'expenses' } }] };
  const no = await route(mock, refused);
  assert.equal(no.statusCode, 200, no.body);
  assert.equal(no.json().answer.mode, 'unavailable');
  assert.equal(no.json().result.planDigest, null);
  assert.equal(observedStages.has(refused.id), false, 'rejected model output is not validated Semantic');
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1', [refused.id]), 0);
  assert.equal(mockCalls, calls + 3);
  assert.equal(legacyCalls, 0);
  assert.equal(old, await financeHash());
});

test('workspace changes while mock is out of transaction block later financial execution and publication', async () => {
  const body = await request(mock), before = await financeHash(), calls = mockCalls;
  syntheticSemantic = { tasks: [referenceTask] };
  onMock = async () => { await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'"); };
  try {
    const response = await route(mock, body);
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await messages(body.id), 0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1', [body.id]), 0);
    assert.equal(mockCalls, calls + 1);
    assert.equal(legacyCalls, 0);
    assert.equal(before, await financeHash());
  } finally { onMock = undefined; }
});

test('actual finalization atomically refuses a lease that goes stale after the ledger has been read', async () => {
  let finalizationReached = 0;
  const late = await createServer(config, createRecognitionHttpTestRuntime(undefined, async () => {
    finalizationReached++;
    await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
  }, rememberStages));
  try {
    const body = await request(late);
    const response = await route(late, body);
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(finalizationReached, 1);
    assert.equal(stageDeliveries.get(body.id), undefined, 'revoked pre-commit stages must not reach the observer');
    assert.equal(await messages(body.id), 0);
    assert.equal(await reservations(body.id), 0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1', [body.id]), 0);
  } finally { await late.close(); }
});

test('a verified empty total is persisted with all statement files; deleting the evidence removes rather than replays it', async () => {
  const files = await seedEmptyCoverage('2026-09-01', '2026-09-30');
  const body = await request(local, 'Доходы за сентябрь 2026 года');
  const response = await route(local, body);
  assert.equal(response.statusCode, 200, response.body);
  const reply = response.json();
  assert.equal(reply.result.status, 'ok');
  assert.match(reply.answer.text, /0,00 ₽.*Сверено/u);
  assert.equal(await reservations(body.id), 0);
  assert.equal(await messages(body.id), 1);
  assert.ok(files.every(id => !response.body.includes(id)));
  const deps = await pg.owner.query("SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id='first' AND message_id=$1 ORDER BY file_id", [body.id]);
  assert.deepEqual(deps.rows.map(row => row.file_id), files);
  await pg.owner.query(`UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),
    statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id='first' AND id=$1`, [files[0]]);
  assert.equal(await messages(body.id), 0);
  const replay = await route(local, body);
  assert.notEqual(replay.statusCode, 200, replay.body);
  assert.equal(replay.body.includes('0,00 ₽'), false);
  assert.equal(await messages(body.id), 0);
  const edit = nextTurn(body, 'А за октябрь 2026 года?');
  const afterErasure = await route(local, edit);
  assert.notEqual(afterErasure.statusCode, 200, afterErasure.body);
  assert.equal(await messages(edit.id), 0);
  assert.equal(await reservations(edit.id), 0);
});

test('every protocol fingerprint must match before the assembly can call extraction', () => {
  const basis = { registryVersion: recognitionContract.registryVersion, registryHash: recognitionWire.registryHash,
    semanticHash: recognitionWire.semanticHash, planHash: recognitionWire.planHash, promptHash: recognitionWire.promptHash,
    policyVersion: recognitionWire.bytePolicy.version, certificate: recognitionDigest(null) };
  assert.equal(matchesRecognitionHttpBasis(basis, null), true);
  for (const key of Object.keys(basis)) assert.equal(matchesRecognitionHttpBasis({ ...basis, [key]: 'changed' }, null), false, key);
  assert.equal(matchesRecognitionHttpBasis(basis, certificate()), false);
});

test('unknown mock transport delivery remains blocked with one retained reservation and no model resend', async () => {
  const body = await request(mock), before = await financeHash(), calls = mockCalls;
  onMock = async () => { throw new Error('injected loss after synthetic send'); };
  try {
    for (const attempt of [1, 2]) {
      const result = await route(mock, body);
      assert.equal(result.statusCode, 409, 'attempt ' + attempt + ': ' + result.body);
      assert.match(result.body, /ASSISTANT_DELIVERY_UNKNOWN/u);
      assert.equal(mockCalls, calls + 1);
      assert.equal(await messages(body.id), 0);
      assert.equal(await reservations(body.id), 1);
    }
    const hold = await pg.owner.query('SELECT state, reserved_atoms, settled_atoms FROM commerce.ai_cost_reservation WHERE request_id=$1', [body.id]);
    assert.equal(hold.rows.length, 1);
    assert.equal(hold.rows[0].state, 'unknown');
    assert.equal(hold.rows[0].settled_atoms, null);
    assert.ok(BigInt(hold.rows[0].reserved_atoms) > 0n);
    assert.equal(before, await financeHash());
    assert.equal(legacyCalls, 0);
  } finally { onMock = undefined; }
});


async function loseCommitAcknowledgement<T>(marker: string, action: () => Promise<T>) {
  const pool = pg.finance, connect = pool.connect;
  let lost = false;
  const observingConnect = async () => {
    const db = await (connect as () => Promise<PoolClient>).call(pool), query = db.query, release = db.release;
    let marked = false;
    db.query = (async (...args: unknown[]) => {
      const result = await Reflect.apply(query, db, args);
      if (typeof args[0] === 'string' && args[0].includes(marker)) marked = true;
      if (marked && args[0] === 'COMMIT' && !lost) {
        lost = true;
        throw Object.assign(new Error('synthetic acknowledgment lost after real COMMIT'), { code: 'ECONNRESET' });
      }
      return result;
    }) as PoolClient['query'];
    db.release = ((...args: unknown[]) => { db.query = query; db.release = release; return Reflect.apply(release, db, args); }) as PoolClient['release'];
    return db;
  };
  // Pool.query uses the callback overload; only instrument explicit checked-out
  // connections, as those own the guarded publication/admission transaction.
  pool.connect = ((...args: unknown[]) => args.length ? Reflect.apply(connect, pool, args) : observingConnect()) as typeof pool.connect;
  try {
    const result = await action();
    assert.equal(lost, true, 'the selected real COMMIT must have been acknowledged only by the fixture');
    return result;
  } finally { pool.connect = connect; }
}

test('ambiguous admission COMMIT is a cost reconciliation block, not clarification or a second dispatch', async () => {
  // Give this scenario a separate synthetic owner and project. The prior
  // fixture's unknown hold must quarantine dispatch in its own project.
  const provider = createTestAssistantProvider(pg.finance, async () => {
    legacyCalls++;
    throw new Error('Legacy provider must not run while reconciling');
  }, { projectId: 'test/recognition-http-admission-ack', projectPeriodStart: '2020-01-01T00:00:00Z',
    projectPeriodEnd: '2100-01-01T00:00:00Z', projectLimitRub: '45' });
  const card=certificate();
  let quotes=0;
  const second = await createServer({ ...config, assistantProvider: provider, analyzerNextEmails: ['second@example.test'] },
    createRecognitionHttpCounterfactualParserProbe({certificate:card,complete,
     async countTokens(_body,wireDigest,active){
      quotes++;
      return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
     },
    },undefined,rememberStages));
  try {
    assert.equal((await call(second, '/finance/assistant-profile', { timezone: 'Europe/Moscow' }, foreignCookie)).statusCode, 200);
    const body = await request(second, localQuestion, foreignCookie), calls = mockCalls;
    const first = await loseCommitAcknowledgement('INSERT INTO commerce.ai_cost_reservation', () => route(second, body, foreignCookie));
    assert.equal(first.statusCode, 409, first.body);
    assert.match(first.body, /AI_COST_RECONCILIATION_REQUIRED/u);
    assert.equal(await reservations(body.id), 1);
    assert.equal(await messages(body.id), 0);
    assert.equal(mockCalls, calls);
    const retry = await route(second, body, foreignCookie);
    assert.equal(retry.statusCode, 409, retry.body);
    assert.match(retry.body, /ASSISTANT_DELIVERY_UNKNOWN/u);
    assert.equal(await reservations(body.id), 1);
    assert.equal(await messages(body.id), 0);
    assert.equal(mockCalls, calls);
    assert.equal(quotes,1,'a durable SENT slot retains the same hold without a second quote');
  } finally { await second.close(); }
});

test('ambiguous publication COMMIT returns cost reconciliation; the same ID recovers one actually committed result', async () => {
  const body = await request(local), calls = mockCalls;
  const first = await loseCommitAcknowledgement('INSERT INTO finance.analyzer_message', () => route(local, body));
  assert.equal(first.statusCode, 409, first.body);
  assert.match(first.body, /AI_COST_RECONCILIATION_REQUIRED/u);
  assert.equal(await messages(body.id), 1, 'fixture committed the authoritative reply before losing the acknowledgment');
  assert.equal(stageDeliveries.get(body.id), undefined, 'ambiguous publication must not deliver raw stages');
  assert.equal(await reservations(body.id), 0);
  const retry = await route(local, body);
  assert.equal(retry.statusCode, 200, retry.body);
  assert.equal(retry.json().result.replayed, true);
  assert.match(retry.json().answer.text, /45\s300,00 ₽/u);
  assert.equal(stageDeliveries.get(body.id), undefined, 'replay cannot recover an undisclosed stage buffer');
  assert.equal(await messages(body.id), 1);
  assert.equal(mockCalls, calls);
  assert.equal(legacyCalls, 0);
});


test('an explicit period edit recomputes from the current authorized ledger and replays its own result', async () => {
  const calls = mockCalls, original = await request(local, 'Доходы за август 2026 года');
  const head = await route(local, original);
  assert.equal(head.statusCode, 200, head.body);
  const prior = head.json();
  assert.equal(prior.result.status, 'ok');
  assert.match(prior.answer.text, /0,00 ₽.*Сверено/u);
  assert.equal(prior.answer.followUp, undefined);
  const added = await addIncome('2026-11-18', '100000');
  const edited = nextTurn(original, 'А за ноябрь 2026 года?');
  const before = await financeHash();
  const observe = await beginLocalRecognitionHttpObservation(pg.owner, 'first', edited);
  const response = await route(local, edited);
  assert.equal(response.statusCode, 200, response.body);
  const reply = response.json();
  assert.equal(reply.answer.mode, 'deterministic');
  assert.equal(reply.answer.followUp, true);
  assert.match(reply.answer.text, /с 2026-11-01 до 2026-12-01/u);
  assert.match(reply.answer.text, /48\s000,00 ₽/u);
  assert.notEqual(reply.result.planDigest, prior.result.planDigest);
  assert.notEqual(reply.result.asOfRevision, prior.result.asOfRevision);
  assert.equal(reply.result.historical, false);
  assert.equal(reply.result.understandingCalls, 0);
  const stages = observedStages.get(edited.id);
  assert.deepEqual(stages?.map(stage => stage.stage),
    ['verified_local_semantic', 'compiled_plan', 'verified_metric_selection', 'coordinator_trace']);
  const observed = await observe(response, stages);
  const selection = observed.evidence.selectionCoverage;
  assert.ok(selection);
  assert.deepEqual(selection.operationIds, [standardFixtureLabels.get(14)!, added].sort());
  assert.equal(selection.binding.sum, '4800000');
  const selectedFact = observed.evidence.execution!.outputs[0]!.outputs[0]!.fact;
  assert.ok(selectedFact.quality !== 'unavailable');
  assert.equal(selectedFact.provenance.metricContributorsDigest, selection.digest);
  const semantic = observed.evidence.semantic, compiled = observed.evidence.plan;
  assert.ok(semantic?.stage === 'verified_local_semantic' && semantic.mode === 'edit' && compiled);
  assert.deepEqual(semantic.semantic.tasks, [{ context: { mode: 'edit', ref: 'h1',
    changes: [{ op: 'set', target: 's1', value: { start: '2026-11-01', end: '2026-12-01' } }] } }]);
  assert.equal('routing' in observed.evidence, false);
  assert.deepEqual(compiled.plan.steps[0]?.inputs, { 'analysis.metric': 'income',
    rows: { field: 'period', op: 'eq', value: { start: '2026-11-01', end: '2026-12-01' } } });
  assert.deepEqual(compiled.bindings, []);
  assert.ok('context' in compiled.sourceProof.expectedTask);
  const deps = await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2', ['first', edited.id]);
  assert.ok(deps.rows.some(row => row.transaction_id === added));
  const replay = (await route(local, edited)).json();
  assert.equal(replay.result.replayed, true);
  assert.deepEqual(replay.answer, reply.answer);
  assert.equal(await messages(edited.id), 1);
  assert.equal(stageDeliveries.get(edited.id), 1);
  assert.equal(before, await financeHash());
  assert.equal(await reservations(edited.id), 0);
  assert.equal(mockCalls, calls);
  assert.equal(legacyCalls, 0);
});

test('bare month edit uses the one-year head anchor; standalone and explicit year keep their own periods', async () => {
  await addIncome('2025-09-10', '1800000');
  await addIncome('2026-09-10', '600000');
  const first = await request(local, 'Доходы за октябрь 2025 года');
  const original = await route(local, first);
  assert.equal(original.statusCode, 200, original.body);
  assert.equal(original.json().result.status, 'ok');
  assert.match(original.json().answer.text, /0,00 ₽.*Сверено/u);
  const implicitEdit = nextTurn(first, 'А теперь за сентябрь?');
  const implicit = await route(local, implicitEdit);
  assert.equal(implicit.statusCode, 200, implicit.body);
  assert.match(implicit.json().answer.text, /с 2025-09-01 до 2025-10-01.*18\s000,00 ₽/u);
  const external = nextTurn(implicitEdit, 'Доходы за сентябрь');
  const standalone = await route(local, external);
  assert.equal(standalone.statusCode, 200, standalone.body);
  assert.match(standalone.json().answer.text, /с 2026-09-01 до 2026-10-01.*6\s000,00 ₽/u);
  const freshHeadRequest = await request(local, 'Доходы за октябрь 2025 года');
  const freshHead = await route(local, freshHeadRequest);
  assert.equal(freshHead.statusCode, 200, freshHead.body);
  assert.equal(freshHead.json().result.status, 'ok');
  const explicitEdit = nextTurn(freshHeadRequest, 'А за сентябрь 2026 года?');
  const explicit = await route(local, explicitEdit);
  assert.equal(explicit.statusCode, 200, explicit.body);
  assert.match(explicit.json().answer.text, /с 2026-09-01 до 2026-10-01.*6\s000,00 ₽/u);
  for (const body of [implicitEdit, external, explicitEdit]) assert.equal(await reservations(body.id), 0);
});

test('exclusive January boundary leaves December in one year, but an actually multi-year head cannot supply a missing year', async () => {
  await addIncome('2025-12-05', '800000');
  await addIncome('2025-07-14', '1750000');
  const december = await request(local, 'Доходы за декабрь 2025 года');
  const decemberHead = await route(local, december);
  assert.equal(decemberHead.statusCode, 200, decemberHead.body);
  assert.match(decemberHead.json().answer.text, /с 2025-12-01 до 2026-01-01.*8\s000,00 ₽/u);
  const decEdit = nextTurn(december, 'А теперь за июль?');
  const afterDecember = await route(local, decEdit);
  assert.equal(afterDecember.statusCode, 200, afterDecember.body);
  assert.match(afterDecember.json().answer.text, /с 2025-07-01 до 2025-08-01.*17\s500,00 ₽/u);

  const crossing = await request(local, 'Доходы с 2025-12-01 по 2026-01-05');
  const crossingHead = await route(local, crossing);
  assert.equal(crossingHead.statusCode, 200, crossingHead.body);
  assert.match(crossingHead.json().answer.text, /с 2025-12-01 до 2026-01-06.*8\s000,00 ₽/u);
  const uncertainEdit = nextTurn(crossing, 'А теперь за июль?');
  const unresolved = await route(local, uncertainEdit);
  assert.equal(unresolved.statusCode, 200, unresolved.body);
  assert.equal(unresolved.json().result.planDigest, null);
  assert.equal(unresolved.json().answer.mode, 'unavailable');
  assert.equal(observedStages.has(uncertainEdit.id), false);
  assert.equal(await reservations(decEdit.id), 0);
  assert.equal(await reservations(uncertainEdit.id), 0);
});

test('a continuation cannot borrow another chat or skip an unsupported latest turn', async () => {
  const inherited = 'А за ноябрь 2026 года?';
  const calls = mockCalls;
  const fresh = await request(mock, inherited);
  const unbound = await route(mock, fresh);
  assert.equal(unbound.statusCode, 200, unbound.body);
  assert.equal(unbound.json().result.planDigest, null);
  assert.equal(unbound.json().answer.mode, 'unavailable');
  assert.equal(await reservations(fresh.id), 0);
  assert.equal(mockCalls, calls);
  assert.equal((await route(mock, fresh, foreignCookie)).statusCode, 403);

  const localHead = await request(local, 'Доходы за август 2026 года');
  const head = await route(local, localHead);
  assert.equal(head.statusCode, 200, head.body);
  assert.equal(head.json().result.status, 'ok');
  const unsupported = nextTurn(localHead, 'Покажи список по дням за октябрь');
  const middle = await route(local, unsupported);
  assert.equal(middle.statusCode, 200, middle.body);
  assert.equal(middle.json().result.planDigest, null);
  const finalRequest = nextTurn(unsupported, inherited);
  const stopped = await route(local, finalRequest);
  assert.equal(stopped.statusCode, 200, stopped.body);
  assert.equal(stopped.json().result.planDigest, null);
  assert.equal(stopped.json().answer.mode, 'unavailable');
  assert.equal(observedStages.has(finalRequest.id), false);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1', [finalRequest.id]), 0);
  assert.equal(await reservations(finalRequest.id), 0);
  assert.equal(mockCalls, calls);
});


const depositQuestion = 'Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 12 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
const loanQuestion = 'Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0 процентов годовых; срок кредита: 12 месяцев; тип платежей: аннуитет';
const shareQuestion = 'Рассчитай процент от суммы: исходная сумма: 12000 рублей; процент: 10 процентов';
const ledgerMonth = 'Доходы за октябрь 2026 года';
const parallel = '; отдельно: ';

async function checkedLocal(text: string, globalRevision = 0,
  actor:Readonly<{user:string; cookie:string; generation:string; server:Awaited<ReturnType<typeof createServer>>}> =
    {user:'first',cookie:firstCookie,generation,server:local}) {
  const requestBody = { ...await request(actor.server, text, actor.cookie, actor.generation), globalRevision };
  const observe = await beginLocalRecognitionHttpObservation(pg.owner, actor.user, requestBody);
  const result = await route(actor.server, requestBody,actor.cookie);
  assert.equal(result.statusCode, 200, result.body);
  const reply = result.json();
  assert.ok(reply.result.planDigest, text + ': ' + reply.answer.text);
  const artifacts = await observe(result, observedStages.get(requestBody.id));
  assert.equal(artifacts.financialBeforeHash, artifacts.financialAfterHash);
  assert.equal(artifacts.evidence.stageJournal.coordinatorTrace?.stages.at(-1)?.stage, 'committed');
  assert.equal(artifacts.evidence.stageJournal.coordinatorTrace?.stages.some(s => s.stage === 'dispatch_port_entered'), false);
  const routeTrace = artifacts.evidence.stageJournal.localRouteTrace;
  assert.ok(routeTrace);
  assert.equal(routeTrace.path, 'local');
  assert.equal(routeTrace.dispatches, 0);
  assert.ok(routeTrace.phaseMs.extract >= 0 && routeTrace.phaseMs.compile >= 0 && routeTrace.phaseMs.execute >= 0);
  assert.equal(routeTrace.phaseMs.provider, null);
  assert.equal(reply.result.understandingCalls, 0);
  assert.equal(await reservations(requestBody.id), 0);
  assert.equal(await messages(requestBody.id), 1);
  assert.ok(artifacts.evidence.semantic && artifacts.evidence.plan && artifacts.evidence.execution);
  assert.equal(artifacts.evidence.semantic.sourceProofs.length, artifacts.evidence.execution.outputs.length);
  assert.deepEqual(artifacts.evidence.plan.sourceProofs.map(p => p.node), artifacts.evidence.plan.nodes);
  return { requestBody, reply, artifacts };
}

test('B055 authenticated native early repayment keeps each whole indexed input exact, display-only and zero-model', async t=>{
 const user='indexed-loan-prepayments-http',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const server=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-b055-prepayments'),
  analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const actor={user,cookie,generation:seed.generation,server};
 const fixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'))
  .scenarios.find((row:{id:string})=>row.id==='loan-early-payment').turns[0].text as string;
 const paid=[legacyCalls,mockCalls];
 const full=await checkedLocal(fixture,0,actor),calculation=full.reply.answer.calculation;
 assert.equal(full.reply.result.status,'ok');assert.equal(calculation.kind,'loan');
 assert.equal(calculation.rows[5].extraMinor,'200000');assert.equal(calculation.months,10);
 assert.equal(calculation.totalPaidMinor,'1200000');assert.equal(calculation.interestMinor,'0');
 assert.equal(full.reply.answer.proposal,undefined);
 assert.deepEqual(full.artifacts.evidence.plan!.plan.outputs,[{ref:'calculator',output:'result.display'}]);
 assert.deepEqual(full.artifacts.evidence.execution!.outputs[0]!.outputs.map(x=>[x.key,
  'referenceEligible'in x.fact?x.fact.referenceEligible:null]),[['result.display',false]]);
 const replay=await route(server,full.requestBody,cookie);assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,full.reply.answer);
 const base=fixture.slice(0,fixture.indexOf('досрочные взносы'));
 const multi=await checkedLocal(base+'досрочные платежи: 2:1000 рублей сократить срок и 4:500,25 ₽ уменьшить платёж.',0,actor);
 assert.equal(multi.reply.result.status,'ok');assert.equal(multi.reply.answer.calculation.rows[1].extraMinor,'100000');
 assert.equal(multi.reply.answer.calculation.rows[3].extraMinor,'50025');
 const unpaid=await checkedLocal(base+'досрочные взносы 1:12000 рублей сократить срок и 6:2000 рублей уменьшить платёж.',0,actor);
 assert.equal(unpaid.reply.result.status,'unavailable');assert.equal(unpaid.reply.answer.calculation,undefined);
 assert.deepEqual(unpaid.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact,
  {quality:'unavailable',reason:'calculator_unapplied_prepayment'});
 for(const edits of ['13:2000 рублей уменьшить срок','6:2000 рублей уменьшить срок и 6:20 рублей уменьшить платёж',
   '6:2000 евро уменьшить срок','6:2000 рублей','6:2000 рублей уменьшить срок и спиши с моего счёта']){
   const requestBody=await request(server,base+'досрочные взносы '+edits,cookie,seed.generation);
   const denied=await route(server,requestBody,cookie);
   assert.equal(denied.statusCode,200,denied.body);assert.equal(denied.json().result.planDigest,null,edits);
   assert.equal(denied.json().answer.calculation,undefined,edits);assert.equal(denied.json().answer.proposal,undefined);
   assert.equal(denied.json().result.understandingCalls,0);assert.equal(await reservations(requestBody.id),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],paid);
});

test('standalone native loan, deposit and percentage settle without fictitious ledger dependencies or model usage', async () => {
  for (const [source, kind, expected] of [
    [depositQuestion, 'deposit', /11\s200,00 ₽/u],
    [loanQuestion, 'loan', /1\s000,00 ₽/u],
    [shareQuestion, 'percentage', /1\s200,00 ₽/u],
  ] as const) {
    const { requestBody, reply, artifacts } = await checkedLocal(source);
    assert.equal(reply.result.status, 'ok');
    assert.equal(reply.answer.calculation.kind, kind);
    assert.match(reply.answer.text, expected);
    assert.equal(artifacts.evidence.execution!.metrics.invocations, 1);
    assert.equal(artifacts.evidence.execution!.metrics.materializations, 0);
    for (const table of ['analyzer_dependency', 'analyzer_statement_dependency']) {
      assert.equal(await count('SELECT count(*) AS n FROM finance.' + table + ' WHERE user_id=$1 AND message_id=$2', ['first', requestBody.id]), 0);
    }
    const replay = await route(local, requestBody);
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().result.replayed, true);
    assert.deepEqual(replay.json().answer, reply.answer);
    assert.equal(stageDeliveries.get(requestBody.id), 1);
  }
});

test('authenticated fixed-loan output roles: one exact native amount or duration, no other values, model, or reusable Ref',async t=>{
 const user='fixed-loan-result-role-http',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 let quota=0,sends=0;
 const realm={...config,assistantProvider:fixtureProvider('test/recognition-fixed-loan-roles'),analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime({certificate:certificate(),
  async countTokens(){quota++;return assert.fail('known requested output never needs model quotation');},
  async complete(){sends++;return assert.fail('known requested output never dispatches');},
 },undefined,rememberStages));
 t.after(()=>server.close());
 const actor={user,cookie,generation:seed.generation,server},before=await financeHash(user),legacy=legacyCalls;
 const base='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 2 месяца; схема аннуитет';
 const plan=(text:string)=>checkedLocal(text,0,actor);
 for(const [question,output,value,label] of [
  ['Сколько всего выплатить?','loan.total_paid','1218030','Всего выплат за весь срок'],
  ['Посчитай проценты по кредиту.','loan.interest','18030','Проценты за весь срок'],
  ['Назови рассчитанный ежемесячный платёж.','loan.payment','609015','Обычный ежемесячный платёж'],
  ['Покажи рассчитанный срок погашения.','loan.months','2','Расчётный срок погашения'],
  ['Покажи тело кредита.','loan.principal','1200000','Основная сумма кредита'],
 ] as const){
  const result=await plan(base+'. '+question),{reply,requestBody,artifacts}=result;
  assert.equal(reply.result.status,'ok');assert.equal(reply.answer.mode,'deterministic');
  assert.ok(reply.answer.text.startsWith(label+': '),reply.answer.text);
  for(const key of ['calculation','query','report','result','sources','proposal','analysis'])assert.equal(reply.answer[key],undefined);
  assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
  assert.deepEqual(artifacts.evidence.plan!.plan.outputs,[{ref:'loan-result',output}]);
  assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
  const outputs=artifacts.evidence.execution!.outputs[0]!.outputs, fact=outputs[0]!.fact;
  assert.equal(outputs.length,1);assert.equal(fact.quality,'exact');
  assert.equal(fact.value,value);
  assert.equal(fact.referenceEligible,false);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[requestBody.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[requestBody.id]),0);
  const replay=await route(server,requestBody,cookie);
  assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
  assert.equal(stageDeliveries.get(requestBody.id),1);
  const changed=await route(server,{...requestBody,text:base+'. Покажи: общая сумма выплат.'},cookie);
  assert.notEqual(changed.statusCode,200,changed.body);
 }
 const diff=base.replace('аннуитет','дифференцированные платежи');
 const differentInterest=await plan(diff+'. Посчитай проценты по кредиту.');
 const amount=differentInterest.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(amount.quality,'exact');assert.equal(amount.value,'18000');
 assert.equal(quota,0);assert.equal(sends,0);assert.equal(legacyCalls,legacy);assert.equal(await financeHash(user),before);
});

test('authenticated fixed-loan output roles: absent outcome, varying monthly payment and schedule never sign a guessed scalar',async t=>{
 const user='fixed-loan-result-guide-http',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/recognition-fixed-loan-guide'),analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeLoanScheduleView:true}));
 t.after(()=>server.close());
 const base='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 2 месяца; схема аннуитет',before=await financeHash(user);
 for(const [text,starts] of [
  [base+'. Сколько я заплачу?',/^Что нужно рассчитать/],
  [base.replace('аннуитет','дифференцированные платежи')+'. Назови рассчитанный ежемесячный платёж.',/^При дифференцированных платежах/],
  [base+'. Покажи график платежей.',/^График и сумма выплат не одно и то же/],
  [base+'. Покажи проценты по кредиту и общую сумму выплат.',/^Не удалось/],
  [base.replace('12% годовых','12%')+'. Сколько всего выплатить?',/^Не удалось/],
 ] as const){
  const body=await request(server,text,cookie,seed.generation),reply=await route(server,body,cookie);
  assert.equal(reply.statusCode,200,reply.body);
  assert.match(reply.json().answer.text,starts);assert.equal(reply.json().answer.mode,'unavailable');
  assert.equal(reply.json().answer.notice,undefined);assert.equal(reply.json().answer.calculation,undefined);
  assert.equal(reply.json().result.planDigest,null);assert.equal(reply.json().result.understandingCalls,0);
  const stored=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0]!.receipt;
  assert.equal(stored.result.staged.execution,null);assert.equal(stored.result.staged.outcomes[0].pendingClarification,undefined);
  assert.equal(await reservations(body.id),0);assert.equal(observedStages.has(body.id),false);
  const bare=nextTurn(body,'Первый вариант'),again=await route(server,bare,cookie);
  assert.equal(again.statusCode,200,again.body);assert.equal(again.json().result.planDigest,null);
  assert.equal(again.json().answer.calculation,undefined);
  if(starts.source==='^Что нужно рассчитать'){
   const resolved=nextTurn(bare,base+'. Сколько всего выплатить?');
   const exact=await route(server,resolved,cookie);
   assert.equal(exact.statusCode,200,exact.body);assert.equal(exact.json().result.understandingCalls,0);
   assert.match(exact.json().answer.text,/^Всего выплат за весь срок: 12\s180,30 ₽/u);
  }
 }
 const known=await checkedLocal(base+'. Сколько всего выплатить?',0,{user,cookie,generation:seed.generation,server});
 const chart=await route(server,nextTurn(known.requestBody,'Покажи график платежей и процентов'),cookie);
 assert.notEqual(chart.statusCode,200,chart.body);assert.equal(chart.json().answer,undefined);
 assert.equal(await financeHash(user),before);
});

test('authenticated original R18 spacing binds the exact amount and rejects normalized same-ID replay', async () => {
  const revision=await ensureUnfilteredRecognitionScope();
  const text='Посчитай 10% от 12\u202f345,60 рублей.';
  const {requestBody,reply,artifacts}=await checkedLocal(text,revision);
  assert.equal(reply.result.status,'ok');
  assert.match(reply.answer.text,/1\s234,56 ₽/u);
  assert.deepEqual(artifacts.evidence.semantic!.semantic.tasks[0]!.parameters,
    {'scenario.base':'1234560','scenario.percent':'10'});
  const replay=await route(local,requestBody);
  assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,reply.answer);
  const changed=await route(local,{...requestBody,text:text.replace('\u202f',' ')});
  assert.equal(changed.statusCode,409,changed.body);
  assert.equal(changed.json().code,'AI_REQUEST_CHANGED');
  assert.equal(stageDeliveries.get(requestBody.id),1);
  assert.equal(await reservations(requestBody.id),0);
});

test('authenticated R22/R23 exact abbreviated RUB scales use the existing zero-model calculation path', async t => {
  const user='r22-abbreviated-money',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const open=(email:string)=>createServer({...config,analyzerNextEmails:[email]},
    createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const server=await open(user+'@example.test'),foreignServer=await open('second@example.test');
  t.after(()=>Promise.all([server.close(),foreignServer.close()]).then(()=>undefined));
  const actor={user,cookie,generation:owner.generation,server};
  const baseline=[legacyCalls,mockCalls];
  for(const [text,kind,role,amount,expected] of [
    ['Посчитай 10% от два с половиной тыс. рублей','percentage','scenario.base','250000',/250,00 ₽/u],
    ['Депозит 1,25 млн руб. на 2 месяца под 0% годовых без капитализации','deposit','deposit.principal','125000000',/1\s250\s000,00 ₽/u],
  ] as const){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
    assert.equal(reply.result.status,'ok');assert.equal(reply.answer.calculation.kind,kind);
    assert.match(reply.answer.text,expected);
    const proved=artifacts.evidence.semantic!.sourceProofs[0]!.node.parameters;
    assert.equal(proved?.[role],amount);
    assert.deepEqual(artifacts.evidence.semantic!.semantic.tasks[0]!.parameters,proved);
    assert.equal(artifacts.evidence.execution!.metrics.invocations,1);
    assert.equal(artifacts.evidence.execution!.metrics.materializations,0);
    const replay=await route(server,requestBody,cookie);
    assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
    const altered=await route(server,{...requestBody,text:text.replace(kind==='percentage'?'тыс.':'млн',kind==='percentage'?'тысяч':'миллиона')},cookie);
    assert.equal(altered.statusCode,409,altered.body);assert.equal(altered.json().code,'AI_REQUEST_CHANGED');
    const foreign=await route(foreignServer,{...requestBody,generation:foreignGeneration},foreignCookie);
    assert.equal(foreign.statusCode,409,foreign.body);assert.equal(foreign.json().code,'AI_STATE_CHANGED');
    assert.equal(foreign.json().answer,undefined);
    assert.equal(stageDeliveries.get(requestBody.id),1);
  }
  for(const money of ['2 тысячи тыс. рублей','2,5 млн','2,5 тыс. долларов','0,000001 тыс. рублей','2,5 тыс. рублей в день']){
    const body=await request(server,'Посчитай 10% от '+money,cookie,owner.generation);
    const denied=await route(server,body,cookie);assert.equal(denied.statusCode,200,denied.body);
    assert.equal(denied.json().result.planDigest,null);assert.equal(denied.json().answer.calculation,undefined);
    assert.equal(denied.json().result.understandingCalls,0);assert.equal(await reservations(body.id),0);
  }
  assert.deepEqual([legacyCalls,mockCalls],baseline);
});

test('authenticated B316 converts an exact fractional year without rounding a non-integer month', async () => {
  const revision=await ensureUnfilteredRecognitionScope();
  const text='Кредит 120000 рублей под 0% на 1,5 года, аннуитетный платёж.';
  const {requestBody,reply,artifacts}=await checkedLocal(text,revision);
  assert.equal(reply.result.status,'ok');
  assert.equal(reply.answer.calculation.kind,'loan');
  assert.equal(reply.answer.calculation.rows.length,18);
  assert.equal(artifacts.evidence.semantic!.semantic.tasks[0]!.operation,'loan');
  assert.equal(artifacts.evidence.semantic!.sourceProofs[0]!.node.parameters?.['loan.months'],'18');
  const unresolved={...await request(local,text.replace('1,5 года','0,0833 года')),globalRevision:revision};
  const response=await route(local,unresolved);
  assert.equal(response.statusCode,200,response.body);
  assert.equal(response.json().result.planDigest,null);
  assert.equal(response.json().answer.calculation,undefined);
  assert.equal(response.json().result.understandingCalls,0);
  assert.equal(await reservations(unresolved.id),0);
  assert.equal(await reservations(requestBody.id),0);
});

test('authenticated fixed savings goal publishes a single exact hypothetical display without finance, provider or Reference effects', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  const text = 'Сколько откладывать к цели: ставка: 12% годовых; горизонт накопления: 1 месяц; имеющиеся накопления: 10000 рублей; цель накопления: 15000 рублей?';
  const before = [legacyCalls, mockCalls];
  const {requestBody,reply,artifacts}=await checkedLocal(text,revision);
  assert.equal(reply.result.status,'ok');
  assert.equal(reply.answer.mode,'deterministic');
  assert.match(reply.answer.text,/4\s900,00 ₽/u);
  assert.match(reply.answer.text,/не гарантированная доходность/u);
  for(const field of ['proposal','widget','result','query','report'])assert.equal(reply.answer[field],undefined,field);
  const c=reply.answer.calculation;
  assert.equal(c.kind,'savings_goal');
  assert.deepEqual(c.input,{kind:'savings_goal',targetRubles:'15000',initialRubles:'10000',annualRatePercent:'12',months:1});
  assert.deepEqual(c.rows,[{month:1,amountMinor:'490000',closingMinor:'1500000'}]);
  assert.equal(artifacts.evidence.semantic!.semantic.tasks[0]!.operation,'goal_contribution');
  assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
  assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
  const outputs=artifacts.evidence.execution!.outputs[0]!.outputs;
  assert.equal(outputs.length,1);const output=outputs[0]!;
  assert.equal(output.key,recognitionResultKey);
  const fact=output.fact;assert.ok(fact.quality==='exact');
  assert.equal(fact.referenceEligible,false);assert.equal(fact.type,'display_result');
  assert.equal(fact.provenance.owner,'savings_goal');
  assert.equal(fact.provenance.calculatorVersion,'cashneuro-scenario/1');
  assert.deepEqual(fact.provenance.sourceReceipts,[]);
  assert.deepEqual(fact.value,c);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
    assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',['first',requestBody.id]),0);
  assert.deepEqual([legacyCalls,mockCalls],before);
});

test('authenticated explicit cash schedule matches the pinned public initial turns without cash, model or Reference effects',async t=>{
  const user='cash-schedule-manual', owner=await seedHttpActor(user,undefined,true,true), cookie=await signIn(user);
  const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},
    createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  t.after(()=>server.close());
  const actor={user,cookie,generation:owner.generation,server};
  const sends=[legacyCalls,mockCalls];
  const fixture=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8'));
  const cases=fixture.scenarios.filter(row=>row.id.startsWith('cash-plan-and-shortage-'));
  assert.equal(cases.length,4);
  for(const entry of cases){
    const first=entry.turns[0]!, {requestBody,reply,artifacts}=await checkedLocal(first.text,0,actor);
    assert.equal(reply.result.status,'ok');assert.equal(reply.answer.mode,'deterministic');
    assert.deepEqual(evaluateChecks(reply,first.checks),[],entry.id);
    for(const field of ['query','analysis','proposal','widget','result','report'])assert.equal(reply.answer[field],undefined,field);
    assert.match(reply.answer.text,/Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события./u);
    assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
    const outputs=artifacts.evidence.execution!.outputs[0]!.outputs, fact=outputs[0]?.fact;
    assert.equal(outputs.length,1);assert.equal(outputs[0]?.key,recognitionResultKey);
    assert.ok(fact?.quality==='exact'&&fact.type==='display_result'&&!fact.referenceEligible);
    assert.deepEqual(fact.provenance.sourceReceipts,[]);
    assert.deepEqual(fact.value,reply.answer.calculation);
    for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,requestBody.id]),0);
    if(entry.id.endsWith('-baseline')){
      const replay=await route(server,requestBody,cookie);
      assert.equal(replay.statusCode,200,replay.body);
      assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
      assert.equal(stageDeliveries.get(requestBody.id),1);
      const raw=await call(server,'/finance/analyzer-answer-rows',{answerId:requestBody.id,offset:0},cookie);
      assert.equal(raw.statusCode,404,raw.body);
    }
  }
  const invalid=cases[0]!.turns[0]!.text.replace('2026-12-17 расход','2026-12-21 расход');
  const {reply}=await checkedLocal(invalid,0,actor);
  assert.equal(reply.result.status,'unavailable');
  assert.equal(reply.answer.calculation,undefined);
  assert.match(reply.answer.text,/выходят за пределы указанного периода/u);
  assert.deepEqual([legacyCalls,mockCalls],sends);
});

// Signed receipts are evidence of a past publication, not authority to return a
// financial figure now. Exercise the real read paths under a real synthetic session.
async function cashViewActor(label:string){
  const user='cash-view-'+label,{generation}=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const open=(write:boolean,beforePublication?:()=>Promise<void>)=>createServer(ownConfig,
    createRecognitionHttpTestRuntime(undefined,beforePublication,rememberStages,write?{writeCashInspectionView:true}:undefined));
  const head=async(chatId:string)=>(await pg.owner.query(
    'SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,chatId])).rows[0]?.conversation;
  const stateOf=async(id:string)=>(await pg.owner.query(
    'SELECT state FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,id])).rows[0]?.state;
  return {user,generation,cookie,open,head,stateOf};
}

test('authenticated saved cash views re-open the native parent and never persist a duplicate amount',async t=>{
  const a=await cashViewActor('read'),server=await a.open(true),reader=await a.open(false);
  t.after(()=>Promise.all([server.close(),reader.close()]).then(()=>undefined));
  const {user,cookie}=a,actor={...a,server},sends=[legacyCalls,mockCalls],financial=await financeHash(user);
  const cases=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8'))
    .scenarios.filter(row=>row.id.startsWith('cash-plan-and-shortage-'));
  // Frozen original texts and exact visible assertions. A verified projection is not a second execution.
  const oracle:Record<string,string|null>={
    'cash-plan-and-shortage-baseline':'2026-12-10: −1 000,00 ₽',
    'cash-plan-and-shortage-conversational':'2026-12-12: −1 000,00 ₽',
    'cash-plan-and-shortage-structural':'2026-12-13: −1 500,00 ₽',
    'cash-plan-and-shortage-boundary':null,
  };
  assert.deepEqual(cases.map(c=>c.id).sort(),Object.keys(oracle).sort());
  type Body=Awaited<ReturnType<typeof request>>;
  async function shown(view:Body){
    const res=await call(reader,'/finance/analyzer-state',{chatId:view.chatId},cookie);
    assert.equal(res.statusCode,200,res.body);
    const message=res.json().chats.find((row:{id:string})=>row.id===view.chatId)?.messages.find((m:{id:string})=>m.id===view.id);
    assert.ok(message,view.id);return message;
  }
  async function blocked(view:Body){
    const res=await route(reader,view,cookie);assert.equal(res.statusCode,409,res.body);
    const historical=await shown(view);assert.equal(historical.recognitionDisplay.kind,'historical_unavailable');
    assert.equal(Object.hasOwn(historical.answer,'calculation'),false);
    assert.doesNotMatch(historical.answer.text,/₽|2026-12-|сохранённого кассового сценария/u);
  }
  async function checkedView(view:Body,native:Body,digest:string,kind:'cash_shortage_days'|'cash_minimum_opening',rich=kind==='cash_shortage_days'){
    const post=await route(server,view,cookie);assert.equal(post.statusCode,200,post.body);
    const {answer,result}=post.json();
    assert.equal(result.status,'planless');assert.equal(result.planDigest,null);assert.equal(result.replayed,false);
    assert.equal(result.understandingCalls,0);assert.equal(answer.mode,'deterministic');
    assert.match(answer.text,/не сведения о реальных счетах/u);
    for(const field of ['query','analysis','proposal','widget','result','report','presentation','sources'])assert.equal(answer[field],undefined,field);
    assert.equal(Object.hasOwn(answer,'calculation'),rich);
    const row=(await pg.owner.query(`SELECT t.reply,t.expected,m.answer,j.receipt,a.conversation
      FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
      JOIN finance.assistant_run j ON (t.user_id,t.id)=(j.user_id,j.request_id)
      JOIN finance.assistant_conversation a ON (t.user_id,t.chat_id)=(a.user_id,a.chat_id)
      WHERE t.user_id=$1 AND t.id=$2`,[user,view.id])).rows[0];
    assert.ok(row);assert.equal(row.conversation.head,view.id);assert.equal(row.expected.cashInspectionView,kind);
    assert.deepEqual(row.answer,row.reply.answer);assert.deepEqual(row.receipt.result.reply,row.reply);
    assert.equal(row.answer.text,'Просмотр сохранённого кассового сценария.');
    assert.deepEqual(Object.keys(row.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
    const {staged}=row.receipt.result;assert.equal(staged.execution,null);assert.equal(staged.planDigest,null);
    assert.deepEqual(row.receipt.calls,[]);assert.equal(staged.outcomes.length,1);
    const [branch]=staged.outcomes;assert.equal(branch.status,'view_ready');
    const descriptor=branch.output;
    assert.deepEqual(Object.keys(descriptor).sort(),['version','view','frame','parent','parentPlanDigest'].sort());
    assert.equal(descriptor.version,'cashneuro-recognition-saved-view/1');assert.equal(descriptor.view,kind);
    assert.equal(descriptor.parent.head,native.id);assert.equal(descriptor.parentPlanDigest,digest);
    assert.equal(descriptor.frame.requestId,view.id);
    // Inspect the secondary publication, never the original, which rightly owns its amounts.
    assert.doesNotMatch(JSON.stringify(row),/₽|2026-12-(?:10|12|13):|closingMinor|shortageDays|minimumOpeningMinor|additionalReserveMinor|initialRubles|cashneuro-scenario/u);
    const replay=await route(reader,view,cookie);assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer);
    assert.match(String(post.headers['cache-control']),/\bno-store\b/u);assert.match(String(replay.headers['cache-control']),/\bno-store\b/u);
    const current=await shown(view);assert.equal(current.recognitionDisplay.kind,'current_verified');assert.deepEqual(current.answer,answer);
    assert.equal((await route(reader,view,foreignCookie)).statusCode,403);
    assert.equal((await call(reader,'/finance/analyzer-state',{chatId:view.chatId},foreignCookie)).statusCode,404);
    assert.equal(await messages(view.id),1);assert.equal(await reservations(view.id),0);assert.equal(observedStages.has(view.id),false);
    for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,view.id]),0);
    return post.json();
  }
  // The generic wording is also legitimate as a new question. No signed
  // parent means no assumed manual amount and no spurious stale-chat 409.
  const unbound=await request(server,cases[0]!.turns[2]!.text,cookie,a.generation);
  const unboundPost=await route(server,unbound,cookie);assert.equal(unboundPost.statusCode,200,unboundPost.body);
  const unboundReply=unboundPost.json();
  assert.ok(['unavailable','clarification'].includes(unboundReply.answer.mode));
  assert.equal(unboundReply.answer.calculation,undefined);assert.doesNotMatch(unboundReply.answer.text,/₽/u);
  const openingAmount:Record<string,string>={'cash-plan-and-shortage-baseline':'6 000,00','cash-plan-and-shortage-conversational':'11 000,00',
    'cash-plan-and-shortage-structural':'9 500,00','cash-plan-and-shortage-boundary':'1 000,00'};
  let stale:Body|undefined;
  for(const entry of cases){
    const {requestBody:parent,reply}=await checkedLocal(entry.turns[0]!.text,0,actor);
    const follow=nextTurn(parent,entry.turns[1]!.text);
    const inspection=await checkedView(follow,parent,reply.result.planDigest,'cash_shortage_days');
    assert.deepEqual(inspection.answer.calculation,reply.answer.calculation,entry.id);
    assert.deepEqual(evaluateChecks(inspection,entry.turns[1]!.checks),[],entry.id);
    const text=(inspection.answer.text as string).replace(/\s+/gu,' ');
    const expected=oracle[entry.id];
    // Exactly the negative day/close pairs, not all events or an invented shortfall.
    assert.deepEqual(text.match(/\d{4}-\d{2}-\d{2}: [−-]?[\d ]+,\d{2} ₽/gu)??[],expected?[expected]:[]);
    if(!expected)assert.match(text,/дефицита нет/u);
    const reserve=nextTurn(follow,entry.turns[2]!.text);
    const held=await checkedView(reserve,parent,reply.result.planDigest,'cash_minimum_opening',true);
    assert.equal(held.answer.text.replace(/\s+/gu,' ').split(', чтобы')[0],'По введённому плану на старте нужно '+openingAmount[entry.id]+' ₽',entry.id);
    assert.deepEqual(held.answer.calculation,reply.answer.calculation,entry.id);
    assert.deepEqual(evaluateChecks(held,entry.turns[2]!.checks),[],entry.id);await blocked(follow);
    if(entry.id.endsWith('-baseline')){
      const minimum=nextTurn(reserve,'Сколько денег нужно на начало этого кассового плана?');
      assert.match((await checkedView(minimum,parent,reply.result.planDigest,'cash_minimum_opening')).answer.text,/6\s000,00 ₽/u);
      await blocked(follow);
      const deleted=await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,parent.id]);
      assert.equal(deleted.rowCount,1);await blocked(minimum);
      const lost=nextTurn(minimum,reserve.text),lostPost=await route(server,lost,cookie);
      assert.equal(lostPost.statusCode,409,lostPost.body);assert.equal(await messages(lost.id),0);assert.equal(await reservations(lost.id),0);
    }else if(entry.id.endsWith('-conversational')){
      const replacement=nextTurn(reserve,shareQuestion),other=await route(server,replacement,cookie);
      assert.equal(other.statusCode,200,other.body);assert.equal(other.json().answer.calculation.kind,'percentage');
      await blocked(follow);
      // Explicitly manual presentation with the wrong parent still rejects.
      const wrongParent=nextTurn(replacement,follow.text),rejected=await route(server,wrongParent,cookie);
      assert.equal(rejected.statusCode,409,rejected.body);assert.equal(await a.stateOf(wrongParent.id),undefined);
      assert.equal(await messages(wrongParent.id),0);assert.equal(await reservations(wrongParent.id),0);
      assert.equal((await a.head(parent.chatId)).head,replacement.id);
      // The percentage is a new, authentic topic. The bare account question
      // must not scan backwards to the old plan, nor present an obsolete-chat error.
      const different=nextTurn(replacement,reserve.text),standalone=await route(server,different,cookie);
      assert.equal(standalone.statusCode,200,standalone.body);const cashless=standalone.json();
      assert.ok(['clarification','unavailable'].includes(cashless.answer.mode));assert.equal(cashless.answer.calculation,undefined);
      assert.doesNotMatch(cashless.answer.text,/₽|По введённому плану/u);assert.equal(cashless.result.understandingCalls,0);
    }else if(entry.id.endsWith('-structural')){
      const ambiguous=nextTurn(reserve,'Сколько нужно держать на моём реальном счёте с учётом сохранённых обязательств?'),response=await route(server,ambiguous,cookie);
      assert.equal(response.statusCode,200,response.body);
      const unresolved=response.json();assert.equal(unresolved.answer.mode,'unavailable');
      assert.equal(unresolved.result.planDigest,null);assert.equal(unresolved.result.understandingCalls,0);
      for(const field of ['calculation','query','report','analysis','proposal'])assert.equal(unresolved.answer[field],undefined,field);
      assert.doesNotMatch(unresolved.answer.text,/₽|2026-12-/u);assert.equal(await reservations(ambiguous.id),0);
      await blocked(follow);
    }else if(entry.id.endsWith('-boundary'))stale=reserve;
  }
  assert.ok(stale);
  const changed=await call(server,'/finance/analyzer-context',{generation:a.generation,
    change:{id:randomUUID(),revision:0,filter:{},touched:['period']}},cookie);
  assert.equal(changed.statusCode,200,changed.body);await blocked(stale);
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),financial);
});

test('authenticated manual cash forecast keeps an independent saved payment series and actual bank data out of signed results',async t=>{
 const a=await cashViewActor('declared-versus-panel'),server=await a.open(true),reader=await a.open(false);
 t.after(()=>Promise.all([server.close(),reader.close()]).then(()=>undefined));
 const {user,cookie,generation}=a,actor={...a,server},providers=[legacyCalls,mockCalls];
 const db=pg.owner,id=randomUUID();
 const saved={kind:'outflow',amountMinor:'87654321',title:'Отдельная запись в плане',comment:'Не из сообщения чата',
  date:'2028-01-31',repeat:'monthly',endDate:'2028-03-31'};
 const seed=await call(server,'/finance/payment-plan-change',{kind:'create',generation,id,entry:saved},cookie);
 assert.equal(seed.statusCode,200,seed.body);
 await within(user,async conn=>{
  const w=await financeView(conn,user);
  await acceptAccount(conn,user,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Отдельный учебный счёт'});
 });
 await addCashflow('2028-02-29','-99911100',user,'expense');
 const readPlan=async()=>{
  const read=await call(server,'/finance/payment-plan',{from:'2028-02-28',through:'2028-03-02'},cookie);
  assert.equal(read.statusCode,200,read.body);return read.json().events;
 };
 const beforePlan=await readPlan(),before=await financeHash(user);
 assert.deepEqual(beforePlan.map((p:{id:string;date:string;amountMinor:string})=>[p.id,p.date,p.amountMinor]),[[id,'2028-02-29','87654321']]);
 const manual='Покажи прогноз по введённому плану: остаток на начало плана: 1000,00 рублей; начало плана: 28 февраля 2028 года; конец плана: 2 марта 2028 года; введённые платежи: 2 марта 2028 года: поступление 1000 рублей / 29 февраля 2028 года — списание 750 рублей / 29 февраля 2028 года — списание 750 рублей / 1 марта 2028 года: поступление 10 рублей / 1 марта 2028 года: списание 10 рублей / 28 февраля 2028 года расход 200 рублей';
 const {requestBody:parent,reply,artifacts}=await checkedLocal(manual,0,actor);
 assert.equal(reply.result.understandingCalls,0);assert.equal(reply.result.status,'ok');assert.equal(reply.answer.calculation.kind,'cash_schedule');
 assert.match(reply.answer.text,/^По введённому плану\. .+ Реальные счета и сохранённые платежи не использованы\.$/u);
 assert.equal(reply.answer.text.match(/По введённому плану\./gu)?.length,1);
 assert.equal(reply.answer.text.match(/Реальные счета и сохранённые платежи не использованы\./gu)?.length,1);
 const nativeReplay=await route(reader,parent,cookie);assert.equal(nativeReplay.statusCode,200,nativeReplay.body);
 assert.equal(nativeReplay.json().result.replayed,true);assert.deepEqual(nativeReplay.json().answer,reply.answer);
 assert.match(reply.answer.text,/^По введённому плану/u);
 assert.match(reply.answer.text,/Реальные счета и сохранённые платежи не использованы/u);
 assert.doesNotMatch(JSON.stringify(reply.answer),/87654321|99911100|Отдельная запись в плане|Отдельный учебный счёт/u);
 const forecast=reply.answer.calculation;
 assert.deepEqual(forecast.input.events.map((e:{date:string;kind:string;amountRubles:string})=>[e.date,e.kind,e.amountRubles]),[
  ['2028-03-02','income','1000'],['2028-02-29','expense','750'],['2028-02-29','expense','750'],
  ['2028-03-01','income','10'],['2028-03-01','expense','10'],['2028-02-28','expense','200'],
 ]);
 assert.deepEqual(forecast.days,[
  {date:'2028-02-28',amountMinor:'-20000',closingMinor:'80000'},
  {date:'2028-02-29',amountMinor:'-150000',closingMinor:'-70000'},
  {date:'2028-03-01',amountMinor:'0',closingMinor:'-70000'},
  {date:'2028-03-02',amountMinor:'100000',closingMinor:'30000'},
 ]);
 assert.deepEqual(forecast.metrics.map((m:{value:string})=>m.value),['30000','-70000','70000','170000']);
 assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
 assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
 assert.deepEqual(await readPlan(),beforePlan);
 const shortage=nextTurn(parent,'Когда не хватит средств по введённому плану?');
 const first=await route(server,shortage,cookie);assert.equal(first.statusCode,200,first.body);
 const shortageReply=first.json();
 assert.equal(shortageReply.result.status,'planless');assert.equal(shortageReply.result.understandingCalls,0);
 assert.match(shortageReply.answer.text,/^По введённому плану/u);
 assert.match(shortageReply.answer.text,/2028-02-29: .*700,00 ₽; 2028-03-01: .*700,00 ₽/u);
 const reserve=nextTurn(shortage,'Какой минимальный остаток нужен на начало введённого плана?');
 const second=await route(server,reserve,cookie);assert.equal(second.statusCode,200,second.body);
 const answer=second.json();
 assert.equal(answer.result.status,'planless');assert.equal(answer.result.understandingCalls,0);
 assert.match(answer.answer.text,/^По введённому плану минимальный остаток на начало: 1\s700,00 ₽/u);
 assert.equal(answer.answer.calculation,undefined);
 const durable=(await db.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',[user,reserve.id])).rows[0].receipt;
 assert.equal(durable.result.staged.planDigest,null);assert.equal(durable.result.staged.execution,null);
 assert.equal(durable.result.staged.outcomes[0]?.output?.parent?.head,parent.id);
 assert.doesNotMatch(JSON.stringify(durable),/closingMinor|minimumOpeningMinor|170000|87654321|99911100|₽/u);

 // An already-saved panel entry happens on the same leap day and stays
 // distinct even after changing just that visible occurrence.
 const edited=await call(server,'/finance/payment-plan-change',{kind:'edit',generation,id,revision:beforePlan[0].revision,
  occurrenceDate:'2028-02-29',scope:'single',entry:{...saved,date:'2028-02-29',repeat:'once',endDate:null,amountMinor:'76543210'}},cookie);
 assert.equal(edited.statusCode,200,edited.body);
 const freshPlan=await readPlan();assert.deepEqual(freshPlan.map((p:{amountMinor:string})=>p.amountMinor),['76543210']);
 const replay=await route(reader,reserve,cookie);assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer.answer);
 const transcript=await call(reader,'/finance/analyzer-state',{chatId:reserve.chatId},cookie);
 assert.equal(transcript.statusCode,200,transcript.body);
 const shown=transcript.json().chats.find((c:{id:string})=>c.id===reserve.chatId).messages.find((m:{id:string})=>m.id===reserve.id);
 assert.equal(shown.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,answer.answer);
 for(const body of [nextTurn(reserve,'Сколько нужно держать на моём реальном счёте с учетом сохранённых обязательств?'),
  await request(server,manual.replace('введённому плану','сохранённому плану платежей'),cookie,generation),
  await request(server,manual.replace('списание 750 рублей /','списание 750 рублей ежемесячно /'),cookie,generation)]){
  const r=await route(server,body,cookie);assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().answer.mode,'unavailable');assert.equal(r.json().result.planDigest,null);
  assert.equal(r.json().result.understandingCalls,0);assert.equal(r.json().answer.calculation,undefined);
  assert.doesNotMatch(r.json().answer.text,/₽|По введённому плану/u);assert.equal(await reservations(body.id),0);
 }
 for(const body of [parent,shortage,reserve]){
  assert.equal(await reservations(body.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2)',[user,body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2)',[user,body.id]),0);
 }
 assert.deepEqual(await readPlan(),freshPlan);assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('control diagnostics record an exact durable cash view separately from calculations, costs and errors',async t=>{
  const a=await cashViewActor('diagnostics'),server=await a.open(true),actor={...a,server};
  t.after(()=>server.close());
  const query='SELECT control.analyzer_diagnostics(1,$1) AS projection';
  const project=async(errors=false)=>(await pg.control.query(query,[errors])).rows[0].projection;
  const manual='Кассовый план: начальная сумма 5000 рублей; начиная с 2026-12-10; по дату 2026-12-20; события 2026-12-10 расход 6000 рублей';
  const {requestBody:parent}=await checkedLocal(manual,0,actor),before=await project();
  const view=nextTurn(parent,'В какие дни может не хватить денег на известные платежи');
  const response=await route(server,view,a.cookie);
  assert.equal(response.statusCode,200,response.body);
  assert.equal(response.json().result.status,'planless');
  assert.match(response.json().answer.text,/2026-12-10/u);
  const after=await project(),errorOnly=await project(true),base=before.summary;
  assert.equal(after.summary.requests,base.requests+1);
  for(const key of ['errors','completed','timing_samples','calls','paid_atoms','held_atoms','avg_server_ms','p50_server_ms','p95_server_ms'])
    assert.equal(after.summary[key],base[key],key);
  assert.deepEqual(after.monetary,before.monetary);
  assert.equal(after.routeCounts.unknown,(before.routeCounts.unknown??0)+1);
  assert.equal(after.routeCounts.server,before.routeCounts.server);
  const views=(p:typeof before)=>p.records.filter((row:{status:string})=>row.status==='recorded_view');
  assert.equal(views(after).length,views(before).length+1);
  for(const row of views(after)){
    assert.deepEqual({route:row.route,cause:row.cause,code:row.code,server_ms:row.server_ms,calls:row.calls,unknown:row.unknown,
      paid_atoms:row.paid_atoms,held_atoms:row.held_atoms,models:row.models,dispatching:row.dispatching},
     {route:null,cause:null,code:null,server_ms:null,calls:0,unknown:0,paid_atoms:'0',held_atoms:'0',models:[],dispatching:0});
  }
  assert.equal(views(errorOnly).length,0);
  assert.deepEqual(errorOnly.summary,after.summary);
  const stored=(await pg.owner.query(`SELECT t.expected,t.input,t.reply,j.receipt
    FROM finance.analyzer_task_request t JOIN finance.assistant_run j ON (j.user_id,j.request_id)=(t.user_id,t.id)
    WHERE t.user_id=$1 AND t.id=$2`,[a.user,view.id])).rows[0];
  const parentId=stored.receipt.result.staged.outcomes[0].output.parent.head;
  assert.equal(parentId,parent.id);
  for(const secret of [view.id,view.chatId,view.text,manual,parentId,a.user,stored.receipt.conversation.publication.mac,
    stored.receipt.result.staged.outcomes[0].output.parentPlanDigest,'Просмотр сохранённого кассового сценария.'])
   assert.equal(JSON.stringify(after).includes(secret),false,secret);
  // Only test-local immutable classifier arguments, not diagnostic row writes.
  const judge='SELECT control.analyzer_cash_view_recorded($1,$2,$3,$4,$5,$6) AS ok';
  const validates=async(values:typeof stored)=>(await pg.owner.query(judge,[view.id,a.generation,
    values.expected,values.input,values.reply,values.receipt])).rows[0].ok;
  assert.equal(await validates(stored),true);
  for(const mutate of [
    (s:typeof stored)=>{delete s.expected.cashInspectionView;},
    (s:typeof stored)=>{s.receipt.result.staged.outcomes[0].output.frame.basisDigest='a'.repeat(64);},
    (s:typeof stored)=>{s.receipt.result.staged.outcomes[0].output.version='cashneuro-recognition-saved-view/9';},
    (s:typeof stored)=>{s.receipt.result.staged.outcomes[0].output.closingMinor='-100000';},
    (s:typeof stored)=>{s.reply.answer.text='private';s.receipt.result.reply.answer.text='private';},
    (s:typeof stored)=>{s.reply.quota.extra='private';s.receipt.result.reply.quota.extra='private';},
    (s:typeof stored)=>{s.receipt.calls=[{state:'received'}];},
    (s:typeof stored)=>{s.input.global.filter={direction:'out'};},
    (s:typeof stored)=>{s.receipt.result.staged.outcomes={bad:true};},
    (s:typeof stored)=>{s.receipt.conversation.publication.dependencyDigest='a'.repeat(64);},
  ]){
    const changed=structuredClone(stored);mutate(changed);assert.equal(await validates(changed),false);
  }
  await assert.rejects(pg.control.query(judge,[view.id,a.generation,stored.expected,stored.input,stored.reply,stored.receipt]),/permission denied/u);
  await assert.rejects(pg.control.query('SELECT receipt FROM finance.assistant_run'),/permission denied/u);
  await assert.rejects(pg.finance.query(query,[false]),/permission denied/u);

  // The added owner-only usage read matches the security-definer owner, not the
  // control login. Test the real projection with FORCE RLS and rollback all
  // inconsistent test fixtures. No production writer or accounting is called.
  const role=(await pg.owner.query(`SELECT p.polroles=ARRAY[f.proowner] AS "ownerOnly",
    p.polcmd='r' AND c.relrowsecurity AND c.relforcerowsecurity AS "forceRead",
    f.prosecdef AS "securityDefiner"
    FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid CROSS JOIN pg_proc f
    WHERE p.polname='analyzer_diagnostics_usage_owner' AND p.polrelid='commerce.analyzer_usage'::regclass
    AND f.oid='control.analyzer_diagnostics(integer,boolean)'::regprocedure`)).rows[0];
  assert.deepEqual(role,{ownerOnly:true,forceRead:true,securityDefiner:true});
  const db=await pg.owner.connect();
  try{
    await db.query('BEGIN');
    // Simulate an existing inconsistent usage row; metadata alone must not be
    // relabeled as a no-use view. This row is rolled back, not billable.
    const imitation=await db.query(`INSERT INTO commerce.analyzer_usage(user_id,request_id,anchor_at,period_start,
      units,input_tokens,output_tokens,provider,model,provider_version)
      SELECT user_id,id,anchor_at,period_start,1,1,1,'test','test','test'
      FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2`,[a.user,view.id]);
    assert.equal(imitation.rowCount,1);
    // Closed test-local rows, with neither a Recognition publication nor
    // chargeable use. One has a bad Expected marker; the other a mismatched
    // staged marker. Neither may fall back to the legacy status or timing.
    for(const stamp of [true,false]){
      const fixtureId=randomUUID();
      const mixed=await db.query(`INSERT INTO finance.analyzer_task_request(user_id,id,chat_id,chat_epoch,generation,
       request,input,expected,anchor_at,period_start,state,reply)
       SELECT user_id,$3,chat_id,chat_epoch,generation,request-'recognition',input,$4,anchor_at,period_start,'completed',
        '{"result":{"status":"completed"},"answer":{"mode":"deterministic"}}'::jsonb
       FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2`,
       [a.user,view.id,fixtureId,stamp?{cashInspectionView:'unrecognized'}:{}]);
      assert.equal(mixed.rowCount,1);
      const journal={fingerprint:stored.receipt.fingerprint,calls:[],conversation:{},result:{
        timings:{route:'server',serverWallBeforeCommitMs:57},
        ...(stamp?{}:{staged:{outcomes:[{status:'failed',output:{version:'cashneuro-recognition-saved-view/9'}}]}}),
      }};
      await db.query('INSERT INTO finance.assistant_run(user_id,request_id,workflow,receipt) VALUES($1,$2,$3,$4)',
       [a.user,fixtureId,'cashneuro-next-store/1',journal]);
    }
    await db.query('SET LOCAL ROLE control_api');
    const inconsistent=(await db.query(query,[false])).rows[0].projection;
    assert.equal(views(inconsistent).length,views(before).length);
    assert.equal(inconsistent.summary.errors,after.summary.errors+3);
    assert.equal(inconsistent.summary.completed,after.summary.completed);
    assert.equal(inconsistent.summary.timing_samples,after.summary.timing_samples);
    assert.equal(inconsistent.routeCounts.server,after.routeCounts.server);
  }finally{await db.query('ROLLBACK');db.release();}
});

test('interrupted saved cash view resumes once; disabling its writer releases only the abandoned claim',async t=>{
  const a=await cashViewActor('recovery'),{user,cookie}=a,sends=[legacyCalls,mockCalls],financial=await financeHash(user);
  let stop=false,interruptions=0;
  const server=await a.open(true),off=await a.open(false),interrupted=await a.open(true,async()=>{
    if(stop){stop=false;interruptions++;throw Error('Synthetic loss immediately before cash view C10');}
  });
  t.after(()=>Promise.all([server.close(),off.close(),interrupted.close()]).then(()=>undefined));
  const actor={...a,server},ask='В какие дни может не хватить денег на известные платежи';
  const manual='Кассовый план: начальная сумма 5000 рублей; начиная с 2026-12-10; по дату 2026-12-20; события 2026-12-10 расход 6000 рублей';
  const orphan=await request(server,ask,cookie,a.generation);
  const refused=await route(server,orphan,cookie);assert.equal(refused.statusCode,409,refused.body);
  assert.equal(await a.stateOf(orphan.id),undefined);assert.equal(await messages(orphan.id),0);assert.equal(await reservations(orphan.id),0);
  for(const path of ['resume','rollback','rollback-new'] as const){
    const {requestBody:parent}=await checkedLocal(manual,0,actor),before=await a.head(parent.chatId),child=nextTurn(parent,ask);
    stop=true;const stopped=await route(interrupted,child,cookie);assert.equal(stopped.statusCode,409,stopped.body);
    assert.equal(stop,false,'an interrupted C10, not early admission denial');
    assert.equal(await a.stateOf(child.id),'pending');assert.deepEqual(await a.head(parent.chatId),before);
    assert.equal(await messages(child.id),0);assert.equal(await reservations(child.id),0);
    if(path==='resume'){
      const yes=await route(server,child,cookie);assert.equal(yes.statusCode,200,yes.body);
      assert.equal(yes.json().result.status,'planless');assert.equal(yes.json().result.understandingCalls,0);
      assert.match(yes.json().answer.text,/2026-12-10/u);
      const replay=await route(off,child,cookie);assert.equal(replay.statusCode,200,replay.body);
      assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,yes.json().answer);
      assert.equal(await a.stateOf(child.id),'completed');assert.equal(await messages(child.id),1);
      assert.equal((await a.head(parent.chatId)).head,child.id);
    }else{
      if(path==='rollback'){
        const denied=await route(off,child,cookie);assert.equal(denied.statusCode,409,denied.body);
        assert.match(denied.body,/AI_REQUEST_CANCELLED/u);assert.deepEqual(await a.head(parent.chatId),before);
        assert.equal(await a.stateOf(child.id),'cancelled');
      }
      const replacement=nextTurn(parent,shareQuestion),ordinary=await route(off,replacement,cookie);
      assert.equal(ordinary.statusCode,200,ordinary.body);assert.equal(ordinary.json().answer.calculation.kind,'percentage');
      assert.equal((await a.head(parent.chatId)).head,replacement.id);
      assert.equal(await a.stateOf(child.id),'cancelled');assert.equal(await messages(child.id),0);
      assert.equal(await reservations(replacement.id),0);
    }
    assert.equal(await reservations(child.id),0);
  }
  // Writer rollback while the original still owns a live lease is not failure
  // recovery. A concurrent ordinary request must neither cancel it nor steal focus.
  const leasedParent=(await checkedLocal(manual,0,actor)).requestBody;
  const leasedChild=nextTurn(leasedParent,ask),competing=nextTurn(leasedParent,shareQuestion);
  const gate=()=>{let resolve!:()=>void;const promise=new Promise<void>(r=>{resolve=r;});return {promise,resolve};};
  const started=gate(),release=gate();
  const paused=await a.open(true,async()=>{started.resolve();await release.promise;});
  t.after(()=>paused.close());
  const running=Promise.resolve(route(paused,leasedChild,cookie));
  try{
    await Promise.race([started.promise,running.then(response=>{throw Error('Cash C10 not reached: '+response.body);})]);
    for(const body of [leasedChild,competing]){
      const busy=await route(off,body,cookie);assert.equal(busy.statusCode,409,busy.body);
      assert.match(busy.body,/AI_REQUEST_IN_PROGRESS/u);assert.equal(await messages(body.id),0);assert.equal(await reservations(body.id),0);
    }
    assert.equal(await a.stateOf(competing.id),undefined);assert.equal(await a.stateOf(leasedChild.id),'pending');
    assert.equal((await a.head(leasedParent.chatId)).head,leasedParent.id);
  }finally{release.resolve();await running;}
  const committed=await running;assert.equal(committed.statusCode,200,committed.body);
  assert.equal((await a.head(leasedParent.chatId)).head,leasedChild.id);assert.equal(await messages(leasedChild.id),1);

  // Successful admission is not enough: remove only this synthetic parent's
  // authoritative message after resolution but immediately before publication.
  const erased=(await checkedLocal(manual,0,actor)).requestBody,erasedChild=nextTurn(erased,ask);
  let removed=0;
  const lost=await a.open(true,async()=>{
    removed+=(await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,erased.id])).rowCount??0;
  });
  t.after(()=>lost.close());
  const aborted=await route(lost,erasedChild,cookie);assert.equal(aborted.statusCode,409,aborted.body);
  assert.equal(Object.hasOwn(aborted.json(),'answer'),false);assert.doesNotMatch(aborted.body,/₽|closingMinor|initialRubles/u);
  assert.equal(removed,1);assert.equal((await a.head(erased.chatId)).head,erased.id);
  assert.equal(await messages(erasedChild.id),0);assert.equal(await reservations(erasedChild.id),0);
  assert.equal(interruptions,3);assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),financial);
});

test('server evidence covers each truly independent native/ledger root in source order; partial is not exact', async () => {
  for (const swap of [false, true]) {
    const { requestBody, reply, artifacts } = await checkedLocal((swap ? [ledgerMonth, shareQuestion] : [shareQuestion, ledgerMonth]).join(swap ? '; независимо друг от друга: ' : parallel));
    const parts = reply.answer.report.sections;
    assert.equal(parts[swap ? 1 : 0].calculation.kind, 'percentage');
    assert.match(parts[swap ? 0 : 1].answer.text, /45\s300,00 ₽/u);
    assert.match(parts[swap ? 0 : 1].answer.text, /Полнота выписок не подтверждена/u);
    assert.equal(reply.result.status, 'partial');
    assert.deepEqual(artifacts.evidence.semantic!.semantic.tasks.map(t => t.id), ['part-1', 'part-2']);
    assert.deepEqual(artifacts.evidence.plan!.sourceProofs.map(p => p.node.id), ['part-1', 'part-2']);
    assert.equal(artifacts.evidence.execution!.metrics.invocations, 2);
    assert.equal(artifacts.evidence.execution!.metrics.materializations, 0);
    assert.ok(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1 AND user_id=$2', [requestBody.id, 'first']) > 0);
    const replay = await route(local, requestBody);
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().result.replayed, true);
    assert.deepEqual(replay.json().answer.report.sections, parts);
    const attempt = nextTurn(requestBody, 'А теперь за сентябрь?');
    assert.equal((await route(local, attempt)).json().result.planDigest, null, 'a mixed head is not a single certified ledger recipe');
  }
  const both = await checkedLocal(shareQuestion + parallel + shareQuestion.replace('12000', '5000'));
  assert.equal(both.reply.result.status, 'ok');
  assert.match(both.reply.answer.text, /1\s200,00 ₽/u);
  assert.match(both.reply.answer.text, /500,00 ₽/u);
  assert.equal(both.reply.answer.report.sections.length, 2);
  assert.notDeepEqual(both.reply.answer.report.sections[0].calculation, both.reply.answer.report.sections[1].calculation);
});

test('known calculator result survives unavailable independent ledger zero, but not unproved or sequential scope', async () => {
  const mixed = await checkedLocal(shareQuestion + parallel + 'Доходы за февраль 2021 года');
  assert.equal(mixed.reply.result.status, 'partial');
  assert.equal(mixed.reply.answer.report.sections[1].error.code, 'UNAVAILABLE');
  assert.ok(!mixed.reply.answer.report.sections[1].answer);
  assert.match(mixed.reply.answer.text, /Не могу подтвердить сумму/u);
  for (const text of [
    shareQuestion + '; ' + ledgerMonth,
    shareQuestion + '; затем: ' + ledgerMonth,
    shareQuestion + parallel + 'Доходы с учётом этого результата за октябрь 2026 года',
    shareQuestion + parallel + 'тот же вклад',
    '«' + shareQuestion + parallel + ledgerMonth + '»',
    shareQuestion + parallel + ledgerMonth + '; кроме комиссий',
  ]) {
    const body = await request(local, text);
    const result = await route(local, body);
    assert.equal(result.statusCode, 200, result.body);
    assert.equal(result.json().result.planDigest, null, text);
    assert.equal(result.json().answer.mode, 'unavailable', text);
    assert.equal(result.json().result.understandingCalls, 0);
    assert.equal(await reservations(body.id), 0);
  }
});

test('exact mixed zero retains its actual statement lineage; erasing that coverage invalidates the combined response', async () => {
  const sources = await seedEmptyCoverage('2020-06-01', '2020-06-30');
  const { requestBody, reply } = await checkedLocal(loanQuestion + parallel + 'Доходы за июнь 2020 года');
  assert.equal(reply.result.status, 'ok');
  assert.equal(reply.answer.report.sections[0].calculation.kind, 'loan');
  assert.match(reply.answer.report.sections[1].answer.text, /0,00 ₽/u);
  const links = (await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
    ['first', requestBody.id])).rows.map(r => r.file_id);
  assert.deepEqual(links, sources);
  await pg.owner.query(`UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),
    statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id='first' AND id=$1`, [sources[0]]);
  assert.equal(await messages(requestBody.id), 0);
  assert.equal((await route(local, requestBody)).statusCode, 409);
  assert.equal(await reservations(requestBody.id), 0);
});

test('enabling synthetic parser does not send an independently proved native calculator to a model', async () => {
  const calls = mockCalls, body = await request(mock, shareQuestion);
  const response = await route(mock, body);
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().result.status, 'ok');
  assert.equal(response.json().answer.calculation.kind, 'percentage');
  assert.equal(response.json().result.understandingCalls, 0);
  assert.equal(mockCalls, calls);
  assert.equal(await reservations(body.id), 0);
});

test('v4 parallel operator supports a complete second clause without a required colon', async () => {
  for (const join of ['; отдельно ', ', а отдельно ', ' и отдельно ', '; независимо друг от друга ']) {
    const row = await checkedLocal('Посчитай 10% от 1000 ₽' + join + 'посчитай 20% от 1000 ₽');
    assert.equal(row.reply.result.status, 'ok', join);
    assert.deepEqual(row.reply.answer.report.sections.map((s: { calculation: CalculatorResult }) => s.calculation.kind),
      ['percentage', 'percentage']);
    assert.equal(row.artifacts.evidence.execution!.metrics.invocations, 2);
  }
});

test('unlabelled but dimensionally proved credit and deposit combine into independent native HTTP sections', async () => {
  const { reply, artifacts } = await checkedLocal(
    'Посчитай займ 12000 ₽ на двенадцать месяцев под 10 процентов в год, дифференцированные' +
    ', а отдельно рассчитай вклад на 50000 рублей на 12 месяцев под 10% годовых без капитализации');
  assert.equal(reply.result.status, 'ok');
  assert.deepEqual(reply.answer.report.sections.map((s: { calculation: CalculatorResult }) => s.calculation.kind),
    ['loan', 'deposit']);
  // 12,000 / 12 principal plus 12,000 × 10% / 12 interest, both in minor RUB.
  assert.equal(reply.answer.report.sections[0].calculation.regularPaymentMinor, '110000');
  // Each monthly 416.666… RUB rounds to 416.67 independently, so 12 × 416.67.
  assert.equal(reply.answer.report.sections[1].calculation.endingMinor, '5500004');
  assert.equal(artifacts.evidence.execution!.metrics.materializations, 0);
});

test('Report/1 accepts five proved native roots and fails closed at six without silently truncating', async () => {
  const sources = Array.from({ length: 6 }, (_, index) => 'Посчитай 10% от ' + (index + 1) * 100 + ' ₽.');
  const result = await checkedLocal(sources.slice(0, 5).join(parallel));
  assert.equal(result.reply.answer.report.sections.length, 5);
  assert.equal(result.artifacts.evidence.execution!.metrics.invocations, 5);
  assert.deepEqual(result.artifacts.evidence.plan!.sourceProofs.map(p => p.node.id),
    ['part-1', 'part-2', 'part-3', 'part-4', 'part-5']);
  assert.ok(result.reply.answer.report.facts.every((f: { ref: string }) => /^s[1-5]\./u.test(f.ref)));
  const tooMany = await request(local, sources.join(parallel));
  const refused = await route(local, tooMany);
  assert.equal(refused.statusCode, 200, refused.body);
  assert.equal(refused.json().result.planDigest, null);
  assert.equal(refused.json().answer.report, undefined);
  assert.equal(await reservations(tooMany.id), 0);
});

test('unverified zero and an exact zero stay distinct around a proved native root; only exact zero has source files', async () => {
  const sources = await seedEmptyCoverage('2020-07-01', '2020-07-31');
  const { requestBody, reply, artifacts } = await checkedLocal([
    'Доходы за февраль 2021 года', shareQuestion, 'Доходы за июль 2020 года',
  ].join(parallel));
  assert.equal(reply.result.status, 'partial');
  assert.equal(reply.answer.report.sections[0].error.code, 'UNAVAILABLE');
  assert.equal(reply.answer.report.sections[0].answer, undefined);
  assert.equal(reply.answer.report.sections[1].calculation.kind, 'percentage');
  assert.match(reply.answer.report.sections[2].answer.text, /0,00 ₽/u);
  const receipts = artifacts.evidence.execution!.outputs;
  assert.deepEqual(receipts.map(r => [r.id, r.status]), [['part-1', 'unavailable'], ['part-2', 'ok'], ['part-3', 'ok']]);
  assert.equal(receipts[0]!.outputs[0]!.fact.quality, 'unavailable');
  assert.ok(!Object.hasOwn(receipts[0]!.outputs[0]!.fact, 'value'));
  assert.equal(receipts[2]!.outputs[0]!.fact.quality, 'exact');
  const files = (await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
    ['first', requestBody.id])).rows.map(r => r.file_id);
  assert.deepEqual(files, sources);
});

test('one explicit same-turn money result is materialized into a percentage once, with two visible native calculations', async () => {
  const fixtures = [
    [depositQuestion, 'итог вклада', 'deposit.ending', '11200', '112000'],
    [depositQuestion, 'сумма собственных взносов', 'deposit.contributed', '10000', '100000'],
    [depositQuestion, 'начисленные проценты', 'deposit.interest', '1200', '12000'],
    [loanQuestion, 'общая сумма выплат', 'loan.total_paid', '12000', '120000'],
    [loanQuestion, 'переплата процентами', 'loan.interest', '0', '0'],
  ] as const;
  for (const [producer, output, key, base, expected] of fixtures) {
    const { requestBody, reply, artifacts } = await checkedLocal(producer + '; затем посчитай десять процентов из результата: ' + output);
    assert.equal(reply.result.status, 'ok');
    assert.equal(reply.answer.report.sections.length, 2);
    const share = reply.answer.report.sections[1].calculation as CalculatorResult;
    assert.equal(share.kind, 'percentage');
    assert.ok(share.input.kind === 'percentage');
    assert.equal(share.input.baseRubles, base);
    assert.equal(share.metrics.find(m => m.metricId === 'share')?.value, expected);
    assert.deepEqual(artifacts.evidence.semantic!.semantic.tasks[1]!.parameters, { 'scenario.base':{ ref:'t1', output:key }, 'scenario.percent':'10' });
    assert.equal(artifacts.evidence.plan!.bindings.length, 1);
    const e = artifacts.evidence.plan!.bindings[0]!;
    assert.deepEqual([e.producer,e.consumer,e.output,...e.path], ['t1','t2', key,'inputs','scenario.base']);
    assert.equal(artifacts.evidence.execution!.metrics.invocations, 2);
    assert.equal(artifacts.evidence.execution!.metrics.materializations, 1);
    for (const table of ['analyzer_dependency','analyzer_statement_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.' + table + ' WHERE user_id=$1 AND message_id=$2', ['first', requestBody.id]), 0);
    const replay = await route(local, requestBody);
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().result.replayed, true);
    assert.deepEqual(replay.json().answer, reply.answer);
    if (key === 'deposit.ending') {
      const continuation = nextTurn(requestBody, 'Посчитай 10% из результата: итог вклада');
      const unresolved = await route(local, continuation);
      assert.equal(unresolved.statusCode, 200, unresolved.body);
      assert.equal(unresolved.json().result.planDigest, null, 'no backward lookup inferred for this explicitly same-turn relation');
    }
  }
  for (const q of [
    // An explicit workspace qualifier outside a registered output extent
    // prevents execution; it cannot be ignored as a mere product term.
    depositQuestion + '; затем посчитай 10% из результата: начисленные проценты по категории Проценты',
    depositQuestion + '; затем посчитай 10% от полученной суммы',
    loanQuestion + '; затем посчитай 10% из результата: платеж по кредиту',
    depositQuestion + '; затем переведи 10% из результата: итог вклада',
    depositQuestion + '; затем посчитай 10% из результата: итог вклада или начисленные проценты',
    depositQuestion + parallel + 'посчитай 10% из результата: итог вклада',
    depositQuestion + '; затем посчитай 10% из результата: итог вклада при налоге 10%',
  ]) {
    const body = await request(local, q), rejected = await route(local, body);
    assert.equal(rejected.statusCode, 200, rejected.body);
    assert.equal(rejected.json().result.planDigest, null, q);
    assert.equal(rejected.json().result.understandingCalls, 0);
    assert.equal(await reservations(body.id), 0);
  }
});

test('a current workspace category that equals the entire named output remains ambiguous even with explicit output syntax', async () => {
  const name = 'начисленные проценты';
  const original = depositQuestion + '; затем посчитай 10% из результата: ' + name;
  await within('first', async db => {
    const state = await financeView(db, 'first');
    const actionId = randomUUID();
    await previewFinance(db, 'first', { actionId, generation:state.generation, revision:state.revision,
      intent:{ kind:'category', id:randomUUID(), create:true, patch:{name,role:'income',parentId:null,hidden:false} } });
    await commitFinance(db, 'first', {actionId});
  });
  const body = await request(local, original), blocked = await route(local, body);
  assert.equal(blocked.statusCode, 200, blocked.body);
  assert.equal(blocked.json().result.planDigest, null);
  assert.equal(blocked.json().result.understandingCalls, 0);
  assert.equal(await reservations(body.id), 0);
});

test('changing global filters fences continuation of a previously valid initial-scope head', async () => {
  const original = await request(local, 'Доходы за август 2026 года');
  const first = await route(local, original);
  assert.equal(first.statusCode, 200, first.body);
  assert.equal(first.json().result.status, 'ok');
  assert.match(first.json().result.planDigest, /^[a-f0-9]{64}$/u);
  const updated = await call(local, '/finance/analyzer-context', { generation, change: { id: randomUUID(),
    revision: 0, filter: { from: '2026-10-01', through: '2026-10-31' }, touched: ['period'] } }, firstCookie);
  assert.equal(updated.statusCode, 200, updated.body);
  const edit = { ...nextTurn(original, 'А за ноябрь 2026 года?'), globalRevision: updated.json().revision as number };
  assert.equal(edit.globalRevision, 1);
  const response = await route(local, edit);
  if (response.statusCode === 200) {
    assert.equal(response.json().result.planDigest, null);
    assert.equal(response.json().answer.mode, 'unavailable');
  } else assert.equal(response.statusCode, 409, response.body);
  assert.equal(observedStages.has(edit.id), false);
  assert.equal(await reservations(edit.id), 0);
});

test('signed neutral global reset admits native and mixed turns; a later material or touched filter cannot replay them', async () => {
  // Works alone or after the restrictive-context regression in the same fixture.
  await request(local, shareQuestion);
  const old = Number((await pg.owner.query("SELECT revision FROM finance.analyzer_globals WHERE user_id='first'")).rows[0]?.revision ?? 0);
  const change = async (revision: number, filter: Record<string, string>) => {
    const updated = await call(local, '/finance/analyzer-context', { generation, change: { id: randomUUID(),
      revision, filter, touched: ['period'] } }, firstCookie);
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().revision, revision + 1);
    return revision + 1;
  };
  const neutral = await change(old, {});
  const native = await checkedLocal(shareQuestion, neutral);
  assert.equal(native.reply.answer.calculation.kind, 'percentage');
  const mixed = await checkedLocal(shareQuestion + parallel + ledgerMonth, neutral);
  assert.equal(mixed.reply.result.status, 'partial');
  assert.match(mixed.reply.answer.report.sections[1].answer.text, /45\s300,00 ₽/u);
  const replay = await route(local, mixed.requestBody);
  assert.equal(replay.statusCode, 200, replay.body);
  assert.equal(replay.json().result.replayed, true);
  // Same filter and a new signed touch is still a new request basis.
  const retouched = await change(neutral, {});
  assert.equal((await route(local, mixed.requestBody)).statusCode, 409);
  const restricted = await change(retouched, { from:'2021-01-01', through:'2021-01-31' });
  for (const text of [shareQuestion, shareQuestion + parallel + ledgerMonth]) {
    const body = { ...await request(local, text), globalRevision: restricted };
    const refusal = await route(local, body);
    assert.equal(refusal.statusCode, 200, refusal.body);
    assert.equal(refusal.json().result.planDigest, null);
    assert.equal(refusal.json().answer.mode, 'unavailable');
    assert.equal(await reservations(body.id), 0);
  }
});

const explicitFormula = (name: string, expression: string, variables: string, output?: string) =>
  'Рассчитай пользовательскую формулу «' + name + '»: ' + expression + '; где ' + variables +
    (output ? '; результат ' + output : '');
const mixedMoneyFormula = explicitFormula('Остаток', 'max(A × t - B, abs(B))',
  'A (поток, рублей в месяц)=12000,35 | B (разовый расход, рубли)=7 000 руб. 75 коп. | T (горизонт, месяцев)=3');

// This file also replays deliberately restrictive global revisions. Reset
// through the authenticated route, never bypass the server snapshot guard.
test('explicit typed financial formula executes through real authenticated HTTP + registered graph with no model or ledger dependency', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  const formulas = [
    [mixedMoneyFormula, 'formula_money', '2900030', /29\s000,30 ₽/u],
    [explicitFormula('Покрытие', 'A / B',
      'A (капитал, рубли)=90 000 | B (расход в месяц, рублей в месяц)=30000'), 'formula_months', '3', /Результат: 3 мес\./u],
    [explicitFormula('Доля вложения', 'if(b==z,a/a,a/b)',
      'B (капитал, рубли)=0 | A (сумма, рубли)=2500,15 | Z (нулевой капитал, рубли)=0', 'в процентах'),
      'formula_percentage', '10000', /Результат: 100%/u],
    [explicitFormula('Разница', 'max(a,b)-min(a,b)',
      'A (первый лимит, рубли)=-0,32 | B (второй лимит, рубли)=-0,08'), 'formula_money', '24', /0,24 ₽/u],
  ] as const;
  const calls = mockCalls;
  for (const [source, metric, value, text] of formulas) {
    const { requestBody, reply, artifacts } = await checkedLocal(source, revision);
    const formula = reply.answer.calculation as CalculatorResult;
    assert.equal(reply.result.status, 'ok');
    assert.equal(reply.answer.mode, 'deterministic');
    assert.equal(formula.kind, 'financial_expression');
    assert.match(reply.answer.text, text);
    assert.deepEqual(formula.metrics.map(m => [m.metricId,m.value]), [[metric,value]], source);
    assert.equal(artifacts.evidence.semantic!.semantic.tasks[0]!.operation, 'financial_expression');
    assert.deepEqual(artifacts.evidence.plan!.bindings, []);
    assert.deepEqual(artifacts.evidence.plan!.plan.outputs, [{ ref:'formula', output:'result.display' }]);
    assert.deepEqual(artifacts.evidence.execution!.metrics, { invocations:1, materializations:0 });
    const output = artifacts.evidence.execution!.outputs[0]!.outputs[0]!;
    assert.equal(output.key, 'result.display');
    assert.equal(output.fact.quality, 'exact');
    assert.equal(output.fact.referenceEligible, false);
    assert.equal(output.fact.provenance.owner, 'financial_expression');
    assert.equal(output.fact.provenance.locator, 'native_result');
    assert.equal(output.fact.provenance.renderedText, reply.answer.text);
    assert.deepEqual(output.fact.value, formula);
    for (const table of ['analyzer_dependency', 'analyzer_statement_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.' + table + ' WHERE user_id=$1 AND message_id=$2', ['first', requestBody.id]), 0);
    const replay = await route(local, requestBody);
    assert.equal(replay.statusCode, 200, replay.body);
    assert.equal(replay.json().result.replayed, true);
    assert.deepEqual(replay.json().answer, reply.answer);
    assert.equal(stageDeliveries.get(requestBody.id), 1);
  }
  // The actual counterfactual parser is enabled on this runtime but never enters its dispatch port.
  const body = {...await request(mock, mixedMoneyFormula), globalRevision:revision};
  const verified = await route(mock, body);
  assert.equal(verified.statusCode, 200, verified.body);
  assert.equal(verified.json().answer.calculation.kind, 'financial_expression');
  assert.equal(verified.json().result.understandingCalls, 0);
  assert.equal(mockCalls, calls);
  assert.equal(await reservations(body.id), 0);
});

// The graph suite owns both its source certificates and its chat budget.
async function independentFormulaActor(t:TestContext,user:string){
  const seed=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},
    createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  t.after(()=>server.close());
  return {user,server,cookie,generation:seed.generation};
}

test('independent typed formulas and native calculations share a sealed report without borrowing inputs', async t => {
  const actor=await independentFormulaActor(t,'independent-native-formulas');
  const percent='Рассчитай 12% от 100 рублей';
  const defined=explicitFormula('Капитал; отдельно: оценка','a*2','a (вклад, рубли)=100,11');
  const undefinedRatio=explicitFormula('Отношение','a/b','a (капитал, рубли)=100 | b (лимит, рубли)=0');
  for(const [text,kinds] of [
    [defined+parallel+percent,['financial_expression','percentage']],
    [percent+parallel+defined,['percentage','financial_expression']],
    [[defined,percent,undefinedRatio].join(parallel),['financial_expression','percentage',undefined]],
  ] as const){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
    assert.equal(reply.result.status,kinds.some(kind=>kind===undefined)?'partial':'ok');
    const sections=reply.answer.report.sections as readonly ReportSection[];
    assert.deepEqual(sections.map(s=>s.calculation?.kind),kinds);
    for(const section of sections){
      if(section.calculation?.kind==='financial_expression')
        assert.deepEqual(section.calculation.metrics.map(m=>[m.metricId,m.value]),[['formula_money','20022']]);
      else if(section.calculation?.kind==='percentage')
        assert.equal(section.calculation.metrics.find(m=>m.metricId==='share')?.value,'1200');
      else assert.match(section.error?.text??'',/делит на ноль/u);
    }
    const plan=artifacts.evidence.plan!;
    assert.deepEqual(plan.bindings,[]);
    assert.deepEqual(plan.visibleRoots,kinds.map((_k,i)=>'part-'+(i+1)));
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:kinds.length,materializations:0});
    assert.equal(await reservations(requestBody.id),0);
    const replay=await route(actor.server,requestBody,actor.cookie);
    assert.equal(replay.statusCode,200,replay.body);
    assert.deepEqual(replay.json().answer,reply.answer);
  }
});

test('modeled savings schedules compose with formulas and other native calculators in one current report',async t=>{
  const {deterministicRecognitionOperations}=await import('../src/analyzer-next-store.ts');
  const a=await cashViewActor('independent-schedules');
  const server=await createServer({...config,analyzerNextEmails:[a.user+'@example.test']},
    createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,deterministicRecognitionOperations));
  t.after(()=>server.close());
  const before=await financeHash(a.user),calls=[legacyCalls,mockCalls];
  const schedule='График накоплений: начальная сумма 10000 рублей; срок 4 месяца; цель 50000 рублей; ставка 0%; '+
    'пополнения в конце месяца 1:10000 рублей / 2:10000 рублей / 3:10000 рублей / 4:10000 рублей';
  const percent='Рассчитай 12% от 100 рублей';
  const formula=explicitFormula('Проверка','a*2','a (вклад, рубли)=100,11');
  for(const [text,kinds] of [
    [schedule+parallel+percent,['savings_schedule','percentage']],
    [[formula,schedule,percent].join(parallel),['financial_expression','savings_schedule','percentage']],
    [schedule+parallel+schedule.replace('начальная сумма 10000','начальная сумма 20000'),['savings_schedule','savings_schedule']],
  ] as const){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,{...a,server});
    assert.equal(reply.result.status,'ok');
    const sections=reply.answer.report.sections as readonly ReportSection[];
    assert.deepEqual(sections.map(s=>s.calculation?.kind),kinds);
    const schedules=sections.flatMap(s=>s.calculation?.kind==='savings_schedule'?[s.calculation]:[]);
    assert.deepEqual(schedules.map(s=>s.metrics.find(m=>m.metricId==='ending')?.value),
      schedules.length===1?['5000000']:['5000000','6000000']);
    assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:kinds.length,materializations:0});
    assert.equal(await reservations(requestBody.id),0);
    const reopened=await route(server,requestBody,a.cookie);
    assert.deepEqual(reopened.json().answer,reply.answer);
  }
  for(const text of [schedule+parallel+'переведи деньги',
    [formula,schedule.replace('4:10000 рублей','2:10000 рублей')].join(parallel),
    schedule+'; затем используй итог графика в другом расчёте']){
    const body=await request(server,text,a.cookie,a.generation),reply=await route(server,body,a.cookie);
    assert.equal(reply.statusCode,200,reply.body);
    assert.equal(reply.json().result.planDigest,null,text);
    assert.equal(await reservations(body.id),0);
  }
  assert.deepEqual([legacyCalls,mockCalls],calls);
  assert.equal(await financeHash(a.user),before);
});

test('independent typed formula keeps its report tied to the verified ledger window',async t=>{
  const actor=await independentFormulaActor(t,'independent-ledger-formula');
  const formula=explicitFormula('Проверка','a*2','a (вклад, рубли)=100,11');
  const partial=await checkedLocal(formula+parallel+ledgerMonth,0,actor);
  assert.equal(partial.reply.result.status,'partial');
  assert.match(partial.reply.answer.report.sections[1].answer.text,/Полнота выписок не подтверждена/u);
  assert.equal(partial.reply.answer.report.sections[0].calculation.kind,'financial_expression');
  const sources=await seedEmptyCoverage('2020-07-01','2020-07-31',true,actor.user);
  const {requestBody,reply,artifacts}=await checkedLocal('Доходы за июль 2020 года'+parallel+formula,0,actor);
  assert.equal(reply.result.status,'ok');
  assert.match(reply.answer.report.sections[0].answer.text,/0,00 ₽/u);
  assert.equal(reply.answer.report.sections[1].calculation.kind,'financial_expression');
  assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
  assert.deepEqual(artifacts.evidence.plan!.plan.outputs,[{ref:'part-1',output:'report.total'},{ref:'part-2',output:'result.display'}]);
  const links=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
    [actor.user,requestBody.id])).rows.map(row=>row.file_id);
  assert.deepEqual(links,sources);
  const replay=await route(actor.server,requestBody,actor.cookie);
  assert.equal(replay.statusCode,200,replay.body);
  assert.deepEqual(replay.json().answer,reply.answer);
  await pg.owner.query(`UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),
    statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2`,[actor.user,sources[0]]);
  assert.equal(await messages(requestBody.id),0);
  const stale=await route(actor.server,requestBody,actor.cookie);
  assert.equal(stale.statusCode,409,stale.body);
  assert.equal(stale.json().answer,undefined);
  assert.equal(await reservations(requestBody.id),0);
});

test('formula without a mathematically defined value has a verified unavailable result, never a zero value or materializable output', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  const source = explicitFormula('Отношение', 'a/b', 'a (капитал, рубли)=100 | b (лимит, рубли)=0');
  const { requestBody, reply, artifacts } = await checkedLocal(source, revision);
  assert.equal(reply.result.status, 'unavailable');
  assert.equal(reply.answer.mode, 'unavailable');
  assert.match(reply.answer.text, /делит на ноль/u);
  assert.equal(reply.answer.calculation, undefined);
  assert.deepEqual(artifacts.evidence.execution!.outputs[0]!.outputs,
    [{ key:'result.display', fact:{quality:'unavailable', reason:'CUSTOM_FORMULA_ZERO_DENOMINATOR'} }]);
  assert.deepEqual(artifacts.evidence.execution!.metrics, { invocations:1, materializations:0 });
  const replay = await route(local, requestBody);
  assert.equal(replay.statusCode, 200, replay.body);
  assert.equal(replay.json().result.replayed, true);
  assert.deepEqual(replay.json().answer, reply.answer);
});

// Own test actor: these 14 independent chats must not exhaust the shared
// first actor's unchanged product chat limit before unrelated tests run.
async function seedZeroBaseHttpIdentity(){
 const user='zero-base-comparison-http',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 return {user,cookie,generation:seed.generation};
}
let zeroBaseIdentity:ReturnType<typeof seedZeroBaseHttpIdentity>|undefined;
async function zeroBaseHttpFixture(t:TestContext){
 const identity=await(zeroBaseIdentity??=seedZeroBaseHttpIdentity());
 const server=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-zero-base'),
  analyzerNextEmails:[identity.user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 return {...identity,server};
}

test('zero-base comparison publishes exact absolute RUB and an undefined percentage as two current signed formula roots',async t=>{
 const actor=await zeroBaseHttpFixture(t),oldCalls=mockCalls,oldLegacy=legacyCalls;
 const before=await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1',[actor.user]);
 for(const [text,minor] of [
  ['Рост с 0 до 1000 рублей в процентах.','100000'],
  ['Рост с 0 до 2000 рублей в процентах.','200000'],
  ['Снижение с 0 до −300,50 ₽ в процентном выражении.','-30050'],
  ['Изменение с 0,00 ₽ до 1 540,22 ₽ в процентах.','154022'],
  ['Рост с нуля до 2000 рублей в процентах','200000'],
  ['Изменение с 0 до 0 рублей в процентах.','0'],
 ] as const){
  const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
  assert.equal(reply.result.status,'partial');assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.answer.mode,'deterministic');assert.match(reply.answer.text,/не определено: исходная сумма равна нулю/u);
  const sections=reply.answer.report.sections;
  assert.equal(sections.length,2);
  assert.deepEqual(sections[0].calculation.metrics.map((m:{metricId:string;value:string})=>[m.metricId,m.value]),[['formula_money',minor]]);
  assert.equal(sections[1].error.code,'UNAVAILABLE');assert.equal(Object.hasOwn(sections[1],'calculation'),false);
  assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
  assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:2,materializations:0});
  assert.equal(artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact.quality,'exact');
  assert.deepEqual(artifacts.evidence.execution!.outputs[1]!.outputs,
   [{key:'result.display',fact:{quality:'unavailable',reason:'CUSTOM_FORMULA_ZERO_DENOMINATOR'}}]);
  const replay=await route(actor.server,requestBody,actor.cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
 }
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1',[actor.user]),before+6);
 assert.equal(mockCalls,oldCalls);assert.equal(legacyCalls,oldLegacy);
});

test('zero-base comparison never changes scope, assumes currency, or treats a nonzero starting value as zero',async t=>{
 const actor=await zeroBaseHttpFixture(t),oldCalls=mockCalls,oldLegacy=legacyCalls;
 const before=await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1',[actor.user]);
 for(const text of ['Рост с 10 до 1000 рублей в процентах.','Рост с 0 ₽ до 1000 долларов в процентах.',
  'Рост с 0 до 1000 в процентах.','Снижение с 0 до 1000 ₽ в процентах.','Изменение с 0 до 0,001 ₽ в процентах.',
  'Рост с 0 до 1000 рублей в процентах. И переведи деньги.',
  'Рост с остатка счёта до 1000 ₽ в процентах.','Рост с 0 до 1000 рублей в процентных пунктах.']){
  const payload=await request(actor.server,text,actor.cookie,actor.generation),reply=await route(actor.server,payload,actor.cookie);
  assert.equal(reply.statusCode,200,reply.body);
  assert.equal(reply.json().result.planDigest,null,text);assert.equal(reply.json().answer.report,undefined);
  assert.equal(reply.json().result.understandingCalls,0);assert.equal(await reservations(payload.id),0);
 }
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1',[actor.user]),before+8);
 assert.equal(mockCalls,oldCalls);assert.equal(legacyCalls,oldLegacy);
});

test('the explicit formula route cannot infer undeclared variables or silently drop a second action, binding, or unit', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  const inputs = [
    explicitFormula('Недостающая сумма', 'a+b', 'a (капитал, рубли)=500'),
    explicitFormula('Чужие деньги', 'a/2', 'a (капитал, рубли)=сумма расходов за январь'),
    explicitFormula('Разные размерности', 'a+b', 'a (сумма, рубли)=500 | b (срок, месяцев)=12'),
    explicitFormula('Некорректное число', 'a*1 2', 'a (сумма, рубли)=500'),
    explicitFormula('Неверные единицы вывода', 'a/2', 'a (капитал, рубли)=100', 'числом'),
    mixedMoneyFormula + '; переведи деньги на другой счет',
    mixedMoneyFormula + parallel + 'Рассчитай 10% от результата предыдущей формулы',
    'Рассчитай 12% от 100 рублей' + parallel + explicitFormula('Недостающая сумма','a+b','a (капитал, рубли)=500'),
    mixedMoneyFormula + '; затем посчитай 10% из результата: итог формулы',
  ];
  for (const text of inputs) {
    const body = { ...await request(local, text), globalRevision:revision };
    const refusal = await route(local, body);
    assert.equal(refusal.statusCode, 200, refusal.body);
    assert.equal(refusal.json().result.planDigest, null, text);
    assert.equal(refusal.json().answer.mode, 'unavailable');
    assert.equal(refusal.json().result.understandingCalls, 0);
    assert.equal(await reservations(body.id), 0);
    assert.equal(observedStages.has(body.id), false);
  }
});

async function comparisonFixture(month:'10'|'11'|'02',minor:string,year='2023',signed=true,user='first',role:'income'|'expense'='income',extra:readonly {day:string;minor:string}[]=[]) {
  const operation=await addCashflow(year+'-'+month+'-15',minor,user,role);
  const sourceRows=[{day:year+'-'+month+'-15',minor,id:operation}];
  for(const entry of extra)sourceRows.push({...entry,id:await addCashflow(entry.day,entry.minor,user,role)});
  const from=year+'-'+month+'-01',through=year+'-'+month+'-'+(month==='10'?'31':month==='02'?'28':'30');
  const files=await matchedComparisonFixtureFiles({from,through},sourceRows,signed,user,role);
  return {files,operation};
}

async function matchedComparisonFixtureFiles({from,through}:{from:string;through:string},
  sourceRows:readonly {id:string;day:string;minor:string}[],signed:boolean,user:string,role:'income'|'expense',
  onlyBank?:'tbank'|'sber'){
  return within(user,async db=>{
    const workspace=await financeView(db,user),batch=randomUUID(),files:string[]=[];
    const synthetic:Parameters<ReturnType<typeof syntheticRecognitionCalendar>['record']>[3][number][]=[];
    const row=(await db.query("SELECT o.account_id,o.id,t.id AS transaction_id FROM finance.source_observation o JOIN finance.transaction t ON t.user_id=o.user_id AND t.source_observation_id=o.id WHERE t.user_id=$2 AND t.id=ANY($1::uuid[])",[sourceRows.map(r=>r.id),user])).rows;
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($4,$1,$2,$3,repeat('e',64),'{}','completed')",[batch,workspace.generation,randomUUID(),user]);
    for (const [i,account] of workspace.accounts.filter(a=>!onlyBank||a.bankId===onlyBank).entries()){
      const selected=sourceRows.flatMap(r=>{const o=row.find(o=>o.transaction_id===r.id&&o.account_id===account.id);return o?[{...r,observation:o.id}]:[];});
      const file=randomUUID(),used=selected.length;
      files.push(file);
      await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
        statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
        VALUES($9,$1,$2,$3,'tbank',$4,$5,false,$6,$7,'operation',$5,true,$8)`,
        [file,batch,i+1,file.replace(/-/gu,'').repeat(2),used,from,through,used?null:account.id,user]);
      for(const [index,r] of selected.entries())await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
        VALUES($4,$1,$2,$6,'imported','existing',$3,'bank_account',repeat('d',64),$5)`,[randomUUID(),file,r.observation,user,role==='income'?'credit':'debit',index+1]);
      synthetic.push({fileId:file,accountId:account.id,from,through,
       rows:selected.map((r,j)=>{const date={precision:'day',date:r.day};return {ordinal:j+1,accountId:account.id,operationDate:date,postedDate:date,currency:'RUB',amountMinor:r.minor};})});
    }
    if(signed)await syntheticRecognitionCalendar(config.assistantProvider!).record(db,user,workspace.generation,synthetic);
    return files.sort();
  });
}

test('matched civil month HTTP: one exact same-scope comparison, certified zero and revocation without silent current day',async t=>{
  const user='owner-matched-month',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-matched-month')};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const now=(await pg.owner.query<{at:Date}>('SELECT clock_timestamp() AS at')).rows[0]!.at;
  const {currentDate}=profileCalendar(now,'Europe/Moscow'),windows=matchedCivilMonthPeriods(currentDate,'completed');
  const inclusive='Сопоставь траты за текущий неполный месяц с таким же количеством дней предыдущего месяца';
  const complete='Сравни расходы за завершённые дни этого месяца с таким же числом дней прошлого месяца';
  const inclusiveWindows=matchedCivilMonthPeriods(currentDate)!;
  if(inclusiveWindows.current.through===currentDate){
   const b=await ask(inclusive),r=await route(server,b,cookie),v=r.json();
   assert.equal(r.statusCode,200,r.body);assert.equal(v.result.planDigest,null);assert.equal(v.result.understandingCalls,0);
   assert.match(v.answer.text,/Сегодняшний день ещё не завершён/u);assert.equal(v.answer.query,undefined);assert.equal(await reservations(b.id),0);
  }
  if(!windows){
   const b=await ask(complete),r=await route(server,b,cookie),v=r.json();
   assert.equal(r.statusCode,200,r.body);assert.equal(v.result.planDigest,null);
   assert.match(v.answer.text,/ещё нет завершённых календарных дней/u);return;
  }
  await within(user,async db=>{
   const state=await financeView(db,user);
   for(const bankId of ['tbank','sber'])await acceptAccount(db,user,importEpoch(state),
    {id:randomUUID(),bankId,systemName:'Синтетический счёт '+bankId,type:'bank_account'});
  });
  const put=(bank:string,day:string,minor:string)=>within(user,async db=>{
   const state=await financeView(db,user),accountId=state.accounts.find(a=>a.bankId===bank)!.id;
   const date={precision:'day' as const,date:day};
   const row=await acceptObservation(db,user,importEpoch(state),randomUUID(),null,
    {accountId,operationDate:date,postedDate:date,amountMinor:minor,currency:'RUB',merchantText:'Учебный расчёт периода',
     description:'Сопоставимые окна',bankCategory:'Учебные операции',bankRefHmac:null,
     versions:{parser:'synthetic-matched-month',normalizer:'1',sanitizer:'1'}},'purchase');
   return {id:row.transactionId,day,minor};
  });
  const tNow=await put('tbank',windows.current.from,'-7250'),sNow=await put('sber',windows.current.from,'-10000');
  const sPrev=await put('sber',windows.base.from,'-2000');
  await put('tbank',currentDate,'-70001');
  const cert=(r:{from:string;through:string},rows:readonly {day:string;minor:string;id:string}[],bank:'tbank'|'sber')=>
   matchedComparisonFixtureFiles(r,rows,true,user,'expense',bank);
  await cert(windows.current,[tNow],'tbank');
  const tPrev=await cert(windows.base,[],'tbank');
  const before=await financeHash(user),paid=[legacyCalls,mockCalls];
  const noCommon=await ask(complete),declined=await route(server,noCommon,cookie);
  assert.equal(declined.statusCode,200,declined.body);assert.equal(declined.json().result.status,'unavailable');
  assert.match(declined.json().answer.text,/не подтверждено сопоставимое покрытие выписками/u);
  assert.equal(declined.json().answer.query,undefined);assert.equal(declined.json().answer.analysis,undefined);
  const bank=await checkedLocal(complete+'; только по Т-Банку',0,{user,cookie,generation:owner.generation,server});
  assert.equal(bank.reply.result.status,'ok');assert.equal(bank.reply.answer.query.comparison,'custom');
  assert.deepEqual(bank.reply.answer.query.filter,{...windows.current,bankId:'tbank'});
  assert.deepEqual(bank.reply.answer.query.options.comparisonPeriod,windows.base);
  assert.equal(bank.reply.answer.analysis.value,'7250');
  assert.deepEqual(bank.reply.answer.analysis.comparison,{previousValue:'0',difference:'7250',percentageChange:null});
  assert.equal(bank.reply.answer.result,undefined);assert.equal(bank.reply.answer.proposal,undefined);
  const fact=bank.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
  assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);
  assert.deepEqual(Object.keys(fact.value as object).sort(),['analysis','comparisonFilter','query']);
  const display=structuredClone(bank.reply.answer);
  delete display.generation;delete display.revision;delete display.computedAt;
  assert.equal(verifiesRecognitionDisplayMetadata(display,bank.artifacts.evidence.execution!),true);
  display.analysis.comparison.previousValue='7250';
  assert.equal(verifiesRecognitionDisplayMetadata(display,bank.artifacts.evidence.execution!),false);
  assert.deepEqual(bank.artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
  assert.equal((await route(server,bank.requestBody,cookie)).json().result.replayed,true);
  const inherited=await route(server,nextTurn(bank.requestBody,complete),cookie);
  assert.equal(inherited.statusCode,200,inherited.body);assert.equal(inherited.json().result.planDigest,null);
  assert.match(inherited.json().answer.text,/Уточните область сравнения/u);

  await cert(windows.current,[sNow],'sber');
  const sFiles=await cert(windows.base,[sPrev],'sber');
  const all=await checkedLocal(complete+' по всем счетам',0,{user,cookie,generation:owner.generation,server});
  assert.equal(all.reply.result.status,'ok');assert.deepEqual(all.reply.answer.query.filter,windows.current);
  assert.equal(all.reply.answer.analysis.value,'17250');
  assert.deepEqual(all.reply.answer.analysis.comparison,{previousValue:'2000',difference:'15250',percentageChange:'762.50'});
  assert.equal(await reservations(all.requestBody.id),0);
  const original=await route(server,all.requestBody,cookie);assert.equal(original.statusCode,200,original.body);
  assert.deepEqual(original.json().answer,all.reply.answer);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,sFiles[0]]));
  assert.equal((await route(server,all.requestBody,cookie)).statusCode,409);
  assert.equal((await route(server,bank.requestBody,cookie)).statusCode,200);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,tPrev[0]]));
  assert.equal((await route(server,bank.requestBody,cookie)).statusCode,409);
  assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],paid);
});

test('explicit relative closed-period TCP requires two reconciled windows and signed directional replay',async t=>{
 const user='owner-explicit-relative-civil-tcp',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test'],
  assistantProvider:fixtureProvider('test/recognition-explicit-relative-civil')};
 const runtime=createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeExplicitRelativeCivilComparison:true});
 assert.throws(()=>createRecognitionHttpTestRuntime({certificate:certificate(),countTokens:async()=>assert.fail('never quote'),
  complete:async()=>assert.fail('never send')},undefined,undefined,{writeExplicitRelativeCivilComparison:true}),/CONFIGURATION_DENIED/u);
 const server=await createServer(ownConfig,runtime),off=await createServer(ownConfig,createRecognitionHttpTestRuntime());
 const foreign=await createServer({...ownConfig,analyzerNextEmails:['second@example.test']},runtime);
 t.after(async()=>{await Promise.all([server.close(),off.close(),foreign.close()]);});
 const addr=await server.fastify.listen({host:'127.0.0.1',port:0});
 const offAddr=await off.fastify.listen({host:'127.0.0.1',port:0});
 const foreignAddr=await foreign.fastify.listen({host:'127.0.0.1',port:0});
 const post=(path:string,body:unknown,session=cookie,enabled=true)=>fetch((session===foreignCookie?foreignAddr:enabled?addr:offAddr)+path,{method:'POST',
  headers:{origin:ownConfig.origin,cookie:session,'content-type':'application/json'},body:JSON.stringify(body)});
 const ask=(text:string)=>request(server,text,cookie,actor.generation);
 const submit=(body:Awaited<ReturnType<typeof ask>>,session=cookie,enabled=true)=>post('/finance/analyzer-task',body,session,enabled);
 await within(user,async db=>{
  const workspace=await financeView(db,user);
  await acceptAccount(db,user,importEpoch(workspace),{id:randomUUID(),bankId:'tbank',systemName:'Синтетический счёт',type:'bank_account'});
 });
 const octWindow={from:'2023-10-01',through:'2023-10-31'},novWindow={from:'2023-11-01',through:'2023-11-30'};
 const oct={id:await addCashflow('2023-10-12','30000',user,'income'),day:'2023-10-12',minor:'30000'};
 const nov={id:await addCashflow('2023-11-03','40000',user,'income'),day:'2023-11-03',minor:'40000'};
 // Unrelated real synthetic contribution outside both operands must not enter the proof.
 await addCashflow('2023-09-30','999999',user,'income');
 const filesOct=await matchedComparisonFixtureFiles(octWindow,[oct],true,user,'income');
 const baseline=await financeHash(user),previous=[legacyCalls,mockCalls],seen:string[]=[];
 const direction='На сколько процентов изменились доходы за ноябрь 2023 года относительно октября 2023 года?';
 const unverified=await ask(direction);seen.push(unverified.id);
 const missing=await submit(unverified),m=await missing.json();assert.equal(missing.status,200,JSON.stringify(m));
 assert.equal(m.answer.mode,'unavailable');assert.equal(m.result.status,'unavailable');
 assert.equal(m.result.understandingCalls,0);assert.ok(!m.answer.analysis&&!m.answer.query&&!m.answer.result&&!m.answer.proposal);
 assert.match(m.answer.text,/полнота выписок для обоих/u);assert.doesNotMatch(m.answer.text,/300,00|33,33/u);
 const filesNov=await matchedComparisonFixtureFiles(novWindow,[nov],true,user,'income');
 const empty={from:'2023-02-01',through:'2023-02-28'};
 await matchedComparisonFixtureFiles(empty,[],true,user,'income');
 const withheld=await ask(direction);seen.push(withheld.id);
 const denied=await submit(withheld,cookie,false),noWriter=await denied.json();assert.equal(denied.status,200,JSON.stringify(noWriter));
 assert.equal(noWriter.result.planDigest,null);assert.equal(noWriter.answer.analysis,undefined);
 let unaffected:Awaited<ReturnType<typeof ask>>|undefined;
 for(const [text,expected,target,base] of [
  [direction,{previousValue:'30000',difference:'10000',percentageChange:'33.33'},novWindow,octWindow],
  ['Процентное изменение доходов с 2023-11-01 по 2023-11-03 относительно 11–13 октября 2023 года',
   {previousValue:'30000',difference:'10000',percentageChange:'33.33'},
   {from:'2023-11-01',through:'2023-11-03'},{from:'2023-10-11',through:'2023-10-13'}],
  ['Процентное изменение доходов за октябрь 2023 года относительно ноября 2023 года.',
   {previousValue:'40000',difference:'-10000',percentageChange:'-25.00'},octWindow,novWindow],
  ['Каково относительное изменение доходов за ноябрь 2023 года относительно февраля 2023 года?',
   {previousValue:'0',difference:'40000',percentageChange:null},novWindow,empty],
 ] as const){
  const body=await ask(text);seen.push(body.id);
  const response=await submit(body),r=await response.json() as NextRecognitionPublicationReply;
  assert.equal(response.status,200,JSON.stringify(r));assert.equal(r.answer.mode,'deterministic');assert.equal(r.result.understandingCalls,0);
  assert.deepEqual(r.answer.query?.filter,target);assert.deepEqual(r.answer.query?.options?.comparisonPeriod,base);
  assert.deepEqual(r.answer.analysis?.comparison,expected);assert.equal(r.result.status,'ok');
  assert.ok(!r.answer.result&&!r.answer.widget&&!r.answer.proposal);assert.match(r.answer.text,/Базовый период/u);
  if(expected.percentageChange===null){
   unaffected=body;assert.match(r.answer.text,/база не положительна/u);assert.doesNotMatch(r.answer.text,/0,00%/u);
  }
  if(text===direction)assert.match(r.answer.text,/Относительное изменение: \+33,33%/u);
  const prior=await submit(body);assert.equal(prior.status,200);assert.deepEqual((await prior.json()).answer,r.answer);
  const journal=observedStages.get(body.id);assert.ok(journal&&isDeliveredRecognitionHttpStages(journal));
  const plan=journal.find(s=>s.stage==='compiled_plan');assert.deepEqual(plan?.bindings,[]);
  assert.deepEqual(plan?.plan.outputs,[{ref:'explicit-relative-civil-periods',output:recognitionResultKey}]);
  const run=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  assert.deepEqual(run.result.staged.execution.metrics,{invocations:1,materializations:0});
  assert.equal(run.result.ledgerWindows.length,2);
  assert.equal(run.result.staged.execution.outputs[0].outputs[0].fact.referenceEligible,false);
  if(text===direction){
   assert.deepEqual(run.result.ledgerWindows.map((w:{fileIds:string[]})=>w.fileIds).flat().sort(),[...filesOct,...filesNov].sort());
   assert.notEqual((await submit(body,cookie,false)).status,200,'disabled writer cannot replay the new operation');
   const outside=await submit(body,foreignCookie);assert.ok([401,403,404,409].includes(outside.status));
   const state=await post('/finance/analyzer-state',{chatId:body.chatId});assert.equal(state.status,200);
   const record=(await state.json()).chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
   assert.equal(record?.recognitionDisplay.kind,'current_verified');assert.deepEqual(record?.answer,r.answer);
  }
 }
 for(const q of [direction.replace('относительно','и'),direction.replace('октября 2023 года','октября'),direction+' По Т-Банку.',
  'Посчитай относительное изменение доходов с 1 по 3 ноября 2023 года относительно 1–2 октября 2023 года']){
  const body=await ask(q);seen.push(body.id);
  const r=await submit(body),d=await r.json();assert.equal(r.status,200,JSON.stringify(d));
  assert.equal(d.result.planDigest,null);assert.equal(d.answer.analysis,undefined);assert.equal(d.result.understandingCalls,0);
 }
 const target=await ask(direction);seen.push(target.id);
 assert.equal((await submit(target)).status,200);
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,filesOct[0]]));
 assert.equal((await submit(target)).status,409);
 const state=await post('/finance/analyzer-state',{chatId:target.chatId});
 // The existing statement-dependency trigger erases the entire dependent chat
 // on a captured file's return/withdrawal; there is no stale view to reopen.
 assert.equal(state.status,404);assert.deepEqual(await state.json(),{code:'NOT_FOUND'});
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[user,target.chatId]),0);
 assert.equal(await messages(target.id),0);
 assert.ok(unaffected);const healthy=await submit(unaffected);assert.equal(healthy.status,200);
 assert.equal((await healthy.json()).answer.analysis?.comparison?.percentageChange,null);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE request_id=ANY($1::uuid[])',[seen]),0);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=ANY($1::uuid[])',[seen]),0);
 assert.deepEqual([legacyCalls,mockCalls],previous);assert.equal(await financeHash(user),baseline);
});

test('verified October ledger sum exposes read-only compatibility metadata without enabling the legacy saved context', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  const {requestBody,reply,artifacts}=await checkedLocal('Расходы за октябрь 2026',revision);
  assert.equal(reply.result.status,'partial');
  assert.equal(reply.answer.query.metric,'expenses');
  assert.equal(reply.answer.query.grouping,'none');
  assert.equal(reply.answer.query.comparison,'none');
  assert.equal(reply.answer.query.filter.from,'2026-10-01');
  assert.equal(reply.answer.query.filter.through,'2026-10-31');
  assert.equal(reply.answer.analysis.value,'610000');
  assert.equal(reply.answer.analysis.unit,'money');
  assert.match(reply.answer.text,/Полнота выписок не подтверждена/u);
  for(const name of ['result','widget','proposal'])assert.equal(reply.answer[name],undefined);
  const output=artifacts.evidence.execution!.outputs[0]!.outputs[0]!;
  assert.equal(output.fact.quality,'partial');
  assert.equal(output.fact.value,reply.answer.analysis.value);
  assert.equal(output.fact.provenance.unit,'RUB');
  assert.equal(output.fact.provenance.scope,'known_workspace_accounts');
  const selection=artifacts.evidence.selectionCoverage;
  assert.ok(selection,'the actual effective terminal-part selection must be captured');
  assert.deepEqual(selection.operationIds,[1,2,3,4,8].map(n=>standardFixtureLabels.get(n)!).sort());
  assert.equal(selection.binding.sum,'610000');
  assert.equal(selection.digest,output.fact.provenance.metricContributorsDigest);
  const links=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE message_id=$1',[requestBody.id])).rows;
  assert.ok(links.length>selection.operationIds.length,'invalidation scope is not metric selection');
  assert.ok(selection.operationIds.every(id=>links.some(link=>link.transaction_id===id)),
    'every actual contributor must invalidate the published result; connected dependencies may be wider');
  assert.ok(selection.operationIds.every(id=>!JSON.stringify(reply.answer).includes(id)));
  assert.ok(selection.operationIds.every(id=>!JSON.stringify(artifacts.evidence.execution).includes(id)));
  assert.equal((await pg.owner.query('SELECT context FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
    ['first',requestBody.id])).rows[0].context,null);
  const replay=await route(local,requestBody);
  assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,reply.answer);
});

test('durable C06 asks one registered product question, restores a typed reply and consumes the active receipt exactly once', async()=>{
  const revision=await ensureUnfilteredRecognitionScope(), before=await financeHash(), sends=mockCalls, legacy=legacyCalls;
  const question='Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации';
  const ask={...await request(local,question),globalRevision:revision};
  const first=await route(local,ask);
  assert.equal(first.statusCode,200,first.body);
  const reply=first.json();
  assert.equal(reply.answer.mode,'clarification');
  assert.equal(reply.answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
  assert.match(reply.answer.text,/нужна годовая ставка/u);
  assert.equal(reply.answer.calculation,undefined);
  assert.equal(reply.answer.query,undefined);
  assert.equal(reply.answer.proposal,undefined);
  assert.equal(reply.result.status,'planless');
  assert.equal(reply.result.planDigest,null);
  assert.equal(reply.result.understandingCalls,0);
  assert.equal(await reservations(ask.id),0);
  assert.equal(await messages(ask.id),1);
  const prior=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',['first',ask.id])).rows[0].receipt;
  assert.equal(prior.result.staged.outcomes[0]?.status,'clarify');
  assert.deepEqual(prior.result.staged.outcomes[0]?.pendingClarification.path,['deposit.annualRate']);
  assert.equal(prior.result.staged.outcomes[0]?.pendingClarification.draft.parameters['deposit.annualRate'],undefined);
  assert.equal(prior.result.staged.outcomes[0]?.pendingClarification.node,undefined);
  for(const incompatible of ['12% годовых','Ставочка вклада: 12% годовых']){
    const noLabel=nextTurn(ask,incompatible);
    const refused=await route(local,noLabel);
    assert.equal(refused.statusCode,200,refused.body);
    assert.equal(refused.json().result.planDigest,null);
    assert.equal(refused.json().answer.notice?.code,'ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
    const active=(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
      ['first',ask.chatId])).rows[0].conversation;
    assert.equal(active.head,ask.id);
    assert.equal(await reservations(noLabel.id),0);
  }
  const transcript=async()=>{
    const res=await call(local,'/finance/analyzer-state',{chatId:ask.chatId},firstCookie);
    assert.equal(res.statusCode,200,res.body);
    return res.json().chats.find((row:{id:string})=>row.id===ask.chatId).messages;
  };
  const stillActive=(await transcript()).find((message:{id:string})=>message.id===ask.id);
  assert.equal(stillActive.recognitionDisplay.kind,'current_verified');
  assert.equal(stillActive.answer.mode,'clarification');
  const wrongUnit=nextTurn(ask,'Ставка вклада: 12 месяцев');
  const refused=await route(local,wrongUnit);
  assert.equal(refused.statusCode,409,refused.body);
  assert.match(refused.body,/ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE/u);
  assert.equal(await messages(wrongUnit.id),0);
  assert.equal(await reservations(wrongUnit.id),0);
  const inFlight=nextTurn(ask,'Ставка вклада: 12% годовых');
  assert.equal((await route(local,inFlight,foreignCookie)).statusCode,403);
  const yes=await route(local,inFlight);
  assert.equal(yes.statusCode,200,yes.body);
  const {answer,result}=yes.json();
  assert.equal(answer.mode,'deterministic');
  assert.equal(answer.calculation?.kind,'deposit');
  assert.equal(answer.calculation?.endingMinor,'1120000');
  assert.equal(answer.calculation?.input.annualRatePercent,'12');
  assert.equal(answer.calculation?.input.months,12);
  assert.equal(answer.calculation?.input.capitalization,false);
  assert.equal(result.understandingCalls,0);
  assert.match(result.planDigest,/^[a-f0-9]{64}$/u);
  const lease=(await pg.owner.query('SELECT expected FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',['first',inFlight.id])).rows[0].expected;
  const head=(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',['first',ask.chatId])).rows[0].conversation;
  assert.equal(lease.checkpointHead,ask.id);
  assert.equal(lease.clarificationTargetDigest,recognitionDigest(prior.result.staged.outcomes[0].pendingClarification));
  assert.equal(head.head,inFlight.id);
  const reloaded=await transcript();
  assert.equal(reloaded.find((row:{id:string})=>row.id===ask.id).recognitionDisplay.kind,'historical_unavailable');
  assert.equal(reloaded.find((row:{id:string})=>row.id===inFlight.id).recognitionDisplay.kind,'current_verified');
  assert.deepEqual((await route(local,inFlight)).json().answer,answer);
  assert.equal(await reservations(inFlight.id),0);
  assert.equal(await messages(inFlight.id),1);
  assert.equal((await route(local,ask)).json().result.replayed,true,'old question replay cannot restore active authority');
  const repeat=nextTurn(inFlight,'Ставка вклада: 13% годовых');
  const declined=await route(local,repeat);
  assert.equal(declined.statusCode,200,declined.body);
  assert.equal(declined.json().result.planDigest,null);
  assert.equal(declined.json().answer.calculation,undefined);
  assert.equal(await reservations(repeat.id),0);
  assert.equal(sends,mockCalls);assert.equal(legacy,legacyCalls);assert.equal(before,await financeHash());
});

test('durable C06 concurrent replies cannot use one question twice',async()=>{
  const revision=await ensureUnfilteredRecognitionScope();
  const ask={...await request(local,'Посчитай вклад 10000 ₽ под 9% годовых без капитализации'),globalRevision:revision};
  const first=await route(local,ask);
  assert.equal(first.statusCode,200,first.body);
  assert.equal(first.json().answer.notice?.code,'ANALYZER_DEPOSIT_TERM_REQUIRED');
  const left=nextTurn(ask,'Срок вклада: 12 месяцев'), right=nextTurn(ask,'Срок вклада: 24 месяца');
  const responses=await Promise.all([route(local,left),route(local,right)]);
  const completed=responses.flatMap((r,i)=>r.statusCode===200&&r.json().result.planDigest?[i]:[]);
  assert.equal(completed.length,1,JSON.stringify(responses.map(r=>r.body)));
  const selected=completed[0]!, result=responses[selected]!.json();
  assert.equal(result.answer.calculation?.input.months,selected===0?12:24);
  assert.equal(result.answer.calculation?.endingMinor,selected===0?'1090000':'1180000');
  assert.equal(result.result.understandingCalls,0);
  assert.equal(await reservations(left.id),0);
  assert.equal(await reservations(right.id),0);
});

test('durable C06 interrupted publication retains the prior target and same-ID recovery commits once',async()=>{
  const revision=await ensureUnfilteredRecognitionScope();
  const ask={...await request(local,'Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации'),globalRevision:revision};
  assert.equal((await route(local,ask)).json().answer.mode,'clarification');
  const child=nextTurn(ask,'Ставка вклада: 12% годовых');
  let visits=0;
  const late=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
    if(++visits===1)throw Error('interrupted synthetic publication');
  },rememberStages));
  try{
    const first=await route(late,child);
    assert.equal(first.statusCode,409,first.body);
    assert.equal(await messages(child.id),0);
    const head=(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
      ['first',ask.chatId])).rows[0].conversation;
    assert.equal(head.head,ask.id);
    assert.equal(observedStages.has(child.id),false);
    const recovered=await route(late,child);
    assert.equal(recovered.statusCode,200,recovered.body);
    assert.equal(recovered.json().answer.calculation?.endingMinor,'1120000');
    assert.equal(recovered.json().result.replayed,false);
    assert.equal((await route(late,child)).json().result.replayed,true);
    assert.equal(visits,2);
    assert.equal(await messages(child.id),1);
    assert.equal(await reservations(child.id),0);
    assert.equal(stageDeliveries.get(child.id),1);
  }finally{await late.close();}
});

test('durable C06 erasure fences the reserved target before guarded final publication',async()=>{
  const revision=await ensureUnfilteredRecognitionScope(), before=await financeHash();
  const ask={...await request(local,'Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации'),globalRevision:revision};
  assert.equal((await route(local,ask)).json().answer.mode,'clarification');
  let gate=0;
  const late=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
    gate++;
    await pg.owner.query('DELETE FROM finance.analyzer_message WHERE id=$1',[ask.id]);
  },rememberStages));
  try{
    const child=nextTurn(ask,'Ставка вклада: 12 процентов годовых');
    const denied=await route(late,child);
    assert.equal(denied.statusCode,409,denied.body);
    assert.equal(gate,1);
    assert.equal(await reservations(child.id),0);
    assert.equal(await messages(child.id),0);
    assert.equal(observedStages.has(child.id),false);
    assert.equal(before,await financeHash());
  }finally{await late.close();}
});

const savingsHorizonQuestion='Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых';
async function isolatedSavingsHorizonActor(label:string){
  // The main corpus shares its 100-chat account. A separate real owner keeps
  // the extra clarification chats from masking later unrelated assertions.
  const user='savings-clarification-'+label;
  const {generation}=await seedHttpActor(user,undefined,true,true);
  const cookie=await signIn(user);
  const privateConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const reader=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  return {user,generation,cookie,privateConfig,reader,
    writer:()=>createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
      {writeSavingsHorizonClarification:true})),
    issue:(server:Awaited<ReturnType<typeof createServer>>,text:string)=>request(server,text,cookie,generation),
    send:(server:Awaited<ReturnType<typeof createServer>>,body:Awaited<ReturnType<typeof request>>,using=cookie)=>route(server,body,using),
    head:async(chatId:string)=>(await pg.owner.query(
      'SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[user,chatId])).rows[0]?.conversation};
}

test('unchanged deposit explanations reopen one signed result without recalculation or stored copied amounts',async t=>{
 const user='public-10a-native-deposit-explanation',own=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-deposit-explanation')};
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,
  {writeDepositExplanationView:true,writeCashInspectionView:true}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
 const runtime=createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeDepositExplanationView:true});
 const server=await createServer(ownConfig,runtime),reader=await createServer(ownConfig,createRecognitionHttpTestRuntime());
 const foreign=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-deposit-explanation-foreign'),
  analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>Promise.all([server.close(),reader.close(),foreign.close()]).then(()=>undefined));
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab');
 const scenarios=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('deposit-explain-immutable-'));
 assert.equal(scenarios.length,4);
 const baseline=await financeHash(user),models=[legacyCalls,mockCalls],artifact=await import('../src/analyzer-recognition-saved-view-receipt.ts');
 const {inspectAuthenticSavedView}=await import('./recognition-saved-view-diagnostic.ts');
 let checked=0;const ask=(text:string)=>request(server,text,cookie,own.generation);
 for(const scenario of scenarios){
  const [first,plain,formula]=scenario.turns;
  // The frozen opening doesn't state monthly cadence. Do not repair its
  // oracle or grant its following turns a fabricated signed result.
  const original=await ask(first!.text),blocked=await route(server,original,cookie);
  assert.equal(blocked.statusCode,200,blocked.body);assert.equal(blocked.json().result.planDigest,null,scenario.id);
  for(const turn of [plain!,formula!]){
   const denied=await route(server,nextTurn(original,turn.text),cookie);
   assert.equal(denied.statusCode,409,denied.body);assert.equal(denied.json().answer,undefined);
  }
  // An independently authored explicit-cadence opening lets us run the
  // original eight explanation texts and their original assertions against a
  // legitimately signed native parent. This is diagnostic, not full case PASS.
  const nativeText=first!.text.replace('с капитализацией','с ежемесячной капитализацией');
  assert.notEqual(nativeText,first!.text);
  const opening=await ask(nativeText),root=await route(server,opening,cookie);
  assert.equal(root.statusCode,200,root.body);const initial=root.json();assert.equal(initial.result.status,'ok',scenario.id+' '+root.body);
  assert.deepEqual(evaluateChecks(initial,first!.checks),[]);checked+=first!.checks.length;
  let previous=opening;
  for(const [turn,view] of [[plain!,'deposit_result_plain'],[formula!,'deposit_result_formula']] as const){
   const child=nextTurn(previous,turn.text),observe=await beginLocalRecognitionHttpObservation(pg.owner,user,child);
   const opened=await route(server,child,cookie);assert.equal(opened.statusCode,200,scenario.id+' '+opened.body);
   const value=opened.json();assert.equal(value.result.status,'planless');assert.equal(value.result.planDigest,null);assert.equal(value.result.understandingCalls,0);
   assert.deepEqual(evaluateChecks(value,turn.checks),[]);checked+=turn.checks.length;
   assert.deepEqual(value.answer.calculation,initial.answer.calculation);
   const proof=await observe(opened,observedStages.get(child.id),async(_row,_publication,visible,stagesForChild)=>
    !!await within(user,db=>inspectAuthenticSavedView(db,ownConfig.wrappingKey,{
     scope:{ownerId:user,chatId:child.chatId,chatEpoch:child.chatEpoch,generation:child.generation},
     body:child,priorBody:previous,parentBody:opening,visible,parentVisible:initial,view,stagesForChild,
    })));
   assert.equal(proof.financialAfterHash,proof.financialBeforeHash);
   assert.equal(proof.evidence.plan,undefined);assert.equal(proof.evidence.execution,undefined);
   assert.equal(await reservations(child.id),0);assert.equal(await messages(child.id),1);
   const saved=(await pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.answer,m.context,m.action_id
    FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
    JOIN finance.analyzer_message m ON (m.user_id,m.id)=(t.user_id,t.id) WHERE t.user_id=$1 AND t.id=$2`,[user,child.id])).rows[0];
   const receipt=saved.receipt.result.staged.outcomes[0].output;
   assert.deepEqual(Object.keys(receipt).sort(),['frame','parent','parentPlanDigest','version','view']);
   assert.equal(receipt.parent.head,opening.id);assert.equal(receipt.parentPlanDigest,initial.result.planDigest);assert.equal(receipt.view,view);
   assert.equal(saved.expected.depositExplanationView,view);assert.deepEqual(saved.receipt.calls,[]);
   assert.deepEqual(saved.answer,saved.reply.answer);assert.equal(saved.context,null);assert.equal(saved.action_id,null);
   assert.equal(saved.answer.text,artifact.recognitionSavedDepositExplanationPlaceholder);assert.equal(saved.answer.calculation,undefined);
   const replay=await route(reader,child,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,value.answer);
   const transcript=await call(reader,'/finance/analyzer-state',{chatId:child.chatId},cookie);
   assert.equal(transcript.statusCode,200,transcript.body);
   const shown=transcript.json().chats.find((c:{id:string})=>c.id===child.chatId).messages.at(-1);
   assert.equal(shown.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,value.answer);
   assert.equal((await route(foreign,child,foreignCookie)).statusCode,409);
   previous=child;
   if(view==='deposit_result_formula'&&scenario===scenarios[0]){
    await within(user,db=>db.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,opening.id]));
    const erased=await route(reader,child,cookie);assert.equal(erased.statusCode,409,erased.body);assert.equal(erased.json().answer,undefined);
    const history=await call(reader,'/finance/analyzer-state',{chatId:child.chatId},cookie);
    assert.equal(history.statusCode,200,history.body);assert.doesNotMatch(history.body,/Пополнение учитывается после начисления|interestMinor/u);
   }
  }
 }
 assert.equal(checked,84);assert.deepEqual([legacyCalls,mockCalls],models);assert.equal(await financeHash(user),baseline);
 const loan=await ask('Кредит 1000 рублей на 1 месяц под 12% годовых, аннуитет');
 const debt=await route(server,loan,cookie);assert.equal(debt.statusCode,200,debt.body);assert.equal(debt.json().answer.calculation.kind,'loan');
 const unrelated=await route(server,nextTurn(loan,'Объясни формулу вклада, не пересчитывай и не меняй данные'),cookie);
 assert.equal(unrelated.statusCode,409,unrelated.body);assert.equal(unrelated.json().answer,undefined);
 const causation=await route(server,nextTurn(loan,'Почему увеличилась сумма расходов?'),cookie);
 assert.equal(causation.statusCode,200,causation.body);assert.equal(causation.json().result.planDigest,null);
 assert.equal(causation.json().answer.calculation,undefined);
 const noParent=await route(server,await ask('Поясни формулу расчёта без пересчёта'),cookie);
 assert.equal(noParent.statusCode,409,noParent.body);
 // A reader without the dedicated writer can reopen prior views, but it
 // does not issue a new native explanation.
 const opening=await ask('Вклад 1000 рублей под 12% годовых на 2 месяца без капитализации.');
 assert.equal((await route(server,opening,cookie)).json().result.status,'ok');
 const inactive=nextTurn(opening,'Поясни сохранённый результат вклада простыми словами.');
 const off=await route(reader,inactive,cookie);assert.equal(off.statusCode,200,off.body);
 assert.equal(off.json().answer.calculation,undefined);
 assert.equal(await reservations(inactive.id),0);
});

test('current fixed native loan explanations are signed text-only views and never reopen a scalar or revoked parent',async t=>{
 const user='public-10a-native-loan-explanation',own=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-loan-explanation')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeDepositExplanationView:true}));
 const reader=await createServer(realm,createRecognitionHttpTestRuntime());
 const other=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>Promise.all([server.close(),reader.close(),other.close()]).then(()=>undefined));
 const models=[legacyCalls,mockCalls],financial=await financeHash(user),ask=(text:string)=>request(server,text,cookie,own.generation);
 const {inspectAuthenticSavedView}=await import('./recognition-saved-view-diagnostic.ts');
 const {recognitionSavedLoanExplanationPlaceholder}=await import('../src/analyzer-recognition-saved-view-receipt.ts');
 const nativeText='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 2 месяца; схема ';
 for(const [scheme,principal,interest,total] of [
  ['аннуитет','1200000','18030','1218030'],
  ['дифференцированные платежи','1200000','18000','1218000'],
 ] as const){
  const start=await ask(nativeText+scheme),initial=await route(server,start,cookie);
  assert.equal(initial.statusCode,200,initial.body);
  const parent=initial.json();assert.equal(parent.result.status,'ok');assert.equal(parent.answer.calculation.kind,'loan');
  assert.equal(parent.answer.calculation.principalMinor,principal);assert.equal(parent.answer.calculation.interestMinor,interest);
  assert.equal(parent.answer.calculation.totalPaidMinor,total);assert.ok(parent.answer.calculation.rows.length>1);
  let previous=start;
  for(const [text,view] of [
   ['Объясни этот расчёт кредита простыми словами','loan_result_plain'],
   ['Поясни формулу расчёта кредита без пересчёта','loan_result_formula'],
  ] as const){
   const b=nextTurn(previous,text),observe=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const child=await route(server,b,cookie),json=child.json();
   assert.equal(child.statusCode,200,child.body);
   assert.equal(json.result.status,'planless');assert.equal(json.result.planDigest,null);assert.equal(json.result.understandingCalls,0);
   for(const forbidden of ['calculation','chart','presentation','proposal','query','report'])assert.equal(json.answer[forbidden],undefined);
   assert.match(json.answer.text,/сохранённый расчёт по введённым условиям/u);
   assert.match(json.answer.text,scheme==='аннуитет'?/Платежи аннуитетные/u:/Платежи дифференцированные/u);
   assert.match(json.answer.text,scheme==='аннуитет'?/проценты за весь расчёт: 180,30 ₽/u:/проценты за весь расчёт: 180,00 ₽/u);
   if(view==='loan_result_formula')assert.match(json.answer.text,scheme==='аннуитет'?/где r = годовая ставка \/ 100 \/ 12/u:/доля основного долга = сумма кредита \/ число месяцев/u);
   else assert.doesNotMatch(json.answer.text,/ = | \/ 12/u);
   const evidence=await observe(child,observedStages.get(b.id),async(_row,_publication,visible,stagesForChild)=>
    !!await within(user,db=>inspectAuthenticSavedView(db,realm.wrappingKey,{
     scope:{ownerId:user,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation},body:b,
     priorBody:previous,parentBody:start,parentVisible:parent,visible,view,stagesForChild,
    })));
   assert.equal(evidence.evidence.plan,undefined);assert.equal(evidence.evidence.execution,undefined);
   assert.equal(evidence.financialBeforeHash,evidence.financialAfterHash);
   const saved=(await pg.owner.query(`SELECT t.expected,m.answer,m.context,m.action_id,r.receipt FROM finance.analyzer_task_request t
    JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
    JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id) WHERE (t.user_id,t.id)=($1,$2)`,[user,b.id])).rows[0];
   assert.equal(saved.expected.depositExplanationView,view);assert.equal(saved.answer.text,recognitionSavedLoanExplanationPlaceholder);
   assert.equal(saved.answer.calculation,undefined);assert.equal(saved.answer.presentation,undefined);
   assert.equal(saved.context,null);assert.equal(saved.action_id,null);assert.deepEqual(saved.receipt.calls,[]);
   assert.equal(saved.receipt.result.staged.outcomes[0].output.parent.head,start.id);assert.equal(await reservations(b.id),0);
   const replay=await route(reader,b,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,json.answer);
   const transcript=await call(reader,'/finance/analyzer-state',{chatId:b.chatId},cookie);
   assert.equal(transcript.statusCode,200,transcript.body);const messages=transcript.json().chats.find((c:{id:string})=>c.id===b.chatId).messages;
   assert.equal(messages.at(-1).recognitionDisplay.kind,'current_verified');assert.deepEqual(messages.at(-1).answer,json.answer);
   assert.equal(messages.at(-1).recognitionDisplay.presentation,undefined);
   assert.equal((await route(other,b,foreignCookie)).statusCode,409);
   previous=b;
  }
  await within(user,db=>db.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,start.id]));
  const stale=await route(reader,previous,cookie);assert.equal(stale.statusCode,409,stale.body);assert.equal(stale.json().answer,undefined);
  const history=await call(reader,'/finance/analyzer-state',{chatId:start.chatId},cookie);
  assert.equal(history.statusCode,200,history.body);assert.doesNotMatch(history.body,/Проценты за месяц = остаток основного долга/u);
 }
 const scalar=await ask(nativeText+'аннуитет. Посчитай проценты по кредиту.');
 const amount=await route(server,scalar,cookie);assert.equal(amount.json().result.status,'ok');assert.equal(amount.json().answer.calculation,undefined);
 const unqualified=await ask('Кредит 1000 рублей на 1 месяц под 0%, аннуитет');
 const zero=await route(server,unqualified,cookie);assert.equal(zero.json().answer.calculation?.kind,'loan',zero.body);
 for(const root of [scalar,unqualified]){
  const rejected=await route(server,nextTurn(root,'Объясни формулу кредита'),cookie);
  assert.equal(rejected.statusCode,409,rejected.body);assert.equal(rejected.json().answer,undefined);
 }
 const configured=await ask('Кредит 1000 рублей на 1 месяц под 0% годовых, аннуитет');
 assert.equal((await route(server,configured,cookie)).json().result.status,'ok');
 const inactive=nextTurn(configured,'Объясни результат кредита');
 const off=await route(reader,inactive,cookie);assert.equal(off.statusCode,200,off.body);
 assert.doesNotMatch(off.json().answer.text,/сохранённый расчёт по введённым условиям/u);
 const separate=await ask('Кредит 1000 рублей на 1 месяц под 0% годовых, аннуитет');
 assert.equal((await route(server,separate,cookie)).json().result.status,'ok');
 const legal=await route(server,nextTurn(separate,'Объясни формулу займа'),cookie);
 assert.equal(legal.statusCode,200,legal.body);assert.match(legal.json().answer.text,/При нулевой ставке/u);
 assert.equal(legal.json().answer.calculation,undefined);
 assert.deepEqual([legacyCalls,mockCalls],models);assert.equal(await financeHash(user),financial);
});

test('unqualified deposit capitalization gives a current planless question; only a complete restatement computes',async t=>{
 const user='public-10a-native-deposit-frequency',own=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-deposit-frequency')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const reopened=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const foreign=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>Promise.all([server.close(),reopened.close(),foreign.close()]).then(()=>undefined));
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab');
 const cases=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('deposit-explain-immutable-'));
 assert.equal(cases.length,4);
 const before=await financeHash(user),models=[legacyCalls,mockCalls];
 const start=(q:string)=>request(server,q,cookie,own.generation);
 const unexecuted=(reply:Awaited<ReturnType<typeof route>>)=>{
   assert.equal(reply.statusCode,200,reply.body);
   const v=reply.json();assert.equal(v.result.status,'planless');assert.equal(v.result.planDigest,null);
   assert.equal(v.result.understandingCalls,0);assert.equal(v.answer.mode,'unavailable');
   for(const forbidden of ['calculation','query','report','proposal','notice','sources'])assert.equal(v.answer[forbidden],undefined);
   return v;
 };
 const offers=[];
 for(const scenario of cases){
  const q=await start(scenario.turns[0]!.text);offers.push(q);
  const result=unexecuted(await route(server,q,cookie));
  assert.match(result.answer.text,/^Как часто капитализируются проценты по вкладу\?/u,scenario.id);
  assert.match(result.answer.text,/Повторите сумму, годовую ставку и срок/u);
  assert.match(result.answer.text,/Другую частоту этот расчёт не поддерживает/u);
  assert.equal(observedStages.has(q.id),false);
  assert.equal(await reservations(q.id),0);assert.equal(await messages(q.id),1);
  const stored=(await pg.owner.query(`SELECT t.expected,m.context,r.receipt FROM finance.analyzer_task_request t
   JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
   JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE (t.user_id,t.id)=($1,$2)`,[user,q.id])).rows[0];
  assert.equal(stored.expected.clarificationTargetDigest,undefined);assert.equal(stored.expected.clarificationProtocol,undefined);
  assert.equal(stored.context,null);assert.deepEqual(stored.receipt.calls,[]);
  assert.equal(stored.receipt.result.staged.execution,null);assert.equal(stored.receipt.result.staged.planDigest,null);
  assert.deepEqual(stored.receipt.result.staged.outcomes,[{id:'request',status:'clarify',nodes:[]}]);
  const replay=unexecuted(await route(reopened,q,cookie));
  assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,result.answer);
  const no=await route(foreign,q,foreignCookie);assert.equal(no.statusCode,409,no.body);assert.equal(no.json().answer,undefined);
 }
 for(const [index,text] of [
  'Ежемесячно.',
  'Капитализация: ежемесячная.',
  'Вклад 7000 рублей под 12% годовых на 2 месяца с ежедневной капитализацией.',
  'Вклад 7000 рублей под 12% годовых на 2 месяца с ежеквартальной капитализацией.',
 ].entries()){
  const fresh=nextTurn(offers[index]!,text);
  const denied=unexecuted(await route(reopened,fresh,cookie));
  assert.doesNotMatch(denied.answer.text,/^Как часто капитализируются/u);
  assert.equal(await reservations(fresh.id),0);assert.equal(observedStages.has(fresh.id),false);
  offers[index]=fresh;
 }
 for(const [i,mode,cap,interest,ending] of [
  [0,'с ежемесячной капитализацией',true,'10151','515151'],
  [1,'без капитализации',false,'10100','515100'],
 ] as const){
  const complete=nextTurn(offers[i]!,`Вклад 5050 рублей под 12% годовых на 2 месяца ${mode}.`);
  const result=await route(reopened,complete,cookie);assert.equal(result.statusCode,200,result.body);
  const {answer,result:witness}=result.json();assert.equal(witness.understandingCalls,0);
  assert.equal(witness.status,'ok');assert.match(witness.planDigest,/^[a-f0-9]{64}$/u);
  assert.equal(answer.calculation.kind,'deposit');
  assert.deepEqual(answer.calculation.input,{kind:'deposit',principalRubles:'5050',annualRatePercent:'12',months:2,capitalization:cap});
  assert.equal(answer.calculation.interestMinor,interest);assert.equal(answer.calculation.endingMinor,ending);
  assert.equal(await reservations(complete.id),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],models);assert.equal(await financeHash(user),before);
});

test('one signed fixed-deposit capitalization choice is consumed once and current native text explanation reopens its lineage',async t=>{
 const user='public-10a-owned-choice-deposit',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-owned-deposit')};
 const runtime=()=>createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
  {writeDepositExplanationView:true,writeOwnedChoiceClarification:true});
 const server=await createServer(realm,runtime()),restart=await createServer(realm,runtime());
 const disabled=await createServer(realm,createRecognitionHttpTestRuntime());
 const other=await createServer({...realm,analyzerNextEmails:['second@example.test']},runtime());
 t.after(()=>Promise.all([server.close(),restart.close(),disabled.close(),other.close()]).then(()=>undefined));
 const models=[legacyCalls,mockCalls],financial=await financeHash(user);
 const opening='Вклад 1000 рублей под 12% годовых на 2 месяцев с капитализацией.';
 const q=await request(server,opening,cookie,seed.generation),ask=await route(server,q,cookie);
 assert.equal(ask.statusCode,200,ask.body);
 assert.deepEqual(ask.json().answer.notice,{kind:'clarification',code:'ANALYZER_DEPOSIT_CAPITALIZATION_FREQUENCY_REQUIRED'});
 assert.equal(ask.json().result.planDigest,null);assert.equal(ask.json().answer.calculation,undefined);
 const receipt=async(id:string)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',[user,id])).rows[0]?.receipt;
 const publicNotice=(await receipt(q.id)).result.ownedChoice;
 assert.equal(publicNotice.version,'cashneuro-recognition-owned-choice-question/1');
 assert.equal(BigInt(publicNotice.expiresAtUs)-BigInt(publicNotice.issuedAtUs),900000000n);
 assert.equal(typeof publicNotice.draft.claimsDigest,'string');assert.equal(publicNotice.draft.parameters['deposit.capitalization'],undefined);
 for(const text of ['Да','Без капитализации','Ежеквартально','Ежемесячно со следующего месяца','Ежемесячно, сумма 2000 рублей']){
  const bad=nextTurn(q,text),r=await route(restart,bad,cookie);
  assert.equal(r.statusCode,409,r.body);assert.equal(r.json().answer,undefined);
  assert.equal(await receipt(bad.id),undefined);assert.equal(await reservations(bad.id),0);
 }
 const first=nextTurn(q,'Ежемесячно.'),second=nextTurn(q,'Капитализация: ежемесячная.');
 const unmounted=await route(disabled,first,cookie);
 assert.equal(unmounted.statusCode,409,unmounted.body);assert.equal(await receipt(first.id),undefined);
 const foreign=await route(other,second,foreignCookie);
 assert.equal(foreign.statusCode,409,foreign.body);assert.equal(foreign.json().answer,undefined);
 const replies=await Promise.all([route(restart,first,cookie),route(server,second,cookie)]);
 assert.deepEqual(replies.map(r=>r.statusCode).sort(),[200,409],replies.map(x=>x.body).join('\n'));
 const i=replies.findIndex(r=>r.statusCode===200),completed=replies[i]!.json(),winner=[first,second][i]!,loser=[first,second][1-i]!;
 assert.equal(completed.answer.calculation.input.capitalization,true);assert.equal(completed.answer.calculation.interestMinor,'2010');
 assert.equal(completed.answer.calculation.endingMinor,'102010');assert.equal(completed.result.understandingCalls,0);
 const sealed=(await receipt(winner.id)).result.ownedChoice;
 assert.equal(sealed.version,'cashneuro-recognition-owned-choice-resolution/1');assert.equal(sealed.parent.head,q.id);
 assert.equal(sealed.selection,'monthly');assert.equal(sealed.frame.requestId,winner.id);
 assert.equal(await receipt(loser.id),undefined);assert.equal(await reservations(winner.id),0);
 const replay=await route(restart,winner,cookie);assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,completed.answer);
 const former=await route(restart,q,cookie);assert.equal(former.statusCode,409,former.body);
 const after=await route(restart,nextTurn(winner,'Ежемесячно.'),cookie);assert.equal(after.statusCode,409,after.body);
 const explanation=nextTurn(winner,'Объясни формулу, не пересчитывай и не меняй данные');
 const view=await route(restart,explanation,cookie);assert.equal(view.statusCode,200,view.body);
 assert.equal(view.json().result.planDigest,null);assert.deepEqual(view.json().answer.calculation,completed.answer.calculation);
 const previous=(await receipt(explanation.id)).result.staged.outcomes[0].output;
 assert.equal(previous.parent.head,winner.id);assert.equal(previous.parentPlanDigest,completed.result.planDigest);
 const transcript=await call(restart,'/finance/analyzer-state',{chatId:q.chatId},cookie);
 assert.equal(transcript.statusCode,200,transcript.body);
 const active=transcript.json().chats.find((c:{id:string})=>c.id===q.chatId).messages.at(-1);
 assert.equal(active.recognitionDisplay.kind,'current_verified');
 assert.equal(active.recognitionDisplay.presentation,'deposit_explanation_text');
 await within(user,db=>db.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,q.id]));
 const stale=await route(restart,explanation,cookie);assert.equal(stale.statusCode,409,stale.body);
 assert.equal(stale.json().answer,undefined);
 assert.equal(await reservations(explanation.id),0);
 // A full restatement is an independent current C04 proof, not another
 // eventual expansion of the pending choice or reuse of its amount.
 const newOpening=await request(server,opening,cookie,seed.generation);
 assert.equal((await route(server,newOpening,cookie)).json().result.status,'planless');
 const restated=nextTurn(newOpening,'Вклад 7000 рублей под 10% годовых на 1 месяц без капитализации.');
 const restatedResult=await route(restart,restated,cookie);assert.equal(restatedResult.statusCode,200,restatedResult.body);
 assert.deepEqual(restatedResult.json().answer.calculation.input,
  {kind:'deposit',principalRubles:'7000',annualRatePercent:'10',months:1,capitalization:false});
 assert.equal((await receipt(restated.id)).result.ownedChoice,undefined);
 const noReuse=await route(restart,nextTurn(newOpening,'Ежемесячно.'),cookie);
 assert.equal(noReuse.statusCode,200,noReuse.body);assert.equal(noReuse.json().answer.calculation,undefined);
 assert.equal(noReuse.json().result.planDigest,null);
 assert.deepEqual([legacyCalls,mockCalls],models);assert.equal(await financeHash(user),financial);
});

test('four frozen deposit dialogues retain their exact words after independent monthly C06 replies are inserted',async t=>{
 const user='public-10a-owned-choice-deposit-frozen',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-owned-deposit')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,
  {writeDepositExplanationView:true,writeOwnedChoiceClarification:true}));
 t.after(()=>server.close());
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab');
 const cases=parseAcceptanceFixture(raw.toString()).scenarios.filter(x=>x.id.startsWith('deposit-explain-immutable-'));
 assert.equal(cases.length,4);let checks=0;
 const model=[legacyCalls,mockCalls],financial=await financeHash(user);
 for(const scenario of cases){
  const [opening,...explanations]=scenario.turns;
  const question=await request(server,opening!.text,cookie,seed.generation),a=await route(server,question,cookie);
  assert.equal(a.statusCode,200,a.body);assert.equal(a.json().answer.mode,'clarification');assert.equal(a.json().result.planDigest,null);
  // New synthetic user intent, not an edit to the archive and not original
  // dialogue acceptance. Before it there is no executable fixed frequency.
  const selected=nextTurn(question,'Ежемесячно.'),calculated=await route(server,selected,cookie);
  assert.equal(calculated.statusCode,200,calculated.body);
  const immutable=calculated.json();assert.equal(immutable.result.status,'ok');assert.equal(immutable.result.understandingCalls,0);
  assert.deepEqual(evaluateChecks(immutable,opening!.checks),[]);checks+=opening!.checks.length;
  let previous=selected;
  for(const denial of explanations){
   const follow=nextTurn(previous,denial.text),result=await route(server,follow,cookie);
   assert.equal(result.statusCode,200,result.body);const value=result.json();
   assert.equal(value.result.planDigest,null);assert.equal(value.result.understandingCalls,0);
   assert.deepEqual(value.answer.calculation,immutable.answer.calculation);
   assert.deepEqual(evaluateChecks(value,denial.checks),[]);checks+=denial.checks.length;
   assert.equal(await reservations(follow.id),0);previous=follow;
  }
 }
 assert.equal(checks,84);assert.deepEqual([legacyCalls,mockCalls],model);assert.equal(await financeHash(user),financial);
});

test('A09-10 original opening turns execute one scoped native savings schedule with immutable replay',async t=>{
  const {user,cookie,privateConfig,reader,issue,send,head}=await isolatedSavingsHorizonActor('native-schedule-source');
  t.after(()=>reader.close());
  const fixture=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url));
  assert.equal(createHash('sha256').update(fixture).digest('hex'),
    'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1');
  const scenarios=parseAcceptanceFixture(fixture.toString('utf8')).scenarios.filter(row=>row.id.startsWith('goal-price-change-'));
  assert.equal(scenarios.length,4);
  const sends=[legacyCalls,mockCalls],financial=await financeHash(user),rev=(await within(user,db=>financeView(db,user))).revision;
  const receipt=async(id:string)=>(await pg.owner.query(
    'SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  await assert.rejects(createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,undefined,
    {allowFreshCalculatorTopic:true,savingsScheduleFixtureRequestId:randomUUID()})),
    /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
  let checks=0;
  for(const [index,scenario] of scenarios.entries()){
    const first=scenario.turns[0]!,body=await issue(reader,first.text);
    assert.equal(first.route,'server');
    let publications=0;
    const writer=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,async()=>{publications++;},
      rememberStages,{savingsScheduleFixtureRequestId:body.id}));
    let answer: NextRecognitionPublicationReply;
    try{
      if(index===0){
        const off=await issue(reader,first.text);
        const denied=await call(writer,'/finance/analyzer-task',off,cookie,{'x-recognition-mode':'savings_schedule'});
        assert.equal(denied.statusCode,200,denied.body);
        assert.equal(denied.json().result.planDigest,null,'neither an arbitrary id nor a header can opt in');
        assert.equal(denied.json().answer.calculation,undefined);
        assert.equal(await reservations(off.id),0);
        const unauthorized=await send(writer,body,foreignCookie);
        assert.equal(unauthorized.statusCode,403,unauthorized.body);
        assert.equal(unauthorized.json().answer,undefined);
        assert.equal(await messages(body.id),0);
        publications=0;
      }
      const response=await send(writer,body);
      assert.equal(response.statusCode,200,response.body);
      answer=response.json();
      assert.equal(publications,1);
      assert.equal(answer.result.status,'ok');assert.equal(answer.result.replayed,false);
      assert.equal(answer.result.understandingCalls,0);assert.equal(answer.answer.mode,'deterministic');
      assert.deepEqual(evaluateChecks(answer,first.checks),[],scenario.id);checks+=first.checks.length;
      for(const field of ['query','analysis','result','report','proposal','actionId','widget','notice','sources'])
        assert.equal(Object.hasOwn(answer.answer,field),false,field);
    }finally{await writer.close();}
    const stages=observedStages.get(body.id), compiled=stages?.find(row=>row.stage==='compiled_plan');
    assert.equal(stages?.some(r=>r.stage==='verified_local_semantic'&&r.mode==='hypothetical_savings_schedule'),true);
    assert.deepEqual(compiled?.plan.outputs,[{ref:'calculator',output:recognitionResultKey}]);
    assert.deepEqual(compiled?.visibleRoots,['calculator']);assert.deepEqual(compiled?.bindings,[]);
    assert.equal(compiled?.nodes.length,1);assert.equal(compiled?.nodes[0]?.operation,'savings_schedule');
    assert.equal(compiled?.sourceDigest,recognitionDigest(first.text));
    const journal=await receipt(body.id), checkpoint=await head(body.chatId);
    assert.equal(checkpoint.head,body.id);
    assert.equal(journal.conversation.publication.mac,checkpoint.mac);
    assert.deepEqual(journal.calls,[]);
    const staged=journal.result.staged;
    assert.deepEqual(staged.execution.metrics,{invocations:1,materializations:0});
    assert.equal(staged.execution.outputs.length,1);
    const outputs=staged.execution.outputs[0].outputs;
    assert.equal(outputs.length,1);assert.equal(outputs[0].key,recognitionResultKey);
    const fact=outputs[0].fact;
    assert.equal(fact.quality,'exact');assert.equal(fact.type,'display_result');assert.equal(fact.referenceEligible,false);
    assert.equal(fact.provenance.variant,'registered');
    assert.deepEqual(fact.provenance.sourceReceipts,[]);assert.deepEqual(fact.value,answer.answer.calculation);
    const replay=await send(reader,body);
    assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.equal(replay.json().result.planDigest,answer.result.planDigest);
    assert.deepEqual(replay.json().answer,answer.answer);assert.equal(stageDeliveries.get(body.id),1);
    const different=await send(reader,{...body,text:scenario.turns[1]!.text});
    assert.equal(different.statusCode,409,different.body);assert.equal(different.json().answer,undefined);
    assert.deepEqual(await receipt(body.id),journal);assert.deepEqual(await head(body.chatId),checkpoint);
    assert.equal(await messages(body.id),1);assert.equal(await reservations(body.id),0);
    for(const table of ['analyzer_dependency','analyzer_statement_dependency','analyzer_obligation_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,body.id]),0);
  }
  assert.equal(checks,92,'four unchanged opening turns, not the full A09-10 dialogues');
  for(const [priorText,pending] of [[shareQuestion,false],['Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации',true]] as const){
    const first=await issue(reader,priorText),initial=await send(reader,first);
    assert.equal(initial.statusCode,200,initial.body);
    assert.equal(initial.json().answer.mode,pending?'clarification':'deterministic');
    const before=await head(first.chatId),saved=await receipt(first.id);
    assert.equal(before.head,first.id);
    if(pending)assert.equal(initial.json().answer.notice?.code,'ANALYZER_DEPOSIT_RATE_REQUIRED');
    const rejected=nextTurn(first,scenarios[0]!.turns[0]!.text);
    const openingOnly=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
      {savingsScheduleFixtureRequestId:rejected.id}));
    try{
      const answer=await send(openingOnly,rejected);
      assert.equal(answer.statusCode,409,answer.body);
      assert.equal(answer.json().answer,undefined);
      assert.equal(await messages(rejected.id),0);assert.equal(await reservations(rejected.id),0);
      assert.equal(stageDeliveries.get(rejected.id),undefined);assert.deepEqual(await head(first.chatId),before);
      assert.deepEqual(await receipt(first.id),saved);
    }finally{await openingOnly.close();}
  }
  const bad=await issue(reader,scenarios[0]!.turns[0]!.text.replace('цель 50000 рублей','цель примерно 50000 рублей'));
  const strict=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
    {savingsScheduleFixtureRequestId:bad.id}));
  try{
    const reply=await send(strict,bad);
    assert.equal(reply.statusCode,200,reply.body);
    assert.equal(reply.json().result.planDigest,null);
    assert.equal(reply.json().answer.calculation,undefined);assert.equal(await reservations(bad.id),0);
  }finally{await strict.close();}
  assert.deepEqual([legacyCalls,mockCalls],sends);
  assert.equal(await financeHash(user),financial);
  assert.equal((await within(user,db=>financeView(db,user))).revision,rev);
});

test('authenticated finite RUB amounts use one exact scale for indexed savings, signed edit and replay',async t=>{
  const {user,cookie,privateConfig,reader,issue,send}=await isolatedSavingsHorizonActor('r22-savings-synth');
  t.after(()=>reader.close());
  const schedule='График накоплений: начальная сумма 2,35 тыс. рублей; срок 3 месяца; ставка 0%; '+
    'цель 0,005001 млн ₽; пополнения в конце месяца 1: 0,00001 тыс. ₽ / 2: два с половиной тыс. руб.';
  const configFor=(id:string,edit=false)=>createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
    edit?{savingsTargetEditFixtureRequestId:id}:{savingsScheduleFixtureRequestId:id}));
  const calls=[legacyCalls,mockCalls],financial=await financeHash(user);
  const input=await issue(reader,schedule),writer=await configFor(input.id);t.after(()=>writer.close());
  const response=await send(writer,input);assert.equal(response.statusCode,200,response.body);
  const initial=response.json();const calculation=initial.answer.calculation;
  assert.equal(initial.result.status,'ok');assert.equal(initial.result.understandingCalls,0);
  assert.equal(calculation.kind,'savings_schedule');assert.equal(calculation.input.initialRubles,'2350');
  assert.equal(calculation.input.targetRubles,'5001');assert.equal(calculation.rows.at(-1).closingMinor,'485001');
  assert.deepEqual(calculation.input.additions,[{month:1,amountRubles:'0.01'},{month:2,amountRubles:'2500'}]);
  const replay=await send(reader,input);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,initial.answer);
  const child=nextTurn(input,'Теперь цель 6,00051 тыс. руб.'),edit=await configFor(child.id,true);t.after(()=>edit.close());
  const foreign=await send(edit,child,foreignCookie);assert.equal(foreign.statusCode,403,foreign.body);assert.equal(await messages(child.id),0);
  const edited=await send(edit,child);assert.equal(edited.statusCode,200,edited.body);
  const result=edited.json();assert.equal(result.result.status,'ok',edited.body);assert.equal(result.result.understandingCalls,0);
  assert.deepEqual(result.answer.calculation.input,{...calculation.input,targetRubles:'6000.51'});
  assert.equal(result.answer.calculation.rows.at(-1).closingMinor,'485001');
  const childReplay=await send(reader,child);assert.equal(childReplay.statusCode,200,childReplay.body);
  assert.equal(childReplay.json().result.replayed,true);assert.deepEqual(childReplay.json().answer,result.answer);
  for(const text of [schedule.replace('2,35 тыс. рублей','2 тысячи тыс. рублей'),
    schedule.replace('0,00001 тыс. ₽','0,000001 тыс. ₽'),schedule.replace('0,005001 млн ₽','0,005001 млн долларов'),
    schedule.replace('0,00001 тыс. ₽','0,00001 тыс. ₽ в месяц')]){
   const wrong=await issue(reader,text),strict=await configFor(wrong.id);
   try{
    const rejected=await send(strict,wrong);assert.equal(rejected.statusCode,200,rejected.body);
    assert.equal(rejected.json().result.planDigest,null,text);assert.equal(rejected.json().answer.calculation,undefined);
    assert.equal(await reservations(wrong.id),0);
   }finally{await strict.close();}
  }
  assert.equal(await reservations(input.id),0);assert.equal(await reservations(child.id),0);
  assert.deepEqual([legacyCalls,mockCalls],calls);assert.equal(await financeHash(user),financial);
});

test('A09-10 authenticated target edit retains no copied amounts and reauthorizes exactly one live parent',async t=>{
  const {user,cookie,privateConfig,reader,issue,send,head}=await isolatedSavingsHorizonActor('native-schedule-edit');
  t.after(()=>reader.close());
  const {recognitionSavingsTargetEditVersion}=await import('../src/analyzer-recognition-read-contract.ts');
  const {savingsTargetEditPlaceholder}=await import('../src/analyzer-recognition-savings-target-edit-publication.ts');
  const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url));
  assert.equal(createHash('sha256').update(raw).digest('hex'),'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1');
  const scenarios=parseAcceptanceFixture(raw.toString('utf8')).scenarios.filter(row=>row.id.startsWith('goal-price-change-'));
  assert.equal(scenarios.length,4);
  const sends=[legacyCalls,mockCalls],financial=await financeHash(user),rev=(await within(user,db=>financeView(db,user))).revision;
  const journal=async(id:string)=>(await pg.owner.query(
    'SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  const own=async(id:string)=>(await pg.owner.query(
    'SELECT expected,reply,state FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,id])).rows[0];
  const message=async(id:string)=>(await pg.owner.query(
    'SELECT question,answer,context,action_id FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,id])).rows[0];
  async function shown(chatId:string,id:string){
    const res=await call(reader,'/finance/analyzer-state',{chatId},cookie);
    assert.equal(res.statusCode,200,res.body);
    const item=res.json().chats.find((c:{id:string})=>c.id===chatId)?.messages.find((m:{id:string})=>m.id===id);
    assert.ok(item,id);return item;
  }
  async function opening(text:string){
    const body=await issue(reader,text),server=await createServer(privateConfig,
     createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{savingsScheduleFixtureRequestId:body.id}));
    try{
      const answer=await send(server,body);assert.equal(answer.statusCode,200,answer.body);
      assert.equal(answer.json().answer.calculation?.kind,'savings_schedule');
      return body;
    }finally{await server.close();}
  }
  const editing=(id:string,beforePublication?:()=>Promise<void>)=>createServer(privateConfig,
   createRecognitionHttpTestRuntime(undefined,beforePublication,rememberStages,{savingsTargetEditFixtureRequestId:id}));
  await assert.rejects(createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,undefined,
   {savingsTargetEditFixtureRequestId:randomUUID(),savingsScheduleFixtureRequestId:randomUUID()})),
   /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
  // The text alone is never a marker: an unrelated Legacy receipt can
  // legitimately use precisely that caption and must remain visible.
  const legacy=await createServer(privateConfig);
  t.after(()=>legacy.close());
  const ordinary=await issue(reader,'Доходы за октябрь 2026 года');
  const ordinaryBody={id:ordinary.id,chatId:ordinary.chatId,text:ordinary.text};
  const old=await call(legacy,'/finance/analyzer-query',ordinaryBody,cookie);assert.equal(old.statusCode,200,old.body);
  const caption={...old.json().answer,text:savingsTargetEditPlaceholder};
  await within(user,db=>db.query('UPDATE finance.analyzer_message SET answer=$3 WHERE (user_id,id)=($1,$2)',[user,ordinary.id,caption]));
  assert.deepEqual((await call(legacy,'/finance/analyzer-query',ordinaryBody,cookie)).json().answer,caption);
  const visibleOrdinary=await shown(ordinary.chatId,ordinary.id);
  assert.equal(visibleOrdinary.recognitionDisplay,undefined);assert.deepEqual(visibleOrdinary.answer,caption);
  let checks=0;
  for(const [index,scenario] of scenarios.entries()){
    const ask=await opening(scenario.turns[0]!.text),first=await journal(ask.id),originalHead=await head(ask.chatId);
    const follow=scenario.turns[1]!,child=nextTurn(ask,follow.text),writer=await editing(child.id);
    let response:NextRecognitionPublicationReply;
    try{
      if(index===0){
        const foreign=await send(writer,child,foreignCookie);
        assert.equal(foreign.statusCode,403,foreign.body);assert.equal(await own(child.id),undefined);
      }
      const edited=await send(writer,child);assert.equal(edited.statusCode,200,edited.body);
      response=edited.json();
      assert.equal(response.result.status,'ok');assert.equal(response.result.replayed,false);
      assert.equal(response.result.understandingCalls,0);assert.equal(response.answer.mode,'deterministic');
      assert.deepEqual(evaluateChecks(response,follow.checks),[],scenario.id);checks+=follow.checks.length;
    }finally{await writer.close();}
    const stages=observedStages.get(child.id),plan=stages?.find(row=>row.stage==='compiled_plan');
    assert.equal(stages?.some(r=>r.stage==='verified_local_semantic'&&r.mode==='savings_target_edit'),true);
    assert.deepEqual(plan?.plan.outputs,[{ref:'calculator',output:recognitionResultKey}]);
    assert.deepEqual(plan?.bindings,[]);assert.equal(plan?.nodes.length,1);
    const copy=await journal(child.id),durable=await own(child.id),msg=await message(child.id),active=await head(ask.chatId);
    assert.equal(active.head,child.id);
    assert.equal(copy.conversation.publication.mac,active.mac);
    assert.deepEqual(copy.calls,[]);
    assert.deepEqual(copy.result.staged,{outcomes:[],execution:null,planDigest:null});
    assert.equal(copy.result.reply.result.status,'planless');assert.equal(copy.result.reply.result.planDigest,null);
    assert.equal(copy.result.savingsTargetEdit.nativePlanDigest,response.result.planDigest);
    assert.deepEqual(Object.keys(copy.result.savingsTargetEdit).sort(),['answerDigest','descriptor','nativePlanDigest']);
    assert.deepEqual(copy.result.savingsTargetEdit.descriptor.parent,originalHead);
    assert.equal(durable.expected.savingsTargetEdit,recognitionSavingsTargetEditVersion);
    assert.equal(msg.question,follow.text);assert.equal(msg.context,null);assert.equal(msg.action_id,null);
    assert.equal(durable.reply.answer.text,savingsTargetEditPlaceholder);
    assert.deepEqual(durable.reply,copy.result.reply);assert.deepEqual(msg.answer,durable.reply.answer);
    for(const entry of [durable.reply,copy.result,msg.answer]){
      assert.doesNotMatch(JSON.stringify(entry),/"calculation"|"rows"|"savings\.initialCapital"|"savings\.additions"/u);
    }
    const replay=await send(reader,child);
    assert.equal(replay.statusCode,200,replay.body);
    assert.deepEqual(replay.json(),{...response,result:{...response.result,status:'planless',planDigest:null,replayed:true}});
    assert.deepEqual((await shown(child.chatId,child.id)).answer,response.answer);
    assert.equal(stageDeliveries.get(child.id),1);assert.deepEqual(await journal(child.id),copy);
    assert.deepEqual(await journal(ask.id),first);
    assert.equal(await reservations(child.id),0);assert.equal(await messages(child.id),1);
    for(const table of ['analyzer_dependency','analyzer_statement_dependency','analyzer_obligation_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,child.id]),0);
    if(index===0){
      const rawFallback=await call(legacy,'/finance/analyzer-query',{id:child.id,chatId:child.chatId,text:child.text},cookie);
      assert.equal(rawFallback.statusCode,409,rawFallback.body);assert.equal(rawFallback.json().answer,undefined);
      const another=nextTurn(child,'Теперь цель 63000 рублей'),chain=await editing(another.id);
      try{
        const refused=await send(chain,another);assert.equal(refused.statusCode,409,refused.body);
        assert.equal(await own(another.id),undefined);
      }finally{await chain.close();}
      assert.equal((await send(reader,{...child,text:'Теперь цель 63000 рублей'})).statusCode,409);
      const oldMsg=await message(ask.id);
      await within(user,db=>db.query('UPDATE finance.analyzer_message SET question=$3 WHERE user_id=$1 AND id=$2',
       [user,ask.id,'Неподтверждённое исходное сообщение']));
      try{
        assert.equal((await send(reader,child)).statusCode,409,'same revision does not excuse a broken source');
        const hidden=await shown(child.chatId,child.id);
        assert.equal(hidden.recognitionDisplay.kind,'historical_unavailable');assert.equal(hidden.answer.calculation,undefined);
      }finally{await within(user,db=>db.query('UPDATE finance.analyzer_message SET question=$3 WHERE user_id=$1 AND id=$2',
        [user,ask.id,oldMsg.question]));}
      const gone=await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,ask.id]);
      assert.equal(gone.rowCount,1);
      const refused=await send(reader,child);assert.equal(refused.statusCode,409,refused.body);
      assert.equal(refused.json().answer,undefined);
      const hidden=await shown(child.chatId,child.id);
      assert.equal(hidden.recognitionDisplay.kind,'historical_unavailable');
      assert.equal(hidden.answer.calculation,undefined);assert.notEqual(hidden.answer.text,savingsTargetEditPlaceholder);
      assert.deepEqual(await journal(child.id),copy,'only the amount-free child descriptor can remain');
    }
  }
  assert.equal(checks,92,'four unchanged second turns');
  const first=scenarios[0]!,beforeLoss=await opening(first.turns[0]!.text),doomed=nextTurn(beforeLoss,first.turns[1]!.text);
  const oldHead=await head(beforeLoss.chatId);
  let removed=0;
  const losing=await editing(doomed.id,async()=>{
    removed=(await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,beforeLoss.id])).rowCount??0;
  });
  try{
    const lost=await send(losing,doomed);assert.equal(lost.statusCode,409,lost.body);
    assert.equal(removed,1);assert.equal(await messages(doomed.id),0);
    assert.equal((await journal(doomed.id))?.result,undefined);assert.deepEqual(await head(beforeLoss.chatId),oldHead);
    assert.equal(await reservations(doomed.id),0);
  }finally{await losing.close();}
  const partial=await issue(reader,'Посчитай 12% от 100 рублей; отдельно: Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых');
  const parts=await send(reader,partial);assert.equal(parts.statusCode,200,parts.body);assert.equal(parts.json().result.status,'partial');
  const rejected=nextTurn(partial,first.turns[1]!.text),wrong=await editing(rejected.id);
  try{
    const denied=await send(wrong,rejected);assert.equal(denied.statusCode,409,denied.body);
    assert.equal(await own(rejected.id),undefined);assert.equal(await reservations(rejected.id),0);
  }finally{await wrong.close();}
  const superseded=await opening(first.turns[0]!.text),replacement=nextTurn(superseded,shareQuestion);
  assert.equal((await send(reader,replacement)).statusCode,200);
  const stale=nextTurn(superseded,first.turns[1]!.text),notActive=await editing(stale.id);
  try{
    const denied=await send(notActive,stale);assert.equal(denied.statusCode,409,denied.body);
    assert.equal(await own(stale.id),undefined);assert.equal(await reservations(stale.id),0);
    assert.equal((await head(stale.chatId)).head,replacement.id);
  }finally{await notActive.close();}
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),financial);
  assert.equal((await within(user,db=>financeView(db,user))).revision,rev);
});

test('expired A09 target edit retires only stale clean work while its exact writer stays on',async t=>{
  const {user,generation,cookie,privateConfig,reader,issue,send,head}=await isolatedSavingsHorizonActor('native-schedule-edit-pending');
  t.after(()=>reader.close());
  const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json',import.meta.url));
  const baseline=parseAcceptanceFixture(raw.toString('utf8')).scenarios.find(item=>item.id==='goal-price-change-baseline')!;
  const certain=[legacyCalls,mockCalls],wealth=await financeHash(user);
  let globalRevision=0;
  async function opening(){
    const body={...await issue(reader,baseline.turns[0]!.text),globalRevision};
    const initial=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
      {savingsScheduleFixtureRequestId:body.id}));
    try{
      const answer=await send(initial,body);assert.equal(answer.statusCode,200,answer.body);
      assert.equal(answer.json().answer.calculation?.kind,'savings_schedule');
    }finally{await initial.close();}
    return body;
  }
  const editing=(id:string,beforePublication:()=>Promise<void>)=>createServer(privateConfig,
   createRecognitionHttpTestRuntime(undefined,beforePublication,rememberStages,{savingsTargetEditFixtureRequestId:id}));
  const state=async(id:string)=>(await pg.owner.query(
   'SELECT state,execution_token,execution_until,reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,id])).rows[0];
  const journal=async(id:string)=>(await pg.owner.query(
   'SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  async function cancelled(id:string){
    assert.deepEqual(await state(id),{state:'cancelled',execution_token:null,execution_until:null,reply:null});
    assert.equal(await messages(id),0);assert.equal(await reservations(id),0);
    assert.deepEqual(Object.keys(await journal(id)).sort(),['calls','fingerprint']);
    assert.deepEqual((await journal(id)).calls,[]);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_cancel WHERE user_id=$1 AND request_id=$2',[user,id]),1);
  }
  const once=(action:()=>Promise<void>)=>{let first=true;return async()=>{if(first){first=false;await action();}};};
  {
    const ask=await opening(),edit=nextTurn(ask,baseline.turns[1]!.text),headBefore=await head(ask.chatId);
    const gate=()=>{let resolve!:()=>void; const promise=new Promise<void>(yes=>{resolve=yes;}); return {promise,resolve};};
    const entered=gate(),release=gate();
    const writer=await editing(edit.id,once(async()=>{entered.resolve();await release.promise;throw Error('interrupted clean target edit');}));
    const attempt=send(writer,edit);
    try{
      await Promise.race([entered.promise,attempt.then(r=>{throw Error('A09 edit did not reach C10: '+r.body);})]);
      const other=nextTurn(ask,shareQuestion),live=await send(writer,other);
      assert.equal(live.statusCode,409,live.body);assert.match(live.body,/AI_REQUEST_IN_PROGRESS/u);
      assert.ok((await state(edit.id)).execution_token,'no cleanup while the original still owns the lease');
      release.resolve();
      const incomplete=await attempt;assert.equal(incomplete.statusCode,409,incomplete.body);
      assert.equal((await state(edit.id)).execution_token,null);
      const competing=await send(writer,other);
      assert.equal(competing.statusCode,409,competing.body);assert.match(competing.body,/AI_REQUEST_IN_PROGRESS/u);
      assert.equal((await state(edit.id)).state,'pending');assert.deepEqual(await head(ask.chatId),headBefore);
      const resumed=await send(writer,edit);assert.equal(resumed.statusCode,200,resumed.body);
      assert.equal(resumed.json().answer.calculation?.kind,'savings_schedule');assert.equal((await state(edit.id)).state,'completed');
    }finally{release.resolve();await attempt.catch(()=>undefined);await writer.close();}
  }
  {
    const ask=await opening(),edit=nextTurn(ask,baseline.turns[1]!.text),headBefore=await head(ask.chatId);
    const writer=await editing(edit.id,once(async()=>{
      const changed=await call(reader,'/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:globalRevision,
        filter:{},touched:['period']}},cookie);
      assert.equal(changed.statusCode,200,changed.body);assert.equal(changed.json().revision,++globalRevision);
    }));
    try{
      const blocked=await send(writer,edit);assert.equal(blocked.statusCode,409,blocked.body);
      assert.equal((await state(edit.id)).state,'pending');assert.deepEqual(await head(ask.chatId),headBefore);
      const changed={...nextTurn(ask,shareQuestion),globalRevision};
      // Same server and same live writer opt-in, but the stale pending
      // request cannot resume at the new scope stamp. Separate local work can.
      const good=await send(writer,changed);assert.equal(good.statusCode,200,good.body);
      assert.equal(good.json().answer.calculation?.kind,'percentage');
      await cancelled(edit.id);
      assert.equal((await head(ask.chatId)).head,changed.id);
      assert.match((await send(writer,edit)).body,/AI_REQUEST_CANCELLED/u);
    }finally{await writer.close();}
  }
  for(const firstRetryIsSameId of [true,false]){
    const ask=await opening(),edit=nextTurn(ask,baseline.turns[1]!.text),headBefore=await head(ask.chatId);
    const writer=await editing(edit.id,once(async()=>{
      assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,ask.id])).rowCount,1);
    }));
    try{
      const blocked=await send(writer,edit);assert.equal(blocked.statusCode,409,blocked.body);
      assert.equal((await state(edit.id)).state,'pending');
      const retry=firstRetryIsSameId?edit:nextTurn(ask,shareQuestion),denied=await send(writer,retry);
      assert.equal(denied.statusCode,409,denied.body);assert.equal(denied.json().answer,undefined);
      assert.match(denied.body,firstRetryIsSameId?/AI_REQUEST_CANCELLED/u:/AI_CHAT_PROTOCOL_CHANGED/u);
      await cancelled(edit.id);assert.deepEqual(await head(ask.chatId),headBefore);
      if(!firstRetryIsSameId)assert.equal(await state(retry.id),undefined);
      const healthy={...await issue(reader,shareQuestion),globalRevision},safe=await send(writer,healthy);
      assert.equal(safe.statusCode,200,safe.body);assert.equal(safe.json().answer.calculation?.kind,'percentage');
    }finally{await writer.close();}
  }
  {
    const ask=await opening(),edit=nextTurn(ask,baseline.turns[1]!.text);
    const writer=await editing(edit.id,async()=>{throw Error('intentionally disable the clean writer');});
    try{
      const blocked=await send(writer,edit);assert.equal(blocked.statusCode,409,blocked.body);
      assert.equal((await state(edit.id)).state,'pending');
    }finally{await writer.close();}
    const safe=await send(reader,nextTurn(ask,shareQuestion));assert.equal(safe.statusCode,200,safe.body);
    assert.equal(safe.json().answer.calculation?.kind,'percentage');await cancelled(edit.id);
  }
  assert.deepEqual([legacyCalls,mockCalls],certain);assert.equal(await financeHash(user),wealth);
});

test('planned-obligation synthetic writer cannot claim, borrow another lane or expose a placeholder while reader is closed',async t=>{
  const actor=await isolatedSavingsHorizonActor('planned-writer-disabled');
  const {privateConfig,reader:local,issue,send,head}=actor;
  t.after(()=>local.close());
  const ask={...await issue(local,'Покажи сохранённые обязательства'),globalRevision:0};
  let published=0;
  const writer=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,async()=>{published++;},
   rememberStages,{plannedObligationFixtureRequestId:ask.id}));
  try{
    const before=[legacyCalls,mockCalls],denied=await send(writer,ask);
    assert.equal(denied.statusCode,409,denied.body);assert.match(denied.body,/ANALYZER_PLANNED_OBLIGATION_READER_UNAVAILABLE/u);
    assert.equal(denied.json().answer,undefined);assert.equal(published,0);assert.equal(await head(ask.chatId),undefined);
    assert.equal(await messages(ask.id),0);assert.equal(await reservations(ask.id),0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE id=$1',[ask.id]),0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.assistant_run WHERE request_id=$1',[ask.id]),0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_obligation_dependency WHERE message_id=$1',[ask.id]),0);
    assert.deepEqual([legacyCalls,mockCalls],before);
  }finally{await writer.close();}
});

test('planned-obligation placeholder requires trusted Recognition metadata and cannot redact an exact-text legacy answer',async t=>{
  const {user,generation,cookie,privateConfig,reader:local,issue,send}=await isolatedSavingsHorizonActor('planned-marker-collision');
  const legacy=await createServer(privateConfig);
  t.after(()=>Promise.all([local.close(),legacy.close()]).then(()=>undefined));
  const {recognitionPlannedObligationPlaceholder:text}=await import('../src/analyzer-recognition-obligation-list-receipt.ts');
  const {readOwnedLegacyAnalyzerMessage}=await import('../src/analyzer-message-protocol.ts');
  const normal=await issue(local,'Доходы за октябрь 2026 года');
  const legacyBody={id:normal.id,chatId:normal.chatId,text:normal.text};
  const first=await call(legacy,'/finance/analyzer-query',legacyBody,cookie);
  assert.equal(first.statusCode,200,first.body);
  const oldAnswer={...first.json().answer,text};
  await within(user,db=>db.query('UPDATE finance.analyzer_message SET answer=$3 WHERE (user_id,id)=($1,$2)',[user,normal.id,oldAnswer]));
  const fromLegacy=await call(legacy,'/finance/analyzer-query',legacyBody,cookie);
  assert.equal(fromLegacy.statusCode,200,fromLegacy.body);assert.deepEqual(fromLegacy.json().answer,oldAnswer);
  async function shown(chatId:string,id:string){
    const res=await call(local,'/finance/analyzer-state',{chatId},cookie);
    assert.equal(res.statusCode,200,res.body);
    const item=res.json().chats.find((c:{id:string})=>c.id===chatId)?.messages.find((m:{id:string})=>m.id===id);
    assert.ok(item);return item;
  }
  const ordinary=await shown(normal.chatId,normal.id);
  assert.equal(ordinary.recognitionDisplay,undefined);assert.deepEqual(ordinary.answer,oldAnswer);
  const protectedBody={...await issue(local,shareQuestion),globalRevision:0};
  const legitimate=await send(local,protectedBody);assert.equal(legitimate.statusCode,200,legitimate.body);
  // Caption/shape tampering is not a trusted planned receipt: protect it only
  // because this row has the genuine persisted Recognition publication type.
  const altered={...legitimate.json().answer,text};
  await within(user,db=>db.query('UPDATE finance.analyzer_message SET answer=$3 WHERE (user_id,id)=($1,$2)',[user,protectedBody.id,altered]));
  const denied=await send(local,protectedBody);
  assert.equal(denied.statusCode,409,denied.body);assert.equal(denied.json().answer,undefined);
  assert.deepEqual(await within(user,db=>readOwnedLegacyAnalyzerMessage(db,user,protectedBody.id)),{kind:'recognition'});
  assert.equal(await within(user,db=>readOwnedLegacyAnalyzerMessage(db,user,protectedBody.id,normal.chatId)),null);
  for(const now of [generation,randomUUID()]){
    if(now!==generation)await within(user,db=>db.query('UPDATE finance.workspace SET generation=$2,revision=revision+1 WHERE user_id=$1',[user,now]));
    const row=await shown(protectedBody.chatId,protectedBody.id);
    assert.equal(row.recognitionDisplay.kind,'historical_unavailable');
    assert.equal(row.recognitionDisplay.generation,now);
    assert.equal(row.answer.mode,'unavailable');
    assert.notEqual(row.answer.text,text);
    assert.equal(row.answer.calculation,undefined);
  }
  assert.deepEqual((await shown(normal.chatId,normal.id)).answer,oldAnswer);
});

test('explicit new-topic singleton uses only current source and a native publication after an unrelated report', async t=>{
  // Scoped synthetic HTTP/PG bracket around the frozen public CAN-O/D07 /4 wording, not its entire original dialog.
  const text='Теперь новый вопрос: 10% от 9000 ₽.';
  const user='recognition-fresh-calculator-topic',{generation}=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const {financialMetric}=await import('../../../packages/analyzer/src/financial-metrics.ts');
  const mode={allowFreshCalculatorTopic:true,writeLoanRateCadenceClarification:true} as const;
  const control=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const enabled=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,mode));
  t.after(()=>Promise.all([control.close(),enabled.close()]).then(()=>undefined));
  const issue=(server:typeof control,question:string)=>request(server,question,cookie,generation);
  const send=(server:typeof control,body:Awaited<ReturnType<typeof issue>>)=>route(server,body,cookie);
  const message=async(id:string)=>(await pg.owner.query(
    'SELECT question,answer,context,request FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,id])).rows[0];
  const global=async()=>(await pg.owner.query(
    'SELECT revision,snapshot,invalidated FROM finance.analyzer_globals WHERE user_id=$1',[user])).rows[0];
  const blank=await issue(control,text);
  const disabled=await send(control,blank);
  assert.equal(disabled.statusCode,200,disabled.body);
  assert.equal(disabled.json().result.planDigest,null,'additional grammar remains disabled by default');
  const old=await issue(control,localQuestion),oldReply=await send(control,old);
  assert.equal(oldReply.statusCode,200,oldReply.body);
  assert.equal(oldReply.json().result.status,'partial');
  assert.match(oldReply.json().answer.text,/45\s300,00 ₽/u);
  const oldMessage=await message(old.id),scope=await global(),money=await financeHash(user),calls=[legacyCalls,mockCalls];
  assert.ok(oldMessage&&scope);
  const fresh=nextTurn(old,text);
  assert.equal((await route(enabled,fresh,foreignCookie)).statusCode,403);
  const settle=await beginLocalRecognitionHttpObservation(pg.owner,user,fresh);
  const reply=await send(enabled,fresh);
  assert.equal(reply.statusCode,200,reply.body);
  const {answer,result}=reply.json();
  assert.equal(result.status,'ok');assert.equal(result.replayed,false);assert.equal(result.understandingCalls,0);
  assert.equal(answer.mode,'deterministic');assert.equal(answer.calculation.kind,'percentage');
  assert.equal(financialMetric(answer.calculation,'share','money'),'90000');
  for(const field of ['query','analysis','proposal','report'])assert.equal(answer[field],undefined,field);
  const {evidence}=await settle(reply,observedStages.get(fresh.id));
  const semantic=evidence.semantic,plan=evidence.plan,execution=evidence.execution;
  assert.ok(semantic&&plan&&execution);
  assert.equal(semantic.semantic.tasks.length,1);
  assert.deepEqual(semantic.semantic.tasks[0]!.parameters,{'scenario.base':'900000','scenario.percent':'10'});
  assert.equal(semantic.semantic.tasks[0]!.conditions,undefined);
  assert.equal(plan.nodes.length,1);assert.deepEqual(plan.bindings,[]);assert.equal(plan.plan.steps.length,1);
  assert.equal(execution.metrics.invocations,1);assert.equal(execution.metrics.materializations,0);
  assert.equal(evidence.stageJournal.localRouteTrace?.dispatches,0);
  const reset=semantic.sourceProofs[0]?.obligations.find(o=>o.atom.role==='explicit_new_task');
  assert.ok(reset);assert.equal(text.slice(reset.start,reset.end),'Теперь новый вопрос: ');
  const stored=await message(fresh.id);
  assert.equal(stored.question,text);assert.equal(stored.context,null);assert.deepEqual(stored.answer,answer);
  const receipt=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',
    [user,fresh.id])).rows[0]?.receipt;
  assert.ok(receipt);assert.deepEqual(receipt.calls,[]);assert.equal(receipt.result.staged.planDigest,result.planDigest);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
    assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,fresh.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',[user,fresh.id]),0);
  assert.equal(await reservations(fresh.id),0);assert.equal(await messages(fresh.id),1);
  const replay=await send(control,fresh);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer);
  const changed=await send(enabled,{...fresh,text:text.replace('9000','18000')});
  assert.equal(changed.statusCode,409,changed.body);assert.equal(changed.json().code,'AI_REQUEST_CHANGED');
  assert.equal(stageDeliveries.get(fresh.id),1);
  assert.deepEqual(await message(old.id),oldMessage);assert.deepEqual(await global(),scope);
  const vague=nextTurn(fresh,'Теперь новый вопрос: 10% от предыдущей суммы.');
  const unresolved=await send(enabled,vague);
  assert.equal(unresolved.statusCode,200,unresolved.body);assert.equal(unresolved.json().answer.mode,'unavailable');
  assert.equal(unresolved.json().result.planDigest,null);assert.equal(unresolved.json().result.understandingCalls,0);
  const ordinary=nextTurn(vague,shareQuestion);
  assert.equal((await send(enabled,ordinary)).json().answer.calculation?.kind,'percentage','ordinary calculator is unchanged');
  const pending=await issue(enabled,'Кредит 12000 рублей под 20% на 1 год, аннуитетный платёж.');
  assert.equal((await send(enabled,pending)).json().answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
  const wrong=nextTurn(pending,text),denied=await send(enabled,wrong);
  assert.equal(denied.statusCode,409,denied.body);assert.equal(denied.json().code,'ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
  assert.equal(await messages(wrong.id),0);assert.equal(await reservations(wrong.id),0);
  const exact=nextTurn(pending,'Ставка кредита: 20% годовых');
  assert.equal((await send(enabled,exact)).json().answer.calculation?.kind,'loan','strict pending target was not replaced');
  let fence=0;
  const race=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,async()=>{
    fence++;
    const change=await call(control,'/finance/analyzer-context',{generation,change:{id:randomUUID(),
      revision:0,filter:{},touched:['period']}},cookie);
    assert.equal(change.statusCode,200,change.body);assert.equal(change.json().revision,1);
  },rememberStages,mode));
  try{
    const stale=nextTurn(ordinary,text),rejected=await send(race,stale);
    assert.equal(rejected.statusCode,409,rejected.body);assert.equal(fence,1);
    assert.equal(await messages(stale.id),0);assert.equal(observedStages.has(stale.id),false);
    assert.equal(await reservations(stale.id),0);
  }finally{await race.close();}
  assert.deepEqual([legacyCalls,mockCalls],calls);assert.equal(await financeHash(user),money);
});

test('durable C06 loan-rate cadence is signed, local-only, restartable and spent exactly once',async t=>{
  const actor=await isolatedSavingsHorizonActor('loan-cadence');
  const {user,privateConfig,reader:local,issue,send,head}=actor;
  t.after(()=>local.close());
  const counts={mock:mockCalls,legacy:legacyCalls};const before=await financeHash(user);
  const original='Кредит 12000 рублей под 20% на 1 год, аннуитетный платёж.';
  const disabled={...await issue(local,original),globalRevision:0};
  assert.equal((await send(local,disabled)).json().answer.mode,'unavailable','writer is isolated and off by default');
  const writer=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeLoanRateCadenceClarification:true}));
  const ask={...await issue(writer,original),globalRevision:0};
  try{
    const response=await send(writer,ask);assert.equal(response.statusCode,200,response.body);
    assert.deepEqual(response.json().answer.notice,{kind:'clarification',code:'ANALYZER_LOAN_RATE_CADENCE_REQUIRED'});
    assert.match(response.json().answer.text,/20% — за год или за месяц/u);
    assert.equal(response.json().result.planDigest,null);assert.equal(response.json().result.understandingCalls,0);
    assert.equal(response.json().answer.calculation,undefined);
  }finally{await writer.close();}
  const questionHead=await head(ask.chatId);assert.equal(questionHead.head,ask.id);
  const receipt=async(id:string)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  const signed=await receipt(ask.id),gap=signed.result.staged.outcomes[0]?.pendingClarification;
  assert.equal(gap.version,'cashneuro-recognition-scalar-cadence-gap/1');assert.equal(gap.rate.value,'20');
  assert.equal(gap.rate.unit,'percent');assert.equal(gap.rate.cadence,'unknown');assert.deepEqual(signed.calls,[]);
  assert.equal(gap.draft.parameters['loan.annualRate'],undefined);
  for(const text of ['20% годовых','Покажи график платежей и процентов','Ставка кредита: 20% в месяц','Ставка кредита: 21% годовых']){
    const wrong=nextTurn(ask,text),reply=await send(local,wrong);
    assert.equal(reply.statusCode,409,reply.body);assert.match(reply.body,/ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE/u);
    assert.deepEqual(await head(ask.chatId),questionHead);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE id=$1',[wrong.id]),0);
    assert.equal(await messages(wrong.id),0);assert.equal(await reservations(wrong.id),0);
  }
  const exact=nextTurn(ask,'Ставка кредита: 20,00% годовых');
  const interrupted=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,async()=>{
    throw Error('interrupted synthetic C06 loan cadence before publication');
  },rememberStages));
  try{
    const first=await send(interrupted,exact);assert.equal(first.statusCode,409,first.body);
    assert.equal(await messages(exact.id),0);assert.deepEqual(await head(ask.chatId),questionHead);
  }finally{await interrupted.close();}
  const yes=await send(local,exact);assert.equal(yes.statusCode,200,yes.body);
  const answer=yes.json().answer;assert.equal(answer.mode,'deterministic');assert.equal(answer.calculation?.kind,'loan');
  assert.equal(answer.calculation?.input.annualRatePercent,'20');assert.equal(answer.calculation?.rows.length,12);
  assert.equal(answer.calculation?.rows[0]?.interestMinor,'20000');assert.equal(answer.proposal,undefined);
  assert.equal(yes.json().result.understandingCalls,0);assert.equal(yes.json().result.replayed,false);
  const saved=await receipt(exact.id);assert.deepEqual(saved.calls,[]);
  assert.deepEqual(saved.result.staged.execution.metrics,{invocations:1,materializations:0});
  assert.equal(saved.result.staged.execution.outputs[0].outputs[0].fact.referenceEligible,false);
  assert.deepEqual(await receipt(ask.id),signed);assert.equal((await head(ask.chatId)).head,exact.id);
  const replay=await send(local,exact);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer);
  assert.equal((await send(local,ask)).json().result.replayed,true,'reading old receipt does not reactivate it');
  assert.equal((await send(local,nextTurn(ask,exact.text))).json().result.planDigest,null);
  assert.equal(await messages(exact.id),1);assert.equal(await reservations(exact.id),0);
  assert.deepEqual({mock:mockCalls,legacy:legacyCalls},counts);assert.equal(await financeHash(user),before);
});

// This diagnostic inserts explicitly confirmed annual cadence between the
// two frozen source utterances. Check original numeric oracles independently,
// but do not grant the untouched two-turn corpus or generic acceptance.
test('four frozen graph openings ask for cadence before signed completed loan and same native chart',async t=>{
  const {user,privateConfig,reader,issue,send}=await isolatedSavingsHorizonActor('named-loan-charts');
  t.after(()=>reader.close());
  const writer=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,
    {writeLoanRateCadenceClarification:true,writeLoanScheduleView:true}));
  t.after(()=>writer.close());
  const fixture=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
  assert.equal(createHash('sha256').update(fixture).digest('hex'),
    '716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
  const scenarios=parseAcceptanceFixture(fixture.toString('utf8')).scenarios.filter(x=>x.id.startsWith('loan-monthly-graph-'));
  const annualRates=['20','17','12','12'];
  assert.equal(scenarios.length,annualRates.length);
  const before=await financeHash(user),providers=[legacyCalls,mockCalls];
  const receipt=async(id:string)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  for(const [i,scenario] of scenarios.entries()){
    const [opening,view]=scenario.turns,rate=annualRates[i]!;
    assert.ok(opening&&view&&scenario.turns.length===2);
    const ask=await issue(writer,opening.text),question=await send(writer,ask);
    assert.equal(question.statusCode,200,question.body);
    const pending=question.json();
    assert.equal(pending.answer.mode,'clarification');assert.equal(pending.answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
    assert.equal(pending.answer.calculation,undefined);
    assert.deepEqual([pending.result.understandingCalls,pending.result.planDigest],[0,null]);
    const gap=await receipt(ask.id);
    assert.equal(gap.result.staged.execution,null);assert.deepEqual(gap.calls,[]);
    const required=gap.result.staged.outcomes[0]?.pendingClarification;
    assert.equal(required.rate.value,rate);assert.equal(required.rate.cadence,'unknown');
    assert.equal(Object.hasOwn(required.draft.parameters,'loan.annualRate'),false);
    const wrong=await send(reader,nextTurn(ask,'Ставка кредита: '+rate+'% в месяц'));
    assert.equal(wrong.statusCode,409,wrong.body);
    const explicit=nextTurn(ask,'Ставка кредита: '+rate+'% годовых'),confirmed=await send(reader,explicit);
    assert.equal(confirmed.statusCode,200,confirmed.body);
    const current=confirmed.json();
    assert.equal(current.answer.calculation?.input.annualRatePercent,rate);
    assert.deepEqual(evaluateChecks(current,opening.checks),[],scenario.id);
    const calculation=await receipt(explicit.id);
    assert.deepEqual(calculation.calls,[]);
    assert.deepEqual(calculation.result.staged.execution.metrics,{invocations:1,materializations:0});
    const chart=nextTurn(explicit,view.text),projected=await send(writer,chart);
    assert.equal(projected.statusCode,200,projected.body);
    const savedView=projected.json();
    assert.deepEqual([savedView.result.understandingCalls,savedView.result.planDigest,savedView.result.status],[0,null,'planless']);
    assert.deepEqual(evaluateChecks(savedView,view.checks),[],scenario.id);
    assert.deepEqual(savedView.answer.calculation,current.answer.calculation);
    const storedView=await receipt(chart.id);
    assert.deepEqual(storedView.calls,[]);assert.equal(storedView.result.staged.execution,null);
    assert.equal(Object.hasOwn(storedView.result.reply.answer,'calculation'),false);
    const reload=await send(reader,chart);assert.equal(reload.statusCode,200,reload.body);
    assert.deepEqual(reload.json().answer,savedView.answer);
  }
  assert.deepEqual([legacyCalls,mockCalls],providers);
  assert.equal(await financeHash(user),before);
});

test('durable savings C06 /2 reader remains enabled when the isolated writer is disabled',async t=>{
  const actor=await isolatedSavingsHorizonActor('reader');
  const {user,privateConfig,reader:local,issue,send,head:savedRecognitionHead}=actor;
  t.after(()=>local.close());
  const revision=0,before=await financeHash(user), sends=mockCalls,legacy=legacyCalls;
  const mock=await createServer(privateConfig,mockRuntime(certificate()));
  t.after(()=>mock.close());
  const disabled={...await issue(local,savingsHorizonQuestion),globalRevision:revision};
  const readerOnly=await send(local,disabled);
  assert.equal(readerOnly.statusCode,200,readerOnly.body);
  assert.equal(readerOnly.json().answer.mode,'unavailable','reader-only runtime does not write /2');
  const writer=await actor.writer();
  try{
    const ask={...await issue(writer,savingsHorizonQuestion),globalRevision:revision};
    const first=await send(writer,ask);
    assert.equal(first.statusCode,200,first.body);
    const pending=first.json();
    assert.equal(pending.answer.mode,'clarification');
    assert.equal(pending.answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
    assert.equal(pending.result.planDigest,null);
    assert.equal(pending.result.understandingCalls,0);
    assert.equal(pending.answer.calculation,undefined);
    const active=await savedRecognitionHead(ask.chatId);
    assert.equal(active.head,ask.id);
    const getReceipt=async(id:string)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
    const prior=await getReceipt(ask.id),draft=prior.result.staged.outcomes[0]?.pendingClarification;
    assert.equal(draft.version,'cashneuro-recognition-scalar-gap/2');
    assert.deepEqual(draft.path,['savings.months']);
    assert.equal(draft.draft.parameters['savings.months'],undefined);
    assert.deepEqual(prior.calls,[]);
    for(const text of ['12 месяцев','Да','Срок накопления: 1 год',
      'Срок накопления: 12 месяцев; цель накопления: 200000 рублей',
      'Рассчитай срок достижения цели: 120000 рублей',
      'Рассчитай вклад 10000 ₽ под 9% годовых без капитализации на 12 месяцев',
      'Доходы за октябрь 2026 года; стиль ответа: «кратко»']){
      const incompatible=nextTurn(ask,text),reply=await send(mock,incompatible);
      assert.equal(reply.statusCode,409,reply.body);
      assert.match(reply.body,/ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE/u);
      assert.deepEqual(await savedRecognitionHead(ask.chatId),active,text);
      assert.equal(await messages(incompatible.id),0,'never consumes a transcript slot');
      assert.equal(await reservations(incompatible.id),0);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE id=$1',[incompatible.id]),0,'invalid /2 never reserves a turn');
    }
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2',[user,ask.chatId]),1);
    const reply=nextTurn(ask,'Горизонт накопления: двенадцать месяцев');
    assert.equal((await send(local,reply,foreignCookie)).statusCode,403);
    const other={...await issue(local,reply.text),globalRevision:revision};
    assert.equal((await send(local,other)).json().result.planDigest,null,'different chat has no source draft');
    const watch=await beginLocalRecognitionHttpObservation(pg.owner,user,reply);
    const yes=await send(local,reply);
    assert.equal(yes.statusCode,200,yes.body);
    const {answer,result}=yes.json();
    assert.equal(answer.mode,'deterministic');
    assert.equal(answer.calculation?.kind,'savings_goal');
    assert.equal(answer.calculation?.input.months,12);
    assert.equal(answer.calculation?.metrics.find((m:{metricId:string})=>m.metricId==='monthly_addition')?.value,'1000000');
    assert.equal(answer.calculation?.rows.length,12);
    assert.deepEqual(answer.calculation?.rows.at(-1),{month:12,amountMinor:'1000000',closingMinor:'12000000'});
    const {evidence}=await watch(yes,observedStages.get(reply.id));
    assert.deepEqual(evidence.execution?.metrics,{invocations:1,materializations:0});
    assert.deepEqual(evidence.plan?.bindings,[]);
    const fact=evidence.execution!.outputs[0]!.outputs[0]!.fact;
    assert.equal(fact.quality,'exact');
    assert.ok(fact.quality==='exact'&&!fact.referenceEligible);
    assert.deepEqual(fact.value,answer.calculation);
    assert.equal(answer.proposal,undefined);
    assert.match(result.planDigest,/^[a-f0-9]{64}$/u);
    assert.equal(result.understandingCalls,0);
    assert.equal((await savedRecognitionHead(ask.chatId)).head,reply.id);
    assert.deepEqual(await getReceipt(ask.id),prior,'prior signed question untouched');
    assert.equal(await reservations(reply.id),0);
    assert.equal(await messages(reply.id),1);
    const later=(await send(local,reply)).json();
    assert.equal(later.result.replayed,true);
    assert.deepEqual(later.answer,answer);
    assert.equal((await send(local,{...reply,text:'Срок накопления: 13 месяцев'})).statusCode,409,'same id cannot change original bytes');
    assert.equal((await send(local,ask)).json().result.replayed,true);
    assert.equal((await send(local,nextTurn(ask,'Срок накопления: 13 месяцев'))).json().result.planDigest,null);
    assert.equal(mockCalls,sends);assert.equal(legacyCalls,legacy);assert.equal(await financeHash(user),before);
  }finally{await writer.close();}
});

test('durable savings C06 /2 uses one CAS winner for competing exact replies and rejects an erased parent at commit',async t=>{
  const actor=await isolatedSavingsHorizonActor('cas');
  const {privateConfig,reader:local,issue,send,head:savedRecognitionHead}=actor;
  t.after(()=>local.close());
  const revision=0,writer=await actor.writer();
  try{
    const ask={...await issue(writer,savingsHorizonQuestion),globalRevision:revision};
    assert.equal((await send(writer,ask)).json().answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
    const left=nextTurn(ask,'Срок накопления: 12 месяцев'),right=nextTurn(ask,'Срок накопления: 24 месяца');
    const replies=await Promise.all([send(local,left),send(local,right)]);
    const owners=replies.flatMap((response,i)=>response.statusCode===200&&response.json().result.planDigest?[i]:[]);
    assert.equal(owners.length,1,JSON.stringify(replies.map(response=>response.body)));
    assert.equal((await savedRecognitionHead(ask.chatId)).head,[left,right][owners[0]!]!.id);
    assert.equal(await reservations(left.id)+await reservations(right.id),0);
    const doomed={...await issue(writer,savingsHorizonQuestion),globalRevision:revision};
    assert.equal((await send(writer,doomed)).json().answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
    let visits=0;
    const erasing=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,async()=>{
      visits++;await pg.owner.query('DELETE FROM finance.analyzer_message WHERE id=$1',[doomed.id]);
    },rememberStages));
    try{
      const child=nextTurn(doomed,'Срок накопления: 12 месяцев');
      const blocked=await send(erasing,child);
      assert.equal(blocked.statusCode,409,blocked.body);
      assert.equal(visits,1);
      assert.equal(await messages(child.id),0);
      assert.equal(await reservations(child.id),0);
      assert.equal(observedStages.has(child.id),false);
      assert.equal((await send(local,doomed)).statusCode,409,'no replay after original was erased');
    }finally{await erasing.close();}
    const stale={...await issue(writer,savingsHorizonQuestion),globalRevision:revision};
    assert.equal((await send(writer,stale)).json().answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
    const oldHead=await savedRecognitionHead(stale.chatId);
    const retouch=await call(local,'/finance/analyzer-context',{generation:actor.generation,change:{id:randomUUID(),revision,
      filter:{},touched:['period']}},actor.cookie);
    assert.equal(retouch.statusCode,200,retouch.body);
    assert.equal(retouch.json().revision,revision+1,'even the neutral filter has a new scope stamp');
    const child={...nextTurn(stale,'Срок накопления: 12 месяцев'),globalRevision:revision+1};
    assert.equal((await send(local,child)).statusCode,409,'same visible filter is not the same authorized snapshot');
    assert.equal((await send(local,stale)).statusCode,409,'old source cannot be replayed as current');
    assert.equal(await reservations(child.id),0);assert.equal(await messages(child.id),0);
    assert.deepEqual(await savedRecognitionHead(stale.chatId),oldHead);
  }finally{await writer.close();}
});

test('durable savings C06 /2 preserves one near-cap slot and resumes the same interrupted admitted reply',async t=>{
  const actor=await isolatedSavingsHorizonActor('cap');
  const {user,privateConfig,reader:local,issue,send,head:savedRecognitionHead}=actor;
  t.after(()=>local.close());
  const revision=0,writer=await actor.writer();
  let attempts=0;
  const interrupted=await createServer(privateConfig,createRecognitionHttpTestRuntime(undefined,async()=>{
    if(++attempts===1)throw Error('interrupted synthetic C06 /2 publication');
  },rememberStages));
  const seedNearCap=async(rows:number)=>{
    const seed={...await issue(local,'Синтетическая реплика для проверки лимита'),globalRevision:revision};
    const initial=await send(local,seed);
    assert.equal(initial.statusCode,200,initial.body);
    // These are only inert historical rows in a disposable authenticated
    // test chat. The real active head stays the first published receipt.
    await pg.owner.query(`INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,request)
      SELECT $1,gen_random_uuid(),$2,'Строка для проверки лимита','{}'::jsonb,'{}'::jsonb FROM generate_series(1,$3::integer)`,[user,seed.chatId,rows]);
    return seed;
  };
  try{
    const full=await seedNearCap(98),fullHead=await savedRecognitionHead(full.chatId);
    const cannotAsk=nextTurn(full,savingsHorizonQuestion),closed=await send(writer,cannotAsk);
    assert.equal(closed.statusCode,409,closed.body);
    assert.match(closed.body,/MESSAGE_LIMIT/u);
    assert.equal(await messages(cannotAsk.id),0,'never publishes a question that cannot be answered');
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE id=$1',[cannotAsk.id]),0);
    assert.deepEqual(await savedRecognitionHead(full.chatId),fullHead);
    const complete=nextTurn(full,savingsHorizonQuestion+'; срок накопления: 12 месяцев');
    const remaining=await send(writer,complete);
    assert.equal(remaining.statusCode,200,remaining.body);
    assert.equal(remaining.json().answer.calculation?.kind,'savings_goal','a normal complete request may use the last slot');

    const room=await seedNearCap(97),ask=nextTurn(room,savingsHorizonQuestion);
    assert.equal((await send(writer,ask)).json().answer.notice?.code,'ANALYZER_SAVINGS_HORIZON_REQUIRED');
    const active=await savedRecognitionHead(ask.chatId);
    for(let i=0;i<3;i++){
      const incompatible=nextTurn(ask,'Уточнение без подписи');
      assert.equal((await send(local,incompatible)).statusCode,409);
      assert.equal(await messages(incompatible.id),0);
      assert.equal(await reservations(incompatible.id),0);
    }
    const reply=nextTurn(ask,'Срок накопления: 12 месяцев'),first=await send(interrupted,reply);
    assert.equal(first.statusCode,409,first.body);
    assert.equal(await messages(reply.id),0);
    assert.deepEqual(await savedRecognitionHead(ask.chatId),active);
    const recovered=await send(interrupted,reply);
    assert.equal(recovered.statusCode,200,recovered.body);
    assert.equal(recovered.json().answer.calculation?.kind,'savings_goal');
    assert.equal(recovered.json().result.replayed,false);
    assert.equal(recovered.json().result.understandingCalls,0);
    assert.equal((await send(local,reply)).json().result.replayed,true);
    assert.equal(attempts,2);
    assert.equal(await messages(reply.id),1);
    assert.equal(await reservations(reply.id),0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND chat_id=$2',[user,ask.chatId]),100);
  }finally{await interrupted.close();await writer.close();}
});

test('a configured parser transport preserves proved local routing and cannot turn an unsupported natural utterance into a transport probe', async () => {
  const revision = await ensureUnfilteredRecognitionScope();
  let called = 0, counted = 0;
  const transportOnly = createRecognitionHttpTestRuntime({
    certificate: certificate(),
    async complete() { called++; throw new Error('test transport should not be reached'); },
    async countTokens() { counted++; throw new Error('no provider quote is expected'); },
  }, undefined, rememberStages);
  const server = await createServer(config, transportOnly);
  try {
    const body = {...await request(server, localQuestion), globalRevision: revision};
    const observe = await beginLocalRecognitionHttpObservation(pg.owner, 'first', body);
    const response = await route(server, body);
    assert.equal(response.statusCode, 200, response.body);
    const verified = response.json();
    assert.equal(verified.answer.mode, 'deterministic');
    assert.match(verified.answer.text, /45\s300,00 ₽/u);
    assert.equal(verified.result.understandingCalls, 0);
    const artifacts = await observe(response, observedStages.get(body.id));
    assert.deepEqual(artifacts.evidence.plan!.bindings, []);
    assert.deepEqual(artifacts.evidence.execution!.metrics, {invocations:1,materializations:0});
    assert.equal(await reservations(body.id), 0);
    assert.equal(artifacts.evidence.stageJournal.coordinatorTrace?.stages.some(x => x.stage.startsWith('dispatch_')), false);

    // In R33's idiom the current executable total-only lane cannot prove sum
    // versus breakdown or complete ledger scope from the original question.
    const open = {...await request(server, 'Куда растворились мои деньги за октябрь 2026 года?'), globalRevision:revision};
    const denied = await route(server, open);
    assert.equal(denied.statusCode, 200, denied.body);
    assert.equal(denied.json().answer.mode, 'unavailable');
    assert.equal(denied.json().result.planDigest, null);
    assert.equal(await reservations(open.id), 0);
    assert.equal(called, 0);
    assert.equal(counted, 0);
  } finally { await server.close(); }
});

test('explicit RUB-share question TCP stays deterministic with a configured parser and rejects unproved outcome or scope',async t=>{
 const user='percentage-rub-question-tcp',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/recognition-percentage-rub-question'),analyzerNextEmails:[user+'@example.test']};
 const baseline=await financeHash(user),legacy=legacyCalls;
 let quotes=0,sends=0;
 const server=await createServer(realm,createRecognitionHttpTestRuntime({certificate:certificate(),
  async countTokens(){quotes++;throw Error('REGISTERED_PERCENTAGE_RUB_SHOULD_STAY_LOCAL');},
  async complete(){sends++;throw Error('REGISTERED_PERCENTAGE_RUB_SHOULD_NOT_DISPATCH');},
 },undefined,rememberStages));
 t.after(()=>server.close());const address=await server.fastify.listen({host:'127.0.0.1',port:0});
 // The dedicated fresh actor starts at its own revision 0. The suite-wide
 // scope helper reads and modifies the different, shared `first` actor.
 const make=(text:string)=>request(server,text,cookie,actor.generation);
 const post=(path:string,body:unknown,session=cookie)=>fetch(address+path,{method:'POST',
  headers:{origin:config.origin,cookie:session,'content-type':'application/json'},body:JSON.stringify(body)});
 const submit=(query:Awaited<ReturnType<typeof make>>,session=cookie)=>post('/finance/analyzer-task',query,session);
 const raw='14,5% от 2 310 рублей';
 const direct=await make('Посчитай '+raw+'.'), spoken=await make(raw+'. Что это даст в рублях?');
 const alt=await make('Две целых пять десятых процента от 12\u202f345,60 рублей; и что же выйдет в рублях?');
 let baselineAnswer:NextRecognitionPublicationReply['answer']|undefined,spokenAnswer:NextRecognitionPublicationReply['answer']|undefined;
 for(const [body,expected] of [[direct,'33495'],[spoken,'33495'],[alt,'30864']] as const){
  const response=await submit(body),reply=await response.json() as NextRecognitionPublicationReply;
  assert.equal(response.status,200,JSON.stringify(reply));assert.equal(reply.answer.mode,'deterministic');
  assert.equal(reply.result.understandingCalls,0);assert.ok(reply.result.planDigest);
  const calc=reply.answer.calculation;assert.ok(calc?.kind==='percentage'&&'metrics' in calc);
  assert.equal(calc.metrics.find(m=>m.metricId==='share')?.value,expected);
  assert.ok(!reply.answer.sources&&!reply.answer.widget&&!reply.answer.proposal);
  if(body===direct)baselineAnswer=reply.answer;
  if(body===spoken){
   spokenAnswer=reply.answer;
   assert.deepEqual(reply.answer.calculation,baselineAnswer?.calculation);assert.equal(reply.answer.text,baselineAnswer?.text);
  }
  const stages=observedStages.get(body.id);assert.ok(stages&&isDeliveredRecognitionHttpStages(stages));
  assert.equal(stages.find(s=>s.stage==='verified_local_semantic')?.sourceProof.node.proof,'true');
  assert.equal(stages.find(s=>s.stage==='coordinator_trace')?.trace.stages.some(s=>s.stage.startsWith('dispatch_')),false);
  assert.equal(await reservations(body.id),0);assert.equal(await messages(body.id),1);
  const receipt=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  assert.deepEqual(receipt.result.staged.execution.metrics,{invocations:1,materializations:0});
  if(body!==direct)assert.deepEqual(receipt.result.staged.execution.outputs[0].outputs.map((o:{key:string;fact:{referenceEligible:boolean}})=>
    [o.key,o.fact.referenceEligible]),[[recognitionResultKey,false]]);
 }
 const signed=await submit(spoken),same=await signed.json() as NextRecognitionPublicationReply;
 assert.equal(signed.status,200);assert.equal(same.result.replayed,true);assert.deepEqual(same.answer,spokenAnswer);
 assert.equal(await messages(spoken.id),1);assert.equal(stageDeliveries.get(spoken.id),1);
 const state=await post('/finance/analyzer-state',{chatId:spoken.chatId});assert.equal(state.status,200);
 const loaded=(await state.json()).chats.find((c:{id:string})=>c.id===spoken.chatId)?.messages.find((m:{id:string})=>m.id===spoken.id);
 assert.ok(loaded);assert.equal(loaded.recognitionDisplay.kind,'current_verified');assert.deepEqual(loaded.answer,same.answer);
 for(const text of [raw+'. Что это даст?',raw+'. Что это даст в рублях? И переведи деньги.',
  '14,5% от моего остатка. Что это даст в рублях?','14,5% от 350 USD. Что это даст в рублях?']){
  const body=await make(text),response=await submit(body),reply=await response.json() as NextRecognitionPublicationReply;
  assert.equal(response.status,200,JSON.stringify(reply));assert.equal(reply.answer.mode,'unavailable',text);
  assert.equal(reply.answer.calculation,undefined);assert.equal(reply.result.planDigest,null);assert.equal(reply.result.understandingCalls,0);
  assert.equal(await reservations(body.id),0);
 }
 assert.equal((await submit(spoken,'')).status,401);
 const ids=[direct.id,spoken.id,alt.id];
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=ANY($1::uuid[])',[ids]),0);
 for(const id of ids)await depositIntentNoLineage(id);
 assert.equal(quotes,0);assert.equal(sends,0);assert.equal(legacyCalls,legacy);assert.equal(await financeHash(user),baseline);
});

test('unknown optional presentation with no certificate retains the proved local financial answer', async()=>{
  const question=localQuestion+'; стиль ответа: «читаю на бегу»';
  const revision=await ensureUnfilteredRecognitionScope(), before=await financeHash(), sends=mockCalls;
  const body={...await request(local,question),globalRevision:revision};
  const response=await route(local,body);
  assert.equal(response.statusCode,200,response.body);
  const {answer,result}=response.json();
  assert.equal(answer.mode,'deterministic');
  assert.match(answer.text,/^Доходы по сохранённым операциям.*45\s300,00 ₽.*пожелание к стилю не интерпретировано\./u);
  assert.equal(answer.analysis?.value,'4530000');
  assert.equal(await reservations(body.id),0);
  assert.equal(result.understandingCalls,0);
  assert.equal(mockCalls,sends);
  const observations=observedStages.get(body.id);
  const semantic=observations?.find(x=>x.stage==='verified_local_semantic');
  assert.equal(semantic?.sourceProof.node.proof,'true');
  assert.equal(semantic?.sourceProof.expectedTask.presentation,undefined);
  assert.equal(observations?.find(x=>x.stage==='coordinator_trace')?.trace.stages.some(s=>s.stage.startsWith('dispatch_')),false);
  assert.deepEqual((await route(local,body)).json().answer,answer);
  assert.equal(before,await financeHash());
});

test('a refused optional presentation quote returns the same proved finance with zero sends or reservations', async()=>{
  const question=localQuestion+'; стиль ответа: «читаю на бегу»';
  const actor=await naturalPresentationActor('unsent-quote');
  const before=await financeHash(actor.user);
  let quotes=0, sends=0;
  const server=await createServer(actor.serverConfig,createRecognitionHttpTestRuntime({
    certificate:certificate(),
    async countTokens(){quotes++;throw Error('offline token counter unavailable');},
    async complete(){sends++;throw Error('optional presentation was not admitted');},
  },undefined,rememberStages));
  try{
    const body=await request(server,question,actor.cookie,actor.generation);
    const response=await route(server,body,actor.cookie);
    assert.equal(response.statusCode,200,response.body);
    const {answer,result}=response.json();
    assert.equal(answer.mode,'deterministic');
    assert.match(answer.text,/45\s300,00 ₽.*пожелание к стилю не интерпретировано\./u);
    assert.equal(answer.analysis?.value,'4530000');
    assert.equal(result.understandingCalls,0);
    assert.equal(await reservations(body.id),0);
    const stages=observedStages.get(body.id);
    assert.equal(stages?.find(x=>x.stage==='verified_local_semantic')?.sourceProof.expectedTask.presentation,undefined);
    assert.equal(stages?.find(x=>x.stage==='coordinator_trace')?.trace.stages.some(s=>s.stage.startsWith('dispatch_')),false);
    const replay=await route(server,body,actor.cookie);
    assert.equal(replay.statusCode,200,replay.body);
    assert.deepEqual(replay.json().answer,answer);
    assert.equal(quotes,1);
    assert.equal(sends,0);
    assert.equal(await financeHash(actor.user),before);
  }finally{await server.close();}
});

test('natural R33 presentation uses one ordinary synthetic dispatch and only verified financial inputs', async()=>{
  const question='Какая сумма доходов за октябрь 2026 года; подача ответа: «читаю на бегу»';
  const actor=await naturalPresentationActor('verified-inputs'), before=await financeHash(actor.user), sends:string[]=[];
  let quotes=0;
  let output:unknown;
  let onSend:(()=>Promise<void>)|undefined;
  const server=await createServer(actor.serverConfig,createRecognitionHttpTestRuntime({
    certificate:certificate(),
    async countTokens(_body,wireDigest,active) {
      quotes++;
      return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
    },
    async complete(body) {
      const wrapped=JSON.parse(body), request=JSON.parse(wrapped.messages[1].content);
      assert.equal(wrapped.n,1);
      sends.push(request.original);
      assert.deepEqual(request.context,[{kind:'verified_read_only_core',task:referenceTask,
        permittedPresentation:{format:'text',detail:['short','normal'],scope:'optional_quoted_presentation_only'}}]);
      assert.equal(Object.keys(request.context[0]).length,3);
      assert.equal(Object.hasOwn(request,'history'),false);
      assert.deepEqual(Object.keys(request.registry.signatures),['family:ledger']);
      if(request.original===question){
        const {attributePublicProbeBytes,supportedLedgerStyleProbe}=await import('../src/analyzer-recognition-probe-retention.ts');
        const reference=supportedLedgerStyleProbe(98304,false);assert.equal(reference.status,'SUPPORTED_LEDGER_STYLE_BODY_ONLY');
        const actual=attributePublicProbeBytes(body),expected=reference.byteBreakdown!;
        for(const k of ['protocolAndPrompt','schemaWithLabel','originalBeyondEmpty','registryBeyondEmptyObject','contextBeyondEmptyArray'] as const)
          assert.equal(actual[k],expected[k]);
        assert.equal(actual.total-actual.fixedEnvelope,expected.total-expected.fixedEnvelope);
      }
      await onSend?.();
      return Response.json({model:certificate().model,
        choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(output)}}],
        usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
    },
  },undefined,rememberStages));
  const rt=(q:string)=>request(server,q,actor.cookie,actor.generation);
  try {
    const direct=await rt(localQuestion);
    const regular=await route(server,direct,actor.cookie);
    assert.equal(regular.statusCode,200,regular.body);
    assert.equal(regular.json().answer.mode,'deterministic');
    assert.equal(regular.json().result.understandingCalls,0);
    const explicit=await rt(localQuestion+'; стиль ответа: «кратко».');
    const locallyStyled=await route(server,explicit,actor.cookie);
    assert.equal(locallyStyled.statusCode,200,locallyStyled.body);
    assert.equal(locallyStyled.json().answer.mode,'deterministic');
    assert.equal(locallyStyled.json().result.understandingCalls,0);
    assert.match(locallyStyled.json().answer.text,/^Доходы \(2026-10-01 — 2026-10-31 включительно\): 45\s300,00 ₽/u);
    assert.equal(quotes,0);
    assert.deepEqual(sends,[]);
    const natural=await rt(question);
    output={tasks:[{id:'t1',...referenceTask,presentation:{format:'text',detail:'short'}}]};
    onSend=async()=>{
      assert.deepEqual((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation WHERE request_id=$1',[natural.id])).rows,[{state:'reserved'}]);
    };
    const accepted=await route(server,natural,actor.cookie);
    assert.equal(accepted.statusCode,200,accepted.body);
    const {answer,result}=accepted.json();
    assert.equal(answer.mode,'ai');
    assert.deepEqual(answer.analysis,regular.json().answer.analysis);
    assert.deepEqual(answer.query,regular.json().answer.query);
    assert.match(answer.text,/^Доходы \(2026-10-01 — 2026-10-31 включительно\): 45\s300,00 ₽.*Подачу трактую как краткую\./u);
    assert.equal(result.understandingCalls,1);
    assert.match(result.planDigest,/^[a-f0-9]{64}$/u);
    const journal=observedStages.get(natural.id);
    assert.ok(journal && isDeliveredRecognitionHttpStages(journal));
    assert.deepEqual(journal.map(x=>x.stage),['verified_model_presentation','compiled_plan','coordinator_trace']);
    assert.equal(journal[0]?.stage,'verified_model_presentation');
    if(journal[0]?.stage==='verified_model_presentation') assert.equal(journal[0].sourceProof.node.proof,'model_only');
    assert.equal(journal.at(-1)?.stage,'coordinator_trace');
    const trace=journal.find(x=>x.stage==='coordinator_trace');
    assert.equal(trace?.trace.stages.filter(s=>s.stage==='dispatch_port_entered').length,1);
    assert.equal(trace?.trace.stages.filter(s=>s.stage==='dispatch_port_returned').length,1);
    assert.equal(trace?.trace.stages.at(-1)?.stage,'committed');
    assert.equal(await reservations(natural.id),1);
    assert.equal(await messages(natural.id),1);
    assert.deepEqual((await route(server,natural,actor.cookie)).json().answer,answer);
    assert.equal(stageDeliveries.get(natural.id),1);
    assert.deepEqual(sends,[question]);
    assert.equal(quotes,1);
    onSend=undefined;
    const secondQuestion='Подсчитай доходы за октябрь 2026 года; стиль ответа: «пишу с телефона в пути»';
    const second=await rt(secondQuestion);
    output={tasks:[{...referenceTask,presentation:{format:'text',detail:'normal'}}]};
    const different=await route(server,second,actor.cookie);
    assert.equal(different.statusCode,200,different.body);
    assert.equal(different.json().result.understandingCalls,1);
    assert.match(different.json().answer.text,/^Доходы по сохранённым операциям.*45\s300,00 ₽.*Подачу трактую как обычную\./u);
    assert.deepEqual(sends,[question,secondQuestion]);
    assert.equal(quotes,2);
    assert.equal(before,await financeHash(actor.user));
  } finally {await server.close();}
});

test('natural style dispatch rejects changed finance and presentation; unbounded text never enters transport', async()=>{
  const actor=await naturalPresentationActor('reject-changes'), before=await financeHash(actor.user);
  let calls=0, output:unknown;
  const source=localQuestion+'; стиль ответа: «читаю на бегу»';
  const server=await createServer(actor.serverConfig,createRecognitionHttpTestRuntime({
    certificate:certificate(),
    async countTokens(_body,wireDigest,active) {
      return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
    },
    async complete() {
      calls++;
      return Response.json({model:certificate().model,
        choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(output)}}],
        usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
    },
  },undefined,rememberStages));
  const styled={...referenceTask,presentation:{format:'text',detail:'short'}};
  const invalid=[
    {...styled,parameters:{'analysis.metric':'expenses'}},
    {...styled,conditions:{rows:{field:'period',op:'eq',value:{start:'2026-09-01',end:'2026-11-01'}}}},
    {...styled,presentation:{format:'operations',detail:'short'}},
    {...styled,emit:false},
  ];
  try {
    for(const bad of invalid) {
      output={tasks:[bad]};
      const body=await request(server,source,actor.cookie,actor.generation);
      const response=await route(server,body,actor.cookie);
      assert.equal(response.statusCode,200,response.body);
      assert.equal(response.json().result.planDigest,null);
      assert.equal(response.json().result.understandingCalls,1);
      assert.equal(response.json().answer.mode,'unavailable');
      assert.equal(await reservations(body.id),1);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
      assert.equal(observedStages.has(body.id),false);
    }
    const blocked=[
      localQuestion+'; стиль ответа: «без кафе»',
      localQuestion+'; стиль ответа: «читаю на бегу», без кафе',
      'Куда растворились мои деньги за октябрь 2026 года?',
      localQuestion+'; стиль ответа: «читаю на бегу»; переведи деньги',
    ];
    for(const q of blocked) {
      const body=await request(server,q,actor.cookie,actor.generation);
      const response=await route(server,body,actor.cookie);
      assert.equal(response.statusCode,200,response.body);
      assert.equal(response.json().result.planDigest,null);
      assert.equal(response.json().result.understandingCalls,0);
      assert.equal(await reservations(body.id),0);
    }
    assert.equal(calls,invalid.length);
    assert.equal(before,await financeHash(actor.user));
  } finally {await server.close();}
});

test('natural style dispatch cannot publish on stale basis or resend uncertain delivery', async()=>{
  const actor=await naturalPresentationActor('stale-uncertain'), before=await financeHash(actor.user);
  const question=localQuestion+'; стиль ответа: «читаю на бегу»';
  let calls=0;
  const server=await createServer(actor.serverConfig,createRecognitionHttpTestRuntime({
    certificate:certificate(),
    async countTokens(_body,wireDigest,active) {
      return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
    },
    async complete() {
      calls++;
      if(calls===2) throw Error('simulate delivery uncertainty after journal send');
      await pg.owner.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[actor.user]);
      return Response.json({model:certificate().model,
        choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({tasks:[
          {...referenceTask,presentation:{format:'text',detail:'short'}},
        ]})}}],usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
    },
  },undefined,rememberStages));
  try {
    const stale=await request(server,question,actor.cookie,actor.generation);
    const denied=await route(server,stale,actor.cookie);
    assert.equal(denied.statusCode,409,denied.body);
    assert.equal(await messages(stale.id),0);
    assert.equal(observedStages.has(stale.id),false);
    const uncertain=await request(server,question,actor.cookie,actor.generation);
    for(let i=0;i<2;i++) {
      const result=await route(server,uncertain,actor.cookie);
      assert.equal(result.statusCode,409,result.body);
      assert.match(result.body,/ASSISTANT_DELIVERY_UNKNOWN/u);
      assert.equal(await messages(uncertain.id),0);
      assert.equal(await reservations(uncertain.id),1);
    }
    assert.equal(observedStages.has(uncertain.id),false);
    assert.deepEqual((await pg.owner.query('SELECT user_id, project_id, state FROM commerce.ai_cost_reservation WHERE request_id=$1',[uncertain.id])).rows,
      [{user_id:actor.user,project_id:'test/recognition-http-natural/stale-uncertain',state:'unknown'}]);
    assert.equal(calls,2);
    assert.equal(before,await financeHash(actor.user));
  } finally {await server.close();}
});

const depositIntentTerms='Вклад: сумма 100000 рублей; ставка 12% годовых; срок 12 месяцев; капитализация нет';
const depositIntentQuestion=depositIntentTerms+'. Что получится к концу срока?';
const depositIntentWire={action:'compute',subject:'deposit',operation:'deposit_projection',
 parameters:{'deposit.principal':'100000 рублей','deposit.annualRate':'12% годовых',
  'deposit.months':'12 месяцев','deposit.capitalization':'нет'}};
async function depositIntentTestActor(scenario:string,paidWindow?:SyntheticPaidWindow){
 const user='deposit-intent-http-'+scenario, actor=await seedHttpActor(user,undefined,true,true,paidWindow),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/recognition-deposit-intent/'+scenario),
  analyzerNextEmails:[user+'@example.test']};
 return {user,cookie,realm,generation:actor.generation};
}
type DepositIntentActor=Awaited<ReturnType<typeof depositIntentTestActor>>;
type DepositIntentBody=Awaited<ReturnType<typeof request>>;
function depositIntentHttpFixture(actor:DepositIntentActor,body:DepositIntentBody,output:unknown,
 options:{beforePublication?:()=>Promise<void>;onSend?:()=>Promise<void>;inputBound?:number;
  usage?:Readonly<{input:number;output:number}>}={}){
 const sends:string[]=[],quotes={n:0};
 const card={...certificate(),primaryProfileId:'synthetic-deposit-intent/1',revision:'deposit-http-mock/1'};
 const transport={
  certificate:card,
  async countTokens(_body:string,wireDigest:string,active:RecognitionCertificate){
   quotes.n++;
   return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:options.inputBound??3000,method:'exact' as const};
  },
  async complete(raw:string){
   sends.push(raw);
   const transport=JSON.parse(raw),projected=JSON.parse(transport.messages[1].content);
   assert.equal(transport.n,1);
   assert.deepEqual(Object.keys(projected).sort(),['context','original','registry']);
   assert.equal(projected.original,body.text);
   assert.deepEqual(projected.context,[]);
   assert.deepEqual(Object.keys(projected.registry.signatures),['calc:deposit_projection']);
   assert.deepEqual(projected.registry.index.computeBySubject,{deposit:['deposit_projection']});
   const reserved=await pg.owner.query('SELECT user_id,state FROM commerce.ai_cost_reservation WHERE request_id=$1',[body.id]);
   assert.deepEqual(reserved.rows,[{user_id:actor.user,state:'reserved'}]);
   assert.equal(await messages(body.id),0);
   await options.onSend?.();
   // No real provider tokens. A cost-boundary test can report nonzero
   // synthetic usage to the very same commercial settlement journal.
   const {input,output:completion}=options.usage??{input:0,output:0};
   return Response.json({model:card.model,choices:[{finish_reason:'stop',
    message:{role:'assistant',content:JSON.stringify(output)}}],
    usage:{prompt_tokens:input,completion_tokens:completion,total_tokens:input+completion}});
  },
 };
 const runtime=createRecognitionHttpDepositIntentFixture({ownerId:actor.user,requestId:body.id},transport,
  options.beforePublication,rememberStages);
 return {runtime,sends,quotes,transport};
}
const depositIntentHold=async(id:string)=>(await pg.owner.query(
 'SELECT state,settled_atoms::text,reported_input_tokens,reported_output_tokens FROM commerce.ai_cost_reservation WHERE request_id=$1',[id])).rows;
const depositIntentNoLineage=async(id:string)=>{
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[id]),0);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[id]),0);
};

test('synthetic deposit intent HTTP: exact local zero sends, eligible intent once, authenticated replay zero new sends',async t=>{
 const actor=await depositIntentTestActor('positive'), before=await financeHash(actor.user),legacy=legacyCalls;
 const rt=(q:string)=>request(local,q,actor.cookie,actor.generation);
 const direct=await rt('Рассчитай '+depositIntentTerms+'.');
 let publicationHooks=0;
 const zero=depositIntentHttpFixture(actor,direct,{tasks:[depositIntentWire]},
  {beforePublication:async()=>{publicationHooks++;}});
 await assert.rejects(createServer({...actor.realm,assistantProvider:config.assistantProvider},zero.runtime),
  /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
 await assert.rejects(createServer(actor.realm,createRecognitionHttpTestRuntime(zero.transport)),
  /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
 const localRuntime=await createServer(actor.realm,zero.runtime);t.after(()=>localRuntime.close());
 const one=await route(localRuntime,direct,actor.cookie);
 assert.equal(one.statusCode,200,one.body);
 const localReply=one.json() as NextRecognitionPublicationReply;
 assert.equal(localReply.answer.mode,'deterministic');
 assert.equal(localReply.result.understandingCalls,0);
 assert.equal(zero.sends.length,0);assert.equal(zero.quotes.n,0);assert.equal(await reservations(direct.id),0);
 await depositIntentNoLineage(direct.id);

 const dormant=await rt(depositIntentQuestion);
 const noGate=await route(localRuntime,dormant,actor.cookie);
 assert.equal(noGate.statusCode,200,noGate.body);
 assert.equal(noGate.json().answer.mode,'unavailable');
 assert.equal(noGate.json().result.planDigest,null);
 const unselectedLocal=await route(localRuntime,await rt(direct.text),actor.cookie);
 assert.equal(unselectedLocal.statusCode,200,unselectedLocal.body);
 assert.deepEqual(unselectedLocal.json().answer.calculation,localReply.answer.calculation);
 assert.equal(publicationHooks,1,'only the selected request may use the fixture hook');
 assert.equal(zero.sends.length,0);assert.equal(zero.quotes.n,0);

 const natural=await rt(depositIntentQuestion), oneMock=depositIntentHttpFixture(actor,natural,{tasks:[depositIntentWire]});
 const server=await createServer(actor.realm,oneMock.runtime);t.after(()=>server.close());
 const foreignServer=await createServer({...actor.realm,analyzerNextEmails:['second@example.test']},oneMock.runtime);
 t.after(()=>foreignServer.close());
 const denied=await route(foreignServer,natural,foreignCookie);
 assert.notEqual(denied.statusCode,200,denied.body);assert.ok(!denied.json().answer);
 const foreignCurrent=await within('second',db=>financeView(db,'second'));
 const foreignOwn=await request(foreignServer,depositIntentQuestion,foreignCookie,foreignCurrent.generation);
 for(const id of [natural.id,natural.id.toUpperCase()]){
  const wrongScope=await call(foreignServer,'/finance/analyzer-task',{...foreignOwn,id},foreignCookie);
  assert.equal(wrongScope.statusCode,403,wrongScope.body);assert.ok(!wrongScope.json().answer);
 }
 const candidateIds=['second',natural.id];
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',candidateIds),0);
 assert.equal(await count('SELECT count(*) AS n FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',candidateIds),0);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2',candidateIds),0);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',candidateIds),0);
 assert.equal(await messages(natural.id),0);
 assert.equal(oneMock.sends.length,0);assert.equal(await reservations(natural.id),0);
 const accepted=await route(server,natural,actor.cookie);
 assert.equal(accepted.statusCode,200,accepted.body);
 const {answer,result}=accepted.json() as NextRecognitionPublicationReply;
 assert.equal(answer.mode,'ai');assert.equal(result.status,'ok');assert.equal(result.understandingCalls,1);
 assert.match(answer.text,/^Понял вопрос как расчёт остатка вклада к концу срока\. /u);
 const calc=answer.calculation;
 assert.ok(calc?.kind==='deposit');
 assert.equal(calc.endingMinor,'11200000');assert.equal(calc.interestMinor,'1200000');
 assert.deepEqual(calc,localReply.answer.calculation);
 assert.equal(answer.sources,undefined);assert.equal(answer.proposal,undefined);assert.equal(answer.widget,undefined);
 const bundle=observedStages.get(natural.id);
 assert.ok(bundle&&isDeliveredRecognitionHttpStages(bundle));
 assert.deepEqual(bundle.map(s=>s.stage),['verified_model_deposit_intent','compiled_plan','coordinator_trace']);
 const verified=bundle.find(x=>x.stage==='verified_model_deposit_intent'),plan=bundle.find(x=>x.stage==='compiled_plan');
 assert.equal(verified?.sourceProof.node.proof,'model_only');
 assert.deepEqual(verified?.sourceProof.expectedTask.parameters,{'deposit.principal':'10000000',
  'deposit.annualRate':'12','deposit.months':'12','deposit.capitalization':false});
 assert.deepEqual(plan?.bindings,[]);assert.deepEqual(plan?.visibleRoots,['calculator']);
 assert.deepEqual(plan?.plan.outputs,[{ref:'calculator',output:recognitionResultKey}]);
 assert.equal(plan?.planDigest,result.planDigest);
 assert.equal(bundle.find(x=>x.stage==='coordinator_trace')?.trace.stages.filter(s=>s.stage==='dispatch_port_entered').length,1);
 const control=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor.user,natural.id]);
 const staged=control.rows[0].receipt.result.staged;
 assert.equal(staged.outcomes[0]?.status,'interpreted_needs_compilation');
 assert.equal(staged.execution.outputs[0]?.outputs[0]?.fact.referenceEligible,false);
 assert.deepEqual(staged.execution.metrics,{invocations:1,materializations:0});
 assert.deepEqual(await depositIntentHold(natural.id),[{state:'settled',settled_atoms:'0',reported_input_tokens:0,reported_output_tokens:0}]);
 assert.deepEqual((await pg.owner.query('SELECT input_tokens,output_tokens FROM commerce.analyzer_usage WHERE request_id=$1',[natural.id])).rows,
  [{input_tokens:0,output_tokens:0}]);
 await depositIntentNoLineage(natural.id);

 const replay=await route(server,natural,actor.cookie);
 assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
 assert.deepEqual(replay.json().answer,answer);
 const changed=await route(server,{...natural,text:natural.text.replace('12 месяцев','24 месяца')},actor.cookie);
 assert.notEqual(changed.statusCode,200,changed.body);assert.ok(!changed.json().answer);
 const foreignReplay=await route(foreignServer,natural,foreignCookie);
 assert.notEqual(foreignReplay.statusCode,200,foreignReplay.body);assert.ok(!foreignReplay.json().answer);
 assert.equal(await messages(natural.id),1);assert.equal(stageDeliveries.get(natural.id),1);
 assert.equal(oneMock.sends.length,1);assert.equal(oneMock.quotes.n,1);
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),before);
});

test('synthetic deposit intent HTTP: malformed or different candidate publishes no calculation or paid usage',async t=>{
 const actor=await depositIntentTestActor('rejected'),before=await financeHash(actor.user),legacy=legacyCalls;
 for(const output of [
  {tasks:[{...depositIntentWire,parameters:{...depositIntentWire.parameters,'deposit.months':'24 месяца'}}]},
  {tasks:[{action:'compute',subject:'loan',operation:'loan_projection',parameters:depositIntentWire.parameters}]},
  {tasks:[{...depositIntentWire,parameters:{...depositIntentWire.parameters,'deposit.principal':{ref:'other',output:'report.total'}}}]},
 ]){
  const body=await request(local,depositIntentQuestion,actor.cookie,actor.generation);
  const fixture=depositIntentHttpFixture(actor,body,output);
  const server=await createServer(actor.realm,fixture.runtime);t.after(()=>server.close());
  const rejected=await route(server,body,actor.cookie);
  assert.equal(rejected.statusCode,200,rejected.body);
  const {answer,result}=rejected.json() as NextRecognitionPublicationReply;
  assert.equal(answer.mode,'unavailable');assert.equal(answer.calculation,undefined);
  assert.equal(result.status,'planless');assert.equal(result.planDigest,null);assert.equal(result.understandingCalls,1);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
  assert.equal(observedStages.has(body.id),false);
  assert.deepEqual(await depositIntentHold(body.id),[{state:'settled',settled_atoms:'0',reported_input_tokens:0,reported_output_tokens:0}]);
  await depositIntentNoLineage(body.id);
  const replay=await route(server,body,actor.cookie);
  assert.deepEqual(replay.json().answer,answer);assert.equal(replay.json().result.replayed,true);
  assert.equal(fixture.sends.length,1);assert.equal(fixture.quotes.n,1);
 }
 for(const source of [
  depositIntentQuestion.replace('12% годовых','12% в месяц'),
  depositIntentTerms+'?; Что получится к концу срока?',
  depositIntentQuestion.replace('12% годовых;','12% годовых?;'),
 ]){
  const body=await request(local,source,actor.cookie,actor.generation);
  const fixture=depositIntentHttpFixture(actor,body,{tasks:[depositIntentWire]});
  const server=await createServer(actor.realm,fixture.runtime);t.after(()=>server.close());
  const noOffer=await route(server,body,actor.cookie);
  assert.equal(noOffer.statusCode,200,noOffer.body);
  assert.equal(noOffer.json().answer.mode,'unavailable');assert.equal(noOffer.json().answer.calculation,undefined);
  assert.equal(noOffer.json().result.planDigest,null);assert.equal(noOffer.json().result.understandingCalls,0);
  assert.equal(fixture.sends.length,0);assert.equal(fixture.quotes.n,0);assert.equal(await reservations(body.id),0);
 }
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),before);
});

test('synthetic deposit intent HTTP: uncertain delivery is not retried and C10 refuses a revoked final session',async t=>{
 const lost=await depositIntentTestActor('unknown'),before=await financeHash(lost.user),legacy=legacyCalls;
 const uncertain=await request(local,depositIntentQuestion,lost.cookie,lost.generation);
 const broken=depositIntentHttpFixture(lost,uncertain,{tasks:[depositIntentWire]},
  {onSend:async()=>{throw new Error('test lost delivery after the guarded send');}});
 const quarantined=await createServer(lost.realm,broken.runtime);t.after(()=>quarantined.close());
 for(let i=0;i<2;i++){
  const result=await route(quarantined,uncertain,lost.cookie);
  assert.equal(result.statusCode,409,result.body);
  assert.match(result.body,/ASSISTANT_DELIVERY_UNKNOWN/u);assert.ok(!result.json().answer);
  assert.equal(await messages(uncertain.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[uncertain.id]),0);
  assert.equal(broken.sends.length,1);
 }
 assert.deepEqual(await depositIntentHold(uncertain.id),[{state:'unknown',settled_atoms:null,reported_input_tokens:null,reported_output_tokens:null}]);
 assert.equal(observedStages.has(uncertain.id),false);assert.equal(await financeHash(lost.user),before);

 const actor=await depositIntentTestActor('session-revoked'),stable=await financeHash(actor.user),body=await request(local,depositIntentQuestion,actor.cookie,actor.generation);
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[actor.user])).rows[0]!.id,
  replacement=await signIn(actor.user);
 let fences=0;
 const successful=depositIntentHttpFixture(actor,body,{tasks:[depositIntentWire]},{
  async beforePublication(){
   fences++;
   const revoked=await call(local,'/security/revoke-session',{sessionId:session},replacement);
   assert.equal(revoked.statusCode,200,revoked.body);
  },
 });
 const server=await createServer(actor.realm,successful.runtime);t.after(()=>server.close());
 const denied=await route(server,body,actor.cookie);
 assert.notEqual(denied.statusCode,200,denied.body);assert.ok(!denied.json().answer);
 assert.equal(fences,1);assert.equal(successful.sends.length,1);
 assert.equal(await messages(body.id),0);assert.equal(observedStages.has(body.id),false);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
 assert.deepEqual(await depositIntentHold(body.id),[{state:'settled',settled_atoms:'0',reported_input_tokens:0,reported_output_tokens:0}]);
 await depositIntentNoLineage(body.id);
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),stable);
});

const questionFirstDepositTerms='Депозит: срок 8 месяцев; ставка 15% годовых; капитализация нет; сумма 84000 рублей';
const questionFirstDeposit='Каков же итог в конце срока? '+questionFirstDepositTerms+'.';
const questionFirstDepositWire={action:'compute',subject:'deposit',operation:'deposit_projection',
 parameters:{'deposit.principal':'84000 рублей','deposit.annualRate':'15% годовых',
  'deposit.months':'8 месяцев','deposit.capitalization':'нет'}};
async function depositIntentSocket(t:TestContext,actor:DepositIntentActor,body:DepositIntentBody,output:unknown,
 options:Parameters<typeof depositIntentHttpFixture>[3]={}){
 const fixture=depositIntentHttpFixture(actor,body,output,options);
 const server=await createServer(actor.realm,fixture.runtime);
 t.after(()=>server.close());
 const address=await server.fastify.listen({host:'127.0.0.1',port:0});
 return {...fixture,call:(query=body,cookie=actor.cookie)=>fetch(address+'/finance/analyzer-task',{method:'POST',
  headers:{origin:config.origin,'content-type':'application/json',cookie},body:JSON.stringify(query)})};
}

test('question-first deposit intent TCP: current signed server calculation matches exact local and reopens without another mock call',async t=>{
 const actor=await depositIntentTestActor('question-first-socket'),before=await financeHash(actor.user),legacy=legacyCalls;
 const newChat=(q:string)=>request(local,q,actor.cookie,actor.generation);
 const direct=await newChat('Рассчитай '+questionFirstDepositTerms+'.');
 const directSocket=await depositIntentSocket(t,actor,direct,{tasks:[questionFirstDepositWire]});
 const localResponse=await directSocket.call(),exact=await localResponse.json() as NextRecognitionPublicationReply;
 assert.equal(localResponse.status,200,JSON.stringify(exact));
 assert.equal(exact.answer.mode,'deterministic');assert.equal(exact.result.understandingCalls,0);
 assert.equal(directSocket.sends.length,0);assert.equal(directSocket.quotes.n,0);assert.equal(await reservations(direct.id),0);

 const natural=await newChat(questionFirstDeposit);
 const dormant=await directSocket.call(natural),noGate=await dormant.json() as NextRecognitionPublicationReply;
 assert.equal(dormant.status,200,JSON.stringify(noGate));assert.equal(noGate.answer.mode,'unavailable');
 assert.equal(noGate.result.planDigest,null);assert.equal(noGate.result.understandingCalls,0);
 assert.equal(await reservations(natural.id),0);
 // A different fresh ID, never the dormant request's durable signed record.
 const offered=await newChat(questionFirstDeposit);
 const once=await depositIntentSocket(t,actor,offered,{tasks:[questionFirstDepositWire]});
 const accepted=await once.call(),{answer,result}=await accepted.json() as NextRecognitionPublicationReply;
 assert.equal(accepted.status,200,JSON.stringify({answer,result}));assert.equal(answer.mode,'ai');
 assert.equal(result.understandingCalls,1);assert.deepEqual(answer.calculation,exact.answer.calculation);
 assert.ok(answer.calculation?.kind==='deposit');
 assert.equal(answer.calculation.endingMinor,'9240000');assert.equal(answer.calculation.interestMinor,'840000');
 assert.ok(!answer.sources&&!answer.proposal&&!answer.widget);
 const verified=observedStages.get(offered.id)?.find(s=>s.stage==='verified_model_deposit_intent');
 assert.equal(verified?.sourceDigest,recognitionDigest(offered.text));
 assert.deepEqual(verified?.sourceProof.expectedTask.parameters,{'deposit.principal':'8400000',
  'deposit.annualRate':'15','deposit.months':'8','deposit.capitalization':false});
 const signed=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor.user,offered.id]);
 const staged=signed.rows[0].receipt.result.staged;
 assert.deepEqual(staged.execution.metrics,{invocations:1,materializations:0});
 assert.equal(staged.execution.outputs[0].outputs[0].fact.referenceEligible,false);
 const replay=await once.call(),reopened=await replay.json() as NextRecognitionPublicationReply;
 assert.equal(replay.status,200,JSON.stringify(reopened));assert.deepEqual(reopened.answer,answer);
 assert.equal(reopened.result.replayed,true);assert.equal(await messages(offered.id),1);
 assert.equal(stageDeliveries.get(offered.id),1);assert.equal(once.quotes.n,1);assert.equal(once.sends.length,1);
 assert.deepEqual(await depositIntentHold(offered.id),[{state:'settled',settled_atoms:'0',reported_input_tokens:0,reported_output_tokens:0}]);
 assert.deepEqual((await pg.owner.query('SELECT input_tokens,output_tokens FROM commerce.analyzer_usage WHERE request_id=$1',[offered.id])).rows,
  [{input_tokens:0,output_tokens:0}]);
 await depositIntentNoLineage(offered.id);
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),before);
});

test('question-first deposit intent TCP: changed values and unknown tail cannot become execution',async t=>{
 const actor=await depositIntentTestActor('question-first-declines'),before=await financeHash(actor.user),legacy=legacyCalls;
 for(const [text,output,sent] of [
  [questionFirstDeposit,{tasks:[{...questionFirstDepositWire,
    parameters:{...questionFirstDepositWire.parameters,'deposit.months':'12 месяцев'}}]},1],
  [questionFirstDeposit+' И открой вклад.',{tasks:[questionFirstDepositWire]},0],
  [questionFirstDeposit.replace('15% годовых','15% годовых?'),{tasks:[questionFirstDepositWire]},0],
 ] as const){
  const body=await request(local,text,actor.cookie,actor.generation);
  const channel=await depositIntentSocket(t,actor,body,output);
  const response=await channel.call(),{answer,result}=await response.json() as NextRecognitionPublicationReply;
  assert.equal(response.status,200,JSON.stringify({answer,result}));
  assert.equal(answer.mode,'unavailable');assert.equal(answer.calculation,undefined);
  assert.equal(result.planDigest,null);assert.equal(result.understandingCalls,sent);
  assert.equal(channel.sends.length,sent);assert.equal(channel.quotes.n,sent);
  assert.equal(observedStages.has(body.id),false);await depositIntentNoLineage(body.id);
  if(!sent)assert.equal(await reservations(body.id),0);
  else assert.deepEqual(await depositIntentHold(body.id),[{state:'settled',settled_atoms:'0',reported_input_tokens:0,reported_output_tokens:0}]);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
 }
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),before);
});

test('question-first deposit intent TCP: durable UNKNOWN refuses a second preflight or completion',async t=>{
 const actor=await depositIntentTestActor('question-first-unknown'),before=await financeHash(actor.user),legacy=legacyCalls;
 const uncertain=await request(local,questionFirstDeposit,actor.cookie,actor.generation);
 const unknown=await depositIntentSocket(t,actor,uncertain,{tasks:[questionFirstDepositWire]},{
  async onSend(){throw new Error('test delivery not confirmed after the guarded send');},
 });
 for(let i=0;i<2;i++){
  const response=await unknown.call();
  assert.equal(response.status,409);
  const error=await response.json();
  assert.match(JSON.stringify(error),/ASSISTANT_DELIVERY_UNKNOWN/u);assert.ok(!error.answer);
 }
 assert.equal(unknown.sends.length,1);
 assert.equal(unknown.quotes.n,1,'an ambiguous durable attempt also forbids quoting/counting it a second time');
 assert.equal(await messages(uncertain.id),0);
 assert.deepEqual(await depositIntentHold(uncertain.id),[{state:'unknown',settled_atoms:null,reported_input_tokens:null,reported_output_tokens:null}]);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[uncertain.id]),0);
 assert.equal(observedStages.has(uncertain.id),false);
 assert.equal(legacyCalls,legacy);assert.equal(await financeHash(actor.user),before);
});

const monthlyBudgetTable=(owner:string)=>within(owner,async db=>(await db.query(
 'SELECT limit_atoms::text,spent_atoms::text,reserved_atoms::text FROM commerce.ai_user_budget ORDER BY period_start')).rows);
const availableMoneyAtoms=(owner:string)=>within(owner,async db=>(await db.query(
 'SELECT base_remaining::text,purchased_remaining::text FROM commerce.finance_customer_allowance()')).rows[0]);
const ownerLedgerSummary=(owner:string)=>within(owner,async db=>(await db.query(
 `SELECT step,coalesce(sum(settled_atoms),0)::text AS spent,
  coalesce(sum(reserved_atoms) FILTER(WHERE state IN('reserved','unknown')),0)::text AS held
  FROM commerce.ai_cost_reservation GROUP BY step ORDER BY step`)).rows);
const exactRub=(atoms:bigint)=>`${atoms/rubAtoms}.${String(atoms%rubAtoms).padStart(9,'0')}`;
async function currentFixtureShadowMonth(a:string,b:string){
 const {rows:[window]}=await pg.owner.query<Readonly<{month:string;timezone:string;startInclusive:string;endExclusive:string}>>(`
  WITH zones(timezone,first) AS (VALUES ('UTC',1),('Europe/Moscow',2)), candidates AS (
   SELECT z.*,date_trunc('month',min(c.created_at) AT TIME ZONE z.timezone) AS span
   FROM zones z CROSS JOIN commerce.ai_cost_reservation c WHERE c.user_id IN($1,$2)
   GROUP BY z.timezone,z.first
   HAVING date_trunc('month',min(c.created_at) AT TIME ZONE z.timezone)=date_trunc('month',max(c.created_at) AT TIME ZONE z.timezone)
  )
  SELECT to_char(span,'YYYY-MM') AS month,timezone,
    to_char((span AT TIME ZONE timezone) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') AS "startInclusive",
    to_char(((span+interval '1 month') AT TIME ZONE timezone) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS".000Z"') AS "endExclusive"
  FROM candidates ORDER BY first LIMIT 1`,[a,b]);
 assert.ok(window,'short synthetic run must fit at least one of the explicit fixture calendars');
 return {version:customerCostShadowMonthVersion,...window};
}
async function observeActiveCostShadow(owner:string,window:Awaited<ReturnType<typeof currentFixtureShadowMonth>>){
 const db=await pg.finance.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await db.query("SELECT set_config('app.user_id',$1,true)",[owner]);
  return await inspectCustomerCostShadow(db,owner,window);
 }finally{await db.query('ROLLBACK');db.release();}
}


// Provision previous usage in isolated Postgres via the real reserve/settle
// functions, with a calibration-only fixture tariff so even one atom is exact.
async function seedPeriodCost(actor:DepositIntentActor,atoms:bigint,step:'assistant_0'|'classification'){
 const provider=actor.realm.assistantProvider!,id=randomUUID(),fingerprint='a'.repeat(64);
 const inputTokens=10000,modelVersion=provider.model.bound.modelVersion;
 const policy={...provider.policy,price:{version:'synthetic-exact-prior-cost-1',currency:'RUB' as const,
  inputRubPerMillion:exactRub(atoms*100n),outputRubPerMillion:'1'}};
 const bound={inputTokens,outputTokens:0,modelVersion};
 assert.equal(tokenCost(policy.price,inputTokens,0),atoms);
 await within(actor.user,async db=>{
  const cycle=await analyzerCycle(db,actor.user);
  const scope={anchorExact:cycle.anchorExact,periodExact:cycle.startExact};
  if(step==='assistant_0'){
   await reserveAssistantCall(db,actor.user,id,0,fingerprint,bound,scope,provider,'cashneuro-analyzer-next/1',policy,true);
   assert.equal(await settleAssistantCall(db,actor.user,id,0,bound),false);
  }else{
   await db.query(
    `INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,anchor_at,period_start,usage_state)
    VALUES($1,$2,'classification',$3,'sent','cashneuro-classification/1',$4,$5,$6,'not_sent')`,
    [actor.user,id,fingerprint,modelVersion,scope.anchorExact,scope.periodExact]);
   await reserveCost(db,{userId:actor.user,requestId:id,step,anchorAt:scope.anchorExact,periodStart:scope.periodExact},policy,bound,true);
   assert.equal(await settleCost(db,actor.user,id,step,bound),false);
   await db.query("UPDATE commerce.analyzer_request SET state='completed' WHERE user_id=$1 AND request_id=$2 AND step='classification'",[actor.user,id]);
  }
 });
 return id;
}

test('recognition customer money boundary TCP: exact owner allowance, one-atom refusal, complete hold and zero-cost local/replay',async t=>{
 const shared=fixtureProvider('test/recognition-deposit-intent/exact-owner-money','300');
 const withProject=(actor:DepositIntentActor)=>({...actor,realm:{...actor.realm,assistantProvider:shared}});
 // Pin this synthetic allowance to yesterday noon Moscow with exact
 // microseconds, distinct from any calendar midnight. A second paid slot
 // allows evaluating the real SQL boundary without changing any clock.
 const {anchor}=(await pg.owner.query(`SELECT ((date_trunc('day',clock_timestamp() AT TIME ZONE 'Europe/Moscow')
  -interval '12 hours'+interval '123 microseconds') AT TIME ZONE 'Europe/Moscow')::text AS anchor`)).rows[0];
 const a=withProject(await depositIntentTestActor('cost-owner-a',{anchor,months:2}));
 const b=withProject(await depositIntentTestActor('cost-owner-b',{anchor,months:2}));
 const before=await Promise.all([financeHash(a.user),financeHash(b.user)]),legacy=legacyCalls;
 const inTokens=3000,outTokens=200,quote=tokenCost(shared.policy.price,inTokens,outTokens);
 const unknownQuote=tokenCost(shared.policy.price,inTokens-1,outTokens);
 const usedA=baseMonthlyCost-quote,usedB=usedA+1n;
 assert.ok(unknownQuote<quote-1n);
 await seedPeriodCost(a,usedA,'assistant_0');
 const bReceipt=await seedPeriodCost(b,usedB,'assistant_0');
 assert.deepEqual(await availableMoneyAtoms(a.user),{base_remaining:String(quote),purchased_remaining:'0'});
 assert.deepEqual(await availableMoneyAtoms(b.user),{base_remaining:String(quote-1n),purchased_remaining:'0'});
 assert.equal((await within(a.user,db=>db.query('SELECT 1 FROM commerce.ai_cost_reservation WHERE request_id=$1',[bReceipt]))).rowCount,0);

 const first=await request(local,depositIntentQuestion,a.cookie,a.generation);
 const accepted=await depositIntentSocket(t,a,first,{tasks:[depositIntentWire]},{usage:{input:inTokens,output:outTokens}});
 const full=await accepted.call(),response=await full.json() as NextRecognitionPublicationReply;
 assert.equal(full.status,200,JSON.stringify(response));assert.equal(response.result.understandingCalls,1);
 assert.equal(response.answer.calculation?.kind,'deposit');assert.equal(accepted.sends.length,1);assert.equal(accepted.quotes.n,1);
 const pricedReceipt=await pg.owner.query(
  'SELECT reserved_atoms::text,settled_atoms::text,state,quoted_input_tokens,quoted_output_tokens FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2',
  [a.user,first.id]);
 assert.deepEqual(pricedReceipt.rows,[{reserved_atoms:String(quote),settled_atoms:String(quote),state:'settled',quoted_input_tokens:inTokens,quoted_output_tokens:outTokens}]);
 assert.deepEqual(await monthlyBudgetTable(a.user),[{limit_atoms:String(baseMonthlyCost),spent_atoms:String(baseMonthlyCost),reserved_atoms:'0'}]);
 assert.deepEqual(await availableMoneyAtoms(a.user),{base_remaining:'0',purchased_remaining:'0'});
 const doneAgain=await accepted.call(),sameAnswer=await doneAgain.json() as NextRecognitionPublicationReply;
 assert.equal(doneAgain.status,200);assert.equal(sameAnswer.result.replayed,true);assert.deepEqual(sameAnswer.answer,response.answer);
 assert.equal(accepted.sends.length,1);assert.equal(accepted.quotes.n,1);assert.equal(await messages(first.id),1);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',[a.user,first.id]),1);

 // Current approved allowance excludes system-funded classification; do not
 // present a green Assistant boundary as a combined all-AI ceiling.
 const classification=rubAmount('1');
 await seedPeriodCost(a,classification,'classification');
 assert.deepEqual(await ownerLedgerSummary(a.user),[
  {step:'assistant_0',spent:String(baseMonthlyCost),held:'0'},
  {step:'classification',spent:String(classification),held:'0'},
 ]);
 assert.deepEqual(await availableMoneyAtoms(a.user),{base_remaining:'0',purchased_remaining:'0'});
 const roll=await pg.owner.query(`WITH current_slot AS (
   SELECT * FROM commerce.customer_allowance_usage($1,clock_timestamp())
  ), probes AS (
   SELECT 0 AS i,period_end-interval '1 microsecond' AS at FROM current_slot
   UNION ALL SELECT 1,period_end FROM current_slot)
  SELECT i,b.quota,b.base_remaining::text,b.period_start::text,b.period_end::text
  FROM probes CROSS JOIN LATERAL commerce.customer_allowance_usage($1,probes.at) b ORDER BY i`,[a.user]);
 assert.deepEqual(roll.rows.map(({i,quota,base_remaining})=>({i,quota,base_remaining})),[
  {i:0,quota:10000,base_remaining:'0'},{i:1,quota:10000,base_remaining:String(baseMonthlyCost)},
 ]);
 assert.equal(roll.rows[0].period_end,roll.rows[1].period_start);
 // The billing boundary is the paid allowance anchor, not calendar midnight.
 assert.equal((await pg.owner.query(`SELECT $1::timestamptz=(date_trunc('month',$1::timestamptz
  AT TIME ZONE 'Europe/Moscow') AT TIME ZONE 'Europe/Moscow') AS calendar`,[roll.rows[0].period_end])).rows[0].calendar,false);

 const blocked=await request(local,depositIntentQuestion,b.cookie,b.generation);
 const edge=await depositIntentSocket(t,b,blocked,{tasks:[depositIntentWire]},{usage:{input:inTokens,output:outTokens}});
 const denied=await edge.call(),unavailable=await denied.json() as NextRecognitionPublicationReply;
 assert.equal(denied.status,200,JSON.stringify(unavailable));assert.equal(unavailable.result.status,'planless');
 assert.equal(unavailable.result.understandingCalls,0);assert.equal(unavailable.answer.calculation,undefined);
 assert.equal(edge.quotes.n,1);assert.equal(edge.sends.length,0);assert.equal(await reservations(blocked.id),0);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2',[b.user,blocked.id]),0);
 assert.deepEqual(await availableMoneyAtoms(b.user),{base_remaining:String(quote-1n),purchased_remaining:'0'});

 const pending=await request(local,depositIntentQuestion,b.cookie,b.generation);
 const lost=await depositIntentSocket(t,b,pending,{tasks:[depositIntentWire]},{inputBound:inTokens-1,
  onSend:async()=>{throw new Error('test delivery not confirmed after the guarded send');}});
 for(let i=0;i<2;i++){
  const attempt=await lost.call();
  assert.equal(attempt.status,409);assert.match(JSON.stringify(await attempt.json()),/ASSISTANT_DELIVERY_UNKNOWN/u);
 }
 assert.equal(lost.sends.length,1);assert.equal(lost.quotes.n,1);assert.equal(await messages(pending.id),0);
 assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2',[b.user,pending.id]),0);
 assert.deepEqual((await pg.owner.query('SELECT state,reserved_atoms::text,settled_atoms::text FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2',
  [b.user,pending.id])).rows,[{state:'unknown',reserved_atoms:String(unknownQuote),settled_atoms:null}]);
 assert.deepEqual(await monthlyBudgetTable(b.user),[{limit_atoms:String(baseMonthlyCost),spent_atoms:String(usedB),reserved_atoms:String(unknownQuote)}]);
 assert.deepEqual(await availableMoneyAtoms(b.user),{base_remaining:String(quote-1n-unknownQuote),purchased_remaining:'0'});
 assert.deepEqual(await availableMoneyAtoms(a.user),{base_remaining:'0',purchased_remaining:'0'});

 // Keep the new read observer outside application routing. The window is an
 // explicit fixture calendar, not a policy selected from a user profile.
 const calendar=await currentFixtureShadowMonth(a.user,b.user);
 const shadowA=await observeActiveCostShadow(a.user,calendar),shadowB=await observeActiveCostShadow(b.user,calendar);
 assert.ok(shadowA.status==='OBSERVED_LEDGER_NOT_POLICY'&&shadowB.status==='OBSERVED_LEDGER_NOT_POLICY',JSON.stringify({shadowA,shadowB}));
 assert.equal(shadowA.combined.chargedAtoms,String(baseMonthlyCost+classification));
 assert.equal(shadowA.combined.aboveReferenceCharged,true);assert.equal(shadowA.customerEntitlement.baseRemainingAtoms,'0');
 assert.equal(shadowB.combined.chargedAtoms,String(usedB));assert.equal(shadowB.combined.unknownHeldAtoms,String(unknownQuote));
 assert.equal(shadowB.combined.reservedAtoms,'0');assert.equal(shadowB.combined.hasUnresolvedHolds,true);
 assert.equal(shadowB.customerEntitlement.baseRemainingAtoms,String(quote-1n-unknownQuote));

 // Even at/exact by owner and with a project hold, a proved local route
 // does not enter a quote, commercial claim, reservation or usage.
 for(const actor of [a,b]){
  const body=await request(local,'Рассчитай '+depositIntentTerms+'.',actor.cookie,actor.generation);
  const socket=await depositIntentSocket(t,actor,body,{tasks:[depositIntentWire]});
  const ready=await socket.call(),localReply=await ready.json() as NextRecognitionPublicationReply;
  assert.equal(ready.status,200,JSON.stringify(localReply));assert.equal(localReply.answer.mode,'deterministic');
  assert.equal(localReply.result.understandingCalls,0);assert.equal(socket.quotes.n,0);assert.equal(socket.sends.length,0);
  assert.equal(await reservations(body.id),0);
  for(const name of ['commerce.analyzer_request','commerce.analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM '+name+' WHERE user_id=$1 AND request_id=$2',[actor.user,body.id]),0);
 }
 assert.deepEqual((await pg.owner.query('SELECT spent_atoms::text,reserved_atoms::text FROM commerce.ai_project_budget WHERE project_id=$1',
  [shared.policy.projectId])).rows,[{spent_atoms:String(baseMonthlyCost+usedB+classification),reserved_atoms:String(unknownQuote)}]);
 const priorStill=await accepted.call(),lostStill=await lost.call();
 assert.equal(priorStill.status,200);assert.equal((await priorStill.json()).result.replayed,true);
 assert.equal(lostStill.status,409);assert.match(JSON.stringify(await lostStill.json()),/ASSISTANT_DELIVERY_UNKNOWN/u);
 assert.equal(accepted.quotes.n,1);assert.equal(accepted.sends.length,1);assert.equal(lost.quotes.n,1);assert.equal(lost.sends.length,1);
 assert.deepEqual(await observeActiveCostShadow(a.user,calendar),shadowA);
 assert.deepEqual(await observeActiveCostShadow(b.user,calendar),shadowB);

 assert.deepEqual(await Promise.all([financeHash(a.user),financeHash(b.user)]),before);assert.equal(legacyCalls,legacy);
});

test('public glossary route executes original one-term definitions locally on an empty workspace',async()=>{
  const actorId='glossary-empty', seeded=await seedHttpActor(actorId,undefined,true,true);
  const cookie=await signIn(actorId);
  const server=await createServer({...config,analyzerNextEmails:[actorId+'@example.test']},
    createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const read=(name:string)=>JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+name+'.json',import.meta.url),'utf8')) as {
    scenarios:{id:string;turns:{text:string;checks:{path:string;op:string;value?:string}[]}[]}[] };
  const scenarios=[
    ...read('empty-context-and-explanations').scenarios.filter(x=>/^concept-(annuity|capitalization)-/u.test(x.id)),
    ...read('empty-calculators-and-routes').scenarios.filter(x=>/-definition$/u.test(x.id)),
  ];
  const pool=pg.finance, checkout=pool.connect;
  let ledgerReads=0;
  // Observe the actual HTTP role's SQL, not just result dependency counts.
  // Existing auth/alias catalog queries are allowed; no operation/statement
  // rows or ledger-data execution are needed for a public definition. The
  // C10 owner/message-key dependency bookkeeping is not a ledger data read.
  pool.connect=((...args:unknown[])=>args.length?Reflect.apply(checkout,pool,args):(async()=>{
    const client=await (checkout as ()=>Promise<PoolClient>).call(pool),query=client.query,release=client.release;
    client.query=((first:unknown,...rest:unknown[])=>{
      const text=typeof first==='string'?first:first&&typeof first==='object'&&Object.hasOwn(first,'text')
        ?String((first as {text:unknown}).text):'';
      const receiptOnly=/^SELECT d\.file_id FROM finance\.analyzer_statement_dependency d\s/iu.test(text.trim())&&
        text.includes('WHERE d.user_id=$1 AND d.message_id=$2');
      if(!receiptOnly&&/\b(?:FROM|JOIN)\s+finance\.(?:transaction|transaction_part|ingestion_file|ingestion_batch)\b/iu.test(text))
        ledgerReads++;
      return Reflect.apply(query,client,[first,...rest]);
    }) as PoolClient['query'];
    client.release=((...a:unknown[])=>{client.query=query;client.release=release;return Reflect.apply(release,client,a);}) as PoolClient['release'];
    return client;
  })()) as typeof pool.connect;
  try{
    assert.equal(scenarios.length,11);
    assert.equal(await count('SELECT count(*) AS n FROM finance.transaction WHERE user_id=$1',[actorId]),0);
    for(const entry of scenarios)for(const t of entry.turns){
      const body=await request(server,t.text,cookie,seeded.generation);
      const response=await route(server,body,cookie);
      assert.equal(response.statusCode,200,response.body);
      const {answer,result}=response.json();
      assert.equal(result.status,'ok',entry.id);
      assert.equal(answer.mode,'deterministic',entry.id);
      assert.equal(result.understandingCalls,0,entry.id);
      assert.equal(await reservations(body.id),0);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
      const stages=observedStages.get(body.id);
      const plan=stages?.find(x=>x.stage==='compiled_plan');
      assert.equal(plan?.nodes[0]?.action,'explain');
      assert.deepEqual(plan?.plan.outputs,[{ref:'definition',output:'result.display'}]);
      assert.deepEqual(plan?.bindings,[]);
      for(const check of t.checks){
        const field=check.path.split('.').at(-1)!;
        if(check.op==='contains')assert.ok(String(answer[field]).includes(check.value!),entry.id+':'+field);
        else if(check.op==='absent')assert.equal(answer[field],undefined,entry.id+':'+field);
        else assert.fail('Unexpected original glossary check: '+check.op);
      }
    }
    const unsupported=await request(server,'Термин: капитализация. О чём тут вообще речь?',cookie,seeded.generation);
    const open=await route(server,unsupported,cookie);
    assert.equal(open.statusCode,200,open.body);
    assert.equal(open.json().result.planDigest,null,'no configured model does not assert an interpretation');
    assert.equal(open.json().result.understandingCalls,0);
    assert.equal(await reservations(unsupported.id),0);
    assert.equal(await count('SELECT count(*) AS n FROM finance.transaction WHERE user_id=$1',[actorId]),0);
    assert.equal(ledgerReads,0);
  }finally{pool.connect=checkout;await server.close();}
});

test('public glossary natural parser receives one public term and exact safe inquiry, never PII or finance rows',async()=>{
  const user='glossary-model', seeded=await seedHttpActor(user,undefined,true,true);
  const cookie=await signIn(user), before=await financeHash(user), legacyBefore=legacyCalls;
  let calls=0,counts=0,replace:(text:string)=>unknown;
  const configOnly={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/recognition-http-glossary')};
  const server=await createServer(configOnly,createRecognitionHttpTestRuntime({
    certificate:certificate(),
    async countTokens(_body,wireDigest,active){
      counts++;
      return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
    },
    async complete(body){
      calls++;
      const send=JSON.parse(body), userFrame=JSON.parse(send.messages[1].content);
      assert.equal(send.messages.length,2);
      assert.equal(send.n,1);
      assert.deepEqual(Object.keys(userFrame).sort(),['context','original','registry']);
      assert.deepEqual(Object.keys(userFrame.registry.signatures),['family:explanation']);
      assert.equal(userFrame.context.length,1);
      assert.deepEqual(Object.keys(userFrame.context[0]).sort(),['allowedIntent','glossaryVersion','kind','term']);
      assert.equal(userFrame.context[0].kind,'public_glossary_term');
      if(userFrame.original==='Термин: аннуитетный платёж. О чём тут вообще речь?'){
        const {attributePublicProbeBytes,supportedGlossaryProbe}=await import('../src/analyzer-recognition-probe-retention.ts');
        const reference=supportedGlossaryProbe(98304,false);assert.equal(reference.status,'SUPPORTED_GLOSSARY_BODY_ONLY');
        // Fixture provider has a different model ID: only the fixed framing
        // changes. Every actual data component must match the neutral preflight.
        const observed=attributePublicProbeBytes(body),expected=reference.byteBreakdown!;
        for(const k of ['protocolAndPrompt','schemaWithLabel','originalBeyondEmpty','registryBeyondEmptyObject','contextBeyondEmptyArray'] as const)
          assert.equal(observed[k],expected[k]);
        assert.equal(observed.total-observed.fixedEnvelope,expected.total-expected.fixedEnvelope);
      }
      assert.ok(['аннуитетный платеж','капитализация'].includes(userFrame.context[0].term));
      assert.doesNotMatch(JSON.stringify(userFrame),/7700000|finance\.transaction|ownerId|basisDigest|definitionDigest|user@example\.test/u);
      return Response.json({model:certificate().model,
        choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(replace(userFrame.original))}}],
        usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
    },
  },undefined,rememberStages));
  const noModel=await createServer(configOnly,createRecognitionHttpTestRuntime());
  const once=(q:string)=>request(server,q,cookie,seeded.generation);
  const task=(text:string)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
  replace=text=>({tasks:[task(text)]});
  try{
    const direct=await once('Что такое аннуитетный платёж?'), base=await route(server,direct,cookie);
    assert.equal(base.statusCode,200,base.body);
    assert.equal(base.json().result.understandingCalls,0);
    assert.equal(calls,0);assert.equal(counts,0);
    for(const text of ['Термин: аннуитетный платёж. О чём тут вообще речь?','Капитализация — какой смысл скрывается за этим словом?']){
      // A genuine natural-meaning lane: local grammar proves the one public
      // term, not its speech act. No certificate means no invented definition.
      const unsent=await request(noModel,text,cookie,seeded.generation);
      const localOnly=await route(noModel,unsent,cookie);
      assert.equal(localOnly.statusCode,200,localOnly.body);
      assert.equal(localOnly.json().answer.mode,'unavailable');
      assert.equal(localOnly.json().result.understandingCalls,0);
      assert.equal(localOnly.json().result.planDigest,null);
      assert.equal(await reservations(unsent.id),0);
      const body=await once(text), response=await route(server,body,cookie);
      assert.equal(response.statusCode,200,response.body);
      const {answer,result}=response.json();
      assert.equal(result.status,'ok');
      assert.equal(answer.mode,'ai');
      assert.match(answer.text,/^Понял это как вопрос о значении термина\. (?:Аннуитетный|Капитализация)/u);
      assert.equal(result.understandingCalls,1);
      assert.equal(await reservations(body.id),1);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
      assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
      for(const field of ['calculation','query','report','result','proposal','sources'])assert.equal(answer[field],undefined);
      const stages=observedStages.get(body.id);
      assert.deepEqual(stages?.map(s=>s.stage),['verified_model_glossary','compiled_plan','coordinator_trace']);
      const observed=stages?.find(s=>s.stage==='verified_model_glossary');
      assert.equal(observed?.sourceProof.node.proof,'model_only');
      assert.deepEqual(observed?.sourceProof.expectedTask,task(text));
      assert.deepEqual((await route(server,body,cookie)).json().answer,answer);
      assert.equal(stageDeliveries.get(body.id),1);
    }
    assert.equal(calls,2);assert.equal(counts,2);
    const text='Термин: аннуитетный платёж. О чём тут речь?';
    for(const tamper of [
      {tasks:[task('Термин: аннуитетный платёж. О чём тут вообще речь?')]},
      {tasks:[task('Термин: капитализация. О чём речь?')]},
      {tasks:[{...task(text),parameters:{financial_question:text,definition:'injected text'}}]},
      {tasks:[{...task(text),action:'propose_change'}]},
    ]){
      replace=()=>tamper;
      const body=await once(text), refused=await route(server,body,cookie);
      assert.equal(refused.statusCode,200,refused.body);
      assert.equal(refused.json().result.understandingCalls,1);
      assert.equal(refused.json().result.planDigest,null);
      assert.equal(refused.json().answer.mode,'unavailable');
      assert.equal(observedStages.has(body.id),false);
      const replay=await route(server,body,cookie);
      assert.equal(replay.json().result.replayed,true);
      assert.deepEqual(replay.json().answer,refused.json().answer);
      assert.doesNotMatch(refused.body,/injected text/u);
    }
    for(const invalid of ['Термин: капитализация. О чём речь, Сергей Петров?',
      'Термин: капитализация. О чём речь? Мой email: user@example.test',
      'Термин: аннуитетный платёж. Рассчитай мой кредит 12000 рублей',
      'Термин: аннуитетный платёж. Что выгоднее для моего кредита?',
      'Термин: аннуитет и капитализация. О чём речь?']){
      const body=await once(invalid), denied=await route(server,body,cookie);
      assert.ok([200,409].includes(denied.statusCode),denied.body);
      if(denied.statusCode===200)assert.equal(denied.json().result.planDigest,null);
      assert.equal(await reservations(body.id),0);
    }
    assert.equal(calls,6);assert.equal(counts,6);
    assert.equal(legacyCalls,legacyBefore);
    assert.equal(await financeHash(user),before);
  }finally{await server.close();await noModel.close();}
});

test('S02 sums only earned ledger income in a closed owner-period summary, never all account credits or an assumed bank',async t=>{
  const user='owner-income-s02',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const before=await financeHash(user),q='Какие у меня доходы за октябрь 2026?';
  const ask=(text:string)=>request(server,text,cookie,owner.generation);
  const b=await ask(q),r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'partial');
  assert.equal(v.answer.query.metric,'income');assert.equal(v.answer.query.grouping,'none');assert.equal(v.answer.analysis.sum,'4530000');
  assert.match(v.answer.text,/Общая сумма доходов/u);assert.match(v.answer.text,/Полнота выписок не подтверждена/u);
  const sel=observedStages.get(b.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
  assert.ok(sel);assert.deepEqual(sel.operationIds,[owner.seeded.get(5)!,owner.seeded.get(9)!].sort());
  assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);assert.equal((await route(server,b,cookie)).json().result.replayed,true);
  assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
  const nov=await route(server,nextTurn(b,'А за ноябрь?'),cookie);assert.equal(nov.statusCode,200,nov.body);
  const nv=nov.json();assert.equal(nv.result.status,'partial',nov.body);assert.equal(nv.answer.analysis.value,'4700000');
  assert.equal(nv.answer.followUp,true);assert.equal(nv.result.understandingCalls,0);assert.ok(!nv.answer.proposal);
  const scoped=await ask('Доходы по Т-Банку за октябрь 2026');const income=await route(server,scoped,cookie);
  assert.equal(income.json().answer.query.filter.bankId,'tbank');
  const held=await route(server,nextTurn(scoped,q),cookie);
  assert.equal(held.json().answer.analysis,undefined);assert.equal(held.json().result.planDigest,null);
  assert.equal(await financeHash(user),before);
});

test('SD03 starts a fresh explicit metric and period only after an unscoped signed report, with no inherited amount or widened bank',async t=>{
  const user='owner-ledger-sd03',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const before=await financeHash(user),q='Теперь расходы за октябрь 2026';
  const ask=(text:string)=>request(server,text,cookie,owner.generation);
  const start=await ask('Какие у меня доходы за октябрь 2026?');
  assert.equal((await route(server,start,cookie)).json().answer.analysis.value,'4530000');
  const november=nextTurn(start,'А за ноябрь?'),income=(await route(server,november,cookie)).json();
  assert.equal(income.answer.analysis.value,'4700000');assert.equal(income.answer.followUp,true);
  const october=nextTurn(november,q),reply=await route(server,october,cookie),r=reply.json();
  assert.equal(reply.statusCode,200,reply.body);assert.equal(r.result.status,'partial',reply.body);
  assert.equal(r.answer.analysis.value,'610000');assert.equal(r.answer.query.metric,'expenses');assert.equal(r.answer.query.grouping,'none');
  assert.equal(r.answer.query.filter.from,'2026-10-01');assert.equal(r.answer.query.filter.through,'2026-10-31');
  assert.equal(r.answer.followUp,undefined);assert.equal(r.answer.proposal,undefined);assert.equal(r.result.understandingCalls,0);
  assert.equal(await reservations(october.id),0);assert.match(r.answer.text,/Полнота выписок не подтверждена/u);
  const selected=observedStages.get(october.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
  assert.ok(selected);assert.deepEqual(selected.operationIds,[1,2,3,4,8].map(i=>owner.seeded.get(i)!).sort());
  const proof=observedStages.get(october.id)?.find(stage=>stage.stage==='verified_local_semantic');
  assert.equal(proof?.mode,'fresh_ledger_metric');assert.equal(proof.semantic.tasks[0]!.context,undefined);
  assert.equal((await route(server,october,cookie)).json().result.replayed,true);assert.notEqual((await route(server,october,foreignCookie)).statusCode,200);
  const back=await route(server,nextTurn(october,'А теперь сумма доходов за ноябрь 2026 года'),cookie);
  assert.equal(back.json().answer.analysis.value,'4700000',back.body);assert.equal(back.json().answer.followUp,undefined);
  for(const source of ['Доходы по Т-Банку за октябрь 2026','Расходы по категориям за ноябрь 2026']){
    const b=await ask(source),original=await route(server,b,cookie);assert.ok(original.json().result.planDigest,original.body);
    const denied=await route(server,nextTurn(b,q),cookie);
    assert.equal(denied.json().result.planDigest,null,denied.body);assert.equal(denied.json().answer.analysis,undefined);
  }
  const orphan=await route(server,await ask(q),cookie);
  assert.equal(orphan.json().result.planDigest,null);assert.equal(orphan.json().answer.analysis,undefined);
  assert.equal(await financeHash(user),before);
});

test('S07/S08 physical credits and debits prove the signed operation filter, including own transfers and linked refunds',async t=>{
  const user='owner-physical-flow',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation),before=await financeHash(user);
  const observed=[
    ['Сколько всего поступило за октябрь 2026?','credit','5030000','2026-10-01','2026-10-31',[5,7,9]],
    ['Сколько всего списано за октябрь 2026?','debit','1110000','2026-10-01','2026-10-31',[1,2,3,4,6,8]],
    ['Какова сумма зачислений за ноябрь 2026?','credit','4740000','2026-11-01','2026-11-30',[13,14]],
    ['Посчитай сумму списаний с 1 по 3 декабря 2026','debit','180000','2026-12-01','2026-12-03',[18,19,20]],
  ] as const;
  for(const [q,side,value,from,through,ids] of observed){
   const b=await ask(q),r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'partial',r.body);
   assert.equal(v.answer.analysis.value,value);assert.equal(v.answer.analysis.count,ids.length);
   assert.deepEqual(v.answer.query.filter,{from,through,amountBasis:'signed_operation',...(side==='credit'?{amountFrom:'1'}:{amountThrough:'-1'})});
   assert.equal(v.answer.query.metric,'turnover');assert.equal(v.answer.query.grouping,'none');
   assert.equal(v.answer.proposal,undefined);assert.equal(v.answer.result,undefined);assert.equal(v.answer.widget,undefined);
   assert.match(v.answer.text,/включая переводы между своими счетами/u);assert.match(v.answer.text,/Полнота выписок не подтверждена/u);
   const selection=observedStages.get(b.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
   assert.ok(selection);assert.deepEqual(selection.operationIds,ids.map(i=>owner.seeded.get(i)!).sort());
   assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
   const replay=await route(server,b,cookie);assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
  }
  for(const q of ['Сколько поступило за январь 1999?','Сколько списано по Т-Банку за октябрь 2026?','Сколько поступило сегодня?']){
   const b=await ask(q),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().answer.analysis,undefined,r.body);assert.equal(r.json().result.understandingCalls,0);
  }
  const bank=await ask('Доходы по Т-Банку за октябрь 2026');
  assert.ok((await route(server,bank,cookie)).json().result.planDigest);
  const denied=await route(server,nextTurn(bank,observed[0][0]),cookie);assert.equal(denied.json().answer.analysis,undefined,denied.body);
  assert.equal(await financeHash(user),before);
  // Source day is October 31; this same instant belongs to Nov 1 in the
  // owner's Moscow calendar. There is no certified conversion at this boundary.
  await within(user,async db=>{
    const workspace=await financeView(db,user),date={precision:'instant' as const,instant:'2026-10-31T22:30:00.000Z',sourceOffsetMinutes:0};
    await acceptObservation(db,user,importEpoch(workspace),randomUUID(),null,{accountId:workspace.accounts[0]!.id,
      operationDate:date,postedDate:date,amountMinor:'250',currency:'RUB',merchantText:'Учебный календарь',
      description:'Пограничная дата',bankCategory:'Учебный тест',bankRefHmac:null,versions:{parser:'synthetic-physical',normalizer:'1',sanitizer:'1'}},'transfer_in');
  });
  const shifted=await route(server,await ask(observed[0][0]),cookie);
  assert.equal(shifted.statusCode,200,shifted.body);
  assert.equal(shifted.json().answer.analysis,undefined,shifted.body);
  assert.equal(shifted.json().result.understandingCalls,0);
});

test('S07/S08 exact physical movement and zero require the certified account window and lose authority on a cancelled statement',async t=>{
  const user='owner-exact-physical-flow',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const {files,operation}=await comparisonFixture('11','-7250','2023',true,user,'expense');
  const before=await financeHash(user),bodies=[];
  for(const [word,value,ids] of [['списано','7250',[operation]],['зачислено','0',[]]] as const){
   const b=await request(server,'Сколько всего '+word+' за ноябрь 2023?',cookie,owner.generation),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'ok',r.body);
   assert.equal(v.answer.analysis.value,value);assert.match(v.answer.text,/Сверено по известным счетам/u);
   const {evidence}=await seen(r,observedStages.get(b.id)),fact=evidence.execution!.outputs[0]!.outputs[0]!.fact;
   assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.amountBasis,'signed_operation');
   assert.equal(fact.provenance.fileDigest,recognitionDigest(files));
   const selection=observedStages.get(b.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
   assert.deepEqual(selection?.operationIds,ids);assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);
   bodies.push(b);
  }
  assert.equal(await financeHash(user),before);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
  for(const b of bodies)assert.equal((await route(server,b,cookie)).statusCode,409);
});

test('A01-04 shares one explicit completed calendar but validates gross and refunds as two separately scoped report sections',async t=>{
  const user='owner-shared-ledger-period',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const early=await within(user,db=>seedSyntheticPurchaseMonth(db,user,syntheticRecognitionCalendar(config.assistantProvider!),'03','all'));
  const before=await financeHash(user),q='Покажи валовые расходы и возвраты отдельно за ноябрь 2026';
  for(const [text,metrics,amounts,from,through,status] of [
   [q,['gross_expenses','refunds'],['780000','40000'],'2026-11-01','2026-11-30','partial'],
   ['Возвраты и расходы до возвратов в ноябре 2026',['refunds','gross_expenses'],['40000','780000'],'2026-11-01','2026-11-30','partial'],
   ['Покажи валовые расходы и возвраты отдельно за октябрь 2026',['gross_expenses','refunds'],['610000',undefined],'2026-10-01','2026-10-31','partial'],
   ['Рассчитай валовые расходы и возвраты за март 2024',['gross_expenses','refunds'],['120001','0'],'2024-03-01','2024-03-31','ok'],
  ] as const){
   const b=await ask(text),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,status,r.body);
   assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);assert.equal(v.answer.proposal,undefined);
   const parts=v.answer.report.sections;assert.equal(parts.length,2);assert.deepEqual(v.answer.report.facts,[]);
   for(const [i,p] of parts.entries()){
    if(amounts[i]===undefined){assert.equal(p.answer,undefined);assert.equal(p.error.code,'UNAVAILABLE');continue;}
    assert.equal(p.answer.query.metric,metrics[i]);assert.deepEqual(p.answer.query.filter,{from,through});
    assert.equal(p.answer.analysis.value,amounts[i]);assert.equal(p.answer.result,undefined);
    assert.equal(p.answer.widget,undefined);assert.equal(p.answer.proposal,undefined);
    if(status==='partial')assert.match(p.answer.text,/Полнота выписок не подтверждена/u);
   }
   const {evidence}=await seen(r,observedStages.get(b.id));
   assert.equal(evidence.plan?.bindings.length,0);assert.deepEqual(evidence.plan?.nodes.map(n=>n.parameters?.['analysis.metric']),metrics);
   for(const root of evidence.execution!.outputs){
    const f=root.outputs[0]!.fact;if(f.quality!=='unavailable')assert.equal(f.referenceEligible,false);
   }
   const corrupted=structuredClone(v.answer);delete corrupted.generation;delete corrupted.revision;delete corrupted.computedAt;
   assert.equal(verifiesRecognitionDisplayMetadata(corrupted,evidence.execution!),true);
   if(corrupted.report.sections[1].answer){
    const reused=corrupted.report.sections[0].answer.analysis.value;
    corrupted.report.sections[1].answer.analysis.value=reused;
    assert.equal(verifiesRecognitionDisplayMetadata(corrupted,evidence.execution!),false);
   }
   const replay=await route(server,b,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
   assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
   if(status==='ok'){
    assert.equal(await financeHash(user),before);
    await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,early.emptyFile]));
    assert.equal((await route(server,b,cookie)).statusCode,409);
   }
  }
  for(const text of ['Валовые расходы по Т-Банку и возвраты за ноябрь 2026','Валовые расходы и возвраты за ноябрь 2026 без такси',
   'Валовые расходы за октябрь 2026 и возвраты за ноябрь 2026','Валовые расходы и возвраты за декабрь 2027']){
   const b=await ask(text),r=await route(server,b,cookie);assert.equal(r.json().answer.report,undefined,r.body);
  }
  const bank=await ask('Доходы по Т-Банку за октябрь 2026');assert.ok((await route(server,bank,cookie)).json().result.planDigest);
  const deny=await route(server,nextTurn(bank,q),cookie);
  assert.equal(deny.json().answer.report,undefined,deny.body);
});

test('two explicitly bound purchase-statistic windows compare only confirmed operands and reauthorize both on replay',async t=>{
 const user='purchase-window-comparison',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation);
 const calendar=syntheticRecognitionCalendar(config.assistantProvider!);
 const march=await within(user,db=>seedSyntheticPurchaseMonth(db,user,calendar,'03','all','-120001'));
 const may=await within(user,db=>seedSyntheticPurchaseMonth(db,user,calendar,'05','all','-240004'));
 await seedEmptyCoverage('2024-01-01','2024-01-31',true,user);
 const baseline=await financeHash(user),models=[legacyCalls,mockCalls],
  exact=await ask('Сравни среднюю сумму покупок за март 2024 года и за май 2024 года');
 const observed=await beginLocalRecognitionHttpObservation(pg.owner,user,exact);
 const res=await route(server,exact,cookie),json=res.json();assert.equal(res.statusCode,200,res.body);
 assert.equal(json.result.status,'ok');assert.equal(json.result.understandingCalls,0);
 assert.deepEqual(json.answer.query.filter,{from:'2024-05-01',through:'2024-05-31',kind:'purchase'});
 assert.equal(json.answer.query.comparison,'custom');assert.deepEqual(json.answer.query.options.comparisonPeriod,{from:'2024-03-01',through:'2024-03-31'});
 assert.equal(json.answer.analysis.statistic,'mean');assert.equal(json.answer.analysis.value,'240004');assert.equal(json.answer.analysis.previousValue,'120001');
 assert.deepEqual(json.answer.analysis.comparison,{previousValue:'120001',difference:'120003'});
 for(const key of ['result','widget','proposal','report'])assert.equal(json.answer[key],undefined);
 for(const id of [march.transactionId,may.transactionId,...march.files,...may.files])assert.ok(!res.body.includes(id));
 const proof=await observed(res,observedStages.get(exact.id));assert.equal(proof.financialAfterHash,proof.financialBeforeHash);
 assert.deepEqual(proof.evidence.plan?.bindings,[]);assert.deepEqual(proof.evidence.plan?.nodes.map(n=>n.operation),['mean','mean']);
 const {purchaseComparisonManifestMatches}=await import('../src/analyzer-recognition-joint-purchases.ts');
 const stored=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,exact.id])).rows[0].receipt.result;
 assert.equal(stored.ledgerWindows.length,2);assert.equal(purchaseComparisonManifestMatches(stored.staged.execution,stored.ledgerWindows),true);
 assert.equal(purchaseComparisonManifestMatches(stored.staged.execution,stored.ledgerWindows.map((m:Record<string,unknown>,i:number)=>i===0?{...m,digest:'0'.repeat(64)}:m)),false);
 const replay=await route(server,exact,cookie);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
 assert.deepEqual(replay.json().answer,json.answer);assert.notEqual((await route(server,exact,foreignCookie)).statusCode,200);
 const reverse=await route(server,await ask('Сопоставь медианную сумму покупки за март 2024 относительно мая 2024'),cookie);
 assert.equal(reverse.statusCode,200,reverse.body);assert.equal(reverse.json().result.status,'ok',reverse.body);
 assert.equal(reverse.json().answer.analysis.value,'120001');assert.equal(reverse.json().answer.analysis.previousValue,'240004');
 assert.deepEqual(reverse.json().answer.analysis.comparison,{previousValue:'240004',difference:'-120003'});
 const observedOnly=await ask('Сравни среднюю сумму покупки за октябрь 2026 и за ноябрь 2026');
 const partial=await route(server,observedOnly,cookie);assert.equal(partial.statusCode,200,partial.body);
 assert.equal(partial.json().result.status,'partial');assert.equal(partial.json().answer.analysis,undefined);
 assert.deepEqual(partial.json().answer.report.sections.map((s:{answer:{analysis:{value:string;comparison?:unknown}}})=>[s.answer.analysis.value,s.answer.analysis.comparison]),
  [['122000',undefined],['130000',undefined]]);
 assert.match(partial.json().answer.text,/Только по сохранённым покупкам/u);
 assert.deepEqual((await route(server,observedOnly,cookie)).json().answer,partial.json().answer);
 const empty=await ask('Сопоставь среднюю сумму покупок за январь 2024 относительно марта 2024');
 const half=await route(server,empty,cookie);assert.equal(half.statusCode,200,half.body);assert.equal(half.json().result.status,'partial',half.body);
 assert.equal(half.json().answer.analysis,undefined);
 assert.equal(half.json().answer.report.sections[0].answer.analysis.value,'120001');
 assert.equal(half.json().answer.report.sections[1].answer,undefined);assert.equal(half.json().answer.report.sections[1].error.text,'За этот период данных для показателя недостаточно.');
 for(const wrong of ['Сравни средний чек за октябрь и ноябрь 2026','Сравни средний чек за март 2024 и с 1 марта по 10 мая 2024',
  'Сравни средний чек за январь 2024 и за март 2024 только по Т-Банку','Сравни средний чек за октябрь 2026 и за декабрь 2027']){
  const r=await route(server,await ask(wrong),cookie);assert.equal(r.statusCode,200,r.body);assert.equal(r.json().result.planDigest,null,wrong);
 }
 assert.deepEqual([legacyCalls,mockCalls],models);assert.equal(await financeHash(user),baseline);assert.equal(await reservations(exact.id),0);
 // Revoke just one bank-file in the base certificate. The later exact leaf
 // still exists, but an old signed delta cannot be replayed as current.
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,march.emptyFile]));
 const stale=await route(server,exact,cookie);assert.equal(stale.statusCode,409,stale.body);assert.equal(stale.json().answer,undefined);
 const rerun=await route(server,await ask(exact.text),cookie);assert.equal(rerun.statusCode,200,rerun.body);
 assert.equal(rerun.json().result.status,'partial');assert.equal(rerun.json().answer.analysis,undefined);
});

test('explicit purchase expense contribution uses identical monetary sum, mean and median in two independently signed windows',async t=>{
 const user='owner-purchase-contribution-windows',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation),calendar=syntheticRecognitionCalendar(config.assistantProvider!);
 const march=await within(user,db=>seedSyntheticPurchaseMonth(db,user,calendar,'03','all','-120001',['-20001','-30001']));
 const may=await within(user,db=>seedSyntheticPurchaseMonth(db,user,calendar,'05','all','-240004',['-80003','-20007','-4444']));
 await seedEmptyCoverage('2024-01-01','2024-01-31',true,user);
 // The physical purchase remains -120001; only -100000 is a gross
 // included expense. No calculation below is allowed to use -120001.
 await within(user,async db=>{
  const w=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'components',
   id:march.transactionId,parts:[{type:'other',role:'expense',amountMinor:'-100000'},{type:'other',role:'neutral',amountMinor:'-20001'}]}});
  await commitFinance(db,user,{actionId});
  const updated=await financeView(db,user);
  const ignored=may.transactionIds[3]!;
  await editFinance(db,user,{actionId:randomUUID(),generation:updated.generation,revision:updated.revision,
   intent:{kind:'operation',id:ignored,patch:{analyticsOverride:'exclude'}}});
 });
 const before=await financeHash(user),models=[legacyCalls,mockCalls],saved=[];
 for(const [phrase,stat,a,b,delta] of [
  ['суммарный вклад покупок','sum','150002','340014','190012'],
  ['средний вклад покупки','mean','50001','113338','63337'],
  ['медианный вклад покупки','median','30001','80003','50002'],
 ] as const){
  const q=await ask('Сравни '+phrase+' в расходы до возвратов за март 2024 и за май 2024');
  const seen=await beginLocalRecognitionHttpObservation(pg.owner,user,q);
  const r=await route(server,q,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);
  assert.equal(v.result.status,'ok',r.body);assert.equal(v.result.understandingCalls,0);
  assert.equal(v.answer.analysis.statistic,stat);assert.equal(v.answer.analysis.unit,'money');assert.equal(v.answer.analysis.count,3);
  assert.equal(v.answer.analysis.value,b);assert.equal(v.answer.analysis.previousValue,a);
  assert.deepEqual(v.answer.analysis.comparison,{previousValue:a,difference:delta});
  assert.equal(v.answer.query.metric,'gross_expenses');assert.deepEqual(v.answer.query.filter,{from:'2024-05-01',through:'2024-05-31',kind:'purchase'});
  assert.deepEqual(v.answer.query.options.comparisonPeriod,{from:'2024-03-01',through:'2024-03-31'});
  assert.match(v.answer.text,/вклад.*в расходы до возвратов/iu);assert.match(v.answer.text,/не полная сумма операции/u);assert.doesNotMatch(v.answer.text,/%/u);
  for(const name of ['report','result','widget','proposal'])assert.equal(v.answer[name],undefined);
  for(const id of [...march.transactionIds,...may.transactionIds,...march.files,...may.files])assert.ok(!r.body.includes(id));
  const {evidence,financialBeforeHash,financialAfterHash}=await seen(r,observedStages.get(q.id));
  assert.equal(financialBeforeHash,financialAfterHash);
  assert.deepEqual(evidence.plan?.bindings,[]);assert.deepEqual(evidence.plan?.nodes.map(n=>n.operation),[stat,stat]);
  assert.deepEqual(evidence.execution?.metrics,{invocations:2,materializations:0});
  for(const fact of evidence.execution!.outputs.map(x=>x.outputs[0]!.fact)){
   assert.equal(fact.quality,'exact');if(fact.quality!=='exact')throw Error('EXPECTED_EXACT_CONTRIBUTION');
   assert.equal(fact.provenance.unit,'RUB');assert.equal(fact.provenance.amountBasis,'included_gross_expense_contribution');
   assert.equal(fact.referenceEligible,false);assert.equal(typeof fact.provenance.windowDigest,'string');
  }
  if(stat==='mean'){
   const forged=structuredClone(evidence.execution!) as unknown as {outputs:{outputs:{fact:{provenance:{amountBasis?:string}}}[]}[]};
   delete forged.outputs[1]!.outputs[0]!.fact.provenance.amountBasis;
   const answer={...v.answer};delete answer.generation;delete answer.revision;delete answer.computedAt;
   assert.equal(verifiesRecognitionDisplayMetadata(answer,forged as never),false,'never compare differing definitions');
  }
  const state=await call(server,'/finance/analyzer-state',{chatId:q.chatId},cookie);
  assert.equal(state.statusCode,200,state.body);
  assert.deepEqual(state.json().chats.find((c:{id:string})=>c.id===q.chatId).messages[0].answer,v.answer);
  const replay=await route(server,q,cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
  assert.notEqual((await route(server,q,foreignCookie)).statusCode,200);assert.equal(await reservations(q.id),0);saved.push(q);
 }
 const zero=await route(server,await ask('Сравни общий вклад покупок в расходы до возвратов за январь 2024 и за март 2024'),cookie);
 assert.equal(zero.statusCode,200,zero.body);assert.equal(zero.json().result.status,'ok',zero.body);
 assert.deepEqual(zero.json().answer.analysis.comparison,{previousValue:'0',difference:'150002'});
 assert.doesNotMatch(zero.json().answer.text,/%/u);
 const partial=await route(server,await ask('Сопоставь суммарный вклад покупок в расходы до возвратов за ноябрь 2026 относительно октября 2026'),cookie);
 assert.equal(partial.statusCode,200,partial.body);assert.equal(partial.json().result.status,'partial',partial.body);
 assert.equal(partial.json().answer.analysis,undefined);
 assert.deepEqual(partial.json().answer.report.sections.map((x:{answer:{analysis:{value:string}}})=>x.answer.analysis.value),['610000','780000']);
 assert.match(partial.json().answer.text,/Без подтверждённых значений за оба периода разница недоступна/u);
 for(const wrong of [
  'Сравни суммарный вклад покупок в расходы до возвратов за март 2024 и полную сумму покупок за май 2024',
  'Сравни медианный вклад покупки в расходы после возвратов за март 2024 и за май 2024',
  'Сравни суммарный вклад покупок в расходы до возвратов за март 2024 и за май 2024 без такси',
 ]){
  const rr=await route(server,await ask(wrong),cookie);assert.equal(rr.statusCode,200,rr.body);
  assert.equal(rr.json().result.planDigest,null,rr.body);
 }
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],models);
 calendar.forget(march.emptyFile);
 for(const q of saved){const rr=await route(server,q,cookie);assert.equal(rr.statusCode,409,rr.body);assert.equal(rr.json().answer,undefined);}
 assert.equal(await financeHash(user),before);
});

test('A01-05 count and mean independently resolve the identical observed purchase cohort or refuse both',async t=>{
  const user='joint-purchase-period-report',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const exact=await within(user,db=>seedSyntheticPurchaseMonth(db,user,syntheticRecognitionCalendar(config.assistantProvider!),'03','all'));
  await seedEmptyCoverage('2024-01-01','2024-01-31',true,user);
  const first='Сколько покупок я сделал и какова средняя сумма за октябрь 2026?',before=await financeHash(user),rows=[];
  for(const [text,values,status] of [
   [first,['5','122000'],'partial'],
   ['Сколько покупок я сделала и какова средняя сумма за ноябрь 2026?',['6','130000'],'partial'],
   ['Сколько покупок было и какова средняя сумма за март 2024?',['1','120001'],'ok'],
   ['Сколько покупок было и какова средняя сумма за январь 2024?',['0',undefined],'partial'],
  ] as const){
   const b=await ask(text),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,status,r.body);
   const [count,mean]=v.answer.report.sections;assert.equal(v.answer.report.sections.length,2);
   assert.equal(count.answer.query.metric,'operation_count');assert.equal(count.answer.query.filter.kind,'purchase');
   assert.equal(count.answer.analysis.value,values[0]);assert.equal(count.answer.analysis.unit,'count');
   if(values[1]===undefined){assert.equal(mean.answer,undefined);assert.equal(mean.error.code,'UNAVAILABLE');}
   else{
    assert.equal(mean.answer.query.metric,'gross_expenses');assert.deepEqual(mean.answer.query.filter,count.answer.query.filter);
    assert.equal(mean.answer.analysis.value,values[1]);assert.equal(mean.answer.analysis.statistic,'mean');
    assert.equal(count.answer.analysis.count,mean.answer.analysis.count);
    assert.match(mean.answer.text,/тех же покупок/u);
   }
   assert.deepEqual(v.answer.report.facts,[]);assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);
   const {evidence}=await seen(r,observedStages.get(b.id));
   assert.equal(evidence.plan?.bindings.length,0);assert.deepEqual(evidence.plan?.nodes.map(n=>n.operation),['sum','mean']);
   const [a,c]=evidence.execution!.outputs.map(x=>x.outputs[0]!.fact);
   assert.ok(a?.quality!=='unavailable');
   if(a&&c&&c.quality!=='unavailable'){
    assert.equal(a.provenance.contributorDigest,c.provenance.contributorDigest);
    assert.equal(a.referenceEligible,false);assert.equal(c.referenceEligible,false);
    const forged=structuredClone(evidence.execution!);
    const forgedMean=forged.outputs[1]!.outputs[0]!.fact;
    assert.ok(forgedMean.quality!=='unavailable');
    (forgedMean.provenance as Record<string,unknown>).contributorDigest='0'.repeat(64);
    const publicAnswer={...v.answer};delete publicAnswer.generation;delete publicAnswer.revision;delete publicAnswer.computedAt;
    assert.equal(verifiesRecognitionDisplayMetadata(publicAnswer,evidence.execution!),true);
    assert.equal(verifiesRecognitionDisplayMetadata(publicAnswer,forged),false);
   }
   assert.equal(v.answer.proposal,undefined);assert.ok(!r.body.includes(exact.transactionId));
   const replay=await route(server,b,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,v.answer);assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
   if(status==='ok')rows.push(b);
  }
  assert.equal(await financeHash(user),before);
  await within(user,async db=>{
    const f=await financeView(db,user);
    await editFinance(db,user,{actionId:randomUUID(),generation:f.generation,revision:f.revision,
      intent:{kind:'operation',id:owner.seeded.get(8)!,patch:{analyticsOverride:'exclude'}}});
  });
  const denied=await route(server,await ask(first),cookie);
  assert.equal(denied.statusCode,200,denied.body);assert.equal(denied.json().result.status,'unavailable',denied.body);
  assert.ok(denied.json().answer.report.sections.every((s:{answer?:unknown})=>s.answer===undefined));
  const distinctCount=await route(server,await ask('Количество покупок за октябрь 2026'),cookie);
  const distinctMean=await route(server,await ask('Средняя сумма покупок за октябрь 2026'),cookie);
  assert.equal(distinctCount.json().answer.analysis.value,'5',distinctCount.body);
  assert.equal(distinctMean.json().answer.analysis.value,'140000',distinctMean.body);
  for(const b of rows)assert.equal((await route(server,b,cookie)).statusCode,409);
});

test('weekday and weekend sections retain their disjoint native calendar counts, approved amounts and replay scopes',async t=>{
  const user='owner-weekpart-report',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const signed=await within(user,db=>seedSyntheticPurchaseMonth(db,user,syntheticRecognitionCalendar(config.assistantProvider!),'01','all'));
  const before=await financeHash(user),week=[1,2,3,4,5],end=[0,6],held=[];
  const base='Покажи расходы по будням и выходным за октябрь 2026';
  for(const [question,values,amounts,days,order,status] of [
   [base,['510000','100000'],['510000','100000'],[undefined,undefined],[week,end],'partial'],
   ['Разбей расходы по выходным и будням за октябрь 2026',['100000','510000'],['100000','510000'],[undefined,undefined],[end,week],'partial'],
   ['Сравни расходы в выходные и будни в среднем за день за октябрь 2026',['11111','23182'],['100000','510000'],[9,22],[end,week],'partial'],
   ['Покажи средние траты за день по будням и выходным, включая дни без покупок за ноябрь 2026',['34286','2222'],['720000','20000'],[21,9],[week,end],'partial'],
   ['Сопоставь средние расходы на календарный день в будни и в выходные с 2 по 5 октября 2026',['150000',undefined],['300000',undefined],[2,undefined],[week,end],'partial'],
   ['Посчитай расходы по будням и выходным в среднем за день с 11 по 11 октября 2026',[undefined,'100000'],[undefined,'100000'],[undefined,1],[week,end],'partial'],
   ['Покажи средние расходы за календарный день по будням и выходным за январь 2024',['5217','0'],['120001','0'],[23,8],[week,end],'ok'],
  ] as const){
   const b=await ask(question);
   const audit=question.startsWith('Сравни')?await beginLocalRecognitionHttpObservation(pg.owner,user,b):undefined;
   const r=await route(server,b,cookie),v=r.json();
   assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,status,r.body);assert.equal(v.result.understandingCalls,0);
   assert.equal(await reservations(b.id),0);assert.equal(v.answer.proposal,undefined);assert.deepEqual(v.answer.report.facts,[]);
   assert.equal(v.answer.report.sections.length,2);
   for(const [i,section] of v.answer.report.sections.entries()){
    if(values[i]===undefined){
     assert.equal(section.answer,undefined);assert.equal(section.error.code,'UNAVAILABLE');
     if(question.includes('11 по 11'))assert.match(section.error.text,/нет дней этой группы/u);
     continue;
    }
    const a=section.answer;assert.equal(a.query.metric,'expenses');assert.deepEqual(a.query.filter.weekdays,order[i]);
    assert.equal(a.analysis.value,values[i]);assert.equal(a.analysis.sum,amounts[i]);assert.equal(a.analysis.calendarDays,days[i]);
    assert.equal(a.result,undefined);assert.equal(a.widget,undefined);assert.equal(a.proposal,undefined);
    if(status==='partial')assert.match(a.text,/Полнота выписок не подтверждена/u);
   }
   const proof=observedStages.get(b.id)?.find(stage=>stage.stage==='compiled_plan');
   assert.equal(proof?.bindings.length,0);assert.equal(proof?.nodes.length,2);
   for(const [i,n] of proof!.nodes.entries()){
    assert.deepEqual((n.conditions?.rows as {and:{value:unknown}[]}).and[1]!.value,order[i]!.map(String));
   }
   if(audit){
    const {evidence}=await audit(r,observedStages.get(b.id));
    const reported=structuredClone(v.answer);delete reported.generation;delete reported.revision;delete reported.computedAt;
    assert.equal(verifiesRecognitionDisplayMetadata(reported,evidence.execution!),true);
    reported.report.sections[0].answer.analysis.calendarDays=31;
    assert.equal(verifiesRecognitionDisplayMetadata(reported,evidence.execution!),false);
    reported.report.sections[0].answer.analysis.calendarDays=9;
    reported.report.sections[0].answer.query.filter.weekdays=week;
    assert.equal(verifiesRecognitionDisplayMetadata(reported,evidence.execution!),false);
   }
   const replay=await route(server,b,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,v.answer);assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
   if(status==='ok')held.push(b);
  }
  const bank=await ask('Доходы по Т-Банку за октябрь 2026');assert.ok((await route(server,bank,cookie)).json().result.planDigest);
  const denied=await route(server,nextTurn(bank,base),cookie);assert.equal(denied.json().answer.report,undefined,denied.body);
  assert.equal(await financeHash(user),before);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,signed.emptyFile]));
  for(const b of held)assert.equal((await route(server,b,cookie)).statusCode,409);
  await within(user,async db=>{
    const f=await financeView(db,user),date={precision:'instant' as const,instant:'2026-10-09T22:30:00.000Z',sourceOffsetMinutes:0};
    await acceptObservation(db,user,importEpoch(f),randomUUID(),null,{accountId:f.accounts[0]!.id,
      operationDate:date,postedDate:date,amountMinor:'-550',currency:'RUB',merchantText:'Учебный календарь',
      description:'Пятница банка, суббота профиля',bankCategory:'Учебный тест',bankRefHmac:null,versions:{parser:'synthetic-weekpart',normalizer:'1',sanitizer:'1'}},'purchase');
  });
  const shifted=await route(server,await ask(base),cookie);assert.equal(shifted.statusCode,200,shifted.body);
  assert.equal(shifted.json().result.status,'unavailable',shifted.body);
  assert.ok(shifted.json().answer.report.sections.every((s:{answer?:unknown})=>s.answer===undefined));
});

test('quarter statement coverage distinguishes observed expenses, clipped quarters, certified zero and replay revocation',async t=>{
  const user='owner-quarter-coverage',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const january=await seedEmptyCoverage('2023-01-01','2023-01-31',true,user);
  const withAmount=await comparisonFixture('02','-7250','2023',true,user,'expense');
  const march=await seedEmptyCoverage('2023-03-01','2023-03-31',true,user);
  const zero=await seedEmptyCoverage('2024-01-01','2024-03-31',true,user);
  await seedEmptyCoverage('2023-04-01','2023-06-30',false,user);
  const before=await financeHash(user),held=[];
  const samples=[
   {text:'Покажи расходы по кварталам с покрытием выписками с 2025-01-01 по 2026-11-30',status:'partial',length:8,
    exact:[],last:['2026 Q4','observed','1350000'],shown:/2026 Q4.*Сохранённые расходы 13\s500,00 ₽; полный квартальный итог неизвестен/u},
   {text:'Разбей расходы по кварталам и укажи пробелы с 2026-07-01 по 2026-11-30',status:'partial',length:2,
    exact:[],last:['2026 Q4','observed','1350000'],shown:/2026 Q3.*Подтверждённой суммы нет; полный квартальный итог неизвестен/u},
   {text:'Сравни квартальные расходы с проверкой покрытия с 2026-10-01 по 2026-10-31',status:'partial',length:1,
    exact:[],last:['2026 Q4','observed','610000'],shown:/неполный календарный квартал/u},
   {text:'Посчитай траты по кварталам с проверкой покрытия с 2023-01-01 по 2023-03-31',status:'ok',length:1,
    exact:[{from:'2023-01-01',through:'2023-03-31'}],last:['2023 Q1','verified','7250'],shown:/Расходы по сверенным выпискам 72,50 ₽/u},
   {text:'Разбей расходы по кварталам с учётом полноты данных с 2023-01-01 по 2023-06-30',status:'partial',length:2,
    exact:[{from:'2023-01-01',through:'2023-03-31'}],last:['2023 Q2','unknown',null],shown:/2023 Q2.*Подтверждённой суммы нет/u},
   {text:'Покажи расходы по кварталам с учётом полноты данных с 2024-01-01 по 2024-03-31',status:'ok',length:1,
    exact:[{from:'2024-01-01',through:'2024-03-31'}],last:['2024 Q1','verified','0'],shown:/Расходы по сверенным выпискам 0,00 ₽/u},
   {text:'Покажи расходы по кварталам с учётом полноты данных с 2024-02-01 по 2024-03-31',status:'partial',length:1,
    exact:[],last:['2024 Q1','unknown',null],shown:/неполный календарный квартал/u},
  ] as const;
  const {requiredRecognitionLedgerWindows}=await import('../src/analyzer-recognition-ledger-window.ts');
  for(const sample of samples){
   const b=await ask(sample.text),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const r=await route(server,b,cookie),v=r.json();
   assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,sample.status,r.body);
   assert.match(v.answer.text,sample.shown);assert.ok(v.answer.text.includes('Кварталов: '+sample.length+'.'));
   if(sample.status==='partial')assert.match(v.answer.text,/Нулевой сохранённый итог не означает нулевые расходы/u);
   for(const field of ['query','analysis','result','widget','proposal','report'])assert.equal(v.answer[field],undefined);
   assert.equal(await reservations(b.id),0);assert.equal(v.result.understandingCalls,0);
   assert.ok([...january,...withAmount.files,...march,...zero,withAmount.operation].every(id=>!r.body.includes(id)));
   const {evidence}=await seen(r,observedStages.get(b.id));
   assert.equal(evidence.plan?.bindings.length,0);assert.equal(evidence.plan?.nodes[0]?.operation,'quarter_coverage');
   const execution=evidence.execution!,fact=execution.outputs[0]!.outputs[0]!.fact;
   assert.ok(fact.quality!=='unavailable');assert.equal(fact.referenceEligible,false);
   const rows=(fact.value as {rows:{key:string;status:string;minor:string|null}[]}).rows;
   assert.equal(rows.length,sample.length);const last=rows.at(-1)!;
   assert.deepEqual([last.key,last.status,last.minor],sample.last);
   assert.deepEqual(requiredRecognitionLedgerWindows(execution),sample.exact);
   const answer=structuredClone(v.answer);delete answer.generation;delete answer.revision;delete answer.computedAt;
   assert.equal(verifiesRecognitionDisplayMetadata(answer,execution),true);
   assert.equal(verifiesRecognitionDisplayMetadata({...answer,text:answer.text+' итог 100 ₽'},execution),false);
   const replay=await route(server,b,cookie);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
   assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
   if(sample.exact.length&&sample.exact[0]?.from==='2023-01-01')held.push(b);
  }
  for(const text of ['Покажи расходы по кварталам с покрытием выписками за декабрь 2026',
   'Покажи расходы по кварталам с покрытием выписками с 2023-01-01 по 2023-03-31 только по Т-Банку',
   'Разбей расходы по кварталам и укажи пробелы с 2010-01-01 по 2023-12-31',
   'Покажи расходы по кварталам с покрытием выписками за следующий месяц']){
   const b=await ask(text),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null,r.body);assert.equal(r.json().result.understandingCalls,0);
  }
  const bank=await ask('Расходы по Т-Банку за октябрь 2026');assert.ok((await route(server,bank,cookie)).json().result.planDigest);
  const blocked=await route(server,nextTurn(bank,samples[0].text),cookie);assert.equal(blocked.json().result.planDigest,null,blocked.body);
  assert.equal(await financeHash(user),before);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,march[0]]));
  for(const b of held)assert.equal((await route(server,b,cookie)).statusCode,409);
});

test('quarter scope edits always bind the immediate signed parent and recompute owned bank/category intersections',async t=>{
 const user='owner-quarter-scope-proof',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation);
 const {inspectQuarterCoverageExecution}=await import('../src/analyzer-recognition-quarter-coverage.ts');
 const {requiredRecognitionLedgerWindows}=await import('../src/analyzer-recognition-ledger-window.ts');
 const spend=async (day:string,bank:'tbank'|'sber',label:string,minor:string)=>within(user,async db=>{
  const w=await financeView(db,user),a=w.accounts.find(a=>a.bankId===bank),c=w.categories.find(c=>c.name===label&&c.parentId===null);
  assert.ok(a&&c);const date={precision:'day' as const,date:day};
  const {transactionId}=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{accountId:a.id,operationDate:date,postedDate:date,
   amountMinor:minor,currency:'RUB',merchantText:'Учебный продавец',description:'Учебный платёж',bankCategory:'Учебные операции',
   bankRefHmac:null,versions:{parser:'synthetic-quarter-scope',normalizer:'1',sanitizer:'1'}},'purchase');
  const current=await financeView(db,user);await editFinance(db,user,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
   intent:{kind:'operation',id:transactionId,patch:{role:'expense',categoryId:c.id,subcategoryId:null}}});
  return {transactionId,categoryId:c.id};
 });
 const p=await spend('2022-10-12','tbank','Продукты','-1234'),c=await spend('2022-11-20','sber','Продукты','-6543');
 const x=await spend('2022-11-30','tbank','Транспорт','-2025'),outside=await spend('2022-09-30','tbank','Продукты','-7800');
 await spend('2022-12-01','tbank','Продукты','-8810');
 const tFile=await seedEmptyCoverage('2024-01-01','2024-03-31',true,user,'tbank');
 await seedEmptyCoverage('2024-01-01','2024-03-31',false,user,'sber');
 const before=await financeHash(user),opening='Покажи расходы по кварталам с покрытием выписками с 1 октября по 30 ноября 2022';
 const qroot=await ask(opening);
 const a0=(await route(server,qroot,cookie)).json();assert.match(a0.answer.text,/98,02 ₽/u);
 const ids=[p.transactionId,c.transactionId,x.transactionId,outside.transactionId,p.categoryId];
 const steps=[
  {text:'Теперь только по Т-Банку',minor:'3259',bank:'tbank',food:false,deps:[p.transactionId,x.transactionId],human:/Т-Банк.*32,59 ₽/su},
  {text:'А по продуктам?',minor:'1234',bank:'tbank',food:true,deps:[p.transactionId],human:/Т-Банк.*Продукты.*12,34 ₽/su},
  {text:'По Сберу',minor:'6543',bank:'sber',food:true,deps:[c.transactionId],human:/Сбер.*Продукты.*65,43 ₽/su},
 ] as const;
 let previous=qroot;const saved=[];
 for(const [i,step] of steps.entries()){
  const b=nextTurn(previous,step.text),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
  const r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'partial',r.body);
  assert.equal(v.answer.followUp,true);assert.match(v.answer.text,step.human);assert.ok(ids.every(id=>!r.body.includes(id)));
  const {evidence}=await seen(r,observedStages.get(b.id));
  const typed=inspectQuarterCoverageExecution(evidence.execution!);assert.ok(typed,r.body);
  assert.deepEqual(typed.recipe,{depth:i+1,literal:'с 1 октября по 30 ноября 2022',
   period:{start:'2022-10-01',end:'2022-12-01'},
   scope:{bankId:step.bank,...(step.food?{category:{id:p.categoryId,label:'Продукты'}}:{})}});
  assert.equal(typed.rows[0]?.minor,step.minor);assert.deepEqual(requiredRecognitionLedgerWindows(evidence.execution!),[]);
  const actual=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE message_id=$1 ORDER BY transaction_id',[b.id])).rows.map(d=>d.transaction_id);
  assert.deepEqual(actual,[...step.deps].sort());assert.equal(evidence.plan?.bindings.length,0);
  assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);
  const replay=await route(server,b,cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
  assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
  previous=b;saved.push(b);
 }
 const conflict=await route(server,nextTurn(previous,'А только по категории «Транспорт»'),cookie);
 assert.equal(conflict.statusCode,200,conflict.body);assert.equal(conflict.json().result.planDigest,null,conflict.body);
 const missing=await route(server,await ask('А теперь только по Т-Банку'),cookie);
 assert.equal(missing.json().result.planDigest,null,missing.body);
 const base=await ask('Разбей расходы по кварталам и укажи пробелы с 2024-01-01 по 2024-03-31');
 const baseReply=await route(server,base,cookie);
 assert.equal(baseReply.json().result.status,'partial',baseReply.body);assert.doesNotMatch(baseReply.json().answer.text,/0,00 ₽/u);
 const exact=nextTurn(base,'А по банку Т-Банку?'),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,exact);
 const confirmed=await route(server,exact,cookie);
 assert.equal(confirmed.statusCode,200,confirmed.body);assert.equal(confirmed.json().result.status,'ok',confirmed.body);
 assert.match(confirmed.json().answer.text,/Расходы по сверенным выпискам 0,00 ₽/u);
 const {evidence}=await seen(confirmed,observedStages.get(exact.id));
 assert.deepEqual(requiredRecognitionLedgerWindows(evidence.execution!),[{from:'2024-01-01',through:'2024-03-31',bankId:'tbank'}]);
 assert.equal((await route(server,exact,cookie)).json().result.replayed,true);
 assert.equal(await financeHash(user),before);
 // The child has different contributing transactions; erasing the direct
 // parent still independently blocks all descendants that rely on its scope.
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,qroot.id]);
 for(const b of saved)assert.equal((await route(server,b,cookie)).statusCode,409);
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,tFile[0]]));
 assert.equal((await route(server,exact,cookie)).statusCode,409);
});

test('saved ledger refresh after a data change recomputes the signed recipe under a new ID without reviving stale answers',async t=>{
 const user='owner-ledger-refresh-proof',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation);
 const completed=async(b:Awaited<ReturnType<typeof request>>)=>{
  const reply=await route(server,b,cookie);assert.equal(reply.statusCode,200,reply.body);return reply.json();
 };
 const prior=await ask('Расходы за октябрь 2026'),saved=await completed(prior);
 assert.equal(saved.result.status,'partial');assert.equal(saved.answer.analysis.value,'610000');
 const signedOld=await seedEmptyCoverage('2024-01-01','2024-01-31',true,user);
 const exactRoot=await ask('Расходы за январь 2024'),exactOld=await completed(exactRoot);
 assert.equal(exactOld.result.status,'ok');assert.equal(exactOld.answer.analysis.value,'0');
 const first=await addCashflow('2026-10-30','-220000',user,'expense');
 const outside=await addCashflow('2026-11-01','-991000',user,'expense');
 const before=await financeHash(user),refresh=nextTurn(prior,'Обнови этот расчёт.');
 const stale=await route(server,prior,cookie);assert.equal(stale.statusCode,409,stale.body);
 const seen=await beginLocalRecognitionHttpObservation(pg.owner,user,refresh);
 const r=await route(server,refresh,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);
 assert.equal(v.result.status,'partial',r.body);assert.equal(v.answer.analysis.value,'830000',r.body);
 assert.deepEqual(v.answer.query,saved.answer.query);assert.equal(v.answer.followUp,true);
 assert.match(v.answer.text,/Пересчитано по текущим данным/u);
 assert.equal(v.result.historical,false);assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(refresh.id),0);
 assert.ok(!r.body.includes(first)&&!r.body.includes(outside));assert.equal(await financeHash(user),before);
 const {evidence}=await seen(r,observedStages.get(refresh.id));
 assert.equal(evidence.plan?.bindings.length,0);assert.deepEqual(evidence.plan?.nodes.map(n=>n.id),['ledger-refresh']);
 assert.equal(evidence.execution?.metrics.invocations,1);
 const semantic=observedStages.get(refresh.id)?.find(stage=>stage.stage==='verified_local_semantic');
 assert.ok(semantic&&semantic.semantic.tasks[0]?.context);assert.deepEqual(semantic.semantic.tasks[0].context,{mode:'reuse',ref:'h1'});
 const readDeps=async(id:string)=>(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE message_id=$1 ORDER BY transaction_id',[id])).rows.map(d=>d.transaction_id);
 const initialDeps=await readDeps(prior.id),firstDeps=await readDeps(refresh.id);
 assert.deepEqual(firstDeps,[...initialDeps,first].sort());assert.ok(!firstDeps.includes(outside));
 const replay=await completed(refresh);assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,v.answer);
 assert.notEqual((await route(server,refresh,foreignCookie)).statusCode,200);
 const next=await addCashflow('2026-10-31','-70000',user,'expense');
 const second=nextTurn(refresh,'Пересчитай тот же отчёт.'),round2=await completed(second);
 assert.equal(round2.answer.analysis.value,'900000');assert.deepEqual(round2.answer.query,saved.answer.query);
 assert.deepEqual(await readDeps(second.id),[...firstDeps,next].sort());
 assert.equal((await completed(second)).result.replayed,true);
 assert.deepEqual((await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,prior.id])).rows[0].answer,saved.answer);
 assert.deepEqual((await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,refresh.id])).rows[0].answer,v.answer);
 const bank=await ask('Расходы по Т-Банку за октябрь 2026'),bankAnswer=await completed(bank);
 const sameBank=await completed(nextTurn(bank,'Повтори сохранённый анализ с текущими данными'));
 assert.equal(sameBank.answer.query.filter.bankId,'tbank');assert.deepEqual(sameBank.answer.query,bankAnswer.answer.query);
 assert.equal(sameBank.answer.analysis.value,bankAnswer.answer.analysis.value);
 const archived=await completed(exactRoot);assert.equal(archived.result.historical,true);
 assert.equal(archived.answer.query,undefined);assert.match(archived.answer.text,/расчёт не выполнялся заново/u);
 const exactRefresh=nextTurn(exactRoot,'Обнови предыдущий отчёт по актуальным данным'),zero=await completed(exactRefresh);
 assert.equal(zero.result.status,'ok');assert.equal(zero.result.historical,false);assert.equal(zero.answer.analysis.value,'0');
 assert.deepEqual(zero.answer.query,exactOld.answer.query);
 const missing=await completed(await ask('Обнови этот расчёт'));assert.equal(missing.result.planDigest,null);
 const invalid=await completed(nextTurn(second,'Обнови расчёт за ноябрь 2026'));assert.equal(invalid.result.planDigest,null);
 // A current refresh still requires its own live source and an authenticated
 // unbroken recipe chain. An older copy is not a replacement for a removed answer.
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,prior.id]);
 assert.equal((await route(server,second,cookie)).statusCode,409);
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,signedOld[0]]));
 const revoked=await route(server,nextTurn(exactRefresh,'Обнови этот отчёт'),cookie);
 assert.equal(revoked.statusCode,409,revoked.body);assert.ok(!revoked.body.includes('0,00 ₽'));
 assert.equal((await route(server,exactRefresh,cookie)).statusCode,409);
});

test('bank-scoped signed refresh recomputes after exactly one owned correction and never displays the stale total',async t=>{
 const user='owner-bank-refresh-correction',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},
  createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const modelBefore=[legacyCalls,mockCalls];
 const open=await request(server,'Покажи сумму расходов по Т-Банку за октябрь 2026',cookie,owner.generation);
 const initialHttp=await route(server,open,cookie);assert.equal(initialHttp.statusCode,200,initialHttp.body);
 const original=initialHttp.json() as NextRecognitionPublicationReply;
 const filter={from:'2026-10-01',through:'2026-10-31',bankId:'tbank'};
 assert.equal(original.result.status,'partial');
 assert.equal(original.answer.query?.metric,'expenses');assert.deepEqual(original.answer.query?.filter,filter);
 assert.equal(original.answer.analysis?.value,'350000');assert.equal(original.answer.analysis?.count,3);
 const signedRows=async(id:string)=>(await pg.owner.query<{transaction_id:string}>(
  'SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[user,id])).rows.map(r=>r.transaction_id);
 const ids=(labels:readonly number[])=>labels.map(label=>{const id=owner.seeded.get(label);assert.ok(id);return id;}).sort();
 // The projection's contributors and the conservative invalidation graph
 // are distinct. Keep linked transfer/refund endpoints, including those
 // outside this bank/date, without counting or publishing them.
 const dependencies=ids([1,2,5,6,7,8,13]);
 const observedOriginal=observedStages.get(open.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
 assert.deepEqual(observedOriginal?.operationIds,ids([1,2,8]));
 assert.deepEqual(await signedRows(open.id),dependencies);
 const state=async(principal=cookie)=>{
  const response=await call(server,'/finance/analyzer-state',{chatId:open.chatId},principal);assert.equal(response.statusCode,200,response.body);
  return response.json().chats.find((c:{id:string})=>c.id===open.chatId)?.messages as
   {id:string;actionId:string|null;answer:NextRecognitionPublicationReply['answer'];recognitionDisplay:{kind:string;observedRevision:string}}[];
 };
 const before=(await state()).find(row=>row.id===open.id);
 assert.equal(before?.recognitionDisplay.kind,'current_verified');assert.deepEqual(before?.answer,original.answer);
 const durableRows=async()=>(await pg.owner.query<{id:string;fund:string}>(
  'SELECT id,to_jsonb(t)::text AS fund FROM finance.transaction t WHERE user_id=$1 ORDER BY id',[user])).rows;
 const immutableInputs=async()=>(await pg.owner.query(
  'SELECT to_jsonb(o)::text AS row FROM finance.source_observation o WHERE user_id=$1 ORDER BY id',[user])).rows;
 const actionCount=()=>count("SELECT count(*) AS n FROM finance.action WHERE user_id=$1 AND status='committed'",[user]);
 const sourceBefore=await immutableInputs(),oldRows=await durableRows(),actionsBefore=await actionCount();
 const current=await within(user,db=>financeView(db,user));
 const [corrected]=ids([2]),actionId=randomUUID();
 const preview=await call(server,'/finance/preview',{actionId,generation:current.generation,revision:current.revision,
  intent:{kind:'operation',id:corrected,patch:{corrections:{amountMinor:'-70000'}}}},cookie);
 assert.equal(preview.statusCode,200,preview.body);assert.equal(preview.json().status,'previewed');
 assert.deepEqual(await durableRows(),oldRows);assert.equal(await actionCount(),actionsBefore);
 const edit=await call(server,'/finance/commit',{actionId},cookie);
 assert.equal(edit.statusCode,200,edit.body);assert.equal(edit.json().status,'committed');
 const newRevision=String(edit.json().revision),edited=await durableRows();
 assert.equal(newRevision,String(BigInt(current.revision)+1n));
 assert.equal(edited.length,oldRows.length);
 assert.deepEqual(edited.filter((r,i)=>r.fund!==oldRows[i]?.fund).map(r=>r.id),[corrected]);
 assert.deepEqual(await immutableInputs(),sourceBefore);assert.equal(await actionCount(),actionsBefore+1);
 const ghost=await route(server,open,cookie);assert.equal(ghost.statusCode,409,ghost.body);
 const stale=(await state()).find(row=>row.id===open.id);
 assert.equal(stale?.recognitionDisplay.kind,'historical_unavailable');assert.equal(stale?.answer.analysis,undefined);
 assert.doesNotMatch(stale?.answer.text??'',/₽/u);

 const fresh=nextTurn(open,'Обнови этот расчёт по текущим данным.'),observe=await beginLocalRecognitionHttpObservation(pg.owner,user,fresh);
 const freshHttp=await route(server,fresh,cookie);assert.equal(freshHttp.statusCode,200,freshHttp.body);
 const observed=await observe(freshHttp,observedStages.get(fresh.id)),refreshed=freshHttp.json() as NextRecognitionPublicationReply;
 assert.equal(observed.financialAfterHash,observed.financialBeforeHash);
 assert.equal(observed.evidence.stageJournal.localRouteTrace?.path,'local');
 assert.deepEqual(refreshed.answer.query,original.answer.query);
 assert.equal(refreshed.result.status,'partial');assert.equal(refreshed.result.asOfRevision,newRevision);
 assert.equal(refreshed.result.historical,false);assert.equal(refreshed.result.understandingCalls,0);
 assert.equal(refreshed.answer.analysis?.value,'360000');assert.equal(refreshed.answer.analysis?.count,3);
 assert.match(refreshed.answer.text,/Пересчитано по текущим данным без изменения области.*Т-Банк.*3\s600,00 ₽/u);
 assert.doesNotMatch(refreshed.answer.text,/3\s500,00|из-за|разница|₽\s*→/iu);
 assert.deepEqual(Object.keys(refreshed.answer).sort(),
  ['analysis','computedAt','followUp','generation','mode','query','registryVersion','revision','text']);
 assert.deepEqual(observed.evidence.plan?.bindings,[]);
 assert.deepEqual(observed.evidence.execution?.metrics,{invocations:1,materializations:0});
 assert.deepEqual(observed.evidence.selectionCoverage?.operationIds,ids([1,2,8]));
 assert.equal(observed.evidence.selectionCoverage?.binding.bankId,filter.bankId);
 assert.deepEqual(await signedRows(fresh.id),dependencies);assert.deepEqual(await signedRows(open.id),dependencies);
 for(const contributor of ids([1,2,3,4,8,10,16]))assert.ok(!freshHttp.body.includes(contributor));
 const rows=await state(),last=rows.find(row=>row.id===fresh.id);
 assert.equal(rows.find(row=>row.id===open.id)?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(last?.recognitionDisplay.kind,'current_verified');assert.equal(last?.recognitionDisplay.observedRevision,newRevision);
 assert.equal(last?.actionId,null);assert.deepEqual(last?.answer,refreshed.answer);
 const sameId=await route(server,fresh,cookie);assert.equal(sameId.statusCode,200,sameId.body);
 assert.equal(sameId.json().result.replayed,true);assert.deepEqual(sameId.json().answer,refreshed.answer);
 // Analyzer Next is a single-mailbox test mount. A separate mount with
 // exactly the same database/key permits the other user's ordinary session
 // to reach the real owner/epoch checks rather than fail its email gate.
 const outsider=await createServer({...config,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>outsider.close());
 assert.equal((await route(outsider,fresh,foreignCookie)).statusCode,409);
 const foreignState=await call(outsider,'/finance/analyzer-state',{chatId:open.chatId},foreignCookie);
 assert.equal(foreignState.statusCode,404);
 assert.equal(await reservations(open.id)+await reservations(fresh.id),0);
 assert.equal(await actionCount(),actionsBefore+1);assert.deepEqual(await durableRows(),edited);
 assert.deepEqual(await immutableInputs(),sourceBefore);assert.deepEqual([legacyCalls,mockCalls],modelBefore);
 assert.deepEqual((await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
  [user,open.id])).rows[0]?.answer,original.answer);
});

test('reconciled and observed accounting-flow metrics keep gross, net, returns, transfers and unsigned zeros distinct',async t=>{
  const user='registered-period-flows',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  t.after(()=>server.close());
  const ask=(text:string)=>request(server,text,cookie,owner.generation);
  const observed=[
   ['Доходы минус расходы за октябрь 2026','difference','3920000'],
   ['Покажи сумму абсолютных движений за ноябрь 2026','turnover','5520000'],
   ['Посчитай сумму возвратов за ноябрь 2026','refunds','40000'],
   ['Валовые расходы за ноябрь 2026','gross_expenses','780000'],
   ['Расходы за ноябрь 2026','expenses','740000'],
   ['Возвраты и возмещения за ноябрь 2026','expense_reductions','40000'],
   ['Покажи исходящие собственные переводы за октябрь 2026','own_transfers','500000'],
   ['Покажи сумму с неопределённым финансовым смыслом с 1 по 3 декабря 2026','unresolved','70000'],
  ] as const;
  // Independent S-A fixture labels, not expected rows calculated from the
  // query result. Distinguish the one own debit from the other account's credit.
  const expectedContributors={difference:[1,2,3,4,5,8,9],turnover:[10,11,12,13,14,15,16,17],refunds:[13],
    gross_expenses:[10,11,12,15,16,17],expenses:[10,11,12,13,15,16,17],expense_reductions:[13],own_transfers:[6],unresolved:[20]};
  for(const [text,metric,v] of observed){
   const b=await ask(text),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   const v1=r.json();assert.equal(v1.result.status,'partial',text);assert.equal(v1.answer.query.metric,metric);
   assert.equal(v1.answer.analysis.sum,v);assert.equal(v1.result.understandingCalls,0);assert.equal(v1.answer.proposal,undefined);
   const selection=observedStages.get(b.id)?.find(stage=>stage.stage==='verified_metric_selection')?.selection;
   assert.ok(selection,text);assert.equal(selection.binding.metric,metric);assert.equal(selection.binding.sum,v);
   assert.deepEqual(selection.operationIds,expectedContributors[metric].map(id=>owner.seeded.get(id)!).sort());
   assert.match(v1.answer.text,/Полнота выписок не подтверждена/u);
   assert.equal((await route(server,b,cookie)).json().result.replayed,true);assert.equal(await reservations(b.id),0);
  }
  for(const metric of ['Возмещения расходов','Возвраты','Оборот','Исходящие собственные переводы']){
   const b=await ask(metric+' за январь 2022'),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.status,'unavailable');assert.equal(r.json().answer.analysis,undefined);
  }
  await seedEmptyCoverage('2022-01-01','2022-01-31',true,user);
  for(const [q,metric] of [['Оборот','turnover'],['Валовые расходы','gross_expenses'],['Возмещения расходов','reimbursements'],
    ['Переводы между своими счетами','own_transfers'],['Разница между доходами и расходами','difference']]){
   const b=await ask(q+' за январь 2022'),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   const v=r.json();assert.equal(v.result.status,'ok',q);assert.equal(v.answer.query.metric,metric);
   assert.equal(v.answer.analysis.sum,'0');assert.equal(v.answer.analysis.count,0);assert.equal(v.result.understandingCalls,0);
   assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
  }
  // The bank debit is signed. The same receipt has opposite signs as net
  // cashflow (negative) and as gross expense/absolute turnover (positive).
  await comparisonFixture('11','-7250','2023',true,user,'expense');
  for(const [text,metric,v] of [['Доходы минус расходы','difference','-7250'],
    ['Оборот','turnover','7250'],['Валовые расходы','gross_expenses','7250'],['Возвраты','refunds','0']]){
   const b=await ask(text+' за ноябрь 2023'),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   const v1=r.json();assert.equal(v1.result.status,'ok',text);assert.equal(v1.answer.query.metric,metric);
   assert.equal(v1.answer.analysis.sum,v);assert.equal(v1.result.understandingCalls,0);
  }
});

test('merchant grouping uses labeled current ledger buckets, never seller captions as identities, and reverifies source coverage',async t=>{
  const user='merchant-bucket-report',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const localConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(localConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const b=await ask('Покажи расходы за ноябрь 2026 по магазинам.'),r=await route(server,b,cookie),v=r.json();
  assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'partial',r.body);assert.equal(v.result.understandingCalls,0);
  assert.equal(v.answer.query.grouping,'merchant');assert.equal(v.answer.query.filter.from,'2026-11-01');
  assert.equal(v.answer.analysis.sum,'740000');assert.equal(v.answer.merchantGroups.totalMinor,'740000');
  assert.equal(v.answer.categoryGroups,undefined);assert.equal(v.answer.result,undefined);
  assert.deepEqual(v.answer.merchantGroups.groups,[
   ['Магазин A','260000'],['Магазин B','200000'],['Кафе D','120000'],['Такси C','90000'],['Связь E','50000'],['Учебная покупка','20000']
  ].map(([label,amountMinor])=>({label,amountMinor})));assert.match(v.answer.text,/не идентификатором юридического лица/u);
  assert.equal((await route(server,b,cookie)).json().result.replayed,true);assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);
  assert.equal(await reservations(b.id),0);
  const q='Расходы по магазинам за январь 2022';const unknown=await route(server,await ask(q),cookie);
  assert.equal(unknown.json().answer.merchantGroups,undefined);assert.equal(unknown.json().answer.mode,'unavailable');
  const files=await seedEmptyCoverage('2022-01-01','2022-01-31',true,user);
  const exact=await ask(q),known=await route(server,exact,cookie);
  assert.equal(known.json().result.status,'ok');assert.deepEqual(known.json().answer.merchantGroups.groups,[]);
  assert.equal(known.json().answer.merchantGroups.totalMinor,'0');
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
  assert.equal((await route(server,exact,cookie)).statusCode,409);
});

test('ledger output choice asks without choosing, retaining a monetary reference or reusing an old scope',async t=>{
 const user='ledger-output-choice-http',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/recognition-ledger-output-choice'),analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const foreign=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>Promise.all([server.close(),foreign.close()]));
 const before=await financeHash(user),providers=[legacyCalls,mockCalls];
 const ask=(q:string)=>request(server,q,cookie,owner.generation);
 const run=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const r=await route(server,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const verifyChoice=async(text:string,noun:string)=>{
  const body=await ask(text),reply=await run(body);
  assert.equal(reply.answer.mode,'unavailable');
  assert.match(reply.answer.text,new RegExp('^Нужна общая сумма '+noun+' или список операций\\?','u'));
  assert.match(reply.answer.text,/Повторите период/u);
  assert.deepEqual(Object.keys(reply.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  assert.equal(reply.result.status,'planless');assert.equal(reply.result.planDigest,null);assert.equal(reply.result.understandingCalls,0);
  const stored=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0]!.receipt;
  assert.deepEqual(stored.result.staged,{execution:null,planDigest:null,outcomes:[{id:'request',status:'clarify',nodes:[]}]});
  assert.deepEqual(stored.calls,[]);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
  assert.equal(await reservations(body.id),0);assert.equal(observedStages.has(body.id),false);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE request_id=$1',[body.id]),0);
  assert.equal(await count("SELECT count(*) AS n FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2 AND (state <> 'completed' OR expected ? 'clarificationProtocol' OR expected ? 'clarificationTargetDigest')",[user,body.id]),0);
  const replay=await run(body);assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,reply.answer);
  assert.notEqual((await route(foreign,{...body,generation:foreignGeneration},foreignCookie)).statusCode,200);
  assert.equal((await call(server,'/finance/analyzer-answer-rows',{answerId:body.id,offset:0},cookie)).statusCode,404);
  return body;
 };
 const expense=await verifyChoice('Покажи расходы за ноябрь 2026','расходов');
 const short=nextTurn(expense,'Сумму'),reply=await run(short);
 assert.equal(reply.result.planDigest,null);assert.match(reply.answer.text,/Не удалось/u);
 const explicit=await run(nextTurn(short,'Покажи сумму расходов за ноябрь 2026'));
 assert.equal(explicit.result.status,'partial');assert.equal(explicit.result.understandingCalls,0);
 assert.equal(explicit.answer.analysis.sum,'740000');
 assert.equal(explicit.answer.query.metric,'expenses');
 const income=await verifyChoice('Покажи доходы за октябрь 2026','доходов');
 const rows=await run(nextTurn(income,'Первый вариант'));
 assert.equal(rows.result.planDigest,null);assert.equal(rows.answer.query,undefined);
 for(const text of ['Покажи расходы за декабрь 2026','Покажи расходы по Т-Банку за ноябрь 2026','Покажи расходы за ноябрь 2026 без возвратов']){
  const notChoice=await run(await ask(text));assert.doesNotMatch(notChoice.answer.text,/Нужна общая сумма/u);
 }
 const stale=await verifyChoice('Покажи траты за ноябрь 2026','расходов');
 assert.equal(await financeHash(user),before);
 await addCashflow('2026-11-28','-1234',user,'expense');
 const laterReplay=await route(server,stale,cookie);assert.equal(laterReplay.statusCode,409,laterReplay.body);
 const laterShort=await route(server,nextTurn(stale,'Список операций'),cookie);
 if(laterShort.statusCode===200){assert.equal(laterShort.json().result.planDigest,null);assert.equal(laterShort.json().answer.query,undefined);}
 else assert.equal(laterShort.statusCode,409,laterShort.body);
 let scopeUpdates=0;
 const race=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  const changed=await call(server,'/finance/analyzer-context',{generation:owner.generation,change:{id:randomUUID(),revision:0,
   filter:{from:'2026-10-01',through:'2026-10-31'},touched:['period']}},cookie);
  assert.equal(changed.statusCode,200,changed.body);scopeUpdates++;
 },rememberStages));
 try{
  const newQuestion=await ask('Покажи расходы за ноябрь 2026'),denied=await route(race,newQuestion,cookie);
  assert.equal(denied.statusCode,409,denied.body);assert.equal(scopeUpdates,1);
  assert.equal(await messages(newQuestion.id),0);assert.equal(await reservations(newQuestion.id),0);
 }finally{await race.close();}
 assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('owned ledger choice returns exact canonical contributions all-or-none at 50 and refuses stale list replay',async t=>{
 const user='owned-ledger-list-boundary',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/owned-ledger-list-boundary'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const runtime=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeOwnedChoiceClarification:true});
 const server=await createServer(realm,runtime);t.after(()=>server.close());
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const exact=await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'01','all','-120001',Array.from({length:49},(_,i)=>String(-120002-i))));
 await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'05','all','-120001',Array.from({length:50},(_,i)=>String(-120002-i))));
 await seedSinglePurchaseMonth(user,authority,'03','one');
 const money=await financeHash(user),providers=[legacyCalls,mockCalls],ids:string[]=[];
 const ask=async(month:string)=>{
  const body=await request(server,'Покажи расходы за '+month+' 2024',cookie,actor.generation),r=await route(server,body,cookie);
  ids.push(body.id);assert.equal(r.statusCode,200,r.body);
  assert.equal(r.json().answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');assert.equal(r.json().result.planDigest,null);
  assert.equal(r.json().result.understandingCalls,0);assert.equal(r.json().answer.operationList,undefined);
  return body;
 };
 const choose=async(body:Awaited<ReturnType<typeof ask>>,text:string)=>{
  const choice=nextTurn(body,text),r=await route(server,choice,cookie);ids.push(choice.id);
  assert.equal(r.statusCode,200,r.body);assert.equal(r.json().result.understandingCalls,0);assert.equal(r.json().answer.proposal,undefined);
  return {choice,reply:r.json()};
 };
 const winner=await choose(await ask('январь'),'Список операций');
 assert.equal(winner.reply.result.status,'ok');const list=winner.reply.answer.operationList;
 assert.deepEqual(list,{version:'cashneuro-recognition-operation-list/1',metric:'expenses',from:'2024-01-01',through:'2024-01-31',
  rows:Array.from({length:50},(_,i)=>({day:'2024-01-15',contributionMinor:String(120001+i)}))});
 assert.deepEqual(Object.keys(winner.reply.answer).sort(),['computedAt','generation','mode','operationList','registryVersion','revision','text']);
 assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1',
  [user,winner.choice.id])).rows.map(r=>r.id as string),[...exact.transactionIds].sort());
 assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1',
  [user,winner.choice.id])).rows.map(r=>r.id as string),exact.files);
 for(const tx of exact.transactionIds)assert.equal(JSON.stringify(winner.reply).includes(tx),false);
 assert.equal((await call(server,'/finance/analyzer-answer-rows',{answerId:winner.choice.id,offset:0},cookie)).statusCode,404);
 const same=await route(server,winner.choice,cookie);assert.equal(same.statusCode,200,same.body);assert.equal(same.json().result.replayed,true);
 assert.deepEqual(same.json().answer,winner.reply.answer);
 assert.notEqual((await route(server,{...winner.choice,text:'Сумму'},cookie)).statusCode,200);
 const another=await route(server,nextTurn(winner.choice,'Сумму'),cookie);
 if(another.statusCode===200)assert.equal(another.json().result.planDigest,null);else assert.equal(another.statusCode,409,another.body);
 for(const month of ['май','март']){
  const missing=await choose(await ask(month),'Список');
  assert.equal(missing.reply.result.status,'unavailable');assert.equal(missing.reply.answer.operationList,undefined);
  assert.equal(missing.reply.answer.analysis,undefined);assert.equal(missing.reply.answer.query,undefined);
  assert.match(missing.reply.answer.text,/Полный список операций за этот период не подтверждён/u);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[missing.choice.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[missing.choice.id]),0);
 }
 const scal=await choose(await ask('май'),'Сумму');
 assert.equal(scal.reply.result.status,'ok');assert.equal(scal.reply.answer.analysis.sum,'6121326');assert.equal(scal.reply.answer.operationList,undefined);
 const plainBody=await request(off,'Покажи расходы за январь 2024',cookie,actor.generation),plain=await route(off,plainBody,cookie);
 assert.equal(plain.statusCode,200,plain.body);assert.equal(plain.json().result.planDigest,null);assert.equal(plain.json().answer.notice,undefined);
 assert.equal(await financeHash(user),money);assert.deepEqual([legacyCalls,mockCalls],providers);
 authority.forget(exact.files[0]!);
 const gone=await route(server,winner.choice,cookie);assert.equal(gone.statusCode,409,gone.body);assert.doesNotMatch(gone.body,/operationList|120001/u);
 for(const id of ids){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE request_id=$1',[id]),0);}
});

test('standalone owned ledger list uses only complete explicit source and roles, not a C06 question or a recent total',async t=>{
 const user='standalone-owned-ledger-list',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/standalone-owned-ledger-list'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const options={writeOwnedChoiceClarification:true as const};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,options));t.after(()=>server.close());
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const foreign=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,options));t.after(()=>foreign.close());
 const debits=await within(user,db=>seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
  {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-8103',kind:'purchase',role:'expense'},
  {amountMinor:'4025',kind:'refund',role:'expense'},
 ]));
 const credits=await within(user,db=>seedSyntheticMetricStatementMonth(db,user,authority,'03','all',[
  {amountMinor:'570000',kind:'transfer_in',role:'income'},{amountMinor:'20001',kind:'transfer_in',role:'income'},
  {amountMinor:'170000',kind:'transfer_in',role:'neutral'},
 ]));
 await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'05','all','-120001',Array.from({length:50},(_,i)=>String(-120002-i))));
 const money=await financeHash(user),providers=[legacyCalls,mockCalls],ids:string[]=[];
 const ask=(text:string,selected=server)=>request(selected,text,cookie,actor.generation);
 const run=async(body:Awaited<ReturnType<typeof ask>>,selected=server)=>{
  const r=await route(selected,body,cookie);ids.push(body.id);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const reload=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const r=await call(server,'/finance/analyzer-state',{chatId:body.chatId},cookie);assert.equal(r.statusCode,200,r.body);
  return r.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 };
 const expenseText='Покажи список операций, учтённых в расходах за январь 2024';
 const incomeText='Список доходных операций за март 2024';
 const explicit=[
  {body:await ask(expenseText),metric:'expenses',fixture:debits,contributions:['-4025','8103','120001']},
  {body:await ask(incomeText),metric:'income',fixture:credits,contributions:['20001','570000']},
 ];
 for(const demo of explicit){
  const {body,metric,fixture,contributions}=demo,reply=await run(body),expectedList={version:'cashneuro-recognition-operation-list/1',
   metric,from:fixture.from,through:fixture.through,rows:contributions.map(contributionMinor=>({day:fixture.from.slice(0,8)+'15',contributionMinor}))};
  assert.equal(reply.result.status,'ok');assert.equal(reply.result.understandingCalls,0);assert.equal(reply.answer.notice,undefined);
  assert.deepEqual(reply.answer.operationList,expectedList);
  assert.deepEqual(Object.keys(reply.answer).sort(),['computedAt','generation','mode','operationList','registryVersion','revision','text']);
  assert.doesNotMatch(JSON.stringify(reply),/Приватный синтетический продавец|Синтетическое содержимое выписки|operationId|accountsDigest/u);
  for(const internal of [...fixture.transactionIds,...fixture.files])assert.equal(JSON.stringify(reply).includes(internal),false);
  const saved=(await pg.owner.query(`SELECT r.receipt,q.expected
   FROM finance.assistant_run r JOIN finance.analyzer_task_request q ON (q.user_id,q.id)=(r.user_id,r.request_id)
   WHERE (r.user_id,r.request_id)=($1,$2)`,[user,body.id])).rows[0];
  assert.equal(saved.expected.ownedChoiceStandalone,true);assert.equal(saved.expected.checkpointHead,null);
  assert.equal(saved.expected.ownedChoiceTargetDigest,undefined);assert.deepEqual(saved.receipt.calls,[]);
  assert.equal(saved.receipt.result.ownedChoice.version,'cashneuro-recognition-owned-ledger-list/1');
  assert.equal(saved.receipt.result.ownedChoice.question,undefined);assert.equal(saved.receipt.result.ownedChoice.expiresAtUs,undefined);
  assert.equal(saved.receipt.result.ownedChoice.parent,undefined);
  const node=saved.receipt.result.staged.outcomes[0]?.nodes[0];assert.equal(node.action,'read');assert.equal(node.operation,'filter');
  assert.deepEqual(node.requestedOutputs,['result.display']);
  const expectedTransactions=fixture.transactionIds.slice(0,contributions.length).sort();
  assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1',
   [user,body.id])).rows.map(r=>r.id as string),expectedTransactions);
  const reloaded=await reload(body);assert.equal(reloaded?.recognitionDisplay.kind,'current_verified');assert.deepEqual(reloaded?.answer.operationList,expectedList);
  const repeat=await run(body);assert.equal(repeat.result.replayed,true);assert.deepEqual(repeat.answer,reply.answer);
  assert.equal((await call(server,'/finance/analyzer-answer-rows',{answerId:body.id,offset:0},cookie)).statusCode,404);
  const wrongOwner=await route(foreign,{...body,generation:foreignGeneration},foreignCookie);assert.notEqual(wrongOwner.statusCode,200);
  assert.doesNotMatch(wrongOwner.body,/operationList|570000|120001/u);
  const changed=await route(server,{...body,text:body.text.replace(/2024/u,'2025')},cookie);assert.equal(changed.statusCode,409,changed.body);
  const fragment=await route(server,nextTurn(body,'Список операций'),cookie);
  if(fragment.statusCode===200){assert.equal(fragment.json().result.planDigest,null);assert.equal(fragment.json().answer.operationList,undefined);}
  else assert.equal(fragment.statusCode,409,fragment.body);
 }
 const empty=await run(await ask('Список доходных операций за январь 2024'));
 assert.equal(empty.result.status,'ok');assert.deepEqual(empty.answer.operationList.rows,[]);
 for(const text of ['Список расходных операций за май 2024','Список доходных операций за апрель 2024']){
  const body=await ask(text),r=await run(body);
  assert.equal(r.result.status,'unavailable');assert.equal(r.answer.operationList,undefined);assert.equal(r.answer.analysis,undefined);
  assert.equal(r.answer.query,undefined);assert.match(r.answer.text,/Полный список операций за этот период не подтверждён/u);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
 }
 for(const text of ['Список операций','Список расходных операций по Т-Банку за январь 2024','Список расходных операций за январь 2024 дороже 1000 рублей']){
  const r=await run(await ask(text));assert.equal(r.result.planDigest,null);assert.equal(r.answer.operationList,undefined);
 }
 const disabled=await run(await ask(expenseText,off),off);assert.equal(disabled.result.planDigest,null);assert.equal(disabled.answer.operationList,undefined);
 let revoked=0;
 const race=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{revoked++;authority.forget(debits.files[0]!);},undefined,options));t.after(()=>race.close());
 const late=await ask(expenseText,race),denied=await route(race,late,cookie);ids.push(late.id);
 assert.equal(denied.statusCode,409,denied.body);assert.equal(revoked,1);assert.equal(await messages(late.id),0);
 const prior=explicit[0]!.body;
 const stale=await route(server,prior,cookie);assert.equal(stale.statusCode,409,stale.body);assert.doesNotMatch(stale.body,/operationList|120001/u);
 assert.equal((await reload(prior))?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await reload(prior))?.answer.operationList,undefined);
 assert.equal(await financeHash(user),money);assert.deepEqual([legacyCalls,mockCalls],providers);
 for(const id of ids){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE request_id=$1',[id]),0);}
});

test('merchant continuation repartitions the exact current signed population, never replays stale scope or discloses drilldown',async t=>{
 const user='merchant-signed-population',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user),provider=config.assistantProvider!;
 const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},
  createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation),providers=[legacyCalls,mockCalls];
 const run=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);return response.json();
 };
 const lineage=async(id:string)=>(await pg.owner.query(`SELECT
   ARRAY(SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS operations,
   ARRAY(SELECT file_id FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS statements`,
  [user,id])).rows[0];
 const finance=await financeHash(user),base=await ask('Расходы за ноябрь 2026'),summary=await run(base);
 assert.equal(summary.result.status,'partial');assert.equal(summary.answer.analysis.sum,'740000');
 const unrelated=await ask('А по магазинам?'),missing=await run(unrelated);
 assert.equal(missing.result.planDigest,null);assert.equal(missing.answer.merchantGroups,undefined);
 const child=nextTurn(base,'Разложи тот же итог по мерчантам?');
 const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,child);
 const response=await route(server,child,cookie);assert.equal(response.statusCode,200,response.body);
 const reply=response.json();assert.equal(reply.result.status,'partial',response.body);
 assert.equal(reply.result.understandingCalls,0);assert.equal(reply.answer.query.metric,'expenses');
 assert.equal(reply.answer.query.grouping,'merchant');assert.deepEqual(reply.answer.query.filter,{from:'2026-11-01',through:'2026-11-30'});
 assert.equal(reply.answer.analysis.sum,summary.answer.analysis.sum);
 assert.equal(reply.answer.analysis.count,summary.answer.analysis.count);
 assert.deepEqual(reply.answer.merchantGroups.groups,[
  ['Магазин A','260000'],['Магазин B','200000'],['Кафе D','120000'],['Такси C','90000'],['Связь E','50000'],['Учебная покупка','20000'],
 ].map(([label,amountMinor])=>({label,amountMinor})));
 assert.deepEqual(await lineage(child.id),await lineage(base.id));
 assert.equal(await reservations(child.id),0);assert.equal(reply.answer.result,undefined);
 const {evidence}=await observe(response,observedStages.get(child.id));
 assert.deepEqual(evidence.plan?.bindings,[]);assert.deepEqual(evidence.execution?.metrics,{invocations:1,materializations:0});
 const merchantFact=evidence.execution?.outputs[0]?.outputs[0]?.fact;
 assert.ok(merchantFact?.quality==='partial');assert.equal(merchantFact.referenceEligible,false);
 const replay=await route(server,child,cookie);assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
 assert.equal(stageDeliveries.get(child.id),1);
 const access=await call(server,'/finance/analyzer-answer-rows',{answerId:child.id,offset:0},cookie);
 assert.equal(access.statusCode,404,access.body);
 const drill=await run(nextTurn(child,'Покажи операции, из которых получился итог'));
 assert.equal(drill.result.planDigest,null);assert.equal(drill.answer.query,undefined);assert.equal(drill.answer.merchantGroups,undefined);
 assert.equal(await financeHash(user),finance);

 const knownZero=await seedEmptyCoverage('2022-01-01','2022-01-31',true,user);
 const zeroParent=await ask('Расходы за январь 2022'),zero=await run(zeroParent);
 assert.equal(zero.result.status,'ok');assert.equal(zero.answer.analysis.sum,'0');
 const zeroChild=nextTurn(zeroParent,'А теперь по магазинам?'),zeroGrouped=await run(zeroChild);
 assert.equal(zeroGrouped.result.status,'ok');assert.equal(zeroGrouped.answer.analysis.count,0);
 assert.deepEqual(zeroGrouped.answer.merchantGroups.groups,[]);assert.equal(zeroGrouped.answer.merchantGroups.totalMinor,'0');
 assert.deepEqual(await lineage(zeroChild.id),await lineage(zeroParent.id));
 syntheticRecognitionCalendar(provider).forget(knownZero[0]!);
 const revoked=await route(server,zeroChild,cookie);assert.equal(revoked.statusCode,409,revoked.body);

 const changedParent=await ask('Расходы за ноябрь 2026');assert.equal((await run(changedParent)).result.status,'partial');
 await addCashflow('2026-11-28','-1234',user,'expense');
 const stale=await run(nextTurn(changedParent,'Покажи по магазинам'));
 assert.equal(stale.result.planDigest,null);assert.equal(stale.answer.merchantGroups,undefined);
 const bankParent=await ask('Расходы по Т-Банку за ноябрь 2026');
 assert.equal((await run(bankParent)).result.status,'partial');
 const bank=await run(nextTurn(bankParent,'А по магазинам?'));
 assert.equal(bank.result.planDigest,null);assert.equal(bank.answer.merchantGroups,undefined);
 assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('one live signed category report can be re-partitioned by merchant without inheriting amounts, buckets or clocks',async t=>{
 const user='category-signed-merchant-repartition',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const outsider=await createServer({...config,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());t.after(()=>outsider.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation),seenIds:string[]=[];
 const turn=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const reply=await route(server,body,cookie);assert.equal(reply.statusCode,200,reply.body);
  seenIds.push(body.id);return reply.json() as NextRecognitionPublicationReply;
 };
 const get=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const response=await call(server,'/finance/analyzer-state',{chatId:body.chatId},cookie);
  assert.equal(response.statusCode,200,response.body);
  return response.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 };
 const lineage=async(id:string)=>(await pg.owner.query<{operations:string[];statements:string[]}>(`SELECT
  ARRAY(SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS operations,
  ARRAY(SELECT file_id FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS statements`,
 [user,id])).rows[0]!;
 const provider=config.assistantProvider!,providers=[legacyCalls,mockCalls];
 const certified=await comparisonFixture('10','12501','2023',true,user,'income');
 const hash=await financeHash(user),opening='Покажи расходы по категориям за ноябрь 2026';
 const parent=await ask(opening),initial=await turn(parent);
 assert.equal(initial.result.status,'partial');assert.equal(initial.answer.query?.grouping,'category');
 assert.equal(initial.answer.categoryGroups?.totalMinor,'740000');
 assert.ok((initial.answer.categoryGroups?.groups.length??0)>1);

 const request2=nextTurn(parent,'Сгруппируй этот отчёт по мерчантам?');
 const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,request2);
 const response=await route(server,request2,cookie);
 assert.equal(response.statusCode,200,response.body);
 const reply=response.json() as NextRecognitionPublicationReply;seenIds.push(request2.id);
 assert.equal(reply.result.status,'partial',response.body);
 assert.equal(reply.answer.query?.metric,'expenses');assert.equal(reply.answer.query?.grouping,'merchant');
 assert.deepEqual(reply.answer.query?.filter,{from:'2026-11-01',through:'2026-11-30'});
 assert.equal(reply.answer.categoryGroups,undefined);
 assert.equal(reply.answer.merchantGroups?.sourceCoverage,'unverified');
 assert.deepEqual(reply.answer.merchantGroups?.groups,[
  ['Магазин A','260000'],['Магазин B','200000'],['Кафе D','120000'],['Такси C','90000'],['Связь E','50000'],['Учебная покупка','20000'],
 ].map(([label,amountMinor])=>({label,amountMinor})));
 assert.deepEqual(await lineage(request2.id),await lineage(parent.id));
 const {evidence,financialBeforeHash,financialAfterHash}=await observe(response,observedStages.get(request2.id));
 assert.equal(financialBeforeHash,financialAfterHash);
 assert.equal(evidence.stageJournal.localRouteTrace?.path,'local');
 assert.deepEqual(evidence.plan?.bindings,[]);assert.deepEqual(evidence.execution?.metrics,{invocations:1,materializations:0});
 assert.deepEqual(evidence.semantic?.semantic.tasks[0]?.context,{mode:'edit',ref:'h1',changes:[{op:'set',target:'analysis.grouping',value:'merchant'}]});
 const saved=(await get(request2));assert.equal(saved?.recognitionDisplay.kind,'current_verified');assert.deepEqual(saved?.answer,reply.answer);
 assert.equal((await get(parent))?.recognitionDisplay.kind,'historical_unavailable');
 const sameId=await turn(request2);assert.equal(sameId.result.replayed,true);assert.deepEqual(sameId.answer,reply.answer);
 assert.equal(stageDeliveries.get(request2.id),1);assert.equal(saved?.actionId,null);
 for(const id of owner.seeded.values())assert.ok(!response.body.includes(id));
 assert.equal((await route(outsider,request2,foreignCookie)).statusCode,409);
 assert.equal((await call(outsider,'/finance/analyzer-state',{chatId:request2.chatId},foreignCookie)).statusCode,404);
 assert.equal((await call(server,'/finance/analyzer-answer-rows',{answerId:request2.id,offset:0},cookie)).statusCode,404);

 // A full explicit new topic does not inherit the previous report's period,
 // metric or partition. The observed income here is 45,000 + 300 RUB.
 const independent=await turn(nextTurn(request2,'Покажи сумму доходов за октябрь 2026'));
 assert.equal(independent.result.status,'partial');assert.equal(independent.answer.analysis?.value,'4530000');
 assert.equal(independent.answer.query?.metric,'income');assert.equal(independent.answer.query?.grouping,'none');
 assert.equal(independent.answer.merchantGroups,undefined);
 assert.deepEqual(independent.answer.query?.filter,{from:'2026-10-01',through:'2026-10-31'});

 const fresh=await turn(await ask('А теперь по магазинам?'));
 assert.equal(fresh.result.planDigest,null);assert.equal(fresh.answer.merchantGroups,undefined);
 for(const disallowed of ['Покажи эту сумму по магазинам','А по магазинам, но без Такси?','А по магазинам после 22 часов?']){
  const grouped=await ask(opening);assert.equal((await turn(grouped)).result.status,'partial');
  const denied=await turn(nextTurn(grouped,disallowed));
  assert.equal(denied.result.planDigest,null,disallowed);assert.equal(denied.answer.merchantGroups,undefined);
  assert.equal(denied.answer.analysis,undefined);
 }

 // Independent authenticated non-archive lane: an explicitly bounded income
 // report over both certified statement accounts. This is not an expense
 // rewrite, an inferred current date or an unsigned zero.
 const full=await ask('Доходы с 1 по 31 октября 2023 по категориям'),known=await turn(full);
 assert.equal(known.result.status,'ok');assert.equal(known.answer.categoryGroups?.totalMinor,'12501');
 const done=nextTurn(full,'А теперь по магазинам?'),complete=await turn(done);
 assert.equal(complete.result.status,'ok');assert.equal(complete.answer.query?.metric,'income');
 assert.deepEqual(complete.answer.merchantGroups?.groups,[{label:'Учебное поступление',amountMinor:'12501'}]);
 assert.equal(complete.answer.merchantGroups?.sourceCoverage,'reconciled');
 assert.deepEqual(await lineage(done.id),{operations:[certified.operation],statements:certified.files});
 const unknown=await ask('Расходы по категориям за февраль 2021'),empty=await turn(unknown);
 assert.equal(empty.result.status,'unavailable');assert.equal(empty.answer.analysis,undefined);
 const notZero=await turn(nextTurn(unknown,'А теперь по магазинам?'));
 assert.equal(notZero.result.planDigest,null);assert.equal(notZero.answer.merchantGroups,undefined);
 syntheticRecognitionCalendar(provider).forget(certified.files[0]!);
 const revoked=await route(server,done,cookie);assert.equal(revoked.statusCode,409,revoked.body);
 assert.equal((await get(done))?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await get(done))?.answer.merchantGroups,undefined);
 assert.equal(await financeHash(user),hash);

 const staleParent=await ask(opening);assert.equal((await turn(staleParent)).result.status,'partial');
 const workspace=await within(user,db=>financeView(db,user));
 const change=await call(server,'/finance/edit',{actionId:randomUUID(),generation:workspace.generation,revision:workspace.revision,
  intent:{kind:'operation',id:owner.seeded.get(10),patch:{comment:'Учебная проверка текущей ревизии'}}},cookie);
 assert.equal(change.statusCode,200,change.body);
 const expectedAfterEdit=await financeHash(user);
 const stale=await turn(nextTurn(staleParent,'Разбей тот же отчёт по магазинам'));
 assert.equal(stale.result.planDigest,null);assert.equal(stale.answer.merchantGroups,undefined);
 assert.equal(await financeHash(user),expectedAfterEdit);assert.deepEqual([legacyCalls,mockCalls],providers);
 for(const id of seenIds)assert.equal(await reservations(id),0);
});

test('purchase counts, mean and median carry different units and preserve empty-window and owner semantics',async t=>{
  const user='distinct-purchase-statistics',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const localConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(localConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  t.after(()=>server.close());const ask=(q:string)=>request(server,q,cookie,owner.generation);
  for(const [text,stat,metric,v,sum,count] of [
   ['Какова средняя сумма покупки за октябрь 2026?','mean','gross_expenses','122000','610000',5],
   ['Какова медианная сумма покупки за октябрь 2026?','median','gross_expenses','100000','610000',5],
   ['Покажи медианную сумму покупок с 1 по 30 ноября 2026','median','gross_expenses','105000','780000',6],
   ['Покажи среднюю сумму покупок за ноябрь 2026','mean','gross_expenses','130000','780000',6],
   ['Сколько покупок было в октябре 2026?','sum','operation_count','5','5',5],
   ['Посчитай количество покупок за ноябрь 2026','sum','operation_count','6','6',6],
  ] as const){
   const b=await ask(text),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);const v1=r.json();
   assert.equal(v1.result.status,'partial',JSON.stringify({text,v1}));assert.equal(v1.answer.analysis.statistic,stat);
   assert.equal(v1.answer.analysis.sum,sum);assert.equal(v1.answer.analysis.value,v);assert.equal(v1.answer.analysis.count,count);
   assert.equal(v1.answer.query.metric,metric);assert.equal(v1.answer.query.filter.kind,'purchase');
   assert.equal(v1.answer.analysis.unit,stat==='sum'?'count':'money');
   assert.match(v1.answer.text,/Полнота выписок не подтверждена/u);
   assert.equal(v1.answer.proposal,undefined);assert.equal(v1.result.understandingCalls,0);
   assert.ok(!(await route(server,b,foreignCookie)).json().answer);
   assert.equal((await route(server,b,cookie)).json().result.replayed,true);assert.equal(await reservations(b.id),0);
  }
  for(const q of ['Количество покупок','Средняя сумма покупки','Медианный чек']){
   const b=await ask(q+' за январь 2022'),v=(await route(server,b,cookie)).json();assert.equal(v.answer.mode,'unavailable');
   assert.equal(v.answer.analysis,undefined);
  }
  await seedEmptyCoverage('2022-01-01','2022-01-31',true,user);
  for(const [q,stat] of [['Количество покупок','sum'],['Средняя сумма покупки','mean'],['Медианный чек','median']]){
   const b=await ask(q+' за январь 2022'),v=(await route(server,b,cookie)).json();
   if(stat==='sum'){assert.equal(v.result.status,'ok');assert.equal(v.answer.analysis.value,'0');assert.equal(v.answer.analysis.unit,'count');}
   else{assert.equal(v.answer.mode,'unavailable');assert.equal(v.answer.analysis,undefined);assert.match(v.answer.text,/Не хватает подтверждённых данных/u);}
  }
  // Four physical debits in another period. Three terminal rows of the first
  // debit (including a non-expense neutral part) must not become three
  // purchases. Effective gross purchase contributions: 100,101,104,999;
  // median (101+104)/2=102.5 => 103 kopecks, mean 326. This is not a
  // mean of signed bank debits, transactions incl. refunds, or terminal rows.
  const mixed=await addCashflow('2024-06-02','-200',user,'expense');
  for(const [day,minor] of [['03','-101'],['04','-104'],['05','-999']])await addCashflow('2024-06-'+day,minor!,user,'expense');
  await addCashflow('2024-06-06','150000',user,'income');
  await within(user,async db=>{
   const w=await financeView(db,user),id=randomUUID();
   await previewFinance(db,user,{actionId:id,generation:w.generation,revision:w.revision,intent:{kind:'components',id:mixed,
    parts:[{type:'other',amountMinor:'-31',role:'expense'},{type:'other',amountMinor:'-69',role:'expense'},{type:'other',amountMinor:'-100',role:'neutral'}]}});
   await commitFinance(db,user,{actionId:id});
  });
  for(const [q,expected] of [['Количество покупок','4'],['Средний чек','326'],['Медианный чек','103']]){
   const b=await ask(q+' за июнь 2024'),r=await route(server,b,cookie),v=r.json();
   assert.equal(v.result.status,'partial');assert.equal(v.answer.analysis.value,expected);assert.equal(v.answer.analysis.count,4);
   if(q!=='Количество покупок'){assert.equal(v.answer.analysis.sum,'1304');assert.match(v.answer.text,/расходная часть каждой учтённой покупки до возвратов/u);}
  }
  const {files,operation}=await comparisonFixture('11','-7250','2023',true,user,'expense');
  const exact=[];
  for(const [q,expected] of [['Количество покупок','1'],['Средний чек','7250'],['Медианный чек','7250']]){
   const b=await ask(q+' за ноябрь 2023'),observe=await beginLocalRecognitionHttpObservation(pg.owner,user,b);
   const r=await route(server,b,cookie),v=r.json();assert.equal(v.result.status,'ok');assert.equal(v.answer.analysis.value,expected);
   const {evidence}=await observe(r,observedStages.get(b.id));
   const fact=evidence.execution!.outputs[0]!.outputs[0]!.fact;
   assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.contributorDigest,recognitionDigest([operation]));
   assert.equal(fact.provenance.fileDigest,recognitionDigest(files));assert.equal(await reservations(b.id),0);exact.push(b);
  }
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
  for(const b of exact)assert.equal((await route(server,b,cookie)).statusCode,409);
});

test('S14/S15 extrema return selected purchases only for a currently certified complete window, with no legacy handles',async t=>{
  const user='distinct-purchase-extrema',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
  const ask=(q:string)=>request(server,q,cookie,owner.generation);
  const {files,operation}=await comparisonFixture('11','-7250','2023',true,user,'expense',[{day:'2023-11-16',minor:'-7250'},{day:'2023-11-17',minor:'-125'}]);
  const before=await financeHash(user),exact=[];
  for(const [q,stat] of [['Самая большая покупка ноября 2023','max'],['Покажи самую маленькую покупку за ноябрь 2023','min']]){
   const b=await ask(q!),r=await route(server,b,cookie),v=r.json();assert.equal(r.statusCode,200,r.body);assert.equal(v.result.status,'ok',r.body);
   const value=stat==='max'?'7250':'125';assert.equal(v.answer.analysis.value,value);assert.equal(v.answer.analysis.statistic,stat);assert.equal(v.answer.query.grouping,'operation');
   assert.equal(v.answer.purchaseExtrema.matchCount,stat==='max'?2:1);assert.deepEqual(v.answer.purchaseExtrema.rows.map((r:{day:string})=>r.day).sort(),stat==='max'?['2023-11-15','2023-11-16']:['2023-11-17']);const [row]=v.answer.purchaseExtrema.rows;
   assert.deepEqual(Object.keys(row).sort(),['amountMinor','day','label']);assert.equal(row.amountMinor,value);
   assert.equal(typeof row.label,'string');assert.ok(row.label);assert.ok(!r.body.includes(operation));assert.equal(v.answer.result,undefined);
   assert.equal(v.answer.widget,undefined);assert.equal(v.answer.proposal,undefined);assert.equal(v.result.understandingCalls,0);assert.equal(await reservations(b.id),0);
   const replay=await route(server,b,cookie);assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,v.answer);
   assert.notEqual((await route(server,b,foreignCookie)).statusCode,200);exact.push(b);
  }
  for(const q of ['Самая большая покупка октября 2026','Самая маленькая покупка октября 2026']){
   const b=await ask(q),r=await route(server,b,cookie);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().answer.mode,'unavailable',r.body);assert.equal(r.json().answer.purchaseExtrema,undefined);
   assert.equal(r.json().result.understandingCalls,0);
  }
  assert.equal(await financeHash(user),before);
  await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
  for(const b of exact)assert.equal((await route(server,b,cookie)).statusCode,409);
});

test('adjacent authorized totals recompute chronologically and both signed parents remain mandatory',async t=>{
  // Isolate the quota for this diagnostic: no user-facing limit is relaxed.
  const user='adjacent-period-test',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const ownConfig={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  t.after(()=>server.close());
  await comparisonFixture('10','12500','2023',true,user);
  await comparisonFixture('11','20000','2023',true,user);
  const send=(app:typeof server,body:Awaited<ReturnType<typeof request>>,using=cookie)=>route(app,body,using);
  // The implicit operator names no operand. Two signed adjacent single reads,
  // the latter a genuine period edit, supply recipes only, never prior values.
  const ask=async(question:string)=>request(server,question,cookie,owner.generation);
  const chain=async(a:string,b:string)=>{
    const one=await ask(a),first=await send(server,one);assert.equal(first.statusCode,200,first.body);
    const two=nextTurn(one,b),second=await send(server,two);assert.equal(second.statusCode,200,second.body);
    return {one,two,first:first.json(),second:second.json()};
  };
  for(const [a,b,verb] of [
   ['октябрь','ноябрь','Сравни'],['ноябрь','октябрь','Сопоставьте оба периода!']
  ]){
   const {two,first,second}=await chain('Доходы за '+a+' 2023 года','А за '+b+'?');
   assert.equal(first.result.status,'ok');assert.equal(second.answer.followUp,true);
   const three=nextTurn(two,verb!),seen=await beginLocalRecognitionHttpObservation(pg.owner,user,three);
   const response=await send(server,three);assert.equal(response.statusCode,200,response.body);
   const r=response.json();assert.equal(r.result.status,'ok',response.body);
   assert.equal(r.answer.followUp,true);assert.equal(r.result.understandingCalls,0);
   assert.match(r.answer.text,/второй период минус первый\): 75,00 ₽/u);
   const captured=await seen(response,observedStages.get(three.id));
   const delta=captured.evidence.execution?.outputs[0]?.outputs[0]?.fact;assert.ok(delta?.quality==='exact');
   assert.deepEqual(delta.provenance.orderedMinor,['12500','20000']);
   assert.deepEqual(captured.evidence.plan?.bindings.map(b=>b.proof.version),
    ['fresh_adjacent_ledger_comparison/1','fresh_adjacent_ledger_comparison/1']);
   assert.equal(captured.financialBeforeHash,captured.financialAfterHash);
   const replay=await send(server,three);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,r.answer);
   const foreign=await send(server,three,foreignCookie);assert.notEqual(foreign.statusCode,200);assert.doesNotMatch(foreign.body,/75,00 ₽/u);
   assert.equal(await reservations(three.id),0);
  }
  // Verified wording alone is not authority: two independent questions, one
  // window repeated, a longer chain or an added qualifier cannot grant a pair.
  for(const [a,b,last] of [
   ['Доходы за октябрь 2023','Доходы за ноябрь 2023','Сравни'],
   ['Доходы за октябрь 2023','А за октябрь?','Сопоставь их'],
   ['Доходы за октябрь 2023','А за ноябрь?','Сравни их без зарплаты'],
  ]){
   const {two}=await chain(a!,b!);
   const three=nextTurn(two,last!),denied=await send(server,three);
   assert.equal(denied.statusCode,200,denied.body);assert.equal(denied.json().result.planDigest,null,last);
  }
  const unsigned=await chain('Расходы за октябрь 2026','А за ноябрь?');
  assert.equal(unsigned.first.result.status,'partial');assert.equal(unsigned.second.result.status,'partial');
  const unconfirmed=await send(server,nextTurn(unsigned.two,'Сопоставь их'));
  assert.equal(unconfirmed.statusCode,200,unconfirmed.body);assert.equal(unconfirmed.json().result.status,'unavailable');
  assert.ok(unconfirmed.json().result.planDigest);assert.equal(unconfirmed.json().answer.followUp,true);
  assert.doesNotMatch(unconfirmed.json().answer.text,/\d+[,.]\d+ ₽/u);
  // Check wider or stale ancestry before any amount is published: no choosing
  // two from a sequence of three, and losing the pinned origin at C10 revokes both.
  const multiple=await chain('Доходы за октябрь 2023','А за ноябрь?');
  const more=nextTurn(multiple.two,'А за октябрь?');assert.equal((await send(server,more)).json().answer.followUp,true);
  const ambiguous=await send(server,nextTurn(more,'Сопоставь их'));
  assert.equal(ambiguous.statusCode,200,ambiguous.body);assert.equal(ambiguous.json().result.planDigest,null);
  const race=await chain('Доходы за октябрь 2023','А за ноябрь?');
  const lost=nextTurn(race.two,'Сравни эти периоды'),late=await createServer(ownConfig,createRecognitionHttpTestRuntime(undefined,async()=>{
    assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,race.one.id])).rowCount,1);
  },rememberStages));
  try{
   const denied=await send(late,lost);assert.equal(denied.statusCode,409,denied.body);
   assert.equal(await messages(lost.id),0);assert.equal(await reservations(lost.id),0);
  }finally{await late.close();}
  const replayChain=await chain('Доходы за ноябрь 2023','А за октябрь?');
  const wasCurrent=nextTurn(replayChain.two,'Сопоставь их');
  assert.equal((await send(server,wasCurrent)).json().result.status,'ok');
  await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,replayChain.two.id]);
  const noReplay=await send(server,wasCurrent);
  assert.equal(noReplay.statusCode,409,noReplay.body);assert.doesNotMatch(noReplay.body,/75,00 ₽/u);
});

test('exact authenticated ledger comparison computes two fresh totals and signed delta with both statement scopes', async()=>{
  const text='Сравни доходы за октябрь 2023 года и ноябрь 2023 года';
  const left=await comparisonFixture('10','12500');
  const revision=await ensureUnfilteredRecognitionScope();
  const body={...await request(local,text),globalRevision:revision}, missing=await route(local,body);
  assert.equal(missing.statusCode,200,missing.body);
  assert.equal(missing.json().result.status,'unavailable');
  assert.match(missing.json().answer.text,/не удалось подтвердить оба итога/u);
  assert.doesNotMatch(missing.json().answer.text,/\d+,\d+ ₽/u);
  const unavailablePlan=observedStages.get(body.id)?.find(x=>x.stage==='compiled_plan');
  assert.deepEqual(unavailablePlan?.visibleRoots,['cmp']);
  assert.equal(await reservations(body.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
  const right=await comparisonFixture('11','20000');
  const fresh=nextTurn(body,text);
  const observed=await beginLocalRecognitionHttpObservation(pg.owner,'first',fresh);
  const res=await route(local,fresh);
  assert.equal(res.statusCode,200,res.body);
  const {answer,result}=res.json();
  assert.equal(result.status,'ok');assert.equal(result.understandingCalls,0);
  // Independently computed from fixture: 20,000 minus 12,500 minor RUB.
  assert.match(answer.text,/1\. С 2023-10-01 до 2023-11-01 \(не включая\): 125,00 ₽/u);
  assert.match(answer.text,/2\. С 2023-11-01 до 2023-12-01 \(не включая\): 200,00 ₽/u);
  assert.match(answer.text,/Разница \(второй период минус первый\): 75,00 ₽/u);
  assert.equal(answer.query,undefined);assert.equal(answer.proposal,undefined);
  const stages=observedStages.get(fresh.id);
  const semantic=stages?.find(x=>x.stage==='verified_local_semantic');
  const compiled=stages?.find(x=>x.stage==='compiled_plan');
  assert.equal(semantic?.mode,'ledger_comparison');
  assert.deepEqual(compiled?.visibleRoots,['cmp']);assert.equal(compiled?.bindings.length,2);
  assert.deepEqual(compiled?.plan.outputs,[{ref:'cmp',output:'comparison.delta'}]);
  const support=await observed(res,stages);
  assert.equal(support.financialBeforeHash,support.financialAfterHash);
  assert.ok(support.evidence.stageJournal.localRouteTrace);
  const delta=support.evidence.execution?.outputs[0]?.outputs[0]?.fact;
  assert.ok(delta?.quality==='exact');assert.equal(delta.value,'7500');
  assert.equal(delta?.provenance.deltaOrder,'second_minus_first');
  assert.deepEqual(delta?.provenance.orderedMinor,['12500','20000']);
  const files=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE message_id=$1 ORDER BY file_id',[fresh.id])).rows.map(r=>r.file_id);
  assert.deepEqual(files,[...left.files,...right.files].sort());
  const transactions=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE message_id=$1 ORDER BY transaction_id',[fresh.id])).rows.map(r=>r.transaction_id);
  assert.deepEqual(transactions,[left.operation,right.operation].sort());
  assert.equal(await reservations(fresh.id),0);assert.equal(await messages(fresh.id),1);
  const foreign=await route(local,fresh,foreignCookie);
  assert.notEqual(foreign.statusCode,200);assert.doesNotMatch(foreign.body,/125,00 ₽|200,00 ₽/u);
  const replay=await route(local,fresh);
  assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);assert.equal(replay.json().answer.text,answer.text);
  const currentView=await call(local,'/finance/analyzer-state',{chatId:fresh.chatId},firstCookie);
  assert.equal(currentView.statusCode,200,currentView.body);
  const activeReply=currentView.json().chats.find((c:{id:string})=>c.id===fresh.chatId).messages.find((m:{id:string})=>m.id===fresh.id);
  assert.equal(activeReply.recognitionDisplay.kind,'current_verified');
  assert.equal(activeReply.answer.text,answer.text);
  // The result is not sorted by date: an explicitly reversed prompt must
  // preserve the user's first/second operands and reverse the actual delta.
  const reverse=nextTurn(fresh,'Сравни доходы за ноябрь 2023 года и октябрь 2023 года');
  const observeReverse=await beginLocalRecognitionHttpObservation(pg.owner,'first',reverse);
  const reversed=await route(local,reverse);
  assert.equal(reversed.statusCode,200,reversed.body);
  assert.equal(reversed.json().result.status,'ok');assert.equal(reversed.json().result.understandingCalls,0);
  assert.match(reversed.json().answer.text,/1\. С 2023-11-01 до 2023-12-01 \(не включая\): 200,00 ₽/u);
  assert.match(reversed.json().answer.text,/2\. С 2023-10-01 до 2023-11-01 \(не включая\): 125,00 ₽/u);
  assert.match(reversed.json().answer.text,/Разница \(второй период минус первый\): −75,00 ₽/u);
  const reverseSupport=await observeReverse(reversed,observedStages.get(reverse.id));
  const reversedDelta=reverseSupport.evidence.execution?.outputs[0]?.outputs[0]?.fact;
  assert.equal(reverseSupport.financialBeforeHash,reverseSupport.financialAfterHash);
  assert.ok(reversedDelta?.quality==='exact');assert.equal(reversedDelta.value,'-7500');assert.equal(reversedDelta.provenance.deltaOrder,'second_minus_first');
  assert.deepEqual(reversedDelta?.provenance.orderedMinor,['20000','12500']);
  assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE message_id=$1 ORDER BY file_id',[reverse.id])).rows.map(r=>r.file_id),files);
  assert.equal(await reservations(reverse.id),0);
  await within('first',async db=>{
    const state=await financeView(db,'first');
    await editFinance(db,'first',{actionId:randomUUID(),generation:state.generation,revision:state.revision,
      intent:{kind:'operation',id:right.operation,patch:{analyticsOverride:'exclude'}}});
  });
  const changed=nextTurn(fresh,text), recalc=await route(local,changed);
  assert.equal(recalc.statusCode,200,recalc.body);
  assert.match(recalc.json().answer.text,/второй период минус первый\): −125,00 ₽/u);
  assert.equal((await route(local,fresh)).statusCode,409,'old comparison cannot impersonate current work or historical scalar');
  await within('first',db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id='first' AND id=$1",[right.files[0]]));
  assert.equal(await messages(changed.id),0);
  assert.equal((await route(local,changed)).statusCode,409);
});

test('two verified calendar-day expense means keep unequal divisors, explicit baseline and partial-source boundaries',async t=>{
 const user='calendar-daily-mean-signed-comparison',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const outsider=await createServer({...config,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());t.after(()=>outsider.close());
 const ask=(q:string)=>request(server,q,cookie,owner.generation),seen:string[]=[];
 const firstRange={from:'2023-02-01',through:'2023-02-03'},secondRange={from:'2023-02-04',through:'2023-02-10'};
 const firstId=await addCashflow('2023-02-01','-1201',user,'expense'),secondId=await addCashflow('2023-02-10','-7000',user,'expense');
 const firstFiles=await matchedComparisonFixtureFiles(firstRange,[{id:firstId,day:'2023-02-01',minor:'-1201'}],true,user,'expense');
 const secondFiles=await matchedComparisonFixtureFiles(secondRange,[{id:secondId,day:'2023-02-10',minor:'-7000'}],true,user,'expense');
 await seedEmptyCoverage('2023-03-01','2023-03-03',true,user);
 const hash=await financeHash(user),providers=[legacyCalls,mockCalls];
 const start='средние расходы за календарный день с 2023-02-01 по 2023-02-03',last='с 2023-02-04 по 2023-02-10';
 const run=async(body:Awaited<ReturnType<typeof ask>>)=>{
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);
  seen.push(body.id);return response.json() as NextRecognitionPublicationReply;
 };
 const measured=await ask('Сравни '+start+' и '+last);
 const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,measured),r=await route(server,measured,cookie);
 assert.equal(r.statusCode,200,r.body);seen.push(measured.id);
 const exact=r.json() as NextRecognitionPublicationReply,e=await observe(r,observedStages.get(measured.id));
 assert.equal(e.financialBeforeHash,e.financialAfterHash);
 assert.equal(e.evidence.stageJournal.localRouteTrace?.path,'local');
 assert.deepEqual(e.evidence.execution?.metrics,{invocations:2,materializations:0});
 assert.deepEqual(e.evidence.plan?.bindings,[]);assert.equal(exact.result.status,'ok');assert.equal(exact.result.understandingCalls,0);
 assert.deepEqual(exact.answer.query?.filter,secondRange);assert.deepEqual(exact.answer.query?.options?.comparisonPeriod,firstRange);
 assert.equal(exact.answer.analysis?.calendarDays,7);assert.equal(exact.answer.analysis?.previousCalendarDays,3);
 assert.equal(exact.answer.analysis?.sum,'7000');assert.equal(exact.answer.analysis?.value,'1000');
 assert.deepEqual(exact.answer.analysis?.comparison,{previousValue:'400',difference:'600'});
 assert.match(exact.answer.text,/Базовый период:.*4,00 ₽.*3 календарных дней/u);
 assert.match(exact.answer.text,/Сравниваемый период:.*10,00 ₽.*7 календарных дней/u);
 assert.match(exact.answer.text,/Разница показанных средних.*6,00 ₽ в день/u);
 assert.ok(e.evidence.execution?.outputs.every(root=>root.outputs[0]?.fact.quality==='exact'&&!root.outputs[0].fact.referenceEligible));
 const transactionIds=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY 1',[user,measured.id])).rows.map(d=>d.transaction_id);
 const files=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY 1',[user,measured.id])).rows.map(d=>d.file_id);
 assert.deepEqual(transactionIds,[firstId,secondId].sort());assert.deepEqual(files,[...firstFiles,...secondFiles].sort());
 for(const id of [...transactionIds,...files])assert.ok(!r.body.includes(id));
 assert.equal(exact.answer.widget,undefined);assert.equal(exact.answer.proposal,undefined);assert.equal(exact.answer.result,undefined);
 const replay=await run(measured);assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,exact.answer);
 const state=async()=>{const v=await call(server,'/finance/analyzer-state',{chatId:measured.chatId},cookie);assert.equal(v.statusCode,200,v.body);
  return v.json().chats.find((c:{id:string})=>c.id===measured.chatId)?.messages.find((m:{id:string})=>m.id===measured.id);};
 assert.equal((await state())?.recognitionDisplay.kind,'current_verified');assert.deepEqual((await state())?.answer,exact.answer);
 assert.equal((await route(outsider,measured,foreignCookie)).statusCode,409);
 assert.equal((await call(outsider,'/finance/analyzer-state',{chatId:measured.chatId},foreignCookie)).statusCode,404);
 assert.equal((await call(server,'/finance/analyzer-answer-rows',{answerId:measured.id,offset:0},cookie)).statusCode,404);

 const reverse=await run(await ask('Сопоставь '+start+' относительно периода '+last));
 assert.equal(reverse.result.status,'ok');assert.deepEqual(reverse.answer.query?.filter,firstRange);
 assert.deepEqual(reverse.answer.analysis?.comparison,{previousValue:'1000',difference:'-600'});
 const zero=await run(await ask('Сравни средние расходы за календарный день с 2023-03-01 по 2023-03-03 и '+last));
 assert.equal(zero.result.status,'ok');assert.deepEqual(zero.answer.analysis?.comparison,{previousValue:'0',difference:'1000'});
 assert.doesNotMatch(zero.answer.text,/%/u);
 const partial=await run(await ask('Сравни '+start+' и за ноябрь 2026'));
 assert.equal(partial.result.status,'partial');assert.equal(partial.answer.query,undefined);assert.equal(partial.answer.analysis,undefined);
 assert.equal(partial.answer.report?.sections.length,2);
 assert.match(partial.answer.text,/Только по сохранённым операциям; полнота выписок не подтверждена/u);
 assert.match(partial.answer.text,/Без сверенных данных за оба периода разница недоступна/u);
 assert.deepEqual(partial.answer.report?.facts,[]);
 const missing=await run(await ask('Сравни '+start+' и за январь 2020'));
 assert.equal(missing.result.status,'partial');assert.equal(missing.answer.report?.sections[1]?.error?.code,'UNAVAILABLE');
 assert.equal(missing.answer.analysis,undefined);assert.doesNotMatch(missing.answer.text,/0,00 ₽/u);
 for(const q of ['Сравни '+start+' и с 2023-02-02 по 2023-02-10','Сравни '+start+' и за февраль',
  'Сравни '+start+' и '+last+' только по Т-Банку','Сравни '+start+' и '+last+' в процентах']){
  assert.equal((await run(await ask(q))).result.planDigest,null,q);
 }
 syntheticRecognitionCalendar(config.assistantProvider!).forget(firstFiles[0]!);
 const revoked=await route(server,measured,cookie);assert.equal(revoked.statusCode,409,revoked.body);
 const after=await state();assert.equal(after?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(after?.answer.analysis,undefined);assert.doesNotMatch(after?.answer.text??'',/₽/u);
 assert.equal(await financeHash(user),hash);assert.deepEqual([legacyCalls,mockCalls],providers);
 for(const id of seen)assert.equal(await reservations(id),0);
});

test('Recognition-owned message IDs cannot authorize legacy details, proposals, context or resume; unrelated legacy still works',async()=>{
 const initialGlobal=Number((await pg.owner.query("SELECT revision FROM finance.analyzer_globals WHERE user_id='first'")).rows[0]?.revision??0);
 const reset=await call(local,'/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:initialGlobal,filter:{},touched:['period']}},firstCookie);
 assert.equal(reset.statusCode,200,reset.body);
 const known={...await request(local,'Доходы за август 2026 года'),globalRevision:reset.json().revision as number};
 const issued=await route(local,known);assert.equal(issued.statusCode,200,issued.body);assert.equal(issued.json().result.status,'ok');
 const legacy={id:randomUUID(),chatId:known.chatId,text:'Расходы по категориям за октябрь 2026',filter:{}};
 const ordinary=await call(local,'/finance/analyzer-query',legacy,firstCookie);assert.equal(ordinary.statusCode,200,ordinary.body);
 const ordinaryAnswer=ordinary.json().answer;
 assert.equal(ordinaryAnswer.query.grouping,'category');
 const pages=await call(local,'/finance/analyzer-answer-rows',{answerId:legacy.id,offset:0},firstCookie);assert.equal(pages.statusCode,200,pages.body);assert.ok(pages.json().total>0);
 const sameLegacy=await call(local,'/finance/analyzer-query',legacy,firstCookie);assert.equal(sameLegacy.statusCode,200,sameLegacy.body);
 assert.deepEqual(sameLegacy.json().answer,ordinaryAnswer);

 // Defensive integrity fixture: the private DB row has a well-formed legacy
 // shape while its independent, server-originated Recognition identity remains
 // unchanged. Routes must refuse it without interpreting or exposing it.
 const original=(await pg.owner.query('SELECT answer,context FROM finance.analyzer_message WHERE id=$1',[known.id])).rows[0];
 const sentinel='SYNTHETIC_OWNED_LEGACY_SHAPE';
 await pg.owner.query('UPDATE finance.analyzer_message SET answer=$2,context=$3 WHERE id=$1',
  [known.id,JSON.stringify({...ordinaryAnswer,text:sentinel}),JSON.stringify(ordinaryAnswer.query)]);
 const actionId=randomUUID(),contextId=randomUUID(),beforeCalls=legacyCalls+mockCalls;
 const noRuntime=await createServer(config);
 try{
  for(const cookie of [firstCookie,foreignCookie]){
   const rows=await call(noRuntime,'/finance/analyzer-answer-rows',{answerId:known.id,offset:0},cookie);
   assert.equal(rows.statusCode,404,rows.body);assert.equal(rows.json().code,'NOT_FOUND');assert.doesNotMatch(rows.body,new RegExp(sentinel));
   const action=await call(noRuntime,'/finance/analyzer-propose',{actionId,tool:{name:'set_inclusion',answerId:known.id,value:'exclude'}},cookie);
   assert.equal(action.statusCode,404,action.body);assert.equal(action.json().code,'NOT_FOUND');assert.doesNotMatch(action.body,new RegExp(sentinel));
  }
  const context=await call(noRuntime,'/finance/analyzer-query',{...legacy,id:contextId,contextId:known.id},firstCookie);
  assert.equal(context.statusCode,409,context.body);assert.equal(context.json().code,'CONTEXT_UNAVAILABLE');
  const sameId=await call(noRuntime,'/finance/analyzer-query',{...legacy,id:known.id},firstCookie);
  assert.equal(sameId.statusCode,409,sameId.body);assert.equal(sameId.json().code,'ACTION_REUSED');
  const resume=await route(noRuntime,known);
  assert.equal(resume.statusCode,409,resume.body);assert.equal(resume.json().code,'AI_CHAT_PROTOCOL_CHANGED');
  const stored=(await pg.owner.query('SELECT action_id FROM finance.analyzer_message WHERE id=$1',[known.id])).rows[0];
  assert.equal(stored.action_id,null);assert.equal(await count('SELECT count(*) AS n FROM finance.action WHERE id=$1',[actionId]),0);
  assert.equal(await messages(contextId),0);assert.equal(await reservations(known.id),0);assert.equal(legacyCalls+mockCalls,beforeCalls);
 }finally{
  await noRuntime.close();
  await pg.owner.query('UPDATE finance.analyzer_message SET answer=$2,context=$3 WHERE id=$1',
   [known.id,JSON.stringify(original.answer),original.context===null?null:JSON.stringify(original.context)]);
 }
});

test('calendar daily mean preserves the read-only verified partial result, denominator and unchanged request controls', async () => {
  for (const [question,value,sum,days,from,through] of [
    ['Сколько трачу за день, включая дни без операций, за октябрь 2026','19677','610000',31,'2026-10-01','2026-10-31'],
    ['Посчитай средние траты за день с учетом дней без операций за ноябрь 2026','24667','740000',30,'2026-11-01','2026-11-30'],
    ['Рассчитай средние расходы на календарный день по всем календарным дням с 1 по 10 октября 2026','46000','460000',10,'2026-10-01','2026-10-10'],
    ['Сколько трачу за день, включая дни без операций, с 10 по 10 ноября 2026','-40000','-40000',1,'2026-11-10','2026-11-10'],
  ] as const) {
    const { requestBody, reply, artifacts } = await checkedLocal(question,await ensureUnfilteredRecognitionScope());
    assert.equal(reply.result.status,'partial',question);
    assert.equal(reply.result.understandingCalls,0);
    assert.equal(await reservations(requestBody.id),0);
    assert.equal(artifacts.financialAfterHash,artifacts.financialBeforeHash);
    const {query,analysis}=reply.answer;
    assert.equal(query.metric,'expenses');
    assert.equal(query.grouping,'none');
    assert.equal(query.filter.from,from);
    assert.equal(query.filter.through,through);
    assert.equal(analysis.analysisMode,'calendar_daily_mean');
    assert.equal(analysis.calendarDays,days);
    assert.equal(analysis.value,value);
    assert.equal(analysis.sum,sum);
    assert.match(analysis.notes[0],/Полнота выписок не подтверждена/u);
    for(const legacy of ['widget','result','proposal'])assert.ok(!Object.hasOwn(reply.answer,legacy));
    assert.deepEqual(artifacts.evidence.plan!.plan.outputs.map(o=>o.output),[recognitionResultKey]);
    const fact=artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
    assert.equal(fact.quality,'partial');
    assert.equal(fact.referenceEligible,false);
  }
});

test('calendar mean refuses unknown zero and cannot be reused as a scalar sum or detachable C06 head', async () => {
  const sources=await seedEmptyCoverage('2020-04-01','2020-04-30');
  const revision=await ensureUnfilteredRecognitionScope();
  const exact=await checkedLocal('Средние расходы за календарный день за апрель 2020',revision);
  assert.equal(exact.reply.result.status,'ok');
  assert.equal(exact.reply.answer.analysis.value,'0');
  assert.equal(exact.reply.answer.analysis.calendarDays,30);
  assert.deepEqual(exact.reply.answer.analysis.notes,[]);
  const fact=exact.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
  assert.equal(fact.quality,'exact');
  assert.equal(fact.referenceEligible,false);
  const links=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
    ['first',exact.requestBody.id])).rows.map(r=>r.file_id);
  assert.deepEqual(links,sources);
  const edit={...nextTurn(exact.requestBody,'А за ноябрь 2026 года?')};
  const retry=await route(local,edit);
  assert.equal(retry.statusCode,200,retry.body);
  assert.equal(retry.json().result.planDigest,null);
  assert.equal(retry.json().answer.mode,'unavailable');
  assert.equal(await reservations(edit.id),0);
  const incomplete=await checkedLocal('Средние расходы за календарный день за февраль 2021',revision);
  assert.equal(incomplete.reply.result.status,'unavailable');
  assert.equal(incomplete.reply.answer.analysis,undefined);
  assert.equal(incomplete.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact.quality,'unavailable');
  assert.equal(await reservations(incomplete.requestBody.id),0);
});

test('category totals distinguish a verified empty statement from the absence of data',async()=>{
 const revision=await ensureUnfilteredRecognitionScope();
 const files=await seedEmptyCoverage('2020-02-01','2020-02-29');
 await seedEmptyCoverage('2020-03-01','2020-03-31',false);
 const exact=await checkedLocal('Покажи расходы за февраль 2020 по категориям',revision);
 assert.equal(exact.reply.result.status,'ok');
 assert.equal(exact.reply.result.understandingCalls,0);
 assert.equal(exact.reply.answer.analysis.value,'0');
 assert.equal(exact.reply.answer.categoryGroups.sourceCoverage,'reconciled');
 assert.deepEqual(exact.reply.answer.categoryGroups.groups,[]);
 assert.match(exact.reply.answer.text,/Итог по сверенным выпискам: 0,00 ₽/u);
 const fact=exact.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(fact.quality,'exact');
 assert.equal(fact.referenceEligible,false);
 const linked=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
  ['first',exact.requestBody.id])).rows.map(r=>r.file_id);
 assert.deepEqual(linked,files);

 const unverified=await checkedLocal('Покажи расходы за март 2020 по категориям',revision);
 assert.equal(unverified.reply.result.status,'unavailable');
 assert.equal(unverified.reply.answer.categoryGroups,undefined);
 assert.doesNotMatch(unverified.reply.answer.text,/0,00 ₽/u);

 await within('first',db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",['first',files[0]]));
 const stale=await route(local,exact.requestBody);
 assert.equal(stale.statusCode,409);
 assert.doesNotMatch(stale.body,/0,00 ₽/u);
});

test('authenticated category totals are a signed RUB display without IDs, filters, legacy controls or model dispatch',async()=>{
 const revision=await ensureUnfilteredRecognitionScope();
 const text='Покажи расходы за октябрь 2026 по категориям';
 const {requestBody,reply,artifacts}=await checkedLocal(text,revision);
 const {answer,result}=reply;
 assert.equal(result.status,'partial');
 assert.equal(result.understandingCalls,0);
 assert.equal(answer.query.grouping,'category');
 assert.equal(answer.query.metric,'expenses');
 assert.equal(answer.query.filter.from,'2026-10-01');
 assert.equal(answer.query.filter.through,'2026-10-31');
 assert.equal(answer.analysis.value,'610000');
 assert.deepEqual(answer.categoryGroups.groups,[
  {label:'Продукты',amountMinor:'400000'}, {label:'Еда вне дома',amountMinor:'100000'},
  {label:'Транспорт',amountMinor:'60000'}, {label:'Связь и интернет',amountMinor:'50000'},
 ]);
 assert.equal(answer.categoryGroups.unit,'RUB');
 assert.equal(answer.categoryGroups.totalMinor,'610000');
 assert.equal(answer.categoryGroups.coverageBasis,'declared_source_dates');
 assert.match(answer.text,/Полнота.*не подтверждена/u);
 for(const key of ['result','widget','proposal','report','calculation'])assert.equal(answer[key],undefined);
 const plan=artifacts.evidence.plan!, execution=artifacts.evidence.execution!;
 assert.deepEqual(plan.bindings,[]);
 assert.equal(plan.plan.outputs[0]?.output,'result.display');
 assert.deepEqual(execution.metrics,{invocations:1,materializations:0});
 assert.equal(execution.outputs[0]?.outputs[0]?.fact.quality,'partial');
 assert.equal(execution.outputs[0]?.outputs[0]?.fact.referenceEligible,false);
 assert.equal(execution.outputs[0]?.outputs[0]?.fact.provenance.locator,'ledger_category_period_sum');
 assert.equal(artifacts.evidence.selectionCoverage,undefined,'group results do not prove group member rows');
 assert.equal(verifiesRecognitionDisplayMetadata(answer,execution),true);
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,categoryGroups:{...answer.categoryGroups,
  groups:[...answer.categoryGroups.groups].reverse()}},execution),false,'cannot reorder or alter a signed display');
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,categoryGroups:{...answer.categoryGroups,
  groups:[{...answer.categoryGroups.groups[0],operationIds:['not-a-selection']},...answer.categoryGroups.groups.slice(1)]}},execution),false);
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,result:{}},execution),false,'legacy read controls never mirror the category display');
 assert.equal(verifiesRecognitionDisplayMetadata({registryVersion:answer.registryVersion,mode:answer.mode,text:answer.text,
  report:{version:'cashneuro-report/1',sections:[{index:1,label:'Разбивка',answer:{registryVersion:answer.registryVersion,
   text:answer.text,mode:answer.mode,categoryGroups:answer.categoryGroups}}],facts:[],narrative:[]}},execution),false);
 assert.ok(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',['first',requestBody.id])>0);
 const stored=(await pg.owner.query('SELECT context FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
  ['first',requestBody.id])).rows[0];
 assert.equal(stored.context,null);
 const replay=await route(local,requestBody);
 assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);
 assert.deepEqual(replay.json().answer.categoryGroups,answer.categoryGroups);
 assert.equal(stageDeliveries.get(requestBody.id),1);
 const foreign=await route(local,requestBody,foreignCookie);
 assert.notEqual(foreign.statusCode,200);
 assert.doesNotMatch(foreign.body,/400000|Продукты/u);
 const rows=await call(local,'/finance/analyzer-answer-rows',{answerId:requestBody.id,offset:0},firstCookie);
 assert.equal(rows.statusCode,404,rows.body);
 const next=await route(local,nextTurn(requestBody,'А теперь за сентябрь?'));
 assert.equal(next.statusCode,200,next.body);
 assert.equal(next.json().result.planDigest,null,'cannot turn grouped output into scalar historical context');
});

test('category scope is not silently removed, inferred or sent to the counterfactual parser',async()=>{
 const revision=await ensureUnfilteredRecognitionScope(), initialCalls=mockCalls;
 const incomeSource='Доходы за октябрь 2026 по категориям';
 const valid={...await request(mock,incomeSource),globalRevision:revision};
 const grouped=await route(mock,valid);
 assert.equal(grouped.statusCode,200,grouped.body);
 assert.equal(grouped.json().result.status,'partial');
 assert.equal(grouped.json().answer.categoryGroups.metric,'income');
 assert.equal(grouped.json().answer.categoryGroups.totalMinor,'4530000');
 assert.equal(grouped.json().result.understandingCalls,0);
 assert.equal(mockCalls,initialCalls);
 for(const text of [
  'Куда растворились мои деньги за октябрь 2026 года?',
  'Покажи расходы за октябрь 2026 по категориям, кроме переводов',
  'Покажи расходы за октябрь 2026 по категориям и по счетам',
  'Покажи расходы по категории «Продукты» за октябрь 2026',
  'Покажи расходы за октябрь 2026 по категориям'+parallel+shareQuestion,
 ]) {
  const body={...await request(mock,text),globalRevision:revision};
  const refused=await route(mock,body);
  assert.equal(refused.statusCode,200,refused.body);
  assert.equal(refused.json().result.planDigest,null,text);
  assert.equal(refused.json().answer.categoryGroups,undefined);
  assert.equal(refused.json().result.understandingCalls,0);
  assert.equal(await reservations(body.id),0);
 }
 assert.equal(mockCalls,initialCalls);
});

test('authenticated credit accounting scenarios use the same observed book and leave global and per-account modes unchanged',async()=>{
 const {seedAnalyzerCreditLedger}=await import('../src/analyzer-standard-ledger.ts');
 const user='credit-modes', email=user+'@example.test';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic credit modes',$2,true,now(),now())",[user,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-account',user,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[user]);
 await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[user]);
 const {state,ids}=await within(user,async db=>{
  await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')",[user]);
  const ids=await seedAnalyzerCreditLedger(db,user);return {ids,state:await financeView(db,user)};
 });
 const server=await createServer({...config,analyzerNextEmails:[email]},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 try{
  const actor=await signIn(user), text='Покажи разные результаты в двух режимах учёта кредита за октябрь 2026';
  const original=await request(server,text,actor);
  const body={...original,generation:state.generation}, first=await route(server,body,actor);
  assert.equal(first.statusCode,200,first.body);
  const {answer,result}=first.json(); assert.equal(result.status,'partial');assert.equal(result.understandingCalls,0);
  assert.match(answer.text,/Кредитные платежи в выбранной области: 40\s000,00 ₽/u);
  assert.match(answer.text,/денежном режиме: 40\s000,00 ₽/u);
  assert.match(answer.text,/экономическом режиме: 10\s000,00 ₽/u);
  assert.match(answer.text,/Разница расходов: 30\s000,00 ₽/u);
  assert.match(answer.text,/Период по датам сохранённых операций: 2026-10-01 — 2026-10-31\./u);
  assert.match(answer.text,/Полнота выписок не подтверждена/u);
  for(const field of ['query','analysis','result','widget','proposal','provider'])assert.equal(answer[field],undefined);
  const deps=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[user,body.id])).rows.map(r=>r.transaction_id);
  assert.deepEqual(deps,[...ids.values()].sort());assert.equal(await reservations(body.id),0);
  const sealed=observedStages.get(body.id)?.find(stage=>stage.stage==='compiled_plan');
  assert.deepEqual(sealed?.plan.outputs,[{ref:'credit-bases',output:'result.display'}]);
  assert.deepEqual(sealed?.bindings,[]);
  const replay=await route(server,body,actor);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,answer);
  const book=await within(user,db=>financeView(db,user));
  const selectBank=nextTurn(body,'А только по Т-Банку');
  const bank=await route(server,selectBank,actor);assert.equal(bank.statusCode,200,bank.body);
  const a=bank.json();assert.equal(a.result.status,'partial');assert.equal(a.result.understandingCalls,0);
  assert.match(a.answer.text,/Кредитные платежи в выбранной области: 20\s000,00 ₽/u);
  assert.match(a.answer.text,/денежном режиме: 20\s000,00 ₽/u);
  assert.match(a.answer.text,/экономическом режиме: 5\s000,00 ₽/u);
  assert.match(a.answer.text,/Банк: Т-Банк\./u);
  assert.match(a.answer.text,/Разница расходов: 15\s000,00 ₽/u);
  const bankDeps=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,selectBank.id])).rows.map(r=>r.transaction_id);
  assert.equal(bankDeps.length,1);assert.ok([...ids.values()].includes(bankDeps[0]));
  const back=nextTurn(selectBank,'По всем банкам');
  const all=await route(server,back,actor);assert.equal(all.statusCode,200,all.body);
  assert.equal(all.json().result.status,'partial');assert.deepEqual(all.json().answer.text,answer.text);
  assert.notEqual(a.result.planDigest,all.json().result.planDigest);
  const alternative=nextTurn(back,'А теперь только по Сбербанку?');
  const sibling=await route(server,alternative,actor);assert.equal(sibling.statusCode,200,sibling.body);
  assert.equal(sibling.json().result.status,'partial');
  assert.match(sibling.json().answer.text,/Кредитные платежи в выбранной области: 20\s000,00 ₽/u);
  const otherDeps=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,alternative.id])).rows.map(r=>r.transaction_id);
  assert.equal(otherDeps.length,1);assert.notDeepEqual(otherDeps,bankDeps);
  const unscoped=await request(server,'По всем банкам',actor);unscoped.generation=book.generation;
  const noParent=await route(server,unscoped,actor);assert.equal(noParent.statusCode,200,noParent.body);
  assert.equal(noParent.json().result.planDigest,null);
  const boundary=await request(server,'Сравни кредитные платежи в кассовом и экономическом режимах за сентябрь 2026',actor);
  const unproved=await route(server,{...boundary,generation:book.generation},actor);
  assert.equal(unproved.statusCode,200,unproved.body);assert.equal(unproved.json().result.status,'unavailable');
  assert.doesNotMatch(unproved.json().answer.text,/0,00 ₽/u);
  for(const id of [selectBank.id,back.id,alternative.id,boundary.id])assert.equal(await reservations(id),0);
  const live=await within(user,db=>financeView(db,user));
  assert.equal(live.loanMode,state.loanMode);assert.equal(live.revision,state.revision);
  assert.deepEqual(live.accounts,state.accounts);assert.deepEqual(live.operations,state.operations);
  const invalid=nextTurn(alternative,'Сравни денежный и экономический режимы учёта кредита за октябрь 2026 и измени общую настройку');
  const denied=await route(server,invalid,actor);assert.equal(denied.statusCode,200,denied.body);
  assert.equal(denied.json().result.planDigest,null);assert.equal(denied.json().answer.proposal,undefined);
  const isolated=await request(server,text,actor);
  const freshBody={...isolated,generation:book.generation};
  const ownedHead=await route(server,freshBody,actor);assert.equal(ownedHead.statusCode,200,ownedHead.body);
  const foreignBank=nextTurn(freshBody,'Только по Озон Банку');
  const notOwned=await route(server,foreignBank,actor);assert.equal(notOwned.statusCode,200,notOwned.body);
  assert.equal(notOwned.json().result.status,'unavailable');
  assert.doesNotMatch(notOwned.json().answer.text,/Кредитные платежи в выбранной области:|0,00 ₽/u);
  const unavailableHead=await route(server,nextTurn(foreignBank,'По всем банкам'),actor);
  assert.equal(unavailableHead.statusCode,200,unavailableHead.body);
  assert.equal(unavailableHead.json().result.planDigest,null,'an unavailable immediate head cannot reopen an older good calculation');

 }finally{await server.close();}
});

test('credit terminal parts give distinct day sums and fee zero requires signed coverage',async t=>{
 const {seedAnalyzerCreditLedger}=await import('../src/analyzer-standard-ledger.ts');
 const user='credit-components-day',seed=await seedHttpActor(user,undefined,true,true);
 const ids=await within(user,db=>seedAnalyzerCreditLedger(db,user));
 const cookie=await signIn(user);
 const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const actor={user,cookie,generation:seed.generation,server};
 const before=await financeHash(user);
 for(const [text,metric,value] of [
  ['Посчитай все списания по кредиту за 10 октября 2026','loan_payments','4000000'],
  ['Покажи погашение тела кредита за 10 октября 2026','loan_principal','3000000'],
  ['Покажи затраты по кредиту за 10 октября 2026','loan_costs','1000000'],
  ['Покажи сумму комиссий за 10 октября 2026','fees','200000'],
  ['Покажи сумму расходов за 10 октября 2026','expenses','2500000'],
 ] as const){
  const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
  assert.equal(reply.result.status,'partial');
  assert.equal(reply.answer.query.metric,metric);
  assert.deepEqual(reply.answer.query.filter,{from:'2026-10-10',through:'2026-10-10'});
  assert.equal(reply.answer.analysis.value,value);
  const selection=artifacts.evidence.selectionCoverage!;
  assert.deepEqual(selection.operationIds,[...ids.values()].sort());
  assert.equal(selection.binding.metric,metric);
  assert.equal(selection.binding.sum,value);
  assert.equal(await reservations(requestBody.id),0);
 }
 for(const [name,bank,index,value] of [['Т-Банку','tbank',1,'2000000'],['Сберу','sber',2,'500000']] as const){
  const scoped=await checkedLocal('Покажи сумму расходов по '+name+' за 10 октября 2026',0,actor);
  assert.equal(scoped.reply.result.status,'partial');
  assert.deepEqual(scoped.reply.answer.query.filter,{from:'2026-10-10',through:'2026-10-10',bankId:bank});
  assert.equal(scoped.reply.answer.analysis.value,value);
  const fact=scoped.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
  assert.equal(fact.quality,'partial');
  assert.equal(fact.provenance.bankId,bank);
  assert.equal(fact.referenceEligible,false);
  assert.deepEqual(scoped.artifacts.evidence.selectionCoverage?.operationIds,[ids.get(index)]);
  assert.equal(await reservations(scoped.requestBody.id),0);
  const periodEdit=nextTurn(scoped.requestBody,'А теперь за октябрь 2026?');
  const narrowedHead=await route(server,periodEdit,cookie);
  assert.equal(narrowedHead.statusCode,200,narrowedHead.body);
  assert.equal(narrowedHead.json().result.status,'partial');
  assert.equal(narrowedHead.json().answer.followUp,true);
  assert.deepEqual(narrowedHead.json().answer.query.filter,{from:'2026-10-01',through:'2026-10-31',bankId:bank});
  assert.equal(narrowedHead.json().answer.analysis.value,value);
  const pair=await route(server,nextTurn(periodEdit,'Сравни их'),cookie);
  assert.equal(pair.statusCode,200,pair.body);
  assert.equal(pair.json().result.planDigest,null,'a multi-period feature must not silently drop either bank condition');
 }
 const allBanks=await checkedLocal('Покажи сумму расходов за 10 октября 2026',0,actor);
 let head=allBanks.requestBody;
 for(const [text,op,bank,value] of [['По Т-Банку','set','tbank','2000000'],['Теперь только по Сберу','set','sber','500000'],
  ['По всем банкам','remove',undefined,'2500000']] as const){
  head=nextTurn(head,text);
  const changed=await route(server,head,cookie);
  assert.equal(changed.statusCode,200,changed.body);
  assert.equal(changed.json().result.status,'partial');
  assert.equal(changed.json().result.understandingCalls,0);
  assert.equal(changed.json().answer.followUp,true);
  assert.equal(changed.json().answer.query.metric,'expenses');
  assert.deepEqual(changed.json().answer.query.filter,{from:'2026-10-10',through:'2026-10-10',...(bank?{bankId:bank}:{})});
  assert.equal(changed.json().answer.analysis.value,value);
  const changes=observedStages.get(head.id)?.find(stage=>stage.stage==='verified_local_semantic')?.semantic.tasks[0]?.context;
  assert.deepEqual(changes,{mode:'edit',ref:'h1',changes:[{op,target:'s2',...(bank?{value:bank}:{})}]});
  assert.equal(await reservations(head.id),0);
 }
 const noParent=await request(server,'По Сберу',cookie,seed.generation);
 const orphan=await route(server,noParent,cookie);
 assert.equal(orphan.statusCode,200,orphan.body);
 assert.equal(orphan.json().result.planDigest,null);
 const missingBank=await checkedLocal('Сумма расходов по Озон Банку за 10 октября 2026',0,actor);
 assert.equal(missingBank.reply.result.status,'unavailable');
 assert.equal(missingBank.reply.answer.analysis,undefined);
 const ambiguous=await request(server,'Покажи комиссии за 10 октября 2026',cookie,seed.generation);
 const refused=await route(server,ambiguous,cookie);
 assert.equal(refused.statusCode,200,refused.body);
 // The actual workspace also contains the category «Комиссии»; never
 // silently replace the requested category with an all-ledger metric.
 assert.equal(refused.json().result.planDigest,null);
 assert.equal(refused.json().answer.analysis,undefined);
 assert.match(refused.json().answer.text,/одноимённой подкатегории/u);
 assert.match(refused.json().answer.text,/Покажи сумму комиссий/u);
 assert.deepEqual(Object.keys(refused.json().answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 assert.equal(refused.json().result.understandingCalls,0);
 assert.equal(await reservations(ambiguous.id),0);
 const ambiguousReplay=await route(server,ambiguous,cookie);
 assert.equal(ambiguousReplay.statusCode,200,ambiguousReplay.body);
 assert.equal(ambiguousReplay.json().answer.text,refused.json().answer.text);
 const bare=await route(server,nextTurn(ambiguous,'Первый вариант'),cookie);
 assert.equal(bare.statusCode,200,bare.body);
 assert.equal(bare.json().result.planDigest,null);
 assert.doesNotMatch(bare.json().answer.text,/одноимённой подкатегории/u);
 const rephrased=await route(server,nextTurn(ambiguous,'Покажи сумму комиссий за 10 октября 2026'),cookie);
 assert.equal(rephrased.statusCode,200,rephrased.body);
 assert.equal(rephrased.json().answer.query.metric,'fees');
 assert.equal(rephrased.json().answer.analysis.value,'200000');
 const empty='Покажи сумму комиссий за 29 февраля 2020';
 const unknown=await checkedLocal(empty,0,actor);
 assert.equal(unknown.reply.result.status,'unavailable');
 assert.equal(unknown.reply.answer.analysis,undefined);
 const files=await seedEmptyCoverage('2020-02-29','2020-02-29',true,user);
 const reconciled=await checkedLocal(empty,0,actor);
 assert.equal(reconciled.reply.result.status,'ok');
 assert.equal(reconciled.reply.answer.analysis.value,'0');
 assert.equal(reconciled.reply.answer.query.metric,'fees');
 assert.deepEqual(reconciled.reply.answer.query.filter,{from:'2020-02-29',through:'2020-02-29'});
 const linked=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
  [user,reconciled.requestBody.id])).rows.map(r=>r.file_id);
 assert.deepEqual(linked,files);
 const scopedZero=await checkedLocal('Сумма комиссий по Сберу за 29 февраля 2020',0,actor);
 assert.equal(scopedZero.reply.result.status,'ok');
 assert.equal(scopedZero.reply.answer.analysis.value,'0');
 assert.equal(scopedZero.reply.answer.query.filter.bankId,'sber');
 const bankFact=scopedZero.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(bankFact.quality,'exact');
 assert.equal(bankFact.referenceEligible,false);
 const replay=await route(server,scopedZero.requestBody,cookie);
 assert.equal(replay.statusCode,200,replay.body);
 assert.equal(replay.json().result.replayed,true);
 assert.deepEqual(replay.json().answer.query.filter,scopedZero.reply.answer.query.filter);
 const foreign=await route(server,scopedZero.requestBody,foreignCookie);
 assert.notEqual(foreign.statusCode,200);
 assert.doesNotMatch(foreign.body,/0,00 ₽/u);
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
 const stale=await route(server,scopedZero.requestBody,cookie);
 assert.equal(stale.statusCode,409);
 assert.doesNotMatch(stale.body,/0,00 ₽/u);
 assert.equal(await financeHash(user),before);
});

test('credit mode comparison publishes zero only for an authenticated empty window',async t=>{
 // A dedicated actor keeps this test independent of other cases' chat and source inventories.
 const user='credit-modes-empty',seed=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const server=await createServer({...config,analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const actor={user,cookie,generation:seed.generation,server};
 const files=await seedEmptyCoverage('2020-10-01','2020-10-31',true,user);
 const text=(month:string)=>'Сравни кредитные платежи в кассовом и экономическом режимах за '+month+' 2020';
 const exact=await checkedLocal(text('октябрь'),0,actor);
 assert.equal(exact.reply.result.status,'ok');
 assert.equal(exact.reply.result.understandingCalls,0);
 assert.match(exact.reply.answer.text,/Кредитные платежи в выбранной области: 0,00 ₽/u);
 assert.match(exact.reply.answer.text,/сверены пустые выписки/u);
 const exactFact=exact.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(exactFact.quality,'exact');
 assert.equal(exactFact.referenceEligible,false);
 const linked=(await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
  [user,exact.requestBody.id])).rows.map(r=>r.file_id);
 assert.deepEqual(linked,files);
 const narrow=await route(server,nextTurn(exact.requestBody,'Только по Т-Банку'),cookie);
 assert.equal(narrow.statusCode,200,narrow.body);
 assert.equal(narrow.json().result.status,'ok');
 assert.match(narrow.json().answer.text,/Банк: Т-Банк/u);
 assert.match(narrow.json().answer.text,/выпискам известных счетов выбранного банка за этот период операций нет/u);
 assert.doesNotMatch(narrow.json().answer.text,/пустые выписки известных счетов/u);
 assert.equal(narrow.json().result.understandingCalls,0);

 const unverified=await checkedLocal(text('ноябрь'),0,actor);
 assert.equal(unverified.reply.result.status,'unavailable');
 assert.doesNotMatch(unverified.reply.answer.text,/0,00 ₽/u);
 await seedEmptyCoverage('2020-09-01','2020-09-30',true,user);
 const costsBody=await request(server,'Сравни затраты по кредиту за сентябрь 2020 и октябрь 2020',cookie,seed.generation);
 const observeCosts=await beginLocalRecognitionHttpObservation(pg.owner,user,costsBody);
 const costs=await route(server,costsBody,cookie);
 assert.equal(costs.statusCode,200,costs.body);
 const costsReply=costs.json();
 assert.equal(costsReply.result.status,'ok');
 assert.equal(costsReply.result.understandingCalls,0);
 assert.match(costsReply.answer.text,/^Затраты по кредитам по сверенным выпискам известных счетов/u);
 const {evidence:costsEvidence}=await observeCosts(costs,observedStages.get(costsBody.id));
 assert.deepEqual(costsEvidence.execution!.metrics,{invocations:3,materializations:2});
 const costsFact=costsEvidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(costsFact.quality,'exact');
 assert.equal(costsFact.provenance.metric,'loan_costs');
 await within(user,db=>db.query("UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp(),statement_account_id=NULL,statement_rows_reconciled=false WHERE user_id=$1 AND id=$2",[user,files[0]]));
 const stale=await route(server,exact.requestBody,cookie);
 assert.equal(stale.statusCode,409);
 assert.doesNotMatch(stale.body,/0,00 ₽/u);
});

test('unsigned import metadata does not grant zero, exact nonzero, a reference or a period delta through authenticated HTTP',async()=>{
 // The shared auth actor's earlier cases intentionally left their real chats
 // in PostgreSQL. Reclaim only old completed synthetic fixtures rather than
 // raising the production 100-chat cap or skipping these end-to-end cases.
 await within('first',async db=>{
  await db.query(`DELETE FROM finance.analyzer_chat c
   WHERE c.user_id='first' AND c.id IN (
    SELECT ch.id FROM finance.analyzer_chat ch WHERE ch.user_id='first'
    AND EXISTS (SELECT 1 FROM finance.analyzer_task_request t WHERE t.user_id=ch.user_id AND t.chat_id=ch.id AND t.state='completed')
    AND NOT EXISTS (SELECT 1 FROM finance.analyzer_task_request t WHERE t.user_id=ch.user_id AND t.chat_id=ch.id AND t.state<>'completed')
    AND NOT EXISTS (SELECT 1 FROM finance.analyzer_task_request t JOIN commerce.ai_cost_reservation r
     ON (r.user_id,r.request_id)=(t.user_id,t.id) WHERE t.user_id=ch.user_id AND t.chat_id=ch.id AND r.state IN ('reserved','unknown'))
    ORDER BY ch.created_at,ch.id LIMIT 24
   )`);
 });
 const revision=await ensureUnfilteredRecognitionScope();
 await seedEmptyCoverage('2022-01-01','2022-01-31',false);
 const unsigned=await comparisonFixture('02','10700','2022',false);
 await within('first',async db=>{
  const {operationsDataset}=await import('../src/operations.ts');
  const {readStatementCoverageWithLineage}=await import('../src/import-statement-coverage.ts');
  const {assessStatementCoverage}=await import('../../../packages/finance-core/src/statement-coverage.ts');
  const range={from:'2022-02-01',through:'2022-02-28'};
  const {coverage,fileIds}=await readStatementCoverageWithLineage(db,'first',await operationsDataset(db,'first'),range);
  assert.equal(assessStatementCoverage(coverage,range).status,'reconciled');
  assert.deepEqual(fileIds,unsigned.files);
 });
 const zero=await checkedLocal('Доходы за январь 2022 года',revision);
 assert.equal(zero.reply.result.status,'unavailable');
 assert.equal(zero.reply.answer.analysis,undefined);
 assert.doesNotMatch(zero.reply.answer.text,/0,00 ₽|Сверено/u);
 const observed=await checkedLocal('Доходы за февраль 2022 года',revision);
 assert.equal(observed.reply.result.status,'partial');
 assert.equal(observed.reply.answer.analysis.value,'10700');
 const fact=observed.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
 assert.equal(fact.quality,'partial');
 assert.equal(fact.referenceEligible,false);
 assert.match(JSON.stringify(fact.provenance.coverage),/"status":"unverified"/u);
 const mean=await checkedLocal('Средние расходы за календарный день за январь 2022 года',revision);
 assert.equal(mean.reply.result.status,'unavailable');
 assert.equal(mean.reply.answer.analysis,undefined);
 const body={...await request(local,'Сравни доходы за январь 2022 года и февраль 2022 года'),globalRevision:revision};
 const watch=await beginLocalRecognitionHttpObservation(pg.owner,'first',body);
 const response=await route(local,body);
 assert.equal(response.statusCode,200,response.body);
 const comparison=response.json();
 const {evidence}=await watch(response,observedStages.get(body.id));
 assert.ok(comparison.result.planDigest);
 assert.equal(comparison.result.status,'unavailable');
 assert.doesNotMatch(comparison.answer.text,/Разница|₽/u);
 assert.equal(evidence.execution?.nodeStates.length,3);
 assert.deepEqual(Object.fromEntries(evidence.execution!.nodeStates),
  {'cmp-left':'unavailable','cmp-right':'partial',cmp:'dependency_unavailable'});
 assert.equal(evidence.execution?.outputs[0]?.outputs[0]?.fact.quality,'unavailable');
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
 for(const x of [zero.reply,observed.reply,mean.reply,comparison])assert.equal(x.result.understandingCalls,0);
});

test('authentic pre-calendar exact data lacks authority; revoking live certificates blocks real same-ID replay and transcript',async()=>{
 const revision=await ensureUnfilteredRecognitionScope();
 const files=await seedEmptyCoverage('2022-03-01','2022-03-31');
 const {requestBody,reply}=await checkedLocal('Доходы за март 2022 года',revision);
 assert.equal(reply.result.status,'ok');assert.equal(reply.answer.analysis.value,'0');
 assert.equal((await route(local,requestBody)).json().result.replayed,true);
 // Model an immutable pre-calendar journal in memory only. Do not disable
 // any persistence controls or rewrite the real signed answer.
 const {prepareRecognitionPublication,matchesRecognitionPublication}=await import('../src/analyzer-recognition-publication.ts');
 const {requiredRecognitionLedgerWindows,verifiesRecognitionLedgerWindows,recognitionCalendarTrust}=await import('../src/analyzer-recognition-ledger-window.ts');
 await within('first',async db=>{
  const r=(await db.query("SELECT receipt FROM finance.assistant_run WHERE user_id='first' AND request_id=$1",[requestBody.id])).rows[0].receipt;
  const {ledgerWindows,...oldResult}=r.result;assert.equal(ledgerWindows.length,1);
  const previous=r.conversation.publication,{chatId,chatEpoch,generation}=requestBody;
  const scope={ownerId:'first',chatId,chatEpoch,generation};
  const verifiedInput={...previous,scope,resultDigest:recognitionDigest(oldResult)};
  const old=prepareRecognitionPublication(verifiedInput,config.wrappingKey);
  assert.equal(matchesRecognitionPublication(old,verifiedInput,config.wrappingKey),true);
  const needed=requiredRecognitionLedgerWindows(oldResult.staged.execution);
  assert.deepEqual(needed,[{from:'2022-03-01',through:'2022-03-31'}]);
  assert.equal(await verifiesRecognitionLedgerWindows(db,{ownerId:'first',generation,timezone:'Europe/Moscow',
   asOf:reply.answer.computedAt},needed,undefined,recognitionCalendarTrust(config.assistantProvider!)),false);
 });
 // Genuine stored evidence also cannot be replayed after its independently
 // held authority disappears, even though no DB row/revision changed.
 syntheticRecognitionCalendar(config.assistantProvider!).forget(files[0]!);
 assert.equal((await route(local,requestBody)).statusCode,409);
 const state=await call(local,'/finance/analyzer-state',{chatId:requestBody.chatId},firstCookie);
 assert.equal(state.statusCode,200,state.body);
 const shown=state.json().chats.find((c:{id:string})=>c.id===requestBody.chatId).messages[0];
 assert.equal(shown.recognitionDisplay.kind,'historical_unavailable');
 assert.doesNotMatch(shown.answer.text,/₽|Сверено/u);
 const next=nextTurn(requestBody,'А за апрель 2022 года?');
 assert.equal((await route(local,next)).json().result.planDigest,null,'prior exact value cannot become a continuation');
});

test('C10 rejects a torn synthetic source-calendar manifest even when the file IDs and workspace revision survive',async()=>{
 const rev=await ensureUnfilteredRecognitionScope();
 const files=await seedEmptyCoverage('2022-05-01','2022-05-31');
 const app=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
  await within('first',async db=>{
   const r=await db.query(`UPDATE finance.ingestion_batch b SET versions='{"normalizer":"replacement"}'::jsonb
    WHERE b.user_id='first' AND b.id=(SELECT batch_id FROM finance.ingestion_file WHERE user_id='first' AND id=$1)`,[files[0]]);
   assert.equal(r.rowCount,1);
  });
 }));
 try{
  const requestBody={...await request(app,'Доходы за май 2022 года'),globalRevision:rev};
  const answer=await route(app,requestBody);
  assert.equal(answer.statusCode,409,answer.body);
  assert.equal(await messages(requestBody.id),0);
  assert.equal(await reservations(requestBody.id),0);
  assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM finance.ingestion_file WHERE user_id='first' AND id=ANY($1::uuid[]) AND cancelled_at IS NULL",[files])).rows[0].n,2);
 }finally{await app.close();}
});

test('authenticated hypothetical goal budget keeps monthly flows distinct from account data or actions', async()=>{
  const revision=await ensureUnfilteredRecognitionScope();
  const before=await financeHash(), sends=[legacyCalls,mockCalls];
  const cases=[
    ['Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; доход на руки: 100000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 25000 рублей в месяц',
      {monthly_addition:'1000000',cashflow:'500000',shortfall:'500000',after_goal:'-500000',ending:'12000000'},12],
    ['Вычисли цель и бюджет: цель накопления: 1000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 10 месяцев; зарплата нетто: 6000 рублей в месяц; траты в месяц: 4000 рублей в месяц; прочие обязательства в месяц отдельно от указанных трат: 1000 рублей в месяц',
      {monthly_addition:'10000',cashflow:'100000',shortfall:'0',after_goal:'90000',ending:'100000'},10],
    ['Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 120000 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; доход на руки: 90000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 25000 рублей в месяц',
      {monthly_addition:'0',cashflow:'-500000',shortfall:'500000',after_goal:'-500000',ending:'12000000'},12],
  ] as const;
  for(const [text,expected,height] of cases){
    const {requestBody,reply,artifacts}=await checkedLocal(text,revision);
    assert.equal(reply.result.status,'ok');
    const rendered=reply.answer.calculation;
    assert.equal(rendered.kind,'goal_budget_gap');
    assert.equal(rendered.rows.length,height);
    assert.match(reply.answer.text,/доходность не гарантирована/u);
    assert.match(reply.answer.text,/Дефицит бюджета после взноса/u);
    assert.match(reply.answer.text,/капитализируются ежемесячно до взноса в конце месяца/u);
    if(expected.monthly_addition==='0'){
      assert.match(reply.answer.text,/цель уже покрыта начальными накоплениями/u);
      assert.doesNotMatch(reply.answer.text,/Недостаёт в месяц для цели/u);
    }else assert.doesNotMatch(reply.answer.text,/цель уже покрыта/u);
    const metrics=Object.fromEntries(rendered.metrics.map((m:{metricId:string;value:string})=>[m.metricId,m.value]));
    for(const [key,value] of Object.entries(expected))assert.equal(metrics[key],value,key);
    const fact=artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact;
    assert.ok(fact?.quality==='exact');
    assert.equal(fact.referenceEligible,false);
    assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[requestBody.id]),0);
    assert.equal(reply.answer.proposal,undefined);
  }
  const ambiguous={...await request(local,cases[0][0].replace('отдельно от этих расходов','')),globalRevision:revision};
  const refused=await route(local,ambiguous);
  assert.equal(refused.statusCode,200,refused.body);
  assert.equal(refused.json().result.planDigest,null);
  assert.equal(refused.json().answer.calculation,undefined);
  assert.equal(await reservations(ambiguous.id),0);
  assert.deepEqual([legacyCalls,mockCalls],sends);
  assert.equal(await financeHash(),before);
});

test('N28 source-only income confirmation leaves the default authenticated route fail-closed',async t=>{
 const user='n28-dormant-budget-income',owner=await seedHttpActor(user,undefined,true,true);
 const cookie=await signIn(user),before=await financeHash(user),providers=[legacyCalls,mockCalls];
 const server=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-n28-dormant'),
  analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const named='Рассчитай дефицит взноса на цель: цель накопления: 120000 рублей; имеющиеся накопления: 0 рублей; ставка накоплений: 0% годовых; срок накопления: 12 месяцев; месячный доход: 100000 рублей в месяц; ежемесячные расходы: 70000 рублей в месяц; прочие обязательства в месяц отдельно от этих расходов: 5000 рублей в месяц';
 const fresh=(text:string)=>request(server,text,cookie,owner.generation);
 const unqualified=await fresh(named);
 const frozen=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-natural-scenarios.json',import.meta.url),'utf8'))
  .scenarios.find(s=>s.id==='natural-goal-budget-baseline')!.turns[0]!.text;
 for(const body of [unqualified,nextTurn(unqualified,'Доход на руки: 100000 рублей в месяц'),await fresh(frozen)]){
  const res=await route(server,body,cookie);assert.equal(res.statusCode,200,res.body);
  const {answer,result}=res.json() as NextRecognitionPublicationReply;
  assert.equal(answer.mode,'unavailable');assert.equal(answer.calculation,undefined);
  assert.notEqual(answer.notice?.kind,'clarification');assert.equal(result.planDigest,null);assert.equal(result.understandingCalls,0);
  assert.equal(observedStages.has(body.id),false);assert.equal(await reservations(body.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
 }
 const qualified=await fresh(named.replace('месячный доход','доход на руки'));
 const res=await route(server,qualified,cookie);assert.equal(res.statusCode,200,res.body);
 const {answer,result}=res.json() as NextRecognitionPublicationReply;
 assert.equal(answer.mode,'deterministic');assert.equal(result.understandingCalls,0);
 const calculation=answer.calculation;
 assert.ok(calculation?.kind==='goal_budget_gap');
 assert.deepEqual(Object.fromEntries(calculation.metrics.map(m=>[m.metricId,m.value])),{
  target:'12000000',monthly_addition:'1000000',ending:'12000000',cashflow:'2500000',shortfall:'0',after_goal:'1500000',
 });
 assert.equal(await reservations(qualified.id),0);
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('N28 fully stated natural budget reaches the signed local Plan without importing income or counting obligations twice',async t=>{
 const user='n28-natural-explicit-budget',owner=await seedHttpActor(user,
  ['2026-10-09','T','transfer_in',987654321,'Чуждая сценарию сумма','salary'],true);
 const cookie=await signIn(user),before=await financeHash(user),providers=[legacyCalls,mockCalls];
 const server=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-n28-explicit-natural'),
  analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const natural='Хочу накопить 120000 рублей за 12 месяцев, уже накоплено 0 рублей, ставка накоплений 0% годовых, получаю на руки 100000 рублей в месяц, трачу 70000 рублей в месяц и ещё плачу 25000 рублей в месяц отдельно от этих расходов, хватит ли бюджета на эту цель?';
 const reordered='Моя цель: накопить 12000 рублей в течение двенадцати месяцев; трачу 4000 рублей в месяц; уже накоплено 12000 рублей; прочие обязательные платежи: 1000 рублей в месяц помимо этих трат; доход нетто: 6000 рублей в месяц; годовая ставка: 12% годовых. Сравни этот план с моим бюджетом.';
 const fresh=(text:string)=>request(server,text,cookie,owner.generation);
 // Independent arithmetic on integer kopecks: 12% annual here is exactly
 // 1% monthly, rounded half-up on each monthly posting, not once at the end.
 let compounded=1_200_000n;
 for(let month=0;month<12;month++)compounded+=(compounded+50n)/100n;
 assert.equal(compounded,1_352_189n);
 const last:Awaited<ReturnType<typeof fresh>>[]=[];
 for(const [text,expected] of [[natural,{
  target:'12000000',monthly_addition:'1000000',ending:'12000000',cashflow:'500000',shortfall:'500000',after_goal:'-500000',
 }],[reordered,{
  target:'1200000',monthly_addition:'0',ending:String(compounded),cashflow:'100000',shortfall:'0',after_goal:'100000',
 }]] as const){
  const body=await fresh(text);last.push(body);
  const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);
  const reply=response.json() as NextRecognitionPublicationReply;
  assert.equal(reply.answer.mode,'deterministic');assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.result.status,'ok');assert.equal(reply.answer.query,undefined);assert.equal(reply.answer.proposal,undefined);
  assert.doesNotMatch(response.body,/987654321|98765432100|Чуждая сценарию сумма/u);
  const calc=reply.answer.calculation;assert.ok(calc?.kind==='goal_budget_gap');
  assert.deepEqual(Object.fromEntries(calc.metrics.map(m=>[m.metricId,m.value])),expected);
  const {evidence}=await observe(response,observedStages.get(body.id));
  assert.deepEqual(evidence.plan?.visibleRoots,['calculator']);assert.deepEqual(evidence.plan?.bindings,[]);
  assert.equal(evidence.plan?.planDigest,reply.result.planDigest);
  const fact=evidence.execution?.outputs[0]?.outputs[0]?.fact;
  assert.equal(fact?.quality,'exact');assert.equal(fact?.referenceEligible,false);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[body.id]),0);
  assert.equal(await reservations(body.id),0);assert.equal(await messages(body.id),1);
  const replay=await route(server,body,cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.equal(replay.json().result.understandingCalls,0);
  assert.deepEqual(replay.json().answer,reply.answer);assert.equal(stageDeliveries.get(body.id),1);
  const transcript=await call(server,'/finance/analyzer-state',{chatId:body.chatId},cookie);
  assert.equal(transcript.statusCode,200,transcript.body);
  const shown=transcript.json().chats.find((c:{id:string})=>c.id===body.chatId).messages[0];
  assert.equal(shown.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,reply.answer);
 }
 const opening=last[0]!;
 for(const text of [
  natural.replace(' на руки',''),natural.replace('на руки','брутто'),
  natural.replace('отдельно от этих расходов','включено в эти расходы'),
  natural.replace('0% годовых','0%'),
  natural.replace('и ещё плачу','и трачу'),
 ]){
  const body=await fresh(text),response=await route(server,body,cookie);
  assert.equal(response.statusCode,200,response.body);
  assert.equal(response.json().answer.mode,'unavailable');assert.equal(response.json().answer.calculation,undefined);
  assert.equal(response.json().result.planDigest,null);assert.equal(response.json().result.understandingCalls,0);
  // An ordinary unavailable placeholder can be journaled, but never a
  // calculation, an action or a C06 capability with an unresolved premise.
  assert.equal(await count(`SELECT count(*) AS n FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)
   AND (answer ? 'calculation' OR context IS NOT NULL OR action_id IS NOT NULL)`,[user,body.id]),0);
  assert.equal(await count(`SELECT count(*) AS n FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)
   AND (receipt#>>'{result,staged,planDigest}' IS NOT NULL
    OR jsonb_path_exists(receipt,'$.result.staged.outcomes[*].pendingClarification'))`,[user,body.id]),0);
  assert.equal(await count(`SELECT count(*) AS n FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)
   AND expected ?| ARRAY['clarificationProtocol','clarificationTargetDigest']`,[user,body.id]),0);
  assert.equal(observedStages.has(body.id),false);assert.equal(await reservations(body.id),0);
 }
 const answerOnly=nextTurn(opening,'Доход на руки: 100000 рублей в месяц');
 const noBorrow=await route(server,answerOnly,cookie);
 assert.equal(noBorrow.statusCode,200,noBorrow.body);assert.equal(noBorrow.json().result.planDigest,null);
 // Each isolated runtime is single-actor. The second account is admitted
 // by its own server on the same DB (not rejected by the pilot allowlist).
 const otherServer=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-n28-explicit-natural-foreign'),
  analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());
 t.after(()=>otherServer.close());
 const otherState=await call(otherServer,'/finance/analyzer-state',{},foreignCookie);
 assert.equal(otherState.statusCode,200,otherState.body);
 const foreign=await route(otherServer,opening,foreignCookie);
 assert.equal(foreign.statusCode,409,foreign.body);assert.doesNotMatch(foreign.body,/10000000|500000/u);
 const foreignTranscript=await call(otherServer,'/finance/analyzer-state',{chatId:opening.chatId},foreignCookie);
 assert.equal(foreignTranscript.statusCode,404,foreignTranscript.body);
 assert.equal((await call(server,'/finance/analyzer-chat',{id:opening.chatId,delete:true},cookie)).statusCode,200);
 const erased=await route(server,opening,cookie);
 assert.equal(erased.statusCode,409,erased.body);assert.equal(await messages(opening.id),0);
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('R38 publishes a proved native calculation beside a separately typed missing horizon, in source order',async()=>{
  const revision=await ensureUnfilteredRecognitionScope();
  const before=await financeHash(), sends=[legacyCalls,mockCalls];
  const percent='Посчитай 12% от 100 рублей';
  const savings='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
  for(const [text,readyFirst,expected] of [
    [percent+'; отдельно: '+savings,true,/12,00\s*₽/u],
    [savings+'; независимо друг от друга: '+percent,false,/12,00\s*₽/u],
    [depositQuestion+'; отдельно: '+savings,true,/11\s200,00\s*₽/u],
  ] as const){
    const body={...await request(local,text),globalRevision:revision};
    const response=await route(local,body);
    assert.equal(response.statusCode,200,response.body);
    const reply=response.json();
    assert.equal(reply.result.status,'partial');
    assert.equal(reply.result.understandingCalls,0);
    const lines=reply.answer.text.split('\n');
    assert.equal(lines.length,2);
    assert.match(lines[readyFirst?0:1],expected);
    assert.match(lines[readyFirst?1:0],/не указан срок накопления/u);
    for(const field of ['calculation','query','analysis','result','report','proposal','notice'])assert.equal(reply.answer[field],undefined,field);
    const stage=observedStages.get(body.id);
    assert.equal(stage?.some(row=>row.stage==='verified_local_semantic'),false);
    const compiled=stage?.find(row=>row.stage==='compiled_plan');
    assert.equal(compiled?.plan.steps.length,1);
    assert.deepEqual(compiled?.bindings,[]);
    const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[body.id])).rows[0]!.receipt;
    const staged=saved.result.staged;
    assert.deepEqual(staged.execution.metrics,{invocations:1,materializations:0});
    assert.deepEqual(staged.outcomes.map((item:{status:string;nodes:unknown[]})=>[item.status,item.nodes.length]),
      readyFirst?[['semantic_ready',1],['unresolved',0]]:[['unresolved',0],['semantic_ready',1]]);
    assert.ok(staged.outcomes.every((item:Record<string,unknown>)=>!Object.hasOwn(item,'pendingClarification')));
    assert.equal(await reservations(body.id),0);
    const replay=await route(local,body);
    assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);
    assert.deepEqual(replay.json().answer,reply.answer);
    assert.equal(stageDeliveries.get(body.id),1);
  }
  for(const text of [percent+'; затем: '+savings,percent+'; отдельно: Не знаю что сделать',
    percent+'; отдельно: '+savings+'; переведи 1000 рублей',percent+'; отдельно: '+savings+'; срок накопления: примерно 12 месяцев']){
    const body={...await request(local,text),globalRevision:revision};
    const response=await route(local,body);
    assert.equal(response.statusCode,200,response.body);
    assert.equal(response.json().result.planDigest,null,text);
    assert.equal(response.json().answer.calculation,undefined);
    assert.equal(response.json().answer.proposal,undefined);
    assert.equal(await reservations(body.id),0);
  }
  const complete=await checkedLocal(percent+'; отдельно: '+savings+'; срок накопления: 12 месяцев',revision);
  assert.equal(complete.reply.result.status,'ok');
  assert.equal(complete.artifacts.evidence.plan!.nodes.length,2);
  assert.deepEqual(complete.artifacts.evidence.execution!.metrics,{invocations:2,materializations:0});
  assert.deepEqual([legacyCalls,mockCalls],sends);
  assert.equal(await financeHash(),before);
});

test('R38 runs both proven roots around a known gap, without making it a reusable question',async t=>{
  // The shared actor intentionally exercises the ordinary capped product.
  // Independent permutation cases use a separate authenticated owner.
  const a=await cashViewActor('r38-native-roots'),server=await a.open(false);
  t.after(()=>server.close());
  const revision=0;
  const before=await financeHash(a.user), sends=[legacyCalls,mockCalls];
  const percent='Посчитай 12% от 100 рублей';
  const savings='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
  const join=(parts: readonly string[])=>parts.join('; отдельно: ');
  for(const parts of [[savings,percent,depositQuestion],[percent,savings,depositQuestion],[depositQuestion,percent,savings]]){
    const body={...await request(server,join(parts),a.cookie,a.generation),globalRevision:revision},response=await route(server,body,a.cookie);
    assert.equal(response.statusCode,200,response.body);
    const reply=response.json(),ids=parts.map((_,i)=>'part-'+(i+1)),ready=ids.filter((_,i)=>parts[i]!==savings);
    assert.equal(reply.result.status,'partial');assert.equal(reply.result.understandingCalls,0);
    const lines=reply.answer.text.split('\n');
    assert.equal(lines.length,parts.length);
    for(const [i,part] of parts.entries()){
      assert.match(lines[i]!,new RegExp('^'+(i+1)+'\\. '));
      assert.match(lines[i]!,part===percent?/12,00\s*₽/u:part===savings?/не указан срок накопления/u:/11\s200,00\s*₽/u);
    }
    for(const field of ['calculation','query','analysis','result','report','proposal','notice'])assert.equal(reply.answer[field],undefined,field);
    const plan=observedStages.get(body.id)?.find(row=>row.stage==='compiled_plan');
    assert.deepEqual(plan?.plan.steps.map(step=>step.id),ready);
    assert.deepEqual(plan?.visibleRoots,ready);assert.deepEqual(plan?.bindings,[]);
    const row=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[body.id])).rows[0]!.receipt;
    assert.deepEqual(row.calls,[]);
    assert.deepEqual(row.result.staged.execution.metrics,{invocations:2,materializations:0});
    assert.deepEqual(row.result.staged.outcomes.map((item:{id:string;status:string;nodes:unknown[]})=>[item.id,item.status,item.nodes.length]),
      ids.map((id,i)=>parts[i]===savings?[id,'unresolved',0]:[id,'semantic_ready',1]));
    assert.ok(row.result.staged.outcomes.every((item:Record<string,unknown>)=>!Object.hasOwn(item,'pendingClarification')));
    for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE message_id=$1',[body.id]),0);
    assert.equal(await reservations(body.id),0);assert.equal(await messages(body.id),1);
    const replay=await route(server,body,a.cookie);
    assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
    assert.deepEqual(replay.json().answer,reply.answer);assert.equal(stageDeliveries.get(body.id),1);
  }
  for(const text of [join([percent,savings,'Не знаю что сделать']),join([percent,savings,depositQuestion+' и перечисли деньги']),
    [percent,savings,depositQuestion].join('; затем: '),join([percent,savings,depositQuestion+' только если хватит суммы'])]){
    const body={...await request(server,text,a.cookie,a.generation),globalRevision:revision},response=await route(server,body,a.cookie);
    assert.equal(response.statusCode,200,response.body);
    assert.equal(response.json().result.planDigest,null,text);
    assert.equal(response.json().answer.calculation,undefined);
    assert.equal(response.json().answer.proposal,undefined);assert.equal(await reservations(body.id),0);
  }
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(a.user),before);
});

test('R38 isolates multiple missing calculator roles without guessing loan cadence',async t=>{
  const actor=await cashViewActor('r38-missing-roles'),server=await actor.open(false);
  t.after(()=>server.close());
  const before=await financeHash(actor.user),calls=[legacyCalls,mockCalls];
  const savings='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
  const loan='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 20%; срок кредита: 12 месяцев; тип платежей: аннуитет';
  const percent='Рассчитай 12% от 100 рублей';
  const send=async(text:string)=>{
    const body=await request(server,text,actor.cookie,actor.generation);
    const reply=await route(server,body,actor.cookie);
    assert.equal(reply.statusCode,200,reply.body);
    assert.equal(reply.json().result.understandingCalls,0);
    assert.equal(await reservations(body.id),0);
    return {body,result:reply.json()};
  };
  const {body,result}=await send([loan,percent,savings].join(parallel));
  assert.equal(result.result.status,'partial');
  const lines=result.answer.text.split('\n');
  assert.equal(lines.length,3);
  assert.match(lines[0],/за какой период указана процентная ставка/u);
  assert.match(lines[1],/12,00\s*₽/u);
  assert.match(lines[2],/не указан срок накопления/u);
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1',[body.id])).rows[0]!.receipt;
  assert.deepEqual(saved.calls,[]);
  assert.deepEqual(saved.result.staged.execution.metrics,{invocations:1,materializations:0});
  assert.ok(saved.result.staged.outcomes.every((row:Record<string,unknown>)=>!Object.hasOwn(row,'pendingClarification')));
  const replay=await route(server,body,actor.cookie);
  assert.equal(replay.statusCode,200,replay.body);
  assert.deepEqual(replay.json().answer,result.answer);
  const repaired=await send([loan.replace('20%','20% годовых'),percent].join(parallel));
  assert.equal(repaired.result.result.status,'ok');
  assert.deepEqual(repaired.result.answer.report.sections.map((s:{calculation:{kind:string}})=>s.calculation.kind),['loan','percentage']);
  const ambiguous=await send([percent,loan+'; выполни перевод'].join(parallel));
  assert.equal(ambiguous.result.result.planDigest,null);
  assert.deepEqual([legacyCalls,mockCalls],calls);
  assert.equal(await financeHash(actor.user),before);
});

test('R38 stays local with a certified counterfactual parser and enforces the five-branch limit',async t=>{
  const a=await cashViewActor('r38-boundary'),revision=0;
  const before=await financeHash(a.user), sends=[legacyCalls,mockCalls];
  const attempts={tokenization:0,sends:0};
  const verified=await createServer({...config,analyzerNextEmails:[a.user+'@example.test']},createRecognitionHttpCounterfactualParserProbe({
    certificate:certificate(),
    async countTokens(){attempts.tokenization++;throw Error('UNEXPECTED_R38_TOKENIZATION');},
    async complete(){attempts.sends++;throw Error('UNEXPECTED_R38_MODEL_SEND');},
  },undefined,rememberStages));
  t.after(()=>verified.close());
  const gap='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
  const percent=(n:number)=>'Посчитай '+n+'% от 100 рублей';
  const segments=[percent(11),gap,percent(12),depositQuestion,percent(13)];
  for(const [parts,ready] of [
    [segments,['part-1','part-3','part-4','part-5']],
    [[...segments,percent(14)],[]],
  ] as const){
    const body={...await request(verified,parts.join('; отдельно: '),a.cookie,a.generation),globalRevision:revision};
    const response=await route(verified,body,a.cookie);
    assert.equal(response.statusCode,200,response.body);
    const reply=response.json();
    assert.equal(reply.result.understandingCalls,0);
    assert.equal(reply.answer.proposal,undefined);
    assert.equal(await reservations(body.id),0);
    assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
    const plan=observedStages.get(body.id)?.find(row=>row.stage==='compiled_plan');
    if(ready.length){
      assert.equal(reply.result.status,'partial');
      assert.deepEqual(plan?.visibleRoots,ready);
      assert.equal(reply.answer.text.split('\n').length,5);
    }else{
      assert.equal(reply.result.planDigest,null);
      assert.equal(plan,undefined);
      assert.equal(reply.answer.calculation,undefined);
    }
  }
  assert.deepEqual(attempts,{tokenization:0,sends:0});
  assert.deepEqual([legacyCalls,mockCalls],sends);
  assert.equal(await financeHash(a.user),before);
});

test('C10 rechecks the exact parent recipe when only that inherited authority is revoked after execution',async()=>{
 const revision=await ensureUnfilteredRecognitionScope();
 const files=await seedEmptyCoverage('2022-07-01','2022-07-31');
 await addIncome('2022-08-13','10900');
 const {requestBody:parent,reply}=await checkedLocal('Доходы за июль 2022 года',revision);
 assert.equal(reply.result.status,'ok');assert.equal(reply.answer.analysis.value,'0');
 const before=(await pg.owner.query("SELECT revision::text FROM finance.workspace WHERE user_id='first'")).rows[0].revision;
 let reached=0;
 const app=await createServer(config,createRecognitionHttpTestRuntime(undefined,async()=>{
  reached++;
  syntheticRecognitionCalendar(config.assistantProvider!).forget(files[0]!);
 }));
 try{
  // The target has a real, nonzero observation but no exact certificate of
  // its own. Only revalidating the admitted parent could stop its C10 write.
  const child=nextTurn(parent,'А за август 2022 года?');
  const stopped=await route(app,child);
  assert.equal(reached,1,'must revoke after actual execution reaches C10');
  assert.equal(stopped.statusCode,409,stopped.body);
  assert.equal(await messages(child.id),0);assert.equal(await reservations(child.id),0);
  assert.equal((await pg.owner.query("SELECT conversation->>'head' AS head FROM finance.assistant_conversation WHERE user_id='first' AND chat_id=$1",[parent.chatId])).rows[0].head,parent.id);
  assert.equal((await pg.owner.query("SELECT revision::text FROM finance.workspace WHERE user_id='first'")).rows[0].revision,before);
  const independent=await checkedLocal('Доходы за август 2022 года',revision);
  assert.equal(independent.reply.result.status,'partial');assert.equal(independent.reply.answer.analysis.value,'10900');
 }finally{await app.close();}
});

test('owned analyzer-state verifies only the active stale recognition receipt and never displays an unchecked old amount',async()=>{
 const initialGlobal=Number((await pg.owner.query("SELECT revision FROM finance.analyzer_globals WHERE user_id='first'")).rows[0]?.revision??0);
 const reset=await call(local,'/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:initialGlobal,filter:{},touched:['period']}},firstCookie);
 assert.equal(reset.statusCode,200,reset.body);
 const original={...await request(local,'Доходы за август 2026 года'),globalRevision:reset.json().revision as number};
 const first=await route(local,original);assert.equal(first.statusCode,200,first.body);assert.equal(first.json().result.status,'ok');
 const active=nextTurn(original,original.text);
 const current=await route(local,active);assert.equal(current.statusCode,200,current.body);assert.equal(current.json().result.status,'ok');
 const oldAnswer=current.json().answer;
 const state=async(cookie=firstCookie)=>call(local,'/finance/analyzer-state',{chatId:original.chatId},cookie);
 const messagesOf=(body:{chats:{id:string;messages:any[]}[]})=>body.chats.find(c=>c.id===original.chatId)!.messages;
 const pre=await state();assert.equal(pre.statusCode,200,pre.body);
 assert.deepEqual(messagesOf(pre.json())[1].answer,oldAnswer);
 assert.equal(messagesOf(pre.json())[1].recognitionDisplay.kind,'current_verified');
 assert.equal(messagesOf(pre.json())[0].recognitionDisplay.kind,'historical_unavailable');
 // A raw row at current revisions is not enough: a tampered amount still has
 // correct generation, date and access but cannot pass the signed receipt.
 await pg.owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('SAME_BASIS_TAMPER'::text)) WHERE id=$1",[active.id]);
 try{
  const freshTampered=await state();assert.equal(freshTampered.statusCode,200,freshTampered.body);
  assert.equal(messagesOf(freshTampered.json())[1].recognitionDisplay.kind,'historical_unavailable');
  assert.doesNotMatch(freshTampered.body,/SAME_BASIS_TAMPER|₽/u);
 }finally{await pg.owner.query('UPDATE finance.analyzer_message SET answer=$2 WHERE id=$1',[active.id,JSON.stringify(oldAnswer)]);}

 await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
 const observedRevision=(await pg.owner.query("SELECT revision::text AS rev FROM finance.workspace WHERE user_id='first'")).rows[0].rev;
 const refresh=await state();assert.equal(refresh.statusCode,200,refresh.body);
 const [superseded,shown]=messagesOf(refresh.json());
 assert.equal(shown.id,active.id);assert.equal(shown.actionId,null);assert.equal(shown.outcome,undefined);
 assert.deepEqual(shown.recognitionDisplay,{version:'cashneuro-recognition-transcript/1',kind:'historical_read_only',generation,observedRevision});
 assert.equal(shown.answer.computedAt,oldAnswer.computedAt);
 assert.equal(shown.answer.revision,oldAnswer.revision);
 // Disabling Recognition may remove authority to reveal a saved number, but
 // must not revert to a raw chat transcript containing that number.
 const disabled=await createServer(config);
 try{
  const fallback=await call(disabled,'/finance/analyzer-state',{chatId:original.chatId},firstCookie);
  assert.equal(fallback.statusCode,200,fallback.body);
  assert.equal(messagesOf(fallback.json())[1].recognitionDisplay.kind,'historical_unavailable');
  assert.doesNotMatch(fallback.body,/₽/u);
 }finally{await disabled.close();}

 assert.match(shown.answer.text,/Сохранённый расчёт/);assert.ok(shown.answer.text.includes(oldAnswer.text));
 assert.equal(superseded.id,original.id);assert.equal(superseded.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(superseded.answer.mode,'unavailable');assert.doesNotMatch(superseded.answer.text,/₽/u);
 const foreign=await state(foreignCookie);assert.equal(foreign.statusCode,404,foreign.body);
 assert.doesNotMatch(foreign.body,/Сохранённый расчёт/);
 assert.equal(await reservations(active.id),0);
 assert.deepEqual((await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE id=$1',[active.id])).rows[0].answer,oldAnswer);
 await pg.owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('SYNTHETIC_TAMPER'::text)) WHERE id=$1",[active.id]);
 try{
  const tampered=await state();assert.equal(tampered.statusCode,200,tampered.body);
  const quarantined=messagesOf(tampered.json())[1];
  assert.equal(quarantined.recognitionDisplay.kind,'historical_unavailable');assert.equal(quarantined.answer.mode,'unavailable');
  assert.doesNotMatch(tampered.body,/SYNTHETIC_TAMPER|₽/u);
 }finally{await pg.owner.query('UPDATE finance.analyzer_message SET answer=$2 WHERE id=$1',[active.id,JSON.stringify(oldAnswer)]);}
 // An erasure elsewhere in the same still-live chat invalidates even the
 // surviving active receipt. This must not be a historical-cache hit.
 await pg.owner.query('DELETE FROM finance.analyzer_message WHERE id=$1',[original.id]);
 const erased=await state();assert.equal(erased.statusCode,200,erased.body);
 const [survivor]=messagesOf(erased.json());assert.equal(survivor.id,active.id);
 assert.equal(survivor.recognitionDisplay.kind,'historical_unavailable');assert.doesNotMatch(survivor.answer.text,/₽/u);
 const nextGeneration=randomUUID();
 await pg.owner.query("UPDATE finance.workspace SET generation=$1,revision=revision+1 WHERE user_id='first'",[nextGeneration]);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE id=$1',[active.id]),0);
 const resetView=await state();assert.equal(resetView.statusCode,200,resetView.body);
 const [withoutJournal]=messagesOf(resetView.json());
 assert.equal(withoutJournal.recognitionDisplay.kind,'historical_unavailable');
 assert.equal(withoutJournal.recognitionDisplay.generation,nextGeneration);assert.doesNotMatch(withoutJournal.answer.text,/₽/u);
 const {readOwnedLegacyAnalyzerMessage}=await import('../src/analyzer-message-protocol.ts');
 assert.deepEqual(await within('first',db=>readOwnedLegacyAnalyzerMessage(db,'first',active.id)),{kind:'recognition'});
 assert.equal(await within('second',db=>readOwnedLegacyAnalyzerMessage(db,'first',active.id)),null);
 const noRuntimeReset=await createServer(config);
 try{
  const fallback=await call(noRuntimeReset,'/finance/analyzer-answer-rows',{answerId:active.id,offset:0},firstCookie);
  assert.equal(fallback.statusCode,404,fallback.body);
  const old=await route(noRuntimeReset,active);
  assert.equal(old.statusCode,409,old.body);assert.equal(old.json().code,'AI_CHAT_PROTOCOL_CHANGED');
 }finally{await noRuntimeReset.close();}

});

test('retired Recognition head keeps mixed transcript private even after the scoped task journal is erased',async t=>{
  // The pending list writer stays off. Model only the shape installed by 0073
  // on selective head retirement; its source-edge SQL has separate PG tests.
  const a=await cashViewActor('retired-head'),server=await a.open(false);
  const oldServer=await createServer({...config,analyzerNextEmails:[a.user+'@example.test']});
  t.after(()=>Promise.all([server.close(),oldServer.close()]).then(()=>undefined));
  const {user,cookie}=a,actor={...a,server},sends=[legacyCalls,mockCalls];
  const {requestBody:older,reply}=await checkedLocal(shareQuestion,0,actor);
  const active=nextTurn(older,depositQuestion),posted=await route(server,active,cookie);
  assert.equal(posted.statusCode,200,posted.body);
  const legacyQuery=(chatId:string)=>({id:randomUUID(),chatId,text:'Доходы за октябрь 2026 года'});
  const legacy=legacyQuery(older.chatId),ordinary=await call(oldServer,'/finance/analyzer-query',legacy,cookie);
  assert.equal(ordinary.statusCode,200,ordinary.body);
  const legacyAnswer=ordinary.json().answer;
  const {retiredRecognitionHeadVersion,readOwnedLegacyAnalyzerMessage}=await import('../src/analyzer-message-protocol.ts');
  const marker={version:retiredRecognitionHeadVersion};
  await within(user,async db=>{
    const replaced=await db.query(`UPDATE finance.assistant_conversation SET conversation=$3
      WHERE (user_id,chat_id)=($1,$2) AND conversation->>'head'=$4`,[user,older.chatId,marker,active.id]);
    assert.equal(replaced.rowCount,1);
    await db.query('DELETE FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)',[user,active.id]);
    await db.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,active.id]);
  });
  async function checkState(revisionGeneration:string){
    const state=await call(oldServer,'/finance/analyzer-state',{chatId:older.chatId},cookie);
    assert.equal(state.statusCode,200,state.body);
    const chat=state.json().chats.find((c:{id:string})=>c.id===older.chatId);
    assert.equal(chat?.messages.length,2);
    const [known,normal]=[older.id,legacy.id].map(id=>chat.messages.find((m:{id:string})=>m.id===id));
    assert.deepEqual(Object.keys(known.answer).sort(),['mode','registryVersion','text']);
    assert.equal(known.answer.mode,'unavailable');
    assert.doesNotMatch(known.answer.text,/₽|1200/u);
    assert.equal(known.recognitionDisplay.kind,'historical_unavailable');
    assert.equal(known.recognitionDisplay.generation,revisionGeneration);
    assert.equal(normal.recognitionDisplay,undefined);assert.deepEqual(normal.answer,legacyAnswer);
    assert.equal(await within(user,async db=>(await readOwnedLegacyAnalyzerMessage(db,user,older.id))?.kind),'recognition');
    assert.equal(await within(user,async db=>(await readOwnedLegacyAnalyzerMessage(db,user,legacy.id))?.kind),'legacy');
  }
  await checkState(a.generation);
  const replacementGeneration=randomUUID();
  await within(user,db=>db.query('UPDATE finance.workspace SET generation=$2,revision=revision+1 WHERE user_id=$1',[user,replacementGeneration]));
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)',[user,older.id]),0);
  assert.deepEqual(await a.head(older.chatId),marker);
  assert.deepEqual((await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[user,older.id])).rows[0]!.answer,
    reply.answer,'the safe projection must not rewrite unrelated history');
  await checkState(replacementGeneration);
  // Newer/extra marker data cannot activate either protocol or leak ranges.
  await within(user,db=>db.query('UPDATE finance.assistant_conversation SET conversation=$3 WHERE (user_id,chat_id)=($1,$2)',
    [user,older.chatId,{version:retiredRecognitionHeadVersion.replace('/1','/2'),unsafePayload:'SYNTHETIC_RAW_20000_RUB'}]));
  await checkState(replacementGeneration);
  const halted={...nextTurn(older,shareQuestion),generation:replacementGeneration};
  for(const res of [await route(server,halted,cookie),await route(oldServer,halted,cookie),
    await call(oldServer,'/finance/analyzer-query',legacyQuery(older.chatId),cookie)]){
    assert.equal(res.statusCode,409,res.body);assert.equal(res.json().code,'AI_CHAT_PROTOCOL_CHANGED');
  }
  assert.equal(await messages(halted.id),0);assert.equal(await reservations(halted.id),0);
  const unrelated=await request(server,shareQuestion,cookie,replacementGeneration);
  const ok=await route(server,unrelated,cookie);
  assert.equal(ok.statusCode,200,ok.body);assert.equal(ok.json().result.status,'ok');
  assert.deepEqual([legacyCalls,mockCalls],sends);
});

test('one scoped synthetic expense-to-loan request publishes exact hidden lineage, and denies missing or revoked authority at C10 and read',async t=>{
  const user='causal-expense-loan-fixture',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const localConfig={...config,assistantProvider:fixtureProvider('test/recognition-causal-expense-loan'),
    analyzerNextEmails:[user+'@example.test']};
  const foreignRealm={...localConfig,analyzerNextEmails:['second@example.test']};
  const authority=syntheticRecognitionCalendar(localConfig.assistantProvider!);
  const readerOff=await createServer(localConfig,createRecognitionHttpTestRuntime());
  t.after(()=>readerOff.close());
  const idsFor=async(table:'analyzer_dependency'|'analyzer_statement_dependency',id:string)=>{
    const column=table==='analyzer_dependency'?'transaction_id':'file_id';
    return (await pg.owner.query(`SELECT ${column} AS id FROM finance.${table} WHERE user_id=$1 AND message_id=$2 ORDER BY ${column}`,
      [user,id])).rows.map(r=>r.id as string);
  };
  const nothing=async(id:string)=>{
    assert.equal(await messages(id),0);
    for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
      assert.equal(await count(`SELECT count(*) AS n FROM commerce.${table} WHERE user_id=$1 AND request_id=$2`,[user,id]),0);
  };
  const shown=async(server:Awaited<ReturnType<typeof createServer>>,chatId:string)=>{
    const state=await call(server,'/finance/analyzer-state',{chatId},cookie);
    assert.equal(state.statusCode,200,state.body);
    return state.json().chats.find((row:{id:string})=>row.id===chatId)?.messages[0];
  };
  const seedMonth=(m:'01'|'03'|'05',s:'one'|'all')=>seedSinglePurchaseMonth(user,authority,m,s);
  const text=(ru:string)=>'Рассчитай сумму расходов за '+ru+' 2024 года; затем рассчитай кредит: сумма кредита: итог отчёта; '+
    'ставка кредита: 0% годовых; срок кредита: 1 месяц; тип платежей: аннуитет; только итог';
  const create=(body:Awaited<ReturnType<typeof request>>,beforePublication?:()=>Promise<void>,serverConfig=localConfig)=>createServer(serverConfig,
    createRecognitionHttpTestRuntime(undefined,beforePublication,undefined,{expenseLoanFixture:{
      ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text),
    }}));
  const exact=await seedMonth('01','all');
  const incomplete=await seedMonth('03','one');
  const closing=await seedMonth('05','all');
  const financialBefore=await financeHash(user),providerBefore=[legacyCalls,mockCalls];
  const scope={ownerId:user,chatId:randomUUID(),chatEpoch:randomUUID(),generation:actor.generation,
    requestId:randomUUID(),sourceDigest:recognitionDigest(text('январь'))};
  assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,
    {expenseLoanFixture:scope,writeCashInspectionView:true}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
  assert.throws(()=>createRecognitionHttpTestRuntime({certificate:certificate(),
    complete:async()=>{throw new Error('no provider');},countTokens:async()=>{throw new Error('no tokens');}},
    undefined,undefined,{expenseLoanFixture:scope}),/ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
  const partial=await request(readerOff,text('март'),cookie,actor.generation);
  const reject=await create(partial);
  try{
    const reply=await route(reject,partial,cookie);
    assert.equal(reply.statusCode,409,reply.body);
    await nothing(partial.id);
    assert.match((await route(reject,partial,cookie)).body,/AI_REQUEST_CANCELLED/u);
  }finally{await reject.close();}
  assert.deepEqual(await idsFor('analyzer_statement_dependency',partial.id),[]);
  assert.equal(incomplete.files.length,2);

  const body=await request(readerOff,text('январь'),cookie,actor.generation);
  const fixture=await create(body);t.after(()=>fixture.close());
  const foreignServer=await create(body,undefined,foreignRealm);
  try{
    const foreign=await route(foreignServer,body,foreignCookie);
    assert.equal(foreign.statusCode,409,foreign.body);
    assert.match(foreign.body,/AI_REQUEST_CHANGED/u);
  }finally{await foreignServer.close();}
  await nothing(body.id);
  const wrongChat=await request(readerOff,body.text,cookie,actor.generation);
  assert.equal((await route(fixture,{...wrongChat,id:body.id},cookie)).statusCode,409);
  await nothing(body.id);
  const reply=await route(fixture,body,cookie);
  assert.equal(reply.statusCode,200,reply.body);
  const published=reply.json();
  assert.equal(published.result.status,'ok');assert.equal(published.result.understandingCalls,0);
  assert.equal(published.answer.calculation.kind,'loan');assert.equal(published.answer.calculation.principalMinor,'120001');
  assert.equal(published.answer.calculation.totalPaidMinor,'120001');
  assert.doesNotMatch(reply.body,/Приватный синтетический продавец|Синтетическое содержимое выписки|report.total|statementFiles/u);
  assert.deepEqual(await idsFor('analyzer_dependency',body.id),[exact.transactionId]);
  assert.deepEqual(await idsFor('analyzer_statement_dependency',body.id),exact.files);
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  assert.deepEqual(saved.calls,[]);
  assert.deepEqual(saved.result.ledgerWindows.map((m:{from:string;through:string;fileIds:string[]})=>[m.from,m.through,m.fileIds]),
    [[exact.from,exact.through,exact.files]]);
  assert.deepEqual(saved.result.staged.execution.outputs.map((r:{id:string})=>r.id),['t2']);
  assert.deepEqual(Object.keys(saved.result.expenseLoanFixture).sort(),
    ['basisDigest','contributorDigest','dependencyDigest','manifestDigest','planDigest','requestId','sourceDigest','sourceReceiptDigest','version']);
  const replay=await route(fixture,body,cookie);
  assert.equal(replay.statusCode,200,replay.body);
  assert.deepEqual(replay.json(),{...published,result:{...published.result,replayed:true}});
  assert.equal((await shown(fixture,body.chatId)).recognitionDisplay.kind,'current_verified');
  assert.equal((await route(readerOff,body,cookie)).statusCode,409);
  assert.equal((await shown(readerOff,body.chatId)).recognitionDisplay.kind,'historical_unavailable');

  await within(user,db=>db.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('corrupt'::text)) WHERE user_id=$1 AND id=$2",
    [user,body.id]));
  assert.equal((await route(fixture,body,cookie)).statusCode,409);
  assert.equal((await shown(fixture,body.chatId)).recognitionDisplay.kind,'historical_unavailable');
  await within(user,db=>db.query('UPDATE finance.analyzer_message SET answer=$3::jsonb WHERE user_id=$1 AND id=$2',
    [user,body.id,JSON.stringify(published.answer)]));
  // A directly erased signed dependency must fail even while the exact
  // certificate and workspace revision survive. Restore this synthetic link
  // only to test independent calendar revocation below.
  await pg.owner.query('DELETE FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 AND transaction_id=$3',
    [user,body.id,exact.transactionId]);
  assert.equal((await route(fixture,body,cookie)).statusCode,409);
  assert.equal((await shown(fixture,body.chatId)).recognitionDisplay.kind,'historical_unavailable');
  await pg.owner.query('INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) VALUES($1,$2,$3)',
    [user,body.id,exact.transactionId]);
  authority.forget(exact.files[0]!);
  assert.equal((await route(fixture,body,cookie)).statusCode,409);
  assert.equal((await shown(fixture,body.chatId)).recognitionDisplay.kind,'historical_unavailable');

  const pending=await request(readerOff,text('май'),cookie,actor.generation);
  let reached=0;
  let admit!:()=>void, finish!:()=>void;
  const gate=new Promise<void>(resolve=>{admit=resolve;}), hold=new Promise<void>(resolve=>{finish=resolve;});
  const revoked=await create(pending,async()=>{reached++;admit();await hold;authority.forget(closing.files[0]!);});
  try{
    const denied=route(revoked,pending,cookie);
    await Promise.race([gate,denied.then(response=>assert.fail('never reached signed C10: '+response.body))]);
    const unrelated=nextTurn(pending,'Рассчитай 10% от 1000 рублей');
    try{
      const busy=await route(readerOff,unrelated,cookie);
      assert.equal(busy.statusCode,409,busy.body);
      assert.match(busy.body,/AI_REQUEST_IN_PROGRESS/u);
      await nothing(unrelated.id);
    }finally{finish();}
    const result=await denied;
    assert.equal(reached,1,'must revoke after real ledger/native execution, before the final locked publication');
    assert.equal(result.statusCode,409,result.body);
    await nothing(pending.id);
    const ordinary=await route(readerOff,unrelated,cookie);
    assert.equal(ordinary.statusCode,200,ordinary.body);
    assert.equal(ordinary.json().answer.calculation?.kind,'percentage');
    assert.match((await route(revoked,pending,cookie)).body,/AI_REQUEST_CANCELLED/u);
    assert.equal(reached,1);
  }finally{finish();await revoked.close();}
  assert.deepEqual(await idsFor('analyzer_dependency',pending.id),[]);
  assert.deepEqual(await idsFor('analyzer_statement_dependency',pending.id),[]);
  for(const id of [body.id,partial.id,pending.id]){
    assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE request_id=$1',[id]),0);
    assert.equal(await reservations(id),0);
    assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);
  }
  assert.deepEqual([legacyCalls,mockCalls],providerBefore);
  assert.equal(await financeHash(user),financialBefore);

  // The earlier denial was specifically a revoked certificate, not a stale
  // request. Reconfirm the identical independent synthetic source membership.
  await within(user,db=>authority.record(db,user,actor.generation,exact.seeds));
  assert.equal((await route(fixture,body,cookie)).statusCode,200);

  const publication=async(id:string)=>(await pg.owner.query(
    `SELECT t.expected,t.reply,r.receipt FROM finance.analyzer_task_request t JOIN finance.assistant_run r
      ON (r.user_id,r.request_id)=(t.user_id,t.id) WHERE t.user_id=$1 AND t.id=$2`,[user,id])).rows[0];
  const freshGlobal=await publication(body.id);
  assert.ok(freshGlobal);
  const reviseGlobal=async(revision:number,filter:Record<string,string>)=>{
    const changed=await call(readerOff,'/finance/analyzer-context',{generation:actor.generation,
      change:{id:randomUUID(),revision,filter,touched:['period']}},cookie);
    assert.equal(changed.statusCode,200,changed.body);
    assert.equal(changed.json().revision,revision+1);
    return revision+1;
  };
  const filtered=await reviseGlobal(body.globalRevision,{from:'2024-01-02',through:'2024-01-30'});
  const globalStale=await route(fixture,body,cookie);
  assert.equal(globalStale.statusCode,409,globalStale.body);
  assert.equal(globalStale.json().code,'AI_CONTEXT_CHANGED');
  assert.equal(globalStale.json().answer,undefined);
  assert.equal((await shown(fixture,body.chatId)).recognitionDisplay.kind,'historical_unavailable');
  assert.deepEqual(await publication(body.id),freshGlobal,'a filter touch must not change the stored signed receipt');
  assert.equal((await within(user,db=>financeView(db,user))).revision,freshGlobal.expected.dataRevision);
  assert.deepEqual(await idsFor('analyzer_statement_dependency',body.id),exact.files);
  assert.equal(await financeHash(user),financialBefore);

  const neutral=await reviseGlobal(filtered,{});
  const dataBody={...await request(readerOff,body.text,cookie,actor.generation),globalRevision:neutral};
  const dataFixture=await create(dataBody);t.after(()=>dataFixture.close());
  const beforeEdit=await route(dataFixture,dataBody,cookie);
  assert.equal(beforeEdit.statusCode,200,beforeEdit.body);
  assert.equal(beforeEdit.json().answer.calculation.principalMinor,'120001');
  const recorded=await publication(dataBody.id);
  const beforeRevision=await within(user,db=>financeView(db,user));
  // An unrelated May comment changes the authenticated workspace revision,
  // not the January expense, its two statement files or its C10 receipt.
  const touch=await call(readerOff,'/finance/edit',{actionId:randomUUID(),generation:beforeRevision.generation,
    revision:beforeRevision.revision,intent:{kind:'operation',id:closing.transactionId,patch:{comment:'Синтетическое изменение другой операции'}}},cookie);
  assert.equal(touch.statusCode,200,touch.body);
  assert.notEqual((await within(user,db=>financeView(db,user))).revision,beforeRevision.revision);
  const dataStale=await route(dataFixture,dataBody,cookie);
  assert.equal(dataStale.statusCode,409,dataStale.body);
  assert.equal(dataStale.json().code,'AI_STATE_CHANGED');
  assert.equal(dataStale.json().answer,undefined);
  assert.equal((await shown(dataFixture,dataBody.chatId)).recognitionDisplay.kind,'historical_unavailable');
  assert.deepEqual(await publication(dataBody.id),recorded,'stale read does not alter signed storage');
  assert.deepEqual(await idsFor('analyzer_dependency',dataBody.id),[exact.transactionId]);
  assert.deepEqual(await idsFor('analyzer_statement_dependency',dataBody.id),exact.files);

  // A fresh third receipt depends on the same pair of statements. Cancel the
  // signed empty file via the normal user preview/commit, not an operator
  // DELETE of a dependency. The non-empty statement and expense must survive.
  const eraseBody={...await request(readerOff,body.text,cookie,actor.generation),globalRevision:neutral};
  const eraseFixture=await create(eraseBody);t.after(()=>eraseFixture.close());
  const eraseReady=await route(eraseFixture,eraseBody,cookie);
  assert.equal(eraseReady.statusCode,200,eraseReady.body);
  assert.equal(eraseReady.json().answer.calculation.principalMinor,'120001');
  assert.deepEqual(await idsFor('analyzer_statement_dependency',eraseBody.id),exact.files);
  const foreignLegacy=await createServer(foreignRealm);
  t.after(()=>foreignLegacy.close());
  const independent=async(server:Awaited<ReturnType<typeof createServer>>,auth:string,ownerGeneration:string)=>{
    const older=await request(server,'Мои расходы',auth,ownerGeneration);
    const filter={from:'2026-11-01',through:'2026-11-30'};
    const answer=await call(server,'/finance/analyzer-query',{id:older.id,chatId:older.chatId,text:older.text,filter},auth);
    assert.equal(answer.statusCode,200,answer.body);
    assert.equal(answer.json().answer.mode,'deterministic',answer.body);
    assert.deepEqual(answer.json().answer.query.filter,filter);
    return older;
  };
  const ownedIndependent=await independent(readerOff,cookie,actor.generation);
  const foreignIndependent=await independent(foreignLegacy,foreignCookie,foreignGeneration);
  const history=async()=>{
    const {rows}=await pg.owner.query(`SELECT c.user_id,to_jsonb(c) AS chat,to_jsonb(m) AS message,
      (SELECT jsonb_agg(d.transaction_id ORDER BY d.transaction_id) FROM finance.analyzer_dependency d
       WHERE (d.user_id,d.message_id)=(m.user_id,m.id)) AS dependencies
      FROM finance.analyzer_chat c JOIN finance.analyzer_message m ON (m.user_id,m.chat_id)=(c.user_id,c.id)
      WHERE (m.user_id,m.id) IN (($1,$2::uuid),('second',$3::uuid)) ORDER BY c.user_id`,
      [user,ownedIndependent.id,foreignIndependent.id]);
    assert.equal(rows.length,2,'both independent history rows exist');
    assert.ok(rows.every(row=>Array.isArray(row.dependencies)&&row.dependencies.length>0),'both have independent operation lineage');
    return recognitionDigest(rows);
  };
  const accounting=async()=>recognitionDigest((await pg.owner.query(`SELECT
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.user_id,r.request_id,r.step) FROM commerce.analyzer_request r WHERE user_id IN ($1,'second')) AS requests,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.user_id,r.request_id,r.step) FROM commerce.ai_cost_reservation r WHERE user_id IN ($1,'second')) AS holds,
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY r.user_id,r.request_id) FROM commerce.analyzer_usage r WHERE user_id IN ($1,'second')) AS usage,
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.user_id) FROM commerce.access_cycle c WHERE user_id IN ($1,'second')) AS cycle`,[user])).rows);
  const [historyBefore,accountingBefore,ownedLedger,foreignLedger]=await Promise.all([history(),accounting(),financeHash(user),financeHash('second')]);
  const rev=await within(user,db=>financeView(db,user)),actionId=randomUUID();
  const preview=await call(readerOff,'/finance/preview',{actionId,generation:rev.generation,revision:rev.revision,
    intent:{kind:'cancel_import',batchId:exact.batch,fileId:exact.emptyFile}},cookie);
  assert.equal(preview.statusCode,200,preview.body);
  const counts=preview.json().impact.details.counts;
  assert.equal(counts.files,1);
  assert.equal(counts.operations,0);
  assert.equal(counts.analyzerChats,3,'only the three signed January calculations depended on the cancelled file');
  const removed=await call(readerOff,'/finance/commit',{actionId},cookie);
  assert.equal(removed.statusCode,200,removed.body);
  const files=(await pg.owner.query('SELECT id,cancelled_at IS NOT NULL AS cancelled FROM finance.ingestion_file WHERE user_id=$1 AND batch_id=$2 ORDER BY id',
    [user,exact.batch])).rows;
  assert.deepEqual(files,exact.files.map(id=>({id,cancelled:id===exact.emptyFile})));
  assert.equal(await count('SELECT count(*) AS n FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,exact.transactionId]),1);
  for(const old of [body,dataBody,eraseBody]){
    for(const table of ['analyzer_task_request','analyzer_message'])
      assert.equal(await count(`SELECT count(*) AS n FROM finance.${table} WHERE user_id=$1 AND id=$2`,[user,old.id]),0,table);
    assert.equal(await count('SELECT count(*) AS n FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,old.id]),0);
    for(const table of ['analyzer_chat','assistant_conversation']){
      const column=table==='analyzer_chat'?'id':'chat_id';
      assert.equal(await count(`SELECT count(*) AS n FROM finance.${table} WHERE user_id=$1 AND ${column}=$2`,[user,old.chatId]),0,table);
    }
    assert.deepEqual(await idsFor('analyzer_dependency',old.id),[]);
    assert.deepEqual(await idsFor('analyzer_statement_dependency',old.id),[]);
  }
  assert.equal((await route(eraseFixture,eraseBody,cookie)).statusCode,409);
  const missingTranscript=await call(eraseFixture,'/finance/analyzer-state',{chatId:eraseBody.chatId},cookie);
  assert.equal(missingTranscript.statusCode,404,missingTranscript.body);
  assert.deepEqual(missingTranscript.json(),{code:'NOT_FOUND'});
  assert.equal(await history(),historyBefore,'unrelated owned and foreign conversations survive unchanged');
  assert.equal(await accounting(),accountingBefore,'generation rotation and source erasure do not change provider accounting');
  assert.equal(await financeHash(user),ownedLedger,'cancelling the empty file never changes the financial ledger');
  assert.equal(await financeHash('second'),foreignLedger);
  assert.deepEqual([legacyCalls,mockCalls],providerBefore);
});

function seedSinglePurchaseMonth(user:string,authority:ReturnType<typeof syntheticRecognitionCalendar>,month:'01'|'03'|'05',signed:'one'|'all'){
 return within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,month,signed));
}

test('recognized expense category publishes a signed current-only observation without borrowing exact statement coverage',async t=>{
 const user='expense-category-finalizer',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/expense-category-c10'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const known=await seedSinglePurchaseMonth(user,authority,'01','all');
 const cat=randomUUID(),empty=randomUUID(),label='Керамика для дома',emptyLabel='Фотоплёнка';
 await within(user,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense'),($1,$4,$5,'expense')",[user,cat,label,empty,emptyLabel]);
  const w=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
   intent:{kind:'operation',id:known.transactionId,patch:{role:'expense',categoryId:cat,subcategoryId:null}}});
 });
 const question=(name:string)=>`Сумма расходов за январь 2024 в категории «${name}»?`;
 const fixture=async (body:Awaited<ReturnType<typeof request>>,before?:()=>Promise<void>,cfg=realm)=>{
  const runtime=createRecognitionHttpTestRuntime(undefined,before,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}});
  const server=await createServer(cfg,runtime);t.after(()=>server.close());return server;
 };
 // A neutral unlocked probe cannot recognize the scoped recipe or disclose the amount.
 const ordinary=await request(off,question(label),cookie,actor.generation);
 const offReply=await route(off,ordinary,cookie);assert.equal(offReply.statusCode,200,offReply.body);
 assert.equal(offReply.json().answer.mode,'unavailable');
 const body=await request(off,question(label),cookie,actor.generation),on=await fixture(body);
 const foreign=await fixture(body,undefined,{...realm,analyzerNextEmails:['second@example.test']});
 const wrong=await route(foreign,body,foreignCookie);assert.equal(wrong.statusCode,409,wrong.body);
 const changedText=await route(on,{...body,text:question(emptyLabel)},cookie);assert.equal(changedText.statusCode,409,changedText.body);
 const before=[legacyCalls,mockCalls];
 const result=await route(on,body,cookie);assert.equal(result.statusCode,200,result.body);
 const r=result.json();assert.equal(r.result.status,'partial');assert.equal(r.result.understandingCalls,0);
 assert.match(r.answer.text,/Расходы в категории «Керамика для дома».+1\s?200,01 ₽.+Полнота выписок не подтверждена/u);
 assert.deepEqual(Object.keys(r.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 for(const never of [cat,empty,known.transactionId,...known.files,'Приватный синтетический продавец','Синтетическое содержимое выписки'])
  assert.equal(result.body.includes(never),false);
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
 assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
 const f=saved.result.staged.execution.outputs[0].outputs[0].fact;
 assert.equal(f.quality,'partial');assert.equal(f.referenceEligible,false);assert.equal(f.provenance.locator,'ledger.expense_category_observation/2');
 assert.equal(f.provenance.dependencyDigest,recognitionDigest([known.transactionId]));
 assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,[{id:known.transactionId}]);
 assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,
  known.files.filter(id=>id!==known.emptyFile).map(id=>({id})));
 const replay=await route(on,body,cookie);assert.equal(replay.statusCode,200,replay.body);assert.deepEqual(replay.json().answer,r.answer);
 assert.equal(replay.json().result.replayed,true);
 const state=await call(off,'/finance/analyzer-state',{chatId:body.chatId},cookie);
 assert.equal(state.statusCode,200,state.body);
 assert.equal(state.json().chats.find((c:{id:string})=>c.id===body.chatId)?.messages[0]?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await route(off,body,cookie)).statusCode,409);
 assert.equal((await route(on,nextTurn(body,'А за март?'),cookie)).statusCode,409);
 const zero=await request(off,question(emptyLabel),cookie,actor.generation),zeroOn=await fixture(zero);
 const noMoney=await route(zeroOn,zero,cookie);assert.equal(noMoney.statusCode,200,noMoney.body);
 assert.equal(noMoney.json().result.status,'unavailable');assert.doesNotMatch(noMoney.json().answer.text,/\d|₽/u);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[zero.id]),0);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[zero.id]),0);
 const wrongName=await request(off,question(cat),cookie,actor.generation),bad=await fixture(wrongName);
 const denied=await route(bad,wrongName,cookie);assert.equal(denied.statusCode,409,denied.body);assert.equal(await messages(wrongName.id),0);
 const revocable=await request(off,question(label),cookie,actor.generation);
 const stale=await fixture(revocable,async()=>{
  // While sealed computation is staged, revoke the right to publish by
  // changing actual booked data (a supported write increments revision).
  await within(user,async db=>{
   const w=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id:known.transactionId,patch:{role:'expense',categoryId:empty,subcategoryId:null}}});
  });
 });
 const discarded=await route(stale,revocable,cookie);assert.equal(discarded.statusCode,409,discarded.body);
 assert.equal(await messages(revocable.id),0);assert.equal((await route(on,body,cookie)).statusCode,409);
 // A new valid answer for the changed category has genuine import lineage.
 const after=await request(off,question(emptyLabel),cookie,actor.generation),newOn=await fixture(after);
 const fresh=await route(newOn,after,cookie);assert.equal(fresh.statusCode,200,fresh.body);assert.equal(fresh.json().result.status,'partial');
 const rev=await within(user,db=>financeView(db,user)),actionId=randomUUID();
 const preview=await call(off,'/finance/preview',{actionId,generation:rev.generation,revision:rev.revision,
  intent:{kind:'cancel_import',batchId:known.batch,fileId:known.files.find(id=>id!==known.emptyFile)}},cookie);
 assert.equal(preview.statusCode,200,preview.body);
 const cancelled=await call(off,'/finance/commit',{actionId},cookie);assert.equal(cancelled.statusCode,200,cancelled.body);
 assert.equal(await messages(after.id),0);assert.equal((await route(newOn,after,cookie)).statusCode,409);
 for(const q of [body,zero,wrongName,revocable,after]){assert.equal(await reservations(q.id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[q.id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('an explicit expense subcategory publishes only its signed terminal selection and requires current parent and leaf on replay',async t=>{
 const user='expense-subcategory-finalizer',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/expense-subcategory-c10'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const known=await seedSinglePurchaseMonth(user,authority,'01','all');
 const category=randomUUID(),other=randomUUID(),leaf=randomUUID(),sameName=randomUUID(),empty=randomUUID();
 const parentName='Мастерская',otherName='Кинозал',leafName='Материалы для занятий',emptyName='Мелкий ремонт',renamed='Новые материалы';
 const otherRows=await within(user,async db=>{
  for(const [id,name,parent] of [[category,parentName,null],[other,otherName,null],[leaf,leafName,category],[sameName,leafName,other],[empty,emptyName,category]] as const)
   await db.query("INSERT INTO finance.category(user_id,id,name,role,parent_id) VALUES($1,$2,$3,'expense',$4)",[user,id,name,parent]);
  const assign=async(id:string,categoryId:string,subcategoryId:string|null)=>{
   const w=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id,patch:{role:'expense',categoryId,subcategoryId}}});
  };
  await assign(known.transactionId,category,leaf);
  const excluded:string[]=[];
  for(const [amountMinor,categoryId,subcategoryId] of [['-78901',other,sameName],['-12345',category,null]] as const){
   const w=await financeView(db,user),operationDate={precision:'day' as const,date:'2024-01-21'};
   const row=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{
    accountId:w.accounts[0]!.id,operationDate,postedDate:operationDate,amountMinor,currency:'RUB',merchantText:'Только синтетические данные',
    description:'Не показывать',bankCategory:'Материалы',bankRefHmac:null,versions:{parser:'synthetic-expense-subcategory-c10',normalizer:'1',sanitizer:'1'},
   },'purchase');
   await assign(row.transactionId,categoryId,subcategoryId);
   excluded.push(row.transactionId);
  }
  return excluded;
 });
 const before=[legacyCalls,mockCalls];
 const question=(child=leafName,parent=parentName)=>`Покажи сумму расходов за январь 2024 в подкатегории «${child}» категории «${parent}»`;
 const fixture=async (body:Awaited<ReturnType<typeof request>>,beforePublish?:()=>Promise<void>,cfg=realm)=>{
  const runtime=createRecognitionHttpTestRuntime(undefined,beforePublish,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}});
  const server=await createServer(cfg,runtime);t.after(()=>server.close());return server;
 };
 const ordinary=await request(off,question(),cookie,actor.generation),withoutGrant=await route(off,ordinary,cookie);
 assert.equal(withoutGrant.statusCode,200,withoutGrant.body);assert.equal(withoutGrant.json().answer.mode,'unavailable');
 const body=await request(off,question(),cookie,actor.generation),on=await fixture(body);
 const foreign=await fixture(body,undefined,{...realm,analyzerNextEmails:['second@example.test']});
 assert.equal((await route(foreign,body,foreignCookie)).statusCode,409);
 assert.equal((await route(on,{...body,text:question(leafName,otherName)},cookie)).statusCode,409);
 const observed=await route(on,body,cookie);assert.equal(observed.statusCode,200,observed.body);
 const out=observed.json();assert.equal(out.result.status,'partial');assert.equal(out.result.understandingCalls,0);
 assert.match(out.answer.text,/Расходы в подкатегории «Материалы для занятий» категории «Мастерская».+1\s?200,01 ₽.+Полнота выписок не подтверждена/u);
 assert.deepEqual(Object.keys(out.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 for(const never of [category,leaf,other,sameName,...otherRows,known.transactionId,...known.files,'Только синтетические данные','Не показывать'])
  assert.equal(observed.body.includes(never),false);
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
 const staged=saved.result.staged,f=staged.execution.outputs[0].outputs[0].fact;
 assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
 assert.deepEqual(staged.outcomes[0].nodes[0].conditions.rows.and,[{field:'period',op:'eq',value:{start:'2024-01-01',end:'2024-02-01'}},
  {field:'category',op:'eq',value:category},{field:'subcategory',op:'eq',value:leaf}]);
 assert.equal(f.quality,'partial');assert.equal(f.referenceEligible,false);assert.equal(f.provenance.locator,'ledger.expense_subcategory_observation/1');
 assert.deepEqual(f.value,{label:leafName,categoryLabel:parentName,count:1,totalMinor:'120001'});
 assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,[{id:known.transactionId}]);
 assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,
  known.files.filter(id=>id!==known.emptyFile).map(id=>({id})));
 const replay=await route(on,body,cookie);assert.equal(replay.statusCode,200,replay.body);assert.deepEqual(replay.json().answer,out.answer);
 assert.equal(replay.json().result.replayed,true);assert.equal((await route(off,body,cookie)).statusCode,409);
 assert.equal((await route(on,nextTurn(body,'А за март?'),cookie)).statusCode,409);
 const zero=await request(off,question(emptyName),cookie,actor.generation),zeroOn=await fixture(zero);
 const noMoney=await route(zeroOn,zero,cookie);assert.equal(noMoney.statusCode,200,noMoney.body);
 assert.equal(noMoney.json().result.status,'unavailable');assert.doesNotMatch(noMoney.json().answer.text,/\d|₽/u);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[zero.id]),0);
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[zero.id]),0);
 const bad=await request(off,question(leafName,'Чужая категория'),cookie,actor.generation),badOn=await fixture(bad);
 assert.equal((await route(badOn,bad,cookie)).statusCode,409);assert.equal(await messages(bad.id),0);
 const revocable=await request(off,question(),cookie,actor.generation);
 let changed=false;
 const stale=await fixture(revocable,async()=>{
  const w=await within(user,db=>financeView(db,user)),actionId=randomUUID();
  const preview=await call(off,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,
   intent:{kind:'category',id:leaf,patch:{name:renamed}}},cookie);
  assert.equal(preview.statusCode,200,preview.body);
  const saved=await call(off,'/finance/commit',{actionId},cookie);assert.equal(saved.statusCode,200,saved.body);
  changed=true;
 });
 const discarded=await route(stale,revocable,cookie);assert.equal(discarded.statusCode,409,discarded.body);
 assert.equal(changed,true,discarded.body);assert.equal(await messages(revocable.id),0);
 const staleReplay=await route(on,body,cookie);assert.equal(staleReplay.statusCode,409,staleReplay.body);
 const old=await request(off,question(),cookie,actor.generation),oldOn=await fixture(old);
 assert.equal((await route(oldOn,old,cookie)).statusCode,409);assert.equal(await messages(old.id),0);
 const fresh=await request(off,question(renamed),cookie,actor.generation),freshOn=await fixture(fresh);
 const freshReply=await route(freshOn,fresh,cookie);assert.equal(freshReply.statusCode,200,freshReply.body);
 assert.equal(freshReply.json().result.status,'partial');assert.match(freshReply.json().answer.text,/Новые материалы.+1\s?200,01 ₽/u);
 const w=await within(user,db=>financeView(db,user)),actionId=randomUUID();
 const preview=await call(off,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,
  intent:{kind:'cancel_import',batchId:known.batch,fileId:known.files.find(id=>id!==known.emptyFile)}},cookie);
 assert.equal(preview.statusCode,200,preview.body);
 const cancelled=await call(off,'/finance/commit',{actionId},cookie);assert.equal(cancelled.statusCode,200,cancelled.body);
 assert.equal(await messages(fresh.id),0);assert.equal((await route(freshOn,fresh,cookie)).statusCode,409);
 for(const q of [body,zero,bad,revocable,old,fresh]){
  assert.equal(await reservations(q.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[q.id]),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('unchanged public subcategory breakdowns use the registered grouping through pinned authenticated C10 with ordered private lineage',async t=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
 const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string;selection:number[]}[]}[])
  .filter(s=>s.id.startsWith('expense-subcategory-breakdown-'));assert.equal(cases.length,4);
 const user='subcategory-breakdown-c10',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/subcategory-breakdown-c10'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const case0=cases[0]!.turns[0]!.text,ordinary=await request(off,case0,cookie,actor.generation),before=[legacyCalls,mockCalls];
 const refused=await route(off,ordinary,cookie);assert.equal(refused.statusCode,200,refused.body);assert.equal(refused.json().result.planDigest,null);
 const expected=[['Еда вне дома','2026-10-01','2026-11-01','100000'],['Продукты','2026-11-01','2026-12-01','460000'],
  ['Транспорт','2026-10-01','2026-12-01','150000'],['Продукты','2025-01-01','2025-02-01',null]] as const;
 const requestIds:string[]=[];
 for(const [i,scenario] of cases.entries()){
  const q=scenario.turns[0]!,body=await request(off,q.text,cookie,actor.generation),[label,start,end,total]=expected[i]!;
  requestIds.push(body.id);
  const on=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>on.close());
  const response=await route(on,body,cookie);assert.equal(response.statusCode,200,response.body);
  const r=response.json();assert.equal(r.result.understandingCalls,0);assert.equal(r.result.status,total?'partial':'unavailable',response.body);
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  const staged=saved.result.staged,node=staged.outcomes[0].nodes[0],fact=staged.execution.outputs[0].outputs[0].fact;
  assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
  assert.deepEqual(node.parameters,{'analysis.metric':'expenses','analysis.grouping':'subcategory'});
  assert.deepEqual(node.conditions.rows.and[0],{field:'period',op:'eq',value:{start,end}});
  const parent=(await pg.owner.query('SELECT id FROM finance.category WHERE user_id=$1 AND name=$2 AND parent_id IS NULL',[user,label])).rows[0].id;
  assert.deepEqual(node.conditions.rows.and[1],{field:'category',op:'eq',value:parent});
  assert.equal(response.body.includes(parent),false);assert.equal(r.answer.query,undefined);assert.equal(r.answer.result,undefined);
  assert.equal(r.answer.proposal,undefined);
  const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY id',[user,body.id])).rows.map(x=>x.id);
  if(total){
   assert.equal(fact.quality,'partial');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.locator,'ledger.expense_subcategory_breakdown/1');
   assert.equal(fact.value.label,label);assert.equal(fact.value.totalMinor,total);
   assert.deepEqual(fact.value.groups.map((g:{amountMinor:string})=>g.amountMinor),[total]);
   const fixtureId=(id:number)=>{const value=actor.seeded.get(id);assert.ok(value,`missing seeded operation ${id}`);return value;};
   const contributors=q.selection.map(fixtureId).sort();
   assert.equal(fact.provenance.contributorDigest,recognitionDigest(contributors));
   // The unchanged standard fixture books refund 13 in November against the
   // October purchase 1. Its target affects classification and invalidation,
   // not the set of actual selected contributions to November's sum.
   const dependencies=q.selection.includes(13)?[...contributors,fixtureId(1)].sort():contributors;
   assert.deepEqual(deps,dependencies);
   assert.ok(r.answer.text.includes(`категории «${label}»`));assert.match(r.answer.text,/Полнота выписок не подтверждена/u);
   for(const id of deps)assert.equal(response.body.includes(id),false);
  }else{
   assert.equal(fact.quality,'unavailable');assert.deepEqual(deps,[]);assert.doesNotMatch(r.answer.text,/\d|₽/u);
  }
  const replay=await route(on,body,cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.deepEqual(replay.json().answer,r.answer);assert.equal(replay.json().result.replayed,true);
  assert.equal((await route(off,body,cookie)).statusCode,409);
 }
 for(const id of requestIds){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('subcategory TCP boundary binds each split and linked refund; a renamed child or removed source cannot replay old groups',async t=>{
 const user='d43-tcp-subcategory',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/d43-tcp-subcategory'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const root=randomUUID(),childA=randomUUID(),childB=randomUUID(),other=randomUUID(),otherChild=randomUUID();
 const label='Учебные поездки',first='Маршруты',second='Мастер-классы',renamed='Новые маршруты';
 const amend=async(db:PoolClient,intent:Record<string,unknown>)=>{
  const w=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent});await commitFinance(db,user,{actionId});
 };
 const known=await within(user,async db=>{
  for(const [id,name,parent] of [[root,label,null],[childA,first,root],[childB,second,root],[other,'Другие траты',null],[otherChild,first,other]] as const)
   await db.query("INSERT INTO finance.category(user_id,id,name,role,parent_id) VALUES($1,$2,$3,'expense',$4)",[user,id,name,parent]);
  const purchase=(amountMinor:string)=>({amountMinor,kind:'purchase' as const,role:'expense' as const});
  const jan=await seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
   purchase('-120000'),{amountMinor:'20000',kind:'refund',role:'expense'},purchase('-90000'),purchase('-30000'),purchase('-999000')]);
  for(const [index,categoryId,subcategoryId] of [[0,root,childA],[1,root,childA],[3,root,null],[4,other,otherChild]] as const){
   const w=await financeView(db,user);await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id:jan.transactionIds[index]!,patch:{role:'expense',categoryId,subcategoryId}}});
  }
  await amend(db,{kind:'link',link:{sourceId:jan.transactionIds[1]!,targetId:jan.transactionIds[0]!,
   kind:'refund',amountMinor:'20000',status:'confirmed'}});
  const payout=(await financeView(db,user)).operations.find(o=>o.id===jan.transactionIds[1]);
  assert.ok(payout?.parts.some(p=>p.allocationId&&p.subcategoryId===childA&&p.amountMinor==='20000'));
  await amend(db,{kind:'components',id:jan.transactionIds[2]!,parts:[
   {type:'other',role:'expense',amountMinor:'-30000',categoryId:root,subcategoryId:childA},
   {type:'other',role:'expense',amountMinor:'-60000',categoryId:root,subcategoryId:childB}]});
  return jan;
 });
 const text='Разбей расходы по подкатегориям категории «'+label+'» за январь 2024 года';
 const pin=async(q=text)=>{
  const body=await request(off,q,cookie,actor.generation);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{expenseCategoryFixture:{ownerId:user,
   requestId:body.id,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());await server.fastify.listen({host:'127.0.0.1',port:0});
  const address=server.fastify.server.address();assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
  const requestTcp=(path:string,data:object,using=cookie)=>fetch('http://127.0.0.1:'+address.port+path,{method:'POST',redirect:'error',
   headers:{origin:realm.origin,cookie:using,'content-type':'application/json'},body:JSON.stringify(data)});
  const turn=(using=cookie)=>requestTcp('/finance/analyzer-task',body,using);
  const shown=async()=>{const r=await requestTcp('/finance/analyzer-state',{chatId:body.chatId}),state=await r.json();
   if(r.status===404){assert.equal(state.code,'NOT_FOUND');return null;}
   assert.equal(r.status,200,JSON.stringify(state));
   return state.chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);};
  return {body,turn,shown};
 };
 const before=await financeHash(user),providers=[legacyCalls,mockCalls];
 const open=await pin(),response=await open.turn(),reply=await response.json();
 assert.equal(response.status,200,JSON.stringify(reply));assert.equal(reply.result.understandingCalls,0);assert.equal(reply.result.status,'partial');
 assert.deepEqual(Object.keys(reply.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 assert.match(reply.answer.text.replace(/[  ]/gu,' '),/Маршруты: 1 300 ₽; Мастер-классы: 600 ₽; Без подкатегории: 300 ₽. Итого: 2 200 ₽. Полнота выписок не подтверждена./u);
 for(const id of [root,childA,childB,other,otherChild,...known.files,...known.transactionIds])assert.ok(!JSON.stringify(reply).includes(id));
 const stored=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,open.body.id])).rows[0].receipt;
 const fact=stored.result.staged.execution.outputs[0].outputs[0].fact;
 assert.equal(fact.quality,'partial');assert.equal(fact.referenceEligible,false);assert.equal(stored.result.ledgerWindows,undefined);
 assert.deepEqual(fact.value.groups,[{label:first,amountMinor:'130000'},{label:second,amountMinor:'60000'},{label:'Без подкатегории',amountMinor:'30000'}]);
 const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY id',[user,open.body.id])).rows.map(r=>r.id);
 assert.deepEqual(deps,known.transactionIds.slice(0,4).sort());assert.deepEqual(stored.calls,[]);
 assert.deepEqual((await (await open.turn()).json()).answer,reply.answer);
 // The test runtime pins publication and same-ID reauthorization. The
 // generic transcript is deliberately not wired to the category fixture.
 const transcript=await open.shown();
 assert.equal(transcript?.recognitionDisplay.kind,'historical_unavailable');
 assert.doesNotMatch(transcript?.answer.text??'',/Маршруты:|₽/u);
 assert.notEqual((await open.turn(foreignCookie)).status,200);
 const alias=await pin(text.replace('«'+label+'»','«'+first+'»'));
 assert.equal((await alias.turn()).status,409,'same-named children cannot be selected as the root');
 assert.equal(await financeHash(user),before);
 await within(user,db=>amend(db,{kind:'category',id:childA,patch:{name:renamed}}));
 const stale=await open.turn();assert.equal(stale.status,409);assert.equal((await stale.json()).answer,undefined);
 assert.doesNotMatch((await open.shown())?.answer.text??'',/Маршруты:|₽/u);
 const next=await pin(),latest=await (await next.turn()).json();
 assert.match(latest.answer.text,/Новые маршруты/u);
 const expenseFile=known.files.find(id=>id!==known.emptyFile);assert.ok(expenseFile);
 await within(user,db=>amend(db,{kind:'cancel_import',batchId:known.batch,fileId:expenseFile}));
 const revoked=await next.turn();assert.equal(revoked.status,409);assert.equal((await revoked.json()).answer,undefined);
 assert.equal(await next.shown(),null,'source withdrawal physically retires this derived transcript');
 assert.deepEqual([legacyCalls,mockCalls],providers);
 for(const id of [open.body.id,alias.body.id,next.body.id])assert.equal(await reservations(id),0);
});


test('protected subcategory /2 works over TCP only with exact coverage and retires on a coverage-only source withdrawal',async t=>{
 const user='d44-protected-subcategory',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/d44-protected-subcategory'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 let beforePublish:(()=>void)|undefined;
 const runtime=()=>createRecognitionHttpTestRuntime(undefined,async()=>{
  const run=beforePublish;beforePublish=undefined;run?.();
 },rememberStages,{writeProtectedLedgerViews:true});
 const serve=async(on:boolean,email=user+'@example.test')=>{
  const server=await createServer({...realm,analyzerNextEmails:[email]},on?runtime():createRecognitionHttpTestRuntime());
  t.after(()=>server.close());await server.fastify.listen({host:'127.0.0.1',port:0});
  const address=server.fastify.server.address();assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
  const tcp=(path:string,data:object,using=cookie)=>fetch('http://127.0.0.1:'+address.port+path,{method:'POST',redirect:'error',
   headers:{origin:realm.origin,cookie:using,'content-type':'application/json'},body:JSON.stringify(data)});
  return {server,tcp};
 };
 const mounted=await serve(true),off=await serve(false);
 const root=randomUUID(),childA=randomUUID(),childB=randomUUID(),other=randomUUID(),otherChild=randomUUID();
 const label='Учебные поездки',first='Маршруты',second='Мастер-классы';
 const amend=async(db:PoolClient,intent:Record<string,unknown>)=>{
  const w=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent});await commitFinance(db,user,{actionId});
 };
 const known=await within(user,async db=>{
  for(const [id,name,parent] of [[root,label,null],[childA,first,root],[childB,second,root],[other,'Другие траты',null],[otherChild,first,other]] as const)
   await db.query("INSERT INTO finance.category(user_id,id,name,role,parent_id) VALUES($1,$2,$3,'expense',$4)",[user,id,name,parent]);
  const purchase=(amountMinor:string)=>({amountMinor,kind:'purchase' as const,role:'expense' as const});
  const jan=await seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
   purchase('-120000'),{amountMinor:'20000',kind:'refund',role:'expense'},purchase('-90000'),purchase('-30000'),purchase('-999000')]);
  const mar=await seedSyntheticMetricStatementMonth(db,user,authority,'03','one',[purchase('-353535')]);
  for(const [id,categoryId,subcategoryId] of [[jan.transactionIds[0],root,childA],[jan.transactionIds[1],root,childA],
   [jan.transactionIds[3],root,null],[jan.transactionIds[4],other,otherChild],[mar.transactionIds[0],root,childA]] as const){
   const w=await financeView(db,user);await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id,patch:{role:'expense',categoryId,subcategoryId}}});
  }
  await amend(db,{kind:'link',link:{sourceId:jan.transactionIds[1]!,targetId:jan.transactionIds[0]!,
   kind:'refund',amountMinor:'20000',status:'confirmed'}});
  await amend(db,{kind:'components',id:jan.transactionIds[2]!,parts:[
   {type:'other',role:'expense',amountMinor:'-30000',categoryId:root,subcategoryId:childA},
   {type:'other',role:'expense',amountMinor:'-60000',categoryId:root,subcategoryId:childB}]});
  const view=await financeView(db,user);
  assert.ok(view.operations.find(o=>o.id===jan.transactionIds[1])?.parts.some(p=>p.allocationId&&p.subcategoryId===childA));
  assert.ok(view.operations.find(o=>o.id===mar.transactionIds[0])?.parts.some(p=>p.subcategoryId===childA));
  return jan;
 });
 const text='Разбей расходы по подкатегориям категории «'+label+'» за январь 2024 года';
 const fresh=(q=text)=>request(mounted.server,q,cookie,actor.generation);
 const run=(app:typeof mounted,body:Awaited<ReturnType<typeof fresh>>,using=cookie)=>app.tcp('/finance/analyzer-task',body,using);
 const shown=async(app:typeof mounted,body:Awaited<ReturnType<typeof fresh>>,using=cookie)=>{
  const res=await app.tcp('/finance/analyzer-state',{chatId:body.chatId},using),state=await res.json();
  if(res.status===404){assert.equal(state.code,'NOT_FOUND');return null;}
  assert.equal(res.status,200,JSON.stringify(state));
  return state.chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 };
 const before=await financeHash(user),providers=[legacyCalls,mockCalls];
 const unmounted=await fresh(),unsupported=await run(off,unmounted);
 assert.equal(unsupported.status,200);assert.doesNotMatch((await unsupported.json()).answer.text,/Маршруты:|₽/u);
 const open=await fresh(),response=await run(mounted,open),reply=await response.json();
 assert.equal(response.status,200,JSON.stringify(reply));assert.equal(reply.result.understandingCalls,0);
 assert.equal(reply.result.status,'planless');assert.equal(reply.result.planDigest,null);
 assert.deepEqual(Object.keys(reply.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
 assert.deepEqual(reply.answer.text.replace(/[  ]/gu,' '),
  ['Чистые расходы по подкатегориям категории «Учебные поездки» за 2024-01-01 – 2024-01-31.',
   'Маршруты: 1 300,00 ₽','Мастер-классы: 600,00 ₽','Без подкатегории: 300,00 ₽','Итого по сверенным выпискам: 2 200,00 ₽.'].join('\n'));
 for(const id of [root,childA,childB,other,otherChild,...known.files,...known.transactionIds])
  assert.ok(!JSON.stringify(reply).includes(id));
 const stored=(await pg.owner.query(`SELECT r.receipt,m.answer FROM finance.assistant_run r JOIN finance.analyzer_message m
  ON (r.user_id,r.request_id)=(m.user_id,m.id) WHERE r.user_id=$1 AND r.request_id=$2`,[user,open.id])).rows[0];
 assert.equal(stored.answer.text,'Сохранённый просмотр финансовых данных.');
 const stage=stored.receipt.result.staged,pin=stage.outcomes[0].output;
 assert.equal(stage.execution,null);assert.equal(stage.planDigest,null);assert.equal(pin.parent,null);
 assert.equal(pin.view,'expense_subcategory_breakdown');assert.equal(pin.version,'cashneuro-recognition-protected-ledger-view/2');
 assert.deepEqual(stored.receipt.calls,[]);
 assert.doesNotMatch(JSON.stringify(stage),/Маршруты|Учебные поездки|130000|220000/u);
 const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY id',[user,open.id])).rows.map(r=>r.id);
 assert.deepEqual(deps,known.transactionIds.slice(0,4).sort());
 assert.equal(pin.transactionsDigest,recognitionDigest(deps));
 assert.equal(pin.statementFilesDigest,recognitionDigest(known.files),'every account manifest is bound, including the empty account');
 const repeat=await (await run(mounted,open)).json();assert.equal(repeat.result.replayed,true);assert.deepEqual(repeat.answer,reply.answer);
 assert.deepEqual((await shown(mounted,open))?.answer,reply.answer);
 assert.equal((await shown(mounted,open))?.recognitionDisplay.kind,'current_verified');
 assert.equal((await run(off,open)).status,409);
 assert.equal((await shown(off,open))?.recognitionDisplay.kind,'historical_unavailable');
 const foreign=await serve(true,'second@example.test'),outsider=await run(foreign,open,foreignCookie);
 assert.notEqual(outsider.status,200);assert.equal((await outsider.json()).answer,undefined);
 assert.equal(await shown(foreign,open,foreignCookie),null);
 assert.equal((await mounted.tcp('/finance/analyzer-answer-rows',{answerId:open.id,offset:0})).status,404);
 for(const wrong of [text.replace('январь','март'),text.replace('Учебные поездки','Учебные  поездки'),text.replace(label,first),text+' и по магазинам']){
  const body=await fresh(wrong),denied=await run(mounted,body);assert.equal(denied.status,409,wrong);
  assert.equal((await denied.json()).answer,undefined);assert.equal(await messages(body.id),0);assert.equal(await reservations(body.id),0);
 }
 const rejectedChild=nextTurn(open,text);
 assert.equal((await run(mounted,rejectedChild)).status,409,'this selector does not carry a previous conversation head');
 const cold=await serve(true);
 assert.deepEqual((await shown(cold,open))?.answer,reply.answer);
 const interrupted=await fresh();beforePublish=()=>authority.forget(known.emptyFile);
 const interruptedReply=await run(cold,interrupted);assert.equal(interruptedReply.status,409);
 assert.equal((await interruptedReply.json()).answer,undefined);assert.equal(await messages(interrupted.id),0);
 const noReplay=await run(cold,open);assert.equal(noReplay.status,409);assert.equal((await noReplay.json()).answer,undefined);
 assert.equal((await shown(cold,open))?.recognitionDisplay.kind,'historical_unavailable');
 await within(user,db=>authority.record(db,user,actor.generation,known.seeds));
 assert.deepEqual((await shown(cold,open))?.answer,reply.answer);
 assert.equal(await financeHash(user),before);
 await within(user,db=>amend(db,{kind:'category',id:childA,patch:{name:'Новые маршруты'}}));
 assert.equal((await run(cold,open)).status,409);
 assert.equal((await shown(cold,open))?.recognitionDisplay.kind,'historical_unavailable');
 const next=await fresh(text.replace('Разбей расходы','Покажите траты')),newReply=await run(cold,next);assert.equal(newReply.status,200);
 assert.match((await newReply.json()).answer.text,/Новые маршруты/u);
 await within(user,db=>amend(db,{kind:'cancel_import',batchId:known.batch,fileId:known.emptyFile}));
 assert.equal((await run(cold,next)).status,409);assert.equal(await shown(cold,next),null,'even the statement with no contributing row retires the dependent chat');
 assert.deepEqual([legacyCalls,mockCalls],providers);
 for(const body of [unmounted,open,rejectedChild,interrupted,next])assert.equal(await reservations(body.id),0);
});

test('unchanged B085 category children read and replay signed owned metadata without financial access',async t=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
 const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string;checks:{op:string;value?:string}[]}[]}[])
  .filter(s=>s.id.startsWith('a03-children-'));assert.equal(cases.length,4);
 const user='a03-owned-category-children',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/a03-category-children'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const before=[legacyCalls,mockCalls],financeBefore=await financeHash(user);
 const initial=cases[0]!.turns[0]!.text;
 const plain=await request(off,initial,cookie,actor.generation),unmounted=await route(off,plain,cookie);
 assert.equal(unmounted.statusCode,200,unmounted.body);assert.equal(unmounted.json().result.planDigest,null);
 assert.doesNotMatch(unmounted.json().answer.text,/Дочерние категории|Магазины/u);
 const fixture=async(body:Awaited<ReturnType<typeof request>>,beforePublish?:()=>Promise<void>,cfg=realm)=>{
  const server=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,beforePublish,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return server;
 };
 const requestIds:string[]=[];
 const runs: {body:Awaited<ReturnType<typeof request>>;on:Awaited<ReturnType<typeof fixture>>}[]=[];
 for(const c of cases){
  const q=c.turns[0]!,body=await request(off,q.text,cookie,actor.generation),on=await fixture(body);requestIds.push(body.id);runs.push({body,on});
  const response=await route(on,body,cookie);assert.equal(response.statusCode,200,response.body);
  const r=response.json();assert.equal(r.result.status,'ok');assert.equal(r.result.understandingCalls,0);
  assert.deepEqual(Object.keys(r.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  for(const check of q.checks){
   if(check.op==='contains')assert.ok(r.answer.text.includes(check.value!),response.body);
   else if(check.op==='absent')assert.equal(r.answer.proposal,undefined);
   else assert.fail('Unexpected frozen A03 predicate');
  }
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  const stage=saved.result.staged,node=stage.outcomes[0].nodes[0],fact=stage.execution.outputs[0].outputs[0].fact;
  assert.equal(node.action,'read');assert.equal(node.operation,'category_children');assert.ok(node.parameters['analysis.source.categoryQuote']);
  assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
  assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.locator,'ledger_subject.category_children/1');
  assert.ok(fact.provenance.catalogDigest);assert.doesNotMatch(r.answer.text,/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/u);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count(`SELECT count(*) AS n FROM finance.${table} WHERE user_id=$1 AND message_id=$2`,[user,body.id]),0);
  const replay=await route(on,body,cookie);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,r.answer);
  assert.equal((await route(off,body,cookie)).statusCode,409);
 }
 assert.equal(await financeHash(user),financeBefore);
 const first=runs[0]!;
 const foreign=await fixture(first.body,undefined,{...realm,analyzerNextEmails:['second@example.test']});
 assert.equal((await route(foreign,first.body,foreignCookie)).statusCode,409);
 assert.equal((await route(first.on,{...first.body,text:cases[1]!.turns[0]!.text},cookie)).statusCode,409);
 const missing=await request(off,initial.replace('Продукты','Несуществующая категория'),cookie,actor.generation),missingOn=await fixture(missing);
 requestIds.push(missing.id);assert.equal((await route(missingOn,missing,cookie)).statusCode,409);assert.equal(await messages(missing.id),0);
 const stale=await request(off,initial,cookie,actor.generation);requestIds.push(stale.id);
 let changed=false;
 const staleOn=await fixture(stale,async()=>{
  const w=await within(user,db=>financeView(db,user)),child=w.categories.find(c=>c.name==='Магазины');assert.ok(child);
  const actionId=randomUUID(),preview=await call(off,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,
   intent:{kind:'category',id:child.id,patch:{hidden:true}}},cookie);
  assert.equal(preview.statusCode,200,preview.body);
  const committed=await call(off,'/finance/commit',{actionId},cookie);assert.equal(committed.statusCode,200,committed.body);changed=true;
 });
 const revoked=await route(staleOn,stale,cookie);assert.equal(revoked.statusCode,409,revoked.body);assert.equal(changed,true,revoked.body);
 assert.equal(await messages(stale.id),0);assert.equal((await route(first.on,first.body,cookie)).statusCode,409);
 const refreshed=await request(off,initial,cookie,actor.generation),refreshedOn=await fixture(refreshed);requestIds.push(refreshed.id);
 const now=await route(refreshedOn,refreshed,cookie);assert.equal(now.statusCode,200,now.body);
 assert.match(now.json().answer.text,/Магазины \(скрыта\)/u);
 for(const id of requestIds){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('unchanged B085 category origins need one owned operation and a current committed assignment event',async t=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
 const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string;checks:{op:string;value?:string}[]}[]}[])
  .filter(s=>s.id.startsWith('a03-category-origin-'));assert.equal(cases.length,4);
 const user='a03-owned-category-origin',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/a03-category-origin'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const before=[legacyCalls,mockCalls],financeBefore=await financeHash(user);
 const original=cases.map(c=>c.turns[0]!.text),unmounted=await request(off,original[0]!,cookie,actor.generation);
 const ordinary=await route(off,unmounted,cookie);assert.equal(ordinary.statusCode,200,ordinary.body);
 assert.equal(ordinary.json().result.planDigest,null);assert.doesNotMatch(ordinary.json().answer.text,/назначена вручную/u);
 const fixture=async(body:Awaited<ReturnType<typeof request>>,beforePublish?:()=>Promise<void>,cfg=realm)=>{
  const server=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,beforePublish,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return server;
 };
 const runs: {body:Awaited<ReturnType<typeof request>>;on:Awaited<ReturnType<typeof fixture>>}[]=[];
 const requestIds:string[]=[];
 for(const [i,c] of cases.entries()){
  const q=c.turns[0]!,body=await request(off,q.text,cookie,actor.generation),on=await fixture(body);requestIds.push(body.id);runs.push({body,on});
  const response=await route(on,body,cookie);assert.equal(response.statusCode,200,c.id+' '+response.body);
  const r=response.json();assert.equal(r.result.status,i<3?'ok':'unavailable',c.id+' '+response.body);assert.equal(r.result.understandingCalls,0);
  assert.deepEqual(Object.keys(r.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  for(const check of q.checks){
   if(check.op==='contains')assert.ok(r.answer.text.includes(check.value!),c.id+' '+response.body);
   else if(check.op==='absent')assert.equal(r.answer.proposal,undefined);
   else assert.fail('Unexpected frozen A03 predicate');
  }
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  const stage=saved.result.staged,node=stage.outcomes[0].nodes[0],fact=stage.execution.outputs[0].outputs[0].fact;
  assert.equal(node.action,'read');assert.equal(node.operation,'category_origin');assert.deepEqual(Object.keys(node.parameters).sort(),
   ['analysis.source.categoryQuote','analysis.source.merchantQuote','analysis.source.periodQuote']);
  assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
  const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows;
  const op=i<3?actor.seeded.get([1,15,2][i]!):null;
  if(op){
   assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.locator,'ledger_subject.category_origin/1');
   assert.ok(fact.provenance.assignmentDigest);assert.deepEqual(deps,[{id:op}]);assert.equal(fact.value.source,'user');assert.equal(fact.value.userVerified,true);
  }else{assert.deepEqual(deps,[]);assert.equal(fact.quality,'unavailable');}
  assert.doesNotMatch(r.answer.text,/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/u);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id]),0);
  const replay=await route(on,body,cookie);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,r.answer);assert.equal((await route(off,body,cookie)).statusCode,409);
 }
 assert.equal(await financeHash(user),financeBefore,'reading the source of a category did not edit any operation');
 const [first,phone,taxi]=runs;assert.ok(first&&phone&&taxi);
 const foreign=await fixture(first.body,undefined,{...realm,analyzerNextEmails:['second@example.test']});
 assert.equal((await route(foreign,first.body,foreignCookie)).statusCode,409);
 assert.equal((await route(first.on,{...first.body,text:original[1]!},cookie)).statusCode,409);
 // A journal can be purged while the operation's category facet remains.
 // Remove only this disposable fixture's assignment and do not bump revision.
 const sourceOp=actor.seeded.get(1)!;
 const removed=await pg.owner.query("DELETE FROM finance.action WHERE user_id=$1 AND intent #>> '{canonical,id}'=$2 AND intent #>> '{canonical,kind}'='operation'",[user,sourceOp]);
 assert.equal(removed.rowCount,1);
 assert.equal(await financeHash(user),financeBefore,'journal pruning did not remove the standing category or change the financial ledger');
 const staleReplay=await route(first.on,first.body,cookie);assert.equal(staleReplay.statusCode,409,staleReplay.body);
 const noEvent=await request(off,original[0]!,cookie,actor.generation),noEventOn=await fixture(noEvent);requestIds.push(noEvent.id);
 const unknown=await route(noEventOn,noEvent,cookie);assert.equal(unknown.statusCode,200,unknown.body);
 assert.equal(unknown.json().result.status,'unavailable');assert.doesNotMatch(unknown.json().answer.text,/назначена вручную/u);
 // An equal booked amount, day and merchant cannot be resolved by silently
 // discarding a candidate just because its present category differs.
 await within(user,async db=>{
  const w=await financeView(db,user),a=w.accounts.find(x=>x.bankId==='tbank'),food=w.categories.find(x=>x.name==='Продукты'&&x.parentId===null);
  assert.ok(a&&food);const date={precision:'day' as const,date:'2026-10-05'};
  const duplicate=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{
   accountId:a.id,operationDate:date,postedDate:date,amountMinor:'-60000',currency:'RUB',merchantText:'Такси C',description:'Другая синтетическая операция',
   bankCategory:'Учебные расходы',bankRefHmac:null,versions:{parser:'synthetic-category-origin',normalizer:'1',sanitizer:'1'},
  },'purchase');assert.notEqual(duplicate.transactionId,actor.seeded.get(2));
  const current=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
   intent:{kind:'operation',id:duplicate.transactionId,patch:{role:'expense',categoryId:food.id,subcategoryId:null}}});
 });
 const two=await request(off,original[2]!,cookie,actor.generation),twoOn=await fixture(two);requestIds.push(two.id);
 const ambiguous=await route(twoOn,two,cookie);assert.equal(ambiguous.statusCode,200,ambiguous.body);
 assert.equal(ambiguous.json().result.status,'unavailable');assert.doesNotMatch(ambiguous.json().answer.text,/назначена вручную/u);
 const staged=await request(off,original[1]!,cookie,actor.generation);requestIds.push(staged.id);let changed=false;
 const stagedOn=await fixture(staged,async()=>within(user,async db=>{
  const w=await financeView(db,user),food=w.categories.find(x=>x.name==='Продукты'&&x.parentId===null);assert.ok(food);
  await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
   intent:{kind:'operation',id:actor.seeded.get(15),patch:{role:'expense',categoryId:food.id,subcategoryId:null}}});
  changed=true;
 }));
 const revoked=await route(stagedOn,staged,cookie);assert.equal(revoked.statusCode,409,revoked.body);assert.equal(changed,true,revoked.body);
 assert.equal(await messages(staged.id),0);assert.equal((await route(phone.on,phone.body,cookie)).statusCode,409);
 for(const id of requestIds){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('unchanged A02 dates use one owned immutable source and never expose authority beyond the signed read',async t=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
 const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string;checks:{op:string;value?:string}[]}[]}[])
  .filter(s=>s.id.startsWith('a02-dates-'));assert.equal(cases.length,4);
 const user='a02-current-dates',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/a02-current-dates'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const before=[legacyCalls,mockCalls],financeBefore=await financeHash(user);
 const unmounted=await request(off,cases[0]!.turns[0]!.text,cookie,actor.generation);
 const ordinary=await route(off,unmounted,cookie);assert.equal(ordinary.statusCode,200,ordinary.body);
 assert.equal(ordinary.json().result.planDigest,null);assert.doesNotMatch(ordinary.json().answer.text,/Дата проводки —/u);
 for(const [i,c] of cases.entries()){
  const question=c.turns[0]!,body=await request(off,question.text,cookie,actor.generation);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,c.id+' '+response.body);
  const r=response.json();assert.equal(r.result.status,i<3?'ok':'unavailable',c.id+' '+response.body);assert.equal(r.result.understandingCalls,0);
  assert.deepEqual(Object.keys(r.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  for(const check of question.checks){
   if(check.op==='contains')assert.ok(r.answer.text.includes(check.value!),c.id+' '+response.body);
   else if(check.op==='absent')assert.equal(r.answer.proposal,undefined);
   else assert.fail('Unexpected frozen A02 predicate');
  }
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  const stage=saved.result.staged,node=stage.outcomes[0].nodes[0],fact=stage.execution.outputs[0].outputs[0].fact;
  assert.equal(node.action,'read');assert.equal(node.operation,'operation_dates');assert.deepEqual(Object.keys(node.parameters).sort(),
   ['analysis.source.amountQuote','analysis.source.dateQuote']);
  assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
  const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows;
  const op=i<3?actor.seeded.get([1,12,18][i]!):null;
  if(op){
   assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.locator,'ledger_subject.operation_dates/1');
   assert.ok(fact.provenance.sourceFactDigest);assert.deepEqual(deps,[{id:op}]);assert.equal(fact.value.operationDay,fact.value.postedDay);
  }else{assert.deepEqual(deps,[]);assert.equal(fact.quality,'unavailable');}
  assert.doesNotMatch(r.answer.text,/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/u);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id]),0);
  const replay=await route(server,body,cookie);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,r.answer);assert.equal((await route(off,body,cookie)).statusCode,409);
  assert.equal(await reservations(body.id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
 }
 assert.equal(await financeHash(user),financeBefore);assert.deepEqual([legacyCalls,mockCalls],before);
});

test('A02 operation and bank posting dates remain distinct, tie closed, and revoked source cannot publish or replay',async t=>{
 const user='a02-posting-source-boundary',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/a02-posting-boundary'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const before=[legacyCalls,mockCalls],ids:string[]=[];
 const day=(date:string)=>({precision:'day' as const,date});
 const seed=async(operationDate:Parameters<typeof day>[0]|{precision:'instant';instant:string;sourceOffsetMinutes:number|null},
  postedDate:ReturnType<typeof day>|{precision:'instant';instant:string;sourceOffsetMinutes:number|null}|null,amountMinor:string,
  bank='tbank',imported=false,replace:string|null=null)=>{
  const fileId=imported?randomUUID():null,batchId=randomUUID(),rowId=randomUUID();
  const observed=await within(user,async db=>{
   const w=await financeView(db,user),a=w.accounts.find(x=>x.bankId===bank);assert.ok(a);
   const observed=await acceptObservation(db,user,importEpoch(w),randomUUID(),replace,{
    accountId:a.id,operationDate:typeof operationDate==='string'?day(operationDate):operationDate,postedDate,amountMinor,currency:'RUB',
    merchantText:'Учебный продавец',description:'Синтетическая проводка',bankCategory:'Учебный импорт',bankRefHmac:null,
    versions:{parser:'synthetic-operation-dates',normalizer:'1',sanitizer:'1'},
   },'purchase');
   if(fileId){
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
     [user,batchId,w.generation,randomUUID()]);
    await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked)
     VALUES($1,$2,$3,1,$4,$5,1,false)`,[user,fileId,batchId,bank,fileId.replace(/-/gu,'').repeat(2)]);
    await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
     VALUES($1,$2,$3,1,'imported','existing',$4,'bank_account',repeat('c',64),'debit')`,[user,rowId,fileId,observed.observationId]);
   }
   return observed;
  });
  if(fileId)assert.equal((await pg.owner.query('UPDATE finance.source_observation SET import_row_id=$3 WHERE user_id=$1 AND id=$2',
   [user,observed.observationId,rowId])).rowCount,1);
  return {...observed,fileId};
 };
 const pin=async(when:string,amount:string,beforePublication?:()=>Promise<void>)=>{
  const body=await request(off,`Покажи даты операции и проводки по покупке от ${when} на сумму ${amount} рублей`,cookie,actor.generation);ids.push(body.id);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,beforePublication,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return {server,body};
 };
 const observe=async(p:Awaited<ReturnType<typeof pin>>,status:'ok'|'unavailable')=>{
  const response=await route(p.server,p.body,cookie);
  assert.equal(response.statusCode,200,response.body);const r=response.json();assert.equal(r.result.status,status,response.body);
  assert.equal(r.result.understandingCalls,0);assert.equal(r.answer.proposal,undefined);return r.answer.text as string;
 };
 const exact=await seed('2026-10-31',day('2026-11-02'),'-71101','tbank',true);
 const missing=await seed('2026-11-30',null,'-71202','sber');
 await seed({precision:'instant',instant:'2026-10-31T22:30:00.000Z',sourceOffsetMinutes:0},day('2026-11-02'),'-71303');
 await seed('2026-10-31',{precision:'instant',instant:'2026-11-02T00:00:00.000Z',sourceOffsetMinutes:null},'-71404');
 const financeBefore=await financeHash(user);
 const present=await pin('2026-10-31','711,01');const confirmed=await observe(present,'ok');
 assert.match(confirmed,/Дата операции — 2026-10-31\. Дата проводки — 2026-11-02\./u);
 assert.doesNotMatch(confirmed,/711|учебн/iu);
 assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,present.body.id])).rows,[{file_id:exact.fileId}]);
 const foreignServer=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
  chatId:present.body.chatId,chatEpoch:present.body.chatEpoch,generation:present.body.generation,requestId:present.body.id,sourceDigest:recognitionDigest(present.body.text)}}));
 t.after(()=>foreignServer.close());assert.equal((await route(foreignServer,present.body,foreignCookie)).statusCode,409);
 assert.equal((await route(present.server,{...present.body,text:present.body.text.replace('711,01','711,02')},cookie)).statusCode,409);
 const postedSearch=await pin('2026-11-02','711,01');assert.match(await observe(postedSearch,'unavailable'),/не удалось однозначно найти/u);
 const absent=await pin('2026-11-30','712,02');const absentText=await observe(absent,'ok');
 assert.match(absentText,/Дата операции — 2026-11-30\. Дата проводки не сохранена\./u);assert.doesNotMatch(absentText,/Дата проводки —/u);
 for(const [d,a] of [['2026-10-31','713,03'],['2026-11-01','713,03'],['2026-10-31','714,04']] as const)
  assert.doesNotMatch(await observe(await pin(d,a),'unavailable'),/Дата проводки —/u);
 const sameId=await route(present.server,present.body,cookie);
 assert.equal(sameId.statusCode,200,sameId.body);assert.equal(sameId.json().result.replayed,true);assert.equal(sameId.json().answer.text,confirmed);
 // The general transcript intentionally has no pinned ledger-subject grant.
 const currentTranscript=await call(present.server,'/finance/analyzer-state',{chatId:present.body.chatId},cookie);
 assert.equal(currentTranscript.statusCode,200,currentTranscript.body);
 const currentMessage=currentTranscript.json().chats.find((c:{id:string})=>c.id===present.body.chatId)?.messages[0];
 assert.equal(currentMessage?.recognitionDisplay.kind,'historical_unavailable');assert.doesNotMatch(currentTranscript.body,/Дата проводки — 2026-11-02/u);
 const beforeRevision=(await within(user,db=>financeView(db,user))).revision;
 assert.equal((await pg.owner.query('UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp() WHERE user_id=$1 AND id=$2',[user,exact.fileId])).rowCount,1);
 assert.equal((await within(user,db=>financeView(db,user))).revision,beforeRevision);
 assert.equal(await financeHash(user),financeBefore);assert.equal((await route(present.server,present.body,cookie)).statusCode,409);
 const transcript=await call(present.server,'/finance/analyzer-state',{chatId:present.body.chatId},cookie);
 assert.equal(transcript.statusCode,404,transcript.body);assert.deepEqual(transcript.json(),{code:'NOT_FOUND'});
 assert.doesNotMatch(transcript.body,/Дата проводки — 2026-11-02/u);
 assert.match(await observe(await pin('2026-10-31','711,01'),'unavailable'),/не удалось однозначно найти/u);
 // No account or statement-period is eligible to break a tie. Introduce a
 // genuine second operation with the same day and amount on another bank.
 await seed('2026-11-30',day('2026-12-01'),'-71202','tbank');
 assert.match(await observe(await pin('2026-11-30','712,02'),'unavailable'),/не удалось однозначно найти/u);
 assert.equal((await route(absent.server,absent.body,cookie)).statusCode,409);
 const editable=await seed('2026-11-30',day('2026-12-01'),'-71505','sber');let changed=false;
 const staged=await pin('2026-11-30','715,05',async()=>{
  await seed('2026-11-30',day('2026-12-02'),'-71505','sber',false,editable.transactionId);changed=true;
 });
 const refused=await route(staged.server,staged.body,cookie);assert.equal(refused.statusCode,409,refused.body);assert.equal(changed,true,refused.body);
 assert.equal(await messages(staged.body.id),0);assert.ok(missing.transactionId);
 for(const id of ids){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('A02 canonical clocks reconcile same-operation observations and revoke conflicting operation or posting evidence',async t=>{
 const user='a02-canonical-clocks',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/a02-canonical-clocks'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const sends=[legacyCalls,mockCalls],ids:string[]=[];
 const clock=(day:string,sourceOffsetMinutes:number|null)=>({precision:'instant' as const,instant:`${day}T12:30:00.000Z`,sourceOffsetMinutes});
 const add=async(operationDate:ReturnType<typeof clock>,postedDate:ReturnType<typeof clock>,minor:string,operationId:string|null=null)=>
  within(user,async db=>{
   const w=await financeView(db,user),a=w.accounts.find(x=>x.bankId==='tbank');assert.ok(a);
   return acceptObservation(db,user,importEpoch(w),randomUUID(),operationId,{accountId:a.id,operationDate,postedDate,amountMinor:minor,currency:'RUB',
    merchantText:'Учебный продавец',description:'Синтетическое время',bankCategory:'Учебный импорт',bankRefHmac:null,
    versions:{parser:'synthetic-canonical-clocks',normalizer:'1',sanitizer:'1'}},'purchase');
  });
 const pin=async(when:string,amount:string,beforePublication?:()=>Promise<void>)=>{
  const body=await request(off,`Покажи даты операции и проводки по покупке от ${when} на сумму ${amount} рублей`,cookie,actor.generation);ids.push(body.id);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,beforePublication,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return {server,body};
 };
 // A legitimate second observation whose bank reports the same instant but
 // lacks an offset is the current primary. Older proved 0 can supply both
 // clocks: two observations are not two purchases, nor two dependencies.
 const original=await add(clock('2026-10-31',0),clock('2026-11-02',0),'-19702');
 const primary=await add(clock('2026-10-31',null),clock('2026-11-02',null),'-19702',original.transactionId);
 assert.equal(primary.transactionId,original.transactionId);assert.notEqual(primary.observationId,original.observationId);
 const normal=await pin('2026-10-31','197,02');
 const first=await route(normal.server,normal.body,cookie);assert.equal(first.statusCode,200,first.body);
 assert.equal(first.json().result.status,'ok');assert.equal(first.json().result.understandingCalls,0);
 assert.match(first.json().answer.text,/Дата операции — 2026-10-31\. Дата проводки — 2026-11-02/u);
 assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,normal.body.id])).rows,[{id:original.transactionId}]);
 assert.equal((await route(normal.server,normal.body,cookie)).json().result.replayed,true);
 // The normal importer leaves the latest primary individually compatible
 // with the profile while retaining a conflicting older bank observation.
 await add(clock('2026-10-31',840),clock('2026-11-02',0),'-19702',original.transactionId);
 const latest=await add(clock('2026-10-31',0),clock('2026-11-02',0),'-19702',original.transactionId);
 const canonical=await within(user,db=>financeView(db,user));
 assert.equal(canonical.operations.find(o=>o.id===original.transactionId)?.date.precision,'instant');
 assert.ok(canonical.operations.find(o=>o.id===original.transactionId)?.reviewReasons.includes('source_timezone_conflict'));
 assert.equal((await pg.owner.query('SELECT source_observation_id AS id FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,original.transactionId])).rows[0].id,latest.observationId);
 assert.equal((await route(normal.server,normal.body,cookie)).statusCode,409);
 const rejected=await pin('2026-10-31','197,02'),reject=await route(rejected.server,rejected.body,cookie);
 assert.equal(reject.statusCode,200,reject.body);assert.equal(reject.json().result.status,'unavailable');
 assert.doesNotMatch(reject.json().answer.text,/Дата проводки —/u);
 // Put a conflicting second *posting* offset into the same valid owned
 // observation group after staging but without touching any revision or the
 // primary pointer. An actual source witness, not revision equality, must
 // defeat publication in this deliberately torn synthetic restore.
 const beforePost=await add(clock('2026-11-30',0),clock('2026-12-01',0),'-19802');
 const verify=await pin('2026-11-30','198,02'),verified=await route(verify.server,verify.body,cookie);
 assert.equal(verified.statusCode,200,verified.body);assert.equal(verified.json().result.status,'ok');
 const sameRevision=(await within(user,db=>financeView(db,user))).revision,hash=await financeHash(user);
 let inserted=false;
 const staged=await pin('2026-11-30','198,02',async()=>{
  const alt=randomUUID();
  const rows=await pg.owner.query(`WITH e AS (
    INSERT INTO finance.source_observation(user_id,id,transaction_id,account_id,operation_date,posted_date,amount_minor,currency,source_kind,
     merchant_text,description,bank_category,versions)
    SELECT user_id,$3,transaction_id,account_id,operation_date,jsonb_set(posted_date,'{sourceOffsetMinutes}','840'),amount_minor,currency,source_kind,
     merchant_text,description,bank_category,versions FROM finance.source_observation WHERE user_id=$1 AND id=$2
    RETURNING user_id,id,account_id)
   INSERT INTO finance.observation_account(user_id,observation_id,account_id) SELECT user_id,id,account_id FROM e RETURNING observation_id`,[user,beforePost.observationId,alt]);
  assert.deepEqual(rows.rows,[{observation_id:alt}]);inserted=true;
 });
 const refused=await route(staged.server,staged.body,cookie);assert.equal(refused.statusCode,409,refused.body);assert.equal(inserted,true);
 const after=await within(user,db=>financeView(db,user));assert.equal(after.revision,sameRevision);assert.equal(await financeHash(user),hash);
 assert.ok(after.operations.find(o=>o.id===beforePost.transactionId)?.reviewReasons.includes('posted_timezone_conflict'));
 assert.equal(await messages(staged.body.id),0);assert.equal((await route(verify.server,verify.body,cookie)).statusCode,409);
 const postConflict=await pin('2026-11-30','198,02'),held=await route(postConflict.server,postConflict.body,cookie);
 assert.equal(held.statusCode,200,held.body);assert.equal(held.json().result.status,'unavailable');assert.doesNotMatch(held.json().answer.text,/Дата проводки —/u);
 for(const id of ids){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],sends);
});

test('unchanged refund-origin questions read one authenticated confirmed allocation and replay without an ordinary mount',async t=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-followups.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'ea105868678adaa2baeb55d226a90ec4459851810407096fa2efa155979b46aa');
 const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string;checks:{op:string;value?:string;path:string}[]}[]}[])
  .filter(s=>/^refund.*origin/u.test(s.id));assert.equal(cases.length,3);
 const user='refund-origin-frozen',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/refund-origin-frozen'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const sends=[legacyCalls,mockCalls],financeBefore=await financeHash(user);
 const ordinary=await route(off,await request(off,cases[0]!.turns[0]!.text,cookie,actor.generation),cookie);
 assert.equal(ordinary.statusCode,200,ordinary.body);assert.equal(ordinary.json().result.planDigest,null);assert.doesNotMatch(ordinary.json().answer.text,/Подтверждена связь/u);
 for(const [i,c] of cases.entries()){
  const q=c.turns[0]!,body=await request(off,q.text,cookie,actor.generation);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,c.id+' '+response.body);
  const r=response.json();assert.equal(r.result.status,i===0?'ok':'unavailable',c.id+' '+response.body);assert.equal(r.result.understandingCalls,0);
  assert.deepEqual(Object.keys(r.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  for(const check of q.checks){
   if(check.op==='contains')assert.ok(r.answer.text.includes(check.value!),c.id+' '+response.body);
   else if(check.op==='absent')assert.equal(r.answer[check.path.split('.').at(-1)!],undefined);
   else assert.fail('Unexpected frozen refund-origin predicate');
  }
  const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
  const stage=saved.result.staged,node=stage.outcomes[0].nodes[0],fact=stage.execution.outputs[0].outputs[0].fact;
  assert.equal(node.action,'read');assert.equal(node.operation,'refund_origin');assert.deepEqual(Object.keys(node.parameters).sort(),
   ['analysis.source.purchaseQuote','analysis.source.refundQuote']);
  assert.deepEqual(saved.calls,[]);assert.ok(saved.conversation.publication.mac);assert.equal(saved.result.ledgerWindows,undefined);
  const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[user,body.id])).rows;
  if(i===0){
   assert.equal(fact.quality,'exact');assert.equal(fact.referenceEligible,false);assert.equal(fact.provenance.locator,'ledger_subject.refund_origin/1');
   assert.ok(fact.provenance.sourceFactDigest);assert.deepEqual(fact.value,{purchaseDay:'2026-10-02',refundDay:'2026-11-10',reductionMinor:'40000'});
   assert.deepEqual(deps,[actor.seeded.get(1)!,actor.seeded.get(13)!].sort().map(id=>({id})));
  }else{assert.deepEqual(deps,[]);assert.equal(fact.quality,'unavailable');}
  assert.doesNotMatch(r.answer.text,/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/u);
  const replay=await route(server,body,cookie);assert.equal(replay.statusCode,200,replay.body);assert.equal(replay.json().result.replayed,true);
  assert.deepEqual(replay.json().answer,r.answer);assert.equal((await route(off,body,cookie)).statusCode,409);
  assert.equal(await reservations(body.id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[body.id]),0);
 }
 assert.equal(await financeHash(user),financeBefore);assert.deepEqual([legacyCalls,mockCalls],sends);
});

test('refund origin charges only linked terminal effect and revokes source or edge without guessing or widening',async t=>{
 const user='refund-origin-authority',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/refund-origin-authority'),analyzerNextEmails:[user+'@example.test']};
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const sends=[legacyCalls,mockCalls],ids:string[]=[];
 const seed=async(date:string|{precision:'instant';instant:string;sourceOffsetMinutes:number|null},amountMinor:string,kind:'purchase'|'refund',source=false)=>{
  const f=source?randomUUID():null,b=randomUUID(),r=randomUUID();
  const row=await within(user,async db=>{
   const w=await financeView(db,user),a=w.accounts.find(x=>x.bankId==='tbank');assert.ok(a);
   const day=typeof date==='string'?{precision:'day' as const,date}:date;
   const row=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{
    accountId:a.id,operationDate:day,postedDate:day,amountMinor,currency:'RUB',merchantText:'Учебный продавец',description:'Синтетический возврат',
    bankCategory:'Учебный импорт',bankRefHmac:null,versions:{parser:'synthetic-refund-origin',normalizer:'1',sanitizer:'1'},
   },kind);
   if(f){
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
     [user,b,w.generation,randomUUID()]);
    await db.query("INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked) VALUES($1,$2,$3,1,'tbank',$4,1,false)",
     [user,f,b,f.replace(/-/gu,'').repeat(2)]);
    await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
     VALUES($1,$2,$3,1,'imported','existing',$4,'bank_account',repeat('c',64),'debit')`,[user,r,f,row.observationId]);
   }
   return row;
  });
  if(f)assert.equal((await pg.owner.query('UPDATE finance.source_observation SET import_row_id=$3 WHERE user_id=$1 AND id=$2',[user,row.observationId,r])).rowCount,1);
  return {...row,fileId:f};
 };
 const connect=async(sourceId:string,targetId:string,kind:'refund'|'expense_reimbursement',amountMinor:string)=>within(user,async db=>{
  const w=await financeView(db,user),actionId=randomUUID();
  await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'link',link:{sourceId,targetId,kind,amountMinor,status:'confirmed'}}});
  await commitFinance(db,user,{actionId});
  const {rows:[row]}=await db.query('SELECT id FROM finance.link WHERE user_id=$1 AND source_id=$2 AND target_id=$3 AND kind=$4',[user,sourceId,targetId,kind]);
  assert.ok(row);return row.id as string;
 });
 const q='Почему возврат за покупку в январе 2024 уменьшил расходы в феврале 2024?';
 const pin=async(text=q,beforePublication?:()=>Promise<void>,cfg=realm)=>{
  const body=await request(off,text,cookie,actor.generation);ids.push(body.id);
  const server=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,beforePublication,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return {server,body};
 };
 const check=async(p:Awaited<ReturnType<typeof pin>>,status:'ok'|'unavailable')=>{
  const response=await route(p.server,p.body,cookie);
  assert.equal(response.statusCode,200,response.body);assert.equal(response.json().result.status,status,response.body);
  assert.equal(response.json().result.understandingCalls,0);assert.equal(response.json().answer.proposal,undefined);return response.json().answer.text as string;
 };
 const target=await seed('2024-01-29','-100000','purchase',true),refund=await seed('2024-02-02','70000','refund');
 const other=await seed('2024-01-27','-90000','purchase'),reimbursement=await seed('2024-02-04','43000','refund');
 await connect(reimbursement.transactionId,other.transactionId,'expense_reimbursement','43000');
 assert.match(await check(await pin(),'unavailable'),/без подтверждённой связи/u);
 const confirmed=await connect(refund.transactionId,target.transactionId,'refund','50000');
 const initial=await pin(),positive=await check(initial,'ok');
 assert.match(positive,/покупка от 2024-01-29, возврат от 2024-02-02.*на 500 ₽/u);assert.doesNotMatch(positive,/700 ₽|430 ₽/u);
 assert.deepEqual((await pg.owner.query('SELECT file_id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,initial.body.id])).rows,[{file_id:target.fileId}]);
 const otherConfig=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
  chatId:initial.body.chatId,chatEpoch:initial.body.chatEpoch,generation:initial.body.generation,requestId:initial.body.id,sourceDigest:recognitionDigest(initial.body.text)}}));
 t.after(()=>otherConfig.close());assert.equal((await route(otherConfig,initial.body,foreignCookie)).statusCode,409);
 assert.equal((await route(initial.server,{...initial.body,text:q.replace('январе','марте')},cookie)).statusCode,409);
 assert.equal((await route(initial.server,initial.body,cookie)).json().result.replayed,true);
 const revision=(await within(user,db=>financeView(db,user))).revision;
 assert.equal((await pg.owner.query("UPDATE finance.link SET status='rejected' WHERE user_id=$1 AND id=$2",[user,confirmed])).rowCount,1);
 assert.equal((await within(user,db=>financeView(db,user))).revision,revision);
 assert.equal((await route(initial.server,initial.body,cookie)).statusCode,409);assert.match(await check(await pin(),'unavailable'),/без подтверждённой связи/u);
 // New confirmed link plus a second genuine pair is ambiguous, not a
 // decision by amount, date, label or account order.
 await pg.owner.query("UPDATE finance.link SET status='confirmed' WHERE user_id=$1 AND id=$2",[user,confirmed]);
 const target2=await seed('2024-01-15','-60000','purchase'),refund2=await seed('2024-02-17','17000','refund');
 const second=await connect(refund2.transactionId,target2.transactionId,'refund','17000');
 assert.match(await check(await pin(),'unavailable'),/Не удалось однозначно подтвердить/u);
 await pg.owner.query("UPDATE finance.link SET status='rejected' WHERE user_id=$1 AND id=$2",[user,second]);
 let cancelled=false;
 const staged=await pin(q,async()=>{
  assert.equal((await pg.owner.query('UPDATE finance.ingestion_file SET file_hmac=NULL,cancelled_at=clock_timestamp() WHERE user_id=$1 AND id=$2',[user,target.fileId])).rowCount,1);
  cancelled=true;
 });
 const absent=await route(staged.server,staged.body,cookie);assert.equal(absent.statusCode,409,absent.body);assert.equal(cancelled,true);
 assert.equal(await messages(staged.body.id),0);assert.match(await check(await pin(),'unavailable'),/без подтверждённой связи/u);
 // Each role needs its own known canonical civil day even if a real
 // financial link exists and its terminal amount is otherwise eligible.
 const unknown=(day:string)=>({precision:'instant' as const,instant:`${day}T22:30:00.000Z`,sourceOffsetMinutes:null});
 const jul=await seed('2024-07-14','-82000','purchase'),aug=await seed(unknown('2024-08-03'),'20100','refund');
 await connect(aug.transactionId,jul.transactionId,'refund','20100');
 assert.match(await check(await pin('Почему возврат за покупку в июле 2024 уменьшил расходы в августе 2024?'),'unavailable'),/без подтверждённой связи/u);
 const sep=await seed(unknown('2024-09-10'),'-83000','purchase'),oct=await seed('2024-10-04','20200','refund');
 await connect(oct.transactionId,sep.transactionId,'refund','20200');
 assert.match(await check(await pin('Почему возврат за покупку в сентябре 2024 уменьшил расходы в октябре 2024?'),'unavailable'),/без подтверждённой связи/u);
 for(const id of ids){assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);}
 assert.deepEqual([legacyCalls,mockCalls],sends);
});

test('category observation tracks only metric contributors: erasing an excluded imported row preserves the chat',async t=>{
 const user='expense-category-minimal-erasure',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/expense-category-erasure'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const a=await seedSinglePurchaseMonth(user,authority,'01','all');
 const cat=randomUUID(),label='Гончарные материалы',batchB=randomUUID(),fileB=randomUUID();
 const b=await within(user,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[user,cat,label]);
  let w=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
   intent:{kind:'operation',id:a.transactionId,patch:{role:'expense',categoryId:cat,subcategoryId:null}}});
  w=await financeView(db,user);
  const operationDate={precision:'day' as const,date:'2024-01-21'};
  const {transactionId}=await acceptObservation(db,user,importEpoch(w),randomUUID(),null,{
   accountId:w.accounts[0]!.id,operationDate,postedDate:operationDate,amountMinor:'-9901',currency:'RUB',
   merchantText:'Учебный исключённый импорт',description:'Синтетический',bankCategory:'Материалы',bankRefHmac:null,
   versions:{parser:'synthetic-expense-category-lineage',normalizer:'1',sanitizer:'1'},
  },'purchase');
  w=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
   intent:{kind:'operation',id:transactionId,patch:{role:'expense',categoryId:cat,subcategoryId:null,analyticsOverride:'exclude'}}});
  const observation=(await db.query('SELECT source_observation_id AS id FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,transactionId])).rows[0];
  await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('b',64),'{}','completed')",
   [user,batchB,w.generation,randomUUID()]);
  await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked)
   VALUES($1,$2,$3,1,'tbank',$4,1,false)`,[user,fileB,batchB,fileB.replace(/-/gu,'').repeat(2)]);
  await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
   VALUES($1,$2,$3,1,'imported','existing',$4,'bank_account',repeat('c',64),'debit')`,[user,randomUUID(),fileB,observation.id]);
  // Rejected relation is real stored graph history. It cannot attach B even
  // if a caller began from the right contributing operation IDs.
  const linkId=randomUUID();
  await db.query(`INSERT INTO finance.link(user_id,id,source_id,target_id,kind,amount_minor,status,confidence,created_by)
   VALUES($1,$2,$3,$4,'reversal',1,'rejected',100,'user')`,[user,linkId,transactionId,a.transactionId]);
  const current=await financeView(db,user);
  assert.equal(current.links.find(l=>l.id===linkId)?.active,false);
  const excluded=current.operations.find(o=>o.id===transactionId);
  assert.equal(excluded?.parts[0]?.categoryId,cat);assert.equal(excluded?.parts[0]?.included,false);
  return transactionId;
 });
 // The lightweight synthetic seed creates the row → observation edge;
 // materialize its reciprocal import-origin edge as fixture owner, exactly
 // as the normal importer records immutable provenance at insertion.
 const bound=await pg.owner.query(`UPDATE finance.source_observation o SET import_row_id=r.id FROM finance.ingestion_row r
  WHERE o.user_id=$1 AND r.user_id=o.user_id AND r.observation_id=o.id AND o.transaction_id=ANY($2::uuid[]) AND o.import_row_id IS NULL`,
  [user,[a.transactionId,b]]);
 assert.equal(bound.rowCount,2);
 const question=`Расходы за январь 2024 в категории «${label}»?`;
 const fixture=async(generation:string)=>{
  const body=await request(off,question,cookie,generation);
  const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseCategoryFixture:{ownerId:user,
   chatId:body.chatId,chatEpoch:body.chatEpoch,generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)}}));
  t.after(()=>server.close());return {server,body};
 };
 const aFile=a.files.find(id=>id!==a.emptyFile)!;
 const check=async (g:string)=>{
  const {server,body}=await fixture(g),r=await route(server,body,cookie);
  assert.equal(r.statusCode,200,r.body);assert.equal(r.json().result.status,'partial');assert.match(r.json().answer.text,/1\s?200,01 ₽/u);
  assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,[{id:a.transactionId}]);
  assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows,[{id:aFile}]);
  return {server,body,response:r.json()};
 };
 const cancel=async(batchId:string,fileId:string,chatCount:number)=>{
  const w=await within(user,db=>financeView(db,user)),actionId=randomUUID();
  const p=await call(off,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,intent:{kind:'cancel_import',batchId,fileId}},cookie);
  assert.equal(p.statusCode,200,p.body);assert.equal(p.json().impact.details.counts.operations,1);
  assert.equal(p.json().impact.details.counts.analyzerChats,chatCount);
  const r=await call(off,'/finance/commit',{actionId},cookie);assert.equal(r.statusCode,200,r.body);
  const next=await within(user,db=>financeView(db,user));assert.notEqual(next.generation,w.generation);return next.generation;
 };
 const first=await check(actor.generation);
 const g=await cancel(batchB,fileB,0);
 assert.equal((await pg.owner.query('SELECT cancelled_at IS NOT NULL AS gone FROM finance.ingestion_file WHERE user_id=$1 AND id=$2',[user,fileB])).rows[0].gone,true);
 assert.equal(await count('SELECT count(*) AS n FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,b]),0);
 assert.equal(await messages(first.body.id),1,'exclusion and an inactive relation are not an erasure dependency');
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[user,first.body.chatId]),1);
 assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,first.body.id])).rows,[{id:a.transactionId}]);
 assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[user,first.body.id])).rows,[{id:aFile}]);
 // The old request and its runtime journal are routinely removed by the
 // workspace generation trigger. This is not deletion of its result/chat.
 assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,first.body.id]),0);
 const available=await call(off,'/finance/analyzer-state',{chatId:first.body.chatId},cookie);
 assert.equal(available.statusCode,200,available.body);
 const old=available.json().chats.find((c:{id:string})=>c.id===first.body.chatId)?.messages.find((m:{id:string})=>m.id===first.body.id);
 assert.equal(old?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await route(first.server,first.body,cookie)).statusCode,409,'ordinary generation fencing still denies obsolete current replay');
 const current=await check(g);
 assert.equal(current.response.answer.text,first.response.answer.text,'unchanged metric on a fresh current request');
 await cancel(a.batch,aFile,2);
 assert.equal(await count('SELECT count(*) AS n FROM finance.transaction WHERE user_id=$1 AND id=$2',[user,a.transactionId]),0);
 for(const row of [first,current]){
  assert.equal(await messages(row.body.id),0);assert.equal(await reservations(row.body.id),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.assistant_run WHERE request_id=$1',[row.body.id]),0);
 }
});

test('one scoped purchase amount aggregate filters a whole RUB purchase, signs the window and refuses stale, foreign or unproved reads',async t=>{
 const user='purchase-amount-aggregate',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/purchase-amount-http'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const exact=await seedSinglePurchaseMonth(user,authority,'01','all');
 await seedSinglePurchaseMonth(user,authority,'03','one');
 const edge=await seedSinglePurchaseMonth(user,authority,'05','all');
 const text=(month:string,op:string)=>'Посчитай сумму покупок '+op+' за '+month+' 2024.';
 const make=async(body:Awaited<ReturnType<typeof request>>,before?:()=>Promise<void>,cfg=realm)=>{
  const fixture={ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text)};
  const server=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,before,undefined,{purchaseAmountFixture:fixture}));
  t.after(()=>server.close());return server;
 };
 const get=async(server:Awaited<ReturnType<typeof createServer>>,chatId:string)=>{
  const state=await call(server,'/finance/analyzer-state',{chatId},cookie);
  assert.equal(state.statusCode,200,state.body);
  return state.json().chats.find((c:{id:string})=>c.id===chatId)?.messages[0];
 };
 const body=await request(off,text('январь','дороже 1200 ₽'),cookie,actor.generation),server=await make(body);
 const wrong=await make(body,undefined,{...realm,analyzerNextEmails:['second@example.test']});
 assert.equal((await route(wrong,body,foreignCookie)).statusCode,409);
 const other=await request(off,body.text,cookie,actor.generation);
 assert.equal((await route(server,{...other,id:body.id},cookie)).statusCode,409);
 const paid=[legacyCalls,mockCalls];
 const run=await route(server,body,cookie);assert.equal(run.statusCode,200,run.body);
 const reply=run.json();assert.equal(reply.result.status,'ok');assert.equal(reply.result.understandingCalls,0);
 assert.match(reply.answer.text,/1\s?200,01 ₽/u);assert.match(reply.answer.text,/Количество: 1/u);
 assert.equal(reply.answer.result,undefined);assert.equal(reply.answer.query,undefined);assert.equal(reply.answer.actions,undefined);
 assert.ok(!run.body.includes('Приватный синтетический продавец'));
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,body.id])).rows[0].receipt;
 assert.deepEqual(saved.calls,[]);assert.equal(saved.result.ledgerWindows.length,1);assert.deepEqual(saved.result.ledgerWindows[0].fileIds,exact.files);
 const f=saved.result.staged.execution.outputs[0].outputs[0].fact;assert.equal(f.referenceEligible,false);assert.equal(f.provenance.locator,'ledger.operation_amount_display/1');
 const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',[user,body.id])).rows;
 assert.deepEqual(deps,[{id:exact.transactionId}]);
 // Two distinct roles: hash of metric contributors, full SQL dependency list.
 assert.match(f.provenance.metricContributorsDigest,/^[a-f0-9]{64}$/u);
 assert.equal(f.provenance.dependencyDigest,recognitionDigest([exact.transactionId]));
 assert.equal(f.provenance.coverageManifestDigest,saved.result.ledgerWindows[0].digest);

 assert.equal((await route(server,body,cookie)).json().result.replayed,true);assert.equal((await get(server,body.chatId)).recognitionDisplay.kind,'current_verified');
 assert.equal((await route(off,body,cookie)).statusCode,409);assert.equal((await get(off,body.chatId)).recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await route(off,nextTurn(body,'А за март?'),cookie)).statusCode,409);
 const zero=await request(off,text('январь','дороже 2000 ₽'),cookie,actor.generation),z=await make(zero);
 const empty=await route(z,zero,cookie);assert.equal(empty.statusCode,200,empty.body);assert.equal(empty.json().result.status,'ok');assert.match(empty.json().answer.text,/расходов: 0 ₽/u);
 const partial=await request(off,text('март','дороже 1200 ₽'),cookie,actor.generation),p=await make(partial);
 const pr=await route(p,partial,cookie);assert.equal(pr.statusCode,200,pr.body);assert.equal(pr.json().result.status,'partial');assert.match(pr.json().answer.text,/только известные операции/u);
 const none=await request(off,text('март','дороже 2000 ₽'),cookie,actor.generation),u=await make(none);
 const un=await route(u,none,cookie);assert.equal(un.statusCode,200,un.body);assert.equal(un.json().answer.mode,'unavailable');
 assert.doesNotMatch(un.json().answer.text,/расходов: 0/u);assert.equal((await route(u,none,cookie)).json().result.replayed,true);
 let entered=0;
 const race=await request(off,text('май','дороже 1200 ₽'),cookie,actor.generation),r=await make(race,async()=>{entered++;authority.forget(edge.files[0]!);});
 const revoked=await route(r,race,cookie);assert.equal(revoked.statusCode,409,revoked.body);assert.equal(entered,1);assert.equal(await messages(race.id),0);
 const clean=await route(off,nextTurn(race,'Рассчитай 10% от 1000 рублей'),cookie);
 assert.equal(clean.statusCode,200,clean.body);assert.equal(clean.json().answer.calculation.kind,'percentage');
 assert.match((await route(r,race,cookie)).body,/AI_REQUEST_CANCELLED/u);

 await pg.owner.query('DELETE FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 AND transaction_id=$3',[user,body.id,exact.transactionId]);
 assert.equal((await route(server,body,cookie)).statusCode,409);assert.equal((await get(server,body.chatId)).recognitionDisplay.kind,'historical_unavailable');
 authority.forget(exact.files[0]!);
 assert.equal((await route(z,zero,cookie)).statusCode,409);assert.equal((await get(z,zero.chatId)).recognitionDisplay.kind,'historical_unavailable');
 assert.deepEqual([legacyCalls,mockCalls],paid);
});

test('typed complete purchase list is current only: same explicit threshold produces rows or sum according to requested view',async t=>{
 const user='purchase-amount-list',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/purchase-list-http'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const exact=await seedSinglePurchaseMonth(user,authority,'01','all');
 await seedSinglePurchaseMonth(user,authority,'03','one');
 const fixture=async(text:string)=>{
  const b=await request(off,text,cookie,owner.generation);
  const srv=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{purchaseAmountFixture:{
   ownerId:user,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation,requestId:b.id,sourceDigest:recognitionDigest(text)}}));
  t.after(()=>srv.close());return {b,srv,res:await route(srv,b,cookie)};
 };
 const before=[legacyCalls,mockCalls];
 const full=await fixture('Покажи покупки за январь 2024 от 1200 рублей.');
 assert.equal(full.res.statusCode,200,full.res.body);
 const reply=full.res.json(),fullList={version:'cashneuro-recognition-purchase-list/1',
  rows:[{day:'2024-01-15',purchaseMinor:'120001',expenseMinor:'120001'}],count:1,totalMinor:'120001'};
 assert.equal(reply.result.understandingCalls,0);assert.equal(reply.result.status,'ok');assert.deepEqual(reply.answer.purchaseList,fullList);
 assert.match(reply.answer.text,/учтённые в расходах/u);assert.doesNotMatch(reply.answer.text,/2024-01-15/u);
 assert.doesNotMatch(full.res.body,/Приватный синтетический продавец|Синтетическое содержимое выписки|selectionDigest|windowDigest|operationId/u);
 assert.equal(full.res.body.includes(exact.transactionId),false);assert.equal(reply.answer.result,undefined);assert.equal(reply.answer.query,undefined);
 assert.deepEqual((await route(full.srv,full.b,cookie)).json().answer.purchaseList,fullList);
 const {purchaseAmountAnswer}=await import('../src/analyzer-recognition-purchase-amount-display.ts');
 const saved=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,full.b.id])).rows[0].receipt;
 const original=saved.result.staged;
 assert.deepEqual(purchaseAmountAnswer(original)?.purchaseList,fullList);
 const extra=structuredClone(original);extra.execution.outputs[0].outputs[0].fact.value.extra=true;
 assert.equal(purchaseAmountAnswer(extra),null);
 const different=structuredClone(original);different.execution.outputs[0].outputs[0].fact.provenance.purchaseAmountView='purchase_sum';
 assert.equal(purchaseAmountAnswer(different),null);
 const badPlan=structuredClone(original);badPlan.outcomes[0].nodes[0].conditions.groups={field:'other'};
 assert.equal(purchaseAmountAnswer(badPlan),null);

 const state=async(server:Awaited<ReturnType<typeof createServer>>,chatId:string)=>call(server,'/finance/analyzer-state',{chatId},cookie);
 const fresh=await state(full.srv,full.b.chatId);assert.ok(fresh.body.includes('"purchaseList"'));
 const hidden=await state(off,full.b.chatId);assert.ok(!hidden.body.includes('"purchaseList"'));assert.ok(!hidden.body.includes('2024-01-15'));
 const sum=await fixture('Покажи сумму покупок за январь 2024 от 1200 рублей.');
 assert.equal(sum.res.statusCode,200,sum.res.body);assert.equal(sum.res.json().answer.purchaseList,undefined);assert.match(sum.res.json().answer.text,/расходов: 1\s?200,01 ₽/u);
 const strict=await fixture('За январь 2024 покажи только покупки, которые строго дороже 1200 рублей.');
 assert.equal(strict.res.statusCode,200,strict.res.body);assert.deepEqual(strict.res.json().answer.purchaseList,fullList);
 const empty=await fixture('Покажи покупки за январь 2024 от 2000 рублей.');
 assert.equal(empty.res.statusCode,200,empty.res.body);assert.deepEqual(empty.res.json().answer.purchaseList,{...fullList,rows:[],count:0,totalMinor:'0'});
 const un=await fixture('Покажи покупки за март 2024 от 1200 рублей.');
 assert.equal(un.res.statusCode,200,un.res.body);assert.equal(un.res.json().answer.mode,'unavailable');
 assert.equal(un.res.json().answer.purchaseList,undefined);assert.match(un.res.json().answer.text,/Полный список покупок не подтверждён/u);
 const noRows=await fixture('Покажи покупки за март 2024 от 2000 рублей.');
 assert.equal(noRows.res.statusCode,200,noRows.res.body);assert.equal(noRows.res.json().answer.mode,'unavailable');
 assert.equal(noRows.res.json().answer.purchaseList,undefined);assert.equal(noRows.res.json().answer.text.includes('Покупок: 0'),false);
 // No inherited recipe or historical list, even when a new chat also owns an equal amount.
 const follow=await route(off,nextTurn(full.b,'А за март?'),cookie);assert.equal(follow.statusCode,409);
 authority.forget(exact.files[0]!);
 const stale=await route(full.srv,full.b,cookie);assert.equal(stale.statusCode,409,stale.body);
 const afterRevoke=await state(full.srv,full.b.chatId);assert.ok(!afterRevoke.body.includes('"purchaseList"'));
 const erased=await call(full.srv,'/finance/analyzer-chat',{id:full.b.chatId,delete:true},cookie);assert.equal(erased.statusCode,200,erased.body);
 const gone=await route(full.srv,full.b,cookie);assert.ok(gone.statusCode>=400,gone.body);assert.ok(!gone.body.includes('"purchaseList"'));
 // Separate proof of stale scope when the original window is still valid:
 // restore the owner's exact previously certified snapshot, then change another operation.
 await within(user,db=>authority.record(db,user,owner.generation,exact.seeds));
 assert.equal((await route(strict.srv,strict.b,cookie)).statusCode,200);
 const previous=await within(user,db=>financeView(db,user));
 const change=await call(strict.srv,'/finance/edit',{actionId:randomUUID(),generation:previous.generation,revision:previous.revision,
  intent:{kind:'operation',id:exact.transactionId,patch:{comment:'Новая синтетическая отметка'}}},cookie);
 assert.equal(change.statusCode,200,change.body);
 const changed=await route(strict.srv,strict.b,cookie);assert.equal(changed.statusCode,409,changed.body);
 assert.ok(!(await state(strict.srv,strict.b.chatId)).body.includes('"purchaseList"'));
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('an explicit purchase list gives all 50 eligible verified rows, never a 50-row prefix of 51 or an unverified list',async t=>{
 const user='named-purchase-list-boundary',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/explicit-purchase-list-boundary'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const off=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>off.close());
 const journal=await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'05','all','-120001',
  Array.from({length:50},(_,i)=>String(-120002-i))));
 await seedSinglePurchaseMonth(user,authority,'03','one');
 const money=await financeHash(user),providers=[legacyCalls,mockCalls],requestIds:string[]=[];
 const fixture=async(text:string,existing?:Awaited<ReturnType<typeof request>>,cfg=realm)=>{
  const body=existing??await request(off,text,cookie,actor.generation);
  const transport={ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(text)};
  const server=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{purchaseAmountFixture:transport}));
  requestIds.push(body.id);t.after(()=>server.close());return {server,body};
 };
 const submit=async(x:Awaited<ReturnType<typeof fixture>>)=>{
  const r=await route(x.server,x.body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const listText='Покажи список покупок за май 2024 дороже 1200,01 рубля';
 const allowed=await fixture(listText),answer=await submit(allowed),list=answer.answer.purchaseList;
 assert.equal(answer.result.status,'ok');assert.equal(answer.result.understandingCalls,0);
 assert.equal(list.count,50);assert.equal(list.rows.length,50);assert.equal(list.totalMinor,'6001325');
 assert.deepEqual(list.rows.map((r:{purchaseMinor:string})=>r.purchaseMinor).sort(),Array.from({length:50},(_,i)=>String(120002+i)));
 for(const row of list.rows){assert.deepEqual(row,{day:'2024-05-15',purchaseMinor:row.purchaseMinor,expenseMinor:row.purchaseMinor});}
 assert.deepEqual(Object.keys(answer.answer).sort(),['computedAt','generation','mode','purchaseList','registryVersion','revision','text']);
 const contributorIds=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1',[user,allowed.body.id])).rows.map(r=>r.id as string);
 assert.deepEqual(contributorIds,journal.transactionIds.slice(1).sort());
 for(const id of journal.transactionIds)assert.equal(JSON.stringify(answer).includes(id),false);
 assert.equal((await call(allowed.server,'/finance/analyzer-answer-rows',{answerId:allowed.body.id,offset:0},cookie)).statusCode,404);
 const replay=await submit(allowed);assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,answer.answer);
 const foreign=await fixture(listText,allowed.body,{...realm,analyzerNextEmails:['second@example.test']});
 assert.notEqual((await route(foreign.server,{...foreign.body,generation:foreignGeneration},foreignCookie)).statusCode,200);
 const narrower=await request(off,'Покажи расходы за май 2024',cookie,actor.generation);
 const question=await route(off,narrower,cookie);assert.equal(question.statusCode,200,question.body);
 assert.equal(question.json().result.planDigest,null);assert.match(question.json().answer.text,/общая сумма расходов или список операций/u);
 const short=await route(off,nextTurn(narrower,'Список покупок'),cookie);assert.equal(short.statusCode,200,short.body);
 assert.equal(short.json().result.planDigest,null);assert.equal(short.json().answer.purchaseList,undefined);
 for(const q of ['Список покупок за май 2024 от 1200,01 рубля','Выведи список покупок за март 2024 от 1200 рублей']){
  const entry=await fixture(q),blocked=await submit(entry);
  assert.equal(blocked.result.status,'unavailable');assert.equal(blocked.result.understandingCalls,0);
  assert.equal(blocked.answer.purchaseList,undefined);assert.equal(blocked.answer.analysis,undefined);assert.equal(blocked.answer.query,undefined);
  assert.match(blocked.answer.text,/Полный список покупок не подтверждён/u);
  assert.doesNotMatch(blocked.answer.text,/6\s?121|Покупок: 0/u);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[entry.body.id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_statement_dependency WHERE message_id=$1',[entry.body.id]),0);
 }
 const raw=await request(off,listText,cookie,actor.generation),unissued=await route(off,raw,cookie);
 assert.equal(unissued.statusCode,200,unissued.body);assert.equal(unissued.json().answer.purchaseList,undefined);
 assert.equal(unissued.json().result.planDigest,null);
 assert.equal(await financeHash(user),money);
 authority.forget(journal.files[0]!);
 const stale=await route(allowed.server,allowed.body,cookie);assert.equal(stale.statusCode,409,stale.body);
 assert.doesNotMatch(stale.body,/purchaseList|6001325/u);
 for(const id of requestIds){
  assert.equal(await reservations(id),0);assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE request_id=$1',[id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE request_id=$1',[id]),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('recognition civil calendar bounds select only the exact synthetic rows through authenticated HTTP',async()=>{
 // Earlier security tests intentionally rotate the first actor's generation,
 // change filters and retire signed results. The fixed ledger here must have
 // its own authorized workspace, not a bypass or a reset of those protections.
 const user='civil-calendar-selection',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/civil-calendar-selection')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const issue=(text:string)=>request(server,text,cookie,owner.generation);
 const ask=(body:Awaited<ReturnType<typeof request>>)=>route(server,body,cookie);
 try{
  const financialBefore=await financeHash(user),before=legacyCalls;
  for(const [text,from,through,value] of [
    ['С 1 по 3 октября 2026 включительно: сколько потратил?','2026-10-01','2026-10-03','240000'],
    ['Расходы за 4–5 окт. 2026 года.','2026-10-04','2026-10-05','60000'],
  ] as const){
   const body=await issue(text),observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
   const r=await ask(body);assert.equal(r.statusCode,200,r.body);
   const {answer,result}=r.json() as NextRecognitionPublicationReply;
   assert.equal(result.status,'partial');assert.equal(result.understandingCalls,0);
   assert.deepEqual(answer.query?.filter,{from,through});assert.equal(answer.analysis?.value,value);
   assert.match(answer.text,/Полнота выписок не подтверждена/u);
   const snapshot=await observe(r,observedStages.get(body.id));
   assert.equal(snapshot.financialAfterHash,snapshot.financialBeforeHash);
   assert.equal(snapshot.evidence.stageJournal.localRouteTrace?.dispatches,0);
   assert.equal(await reservations(body.id),0);
  }
  const invalid=await issue('Расходы за 1–31 ноября 2026');
  const response=await ask(invalid);assert.equal(response.statusCode,200,response.body);
  assert.equal(response.json().result.planDigest,null);assert.equal(response.json().answer.query,undefined);
  assert.equal(await reservations(invalid.id),0);assert.equal(legacyCalls,before);
  assert.equal(await financeHash(user),financialBefore);
 }finally{await server.close();}
});

test('civil period edit binds the signed head year in authenticated HTTP; no other condition, owner or stale head is inherited',async()=>{
 const user='civil-context-edit',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/civil-context-edit')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const calls=legacyCalls,turn='Теперь с 4 по 5 октября.';
 try{
  const a=await addIncome('2025-10-04','111100',user),z=await addIncome('2025-10-05','22200',user);
  await addIncome('2025-10-06','999900',user); // excluded: first following day
  await addIncome('2026-10-04','888800',user); // excluded: today's year isn't the signed head year
  await addIncome('2025-12-05','30000',user);
  await addIncome('2024-02-29','70000',user);
  const before=await financeHash(user);
  const open=(text:string)=>request(server,text,cookie,owner.generation);
  const ask=(body:Awaited<ReturnType<typeof request>>)=>route(server,body,cookie);
  const unavailable=async(body:Awaited<ReturnType<typeof request>>)=>{
   const r=await ask(body);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null,body.text);assert.equal(r.json().answer.mode,'unavailable');
   assert.equal(await reservations(body.id),0);assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_dependency WHERE message_id=$1',[body.id]),0);
  };
  const makeHead=async(text='Доходы за октябрь 2025 года')=>{
   const body=await open(text);const r=await ask(body);assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.status,'partial',r.body);return body;
  };
  await unavailable(await open(turn));
  const parent=await makeHead(), child=nextTurn(parent,turn);
  assert.equal((await route(server,child,foreignCookie)).statusCode,403);
  const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,child);
  const response=await ask(child);assert.equal(response.statusCode,200,response.body);
  const r=response.json() as NextRecognitionPublicationReply;
  assert.equal(r.result.status,'partial',response.body);assert.equal(r.result.understandingCalls,0);
  assert.equal(r.answer.query?.metric,'income');
  assert.deepEqual(r.answer.query?.filter,{from:'2025-10-04',through:'2025-10-05'});
  assert.equal(r.answer.analysis?.value,'133300');
  const actual=await observe(response,observedStages.get(child.id));
  assert.equal(actual.financialAfterHash,actual.financialBeforeHash);
  assert.equal(actual.evidence.semantic?.stage,'verified_local_semantic');
  assert.deepEqual(actual.evidence.semantic?.semantic.tasks,[{context:{mode:'edit',ref:'h1',
   changes:[{op:'set',target:'s1',value:{start:'2025-10-04',end:'2025-10-06'}}]}}]);
  assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
  assert.deepEqual(actual.evidence.selectionCoverage?.operationIds,[a,z].sort());
  assert.equal(await reservations(child.id),0);
  const replay=await ask(child);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,r.answer);

  const crossing=await makeHead('Доходы с 2025-12-01 по 2026-01-05');
  await unavailable(nextTurn(crossing,turn));
  const authorizedExplicit=await makeHead('Доходы с 2025-12-01 по 2026-01-05');
  const override=await ask(nextTurn(authorizedExplicit,'Теперь с 4 по 5 октября 2025 года.'));
  assert.equal(override.statusCode,200,override.body);
  assert.equal(override.json().answer.analysis.value,'133300');

  const leap=await makeHead('Доходы за февраль 2024 года');
  const leapDay=await ask(nextTurn(leap,'Теперь с 29 по 29 февраля того же года.'));
  assert.equal(leapDay.statusCode,200,leapDay.body);
  assert.deepEqual(leapDay.json().answer.query.filter,{from:'2024-02-29',through:'2024-02-29'});
  await unavailable(nextTurn(await makeHead(),'Теперь с 29 по 29 февраля.'));
  const mixed=await makeHead();
  await unavailable(nextTurn(mixed,'Теперь с 4 по 5 октября без переводов.'));
  await unavailable(nextTurn(mixed,turn)); // unsupported newer turn must shadow the old signed recipe

  const stale=await makeHead();
  assert.equal(before,await financeHash(user));
  const changed=await call(server,'/finance/assistant-profile',{timezone:'UTC'},cookie);
  assert.equal(changed.statusCode,200,changed.body);
  await unavailable(nextTurn(stale,turn)); // no reuse after a changed authorized calendar
  assert.equal(legacyCalls,calls);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[user]),0);
 }finally{await server.close();}
});

test('authenticated negative investment scenario uses the registered local calculator and no financial writes',async()=>{
 const user='native-investment-scenario',owner=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/native-investment-scenario')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 try{
  const financialBefore=await financeHash(user),before=legacyCalls;
  const text='Сценарий вложения: начальная сумма 1000 рублей, изменение стоимости минус 10%, комиссии 5 рублей.';
  const body=await request(server,text,cookie,owner.generation);
  const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
  const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);
  const actual=await observe(response,observedStages.get(body.id));
  const result=response.json();
  assert.equal(result.result.status,'ok',JSON.stringify({result,trace:actual.evidence.stageJournal}));
  assert.equal(result.answer.calculation.kind,'investment_change');
  assert.equal(result.answer.calculation.metrics[2].value,'90000');
  assert.equal(result.answer.calculation.metrics[4].value,'89500');
  assert.equal(result.answer.calculation.metrics[5].value,'-10500');
  assert.equal(result.answer.proposal,undefined);
  assert.equal(result.result.understandingCalls,0);
  assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
  assert.equal(await reservations(body.id),0);assert.equal(legacyCalls,before);
  assert.equal(await financeHash(user),financialBefore);
 }finally{await server.close();}
});

test('named deposit short roles use the native calculation without guessing nonzero rate or capitalization cadence',async()=>{
 const user='named-deposit-explicit',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-explicit')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const issue=(text:string)=>request(server,text,cookie,owner.generation);
 const ask=(body:Awaited<ReturnType<typeof request>>)=>route(server,body,cookie);
 try{
  const before=await financeHash(user),previous=legacyCalls;
  const text='Вклад: ставка 12% годовых; срок 2 месяца; сумма 100000 рублей; капитализация: ежемесячная.';
  for(const [request,closing] of [[text,'10201000'],[text.replace('ежемесячная','нет'),'10200000']] as const){
   const body=await issue(request);
   const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
   const r=await ask(body);assert.equal(r.statusCode,200,r.body);
   const x=r.json();
   assert.equal(x.result.status,'ok');assert.equal(x.answer.calculation.kind,'deposit');
   assert.equal(x.answer.calculation.endingMinor,closing);
   assert.equal(x.result.understandingCalls,0);
   assert.equal((await observe(r,observedStages.get(body.id))).evidence.stageJournal.localRouteTrace?.dispatches,0);
  }
  for(const request of [text.replace('12% годовых','12%'),text.replace('ежемесячная','да')]){
   const r=await ask(await issue(request));assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null);assert.equal(r.json().answer.calculation,undefined);
  }
  assert.equal(await financeHash(user),before);assert.equal(legacyCalls,previous);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[user]),0);
 }finally{await server.close();}
});

test('named deposit monthly contribution executes the same signed native HTTP calculation',async()=>{
 const user='named-deposit-contribution',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-contribution')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 const issue=(text:string)=>request(server,text,cookie,owner.generation);
 const base='Вклад: ставка 12% годовых; срок 2 месяца; сумма 10000 рублей; капитализация: ежемесячная';
 const addition='; ежемесячное пополнение 200 рублей';
 try{
  const before=await financeHash(user),previous=legacyCalls;
  for(const [text,interest,ending,rows] of [
   [base+addition,'20300','1060300',[
    {month:1,openingMinor:'1000000',interestMinor:'10000',additionMinor:'20000',closingMinor:'1030000'},
    {month:2,openingMinor:'1030000',interestMinor:'10300',additionMinor:'20000',closingMinor:'1060300'},
   ]],
   [base.replace('ежемесячная','нет')+'; пополнение вклада в месяц: 200 рублей','20200','1060200',[
    {month:1,openingMinor:'1000000',interestMinor:'10000',additionMinor:'20000',closingMinor:'1020000'},
    {month:2,openingMinor:'1020000',interestMinor:'10200',additionMinor:'20000',closingMinor:'1040000'},
   ]],
  ] as const){
   const body=await issue(text);
   const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
   const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);
   const reply=response.json(),c=reply.answer.calculation;
   assert.equal(reply.result.status,'ok');assert.equal(reply.result.understandingCalls,0);
   assert.equal(c.kind,'deposit');assert.equal(c.input.monthlyAdditionRubles,'200');
   assert.equal(c.contributedMinor,'1040000');assert.equal(c.interestMinor,interest);assert.equal(c.endingMinor,ending);
   assert.deepEqual(c.rows,rows);assert.equal(reply.answer.proposal,undefined);
   const observed=await observe(response,observedStages.get(body.id));
   assert.equal(observed.evidence.stageJournal.localRouteTrace?.dispatches,0);
   assert.equal(await reservations(body.id),0);
   const again=await route(server,body,cookie);assert.equal(again.statusCode,200,again.body);
   assert.equal(again.json().result.replayed,true);assert.deepEqual(again.json().answer.calculation,c);
  }
  for(const text of [base.replace('12% годовых','12%')+addition,
    base.replace('ежемесячная','да')+addition,base+addition+' в год']){
   const response=await route(server,await issue(text),cookie);assert.equal(response.statusCode,200,response.body);
   assert.equal(response.json().result.planDigest,null);assert.equal(response.json().answer.calculation,undefined);
  }
  assert.equal(await financeHash(user),before);assert.equal(legacyCalls,previous);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[user]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_request WHERE user_id=$1',[user]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.analyzer_usage WHERE user_id=$1',[user]),0);
 }finally{await server.close();}
});

test('authenticated bond calculator keeps explicit annual and per-paper literals distinct from unstated facts',async()=>{
 const user='native-bond-qualifiers',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/native-bond-qualifiers')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 try{
  const financialBefore=await financeHash(user),before=legacyCalls;
  const fixture=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
  const original=fixture.scenarios.find(x=>x.id==='bond-cashflows')!.turns[0]!.text;
  const explicit=original.replace('НКД при покупке 20 рублей','НКД при покупке 20 рублей на бумагу')
    .replace('НКД при выходе 15 рублей','НКД при выходе 15 рублей на одну бумагу')
    .replace('сравниваемый вклад 10%','сравниваемый вклад 10% годовых');
  let first:unknown;
  for(const [scenario,text,works] of [['original',original,true],['explicit',explicit,true],
    ['whole-package',explicit.replace('20 рублей на бумагу','20 рублей за весь пакет'),false],
    ['monthly-rate',explicit.replace('10% годовых','10% ежемесячно'),false],
  ] as const){
    const body=await request(server,text,cookie,owner.generation);
    const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,body);
    const response=await route(server,body,cookie);assert.equal(response.statusCode,200,response.body);
    const actual=await observe(response,observedStages.get(body.id));
    const reply=response.json();
    const journal=actual.evidence.stageJournal;
    assert.equal(reply.result.understandingCalls,0,scenario);
    assert.equal(reply.answer.proposal,undefined,scenario);
    assert.equal(journal.requestState,'completed',scenario);
    assert.equal(journal.observedCallReceipts,0,scenario);
    assert.equal(journal.observedReservations,0,scenario);
    assert.equal(await reservations(body.id),0,scenario);
    if(works){
      assert.equal(journal.localRouteTrace?.dispatches,0,scenario);
      assert.equal(journal.localRouteTrace?.localProof,true,scenario);
      assert.equal(reply.result.status,'ok',scenario);
      assert.equal(reply.answer.calculation.kind,'bond_cashflow');
      assert.equal(reply.answer.calculation.metrics[10].value,'39000');
      assert.equal(reply.answer.calculation.days.length,3);
      if(!first)first=reply.answer.calculation;
      else assert.deepEqual(reply.answer.calculation,first);
    }else{
      assert.equal(reply.result.status,'planless',scenario);
      assert.equal(reply.answer.mode,'unavailable',scenario);
      assert.equal(reply.answer.calculation,undefined,scenario);
      assert.equal(reply.result.planDigest,null,scenario);
      assert.equal(journal.publication.planDigest,null,scenario);
      assert.equal(journal.localRouteTrace,undefined,scenario);
      assert.equal(actual.evidence.plan,undefined,scenario);
      assert.equal(actual.evidence.execution,undefined,scenario);
    }
  }
  assert.equal(legacyCalls,before);
  assert.equal(await financeHash(user),financialBefore);
 }finally{await server.close();}
});

const depositEditOpening='Вклад: сумма 10000 рублей; ставка 12% годовых; срок 2 месяца; капитализация: ежемесячная; ежемесячное пополнение 200 рублей';
test('deposit capitalization edit uses one current signed native deposit and changes only capitalization',async()=>{
 const user='named-deposit-edit',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-edit')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeDepositCapitalizationEdit:true}));
 const off=await createServer(realm,createRecognitionHttpTestRuntime(undefined));
 try{
  const before=await financeHash(user),previous=legacyCalls;
  const parent=await request(server,depositEditOpening,cookie,owner.generation);
  const baseline=await route(server,parent,cookie);
  assert.equal(baseline.statusCode,200,baseline.body);
  const first=baseline.json().answer.calculation;
  assert.equal(first.endingMinor,'1060300');
  const currentPin=async()=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
    [user,parent.chatId])).rows[0]?.conversation;
  const beforeQuestions=await currentPin();
  assert.equal(beforeQuestions.head,parent.id);
  for(const text of ['Без капитализации?','А без капитализации?']){
   const ambiguous=nextTurn(parent,text), r=await route(server,ambiguous,cookie);
   assert.equal(r.statusCode,409,r.body);assert.equal(r.json().code,'ANALYZER_DEPOSIT_CONTINUATION_AMBIGUOUS');
   assert.equal(r.json().answer,undefined);assert.deepEqual(await currentPin(),beforeQuestions);
   assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',[user,ambiguous.id]),0);
  }
  const child=nextTurn(parent,'А теперь без капитализации?');
  const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,child);
  const changed=await route(server,child,cookie);assert.equal(changed.statusCode,200,changed.body);
  const reply=changed.json(), second=reply.answer.calculation;
  assert.equal(reply.result.understandingCalls,0);assert.equal(reply.result.status,'ok');assert.equal(second.endingMinor,'1060200');
  assert.deepEqual(second.input,{...first.input,capitalization:false});
  assert.equal(second.contributedMinor,first.contributedMinor);
  assert.equal(second.interestMinor,'20200');
  const observed=await observe(changed,observedStages.get(child.id));
  assert.equal(observed.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const again=await route(server,child,cookie);assert.equal(again.statusCode,200,again.body);
  assert.equal(again.json().result.replayed,true);assert.deepEqual(again.json().answer.calculation,second);
  const duplicate=await route(server,nextTurn(child,'Без капитализации'),cookie);assert.equal(duplicate.statusCode,409,duplicate.body);
  const reworded=await route(server,{...child,text:'Без капитализации и без пополнений'},cookie);assert.equal(reworded.statusCode,409,reworded.body);
  const disabled=await route(off,child,cookie);assert.equal(disabled.statusCode,409,disabled.body);
  for(const instance of [server,off]){
   const transcript=await call(instance,'/finance/analyzer-state',{chatId:child.chatId},cookie);
   assert.equal(transcript.statusCode,200,transcript.body);
   const chat=transcript.json().chats.find((row:{id:string})=>row.id===child.chatId);
   assert.equal(chat.messages.find((row:{id:string})=>row.id===child.id)?.recognitionDisplay.kind,'historical_unavailable');
   assert.doesNotMatch(transcript.body,/1060200/u);
  }
  assert.equal(await financeHash(user),before);assert.equal(legacyCalls,previous);
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM '+name+' WHERE user_id=$1',[user]),0);
  // A mathematical outcome derived from a withdrawn parent is not replayable.
  const gone=await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,parent.id]);
  assert.equal(gone.rowCount,1);
  const lost=await route(server,child,cookie);assert.equal(lost.statusCode,409,lost.body);
 }finally{await off.close();await server.close();}
});

test('deposit capitalization edit refuses missing, unrelated and withdrawn parents at exact C10 fence',async()=>{
 const user='named-deposit-edit-guards',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-edit-guards')};
 let withdraw:string|undefined,alterClaim:string|undefined;
 let alteredRows=0;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  if(withdraw){
   assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,withdraw])).rowCount,1);
   withdraw=undefined;
  }
  if(alterClaim){
   const id=alterClaim;
   alterClaim=undefined;
   alteredRows=(await pg.owner.query('UPDATE finance.analyzer_task_request SET execution_until=clock_timestamp() WHERE user_id=$1 AND id=$2',
    [user,id])).rowCount??0;
  }
 },rememberStages,{writeDepositCapitalizationEdit:true}));
 const issue=(text:string)=>request(server,text,cookie,owner.generation);
 const ask=(body:Awaited<ReturnType<typeof request>>)=>route(server,body,cookie);
 try{
  const bare=await ask(await issue('Без капитализации'));assert.equal(bare.statusCode,409,bare.body);
  const wrong=await issue('Посчитай 10% от 1000 рублей');
  assert.equal((await ask(wrong)).statusCode,200);
  const foreign=await ask(nextTurn(wrong,'Без капитализации'));assert.equal(foreign.statusCode,409,foreign.body);
  const ambiguous=await issue(depositEditOpening.replace('12% годовых','12%'));
  const r=await ask(ambiguous);assert.equal(r.statusCode,200,r.body);assert.equal(r.json().answer.calculation,undefined);
  const missingRate=await ask(nextTurn(ambiguous,'Без капитализации'));assert.equal(missingRate.statusCode,409,missingRate.body);
  const original=await issue(depositEditOpening);
  assert.equal((await ask(original)).statusCode,200);
  withdraw=original.id;
  const withdrawn=nextTurn(original,'Без капитализации'),lost=await ask(withdrawn);
  assert.equal(lost.statusCode,409,lost.body);assert.equal(withdraw,undefined);
  const other=await issue(depositEditOpening);
  assert.equal((await ask(other)).statusCode,200);
  const rejected=nextTurn(other,'А теперь без капитализации?');
  alterClaim=rejected.id;
  const stale=await ask(rejected);assert.equal(stale.statusCode,409,stale.body);assert.equal(alterClaim,undefined);
  assert.equal(alteredRows,1,stale.body);
  for(const id of [withdrawn.id,rejected.id])
   assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,id]),0);
  assert.equal(await count('SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[user]),0);
 }finally{await server.close();}
});

test('deposit capitalization edit rejects a different workspace, multiple roots and a damaged parent receipt',async()=>{
 const user='named-deposit-edit-scope',intruder='named-deposit-edit-foreign';
 const owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 await seedHttpActor(intruder,undefined,true,true);const foreignCookie=await signIn(intruder);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-edit-scope')};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,{writeDepositCapitalizationEdit:true}));
 const issue=(text:string)=>request(server,text,cookie,owner.generation);
 const foreignServer=await createServer({...realm,analyzerNextEmails:[intruder+'@example.test']},
  createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeDepositCapitalizationEdit:true}));
 const ask=(body:Awaited<ReturnType<typeof request>>)=>route(server,body,cookie);
 try{
  const multi=await issue('Посчитай займ 12000 ₽ на двенадцать месяцев под 10 процентов в год, дифференцированные'+
   ', а отдельно рассчитай вклад на 50000 рублей на 12 месяцев под 10% годовых с ежемесячной капитализацией');
  const twin=await ask(multi);assert.equal(twin.statusCode,200,twin.body);
  assert.deepEqual(twin.json().answer.report.sections.map((s:{calculation:CalculatorResult})=>s.calculation.kind),['loan','deposit']);
  const many=await ask(nextTurn(multi,'Без капитализации'));assert.equal(many.statusCode,409,many.body);
  const parent=await issue(depositEditOpening);assert.equal((await ask(parent)).statusCode,200);
  const requested=nextTurn(parent,'Без капитализации');
  const cross=await route(foreignServer,requested,foreignCookie);assert.ok(cross.statusCode>=400&&cross.statusCode<500,cross.body);
  assert.doesNotMatch(cross.body,/1060200/u);
  const damage=await pg.owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb($3::text)) WHERE user_id=$1 AND id=$2",
   [user,parent.id,'synthetic incorrect reply']);
  assert.equal(damage.rowCount,1);
  const damaged=await ask(requested);assert.equal(damaged.statusCode,409,damaged.body);
  assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,requested.id]),0);
 }finally{await foreignServer.close();await server.close();}
});


async function openSessionTestConnection(ownerId:string){
 const db=await pg.finance.connect();
 try{
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.user_id',$1,true),set_config('lock_timeout','2s',true)",[ownerId]);
  return db;
 }catch(error){db.release(true);throw error;}
}
async function withSessionTestConnection<T>(ownerId:string,action:(db:PoolClient)=>Promise<T>){
 const db=await openSessionTestConnection(ownerId);
 try{const value=await action(db);await db.query('COMMIT');return value;}
 catch(error){await db.query('ROLLBACK');throw error;}
 finally{db.release();}
}

test('final session latch under the normal finance role accepts only a live owned session and allows concurrent shared locks',async ()=>{
 const user='final-session-latch-direct';
 await seedHttpActor(user,undefined,true,true);
 const cookie1=await signIn(user);
 const session1=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user])).rows[0]!.id;
 const cookie2=await signIn(user);
 const session2=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1 AND id<>$2',[user,session1])).rows[0]!.id;
 assert.notEqual(cookie1,cookie2);
 const guard=nextPublicationSessionGuard(withNextPublicationSession(async()=>{},user,session1),user)!;
 const first=await openSessionTestConnection(user);
 try{
  await guard(first,performance.now()+5000);
  // A second authenticated finalizer shares the live latch; completing one
  // request must not revoke a real session or serialize on a global lock.
  await withSessionTestConnection(user,db=>guard(db));
  await first.query('COMMIT');
 }finally{await first.query('ROLLBACK');first.release();}

 await assert.rejects(withSessionTestConnection('second',db=>guard(db)),{status:401,code:'AUTH_REQUIRED'});
 const foreignId=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1 LIMIT 1',['second'])).rows[0]!.id;
 const mismatched=nextPublicationSessionGuard(withNextPublicationSession(async()=>{},user,foreignId),user)!;
 await assert.rejects(withSessionTestConnection(user,db=>mismatched(db)),{status:401,code:'AUTH_REQUIRED'});

 const busy=await openSessionTestConnection(user);
 try{
  // Benign exclusive lock only, no mutation. A terminal guard must decline
  // rather than wait or switch to another authenticated session.
  await busy.query('SELECT 1 FROM identity.auth_session WHERE user_id=$1 AND id=$2 FOR UPDATE',[user,session1]);
  await assert.rejects(withSessionTestConnection(user,db=>guard(db)),{status:409,code:'AI_REQUEST_IN_PROGRESS'});
 }finally{await busy.query('ROLLBACK');busy.release();}
 await withSessionTestConnection(user,db=>guard(db));

 const revoked=await call(local,'/security/revoke-session',{sessionId:session1},cookie2);
 assert.equal(revoked.statusCode,200,revoked.body);
 await assert.rejects(withSessionTestConnection(user,db=>guard(db)),{status:401,code:'AUTH_REQUIRED'});
 const surviving=nextPublicationSessionGuard(withNextPublicationSession(async()=>{},user,session2),user)!;
 await withSessionTestConnection(user,db=>surviving(db));
 await pg.owner.query("UPDATE identity.auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND id=$2",[user,session2]);
 await assert.rejects(withSessionTestConnection(user,db=>surviving(db)),{status:401,code:'AUTH_REQUIRED'});
});

test('public Next and Recognition terminal finalizers fail closed on a held session lock; fresh authorized calls and replays still work',async t=>{
 const user='final-session-latch-http',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/final-session-latch'),analyzerNextEmails:[user+'@example.test']};
 const next=await createServer(realm),recognition=await createServer(realm,createRecognitionHttpTestRuntime());
 t.after(()=>next.close());t.after(()=>recognition.close());
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user])).rows[0]!.id;
 const before=[legacyCalls,mockCalls];
 const exclusive=async <T>(action:()=>Promise<T>)=>{
  const db=await openSessionTestConnection(user);
  try{
   // A concurrent benign session update would take the same row lock; do
   // not mutate expiry, owner or any credential in this test.
   await db.query('SELECT 1 FROM identity.auth_session WHERE user_id=$1 AND id=$2 FOR UPDATE',[user,session]);
   return await action();
  }finally{await db.query('ROLLBACK');db.release();}
 };
 const committed:{server:typeof next;body:Awaited<ReturnType<typeof request>>}[]=[];
 for(const server of [next,recognition]){
  const body=await request(server,'Посчитай 12% от 100 рублей',cookie,actor.generation);
  const held=await exclusive(()=>route(server,body,cookie));
  assert.equal(held.statusCode,409,held.body);assert.ok(!held.json().answer);
  assert.equal(await messages(body.id),0);assert.equal(await reservations(body.id),0);
  const ready=await route(server,body,cookie);
  assert.equal(ready.statusCode,200,ready.body);assert.match(ready.json().answer.text,/12/u);
  assert.equal(await messages(body.id),1);assert.equal(await reservations(body.id),0);
  const heldReplay=await exclusive(()=>route(server,body,cookie));
  assert.equal(heldReplay.statusCode,409,heldReplay.body);assert.ok(!heldReplay.json().answer);
  const replay=await route(server,body,cookie);
  assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,ready.json().answer);
  assert.equal(await messages(body.id),1);
  committed.push({server,body});
 }
 const replacement=await signIn(user);
 const revoked=await call(local,'/security/revoke-session',{sessionId:session},replacement);
 assert.equal(revoked.statusCode,200,revoked.body);
 for(const {server,body} of committed){
  const denied=await route(server,body,cookie);
  assert.equal(denied.statusCode,401,denied.body);assert.ok(!denied.json().answer);
  const own=await route(server,body,replacement);
  assert.equal(own.statusCode,200,own.body);assert.equal(own.json().result.replayed,true);
 }
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('stale deposit pending retirement cancels only the authenticated old request, never executes the trigger',async()=>{
 const user='named-deposit-pending-stale',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-pending-stale')};
 let interrupt:(()=>Promise<void>)|undefined;
 const writer=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  const action=interrupt;interrupt=undefined;await action?.();
 },rememberStages,{writeDepositCapitalizationEdit:true}));
 const off=await createServer(realm,createRecognitionHttpTestRuntime());
 const issue=(question:string)=>request(writer,question,cookie,owner.generation);
 const ask=(body:Awaited<ReturnType<typeof request>>,server=writer)=>route(server,body,cookie);
 const status=async(id:string)=>(await pg.owner.query(
  'SELECT state,execution_token,execution_until,reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
  [user,id])).rows[0];
 const journal=async(id:string)=>(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
 const tombstones=async(chatId:string)=>(await pg.owner.query('SELECT request_id FROM finance.analyzer_task_cancel WHERE user_id=$1 AND chat_id=$2',[user,chatId])).rows;
 try{
  const before=await financeHash(user),previous=[mockCalls,legacyCalls];
  let damagedScope:Awaited<ReturnType<typeof request>>|undefined;
  let genuineRequestId:string|undefined;
  for(const damage of ['withdrawn','bad_signature_input'] as const){
   const open=await issue(depositEditOpening);
   assert.equal((await ask(open)).statusCode,200);
   const child=nextTurn(open,'Без капитализации');
   interrupt=async()=>{
    if(damage==='withdrawn')
     assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,open.id])).rowCount,1);
    else assert.equal((await pg.owner.query(
     "UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb($3::text)) WHERE user_id=$1 AND id=$2",
     [user,open.id,'incorrect synthetic answer'])).rowCount,1);
   };
   const stopped=await ask(child);assert.equal(stopped.statusCode,409,stopped.body);
   assert.equal(interrupt,undefined);
   const pending=await status(child.id),receipt=await journal(child.id);
   assert.deepEqual(pending,{state:'pending',execution_token:null,execution_until:null,reply:null});
   if(receipt)assert.deepEqual(receipt,{fingerprint:receipt.fingerprint,calls:[]});
   const trigger=nextTurn(open,'Посчитай 10% от 1000 рублей');
   const disabled=await ask(trigger,off);assert.equal(disabled.statusCode,409,disabled.body);
   assert.equal((await ask(child,off)).statusCode,409);
   assert.deepEqual(await status(child.id),pending);assert.deepEqual(await tombstones(open.chatId),[]);
   const outOfScope=await ask({...trigger,globalRevision:90001});
   assert.equal(outOfScope.statusCode,409,outOfScope.body);assert.deepEqual(await status(child.id),pending);
   const result=await ask(trigger);assert.equal(result.statusCode,409,result.body);
   assert.equal(result.json().code,'AI_REQUEST_CANCELLED');assert.equal(result.json().answer,undefined);
   assert.deepEqual(await status(child.id),{state:'cancelled',execution_token:null,execution_until:null,reply:null});
   assert.deepEqual(await tombstones(open.chatId),[{request_id:child.id}]);
   assert.deepEqual(await journal(child.id),receipt);
   assert.equal(await status(trigger.id),undefined);assert.equal(await messages(trigger.id),0);assert.equal(await messages(child.id),0);
   assert.equal((await ask(child)).json().code,'AI_REQUEST_CANCELLED');
   if(damage==='bad_signature_input'){damagedScope=open;genuineRequestId=child.id;}
  }
  // An exact-looking imported/test-corrupted row is not an authenticated
  // request. A stale parent is not sufficient authority to clear the row.
  const unverified=nextTurn(damagedScope!,'Без капитализации');
  const planted=await pg.owner.query(`INSERT INTO finance.analyzer_task_request
   (user_id,id,chat_id,chat_epoch,generation,request,input,expected,anchor_at,period_start)
   SELECT user_id,$3::uuid,chat_id,chat_epoch,generation,
    jsonb_set(jsonb_set(request,'{body,id}',to_jsonb($3::uuid::text)),'{recognition,submitted}',to_jsonb(repeat('0',64))),
    input,expected,anchor_at,period_start FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2`,
   [user,genuineRequestId,unverified.id]);
  assert.equal(planted.rowCount,1);
  const probe=nextTurn(damagedScope!,'Посчитай 20% от 1000 рублей'),refused=await ask(probe);
  assert.equal(refused.statusCode,409,refused.body);assert.equal(refused.json().code,'AI_REQUEST_IN_PROGRESS');
  assert.equal((await status(unverified.id)).state,'pending');assert.equal(await status(probe.id),undefined);
  assert.deepEqual(await tombstones(damagedScope!.chatId),[{request_id:genuineRequestId}]);
  assert.equal(await financeHash(user),before);assert.deepEqual([mockCalls,legacyCalls],previous);
  for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM '+table+' WHERE user_id=$1',[user]),0);
 }finally{await off.close();await writer.close();}
});

test('stale deposit pending retirement retains live and recoverable work and never retires another lane',async()=>{
 const user='named-deposit-pending-disjoint',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/named-deposit-pending-disjoint')};
 let interrupt:(()=>Promise<void>)|undefined;
 const writer=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  const action=interrupt;interrupt=undefined;await action?.();
 },rememberStages,{writeDepositCapitalizationEdit:true}));
 const issue=(question:string)=>request(writer,question,cookie,owner.generation);
 const ask=(body:Awaited<ReturnType<typeof request>>)=>route(writer,body,cookie);
 const status=async(id:string)=>(await pg.owner.query(
  'SELECT state,execution_token,execution_until,reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
  [user,id])).rows[0];
 const tombstoneCount=async(id:string)=>count('SELECT count(*) AS n FROM finance.analyzer_task_cancel WHERE user_id=$1 AND request_id=$2',[user,id]);
 const gate=()=>{let open!:()=>void; const wait=new Promise<void>(resolve=>{open=resolve;});return {open,wait};};
 const entered=gate(),release=gate();
 let inFlight:ReturnType<typeof ask>|undefined;
 try{
  const open=await issue(depositEditOpening);assert.equal((await ask(open)).statusCode,200);
  const edit=nextTurn(open,'Без капитализации');
  interrupt=async()=>{entered.open();await release.wait;throw new Error('ordinary synthetic interruption');};
  inFlight=ask(edit);
  await Promise.race([entered.wait,inFlight.then(r=>{throw new Error('deposit did not reach final hook: '+r.body);})]);
  const trigger=nextTurn(open,'Посчитай 10% от 1000 рублей'),blocked=await ask(trigger);
  assert.equal(blocked.statusCode,409,blocked.body);assert.equal(blocked.json().code,'AI_REQUEST_IN_PROGRESS');
  assert.ok((await status(edit.id)).execution_token);
  release.open();
  assert.equal((await inFlight).statusCode,409);assert.equal((await status(edit.id)).execution_token,null);
  const retain=await ask(trigger);assert.equal(retain.statusCode,409,retain.body);
  assert.equal(retain.json().code,'AI_REQUEST_IN_PROGRESS');
  assert.equal((await status(edit.id)).state,'pending');assert.equal(await status(trigger.id),undefined);
  assert.equal(await tombstoneCount(edit.id),0);
  const resumed=await ask(edit);assert.equal(resumed.statusCode,200,resumed.body);assert.equal(resumed.json().answer.calculation.endingMinor,'1060200');
  // A clean query in the same writer configuration is not a deposit claim.
  const regular=await issue('Посчитай 10% от 1000 рублей');
  interrupt=async()=>{throw new Error('interrupt ordinary query');};
  const held=await ask(regular);assert.equal(held.statusCode,409,held.body);
  const different=nextTurn(regular,'Без капитализации'),denied=await ask(different);
  assert.equal(denied.statusCode,409,denied.body);assert.equal(await status(different.id),undefined);
  assert.equal((await status(regular.id)).state,'pending');assert.equal(await tombstoneCount(regular.id),0);
  const ordinary=await ask(regular);assert.equal(ordinary.statusCode,200,ordinary.body);
  assert.equal(ordinary.json().answer.calculation.kind,'percentage');
 }finally{release.open();await inFlight?.catch(()=>undefined);await writer.close();}
});

test('B058/B059 authenticated hypothetical replacement cost scenarios are exact display-only, replayable and never act on the ledger',async t=>{
  const user='budget-substitution-proof',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const isolated={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(isolated,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const ordinary=await createServer(isolated);
  t.after(()=>Promise.all([server.close(),ordinary.close()]).then(()=>undefined));
  const actor={user,cookie,generation:owner.generation,server},before=await financeHash(user),sends=[legacyCalls,mockCalls];
  const fromLocal=[
    ['Если заменять 2 доставок в неделю в течение 26 недель, один заказ стоит 1200 рублей, замена обойдётся в 300 рублей, сколько сэкономлю?',
      'delivery_savings','4680000'],
    ['Экономия на доставке: недель 12; доставок в неделю 1; стоимость замены 650 рублей; стоимость доставки 500 рублей',
      'delivery_savings','-180000'],
    ['Сейчас на такси уходит 8000 рублей в месяц, проездной стоит 2000 рублей в месяц, на оставшиеся поездки на такси уйдёт 1000 рублей в месяц, сколько я сэкономлю за 12 месяцев?',
      'transit_savings','6000000'],
    ['Такси или проездной: проездной в месяц 0 рублей; срок 1 месяц; такси в месяц 0 рублей; оставшееся такси в месяц 0 рублей',
      'transit_savings','0'],
  ] as const;
  for(const [text,kind,saving] of fromLocal){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
    assert.equal(reply.result.status,'ok');assert.equal(reply.answer.calculation.kind,kind);
    assert.equal(reply.answer.calculation.metrics.find((m:{metricId:string})=>m.metricId==='saving').value,saving);
    assert.equal(reply.answer.proposal,undefined);assert.equal(reply.answer.query,undefined);
    const fact=artifacts.evidence.execution!.outputs[0]?.outputs[0]?.fact;
    assert.ok(fact?.quality==='exact');assert.equal(fact.type,'display_result');assert.equal(fact.referenceEligible,false);
    assert.deepEqual(fact.provenance.sourceReceipts,[]);
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
    for(const table of ['analyzer_dependency','analyzer_statement_dependency']){
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,requestBody.id]),0);
    }
    const replay=await route(server,requestBody,cookie);assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
    assert.equal(stageDeliveries.get(requestBody.id),1);
  }
  for(const text of [fromLocal[2][0].replace('1000 рублей в месяц','по моей выписке'),
    fromLocal[0][0].replace('300 рублей','30 долларов'),fromLocal[1][0]+'; создай бюджет']){
    const body=await request(server,text,cookie,actor.generation),deny=await route(server,body,cookie);
    assert.equal(deny.statusCode,200,deny.body);assert.equal(deny.json().result.planDigest,null,text);
    assert.equal(deny.json().answer.calculation,undefined);assert.equal(deny.json().answer.proposal,undefined);
    assert.equal(await reservations(body.id),0);
  }
  const old=await request(ordinary,fromLocal[3][0],cookie,actor.generation),oldReply=await route(ordinary,old,cookie);
  assert.equal(oldReply.statusCode,200,oldReply.body);assert.equal(oldReply.json().answer.calculation.kind,'transit_savings');
  assert.equal(observedStages.has(old.id),false);
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),before);
});

test('N32 authenticated one stated base keeps all three expense alternatives isolated, rounded, non-actionable and replay-stable',async t=>{
  const user='budget-alternatives-proof',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const isolated={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(isolated,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const ordinary=await createServer(isolated);
  t.after(()=>Promise.all([server.close(),ordinary.close()]).then(()=>undefined));
  const actor={user,cookie,generation:owner.generation,server},before=await financeHash(user),sends=[legacyCalls,mockCalls];
  const q='Сравни три независимых варианта сокращения расходов на 33.33%, 66.67% и 100% от одной суммы 101 рублей';
  const named='Три сценария экономии: третий процент 100%; сумма 101 рубль; первый процент 33,33%; второй процент 66,67%';
  for(const text of [q,named]){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
    assert.equal(reply.result.status,'ok');assert.equal(reply.answer.calculation.kind,'savings_alternatives');
    assert.equal(reply.answer.calculation.metrics.length,10);
    assert.deepEqual(reply.answer.calculation.metrics.map((m:{value:string})=>m.value),['10100','3333','3366','6734','6667','6734','3366','10000','10100','0']);
    assert.match(reply.answer.text,/независимо к одной исходной сумме, не складываются/u);
    assert.equal(reply.answer.proposal,undefined);assert.equal(reply.answer.query,undefined);
    const fact=artifacts.evidence.execution!.outputs[0]?.outputs[0]?.fact;
    assert.ok(fact?.quality==='exact');assert.equal(fact.type,'display_result');assert.equal(fact.referenceEligible,false);
    assert.deepEqual(fact.provenance.sourceReceipts,[]);
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:1,materializations:0});
    for(const table of ['analyzer_dependency','analyzer_statement_dependency']){
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,requestBody.id]),0);
    }
    const replay=await route(server,requestBody,cookie);assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
    assert.equal(stageDeliveries.get(requestBody.id),1);
  }
  for(const text of [q.replace('101 рублей','моих расходов за октябрь'),q.replace('66.67%','33,33%'),named+'; создай бюджет',
    q.replace('независимых','последовательных'),q+'; сложи экономию']){
    const body=await request(server,text,cookie,actor.generation),deny=await route(server,body,cookie);
    assert.equal(deny.statusCode,200,deny.body);assert.equal(deny.json().result.planDigest,null,text);
    assert.equal(deny.json().answer.calculation,undefined);assert.equal(deny.json().answer.proposal,undefined);
    assert.equal(await reservations(body.id),0);
  }
  const old=await request(ordinary,q,cookie,actor.generation),oldReply=await route(ordinary,old,cookie);
  assert.equal(oldReply.statusCode,200,oldReply.body);assert.equal(oldReply.json().answer.calculation.kind,'savings_alternatives');
  assert.equal(observedStages.has(old.id),false);
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),before);
});

test('B067 compares two explicit loans once without household data, and never shows a one-sided or inherited comparison',async t=>{
  const user='deep-loan-comparison',owner=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
  const isolated={...config,analyzerNextEmails:[user+'@example.test']};
  const server=await createServer(isolated,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
  const ordinary=await createServer(isolated);
  t.after(()=>Promise.all([server.close(),ordinary.close()]).then(()=>undefined));
  const actor={user,cookie,generation:owner.generation,server},before=await financeHash(user),sends=[legacyCalls,mockCalls];
  const fromArchive=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8'));
  const cases=fromArchive.scenarios.filter(x=>/^(?:loan-different-offers|prepayment-two-strategies|prepayment-timing)-boundary$/u.test(x.id));
  assert.equal(cases.length,3);
  const head='Сопоставь два варианта кредита: первый вариант: ';
  const terms='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 3 месяца; схема дифференцированная';
  const natural=head+terms+'; второй вариант: '+terms.replace('3 месяца','4 месяца');
  for(const [text,checks] of [...cases.map(c=>[c.turns[0]!.text,c.turns[0]!.checks] as const),[natural,[]] as const]){
    const {requestBody,reply,artifacts}=await checkedLocal(text,0,actor);
    assert.equal(reply.result.status,'ok');assert.equal(reply.answer.calculation,undefined);assert.equal(reply.answer.proposal,undefined);
    assert.equal(reply.answer.report.sections.length,2);
    assert.match(reply.answer.text,/без банковских комиссий и страховок/u);
    assert.deepEqual(evaluateChecks(reply,checks),[],text);
    if(text===natural)assert.deepEqual(reply.answer.report.sections.map((x:{calculation:{totalPaidMinor:string}})=>x.calculation.totalPaidMinor),['1224000','1230000']);
    assert.deepEqual(artifacts.evidence.execution!.metrics,{invocations:2,materializations:0});
    assert.deepEqual(artifacts.evidence.plan!.bindings,[]);
    for(const result of artifacts.evidence.execution!.outputs){
      const f=result.outputs[0]?.fact;assert.ok(f?.quality==='exact');assert.equal(f.referenceEligible,false);assert.deepEqual(f.provenance.sourceReceipts,[]);
    }
    for(const table of ['analyzer_dependency','analyzer_statement_dependency']){
      assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,requestBody.id]),0);
    }
    const replay=await route(server,requestBody,cookie);assert.equal(replay.statusCode,200,replay.body);
    assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
    assert.equal(stageDeliveries.get(requestBody.id),1);
    if(text===natural){
      for(const question of ['Теперь изменения ставки 2:5% годовых','Посчитай 10% от итога первого варианта']){
        const continuation=nextTurn(requestBody,question),denied=await route(server,continuation,cookie);
        assert.equal(denied.statusCode,200,denied.body);assert.equal(denied.json().result.planDigest,null,question);
        assert.equal(denied.json().answer.calculation,undefined);assert.equal(denied.json().answer.report,undefined);
        assert.equal(await reservations(continuation.id),0);
      }
      const independent=nextTurn(requestBody,'Посчитай 10% от 100 рублей');
      const allowed=await route(server,independent,cookie);assert.equal(allowed.statusCode,200,allowed.body);
      assert.equal(allowed.json().answer.calculation.kind,'percentage');
      assert.equal(allowed.json().result.understandingCalls,0);
    }
  }
  const unopened=terms+'; досрочные взносы 1:13000 рублей уменьшить срок и 2:100 рублей уменьшить срок';
  const noHalf=head+unopened+'; второй вариант: '+unopened.replaceAll('уменьшить срок','уменьшить платеж');
  for(const text of [natural.replace('12% годовых','12%'),natural.replace('12000 рублей','моей задолженности'),
    natural+'; отдельно: посчитай 10% от 100 рублей',natural+'; оформи кредит',
    natural.replace('дифференцированная; второй','дифференцированная?; второй'),natural+'？',
    noHalf,'Теперь изменения ставки 2:5% годовых']){
    const body=await request(server,text,cookie,actor.generation),deny=await route(server,body,cookie);
    if(text.endsWith('？')){
      assert.equal(deny.statusCode,409,deny.body);assert.equal(deny.json().code,'ANALYZER_SOURCE_TEXT_UNAVAILABLE');
      assert.equal(deny.json().answer,undefined);assert.equal(await messages(body.id),0);assert.equal(await reservations(body.id),0);
      continue;
    }
    assert.equal(deny.statusCode,200,deny.body);
    if(text===noHalf){assert.ok(deny.json().result.planDigest);assert.match(deny.json().answer.text,/Сравнение не выполнено/u);}
    else assert.equal(deny.json().result.planDigest,null,text);
    assert.equal(deny.json().answer.calculation,undefined);assert.equal(deny.json().answer.report,undefined);assert.equal(deny.json().answer.proposal,undefined);
    assert.equal(await reservations(body.id),0);
  }
  const fixed='Кредит: сумма 12000 рублей; ставка 0%; срок 12 месяцев; схема аннуитетная';
  const earlyPayoff=fixed+'; досрочные взносы 6:7000 рублей уменьшить срок и 7:500 рублей уменьшить срок';
  const bothApplied=fixed+'; досрочные взносы 2:7000 рублей уменьшить срок и 4:500 рублей уменьшить срок';
  const asym=await request(server,head+earlyPayoff+'; второй вариант: '+bothApplied,cookie,actor.generation);
  for(let i=0;i<2;i++){
    const denied=await route(server,asym,cookie);
    assert.equal(denied.statusCode,409,denied.body);assert.equal(denied.json().answer,undefined);
    assert.equal(await messages(asym.id),0);assert.equal(await reservations(asym.id),0);
    const privateState=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE request_id=$1 AND user_id=$2',[asym.id,user]);
    assert.ok(privateState.rows.every(row=>row.receipt===null||!Object.hasOwn(row.receipt,'result')),'no successful sibling in a private receipt');
    assert.equal(observedStages.has(asym.id),false);
  }
  const old=await request(ordinary,cases[0]!.turns[0]!.text,cookie,actor.generation),oldReply=await route(ordinary,old,cookie);
  assert.equal(oldReply.statusCode,200,oldReply.body);assert.equal(oldReply.json().answer.report.sections.length,2);
  assert.equal(observedStages.has(old.id),false);
  assert.deepEqual([legacyCalls,mockCalls],sends);assert.equal(await financeHash(user),before);
});

test('percentage same-base C10 refuses an expired lease or withdrawn predecessor before any child publication',async()=>{
 const {deterministicRecognitionOperations}=await import('../src/analyzer-next-store.ts');
 const user='percentage-native-fence',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/percentage-native-fence')};
 let expire:string|undefined,withdraw:string|undefined;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  if(expire){
   const id=expire;expire=undefined;
   assert.equal((await pg.owner.query('UPDATE finance.analyzer_task_request SET execution_until=clock_timestamp() WHERE user_id=$1 AND id=$2',
    [user,id])).rowCount,1);
  }
  if(withdraw){
   const id=withdraw;withdraw=undefined;
   assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,id])).rowCount,1);
  }
 },rememberStages,deterministicRecognitionOperations));
 const issue=(text:string)=>request(server,text,cookie,actor.generation);
 const post=(body:Awaited<ReturnType<typeof issue>>)=>route(server,body,cookie);
 const edit='Посчитай 35% от такой же суммы.';
 const holding='Посчитай 35% от прежней суммы.';
 try{
  for(const mode of ['withdraw','expire'] as const){
   const parent=await issue('Посчитай 12% от 2300 рублей.');
   const opened=await post(parent);assert.equal(opened.statusCode,200,opened.body);
   for(const other of ['От результата вычти 500 рублей.','А теперь 35% от 2300 рублей и поменяй бюджет.',edit]){
    const rejected=await post(nextTurn(parent,other));
    assert.equal(rejected.json().answer?.calculation,undefined);
   }
   // Negative checks above may publish a planless message; start this fault
   // probe on its own clean history with an exact proof and pending request.
   const clean=await issue('Посчитай 12% от 2300 рублей.');
   assert.equal((await post(clean)).statusCode,200);
   const child=nextTurn(clean,holding);
   if(mode==='withdraw')withdraw=clean.id;else expire=child.id;
   const reply=await post(child);
   assert.equal(reply.statusCode,409,reply.body);
   assert.equal(withdraw,undefined);assert.equal(expire,undefined);
   assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,child.id]),0);
   for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
    assert.equal(await count('SELECT count(*) AS n FROM '+table+' WHERE user_id=$1 AND request_id=$2',[user,child.id]),0);
   if(mode==='expire'){
    const recovered=await post(child);assert.equal(recovered.statusCode,200,recovered.body);
    assert.deepEqual(recovered.json().answer.calculation.input,{kind:'percentage',baseRubles:'2300',percent:'35'});
   }
  }
 }finally{await server.close();}
});

test('typed historical subtraction does not publish on stale controlled data or a withdrawn typed predecessor',async()=>{
 const {deterministicRecognitionOperations}=await import('../src/analyzer-next-store.ts');
 const user='percentage-share-history-fence',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,analyzerNextEmails:[user+'@example.test'],assistantProvider:fixtureProvider('test/percentage-share-history-fence')};
 let mode:'data'|'parent'|null=null,marked:string|null=null;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{
  if(mode==='data')assert.equal((await pg.owner.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[user])).rowCount,1);
  if(mode==='parent')assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,marked])).rowCount,1);
  mode=null;marked=null;
 },rememberStages,deterministicRecognitionOperations));
 const issue=(text:string)=>request(server,text,cookie,actor.generation),post=(b:Awaited<ReturnType<typeof issue>>)=>route(server,b,cookie);
 try{
  for(const policy of ['parent','data'] as const){
   const initial=await issue('Посчитай 15% от 14000 рублей.');
   const opened=await post(initial);assert.equal(opened.statusCode,200,opened.body);
   const amended=nextTurn(initial,'А теперь 25% от той же суммы.'),edited=await post(amended);
   assert.equal(edited.statusCode,200,edited.body);
   const child=nextTurn(amended,'От результата вычти 500 рублей.');
   mode=policy;marked=amended.id;
   const reply=await post(child);
   assert.equal(reply.statusCode,409,reply.body);assert.equal(mode,null);assert.equal(marked,null);
   assert.equal(await count('SELECT count(*) AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[user,child.id]),0);
   for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
    assert.equal(await count('SELECT count(*) AS n FROM '+table+' WHERE user_id=$1 AND request_id=$2',[user,child.id]),0);
  }
 }finally{await server.close();}
});


test('finite monthly extra loan payments are hypothetical, replay their exact signed series, and reject a schedule continuing after payoff', async t=>{
 const user='synthetic-repeating-prepayment',seed=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const server=await createServer({...config,assistantProvider:fixtureProvider('test/recognition-monthly-extra'),
  analyzerNextEmails:[user+'@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());const actor={user,cookie,generation:seed.generation,server};
 const terms='Кредит: сумма 10000 рублей; ставка 0% годовых; срок 10 месяцев; схема аннуитетная; ';
 const series='досрочные платежи: по 500,50 рублей каждый месяц со 2-го по 4-й месяц включительно после обычного платежа уменьшить срок.';
 const snapshot=await financeHash(user);
 const before=[legacyCalls,mockCalls],full=await checkedLocal(terms+series,0,actor),c=full.reply.answer.calculation;
 assert.equal(full.reply.result.status,'ok');assert.equal(c.kind,'loan');
 assert.equal(c.totalPaidMinor,'1000000');assert.equal(c.interestMinor,'0');assert.equal(c.months,9);
 assert.deepEqual(c.rows.filter((row:{extraMinor:string})=>row.extraMinor!=='0').map((row:{month:number;extraMinor:string})=>[row.month,row.extraMinor]),[[2,'50050'],[3,'50050'],[4,'50050']]);
 assert.equal(c.rows.at(-1)?.paymentMinor,'49850');assert.deepEqual(c.unappliedPrepayments,[]);
 assert.deepEqual(full.artifacts.evidence.plan!.plan.outputs,[{ref:'calculator',output:'result.display'}]);
 assert.equal(full.reply.answer.proposal,undefined);
 const again=await route(server,full.requestBody,cookie);assert.equal(again.statusCode,200);assert.equal(again.json().result.replayed,true);
 assert.deepEqual(again.json().answer,full.reply.answer);
 const denied=await checkedLocal(terms+series.replace('500,50 рублей','10000 рублей'),0,actor);
 assert.equal(denied.reply.result.status,'unavailable');assert.equal(denied.reply.answer.calculation,undefined);
 assert.deepEqual(denied.artifacts.evidence.execution!.outputs[0]!.outputs[0]!.fact,{quality:'unavailable',reason:'calculator_unapplied_prepayment'});
 const ambiguous=await request(server,terms+series.replace('каждый месяц','регулярно'),cookie,seed.generation);
 const stopped=await route(server,ambiguous,cookie);
 assert.equal(stopped.statusCode,200,stopped.body);assert.equal(stopped.json().result.planDigest,null);
 assert.equal(stopped.json().answer.calculation,undefined);assert.equal(await reservations(ambiguous.id),0);
 const compare=(b:string)=>'Сравни два варианта кредита: первый вариант: '+terms+series.slice(0,-1)+'; второй вариант: '+b;
 const other=terms+series.replace('уменьшить срок','уменьшить платёж');
 const pair=await checkedLocal(compare(other),0,actor);assert.equal(pair.reply.result.status,'ok');
 assert.deepEqual(pair.artifacts.evidence.execution!.metrics,{invocations:2,materializations:0});
 assert.deepEqual(pair.reply.answer.report.sections.map((s:{calculation:{months:number}})=>s.calculation.months),[9,10]);
 for(const alt of [other.replace('500,50','500,49'),other.replace('10000 рублей','11000 рублей'),other.replace('4-й месяц','5-й месяц')]){
  const body=await request(server,compare(alt),cookie,seed.generation),deny=await route(server,body,cookie);
  assert.equal(deny.statusCode,200);assert.equal(deny.json().result.planDigest,null);assert.equal(deny.json().answer.report,undefined);
  assert.equal(await reservations(body.id),0);
 }
 assert.equal(await financeHash(user),snapshot);
 assert.deepEqual([legacyCalls,mockCalls],before);
});

test('one scoped synthetic expense-to-percentage request uses exact historical-period costs only as a current signed hypothetical base',async t=>{
  const user='causal-expense-percentage-fixture',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const localConfig={...config,assistantProvider:fixtureProvider('test/recognition-causal-expense-percentage'),
    analyzerNextEmails:[user+'@example.test']};
  const authority=syntheticRecognitionCalendar(localConfig.assistantProvider!);
  const readerOff=await createServer(localConfig,createRecognitionHttpTestRuntime());t.after(()=>readerOff.close());
  const exact=await seedSinglePurchaseMonth(user,authority,'01','all');
  await seedSinglePurchaseMonth(user,authority,'03','one');
  const closing=await seedSinglePurchaseMonth(user,authority,'05','all');
  const text=(period:string,rate='12,5%')=>'Рассчитай сумму расходов '+period+'; затем вычисли '+rate+' из результата: итог отчёта; только итог.';
  const fixtureFor=(body:Awaited<ReturnType<typeof request>>,calculation:'percentage'|'loan'='percentage',
    beforePublication?:()=>Promise<void>,serverConfig=localConfig)=>createServer(serverConfig,
    createRecognitionHttpTestRuntime(undefined,beforePublication,undefined,{expenseLoanFixture:{
      ...(calculation==='percentage'?{calculation}:{}),ownerId:user,chatId:body.chatId,chatEpoch:body.chatEpoch,
      generation:body.generation,requestId:body.id,sourceDigest:recognitionDigest(body.text),
    }}));
  const signature=async(id:string)=>(await pg.owner.query(
    'SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id])).rows[0]?.receipt;
  const shown=async(server:Awaited<ReturnType<typeof createServer>>,chatId:string)=>{
    const state=await call(server,'/finance/analyzer-state',{chatId},cookie);
    assert.equal(state.statusCode,200,state.body);
    return state.json().chats.find((row:{id:string})=>row.id===chatId)?.messages[0];
  };
  const nothing=async(id:string)=>{
    assert.equal(await messages(id),0);
    for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
      assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  };
  const before=await financeHash(user),providerBefore=[legacyCalls,mockCalls];
  const body=await request(readerOff,text('за январь 2024 года'),cookie,actor.generation);
  const fixture=await fixtureFor(body);t.after(()=>fixture.close());
  const wrongMode=await fixtureFor(body,'loan');t.after(()=>wrongMode.close());
  const foreign=await fixtureFor(body,'percentage',undefined,{...localConfig,analyzerNextEmails:['second@example.test']});
  t.after(()=>foreign.close());
  assert.equal((await route(foreign,body,foreignCookie)).statusCode,409);
  assert.equal((await route(wrongMode,body,cookie)).statusCode,409);
  await nothing(body.id);

  const reply=await route(fixture,body,cookie);
  assert.equal(reply.statusCode,200,reply.body);
  const positive=reply.json();
  assert.equal(positive.result.understandingCalls,0);
  const calculation=positive.answer.calculation;
  assert.equal(calculation.kind,'percentage');
  assert.equal(calculation.input.baseRubles,'1200.01');
  assert.equal(calculation.input.percent,'12.5');
  assert.ok(calculation.metrics.some((m:{value:string;unit:string})=>m.value==='15000'&&m.unit==='money'));
  assert.match(positive.answer.text,/От подтверждённого итога расходов/u);
  for(const k of ['analysis','query','report','proposal','operations'])assert.equal(positive.answer[k],undefined);
  assert.doesNotMatch(reply.body,/report\.total|Синтетическое содержимое выписки|statementFiles/u);
  const accepted=await signature(body.id);
  assert.deepEqual(accepted.calls,[]);
  assert.equal(accepted.result.expenseLoanFixture.version,'cashneuro-recognition-expense-percentage-window/1');
  assert.deepEqual(accepted.result.staged.execution.metrics,{invocations:2,materializations:1});
  assert.deepEqual(accepted.result.staged.execution.outputs.map((r:{id:string})=>r.id),['t2']);
  assert.deepEqual((await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',
    [user,body.id])).rows.map(r=>r.id),[exact.transactionId]);
  assert.deepEqual((await pg.owner.query('SELECT file_id AS id FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY file_id',
    [user,body.id])).rows.map(r=>r.id),exact.files);
  assert.deepEqual((await route(fixture,body,cookie)).json(),{...positive,result:{...positive.result,replayed:true}});
  assert.equal((await shown(fixture,body.chatId))?.recognitionDisplay.kind,'current_verified');
  assert.equal((await route(wrongMode,body,cookie)).statusCode,409);
  assert.equal((await route(readerOff,body,cookie)).statusCode,409);

  const authored=await request(readerOff,text('с 2024-01-01 по 2024-01-31','25%')
    .replace('затем вычисли','а после этого посчитай').replace('итог отчёта','сумма из отчёта'),cookie,actor.generation);
  const variant=await fixtureFor(authored);t.after(()=>variant.close());
  const other=await route(variant,authored,cookie);
  assert.equal(other.statusCode,200,other.body);
  assert.ok(other.json().answer.calculation.metrics.some((m:{value:string;unit:string})=>m.value==='30000'&&m.unit==='money'));

  for(const period of ['за март 2024 года','за апрель 2024 года']){
    const candidate=await request(readerOff,text(period),cookie,actor.generation);
    const testRuntime=await fixtureFor(candidate);t.after(()=>testRuntime.close());
    assert.equal((await route(testRuntime,candidate,cookie)).statusCode,409);
    await nothing(candidate.id);
  }
  const revoked=await request(readerOff,text('за май 2024 года'),cookie,actor.generation);
  let sawCommit=0;
  const lost=await fixtureFor(revoked,'percentage',async()=>{sawCommit++;authority.forget(closing.files[0]!);});
  t.after(()=>lost.close());
  assert.equal((await route(lost,revoked,cookie)).statusCode,409);
  assert.equal(sawCommit,1,'real local calculation finished, then signed source closed before C10');
  await nothing(revoked.id);

  authority.forget(exact.files[0]!);
  assert.equal((await route(fixture,body,cookie)).statusCode,409);
  assert.equal((await shown(fixture,body.chatId))?.recognitionDisplay.kind,'historical_unavailable');
  assert.equal((await route(variant,authored,cookie)).statusCode,409);
  assert.deepEqual(await signature(body.id),accepted,'old receipt remains signed but cannot reopen a denied source');
  for(const id of [body.id,authored.id])for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
    assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  assert.deepEqual([legacyCalls,mockCalls],providerBefore);
  assert.equal(await financeHash(user),before);
});

test('draft visible report percentage stages distinct authorized sections, and HTTP does not grant mixed publication',async t=>{
  const {proveVisibleExpensePercentageCandidate,visibleExpensePercentagePreflight}=await import('./recognition-visible-report-percentage-candidate.ts');
  const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
  const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
  const user='draft-visible-expense-percentage',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
  const localConfig={...config,assistantProvider:fixtureProvider('test/draft-visible-expense-percentage'),
    analyzerNextEmails:[user+'@example.test']};
  const authority=syntheticRecognitionCalendar(localConfig.assistantProvider!);
  const server=await createServer(localConfig,createRecognitionHttpTestRuntime());t.after(()=>server.close());
  const jan=await seedSinglePurchaseMonth(user,authority,'01','all');
  await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'03','one','-6700'));
  await within(user,db=>seedSyntheticPurchaseMonth(db,user,authority,'05','all','-250000'));
  const inspect=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
  assert.equal(inspect.rows.length,1);
  const sessionId=inspect.rows[0]!.id;
  const authorize=withNextPublicationSession(async db=>{
    const checked=nextPublicationSessionGuard(authorize,user);assert.ok(checked);await checked(db);
  },user,sessionId);
  const initial=await financeHash(user),calls=[legacyCalls,mockCalls],requestIds:string[]=[];
  const text=(first:string,second:string,index=1)=>'Рассчитай сумму расходов '+first+'; Подсчитай траты '+second+
    '; Процент от суммы: сумма из раздела '+index+': итог отчёта, процент 12,5%.';
  const j='за январь 2024 года',m='за март 2024 года',a='за апрель 2024 года',y='за май 2024 года';
  const guarded=async(original:string)=>{
    const body=await request(server,original,cookie,actor.generation);requestIds.push(body.id);
    let result:Awaited<ReturnType<NonNullable<ReturnType<typeof visibleExpensePercentagePreflight>>['inspect']>>|undefined;
    const stop=new Error('DRAFT_C26_OBSERVED_WITHOUT_PUBLICATION');
    // Real application store/lease and authenticated synthetic database session.
    // Callback never receives or calls an ersatz C10 publication implementation.
    await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,localConfig.assistantProvider!,randomBytes(32),
      authorize,{certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
        const work=recognitionWorkBudget(performance.now()+20_000);
        const issued=await context.readRecognitionExtraction(work);assert.equal(issued.status,'issued');
        const candidate=proveVisibleExpensePercentageCandidate(issued.source,context.basis,work);assert.ok(candidate);
        const phase=visibleExpensePercentagePreflight(candidate,issued.source,context);assert.ok(phase);
        result=await phase.inspect(work);
        throw stop;
      }),error=>error===stop);
    assert.ok(result);return result;
  };
  const full=await guarded(text(j,y));
  assert.equal(full.observed.status,'ok');
  assert.deepEqual(full.observed.metrics,{invocations:3,materializations:1});
  assert.deepEqual(full.observed.outputs.map(row=>row.id),['t1','t2','t3']);
  assert.deepEqual(full.observed.outputs.map(row=>row.outputs[0]!.fact.quality),['exact','exact','exact']);
  assert.deepEqual(full.causalFiles,jan.files);

  for(const [second,quality] of [[m,'partial'],[a,'unavailable']] as const){
    const sameSource=await guarded(text(second,j,2)),[other,selected,percent]=sameSource.observed.outputs.map(row=>row.outputs[0]!.fact);
    assert.equal(sameSource.observed.status,'partial');
    assert.deepEqual(sameSource.observed.metrics,{invocations:3,materializations:1});
    assert.equal(other!.quality,quality);
    if(other!.quality==='partial')assert.equal(other!.value,'6700');
    else assert.equal('value' in other!,false);
    assert.ok(selected?.quality==='exact'&&selected.value==='120001'&&selected.producer==='t2');
    assert.ok(percent?.quality==='exact'&&!percent.referenceEligible&&percent.producer==='t3');
    const calculation=percent.value as {input:{baseRubles:string};metrics:{metricId:string;value:string}[]};
    assert.equal(calculation.input.baseRubles,'1200.01');
    assert.equal(calculation.metrics.find(row=>row.metricId==='share')!.value,'15000');
    assert.deepEqual(percent.provenance.sourceReceipts,[recognitionDigest(selected)]);
    assert.deepEqual(sameSource.causalFiles,jan.files);
  }
  const runDenied=async(original:string)=>{
    const refusal=await guarded(original),[source,sibling,child]=refusal.observed.outputs.map(row=>row.outputs[0]!.fact);
    assert.equal(refusal.observed.status,'partial');
    assert.deepEqual(refusal.observed.metrics,{invocations:2,materializations:0});
    assert.notEqual(source!.quality,'exact');
    assert.equal(sibling!.quality,'exact');
    assert.deepEqual(child,{quality:'unavailable',reason:'dependency_unavailable'});
    assert.deepEqual(refusal.causalFiles,[]);
  };
  await runDenied(text(m,j)); // Never borrow the exact sibling's 1 200,01 ₽.
  const unmounted=await request(server,text(j,y),cookie,actor.generation);
  const normal=await route(server,unmounted,cookie);
  assert.equal(normal.statusCode,200,normal.body);
  assert.equal(normal.json().result.planDigest,null);
  assert.equal(normal.json().answer.report,undefined);
  assert.equal(normal.json().answer.calculation,undefined);
  assert.equal(normal.json().result.understandingCalls,0);
  authority.forget(jan.files[0]!);
  await runDenied(text(j,y));
  assert.equal(await financeHash(user),initial);
  assert.deepEqual([legacyCalls,mockCalls],calls);
  for(const id of requestIds){
    assert.equal(await messages(id),0,'preflight must not persist a mixed result');
    for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
      assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  }
});

test('grouped-period edit preserves the authenticated dimension, recomputes only the requested window and revokes safely',async t=>{
 const user='grouped-ledger-period-edit',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/grouped-ledger-period-edit'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const enabled={writeGroupedLedgerPeriodEdit:true} as const;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,enabled));
 const off=await createServer(realm,createRecognitionHttpTestRuntime());
 const outsider=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,enabled));
 t.after(()=>Promise.all([server.close(),off.close(),outsider.close()]).then(()=>undefined));
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{...enabled,writeLoanTermsClarification:true}),
  /ANALYZER_RECOGNITION_TEST_CONFIGURATION_DENIED/u);
 const data=await within(user,async db=>{
  const jan=await seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
    {amountMinor:'-120001',kind:'purchase',role:'expense',merchantText:'Январская мастерская'},
    {amountMinor:'450000',kind:'transfer_in',role:'income',merchantText:'Январский доход'},
  ]);
  const mar=await seedSyntheticMetricStatementMonth(db,user,authority,'03','all',[
    {amountMinor:'-30007',kind:'purchase',role:'expense',merchantText:'Мартовская керамика'},
    {amountMinor:'100093',kind:'transfer_in',role:'income',merchantText:'Мартовский доход'},
  ]);
  await seedSyntheticMetricStatementMonth(db,user,authority,'05','one',[
    {amountMinor:'-6700',kind:'purchase',role:'expense',merchantText:'Майская покупка'},
  ]);
  const categories=[{id:randomUUID(),label:'Синтетический январский проезд'},{id:randomUUID(),label:'Синтетическая мартовская керамика'}];
  for(const [i,s] of [jan,mar].entries()){
   const c=categories[i]!;
   await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[user,c.id,c.label]);
   const w=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id:s.transactionIds[0]!,patch:{categoryId:c.id,subcategoryId:null}}});
  }
  return {jan,mar,categories};
 });
 const zeroFiles=await seedEmptyCoverage('2024-06-01','2024-06-30',true,user);
 const before=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 const january='Расходы по категориям за январь 2024 года',target='А теперь за март 2024 года';
 const send=async(body:Awaited<ReturnType<typeof request>>,instance=server)=>{
  seen.push(body.id);const r=await route(instance,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const open=async(text=january,instance=server)=>{
  const body=await request(instance,text,cookie,actor.generation),reply=await send(body,instance);
  assert.equal(reply.result.status,'ok',reply.answer.text);return {body,reply};
 };
 const head=await open();
 assert.deepEqual(head.reply.answer.categoryGroups.groups,[{label:data.categories[0]!.label,amountMinor:'120001'}]);
 const step=nextTurn(head.body,target),fresh=await send(step);
 assert.equal(fresh.result.status,'ok');assert.equal(fresh.result.understandingCalls,0);
 assert.equal(fresh.answer.categoryGroups.totalMinor,'30007');
 assert.deepEqual(fresh.answer.categoryGroups.groups,[{label:data.categories[1]!.label,amountMinor:'30007'}]);
 assert.deepEqual(fresh.answer.query.filter,{from:'2024-03-01',through:'2024-03-31'});
 assert.equal(fresh.answer.followUp,true);assert.equal(fresh.answer.query.grouping,'category');
 assert.equal(fresh.answer.result,undefined);assert.equal(fresh.answer.proposal,undefined);
 const plan=observedStages.get(step.id)?.find(row=>row.stage==='compiled_plan');
 assert.ok(plan,'isolated verified plan observed');
 const deps=async(table:'analyzer_dependency'|'analyzer_statement_dependency',id:string)=>{
  const column=table==='analyzer_dependency'?'transaction_id':'file_id';
  return (await pg.owner.query('SELECT '+column+' AS id FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2 ORDER BY '+column,
   [user,id])).rows.map(r=>r.id as string);
 };
 assert.deepEqual(await deps('analyzer_statement_dependency',step.id),data.mar.files);
 // Invalidation covers all observed target-window dependencies, while
 // the financial count includes only the selected expense contributor.
 assert.deepEqual(await deps('analyzer_dependency',step.id),[...data.mar.transactionIds].sort());
 assert.equal(fresh.answer.analysis.count,1);
 for(const id of [...data.jan.files,...data.mar.files,...data.jan.transactionIds,...data.mar.transactionIds,...data.categories.map(g=>g.id)])
  assert.ok(!JSON.stringify(fresh.answer).includes(id));
 assert.deepEqual((await send(step)).answer,fresh.answer);
 assert.equal((await route(off,step,cookie)).statusCode,409);
 assert.equal((await route(outsider,step,foreignCookie)).statusCode,409);
 assert.equal((await call(outsider,'/finance/analyzer-state',{chatId:head.body.chatId},foreignCookie)).statusCode,404);
 const shown=async()=>{
  const state=await call(server,'/finance/analyzer-state',{chatId:step.chatId},cookie);
  assert.equal(state.statusCode,200,state.body);
  return state.json().chats.find((row:{id:string})=>row.id===step.chatId)?.messages.find((m:{id:string})=>m.id===step.id);
 };
 assert.equal((await shown())?.recognitionDisplay.kind,'current_verified');
 assert.deepEqual((await shown())?.answer,fresh.answer);

 const incomes=await open('Покажи доходы по магазинам за январь 2024 года');
 const incomeStep=nextTurn(incomes.body,'А теперь пересчитай с 2024-03-01 по 2024-03-31');
 const nextIncome=await send(incomeStep);
 assert.equal(nextIncome.result.status,'ok');assert.equal(nextIncome.answer.query.metric,'income');
 assert.equal(nextIncome.answer.query.grouping,'merchant');assert.equal(nextIncome.answer.categoryGroups,undefined);
 assert.deepEqual(nextIncome.answer.merchantGroups.groups,[{label:'Мартовский доход',amountMinor:'100093'}]);
 const noChain=await send(nextTurn(incomeStep,'А теперь за июнь 2024 года'));
 assert.equal(noChain.result.planDigest,null);assert.equal(noChain.answer.merchantGroups,undefined);
 assert.equal((await route(server,incomeStep,cookie)).statusCode,409,'same ID is not a historical grouped disclosure');


 for(const [q,status] of [['А теперь за май 2024 года','partial'],['А теперь за апрель 2024 года','unavailable']] as const){
  const p=await open(),res=await send(nextTurn(p.body,q));
  assert.equal(res.result.status,status);
  if(status==='partial'){assert.equal(res.answer.categoryGroups.totalMinor,'6700');assert.match(res.answer.text,/Полнота выписок/u);}
  else{assert.equal(res.answer.categoryGroups,undefined);assert.equal(res.answer.analysis,undefined);assert.match(res.answer.text,/Неизвестный итог не заменён нулём/u);}
 }
 const zeros=await open(),zeroStep=nextTurn(zeros.body,'А теперь за июнь 2024 года'),zero=await send(zeroStep);
 assert.equal(zero.result.status,'ok');assert.equal(zero.answer.categoryGroups.sourceCoverage,'reconciled');
 assert.equal(zero.answer.categoryGroups.totalMinor,'0');assert.deepEqual(zero.answer.categoryGroups.groups,[]);
 assert.deepEqual(await deps('analyzer_statement_dependency',zeroStep.id),zeroFiles);
 assert.deepEqual(await deps('analyzer_dependency',zeroStep.id),[]);
 const incomplete=await request(server,'Расходы по категориям за май 2024 года',cookie,actor.generation);
 assert.equal((await send(incomplete)).result.status,'partial');
 const deniedIncomplete=await send(nextTurn(incomplete,target));
 assert.equal(deniedIncomplete.result.planDigest,null);assert.equal(deniedIncomplete.answer.categoryGroups,undefined);
 const disabled=await open(january,off);
 const rejected=await send(nextTurn(disabled.body,target),off);
 assert.equal(rejected.result.planDigest,null);assert.equal(rejected.answer.categoryGroups,undefined);
 for(const q of ['А теперь с 1 по 14 марта','А теперь за март и май 2024 года','А теперь за март 2024 года по Т-Банку','А теперь за январь 2024 года']){
  const p=await open(),bad=await send(nextTurn(p.body,q));
  assert.equal(bad.result.planDigest,null,q);assert.equal(bad.answer.categoryGroups,undefined,q);
 }
 const p=await open(),pending=nextTurn(p.body,target);
 let attempted=0;
 const race=await createServer(realm,createRecognitionHttpTestRuntime(undefined,async()=>{attempted++;authority.forget(data.jan.files[0]!);},undefined,enabled));
 t.after(()=>race.close());
 const denied=await route(race,pending,cookie);
 assert.equal(denied.statusCode,409,denied.body);assert.equal(attempted,1);
 assert.equal(await messages(pending.id),0);assert.deepEqual(await deps('analyzer_statement_dependency',pending.id),[]);
 assert.equal((await route(server,step,cookie)).statusCode,409);
 assert.equal((await shown())?.recognitionDisplay.kind,'historical_unavailable');
 for(const id of new Set([...seen,pending.id]))for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('grouped-period edit short civil months keep only the current signed grouping and use the new as-of month',async t=>{
 const user='grouped-ledger-short-period',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/grouped-ledger-short-period'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const enabled={writeGroupedLedgerPeriodEdit:true} as const;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,enabled));
 const off=await createServer(realm,createRecognitionHttpTestRuntime());
 const outsider=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,enabled));
 t.after(()=>Promise.all([server.close(),off.close(),outsider.close()]).then(()=>undefined));
 // Test expectations come from the DB civil clock via independently built
 // Gregorian boundaries, rather than asking the production target binder.
 const now=(await pg.owner.query<{at:Date}>('SELECT clock_timestamp() AS at')).rows[0]!.at;
 const {currentDate}=profileCalendar(now,'Europe/Moscow');
 const y=Number(currentDate.slice(0,4)),m=Number(currentDate.slice(5,7))-1;
 const months=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
 const window=(delta:number)=>{
  const from=new Date(Date.UTC(y,m+delta,1));
  const day=(n:number)=>new Date(Date.UTC(y,m+delta,n)).toISOString().slice(0,10);
  const filter={from:day(1),through:new Date(Date.UTC(y,m+delta+1,0)).toISOString().slice(0,10)};
  return {filter,day:day(15),word:months[from.getUTCMonth()]!,year:from.getUTCFullYear()};
 };
 const past=window(-25),named=window(-3),previous=window(-1),sameName=window(-12),partial=window(-2),missing=window(-4);
 const data=await within(user,async db=>{
  for(const name of ['Основной синтетический счёт','Пустой синтетический счёт']){
   const w=await financeView(db,user);
   await acceptAccount(db,user,importEpoch(w),{id:randomUUID(),bankId:'tbank',systemName:name,type:'bank_account'});
  }
  const seed=(w:typeof past,signed:'one'|'all',amountMinor:string,merchantText:string)=>seedSyntheticMetricStatementWindow(db,user,authority,
   {...w.filter,day:w.day},signed,[{amountMinor,kind:amountMinor.startsWith('-')?'purchase':'transfer_in',
     role:amountMinor.startsWith('-')?'expense':'income',merchantText}]);
  const root=await seedSyntheticMetricStatementWindow(db,user,authority,{...past.filter,day:past.day},'all',[
   {amountMinor:'-90001',kind:'purchase',role:'expense',merchantText:'Старая категория'},
   {amountMinor:'50001',kind:'transfer_in',role:'income',merchantText:'Старый доход'},
  ]);
  const newCategory=await seed(named,'all','-14003','Новая категория');
  await seed(previous,'all','23009','Новый доход');
  await seed(sameName,'all','-34007','Прошлогодний расход');
  await seed(partial,'one','-45005','Наблюдаемый расход');
  const categoryId=randomUUID();
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,'Новая синтетическая категория','expense')",[user,categoryId]);
  const w=await financeView(db,user);
  await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
   intent:{kind:'operation',id:newCategory.transactionId,patch:{categoryId,subcategoryId:null}}});
  return {root,newCategory,categoryId};
 });
 const before=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 const send=async(body:Awaited<ReturnType<typeof request>>,instance=server)=>{
  seen.push(body.id);const r=await route(instance,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const opening=async(grouping:'category'|'merchant'='category',instance=server)=>{
  const phrase=grouping==='category'?'Расходы по категориям':'Покажи доходы по магазинам';
  const body=await request(instance,phrase+' за '+past.word+' '+past.year+' года',cookie,actor.generation);
  const reply=await send(body,instance);
  assert.equal(reply.result.status,'ok',reply.answer.text);
  return body;
 };
 const month=(w:typeof named)=>'А теперь за '+w.word;
 const initial=await opening(),step=nextTurn(initial,month(named)),choice=await send(step);
 assert.equal(choice.result.status,'ok');assert.equal(choice.result.understandingCalls,0);
 assert.equal(choice.answer.query.metric,'expenses');assert.equal(choice.answer.query.grouping,'category');
 assert.deepEqual(choice.answer.query.filter,named.filter);
 assert.deepEqual(choice.answer.categoryGroups.groups,[{label:'Новая синтетическая категория',amountMinor:'14003'}]);
 for(const id of [...data.root.files,...data.newCategory.files,...data.newCategory.transactionIds,data.categoryId])
  assert.ok(!JSON.stringify(choice.answer).includes(id));
 assert.deepEqual((await send(step)).answer,choice.answer);
 const reload=async()=>{
  const r=await call(server,'/finance/analyzer-state',{chatId:step.chatId},cookie);assert.equal(r.statusCode,200,r.body);
  return r.json().chats.find((row:{id:string})=>row.id===step.chatId)?.messages.find((row:{id:string})=>row.id===step.id);
 };
 assert.equal((await reload())?.recognitionDisplay.kind,'current_verified');
 assert.deepEqual((await reload())?.answer,choice.answer);
 const relative=await send(nextTurn(await opening('merchant'),'А теперь за прошлый месяц'));
 assert.equal(relative.result.status,'ok');assert.equal(relative.answer.query.metric,'income');
 assert.deepEqual(relative.answer.query.filter,previous.filter);
 assert.deepEqual(relative.answer.merchantGroups.groups,[{label:'Новый доход',amountMinor:'23009'}]);
 const lastAnnual=await send(nextTurn(await opening(),month(sameName)+' '+sameName.year+' года'));
 assert.equal(lastAnnual.result.status,'ok');assert.deepEqual(lastAnnual.answer.query.filter,sameName.filter);
 assert.equal(lastAnnual.answer.categoryGroups.totalMinor,'34007');
 const some=await send(nextTurn(await opening(),month(partial)));
 assert.equal(some.result.status,'partial');assert.equal(some.answer.categoryGroups.totalMinor,'45005');
 assert.match(some.answer.text,/Полнота выписок/u);
 const none=await send(nextTurn(await opening(),month(missing)));
 assert.equal(none.result.status,'unavailable');assert.equal(none.answer.categoryGroups,undefined);
 assert.match(none.answer.text,/Неизвестный итог не заменён нулём/u);
 for(const q of [month(named)+' и '+previous.word,month(named)+', сравни с '+previous.word,
  month(named)+'; посчитай кредит',month(named)+' по Т-Банку','А теперь с 1 по 14 сентября',
  month(sameName),month(sameName)+' '+y+' года',month(past)+' '+past.year+' года']){
  const bad=await send(nextTurn(await opening(),q));
  assert.equal(bad.result.planDigest,null,q);assert.equal(bad.answer.categoryGroups,undefined,q);
 }
 const noChain=await send(nextTurn(step,month(previous)));
 assert.equal(noChain.result.planDigest,null);assert.equal(noChain.answer.categoryGroups,undefined);
 const disabled=await send(nextTurn(await opening('category',off),month(named)),off);
 assert.equal(disabled.result.planDigest,null);assert.equal(disabled.answer.categoryGroups,undefined);
 assert.equal((await route(outsider,step,foreignCookie)).statusCode,409);
 assert.equal((await call(outsider,'/finance/analyzer-state',{chatId:step.chatId},foreignCookie)).statusCode,404);
 const revocable=nextTurn(await opening(),month(named)),signed=await send(revocable);
 assert.equal(signed.result.status,'ok');
 authority.forget(data.root.files[0]!);
 assert.equal((await route(server,revocable,cookie)).statusCode,409);
 assert.equal((await reload())?.recognitionDisplay.kind,'historical_unavailable');
 for(const id of new Set(seen))for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('grouped-period edit direct relative month equals the conjoined marker and requires a live grouped source',async t=>{
 const user='grouped-ledger-direct-relative',actor=await seedHttpActor(user,undefined,true,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/grouped-ledger-direct-relative'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const enabled={writeGroupedLedgerPeriodEdit:true} as const;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,enabled));
 const off=await createServer(realm,createRecognitionHttpTestRuntime());
 const outsider=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime(undefined,undefined,undefined,enabled));
 t.after(()=>Promise.all([server.close(),off.close(),outsider.close()]).then(()=>undefined));
 const now=(await pg.owner.query<{at:Date}>('SELECT clock_timestamp() AS at')).rows[0]!.at;
 const {currentDate}=profileCalendar(now,'Europe/Moscow');
 const y=Number(currentDate.slice(0,4)),m=Number(currentDate.slice(5,7))-1;
 const names=['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];
 const bound=(offset:number)=>{
  const at=new Date(Date.UTC(y,m+offset,1));
  const day=(n:number)=>new Date(Date.UTC(y,m+offset,n)).toISOString().slice(0,10);
  return {filter:{from:day(1),through:new Date(Date.UTC(y,m+offset+1,0)).toISOString().slice(0,10)},day:day(15),
   name:names[at.getUTCMonth()]!,year:at.getUTCFullYear()};
 };
 // Separate synthetic case so repeat/denial coverage uses this case's
 // ordinary endpoint/IP budget without changing the product cap.
 const original=bound(-25),previous=bound(-1),partial=bound(-3);
 const seed=await within(user,async db=>{
  for(const name of ['Основной синтетический счёт','Пустой синтетический счёт']){
   const w=await financeView(db,user);
   await acceptAccount(db,user,importEpoch(w),{id:randomUUID(),bankId:'tbank',systemName:name,type:'bank_account'});
  }
  const add=(w:typeof original,signed:'all'|'one',amountMinor:string,merchantText:string)=>seedSyntheticMetricStatementWindow(db,user,authority,
   {...w.filter,day:w.day},signed,[{amountMinor,kind:'transfer_in',role:'income',merchantText}]);
  const root=await add(original,'all','50001','Отчёт за исходный период');
  await add(partial,'one','99001','Отчёт без полного подтверждения');
  const target=await add(previous,'all','23009','Новый доход за прошлый месяц');
  return {root,target};
 });
 const before=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 const send=async(body:Awaited<ReturnType<typeof request>>,instance=server)=>{
  seen.push(body.id);const r=await route(instance,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const phrase=(window:typeof original,grouped=true)=>(grouped?'Покажи доходы по магазинам':'Доходы')+' за '+window.name+' '+window.year+' года';
 const open=async(text=phrase(original),instance=server,status='ok')=>{
  const body=await request(instance,text,cookie,actor.generation),reply=await send(body,instance);
  assert.equal(reply.result.status,status,reply.answer.text);return body;
 };
 const direct='Теперь за прошлый месяц';
 const reference=await send(nextTurn(await open(),'А теперь за прошлый месяц'));
 assert.equal(reference.result.status,'ok');assert.equal(reference.answer.query.metric,'income');
 const step=nextTurn(await open(),direct),fresh=await send(step);
 assert.equal(fresh.result.status,'ok');assert.equal(fresh.result.understandingCalls,0);
 assert.deepEqual(fresh.answer.query,reference.answer.query);assert.deepEqual(fresh.answer.query.filter,previous.filter);
 assert.deepEqual(fresh.answer.merchantGroups,reference.answer.merchantGroups);
 assert.deepEqual(fresh.answer.merchantGroups.groups,[{label:'Новый доход за прошлый месяц',amountMinor:'23009'}]);
 assert.equal(fresh.answer.text,reference.answer.text);
 for(const id of [...seed.root.files,...seed.target.files,...seed.target.transactionIds])assert.ok(!JSON.stringify(fresh.answer).includes(id));
 assert.deepEqual((await send(step)).answer,fresh.answer);
 const reload=async()=>{
  const r=await call(server,'/finance/analyzer-state',{chatId:step.chatId},cookie);assert.equal(r.statusCode,200,r.body);
  return r.json().chats.find((row:{id:string})=>row.id===step.chatId)?.messages.find((row:{id:string})=>row.id===step.id);
 };
 assert.equal((await reload())?.recognitionDisplay.kind,'current_verified');
 assert.deepEqual((await reload())?.answer,fresh.answer);
 const foreign=await route(outsider,step,foreignCookie);assert.equal(foreign.statusCode,409);
 assert.doesNotMatch(foreign.body,/Новый доход/u);
 assert.equal((await call(outsider,'/finance/analyzer-state',{chatId:step.chatId},foreignCookie)).statusCode,404);
 const noCalculation=(reply:{result:{planDigest:string|null};answer:Record<string,unknown>},description:string)=>{
  assert.equal(reply.result.planDigest,null,description);assert.equal(reply.answer.merchantGroups,undefined,description);
  assert.equal(reply.answer.analysis,undefined,description);
 };
 noCalculation(await send(await request(server,direct,cookie,actor.generation)),'no current head');
 noCalculation(await send(nextTurn(await open(phrase(original,false)),direct)),'scalar head');
 noCalculation(await send(nextTurn(await open(phrase(partial),server,'partial'),direct)),'partial head');
 noCalculation(await send(nextTurn(await open(phrase(original),off),direct),off),'default-off');
 for(const q of ['За прошлый месяц','Теперь за прошлую неделю','Теперь за этот месяц','Теперь за сентябрь',
  direct+' по Т-Банку',direct+' или за октябрь',direct+', сравни с октябрём',direct+'; посчитай кредит']){
  noCalculation(await send(nextTurn(await open(),q)),q);
 }
 authority.forget(seed.root.files[0]!);
 assert.equal((await route(server,step,cookie)).statusCode,409);
 const stale=await reload();assert.equal(stale?.recognitionDisplay.kind,'historical_unavailable');
 assert.doesNotMatch(JSON.stringify(stale),/Новый доход/u);
 for(const id of new Set(seen))for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft grouped original period return recomputes only from a live signed origin and single edit, without publication',async t=>{
 const {inspectDraftGroupedReturn,draftGroupedReturnVersion}=await import('./recognition-grouped-original-period-return-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-grouped-original-return',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-grouped-original-return'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const flags={writeGroupedLedgerPeriodEdit:true} as const;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,flags));
 t.after(()=>server.close());
 const fixture=await within(user,async db=>{
  const seed=(month:'01'|'03'|'05',signed:'one'|'all',amountMinor:string,merchantText:string)=>
   seedSyntheticMetricStatementMonth(db,user,authority,month,signed,[{kind:'transfer_in',role:'income',amountMinor,merchantText}]);
  const january=await seed('01','all','12345','Исходный продавец');
  const march=await seed('03','all','67890','Другой продавец');
  await seed('05','one','11111','Неполная выписка');
  const second=async(month:'07'|'08',amountMinor:string)=>seedSyntheticMetricStatementWindow(db,user,authority,
   {from:'2024-'+month+'-01',through:'2024-'+month+'-31',day:'2024-'+month+'-15'},'all',
   [{kind:'transfer_in',role:'income',amountMinor,merchantText:'Летняя группа '+month}]);
  const july=await second('07','13456'),august=await second('08','98765');
  return {january,march,july,august};
 });
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
 assert.equal(sessions.rows.length,1);
 const authorize=withNextPublicationSession(async db=>{
  const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);
 },user,sessions.rows[0]!.id);
 const original='Вернись к исходному периоду',finance=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 const send=async(body:Awaited<ReturnType<typeof request>>)=>{
  seen.push(body.id);const r=await route(server,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const chain=async(a:string,b:string,quality:'ok'|'partial'='ok')=>{
  const first=await request(server,'Доходы по магазинам за '+a+' 2024 года',cookie,actor.generation);
  const opened=await send(first);assert.equal(opened.result.status,'ok');
  const second=nextTurn(first,'А теперь за '+b+' 2024 года'),edited=await send(second);
  assert.equal(edited.result.status,quality,edited.answer.text);
  assert.equal(edited.answer.query.grouping,'merchant');
  return {first,second,opened,edited};
 };
 type Evidence=Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof inspectDraftGroupedReturn>>>['verifyFreshSource']>>;
 const probe=async(body:Awaited<ReturnType<typeof request>>,lateFile?:string):Promise<Evidence>=>{
  seen.push(body.id);const stop=Error('DRAFT_C33_NO_PUBLICATION');let evidence:Evidence=null;
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,realm.wrappingKey,
   authorize,{...flags,certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const budget=recognitionWorkBudget(performance.now()+18_000),source=await context.readRecognitionExtraction(budget);
    assert.equal(source.status,'issued');
    const step=await inspectDraftGroupedReturn(source.source,context,realm.wrappingKey,realm.assistantProvider!,budget);
    if(step){
     assert.equal(step.metrics.invocations,1);assert.equal(step.metrics.materializations,0);
     assert.equal(await inspectDraftGroupedReturn(source.source,{...context,basis:{...context.basis,ownerId:'second'}},
      realm.wrappingKey,realm.assistantProvider!,budget),null);
     if(lateFile)authority.forget(lateFile);
     evidence=await step.verifyFreshSource();
    }else if(lateFile)assert.fail('the late revocation requires a proved fresh ledger step');
    throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);return evidence;
 };
 const active=await chain('январь','март');
 assert.equal(active.opened.answer.merchantGroups.totalMinor,'12345');
 assert.equal(active.edited.answer.merchantGroups.totalMinor,'67890');
 const exact=await probe(nextTurn(active.second,original));
 assert.deepEqual(exact,{version:draftGroupedReturnVersion,status:'recomputed_preflight_only',
  period:{start:'2024-01-01',end:'2024-02-01'},editedPeriod:{start:'2024-03-01',end:'2024-04-01'},metric:'income',dimension:'merchant',
  totalDigest:recognitionDigest('12345'),groupsDigest:recognitionDigest([{label:'Исходный продавец',amountMinor:'12345'}]),statementCount:2});
 // A diagnostic intentionally does not commit its request lease. Use
 // independent real dialogues rather than altering an in-flight lease.
 const ambiguous=await chain('январь','март');
 assert.equal(await probe(nextTurn(ambiguous.second,'Вернись к предыдущему периоду')),null);
 const noEdit=await request(server,original,cookie,actor.generation);assert.equal(await probe(noEdit),null);
 const partial=await chain('январь','май','partial');
 assert.equal(await probe(nextTurn(partial.second,original)),null);
 // The first-party HTTP transport purposely has no third-turn return grant.
 const current=await chain('январь','март');
 const turn=nextTurn(current.second,original),ordinary=await send(turn);
 assert.equal(ordinary.result.planDigest,null);assert.equal(ordinary.result.understandingCalls,0);
 assert.equal(ordinary.answer.merchantGroups,undefined);assert.equal(ordinary.answer.analysis,undefined);
 assert.doesNotMatch(ordinary.answer.text,/Исходный продавец|123,45 ₽/u);
 assert.ok((await route(server,turn,foreignCookie)).statusCode!==200);
 assert.equal(await probe(nextTurn(turn,original)),null,'no history search from the new current planless turn');
 const originRevoked=await chain('январь','март');
 assert.equal(await probe(nextTurn(originRevoked.second,original),fixture.january.files[0]!),null);
 const targetRevoked=await chain('июль','август');
 assert.equal(await probe(nextTurn(targetRevoked.second,original),fixture.august.files[0]!),null);
 for(const id of new Set(seen))for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 assert.equal(await financeHash(user),finance);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft grouped-return finalization consumes only one live run and reopens its signed ancestry',async t=>{
 const {prepareDraftGroupedReturnFinalization,takeDraftGroupedReturnFinalization,draftGroupedReturnFinalizationVersion}=await import('./recognition-grouped-original-period-return-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-grouped-return-finalization',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-grouped-return-finalization'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const flags={writeGroupedLedgerPeriodEdit:true} as const;
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages,flags));
 t.after(()=>server.close());
 const fixture=await within(user,async db=>{
  const seed=(month:'01'|'03'|'05',amountMinor:string,merchantText:string)=>
   seedSyntheticMetricStatementMonth(db,user,authority,month,'all',[{kind:'transfer_in',role:'income',amountMinor,merchantText}]);
  return {original:await seed('01','14141','Первый продавец'),edited:await seed('03','29292','Другой продавец'),
   alternate:await seed('05','30303','Отдельный продавец')};
 });
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
 assert.equal(sessions.rows.length,1);
 const session=sessions.rows[0]!.id;
 const authorize=withNextPublicationSession(async db=>{
  const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);
 },user,session);
 const turnText='Пересчитай за первоначальный период';
 const seen:string[]=[],providers=[legacyCalls,mockCalls],finance=await financeHash(user);
 type Body=Awaited<ReturnType<typeof request>>;
 const send=async(body:Body)=>{
  seen.push(body.id);const r=await route(server,body,cookie);assert.equal(r.statusCode,200,r.body);return r.json();
 };
 const chain=async(a='январь',b='март',original='14141',edit='29292')=>{
  const first=await request(server,'Доходы по магазинам за '+a+' 2024 года',cookie,actor.generation);
  const root=await send(first);assert.equal(root.result.status,'ok');assert.equal(root.answer.merchantGroups.totalMinor,original);
  const second=nextTurn(first,'А теперь за '+b+' 2024 года');
  const changed=await send(second);assert.equal(changed.result.status,'ok');assert.equal(changed.answer.merchantGroups.totalMinor,edit);
  return second;
 };
 type Context=Parameters<typeof prepareDraftGroupedReturnFinalization>[1];
 type Source=Parameters<typeof prepareDraftGroupedReturnFinalization>[0];
 type Work=Parameters<typeof prepareDraftGroupedReturnFinalization>[4];
 const enter=async(body:Body,use:(source:Source,context:Context,work:Work,expireWork:()=>void)=>Promise<void>)=>{
  seen.push(body.id);const stop=Error('DRAFT_C34_NO_PUBLICATION');
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,realm.wrappingKey,authorize,
   {...flags,certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    // Controlled budget time only, not a stored session, signed calendar,
    // PostgreSQL wall time, or a relaxed production deadline.
    let now=0;const work=recognitionWorkBudget(1000,()=>now),source=await context.readRecognitionExtraction(work);
    assert.equal(source.status,'issued');await use(source.source,context,work,()=>{now=1000;});throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);
 };
 const prep=(source:Source,context:Context,work:Work)=>prepareDraftGroupedReturnFinalization(source,context,realm.wrappingKey,realm.assistantProvider!,work);
 const explicit=nextTurn(await chain(),turnText),other=nextTurn(await chain('май','март','30303'),turnText);
 assert.ok((await route(server,explicit,foreignCookie)).statusCode!==200);
 await enter(explicit,async(source,context,work)=>{
  const ready=await prep(source,context,work);assert.ok(ready);
  assert.equal(ready.metrics.invocations,1);assert.equal(ready.metrics.materializations,0);
  assert.equal(await prep(source,context,work),null,'same source cannot obtain a second preparation');
  assert.equal(await takeDraftGroupedReturnFinalization(structuredClone(ready),source,context),null);
  await enter(other,async(otherSource,otherContext,otherWork)=>{
   assert.equal(otherSource.frame.sourceDigest,source.frame.sourceDigest,'identical explicit words, distinct genuine run and chat');
   assert.notEqual(otherSource.frame.requestId,source.frame.requestId);
   const alternate=await prep(otherSource,otherContext,otherWork);assert.ok(alternate);
   assert.equal(await takeDraftGroupedReturnFinalization(ready,otherSource,otherContext),null);
   assert.equal(await takeDraftGroupedReturnFinalization(ready,source,otherContext),null);
   const own=await takeDraftGroupedReturnFinalization(alternate,otherSource,otherContext);
   assert.equal(own?.evidence.totalDigest,recognitionDigest('30303'));
  });
  const read=()=>takeDraftGroupedReturnFinalization(ready,source,context);
  const [first,second]=await Promise.all([read(),read()]);
  assert.equal(second,null,'concurrent second consumption refused before I/O');
  assert.equal(first?.version,draftGroupedReturnFinalizationVersion);assert.equal(first?.status,'authorized_preflight_only');
  assert.deepEqual(first?.evidence.period,{start:'2024-01-01',end:'2024-02-01'});
  assert.equal(first?.evidence.totalDigest,recognitionDigest('14141'));
  assert.equal(first?.evidence.groupsDigest,recognitionDigest([{label:'Первый продавец',amountMinor:'14141'}]));
  assert.match(first?.receiptDigest??'',/^[a-f0-9]{64}$/u);
 });
 const previous=await chain(),wrongText=nextTurn(previous,turnText+' без возвратов');
 await enter(wrongText,async(source,context,work)=>{assert.equal(await prep(source,context,work),null,'additional role cannot be ignored');});
 const ordinary=await send(nextTurn(await chain(),turnText));
 assert.equal(ordinary.result.planDigest,null);assert.equal(ordinary.answer.merchantGroups,undefined);
 assert.doesNotMatch(ordinary.answer.text,/Первый продавец|141,41 ₽/u);
 const timed=nextTurn(await chain(),turnText);
 await enter(timed,async(source,context,work,expire)=>{
  const ready=await prep(source,context,work);assert.ok(ready);expire();
  assert.equal(await takeDraftGroupedReturnFinalization(ready,source,context),null);
  assert.equal(await prep(source,context,recognitionWorkBudget(1000,()=>0)),null,'a new budget cannot resurrect the same request');
 });
 const withRevoke=nextTurn(await chain(),turnText);
 await enter(withRevoke,async(source,context,work)=>{
  const ready=await prep(source,context,work);assert.ok(ready);authority.forget(fixture.original.files[0]!);
  assert.equal(await takeDraftGroupedReturnFinalization(ready,source,context),null,'original actual statement authority withdrawn after C09');
 });
 const withExpiredLogin=nextTurn(await chain('март','май','29292','30303'),turnText);
 await enter(withExpiredLogin,async(source,context,work)=>{
  const ready=await prep(source,context,work);assert.ok(ready);
  await pg.owner.query("UPDATE identity.auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND id=$2",[user,session]);
  assert.equal(await takeDraftGroupedReturnFinalization(ready,source,context),null,'actual owner session expired after C09');
 });
 for(const id of new Set(seen))for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
  assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 assert.equal(await financeHash(user),finance);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft sourced savings certifies an exact current expense receipt but never binds or invokes scenario alternatives',async t=>{
 const {bindDraftSourcedSavings,inspectDraftSourcedSavings,draftSourcedSavingsVersion}=await import('./recognition-sourced-savings-alternatives-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-sourced-savings',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-sourced-savings'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const jan=await within(user,async db=>{
  const jan=await seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
   {amountMinor:'-130001',kind:'purchase',role:'expense',merchantText:'Подтверждённые расходы'},
   {amountMinor:'10000',kind:'refund',role:'expense',merchantText:'Подтверждённый возврат'},
  ]);
  await seedSyntheticMetricStatementMonth(db,user,authority,'03','one',[
   {amountMinor:'-6700',kind:'purchase',role:'expense',merchantText:'Один из известных счетов'},
  ]);
  await seedSyntheticMetricStatementMonth(db,user,authority,'05','all',[
   {amountMinor:'7100',kind:'refund',role:'expense',merchantText:'Возвраты выше трат'},
  ]);
  return jan;
 });
 await seedEmptyCoverage('2024-06-01','2024-06-30',true,user);
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
 assert.equal(sessions.rows.length,1);
 const authorize=withNextPublicationSession(async db=>{
  const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);
 },user,sessions.rows[0]!.id);
 const question=(word:string)=>'Рассчитай сумму расходов за '+word+' 2024 года; затем сравни три независимых варианта экономии: '+
  'база из результата: итог отчёта; первый процент: 12,5%; второй процент: 0%; третий процент: 40%; область: вся сумма условно';
 const providers=[legacyCalls,mockCalls],finance=await financeHash(user),seen:string[]=[];
 type Evidence=Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof inspectDraftSourcedSavings>>>['verifySource']>>;
 const preflight=async(word:string,revoke=false):Promise<Evidence>=>{
  const body=await request(server,question(word),cookie,actor.generation);seen.push(body.id);
  const stop=Error('DRAFT_C31_NO_PUBLICATION');let evidence:Evidence=null;
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,randomBytes(32),
   authorize,{certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const budget=recognitionWorkBudget(performance.now()+12_000),source=await context.readRecognitionExtraction(budget);
    assert.equal(source.status,'issued');
    const candidate=bindDraftSourcedSavings(source.source,context.basis,budget);assert.ok(candidate,word);
    assert.deepEqual(candidate.orderedRates.map(row=>row.rate),['12.5','0','40']);
    const prepared=await inspectDraftSourcedSavings(candidate,source.source,context,budget);assert.ok(prepared);
    assert.equal(prepared.metrics.invocations,1);assert.equal(prepared.metrics.materializations,0);
    assert.equal(await inspectDraftSourcedSavings(candidate,source.source,{...context,basis:{...context.basis,ownerId:'second'}},budget),null);
    assert.equal(await inspectDraftSourcedSavings(candidate,source.source,{...context,basis:{...context.basis,dataRevision:'-1'}},budget),null);
    if(revoke)authority.forget(jan.files[0]!);
    evidence=await prepared.verifySource(budget);
    throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);return evidence;
 };
 const exact=await preflight('январь');assert.ok(exact?.status==='source_confirmed_calculation_held');
 assert.deepEqual(exact.evidence,{period:{start:'2024-01-01',end:'2024-02-01'},totalDigest:recognitionDigest('120001'),sourceFileCount:2});
 assert.deepEqual(exact.blockers,['NATIVE_SAVINGS_ALTERNATIVES_LITERAL_ONLY','PROTECTED_SPEND_PARTITION_UNPROVED','C10_SOURCED_SAVINGS_NOT_ADMITTED']);
 for(const [word,quality] of [['март','partial'],['апрель','unavailable'],['май','exact']] as const){
  const absent=await preflight(word);assert.ok(absent?.status==='source_not_eligible',word);assert.equal(absent.quality,quality);
  assert.equal(Object.hasOwn(absent,'evidence'),false);
 }
 assert.equal(await preflight('июнь'),null,'a true signed empty report still has no nonempty reference dependency');
 assert.equal(await preflight('январь',true),null,'after actual certificate withdrawal no amount proof is released');
 const ordinary=await request(server,question('январь'),cookie,actor.generation);seen.push(ordinary.id);
 const r=await route(server,ordinary,cookie);assert.equal(r.statusCode,200,r.body);
 assert.equal(r.json().result.planDigest,null);assert.equal(r.json().result.understandingCalls,0);
 assert.equal(r.json().answer.proposal,undefined);assert.equal(r.json().answer.calculation,undefined);
 assert.ok(!r.body.includes(draftSourcedSavingsVersion));assert.doesNotMatch(r.json().answer.text,/\d+[,.]\d+ ₽/u);
 assert.ok((await route(server,ordinary,foreignCookie)).statusCode!==200);
 for(const id of seen){
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,id]),0);
 }
 assert.equal(await financeHash(user),finance);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft protected expense savings partitions only exact owned eligible and protected categories',async t=>{
 const {bindDraftProtectedExpenseSavings,inspectDraftProtectedExpenseSavings,draftProtectedExpenseVersion}=await import('./recognition-protected-expense-savings-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-protected-expense-savings',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-protected-expense-savings'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const allowed=randomUUID(),protectedId=randomUUID(),absent=randomUUID(),allowedName='Учебный обед',protectedName='Неприкосновенный остаток',absentName='Музыкальный архив';
 const january=await within(user,async db=>{
  for(const [id,name] of [[allowed,allowedName],[protectedId,protectedName],[absent,absentName]])
   await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[user,id,name]);
  const month=async(m:'01'|'03'|'05',signed:'one'|'all')=>{
   const known=await seedSyntheticMetricStatementMonth(db,user,authority,m,signed,[
    {kind:'purchase',role:'expense',amountMinor:'-100007'}, {kind:'refund',role:'expense',amountMinor:'123'},
    {kind:'purchase',role:'expense',amountMinor:'-73211'}, {kind:'purchase',role:'expense',amountMinor:'-2012'},
    {kind:'transfer_in',role:'income',amountMinor:'40000'},
   ]);
   for(const [i,id] of [[0,allowed],[1,allowed],[2,protectedId]] as const){
    const w=await financeView(db,user);
    await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
     intent:{kind:'operation',id:known.transactionIds[i]!,patch:{role:'expense',categoryId:id,subcategoryId:null}}});
   }
   return known;
  };
  const jan=await month('01','all');await month('03','one');await month('05','all');return jan;
 });
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);assert.equal(sessions.rows.length,1);
 const authorize=withNextPublicationSession(async db=>{const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);},user,sessions.rows[0]!.id);
 const question=(month:string,category=protectedName)=>`Расходы по категориям за ${month} 2024 года; для условной экономии: допустимая категория: ${allowedName}; защищенная категория: ${category}; первый процент: 0%; второй процент: 12,5%; третий процент: 100%`;
 const finance=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 type Evidence=Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof inspectDraftProtectedExpenseSavings>>>['verifyPartition']>>;
 const probe=async(text:string,phase:'read'|'no_exact'|'no_scope',beforeFinal?:()=>Promise<void>):Promise<Evidence>=>{
  const body=await request(server,text,cookie,actor.generation);seen.push(body.id);
  const stop=Error('DRAFT_C35_NO_PUBLICATION');let evidence:Evidence=null;
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,realm.wrappingKey,authorize,
   {certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const work=recognitionWorkBudget(performance.now()+12_000),source=await context.readRecognitionExtraction(work);assert.equal(source.status,'issued');
    const bind=bindDraftProtectedExpenseSavings(source.source,context.basis,work);
    if(phase==='no_scope'){assert.equal(bind,null);throw stop;}
    assert.ok(bind,text);assert.equal(await inspectDraftProtectedExpenseSavings(structuredClone(bind),source.source,context,work),null);
    assert.equal(await inspectDraftProtectedExpenseSavings(bind,source.source,{...context,basis:{...context.basis,ownerId:'second'}},work),null);
    const prepared=await inspectDraftProtectedExpenseSavings(bind,source.source,context,work);
    if(phase==='no_exact'){assert.equal(prepared,null,text);throw stop;}
    assert.ok(prepared,text);assert.equal(prepared.metrics.invocations,1);assert.equal(prepared.metrics.materializations,0);
    await beforeFinal?.();evidence=await prepared.verifyPartition();assert.equal(await prepared.verifyPartition(),null);throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);return evidence;
 };
 const exact=await probe(question('январь'),'read');assert.equal(exact?.status,'partition_confirmed_calculation_held');
 assert.deepEqual(exact?.evidence,{period:{start:'2024-01-01',end:'2024-02-01'},eligibleDigest:recognitionDigest('99884'),
  protectedDigest:recognitionDigest('73211'),unassignedDigest:recognitionDigest('2012'),totalDigest:recognitionDigest('175107'),manifestDigest:exact?.evidence.manifestDigest});
 assert.match(exact?.evidence.manifestDigest??'',/^[a-f0-9]{64}$/u);assert.match(exact?.receiptDigest??'',/^[a-f0-9]{64}$/u);
 assert.doesNotMatch(JSON.stringify(exact),new RegExp(allowed+'|'+protectedId+'|scenario.base','u'));
 assert.equal(await probe(question('март'),'no_exact'),null,'missing one real statement is not a full base');
 assert.equal(await probe(question('май',absentName),'read'),null,'owned named category without a proved point is not inferred as zero');
 assert.equal(await probe(question('май',allowedName),'no_scope'),null,'one canonical category cannot have both roles');
 assert.equal(await probe(question('январь'),'read',async()=>{authority.forget(january.files[0]!);}),null,'late actual file receipt withdrawal');
 const ordinary=await request(server,question('май'),cookie,actor.generation);seen.push(ordinary.id);
 const response=await route(server,ordinary,cookie);assert.equal(response.statusCode,200,response.body);
 assert.equal(response.json().result.planDigest,null);assert.equal(response.json().answer.calculation,undefined);
 assert.ok(!response.body.includes(draftProtectedExpenseVersion));assert.ok((await route(server,ordinary,foreignCookie)).statusCode!==200);
 assert.equal(await financeHash(user),finance);
 assert.equal(await probe(question('май'),'read',async()=>{
  const w=await within(user,db=>financeView(db,user)),actionId=randomUUID();
  const preview=await call(server,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,
   intent:{kind:'category',id:protectedId,patch:{hidden:true}}},cookie);
  assert.equal(preview.statusCode,200,preview.body);
  const changed=await call(server,'/finance/commit',{actionId},cookie);assert.equal(changed.statusCode,200,changed.body);
 }),null,'legitimate current category removal while C09 is staged');
 for(const id of seen){
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,id]),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft owned-expense savings lowers only current typed eligible expense into a private exact counterfactual',async t=>{
 const {bindDraftProtectedExpenseSavings,inspectDraftProtectedExpenseSavings}=await import('./recognition-protected-expense-savings-candidate.ts');
 const {draftOwnedExpenseSavingsCompositionVersion,draftOwnedExpenseSavingsTarget}=await import('./recognition-owned-expense-savings-math.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-owned-expense-savings',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-owned-expense-savings'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const eligible=randomUUID(),protectedId=randomUUID(),a='Учебные перекусы',b='Семейный резерв';
 const second=await within(user,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense'),($1,$4,$5,'expense')",[user,eligible,a,protectedId,b]);
  const seed=async(month:'01'|'03'|'05'|'07'|'08',debit:string,refund:string,protectedDebit:string,protectedRefund:string|null,other:string,signed:'all'|'one'='all')=>{
   const from='2024-'+month+'-01',through='2024-'+month+'-31',day='2024-'+month+'-15';
   const known=await seedSyntheticMetricStatementWindow(db,user,authority,{from,through,day},signed,[
    {kind:'purchase',role:'expense',amountMinor:debit},{kind:'refund',role:'expense',amountMinor:refund},
    {kind:'purchase',role:'expense',amountMinor:protectedDebit},
    ...(protectedRefund?[{kind:'refund' as const,role:'expense' as const,amountMinor:protectedRefund}]:[]),
    {kind:'purchase',role:'expense',amountMinor:other},{kind:'transfer_in',role:'income',amountMinor:'50000'},
   ]);
   for(const [index,id] of [[0,eligible],[1,eligible],[2,protectedId],...(protectedRefund?[[3,protectedId] as const]:[])] as const){
    const w=await financeView(db,user);
    await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
     intent:{kind:'operation',id:known.transactionIds[index]!,patch:{role:'expense',categoryId:id,subcategoryId:null}}});
   }
   return known;
  };
  await seed('01','-126','23','-390','390','-700');
  const visible=await seed('03','-100007','123','-73211',null,'-2012');
  await seed('05','-126','126','-390',null,'-700');await seed('07','-126','127','-390',null,'-700');
  await seed('08','-126','23','-390',null,'-700','one');return visible;
 });
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user])).rows[0]!;
 const authorize=withNextPublicationSession(async db=>{const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);},user,session.id);
 const text=(month:string,percent='первый процент: 0%; второй процент: 50%; третий процент: 100%')=>
  `Расходы по категориям за ${month} 2024 года; для условной экономии: допустимая категория: ${a}; защищенная категория: ${b}; ${percent}`;
 type Composition=Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof inspectDraftProtectedExpenseSavings>>>['verifyHypotheticalComposition']>>;
 const baseline=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 const probe=async(question:string,mode:'compose'|'no_exact'|'expired_session'='compose',before?:()=>Promise<void>):Promise<Composition>=>{
  const requestBody=await request(server,question,cookie,actor.generation);seen.push(requestBody.id);
  let result:Composition=null;const stop=Error('DRAFT_C36_NO_PUBLICATION');
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,requestBody,realm.assistantProvider!,realm.wrappingKey,authorize,
   {certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const work=recognitionWorkBudget(performance.now()+12_000),source=await context.readRecognitionExtraction(work);assert.equal(source.status,'issued');
    const candidate=bindDraftProtectedExpenseSavings(source.source,context.basis,work);assert.ok(candidate,question);
    const stage=await inspectDraftProtectedExpenseSavings(candidate,source.source,context,work);
    if(mode==='no_exact'){assert.equal(stage,null);throw stop;}
    assert.ok(stage,question);assert.deepEqual(stage.metrics,{invocations:1,materializations:0});
    assert.equal(await stage.verifyHypotheticalComposition(structuredClone(draftOwnedExpenseSavingsTarget),source.source,context),null);
    assert.equal(await stage.verifyHypotheticalComposition({...draftOwnedExpenseSavingsTarget,destination:'scenario.base'},source.source,context),null);
    assert.equal(await stage.verifyHypotheticalComposition(draftOwnedExpenseSavingsTarget,structuredClone(source.source),context),null);
    assert.equal(await stage.verifyHypotheticalComposition(draftOwnedExpenseSavingsTarget,source.source,{...context}),null);
    await before?.();
    const calc=()=>stage.verifyHypotheticalComposition(draftOwnedExpenseSavingsTarget,source.source,context);
    const [first,repeat]=await Promise.all([calc(),calc()]);assert.equal(repeat,null);
    result=first;assert.equal(await stage.verifyPartition(),null,'cannot separately issue another proof');throw stop;
   }),e=>e===stop);
  assert.equal(await messages(requestBody.id),0);return result;
 };
 const exact=await probe(text('январь'));assert.equal(exact?.status,'prototype_calculated_not_published');
 assert.deepEqual(exact?.result.opening,{eligibleMinor:'103',protectedMinor:'0',unassignedMinor:'700',totalMinor:'803'});
 assert.deepEqual(exact?.result.alternatives.map(x=>[x.savingMinor,x.remainingEligibleMinor,x.remainingTotalMinor]),
  [['0','103','803'],['52','51','751'],['103','0','700']]);
 const varied=await probe(text('март','третий процент: 100%; второй процент: 0,01%; первый процент: 33,33%'));
 assert.deepEqual(varied?.result.alternatives.map(x=>[x.index,x.rateBasisPoints,x.savingMinor,x.remainingEligibleMinor,x.remainingTotalMinor]),
  [[0,'3333','33291','66593','141816'],[1,'1','10','99874','175097'],[2,'10000','99884','0','75223']]);
 assert.doesNotMatch(JSON.stringify(varied),new RegExp(eligible+'|'+protectedId+'|scenario.base','u'));
 assert.match(varied?.sourceReceiptDigest??'',/^[a-f0-9]{64}$/u);assert.match(varied?.compositionDigest??'',/^[a-f0-9]{64}$/u);
 assert.equal(await probe(text('май')),null,'net-zero eligible after own refund');
 assert.equal(await probe(text('июль')),null,'refund larger than own debit cannot become positive expense source');
 assert.equal(await probe(text('август'),'no_exact'),null,'incomplete statement packet');
 assert.equal(await probe(text('март'),'compose',async()=>{authority.forget(second.files[0]!);}),null,'no late revoked source or stale result');
 const ordinary=await request(server,text('январь'),cookie,actor.generation);seen.push(ordinary.id);
 const response=await route(server,ordinary,cookie);assert.equal(response.statusCode,200,response.body);
 assert.equal(response.json().result.planDigest,null);assert.equal(response.json().answer.calculation,undefined);
 assert.ok(!response.body.includes(draftOwnedExpenseSavingsCompositionVersion));assert.ok((await route(server,ordinary,foreignCookie)).statusCode!==200);
 assert.equal(await probe(text('январь'),'expired_session',async()=>{
  await pg.owner.query("UPDATE identity.auth_session SET expires_at=clock_timestamp()-interval '1 second' WHERE user_id=$1 AND id=$2",[user,session.id]);
 }),null,'actual owner session expired after the single ledger invocation');
 for(const id of seen){
  for(const name of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+name+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  for(const name of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+name+' WHERE user_id=$1 AND message_id=$2',[user,id]),0);
 }
 assert.equal(await financeHash(user),baseline);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft named expense category share proves both operands on one live owned statement window',async t=>{
 const {readRecognitionNamedCategoryShare,namedExpenseCategoryShareVersion}=await import('../src/analyzer-recognition-top-category-share.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-named-category-share',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-named-category-share'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const label='Учебные поездки',other='Рабочая столовая',empty='Здоровье животных';
 const id=randomUUID(),otherId=randomUUID(),emptyId=randomUUID();
 const january=await within(user,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense'),($1,$4,$5,'expense'),($1,$6,$7,'expense')",
   [user,id,label,otherId,other,emptyId,empty]);
  const seed=async(month:'01'|'03'|'05'|'07',debit:string,refund:string,signed:'all'|'one'='all',base=true)=>{
   const from='2024-'+month+'-01',through='2024-'+month+'-31',day='2024-'+month+'-15';
   const entry={kind:'purchase' as const,role:'expense' as const};
   const known=await seedSyntheticMetricStatementWindow(db,user,authority,{from,through,day},signed,[
    {...entry,amountMinor:debit},{kind:'refund',role:'expense',amountMinor:refund},
    ...(base?[{...entry,amountMinor:'-500000'},{...entry,amountMinor:'-50000'}]:[]),
    {kind:'transfer_in',role:'income',amountMinor:'900000'},
   ]);
   for(const [index,category] of [[0,id],[1,id],...(base?[[2,otherId] as const]:[])] as const){
    const w=await financeView(db,user);
    await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
     intent:{kind:'operation',id:known.transactionIds[index]!,patch:{role:'expense',categoryId:category,subcategoryId:null}}});
   }
   return known;
  };
  const jan=await seed('01','-60123','123');await seed('03','-60123','123','one');
  await seed('05','-123','123','all',false);await seed('07','-123','124');return jan;
 });
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user])).rows[0]!;
 const authorize=withNextPublicationSession(async db=>{const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);},user,session.id);
 const q=(month:string,category=label)=>`Рассчитай долю совокупных расходов по категории «${category}» за ${month} 2024 года`;
 const finance=await financeHash(user),providers=[legacyCalls,mockCalls],seen:string[]=[];
 type Evidence=Awaited<ReturnType<typeof readRecognitionNamedCategoryShare>>;
 const probe=async(question:string,before?:()=>Promise<void>):Promise<Evidence|null>=>{
  const body=await request(server,question,cookie,actor.generation);seen.push(body.id);
  let result:Evidence|null=null;const stop=Error('DRAFT_C37_NO_PUBLICATION');
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,realm.wrappingKey,authorize,
   {certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const work=recognitionWorkBudget(performance.now()+12_000),source=await context.readRecognitionExtraction(work);assert.equal(source.status,'issued');
    const noDb=async():Promise<never>=>assert.fail('mismatched ownership must not read financial data');
    assert.deepEqual(await readRecognitionNamedCategoryShare({...context,basis:{...context.basis,ownerId:'second'},within:noDb},work),
     {status:'unavailable',reason:'source_unproved'});
    await before?.();result=await readRecognitionNamedCategoryShare(context,work);throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);return result;
 };
 const exact=await probe(q('январь'));assert.equal(exact?.status,'verified_preflight_only');
 if(exact?.status!=='verified_preflight_only')assert.fail('explicit category share not proved');
 assert.deepEqual(exact.display,{metric:'expenses',unit:'RUB',period:{start:'2024-01-01',end:'2024-02-01'},category:label,
  numeratorMinor:'60000',denominatorMinor:'610000',roundedPercentageBps:'984',shareKind:'rounded_basis_points',share:'9,84%'});
 assert.notEqual(exact.evidence.numeratorDigest,exact.evidence.denominatorDigest);assert.match(exact.evidence.windowDigest,/^[a-f0-9]{64}$/u);
 const selections=exact.evidence.twoSelections;
 assert.equal(selections.numerator.snapshotDigest,selections.denominator.snapshotDigest);
 assert.notEqual(selections.numerator.selectorDigest,selections.denominator.selectorDigest);
 assert.notEqual(selections.numerator.dependencyDigest,selections.denominator.dependencyDigest);
 assert.deepEqual([selections.numerator.terminalCount,selections.denominator.terminalCount],[2,4]);
 assert.doesNotMatch(JSON.stringify(exact),new RegExp(id+'|'+otherId+'|'+january.files[0]!,'u'));
 const zero=await probe(q('январь',empty));assert.equal(zero?.status,'verified_preflight_only');
 if(zero?.status==='verified_preflight_only'){
  assert.deepEqual([zero.display.numeratorMinor,zero.display.denominatorMinor,zero.display.shareKind],['0','610000','exact_zero']);
  assert.equal(zero.evidence.twoSelections.numerator.terminalCount,0);
  assert.equal(zero.evidence.twoSelections.numerator.dependencyDigest,recognitionDigest([]));
  assert.equal(zero.evidence.twoSelections.denominator.terminalCount,4);
 }
 assert.deepEqual(await probe(q('март')),{status:'unavailable',reason:'coverage_unverified'});
 assert.deepEqual(await probe(q('май')),{status:'unavailable',reason:'nonpositive_denominator'});
 assert.deepEqual(await probe(q('июль')),{status:'unavailable',reason:'negative_net_group'});
 assert.deepEqual(await probe(q('январь').replace('по категории ','')),{status:'unavailable',reason:'source_unproved'});
 const ordinary=await request(server,q('январь'),cookie,actor.generation);seen.push(ordinary.id);
 const response=await route(server,ordinary,cookie);assert.equal(response.statusCode,200,response.body);assert.equal(response.json().result.planDigest,null);
 assert.equal(response.json().answer.report,undefined);assert.ok(!response.body.includes(namedExpenseCategoryShareVersion));
 assert.ok((await route(server,ordinary,foreignCookie)).statusCode!==200);
 assert.deepEqual(await probe(q('январь'),async()=>{authority.forget(january.files[0]!);}),{status:'unavailable',reason:'coverage_unverified'});
 for(const body of seen){
  for(const name of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+name+' WHERE user_id=$1 AND request_id=$2',[user,body]),0);
  for(const name of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+name+' WHERE user_id=$1 AND message_id=$2',[user,body]),0);
 }
 assert.equal(await financeHash(user),finance);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft named-share staging revalidates both manifests and cannot be published, replayed or shown by C10',async t=>{
 const {preparePrivateNamedShareStage,revalidatePrivateNamedShareStage,namedShareStageVersion,namedShareWriterHeld}=await import('./recognition-named-category-share-stage.ts');
 const {namedExpenseCategoryShareVersion}=await import('../src/analyzer-recognition-top-category-share.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {HttpError}=await import('../src/types.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-named-share-stage',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-named-share-stage'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));t.after(()=>server.close());
 const label='Учебная парковка',category=randomUUID();
 const january=await within(user,async db=>{
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[user,category,label]);
  const seed=async(month:'01'|'03')=>{
   const known=await seedSyntheticMetricStatementMonth(db,user,authority,month,'all',[
    {kind:'purchase',role:'expense',amountMinor:'-201'},{kind:'refund',role:'expense',amountMinor:'101'},
    {kind:'purchase',role:'expense',amountMinor:'-512'},
   ]);
   for(const id of known.transactionIds.slice(0,2)){
    const w=await financeView(db,user);
    await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
     intent:{kind:'operation',id,patch:{role:'expense',categoryId:category,subcategoryId:null}}});
   }
   return known;
  };
  const jan=await seed('01');await seed('03');return jan;
 });
 const session=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user])).rows[0]!;
 const authorize=withNextPublicationSession(async db=>{const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);},user,session.id);
 const q=(month:string)=>`Какой процент всех чистых расходов занимает категория «${label}» за ${month} 2024 года`;
 const paid=[legacyCalls,mockCalls],seen:string[]=[];
 type Body=Awaited<ReturnType<typeof request>>;
 type Context=Parameters<typeof preparePrivateNamedShareStage>[0];
 type Stage=NonNullable<Awaited<ReturnType<typeof preparePrivateNamedShareStage>>>;
 const absentVisible=(body:string)=>{
  assert.ok(!body.includes(namedExpenseCategoryShareVersion));assert.ok(!body.includes(namedShareStageVersion));
  assert.doesNotMatch(body,/numeratorMinor|denominatorMinor|16[,.]34\s*%/u);
 };
 const inspectOrdinary=async(body:Body)=>{
  const repeat=await route(server,body,cookie);
  assert.ok([200,409].includes(repeat.statusCode),repeat.body);absentVisible(repeat.body);
  if(repeat.statusCode===200){assert.equal(repeat.json().result.planDigest,null);assert.equal(repeat.json().answer.report,undefined);}
  const transcript=await call(server,'/finance/analyzer-state',{chatId:body.chatId},cookie);
  assert.equal(transcript.statusCode,200,transcript.body);absentVisible(transcript.body);
 };
 const probe=async(body:Body,action:(stage:Stage,context:Context,work:ReturnType<typeof recognitionWorkBudget>)=>Promise<void>)=>{
  seen.push(body.id);const stop=Error('DRAFT_C38_NO_PUBLICATION');
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,realm.wrappingKey,authorize,
   {certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const work=recognitionWorkBudget(performance.now()+16_000),stage=await preparePrivateNamedShareStage(context,work);
    assert.ok(stage,body.text);assert.equal(stage.release,'not_published');
    assert.deepEqual(Object.keys(stage).sort(),['release','stageDigest','version']);assert.match(stage.stageDigest,/^[a-f0-9]{64}$/u);
    assert.deepEqual(await revalidatePrivateNamedShareStage(structuredClone(stage),context,work),{status:'withheld',reason:'not_issued'});
    assert.deepEqual(await revalidatePrivateNamedShareStage(stage,{...context},work),{status:'withheld',reason:'not_issued'});
    assert.equal(await preparePrivateNamedShareStage(context,work),null);
    const fresh={status:'current_not_published',blocker:namedShareWriterHeld,stageDigest:stage.stageDigest};
    assert.deepEqual(await revalidatePrivateNamedShareStage(stage,context,work),fresh);
    await action(stage,context,work);
    // Real C10 refuses an exact candidate shape not issued by its own
    // coordinator. The inert Answer contains no amounts or mapped legacy DTO.
    await assert.rejects(context.commit(stage as unknown as Parameters<typeof context.commit>[0],
     {mode:'unavailable',text:'Проверка допуска',registryVersion:String(context.basis.registryVersion)},[],performance.now()+2000),
     e=>e instanceof HttpError&&e.message==='ANALYZER_PUBLICATION_EVIDENCE_INVALID');
    throw stop;
   }),e=>e===stop);
  assert.equal(await messages(body.id),0);await inspectOrdinary(body);
 };
 const normal=await request(server,q('март'),cookie,actor.generation);seen.push(normal.id);
 const recorded=await route(server,normal,cookie);assert.equal(recorded.statusCode,200,recorded.body);assert.equal(recorded.json().result.planDigest,null);
 const alive=await route(server,normal,cookie);assert.equal(alive.statusCode,200,alive.body);assert.equal(alive.json().result.replayed,true);absentVisible(alive.body);
 await inspectOrdinary(normal);
 const valid=await request(server,q('январь'),cookie,actor.generation);
 await probe(valid,async(stage,context,work)=>{
  assert.deepEqual(await revalidatePrivateNamedShareStage(stage,context,work),{status:'current_not_published',blocker:namedShareWriterHeld,stageDigest:stage.stageDigest});
 });
 const dataBefore=await financeHash(user);
 const revoked=await request(server,q('январь'),cookie,actor.generation);
 await probe(revoked,async(stage,context,work)=>{
  authority.forget(january.files[0]!);
  assert.deepEqual(await revalidatePrivateNamedShareStage(stage,context,work),{status:'withheld',reason:'source_no_longer_current'});
  assert.deepEqual(await revalidatePrivateNamedShareStage(stage,context,work),{status:'withheld',reason:'not_issued'});
 });
 await inspectOrdinary(valid);assert.equal(await financeHash(user),dataBefore);
 const hidden=await request(server,q('март'),cookie,actor.generation);
 await probe(hidden,async(stage,context,work)=>{
  const w=await within(user,db=>financeView(db,user)),actionId=randomUUID();
  const preview=await call(server,'/finance/preview',{actionId,generation:w.generation,revision:w.revision,
   intent:{kind:'category',id:category,patch:{hidden:true}}},cookie);
  assert.equal(preview.statusCode,200,preview.body);
  const changed=await call(server,'/finance/commit',{actionId},cookie);assert.equal(changed.statusCode,200,changed.body);
  assert.deepEqual(await revalidatePrivateNamedShareStage(stage,context,work),{status:'withheld',reason:'source_no_longer_current'});
 });
 await inspectOrdinary(normal);assert.ok((await route(server,valid,foreignCookie)).statusCode!==200);
 for(const id of seen){
  for(const name of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+name+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  for(const name of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+name+' WHERE user_id=$1 AND message_id=$2',[user,id]),0);
 }
 assert.deepEqual([legacyCalls,mockCalls],paid);
});

test('draft comparison-year guidance has a real authenticated source but no active continuation receipt or ledger read',async t=>{
 const {bindDraftYearQuestion,draftMonthYearVersion,draftYearQuestionText}=await import('./recognition-comparison-year-clarification-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-comparison-year-guidance',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-comparison-year-guidance'),analyzerNextEmails:[user+'@example.test']};
 const server=await createServer(realm,createRecognitionHttpTestRuntime(undefined,undefined,rememberStages));
 t.after(()=>server.close());
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
 assert.equal(sessions.rows.length,1);
 const authorize=withNextPublicationSession(async db=>{
  const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);
 },user,sessions.rows[0]!.id);
 const initial='Сравни октябрь и сентябрь',typed='Сравни расходы за октябрь и сентябрь';
 const body=await request(server,initial,cookie,actor.generation),seen=[body.id];
 const before=await financeHash(user),providers=[legacyCalls,mockCalls],finish=Error('DRAFT_C30_NO_PUBLICATION');
 await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,randomBytes(32),
  authorize,{certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
   const work=recognitionWorkBudget(performance.now()+5000);
   const source=await context.readRecognitionExtraction(work);assert.equal(source.status,'issued');
   const proposal=bindDraftYearQuestion(source.source,context.basis,work);assert.ok(proposal);
   assert.deepEqual(proposal.missing,['years','metric']);
   assert.match(draftYearQuestionText(proposal),/Укажите общий год/u);assert.equal(proposal.metric,null);
   assert.equal(bindDraftYearQuestion(source.source,{...context.basis,ownerId:'second'},work),null);
   throw finish;
  }),e=>e===finish);
 assert.equal(await messages(body.id),0);
 for(const opener of [initial,typed]){
  const head=await request(server,opener,cookie,actor.generation);
  for(const turn of [head,nextTurn(head,'Оба месяца за 2025 год'),nextTurn(head,'Октябрь 2026, сентябрь 2025')]){
   seen.push(turn.id);
   const r=await route(server,turn,cookie);assert.equal(r.statusCode,200,r.body);
   const {answer,result}=r.json();
   assert.equal(result.planDigest,null);assert.equal(result.understandingCalls,0);
   assert.equal(answer.query,undefined);assert.equal(answer.proposal,undefined);assert.equal(answer.analysis,undefined);
   assert.ok(!JSON.stringify(answer).includes(draftMonthYearVersion));
   assert.doesNotMatch(answer.text,/\d+[,.]\d+ ₽/u);
   assert.equal(observedStages.get(turn.id)?.some(x=>x.stage==='compiled_plan')??false,false);
   assert.ok((await route(server,turn,foreignCookie)).statusCode!==200);
  }
 }
 for(const id of seen){
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal(await count('SELECT count(*) AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[user,id]),0);
  const saved=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[user,id]);
  assert.ok(!JSON.stringify(saved.rows).includes(draftMonthYearVersion));
 }
 assert.equal(await financeHash(user),before);assert.deepEqual([legacyCalls,mockCalls],providers);
});

test('draft exact category comparison joins private keys in two owned windows and publishes nothing through ordinary HTTP',async t=>{
 const {proveCategoryComparisonCandidate,inspectCandidateCategoryComparison}=await import('./recognition-category-comparison-candidate.ts');
 const {runNextRecognitionPublicationRequest}=await import('../src/analyzer-next-store.ts');
 const {recognitionWorkBudget}=await import('../../../packages/analyzer/src/next/recognition-budget.ts');
 const user='draft-category-period-comparison',actor=await seedHttpActor(user,undefined,true),cookie=await signIn(user);
 const realm={...config,assistantProvider:fixtureProvider('test/draft-category-period-comparison'),analyzerNextEmails:[user+'@example.test']};
 const authority=syntheticRecognitionCalendar(realm.assistantProvider!);
 const server=await createServer(realm,createRecognitionHttpTestRuntime());t.after(()=>server.close());
 const out=await createServer({...realm,analyzerNextEmails:['second@example.test']},createRecognitionHttpTestRuntime());t.after(()=>out.close());
 const fixture=await within(user,async db=>{
  const jan=await seedSyntheticMetricStatementMonth(db,user,authority,'01','all',[
    {amountMinor:'-60000',kind:'purchase',role:'expense',merchantText:'Одна касса'},
    {amountMinor:'10000',kind:'refund',role:'expense',merchantText:'Частичный возврат'},
    {amountMinor:'-60000',kind:'purchase',role:'expense',merchantText:'Та же касса'},
  ]);
  const mar=await seedSyntheticMetricStatementMonth(db,user,authority,'03','all',[
    {amountMinor:'-80000',kind:'purchase',role:'expense',merchantText:'Другая касса'},
    {amountMinor:'-20000',kind:'purchase',role:'expense',merchantText:'Одна касса'},
  ]);
  const may=await seedSyntheticMetricStatementMonth(db,user,authority,'05','one',[
    {amountMinor:'-6700',kind:'purchase',role:'expense',merchantText:'Только май'},
  ]);
  const labels=['Общая категория','Только январь','Только март','Только май'];
  const ids=labels.map(()=>randomUUID());
  for(const [i,id] of ids.entries())await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[user,id,labels[i]]);
  for(const [id,index] of [...jan.transactionIds.map((id,i)=>[id,i<2?0:1] as const),
    ...mar.transactionIds.map((id,i)=>[id,i===0?0:2] as const),[may.transactionId,3] as const]){
   const w=await financeView(db,user);
   await editFinance(db,user,{actionId:randomUUID(),generation:w.generation,revision:w.revision,
    intent:{kind:'operation',id,patch:{categoryId:ids[index]!,subcategoryId:null}}});
  }
  return {jan,mar,may,ids};
 });
 const zeroFiles=await seedEmptyCoverage('2024-06-01','2024-06-30',true,user);
 const sessions=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[user]);
 assert.equal(sessions.rows.length,1);
 const authorize=withNextPublicationSession(async db=>{
  const guard=nextPublicationSessionGuard(authorize,user);assert.ok(guard);await guard(db);
 },user,sessions.rows[0]!.id);
 const j='январь 2024 года',m='март 2024 года',a='апрель 2024 года',y='май 2024 года',z='июнь 2024 года';
 const question=(first:string,second:string)=>'Сравни расходы по категориям за '+first+' и за '+second+'.';
 const ownBefore=await financeHash(user),foreignBefore=await financeHash('second'),providerBefore=[legacyCalls,mockCalls],seen:string[]=[];
 async function stage(text:string,after?:()=>void){
  const body=await request(server,text,cookie,actor.generation);seen.push(body.id);
  let recorded:Readonly<{
   execution:NonNullable<Awaited<ReturnType<typeof inspectCandidateCategoryComparison>>>['execution'];
   comparison:Awaited<ReturnType<NonNullable<Awaited<ReturnType<typeof inspectCandidateCategoryComparison>>>['readVerified']>>;
  }>|undefined;
  const finish=Error('DRAFT_C28_NO_PUBLICATION');
  await assert.rejects(runNextRecognitionPublicationRequest(pg.finance,user,body,realm.assistantProvider!,randomBytes(32),
   authorize,{certificate:null,credentials:undefined,fetcher:async()=>assert.fail('provider forbidden')},async context=>{
    const budget=recognitionWorkBudget(performance.now()+20_000);
    const issued=await context.readRecognitionExtraction(budget);assert.equal(issued.status,'issued');
    const proved=proveCategoryComparisonCandidate(issued.source,context.basis,budget);assert.ok(proved,text);
    const prepared=await inspectCandidateCategoryComparison(proved,issued.source,context,budget);assert.ok(prepared);
    after?.();
    recorded={execution:prepared.execution,comparison:await prepared.readVerified()};
    throw finish;
   }),error=>error===finish);
  assert.ok(recorded);return recorded;
 }
 const full=await stage(question(j,m));
 assert.equal(full.execution.status,'ok');assert.deepEqual(full.execution.metrics,{invocations:2,materializations:0});
 assert.ok(full.comparison);assert.equal(full.comparison.metric,'expenses');
 assert.equal(full.comparison.baseTotalMinor,'110000');assert.equal(full.comparison.currentTotalMinor,'100000');
 assert.equal(full.comparison.totalDifferenceMinor,'-10000');
 assert.deepEqual(full.comparison.rows,[
  {label:'Общая категория',baseMinor:'50000',currentMinor:'80000',differenceMinor:'30000'},
  {label:'Только март',baseMinor:'0',currentMinor:'20000',differenceMinor:'20000'},
  {label:'Только январь',baseMinor:'60000',currentMinor:'0',differenceMinor:'-60000'},
 ]);
 for(const id of [...fixture.ids,...fixture.jan.files,...fixture.jan.transactionIds,...fixture.mar.files,...fixture.mar.transactionIds,...zeroFiles])
  assert.ok(!JSON.stringify(full).includes(id));
 assert.doesNotMatch(JSON.stringify(full.comparison),/percent|percentage|ref/iu);

 const reverse=await stage('Сопоставь расходы по категориям за '+j+' относительно периода с 2024-03-01 по 2024-03-31.');
 assert.equal(reverse.comparison?.base.from,'2024-03-01');assert.equal(reverse.comparison?.totalDifferenceMinor,'10000');
 const zero=await stage(question(z,m));
 assert.equal(zero.comparison?.baseTotalMinor,'0');assert.ok(zero.comparison?.rows.every(r=>r.baseMinor==='0'));
 for(const period of [a,y]){
  const rejected=await stage(question(j,period));
  assert.equal(rejected.execution.status,'partial');assert.equal(rejected.comparison,null);
  assert.equal(rejected.execution.outputs[0]!.outputs[0]!.fact.quality,'exact');
  assert.equal(rejected.execution.outputs[1]!.outputs[0]!.fact.quality,period===a?'unavailable':'partial');
 }
 const revoked=await stage(question(j,m),()=>authority.forget(fixture.jan.files[0]!));
 assert.equal(revoked.execution.status,'ok','C09 recorded two exact windows before the independent current read');
 assert.equal(revoked.comparison,null,'revocation after staging must prevent the joined value');
 const http=await request(server,question(j,m),cookie,actor.generation),normal=await route(server,http,cookie);
 assert.equal(normal.statusCode,200,normal.body);
 assert.equal(normal.json().result.planDigest,null);assert.equal(normal.json().answer.analysis,undefined);
 assert.equal(normal.json().answer.report,undefined);assert.equal(normal.json().result.understandingCalls,0);
 assert.equal((await route(out,http,foreignCookie)).statusCode,409);
 assert.equal((await call(out,'/finance/analyzer-state',{chatId:http.chatId},foreignCookie)).statusCode,404);
 for(const id of seen){
  assert.equal(await messages(id),0);
  for(const table of ['analyzer_request','ai_cost_reservation','analyzer_usage'])
   assert.equal(await count('SELECT count(*) AS n FROM commerce.'+table+' WHERE user_id=$1 AND request_id=$2',[user,id]),0);
 }
 assert.equal(await financeHash(user),ownBefore);assert.equal(await financeHash('second'),foreignBefore);
 assert.deepEqual([legacyCalls,mockCalls],providerBefore);
});

});
