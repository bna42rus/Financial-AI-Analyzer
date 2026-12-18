import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isRecognitionSavingsHorizonSourceProof,proveRecognitionSavingsHorizonBranchSource} from '../src/analyzer-recognition-calculator-binding.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionIsolatedLocalPair,isRecognitionIsolatedLocalPair} from '../src/analyzer-recognition-isolated-local-pair.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const allowance=(steps=65536)=>recognitionWorkBudget(1000,()=>0,steps);
const percent='Посчитай 12% от 100 рублей';
const gap='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
const separator='; отдельно: ';
function joined(a:string,b:string,cut=separator,data=basis){
 const text=a+cut+b, frame={requestId:'synthetic-independent-pair',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
 const proof=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},allowance());
 assert.equal(proof.status,'issued');
 return {source:proof.source,data,segments:[{start:0,end:a.length,id:'part-1'},
  {start:a.length+cut.length-1,end:text.length,id:'part-2'}]};
}

test('only independently proved branches issue a source-bound receipt and no active question',()=>{
 for(const [a,b,cut,ready,blocked] of [
  [percent,gap,separator,'part-1','part-2'],
  [gap,percent,'; независимо друг от друга: ','part-2','part-1'],
 ] as const){
  const {source,data,segments}=joined(a,b,cut);
  const pair=bindRecognitionIsolatedLocalPair(source,data,segments,allowance());
  assert.ok(pair);
  assert.deepEqual(pair.isolation.order,[ready]);
  assert.deepEqual(pair.isolation.blocked,[blocked]);
  assert.equal(pair.ready.node.id,ready);
  assert.equal(pair.ready.node.parameters?.['scenario.percent'],'12');
  const gapSource=proveRecognitionSavingsHorizonBranchSource(source,data,allowance(),segments.find(x=>x.id===blocked)!);
  assert.equal(gapSource.status,'savings_horizon_source_proof');
  assert.equal(isRecognitionSavingsHorizonSourceProof(gapSource.proof,source),false);
  assert.equal(isRecognitionIsolatedLocalPair(pair,source),true);
  assert.equal(isRecognitionIsolatedLocalPair(structuredClone(pair),source),false);
  retireRecognitionExtractionSource(source);
  assert.equal(isRecognitionIsolatedLocalPair(pair,source),false);
 }
});

test('a separator cannot hide an unknown task, shared condition, actual account, or action',()=>{
 for(const [a,b,cut] of [
  [percent,gap,'; затем: '],[percent,gap,'; и отдельно: '],[percent,gap,', '],
  [percent,'Не знаю что сделать',separator],
  [percent,gap+'; срок накопления: около 12 месяцев',separator],
  [percent,gap+'; переведи 1000 рублей',separator],
  [percent,gap.replace('20000 рублей','со счёта'),separator],
  [percent,gap.replace('12% годовых','12% в месяц'),separator],
  [percent+' если хватит',gap,separator],[percent+' из полученной суммы',gap,separator],
 ]){
  const {source,data,segments}=joined(a!,b!,cut!);
  assert.equal(bindRecognitionIsolatedLocalPair(source,data,segments,allowance()),null);
 }
 const occupied=joined(percent,gap,separator,{...basis,clarificationTargetDigest:'b'.repeat(64)} as typeof basis);
 assert.equal(bindRecognitionIsolatedLocalPair(occupied.source,occupied.data,occupied.segments,allowance()),null);
 const proven=joined(percent,gap);
 assert.equal(bindRecognitionIsolatedLocalPair(proven.source,proven.data,proven.segments,allowance(2)),null);
});

test('the ready side is checked against the native registry, not a particular calculator name',()=>{
 const deposit='Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 0 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
 const {source,data,segments}=joined(deposit,gap);
 const pair=bindRecognitionIsolatedLocalPair(source,data,segments,allowance());
 assert.ok(pair);
 assert.equal(pair.ready.node.operation,'deposit');
 assert.deepEqual(pair.isolation.order,['part-1']);
 assert.deepEqual(pair.isolation.blocked,['part-2']);
 assert.deepEqual(pair.ready.node.requestedOutputs,undefined);
});
