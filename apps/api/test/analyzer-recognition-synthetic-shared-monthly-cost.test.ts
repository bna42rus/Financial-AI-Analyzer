import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {Pool,type PoolClient} from 'pg';
import {createSyntheticSharedBudgetTestAssistantProvider,createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {baseMonthlyCost,tokenCost,type TokenPrice} from '../../../packages/analyzer/src/cost.ts';
import {authorizeSyntheticSharedBudgetDispatch,createSyntheticSharedMonthlyCostGrant,inspectSyntheticSharedMonthlyOccupancy,
 isSyntheticSharedMonthlyCostGrant,requiresSyntheticSharedMonthlyCost} from '../src/analyzer-synthetic-shared-monthly-cost.ts';

type Native=Parameters<typeof inspectSyntheticSharedMonthlyOccupancy>[0][number];
const knownModel='known-synthetic-model-v1';
const price={version:'synthetic-fixture-only',currency:'RUB',inputRubPerMillion:'10',outputRubPerMillion:'10'} as const satisfies TokenPrice;
const checkAtoms=(p:TokenPrice,input:number,output:number)=>tokenCost(p,input,output).toString();
const reserved:Native={step:'assistant_0',state:'reserved',price,quoted_input_tokens:1000,quoted_output_tokens:1000,
 quoted_model_version:knownModel,reserved_atoms:checkAtoms(price,1000,1000),settled_atoms:null,
 reported_input_tokens:null,reported_output_tokens:null,reported_model_version:null,
 request_state:'sent',request_usage:'unknown',request_input:null,request_output:null,request_model:null,dispatched_ok:true,held_expired:false};
const known=(input:number,output:number,step:Native['step']='classification'):Native=>({...reserved,step,state:'settled',
 reported_input_tokens:input,reported_output_tokens:output,reported_model_version:knownModel,request_state:'received',request_usage:'reported',
 request_input:input,request_output:output,request_model:knownModel,settled_atoms:checkAtoms(price,input,output)});
const notSent:Native={...reserved,state:'released',settled_atoms:'0',request_state:'failed',request_usage:'not_sent'};
const held=(p:TokenPrice,input:number,output:number,step:Native['step']):Native=>({...reserved,step,price:p,
 quoted_input_tokens:input,quoted_output_tokens:output,reserved_atoms:checkAtoms(p,input,output)});

// Data-only guard parity: real Postgres tests intentionally use actual
// native rows rather than inserting these unit projections into the ledger.
test('native paid and reserved RUB atoms are shared exactly, including one atom beyond hundred RUB',()=>{
 const analyzer=held({...price,inputRubPerMillion:'9600',outputRubPerMillion:'8000'},3500,300,'assistant_0');
 const native64=held({...price,inputRubPerMillion:'900',outputRubPerMillion:'1225'},65536,4096,'classification');
 const almost=inspectSyntheticSharedMonthlyOccupancy([analyzer,native64]);
 assert.equal(almost,baseMonthlyCost);
 const nativeOneMore=held({...price,inputRubPerMillion:'900',outputRubPerMillion:'1225.000000001'},65536,4096,'classification');
 assert.equal(inspectSyntheticSharedMonthlyOccupancy([analyzer,nativeOneMore]),baseMonthlyCost+1n);
 const native65=held({...price,inputRubPerMillion:'900',outputRubPerMillion:'1469.140625'},65536,4096,'classification');
 assert.equal(inspectSyntheticSharedMonthlyOccupancy([analyzer,native65]),101_000_000_000n);
 assert.equal(inspectSyntheticSharedMonthlyOccupancy([reserved,known(2000,3000),notSent]),
  BigInt(reserved.reserved_atoms)+tokenCost(price,2000,3000),'native known actual can overrun its quote; never clamp it');
 assert.equal(inspectSyntheticSharedMonthlyOccupancy([notSent]),0n);
});

test('missing, expired, unknown, inconsistent/different tariff or stale row refuses even before exhaustion',()=>{
 for(const row of [
  {...reserved,state:'unknown',request_state:'unknown'}, {...reserved,held_expired:true}, {...reserved,dispatched_ok:false},
  {...reserved,price:{...price,currency:'USD'}}, {...reserved,reserved_atoms:'10.0'}, {...reserved,reserved_atoms:'01'},
  {...reserved,settled_atoms:'0'}, {...reserved,request_usage:'not_sent'}, {...reserved,request_state:'unknown'},
  {...known(1000,1000),request_input:999}, {...known(1000,1000),request_model:'unproved-model'},
  {...known(1000,1000),reported_model_version:'unknown-tariff'}, {...known(1000,1000),settled_atoms:'9'},
  {...notSent,request_state:'sent'}, {...notSent,reported_input_tokens:0},
 ])assert.throws(()=>inspectSyntheticSharedMonthlyOccupancy([row]),{code:'AI_COST_RECONCILIATION_REQUIRED'});
 assert.throws(()=>inspectSyntheticSharedMonthlyOccupancy(Array.from({length:4001},()=>reserved)),{code:'AI_COST_RECONCILIATION_REQUIRED'});
});


test('reserved fixtures, genuine grants, alternate providers and no-tx authorization fail closed without outbound calls',async t=>{
 const owner='synthetic-scoped-concept-12345678-9abc-4def-8abc-0123456789ab';
 const another='synthetic-scoped-concept-12345678-9abc-4def-8abc-0123456789ac';
 const connection={host:'127.0.0.1',port:56598,database:'finance_security_test_0123456789abcdef'};
 const pool=new Pool(connection),otherPool=new Pool(connection);
 t.after(()=>Promise.all([pool.end(),otherPool.end()]));
 const prohibit=async()=>{throw Error('UNEXPECTED_OUTBOUND');};
 const projectId='test/scoped-concept/shared-ai-budget/assistant';
 const provider=createSyntheticSharedBudgetTestAssistantProvider(pool,owner,'scoped_36',projectId,prohibit);
 const ordinary=createTestAssistantProvider(otherPool,prohibit,{projectId:'test/ordinary',projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'250'},[owner+'@example.test']);
 const counterfeit=createTestAssistantProvider(otherPool,prohibit,{projectId,projectPeriodStart:'2020-01-01T00:00:00Z',
  projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'250'},[owner+'@example.test']);
 assert.ok(requiresSyntheticSharedMonthlyCost(provider,owner));
 assert.ok(requiresSyntheticSharedMonthlyCost(counterfeit,owner));
 assert.equal(requiresSyntheticSharedMonthlyCost(ordinary,owner),false);
 assert.equal(createSyntheticSharedMonthlyCostGrant(counterfeit,owner),null);
 assert.equal(createSyntheticSharedMonthlyCostGrant(provider,another),null);
 const grant=createSyntheticSharedMonthlyCostGrant(provider,owner);assert.ok(grant);
 assert.ok(requiresSyntheticSharedMonthlyCost(ordinary,owner),'separate provider/pool in same DB cannot bypass registered fixture');
 assert.equal(requiresSyntheticSharedMonthlyCost(ordinary,another),false);
 assert.ok(isSyntheticSharedMonthlyCostGrant(grant,provider,owner));
 assert.equal(isSyntheticSharedMonthlyCostGrant(structuredClone(grant),provider,owner),false);
 assert.equal(isSyntheticSharedMonthlyCostGrant(grant,ordinary,owner),false);
 const inert={} as PoolClient;
 await assert.rejects(authorizeSyntheticSharedBudgetDispatch(inert,provider,provider.policy,true),{code:'SYNTHETIC_SHARED_COST_SCOPE_DENIED'});
});
