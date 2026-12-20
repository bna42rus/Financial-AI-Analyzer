import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {contract,classifyReply,matchesDraft,sampleDigest,simulate,parity} from './proposal.mjs';
const examples=JSON.parse(readFileSync(new URL('./examples.json',import.meta.url)));
const registry=JSON.parse(readFileSync(new URL('../../../../../packages/analyzer/contracts/recognition/registry-v11.json',import.meta.url)));
const native=registry.owners.deposit;
const slot=native.variants.find(x=>x.variant==='registered').input.fields.capitalization.schema;
const descriptor=sampleDigest(slot);
const h=x=>x.repeat(64);
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const opening='Вклад 7000 рублей под 12% годовых на 2 месяца с капитализацией.';
const at=text=>{const start=opening.indexOf(text);assert.ok(start>=0,text);return {start,end:start+text.length};};
const terms=(role,normalized,sourceUnit,value,unit,heading,normalization=null)=>({
 role,normalized,sourceUnit,normalization,source:{role:at(heading),value:at(value),unit:at(unit)},
});
function setup(text='Ежемесячно.'){
 const frame={requestId:id(1),sourceDigest:sampleDigest(opening),basisDigest:h('b')};
 const scope={ownerId:'example-owner',chatId:id(11),chatEpoch:id(12),generation:id(13),dataRevision:'42',accessRevision:'7',
  erasureRevision:'0',globalRevision:'0',globalSnapshotDigest:h('a'),globalScope:'unfiltered',timezone:'Europe/Moscow',
  registryVersion:registry.version,registryHash:sampleDigest(registry),semanticHash:h('c'),planHash:h('d'),promptHash:h('e'),
  policyVersion:'example-byte-policy',certificateDigest:sampleDigest(null),cycleAnchorUs:'1797700000000000',cycleStartUs:'1797701000000000'};
 const gap={version:contract.version,target:structuredClone(contract.target),descriptorDigest:descriptor,c04ClaimsDigest:h('7'),frame,scope,
  affirmedAt:at('с капитализацией'),issuedAtUs:'1797702000000000',expiresAtUs:'1797702900000000',
  terms:{
   'deposit.principal':terms('deposit.principal','700000','RUB','7000','рублей','7000 рублей'),
   'deposit.annualRate':terms('deposit.annualRate','12','percent_per_year','12','% годовых','под 12% годовых'),
   'deposit.months':terms('deposit.months','2','month','2 месяца','месяца','на 2 месяца'),
  }};
 // Make the term's value span just its own explicit number, not the unit or prior 12.
 const monthsStart=opening.indexOf('на 2 месяца')+3;
 gap.terms['deposit.months'].source.value={start:monthsStart,end:monthsStart+1};
 const attempt={text,frame:{requestId:id(2),sourceDigest:sampleDigest(text),basisDigest:h('f')}};
 const questionPin={head:frame.requestId,mac:h('1')};
 const state={phase:'pending',questionPin,targetDigest:sampleDigest(gap)};
 const obs={originalLength:opening.length,descriptorDigest:descriptor,scope:structuredClone(scope),active:questionPin,
  nowUs:'1797702010000000',sessionCurrent:true,questionAuthenticated:true,reissuedClaimsDigest:gap.c04ClaimsDigest,
  reissuedOriginalFrame:structuredClone(gap.frame),issuedReplyFrame:structuredClone(attempt.frame)};
 return {gap,attempt,state,obs};
}
const assess=(s,x)=>simulate(s,x.gap,x.attempt,x.state,x.obs);
const patch=(x,changes)=>Object.assign(x,changes);
const makeClaim=x=>{x.state.phase='claimed';x.state.claim={frame:structuredClone(x.attempt.frame),leaseId:id(10),leaseUntilUs:'1797702050000000'};x.obs.leaseId=id(10);return x;};
const makeCommitted=x=>{const child={head:x.attempt.frame.requestId,mac:h('2')};
 x.state.phase='committed';x.obs.active=child;x.obs.resultAuthenticated=true;
 x.state.result={version:contract.resolutionVersion,targetDigest:x.state.targetDigest,pending:x.state.questionPin,
  reply:structuredClone(x.attempt.frame),child,resolvedAtUs:'1797702010000000',cadence:'monthly'};
 return x;};

test('manifest is nonactive and matches its existing destination without modifying it',()=>{
 assert.equal(contract.status,'PROPOSAL_ONLY');assert.equal(contract.activation,'none');
 assert.equal(contract.target.executionKey,['exec',native.semanticDispatch.action,native.semanticDispatch.subject,native.semanticDispatch.operation].join(':'));
 assert.equal(slot.type,'boolean');assert.equal(slot.role,'deposit.capitalization');assert.deepEqual(contract.target.nativeBoolean,{monthly:true});
 assert.deepEqual(contract.target.allowed,['monthly']);assert.notEqual(contract.version,'cashneuro-recognition-scalar-gap/1');
 assert.equal(contract.effects.question.plans,0);assert.equal(contract.effects.completed.nativeInvocations,1);
 for(const effect of Object.values(contract.effects)){
  assert.equal(effect.providerCalls,0);assert.equal(effect.financialWrites,0);
 }
});

test('twenty-two explicit reply examples and original explanation wording do not acquire broader authority',()=>{
 assert.equal(examples.replyMatrix.length,22);
 for(const {text,verdict} of examples.replyMatrix)assert.equal(classifyReply(text),verdict,text);
 for(const text of ['Ежемесячно\n','Ежемесячно\u200b','Ежемесячно.\n','Ежемесячно.'.repeat(12),null,{}])
  assert.equal(classifyReply(text),'not_a_slot_answer');
});

test('draft seals typed units, normalization provenance, ownership, positive premise, and non-interchangeable roles',()=>{
 const {gap}=setup();assert.equal(matchesDraft(gap,opening.length,descriptor),true);
 assert.equal(matchesDraft(gap,opening.length,h('a')),false);
 for(const mutate of [
  g=>patch(g,{version:'cashneuro-recognition-scalar-gap/1'}),
  g=>patch(g,{c04ClaimsDigest:'unsealed'}),
  g=>delete g.terms['deposit.months'],
  g=>patch(g.target,{premise:'omitted'}),
  g=>patch(g.target,{premise:'already_explicit'}),
  g=>patch(g.target,{allowed:['monthly','none']}),
  g=>patch(g.target,{nativeBoolean:{monthly:'true'}}),
  g=>patch(g.scope,{globalScope:'restricted'}),
  g=>patch(g.scope,{certificateDigest:h('a')}),
  g=>patch(g.terms,{'deposit.capitalization':true}),
  g=>patch(g.terms,{'loan.principal':g.terms['deposit.principal']}),
  g=>patch(g.terms['deposit.principal'],{role:'deposit.monthlyAddition'}),
  g=>patch(g.terms['deposit.principal'],{normalized:'0'}),
  g=>patch(g.terms['deposit.principal'],{sourceUnit:'USD'}),
  g=>patch(g.terms['deposit.annualRate'],{sourceUnit:'percent'}),
  g=>patch(g.terms['deposit.annualRate'],{sourceUnit:'percent_per_month'}),
  g=>patch(g.terms['deposit.annualRate'],{normalized:'1000.01'}),
  g=>patch(g.terms['deposit.months'],{normalized:'601'}),
  g=>patch(g.terms['deposit.months'],{sourceUnit:'year'}),
  g=>patch(g.terms['deposit.months'].source,{value:at('7000')}),
  g=>patch(g,{affirmedAt:at('7000')}),
  g=>patch(g,{expiresAtUs:g.issuedAtUs}),
 ]){
  const copy=structuredClone(gap);mutate(copy);assert.equal(matchesDraft(copy,opening.length,descriptor),false);
 }
});

test('question cannot be claimed from a missing/future source, wrong head, foreign scope or altered sealed fields',()=>{
 assert.equal(assess('claim',setup()),'candidate_for_atomic_claim');
 for(const k of ['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision',
   'globalRevision','globalSnapshotDigest','timezone','cycleAnchorUs','cycleStartUs','registryHash','semanticHash','promptHash','planHash','policyVersion']){
  const x=setup();x.obs.scope[k]='invalidated';assert.equal(assess('claim',x),'not_current_authenticated_source',k);
 }
 for(const k of ['sessionCurrent','questionAuthenticated','reissuedOriginalFrame','issuedReplyFrame','reissuedClaimsDigest']){
  const x=setup();x.obs[k]=false;assert.equal(assess('claim',x),'not_current_authenticated_source',k);
 }
 const future=setup();future.obs.nowUs='1797701999999999';assert.equal(assess('claim',future),'clock_before_question');
 const newer=setup();newer.obs.active={head:id(3),mac:h('3')};assert.equal(assess('claim',newer),'question_not_active');
 const edit=setup();edit.gap.terms['deposit.principal'].normalized='9000';assert.equal(assess('claim',edit),'target_changed');
 const content=setup();content.attempt.text='Раз в месяц';assert.equal(assess('claim',content),'not_current_authenticated_source');
 const own=setup();own.attempt.frame.requestId=id(1);assert.equal(assess('claim',own),'not_current_authenticated_source');
 assert.equal(simulate('claim',null,null,null,null),'not_current_authenticated_source');
});

test('exclusive expiry, competing claims and exact current lease block execution of a substituted or repeated reply',()=>{
 const claimed=makeClaim(setup());
 assert.equal(assess('claim',claimed),'already_claimed');assert.equal(assess('commit',claimed),'candidate_for_atomic_commit');
 const before=setup();before.obs.nowUs='1797702899999999';assert.equal(assess('claim',before),'candidate_for_atomic_claim');
 before.obs.nowUs=before.gap.expiresAtUs;assert.equal(assess('claim',before),'question_expired');
 claimed.obs.nowUs=claimed.gap.expiresAtUs;assert.equal(assess('commit',claimed),'question_expired');
 const swap=makeClaim(setup());swap.attempt.frame.requestId=id(3);swap.obs.issuedReplyFrame=structuredClone(swap.attempt.frame);assert.equal(assess('commit',swap),'no_current_exact_claim');
 const wrongLease=makeClaim(setup());wrongLease.obs.leaseId=id(9);assert.equal(assess('commit',wrongLease),'no_current_exact_claim');
 const expiredLease=makeClaim(setup());expiredLease.obs.nowUs=expiredLease.state.claim.leaseUntilUs;
 assert.equal(assess('commit',expiredLease),'no_current_exact_claim');
 for(const answer of ['Без капитализации','Капитализация: раз в квартал','Капитализация: да','Ставка: 12% годовых'])
  assert.notEqual(assess('claim',setup(answer)),'candidate_for_atomic_claim');
});

test('post-commit replay never reexecutes, never revives a stale result, and is distinct from pending TTL',()=>{
 const done=makeCommitted(setup());
 done.obs.nowUs='1797702900000001';
 assert.equal(assess('replay',done),'replay_without_execution');
 assert.equal(assess('claim',done),'question_not_active');
 assert.equal(assess('commit',done),'question_not_active');
 for(const change of [
  x=>patch(x.obs,{resultAuthenticated:false}),
  x=>patch(x.obs,{questionAuthenticated:false}),
  x=>patch(x.obs,{active:x.state.questionPin}),
  x=>{patch(x.attempt.frame,{basisDigest:h('4')});x.obs.issuedReplyFrame=structuredClone(x.attempt.frame);},
  x=>patch(x.state.result,{pending:{head:id(11),mac:h('4')}}),
  x=>patch(x.state.result,{cadence:'daily'}),
  x=>patch(x.state.result,{resolvedAtUs:x.gap.expiresAtUs}),
 ]){const x=makeCommitted(setup());change(x);assert.notEqual(assess('replay',x),'replay_without_execution');}
});

test('four frozen dialogues remain unchanged; a separate supplied monthly turn has exact arithmetic parity only',()=>{
 const raw=readFileSync(new URL('../../'+examples.archive.fixture,import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),examples.archive.sha256);
 assert.equal(examples.archive.acceptedFrozenCases,0);
 assert.equal(classifyReply(examples.archive.syntheticInsertedTurn),'monthly_literal_only');
 const {scenarios}=JSON.parse(raw);
 assert.equal(examples.archive.cases.length,4);
 for(const expected of examples.archive.cases){
  const original=scenarios.find(x=>x.id===expected.id);assert.ok(original);assert.equal(original.turns.length,3);
  const opened=/^Вклад ([0-9]+) рублей под ([0-9]+)% годовых на ([0-9]+) месяцев с капитализацией\.$/u.exec(original.turns[0].text);
  assert.ok(opened);assert.equal(String(BigInt(opened[1])*100n),expected.principal);
  assert.equal(opened[2],expected.annualRate);assert.equal(opened[3],expected.months);
  const modeled=parity(expected);
  assert.deepEqual(modeled,{interest:expected.interest,ending:expected.ending});
  for(const turn of original.turns){
   const value=path=>turn.checks.find(c=>c.path===path)?.value;
   assert.equal(value('answer.calculation.interestMinor'),modeled.interest);
   assert.equal(value('answer.calculation.endingMinor'),modeled.ending);
   assert.equal(value('answer.calculation.input.months'),Number(expected.months));
  }
 }
 assert.deepEqual(parity({principal:'100000',annualRate:'12.00',months:'2',monthlyAddition:'2500'}),
  {interest:'2035',ending:'107035'});
});
