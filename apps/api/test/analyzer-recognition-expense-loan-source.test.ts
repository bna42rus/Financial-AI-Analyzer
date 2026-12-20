import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, proveRecognitionLoanPrincipalRefSource } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { bindRecognitionExpenseLoanSource, recognitionExpenseLoanSourcePlanProof } from '../src/analyzer-recognition-expense-loan-source.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={ownerId:'owner', accessRevision:'0', generation:'gen', dataRevision:'0', globalRevision:0,
  asOf:'2026-12-18T19:00:00.000Z', timezone:'Europe/Moscow', registryVersion:recognitionWire.registry.version!, registryHash:recognitionWire.registryHash};
const prefix='Рассчитай сумму расходов за октябрь 2026 года; затем ';
const start='рассчитай кредит: сумма кредита: ';
const terms='; ставка кредита: 12% годовых; срок кредита: 12 месяцев; тип платежей: аннуитет';
const suffix='; только конечный результат.';
const canonical=prefix+start+'итог отчёта'+terms+suffix;
function issued(text:string,b:JsonObject=basis,entities:readonly {id:string;name:string;role:string}[]=[]){
  const frame={requestId:'offline-loan-expense-source',basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)};
  const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(result.status,'issued');
  return result.source;
}

test('whole-source ordered assignment uses registered expense result, named principal and explicit hide marker with one sealed Ref',async()=>{
  for(const text of [
    canonical,
    'Подсчитай траты за предыдущую неделю, а после этого вычисли заем: ставка кредита: 0 процентов годовых; '+
      'размер займа: из результата: сумма из отчёта; тип платежей: дифференцированные платежи; срок кредита: один месяц; только итог!',
    'Вычисли расходы с 2026-10-01 по 2026-10-14; потом рассчитай кредит: тело кредита: сумма из отчёта'+terms+'; не выводи промежуточные результаты',
  ]){
    const source=issued(text);
    const bound=bindRecognitionExpenseLoanSource(source,basis,budget());
    assert.ok(bound,text);
    assert.deepEqual(bound.nodes.map(n=>[n.action,n.operation,n.visible]),[['compute','sum',false],['compute','loan',true]]);
    assert.equal(bound.nodes[0]!.parameters?.['analysis.metric'],'expenses');
    assert.deepEqual(bound.nodes[1]!.parameters?.['loan.principal'],{ref:'t1',output:'report.total'});
    assert.deepEqual(bound.binding.path,['inputs','loan.principal']);
    assert.equal(bound.semantic.tasks[0]!.emit,false);
    assert.equal(bound.obligations.find(o=>o.id==='t1:emit')?.atom.normalized,false);
    assert.ok(bound.obligations.every(o=>o.end>o.start&&text.slice(o.start,o.end)));
    assert.equal(new Set(bound.obligations.map(o=>o.id)).size,bound.obligations.length);
    const ports=recognitionExpenseLoanSourcePlanProof(bound);
    assert.ok(ports);
    const input={requestId:source.frame.requestId,sourceDigest:source.frame.sourceDigest,basis,nodes:bound.nodes,bindings:[bound.binding]};
    const {envelope}=await compileRecognitionPlan(input,{...ports,current:async frame=>frame.basisDigest===source.frame.basisDigest},budget());
    assert.ok(envelope);
    assert.deepEqual(envelope.plan.steps.map(s=>s.id),['t1','t2']);
    assert.deepEqual(envelope.plan.outputs,[{ref:'t2',output:recognitionResultKey}]);
    assert.deepEqual((envelope.plan.steps[1]!.inputs as JsonObject)['loan.principal'],{ref:'t1',output:'report.total'});
  }
});

test('missing visibility, wrong typed slot/role, ambiguous producer or whole-source conditions never seal a loan edge',()=>{
  for(const text of [
    canonical.replace(suffix,''),canonical.replace('затем ',''),
    canonical.replace('затем ','затем потом '),canonical.replace('затем ','параллельно '),
    canonical.replace('Рассчитай сумму','Покажи сумму'),canonical.replace('рассчитай кредит','оформи кредит'),
    canonical.replace('расходов','доходов'),canonical.replace('октябрь 2026 года','октябрь'),
    canonical.replace('расходов','расходов по категориям'),canonical.replace('расходов','расходов в магазине'),
    canonical.replace('расходов','расходов без возвратов'),canonical.replace('сумму расходов','среднее расходов на день'),
    canonical.replace('за октябрь 2026 года','за октябрь и ноябрь 2026 года'),
    canonical.replace('итог отчёта','эту сумму'),canonical.replace('итог отчёта','остаток на счёте'),
    canonical.replace('итог отчёта','сумма из прошлого отчёта'),canonical.replace('итог отчёта','от оставшейся суммы: итог отчёта'),
    canonical.replace('итог отчёта','«итог отчёта»'),canonical.replace('итог отчёта','итог отчёта или остаток'),
    canonical.replace('итог отчёта','примерно итог отчёта'),canonical.replace('итог отчёта','итог отчёта, но не больше 50000 рублей'),
    canonical.replace('итог отчёта','ноль рублей'),canonical.replace('итог отчёта','1000 рублей'),
    canonical.replace('сумма кредита: итог отчёта','ставка кредита: итог отчёта'),
    canonical.replace('сумма кредита: итог отчёта','сумма кредита: итог отчёта; тело кредита: итог отчёта'),
    canonical.replace('12% годовых','12% в месяц'),canonical.replace('12% годовых','1000,01% годовых'),
    canonical.replace('12 месяцев','0 месяцев'),canonical.replace('; тип платежей: аннуитет',''),
    canonical.replace(terms,terms+' если одобрит банк'),canonical.replace(suffix,'; только конечный результат, и покажи расходы'),
    canonical+' Затем покажи расходы.',
  ])assert.equal(bindRecognitionExpenseLoanSource(issued(text),basis,budget()),null,text);
  for(const name of ['итог отчёта','сумма кредита','отчёта','октябрь']) {
    const source=issued(canonical,basis,[{id:'one-account',name,role:'account'}]);
    assert.ok(source.evidence.lexical.some(x=>x.kind==='entity'));
    assert.equal(bindRecognitionExpenseLoanSource(source,basis,budget()),null,name);
  }
  for(const b of [{...basis,globalRevision:1},{...basis,cashInspectionView:'cash_shortage_days'},
    {...basis,clarificationTargetDigest:'pending'},{...basis,savingsTargetEdit:'pending'}])
    assert.equal(bindRecognitionExpenseLoanSource(issued(canonical,b),b,budget()),null);
});

test('source-only loan slot is not executable or a clarification; only issued whole-edge accepts matching nodes and binding',async()=>{
  const source=issued(canonical);
  const segment={id:'t2',start:prefix.length,end:canonical.length-suffix.length};
  const calc=proveRecognitionLoanPrincipalRefSource(source,basis,budget(),segment);
  assert.ok(calc);
  assert.equal(Object.hasOwn(calc.draft.parameters as JsonObject,'loan.principal'),false);
  assert.equal(bindRecognitionCalculatorQuery(source,basis,budget(),segment).status,'unresolved');
  assert.equal(bindRecognitionExpenseLoanSource(source,basis,budget(3)),null);
  assert.equal(bindRecognitionExpenseLoanSource(structuredClone(source),basis,budget()),null);
  assert.equal(bindRecognitionExpenseLoanSource(source,{...basis,accessRevision:'changed'},budget()),null);
  const bound=bindRecognitionExpenseLoanSource(source,basis,budget())!,ports=recognitionExpenseLoanSourcePlanProof(bound)!;
  assert.ok(ports);
  assert.equal(recognitionExpenseLoanSourcePlanProof(structuredClone(bound)),null);
  const input={requestId:source.frame.requestId,sourceDigest:source.frame.sourceDigest,basis,nodes:bound.nodes,bindings:[bound.binding]};
  const planProof={...ports,current:async()=>true};
  await assert.rejects(compileRecognitionPlan({...input,sourceDigest:'f'.repeat(64)},planProof,budget()),/ANALYZER_GRAPH_NODE_PROOF/u);
  await assert.rejects(compileRecognitionPlan({...input,nodes:[{...bound.nodes[0]!,visible:true},bound.nodes[1]!]},planProof,budget()),
    /ANALYZER_GRAPH_NODE_PROOF/u);
  await assert.rejects(compileRecognitionPlan({...input,bindings:[{...bound.binding,proof:{...bound.binding.proof,basisDigest:'b'.repeat(64)}}]},planProof,budget()),
    /ANALYZER_GRAPH_BINDING_PROOF/u);
  retireRecognitionExtractionSource(source);
  assert.equal(recognitionExpenseLoanSourcePlanProof(bound),null);
  await assert.rejects(compileRecognitionPlan(input,planProof,budget()),/ANALYZER_GRAPH_NODE_PROOF/u);
});

test('one explicit exact-report percentage assigns a typed finite base without broadening the loan or historical scalar source',async()=>{
  for(const [text,rate] of [
    [prefix+'вычисли 12,5% из результата: итог отчёта'+suffix,'12.5'],
    ['Подсчитай траты с 2026-10-01 по 2026-10-14, а после этого вычисли ноль процентов из результата: сумма из отчёта; только итог!','0'],
  ] as const){
    const source=issued(text);
    assert.equal(bindRecognitionExpenseLoanSource(source,basis,budget()),null);
    const bound=bindRecognitionExpenseLoanSource(source,basis,budget(),'percentage');
    assert.ok(bound,text);
    assert.deepEqual(bound.nodes.map(n=>[n.action,n.operation,n.visible]),[['compute','sum',false],['compute','percentage',true]]);
    assert.deepEqual(bound.nodes[1]!.parameters,{'scenario.base':{ref:'t1',output:'report.total'},'scenario.percent':rate});
    assert.deepEqual(bound.binding.path,['inputs','scenario.base']);
    const ports=recognitionExpenseLoanSourcePlanProof(bound);
    assert.ok(ports);
    const request={requestId:source.frame.requestId,sourceDigest:source.frame.sourceDigest,basis,nodes:bound.nodes,bindings:[bound.binding]};
    const proofs={...ports,current:async()=>true};
    const {envelope}=await compileRecognitionPlan(request,proofs,budget());
    assert.ok(envelope);
    assert.deepEqual(envelope.plan.outputs,[{ref:'t2',output:recognitionResultKey}]);
    assert.deepEqual((envelope.plan.steps[1]!.inputs as JsonObject)['scenario.base'],{ref:'t1',output:'report.total'});
    await assert.rejects(compileRecognitionPlan({...request,bindings:[{...bound.binding,path:['inputs','loan.principal']}]},proofs,budget()),
      /ANALYZER_GRAPH_MISSING_OR_EXTRA_BINDING/u);
    retireRecognitionExtractionSource(source);
    assert.equal(recognitionExpenseLoanSourcePlanProof(bound),null);
  }
  const exact=prefix+'вычисли 12,5% из результата: итог отчёта'+suffix;
  for(const text of [
    canonical,exact.replace('из результата: итог отчёта','из прошлого сообщения'),exact.replace('итог отчёта','остаток на счёте'),
    exact.replace('итог отчёта','среднемесячный показатель'),exact.replace('итог отчёта','итог отчёта или остаток'),
    exact.replace('итог отчёта','«итог отчёта»'),exact.replace('12,5%','12,5% годовых'),
    exact.replace('12,5%','около 12,5%'),exact.replace('12,5%','1000,01%'),
    exact.replace('вычисли','переведи'),exact.replace('вычисли','установи бюджет'),
    exact.replace('расходов','доходов'),exact.replace('расходов','расходов в Т-Банке'),
    exact.replace('Рассчитай сумму','Покажи сумму'),exact.replace('сумму расходов','среднее расходов на день'),
    exact.replace(suffix,''),exact+' Переведи деньги.',
  ])assert.equal(bindRecognitionExpenseLoanSource(issued(text),basis,budget(),'percentage'),null,text);
});
