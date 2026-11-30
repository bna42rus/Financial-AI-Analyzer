import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPilotSuite} from '../src/analyzer-next-pilot-suite.ts';
import {stressLocalCases,stressPaidCases} from '../src/analyzer-next-stress-cases.ts';
import {runDeliveryTurn} from '../src/analyzer-next-delivery-pilot.ts';
import {nextReviewVersion} from '../src/analyzer-next-review.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {scope,catalog,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import type {AssistantJournal,AssistantModel} from '../src/assistant-workflow.ts';

const environment=(index:number,question:string)=>({
 scope,catalog,requestId:id(100000+index),question,date:'2026-11-25',dataRevision:'synthetic/1',accessRevision:'synthetic/1',
 global:{revision:0,filter:{},touched:{}},
});
function ledger(){
 const steps:number[]=[];
 const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},
  async reserve(step){steps.push(step);},async settle(){}};
 return {journal,steps};
}
test('stress campaign is deterministic, covers all domains and starts with negative controls on the existing ledger',()=>{
 const suite=createPilotSuite('stress',catalog);
 assert.equal(suite.limitRub,'100');
 const all=[...stressLocalCases(),...stressPaidCases];
 assert.equal(new Set(all.map(c=>c.id)).size,all.length);
 assert.ok(all.length>=2000);
 assert.ok(stressPaidCases.filter(c=>c.requiresModel).length>=150);
 for(let i=1;i<=24;i++)assert.ok(all.some(c=>c.block==='A'+String(i).padStart(2,'0')));
 for(let i=1;i<=12;i++)assert.ok(stressPaidCases.filter(c=>c.chain==='D'+String(i).padStart(2,'0')).length>=2);
 assert.deepEqual(stressPaidCases.slice(0,3).map(c=>c.id).sort(),['irrelevant-1','model-mixed-weather','unclear-1']);
});
test('new independent and first dependent model cases really reach the model route',async()=>{
 const sessions=new Map<string,PrototypeSession>(),requiresLive=new Set<string>(),sentinel=Symbol('MODEL_ROUTE');
 let proven=0;
 for(const [index,c] of stressPaidCases.entries()){
  if(requiresLive.has(c.chain))continue;
  const session=sessions.get(c.chain)??new PrototypeSession(scope);
  sessions.set(c.chain,session);
  const {journal,steps}=ledger(),started=runDeliveryTurn(c,session,environment(index,c.question),()=>{throw sentinel;},journal,async()=>{},'replay_only');
  if(c.requiresModel){
   await assert.rejects(started,error=>error===sentinel,c.id);
   requiresLive.add(c.chain);proven++;
  }else assert.equal((await started).matches,true,c.id);
  assert.deepEqual(steps,[],c.id);
 }
 assert.ok(proven>=130);
});
test('off-topic case needs received understanding and review, and rejects manual replay gaps before dispatch',async()=>{
 const index=stressPaidCases.findIndex(c=>c.id==='irrelevant-1'),c=stressPaidCases[index]!,env=environment(index,c.question);
 const {journal,steps}=ledger(),phases:string[]=[];
 const usage={inputTokens:110,outputTokens:20,modelVersion:'synthetic-review/1'};
 const instance:AssistantModel={bound:{inputTokens:400,outputTokens:200,modelVersion:usage.modelVersion},async complete(input,before){
  phases.push(input.phase);await before();
  const value=input.phase==='understand'?{relevance:'unrelated',intent:null}:
   {version:nextReviewVersion,decision:'accept',conditions:[{quote:c.question,covered:true}]};
  assertClosedSchema(value,input.schema);assert.ok(!JSON.stringify(input.input).includes(scope.ownerId));
  return {value,usage};
 }};
 const run=(dispatch:'allow'|'replay_only')=>runDeliveryTurn(c,new PrototypeSession(scope),env,()=>instance,journal,async()=>{},dispatch);
 assert.equal((await run('replay_only')).matches,false);
 assert.deepEqual(phases,[]);
 assert.equal((await run('allow')).matches,true);
 assert.deepEqual(phases,['understand','check_changes']);
 assert.deepEqual(steps,[0,1]);
 assert.equal((await run('replay_only')).matches,true);
 assert.equal(steps.length,2);
});
