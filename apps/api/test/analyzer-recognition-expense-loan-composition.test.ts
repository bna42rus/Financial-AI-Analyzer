import { strict as assert } from 'node:assert';
import { createHmac } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import { cancelInactiveRecognitionExpenseLoan } from '../src/analyzer-recognition-expense-loan-fixture.ts';
import { stableJSON } from '../src/finance-history.ts';
import { prepareRecognitionExpenseLoanComposition } from '../src/analyzer-recognition-expense-loan-composition.ts';
import { bindRecognitionExpenseLoanSource, recognitionExpenseLoanSourcePlanProof } from '../src/analyzer-recognition-expense-loan-source.ts';
import { recognitionExpenseLoanDependencyDigest, recognitionExpenseLoanWindowVersion,
  requireRecognitionExpenseLoanHiddenWindow, verifiesRecognitionExpenseLoanHiddenWindow } from '../src/analyzer-recognition-expense-loan-window.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionLedgerExecutionPorts } from '../src/analyzer-recognition-ledger-execution.ts';
import { requiredRecognitionLedgerWindows } from '../src/analyzer-recognition-ledger-window.ts';
import { compileRecognitionPlan, recognitionStepDescriptor } from '../src/analyzer-recognition-plan.ts';
import { coordinateRecognitionTurn } from '../src/analyzer-recognition-turn.ts';
import type { RecognitionCoordinatorPorts } from '../src/analyzer-recognition-turn.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import type { NextRecognitionStaged } from '../src/analyzer-next-store.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const original='Рассчитай сумму расходов за октябрь 2026 года; затем рассчитай кредит: сумма кредита: итог отчёта; '+
  'ставка кредита: 0% годовых; срок кредита: 1 месяц; тип платежей: аннуитет; только итог';
const requestId='cc037e0f-35cd-498d-ac56-86ce47b244f7';
const basis={ownerId:'owner',accessRevision:'0',generation:'gen',dataRevision:'0',globalRevision:0,
  asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const frame={requestId,sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(basis)};
const txn='286e6321-2026-40c8-9194-22713fc546a2',file='c340f7c0-953d-4caa-a612-92d36a65bf9d';
const window={from:'2026-10-01',through:'2026-10-31'};
const manifest={...window,digest:'4'.repeat(64),fileIds:[file]};

function sourceAndProof(){
  const issued=issueRecognitionExtractionSource(frame,original,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
  assert.equal(issued.status,'issued');
  const bound=bindRecognitionExpenseLoanSource(issued.source,basis,budget());
  assert.ok(bound);
  return {source:issued.source,bound};
}

async function nativeShapeOnly(){
  const {bound}=sourceAndProof();
  const proof=recognitionExpenseLoanSourcePlanProof(bound);
  assert.ok(proof);
  const {envelope}=await compileRecognitionPlan({...frame,basis,nodes:bound.nodes,bindings:[bound.binding]},
    {...proof,current:async()=>true},budget());
  assert.ok(envelope);
  const child=envelope.plan.steps[1]!, exec=recognitionStepDescriptor(envelope,child);
  const material={...child,inputs:{...child.inputs as JsonObject,'loan.principal':'120001'}};
  // This is a true native calculation using a literal test amount and a
  // fabricated Ref *only to exercise the stored-shape validator*. No positive
  // C09/C10 authority is implied; the real bridge rejects this stage object.
  const inventedRef={producer:'t1',output:'report.total',basisDigest:frame.basisDigest,value:'120001',quality:'exact' as const,
    type:'money',role:'money',referenceEligible:true,provenance:{}};
  const result=await recognitionCalculatorExecutionPorts().invoke(material,exec,[{binding:bound.binding,receipt:inventedRef}],envelope,budget());
  const raw=result.outputs[recognitionResultKey];
  assert.ok(raw&&raw.quality==='exact');
  const staged:NextRecognitionStaged={planDigest:envelope.planDigest,
    outcomes:bound.nodes.map(node=>({id:node.id,status:'semantic_ready',nodes:[node]})), execution:{
      status:'ok',nodeStates:[['t1','ok'],['t2','ok']],metrics:{invocations:2,materializations:1},
      outputs:[{id:'t2',status:'ok',outputs:[{key:recognitionResultKey,
        fact:{...raw,producer:'t2',output:recognitionResultKey,basisDigest:frame.basisDigest}}]}],
    }};
  const marker={...frame,version:recognitionExpenseLoanWindowVersion,planDigest:envelope.planDigest,
    sourceReceiptDigest:recognitionDigest(inventedRef),manifestDigest:manifest.digest,contributorDigest:'5'.repeat(64),
    dependencyDigest:recognitionExpenseLoanDependencyDigest([txn],[file])} as const;
  return {staged,marker};
}

test('standalone native loan has no window but a sourced loan can never bypass the explicit private decoder',async()=>{
  const {staged,marker}=await nativeShapeOnly();
  const standalone=structuredClone(staged.execution)!;
  const standaloneFact=standalone.outputs[0]!.outputs[0]!.fact;
  if(standaloneFact.quality!=='exact')assert.fail('native shape fixture must be exact');
  standaloneFact.provenance.sourceReceipts=[];
  assert.deepEqual(requiredRecognitionLedgerWindows(standalone),[]);
  assert.equal(requiredRecognitionLedgerWindows(staged.execution),null);
  assert.deepEqual(requireRecognitionExpenseLoanHiddenWindow(staged,frame,marker,[manifest],[txn],[file]),window);
  for(const [label,candidate,m,windows,transactions,files] of [
    ['no private marker',staged,undefined,[manifest],[txn],[file]],
    ['raw ledger bytes',staged,{...marker,transactionAmounts:['120001']},[manifest],[txn],[file]],
    ['wrong source',staged,{...marker,sourceDigest:'f'.repeat(64)},[manifest],[txn],[file]],
    ['different native receipt',staged,{...marker,sourceReceiptDigest:'f'.repeat(64)},[manifest],[txn],[file]],
    ['no live window',staged,marker,undefined,[txn],[file]],
    ['manifest replaced on same file ID',staged,marker,[{...manifest,digest:'f'.repeat(64)}],[txn],[file]],
    ['no exact dependency to operation',staged,marker,[manifest],[],[file]],
    ['no exact dependency to file',staged,marker,[manifest],[txn],[]],
    ['extra terminal branch',{...staged,outcomes:[...staged.outcomes,staged.outcomes[0]]},marker,[manifest],[txn],[file]],
  ] as const)assert.equal(requireRecognitionExpenseLoanHiddenWindow(candidate as NextRecognitionStaged,frame,m,windows,transactions,files),null,label);
  const altered=structuredClone(staged);
  const bad=altered.execution?.outputs[0]?.outputs[0]?.fact;
  if(bad?.quality!=='exact')assert.fail('native shape fixture must be exact');
  const nativeValue=bad.value as JsonObject;
  (nativeValue.input as JsonObject).months=2;
  assert.equal(requireRecognitionExpenseLoanHiddenWindow(altered,frame,marker,[manifest],[txn],[file]),null);
  (nativeValue.input as JsonObject).months=1;
  nativeValue.rawLedgerRows=['must not be staged'];
  assert.equal(requireRecognitionExpenseLoanHiddenWindow(altered,frame,marker,[manifest],[txn],[file]),null);
  // Canonical shape alone is not live verified calendar authority.
  const db=new Proxy({}, {get(){throw new Error('test must not access the database');}}) as Parameters<typeof verifiesRecognitionExpenseLoanHiddenWindow>[0];
  const liveBasis={ownerId:basis.ownerId,generation:basis.generation,timezone:basis.timezone,asOf:basis.asOf,dataRevision:basis.dataRevision};
  assert.equal(await verifiesRecognitionExpenseLoanHiddenWindow(db,liveBasis,staged,frame,marker,[manifest],[txn],[file],undefined,budget()),false);
});

test('actual coordinator reaches the guarded C09 graph and stops before reading/loan/publication when source proof is missing; no model path',async()=>{
  const {source,bound}=sourceAndProof();
  let requests=0,privateReads=0,model=0,commits=0,releases=0,execClaims=0;
  const noPrivate=async ():Promise<never>=>{privateReads++;throw new Error('no database in the pure fixture');};
  const forbid=async ():Promise<never>=>{model++;throw new Error('unapproved port');};
  const ledger=recognitionLedgerExecutionPorts({basis,within:noPrivate,readExactLedgerCalendar:noPrivate,
    readRecognitionExtraction:async()=>{requests++;return {status:'unresolved',reason:'fixture lacks guarded source authority'};}},false,source);
  const fixture=prepareRecognitionExpenseLoanComposition(source,bound,ledger,{current:async()=>true,
    claimExecution:async()=>{execClaims++;return true;}});
  assert.ok(fixture);
  assert.equal(prepareRecognitionExpenseLoanComposition(source,structuredClone(bound),ledger,{current:async()=>true,claimExecution:async()=>true}),null);
  const {staged}=await nativeShapeOnly();
  assert.equal(await fixture.readPublicationEvidence(staged,[manifest],budget()),null);
  const captured:RecognitionCoordinatorPorts<string> = {
    now:()=>0, authorize:async f=>f.requestId===frame.requestId&&f.sourceDigest===frame.sourceDigest&&f.basisDigest===frame.basisDigest,
    claim:async()=>({state:'claimed',ticket:'synthetic-local'}),
    extract:async()=>({sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{}}),
    bind:async()=>({...frame,partition:'exact_partition',branches:bound.nodes.map(node=>({id:node.id,nodes:[node],
      facts:{origin:'local',access:'allowed',proof:'true',sourceIntact:true,modelPermitted:false,budgetAvailable:false,
        proofPossible:true,schemaOK:true,catalogComplete:true,representable:'true',action:'compute'}}))}),
    resolve:forbid,project:forbid,countTokens:forbid,dispatch:forbid,sourceCase:()=>null,verifyCandidate:forbid,
    resolveData:forbid,resolveViewsAndCommands:forbid,
    graph:async outcomes=>{
      assert.ok(same(outcomes.map(o=>o.nodes?.[0]),bound.nodes));
      return {nodes:bound.nodes,bindings:[bound.binding]};
    },
    planProof:{...fixture.planProof,current:async()=>true},execution:()=>fixture.execution,
    commit:async()=>{commits++;return false;},release:async()=>{releases++;},
  };
  const result=await coordinateRecognitionTurn({requestId,original,basis,deadline:5000,tailMs:100,certificate:null,
    deploymentScope:'test',primaryProfileId:'no-model',maxOutputTokens:1},captured);
  assert.deepEqual(result,{status:'blocked',detail:'technical_block'});
  assert.deepEqual({requests,privateReads,model,commits,releases,execClaims},
    {requests:1,privateReads:0,model:0,commits:0,releases:1,execClaims:1});
});

test('same-frame extraction cannot adopt a different graph or keep its original retired source alive', async()=>{
  const {source,bound}=sourceAndProof(),reissued=sourceAndProof().source;
  assert.deepEqual(reissued.frame,source.frame);
  assert.notEqual(reissued,source);
  const deny=async ():Promise<never>=>{throw new Error('test must not access the database');};
  const ledger=recognitionLedgerExecutionPorts({basis,within:deny,readExactLedgerCalendar:deny,
    readRecognitionExtraction:async()=>({status:'issued' as const,source:reissued})},false,source);
  const lifecycle={current:async()=>true,claimExecution:async()=>true};
  assert.equal(prepareRecognitionExpenseLoanComposition(reissued,bound,ledger,lifecycle),null);
  const slice=prepareRecognitionExpenseLoanComposition(source,bound,ledger,lifecycle);
  assert.ok(slice);
  const {envelope}=await compileRecognitionPlan({...frame,basis,nodes:bound.nodes,bindings:[bound.binding]},
    {...slice.planProof,current:async()=>true},budget());
  assert.ok(envelope);
  retireRecognitionExtractionSource(source);
  assert.equal(await slice.execution.claimExecution(envelope),false);
  assert.equal(await slice.execution.current(envelope),false);
  assert.equal(prepareRecognitionExpenseLoanComposition(reissued,bound,ledger,lifecycle),null);
});

test('test writer accepts only a plain isolated option; stale retirement authenticates the original owned body first',async()=>{
  const scope={ownerId:'fixture-owner',chatId:'61bcdc79-7729-45cb-9f38-ad5404dabf65',
    chatEpoch:'51649e61-8fa5-41ff-bf28-cf9ff49dc118',generation:'2d9bf31f-930b-498c-8117-720a0c9eb60a'};
  const fixture={...scope,requestId,sourceDigest:frame.sourceDigest};
  const inherited=Object.assign(Object.create({writeCashInspectionView:true}),{expenseLoanFixture:fixture});
  assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,inherited),/TEST_CONFIGURATION_DENIED/u);
  const own=createRecognitionHttpTestRuntime(undefined,undefined,undefined,{expenseLoanFixture:fixture});
  assert.deepEqual(own.expenseLoanFixture,fixture);
  assert.equal(own.writeCashInspectionView,undefined);
  const body={id:requestId,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0,text:original};
  const key=new Uint8Array(32).fill(7),workflow='dry-workflow',publication='dry-publication',protocol='dry-protocol';
  const submitted=createHmac('sha256',key).update('recognition-input/1\0'+stableJSON({userId:scope.ownerId,...body})).digest('hex');
  const request={version:workflow,body,binding:{},recognition:{protocol,publication,submitted,certificate:recognitionDigest(null)}};
  let queries=0;
  // This is a query-count stub, not a declaration of successful recovery.
  const db={async query(){queries++;return {rowCount:0};}} as unknown as Parameters<typeof cancelInactiveRecognitionExpenseLoan>[0];
  const check=(r:unknown)=>cancelInactiveRecognitionExpenseLoan(db,scope,{id:requestId,request:r},workflow,publication,protocol,key);
  assert.equal(await check({...request,body:{...body,text:original+' слово'}}),false);
  assert.equal(await check({...request,recognition:{...request.recognition,submitted:'0'.repeat(64)}}),false);
  assert.equal(queries,0);
  assert.equal(await check(request),false);
  assert.equal(queries,1);
});
