import test from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionGoalBudgetExplicitConfirmation,recognitionGoalBudgetApprovalScope} from '../src/analyzer-recognition-goal-budget-adoption.ts';
import {recognitionWire,recognitionDigest,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionCheckpointVersion,recognitionApplicationGoalBudgetAdoptionView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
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
test('shared editor replaces a confirmed monthly expense with authored values and a separate cadence witness, preserving immutable historical input',async()=>{
 const api=await import('../src/analyzer-recognition-goal-multi-draft.ts');
 const root=source('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей'),draft=proveRecognitionGoalAdviceDraft(root,origin,work());assert.ok(draft);
 const oldDigest=recognitionDigest(draft),b={...origin,checkpointHead:'a0072026-0020-4187-8138-000000000003',checkpointMac:'c'.repeat(64)};
 const from=(text:string)=>{const f={requestId:'a0072026-0020-4187-8138-000000000004',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
  const s=issueRecognitionExtractionSource(f,text,{complete:true,entities:[],basisDigest:f.basisDigest},work());assert.equal(s.status,'issued');return s.source;};
 const changed=from('Теперь на жизнь 50000 рублей'),p=api.inspectConfirmedGoalEditLiterals(draft,changed,digest,'3400000',work());assert.ok(p);
 const living=p.fields['budget.monthlyExpenses'];assert.ok(living?.kind==='money');assert.equal(living.minor,'5000000');assert.equal(living.currency,'RUB');
 assert.equal(living.stamp.frame.requestId,changed.frame.requestId);assert.deepEqual(living.cadenceFromAcceptedBudget,{version:'cashneuro-confirmed-expense-cadence/1',receiptDigest:digest});
 assert.equal(p.replacesConfirmedExpense,true);assert.equal(p.scenario?.availableMonthlyMinor,'4000000');
 const twin=api.inspectConfirmedGoalEditLiterals(draft,from('Теперь цель 400000 рублей; на жизнь 45000 рублей в месяц'),digest,'3400000',work());assert.ok(twin);
 assert.equal(twin.scenario?.availableMonthlyMinor,'4500000');assert.ok(twin.scenario?.status==='conditional_goal_source');assert.equal(twin.scenario.parameters['savings.target'],'40000000');
 const keep=api.inspectConfirmedGoalEditLiterals(draft,from('Теперь цель 400000 рублей'),digest,'3400000',work());assert.ok(keep);assert.equal(keep.replacesConfirmedExpense,false);assert.equal(keep.fields['budget.monthlyExpenses'],undefined);assert.equal(keep.scenario?.availableMonthlyMinor,'5600000');assert.equal(keep.monthlyExpenseBasis,'unchanged_confirmed_assumption');
 const missing=api.inspectConfirmedGoalEditLiterals(draft,from('Теперь на жизнь 50000'),digest,'3400000',work());assert.ok(missing);assert.equal(missing.scenario,null);assert.ok(missing.remaining.includes('budget.monthlyExpenses:currency'));
 for(const q of ['Теперь на жизнь 50000 рублей?','Теперь на жизнь 50000 рублей; переведи 1000 рублей','Теперь зарплата 100000 рублей в месяц','На жизнь 50000 рублей','Теперь на жизнь 50000 рублей; на жизнь 60000 рублей'])assert.equal(api.inspectConfirmedGoalEditLiterals(draft,from(q),digest,'3400000',work()),null,q);
 assert.equal(recognitionDigest(draft),oldDigest);assert.equal(api.proposeRecognitionGoalAdviceEdit(draft,changed,b,work()),null,'old editor never accepts this new head');
 retireRecognitionExtractionSource(changed);assert.equal(api.inspectConfirmedGoalEditLiterals(draft,changed,digest,'3400000',work()),null);
});
test('source-only post-confirmation edit never grants a copied published result, old C06 stamp, stale owner/revision, or a previous transaction',async()=>{
 const editor=await import('../src/analyzer-recognition-goal-budget-editor.ts'),ledger=await import('../src/analyzer-recognition-protected-ledger-view.ts'),
  causal=await import('../src/analyzer-recognition-causal-source-union.ts');
 const db=new Proxy({}, {get(){throw new Error('inert copies must not contact SQL');}}) as Parameters<typeof editor.bindConfirmedGoalEditSource>[0],
   parent={} as Parameters<typeof editor.bindConfirmedGoalEditSource>[1],prepared={} as Parameters<typeof editor.bindConfirmedGoalEditSource>[2];
 const b={...origin,confirmedGoalEditProfile:editor.recognitionConfirmedGoalEditProfile,confirmedGoalReceiptDigest:digest};
 assert.ok(editor.confirmedGoalEditScopeMatches(b,origin,digest));
 const updates:JsonObject[]=[{ownerId:'another'},{chatEpoch:'unknown'},{accessRevision:'4'},{dataRevision:'9'},{erasureRevision:'2'},{globalRevision:3},{timezone:'UTC'},
  {clarificationProtocol:'old'},{protectedLedgerView:recognitionApplicationGoalBudgetAdoptionView},{goalBudgetParentDigest:digest},{confirmedGoalEditProfile:'legacy'},{confirmedGoalReceiptDigest:'0'.repeat(64)},{asOf:'2026-12-18T18:59:59.999Z'}];
 for(const d of updates)assert.equal(editor.confirmedGoalEditScopeMatches({...b,...d},origin,digest),false);
 const src=source('Теперь на жизнь 10000 рублей',b),draft=proveRecognitionGoalAdviceDraft(source('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей'),origin,work());assert.ok(draft);
 assert.equal(await editor.bindConfirmedGoalEditSource(db,parent,prepared,draft,src,b,work()),null);
 assert.equal(await ledger.currentVerifiedAcceptedGoalBudget(db,prepared,b,{version:recognitionCheckpointVersion,head:src.frame.requestId,mac:digest}),null);
 assert.equal(causal.goalBudgetUnionMatchesTransaction(db,'123',{} as Parameters<typeof causal.goalBudgetUnionMatchesTransaction>[2]),false);
});
test('five immutable original final turns project own new expenses; this is not credit for any preceding ambiguous salary or formal acceptance',async()=>{
 const fs=await import('node:fs/promises'),crypto=await import('node:crypto'),api=await import('../src/analyzer-recognition-goal-multi-draft.ts');
 const raw=await fs.readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/goal-history-advice.json',import.meta.url));
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),'fe55bbc39632d92dfab968341a9d4ffb28dfb815501a12a9d8fb035fcc3f5e79');
 const cases=(JSON.parse(raw.toString()) as {scenarios:{id:string;turns:{text:string}[]}[]}).scenarios.filter(x=>x.id.startsWith('goal-history-budget-'));
 assert.equal(cases.length,5);const expected=['10000000','5000000','4500000','7000000','3000000'];
 const root=source('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей'),draft=proveRecognitionGoalAdviceDraft(root,origin,work());assert.ok(draft);
 for(const [i,c] of cases.entries()){const text=c.turns.at(-1)!.text,b={...origin,checkpointHead:'a0072026-0020-4187-8138-000000000003',checkpointMac:'c'.repeat(64)};
  const f={requestId:'a0072026-0020-4187-8138-000000000004',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
  const got=issueRecognitionExtractionSource(f,text,{complete:true,entities:[],basisDigest:f.basisDigest},work());assert.equal(got.status,'issued');
  const edit=api.inspectConfirmedGoalEditLiterals(draft,got.source,digest,'3400000',work()),expense=edit?.fieldPatch['budget.monthlyExpenses'];
  assert.ok(edit&&expense?.kind==='money');assert.equal(expense.minor,expected[i]);assert.equal(edit.scenario?.availableMonthlyMinor,String(9000000n-BigInt(expected[i]!)));retireRecognitionExtractionSource(got.source);
 }
 retireRecognitionExtractionSource(root);
});
