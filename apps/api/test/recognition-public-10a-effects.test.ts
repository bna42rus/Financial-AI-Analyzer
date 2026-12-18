import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import { gradePublic10aReadEffects, public10aReadEffectsPolicy as policy } from './recognition-public-10a-effects.ts';

function evidence(){
 const actor='public-10a-00000000-0000-0000-0000-000000000001',id='request1',text='Публичная реплика';
 const request={actor,httpRequestId:id,chatId:'chat',chatEpoch:'chat-epoch',generation:'workspace-epoch',text};
 const planDigest='3'.repeat(64), basisDigest='4'.repeat(64), financialBeforeHash='6'.repeat(64);
 const sourceDigest=recognitionDigest(text), result={status:'partial',planDigest,replayed:false,understandingCalls:0};
 const body={id,answer:{text:'Локальный вывод'},result};
 const execution={status:'partial',outputs:[{id:'one'}]},outcomes=['local outcome'];
 const resultDigest=recognitionDigest({reply:body,staged:{outcomes,execution,planDigest}});
 const publication={version:recognitionPublicationVersion,requestId:id,sourceDigest,resultDigest,basisDigest,planDigest,mac:'5'.repeat(64)};
 const trace={path:'local',localProof:true,dispatches:0,delivery:'none',modelId:null,tokenIn:0,tokenOut:0,costRub:'0',replayOf:null,requestId:id};
 const stageJournal={publication,outcomes,localRouteTrace:trace,requestState:'completed',observedLane:'local',observedCallReceipts:0,observedReservations:0};
 const observed={request,stageJournal,execution,visibleResponse:{body,httpStatus:200},financialBeforeHash,financialAfterHash:financialBeforeHash};
 const inventory=[...policy.excluded,...policy.alwaysProtect].sort();
 const before={relations:policy.alwaysProtect.map(relation=>({relation,rows:'0',digest:'1'.repeat(64)})).sort((a,b)=>a.relation<b.relation?-1:1),events:'11'};
 const scope={requestId:id,basisDigest,sourceDigest,resultDigest,planDigest,actorDigest:recognitionDigest(actor),chatId:'chat',chatEpoch:'chat-epoch',generation:'workspace-epoch'};
 const attestation={version:policy.version,scope,inventory,excluded:[...policy.excluded],before,after:structuredClone(before),
  journal:{messages:1,actorActions:0,actionLinks:0,legacyContexts:0,modelRequests:0,reservations:0,usage:0,calls:0}};
 const effects={scope:{actor,relations:['workspace','action','transaction']},beforeHash:financialBeforeHash,afterHash:financialBeforeHash,
  readOnlyAttestation:attestation};
 return {effects,observed};
}
test('legacy equal hashes, a fake local lane, and missing or mismatched scope never manufacture a side-effects PASS',()=>{
 const {effects,observed}=evidence();
 assert.equal(gradePublic10aReadEffects(effects,observed),'PASS');
 const {readOnlyAttestation:_,...legacy}=effects;
 assert.equal(gradePublic10aReadEffects(legacy,observed),'NOT_RUN');
 assert.equal(gradePublic10aReadEffects(effects,{...observed,stageJournal:{...observed.stageJournal,localRouteTrace:undefined}}),'NOT_RUN');
 assert.equal(gradePublic10aReadEffects(effects,{...observed,request:{...observed.request,actor:'public-10a-00000000-0000-0000-0000-000000000002'}}),'NOT_RUN');
 for(const mutate of [(copy:typeof effects)=>{copy.readOnlyAttestation.scope.requestId='elsewhere';},
  (copy:typeof effects)=>{copy.readOnlyAttestation.inventory=copy.readOnlyAttestation.inventory.filter(t=>t!=='finance.action');},
  (copy:typeof effects)=>{copy.readOnlyAttestation.excluded.push('commerce.ai_cost_reservation');},
  (copy:typeof effects)=>{copy.readOnlyAttestation.before.relations.pop();},
  (copy:typeof effects)=>{copy.readOnlyAttestation.after.events='0';}]){
  const copy=structuredClone(effects);mutate(copy);
  assert.equal(gradePublic10aReadEffects(copy,observed),'NOT_RUN');
 }
});
test('a protected committed write that restores all row values still fails, as do an action and a usage row',()=>{
 const {effects,observed}=evidence();
 for(const mutate of [(copy:typeof effects)=>{copy.readOnlyAttestation.after.events='12';},
  (copy:typeof effects)=>{copy.readOnlyAttestation.after.relations[0]!.rows='1';},
  (copy:typeof effects)=>{copy.readOnlyAttestation.journal.actionLinks=1;},
  (copy:typeof effects)=>{copy.readOnlyAttestation.journal.usage=1;}]) {
  const copy=structuredClone(effects);mutate(copy);
  assert.equal(gradePublic10aReadEffects(copy,observed),'FAIL');
 }
});
