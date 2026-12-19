import { strict as assert } from 'node:assert';
import test from 'node:test';
import { calculatorRateBasisPoints } from '../../../packages/analyzer/src/calculators.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import type { RecognitionPlanPorts } from '../src/analyzer-recognition-execute.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { bindRecognitionMoneyResultPercentage, recognitionMoneyResultPercentagePorts } from '../src/analyzer-recognition-percentage-reference.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,accessRevision:'s',dataRevision:'0'};
const loan='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0 процентов годовых; срок кредита: 12 месяцев; тип платежей: аннуитет';
const deposit='Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 12 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
function original(text:string,entities:readonly {name:string;role:string;id:string}[]=[]){
 const frame={requestId:'authorized-synthetic-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(s.status,'issued');return {s:s.source,frame};
}
async function graph(text:string){
 const src=original(text),p=bindRecognitionMoneyResultPercentage(src.s,basis,b());assert.equal(p.status,'proven',JSON.stringify(p));
 const ports=recognitionMoneyResultPercentagePorts(p);
 const input={requestId:src.frame.requestId,sourceDigest:src.frame.sourceDigest,basis,nodes:p.nodes,bindings:[p.binding]};
 const built=await compileRecognitionPlan(input,{...ports,current:async()=>true},b());
 assert.ok(built.envelope);
 const run:RecognitionPlanPorts={...ports,current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global'};
 return {...src,p,ports,run,input,plan:built.envelope};
}
test('an explicit current-turn named finite result feeds the actual native percentage exactly once without copied or invented money',async()=>{
 for(const [first,output,expectedBase,expectedShare] of [
  [deposit,'итог вклада','11200','112000'],[deposit,'начисленные проценты','1200','12000'],
  [loan,'общая сумма выплат','12000','120000'],[loan,'проценты по кредиту','0','0'],
 ] as const){
  const g=await graph(first+'; затем посчитай десять процентов из результата: '+output);
  assert.deepEqual((g.p.semantic.tasks[1]!.parameters as JsonObject)['scenario.base'],{ref:'t1',output:g.p.binding.output});
  assert.equal(new Set(g.p.obligations.map(x=>x.id)).size,g.p.obligations.length);
  const a=await executeRecognitionPlan(g.plan,g.run,b());assert.equal(a.status,'ok');assert.deepEqual(a.metrics,{invocations:2,materializations:1});
  assert.deepEqual(a.nodeStates,[['t1','ok'],['t2','ok']]);
  const raw=a.outputs[1]?.outputs[0]?.fact;assert.equal(raw?.quality,'exact');
  const value=raw.value as {input:JsonObject;metrics:{metricId?:string;value:string}[]};
  assert.equal(value.input.baseRubles,expectedBase);assert.equal(value.metrics.find(x=>x.metricId==='share')?.value,expectedShare);
  await assert.rejects(executeRecognitionPlan(g.plan,g.run,b()),/ALREADY_EXECUTED/u);
 }
});
test('a same-turn relation cannot come from sequence alone, an unqualified pronoun, a monthly or display-only fact, or a foreign source',async()=>{
 for(const text of [deposit+'; затем посчитай 10% от полученной суммы',
  deposit+'; затем посчитай 10% из результата: неизвестное',deposit+'; затем посчитай 10% из результата: график погашения',
  deposit+'; затем посчитай 10% из результата: итог вклада или начисленные проценты',
  deposit+'; затем посчитай 10% из этой суммы: итог вклада',deposit+'; затем посчитай 10% из результата: остаток кредита',
  deposit+'; затем переведи 10% из результата: итог вклада',deposit+'; затем посчитай 10% из результата: итог вклада с налогом',
  deposit+'; затем посчитай 10% из результата: стоимость операции',deposit+'; затем посчитай 10% из результата: «итог вклада»',
  deposit+'; затем посчитай 10% из результата: итог вклада; затем посчитай 2% из результата: начисленные проценты',
  loan+'; затем посчитай 10% из результата: платеж по кредиту',loan+'; затем посчитай 10% из результата: график платежей',
  loan+'; затем посчитай 1001% из результата: сумма кредита',
 ]){
  assert.equal(bindRecognitionMoneyResultPercentage(original(text).s,basis,b()).status,'unresolved',text);
 }
 const g=await graph(loan+'; затем посчитай 10% из результата: сумма кредита');
 assert.throws(()=>recognitionMoneyResultPercentagePorts(structuredClone(g.p)),/UNISSUED/u);
 assert.equal(bindRecognitionMoneyResultPercentage(g.s,{...basis,accessRevision:'other'},b()).status,'unresolved');
 retireRecognitionExtractionSource(g.s);
 const a=await executeRecognitionPlan(g.plan,g.run,b());assert.notEqual(a.status,'ok');assert.equal(a.metrics.invocations,0);
});
test('proof ports reject changed Ref path, producer, value, source receipt, plan identity and tampered parameters',async()=>{
 const text=deposit+'; затем посчитай 10% из результата: итог вклада';
 const g=await graph(text);
 for(const altered of [{...g.p.binding,producer:'t2'}, {...g.p.binding,path:['inputs','scenario.percent']},
  {...g.p.binding,proof:{...g.p.binding.proof,unit:'USD'}}]){
  await assert.rejects(compileRecognitionPlan({...g.input,bindings:[altered]},{...g.ports,current:async()=>true},b()));
 }
 let hit=false;
 const run={...g.run,verifyResultBinding:async(...args:Parameters<RecognitionPlanPorts['verifyResultBinding']>)=>{
  const [edge,r,d,p,w]=args;
  for(const fake of [{...r,value:'1'},{...r,referenceEligible:false},{...r,producer:'t2'}, {...r,output:'loan.principal'},
    {...r,provenance:{...r.provenance,unit:'USD'}}]){
   assert.equal(await g.ports.verifyResultBinding(edge,fake,d,p,w),false);
   await assert.rejects(g.ports.materialize(edge,fake,d,p,w),/UNPROVED/u);
  }
  assert.equal(await g.ports.verifyResultBinding({...edge,path:['inputs','other']},r,d,p,w),false);
  assert.equal(await g.ports.verifyResultBinding(edge,r,d,{...p,basisDigest:'b'.repeat(64)},w),false);
  hit=true;return g.ports.verifyResultBinding(...args);
 },validateMaterialized:async(...args:Parameters<RecognitionPlanPorts['validateMaterialized']>)=>{
  const [s,d,links,p,w]=args;
  if(s.id==='t2')assert.equal(await g.ports.validateMaterialized({...s,inputs:{...(s.inputs as JsonObject),'scenario.percent':'9'}},d,links,p,w),false);
  return g.ports.validateMaterialized(...args);
 }};
 const result=await executeRecognitionPlan(g.plan,run,b());assert.equal(result.status,'ok');assert.equal(hit,true);
});

test('a pending actual base uses the native percent domain without calculating with fictitious money',()=>{
  for(const raw of ['0','0,01','99,99','1000','1000,01','1001','10000','0,001']){
    let valid=true;try{calculatorRateBasisPoints(raw.replace(',','.'));}catch{valid=false;}
    const source=original(loan+'; затем посчитай '+raw+'% из результата: сумма кредита');
    assert.equal(bindRecognitionMoneyResultPercentage(source.s,basis,b()).status,valid?'proven':'unresolved',raw);
  }
});

test('only strict entity submatches in a unique registered output cell are non-authorizing',()=>{
 const text=deposit+'; затем посчитай десять процентов из результата: начисленные проценты';
 const catalog=(name:string)=>[{name,id:'synthetic-category',role:'category'}];
 for(const [name,accepted] of [
  ['проценты',true],['начисленные',true],['начисленные проценты',false],
  ['результата: начисленные',false],['десять процентов',false],['ставка вклада',false],
 ] as const){
  const issued=original(text,catalog(name));
  assert.ok(issued.s.evidence.lexical.some(x=>x.kind==='entity'&&text.slice(x.start,x.end)===name),name);
  const proof=bindRecognitionMoneyResultPercentage(issued.s,basis,b());
  assert.equal(proof.status,accepted?'proven':'unresolved',name);
  if(proof.status==='proven') {
   assert.equal(proof.binding.output,'deposit.interest');
   assert.equal(JSON.stringify(proof).includes('synthetic-category'),false);
  }
 }
 assert.equal(bindRecognitionMoneyResultPercentage(original(text+' в категории проценты',catalog('проценты')).s,basis,b()).status,'unresolved');
 for(const relation of ['после вклада:', 'от полученной суммы:']) {
  assert.equal(bindRecognitionMoneyResultPercentage(original(text.replace('из результата:',relation),catalog('проценты')).s,basis,b()).status,'unresolved');
 }
});

test('numbered section explicitly binds one named finite result, independently of field order and producer',async()=>{
 for(const [text,output,base,share] of [
  [deposit+'; Процент от суммы: сумма из раздела 1 (итог вклада), процент 2,5%.','deposit.ending','11200','28000'],
  [deposit+'. Доля от суммы: доля: 2,5%; база расчёта: из раздела 1 (начисленные проценты)','deposit.interest','1200','3000'],
  [loan+'; Процент от суммы: сумма из раздела 1 (переплата процентами), процент десять процентов','loan.interest','0','0'],
 ] as const){
  const g=await graph(text);
  assert.deepEqual(g.p.semantic.tasks[1]!.parameters,{'scenario.base':{ref:'t1',output},'scenario.percent':output==='loan.interest'?'10':'2.5'});
  const run=await executeRecognitionPlan(g.plan,g.run,b());assert.equal(run.status,'ok');assert.deepEqual(run.metrics,{invocations:2,materializations:1});
  const fact=run.outputs[1]?.outputs[0]?.fact; assert.equal(fact?.quality,'exact');
  const result=fact.value as {input:JsonObject;metrics:{metricId?:string;value:string}[]};
  assert.equal(result.input.baseRubles,base);assert.equal(result.metrics.find(x=>x.metricId==='share')?.value,share);
 }
});

test('section number, scope, indexed role, named output and complete input cells are all required',()=>{
 const base='; Процент от суммы: сумма из раздела 1 (итог вклада), процент 2,5%';
 for(const suffix of [
  base.replace('1 (','2 ('),base.replace('1 (','0 ('),base.replace('1 (','01 ('),base.replace('1 (','1.0 ('),
  base.replace('раздела 1','другого раздела'),base.replace('итог вклада','итог'),base.replace('итог вклада','сумма кредита'),
  base.replace('итог вклада','итог вклада или начисленные проценты'),base.replace('сумма из','ставка из'),
  base.replace('1 (','1 и 2 ('),base.replace('1 (','1 (('),base.replace('итог вклада','«итог вклада»'),
  base+' после налога',base+'; процент 3%',base.replace('2,5%','2,5'),base.replace('1 (','1 «прошлый чат» ('),
  base.replace('Процент от суммы','Переведи'),base.replace('процент 2,5%','ставка 2,5%'),
 ]){
  const text=deposit+suffix,frame={requestId:'section-rejection',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
  assert.equal(issued.status==='issued'?bindRecognitionMoneyResultPercentage(issued.source,basis,b()).status:issued.status,'unresolved',suffix);
 }
 const src=original(deposit+base,[{name:'итог вклада',role:'category',id:'shadow'}]);
 assert.equal(bindRecognitionMoneyResultPercentage(src.s,basis,b()).status,'unresolved');
});
