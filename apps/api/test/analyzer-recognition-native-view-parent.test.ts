import { strict as assert } from 'node:assert';
import { isDeepStrictEqual as same } from 'node:util';
import test from 'node:test';
import { registryVersion } from '../../../packages/analyzer/src/registry.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { currentRecognitionCashScheduleParent as parent } from '../src/analyzer-recognition-native-view-parent.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { prepareRecognitionPublication } from '../src/analyzer-recognition-publication.ts';
import { recognitionPublicationReader } from '../src/analyzer-recognition-publication-reader.ts';
import { nextStoreVersion, recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import { stableJSON } from '../src/finance-history.ts';
import { createHash } from 'node:crypto';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
async function published(){
 const key=new Uint8Array(32).fill(3), id='f1de42cb-4d39-48b0-9655-19215ddd943d';
 const scope={ownerId:'synthetic',chatId:'39892829-727b-4787-891c-967951fb8bc7',chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402'};
 const reader=recognitionPublicationReader(scope,key),now='2026-12-18T18:00:00.000Z',global={revision:0,filter:{},touched:{}};
 const text='Кассовый план: начальная сумма 230 рублей; начиная с 2026-12-10; по дату 2026-12-14; события 2026-12-12 расход 400 рублей / 2026-12-13 доход 190 рублей';
 const expected={checkpointMac:null,checkpointHead:null,recognitionScopeVersion:1 as const,erasureRevision:'0',globalRevision:0,dataRevision:'7',accessRevision:'0',timezone:'Europe/Moscow'};
 const request={version:nextStoreVersion,body:{id,text,chatId:scope.chatId,chatEpoch:scope.chatEpoch,generation:scope.generation,globalRevision:0},recognition:{certificate:recognitionDigest(null),publication:recognitionCheckpointVersion}};
 const row={id,chat_id:scope.chatId,chat_epoch:scope.chatEpoch,generation:scope.generation,state:'completed',request,expected,input:{now,global},anchorExact:now,periodExact:now};
 const basis=reader.recognitionBasis(row,true),basisDigest=recognitionDigest(basis), sourceDigest=digest(JSON.stringify(text)), budget=()=>recognitionWorkBudget(1000,()=>0);
 const source=issueRecognitionExtractionSource({requestId:id,basisDigest,sourceDigest},text,{basisDigest,complete:true,entities:[]},budget());
 assert.equal(source.status,'issued');const proof=bindRecognitionCalculatorQuery(source.source,basis,budget());assert.equal(proof.status,'proven');
 const current=async()=>true,deny=async()=>false;
 const {envelope}=await compileRecognitionPlan({...proof.frame,basis,nodes:[proof.node],bindings:[]},{current,verifyBinding:deny,
  verifyNode:async(n,d,frame,b)=>d.owner==='cash_schedule'&&frame.basisDigest===basisDigest&&same(n,proof.node)&&verifyRecognitionCalculatorCandidate(proof,proof.expectedTask,b)},budget());
 assert.ok(envelope);const planDigest=envelope.planDigest;
 const execution=await executeRecognitionPlan(envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,verifyResultBinding:deny,
  materialize:async()=>{throw Error('UNEXPECTED_REF');},validateMaterialized:async(_s,_d,sources)=>!sources.length,classifyError:async()=>'global'},budget());
 const fact=execution.outputs[0]?.outputs[0]?.fact;assert.equal(fact?.quality,'exact');
 const answer={registryVersion,mode:'deterministic',text:'Синтетический расчёт.',calculation:fact.value,generation:scope.generation,revision:'7',computedAt:now};
 const staged={outcomes:[{id:'request',status:'semantic_ready',nodes:[proof.node]}],execution,planDigest};
 const reply={id,answer,quota:{},result:{version:recognitionCheckpointVersion,status:'ok',planDigest,replayed:false,asOfRevision:'7',historical:false,understandingCalls:0}};
 const result={reply,staged},requestFingerprint=digest(nextStoreVersion+'\0'+stableJSON(request));
 const publication=prepareRecognitionPublication({requestId:id,requestFingerprint,sourceDigest,scope,basisDigest,planDigest,
  resultDigest:recognitionDigest(result),dependencyDigest:recognitionDigest({transactions:[],statementFiles:[]})},key);
 const active={version:recognitionCheckpointVersion as typeof recognitionCheckpointVersion,head:id,mac:publication.mac};
 const db={async query(sql:string){
  if(sql.includes('FROM finance.analyzer_task_request'))return {rows:[{...row,reply}]};
  if(sql.includes('FROM finance.analyzer_message'))return {rows:[{chat_id:scope.chatId,question:text,answer,request:request.body,context:null,action_id:null}]};
  if(sql.includes('FROM finance.assistant_run'))return {rows:[{workflow:nextStoreVersion,receipt:{fingerprint:requestFingerprint,calls:[],result,conversation:{publication,checkpoint:active}}}]};
  if(sql.includes('FROM finance.analyzer_statement_dependency')||sql.includes('FROM finance.analyzer_dependency'))return {rows:[]};
  throw Error('Unexpected readonly query: '+sql);
 }} as unknown as Parameters<typeof reader.readPublicationHead>[0];
 const prior=await reader.readPublicationHead(db,active);assert.ok(prior);
 const next=reader.recognitionBasis({...row,expected:{...expected,checkpointHead:id,checkpointMac:active.mac},input:{now:'2026-12-18T18:00:01.000Z',global}},true);
 return {prior,active,next};
}

test('current same-actor native cash receipt yields detached display inputs, never a capability or previous chat text',async()=>{
 const {prior,active,next}=await published(),x=parent(prior,active,next);assert.ok(x);
 assert.deepEqual(Object.keys(x).sort(),['calculation','parameters']);assert.equal(x.calculation.kind,'cash_schedule');
 assert.equal(x.parameters['calendar.initial'],'23000');assert.ok(Object.isFrozen(x.calculation));
 assert.notEqual(x.calculation,prior.stored.reply.answer.calculation);
 assert.equal(parent(null,active,next),null);assert.equal(parent(prior,null,next),null);
 for(const field of Object.keys(next)){
  const changed={...next,[field]:field==='asOf'?'2026-12-17T00:00:00.000Z':'wrong'};
  assert.equal(parent(prior,active,changed),null,field);
 }
 assert.equal(parent(prior,active,{...next,clarificationTargetDigest:'abc'}),null);
 assert.equal(parent(prior,{...active,mac:'b'.repeat(64)},next),null);
});

// Deliberate internal-shape mutations of a fixture which started at the real
// C10 reader. These are unit cases, not authenticated HTTP or PostgreSQL tests.
function change(value:unknown,path:string,to:unknown){
 const parts=path.split('.');let cursor=value;
 for(const k of parts.slice(0,-1)){assert.ok(cursor&&typeof cursor==='object');cursor=Reflect.get(cursor,k);}
 assert.ok(cursor&&typeof cursor==='object');Reflect.set(cursor,parts.at(-1)!,to);
}
test('malformed, stale, historical, multi-root, differently scoped, modeled and referenceable parents fail closed',async()=>{
 const {prior,active,next}=await published();
 const o='stored.staged.outcomes.0.',n=o+'nodes.0.',e='stored.staged.execution.',f=e+'outputs.0.outputs.0.fact.',r='stored.reply.';
 const variants:[string,unknown][]=[['callState','received'],['hasDependencies',true],['currentLedgerWindowPolicy',false],['currentPeriodComparisonPolicy',false],
  ['expected.recognitionScopeVersion',undefined],['expected.clarificationTargetDigest','pending'],['recordedBasis.asOf','bad'],['recordedBasis.ownerId','someone_else'],
  ['stored.ledgerWindows',[]],[o+'id','other'],[o+'pendingClarification',{}],[o+'nodes',[]],[n+'id','root'],[n+'variant','other'],[n+'visible',false],
  [n+'proof','model_only'],[n+'presentation',{}],[n+'conditions',{}],[n+'requestedOutputs',[]],[n+'requestedOutputs',['result.display','calendar.ending']],
  ['stored.staged.planDigest','abcd'],[e+'metrics.invocations',2],[e+'metrics.materializations',1],[e+'nodeStates',[['calculator','partial']]],[e+'outputs.0.id','other'],
  [f+'provenance.owner','loan'],[f+'provenance.inputDigest','changed'],[f+'provenance.sourceReceipts',['other']],[f+'referenceEligible',true],
  [f+'role','money'],[f+'quality','partial'],[f+'producer','unrelated'],[r+'result.replayed',true],[r+'result.historical',true],[r+'result.understandingCalls',1],
  [r+'answer.registryVersion','wrong'],[r+'answer.mode','ai'],[r+'answer.result',{}],[r+'answer.report',{}],[r+'answer.calculation',{}]];
 for(const [path,to] of variants){const copy=structuredClone(prior);change(copy,path,to);assert.equal(parent(copy,active,next),null,path);}
 const twice=structuredClone(prior);change(twice,'stored.staged.outcomes',[...twice.stored.staged.outcomes,...twice.stored.staged.outcomes]);
 assert.equal(parent(twice,active,next),null);
});
