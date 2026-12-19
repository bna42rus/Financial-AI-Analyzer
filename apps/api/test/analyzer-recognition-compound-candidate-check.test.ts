import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {checkDraftCompoundCandidate,prepareDraftCompoundCandidate} from './recognition-compound-candidate-check.ts';
import {partitionRecognitionReply} from '../src/analyzer-recognition-cases.ts';
import {projectRecognition,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {bindRecognitionGlossary} from '../src/analyzer-recognition-glossary.ts';
import {bindRecognitionLedgerQuery} from '../src/analyzer-recognition-ledger-binding.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {proveRecognitionSectionChain} from '../src/analyzer-recognition-section-chain.ts';
import {recognitionSectionChainPorts} from '../src/analyzer-recognition-section-chain-ports.ts';
import {decodeRecognitionSemantic,recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject,RecognitionSemantic} from '../src/analyzer-recognition-wire.ts';

const fixtures=new URL('../../../docs/architecture/analyzer-v2/fixtures/',import.meta.url);
function archive(name:string,hash:string){
 const bytes=readFileSync(new URL(name+'.json',fixtures));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
 return (JSON.parse(bytes.toString()) as {scenarios:{id:string;turns:{text:string}[]}[]}).scenarios;
}
const advanced=archive('empty-advanced-dialogues','2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
const ledger=archive('standard-ledger-open-dialogues','fdb95a2c43b08959890c255963ff3488808189dc61b78d5644e311964eec0956');
const frozen=advanced.find(x=>x.id==='typed-dependent-graph')!.turns[0]!.text;
const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={ownerId:'synthetic-owner',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 dataRevision:'data',accessRevision:'access',globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow',checkpointHead:null,checkpointMac:null};
function issue(text:string,requestId='compound-validation-probe',entities:readonly {name:string;id:string;role:string}[]=[]){
 const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(result.status,'issued');return result.source;
}
function setup(){
 const source=issue(frozen),witness=proveRecognitionSectionChain(source,basis,b());assert.ok(witness);
 const offer=prepareDraftCompoundCandidate(witness,basis,b());assert.ok(offer);
 const valid=JSON.stringify(witness.semantic);
 const mutate=(apply:(s:RecognitionSemantic)=>void)=>{
  const raw=decodeRecognitionSemantic(valid);apply(raw);
  const updated=JSON.stringify(raw);assert.notEqual(updated,valid);
  return updated;
 };
 const reject=(wire:string,label:string)=>assert.equal(checkDraftCompoundCandidate(offer,source,basis,wire,b()),null,label);
 return {source,offer,witness,valid,mutate,reject};
}
const principal='deposit.principal',initial='savings.initialCapital',amount='scenario.base';
const params=(x:RecognitionSemantic,i:number)=>x.tasks[i]!.parameters as JsonObject;

test('exact archived t1 candidate retains 3 source-addressed declared results and 2 typed dependencies; no model is called',async()=>{
 const {source,witness,offer,valid}=setup();
 assert.deepEqual(checkDraftCompoundCandidate(offer,source,basis,valid,b()),{status:'consistent_candidate',
  frame:source.frame,rootCount:3,dependencyCount:2});
 assert.ok(witness.nodes.every(n=>n.proof==='true'),'this is a local regression, not live model admission');
 const ports={...recognitionSectionChainPorts(witness),current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
 const {envelope}=await compileRecognitionPlan({...source.frame,basis,nodes:witness.nodes,bindings:witness.links.map(x=>x.binding)},ports,b());
 assert.ok(envelope);
 assert.deepEqual(envelope.plan.outputs,['t1','t2','t3'].map(ref=>({ref,output:recognitionResultKey})));
 const actual=await executeRecognitionPlan(envelope,ports,b());
 assert.equal(actual.status,'ok');assert.deepEqual(actual.metrics,{invocations:3,materializations:2});
 const net=actual.outputs[2]!.outputs[0]!.fact;assert.equal(net.quality,'exact');
 const value=net.value as JsonObject;
 assert.equal((value.metrics as JsonObject[]).find(m=>m.metricId==='share')!.value,'1020000');
});

test('round trip is not an immutable source proof or executable partition; structural successes still need C04',()=>{
 const {source,valid,mutate,reject}=setup();
 const decoded=decodeRecognitionSemantic(valid);
 assert.equal(Object.isFrozen(decoded),false);
 assert.deepEqual(decodeRecognitionSemantic(JSON.stringify(decoded)),decodeRecognitionSemantic(valid));
 params(decoded,0)[principal]='0';
 assert.notDeepEqual(decoded,decodeRecognitionSemantic(valid));
 assert.throws(()=>decodeRecognitionSemantic(valid.replace('"tasks":','"tasks":[],"tasks":')),/DUPLICATE_KEY/u);
 const projectionBasis={...source.frame,contextDigest:recognitionDigest([])};
 const out=projectRecognition({candidates:['calc:deposit','calc:percentage','calc:savings_schedule'],complete:true},projectionBasis,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
 assert.equal(out.status,'projection_ready');
 const structure=(raw:string)=>partitionRecognitionReply(raw,out.projection,projectionBasis,b(),id=>id==='t1'?'deposit':null);
 assert.deepEqual(structure(valid).rows.map(x=>x.status),['candidate','leaf','leaf']);
 const mutations:[string,(s:RecognitionSemantic)=>void][]=[
  ['omitted root',s=>{s.tasks.pop();}],
  ['unprojected extra explanation',s=>{s.tasks.push({id:'extra',action:'explain',subject:'financial_concept',parameters:{financial_question:'Что такое инфляция?'}});}],
  ['incomplete producer',s=>{delete params(s,0)[principal];}],
  ['cross-task substituted amount',s=>{params(s,0)[principal]=((params(s,1)['savings.additions'] as JsonObject[])[0]!['savings.additions.amount']!);}],
  ['different producer, same type',s=>{params(s,2)[amount]=structuredClone(params(s,1)[initial]!);}],
  ['different registered output',s=>{(params(s,1)[initial] as JsonObject).output='deposit.interest';}],
  ['dangling source',s=>{(params(s,2)[amount] as JsonObject).ref='t9';}],
  ['self cycle',s=>{(params(s,2)[amount] as JsonObject).ref='t3';}],
  ['literal instead of evidence-bound Ref',s=>{params(s,1)[initial]='10000000';}],
  ['reordered declared roots',s=>{s.tasks.reverse();}],
  ['presentation changed',s=>{s.tasks[2]!.presentation={format:'chart'};}],
 ];
 for(const [label,apply] of mutations){
  const modified=mutate(apply);
  assert.deepEqual(structure(modified).blocked,[],label+' is still structurally unblocked');
  reject(modified,label);
 }
 for(const [label,apply] of [
  ['cross-owner operation',s=>{s.tasks[1]={...s.tasks[0]!,id:'t2'};}],
  ['repeated task address',s=>{s.tasks[2]!.id='t2';}],
  ['private calculator variant exposed',s=>{s.tasks[0]!.operation='deposit';}],
  ['foreign account key',s=>{params(s,0)['account.id']='synthetic-foreign';}],
  ['integer in monetary slot',s=>{params(s,0)[principal]=100000;}],
 ] as [string,(s:RecognitionSemantic)=>void][]) reject(mutate(apply),label);
});

test('the bound original, request and owner scope are mandatory; unknown text cannot manufacture an isolated partial PASS',()=>{
 const {source,witness,offer,valid}=setup();
 assert.equal(prepareDraftCompoundCandidate({...witness},basis,b()),null);
 assert.equal(checkDraftCompoundCandidate({...offer},source,basis,valid,b()),null);
 assert.equal(checkDraftCompoundCandidate(offer,source,{...basis,ownerId:'unrelated'},valid,b()),null);
 assert.equal(checkDraftCompoundCandidate(offer,issue(frozen,'other-request'),basis,valid,b()),null);
 assert.equal(checkDraftCompoundCandidate(offer,source,basis,valid,b(1)),null);
 retireRecognitionExtractionSource(source);
 assert.equal(checkDraftCompoundCandidate(offer,source,basis,valid,b()),null);
 const spec=readFileSync(new URL('../../../docs/architecture/analyzer-v2/reference-r22/recognition-01-02/CashNeuro_recognition_01_02_spec_v2.md',import.meta.url),'utf8');
 const expressive='куда растворились мои деньги?';
 assert.ok(spec.includes(expressive));
 for(const text of [
  advanced.find(x=>x.id==='alternative-free-numbered')!.turns[0]!.text,
  advanced.find(x=>x.id==='alternative-free-unnumbered')!.turns[0]!.text,
  ledger.find(x=>x.id==='independent-expenses-and-concept')!.turns[0]!.text,
  expressive, frozen+' Запиши перевод на счёт.', frozen.replace('из раздела 2','из раздела 2 или 1'),
  frozen.replace('100000 рублей','100000 долларов'),frozen.replace('ставка 0%','ставка 12%'),
 ]){
  const s=issue(text);
  assert.equal(proveRecognitionSectionChain(s,basis,b()),null,text);
  assert.equal(bindRecognitionGlossary(s,basis,b()),null,text);
  assert.notEqual(bindRecognitionLedgerQuery(s,basis,b()).status,'proven',text);
  assert.notEqual(bindRecognitionCalculatorQuery(s,basis,b()).status,'proven',text);
 }
 assert.equal(proveRecognitionSectionChain(issue(frozen,'foreign-entity',[{id:'foreign',role:'account',name:'итог накоплений'}]),basis,b()),null);
});
