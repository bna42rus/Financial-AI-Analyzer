import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindRecognitionCalculatorQuery,bindRecognitionCalculatorOrClarification,bindRecognitionCalculatorWithSavingsHorizon,offerStatedCalculatorIntent,verifyRecognitionCalculatorCandidate} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {declaredExamples} from './recognition-declared-finance-examples.ts';
import {command,explicitOutcomeExamples} from './recognition-explicit-native-outcome-examples.ts';
const base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
const budget=()=>recognitionWorkBudget(1000,()=>0,65_536),stock=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
function extract(original:string,basis:JsonObject=base,account?:string){
 const accounts=account?[{id:'secret-outcome-account',name:account}]:[];
 const x=issueRecognitionCatalogSource({requestId:'explicit-outcome',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(basis)},original,
   {catalog:{accounts,categories:stock,counterparties:[]},exactNames:{categories:new Set(stock.map(x=>x.id)),accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
 assert.equal(x.status,'issued');return x.source;
}
for(const [kind,text] of explicitOutcomeExamples)test('explicit compute, neutral redundant outcome and all original terms stay one native plan: '+kind,()=>{
 const literal=bindRecognitionCalculatorQuery(extract(text),base,budget());assert.equal(literal.status,'proven',kind+':'+JSON.stringify(literal));
 const questions=[text+'. Что получится?',text+'; и какой будет результат?', 'Каков итог? '+text, 'Что же выйдет? '+text];
 for(const original of questions){
  const s=extract(original),p=bindRecognitionCalculatorQuery(s,base,budget());
  assert.equal(p.status,'proven',kind+':'+JSON.stringify(p));assert.equal(p.node.proof,'true');assert.equal(p.node.operation,kind);
  assert.deepEqual(p.node.parameters,literal.node.parameters);assert.equal(p.frame.sourceDigest,s.frame.sourceDigest);
  for(const entry of [bindRecognitionCalculatorOrClarification,bindRecognitionCalculatorWithSavingsHorizon]){
   const native=entry(s,base,budget(),true);assert.equal(native.status,'proven',kind+':'+JSON.stringify(native));assert.deepEqual(native.node,p.node);
  }
  const witness=p.obligations.find(o=>o.atom.role==='redundant_confirmed_compute_outcome');assert.ok(witness);
  assert.match(original.slice(witness.start,witness.end),/\?$/u);assert.equal(witness.atom.normalized,'compute');assert.equal(verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget()),true);
  assert.deepEqual(invokeRecognitionCalculator(recognitionExecutionKey(p.node),p.node.variant!,p.node.parameters!,budget()),
   invokeRecognitionCalculator(recognitionExecutionKey(literal.node),literal.node.variant!,literal.node.parameters!,budget()));
  for(const grant of ['original','declared_finance','alternative_finance'] as const)assert.equal(offerStatedCalculatorIntent(s,base,budget(),grant),null);
 }
});
test('neutral interpretation stays separate when explicit command missing; a changed question or condition does not obtain a native plan',()=>{
 const t=declaredExamples.find(x=>x[0]==='credit_holiday')![1],bare=t.replace(command,'')+'. Что получится?';
 const s=extract(bare);assert.equal(bindRecognitionCalculatorQuery(s,base,budget()).status,'unresolved');
 assert.ok(offerStatedCalculatorIntent(s,base,budget(),'declared_finance'),'old version must retain its admitted interpreter role');
 const neg=[
  t.replace('12% годовых','12% в месяц')+'. Что получится?',
  t.replace('без погашения тела в период каникул; ','')+'. Что получится?',
  t.replace('присоединить проценты к долгу','«присоединить проценты к долгу»')+'. Что получится?',
  t.replace('12 месяцев','из второго расчета')+'. Каков итог?',
  t+'. Что получится к концу срока?',
  t+'. Что получится? Сколько составят проценты?',
  t+'. Сколько составят проценты?',
  t+'. Что получится?; отдельно: Посчитай 15% от 2847 рублей',
  t+'. Что получится? И что выйдет?',
  t+'; по счету «Мой счёт». Что получится?',
 ];
 for(const bad of neg)assert.notEqual(bindRecognitionCalculatorQuery(extract(bad),base,budget()).status,'proven',bad);
 const q=t+'. Что получится?';assert.notEqual(bindRecognitionCalculatorQuery(extract(q,base,'Проценты'),base,budget()).status,'proven');
 const stale={...base,checkpointHead:'previous'};assert.notEqual(bindRecognitionCalculatorQuery(extract(q,stale),stale,budget()).status,'proven');
 const changed={...base,clarificationProtocol:'previous'};assert.notEqual(bindRecognitionCalculatorQuery(extract(q,changed),changed,budget()).status,'proven');
});
