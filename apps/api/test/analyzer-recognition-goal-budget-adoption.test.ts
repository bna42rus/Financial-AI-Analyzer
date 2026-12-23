import test from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionGoalBudgetExplicitConfirmation,recognitionGoalBudgetApprovalScope} from '../src/analyzer-recognition-goal-budget-adoption.ts';
import {recognitionWire,recognitionDigest,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionApplicationGoalBudgetAdoptionView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {proveRecognitionGoalAdviceDraft,recognitionGoalAdviceScenarioSource,recognitionGoalAdviceLivingAssumption} from '../src/analyzer-recognition-goal-multi-draft.ts';
const work=()=>recognitionWorkBudget(1000,()=>0,65536),digest='a'.repeat(64);
const origin:JsonObject={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:'b'.repeat(64),
 ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',
 dataRevision:'7',accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,
 certificate:recognitionDigest(null),timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',checkpointHead:null,checkpointMac:null,asOf:'2026-12-18T19:00:00.000Z'};
const current:JsonObject={...origin,asOf:'2026-12-18T19:14:59.999Z',protectedLedgerView:recognitionApplicationGoalBudgetAdoptionView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile,goalBudgetParentDigest:digest};
function source(text:string,basis=origin,entities:{name:string;id:string;role:string}[]=[]){
 const f={requestId:'a0072026-0020-4187-8138-000000000001',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const s=issueRecognitionExtractionSource(f,text,{complete:true,entities,basisDigest:f.basisDigest},work());assert.equal(s.status,'issued');return s.source;
}
test('only explicit complete consent to the historical monthly amount, not a bare yes, new amount, cancelled or mixed instruction',()=>{
 const s=source('Используй рассчитанный бюджет',current);assert.ok(recognitionGoalBudgetExplicitConfirmation(s));
 for(const q of ['Да','Не используй этот бюджет','Используй бюджет 34000 рублей','Используй этот бюджет и переведи деньги','«Используй рассчитанный бюджет»','Отмени моё решение'])assert.equal(recognitionGoalBudgetExplicitConfirmation(source(q,current)),false,q);
 assert.equal(recognitionGoalBudgetExplicitConfirmation(source('Используй этот бюджет',current,[{name:'бюджет',id:'a',role:'account'}])),false);
 retireRecognitionExtractionSource(s);assert.equal(recognitionGoalBudgetExplicitConfirmation(s),false);
});
test('confirmed goal assumes only missing monthly expenses, preserves the authored goal and net, never infers it from a salary or mutates previous evidence',()=>{
 const s=source('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей'),draft=proveRecognitionGoalAdviceDraft(s,origin,work());assert.ok(draft);
 const old=recognitionDigest(draft);assert.equal(recognitionGoalAdviceScenarioSource(draft,work()),null);
 const scenario=recognitionGoalAdviceLivingAssumption(draft,'3400000',work());assert.ok(scenario?.status==='conditional_goal_source');
 assert.equal(scenario.availableMonthlyMinor,'5600000');assert.equal(scenario.parameters['savings.target'],'30000000');assert.equal(scenario.parameters['savings.initialCapital'],'2000000');assert.equal(recognitionDigest(draft),old);
 for(const q of ['Хочу накопить 300000 рублей, зарплата 90000 рублей в месяц, накоплено 20000 рублей','Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, на жизнь 50000 рублей в месяц, накоплено 20000 рублей']){
  const d=proveRecognitionGoalAdviceDraft(source(q),origin,work());assert.ok(d);assert.equal(recognitionGoalAdviceLivingAssumption(d,'3400000',work()),null);
 }
 retireRecognitionExtractionSource(s);assert.equal(recognitionGoalAdviceLivingAssumption(draft,'3400000',work()),null);
});
test('approval is pinned to one scope and exclusive fifteen minutes after the authenticated diagnostic',()=>{
 assert.ok(recognitionGoalBudgetApprovalScope(current,origin,digest));
 const changes:JsonObject[]=[{asOf:'2026-12-18T19:15:00.000Z'},{asOf:'2026-12-18T18:59:59.999Z'},{ownerId:'another'},{dataRevision:'8'},{accessRevision:'4'},{erasureRevision:'1'},
  {chatId:'another'},{goalBudgetParentDigest:'0'.repeat(64)},{clarificationProtocol:'another'},{goalAdviceVersion:'old'},{protectedLedgerView:'not_approval'}];
 for(const delta of changes)assert.equal(recognitionGoalBudgetApprovalScope({...current,...delta},origin,digest),false);
});
