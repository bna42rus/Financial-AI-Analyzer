import {requiredFinancialMetric} from '../../../packages/analyzer/src/financial-metrics.ts';
import {reserveCost} from '../src/analyzer-cost.ts';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash, generateKeyPairSync } from 'node:crypto';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { postgresFixture } from './postgres.ts';
import { syntheticOperations } from './operations-fixture.ts';
import { createServer } from '../src/server.ts';
import type { Config } from '../src/types.ts';
import { token, hashPassword } from '../src/crypto.ts';
import { prepareFinance, financeView, acceptAccount, importEpoch } from '../src/finance.ts';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unlockKmsKey, kmsRealms } from '../src/kms.ts';
import { assistantTariffSource } from '../src/analyzer-assistant-settings.ts';
import { createTestAssistantProvider, createStagingAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { assistantVersion } from '../../../packages/analyzer/src/assistant-plan.ts';
import { parseConversation } from '../../../packages/analyzer/src/assistant-conversation.ts';
import { monthlyPeriod } from '../src/assistant-monthly.ts';
import {syntheticTariffPdf} from './fixtures/synthetic-tariff-pdf.ts';

let pg: Awaited<ReturnType<typeof postgresFixture>>, server: Awaited<ReturnType<typeof createServer>>, config: Config;
let cookie: string, generation: string, account: string, operationIds: string[], calls = 0, outputs: unknown[], outgoing: any[], behavior = 'normal';
let activePlan: any;
let onDispatch: (() => Promise<void>) | undefined;
const password = 'Synthetic Assistant password 123!';
const set = (field: string, value: unknown) => ({ field, op: 'set', value });
const plan = (changes: unknown[], mode = 'new') => ({ version: assistantVersion, topic: 'personal_finance', action: 'read', context: { mode }, changes });
const fetcher: typeof fetch = async (_url, options) => {
  const input = JSON.parse(JSON.parse(String(options?.body)).messages[1].content);
  outgoing.push(input); calls++;
  // Observe a committed reservation from an independent DB connection BEFORE
  // simulating the HTTP response. No workspace transaction can be held here.
  const reserved = (await pg.owner.query("SELECT count(*) AS n FROM commerce.ai_cost_reservation WHERE state='reserved'")).rows[0].n;
  assert.equal(Number(reserved), 1);
  await onDispatch?.();
  if (behavior === 'timeout') throw Error('synthetic-timeout');
  let value: any;
  if (input.candidate) {
    const next: any = outputs[0];
    if (next?.plan) value = outputs.shift();
    else value = { plan: activePlan, conditions: [] };
  } else {
    value = outputs.shift();
    if (value?.version) activePlan = value;
  }
  return new Response(JSON.stringify({ model: 'openai/gpt-oss-120b', usage: { prompt_tokens: 500, completion_tokens: 50, total_tokens: 550 },
    choices: [{ finish_reason: 'stop', message: { role: 'assistant', tool_calls: [], content: behavior === 'invalid-json' ? '{broken' : JSON.stringify(value) } }] }));
};
function provider() { return createTestAssistantProvider(pg.finance, fetcher, { projectId: 'test/assistant-integration', projectPeriodStart: '2020-01-01T00:00:00Z', projectPeriodEnd: '2100-01-01T00:00:00Z', projectLimitRub: '45' }); }
before(async () => {
  pg = await postgresFixture({ name: 'finance_staging' });
  config = { profile: 'finance', pool: pg.finance, baseURL: 'https://api.example.test', origin: 'https://app.example.test', authSecret: token(), wrappingKey: randomBytes(32), environment: 'test', assistantProvider: provider() };
  server = await createServer(config);
});
after(async () => { await server?.close(); await pg?.close(); });
async function within<T>(action: (db: PoolClient) => Promise<T>, user = 'first') {
  const db = await pg.finance.connect();
  try { await db.query('BEGIN'); await prepareFinance(db, user); const result = await action(db); await db.query('COMMIT'); return result; }
  catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
const request = (path: string, payload: unknown = {}, target = server) => target.fastify.inject({ method: 'POST', url: path, payload: payload as Record<string, unknown>, headers: { origin: config.origin, cookie, 'content-type': 'application/json' } });
beforeEach(async () => {
  calls = 0; outputs = []; outgoing = []; behavior = 'normal'; onDispatch = undefined; activePlan = undefined;
  await pg.owner.query('TRUNCATE identity.auth_user,identity.rate_limit,finance.workspace,commerce.access_cycle,commerce.ai_project_budget CASCADE');
  for (const user of ['first', 'second']) {
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic user',$2,true,now(),now())", [user, user + '@example.test']);
    await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)', [user]);
    await within(async () => {}, user);
  }
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('first-account','first','first','credential',$1,now(),now())", [await hashPassword(password)]);
  const login = await server.fastify.inject({ method: 'POST', url: '/auth/sign-in/email', payload: { email: 'first@example.test', password }, headers: { origin: config.origin, 'content-type': 'application/json' } });
  assert.equal(login.statusCode, 200, login.body); cookie = login.cookies.map(c => c.name + '=' + c.value).join('; ');
  account = randomUUID();
  await within(async db => {
    const state = await financeView(db, 'first'); generation = state.generation;
    await acceptAccount(db, 'first', importEpoch(state), { id: account, bankId: 'tbank', systemName: 'Synthetic assistant account', type: 'bank_account' });
    operationIds = await syntheticOperations(db, 'first', 2, account, state.categories.find(c => c.name === 'Продукты' && c.parentId === null)!.id);
  });
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES('first',date_trunc('milliseconds',clock_timestamp()-interval '1 day')+interval '456 microseconds','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')");
  // Functional scenario has an active paid allowance window, as the current billing contract requires.
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id='first'");
  assert.equal((await request('/finance/assistant-profile', { timezone: 'Asia/Vladivostok' })).statusCode, 200);
});
async function body() {
  const created = await request('/finance/analyzer-chat', { id: randomUUID(), create: true }); assert.equal(created.statusCode, 200, created.body);
  const context = await request('/finance/analyzer-context', { generation }); assert.equal(context.statusCode, 200, context.body);
  return { id: randomUUID(), chatId: created.json().id as string, chatEpoch: created.json().chatEpoch as string, generation, globalRevision: context.json().revision as number, text: 'Сумма расходов' };
}
const run = (b: Awaited<ReturnType<typeof body>>, target = server) => request('/finance/analyzer-task', b, target);

test('HTTP route uses the current DB, persists context/usage and replays after server restart without a new POST', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses'), set('amount', { basis: 'absolute_operation', expression: 'от 100 до 200 рублей' })])];
  const first = await run(b); assert.equal(first.statusCode, 200, first.body); assert.equal(first.json().answer.result.totals.expenses, '24690'); assert.equal(calls, 2);
  const next = { ...b, id: randomUUID(), text: 'А по категориям?' }; outputs = [plan([set('grouping', 'category_totals')], 'continue')];
  const follow = await run(next); assert.equal(follow.statusCode, 200, follow.body); assert.equal(follow.json().answer.query.filter.amountFrom, '10000'); assert.equal(follow.json().answer.query.grouping, 'category'); assert.equal(calls, 2, 'Grouping-only continuation reuses the checked conditions without a model call');
  const stored = (await pg.owner.query('SELECT conversation FROM finance.assistant_conversation')).rows[0].conversation;
  parseConversation(stored, stored.book.scope); assert.equal(stored.book.nodes[1].parent, b.id);
  assert.equal(Number((await pg.owner.query('SELECT sum(units) AS n FROM commerce.analyzer_usage')).rows[0].n), 1, 'The grouping-only continuation makes no model call and consumes no paid unit');
  const restarted = await createServer({ ...config, assistantProvider: provider() });
  try { const replay = await run(next, restarted); assert.equal(replay.statusCode, 200, replay.body); assert.deepEqual(replay.json(), follow.json()); assert.equal(calls, 2); } finally { await restarted.close(); }
  for (const input of outgoing) { const text = JSON.stringify(input); assert.equal(text.includes(account), false); assert.equal(text.includes('first@example.test'), false); }
  const cost = (await pg.owner.query('SELECT spent_atoms,reserved_atoms FROM commerce.ai_user_budget')).rows[0]; assert.ok(BigInt(cost.spent_atoms) > 0n); assert.equal(cost.reserved_atoms, '0');
});

test('profile timezone has no Moscow fallback and an invalid or missing profile cannot dispatch', async () => {
  assert.equal((await request('/finance/assistant-profile', { timezone: 'Invalid/Zone' })).statusCode >= 400, true);
  const profile = await request('/finance/assistant-profile'); assert.equal(profile.json().timezone, 'Asia/Vladivostok');
  const b = await body(); await pg.owner.query("DELETE FROM finance.assistant_profile WHERE user_id='first'");
  const missing = await run(b); assert.equal(missing.statusCode, 409, missing.body); assert.equal(calls, 0);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_task_request')).rows[0].n, '0');
});

test('read-only cost diagnostic separates one run from monthly totals and reports actual token receipts',async()=>{
 const b=await body();outputs=[plan([set('metric','expenses')])];const answer=await run(b);assert.equal(answer.statusCode,200,answer.body);
 const settings={realm:'staging/finance',monthly:{limitRub:'100'},allowedEmails:['configured@example.test'],cost:{projectId:'test/assistant-integration'}};
 const code="import importlib.util,json,sys; s=importlib.util.spec_from_file_location('cost',sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.query(json.loads(sys.stdin.read()),json.loads(sys.argv[2]),account_email='FIRST@EXAMPLE.TEST'))";
 const sql=execFileSync('python3',['-B','-c',code,fileURLToPath(new URL('../../../scripts/diagnose-analyzer-cost-staging.py',import.meta.url)),JSON.stringify([b.id])],{input:JSON.stringify(settings),encoding:'utf8'});
 const results:any=await pg.owner.query(sql),report=(Array.isArray(results)?results:[results]).flatMap((r:any)=>r.rows).find((r:any)=>r.json_build_object)?.json_build_object;
 assert.equal(report.version,'analyzer-cost-diagnostic/1');assert.equal(report.paidCalls,0);assert.equal(report.requests.length,1);assert.equal(report.requests[0].calls,2);assert.equal(report.requests[0].inputTokens,1000);assert.equal(report.requests[0].outputTokens,100);
 assert.equal(report.accountFound,true);assert.equal(report.requests[0].requestFound,true);assert.equal(report.requests[0].modelCalls,2);
 assert.equal(report.requests[0].spentAtoms,'21960000');assert.equal(report.spentAtoms,'21960000');assert.equal(report.heldAtoms,'0');
 assert.ok(report.requests[0].billing.every((slot:any)=>slot.reportedModel===slot.model));assert.ok(report.requests[0].timings);assert.equal(calls,2,'Diagnosis must not dispatch');
});

test('off-topic is free, ordinary AI explanation consumes one unit and neither reads the financial catalog', async () => {
  const b = await body(); outputs = [{ version: assistantVersion, topic: 'unrelated', action: 'redirect' }];
  const off = await run({ ...b, text: 'Почему белка рыжая?' }); assert.equal(off.statusCode, 200, off.body); assert.equal(off.json().answer.mode, 'redirect');assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n,'0');
  outputs = [{ version: assistantVersion, topic: 'general_finance', action: 'explain' }, { text: 'Инфляция уменьшает покупательную способность денег.' }];
  const explained = await run({ ...b, id: randomUUID(), text: 'Объясни связь ликвидности и сроков обязательств.' }); assert.equal(explained.statusCode, 200, explained.body); assert.equal(explained.json().answer.mode, 'ai'); assert.equal(calls, 3);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n, '1');
  assert.equal((await pg.owner.query('SELECT conversation FROM finance.assistant_conversation')).rows[0].conversation.turns.length, 2);
  for (const input of outgoing) assert.equal('catalog' in input, false);
});

test('unknown delivery retains cost hold, produces no task unit and blocks another paid request', async () => {
  const b = await body(); behavior = 'timeout';
  const failed = await run(b); assert.equal(failed.statusCode, 200, failed.body); assert.equal(failed.json().code, 'ASSISTANT_DELIVERY_UNKNOWN'); assert.equal(calls, 1);
  behavior = 'normal'; outputs = [plan([set('metric', 'expenses')])];
  const again = await run(b); assert.equal(again.statusCode, 200, again.body); assert.equal(calls, 1);
  const next = await run({ ...b, id: randomUUID() }); assert.equal(next.statusCode, 200, next.body); assert.equal(calls, 1);
  const hold = (await pg.owner.query('SELECT state,reserved_atoms FROM commerce.ai_cost_reservation')).rows[0]; assert.equal(hold.state, 'unknown'); assert.ok(BigInt(hold.reserved_atoms) > 0n);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n, '0');
});

test('a changed body, foreign chat and stale UI revision fail before any new model dispatch', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])];
  assert.equal((await run(b)).statusCode, 200); assert.equal(calls, 2);
  const changed = await run({ ...b, text: 'Доходы' }); assert.equal(changed.statusCode, 409, changed.body);
  const foreign = await run({ ...b, id: randomUUID(), chatId: randomUUID() }); assert.equal(foreign.statusCode, 409, foreign.body);
  const stale = await run({ ...b, id: randomUUID(), globalRevision: 999 }); assert.equal(stale.statusCode, 409, stale.body); assert.equal(calls, 2);
});

test('chat deletion during HTTP settles actual cost, removes private state and never resurrects a reply', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])];
  onDispatch = async () => { onDispatch = undefined; const removed = await request('/finance/analyzer-chat', { id: b.chatId, delete: true }); assert.equal(removed.statusCode, 200, removed.body); };
  const reply = await run(b); assert.equal(reply.statusCode, 409, reply.body); assert.equal(calls, 1);
  for (const table of ['assistant_run', 'assistant_conversation', 'analyzer_task_request', 'analyzer_message']) assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.' + table)).rows[0].n, '0');
  assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state, 'settled');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_request')).rows[0].n, '1');
  assert.equal((await pg.owner.query('SELECT state FROM commerce.analyzer_request')).rows[0].state, 'completed');
});

test('an access revocation during HTTP prevents another call and any financial result while preserving actual cost', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])];
  onDispatch = async () => { onDispatch = undefined; await pg.owner.query("UPDATE identity.security_state SET status='suspended' WHERE user_id='first'"); };
  const reply = await run(b); assert.equal(reply.statusCode, 403, reply.body); assert.equal(calls, 1);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_message')).rows[0].n, '0');
  assert.equal((await pg.owner.query('SELECT state FROM commerce.ai_cost_reservation')).rows[0].state, 'settled');
});

test('RLS hides assistant history and receipts from another owner and denies the control role', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])]; assert.equal((await run(b)).statusCode, 200);
  await within(async db => { for (const table of ['assistant_profile', 'assistant_conversation', 'assistant_run']) assert.equal((await db.query('SELECT count(*) AS n FROM finance.' + table)).rows[0].n, '0'); }, 'second');
  await assert.rejects(pg.control.query('SELECT * FROM finance.assistant_run'), /permission denied/);
});

test('a profile or UI change during HTTP invalidates the calculation without discarding the last successful task', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])]; assert.equal((await run(b)).statusCode, 200);
  const before = (await pg.owner.query('SELECT conversation FROM finance.assistant_conversation')).rows[0].conversation;
  outputs = [plan([set('grouping', 'category_totals')], 'continue')];
  onDispatch = async () => { onDispatch = undefined; assert.equal((await request('/finance/assistant-profile', { timezone: 'America/Los_Angeles' })).statusCode, 200); };
  const failed = await run({ ...b, id: randomUUID(), text: 'Пожалуйста, покажи расходы по категориям' }); assert.equal(failed.statusCode, 409, failed.body);
  assert.deepEqual((await pg.owner.query('SELECT conversation FROM finance.assistant_conversation')).rows[0].conversation, before);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n, '1');
});

test('simultaneous duplicate and same-chat requests cannot dispatch twice or overwrite the first reply', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])];
  let unblock!: () => void, signal!: () => void;
  const barrier = new Promise<void>(resolve => { unblock = resolve; });
  const dispatched = new Promise<void>(resolve => { signal = resolve; });
  onDispatch = async () => { onDispatch = undefined; signal(); await barrier; };
  const first = run(b).then(r => r);
  try {
    await dispatched;
    const duplicate = await run(b); assert.equal(duplicate.statusCode, 409, duplicate.body);
    const sameChat = await run({ ...b, id: randomUUID() }); assert.equal(sameChat.statusCode, 409, sameChat.body);
    assert.equal(calls, 1);
  } finally { unblock(); }
  const reply = await first; assert.equal(reply.statusCode, 200, reply.body); assert.equal(calls, 2);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.analyzer_message')).rows[0].n, '1');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n, '1');
});

test('today is resolved in each saved profile timezone, without converting date-only bank facts', async () => {
  const b = await body();
  for (const timezone of ['Asia/Vladivostok', 'America/Los_Angeles']) {
    assert.equal((await request('/finance/assistant-profile', { timezone })).statusCode, 200);
    outputs = [plan([set('metric', 'expenses'), set('period', 'сегодня')])];
    const reply = await run({ ...b, id: randomUUID(), text: 'Расходы сегодня' }); assert.equal(reply.statusCode, 200, reply.body);
    const input = outgoing.at(-2), day = input.calendar.currentDate;
    assert.equal(input.calendar.timezone, timezone);
    assert.equal(reply.json().answer.query.filter.from, day); assert.equal(reply.json().answer.query.filter.through, day);
  }
  const dates = (await pg.owner.query('SELECT DISTINCT operation_date FROM finance.source_observation')).rows;
  assert.deepEqual(dates, [{ operation_date: { precision: 'day', date: '2026-09-02' } }]);
});

test('a follow-up recalculates current user corrections while the old answer remains a historical snapshot', async () => {
  const b = await body(); outputs = [plan([set('metric', 'expenses')])];
  const original = await run(b); assert.equal(original.statusCode, 200, original.body); assert.equal(original.json().answer.result.totals.expenses, '24690');
  await within(async db => {
    await db.query(`UPDATE finance.transaction SET semantics=jsonb_set(semantics,'{role}','{"value":"neutral","source":"user","confidence":100,"userVerified":true}'::jsonb) WHERE user_id='first' AND id=ANY($1::uuid[])`, [operationIds]);
    await db.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
  });
  outputs = [plan([set('grouping', 'category_totals')], 'continue')];
  const updated = await run({ ...b, id: randomUUID(), text: 'А по категориям?' }); assert.equal(updated.statusCode, 200, updated.body); assert.equal(updated.json().answer.result.totals.expenses, '0');
  const old = (await pg.owner.query('SELECT answer FROM finance.analyzer_message WHERE id=$1', [b.id])).rows[0].answer;
  assert.equal(old.result.totals.expenses, '24690');
});

test('one structural repair is accounted and cannot execute model-generated SQL or exceed three calls', async () => {
  const b = await body(), valid = plan([set('metric', 'expenses')]);
  outputs = [{ ...valid, sql: 'DROP TABLE finance.transaction' }, valid];
  const reply = await run(b); assert.equal(reply.statusCode, 200, reply.body); assert.equal(reply.json().code, 'FINANCIAL_QUERY'); assert.equal(calls, 3);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.transaction')).rows[0].n, '2');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n, '3');
});

test('two different chats with one remaining paid unit cannot dispatch an uncovered reservation', async () => {
  await pg.owner.query("UPDATE commerce.access_paid_window SET quota=1 WHERE user_id='first'");
  const {customerAiBudget}=await import('../src/customer-ai-budget.ts');
  assert.equal((await within(db=>customerAiBudget(db,'first'))).remaining,1);
  const first = await body(), second = await body(); outputs = [plan([set('metric', 'expenses')])];
  const replies = await Promise.all([run(first), run(second)]);
  for (const reply of replies) assert.equal(reply.json().code,'AI_USER_COST_EXHAUSTED',reply.body);
  assert.equal(calls,0);
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.analyzer_usage')).rows[0].n,'0');
  assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n,'0');
});

test('browser initialization cannot overwrite a timezone chosen on another device', async () => {
  const initial = await request('/finance/assistant-profile', { timezone: 'America/Los_Angeles', initialize: true });
  assert.equal(initial.statusCode, 200, initial.body); assert.equal(initial.json().timezone, 'Asia/Vladivostok');
  const changed = await request('/finance/assistant-profile', { timezone: 'America/Los_Angeles' });
  assert.equal(changed.json().timezone, 'America/Los_Angeles');
  assert.equal(calls, 0);
});

test('a one-connection pool can complete a request without waiting for a second connection', { timeout: 15000 }, async () => {
  const b = await body(), pool = new Pool({ ...pg.finance.options, max: 1 });
  const smallProvider = createTestAssistantProvider(pool, fetcher, { projectId: 'test/assistant-small-pool', projectPeriodStart: '2020-01-01T00:00:00Z', projectPeriodEnd: '2100-01-01T00:00:00Z', projectLimitRub: '45' });
  const target = await createServer({ ...config, pool, assistantProvider: smallProvider });
  try {
    outputs = [plan([set('metric', 'expenses')])];
    const reply = await run(b, target); assert.equal(reply.statusCode, 200, reply.body); assert.equal(reply.json().code, 'FINANCIAL_QUERY'); assert.equal(calls, 2);
    assert.equal(pool.totalCount, 1);
  } finally { await target.close(); await pool.end(); }
});


async function stagingConfig(t: any, maximumCalls = 2, allowedEmails = ['first@example.test'], clock = () => new Date(), monthly = false, strong = false, diagnostic = false) {
  const at = clock(), metadata = { id: 'openai/gpt-oss-120b', context_length: 131072, max_model_len: 131072 };
  const raw = { ...(diagnostic?{monthly:{version:'cashneuro-staging-monthly/3',limitRub:null,ledgerReferenceRub:'100',activatedAt:at.toISOString()}}:monthly ? { monthly: { version:'cashneuro-staging-monthly/1',limitRub:'100',activatedAt:at.toISOString() } } : {}), realm:'staging/finance',apiKey:'synthetic-staging-key-for-tests-only',allowedEmails,
    sourceSha256:'a'.repeat(64),modelMetadataSha256:createHash('sha256').update(JSON.stringify(metadata)).digest('hex'),maximumCalls,
    admission:{budgetSha256:'b'.repeat(64),spentAtoms:'0',calls:60-maximumCalls,stageCapAtoms:'10000000000',stageMaximumCalls:60},
    tariffCheckedAt:new Date(at.getTime()-1000).toISOString(),tariffSource:assistantTariffSource,expiresAt:new Date(at.getTime()+3600000).toISOString(),
    cost:{projectId:monthly ? 'staging/assistant-monthly' : 'test/assistant-staging',projectPeriodStart:new Date(at.getTime()-1000).toISOString(),projectPeriodEnd:new Date(at.getTime()+3600000).toISOString(),projectLimitRub:'10',
      price:{version:'test-staging',currency:'RUB',inputRubPerMillion:'15.86',outputRubPerMillion:'61'}},
  };
  const provider = await createStagingAssistantProvider(pg.finance,raw,async (url,options) => {
    if(String(url).endsWith('/models'))return new Response(JSON.stringify({data:[metadata,...(strong?[{id:'deepseek-ai/DeepSeek-V4-Pro',context_length:1048576,max_model_len:1048576}]:[])]}));
    if(String(url)===assistantTariffSource&&options?.method==='GET')return new Response(syntheticTariffPdf(),{headers:{'content-type':'application/pdf'}});
    return fetcher(url,options);
  },raw.sourceSha256,clock,undefined,strong,{sealedAcceptance:strong||diagnostic});
  assert.equal(JSON.stringify(provider.binding).includes(raw.apiKey),false); assert.equal(JSON.stringify(provider.binding).includes(allowedEmails[0]!),false);
  const dir=await mkdtemp(join(tmpdir(),'assistant-staging-kms-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const realm='staging/finance',rsa=generateKeyPairSync('rsa',{modulusLength:2048}),auth=join(dir,'auth.json'),wrapped=join(dir,'wrapped.json');
  await writeFile(auth,JSON.stringify({id:'synthetic',service_account_id:kmsRealms[realm].accountId,private_key:rsa.privateKey.export({type:'pkcs8',format:'pem'})}),{mode:0o600});
  await writeFile(wrapped,JSON.stringify({v:1,realm,keyId:kmsRealms[realm].keyId,versionId:'synthetic-version',ciphertext:'YQ=='}),{mode:0o600});
  t.mock.method(globalThis,'fetch',async(url: string)=>new Response(JSON.stringify(url.includes('/iam/')?{iamToken:'synthetic-token',expiresAt:new Date(Date.now()+3600000).toISOString()}:{keyId:kmsRealms[realm].keyId,versionId:'synthetic-version',plaintext:config.wrappingKey.toString('base64')})));
  const key=await unlockKmsKey(realm,auth,wrapped);t.after(()=>key.destroy());
  return { config:{...config,environment:'staging' as const,baseURL:'https://test.cashneuro.ru',origin:'https://test.cashneuro.ru',assistantProvider:provider,wrappingKey:key.bytes,kmsKey:key},raw };
}
const stageRun = (target: Awaited<ReturnType<typeof createServer>>, b: Awaited<ReturnType<typeof body>>) => target.fastify.inject({method:'POST',url:'/finance/analyzer-task',payload:b,headers:{origin:'https://test.cashneuro.ru',cookie,'content-type':'application/json'}});

test('all-Staging analyzer admits a verified account outside the legacy email list and keeps its non-synthetic workspace private',async t=>{
  const stage=await stagingConfig(t,2,['second@example.test'],undefined,true,true);
  assert.equal(stage.config.assistantProvider.allowed('first@example.test'),false);
  const target=await createServer({...stage.config,analyzerNextAll:true});
  const post=(path:string,payload:unknown)=>target.fastify.inject({method:'POST',url:path,payload:payload as Record<string,unknown>,headers:{origin:'https://test.cashneuro.ru',cookie,'content-type':'application/json'}});
  try{
    const state=await post('/finance/analyzer-state',{});
    assert.equal(state.statusCode,200,state.body);
    assert.equal(state.json().modelAvailability.strong,'ready');
    assert.equal(state.json().syntheticStrongEligible,false);
    assert.equal(state.json().syntheticAcceptance,undefined);
    const chat=await post('/finance/analyzer-chat',{id:randomUUID(),create:true});
    assert.equal(chat.statusCode,200,chat.body);
    const context=await post('/finance/analyzer-context',{generation});
    assert.equal(context.statusCode,200,context.body);
    const local=await stageRun(target,{id:randomUUID(),chatId:chat.json().id,chatEpoch:chat.json().chatEpoch,
      generation,globalRevision:context.json().revision,text:'Покажи расходы за сентябрь 2026'});
    assert.equal(local.statusCode,200,local.body);
    assert.equal(local.json().result.status,'completed',local.body);
    assert.equal(local.json().result.understandingCalls,0);
    await pg.owner.query("UPDATE identity.security_state SET status='suspended' WHERE user_id='first'");
    const denied=await post('/finance/analyzer-state',{});
    assert.ok([401,403].includes(denied.statusCode),denied.body);
    assert.equal(calls,0);
  }finally{await target.close();}
});

for (const scenario of ['prior-reported', 'current-reported', 'prior-unknown'] as const) {
  test(`monthly Staging ledger separates access quota and preserves legacy history: ${scenario}`, async t => {
    const at = new Date(), month = monthlyPeriod(at), start = Date.parse(month.projectPeriodStart);
    const accessAnchor = new Date(start - 20 * 86400000).toISOString();
    let quotaStart = new Date(accessAnchor);
    for (;;) { const next = new Date(quotaStart); next.setUTCMonth(next.getUTCMonth()+1); if (next>at) break; quotaStart=next; }
    await pg.owner.query("UPDATE commerce.access_cycle SET anchor_at=$1 WHERE user_id='first'", [accessAnchor]);
    const legacyId = randomUUID(), created = new Date(start + (scenario === 'current-reported' ? 1 : -86400000)).toISOString();
    await pg.owner.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,created_at,usage_state,input_tokens,output_tokens,anchor_at,period_start)
      VALUES('first',$1,'plan',$2,$3,'synthetic-legacy','legacy/1',$4,$5,$6,$7,$8,$8)`,
      [legacyId,'c'.repeat(64),scenario === 'prior-unknown' ? 'unknown' : 'completed',created,
        scenario === 'prior-unknown' ? 'unknown' : 'reported',scenario === 'prior-unknown' ? null : 9809,scenario === 'prior-unknown' ? null : 254,accessAnchor]);
    const old = (await pg.owner.query('SELECT * FROM commerce.analyzer_request WHERE request_id=$1', [legacyId])).rows;
    const b = await body(), staging = await stagingConfig(t, 2, ['first@example.test'], () => at, true), target = await createServer(staging.config);
    try {
      outputs = [plan([set('metric','expenses')])];
      const result = await stageRun(target,b);
      assert.equal(result.statusCode,200,result.body);
      assert.equal(result.json().code,scenario === 'prior-reported' ? 'FINANCIAL_QUERY' : 'AI_COST_RECONCILIATION_REQUIRED',result.body);
      assert.equal(calls,scenario === 'prior-reported' ? 2 : 0);
      assert.deepEqual((await pg.owner.query('SELECT * FROM commerce.analyzer_request WHERE request_id=$1', [legacyId])).rows,old);
      assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE request_id=$1', [legacyId])).rows[0].n,0);
      if (scenario === 'prior-reported') {
        const receipt = (await pg.owner.query(`SELECT c.anchor_at=$2::timestamptz AS money_anchor,c.period_start=$2::timestamptz AS money_period,
          r.anchor_at=$3::timestamptz AS quota_anchor,r.period_start=$4::timestamptz AS quota_period,c.state
          FROM commerce.ai_cost_reservation c JOIN commerce.analyzer_request r USING(user_id,request_id,step) WHERE c.request_id=$1`, [b.id,month.projectPeriodStart,accessAnchor,quotaStart.toISOString()])).rows;
        assert.equal(receipt.length,2);
        assert.ok(receipt.every(r => r.money_anchor && r.money_period && r.quota_anchor && r.quota_period && r.state === 'settled'));
        assert.equal((await pg.owner.query("SELECT sum(units)::int AS n FROM commerce.analyzer_usage WHERE user_id='first' AND anchor_at=$1 AND period_start=$2",[accessAnchor,quotaStart.toISOString()])).rows[0].n,1);
      } else {
        assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation')).rows[0].n,0);
      }
    } finally { await target.close(); }
  });
}

test('the real Staging configuration uses KMS, preserves prior call admission and enforces the shared pilot ceiling', async t => {
  const b=await body(),staging=await stagingConfig(t),target=await createServer(staging.config);
  try {
    outputs=[plan([set('metric','expenses')])];
    const first=await stageRun(target,b);assert.equal(first.statusCode,200,first.body);assert.equal(first.json().code,'FINANCIAL_QUERY');assert.equal(calls,2);
    const next=await stageRun(target,{...b,id:randomUUID()});assert.equal(next.statusCode,200,next.body);assert.equal(next.json().code,'ASSISTANT_PILOT_CALL_LIMIT');assert.equal(calls,2);
    assert.equal((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n,'2');
    const replay=await stageRun(target,b);assert.equal(replay.statusCode,200,replay.body);assert.equal(calls,2);
  } finally {await target.close();}
});

test('a Staging account outside the explicit allowlist cannot dispatch', async t => {
  const b=await body(),staging=await stagingConfig(t,2,['different@example.test']),target=await createServer(staging.config);
  try {const reply=await stageRun(target,b);assert.equal(reply.statusCode,403,reply.body);assert.equal(calls,0);}finally{await target.close();}
});

test('expired Staging authorization blocks a fresh POST without resetting known cost', async t => {
  let at=new Date();const b=await body(),staging=await stagingConfig(t,4,['first@example.test'],()=>at),target=await createServer(staging.config);
  try {
    outputs=[plan([set('metric','expenses')])];assert.equal((await stageRun(target,b)).statusCode,200);assert.equal(calls,2);
    const before=(await pg.owner.query('SELECT spent_atoms FROM commerce.ai_project_budget')).rows[0].spent_atoms;
    at=new Date(at.getTime()+3600001);
    const reply=await stageRun(target,{...b,id:randomUUID()});assert.equal(reply.statusCode,200,reply.body);assert.equal(reply.json().code,'ASSISTANT_STAGING_CONFIGURATION_DENIED');assert.equal(calls,2);
    assert.equal((await pg.owner.query('SELECT spent_atoms FROM commerce.ai_project_budget')).rows[0].spent_atoms,before);
  }finally{await target.close();}
});

test('the pilot call ceiling includes another tenant without exposing their private cost receipts',async t=>{
 const b=await body(),staging=await stagingConfig(t,2,['first@example.test','second@example.test']),target=await createServer(staging.config),provider=staging.config.assistantProvider!;
 try{
  outputs=[plan([set('metric','expenses')])];assert.equal((await stageRun(target,b)).statusCode,200);assert.equal(calls,2);
  await assert.rejects(within(async db=>{
   const id=randomUUID(),at=provider.policy.projectPeriodStart;
   await db.query(`INSERT INTO commerce.analyzer_request(user_id,request_id,step,fingerprint,state,provider,model,period_start,anchor_at,usage_state) VALUES('second',$1,'classification',$2,'sent','synthetic',$3,$4,$4,'not_sent')`,[id,'c'.repeat(64),provider.model.bound.modelVersion,at]);
   await reserveCost(db,{userId:'second',requestId:id,step:'classification',anchorAt:at,periodStart:at},provider.policy,provider.model.bound);
   await provider.authorizeDispatch(db);
  },'second'),/ASSISTANT_PILOT_CALL_LIMIT/);
  assert.equal((await pg.owner.query('SELECT dispatch_count FROM commerce.ai_project_budget')).rows[0].dispatch_count,2);
  assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id='second'")).rows[0].n,0);
 }finally{await target.close();}
});

test('deterministic calculator returns exact code results, charges once and preserves every financial source',async()=>{
 const b={...await body(),text:'Аннуитет 100 рублей, 12% годовых, один месяц'},before=(await pg.owner.query('SELECT id,source_observation_id,corrections,semantics FROM finance.transaction ORDER BY id')).rows;
 outputs=[{version:assistantVersion,topic:'general_finance',action:'calculate',calculation:{kind:'loan',principalRubles:'100',annualRatePercent:'12',months:1,payment:'annuity'}}];
 const result=await run(b);assert.equal(result.statusCode,200,result.body);assert.equal(result.json().code,'FINANCIAL_CALCULATION');assert.equal(result.json().answer.calculation.totalPaidMinor,'10100');assert.equal(result.json().answer.calculation.interestMinor,'100');assert.equal(calls,2);
 assert.deepEqual((await pg.owner.query('SELECT id,source_observation_id,corrections,semantics FROM finance.transaction ORDER BY id')).rows,before);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.action')).rows[0].n,'0');assert.equal((await pg.owner.query('SELECT sum(units) AS n FROM commerce.analyzer_usage')).rows[0].n,'1');
 const replay=await run(b);assert.deepEqual(replay.json(),result.json());assert.equal(calls,2);assert.equal((await pg.owner.query('SELECT sum(units) AS n FROM commerce.analyzer_usage')).rows[0].n,'1');
 for(const v of outgoing){const text=JSON.stringify(v);assert.ok(!text.includes(account));assert.ok(!operationIds.some(id=>text.includes(id)));}
});

test('natural account proposal without a query cannot write until exact preview and explicit commit, then supports Undo',async()=>{
 const b={...await body(),text:'Переименуй счёт Synthetic account в Мой основной счёт'},old=(await pg.owner.query('SELECT display_name FROM finance.account WHERE id=$1',[account])).rows[0].display_name;
 outputs=[{version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'account',name:old,patch:{name:'Мой основной счёт'}}}];
 const result=await run(b);assert.equal(result.statusCode,200,result.body);assert.equal(result.json().code,'CHANGE_PROPOSED');assert.equal(result.json().answer.query,undefined);assert.equal(calls,2);
 const tool={name:'finance_action',answerId:b.id,intent:result.json().answer.proposal.intent};
 assert.equal((await pg.owner.query('SELECT display_name FROM finance.account WHERE id=$1',[account])).rows[0].display_name,old);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.action')).rows[0].n,'0');
 const forged=await request('/finance/analyzer-propose',{actionId:randomUUID(),tool:{...tool,intent:{...tool.intent,patch:{name:'Подменено клиентом'}}}});assert.equal(forged.statusCode,409,forged.body);assert.equal(forged.json().code,'ANALYZER_PROPOSAL_CHANGED');
 const actionId=randomUUID(),preview=await request('/finance/analyzer-propose',{actionId,tool});assert.equal(preview.statusCode,200,preview.body);assert.equal(preview.json().requiresConfirmation,true);assert.equal((await pg.owner.query('SELECT display_name FROM finance.account WHERE id=$1',[account])).rows[0].display_name,old);
 const committed=await request('/finance/commit',{actionId});assert.equal(committed.statusCode,200,committed.body);assert.equal((await pg.owner.query('SELECT display_name FROM finance.account WHERE id=$1',[account])).rows[0].display_name,'Мой основной счёт');
 assert.deepEqual((await request('/finance/commit',{actionId})).json(),committed.json());
 const w=await within(db=>financeView(db,'first')),undoId=randomUUID();const undo=await request('/finance/preview',{actionId:undoId,generation:w.generation,revision:w.revision,intent:{kind:'undo',id:randomUUID(),value:actionId}});assert.equal(undo.statusCode,200,undo.body);assert.equal((await request('/finance/commit',{actionId:undoId})).statusCode,200);assert.equal((await pg.owner.query('SELECT display_name FROM finance.account WHERE id=$1',[account])).rows[0].display_name,old);
});

test('natural operation changes require a current last-answer scope and freeze exact IDs before preview',async()=>{
 const b=await body(),change={version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'answer_operations',patch:{comment:'Из проверенного ответа'}}};
 outputs=[change];const missing=await run({...b,text:'Добавь комментарий операциям этого ответа'});assert.equal(missing.json().code,'ASSISTANT_CHANGE_SCOPE_REQUIRED');assert.equal(missing.json().answer.proposal,undefined);
 outputs=[plan([set('metric','expenses')])];const read=await run({...b,id:randomUUID(),text:'Покажи мои расходы'});assert.equal(read.json().code,'FINANCIAL_QUERY');
 const proposalId=randomUUID();outputs=[change];const proposed=await run({...b,id:proposalId,text:'Добавь комментарий операциям этого ответа'});assert.equal(proposed.json().code,'CHANGE_PROPOSED');const p=proposed.json().answer.proposal;assert.deepEqual(new Set(p.intent.operationIds),new Set(operationIds));
 const tool={name:'finance_action',answerId:proposalId,intent:p.intent},actionId=randomUUID();const preview=await request('/finance/analyzer-propose',{actionId,tool});assert.equal(preview.statusCode,200,preview.body);assert.equal(preview.json().requiresConfirmation,true);
 const commit=await request('/finance/commit',{actionId});assert.equal(commit.statusCode,200,commit.body);assert.deepEqual(new Set((await pg.owner.query("SELECT id FROM finance.transaction WHERE comment='Из проверенного ответа'")).rows.map(r=>r.id)),new Set(operationIds));
});

test('program grouped statistics use current owned rows and immutable answer scope',async()=>{
 const b=await body();b.text='Сравни медианные расходы по магазинам';outputs=[{...plan([set('metric','expenses'),set('grouping','merchant')]),options:{statistic:'median'}}];
 const first=await run(b);assert.equal(first.statusCode,200,first.body);assert.equal(first.json().code,'FINANCIAL_QUERY',first.body);const a=first.json().answer;assert.equal(a.query.grouping,'merchant');assert.equal(a.analysis.value,'12345');assert.equal(a.analysis.count,2);assert.equal(a.result.totals.expenses,'24690');
 const message=(await request('/finance/analyzer-state',{chatId:b.chatId})).json().chats.flatMap((c:any)=>c.messages).find((m:any)=>m.id===b.id);assert.equal(message.answer.analysis.value,a.analysis.value);
 const timings=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',['first',b.id])).rows[0].receipt.result.timings;assert.equal(timings.calls.length,2);assert.ok(timings.preparedMs>=0);assert.equal(JSON.stringify(timings).includes(b.text),false);
});
test('program new personal rule is proposed, previewed and committed through ordinary authority',async()=>{
 const b=await body();b.text='Создай правило Restopay для будущих операций';outputs=[{version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'create_rule',name:'Restopay в продукты',conditions:{merchantEquals:'Restopay'},assignments:{categoryName:'Продукты',role:'expense'}}}];
 const reply=await run(b);assert.equal(reply.statusCode,200,reply.body);assert.equal(reply.json().code,'CHANGE_PROPOSED');const proposal=reply.json().answer.proposal;assert.equal(proposal.intent.kind,'rule');assert.equal(Number((await pg.owner.query('SELECT count(*) AS n FROM finance.rule WHERE user_id=$1',['first'])).rows[0].n),0);
 const actionId=randomUUID(),preview=await request('/finance/analyzer-propose',{actionId,tool:{name:'finance_action',answerId:b.id,intent:proposal.intent}});assert.equal(preview.statusCode,200,preview.body);assert.equal(preview.json().requiresConfirmation,true);
 const committed=await request('/finance/commit',{actionId});assert.equal(committed.statusCode,200,committed.body);const rule=(await pg.owner.query('SELECT conditions,assignments FROM finance.rule WHERE user_id=$1 AND id=$2',['first',b.id])).rows[0];assert.equal(rule.conditions.merchantEquals,'Restopay');assert.equal(rule.assignments.role,'expense');
});
test('program new budget keeps profile timezone and requires confirmed commit',async()=>{
 const b=await body();b.text='Создай месячный бюджет Продукты 5000 рублей за вычетом возвратов';outputs=[{version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'create_budget',name:'Продукты на месяц',amountRubles:'5000',period:'month',basis:'net',categoryName:'Продукты'}}];
 const reply=await run(b);assert.equal(reply.statusCode,200,reply.body);assert.equal(reply.json().code,'CHANGE_PROPOSED');const p=reply.json().answer.proposal;assert.equal(p.intent.definition.timezone,'Asia/Vladivostok');const actionId=randomUUID(),preview=await request('/finance/analyzer-propose',{actionId,tool:{name:'finance_action',answerId:b.id,intent:p.intent}});assert.equal(preview.statusCode,200,preview.body);const saved=await request('/finance/commit',{actionId});assert.equal(saved.statusCode,200,saved.body);assert.equal((await pg.owner.query('SELECT definition FROM finance.budget WHERE user_id=$1 AND id=$2',['first',b.id])).rows[0].definition.timezone,'Asia/Vladivostok');
});

test('program report preserves separate evidence, atomically creates and assigns a counterparty, and Undo restores both',async()=>{
 const b=await body();b.text='Покажи расходы по магазинам, посчитай десять процентов и создай контрагента для этих операций';
 outputs=[{version:assistantVersion,topic:'personal_finance',action:'report',report:{narration:'simple',steps:[
  {kind:'read',label:'Расходы',context:{mode:'new'},changes:[set('metric','expenses'),set('grouping','merchant')]},
  {kind:'calculate',label:'Десять процентов',calculation:{kind:'percentage',baseRubles:'0',percent:'10'},bindings:[{field:'baseRubles',ref:'s1.total'}]},
  {kind:'change',label:'Создать получателя',change:{kind:'create_counterparty',name:'Получатель из отчёта'}},
  {kind:'change',label:'Назначить получателя',fromStep:1,change:{kind:'answer_operations',patch:{counterpartyName:'Получатель из отчёта',comment:'Связанное изменение'}}}
 ]}},{blocks:[{kind:'conclusion',template:'Расходы {{s1.total}}.'}]}];
 const reply=await run(b);assert.equal(reply.statusCode,200,reply.body);assert.equal(reply.json().code,'FINANCIAL_REPORT',reply.body);
 const a=reply.json().answer;assert.equal(a.report.sections[0].answer.result.totals.expenses,'24690');assert.equal(a.report.sections[1].calculation.metrics[1].value,'2469');assert.equal(calls,3);assert.equal(a.proposal.intent.kind,'compound');
 const cpId=a.proposal.intent.items[0].id;assert.deepEqual(new Set(a.proposal.intent.items[1].operationIds),new Set(operationIds));
 assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.counterparty WHERE id=$1',[cpId])).rows[0].n,'0');
 const rows=await request('/finance/analyzer-answer-rows',{answerId:b.id,offset:0,section:1});assert.equal(rows.statusCode,200,rows.body);assert.ok(rows.json().points.length);
 const dependencyIds=(await pg.owner.query('SELECT transaction_id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2',['first',b.id])).rows.map(r=>r.transaction_id);assert.deepEqual(new Set(dependencyIds),new Set(operationIds));
 const tool={name:'finance_action',answerId:b.id,intent:a.proposal.intent},actionId=randomUUID();
 const altered=structuredClone(tool);altered.intent.items[0].patch.name='Подмена';assert.equal((await request('/finance/analyzer-propose',{actionId:randomUUID(),tool:altered})).json().code,'ANALYZER_PROPOSAL_CHANGED');
 const preview=await request('/finance/analyzer-propose',{actionId,tool});assert.equal(preview.statusCode,200,preview.body);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.counterparty WHERE id=$1',[cpId])).rows[0].n,'0');
 const saved=await request('/finance/commit',{actionId});assert.equal(saved.statusCode,200,saved.body);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.counterparty WHERE id=$1',[cpId])).rows[0].n,'1');assert.equal((await pg.owner.query("SELECT count(*) AS n FROM finance.transaction WHERE comment='Связанное изменение'")).rows[0].n,'2');
 const state=await within(db=>financeView(db,'first')),undoId=randomUUID();const undo=await request('/finance/preview',{actionId:undoId,generation:state.generation,revision:state.revision,intent:{kind:'undo',id:randomUUID(),value:actionId}});assert.equal(undo.statusCode,200,undo.body);const undone=await request('/finance/commit',{actionId:undoId});assert.equal(undone.statusCode,200,undone.body);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.counterparty WHERE id=$1',[cpId])).rows[0].n,'0');assert.equal((await pg.owner.query("SELECT count(*) AS n FROM finance.transaction WHERE comment='Связанное изменение'")).rows[0].n,'0');
});

test('program compound preview rolls back an earlier child if a later child is invalid',async()=>{
 const state=await within(db=>financeView(db,'first')),cpId=randomUUID(),actionId=randomUUID();
 const result=await request('/finance/preview',{actionId,generation:state.generation,revision:state.revision,intent:{kind:'compound',id:randomUUID(),items:[{kind:'counterparty',id:cpId,create:true,patch:{name:'Откатить',isSelf:false}},{kind:'operation',id:randomUUID(),patch:{comment:'Не существует'}}]}});
 assert.ok(result.statusCode>=400,result.body);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.counterparty WHERE id=$1',[cpId])).rows[0].n,'0');assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.action WHERE id=$1',[actionId])).rows[0].n,'0');
});

test('program remember derives future rule conditions from owned operations and never passes private IDs to the model',async()=>{
 const b=await body();b.text='Покажи расходы';outputs=[plan([set('metric','expenses')])];assert.equal((await run(b)).statusCode,200);
 const id=randomUUID();outputs=[{version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'remember_answer',name:'Запомнить магазин',assignments:{categoryName:'Продукты',role:'expense'}}}];
 const reply=await run({...b,id,text:'Запомни для следующих таких покупок продукты'});assert.equal(reply.json().code,'CHANGE_PROPOSED',reply.body);const proposal=reply.json().answer.proposal;assert.equal(proposal.intent.kind,'rule');assert.ok(Object.keys(proposal.intent.patch.conditions).length);assert.equal((await pg.owner.query('SELECT count(*) AS n FROM finance.rule WHERE id=$1',[id])).rows[0].n,'0');
 const actionId=randomUUID(),preview=await request('/finance/analyzer-propose',{actionId,tool:{name:'finance_action',answerId:id,intent:proposal.intent}});assert.equal(preview.statusCode,200,preview.body);assert.equal((await request('/finance/commit',{actionId})).statusCode,200);
 for(const input of outgoing)for(const operationId of operationIds)assert.equal(JSON.stringify(input).includes(operationId),false);
});

test('program next-period budget is distinguishable from current actual and report refuses future actual',async()=>{
 const b=await body();b.text='Создай бюджет на продукты со следующего месяца';outputs=[{version:assistantVersion,topic:'personal_finance',action:'propose_change',change:{kind:'create_budget',name:'Со следующего месяца',amountRubles:'1000',period:'month',basis:'net',applyFrom:'next'}}];
 const reply=await run(b);assert.equal(reply.json().code,'CHANGE_PROPOSED',reply.body);const actionId=randomUUID(),p=reply.json().answer.proposal;const preview=await request('/finance/analyzer-propose',{actionId,tool:{name:'finance_action',answerId:b.id,intent:p.intent}});assert.equal(preview.statusCode,200,preview.body);assert.equal((await request('/finance/commit',{actionId})).statusCode,200);
 outputs=[{version:assistantVersion,topic:'personal_finance',action:'report',report:{steps:[{kind:'budgets',label:'Бюджеты',request:{names:['Со следующего месяца']}}]}}];const result=await run({...b,id:randomUUID(),text:'Какой факт по этому бюджету?'});assert.equal(result.json().code,'FINANCIAL_REPORT',result.body);const item=result.json().answer.report.sections[0].budgets.items[0];assert.equal(item.indicator,null);assert.equal(item.upcomingLimit.limitMinor,'100000');
 outputs=[{version:assistantVersion,topic:'personal_finance',action:'report',report:{steps:[{kind:'budgets',label:'Будущий факт',request:{names:['Со следующего месяца'],date:'2099-01-01'}}]}}];const future=await run({...b,id:randomUUID(),text:'Покажи фактические расходы по бюджету в будущем'});assert.ok(future.json().answer.report.sections[0].error,future.body);
});

test('single diagnostic: genuine staging HTTP and PostgreSQL charge, exact owner/question/cap, no formal credential or unbounded fallback',async t=>{
 let lifecycleGrant:Record<string,unknown>|null=null;
 const {default:fs}=await import('node:fs/promises'),{syncBuiltinESMExports}=await import('node:module');
 const {prepareStandardAcceptance}=await import('../src/analyzer-acceptance-provision.ts');
 const {inspectAcceptanceSeal,acceptanceSealPathFor}=await import('../src/analyzer-acceptance-seal.ts');
 const {diagnosticDirectory}=await import('../src/analyzer-diagnostic-authorization.ts');
 const stage=await stagingConfig(t,2,['first@example.test'],undefined,true,false,true),target=await createServer({...stage.config,analyzerNextAll:true});
 const user='second',source=stage.raw.sourceSha256,sha='f'.repeat(40);
 try{
  const seal=await within(db=>prepareStandardAcceptance(db,user,source),user);
  const sealed=await within(db=>inspectAcceptanceSeal(db,user,source,seal),user);assert.ok(sealed);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES('second',now()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')");
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id='second'");
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('second-account','second','second','credential',$1,now(),now())",[await hashPassword(password)]);
  const login=await target.fastify.inject({method:'POST',url:'/auth/sign-in/email',payload:{email:'second@example.test',password},headers:{origin:stage.config.origin,'content-type':'application/json'}});
  assert.equal(login.statusCode,200);const cook=login.cookies.map(c=>c.name+'='+c.value).join('; ');
  const post=(path:string,v:unknown,h:Record<string,string>={},session=cook)=>target.fastify.inject({method:'POST',url:path,payload:v as Record<string,unknown>,headers:{cookie:session,origin:stage.config.origin,'content-type':'application/json',...h}});
  const chat=(await post('/finance/analyzer-chat',{id:randomUUID(),create:true})).json();
  const context=(await post('/finance/analyzer-context',{generation:seal.generation})).json(),req={id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch,generation:seal.generation,globalRevision:context.revision,text:'Среди магазинов за октябрь 2026 оставь только магазины с расходами более двух тысяч рублей.'};
  let run=randomUUID(),path=diagnosticDirectory+'/'+run+'.json';const url='/finance/analyzer-diagnostic',hdr={'x-cashneuro-diagnostic-run':run},sealPath=acceptanceSealPathFor('standard_ledger',user);
  const hashBody=(v:Record<string,unknown>)=>createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:1)))).digest('hex');
  const grant={version:'cashneuro-staging-diagnostic/1',run,request:req.id,user,source,sha,bodyHash:hashBody(req),seal:sealed.sealSha256,start:new Date(Date.now()-1000).toISOString(),end:new Date(Date.now()+220_000).toISOString(),capAtoms:'2230000000'};
  // Mock only filesystem evidence of trusted operator ownership; no /etc writes.
  const realOpen=fs.open.bind(fs),realStat=fs.lstat.bind(fs);
  t.mock.method(fs,'open',async(p:any,...args:any[])=>{
   if(typeof p==='string'&&(p.startsWith('/etc/cashneuro-analyzer-acceptance/')||p.startsWith(diagnosticDirectory+'/'))){
    const value=p===path?(lifecycleGrant??grant):p===sealPath?seal:null;
    if(!value)throw Object.assign(Error('no test file'),{code:'ENOENT'});const raw=Buffer.from(JSON.stringify(value));
    return {readFile:async(enc?:string)=>enc?raw.toString():raw,close:async()=>{},stat:async()=>({uid:0,nlink:1,mode:0o100644,size:raw.length,isFile:()=>true})};
   }return (realOpen as any)(p,...args);
  });
  t.mock.method(fs,'lstat',async(p:any,...args:any[])=>p==='/etc'||p===diagnosticDirectory||p==='/etc/cashneuro-analyzer-acceptance'?{uid:0,mode:0o40755,isDirectory:()=>true}:(realStat as any)(p,...args));
  t.mock.method(process,'cwd',()=>'/srv/cashneuro/staging/backend-releases/'+sha+'/apps/api');
  syncBuiltinESMExports();t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports();});
  assert.equal((await post(url,req)).statusCode,403);
  assert.equal((await post('/finance/analyzer-task',req,hdr)).statusCode,403);
  assert.equal((await post(url,{...req,text:req.text+'?'},hdr)).statusCode,403);
  assert.equal((await post(url,req,{...hdr,'x-cashneuro-acceptance-run':run})).statusCode,403);
  assert.equal((await post(url,req,hdr,cookie)).statusCode,403);
  grant.capAtoms='1000000000';assert.equal((await post(url,req,hdr)).statusCode,403);grant.capAtoms='2230000000';
  assert.equal(calls,0);
  const boundary=await import('../src/analyzer-diagnostic-authorization.ts');
  const actualGrant=await boundary.readDiagnostic(run);
  boundary.admitDiagnostic(actualGrant.value,run,user,source,req,new Date(),process.cwd(),stage.config.assistantProvider.model.bound,stage.config.assistantProvider.policy.price);
  const own=await within(db=>stage.config.assistantProvider.acceptanceWorkspace!(db,user),user);assert.equal(own?.sealSha256,sealed.sealSha256,'exact seal');
  await within(db=>stage.config.assistantProvider.forDiagnosticRequest!(db,user,run,req),user);
  // A deliberately malformed synthetic reply tests the failure/second-call barrier.
  behavior='invalid-json';const reply=await post(url,req,hdr);
  assert.equal(calls,1,reply.body);
  const rows=(await pg.owner.query("SELECT project_id,state,reported_input_tokens,reported_output_tokens,reserved_atoms::text,settled_atoms::text,step,anchor_at,period_start FROM commerce.ai_cost_reservation WHERE request_id=$1",[req.id])).rows;
  assert.equal(rows.length,1);assert.equal(rows[0].project_id,'staging/diagnostic/'+run);assert.equal(rows[0].state,'settled');assert.equal(rows[0].reserved_atoms,'2225201920');assert.equal(rows[0].step,'assistant_0');
  assert.equal(rows[0].settled_atoms,'10980000');assert.equal(rows[0].anchor_at.toISOString(),stage.config.assistantProvider.policy.projectPeriodStart);
  assert.equal(rows[0].reported_input_tokens,500);assert.equal(rows[0].reported_output_tokens,50);
  assert.equal(await pg.owner.query("SELECT count(*)::int n FROM commerce.ai_cost_reservation WHERE project_id LIKE 'staging/acceptance/%'").then(x=>x.rows[0].n),0);
  await post(url,req,hdr);assert.equal(calls,1);
  // A separately approved *synthetic* grant for the actual command's oracle:
  // observe the normal route, never force a model when the server can prove both reports.
  run=randomUUID();path=diagnosticDirectory+'/'+run+'.json';hdr['x-cashneuro-diagnostic-run']=run;
  const next=(await post('/finance/analyzer-chat',{id:randomUUID(),create:true})).json();
  const actual={...req,id:randomUUID(),chatId:next.id,chatEpoch:next.chatEpoch,text:'Сделай отдельные отчёты по расходам и доходам за октябрь 2026 года.'};
  Object.assign(grant,{run,request:actual.id,bodyHash:hashBody(actual)});
  const {intentVersion}=await import('../../../packages/analyzer/src/next/intent.ts');
  const intent=(action:string,parameters:unknown)=>({version:intentVersion,action,binding:{mode:'new'},parameters,presentation:{format:'auto',detail:'normal'}});
  const steps=['expenses','income'].map((metric,i)=>({key:'s'+(i+1),after:[],bindings:[],intent:intent('read',{metric,grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:'за октябрь 2026 года'}],options:{}})}));
  outputs=[{relevance:'financial',intent:intent('report',{steps})}];behavior='normal';
  const ok=await post(url,actual,hdr);assert.equal(ok.statusCode,200,ok.body);
  const out=ok.json();assert.equal(out.result.status,'completed',ok.body);
  assert.deepEqual(out.answer.report.sections.map((s:any)=>[s.answer.query.metric,s.answer.analysis.value]),[['expenses','610000'],['income','4530000']]);
  assert.ok(calls<=2);assert.equal(out.answer.proposal,undefined);
  const ids=[];for(const s of out.answer.report.sections){
   const q=s.answer.query,v=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...q.filter,metric:q.metric}}});
   assert.equal(v.statusCode,200,v.body);ids.push(v.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1).sort((a:number,b:number)=>a-b));}
  assert.deepEqual(ids,[[1,2,3,4,8],[5,9]]);
  // The actual Timeweb GPT-OSS amount field was ">1000" (the remaining synthetic
  // fields are the declared expected read). Exercise its real limited diagnostic path.
  for(const [text,expression,want,key,value,labels] of [
   ['Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.','>1000','240000','amountFrom','100001',[1]],
   ['Расходы на продукты по Т-Банку за октябрь 2026, только покупки строго дешевле 2400 рублей.','<2400','0','amountThrough','239999',[]],
   ['Расходы на продукты по Т-Банку за октябрь 2026, только покупки не выше 2400 рублей.','≤2400','240000','amountThrough','240000',[1]],
   ['Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.','>=1000',null,null,null,null],
   ['Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.','>900',null,null,null,null],
   ['Посчитай продукты по Т-Банку не выше 1000 рублей за октябрь 2026.','выше 1000 рублей',null,null,null,null],
   ['Посчитай продукты по Т-Банку >1000 рублей за октябрь 2026.','>100',null,null,null,null],
  ] as const){
   run=randomUUID();path=diagnosticDirectory+'/'+run+'.json';hdr['x-cashneuro-diagnostic-run']=run;
   const ch=(await post('/finance/analyzer-chat',{id:randomUUID(),create:true})).json();
   const body2={...req,id:randomUUID(),chatId:ch.id,chatEpoch:ch.chatEpoch,text};
   Object.assign(grant,{run,request:body2.id,bodyHash:hashBody(body2)});
   const conditions=[{field:'categories',op:'set',expression:'продукты'},{field:'bank',op:'set',expression:'Т-Банку'},
    {field:'period',op:'set',expression:'октябрь 2026'},{field:'amount',op:'set',expression},
    ...(text.includes('покупки')?[{field:'kind',op:'set',expression:'покупки'}]:[])];
   outputs=[{relevance:'financial',intent:intent('read',{metric:'expenses',comparison:'none',grouping:'none',conditions,options:{}})}];
   const before:number=calls;const resp=await post(url,body2,hdr);assert.equal(calls,before,resp.body);
   const v=resp.json();
   if(want===null){
    // Contradictory mock outputs were not consumed. Only the original exact source is executed.
    assert.equal(v.result.status,'completed',resp.body);assert.equal(v.answer.query.filter[text.includes('не выше')?'amountThrough':'amountFrom'],text.includes('не выше')?'100000':'100001');
    assert.equal(v.answer.query.filter.bankId,'tbank');assert.equal(v.answer.query.filter.categoryIds.length,1);continue;
   }
   assert.equal(v.result.status,'completed',resp.body);assert.equal(v.answer.analysis.value,want);
   assert.equal(v.answer.query.filter.bankId,'tbank');assert.equal(v.answer.query.filter[key!],value);
   const selected=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...v.answer.query.filter,metric:'expenses'}}});
   assert.deepEqual(selected.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1),labels);
  }
  // The actual complete paid replies, including the confused merchant role and missing category.
  const real=await import('./fixtures/grounded-ledger-receipts.ts');
  const diagnostic=async(text:string,output?:unknown,again?:{id:string;chatEpoch:string})=>{
   run=randomUUID();path=diagnosticDirectory+'/'+run+'.json';hdr['x-cashneuro-diagnostic-run']=run;
   const ch=again??(await post('/finance/analyzer-chat',{id:randomUUID(),create:true})).json<{id:string;chatEpoch:string}>();
   const body2={...req,id:randomUUID(),chatId:ch.id,chatEpoch:ch.chatEpoch,text};
   Object.assign(grant,{run,request:body2.id,bodyHash:hashBody(body2)});
   outputs=output?[structuredClone(output)]:[];const count=calls;
   const response=await post(url,body2,hdr);assert.equal(response.statusCode,200,response.body);
   return {v:response.json(),ch,used:calls-count};
  };
  // Prefer one exact owned child, not an alias of its parent. All amounts are
  // independently checked against the unchanged standard synthetic purchase rows.
  for(const [q,total,labels] of [
   ['Покажи расходы по категории «Рестораны и кафе» за ноябрь 2026','120000',[16]],
   ['За октябрь 2026 посчитай экономию, если сократить расходы по категории «Продукты» на 15%','400000',[1,3]]
  ] as const){
   const {v,used}=await diagnostic(q);assert.equal(v.result.status,'completed',JSON.stringify(v));assert.equal(used,0);assert.equal(v.answer.analysis.value,total);
   if(labels.length===2){assert.equal(v.answer.query.options.reductionPercent,15);assert.equal(v.answer.analysis.savings[0].savingMinor,'60000');}
   const pick=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...v.answer.query.filter,metric:'expenses'}}});
   assert.deepEqual(pick.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1).sort((a:number,b:number)=>a-b),labels);
   assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE request_id=$1',[grant.request])).rows[0].n,0);
  }
  // Ordinary staging endpoint, independent frozen oracles, and separately selected
  // PostgreSQL operation IDs. Exercise each named report frame, not only the bad phrase.
  {
   const {parseAcceptanceFixture,evaluateChecks,acceptanceValueAt}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
   const f=parseAcceptanceFixture(await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url),'utf8'));
   const cases=f.scenarios.filter(s=>/^(?:expense-category-share|expense-subcategory-breakdown|expenses-two-accounts|expenses-two-categories|independent-expense-slices)-/u.test(s.id));
   assert.equal(cases.length,20);
   for(const c of cases){
    await pg.owner.query('TRUNCATE identity.rate_limit'); // independent synthetic scenario
    const turn=c.turns[0]!,{v,used}=await diagnostic(turn.text);
    assert.equal(v.result.status,turn.status,c.id+': '+JSON.stringify(v.answer));assert.equal(used,0,c.id);assert.equal(v.result.replayed,false);
    assert.deepEqual(evaluateChecks(v,turn.checks),[],c.id);
    for(const {path,labels} of [...(turn.sectionSelections??[]),...(turn.selection?[{path:'answer.query',labels:turn.selection}]:[])]){
     const q=acceptanceValueAt(v,path) as {metric:string;filter:Record<string,unknown>};
     const pick=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...q.filter,metric:q.metric}}});
     assert.equal(pick.statusCode,200,pick.body);
     assert.deepEqual(pick.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1).sort((a:number,b:number)=>a-b),labels,c.id);
    }
    assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE request_id=$1',[grant.request])).rows[0].n,0,c.id);
   }
  }
  // The failed live structural request used a model-supplied object for period and amount.
  // Never rely on the model's serialization or silently accept normalized thresholds: every
  // source operand can be certified before provider dispatch (including direction and cents).
  {
   const q='За октябрь 2026 посчитай расходы по категории «Продукты» и по Т-Банку, покупки строго дороже 1000 рублей.';
   const sample={relevance:'financial',intent:intent('read',{metric:'expenses',options:{},grouping:null,comparison:null,conditions:[
    {op:'set',field:'categories',expression:'Продукты'},{op:'set',field:'period',expression:{from:'2026-10-01',through:'2026-10-31'}},
    {op:'set',field:'amount',expression:{minor:'100000',operator:'gt'}},{op:'set',field:'kind',expression:'purchase'},{op:'set',field:'bank',expression:'Т-Банк'}]})};
   const {v,used}=await diagnostic(q,sample);assert.equal(used,0);assert.equal(v.result.status,'completed',JSON.stringify(v));assert.equal(v.answer.analysis.value,'240000');
   const f=v.answer.query.filter;assert.equal(f.from,'2026-10-01');assert.equal(f.through,'2026-10-31');assert.equal(f.kind,'purchase');assert.equal(f.bankId,'tbank');
   assert.equal(f.amountFrom,'100001');assert.equal(f.categoryIds.length,1);assert.equal(v.answer.proposal,undefined);
   const pick=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...f,metric:'expenses'}}});
   assert.deepEqual(pick.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1),[1]);
  }
  for(const raw of [...real.paidLedgerReplies,{relevance:'ambiguous',intent:null}]){
   const {v,used}=await diagnostic(real.paidLedgerQuestion,raw);assert.equal(used,0);assert.equal(v.result.status,'completed',JSON.stringify(v));
   assert.equal(v.answer.analysis.value,'240000');assert.equal(v.answer.query.filter.bankId,'tbank');assert.equal(v.answer.query.filter.amountFrom,'100001');assert.equal(v.answer.query.filter.categoryIds.length,1);assert.equal(v.answer.query.filter.merchant,undefined);
   const pick=await post('/finance/operations-selection',{generation:seal.generation,revision:seal.revision,query:{filter:{...v.answer.query.filter,metric:'expenses'}}});
   assert.deepEqual(pick.json().operationIds.map((id:string)=>sealed.labels.indexOf(id)+1),[1]);
   assert.equal(v.result.understandingCalls,0);assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE request_id=$1',[grant.request])).rows[0].n,0);
  }
  // Real partial read: only a repository-owned category and explicit expenses metric are fixed.
  // The actual HTTP/mock-wire response describes a missing period, does not repeat either known field.
  const partQ='Покажи расходы в категории «Продукты» за тот период.';
  const clarify=await diagnostic(partQ,{relevance:'clarify',known:[],missing:{field:'period',quote:'за тот период'}});
  assert.equal(clarify.used,1,JSON.stringify(clarify.v));assert.equal(clarify.v.result.status,'ambiguous');assert.equal(clarify.v.answer.notice.code,'TASK_CLARIFICATION_REQUIRED');assert.match(clarify.v.answer.text,/За какой период/);assert.equal(clarify.v.answer.query,undefined);
  assert.equal(clarify.v.result.replayed,false);assert.equal(clarify.v.answer.clarificationDraft.question,partQ);assert.equal(clarify.v.answer.mode,'clarification');
  const rawGap=(await pg.owner.query("SELECT receipt#>>'{calls,0,value,relevance}' relevance,receipt#>>'{calls,0,value,missing,field}' field FROM finance.assistant_run WHERE request_id=$1 AND user_id=$2",[grant.request,user])).rows;
  assert.deepEqual(rawGap,[{relevance:'clarify',field:'period'}]);
  const scope=outgoing.at(-1)?.interpretation;assert.ok(scope,JSON.stringify(outgoing.at(-1)));
  assert.deepEqual(scope.locked.map((f:any)=>f.field).sort(),['categories','metric']);assert.ok(!JSON.stringify(scope).includes(sealed.labels[0]!));
  const resumed=await diagnostic('октябрь 2026',undefined,clarify.ch);assert.equal(resumed.used,0,JSON.stringify(resumed.v));assert.equal(resumed.v.result.status,'completed');assert.equal(resumed.v.answer.query.filter.from,'2026-10-01');assert.equal(resumed.v.answer.query.filter.through,'2026-10-31');assert.equal(resumed.v.answer.query.filter.categoryIds.length,1);
  const invalidDelta=await diagnostic(partQ,{relevance:'financial',intent:intent('read',{metric:'income',grouping:'none',comparison:'none',conditions:[],options:{}})});
  assert.equal(invalidDelta.used,1);assert.notEqual(invalidDelta.v.result.status,'completed');assert.equal(invalidDelta.v.answer.query,undefined);
  // A product error is not an unknown delivery. Observe the actual staging-shaped DB snapshot.
  {
   const sql=await readFile(new URL('../src/diagnostic-chat-snapshot.sql',import.meta.url),'utf8');
   const doc=JSON.parse((await pg.owner.query(sql,[user,invalidDelta.ch.id,invalidDelta.ch.chatEpoch,grant.request])).rows[0].evidence);
   const cost=doc.commercial.cost[0],quote=Number(cost.reserved);
   const evidence={doc,j:{run,request:grant.request,chat:invalidDelta.ch.id,chatEpoch:invalidDelta.ch.chatEpoch},
     r:{case:'probe',status:'FAIL',question:partQ,datasetUnchanged:true,freshReply:true,noProposal:true,totals:{receiptVerified:true,
      modelCalls:1,providerExercised:true,settledRub:String(Number(cost.spent)/1e9),heldRub:'0',finalConfiguredCostRub:String(Number(cost.spent)/1e9),
      inputTokens:cost.input,outputTokens:cost.output}},quote};
   const cmd="import sys,json,runpy; e=json.load(sys.stdin); b=runpy.run_path(sys.argv[1]); print(b['failed_execution_route'](**e))";
   const proof=execFileSync('/usr/bin/python3',['-IB','-c',cmd,fileURLToPath(new URL('../../../scripts/staging-ledger-batch.py',import.meta.url))],{input:JSON.stringify(evidence),encoding:'utf8'}).trim();
   assert.equal(proof,'weak_one',JSON.stringify({failed:invalidDelta.v.result.status,trace:doc.receipt.result.timings?.calls,dispatch:doc.commercial.dispatch,count:doc.messageCount}));
  }
  const abstain=await diagnostic(partQ,{relevance:'ambiguous',intent:null});
  assert.equal(abstain.used,1);assert.equal(abstain.v.result.status,'ambiguous');assert.equal(abstain.v.answer.query,undefined);
  const typo=await diagnostic('Покажи расходы в категории «Продуктв» за октябрь 2026.');assert.equal(typo.used,0);assert.equal(typo.v.answer.notice?.code,'TASK_ENTITY_CHOICE_REQUIRED');assert.ok(!typo.v.answer.query);
  const offered=typo.v.answer.entityChoices.find((o:any)=>o.label==='категория «Продукты»');assert.ok(offered);
  const reject=await diagnostic(offered.reply,undefined);assert.equal(reject.used,0);assert.equal(reject.v.answer.notice?.code,'TASK_ENTITY_CHOICE_STALE');
  const notSelected=await diagnostic('да',undefined,typo.ch);assert.equal(notSelected.used,0);assert.equal(notSelected.v.answer.notice?.code,'TASK_ENTITY_CHOICE_REQUIRED');assert.equal(notSelected.v.answer.query,undefined);
  const picked=await diagnostic(offered.reply,undefined,typo.ch);assert.equal(picked.used,0);assert.equal(picked.v.result.status,'completed',JSON.stringify(picked.v));assert.equal(picked.v.answer.query.filter.categoryIds.length,1);assert.equal(picked.v.answer.query.filter.from,'2026-10-01');
  const replay=await diagnostic(offered.reply,undefined,typo.ch);assert.equal(replay.used,0);assert.equal(replay.v.answer.notice?.code,'TASK_ENTITY_CHOICE_STALE');
  for(const [text,shape] of [
   ['Покажи график расходов по неделям за октябрь 2026','line'],
   ['График расходов за октябрь 2026, по неделям.','line'],
   ['Построй графки трат по неделям, за октябрь 2026!','line'],
   ['Покажи расходы по неделям за октябрь 2026 столбчатым графиком','bar'],
   ['Покажи линейный график расходов по неделям за октябрь 2026','line'],
   ['Покажи график расходов по категориям за октябрь 2026','bar'],
  ] as const){
   await pg.owner.query('TRUNCATE identity.rate_limit'); // independent synthetic scenario
   const x=await diagnostic(text);assert.equal(x.used,0,text);assert.equal(x.v.result.status,'completed',JSON.stringify(x.v));
   assert.equal(x.v.answer.presentation.format,'chart');assert.equal(x.v.answer.result.chart,shape);assert.equal(x.v.answer.analysis.value,'610000');
   assert.equal(x.v.answer.query.filter.from,'2026-10-01');assert.equal(x.v.answer.query.filter.through,'2026-10-31');
   if(!text.includes('категориям')){assert.equal(x.v.answer.query.options.granularity,'week');assert.deepEqual(x.v.answer.result.points.map((p:any)=>p.values.expenses),['240000','320000','0','50000','0']);}
  }
  // Ordinary goal inputs are not historical periods or purchase-price cutoffs.
  const goal1=await diagnostic('как мне накопить на квартиру за 3 месяца');
  assert.equal(goal1.used,0);assert.equal(goal1.v.result.status,'waiting',JSON.stringify(goal1.v));assert.match(goal1.v.answer.text,/всю стоимость жилья или только первоначальный взнос/);assert.match(goal1.v.answer.text,/3 мес/);
  const target1=await diagnostic('900 000 рублей',undefined,goal1.ch);assert.equal(target1.used,0);assert.match(target1.v.answer.text,/Сколько уже отложено/);
  const ready1=await diagnostic('с нуля',undefined,goal1.ch);assert.equal(ready1.used,0);assert.equal(ready1.v.result.status,'completed',JSON.stringify(ready1.v));
  assert.equal(ready1.v.answer.calculation.input.months,3);assert.equal(requiredFinancialMetric(ready1.v.answer.calculation,'monthly_addition'),'30000000');
  const goal2=await diagnostic('как мне накопить на квартиру стоимость 2млн?');
  assert.equal(goal2.used,0);assert.equal(goal2.v.result.status,'waiting',JSON.stringify(goal2.v));assert.match(goal2.v.answer.text,/2\s000\s000 ₽/);assert.match(goal2.v.answer.text,/готовы откладывать в месяц/);
  const term2=await diagnostic('3 месяца',undefined,goal2.ch);assert.equal(term2.used,0);assert.match(term2.v.answer.text,/Сколько уже отложено/);assert.match(term2.v.answer.text,/2\s000\s000 ₽/);assert.doesNotMatch(term2.v.answer.text,/За какой период/);
  const ready2=await diagnostic('500 тыс',undefined,goal2.ch);assert.equal(ready2.used,0);assert.equal(ready2.v.result.status,'completed',JSON.stringify(ready2.v));assert.equal(ready2.v.answer.calculation.input.months,3);assert.equal(requiredFinancialMetric(ready2.v.answer.calculation,'monthly_addition'),'50000000');
  await pg.owner.query('TRUNCATE identity.rate_limit');
  // New root-permitted, disposable chats only; real API/database and simulated provider.
  for(const [text,model,pin] of [[real.paidLedgerQuestion,false,false],[partQ,true,false],[real.paidLedgerQuestion,false,true]] as const){
   run=randomUUID();path=diagnosticDirectory+'/'+run+'.json';hdr['x-cashneuro-diagnostic-run']=run;
   const ch=randomUUID(),id=randomUUID(),url2='/finance/analyzer-diagnostic-chat',lh={'x-cashneuro-diagnostic-chat':run,host:'127.0.0.1:3000'};
   const g:Record<string,unknown>={version:'cashneuro-diagnostic-chat/1',phase:'open',run,request:id,user,chat:ch,epoch:null,sha,source,seal:sealed.sealSha256,plan:'b'.repeat(64),generation:seal.generation,revision:seal.revision,
    start:new Date(Date.now()-1000).toISOString(),end:new Date(Date.now()+220000).toISOString(),capAtoms:'2225201920',spentAtoms:null,archive:null,snapshot:null,receipt:null};
   const open={phase:'open',chat:ch,request:id},close={...open,phase:'retire'};lifecycleGrant=g;
   await pg.owner.query('TRUNCATE identity.rate_limit'); // independent synthetic scenario, no runtime rate change
   assert.equal((await post(url2,open,lh,cookie)).statusCode,403);
   assert.equal((await post(url2,open,{...lh,host:'test.cashneuro.ru'})).statusCode,403);assert.equal((await post(url2,open,{...lh,'x-forwarded-for':'203.0.113.1'})).statusCode,403);
   assert.equal((await post('/finance/analyzer-chat',open,lh)).statusCode,403);assert.equal((await post(url2,open,{})).statusCode,403);
   const started=await post(url2,open,lh);assert.equal(started.statusCode,200,started.body);const epoch=started.json().chatEpoch;
   assert.equal((await post(url2,open,lh)).statusCode,403);
   const b={...req,id,chatId:ch,chatEpoch:epoch,text};Object.assign(grant,{run,request:id,bodyHash:hashBody(b)});lifecycleGrant=null;
   outputs=model?[{relevance:'clarify',known:[],missing:{field:'period',quote:'за тот период'}}]:[];
   const full=await post(url,b,hdr);assert.equal(full.statusCode,200,full.body);
   const script=await fs.readFile(new URL('../src/diagnostic-chat-snapshot.sql',import.meta.url),'utf8');
   const snap=async()=>(await pg.owner.query(script,[user,ch,epoch,id])).rows[0].evidence as string;
   const raw=await snap(),evidence=JSON.parse(raw);
   assert.equal(evidence.task?.project,'staging/diagnostic/'+run);
   assert.equal(evidence.taskCount,1);assert.equal(evidence.messageCount,1);assert.equal(evidence.sameFinalTransaction,true,JSON.stringify(evidence.chat));
   assert.equal(evidence.commercial.cost.length,model?1:0);assert.equal(evidence.receipt.calls.length,model?1:0);
   Object.assign(g,{phase:'retire',epoch,snapshot:createHash('sha256').update(raw).digest('hex'),receipt:evidence.receiptHash,archive:'c'.repeat(64),spentAtoms:model?evidence.commercial.cost[0].spent:'0'});lifecycleGrant=g;
   for(const [key,val] of [['epoch',randomUUID()],['snapshot','f'.repeat(64)],['archive',null],['spentAtoms','2225201921'],['seal','e'.repeat(64)],['end','2020-01-01T00:00:00.000Z']] as const){
    const was=g[key];g[key]=val;assert.equal((await post(url2,close,lh)).statusCode,403,key);g[key]=was;
   }
   assert.equal((await post(url2,{...close,chat:chat.id},lh)).statusCode,403);
   if(pin){
    await post('/finance/analyzer-chat',{id:ch,pinned:true});assert.equal((await post(url2,close,lh)).statusCode,403);
    await post('/finance/analyzer-chat',{id:ch,pinned:false});g.snapshot=createHash('sha256').update(await snap()).digest('hex');assert.equal((await post(url2,close,lh)).statusCode,403);
    assert.ok(JSON.parse(await snap()).chat);continue;
   }
   const removed=await post(url2,close,lh);assert.equal(removed.statusCode,200,JSON.stringify({error:removed.json(),chat:evidence.chat,request:evidence.task.body,dispatch:evidence.commercial.dispatch,cost:evidence.commercial.cost}));
   assert.equal(removed.json().deleted,true);assert.equal((await post(url2,close,lh)).statusCode,403);const after=JSON.parse(await snap());
   assert.equal(after.chat,null);assert.equal(after.task,null);assert.equal(after.receipt,null);assert.deepEqual(after.commercial,evidence.commercial);
  }
  lifecycleGrant=null;
  // Cutover from full private catalogue to candidate lookup, using a real large
  // owner catalogue. The old protected path still refuses that size.
  const cli=await pg.owner.connect();
  try{
   await cli.query('BEGIN');
   await cli.query("INSERT INTO finance.counterparty(user_id,id,name,state) SELECT $1,gen_random_uuid(),'Учебное имя '||n,'registered' FROM generate_series(1,105) n",[user]);
   await cli.query("INSERT INTO finance.counterparty(user_id,id,name,state) VALUES($1,gen_random_uuid(),'Зефирный Куст','registered'),('first',gen_random_uuid(),'Зефирный Чужой','registered')",[user]);
   const dir=await import('../src/analyzer-ledger-entities.ts'),q='Покажи расходы по контрагенту «Зефирный Куст» за октябрь 2026.';
   const alt=await dir.boundedLedgerCatalog(cli,user,q);assert.ok(alt.ledgerPartialRoles.includes('counterparties'));assert.ok(alt.catalog.counterparties.some(c=>c.name==='Зефирный Куст'));assert.ok(!alt.catalog.counterparties.some(c=>c.name==='Зефирный Чужой'));
   const ext=await dir.extraEntityNames(cli,user,q);assert.ok(ext.banks.includes('tbank'));assert.ok(ext.merchants.length<=256);
  }finally{await cli.query('ROLLBACK');cli.release();}
 }finally{await target.close();}
});
