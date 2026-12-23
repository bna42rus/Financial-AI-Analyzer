import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveCalendarChain} from '../src/analyzer-recognition-calendar-chain.ts';
import {calendarChainPorts} from '../src/analyzer-recognition-calendar-chain-ports.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {newOpening,fundedMaturity,regularLoan} from './recognition-calendar-chain-examples.ts';
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),accessRevision:'access',dataRevision:'data',checkpointHead:null,checkpointMac:null};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536),current=async()=>true;
test('calendar rows must come from the executed producer within this sealed graph',async()=>{
 for(const [text,amounts] of [[newOpening,['1200.00','1224.12']],[fundedMaturity,['1224.12']],[regularLoan,['1000.00','1000.00','1000.00']]] as const){
  const frame={requestId:'calendar-stock',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(s.status,'issued');
  const g=proveCalendarChain(s.source,basis,budget());assert.ok(g,text);
  const ports=calendarChainPorts(g),compiled=await compileRecognitionPlan({...frame,basis,nodes:g.nodes,bindings:g.bindings},{current,...ports},budget());
  assert.ok(compiled.envelope);const r=await executeRecognitionPlan(compiled.envelope,{current,claimExecution:current,classifyError:async()=>'global',...ports},budget());assert.equal(r.status,'ok',JSON.stringify(r.nodeStates));
  assert.equal(r.metrics.invocations,2);assert.equal(r.metrics.materializations,g.bindings.length);
  const fact=r.outputs[1]?.outputs[0]?.fact;assert.equal(fact?.quality,'exact');assert.equal(fact.provenance.variant,'related_calendar_runtime');
  assert.equal((fact.provenance.sourceReceipts as unknown[]).length,g.bindings.length);
  const c=fact.value as unknown as {input:{entries:{amountRubles:string}[]}};assert.deepEqual(c.input.entries.map(x=>x.amountRubles),amounts);
 }
});
