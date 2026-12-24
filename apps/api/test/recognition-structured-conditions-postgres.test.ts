import {registerStockFinancialScenarios} from './stock-financial-scenarios-fixture.ts';
import {manualCalendar} from './recognition-manual-calendar-examples.ts';
import {securitiesTax,documentedTax} from './recognition-historical-tax-examples.ts';
import {recognitionWire,recognitionDigest,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueFlatTermsFrame} from '../src/analyzer-recognition-flat-terms-frame.ts';
import {structuredSourceTerms} from '../src/analyzer-recognition-structured-terms.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
const head=(s:string,t:string)=>'Подсчитай '+t+s.slice(s.indexOf(':'));
const cash='Подсчитай план денежных событий: стартовый остаток: 1000 рублей; начало плана: 2028-02-28; конец плана: 2028-03-02; введенные платежи: 2028-02-29 расход 750 рублей / 2028-03-01 доход 100 рублей';
const bonus='Подсчитай ежемесячный взнос с премиями: цель 120000 рублей; начальная сумма 0 рублей; ставка 0%; срок 12 месяцев; премии в конце месяца 6: 24000 рублей';
const priority='Подсчитай распределить по приоритетам: чистый доход: 100000 рублей в месяц; расходы на жизнь: 60000 рублей в месяц; приоритеты: «Отдых» = 30000 рублей | «Ремонт» = 20000 рублей | «Резерв» = 10000 рублей';
const calendar=head(manualCalendar,'календарь денежных потоков'),confirmed=head(securitiesTax,'ндфл по ценным бумагам'),documented=head(documentedTax,'налог на ценные бумаги');
const bands='Подсчитай налог по заданным ставкам: доход 1000 рублей, необлагаемая сумма 100 рублей, ступени до 500 рублей 10% / остальное 20%, округление до копеек.';
const rows=[
 [cash,'cash_schedule','ending','35000'],[bonus,'bonus_goal','monthly_addition','800000'],[priority,'priority_allocation','allocation_2','1000000'],
 [calendar,'cashflow_calendar','ending','50000'],[confirmed,'ru_securities_tax','tax','1400000'],[documented,'ru_securities_tax','tax_base','10000000'],
 [bands,'tax_by_rules','tax','13000'],
] as const;
registerStockFinancialScenarios('remaining structured conditions: explicit source, discriminator, scope and inert local labels',rows,[
 cash.replace(/введенные платежи:.+$/u,'возьми события из сохраненного плана'),bonus.replace('в конце месяца','когда-нибудь'),
 priority.replace('«Ремонт»','по счету «Ремонт»'),calendar.replace('интервал: 1 месяц','интервал: 1 день'),
 confirmed.replace('2026-12-06','2026-12-07'),bands.replace('до 500 рублей 10% / остальное 20%','остальное 20% / до 500 рублей 10%'),
],39769);
test('remaining structures need exact local quotes and witnessed discriminators; a typed output candidate is not a producer grant',async()=>{
 const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'b'.repeat(64),checkpointHead:null,checkpointMac:null};
 const b=()=>recognitionWorkBudget(1000,()=>0,65536);
 for(const [text,owner] of rows){
  const frame={requestId:owner,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
  assert.equal(s.status,'issued');const h=issueFlatTermsFrame(s.source,basis,b(),'current_local');assert.ok(h,owner);
  const p=bindRecognitionCalculatorQuery(s.source,basis,b());assert.equal(p.status,'proven',owner+' '+JSON.stringify(p));
  const check=(o:typeof p.obligations,w=p.expectedTask.parameters as JsonObject)=>structuredSourceTerms(s.source,h,p.node.parameters!,w,o,b());
  const tree=check(p.obligations);assert.ok(tree,owner);assert.ok(tree.roots.length);
  if(owner==='priority_allocation'||owner==='cashflow_calendar'){
   const omit=p.obligations.find(o=>typeof o.atom.path.at(-1)==='string'&&String(o.atom.path.at(-1)).endsWith('.label'))!;
   assert.ok(omit);assert.equal(check(p.obligations.filter(o=>o!==omit)),null);
   assert.ok(!JSON.stringify(tree).includes('Ремонт')&&!JSON.stringify(tree).includes('Аренда'));
  }
  if(owner==='tax_by_rules'){
   const candidate='tax_by_rules.tax',ok=async()=>true;
   const {envelope}=await compileRecognitionPlan({...p.frame,basis,nodes:[{...p.node,requestedOutputs:[candidate]}],bindings:[]},{current:ok,verifyBinding:async()=>false,verifyNode:ok},b());
   assert.ok(envelope);const step=envelope.plan.steps[0]!,actual=await recognitionCalculatorExecutionPorts().invoke(step,recognitionStepDescriptor(envelope,step),[],envelope,b());
   assert.deepEqual(actual.outputs[candidate],{quality:'unavailable',reason:'calculator_output_not_certified'});
  }
  if(owner==='ru_securities_tax'){const role='tax.securitiesTaxBase.mode',leaf=p.obligations.find(o=>o.atom.path.at(-1)===role)!;assert.ok(leaf);
   assert.equal(check(p.obligations.filter(o=>o.atom.path.at(-1)!==role)),null);}
 }
});
