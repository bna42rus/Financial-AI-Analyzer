import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import test from 'node:test';
import { parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource,retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { isIssuedRecognitionCashInspectionSource,potentialRecognitionCashInspectionSource,projectRecognitionCashInspection,proveRecognitionCashInspectionSource } from '../src/analyzer-recognition-cash-scenario-inspection.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
const scenarios=parseAcceptanceFixture(file.toString('utf8')).scenarios.filter(s=>s.id.startsWith('cash-plan-and-shortage-'));
const minimumText='Сколько денег нужно на начало этого кассового плана?',second=scenarios[0]!.turns[1]!.text;
function source(text:string, ownBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[],requestId='child'){
  const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(ownBasis)};
  const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(r.status,'issued');return r.source;
}
function proof(text:string){const s=source(text),p=proveRecognitionCashInspectionSource(s,budget());assert.ok(p,text);assert.ok(isIssuedRecognitionCashInspectionSource(p,s,basis));return p;}
async function native(text:string){
  const s=source(text,basis,[],'parent'),p=bindRecognitionCalculatorQuery(s,basis,budget());assert.equal(p.status,'proven');
  const yes=async()=>true,no=async()=>false;
  const g=await compileRecognitionPlan({...p.frame,basis,nodes:[p.node],bindings:[]},{current:yes,verifyBinding:no,
    verifyNode:async(n,d,f,b)=>isDeepStrictEqual(n,p.node)&&d.key==='exec:compute:cashflow:cash_schedule'&&
      f.sourceDigest===p.frame.sourceDigest&&f.basisDigest===p.frame.basisDigest&&f.requestId===p.frame.requestId&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,b)},budget());
  assert.ok(g.envelope);const graph=g.envelope,result=await executeRecognitionPlan(graph,{...recognitionCalculatorExecutionPorts(),current:yes,claimExecution:yes,
    verifyResultBinding:no,validateMaterialized:async(_s,_d,sources)=>sources.length===0,materialize:async()=>{throw Error('UNEXPECTED_REFERENCE');},classifyError:async()=>'global'},budget());
  assert.equal(result.status,'ok');const fact=result.outputs[0]!.outputs[0]!.fact;assert.equal(fact.quality,'exact');
  assert.equal(fact.provenance.inputDigest,recognitionDigest(graph.plan.steps[0]!));assert.equal(graph.planDigest,recognitionDigest(graph.plan));
  assert.equal(fact.provenance.planDigest,graph.planDigest);assert.equal(fact.output,recognitionResultKey);assert.equal(fact.referenceEligible,false);
  assert.deepEqual(result.metrics,{invocations:1,materializations:0});return structuredClone({parameters:p.node.parameters!,calculation:fact.value as JsonObject});
}

test('all four pinned parents project their shortages and contextual reserve from the exact declared manual schedule',async()=>{
  assert.equal(createHash('sha1').update('blob '+file.length+'\0').update(file).digest('hex'),'7dd0c47c377aabea13f40746f0255f3c96cc2b7a');
  const expected=[['2026-12-10','-100000','600000'],['2026-12-12','-100000','1100000'],['2026-12-13','-150000','950000'],[null,null,'100000']];
  assert.equal(scenarios.length,4);
  for(const [i,s] of scenarios.entries()){
    const saved=await native(s.turns[0]!.text),p=proof(s.turns[1]!.text),v=projectRecognitionCashInspection(p,{forFrame:p.frame,...saved},budget());
    const [day,close,minimum]=expected[i]!;
    assert.ok(v&&v.view==='shortage_days');assert.deepEqual(v.shortageDays,day?[{date:day,closingMinor:close}]:[]);
    assert.deepEqual(v.calculation,saved.calculation);assert.notStrictEqual(v.calculation,saved.calculation);
    assert.equal(Object.isFrozen(v.calculation.days),true);
    assert.match(v.text,/^По введённому плану/u);assert.match(v.text,/на конец|На конец/u);assert.match(v.text,/Внутридневной порядок/u);assert.match(v.text,/не сведения о реальных счетах/u);
    const m=proof(minimumText),r=projectRecognitionCashInspection(m,{forFrame:m.frame,...saved},budget());
    assert.ok(r&&r.view==='minimum_opening');assert.equal(r.minimumOpeningMinor,minimum);assert.match(r.text,/на начало/u);assert.equal(Object.hasOwn(r,'calculation'),false);
    const continuation=s.turns[2]!.text,needed=proof(continuation);
    assert.equal(potentialRecognitionCashInspectionSource(continuation,true),'cash_minimum_opening');
    const proposed=projectRecognitionCashInspection(needed,{forFrame:needed.frame,...saved},budget());
    assert.ok(proposed&&proposed.view==='minimum_opening'&&proposed.calculation);
    assert.equal(proposed.minimumOpeningMinor,minimum);assert.match(proposed.text,/^По введённому плану на старте нужно/u);
    assert.deepEqual(proposed.calculation,saved.calculation);assert.notStrictEqual(proposed.calculation,saved.calculation);
  }
});
test('anchored grammatical parts bind physical UTF-16 extents; no substring, extra scope, entity collision, hidden operation or rehydration',()=>{
  const raw=' \tА\u00a0в какие даты не хватает денег В ЭТОМ СЦЕНАРИИ? ',s=source(raw),p=proveRecognitionCashInspectionSource(s,budget());assert.ok(p);
  assert.deepEqual(p.parts.map(g=>raw.slice(g.start,g.end)),['А','в какие даты','не хватает денег','В ЭТОМ СЦЕНАРИИ']);
  for(const t of ['Когда не хватит денег на заданные платежи?','Покажи даты дефицита по указанному кассовому плану',
   'Когда не хватит средств по введённому плану?'])assert.equal(proof(t).view,'shortage_days');
  for(const t of ['Какой минимальный остаток нужен на начало указанного сценария','Какая минимальная сумма нужна в начале предыдущего плана?'])assert.equal(proof(t).view,'minimum_opening');
  const contextual='Какую сумму надо оставить на счёте с учётом предстоящих платежей?';
  for(const t of [contextual,'С учётом заданных платежей какой минимальный остаток нужно оставить на счете?'])
    assert.equal(proof(t).view,'minimum_opening');
  const reordered='С учётом ближайших обязательств, какую сумму надо оставить на счёте?';
  assert.deepEqual(proof(reordered).parts.map(x=>reordered.slice(x.start,x.end)),['С учётом ближайших обязательств','какую сумму надо оставить','на счёте']);
  assert.equal(potentialRecognitionCashInspectionSource(reordered,false),null);
  const original=proof(contextual);assert.deepEqual(original.parts.map(x=>contextual.slice(x.start,x.end)),
    ['Какую сумму надо оставить','на счёте','с учётом предстоящих платежей']);
  assert.equal(proveRecognitionCashInspectionSource(source(contextual,basis,[{name:'платежей',id:'collision',role:'account'}]),budget()),null);
  for(const t of [contextual.replace('на счёте','на моём реальном счёте'),contextual.replace('предстоящих','сохранённых'),
    contextual.replace('оставить','перевести'),contextual.replace('предстоящих','банковских'),contextual.replace('на счёте','на счёте Альфа'),
    contextual+' и проверь мой баланс',contextual.replace('предстоящих платежей','непогашенных обязательств'),second+' и спиши его',second+' до зарплаты','«'+second+'»',second+'\n',second+' на моем счете',minimumText.replace('этого кассового плана','реального вклада'),
    'Сколько дополнительно нужно внести в план?','Покажи дефицит к 2026-12-21',second.replace('платежи','обязательства'),second.replace('дни','дни\u200b'),second.replace('дни','дни (даты)')]){
    assert.equal(potentialRecognitionCashInspectionSource(t,true),null,t);assert.equal(proveRecognitionCashInspectionSource(source(t),budget()),null,t);
  }
  assert.equal(proveRecognitionCashInspectionSource(structuredClone(s),budget()),null);
  assert.equal(proveRecognitionCashInspectionSource(source(second,basis,[{name:'платежи',id:'collision',role:'account'}]),budget()),null);
  const restricted={...basis,globalRevision:1,globalScope:'restricted',globalSnapshotDigest:'b'.repeat(64)},rs=source(second,restricted),rp=proveRecognitionCashInspectionSource(rs,budget());assert.ok(rp);
  assert.equal(isIssuedRecognitionCashInspectionSource(rp,rs,restricted),false);
  assert.equal(isIssuedRecognitionCashInspectionSource(p,source(raw),basis),false);assert.equal(isIssuedRecognitionCashInspectionSource(structuredClone(p),s,basis),false);
  assert.equal(isIssuedRecognitionCashInspectionSource(p,s,{...basis,registryHash:'a'.repeat(64)}),false);
  assert.equal(proveRecognitionCashInspectionSource(s,budget(1)),null);retireRecognitionExtractionSource(s);assert.equal(isIssuedRecognitionCashInspectionSource(p,s,basis),false);
});
test('signed events of the same kind accumulate; opposite events cancel only by date and keep declared zero-net days',async()=>{
  const parent='Кассовый план: начальная сумма 10 рублей; начиная с 2026-12-10; по дату 2026-12-13; события 2026-12-10 расход 5 рублей / 2026-12-10 расход 7 рублей / 2026-12-10 доход 1 рубль / 2026-12-12 доход 2 рубля / 2026-12-12 расход 2 рубля';
  const data=await native(parent),p=proof(second),v=projectRecognitionCashInspection(p,{forFrame:p.frame,...data},budget());
  assert.ok(v&&v.view==='shortage_days');assert.deepEqual(v.shortageDays,[{date:'2026-12-10',closingMinor:'-100'},{date:'2026-12-12',closingMinor:'-100'}]);
  assert.doesNotMatch(v.text,/2026-12-11|2026-12-13/u);
});
test('rejects a financially self-consistent substitution that disagrees with signed flows, source change, stale requests and malformed native DTOs',async()=>{
  const data=await native(scenarios[0]!.turns[0]!.text),p=proof(second),t={forFrame:p.frame,...data};
  const check=(v:typeof t)=>assert.equal(projectRecognitionCashInspection(p,v,budget()),null);
  const forged=structuredClone(t);const days=forged.calculation.days as JsonObject[],m=forged.calculation.metrics as JsonObject[];
  // Every balance, minimum, reserve, required opening and shortage date remains coherent. Only the exact event net disproves this substitution.
  days[0]!.amountMinor='-700000';days[0]!.closingMinor='-200000';days[1]!.closingMinor='1300000';days[2]!.closingMinor='1000000';
  ['1000000','-200000','200000','700000'].forEach((v,i)=>m[i]!.value=v);check(forged);
  check({...t,forFrame:{...p.frame,requestId:'another'}});check({...t,forFrame:{...p.frame,sourceDigest:'f'.repeat(64)}});
  check({...t,parameters:{...t.parameters,'calendar.initial':'500001'}});check({...t,parameters:{...t.parameters,accountId:'inventory'}});
  const malformed:JsonObject[]=[{days:null},{metrics:null},{rows:[{balance:'0'}]},{days:[...(t.calculation.days as JsonObject[])].reverse()},{assumptions:[]},
    {input:{...t.calculation.input as JsonObject,events:[null]}},{title:'Платежи по счету'},{version:'other'},{unknown:true}];
  for(const c of malformed)check({...t,calculation:{...t.calculation,...c}});
  for(const v of ['0000-01-01','2026-02-31','2026-12-15\n'])check({...t,parameters:{...t.parameters,'calendar.asOf':v}});
  assert.equal(projectRecognitionCashInspection(structuredClone(p),t,budget()),null);assert.equal(projectRecognitionCashInspection(p,t,budget(1)),null);
  const s=source(second),z=proveRecognitionCashInspectionSource(s,budget());assert.ok(z);retireRecognitionExtractionSource(s);
  assert.equal(projectRecognitionCashInspection(z,{...t,forFrame:z.frame},budget()),null);
});
