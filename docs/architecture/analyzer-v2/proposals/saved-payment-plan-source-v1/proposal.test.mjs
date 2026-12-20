import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {contract,decodeSavedPlanSourceDraft,fingerprintProposedSavedPlanWindow,prepareSavedPlanSourceDraft,preflightSavedPlanSourceDraft as preflightDraft} from './proposal.mjs';

const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const h=x=>x.repeat(64);
const source0=uuid(101),source1=uuid(102),source2=uuid(103),originalDay='2028-01-31',sameDay='2028-02-29';
const epoch='1803859200123456';
function observed(){
 const from='2028-02-28',through='2028-03-02';
 return {
  scope:{ownerId:'synthetic-saved-payment-owner',generation:uuid(11),chatId:uuid(12),chatEpoch:uuid(13),
   dataRevision:'8',accessRevision:'4',erasureRevision:'0',globalRevision:'21',timezone:'Europe/Moscow'},
  frame:{requestId:uuid(14),sourceDigest:h('a'),basisDigest:h('b')},
  selection:{source:contract.source,mode:contract.selection,from,through,
   opening:{role:contract.openingRole,unit:'RUB',claimDigest:h('c')}},
  runtime:{semanticHash:h('d'),planSchemaHash:h('e'),registryHash:h('f'),projection:contract.projection},
  snapshot:{
   // This moved occurrence enters the window from January. Cutoff on its
   // parent cannot erase the authorized retained one-time override.
   series:[{seriesId:source0,revision:'2',anchorDay:originalDay,startDay:originalDay,endDay:null,cutoffDay:from,
    repeat:'monthly',direction:'outflow',amountMinor:'75001'},
   {seriesId:source1,revision:'1',anchorDay:sameDay,startDay:sameDay,endDay:null,cutoffDay:null,
    repeat:'once',direction:'outflow',amountMinor:'75001'},
   {seriesId:source2,revision:'1',anchorDay:'2028-02-14',startDay:'2028-02-14',endDay:null,cutoffDay:null,
    repeat:'weekly',direction:'inflow',amountMinor:'100000'}],
   exceptions:[{seriesId:source0,scheduledDay:originalDay,effectiveDay:sameDay,direction:'outflow',amountMinor:'75001'},
    {seriesId:source2,scheduledDay:'2028-02-28',effectiveDay:null,direction:null,amountMinor:null}],
   occurrences:[{seriesId:source0,seriesRevision:'2',scheduledDay:originalDay,effectiveDay:sameDay,origin:'exception',direction:'outflow',amountMinor:'75001'},
    {seriesId:source1,seriesRevision:'1',scheduledDay:sameDay,effectiveDay:sameDay,origin:'base',direction:'outflow',amountMinor:'75001'}],
  },nowUs:epoch,activeHead:null,
 };
}
function drafted(context=observed()){
 const prepared=prepareSavedPlanSourceDraft(context);assert.equal(prepared.status,'draft_only',JSON.stringify(prepared));
 assert.equal(prepared.authorization,'NOT_GRANTED');return prepared.draft;
}
function held(value,reason){assert.deepEqual(value,{status:'held',reason,authorization:'NOT_GRANTED',legacyFallback:false});}
const preflight=(phase='publication')=>({status:'preflight_only',phase,authorization:'NOT_GRANTED',legacyFallback:false});
const originalTrustedPin=prepareSavedPlanSourceDraft(observed()).draftDigest;
const checked=(draft,current,phase)=>preflightDraft(draft,current,phase,originalTrustedPin);

test('closed draft stores only private fingerprints, binds both same-day occurrences and roundtrips without authority',()=>{
 const current=observed(),draft=drafted(current);
 assert.equal(draft.manifest.count,2);
 const serialized=JSON.stringify(draft);
 for(const val of ['75001','100000',source0,source1,source2,'signature','mac','calculation','witness','dayRows','amountMinor'])
  assert.equal(serialized.includes(val),false,val);
 assert.deepEqual(decodeSavedPlanSourceDraft(JSON.parse(serialized)),draft);
 assert.deepEqual(checked(draft,current,'publication'),preflight());
 for(const phase of ['active_replay','active_transcript'])assert.deepEqual(checked(draft,{...current,activeHead:current.frame.requestId},phase),preflight(phase));
 assert.ok(Object.isFrozen(draft)&&Object.isFrozen(draft.selection.opening)&&Object.isFrozen(contract.phases));
});

test('snapshot fingerprints are order-independent but preserve identities, origin, calendar versions, moves and selected source digests',()=>{
 const current=observed(),draft=drafted(current);
 const reordered=structuredClone(current);
 for(const field of ['series','exceptions','occurrences'])reordered.snapshot[field].reverse();
 assert.deepEqual(drafted(reordered),draft);
 // A metadata-only edit with unchanged amounts has a new series revision.
 const rename=structuredClone(current);rename.snapshot.series[0].revision='3';rename.snapshot.occurrences[0].seriesRevision='3';
 held(checked(draft,rename,'publication'),'calendar_changed');
 const move=structuredClone(current);move.snapshot.exceptions[0].effectiveDay='2028-03-01';move.snapshot.occurrences[0].effectiveDay='2028-03-01';
 held(checked(draft,move,'publication'),'calendar_changed');
 const cancel=structuredClone(current);Object.assign(cancel.snapshot.exceptions[0],{effectiveDay:null,direction:null,amountMinor:null});
 // Cancellation of a January occurrence is no longer a matching row in the February window.
 cancel.snapshot.exceptions.shift();cancel.snapshot.series.shift();cancel.snapshot.occurrences.shift();
 held(checked(draft,cancel,'publication'),'calendar_changed');
 assert.equal(drafted(cancel).manifest.count,1);
 const copied=structuredClone(current);copied.snapshot.occurrences.push(copied.snapshot.occurrences[0]);
 held(fingerprintProposedSavedPlanWindow(current.selection,copied.snapshot),'invalid_occurrence_provenance');
 const missing=structuredClone(current);missing.snapshot.occurrences.shift();
 held(fingerprintProposedSavedPlanWindow(current.selection,missing.snapshot),'missing_resolved_override');
});

test('current owner, source frame, opening evidence, workspace, access and chart scope cannot be replaced',()=>{
 const current=observed(),draft=drafted(current);
 for(const [key,value] of [['ownerId','other'],['generation',uuid(99)],['chatId',uuid(99)],['chatEpoch',uuid(99)],
   ['dataRevision','9'],['accessRevision','5'],['erasureRevision','1'],['globalRevision','22'],['timezone','Asia/Yekaterinburg']]){
  const changed=structuredClone(current);changed.scope[key]=value;
  held(checked(draft,changed,'publication'),'scope_or_runtime_changed');
 }
 for(const [key,value] of [['requestId',uuid(99)],['sourceDigest',h('1')],['basisDigest',h('2')]]){
  const changed=structuredClone(current);changed.frame[key]=value;
  held(checked(draft,changed,'publication'),'source_or_opening_changed');
 }
 const opening=structuredClone(current);opening.selection.opening.claimDigest=h('9');
 held(checked(draft,opening,'publication'),'source_or_opening_changed');
 const oldEpoch=structuredClone(current);oldEpoch.runtime.registryHash=h('7');
 held(checked(draft,oldEpoch,'publication'),'scope_or_runtime_changed');
 const widerButCoherent=structuredClone(current);widerButCoherent.selection.through='2028-03-03';
 held(checked(draft,widerButCoherent,'publication'),'source_or_opening_changed');
 for(const mode of ['manual','actual','registrySelection','saved_obligations']){
  const invalid=structuredClone(current);invalid.selection.mode=mode;
  held(checked(draft,invalid,'publication'),'invalid_current_observation');
 }
});

test('lifetime is fixed by original database clock; neither last result, replaced head nor restore extends it',()=>{
 const current=observed(),draft=drafted(current),{issuedAtUs,expiresAtUs}=draft.lifetime;
 assert.equal(String(BigInt(expiresAtUs)-BigInt(issuedAtUs)),contract.lifetimeUs);
 const replay={...current,activeHead:current.frame.requestId};
 for(const nowUs of [issuedAtUs,String(BigInt(expiresAtUs)-1n)])
  assert.deepEqual(checked(draft,{...replay,nowUs},'active_replay'),preflight('active_replay'));
 for(const nowUs of [String(BigInt(issuedAtUs)-1n),expiresAtUs,String(BigInt(expiresAtUs)+1n)])
  held(checked(draft,{...replay,nowUs},'active_replay'),'outside_fixed_lifetime');
 held(checked(draft,{...replay,activeHead:uuid(99)},'active_transcript'),'head_not_current');
 held(checked(draft,replay,'publication'),'head_not_current');
 held(checked(draft,current,'active_replay'),'head_not_current');
 held(prepareSavedPlanSourceDraft(replay),'fresh_source_required');
 for(const phase of ['historical','quarantined_restore','legacy','manual','effect','provider'])
  held(checked(draft,replay,phase),'phase_not_supported');
 held(checked({...draft,lifetime:{issuedAtUs,expiresAtUs:String(BigInt(expiresAtUs)+1n)}},replay,'active_replay'),'invalid_draft');
 const artificiallyRestamped={...draft,lifetime:{issuedAtUs:String(BigInt(issuedAtUs)+100n),expiresAtUs:String(BigInt(expiresAtUs)+100n)}};
 assert.ok(decodeSavedPlanSourceDraft(artificiallyRestamped));
 held(checked(artificiallyRestamped,replay,'active_replay'),'draft_pin_changed');
 held(preflightDraft(draft,replay,'active_replay'),'trusted_carrier_pin_required');
});

test('pure codec forbids extra data, copy-through events, inferred currencies, noncanonical times and calendar scope',()=>{
 const current=observed(),draft=drafted(current);
 for(const changed of [{...draft,amountMinor:'1'},{...draft,witness:h('a')},{...draft,version:'cashneuro-saved-payment-scenario-witness/1'},
  {...draft,scope:{...draft.scope,ownerId:'copied\n'}},{...draft,frame:{...draft.frame,sourceDigest:h('a')+'\n'}},
  {...draft,scope:{...draft.scope,dataRevision:'01'}},{...draft,scope:{...draft.scope,timezone:'+03:00'}},
  {...draft,scope:{...draft.scope,timezone:'Not/Zone'}},{...draft,scope:{...draft.scope,accessRevision:'9999999999999999999'}},
  {...draft,selection:{...draft.selection,from:'2027-02-29'}},{...draft,selection:{...draft.selection,through:'2028-04-15'}},
  {...draft,selection:{...draft.selection,opening:{...draft.selection.opening,unit:'USD'}}},
  {...draft,selection:{...draft.selection,opening:{...draft.selection.opening,amountMinor:'1000'}}},
  {...draft,manifest:{...draft.manifest,count:0}},{...draft,manifest:{...draft.manifest,count:65}},{...draft,manifest:{...draft.manifest,events:[]}}])
  assert.equal(decodeSavedPlanSourceDraft(changed),null);
 const accessor={...draft};Object.defineProperty(accessor,'frame',{enumerable:true,get(){throw Error('must not evaluate');}});
 assert.equal(decodeSavedPlanSourceDraft(accessor),null);
 assert.equal(decodeSavedPlanSourceDraft(Object.assign(Object.create({provider:'foreign'}),draft)),null);
 assert.equal(decodeSavedPlanSourceDraft({...draft,[Symbol('unclosed')]:true}),null);
});

test('there is no zero fallback for an empty, over-limit, forged or impossible occurrence window',()=>{
 const current=observed();
 held(prepareSavedPlanSourceDraft({...current,snapshot:{series:[],exceptions:[],occurrences:[]}}),'plan_empty');
 const d=drafted(current),empty=structuredClone(current);empty.snapshot={series:[],exceptions:[],occurrences:[]};
 held(checked(d,empty,'publication'),'plan_empty');
 const tooMany={...current.snapshot,occurrences:Array.from({length:65},()=>current.snapshot.occurrences[0])};
 held(fingerprintProposedSavedPlanWindow(current.selection,tooMany),'incomplete_or_over_limit_window');
 for(const [field,size] of [['series',129],['exceptions',129]]){
  const large={...current.snapshot,[field]:Array.from({length:size},()=>current.snapshot[field][0])};
  held(fingerprintProposedSavedPlanWindow(current.selection,large),'incomplete_or_over_limit_window');
 }
 for(const patch of [{seriesId:uuid(77)},{seriesRevision:'0'},{origin:'base',scheduledDay:sameDay},
  {effectiveDay:'2028-03-03'},{origin:'manual'},{amountMinor:'-1'},{direction:'income'}]){
  const invalid=structuredClone(current);Object.assign(invalid.snapshot.occurrences[0],patch);
  held(prepareSavedPlanSourceDraft(invalid),'invalid_occurrence_provenance');
 }
 const large=structuredClone(current);large.snapshot.series[1].amountMinor='1000000000000001';large.snapshot.occurrences[1].amountMinor=large.snapshot.series[1].amountMinor;
 held(prepareSavedPlanSourceDraft(large),'occurrence_outside_native_domain');
});

test('approved registry still differentiates manual cash events and the obligations registry; proposal adds no approved operation',()=>{
 const root=new URL('../../../../../',import.meta.url);
 const raw=readFileSync(new URL('packages/analyzer/contracts/recognition/registry-v11.json',root),'utf8');
 const registry=JSON.parse(raw);
 assert.match(raw,/"cash_schedule": "Ручные денежные события без притязания на покрытие реестра\."/u);
 assert.match(raw,/"cashflow_calendar": "Покрытие планов реестра, авторизованные выборки и поправки, не ручной cash_schedule\."/u);
 assert.match(raw,/"slotId": "cashflow_calendar:registrySelection\.settlementMode"/u);
 assert.ok(registry);
 for(const name of ['registry-v11.json','semantic.schema.json','plan.schema.json','implementation-manifest.json']){
  const current=readFileSync(new URL('packages/analyzer/contracts/recognition/'+name,root),'utf8');
  assert.doesNotMatch(current,/cashneuro-recognition-saved-payment-plan-source-proposal|owned_saved_payment_plan/u);
 }
});
