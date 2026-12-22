import { strict as assert } from 'node:assert';
import { isDeepStrictEqual as same } from 'node:util';
import { test } from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { checkRecognitionBranchIsolation, isRecognitionBranchIsolationReceipt, recognitionIndependentSegments }
  from '../src/analyzer-recognition-branch-isolation.ts';
import type { RecognitionBranchStructure } from '../src/analyzer-recognition-branch-isolation.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery } from '../src/analyzer-recognition-ledger-binding.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
  asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow'};
const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const first='Доходы за октябрь 2026 года';
const second='Расходы за сентябрь 2026 года';
const separator='; отдельно: ';
function make(parts=[first,second],delimiter=separator) {
  const text=parts.join(delimiter),frame={requestId:'test-R38',basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(text)};
  const fresh=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());
  assert.equal(fresh.status,'issued');
  const {source}=fresh;
  const groups:RecognitionBranchStructure[]=[], marks=[];
  let at=0;
  for(const [i,t] of parts.entries()) {
    const id='part-'+(i+1),start=at,end=start+t.length;
    const span={start,end};
    groups.push({id,...span,frame,effect:'read_only',consumed:[span],scope:[{...span,occurrence:id+':owner',owners:[id]}],
      nodes:[{id,...span,visible:true}],dependencies:[]});
    at=end+delimiter.length;
    if (i===parts.length-1) continue;
    const marker=source.evidence.lexical.find(x=>x.kind==='marker'&&x.key==='parallel'&&x.start>=end&&x.end<=at);
    assert.ok(marker,delimiter);marks.push({start:end,end:at,marker});
  }
  return {source,groups,marks};
}
function attest(gold:readonly RecognitionBranchStructure[],source:ReturnType<typeof make>['source']) {
  const expected=structuredClone(gold);
  return (g:RecognitionBranchStructure,raw:typeof source)=>raw===source&&expected.some(x=>same(g,x));
}

test('only an issued top-level extent can ignore the syntax of an independent sibling',()=>{
  const formula='Рассчитай формулу «Капитал; отдельно: оценка»: a*2; где a (вклад, рубли)=100';
  const {source}=make([formula,first]);
  const segments=recognitionIndependentSegments(source,budget());
  assert.equal(segments?.length,2);
  const ledger=segments![1]!;
  assert.equal(bindRecognitionLedgerQuery(source,basis,budget(),ledger).status,'proven');
  assert.equal(bindRecognitionLedgerQuery(source,basis,budget(),structuredClone(ledger)).status,'unresolved');
  const nested=make(['('+formula,first+')']).source;
  assert.equal(recognitionIndependentSegments(nested,budget()),null);
  assert.equal(bindRecognitionLedgerQuery(nested,basis,budget(),ledger).status,'unresolved');
});

test('R38 admits a source-bound independent ledger node next to a known typed, blocked ledger root; C09 is still required',async()=>{
  const {source,groups,marks}=make([first,second],'; независимо друг от друга: ');
  const a=bindRecognitionLedgerQuery(source,basis,budget(),groups[0]);
  const b=bindRecognitionLedgerQuery(source,basis,budget(),groups[1]);
  assert.equal(a.status,'proven');assert.equal(b.status,'proven');
  // Synthetic typed blocker; both source structures have actually bound.
  const both=[groups[0]!,{...groups[1]!,nodes:[{...groups[1]!.nodes[0]!,blocked:'known_missing' as const}]}];
  const checked=checkRecognitionBranchIsolation(source,both,marks,attest(both,source),budget());
  assert.equal(checked.status,'checked',JSON.stringify(checked));assert.ok(isRecognitionBranchIsolationReceipt(checked.receipt,source));
  assert.deepEqual(checked.receipt.order,['part-1']);
  assert.deepEqual(checked.receipt.groups.map(g=>g.visible),[[{id:'part-1',state:'ready'}],[{id:'part-2',state:'blocked'}]]);
  assert.ok(!isRecognitionBranchIsolationReceipt(structuredClone(checked.receipt),source));
  const {envelope}=await compileRecognitionPlan({nodes:[a.node],bindings:[],basis,requestId:source.frame.requestId,
    sourceDigest:source.frame.sourceDigest},{current:async()=>true,verifyNode:async n=>same(n,a.node),verifyBinding:async()=>false},budget());
  assert.deepEqual(envelope?.plan.outputs,[{ref:'part-1',output:'report.total'}]);
  retireRecognitionExtractionSource(source);
  assert.equal(isRecognitionBranchIsolationReceipt(checked.receipt,source),false);
});

test('a v4 delimiter is not authority for uninterpreted remainder, altered receipt, partial ownership, or a side effect',()=>{
  const {source,groups,marks}=make([first,'неизвестный остаток']);
  assert.equal(checkRecognitionBranchIsolation(source,groups,marks,attest(groups.slice(0,1),source),budget()).status,'unresolved');
  for(const change of [
    {...groups[1]!,consumed:[{...groups[1]!.consumed[0]!,end:groups[1]!.end-1}]},
    {...groups[1]!,scope:[{...groups[1]!.scope[0]!,owners:['part-1','part-2']}]},
    {...groups[1]!,scope:[{...groups[1]!.scope[0]!,start:groups[1]!.start-1}]},
    {...groups[1]!,effect:'write' as const}, {...groups[1]!,effect:'unknown' as const},
    {...groups[1]!,frame:{...source.frame,basisDigest:'b'.repeat(64)}},
    {...groups[1]!,dependencies:[{producer:'part-1',consumer:'part-2'}]},
    {...groups[1]!,dependencies:[{producer:'not-resolved',consumer:'part-2'}]},
  ]) {
    const changed=[groups[0]!,change];
    assert.equal(checkRecognitionBranchIsolation(source,changed,marks,attest(changed,source),budget()).status,'unresolved');
  }
  assert.equal(checkRecognitionBranchIsolation(source,groups,marks.map(x=>({...x,marker:{...x.marker}})),attest(groups,source),budget()).status,'unresolved');
  assert.equal(checkRecognitionBranchIsolation(source,groups,[],attest(groups,source),budget()).status,'unresolved');
  const forged=make([first,second],'; и отдельно: ');
  assert.equal(checkRecognitionBranchIsolation(forged.source,forged.groups,forged.marks,attest(forged.groups,forged.source),budget()).status,'unresolved');
  const quoted=make([first,'«'+second+'»']);
  assert.equal(checkRecognitionBranchIsolation(quoted.source,quoted.groups,quoted.marks,attest(quoted.groups,quoted.source),budget()).status,'unresolved');
});

test('blocked descendants and unused hidden producers stay within the typed component; fifth cut is not a semantic limit',()=>{
  const {source,groups,marks}=make(Array.from({length:7},(_,i)=>i%2===0?first:second));
  const left=groups[0]!,base=left.nodes[0]!;
  const several=[{...left,nodes:[
    {...base,id:'blocked',visible:false,blocked:'known_unsupported' as const},
    {...base,id:'unused',visible:false},{...base,id:'dependent'},
    {...base,id:'self-cycle'},{...base,id:'cycle-consumer'},{...base,id:'ready'},
  ],dependencies:[{producer:'blocked',consumer:'dependent'},{producer:'self-cycle',consumer:'self-cycle'},
    {producer:'self-cycle',consumer:'cycle-consumer'}]},...groups.slice(1)];
  const r=checkRecognitionBranchIsolation(source,several,marks,attest(several,source),budget());
  assert.equal(r.status,'checked',JSON.stringify(r));assert.deepEqual(r.receipt.blocked,['blocked','cycle-consumer','dependent','self-cycle']);
  assert.deepEqual(r.receipt.pruned,['unused']);
  assert.deepEqual(r.receipt.order,['ready','part-2','part-3','part-4','part-5','part-6','part-7']);
  assert.equal(checkRecognitionBranchIsolation(source,several,marks,attest(several,source),budget(10)).status,'unresolved');
});

test('typing port sees exact frozen shape; mutable caller proposal cannot rewrite a checked ancestry',()=>{
  const {source,groups,marks}=make();
  const port=attest(groups,source);
  const r=checkRecognitionBranchIsolation(source,groups,marks,(g,raw,b)=>{
    assert.ok(Object.isFrozen(g)&&Object.isFrozen(g.nodes)&&Object.isFrozen(g.nodes[0]));
    assert.ok(b);
    if(g.id==='part-1') (groups[1]!.dependencies as Array<{producer:string;consumer:string}>).push({producer:'part-1',consumer:'part-2'});
    return port(g,raw);
  },budget());
  assert.equal(r.status,'checked',JSON.stringify(r));assert.deepEqual(r.receipt.order,['part-1','part-2']);
  assert.equal(checkRecognitionBranchIsolation(source,groups,marks,attest(groups,source),budget()).status,'unresolved');
});
