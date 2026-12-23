import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import test from 'node:test';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {currentFormulaMoneyPublication} from '../src/analyzer-recognition-formula-publication-policy.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {boundAmountOutsideDomain,executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import type {RecognitionPlanPorts} from '../src/analyzer-recognition-execute.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {resolveRecognitionSavingsScheduleFixture} from '../src/analyzer-recognition-native-calculators.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {explicitExpressionVariableValue} from '../../../packages/analyzer/src/next/financial-expression.ts';
import {extendRecognitionSectionChainEdit,isIssuedRecognitionSectionChain,proveRecognitionSectionChain} from '../src/analyzer-recognition-section-chain.ts';
import {recognitionSectionChainPorts} from '../src/analyzer-recognition-section-chain-ports.ts';
import {recognitionCheckpointVersion,recognitionSectionChainEditVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8');
const frozen=parseAcceptanceFixture(file).scenarios.find(s=>s.id==='typed-dependent-graph')!.turns[0]!.text;
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),accessRevision:'access',dataRevision:'data'};
const issue=(text:string,entities:{name:string;id:string;role:string}[]=[])=>{
 const frame={requestId:'same-turn-synthetic',basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(text)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());assert.equal(s.status,'issued');
 return s.source;
};
async function graph(text:string){
 const source=issue(text),proof=proveRecognitionSectionChain(source,basis,budget());assert.ok(proof,text);
 const run={...recognitionSectionChainPorts(proof),current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
 const input={...source.frame,basis,nodes:proof.nodes,bindings:proof.links.map(l=>l.binding)};
 const {envelope}=await compileRecognitionPlan(input,run,budget());assert.ok(envelope);return {source,proof,run,input,plan:envelope};
}
const getValue=(result:Awaited<ReturnType<typeof executeRecognitionPlan>>,id:string)=>{
 const f=result.outputs.find(row=>row.id===id)!.outputs[0]!.fact;assert.equal(f.quality,'exact');
 const value=f.value as JsonObject;return (value.metrics as JsonObject[]).find(m=>m.metricId==='share')!.value;
};
test('frozen graph opening proves roles and two native materializations; fork and reordered fields do not assume immediate predecessor',async()=>{
 const root=frozen.slice(0,frozen.indexOf('.')),saved=frozen.slice(frozen.indexOf('.')+1,frozen.indexOf('Процент от суммы')).trim();
 const percent='Процент от суммы: процент 2,5%, сумма из раздела 1 (итог вклада)';
 const examples:[string,string,string][]=[[frozen,'t3','1020000'],[root+'. '+saved+' '+percent+'. Процент от суммы: процент 10%, сумма из раздела 2 (итог накоплений).','t4','1020000'],
  [frozen.replace(root,'Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 12 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации')
   .replace('итог вклада','начисленные проценты'),'t3','32000'],
  [frozen.replace('2000 рублей','1500,50 ₽').replace('процент 10%','процент 2,5%'),'t3','253751']];
 for(const [text,step,expected] of examples){
  const g=await graph(text);assert.ok(g.proof.obligations.length>12);
  assert.equal(g.proof.semantic.tasks[0]!.operation,'deposit_projection','expose family, not a private leaf');
  const out=await executeRecognitionPlan(g.plan,g.run,budget());assert.equal(out.status,'ok');assert.equal(getValue(out,step),expected);
  assert.deepEqual(out.metrics,{invocations:g.proof.nodes.length,materializations:g.proof.links.length});
  if(step==='t4')assert.equal(getValue(out,'t3'),'250000');
  retireRecognitionExtractionSource(g.source);
 }
});
test('a material deposit rate never implies monthly compounding merely because the deposit is in a graph',async()=>{
 for(const rate of ['0,01% годовых','12% годовых']){
  const text=frozen.replace('под 0%', 'под '+rate);
  assert.equal(!!proveRecognitionSectionChain(issue(text),basis,budget()),false,'unproved frequency: '+rate);
  for(const mode of ['без капитализации','с ежемесячной капитализацией']){
   const g=await graph(text.replace('с капитализацией',mode));
   assert.equal(g.proof.nodes[0]?.parameters?.['deposit.capitalization'],mode.startsWith('с '));
   assert.equal((await executeRecognitionPlan(g.plan,g.run,budget())).status,'ok');
  }
 }
});
test('explicit RUB scales in owned DAG inputs are applied exactly once before named result transfers',async()=>{
 const text=frozen.replace('100000 рублей','100,125 тыс. рублей').replace('1: 2000 рублей','1: 2,00050 тыс. рублей');
 const g=await graph(text);
 assert.equal(g.proof.nodes[0]?.parameters?.['deposit.principal'],'10012500');
 assert.deepEqual(g.proof.nodes[1]?.parameters?.['savings.additions'],[{'savings.additions.month':'1','savings.additions.amount':'200050'}]);
 assert.deepEqual(g.plan.bindings.map(e=>e.output),['deposit.ending','savings_schedule.ending']);
 const out=await executeRecognitionPlan(g.plan,g.run,budget());assert.equal(out.status,'ok');assert.equal(getValue(out,'t3'),'1021255');
 assert.deepEqual(out.metrics,{invocations:3,materializations:2});
 for(const wrong of [text.replace('2,00050 тыс. рублей','2,00050 тыс. рублей в месяц'),
   text.replace('100,125 тыс. рублей','100 тысяч тыс. рублей'),text.replace('2,00050 тыс. рублей','2,000501 тыс. рублей'),
   text.replace('итог вклада','ежемесячное пополнение')])assert.equal(proveRecognitionSectionChain(issue(wrong),basis,budget()),null,wrong);
});
test('only an exact nonnegative one-off RUB formula result can feed the registered monetary chain',async()=>{
 const native=frozen.slice(frozen.indexOf('График накоплений')).replace('итог вклада','результат формулы');
 const formula=(expression:string,variables:string)=>'Рассчитай формулу «Гипотеза»: '+expression+'; где '+variables+'. '+native;
 const positive=await graph(formula('a*2','a (выданная сумма, рубли)=100000'));
 assert.deepEqual(positive.plan.bindings.map(l=>l.output),['financial_expression.formula_money','savings_schedule.ending']);
 const complete=await executeRecognitionPlan(positive.plan,positive.run,budget());
 assert.equal(complete.status,'ok');assert.equal(getValue(complete,'t3'),'2020000');
 assert.deepEqual(complete.metrics,{invocations:3,materializations:2});
 const short=await graph('Рассчитай формулу «Гипотеза»: a*2; где a (сумма, рубли)=100000. '+
  'Процент от суммы: сумма из раздела 1 (результат формулы), процент 10%.');
 assert.equal(getValue(await executeRecognitionPlan(short.plan,short.run,budget()),'t2'),'2000000');
 for(const [input,expected] of [['0,00','0'],['0,03','1']]){
  const g=await graph('Рассчитай формулу «Точное деление»: a/3; где a (сумма, рубли)='+input+'. '+
   'Процент от суммы: сумма из раздела 1 (результат формулы), процент 100%.');
  assert.equal(getValue(await executeRecognitionPlan(g.plan,g.run,budget()),'t2'),expected);
 }
 for(const [text,root] of [
  [formula('a','a (поток, рублей в месяц)=100000'),'ok'],
  [formula('a/3','a (сумма, рубли)=0,01'),'ok'],
  [formula('-a/3','a (сумма, рубли)=0,01'),'ok'],
  [formula('a/2','a (сумма, рубли)=0,01'),'ok'],
  [formula('-a','a (одна сумма, рубли)=100000'),'ok'],
  [formula('a/b','a (одна сумма, рубли)=100000 | b (делитель, число)=0'),'unavailable'],
 ] as const){
  const g=await graph(text),partial=await executeRecognitionPlan(g.plan,g.run,budget());
  assert.equal(partial.outputs[0]?.status,root);
  assert.deepEqual(partial.nodeStates,[['t1',root],['t2','dependency_unavailable'],['t3','dependency_unavailable']]);
  assert.equal(partial.metrics.materializations,0);
 }
});
test('a formula transfers an exact signed monthly amount or percentage only to a declared variable with that same dimension',async()=>{
 const node=(name:string,expr:string,vars:string,format='')=>'Рассчитай формулу «'+name+'»: '+expr+'; где '+vars+format+'. ';
 const monthly=node('Поток','a/2','a (денежный поток, рублей в месяц)=-246,90');
 const ratio=node('Доля','a/b','a (часть, число)=-1 | b (целое, число)=8','; результат в процентах');
 const payment=node('За период','a*t','a (поток, рублей в месяц)=из раздела 1 (результат формулы) | t (срок, месяцев)=2');
 const share=node('Часть базы','p*b','p (доля, %)=из раздела 1 (результат формулы) | b (сумма, рубли)=100');
 for(const [text,wire,value,minor] of [[monthly+payment,'financial_expression.formula_monthly_money','-123.45','-24690'],
    [ratio+share,'financial_expression.formula_percentage','-12.5','-1250'],
    [monthly.replace('-246,90','0')+payment,'financial_expression.formula_monthly_money','0','0']]){
  const g=await graph(text!.trim());assert.equal(g.plan.bindings[0]?.output,wire);
  const out=await executeRecognitionPlan(g.plan,g.run,budget());assert.equal(out.status,'ok');assert.equal(out.metrics.materializations,1);
  const f=out.outputs[1]?.outputs[0]?.fact;assert.equal(f?.quality,'exact');
  const native=f.value as {input:{formulaVariables:{value:string}[]},metrics:{value:string}[]};
  assert.equal(native.input.formulaVariables[0]?.value,value);assert.equal(native.metrics[0]?.value,minor);
 }
 for(const text of [monthly.replace('-246,90','0,01')+payment,ratio.replace('число)=8','число)=3')+share,
   ratio.replace('; результат в процентах','; результат числом')+share,
   node('Большая доля','a*a','a (множитель, число)=10000000000000','; результат в процентах')+share,monthly+share,ratio+payment]){
  const g=await graph(text.trim()),out=await executeRecognitionPlan(g.plan,g.run,budget());
  assert.deepEqual(out.nodeStates,[['t1','ok'],['t2','dependency_unavailable']]);assert.equal(out.metrics.materializations,0);
 }
});
test('a formula materializes multiple registered money facts into exact decimal variables',async()=>{
 const text=frozen.slice(0,frozen.indexOf('График накоплений'))+
  'Рассчитай формулу «Поправка»: a-b+c; где a (капитал, рубли)=из раздела 1 (итог вклада) | '+
  'b (доход, рубли)=из раздела 1 (начисленные проценты) | c (поправка, рубли)=123,45. '+
  'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
 const g=await graph(text);
 assert.deepEqual(g.plan.bindings.map(l=>[l.output,l.path]),[
  ['deposit.ending',['inputs','formula.variables',0,'formula.variables.value']],
  ['deposit.interest',['inputs','formula.variables',1,'formula.variables.value']],
  ['financial_expression.formula_money',['inputs','scenario.base']],
 ]);
 const result=await executeRecognitionPlan(g.plan,g.run,budget());
 assert.equal(result.status,'ok');assert.equal(getValue(result,'t3'),'1001235');
 assert.deepEqual(result.metrics,{invocations:3,materializations:3});
 const formula=result.outputs[1]?.outputs[0]?.fact;
 assert.equal(formula?.quality,'exact');
 assert.deepEqual((formula.value as {input:{formulaVariables:{value:string}[]}}).input.formulaVariables.map(v=>v.value),
  ['100000','0','123.45']);
 for(const wrong of [
  text.replace('капитал, рубли','капитал, рублей в месяц'),
  text.replace('из раздела 1 (итог вклада)','из раздела 2 (итог вклада)'),
  text.replace('(итог вклада)','(ежемесячное пополнение)'),
  text.replace('c (поправка, рубли)=123,45','c (поправка, рублей в месяц)=123,45'),
 ])assert.equal(proveRecognitionSectionChain(issue(wrong),basis,budget()),null,wrong);
});
test('a proved loan duration supplies only a declared month variable',async()=>{
 const text='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; тип платежей: аннуитет. '+
  'Рассчитай формулу «Месячный план»: a*t; где a (поток, рублей в месяц)=1000,25 | t (срок, месяцев)=из раздела 1 (срок кредита). '+
  'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
 const g=await graph(text);
 assert.deepEqual(g.plan.bindings.map(l=>l.output),['loan.months','financial_expression.formula_money']);
 const result=await executeRecognitionPlan(g.plan,g.run,budget());
 assert.equal(result.status,'ok');assert.equal(getValue(result,'t3'),'120030');
 for(const wrong of [
  text.replace('t (срок, месяцев)','t (срок, число)'),
  text.replace('t (срок, месяцев)','t (срок, рубли)'),
  text.replace('из раздела 1 (срок кредита)','из раздела 1 (сумма кредита)'),
 ])assert.equal(proveRecognitionSectionChain(issue(wrong),basis,budget()),null,wrong);
});
test('a formula transfers only a nonnegative whole-month result that fits its consumer',async()=>{
 const opening='Рассчитай формулу «Горизонт»: t/2; где t (срок, месяцев)=12. ';
 const graphText=opening+'Рассчитай формулу «Месячный план»: a*t; где a (поток, рублей в месяц)=1000,25 | '+
  't (срок, месяцев)=из раздела 1 (результат формулы). '+
  'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
 for(const [text,expected] of [[graphText,'60015'],[graphText.replace('месяцев)=12','месяцев)=0'),'0']]){
  const g=await graph(text!);
  assert.deepEqual(g.plan.bindings.map(l=>l.output),['financial_expression.formula_months','financial_expression.formula_money']);
  const result=await executeRecognitionPlan(g.plan,g.run,budget());
  assert.equal(result.status,'ok');assert.equal(getValue(result,'t3'),expected);
 }
 for(const changed of ['t/5','-t','t*10^24']){
  const g=await graph(graphText.replace('t/2',changed));
  const result=await executeRecognitionPlan(g.plan,g.run,budget());
  assert.deepEqual(result.nodeStates,[['t1','ok'],['t2','dependency_unavailable'],['t3','dependency_unavailable']]);
  assert.equal(result.metrics.materializations,0);
 }
});
test('unproved, incompatible or unrelated financial text cannot become independent calculations by removing its reference',()=>{
 const bad=[
  ['из раздела 1','из раздела 0'],['из раздела 1','из раздела 2'],['из раздела 1','из раздела 3'],['из раздела 2','из раздела 8'],
  ['из раздела 2','из раздела 02'],['из раздела 2','из вчерашнего раздела 2'],['итог вклада','итог накоплений'],
  ['итог накоплений','итог вклада'],['итог накоплений','накоплений'],['итог вклада','итог вклада или начисленные проценты'],
  ['начальная сумма из','ежемесячный платёж из'],['(итог накоплений)','(«итог накоплений»)'],['процент 10%','процент 10%, процент 20%'],
  ['сумма из раздела 2','сумма из раздела 2 и раздела 1'],['ставка 0%','ставка 12%'],['под 0%','под 12%'],['ставка 0%','ставка 0% в месяц'],
  ['1: 2000 рублей','13: 2000 рублей'],['1: 2000 рублей','1: 2000 рублей / 1: 400 рублей'],['1: 2000 рублей','1: 2000 долларов'],
  ['в конце месяца','в начале месяца'],['100000 рублей','100000 долларов'],['процент 10%','процент 10% переведи на счёт'],
  ['График накоплений:','Не вычисляй график накоплений:'],['из раздела 2 (итог накоплений)','из счёта или из раздела 2 (итог накоплений)'],
 ];
 for(const [from,to] of bad){const text=frozen.replace(from!,to!);assert.notEqual(text,frozen);assert.equal(proveRecognitionSectionChain(issue(text),basis,budget()),null,text);}
 const collided=issue(frozen,[{id:'foreign-account',role:'account',name:'итог накоплений'}]);
 assert.equal(proveRecognitionSectionChain(collided,basis,budget()),null);
 const src=issue(frozen);assert.equal(proveRecognitionSectionChain(src,{...basis,accessRevision:'other'},budget()),null);
 assert.equal(proveRecognitionSectionChain(src,basis,budget(3)),null);retireRecognitionExtractionSource(src);
 assert.equal(proveRecognitionSectionChain(src,basis,budget()),null);
});
test('materialization rejects changed/detached money, roles, sources, parent lineage, stale frame and copied proof',async()=>{
 const g=await graph(frozen);assert.throws(()=>recognitionSectionChainPorts(structuredClone(g.proof)),/UNISSUED/u);
 const first=g.proof.links[0]!.binding;
 await assert.rejects(compileRecognitionPlan({...g.input,bindings:[{...first,proof:{...first.proof,sourceSection:2}},g.input.bindings[1]!]},g.run,budget()));
 const tested=new Set<string>();
 const out=await executeRecognitionPlan(g.plan,{...g.run,
  verifyResultBinding:async(...args:Parameters<RecognitionPlanPorts['verifyResultBinding']>)=>{
   const [e,r,d,p,w]=args;
   for(const fake of [{...r,value:'13'},{...r,referenceEligible:false},{...r,output:'savings_schedule.interest'},
    {...r,provenance:{...r.provenance,sourceReceipts:['forged']}},{...r,provenance:{...r.provenance,owner:'foreign'}},
    {...r,basisDigest:'b'.repeat(64)},{...r,provenance:{...r.provenance,unit:'USD'}}]){
    assert.equal(await g.run.verifyResultBinding(e,fake,d,p,w),false);
    await assert.rejects(g.run.materialize(e,fake,d,p,w),/UNPROVED/u);
   }
   for(const fake of [{...e,path:['inputs','another']},{...e,producer:e.consumer}]){
    assert.equal(await g.run.verifyResultBinding(fake,r,d,p,w),false);
   }
   tested.add(e.producer);
   if(e.producer==='t2')assert.equal((r.provenance.sourceReceipts as unknown[]).length,1);
   return g.run.verifyResultBinding(...args);
  },
  validateMaterialized:async(...args:Parameters<RecognitionPlanPorts['validateMaterialized']>)=>{
   const [s,d,inputs,p,w]=args;
   if(s.id==='t2')assert.equal(await g.run.validateMaterialized({...s,inputs:{...(s.inputs as JsonObject),'savings.initialCapital':'1'}},d,inputs,p,w),false);
   return g.run.validateMaterialized(...args);
  },
 },budget());
 assert.equal(out.status,'ok');assert.deepEqual([...tested],['t1','t2']);
 const stale=await graph(frozen);retireRecognitionExtractionSource(stale.source);
 const stopped=await executeRecognitionPlan(stale.plan,stale.run,budget());assert.notEqual(stopped.status,'ok');assert.equal(stopped.metrics.invocations,0);
});
test('denied savings fact blocks only its descendants; independently proved sibling still produces exactly its own amount',async()=>{
 const text=frozen+' Процент от суммы: сумма из раздела 1 (итог вклада), процент 2%.';
 const g=await graph(text);
 // The baseline native adapter is display-only for schedules: no request-local permit.
 const ordinary=recognitionCalculatorExecutionPorts(resolveRecognitionSavingsScheduleFixture);
 const run={...g.run,invoke:(...args:Parameters<RecognitionPlanPorts['invoke']>)=>(args[1].owner==='savings_schedule'?ordinary:g.run).invoke(...args),
  verifyResult:(...args:Parameters<RecognitionPlanPorts['verifyResult']>)=>(args[2].owner==='savings_schedule'?ordinary:g.run).verifyResult(...args)};
 const result=await executeRecognitionPlan(g.plan,run,budget());
 assert.equal(result.status,'partial');assert.ok(same(result.nodeStates,[['t1','ok'],['t2','unavailable'],['t3','dependency_unavailable'],['t4','ok']]));
 assert.equal(getValue(result,'t4'),'200000');
});

test('verified results above the native money input limit block only descendants, including values too wide for the slot codec',async()=>{
 const huge=frozen.replace('100000 рублей','10000000000000 рублей');
 const fork=' Процент от суммы: сумма из раздела 1 (итог вклада), процент 2%.';
 const boundary=await graph(huge.replace('2000 рублей','0 рублей')+fork);
 const exact=await executeRecognitionPlan(boundary.plan,boundary.run,budget());
 assert.equal(exact.status,'ok');assert.equal(getValue(exact,'t3'),'100000000000000');assert.equal(getValue(exact,'t4'),'20000000000000');
 const graphWithOverCap=await graph(huge+fork);
 const over=await executeRecognitionPlan(graphWithOverCap.plan,graphWithOverCap.run,budget());
 assert.equal(over.status,'partial');
 assert.deepEqual(over.nodeStates,[['t1','ok'],['t2','ok'],['t3',boundAmountOutsideDomain],['t4','ok']]);
 assert.equal(over.outputs[1]!.outputs[0]!.fact.quality,'exact');
 assert.deepEqual(over.outputs[2]!.outputs[0]!.fact,{quality:'unavailable',reason:boundAmountOutsideDomain});
 assert.equal(getValue(over,'t4'),'20000000000000');assert.deepEqual(over.metrics,{invocations:3,materializations:2});
 const wide=await graph(huge.replace('под 0% на 12 месяцев с капитализацией','под 1000% годовых на 240 месяцев с ежемесячной капитализацией')+
  fork.replace('итог вклада','сумма собственных взносов'));
 const wideOutput=await executeRecognitionPlan(wide.plan,wide.run,budget());
 assert.equal(wideOutput.status,'partial');
 assert.deepEqual(wideOutput.nodeStates,[['t1','ok'],['t2',boundAmountOutsideDomain],['t3','dependency_unavailable'],['t4','ok']]);
 const first=wideOutput.outputs[0]!.outputs[0]!.fact;assert.equal(first.quality,'exact');
 assert.ok(String((first.value as JsonObject).endingMinor).length>66);
 assert.equal(getValue(wideOutput,'t4'),'20000000000000');assert.deepEqual(wideOutput.metrics,{invocations:2,materializations:1});
});
test('a tampered out-of-domain receipt cannot launder a global execution failure into unavailability',async()=>{
 const huge=frozen.replace('100000 рублей','10000000000000 рублей');
 const g=await graph(huge);
 const result=await executeRecognitionPlan(g.plan,{...g.run,async materialize(...args){
  const origin=await g.run.materialize(...args);
  return origin.unavailable?{...origin,receiptDigest:'0'.repeat(64)}:origin;
 }},budget());
 assert.equal(result.status,'technical_block');assert.deepEqual(result.outputs,[]);
});

test('current section edits rebuild a monetary DAG with one physical parameter and keep signed original scopes separate',async()=>{
 const pin={version:recognitionCheckpointVersion,head:'06f1d2b7-5859-4efe-a1db-8f02ee5d507c',mac:'b'.repeat(64)} as const;
 const editBasis={...basis,checkpointHead:pin.head,checkpointMac:pin.mac,sectionChainEdit:recognitionSectionChainEditVersion};
 const make=(text:string,base:JsonObject,id:string,entities:{name:string;id:string;role:string}[]=[])=>{
  const frame={requestId:id,basisDigest:recognitionDigest(base),sourceDigest:recognitionDigest(text)};
  const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(issued.status,'issued');return issued.source;
 };
 const original=make(frozen,basis,pin.head),root=proveRecognitionSectionChain(original,basis,budget());assert.ok(root);
 const planParent='c'.repeat(64),text='В разделе 1: сумма вклада 200000 рублей';
 const current=make(text,editBasis,'current');
 const edit=extendRecognitionSectionChainEdit(current,editBasis,root,pin,planParent,budget());assert.ok(edit);
 assert.deepEqual(edit.nodes[0]!.parameters,{...root.nodes[0]!.parameters,'deposit.principal':'20000000'});
 assert.deepEqual(edit.nodes.slice(1),root.nodes.slice(1));
 assert.equal(edit.obligations.length,3);assert.equal(new Set(edit.obligations.map(x=>x.atom.role)).size,1);
 for(const [i,link] of edit.links.entries()){
  assert.equal(link.binding.proof.basisDigest,current.frame.basisDigest);
  assert.deepEqual(link.binding.proof.original,root.links[i]!.binding.proof);
  assert.equal(link.binding.proof.parentPlanDigest,planParent);
 }
 const ports={...recognitionSectionChainPorts(edit),current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
 const {envelope}=await compileRecognitionPlan({...current.frame,basis:editBasis,nodes:edit.nodes,bindings:edit.links.map(l=>l.binding)},ports,budget());
 assert.ok(envelope);assert.equal(getValue(await executeRecognitionPlan(envelope,ports,budget()),'t3'),'2020000');
 const scaledText='В разделе 1: сумма вклада 0,2000005 млн руб.';
 const scaled=extendRecognitionSectionChainEdit(make(scaledText,editBasis,'scaled-current'),editBasis,root,pin,planParent,budget());
 assert.ok(scaled);assert.equal(scaled.nodes[0]?.parameters?.['deposit.principal'],'20000050');
 const scale=scaled.obligations.find(x=>x.id==='chain-edit:scale');assert.ok(scale);
 assert.equal(scaledText.slice(scale.start,scale.end),'млн');assert.equal(scale.atom.normalization,'explicit_single_money_scale_v1');
 assert.deepEqual(scaled.nodes.slice(1),root.nodes.slice(1));

 for(const [text,index,key,value,expectedShare] of [
  ['В разделе 2: срок накопления 6 месяцев',1,'savings.months','6','1020000'],
  ['В разделе 3: процент 25%',2,'scenario.percent','25','2550000'],
 ] as const){
  const source=make(text,editBasis,'section-'+index);
  const edited=extendRecognitionSectionChainEdit(source,editBasis,root,pin,planParent,budget());assert.ok(edited,text);
  assert.deepEqual(edited.nodes.map(n=>n.parameters),root.nodes.map((n,i)=>i===index?{...n.parameters,[key]:value}:n.parameters));
  assert.ok(edited.obligations.every(o=>o.atom.branch===edited.nodes[index]!.id&&o.atom.role===key));
  const runner={...ports,...recognitionSectionChainPorts(edited)};
  const built=await compileRecognitionPlan({...source.frame,basis:editBasis,nodes:edited.nodes,bindings:edited.links.map(l=>l.binding)},runner,budget());
  assert.ok(built.envelope);
  const calculated=await executeRecognitionPlan(built.envelope,runner,budget());
  assert.deepEqual(calculated.metrics,{invocations:3,materializations:2});
  assert.equal(getValue(calculated,'t3'),expectedShare);
 }
 const apply=(text:string)=>extendRecognitionSectionChainEdit(make(text,editBasis,'batch'),editBasis,root,pin,planParent,budget());
 const batchText='В разделе 1: сумма вклада 4321 рубль; в разделе 2: срок накопления 3 месяца; пополнения в конце месяца: 2: 555 рублей / 3: 70 рублей; в разделе 3: процент 25%';
 const batch=apply(batchText);assert.ok(batch);
 assert.equal(batch.nodes[0]?.parameters?.['deposit.principal'],'432100');
 assert.equal(batch.nodes[1]?.parameters?.['savings.months'],'3');
 assert.deepEqual(batch.nodes[1]?.parameters?.['savings.additions'],[
  {'savings.additions.month':'2','savings.additions.amount':'55500'},{'savings.additions.month':'3','savings.additions.amount':'7000'}]);
 assert.equal(batch.nodes[2]?.parameters?.['scenario.percent'],'25');
 const ordered=apply('В разделе 3: процент 25%; затем процент 20%');assert.equal(ordered?.nodes[2]?.parameters?.['scenario.percent'],'20');
 const extended='В разделе 2: пополнения в конце месяца: 36: 50 рублей; срок накопления 36 месяцев';
 assert.equal(apply(extended)?.nodes[1]?.parameters?.['savings.months'],'36');
 for(const bad of [extended.replace('36 месяцев','35 месяцев'),batchText+'; непонятный остаток',batchText+'; процент 11%',
  'В разделе 1: сумма вклада 5000 рублей; в разделе 3: исходная сумма 350 рублей','В разделе 3: процент 25%;',
  batchText.replace('3: 70','2: 70')])assert.equal(apply(bad),null,bad);
 assert.ok(batch.obligations.every(o=>o.start>=0&&o.end<=batchText.length&&o.start<o.end));
 const batchPorts={...ports,...recognitionSectionChainPorts(batch)};
 const assembled=await compileRecognitionPlan({...batch.source.frame,basis:editBasis,nodes:batch.nodes,bindings:batch.links.map(l=>l.binding)},batchPorts,budget());
 assert.ok(assembled.envelope);
 const result=await executeRecognitionPlan(assembled.envelope,batchPorts,budget());
 assert.equal(getValue(result,'t3'),'123650');assert.deepEqual(result.metrics,{invocations:3,materializations:2});
 for(const wrong of ['В разделе 2: сумма вклада 200000 рублей','В разделе 1: сумма вклада 200000 долларов',
  'В разделе 1: ставка вклада 12%','В разделе 1: ставка вклада 12% годовых','В разделе 1: срок вклада 601 месяц','В разделе 1: сумма вклада 0 рублей',
  'В разделе 2: начальная сумма 200000 рублей','В разделе 3: исходная сумма 200000 рублей','В разделе 4: процент 15%',
  'В разделе 2: ставка накоплений 12%','В разделе 3: процент 10%','В разделе 2: цель накопления 200000 рублей']){
  assert.equal(extendRecognitionSectionChainEdit(make(wrong,editBasis,'x'),editBasis,root,pin,planParent,budget()),null,wrong);
 }
 assert.equal(extendRecognitionSectionChainEdit(make(text,editBasis,'scope-collision',[{name:'вклада',id:'account',role:'account'}]),
  editBasis,root,pin,planParent,budget()),null);
 assert.equal(extendRecognitionSectionChainEdit(current,editBasis,root,{...pin,mac:'d'.repeat(64)},planParent,budget()),null);
 assert.equal(extendRecognitionSectionChainEdit(current,editBasis,edit,pin,planParent,budget()),null);
 assert.equal(isIssuedRecognitionSectionChain(structuredClone(edit)),false);
 retireRecognitionExtractionSource(original);
 assert.equal(isIssuedRecognitionSectionChain(edit),false);
 assert.throws(()=>recognitionSectionChainPorts(edit),/UNISSUED/u);
});

const loanHead='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 12% годовых; срок кредита: 1 месяц; тип платежей: дифференцированные';
const loanSavings='График накоплений: начальная сумма из раздела 1 (проценты по кредиту), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей';
const fromSavings='Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%';
const directPrincipal='Процент от суммы: сумма из раздела 1 (тело кредита), процент 2%';

test('a registered payment enum can change inside one atomic graph edit; other roles, ambiguous terms and unconsumed values cannot',async()=>{
 const text=[loanHead.replace('1 месяц','2 месяца'),loanSavings,fromSavings,directPrincipal].join('. ')+'.';
 const parent={version:recognitionCheckpointVersion,head:'06f1d2b7-5859-4efe-a1db-8f02ee5d507c',mac:'b'.repeat(64)} as const;
 const create=(s:string,b:JsonObject,id:string,entities:{name:string;id:string;role:string}[]=[])=>{
  const frame={requestId:id,basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(s)};
  const r=issueRecognitionExtractionSource(frame,s,{basisDigest:frame.basisDigest,complete:true,entities},budget());assert.equal(r.status,'issued');return r.source;
 };
 const src=create(text,basis,parent.head),graphRoot=proveRecognitionSectionChain(src,basis,budget());assert.ok(graphRoot);
 const b={...basis,checkpointHead:parent.head,checkpointMac:parent.mac,sectionChainEdit:recognitionSectionChainEditVersion};
 const apply=(s:string,entities:{name:string;id:string;role:string}[]=[])=>extendRecognitionSectionChainEdit(create(s,b,'next',entities),b,graphRoot,parent,'c'.repeat(64),budget());
 for(const field of ['тип платежей: аннуитет','схема погашения аннуитетный','способ погашения = аннуитетные']){
  const s='В разделе 1: '+field+'; в разделе 3: процент 25%',changed=apply(s);assert.ok(changed,s);
  assert.equal(changed.nodes[0]?.parameters?.['loan.payment'],'annuity');
  assert.equal(changed.nodes[2]?.parameters?.['scenario.percent'],'25');
  const run={...recognitionSectionChainPorts(changed),current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
  const built=await compileRecognitionPlan({...changed.source.frame,basis:b,nodes:changed.nodes,bindings:changed.links.map(l=>l.binding)},run,budget());
  assert.ok(built.envelope);const out=await executeRecognitionPlan(built.envelope,run,budget());assert.equal(out.status,'ok');
  assert.equal(getValue(out,'t3'),'54508');assert.equal(getValue(out,'t4'),'24000');
 }
 for(const bad of ['тип платежей равные регулярные платежи','тип платежей аннуитет или дифференцированные',
  'тип платежей дифференцированные','тип платежей 2','срок кредита аннуитет','тип платежей: ежемесячная капитализация',
  'тип платежей «аннуитет»','тип платежей аннуитет остаток','тип платежей аннуитет; в разделе 2: исходная сумма 1 рубль'])
  assert.equal(apply('В разделе 1: '+bad),null,bad);
 assert.equal(apply('В разделе 2: тип платежей аннуитет'),null);
 assert.equal(apply('В разделе 1: тип платежей аннуитет',[{name:'аннуитет',id:'local',role:'account'}]),null);
});

test('explicit typed formula operands preserve six native dimensions without borrowing a missing suffix',()=>{
 for(const [raw,unit,result] of [['−1 200,50 ₽','money','-1200.5'],['10,50 рублей в месяц','monthly_money','10.5'],['7 месяцев','months','7'],['3 операции','count','3'],['2,125 число','number','2.125'],['-12,5%','percent','-12.5']]){
  const actual=explicitExpressionVariableValue(raw!,unit);assert.ok(actual,raw);assert.equal(actual.value,result);assert.equal(actual.unit,unit);
  assert.ok(raw!.slice(actual.number.start,actual.number.end));assert.ok(raw!.slice(actual.unitSpan.start,actual.unitSpan.end));
 }
 for(const [value,unit] of [['7','months'],['-1 месяцев','months'],['1,4 штук','count'],['12% годовых','percent'],['2 рубля в месяц','money'],['1 штука','number'],['1.005 ₽','monthly_money']])assert.equal(explicitExpressionVariableValue(value!,unit),null);
});
test('typed formula corrections address only a local variable by key; bindings, other variables and units survive the atomic edit',async()=>{
 const opening='Рассчитай формулу «Начало»: a*2; где a (сумма, рубли)=100. '+
  'Рассчитай формулу «Запас»: b+c+d; где b (капитал, рубли)=из раздела 1 (результат формулы) | c (поправка, рубли)=5 | d (компенсация, рубли)=2. '+
  'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
 const pin={version:recognitionCheckpointVersion,head:'06f1d2b7-5859-4efe-a1db-8f02ee5d507c',mac:'b'.repeat(64)} as const;
 const make=(s:string,b:JsonObject,id:string)=>{const frame={requestId:id,basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(s)};
  const r=issueRecognitionExtractionSource(frame,s,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(r.status,'issued');return r.source;};
 const root=proveRecognitionSectionChain(make(opening,basis,pin.head),basis,budget());assert.ok(root);
 const b={...basis,checkpointHead:pin.head,checkpointMac:pin.mac,sectionChainEdit:recognitionSectionChainEditVersion},apply=(s:string)=>extendRecognitionSectionChainEdit(make(s,b,'next'),b,root,pin,'c'.repeat(64),budget());
 const edit=apply('В разделе 1: a=125 рублей; в разделе 2: переменная c: −3,50 ₽; D = 7 рублей; в разделе 3: процент 20%');assert.ok(edit);
 const run={...recognitionSectionChainPorts(edit),current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
 const built=await compileRecognitionPlan({...edit.source.frame,basis:b,nodes:edit.nodes,bindings:edit.links.map(l=>l.binding)},run,budget());assert.ok(built.envelope);
 const out=await executeRecognitionPlan(built.envelope,run,budget());assert.equal(out.status,'ok');assert.equal(getValue(out,'t3'),'5070');
 assert.deepEqual((root.nodes[1]!.parameters!['formula.variables'] as JsonObject[]).map(r=>r['formula.variables.value']),[{ref:'t1',output:'financial_expression.formula_money'},'5','2']);
 for(const body of ['b=3 рубля','c=3 рубля в месяц','c=3','c=3 процента','e=3 рубля','c=3 рубля рублей','c=3.005 рубля','c=5 рублей',
   'c=5*2 рублей','с=3 рубля','c=3 рубля; c=4 рубля','c=3 рубля; в разделе 1: b=2 рубля','c=из раздела 1 (результат формулы)'])assert.equal(apply('В разделе 2: '+body),null,body);
 assert.ok(apply('В разделе 2: c=3 рубля; затем c=4 рубля'));
});
test('one fully specified native loan issues named finite transfers to savings, dependent and independent percentage branches',async()=>{
 const opening=loanHead+'. '+loanSavings+'. '+fromSavings+'. '+directPrincipal+'.';
 const g=await graph(opening);
 assert.equal(g.proof.nodes[0]?.operation,'loan');
 assert.equal(g.proof.semantic.tasks[0]?.operation,'loan');
 assert.deepEqual(g.plan.bindings.map(e=>[e.producer,e.output,e.consumer,e.path]),[
  ['t1','loan.interest','t2',['inputs','savings.initialCapital']],['t2','savings_schedule.ending','t3',['inputs','scenario.base']],
  ['t1','loan.principal','t4',['inputs','scenario.base']],
 ]);
 const result=await executeRecognitionPlan(g.plan,g.run,budget());assert.equal(result.status,'ok');
 assert.equal(getValue(result,'t3'),'21200');assert.equal(getValue(result,'t4'),'24000');
 assert.deepEqual(result.metrics,{invocations:4,materializations:3});
 const loan=result.outputs[0]!.outputs[0]!.fact;assert.equal(loan.quality,'exact');
 assert.equal((loan.value as JsonObject).interestMinor,'12000');
 assert.equal((loan.value as JsonObject).totalPaidMinor,'1212000');
 for(const [a,b] of [['тело кредита','ежемесячный платёж'],['проценты по кредиту','текущий долг'],
  ['12% годовых','12%'],['12000 рублей','12000 долларов'],['(итог накоплений)','(общая сумма выплат)'],
  ['из раздела 1 (тело кредита)','из раздела 4 (тело кредита)']]){
  const wrong=opening.replace(a!,b!);assert.notEqual(wrong,opening);
  assert.equal(proveRecognitionSectionChain(issue(wrong),basis,budget()),null,wrong);
 }
 const properSubmatch=issue(opening,[{id:'generic-expense-category',role:'category',name:'Проценты'}]);
 assert.ok(proveRecognitionSectionChain(properSubmatch,basis,budget()),'a proper part of the complete named output is only annotation');
 const fullOutput=issue(opening,[{id:'matching-expense-category',role:'category',name:'Проценты по кредиту'}]);
 assert.equal(proveRecognitionSectionChain(fullOutput,basis,budget()),null);
 const outside=issue(opening,[{id:'foreign-account',role:'account',name:'сумма кредита'}]);
 assert.equal(proveRecognitionSectionChain(outside,basis,budget()),null);
 const financialScope=issue(opening,[{id:'current-owned-account',role:'account',name:'тело кредита'}]);
 assert.equal(proveRecognitionSectionChain(financialScope,basis,budget()),null);
 retireRecognitionExtractionSource(g.source);
});

test('over-limit loan total blocks its savings subtree without touching the exact principal branch',async()=>{
 const text=loanHead.replace('12000 рублей','10000000000000 рублей')+'. '+loanSavings.replace('проценты по кредиту','общая сумма выплат')+'. '+fromSavings+'. '+directPrincipal+'.';
 const g=await graph(text);
 const result=await executeRecognitionPlan(g.plan,g.run,budget());assert.equal(result.status,'partial');
 assert.deepEqual(result.nodeStates,[['t1','ok'],['t2',boundAmountOutsideDomain],['t3','dependency_unavailable'],['t4','ok']]);
 assert.equal(getValue(result,'t4'),'20000000000000');
 assert.deepEqual(result.metrics,{invocations:2,materializations:1});
});

test('C10 reads only the consumed exact minor source; unrelated and withheld branches do not need a historical money witness',async()=>{
 const formula=(value:string)=>'Рассчитай формулу «Деление»: a/3; где a (сумма, рубли)='+value+'. '+
  'Процент от суммы: сумма из раздела 1 (результат формулы), процент 100%.';
 const run=async(text:string)=>{
  const g=await graph(text);
  try{return {outcomes:g.proof.nodes.map(n=>({id:n.id,status:'semantic_ready' as const,nodes:[n]})),
   execution:await executeRecognitionPlan(g.plan,g.run,budget()),planDigest:g.plan.planDigest};}
  finally{retireRecognitionExtractionSource(g.source);}
 };
 const exact=await run(formula('0,03')),small=await run(formula('0,01')),other=await run(frozen);
 assert.ok(currentFormulaMoneyPublication(exact));assert.ok(currentFormulaMoneyPublication(small));assert.ok(currentFormulaMoneyPublication(other));
 const historic=structuredClone(exact),fact=historic.execution.outputs[0]!.outputs[0]!.fact;
 assert.ok(fact.quality==='exact');assert.deepEqual(fact.provenance.formulaMoneyReference,{version:'exact-nonnegative-minor/1',minor:'1'});
 delete fact.provenance.formulaMoneyReference;
 assert.ok(currentFormulaMoneyPublication(historic),'old exactly representable and actually consumed');
 const oldNative=fact.value as JsonObject,oldInput=oldNative['input'] as JsonObject,oldVars=oldInput.formulaVariables as JsonObject[];
 oldVars[0]!.value='0.02';assert.equal(currentFormulaMoneyPublication(historic),false,'2/3 of a kopeck displays the same 1 but is not exact');
 oldVars[0]!.value='0.03';
 const consumer=historic.execution.outputs[1]!.outputs[0]!.fact;assert.equal(consumer.quality,'exact');
 consumer.provenance.sourceReceipts=['1'.repeat(64)];assert.equal(currentFormulaMoneyPublication(historic),false,'unrelated source receipt is not a match');
});
