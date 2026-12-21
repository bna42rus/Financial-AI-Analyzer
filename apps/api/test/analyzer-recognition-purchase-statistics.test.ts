import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionJointPurchasePeriod,bindRecognitionPurchaseStatistics,isJointPurchaseStat,isIssuedPurchaseStat,isPurchaseWindowComparisonStat,isJointPurchaseCountMean,purchaseStatisticsQuery} from '../src/analyzer-recognition-purchase-statistics.ts';
import type {SealedRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'n',generation:'g',chatId:'c',chatEpoch:'e',dataRevision:'0',accessRevision:'0',globalRevision:0,
 asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
function source(text:string,entities:{id:string;name:string;role:string}[]=[],bound:JsonObject=basis){
 const f={requestId:'q',basisDigest:recognitionDigest(bound),sourceDigest:recognitionDigest(text)};
 const s=issueRecognitionExtractionSource(f,text,{complete:true,basisDigest:f.basisDigest,entities},b());assert.equal(s.status,'issued');return s.source;
}
test('mean and median over purchases and an operation count use distinct registered roles, one original closed period, and no money refs',()=>{
 for(const [text,stat,metric] of [
  ['Какова средняя сумма покупки за октябрь 2026?','mean','gross_expenses'],
  ['Какой средний чек в октябре?','mean','gross_expenses'],['Средний чек за ноябрь 2026','mean','gross_expenses'],['Посчитай медианный чек за прошлый месяц','median','gross_expenses'],
  ['Покажи медианную сумму покупок с 1 по 30 ноября 2026','median','gross_expenses'],
  ['Сколько покупок было в октябре 2026?','sum','operation_count'],['Посчитай количество покупок за ноябрь 2026','sum','operation_count'],
  ['За ноябрь 2026 число покупок','sum','operation_count'],
  ['Самая большая покупка октября 2026','max','gross_expenses'],
  ['Покажи самую маленькую покупку за ноябрь 2026','min','gross_expenses'],
  ['За прошлый месяц самую большую покупку','max','gross_expenses'],
  ['Крупнейшая покупка за ноябрь 2026','max','gross_expenses'],
  ['Покажите наименьшую покупку за октябрь 2026','min','gross_expenses'],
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
  'Самая большая покупка без такси за октябрь 2026','Самая маленькая и большая покупка за октябрь 2026',
  'Самую большой покупку за октябрь 2026','Самая большая категория за октябрь 2026','Самая маленькая покупка декабря 2035',
  'Средний чек и количество покупок за октябрь 2026','Сколько покупок за ноябрь 2026 и еще доход?'])
  assert.equal(bindRecognitionPurchaseStatistics(source(q),basis,b()),null,q);
 assert.equal(bindRecognitionPurchaseStatistics(source('Средний чек за октябрь 2026',[{id:'one',role:'merchant',name:'Средний чек'}]),basis,b()),null);
});

test('all tied extremes survive distinct identity checks; the read-only preview gives its full count and no private source fields',async()=>{
 const {projectPurchaseExtrema,validPurchaseExtrema}=await import('../src/analyzer-recognition-purchase-extrema.ts');
 const extrema=Array.from({length:51},(_,i)=>({id:String(i),day:'2023-10-12',merchant:i===1?'4081 7890 1222 3344':'Магазин',label:'Физическая покупка № '+i,amountMinor:'125'}));
 const seen={statistic:'max' as const,metric:'gross_expenses' as const,from:'2023-10-01',through:'2023-10-31',sum:String(51*125),value:'125',operationIds:extrema.map(x=>x.id),extrema};
 const points=extrema.slice(0,50).map(r=>({key:r.id,operationId:r.id,label:r.label,values:{gross_expenses:'125'},filter:{operationIds:[r.id]}}));
 const answer={result:{groupCount:51,points}} as unknown as import('../../../packages/analyzer/src/types.ts').Answer;
 const display=projectPurchaseExtrema(answer,seen,new Set(),true);assert.ok(display);
 assert.equal(display.matchCount,51);assert.equal(display.rows.length,50);assert.equal(display.rows[0]!.label,'Магазин');
 assert.equal(display.rows[1]!.label,'Покупка');assert.equal(JSON.stringify(display).includes('4081'),false);
 assert.ok(validPurchaseExtrema(display,'max',seen.from,seen.through,'125',51));
 assert.equal(validPurchaseExtrema({...display,matchCount:49},'max',seen.from,seen.through,'125',51),false);
 assert.equal(validPurchaseExtrema({...display,rows:[{...display.rows[0],operationId:'id'},...display.rows.slice(1)]},'max',seen.from,seen.through,'125',51),false);
 assert.equal(projectPurchaseExtrema(answer,seen,new Set(['50']),true),null);
 assert.equal(projectPurchaseExtrema(answer,seen,new Set(),false),null);
 points[1]!.operationId=points[0]!.operationId;assert.equal(projectPurchaseExtrema(answer,seen,new Set(),true),null);
});

test('the signed display window must equal the actual current manifest, not just another reconciled month',async()=>{
 const {purchaseExtremaManifestMatches}=await import('../src/analyzer-recognition-purchase-extrema.ts');
 const run=(period:unknown,digest:string,from='2025-10-01',through='2025-10-31')=>purchaseExtremaManifestMatches(
  {outputs:[{outputs:[{fact:{quality:'exact',provenance:{flow:'purchase_statistic',statistic:'min',windowDigest:'a'.repeat(64),period}}}]}]} as never,
  [{from,through,digest,fileIds:['source']}]);
 const october={start:'2025-10-01',end:'2025-11-01'};
 assert.equal(run(october,'a'.repeat(64)),true);assert.equal(run(october,'b'.repeat(64)),false);
 assert.equal(run(october,'a'.repeat(64),'2025-11-01','2025-11-30'),false);
 assert.equal(run({...october,end:'2025-10-31'},'a'.repeat(64)),false);
});


test('count and average can share the explicitly stated purchase subject and one completed period without a numeric reference',()=>{
 for(const q of ['Сколько покупок я сделал и какова средняя сумма за октябрь 2026?',
  'Сколько покупок сделала и какова средняя сумма с 1 по 30 ноября 2026?',
  'Покажи количество покупок и среднюю сумму покупок за прошлый месяц','Покажи число покупок и средний чек в ноябре 2026']){
  const s=source(q),pair=bindRecognitionJointPurchasePeriod(s,basis,b());assert.ok(pair,q);
  assert.deepEqual(pair.map(p=>p.statistic),['sum','mean']);assert.ok(pair.every(isJointPurchaseStat));
  const plan={...s.frame,nodes:pair.map(p=>p.node),bindings:[],blocked:[],pruned:[],visibleRoots:pair.map(p=>p.node.id),
   plan:{outputs:pair.map(p=>({ref:p.node.id,output:'result.display'}))}} as unknown as SealedRecognitionPlan;
  const window=(start:string,end:string)=>({range:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10)},period:{start,end}});
  for(const p of pair){
   const input={...p.node.parameters,...p.node.conditions};
   assert.ok(purchaseStatisticsQuery(p,s,plan,p.node.id,input,window));
   assert.equal(purchaseStatisticsQuery(p,s,{...plan,visibleRoots:[p.node.id]},p.node.id,input,window),null);
   assert.equal(purchaseStatisticsQuery(p,s,{...plan,nodes:[p.node]},p.node.id,input,window),null);
   assert.ok(p.obligations.every(o=>o.end>o.start&&q.slice(o.start,o.end)));
  }
  retireRecognitionExtractionSource(s);assert.ok(!isIssuedPurchaseStat(pair[0],s));
 }
 for(const q of ['Сколько покупок я сделал и какова средняя сумма за ноябрь без такси','Сколько покупок в октябре 2026 и какова средняя сумма за ноябрь 2026',
  'Сколько покупок я сделал или какова средняя сумма за октябрь 2026?','Сколько покупок я сделал и какова средняя сумма каждого дня за октябрь 2026?',
  'Сколько покупок мы сделали и какова средняя сумма за октябрь 2026?','Сколько покупок я сделал и какова средняя сумма доходов за октябрь 2026?',
  'Сколько покупок я сделал и какова средняя сумма за декабрь 2026?','Сколько покупок я сделал и какова средняя сумма за октябрь?'])
  assert.equal(bindRecognitionJointPurchasePeriod(source(q),basis,b()),null,q);
});

const pairBasis={...basis,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
test('closed purchase-amount comparison binds separately sourced periods and exact base ordering, not history or guessed years',()=>{
 for(const [text,stat,base,current] of [
  ['Сравни среднюю сумму покупки за октябрь 2026 и за ноябрь 2026','mean','2026-10-01','2026-11-01'],
  ['Сравни средний чек за ноябрь 2026 и за октябрь 2026.','mean','2026-10-01','2026-11-01'],
  ['Сопоставь медианный чек за октябрь 2026 относительно ноября 2026','median','2026-11-01','2026-10-01'],
  ['Сопоставь среднюю сумму покупок с 1 по 3 ноября 2026 и с 4 по 12 ноября 2026','mean','2026-11-01','2026-11-04'],
  ['Сравни среднюю стоимость покупки за октябрь 2026 относительно ноября 2026','mean','2026-11-01','2026-10-01'],
 ] as const){
  const s=source(text,[],pairBasis),pair=bindRecognitionJointPurchasePeriod(s,pairBasis,b());assert.ok(pair,text);
  assert.deepEqual(pair.map(p=>[p.statistic,p.period.start]),[[stat,base],[stat,current]],text);
  assert.ok(pair.every(isPurchaseWindowComparisonStat));assert.ok(pair.every(p=>!isJointPurchaseCountMean(p)));
  assert.ok(pair.every(p=>p.obligations.some(o=>o.atom.role==='comparison_operand_connector')));
  retireRecognitionExtractionSource(s);assert.equal(isIssuedPurchaseStat(pair[1],s),false);
 }
 for(const q of ['Сравни среднюю сумму покупки за октябрь и за ноябрь 2026','Сравни средний чек за октябрь 2026 или ноябрь 2026',
  'Сравни средний чек за октябрь 2026 и с 1 октября по 10 ноября 2026','Сравни средний чек за октябрь 2026 и за октябрь 2026',
  'Сравни средний чек за октябрь 2026 и за ноябрь 2026 по Сберу','Сравни средний чек за октябрь 2026 и за декабрь 2027',
  'Сравни средние расходы за календарный день за октябрь 2026 и за ноябрь 2026','Сравни «средний чек» за октябрь 2026 и за ноябрь 2026',
  'Сравни средний чек за октябрь 2026 и за ноябрь 2026 и за сентябрь 2026','Сравни средний чек, который был раньше, и за октябрь 2026'])
  assert.equal(bindRecognitionJointPurchasePeriod(source(q,[],pairBasis),pairBasis,b()),null,q);
 const asked='Сравни средний чек за октябрь 2026 и за ноябрь 2026';
 for(const denied of [{...pairBasis,globalScope:'restricted'},{...pairBasis,checkpointHead:'current-other'},
    {...pairBasis,checkpointMac:'c'.repeat(64)}])assert.equal(bindRecognitionJointPurchasePeriod(source(asked,[],denied),denied,b()),null);
 assert.equal(bindRecognitionJointPurchasePeriod(source(asked,[{role:'merchant',name:'средний чек',id:'merchant'}],pairBasis),pairBasis,b()),null);
});

test('unchanged A05-04 separates an open civil operand from a closed pair that still needs statement proof',()=>{
 const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
 const originals=(JSON.parse(bytes.toString()).scenarios as {id:string;links:string[];variant:string;turns:{text:string}[]}[])
  .filter(c=>c.id.startsWith('mean-purchase-comparison-')&&c.links.includes('A05-04'));
 assert.equal(originals.length,4);
 for(const {turns,variant} of originals){
  const text=turns[0]!.text,calendarBound={...pairBasis,asOf:'2027-01-02T09:00:00.000Z'};
  const today=bindRecognitionJointPurchasePeriod(source(text,[],pairBasis),pairBasis,b());
  const afterClose=bindRecognitionJointPurchasePeriod(source(text,[],calendarBound),calendarBound,b());
  assert.equal(!!today,variant==='baseline'||variant==='boundary',variant);
  assert.ok(afterClose?.every(x=>x.statistic==='mean'&&x.node.parameters?.['analysis.metric']==='gross_expenses'),variant);
  if(variant==='boundary')assert.deepEqual(today?.map(x=>x.period),[
   {start:'2025-01-01',end:'2025-02-01'},{start:'2026-10-01',end:'2026-11-01'}]);
  else if(!today)assert.deepEqual(afterClose?.at(-1)?.period,{start:'2026-12-01',end:'2027-01-01'});
 }
});
test('one explicit included gross contribution supports the same money statistic across two complete independent periods',()=>{
 const period=[{start:'2024-01-01',end:'2024-02-01'},{start:'2024-03-01',end:'2024-04-01'}];
 const window=(start:string,end:string)=>({range:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10)},period:{start,end}});
 for(const [text,stat] of [
  ['Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 и за март 2024','sum'],
  ['Сопоставь медианный вклад покупки в расходы до возвратов за март 2024 относительно января 2024','median'],
  ['Сравни средний вклад покупки в расходы до возвратов с 1 по 31 января 2024 и с 1 по 31 марта 2024','mean'],
 ] as const){
  const issuedSource=source(text,[],pairBasis),pair=bindRecognitionJointPurchasePeriod(issuedSource,pairBasis,b());
  assert.ok(pair,text);assert.ok(pair.every(isPurchaseWindowComparisonStat));assert.ok(pair.every(p=>!isJointPurchaseCountMean(p)));
  const plan={...issuedSource.frame,nodes:pair.map(p=>p.node),bindings:[],blocked:[],pruned:[],visibleRoots:pair.map(p=>p.node.id),
   plan:{outputs:pair.map(p=>({ref:p.node.id,output:'result.display'}))}} as unknown as SealedRecognitionPlan;
  for(const [i,p] of pair.entries()){
   assert.equal(p.amountBasis,'included_gross_expense_contribution');
   assert.equal(p.statistic,stat);assert.deepEqual(p.period,period[i]);
   assert.equal(p.node.parameters?.['analysis.metric'],'gross_expenses');
   assert.equal(text.slice(p.obligations.find(x=>x.atom.role==='metric')!.start,p.obligations.find(x=>x.atom.role==='metric')!.end),'в расходы до возвратов');
   const input={...p.node.parameters,...p.node.conditions};
   const query=purchaseStatisticsQuery(p,issuedSource,plan,p.node.id,input,window)?.query;
   assert.equal(query?.metric,'gross_expenses');assert.equal(query.filter.kind,'purchase');
   assert.equal(query.options?.statistic,stat==='sum'?undefined:stat);
   assert.equal(purchaseStatisticsQuery(p,issuedSource,plan,p.node.id,{...input,'analysis.metric':'operation_count'},window),null);
  }
  retireRecognitionExtractionSource(issuedSource);
  assert.equal(isIssuedPurchaseStat(pair[0],issuedSource),false);
 }
});
test('retaining the same purchase measure refuses alternative definitions, unverified scope and mixed statistics',()=>{
 for(const text of [
  'Сравни средний вклад покупки в расходы до возвратов за январь 2024 и медианный вклад покупки в расходы до возвратов за март 2024',
  'Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 и полную сумму покупок за март 2024',
  'Сравни суммарный вклад покупок в расходы после возвратов за январь 2024 и за март 2024',
  'Сравни суммарный вклад покупок в расходы за январь 2024 и за март 2024',
  'Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 и за март 2024 по Т-Банку',
  'Сравни «суммарный вклад покупок в расходы до возвратов» за январь 2024 и за март 2024',
  'Сравни сумму всей операции покупки за январь 2024 и за март 2024',
  'Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 и с 15 января по 1 марта 2024',
  'Сравни средний вклад покупок в расходы до возвратов за январь 2024 и за март 2024',
  'Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 относительно моего прошлого отчёта',
 ]){
  assert.equal(bindRecognitionJointPurchasePeriod(source(text,[],pairBasis),pairBasis,b()),null,text);
 }
 const clean='Сравни суммарный вклад покупок в расходы до возвратов за январь 2024 и за март 2024';
 for(const altered of [{...pairBasis,globalScope:'restricted'},{...pairBasis,checkpointHead:'older-chat-head'},
    {...pairBasis,checkpointMac:'c'.repeat(64)}]){
  assert.equal(bindRecognitionJointPurchasePeriod(source(clean,[],altered),altered,b()),null);
 }
});
