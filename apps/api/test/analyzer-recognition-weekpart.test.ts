import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionWeekpart,isIssuedRecognitionWeekpart,recognitionWeekpartDates,recognitionWeekpartQuery} from '../src/analyzer-recognition-weekpart.ts';
import type {SealedRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'owner',generation:'generation',chatId:'chat',chatEpoch:'epoch',accessRevision:'0',dataRevision:'0',
 globalRevision:0,timezone:'Europe/Moscow',asOf:'2026-12-15T10:00:00.000Z',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const issued=(text:string,context=basis)=>{
 const frame={requestId:'same-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(context)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
 assert.equal(s.status,'issued');return s.source;
};
const window=(start:string,end:string)=>({range:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10)},period:{start,end}});
test('weekpart operands preserve source order, independent evidence, disjoint selectors and actual day counts',()=>{
 for(const [text,days,mode,fr,order] of [
  ['Покажи расходы по будням и выходным за октябрь 2026',[22,9],'total','2026-10-01',['weekdays','weekend']],
  ['Разбей расходы по выходным и будням за октябрь 2026',[9,22],'total','2026-10-01',['weekend','weekdays']],
  ['Сравни расходы в выходные и будни в среднем за день за октябрь 2026',[9,22],'mean','2026-10-01',['weekend','weekdays']],
  ['Покажи средние траты за день по будням и выходным, включая дни без покупок за ноябрь 2026',[21,9],'mean','2026-11-01',['weekdays','weekend']],
  ['Сопоставь средние расходы на календарный день в будни и в выходные с 2 по 5 октября 2026',[2,2],'mean','2026-10-02',['weekdays','weekend']],
  ['Посчитай расходы по будням и выходным в среднем за день с 11 по 11 октября 2026',[0,1],'mean','2026-10-11',['weekdays','weekend']],
 ] as const){
  const s=issued(text),pair=bindRecognitionWeekpart(s,basis,b());assert.ok(pair,text);
  assert.deepEqual(pair.map(p=>p.days),days);assert.deepEqual(pair.map(p=>p.measure),[mode,mode]);
  assert.deepEqual(pair.map(p=>p.part),order);assert.ok(pair.every(p=>p.period.start===fr));
  const plan={...s.frame,nodes:pair.map(p=>p.node),bindings:[],blocked:[],pruned:[],visibleRoots:pair.map(p=>p.node.id),
   plan:{outputs:pair.map(p=>({ref:p.node.id,output:'result.display'}))}} as unknown as SealedRecognitionPlan;
  for(const p of pair){
   const input={...p.node.parameters,...p.node.conditions};
   const actual=recognitionWeekpartQuery(p,s,plan,p.node.id,input,window);assert.ok(actual,text);
   assert.deepEqual(actual.query.filter.weekdays,p.part==='weekdays'?[1,2,3,4,5]:[0,6]);
   assert.equal(recognitionWeekpartQuery(p,s,{...plan,visibleRoots:[p.node.id]},p.node.id,input,window),null);
   assert.equal(recognitionWeekpartQuery(p,s,plan,p.node.id,{...input,bank:'other'},window),null);
   assert.ok(p.obligations.every(o=>o.end>o.start&&text.slice(o.start,o.end)));
  }
  retireRecognitionExtractionSource(s);assert.ok(!isIssuedRecognitionWeekpart(pair[0],s));
 }
 assert.equal(recognitionWeekpartDates({start:'2011-12-29',end:'2012-01-02'},'Pacific/Apia',b()),null);
 assert.deepEqual(recognitionWeekpartDates({start:'2024-02-26',end:'2024-03-04'},'Europe/Moscow',b()),{weekdays:5,weekend:2});
});
test('refuse widened scope, school/holiday calendars, conditional arithmetic, open dates and transaction means',()=>{
 for(const q of ['Покажи расходы по будням и выходным за декабрь 2026','Покажи расходы по будням и выходным за октябрь',
  'Покажи расходы по будням или выходным за октябрь 2026','Расходы по будням и будним дням за октябрь 2026',
  'Расходы по будням и выходным по Т-Банку за октябрь 2026','Средние расходы на покупку по будням и выходным за октябрь 2026',
  'Покажи расходы в рабочие дни и праздники за октябрь 2026','Покажи расходы по будням и выходным, кроме праздничных дней за октябрь 2026',
  'Покажи расходы по будням октября 2026 и выходным ноября 2026','Если расходов по будням больше, чем по выходным, за октябрь переведи деньги',
  'Покажи среднемесячные расходы по будням и выходным за октябрь 2026','Расходы по будням и выходным за октябрь 2026 без такси']){
  assert.equal(bindRecognitionWeekpart(issued(q),basis,b()),null,q);
 }
 const q='Покажи расходы по будням и выходным за октябрь 2026',ctx={...basis,checkpointHead:'known'};
 assert.equal(bindRecognitionWeekpart(issued(q,ctx),ctx,b()),null);
});
