import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionPurchaseStatistics,isIssuedPurchaseStat,purchaseStatisticsQuery} from '../src/analyzer-recognition-purchase-statistics.ts';
import type {SealedRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'n',generation:'g',chatId:'c',chatEpoch:'e',dataRevision:'0',accessRevision:'0',globalRevision:0,
 asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
function source(text:string,entities:{id:string;name:string;role:string}[]=[]){
 const f={requestId:'q',basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(text)};
 const s=issueRecognitionExtractionSource(f,text,{complete:true,basisDigest:f.basisDigest,entities},b());assert.equal(s.status,'issued');return s.source;
}
test('mean and median over purchases and an operation count use distinct registered roles, one original closed period, and no money refs',()=>{
 for(const [text,stat,metric] of [
  ['Какова средняя сумма покупки за октябрь 2026?','mean','gross_expenses'],
  ['Какой средний чек в октябре?','mean','gross_expenses'],['Средний чек за ноябрь 2026','mean','gross_expenses'],['Посчитай медианный чек за прошлый месяц','median','gross_expenses'],
  ['Покажи медианную сумму покупок с 1 по 30 ноября 2026','median','gross_expenses'],
  ['Сколько покупок было в октябре 2026?','sum','operation_count'],['Посчитай количество покупок за ноябрь 2026','sum','operation_count'],
  ['За ноябрь 2026 число покупок','sum','operation_count'],
 ] as const){
  const s=source(text),p=bindRecognitionPurchaseStatistics(s,basis,b());assert.ok(p,text);
  assert.equal(p.node.operation,stat);assert.equal(p.node.parameters?.['analysis.metric'],metric);assert.deepEqual(p.node.requestedOutputs,['result.display']);
  assert.ok(p.obligations.every(o=>o.end>o.start&&text.slice(o.start,o.end)));
  const plan={...s.frame,nodes:[p.node],bindings:[],visibleRoots:[p.node.id]} as unknown as SealedRecognitionPlan;
  const input={...p.node.parameters,...p.node.conditions};
  const window=(start:string,end:string)=>({range:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10)},period:{start,end}});
  assert.equal(purchaseStatisticsQuery(p,s,plan,p.node.id,input,window)?.query.metric,metric);
  assert.equal(purchaseStatisticsQuery(p,s,plan,p.node.id,{...input,bank:'other'},window),null);
  assert.equal(purchaseStatisticsQuery(p,source(text),plan,p.node.id,input,window),null);
  assert.ok(!isIssuedPurchaseStat({...p},s));retireRecognitionExtractionSource(s);assert.ok(!isIssuedPurchaseStat(p,s));
 }
});
test('partial phrases cannot redefine selector, statistic, owner, or closed historical calendar',()=>{
 for(const q of ['Количество покупок','Средний чек за ноябрь 2026 по чужому счету','Средняя сумма покупок без возвратов за ноябрь 2026',
  'Средняя сумма трат за октябрь 2026','Средние расходы в день за ноябрь 2026','Медианная сумма всех переводов за ноябрь 2026',
  'Сколько покупок дешевле тысячи за октябрь 2026','Сколько покупок в магазине за ноябрь 2026','Число покупок за декабрь 2027','Средний чек за декабрь',
  'Минимальная сумма покупки за октябрь 2026','Не показывай средний чек за октябрь 2026','Покажи «средний чек» за октябрь 2026',
  'Средний чек и количество покупок за октябрь 2026','Сколько покупок за ноябрь 2026 и еще доход?'])
  assert.equal(bindRecognitionPurchaseStatistics(source(q),basis,b()),null,q);
 assert.equal(bindRecognitionPurchaseStatistics(source('Средний чек за октябрь 2026',[{id:'one',role:'merchant',name:'Средний чек'}]),basis,b()),null);
});
