import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionCatalogSource } from '../src/analyzer-recognition-entity-source.ts';
import type { YandexCatalogNameEvidence } from '../src/yandex-runtime.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const delivery='Если заменить две доставки в неделю в течение 9 недель, одна доставка стоит 310,25 рубля, замена обходится в 400 рублей, сколько можно сэкономить?';
const transit='На такси трачу 3\u202f900 рублей в месяц, проездной обойдётся в 2\u202f000 рублей в месяц, на оставшиеся поездки на такси пойдёт 0 рублей в месяц, сколько я сэкономлю за три месяца?';
const named='Замена такси проездным: срок 3 месяца; такси в месяц 3900 рублей; оставшееся такси в месяц 0 рублей; проездной в месяц 2000 рублей';
function bind(text:string,data:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[],allowance=budget()){
  const frame={requestId:'hypothetical-substitution',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
  const original=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(original.status,'issued');
  return bindRecognitionCalculatorQuery(original.source,data,allowance);
}
async function execute(text:string,output?:string){
  const p=bind(text);assert.equal(p.status,'proven',text+': '+JSON.stringify(p));
  const current=async()=>true,reject=async()=>false;
  const node=output?{...p.node,requestedOutputs:[output]}:p.node;
  const compile=await compileRecognitionPlan({...p.frame,basis,nodes:[node],bindings:[]},{current,verifyBinding:reject,
    verifyNode:async()=>verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget())},budget());
  assert.ok(compile.envelope);
  return {p,result:await executeRecognitionPlan(compile.envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
    verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_SUBSTITUTION_REF');},validateMaterialized:async(_s,_d,sources)=>!sources.length,
    classifyError:async()=>'global'},budget())};
}

test('all 16 original delivery/transport scenarios keep the same native wire, metrics and display-only result',async()=>{
  let turns=0,predicates=0;
  for(const [name,sha] of [
    ['empty-budget-scenario-adapters','ff86d2c2dc0c9a10772cde0052f6334a159447cedeed37e109199185f6cfb5b5'],
    ['empty-budget-natural-scenarios','91cf8bb021507d3e5e98d75904c7028a858982e3a21be87ed7cdffd2acfb9353'],
  ] as const){
    const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+name+'.json',import.meta.url));
    assert.equal(createHash('sha256').update(raw).digest('hex'),sha);
    const scenarios=parseAcceptanceFixture(raw.toString('utf8')).scenarios.filter(x=>/^(?:natural-)?(?:delivery|transit)-savings-/u.test(x.id));
    assert.equal(scenarios.length,8);
    for(const entry of scenarios){
      assert.equal(entry.turns.length,1);
      const turn=entry.turns[0]!;
      const {p,result}=await execute(turn.text);
      const fact=result.outputs[0]?.outputs[0];
      assert.equal(fact?.key,recognitionResultKey);
      assert.ok(fact.fact.quality==='exact',entry.id);
      assert.deepEqual(evaluateChecks({answer:{calculation:fact.fact.value}},turn.checks),[],entry.id);
      assert.deepEqual(p.node.requestedOutputs,[recognitionResultKey]);
      assert.equal(fact.fact.referenceEligible,false);
      assert.deepEqual(fact.fact.provenance.sourceReceipts,[]);
      assert.deepEqual(result.metrics,{invocations:1,materializations:0});
      turns++;predicates+=turn.checks.length;
    }
  }
  assert.equal(turns,16);assert.equal(predicates,200);
});

test('new decimal/word-number phrasing, reordering and actual month witness preserve per-unit meaning',async()=>{
  const d=await execute(delivery),t=await execute(transit),n=await execute(named);
  const metric=(result:typeof d.result,metricId:string)=>{
    const fact=result.outputs[0]?.outputs[0]?.fact;
    assert.ok(fact?.quality==='exact');
    return (fact.value as {metrics:{metricId:string;value:string}[]}).metrics.find(m=>m.metricId===metricId)?.value;
  };
  assert.deepEqual(d.p.node.parameters,{'budget.deliveryCost':'31025','scenario.replacementCost':'40000','scenario.weeklyCount':'2','scenario.weeks':'9'});
  assert.equal(metric(d.result,'saving'),'-161550');assert.equal(metric(d.result,'avoided_count'),'18');
  assert.equal(metric(t.result,'saving'),'570000');assert.equal(metric(n.result,'saving'),'570000');
  assert.deepEqual(t.p.node.parameters,n.p.node.parameters);
  const trip=t.p.obligations.filter(x=>x.atom.role==='budget.residualTaxiCost');
  assert.equal(trip.length,4);
  assert.ok(trip.some(x=>x.atom.unit==='money_per_month'&&transit.slice(x.start,x.end)==='в месяц'));
  assert.equal(verifyRecognitionCalculatorCandidate(t.p,{...t.p.expectedTask,parameters:{...t.p.node.parameters,'budget.residualTaxiCost':'1'}},budget()),false);
  assert.equal(verifyRecognitionCalculatorCandidate({...t.p},t.p.expectedTask,budget()),false,'copied object has no C04 issuance');
  assert.deepEqual((await execute(delivery,'delivery_savings.saving')).result.outputs[0]?.outputs[0]?.fact,
    {quality:'unavailable',reason:'calculator_output_not_certified'});
});

test('never guesses per-order cost, count/period, competing money roles, real prices, personal spend, or an implied action',()=>{
  for(const bad of [
    delivery.replace('310,25 рубля','310,25'),delivery.replace('310,25 рубля','310 долларов'),
    delivery.replace('310,25 рубля','310,251 рубля'),delivery.replace('310,25 рубля','минус 310 рублей'),
    delivery.replace('310,25 рубля','310 рублей за неделю'),delivery.replace('310,25 рубля','310–400 рублей'),
    delivery.replace('две доставки','2,5 доставки'),delivery.replace('две доставки','1001 доставок'),
    delivery.replace('две доставки','2 или 3 доставки'),delivery.replace('в неделю','в месяц'),
    delivery.replace('9 недель','0 недель'),delivery.replace('9 недель','521 неделю'),
    delivery.replace('9 недель','9 месяцев'),delivery.replace('9 недель','около девяти недель'),
    delivery.replace('замена обходится в 400 рублей','замена без указанной цены'),
    delivery+' И установи лимит.',delivery.replace('сколько можно сэкономить?','закажи замену'),
    named+'; такси в месяц 1 рубль',named+'; купи проездной',named.replace('0 рублей','пока неизвестно'),
    named.replace('0 рублей','0'),named.replace('0 рублей','0 рублей в неделю'),
    transit.replace('рублей в месяц','рублей в год'),
    transit.replace('2\u202f000 рублей в месяц','сколько он стоит'),
    transit.replace('0 рублей в месяц','мои поездки'),transit.replace('3\u202f900 рублей в месяц','расходы по моим счетам'),
    transit.replace('три месяца','три'),transit.replace('три месяца','601 месяц'),
    'Сколько я сэкономлю, если заменю такси проездным?',
    'Если отказаться от одной доставки в неделю, какой эффект за год?',
  ])assert.equal(bind(bad).status,'unresolved',bad);
  assert.equal(bind(transit,{...basis,globalRevision:1,globalScope:'restricted',globalSnapshotDigest:'a'.repeat(64)}).status,'unresolved');
  assert.equal(bind(transit,basis,[{name:'Проездной',id:'synthetic-shadow',role:'account'}]).status,'unresolved');
  assert.equal(bind(delivery,basis,[],recognitionWorkBudget(1000,()=>0,100)).status,'unresolved');
});


test('only the exact issued expense label inside the complete taxi role is not a ledger operand',()=>{
  const parent={name:'Транспорт',id:'synthetic-expense-root',parentId:null,role:'expense'};
  const taxi={name:'Такси',id:'synthetic-taxi-label',parentId:parent.id,role:'expense'};
  const originalCatalog={accounts:[],counterparties:[],categories:[parent,taxi]};
  const c04=(text:string,catalog:YandexCatalogNameEvidence['catalog'],canonical:readonly string[]=catalog.categories.map(x=>x.id))=>{
    const frame={requestId:'authorized-taxi-role',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
    const original=issueRecognitionCatalogSource(frame,text,{catalog,exactNames:{categories:new Set(canonical),
      accounts:new Set(catalog.accounts.map(x=>x.id)),counterparties:new Set(catalog.counterparties.map(x=>x.id))}},budget());
    assert.equal(original.status,'issued');
    return bindRecognitionCalculatorQuery(original.source,basis,budget());
  };
  for(const sentence of [transit,named]){
    const bound=c04(sentence,originalCatalog);
    assert.equal(bound.status,'proven',sentence);
    assert.equal(JSON.stringify(bound).includes(taxi.id),false);
    assert.equal(bind(sentence,basis,[{name:taxi.name,id:taxi.id,role:'subcategory'}]).status,'unresolved','untrusted names are not authorized catalog evidence');
    assert.equal(c04(sentence,originalCatalog,[parent.id]).status,'unresolved','sanitized/nonexact name');
    for(const catalog of [
      {...originalCatalog,categories:[parent,{...taxi,role:'income'}]},
      {...originalCatalog,categories:[{...parent,role:'income'},taxi]},
      {...originalCatalog,categories:[parent,taxi,{...taxi,id:'other-taxi'}]},
      {...originalCatalog,categories:[parent,taxi,{...taxi,id:'trip-ambiguity',name:'Оставшиеся поездки на такси'}]},
      {...originalCatalog,accounts:[{id:'account-taxi',name:'Такси'}]},
      {...originalCatalog,counterparties:[{id:'counterparty-taxi',name:'Такси'}]},
    ].filter(x=>sentence===transit||!x.categories.some(y=>y.id==='trip-ambiguity'))){
      assert.equal(c04(sentence,catalog).status,'unresolved',JSON.stringify(catalog));
    }
  }
  assert.equal(c04('Покажи мои расходы на такси за месяц',originalCatalog).status,'unresolved');
});
