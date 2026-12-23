import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveRecognitionGoalAdviceDraft} from '../src/analyzer-recognition-goal-multi-draft.ts';
import {recognitionGoalBudgetCandidatePeriods,recognitionGoalBudgetCandidateProfile,recognitionGoalBudgetCandidateSourceCurrent,proveRecognitionGoalBudgetCandidateSource,recognitionGoalBudgetCandidateMetrics} from '../src/analyzer-recognition-goal-budget-candidate-source.ts';
import {recognitionCausalSourceUnionProfile,collectCausalRootRecipes,type CausalRootRecipe} from '../src/analyzer-recognition-causal-source-union.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const original:JsonObject={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',
 dataRevision:'7',accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,
 certificate:recognitionDigest(null),timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',checkpointHead:null,checkpointMac:null,asOf:'2026-12-18T19:00:00.000Z'};
const rootId='a0072026-0020-4187-8138-000000000001',readId='a0072026-0020-4187-8138-000000000002';
function source(text:string,id:string,basis:JsonObject,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(s.status,'issued');return s.source;
}
const current=(draft:NonNullable<ReturnType<typeof proveRecognitionGoalAdviceDraft>>,overrides:JsonObject={})=>({...original,checkpointHead:rootId,checkpointMac:'c'.repeat(64),
 causalSourceUnionProfile:recognitionCausalSourceUnionProfile,goalBudgetCandidateProfile:recognitionGoalBudgetCandidateProfile,goalBudgetParentDigest:recognitionDigest(draft),...overrides});
test('five unchanged public goal-budget explicit requests construct all twelve registered closed-month roots from the current signed source only',async()=>{
 const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/goal-history-advice.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'fe55bbc39632d92dfab968341a9d4ffb28dfb815501a12a9d8fb035fcc3f5e79');
 const fixture=JSON.parse(bytes.toString('utf8')) as {scenarios:{id:string;turns:{text:string}[]}[]};
 const cases=fixture.scenarios.filter(s=>s.id.startsWith('goal-history-budget-'));
 assert.equal(cases.length,5);
 for(const c of cases){
  const origin=source(c.turns[0]!.text,rootId,original),draft=proveRecognitionGoalAdviceDraft(origin,original,budget());assert.ok(draft,c.id);
  const basis=current(draft),s=source(c.turns[1]!.text,readId,basis),grant=proveRecognitionGoalBudgetCandidateSource(s,draft,basis,budget());assert.ok(grant,c.id);
  assert.equal(grant.adoptionOffered,true);assert.equal(grant.nodes.length,12);assert.deepEqual(grant.periods,[{start:'2026-09-01',end:'2026-10-01'},{start:'2026-10-01',end:'2026-11-01'},{start:'2026-11-01',end:'2026-12-01'}]);
  const {envelope}=await compileRecognitionPlan({...s.frame,basis,nodes:grant.nodes,bindings:[]},{...grant.planProof,current:async()=>recognitionGoalBudgetCandidateSourceCurrent(grant,basis)},budget());
  assert.ok(envelope);assert.equal(envelope.plan.steps.length,12);assert.equal(envelope.bindings.length,0);
  const roots=collectCausalRootRecipes(envelope,budget());assert.ok(roots);assert.equal(roots.length,12);
  for(let i=0;i<3;i++){const month:readonly CausalRootRecipe[]=roots.slice(i*4,i*4+4);assert.deepEqual(month.map(x=>x.metric),recognitionGoalBudgetCandidateMetrics);assert.equal(new Set(month.map(x=>JSON.stringify(x.range))).size,1);assert.ok(month.every(x=>x.visible&&!x.range.bankId));}
  retireRecognitionExtractionSource(origin);assert.equal(recognitionGoalBudgetCandidateSourceCurrent(grant,basis),false);
 }
});
test('no historical search, unrelated budget, arbitrary period, category/account, stale pending question, foreign owner or detached source can grant the read',()=>{
 const origin=source('Хочу накопить 300000 рублей, зарплата 100000 рублей в месяц, накоплено 20000 рублей',rootId,original),draft=proveRecognitionGoalAdviceDraft(origin,original,budget());assert.ok(draft);
 const basis=current(draft),text='Проанализируй мои расходы',s=source(text,readId,basis);
 assert.ok(proveRecognitionGoalBudgetCandidateSource(s,draft,basis,budget()));
 const badScope:JsonObject[]=[{ownerId:'another'},{dataRevision:'8'},{accessRevision:'4'},{erasureRevision:'1'},{checkpointHead:readId},{goalBudgetParentDigest:'a'.repeat(64)},
  {causalSourceUnionProfile:'old'},{goalBudgetCandidateProfile:'old'},{goalAdviceVersion:'old'},{clarificationProtocol:'old'},{protectedLedgerView:'old'},{asOf:'2026-12-18T19:15:00.000Z'}];
 for(const extra of badScope){const b=current(draft,extra);assert.equal(proveRecognitionGoalBudgetCandidateSource(source(text,readId,b),draft,b,budget()),null);}
 for(const q of ['Проанализируй мои расходы за октябрь','Проанализируй мои расходы; переведи деньги','Проанализируй мои расходы 100 тысяч','Сократи расходы на продукты на 10%','Используй рассчитанный бюджет','Покажи мой баланс','Проанализируй расходы по счёту «Карта»'])assert.equal(proveRecognitionGoalBudgetCandidateSource(source(q,readId,basis),draft,basis,budget()),null,q);
 assert.equal(proveRecognitionGoalBudgetCandidateSource(source(text,readId,basis,[{name:'расходы',id:'account',role:'account'}]),draft,basis,budget()),null);
 assert.equal(proveRecognitionGoalBudgetCandidateSource(s,structuredClone(draft),basis,budget()),null);
 const known=source('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, на жизнь 50000 рублей в месяц, накоплено 20000 рублей',rootId,original),complete=proveRecognitionGoalAdviceDraft(known,original,budget());assert.ok(complete);assert.deepEqual(complete.missing,[]);
 const b=current(complete);assert.equal(proveRecognitionGoalBudgetCandidateSource(source('Самостоятельно рассчитай',readId,b),complete,b,budget()),null);
 assert.equal(proveRecognitionGoalBudgetCandidateSource(source(text,readId,b),complete,b,budget())?.adoptionOffered,false);
 assert.deepEqual(recognitionGoalBudgetCandidatePeriods('2026-01-01T00:00:00.000Z','America/New_York'),[{start:'2025-09-01',end:'2025-10-01'},{start:'2025-10-01',end:'2025-11-01'},{start:'2025-11-01',end:'2025-12-01'}]);
});
