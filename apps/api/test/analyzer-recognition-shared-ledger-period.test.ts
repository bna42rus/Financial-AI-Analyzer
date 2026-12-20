import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionSharedLedgerPeriod,isIssuedRecognitionSharedPeriodLeaf} from '../src/analyzer-recognition-shared-ledger-period.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'owner',generation:'generation',chatId:'chat',chatEpoch:'epoch',accessRevision:'0',dataRevision:'0',
 globalRevision:0,timezone:'Europe/Moscow',asOf:'2026-12-15T10:00:00.000Z',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const issued=(text:string,context=basis,entities:readonly {id:string;name:string;role:string}[]=[] )=>{
 const frame={requestId:'same-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(context)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(s.status,'issued');return s.source;
};
test('distinct gross and refunds receive original scoped slots and independently bound outputs in spoken order',()=>{
 for(const [text,metrics] of [
  ['Покажи валовые расходы и возвраты отдельно за ноябрь 2026',['gross_expenses','refunds']],
  ['Возвраты и расходы до возвратов в ноябре 2026',['refunds','gross_expenses']],
  ['Посчитай валовые расходы и возвраты за прошлый месяц',['gross_expenses','refunds']],
  ['Рассчитайте валовые расходы и возвраты с 1 по 30 ноября 2026',['gross_expenses','refunds']],
 ] as const){
  const s=issued(text),p=bindRecognitionSharedLedgerPeriod(s,basis,b());assert.ok(p,text);
  assert.deepEqual(p.period,{start:'2026-11-01',end:'2026-12-01'});
  assert.deepEqual(p.leaves.map(l=>l.node.parameters?.['analysis.metric']),metrics);
  assert.equal(p.leaves[0].semantic,p.leaves[1].semantic);
  for(const leaf of p.leaves){
    assert.ok(isIssuedRecognitionSharedPeriodLeaf(leaf,s));
    assert.deepEqual(leaf.node.requestedOutputs,['report.total']);
    assert.deepEqual(leaf.node.conditions,{rows:{field:'period',op:'eq',value:p.period}});
    for(const o of leaf.obligations)assert.ok(o.end>o.start&&text.slice(o.start,o.end));
    assert.ok(!isIssuedRecognitionSharedPeriodLeaf({...leaf},s));
  }
  retireRecognitionExtractionSource(s);assert.ok(!isIssuedRecognitionSharedPeriodLeaf(p.leaves[0],s));
 }
});
test('refuse arithmetic, extra conditions, both periods, indistinct measures, owner changes, and uncertain dates',()=>{
 for(const text of ['Валовые расходы минус возвраты за ноябрь 2026','Валовые расходы или возвраты за ноябрь 2026',
  'Валовые расходы и возвраты без такси за ноябрь 2026','Валовые расходы и возвраты за ноябрь 2026 по Т-Банку',
  'Валовые расходы за октябрь 2026 и возвраты за ноябрь 2026','Покажи валовые расходы и возвраты за ноябрь',
  'Валовые расходы и возвраты за декабрь 2026','Валовые расходы и возвраты за ноябрь 2026 и декабрь',
  'Дай список валовых расходов и возвратов за ноябрь 2026','Какие возвраты и валовые расходы за ноябрь 2026?',
  'Валовые расходы и возвраты и компенсации за ноябрь 2026','Покажи возвраты и возвраты за ноябрь 2026',
  'Покажи валовые расходы и возвраты, а потом переведи остаток за ноябрь 2026']){
  assert.equal(bindRecognitionSharedLedgerPeriod(issued(text),basis,b()),null,text);
 }
 const q='Валовые расходы и возвраты за ноябрь 2026';
 assert.equal(bindRecognitionSharedLedgerPeriod(issued(q,basis,[{id:'owner-label',name:'Возвраты',role:'category'}]),basis,b()),null);
 for(const ctx of [{...basis,checkpointHead:'known'}, {...basis,globalScope:'filtered'}]){
  assert.equal(bindRecognitionSharedLedgerPeriod(issued(q,ctx),ctx,b()),null);
 }
});
