import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {proveRecognitionGoalAdviceDraft,proposeRecognitionGoalAdviceReply,recognitionGoalAdviceScenarioSource,recognitionGoalMultiDraftVersion,recognitionGoalMultiEditVersion,proposeRecognitionGoalAdviceEdit} from '../src/analyzer-recognition-goal-multi-draft.ts';
import type {GoalAdviceDraft} from '../src/analyzer-recognition-goal-multi-draft.ts';
import { issueRecognitionExtractionSource,retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 checkpointHead:null,checkpointMac:null,asOf:'2026-12-18T19:00:00.000Z'};
function source(text:string,requestId='current-test',issuedBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(issuedBasis)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(result.status,'issued',text);return result.source;
}

const idFor=(id:string)=>'a0072026-0020-4187-8138-'+Array.from(id).map(c=>c.charCodeAt(0)).reduce((a,b)=>(a*31+b)%1_000_000_000_000,4).toString().padStart(12,'0');
const root=(text:string,id='root')=>proveRecognitionGoalAdviceDraft(source(text,idFor(id)),basis,b());
const replySource=(draft:GoalAdviceDraft,text:string,extra:JsonObject={},id='child')=>{
 const current={...basis,checkpointHead:draft.frame.requestId,checkpointMac:'c'.repeat(64),clarificationTargetDigest:recognitionDigest(draft),clarificationProtocol:recognitionGoalMultiDraftVersion,...extra};
 return proposeRecognitionGoalAdviceReply(draft,source(text,idFor(id),current),current,b());
};
test('draft keeps differently scaled, ambiguous currency, monthly cadence, and gross/net roles separate; atomic reply resolves multiple fields',()=>{
 const first=root('Хочу накопить на обучение, цель 300000 рублей, зарплата 100к, на жизнь 70000 рублей, уже накоплено 30000 рублей');
 assert.ok(first);assert.equal(first.purpose?.text,'обучение');
 const x=first.fields['budget.monthlyIncome'];assert.equal(x?.kind,'money');assert.equal(x.magnitude,'100000');assert.equal(x.currency,'unknown');assert.equal(x.incomeBasis,'unknown');assert.equal(x.cadence,'unknown');assert.equal(x.minor,undefined);
 assert.ok(first.missing.includes('budget.monthlyIncomeNet')&&first.missing.includes('budget.monthlyExpenses:cadence'));assert.equal(recognitionGoalAdviceScenarioSource(first,b()),null);
 const second=replySource(first,'Доход на руки: 90000 рублей в месяц; расходы на жизнь в месяц: 70000 рублей');
 assert.ok(second);assert.deepEqual(second.missing,[]);
 assert.equal(second.fields['budget.monthlyIncome'],x,'the unqualified original salary is not rewritten into the actual net amount');
 const plan=recognitionGoalAdviceScenarioSource(second,b());assert.deepEqual(plan,{status:'conditional_goal_source',availableMonthlyMinor:'2000000',rateBasis:'zero_return_baseline',
  parameters:{'savings.target':'30000000','savings.initialCapital':'3000000','savings.annualRate':'0','savings.monthlyAddition':'2000000'},policy:'declared_income_minus_declared_living_costs'});
 assert.equal(recognitionGoalAdviceScenarioSource(structuredClone(second),b()),null);assert.equal(replySource(first,'Доход на руки: 90000 рублей в месяц; расходы на жизнь в месяц: 80000 рублей'),null);
});
test('multi-turn gross clarification retains original authored magnitude, allows only equal literal refinement of existing roles, and uses no annual default if nonzero rate is stated',()=>{
 const first=root('Хочу накопить 3500000 рублей, зарплата 200к до налогов, сколько откладывать?');assert.ok(first);
 assert.equal(first.fields['budget.monthlyIncome']?.kind,'money');assert.equal(first.fields['budget.monthlyIncome']?.incomeBasis,'gross');
 assert.equal(recognitionGoalAdviceScenarioSource(first,b()),null);
 const net=replySource(first,'На руки 174000 рублей в месяц');assert.ok(net);assert.ok(net.missing.includes('savings.initialCapital'));
 const next=replySource(net,'Накоплено 50000 рублей, на жизнь 74000 рублей в месяц; ставка накоплений: 12%',{},'third');assert.ok(next);
 assert.deepEqual(next.missing,['savings.annualRate:period']);assert.equal(recognitionGoalAdviceScenarioSource(next,b()),null);
 const final=replySource(next,'Ставка накоплений: 12% годовых; срок накопления: 36 месяцев',{},'fourth');assert.ok(final);
 assert.deepEqual(recognitionGoalAdviceScenarioSource(final,b()),{status:'conditional_goal_source',availableMonthlyMinor:'10000000',rateBasis:'stated_annual',
  parameters:{'savings.target':'350000000','savings.initialCapital':'5000000','savings.annualRate':'12','savings.months':'36'},policy:'declared_income_minus_declared_living_costs'});
 for(const txt of ['Ставка накоплений: 13% годовых','Ставка вклада: 12% годовых','Ставка накоплений: 12% в месяц','Ставка накоплений: 12% годовых; перечисли деньги'])assert.equal(replySource(next,txt,{},'evil'),null,txt);
});
test('detached, stale, cross-owner, foreign-head, partial/unowned and potentially contradictory replies cannot gain a draft or execute',()=>{
 const first=root('Хочу накопить 500000 рублей, зарплата 100000 рублей, уже накоплено 10000 рублей');assert.ok(first);
 const good='Доход на руки 100000 рублей в месяц; на жизнь 50000 рублей в месяц';
 const badScopes:JsonObject[]=[{ownerId:'another'},{dataRevision:'8'},{checkpointHead:'another'},{checkpointMac:'wrong'},{asOf:'2026-12-18T19:15:00.000Z'},{asOf:'2026-12-18T18:59:59.999Z'},{clarificationProtocol:'cashneuro-recognition-scalar-gap/2'},{clarificationTargetDigest:'a'.repeat(64)}];
 for(const overrides of badScopes)assert.equal(replySource(first,good,overrides),null);
 assert.equal(replySource(structuredClone(first),good),null);
 const colliding=source('Хочу накопить 500000 рублей, зарплата 100000 рублей, уже накоплено 10000 рублей',idFor('collision'),basis,[{name:'зарплата',id:'other-account',role:'account'}]);
 assert.equal(proveRecognitionGoalAdviceDraft(colliding,basis,b()),null);
 for(const txt of [good+'; цель 600000 рублей','Доход на руки: 100000 рублей в год; на жизнь 50000 рублей в месяц','Доход на руки: 100000 рублей в месяц; на жизнь 50000 рублей или 20000 рублей','Доход на руки: 100000 рублей в месяц; на жизнь 50000 долларов','Перечисли 100000 рублей'])assert.equal(replySource(first,txt),null,txt);
 for(const txt of ['Хочу накопить на отпуск или ремонт, цель 100000 рублей, зарплата 60000 рублей','Не хочу накопить 100000 рублей, зарплата 60000 рублей','Хочу накопить на отпуск, цель 100000 рублей, зарплата 60000 рублей; переведи 1000 рублей','Хочу накопить 500000 рублей, зарплата 100000 рублей в год','Хочу накопить 500000 рублей, зарплата 100000 рублей, цель 600000 рублей'])assert.equal(root(txt),null,txt);
});
test('purchase purpose and price remain independent of savings target; no executable data from unknown currencies or gross income',()=>{
 const p=root('Хочу приобрести жильё, нужно накопить на взнос 3,5 млн, зарплата 200к до налогов, накоплено 50000 рублей, на жизнь 100000 рублей, цена покупки 10 млн');assert.ok(p);
 assert.equal(p.purchasePurpose?.text,'жильё');assert.equal(p.purpose?.text,'взнос');const original=p.fields['goal.purchasePrice'];assert.equal(original?.kind,'money');assert.equal(original.magnitude,'10000000');assert.equal(original.currency,'unknown');
 const ready=replySource(p,'Цель 3500000 рублей; доход на руки 180000 рублей в месяц; на жизнь 100000 рублей в месяц');assert.ok(ready);assert.equal(ready.fields['goal.purchasePrice'],original);
 assert.deepEqual(recognitionGoalAdviceScenarioSource(ready,b()),{status:'conditional_goal_source',availableMonthlyMinor:'8000000',rateBasis:'zero_return_baseline',parameters:{'savings.target':'350000000','savings.initialCapital':'5000000','savings.annualRate':'0','savings.monthlyAddition':'8000000'},policy:'declared_income_minus_declared_living_costs'});
 assert.equal(replySource(p,'Цель 10000000 рублей; доход на руки 180000 рублей в месяц'),null);
});
test('budget deficit does not manufacture a positive contribution, and revocation breaks all descendants',()=>{
 const s=source('Хочу накопить 1000 рублей, уже накоплено 0 рублей, месячный доход 10000 рублей',idFor('deficit'));
 const p=proveRecognitionGoalAdviceDraft(s,basis,b());assert.ok(p);
 const q=replySource(p,'Доход на руки 10000 рублей в месяц; ежемесячные расходы 12000 рублей');assert.ok(q);
 assert.deepEqual(recognitionGoalAdviceScenarioSource(q,b()),{status:'budget_deficit_source',availableMonthlyMinor:'-200000'});
 retireRecognitionExtractionSource(s);assert.equal(recognitionGoalAdviceScenarioSource(q,b()),null);
});
test('finalized goal edits use one current exact role patch: new horizon, changed budget, rate question, and retained source stamps',()=>{
 const first=root('Хочу накопить на обучение, цель 300000 рублей, зарплата 100к, на жизнь 70000 рублей, уже накоплено 30000 рублей');assert.ok(first);
 const settled=replySource(first,'Доход на руки: 90000 рублей в месяц; расходы на жизнь в месяц: 70000 рублей');assert.ok(settled);
 const edit=(draft:GoalAdviceDraft,text:string,id:string,overrides:JsonObject={})=>{
  const current={...basis,checkpointHead:draft.frame.requestId,checkpointMac:'c'.repeat(64),clarificationTargetDigest:recognitionDigest(draft),clarificationProtocol:recognitionGoalMultiEditVersion,...overrides};
  return proposeRecognitionGoalAdviceEdit(draft,source(text,idFor(id),current),current,b());
 };
 const spend=edit(settled,'Теперь на жизнь 80000 рублей','spend');assert.ok(spend);
 assert.equal(spend.fields['budget.monthlyExpenses']?.kind,'money');assert.deepEqual(spend.fields['budget.monthlyExpenses']?.cadenceInheritedFrom,settled.fields['budget.monthlyExpenses']?.stamp);
 assert.equal(spend.fields['budget.monthlyIncomeNet'],settled.fields['budget.monthlyIncomeNet']);
 const s=recognitionGoalAdviceScenarioSource(spend,b());assert.equal(s?.status,'conditional_goal_source');assert.ok('savings.monthlyAddition' in s.parameters);assert.equal(s.parameters['savings.monthlyAddition'],'1000000');
 const term=edit(spend,'Срок накопления 12 месяцев','duration');assert.ok(term);assert.equal(recognitionGoalAdviceScenarioSource(term,b())?.status,'conditional_goal_source');
 const batch=edit(term,'Исправь срок накопления на 36 месяцев; цель 360000 рублей; доход на руки: 100000 рублей в месяц','batch');assert.ok(batch);
 const plan=recognitionGoalAdviceScenarioSource(batch,b());assert.equal(plan?.status,'conditional_goal_source');assert.deepEqual(plan.parameters,{'savings.target':'36000000','savings.initialCapital':'3000000','savings.annualRate':'0','savings.months':'36'});
 const rate=edit(batch,'Ставка накоплений: 12%','unknown-rate');assert.ok(rate);assert.deepEqual(rate.missing,['savings.annualRate:period']);assert.equal(recognitionGoalAdviceScenarioSource(rate,b()),null);
 const confirmed=replySource(rate,'Ставка накоплений: 12% годовых',{},'annual');assert.ok(confirmed);
 const p=recognitionGoalAdviceScenarioSource(confirmed,b());assert.equal(p?.status,'conditional_goal_source');assert.equal(p.parameters['savings.annualRate'],'12');
 assert.ok(edit(settled,'Теперь на жизнь 80000 рублей','long-after',{asOf:'2026-12-18T19:16:00.000Z'}),'completed source is not an outstanding question');
 const badScopes:JsonObject[]=[{ownerId:'another'},{dataRevision:'8'},{checkpointHead:'other'},{asOf:'2026-12-18T18:59:59.999Z'},{clarificationProtocol:recognitionGoalMultiDraftVersion}];
 for(const overrides of badScopes)
  assert.equal(edit(settled,'Теперь на жизнь 80000 рублей','wrong',overrides),null);
 for(const text of ['На жизнь 80000 рублей','Теперь зарплата 100000 рублей в месяц','Теперь на жизнь 80000 рублей в год','Теперь на жизнь 80000 рублей или 10000 рублей','Теперь на жизнь 80000 рублей; переведи деньги','Теперь на жизнь 80000 рублей; на жизнь 90000 рублей','Теперь на жизнь 80000 рублей?','Ставка по кредиту: 12% годовых'])
  assert.equal(edit(settled,text,'bad'),null,text);
 assert.equal(edit(first,'Теперь на жизнь 80000 рублей','pending'),null);
 assert.equal(edit(structuredClone(settled),'Теперь на жизнь 80000 рублей','detached'),null);
 const unknown=edit(settled,'Теперь на жизнь 80000','currency');assert.ok(unknown);assert.deepEqual(unknown.missing,['budget.monthlyExpenses:currency']);
 assert.equal(recognitionGoalAdviceScenarioSource(unknown,b()),null);
 // Confirmed role/cadence is retained across multiple edits, not a scalar from an answer.
 const unauthorized=replySource(unknown,'Расходы на жизнь в месяц: 90000 рублей');assert.equal(unauthorized,null);
 const zero=edit(settled,'Ставка накоплений: 0%','zero');assert.ok(zero);assert.deepEqual(zero.missing,[]);
 assert.equal(recognitionGoalAdviceScenarioSource(zero,b())?.status,'conditional_goal_source');
});
test('source-only inventory of unchanged public goal-advice/history openings: never claims a completed scenario or rewrites their oracle',()=>{
 const inventory=['empty-goal-advice','goal-history-advice'].flatMap(name=>{
  const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+name+'.json',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),name==='empty-goal-advice'?'c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1':'fe55bbc39632d92dfab968341a9d4ffb28dfb815501a12a9d8fb035fcc3f5e79');
  const fixture=JSON.parse(bytes.toString('utf8')) as {scenarios:{id:string;turns:{text:string;route:string}[]}[]};
  return fixture.scenarios.filter(s=>s.turns[0]!.route==='weak_review').map(s=>({name,id:s.id,text:s.turns[0]!.text,turns:s.turns.length}));
 });
 let proven=0;
 for(const c of inventory){const p=root(c.text,c.id);if(!p)continue;proven++;assert.ok(p.missing.length,c.id);assert.equal(recognitionGoalAdviceScenarioSource(p,b()),null,c.id);}
 // No expected arithmetic is weakened or replaced. This assertion records
 // only source-founded unresolved draft coverage of this original cohort.
 assert.equal(inventory.length,29);assert.equal(inventory.reduce((n,c)=>n+c.turns,0),119);assert.equal(proven,29);
});
