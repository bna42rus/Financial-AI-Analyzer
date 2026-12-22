import { strict as assert } from 'node:assert';
import test from 'node:test';
import { calculateFinancial, calculatorText } from '../../../packages/analyzer/src/calculators.ts';
import { expressionDraft } from '../../../packages/analyzer/src/next/financial-expression.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionFormula, recognitionFormulaPorts, verifyRecognitionFormulaCandidate } from '../src/analyzer-recognition-formula.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,accessRevision:'s',dataRevision:'0'};
const extract=(text:string)=>{
 const frame={requestId:'authorized-formula-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 return {issued:issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget()),frame};
};
const src=(text:string)=>{
 const {issued,frame}=extract(text);
 assert.equal(issued.status,'issued',JSON.stringify({text,status:issued.status}));
 return {original:issued.source,frame};
};
const def=(name:string, formula:string, vars:string, output?:string)=>'Рассчитай пользовательскую формулу'+
 ' «'+name+'»: '+formula+'; где '+vars+(output?'; результат '+output:'');
async function pending(text:string){
 const {original,frame}=src(text),proof=bindRecognitionFormula(original,basis,budget());assert.equal(proof.status,'proven',JSON.stringify({proof,text}));
 const ports=recognitionFormulaPorts([proof]),fence={current:async()=>true,claimExecution:async()=>true,classifyError:async()=>'global' as const};
 const input={requestId:frame.requestId,sourceDigest:frame.sourceDigest,basis,nodes:[proof.node],bindings:[]};
 const built=await compileRecognitionPlan(input,{...ports,...fence},budget());
 assert.ok(built.envelope);return {original,frame,proof,ports,fence,input,plan:built.envelope};
}
test('source proved arbitrary explicit formula uses the real shared dimensional calculator once per request',async()=>{
 for(const [text,metric,value] of [
  [def('Остаток', 'max(A × t - B, abs(B))','A (поток, рублей в месяц)=12000,35 | B (разовый расход, рубли)=7 000 руб. 75 коп. | T (горизонт, месяцев)=3'),'formula_money','2900030'],
  [def('Доля вложения','if(b==z,a/a,a/b)','B (капитал, рубли)=0 | A (сумма, рубли)=2500,15 | Z (нулевой капитал, рубли)=0','в процентах')+'!','formula_percentage','10000'],
  [def('Покрытие','A / B','A (капитал, рубли)=90 000 | B (расход в месяц, рублей в месяц)=30000'),'formula_months','3'],
  [def('Отношение','A / B','A (капитал, рубли)=30000 | B (лимит, рубли)=90000','числом'),'formula_percentage','3333'],
  [def('Взвешенный доход','a*(1+r)^2','A (капитал, рубли)=100000 | R (доходность, %)=10%'),'formula_money','12100000'],
  [def('Разница','max(a,b)-min(a,b)','A (первый лимит, рубли)=-0,32 | B (второй лимит, рубли)=-0,08'),'formula_money','24'],
  [def('Количество','a+b*2','B (серия, операция)=3 | A (начальные операции, операций)=5'),'formula_count','11'],
 ] as const){
  const g=await pending('  '+text),result=await executeRecognitionPlan(g.plan,{...g.ports,...g.fence},budget());
  assert.equal(result.status,'ok');assert.deepEqual(result.metrics,{invocations:1,materializations:0});
  assert.equal(result.outputs[0]?.outputs[0]?.key,recognitionResultKey);
  const fact=result.outputs[0]?.outputs[0]?.fact;assert.equal(fact?.quality,'exact');
  assert.equal(fact.referenceEligible,false);
  const native=fact.value as {input:JsonObject;metrics:{metricId:string;value:string}[]};
  const expected=calculateFinancial(native.input);assert.deepEqual(native,expected);
  assert.equal(fact.provenance.renderedText,calculatorText(expected));
  assert.equal(native.metrics.find(m=>m.metricId===metric)?.value,value,text);
  const obs=g.proof.obligations.find(o=>o.atom.role==='formula.expression');assert.ok(obs);
  assert.ok(text.includes(('  '+text).slice(obs.start,obs.end)));
  assert.equal(new Set(g.proof.obligations.map(o=>o.id)).size,g.proof.obligations.length);
 }
});
test('all variables and compatible units must be explicit; grouped numbers, extra tasks and code cannot vanish',()=>{
 const money='a (капитал, рубли)=500';
 for(const text of [
  def('X','a + b',money),def('X','a',money+' | b (год, число)=2'),
  def('X','a',money+' | a (другая сумма, рубли)=100'),
  def('X','a','a (капитал, рубли)'),def('X','a','a (капитал, фунты)=500'),
  def('X','a','a (капитал, рубли)=сумма расходов за январь'),
  def('X','a','a (капитал, рубли)=500 или 900'),
  def('X','a+b',money+' | b (период, месяцев)=12'),
  def('X','a',money,'в процентах'),def('X','a',money,'числом'),
  def('X','a + 1 2',money),def('X','a*1 .25',money),def('X','m in(a,a)',money),
  def('X','if(a > = a,a,a)',money),def('X','Date.now() + a',money),def('X','a + (a.constructor)',money),
  def('X','a/2',money)+'; переведи на другой счёт',def('X','a/2',money).replace(/^Рассчитай/u,'Сохрани'),
  def('X','a/2',money).replace(/^Рассчитай/u,'Объясни и посчитай'),
  def('X','a/2',money).replace('»','"'),
  'Вычисли долю всех моих расходов за октябрь',
 ]){
  const {issued}=extract(text);
  if(issued.status==='issued')assert.equal(bindRecognitionFormula(issued.source,basis,budget()).status,'unresolved',text);
 }
 assert.equal(expressionDraft(def('X','a*1 2',money)),null);
});
test('an undefined denominator is reported without certifying a numeric fact; proof is bound to the exact source and execution',async()=>{
 const text=def('отношение','a/b','a (капитал, рубли)=100 | b (лимит, рубли)=0');
 const {original,proof,plan,ports,fence,input}=await pending(text);
 assert.equal(verifyRecognitionFormulaCandidate(proof,{...proof.expectedTask,parameters:{...proof.node.parameters,'formula.expression':'a+b'}},budget()),false);
 assert.throws(()=>recognitionFormulaPorts([structuredClone(proof)]),/UNISSUED/u);
 assert.equal(bindRecognitionFormula(original,{...basis,accessRevision:'foreign'},budget()).status,'unresolved');
 assert.equal(bindRecognitionFormula(original,basis,budget(3)).status,'unresolved');
 await assert.rejects(compileRecognitionPlan({...input,nodes:[{...proof.node,requestedOutputs:['formula_percentage']}]},{...ports,...fence},budget()));
 const result=await executeRecognitionPlan(plan,{...ports,...fence},budget());
 assert.equal(result.status,'unavailable');
 assert.deepEqual(result.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason:'CUSTOM_FORMULA_ZERO_DENOMINATOR'});
 const g=await pending(def('Половина','a/2','a (капитал, рубли)=100'));
 retireRecognitionExtractionSource(g.original);
 const refused=await executeRecognitionPlan(g.plan,{...g.ports,...g.fence},budget());
 assert.notEqual(refused.status,'ok');assert.equal(refused.metrics.invocations,0);
});

test('explicit display style applies only to dimensionless output in the shared native calculator',()=>{
 const input={kind:'financial_expression',formulaName:'касса',formulaExpression:'a',formulaVariables:[{key:'a',label:'капитал',unit:'money',value:'100'}]};
 assert.equal(calculateFinancial(input).kind,'financial_expression');
 for(const formulaOutput of ['number','percent'])assert.throws(()=>calculateFinancial({...input,formulaOutput}),/CUSTOM_FORMULA_DIMENSION_MISMATCH/u);
});
