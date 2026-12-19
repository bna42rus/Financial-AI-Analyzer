import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isRecognitionSavingsHorizonSourceProof,proveRecognitionSavingsHorizonBranchSource} from '../src/analyzer-recognition-calculator-binding.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionIsolatedLocalBranches,bindRecognitionLocalCalculatorExtent,isRecognitionIsolatedLocalBranches} from '../src/analyzer-recognition-isolated-local-branches.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const allowance=(steps=65536)=>recognitionWorkBudget(1000,()=>0,steps);
const percent='Посчитай 12% от 100 рублей';
const gap='Рассчитай необходимый взнос: цель накопления: 120000 рублей; имеющиеся накопления: 20000 рублей; ставка накоплений: 12% годовых';
const separator='; отдельно: ';
function partition(parts:readonly string[],cut=separator,data=basis){
 const text=parts.join(cut), frame={requestId:'synthetic-independent-branches',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
 const proof=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},allowance());
 assert.equal(proof.status,'issued');
 let at=0;
 const segments=parts.map((part,i)=>{
  const segment={start:i===0?at:at-1,end:at+part.length,id:'part-'+(i+1)};
  at=segment.end+cut.length;return segment;
 });
 return {source:proof.source,data,segments};
}
const joined=(a:string,b:string,cut=separator,data=basis)=>partition([a,b],cut,data);

test('only independently proved branches issue a source-bound receipt and no active question',()=>{
 for(const [a,b,cut,ready,blocked] of [
  [percent,gap,separator,'part-1','part-2'],
  [gap,percent,'; независимо друг от друга: ','part-2','part-1'],
 ] as const){
  const {source,data,segments}=joined(a,b,cut);
  const pair=bindRecognitionIsolatedLocalBranches(source,data,segments,allowance());
  assert.ok(pair);
  assert.deepEqual(pair.isolation.order,[ready]);
  assert.deepEqual(pair.isolation.blocked,[blocked]);
  assert.equal(pair.ready[0]!.node.id,ready);
  assert.equal(pair.ready[0]!.node.parameters?.['scenario.percent'],'12');
  const gapSource=proveRecognitionSavingsHorizonBranchSource(source,data,allowance(),segments.find(x=>x.id===blocked)!);
  assert.equal(gapSource.status,'savings_horizon_source_proof');
  assert.equal(isRecognitionSavingsHorizonSourceProof(gapSource.proof,source),false);
  assert.equal(isRecognitionIsolatedLocalBranches(pair,source),true);
  assert.equal(isRecognitionIsolatedLocalBranches(structuredClone(pair),source),false);
  retireRecognitionExtractionSource(source);
  assert.equal(isRecognitionIsolatedLocalBranches(pair,source),false);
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
  assert.equal(bindRecognitionIsolatedLocalBranches(source,data,segments,allowance()),null);
 }
 const occupied=joined(percent,gap,separator,{...basis,clarificationTargetDigest:'b'.repeat(64)} as typeof basis);
 assert.equal(bindRecognitionIsolatedLocalBranches(occupied.source,occupied.data,occupied.segments,allowance()),null);
 const proven=joined(percent,gap);
 assert.equal(bindRecognitionIsolatedLocalBranches(proven.source,proven.data,proven.segments,allowance(2)),null);
});

test('the ready side is checked against the native registry, not a particular calculator name',()=>{
 const deposit='Рассчитай вклад: сумма вклада: 10000 рублей; ставка вклада: 0 процентов годовых; срок вклада: 12 месяцев; капитализация: без капитализации';
 const {source,data,segments}=joined(deposit,gap);
 const pair=bindRecognitionIsolatedLocalBranches(source,data,segments,allowance());
 assert.ok(pair);
 assert.equal(pair.ready[0]!.node.operation,'deposit');
 assert.deepEqual(pair.isolation.order,['part-1']);
 assert.deepEqual(pair.isolation.blocked,['part-2']);
 assert.deepEqual(pair.ready[0]!.node.requestedOutputs,undefined);
});


test('mixed source-bound receipts retain all ready and known blocked roots in the existing N-partition bound',()=>{
 const other='Посчитай 25% от 80 рублей';
 for(const parts of [[percent,gap,other],[gap,percent,other],[other,percent,gap],[gap,percent,gap,other,gap]]){
  const {source,data,segments}=partition(parts);
  const known=segments.filter((_,i)=>parts[i]===gap).map(s=>s.id);
  const ready=segments.filter((_,i)=>parts[i]!==gap).map(s=>s.id);
  const hints=new Map(segments.flatMap(s=>{
    const p=bindRecognitionLocalCalculatorExtent(source,data,s,allowance());return p?[[s.id,p] as const]:[];
  }));
  const mixed=bindRecognitionIsolatedLocalBranches(source,data,segments,allowance(),hints);
  assert.ok(mixed);
  assert.deepEqual(mixed.isolation.order,ready);
  assert.deepEqual(mixed.isolation.blocked,known);
  assert.deepEqual(mixed.groups.map(g=>g.id),segments.map(s=>s.id));
  assert.deepEqual(mixed.ready.map(p=>p.node.id),ready);
  assert.ok(mixed.ready.every(p=>p===hints.get(p.node.id)));
  assert.equal(isRecognitionIsolatedLocalBranches(mixed,source),true);
 }
 for(const parts of [[percent,gap,'Не знаю чего хочу'],[percent,gap,other+' из полученной суммы'],
   [percent,gap,other+' и перечисли деньги'],[percent,gap,other,percent,other,gap]]){
  const {source,data,segments}=partition(parts);
  assert.equal(bindRecognitionIsolatedLocalBranches(source,data,segments,allowance()),null);
 }
});

test('a reusable local proof can never enlarge its original calculator extent or move to another source',()=>{
 const suffix=' и переведи 1000 рублей';
 const {source,data,segments}=partition([percent+suffix,gap]);
 const narrow={...segments[0]!,end:percent.length};
 const proof=bindRecognitionLocalCalculatorExtent(source,data,narrow,allowance());
 assert.ok(proof);
 const hints=new Map([[narrow.id,proof]]);
 assert.equal(bindRecognitionIsolatedLocalBranches(source,data,segments,allowance(),hints),null);
 const other=partition([percent,gap]);
 assert.equal(bindRecognitionIsolatedLocalBranches(other.source,other.data,other.segments,allowance(),hints),null);
});
