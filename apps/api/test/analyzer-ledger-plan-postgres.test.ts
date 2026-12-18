import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PoolClient } from 'pg';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { runNextRecognitionRequest } from '../src/analyzer-next-store.ts';
import type { NextRecognitionStoreContext } from '../src/analyzer-next-store.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { recognitionLedgerExecutionPorts } from '../src/analyzer-recognition-ledger-execution.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import type { VerifiedRecognitionNode } from '../src/analyzer-recognition-plan.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { analyzerChat } from '../src/analyzer.ts';
import { prepareFinance, financeView } from '../src/finance.ts';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { postgresFixture } from './postgres.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';

let pg: Awaited<ReturnType<typeof postgresFixture>>, provider: ReturnType<typeof createTestAssistantProvider>;
const key = randomBytes(32);
const noModel = async () => assert.fail('Unexpected provider call');
const budget = () => recognitionWorkBudget(performance.now() + 30_000);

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

before(async () => {
  pg = await postgresFixture();
  provider = createTestAssistantProvider(pg.finance, noModel, {
    projectId: 'test/recognition-ledger', projectPeriodStart: '2020-01-01T00:00:00Z',
    projectPeriodEnd: '2100-01-01T00:00:00Z', projectLimitRub: '45',
  });
  for (const user of ['first', 'second']) {
    await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())", [user, user + '@example.test']);
    await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)', [user]);
    await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')", [user]);
    await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1", [user]);
    await within(user, async db => {
      await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')", [user]);
      await seedAnalyzerStandardLedger(db, user, user === 'second' ?
        ['2026-10-09', 'T', 'purchase', -99999, 'Операция другого синтетического владельца', 'food'] : undefined);
    });
  }
});
after(async () => { await pg?.close(); });

async function claim(text: string, action: (context: NextRecognitionStoreContext) => Promise<void>) {
  const request = await within('first', async db => {
    const chat = await analyzerChat(db, 'first', { id: randomUUID(), create: true });
    const workspace = await financeView(db, 'first');
    return { id: randomUUID(), chatId: chat.id, chatEpoch: chat.chatEpoch!, generation: workspace.generation,
      globalRevision: 0, text };
  });
  const done = Error('End of synthetic execution; do not persist a fixture answer');
  await assert.rejects(runNextRecognitionRequest(pg.finance, 'first', request, provider, key, async () => {},
    { certificate: null, credentials: undefined, fetcher: noModel },
    async context => { await action(context); throw done; }), error => error === done);
}

const total = (id: string, metric: 'income' | 'expenses', start: string, end: string): VerifiedRecognitionNode =>
  ({ id, action: 'compute', subject: 'report', operation: 'sum', visible: true, proof: 'true',
    parameters: { 'analysis.metric': metric }, conditions: { rows: { field: 'period', op: 'eq', value: { start, end } } },
    requestedOutputs: ['report.total'] });

async function plan(context: NextRecognitionStoreContext, nodes: VerifiedRecognitionNode[]) {
  const compiled = await compileRecognitionPlan({ requestId: context.environment.requestId, sourceDigest: recognitionDigest(context.environment.question), basis: context.basis,
    nodes, bindings: [] }, { current: () => context.within(async () => true),
    verifyNode: async (_node, descriptor) => descriptor.owner === 'ledger', verifyBinding: async () => false }, budget());
  assert.ok(compiled.envelope);
  return compiled.envelope;
}

function ports(context: NextRecognitionStoreContext) {
  return { ...recognitionLedgerExecutionPorts(context), current: () => context.within(async () => true),
    claimExecution: () => context.within(async () => true),
    verifyResultBinding: async () => false, async materialize() { assert.fail('No synthetic reference'); },
    validateMaterialized: async () => true, classifyError: async () => 'global' as const };
}

test('the sealed graph gets guarded reconciled-operation arithmetic, not synthetic port values or another tenant rows', async () => {
  await claim('Расходы с 1 по 14 октября 2026 года, доход за октябрь и доход с 1 по 14 октября 2026 года.', async context => {
    const envelope = await plan(context, [total('spend', 'expenses', '2026-10-01', '2026-10-15'), total('earn', 'income', '2026-10-01', '2026-11-01'),
      total('excluded-boundary', 'income', '2026-10-01', '2026-10-15')]);
    const adapter = ports(context);
    assert.equal(await adapter.readVerifiedDependencies(envelope), null);
    const result = await executeRecognitionPlan(envelope, adapter, budget());
    assert.equal(result.status, 'partial');
    const [spend, earn, boundary] = result.outputs.map(root => root.outputs[0]!.fact);
    assert.ok(spend?.quality === 'partial' && earn?.quality === 'partial');
    assert.equal(spend.value, '560000');
    assert.equal(earn.value, '4530000');
    for (const fact of [spend, earn]) {
      assert.equal(fact.type, 'money');
      assert.equal(fact.referenceEligible, false);
      assert.equal(fact.provenance.basisDigest, envelope.basisDigest);
      assert.equal(fact.provenance.unit, 'RUB');
      assert.equal(fact.provenance.flow, 'period_total');
    }
    assert.deepEqual(boundary, { quality: 'unavailable', reason: 'ledger_unverified_zero' });
    assert.equal(await adapter.readVerifiedDependencies({ ...envelope }), null);
    const ids = await adapter.readVerifiedDependencies(envelope);
    assert.ok(ids?.length);
    const ours = (await pg.owner.query("SELECT id FROM finance.transaction WHERE user_id='first'")).rows.map(r => r.id);
    assert.ok(ids.every(id => ours.includes(id)));
    assert.ok(!JSON.stringify(result).includes(ids[0]!));
    await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
    await assert.rejects(adapter.readVerifiedDependencies(envelope), /AI_STATE_CHANGED/);
  });
});

test('zero becomes an exact known-account amount only after all known accounts have reconciled statement evidence', async () => {
  await within('first', async db => {
    const state = await financeView(db, 'first');
    const batch = randomUUID();
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES('first',$1,$2,$3,repeat('a',64),'{}','completed')",
      [batch, state.generation, randomUUID()]);
    assert.equal(state.accounts.length, 2);
    for (const [i, account] of state.accounts.entries()) {
      await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
         statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
         VALUES('first',$1,$2,$3,'tbank',$4,0,false,'2026-09-01','2026-09-30','operation',0,true,$5)`,
        [randomUUID(), batch, i + 1, String(i + 1).repeat(64), account.id]);
    }
  });
  await claim('Доход за сентябрь 2026 года.', async context => {
    const intendedZero = total('verified-zero', 'income', '2026-09-01', '2026-10-01');
    const envelope = await plan(context, [intendedZero]);
    const result = await executeRecognitionPlan(envelope, ports(context), budget());
    assert.equal(result.status, 'ok');
    const fact = result.outputs[0]!.outputs[0]!.fact;
    assert.ok(fact.quality === 'exact' && fact.referenceEligible && fact.type === 'money' && fact.role === 'money');
    assert.equal(fact.value, '0');
    assert.equal(fact.provenance.scope, 'known_workspace_accounts');
    assert.deepEqual(fact.provenance.coverage, { from: '2026-09-01', through: '2026-09-30', status: 'reconciled',
      knownAccounts: 2, reconciledAccounts: 2, coveredAccountDays: 60, requiredAccountDays: 60 });
  });
});

test('unsupported scopes fail closed and a newer real workspace revision fences the plan before any read', async () => {
  await claim('Доход за октябрь 2026 года.', async context => {
    const supported = total('ordinary', 'income', '2026-10-01', '2026-11-01');
    const unsupported = { ...supported, parameters: { 'analysis.metric': 'income', 'analysis.grouping': 'account' } };
    const envelope = await plan(context, [unsupported]);
    const adapter = ports(context);
    const limited = await executeRecognitionPlan(envelope, adapter, budget());
    assert.deepEqual(limited.outputs[0]!.outputs[0]!.fact, { quality: 'unavailable', reason: 'ledger_scope_not_supported' });
    const next = await plan(context, [supported]);
    await pg.owner.query("UPDATE finance.workspace SET revision=revision+1 WHERE user_id='first'");
    const stale = await executeRecognitionPlan(next, adapter, budget());
    assert.equal(stale.status, 'stale');
    assert.deepEqual(stale.outputs, []);
    assert.equal(stale.metrics.invocations, 0);
  });
  assert.equal(Number((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n), 0);
});

test('the adapter does not accept a materialized period that diverges from its verified plan', async () => {
  await claim('Доход за октябрь 2026 года.', async context => {
    const envelope = await plan(context, [total('earn', 'income', '2026-10-01', '2026-11-01')]);
    const original = envelope.plan.steps[0]!;
    const changed = structuredClone(original);
    (changed.inputs as { rows: { value: { end: string } } }).rows.value.end = '2026-10-15';
    const adapter = ports(context);
    await assert.rejects(adapter.invoke(changed, recognitionStepDescriptor(envelope, original), [], envelope, budget()),
      /ANALYZER_LEDGER_EXECUTION_MISMATCH/);
    assert.equal(await adapter.readVerifiedDependencies(envelope), null);
  });
});

test('mutable working context cannot grant authority to different request text or a new ID', async () => {
  await claim('Доход за октябрь 2026 года.', async context => {
    const node = total('earn', 'income', '2026-10-01', '2026-11-01');
    const original = await plan(context, [node]);
    context.environment.requestId = randomUUID();
    context.environment.question = 'Расходы за сентябрь 2026 года.';
    const fromWorkingCopy = await plan(context, [node]);
    let reads = 0;
    const adapter = ports({ ...context, within: action => { reads++; return context.within(action); } });
    // The true extraction handle comes from the store closure and was not
    // retargeted with the mutable working environment.
    const tampered = fromWorkingCopy.plan.steps[0]!;
    await assert.rejects(adapter.invoke(tampered, recognitionStepDescriptor(fromWorkingCopy, tampered), [], fromWorkingCopy, budget()),
      /ANALYZER_LEDGER_SOURCE_MISMATCH/);
    assert.equal(reads, 0);
    assert.equal(await adapter.readVerifiedDependencies(fromWorkingCopy), null);
    assert.equal((await executeRecognitionPlan(original, ports(context), budget())).status, 'partial');
  });
});
