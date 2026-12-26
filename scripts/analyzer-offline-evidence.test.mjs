import {test} from 'node:test';
import assert from 'node:assert/strict';
import {offlineEvidence,verifyOfflineAcceptanceEvidence} from './analyzer-offline-evidence.mjs';
const sha='a'.repeat(64),commit='b'.repeat(40);
const f={id:'fixture',sha256:sha,corpus:'public_dev',scenarios:[{id:'one',links:['S01'],variant:'baseline',turns:[{route:'server'},{route:'server'}]}]};
const row={fixture:sha,case:'one-t01',kind:'synthetic_http',links:['S01'],variant:'baseline',status:'PASS',ms:2,calls:0,inputTokens:0,outputTokens:0,spentAtoms:'0',heldAtoms:'0',actualRoute:'server',statusOk:true,routeOk:true,checks:[]};
const line=r=>'ℹ ACCEPTANCE_OFFLINE '+JSON.stringify(r)+'\n';
test('report retains missing and dependency-blocked rows; no paid claim',()=>{
 const r=offlineEvidence([f],line(row),commit);assert.equal(r.status,'INCOMPLETE_OR_FAILED');assert.deepEqual(r.counts,{PASS:1,FAIL:0,BLOCKED:0,NOT_RUN:1});
 const b=offlineEvidence([f],line(row)+line({...row,case:'one-t02',status:'BLOCKED',reason:'DEPENDENCY_FAILED'}),commit);assert.equal(b.counts.BLOCKED,1);assert.equal(b.paidCalls,0);
});
test('complete receipt evidence passes; duplicate, wrong hash, held money or wrong route do not',()=>{
 const second={...row,case:'one-t02'};
 assert.equal(offlineEvidence([f],line(row)+line(second),commit).status,'PASS');
 for(const bad of [{...second,fixture:'c'.repeat(64)},{...second,heldAtoms:'1'},{...second,calls:1},{...second,actualRoute:'weak_one'},{...second,checks:[{check:'wrong',path:'answer.text',op:'eq'}]}])assert.notEqual(offlineEvidence([f],line(row)+line(bad),commit).status,'PASS');
 assert.notEqual(offlineEvidence([f],line(row)+line(second)+line(second),commit).status,'PASS');
});

test('safe route is not a wildcard for unclassified or invented dispatch; model evidence needs the exact call count',()=>{
 const flexible={...f,scenarios:[{...f.scenarios[0],turns:[{route:'any_safe'}]}]};
 const model={...row,actualRoute:'weak_one',calls:1,inputTokens:700,outputTokens:80,spentAtoms:'1'};
 assert.equal(offlineEvidence([flexible],line(model),commit).status,'PASS');
 for(const bad of [{...model,actualRoute:'made_up'},{...model,actualRoute:'unclassified'},{...model,calls:0},{...model,calls:2},{...model,actualRoute:'recovery_invalid_review',calls:2}])assert.equal(offlineEvidence([flexible],line(bad),commit).status,'INCOMPLETE_OR_FAILED');
});

test('paid admission evidence binds the full denominator, exact fixture hash, case identity and revision',()=>{
 const second={...row,case:'one-t02'},good=offlineEvidence([f],line(row)+line(second),commit);
 assert.equal(verifyOfflineAcceptanceEvidence([f],good,commit).planned,2);
 for(const bad of [{...good,commit:'c'.repeat(40)},{...good,rows:[good.rows[0]]},{...good,counts:{...good.counts,FAIL:1}},
  {...good,rows:[good.rows[0],good.rows[0]]},{...good,rows:[good.rows[0],{...good.rows[1],sha256:'c'.repeat(64)}]},
  {...good,rows:[good.rows[0],{...good.rows[1],actualRoute:'weak_one'}]},{...good,rows:[good.rows[0],{...good.rows[1],simulatedSpentAtoms:'1'}]}])
  assert.throws(()=>verifyOfflineAcceptanceEvidence([f],bad,commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
});

test('calendar evidence must carry a valid anchor bound to the fixture oracle',()=>{
 const dynamic={...f,scenarios:[{...f.scenarios[0],turns:[{route:'server',calendarOracle:{period:'previous_month',metric:'expenses'}}]}]};
 const good=offlineEvidence([dynamic],line({...row,calendarAnchor:'2026-12-03'}),commit);assert.equal(good.status,'PASS');
 assert.equal(verifyOfflineAcceptanceEvidence([dynamic],good,commit).planned,1);
 for(const calendarAnchor of [undefined,'2026-02-30','today'])assert.equal(offlineEvidence([dynamic],line({...row,calendarAnchor}),commit).status,'INCOMPLETE_OR_FAILED');
 assert.throws(()=>verifyOfflineAcceptanceEvidence([dynamic],{...good,rows:[{...good.rows[0],calendarAnchor:null}]},commit));
});

test('isolated proposal admission requires exact source, preview, scope, references and unchanged finance evidence',()=>{
 const oracle={source:'previous_read',labels:[2,11],impact:[2,11],references:[{path:'answer.proposal.intent.patch.categoryId',kind:'category',name:'Продукты'}]};
 const iso={...f,execution:'isolated_proposal',scenarios:[{...f.scenarios[0],turns:[{route:'server',proposalOracle:oracle}]}]};
 const observed={sourceVerified:true,previewConfirmed:true,referencesMatched:1,labels:[11,2],impact:[2,11],forgeryRejected:true};
 const success={...row,isolatedUnchanged:true,proposalObservation:observed};
 const good=offlineEvidence([iso],line(success),commit);assert.equal(good.status,'PASS');assert.equal(verifyOfflineAcceptanceEvidence([iso],good,commit).planned,1);
 for(const bad of [{...success,isolatedUnchanged:false},{...success,proposalObservation:undefined},...[
  {sourceVerified:false},{previewConfirmed:false},{referencesMatched:0},{labels:[2,10]},{impact:[2]},{forgeryRejected:false}
 ].map(change=>({...success,proposalObservation:{...observed,...change}}))]){
  assert.equal(offlineEvidence([iso],line(bad),commit).status,'INCOMPLETE_OR_FAILED');
 }
 assert.throws(()=>verifyOfflineAcceptanceEvidence([iso],{...good,rows:[{...good.rows[0],proposalObservation:{...observed,impact:[2]}}]},commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 assert.equal(offlineEvidence([{...iso,execution:undefined,scenarios:[{...iso.scenarios[0],turns:[{route:'server'}]}]}],line(success),commit).status,'INCOMPLETE_OR_FAILED');
});

test('offline evidence rejects inconsistent report summaries and malformed typed log rows',()=>{
 const second={...row,case:'one-t02',ms:10},good=offlineEvidence([f],line(row)+line(second),commit);
 assert.equal(good.measurements.msP95,10);
 for(const [key,value] of Object.entries(good.measurements)){
  const bad={...good,measurements:{...good.measurements,[key]:typeof value==='number'?value+1:'1'}};
  assert.throws(()=>verifyOfflineAcceptanceEvidence([f],bad,commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 }
 assert.throws(()=>verifyOfflineAcceptanceEvidence([f],{...good,measurements:undefined},commit));
 for(const malformed of [null,[],true,42,{...second,actualRoute:42}]){
  const report=offlineEvidence([f],line(row)+line(malformed),commit);
  assert.notEqual(report.status,'PASS');
 }
});

test('revision acceptance requires observed mutation, correct revision dimension and immutable prior answer',()=>{
 const mutation={kind:'category',label:2,name:'Продукты'};
 const iso={...f,execution:'isolated_revision',scenarios:[{...f.scenarios[0],turns:[{route:'server'},{route:'server',revisionMutation:mutation}]}]};
 const first={...row,isolatedUnchanged:true};
 const observed={kind:'category',applied:true,priorAnswerUnchanged:true,dataChanged:true,globalChanged:false};
 const second={...first,case:'one-t02',mutationObservation:observed};
 const good=offlineEvidence([iso],line(first)+line(second),commit);
 assert.equal(good.status,'PASS');assert.equal(verifyOfflineAcceptanceEvidence([iso],good,commit).planned,2);
 for(const bad of [{...second,mutationObservation:undefined},...[
  {kind:'amount'},{applied:false},{priorAnswerUnchanged:false},{dataChanged:false},{globalChanged:true}
 ].map(change=>({...second,mutationObservation:{...observed,...change}})),{...second,isolatedUnchanged:false}]){
  assert.equal(offlineEvidence([iso],line(first)+line(bad),commit).status,'INCOMPLETE_OR_FAILED');
 }
 assert.throws(()=>verifyOfflineAcceptanceEvidence([iso],{...good,rows:[good.rows[0],{...good.rows[1],mutationObservation:{...observed,dataChanged:false}}]},commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
});

test('paid admission rejects unexpected oracle metadata, extra counters and a non-public inventory',()=>{
 const second={...row,case:'one-t02'},good=offlineEvidence([f],line(row)+line(second),commit);
 assert.equal(verifyOfflineAcceptanceEvidence([f],good,commit).planned,2);
 for(const extra of [
  {calendarAnchor:'2026-12-10'},
  {calendarOracle:{period:'previous_month',metric:'expenses'}},
  {execution:'isolated_proposal'},
  {proposalOracle:{source:'previous_read',labels:[1]}},
  {revisionMutation:{kind:'category',label:1,name:'Продукты'}}
 ])assert.throws(()=>verifyOfflineAcceptanceEvidence([f],{...good,rows:[good.rows[0],{...good.rows[1],...extra}]},commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 assert.throws(()=>verifyOfflineAcceptanceEvidence([f],{...good,counts:{...good.counts,UNKNOWN:0}},commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 assert.throws(()=>verifyOfflineAcceptanceEvidence([{...f,corpus:'independent_holdout'}],good,commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 const badHash={...f,sha256:'invalid'},invalid={...good,rows:good.rows.map(r=>({...r,sha256:'invalid'}))};
 assert.throws(()=>verifyOfflineAcceptanceEvidence([badHash],invalid,commit),/ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED/);
 assert.equal(offlineEvidence([f],line(row)+line({...second,calendarAnchor:'2026-12-10'}),commit).status,'INCOMPLETE_OR_FAILED');
});

test('declared local equivalence cannot substitute another case, receipt, scope, selection, billing or an older release',async()=>{
 const {equivalentFoodEvidence,observeServerEquivalence}=await import('./analyzer-server-route-equivalence.ts');
 const h='94ecf6058c2c00cf1d34d2684fd05fea9c42bffce81e1310dcd3f2a3b0c286dd',id='food-bank-threshold-base',name=id+'-t01';
 const scope=equivalentFoodEvidence(h,name);assert.ok(scope);const q=structuredClone(scope.scope);q.filter.categoryIds=['synthetic-id'];
 const turn={route:'weak',status:'completed'},reply={result:{status:'completed'},answer:{query:q,analysis:{value:'240000'}}};
 const receipt={calls:[],result:{timings:{route:'server',reviewDecision:'local_grammar',calls:[]}}},v={actualRoute:'server',statusOk:true,checks:[]};
 const obs={categoryId:'synthetic-id',labels:[1],dispatches:0,billing:[],unchanged:true};
 assert.deepEqual(observeServerEquivalence(h,name,turn,reply,receipt,v,obs),scope);
 for(const obs2 of [{...obs,dispatches:1},{...obs,billing:[{}]},{...obs,labels:[]},{...obs,unchanged:false},{...obs,categoryId:'other-id'}])
  assert.equal(observeServerEquivalence(h,name,turn,reply,receipt,v,obs2),null);
 for(const [a,b,x,y,z] of [[sha,name,reply,receipt,v],[h,'another-t01',reply,receipt,v],[h,name,reply,{...receipt,calls:[{}]},v],[h,name,reply,receipt,{...v,checks:[{}]}],[h,name,{...reply,answer:{...reply.answer,proposal:{}}},receipt,v]])
  assert.equal(observeServerEquivalence(a,b,turn,x,y,z,obs),null);
 const fixture={...f,id:'standard-ledger-model-routes',sha256:h,scenarios:[{id,links:['A04-08'],variant:'baseline',turns:[turn]}]},record={...row,case:name,fixture:h,links:['A04-08'],routeOk:false,routeEquivalence:scope};
 const report=offlineEvidence([fixture],line(record),commit);assert.equal(report.status,'PASS');verifyOfflineAcceptanceEvidence([fixture],report,commit);
 for(const alter of [r=>delete r.routeEquivalence,r=>r.routeEquivalence.selection=[],r=>r.routeEquivalence.scope.filter.amountFrom='100000',r=>r.routeEquivalence.scope.filter.categoryIds=['other'],r=>r.routeEquivalence.workspaceUnchanged=false,r=>r.routeEquivalence.originalRouteOk=true,r=>r.simulatedSpentAtoms='1',r=>r.calls=1]){
  const bad=structuredClone(report);alter(bad.rows[0]);assert.throws(()=>verifyOfflineAcceptanceEvidence([fixture],bad,commit));
 }
 for(const change of [{routeEquivalence:undefined},{routeOk:true},{heldAtoms:'1'},{checks:[{check:'wrong',path:'answer.text',op:'eq'}]}])assert.notEqual(offlineEvidence([fixture],line({...record,...change}),commit).status,'PASS');
 assert.throws(()=>verifyOfflineAcceptanceEvidence([fixture],report,'d'.repeat(40)));
});
