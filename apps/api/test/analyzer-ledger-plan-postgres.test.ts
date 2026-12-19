import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { PoolClient } from 'pg';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { runNextRecognitionRequest } from '../src/analyzer-next-store.ts';
import type { NextRecognitionStoreContext } from '../src/analyzer-next-store.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { recognitionLedgerExecutionPorts } from '../src/analyzer-recognition-ledger-execution.ts';
import { bindRecognitionLedgerQuery, verifyRecognitionLedgerCandidate } from '../src/analyzer-recognition-ledger-binding.ts';
import { isDeepStrictEqual } from 'node:util';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import type { VerifiedRecognitionNode } from '../src/analyzer-recognition-plan.ts';
import { seedAnalyzerStandardLedger } from '../src/analyzer-standard-ledger.ts';
import { analyzerChat, calculateAnalyzerQuery } from '../src/analyzer.ts';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { ObserveMetricContributors, PurchaseMetricRow } from '../../../packages/analyzer/src/analysis.ts';
import { acceptObservation, commitFinance, editFinance, importEpoch, prepareFinance, previewFinance, financeView } from '../src/finance.ts';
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
  await seedLedgerOwner('first');
  await seedLedgerOwner('second', ['2026-10-09', 'T', 'purchase', -99999, 'Операция другого синтетического владельца', 'food']);
});
after(async () => { await pg?.close(); });

async function seedLedgerOwner(user: string, extra?: Parameters<typeof seedAnalyzerStandardLedger>[2]) {
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic',$2,true,now(),now())", [user, user + '@example.test']);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)', [user]);
  await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')", [user]);
  await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1", [user]);
  await within(user, async db => {
    await db.query("INSERT INTO finance.assistant_profile(user_id,timezone) VALUES($1,'Europe/Moscow')", [user]);
    await seedAnalyzerStandardLedger(db, user, extra);
  });
}

async function claim(text: string, action: (context: NextRecognitionStoreContext) => Promise<void>, user = 'first') {
  const request = await within(user, async db => {
    const chat = await analyzerChat(db, user, { id: randomUUID(), create: true });
    const workspace = await financeView(db, user);
    return { id: randomUUID(), chatId: chat.id, chatEpoch: chat.chatEpoch!, generation: workspace.generation,
      globalRevision: 0, text };
  });
  const done = Error('End of synthetic execution; do not persist a fixture answer');
  await assert.rejects(runNextRecognitionRequest(pg.finance, user, request, provider, key, async () => {},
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

test('reconciled imported dates alone cannot prove zero or grant a monetary reference in the execution port', async () => {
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
    const adapter = ports(context);
    const result = await executeRecognitionPlan(envelope, adapter, budget());
    assert.equal(result.status, 'unavailable');
    const fact=result.outputs[0]!.outputs[0]!.fact;
    assert.deepEqual(fact,{quality:'unavailable',reason:'ledger_unverified_zero'});
    assert.equal(await adapter.readVerifiedStatementDependencies(envelope),null);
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


test('a real admitted natural-language turn produces a source-bound plan and reads exact known rows without a model', async () => {
  await claim('Покажи сумму расходов с 2026-10-01 по 2026-10-14.', async context => {
    const work = budget();
    const extracted = await context.readRecognitionExtraction(work);
    assert.equal(extracted.status, 'issued');
    const proof = bindRecognitionLedgerQuery(extracted.source, context.basis, work);
    assert.equal(proof.status, 'proven');
    const compiled = await compileRecognitionPlan({ requestId: proof.frame.requestId, sourceDigest: proof.frame.sourceDigest,
      basis: context.basis, nodes: [proof.node], bindings: [] }, {
      current: () => context.within(async () => true),
      verifyNode: async (node, descriptor, frame) => descriptor.owner === 'ledger' && isDeepStrictEqual(node,proof.node) &&
        frame.basisDigest===proof.frame.basisDigest && frame.sourceDigest===proof.frame.sourceDigest &&
        verifyRecognitionLedgerCandidate(proof, proof.expectedTask, work),
      verifyBinding: async () => false,
    }, work);
    assert.ok(compiled.envelope);
    const adapter = ports(context);
    const result = await executeRecognitionPlan(compiled.envelope, adapter, work);
    assert.equal(result.status, 'partial'); // Known operations, no proof of full October coverage.
    const fact = result.outputs[0]!.outputs[0]!.fact;
    assert.ok(fact.quality === 'partial' && !fact.referenceEligible);
    assert.equal(fact.value, '560000');
    assert.deepEqual(fact.provenance.period, { start:'2026-10-01',end:'2026-10-15' });
    assert.ok((await adapter.readVerifiedDependencies(compiled.envelope))?.length);
  });
  assert.equal(Number((await pg.owner.query('SELECT count(*) AS n FROM commerce.ai_cost_reservation')).rows[0].n), 0);
});

test('profile civil periods cannot publish a source-day total for an instant crossing midnight', async () => {
  await within('first', async db => {
    const state = await financeView(db, 'first');
    const date = { precision: 'instant', instant: '2026-10-01T22:30:00Z', sourceOffsetMinutes: 0 };
    const { transactionId } = await acceptObservation(db, 'first', importEpoch(state), randomUUID(), null, {
      accountId: state.accounts[0]!.id, operationDate: date, postedDate: date, amountMinor: '-12345', currency:'RUB',
      merchantText:'Учебный продавец',description:'Учебная покупка',bankCategory:'Учебная категория',bankRefHmac:null,
      versions:{parser:'synthetic-midnight-1',normalizer:'1',sanitizer:'1'},
    }, 'purchase');
    const current = await financeView(db,'first');
    await editFinance(db,'first',{actionId:randomUUID(),generation:current.generation,revision:current.revision,
      intent:{kind:'operation',id:transactionId,patch:{role:'expense'}}});
    const updated = await financeView(db,'first');
    const withoutOffset={precision:'instant',instant:'2026-02-13T12:00:00Z'};
    await acceptObservation(db,'first',importEpoch(updated),randomUUID(),null,{
      accountId:updated.accounts[0]!.id,operationDate:withoutOffset,postedDate:withoutOffset,amountMinor:'-101',currency:'RUB',
      merchantText:'Учебный продавец',description:'Учебная покупка без смещения',bankCategory:'Учебная категория',bankRefHmac:null,
      versions:{parser:'synthetic-midnight-1',normalizer:'1',sanitizer:'1'},
    },'purchase');
    const historicalState = await financeView(db,'first');
    const historical={precision:'instant',instant:'0001-10-01T22:30:00Z',sourceOffsetMinutes:0};
    await acceptObservation(db,'first',importEpoch(historicalState),randomUUID(),null,{
      accountId:historicalState.accounts[0]!.id,operationDate:historical,postedDate:historical,amountMinor:'-123',currency:'RUB',
      merchantText:'Учебный продавец',description:'Учебная историческая покупка',bankCategory:'Учебная категория',bankRefHmac:null,
      versions:{parser:'synthetic-midnight-1',normalizer:'1',sanitizer:'1'},
    },'purchase');
  });
  await claim('Расходы за заданные календарные дни.', async context => {
    const envelope = await plan(context, [total('bank-day','expenses','2026-10-01','2026-10-02'),
      total('profile-day','expenses','2026-10-02','2026-10-03'),
      total('unknown-offset','expenses','2026-02-13','2026-02-14'),
      total('early-profile-day','expenses','0001-10-02','0001-10-03')]);
    const adapter = ports(context);
    const result = await executeRecognitionPlan(envelope, adapter, budget());
    assert.equal(result.status,'unavailable');
    const unavailable={quality:'unavailable',reason:'ledger_calendar_basis_not_supported'};
    assert.deepEqual(result.outputs.map(root=>root.outputs[0]!.fact),[unavailable,unavailable,unavailable,unavailable]);
    assert.equal(await adapter.readVerifiedDependencies(envelope),null);
    assert.equal(await adapter.readVerifiedStatementDependencies(envelope),null);
  });
});

test('a selected amount retains live import-file lineage even without statement-period metadata', async () => {
  const fileId = randomUUID();
  await within('first', async db => {
    const state = await financeView(db,'first'), batch = randomUUID(), observationId = randomUUID();
    await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES('first',$1,$2,$3,repeat('b',64),'{}','completed')",[batch,state.generation,randomUUID()]);
    await db.query("INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked) VALUES('first',$1,$2,1,'tbank',repeat('c',64),1,false)",[fileId,batch]);
    const date={precision:'day',date:'2026-03-01'};
    const { transactionId } = await acceptObservation(db,'first',importEpoch(state),observationId,null,{
      accountId:state.accounts[0]!.id,operationDate:date,postedDate:date,amountMinor:'-45678',currency:'RUB',
      merchantText:'Учебный импорт',description:'Учебный импорт',bankCategory:'Учебная категория',bankRefHmac:null,
      versions:{parser:'synthetic-no-period-1',normalizer:'1',sanitizer:'1'},
    },'purchase');
    const current=await financeView(db,'first');
    await editFinance(db,'first',{actionId:randomUUID(),generation:current.generation,revision:current.revision,
      intent:{kind:'operation',id:transactionId,patch:{role:'expense'}}});
    await db.query(`INSERT INTO finance.ingestion_row(user_id,id,file_id,ordinal,status,outcome,observation_id,alias_kind,alias_hmac,direction)
      VALUES('first',$1,$2,1,'imported','existing',$3,'bank_account',repeat('d',64),'debit')`,[randomUUID(),fileId,observationId]);
  });
  await claim('Расходы за март 2026 года.',async context=>{
    const envelope=await plan(context,[total('march','expenses','2026-03-01','2026-04-01')]);
    const adapter=ports(context);
    const result=await executeRecognitionPlan(envelope,adapter,budget());
    const fact=result.outputs[0]!.outputs[0]!.fact;
    assert.ok(fact.quality==='partial'&&fact.value==='45678');
    assert.deepEqual(await adapter.readVerifiedStatementDependencies(envelope),[fileId]);
    assert.ok(!JSON.stringify(result).includes(fileId));
  });
});

test('real issued category ledger plan verifies all shared monetary buckets, release caveat and private dependency lineage',async()=>{
 const {recognitionLedgerCategoryMetadata}=await import('../src/analyzer-recognition-ledger-category.ts');
 // The calendar and import-lineage probes above intentionally mutate the
 // shared test ledger. Start this exact bucket oracle on an untouched owner.
 const user='category-ledger';
 await seedLedgerOwner(user);
 for(const [text, expected] of [['Расходы по категориям за октябрь 2026 года',['400000','100000','60000','50000']],
   ['Покажи доходы за октябрь 2026 по категориям',['4500000','30000']],
   ['Расходы по категориям за 2018-01-01',null]] as const){
  await claim(text,async context=>{
   const owned=await context.readRecognitionExtraction(budget());assert.equal(owned.status,'issued');
   const witness=bindRecognitionLedgerQuery(owned.source,context.basis,budget());assert.equal(witness.status,'proven');
   assert.equal(witness.mode,'category_groups');
   const {envelope}=await compileRecognitionPlan({requestId:context.environment.requestId,sourceDigest:witness.frame.sourceDigest,
     basis:context.basis,nodes:[witness.node],bindings:[]},{current:()=>context.within(async()=>true),
     verifyNode:async(node,descriptor)=>descriptor.owner==='ledger'&&isDeepStrictEqual(node,witness.node)&&
       verifyRecognitionLedgerCandidate(witness,witness.expectedTask,budget()),verifyBinding:async()=>false},budget());
   assert.ok(envelope);
   const adapter=ports(context), run=await executeRecognitionPlan(envelope,adapter,budget());
   const root=run.outputs[0];assert.ok(root);
   assert.deepEqual(root.outputs.map(x=>x.key),['result.display']);
   const output=root.outputs[0]!,fact=output.fact;
   if(expected){
    assert.equal(run.status,'partial');assert.equal(fact.quality,'partial');assert.equal(fact.referenceEligible,false);
    const accepted=recognitionLedgerCategoryMetadata(output);assert.ok(accepted);
    assert.deepEqual(accepted.display.groups.map(v=>v.amountMinor),expected);
    assert.equal(accepted.display.totalMinor,String(expected.reduce((n,x)=>n+BigInt(x),0n)));
    assert.deepEqual(accepted.query.filter,{from:'2026-10-01',through:'2026-10-31'});
    assert.match(accepted.analysis.notes[0]!,/Полнота выписок в часовом поясе профиля не подтверждена/u);
    assert.equal(accepted.display.sourceCoverage,'unverified');
    const lineage=await adapter.readVerifiedRootLineages(envelope,[root.id]), relevant=lineage?.get(root.id);
    assert.ok(relevant?.transactions.length);assert.equal(relevant.selection,undefined);
    assert.ok(relevant.transactions.every(id=>!JSON.stringify(accepted).includes(id)));
    const same=structuredClone(output);
    if(same.fact.quality!=='partial')assert.fail('wrong fixture');
    const forged=same.fact.value as any;
    forged.display.groups[0].label=forged.display.groups[1].label.toUpperCase();
    assert.equal(recognitionLedgerCategoryMetadata(same),null);
    const sums=structuredClone(output);
    (sums.fact as any).value.display.groups[0].amountMinor='8';
    assert.equal(recognitionLedgerCategoryMetadata(sums),null);
   }else{
    assert.equal(run.status,'unavailable');assert.deepEqual(fact,{quality:'unavailable',reason:'ledger_unverified_zero'});
    assert.equal(recognitionLedgerCategoryMetadata(output),null);
    assert.equal(await adapter.readVerifiedDependencies(envelope),null);
   }
  },user);
 }
});

test('proved counterfactual credit modes recalculate both real source projections without touching settings or inventing proof of zero',async()=>{
 const {bindRecognitionLoanModes,recognitionCreditModePorts,creditModeDisplay}=await import('../src/analyzer-recognition-loan-modes.ts');
 const {seedAnalyzerCreditLedger}=await import('../src/analyzer-standard-ledger.ts');
 const ids=await within('first',db=>seedAnalyzerCreditLedger(db,'first'));
 const settings=async()=> (await pg.owner.query(`SELECT loan_mode,revision::text AS rev,
  (SELECT jsonb_agg(jsonb_build_array(a.id,a.loan_mode,a.revision) ORDER BY a.id) FROM finance.account a WHERE a.user_id=w.user_id) AS accounts,
  (SELECT jsonb_agg(jsonb_build_array(t.id,t.semantics,t.revision) ORDER BY t.id) FROM finance.transaction t WHERE t.user_id=w.user_id) AS operations
  FROM finance.workspace w WHERE w.user_id='first'`)).rows[0];
 async function run(month:'октябрь'|'сентябрь', amounts:Record<string,string>|null, dependencies:readonly string[]=[]){
  const before=await settings();
  await claim('Сравни денежный и экономический режимы учёта кредита за '+month+' 2026 года',async context=>{
    const source=await context.readRecognitionExtraction(budget());assert.equal(source.status,'issued');
    const said=bindRecognitionLoanModes(source.source,context.basis,budget());assert.equal(said.status,'proven',JSON.stringify(said));
    let fullGraphLoads=0;
    const counted:typeof context.within=action=>context.within(async db=>{
     const query=db.query;
     db.query=((...args:unknown[])=>{
      const first=args[0],sql=typeof first==='string'?first:(first as {text?:string}|undefined)?.text??'';
      if (/^select .* from "finance"\."source_observation" where .* order by /iu.test(sql)) fullGraphLoads++;
      return Reflect.apply(query,db,args);
     }) as typeof query;
     try{return await action(db);}
     finally{db.query=query;}
    });
    const adapter=recognitionCreditModePorts(said,{basis:context.basis,within:counted}),current=()=>context.within(async()=>true);
    const {envelope}=await compileRecognitionPlan({requestId:context.environment.requestId,sourceDigest:said.frame.sourceDigest,
     basis:context.basis,nodes:[said.node],bindings:[]},{current,verifyNode:adapter.verifyNode,verifyBinding:adapter.verifyBinding},budget());
    assert.ok(envelope);
    const result=await executeRecognitionPlan(envelope,{...adapter,current,claimExecution:current,classifyError:async()=> 'global'},budget());
    assert.deepEqual(result.metrics,{invocations:1,materializations:0});
    assert.equal(fullGraphLoads,1,'both accounting scenarios must share the same graph read from the locked owner snapshot');
    const output=result.outputs[0]!.outputs[0]!;
    if(amounts){
     assert.equal(result.status,'partial');assert.equal(output.fact.quality,'partial');assert.equal(output.fact.referenceEligible,false);
     assert.deepEqual(output.fact.value,{from:'2026-10-01',through:'2026-10-31',...amounts,paymentCount:dependencies.length});
     assert.match(creditModeDisplay(output,said)!,/Настройки и операции не изменены.*Полнота выписок не подтверждена/u);
     assert.deepEqual(await adapter.readVerifiedLineage(envelope),{transactions:[...dependencies].sort(),statements:[]});
    }else{
     assert.equal(result.status,'unavailable');
     assert.deepEqual(output.fact,{quality:'unavailable',reason:'loan_mode_unverified_zero_payments'});
     assert.equal(await adapter.readVerifiedLineage(envelope),null);
    }
  });
  assert.deepEqual(await settings(),before);
 }
 await run('октябрь',{payments:'4000000',cashflow:'4000000',economic:'1000000',difference:'3000000',principal:'3000000',unresolved:'0'},[...ids.values()]);
 await run('сентябрь',null);
 const incomplete=await within('first',async db=>{
  const w=await financeView(db,'first'),account=w.accounts.find(a=>a.type==='loan')!, day={precision:'day' as const,date:'2026-10-18'};
  const {transactionId}=await acceptObservation(db,'first',importEpoch(w),randomUUID(),null,{accountId:account.id,operationDate:day,
   postedDate:null,amountMinor:'-100000',currency:'RUB',merchantText:'Тестовый неразмеченный кредитный платёж',description:'Synthetic',
   bankCategory:'',bankRefHmac:null,versions:{parser:'synthetic-credit-1',normalizer:'1',sanitizer:'1'}},'loan_payment');
  return transactionId;
 });
 await run('октябрь',{payments:'4100000',cashflow:'4100000',economic:'1000000',difference:'3100000',principal:'3000000',unresolved:'100000'},[...ids.values(),incomplete]);
});

test('purchase amount filters select whole effective rows once; the metric, dependency closure and previews do not determine one another', async () => {
 const user='c09-amount-proof';await seedLedgerOwner(user);
 await within(user,async db=>{
  const initial=await financeView(db,user),accountId=initial.accounts[0]!.id;
  const append=async(amountMinor:string,merchantText:string,kind:'purchase'|'refund'|'cashback'='purchase',day='2024-01-15')=>{
   const date={precision:'day',date:day};
   return (await acceptObservation(db,user,importEpoch(initial),randomUUID(),null,{accountId,operationDate:date,postedDate:date,
    amountMinor,currency:'RUB',merchantText,description:merchantText,bankCategory:'Synthetic',bankRefHmac:null,
    versions:{parser:'synthetic-c09',normalizer:'1',sanitizer:'1'}},kind)).transactionId;
  };
  const change=async(intent:unknown)=>{
   const w=await financeView(db,user),actionId=randomUUID();
   await previewFinance(db,user,{actionId,generation:w.generation,revision:w.revision,intent});
   await commitFinance(db,user,{actionId});
  };
  const under=await append('-99999','under'),equal=await append('-100000','equal'),
   split=await append('-100001','split'),corrected=await append('-90000','corrected'),
   excluded=await append('-165000','excluded'),positive=await append('100001','purchase credit'),
   refund=await append('1723','linked outside','refund','2024-02-01');
  await append('-190000','other period','purchase','2023-12-31');
  await append('200000','other kind','cashback');
  await change({kind:'components',id:split,parts:[{type:'other',role:'expense',amountMinor:'-60000'},
   {type:'other',role:'neutral',amountMinor:'-40001'}]});
  await change({kind:'operation',id:corrected,patch:{corrections:{amountMinor:'-110000'}}});
  await change({kind:'operation',id:excluded,patch:{analyticsOverride:'exclude'}});
  await change({kind:'link',link:{sourceId:refund,targetId:corrected,kind:'refund',amountMinor:'1723',status:'confirmed'}});
  const fixtures=[
   [{amountFrom:'100001'},[split,corrected,positive],[split,corrected,excluded,positive,refund],'69999'],
   [{amountFrom:'100000'},[equal,split,corrected,positive],[equal,split,corrected,excluded,positive,refund],'169999'],
   [{amountThrough:'99999'},[under],[under],'99999'],
   [{amountThrough:'100000'},[under,equal],[under,equal],'199999'],
   [{amountFrom:'100000',amountThrough:'100000'},[equal],[equal],'100000'],
   [{amountFrom:'200001'},[],[],'0'],
  ] as const;
  for(const grouping of ['none','operation'] as const)for(const [bounds,contributors,lineage,totalMinor] of fixtures){
   const filter={from:'2024-01-01',through:'2024-01-31',kind:'purchase',amountBasis:'absolute_operation',...bounds};
   const query=readCapability.parse({name:'query_finances',metric:'expenses',comparison:'none',grouping,filter});
   const seen:Parameters<ObserveMetricContributors>[0][]=[];
   const lists:(readonly PurchaseMetricRow[]|undefined)[]=[];
   const {answer,dependencyIds}=await calculateAnalyzerQuery(db,user,query,new Date('2024-03-01T00:00:00Z'),
    {mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:'Europe/Moscow',
     ...(grouping==='operation'?{includePurchaseRows:true as const}:{}),
     observePurchaseContributors:(value,rows)=>{seen.push(value);lists.push(rows);},
     observeMetricContributors:()=>assert.fail('legacy period-only witness must not accept amount rows')});
   assert.deepEqual(answer.result?.filter,filter);assert.deepEqual(answer.query,query);
   assert.equal(answer.analysis?.count,contributors.length);assert.equal(answer.analysis?.sum,totalMinor);
   assert.deepEqual(seen,[{from:filter.from,through:filter.through,metric:'expenses',statistic:'sum',sum:totalMinor,
    operationIds:[...contributors].sort()}]);assert.deepEqual([...dependencyIds].sort(),[...lineage].sort());
   const truth=new Map([[under,['-99999','99999']],[equal,['-100000','100000']],[split,['-100001','60000']],
     [corrected,['-110000','110000']],[positive,['100001','-100001']]]);
   assert.deepEqual(lists,grouping==='none'?[undefined]:[[...contributors].sort().map(operationId=>({
    operationId,day:'2024-01-15',wholeMinor:truth.get(operationId)![0],contributionMinor:truth.get(operationId)![1]}))]);
  }
 });
});
