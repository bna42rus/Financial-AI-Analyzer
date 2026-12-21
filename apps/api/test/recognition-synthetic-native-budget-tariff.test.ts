import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Pool} from 'pg';
import {baseMonthlyCost,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import {createSyntheticSharedBudgetTestAssistantProvider,createTestAssistantProvider,syntheticSharedBudgetTestProviderScope} from '../src/analyzer-assistant-provider.ts';

const actor='synthetic-scoped-concept-01234567-0123-4567-89ab-0123456789ab';
const project='test/scoped-concept/shared-ai-budget/tariff';
const respond=async()=>{throw Error('NO_SYNTHETIC_TARIFF_TRANSPORT');};

test('pinned native classifier tariffs are exact to one atom; isolated scoped quote can reach but not exceed 38 RUB',async t=>{
 // No connection or model call. The actual native classifier function owns the
 // model bound; exact statement-context scope is proved only in the TCP suite.
 const pool=new Pool({host:'127.0.0.1',database:'finance_security_test_0123456789abcdef'});
 t.after(()=>pool.end());
 for(const [profile,amount] of [['classifier_65',65_000_000_000n],['classifier_64',64_000_000_000n],
  ['classifier_64_plus_atom',64_000_000_001n]] as const){
  const provider=createSyntheticSharedBudgetTestAssistantProvider(pool,actor,profile,project,respond);
  const scope=syntheticSharedBudgetTestProviderScope(provider);assert.equal(scope?.ownerId,actor);assert.equal(scope?.lane,'classification');
  assert.equal(scope?.pool,pool);assert.ok(Object.isFrozen(scope)&&Object.isFrozen(provider.policy)&&Object.isFrozen(provider.policy.price));
  assert.equal(syntheticSharedBudgetTestProviderScope({...provider}),null);
  const bound=provider.forRequest('classification').bound;
  assert.equal(bound.inputTokens,131072);assert.equal(bound.outputTokens,4096);
  assert.equal(tokenCost(provider.policy.price,bound.inputTokens,bound.outputTokens),amount);
 }
 const scoped=createSyntheticSharedBudgetTestAssistantProvider(pool,actor,'scoped_36',project,respond);
 const quote=tokenCost(scoped.policy.price,3500,300),reported=tokenCost(scoped.policy.price,1200,40);
 assert.equal(quote,36_000_000_000n);assert.equal(reported,11_840_000_000n);
 assert.equal(quote+64_000_000_000n,baseMonthlyCost);
 assert.equal(quote+64_000_000_001n,baseMonthlyCost+1n);
 assert.equal(syntheticSharedBudgetTestProviderScope(scoped)?.lane,'assistant');
 const ordinary=createTestAssistantProvider(pool,respond,{projectId:'test/plain',projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 assert.equal(syntheticSharedBudgetTestProviderScope(ordinary),null);
 for(const [who,path] of [['synthetic-owner',project],[actor,'test/scoped-concept/other']] as const)
  assert.throws(()=>createSyntheticSharedBudgetTestAssistantProvider(pool,who,'scoped_36',path,respond),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
 const otherPool=new Pool({host:'127.0.0.1',database:'finance_staging'});t.after(()=>otherPool.end());
 assert.throws(()=>createSyntheticSharedBudgetTestAssistantProvider(otherPool,actor,'scoped_36',project,respond),{message:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
});
