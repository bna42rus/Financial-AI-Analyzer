import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { extractRecognitionEvidence } from '../src/analyzer-recognition-extraction.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { dailyLedgerExecutionKey, dailyLedgerParameter, dailyRecognitionQuery, recognitionDailyMeanCores,
  verifiedDailyMeanDisplay } from '../src/analyzer-recognition-ledger-daily.ts';

const budget = () => recognitionWorkBudget(1000, () => 0);
const extract = (text: string) => extractRecognitionEvidence(text, {basisDigest:'x',entities:[],complete:true},'x',budget());
const cores = (s: string) => recognitionDailyMeanCores(extract(s),budget());

test('derive the same calendar-denominator obligations from several phrasings using actual lexical spans',()=>{
 const rows = [
   ['Сколько трачу за день, включая дни без операций, за октябрь 2026','трачу','за день, включая дни без операций','за октябрь 2026'],
   ['Посчитай средние траты за день с учетом дней без операций за ноябрь 2026','траты','за день с учетом дней без операций','за ноябрь 2026'],
   ['Рассчитай средние расходы на календарный день по всем календарным дням с 1 по 10 октября 2026','расходы','на календарный день по всем календарным дням','с 1 по 10 октября 2026'],
   ['Расходы в среднем за календарный день в сентябре 2022','Расходы','за календарный день','в сентябре 2022'],
   ['Подсчитай средние траты в день за август 2022','траты','в день','за август 2022'],
 ];
 for(const [text,metric,denominator,tail] of rows){
   const match=cores(text!);
   assert.equal(match.length,1,text);
   const item=match[0]!;
   assert.equal(text!.slice(item.metric.start,item.metric.end),metric);
   assert.equal(text!.slice(item.denominator.start,item.denominator.end),denominator);
   assert.equal(text!.slice(item.core.end).trim(),tail);
 }
});

test('never conflate selected calendar days with average transaction, day groups, ratios or scoped controls',()=>{
 for(const bad of [
  'Средние расходы на операцию за октябрь 2026',
  'Покажи расходы по дням за октябрь 2026',
  'Сколько трачу за день по категориям за октябрь 2026',
  'Сколько трачу за день, не включая дни без операций, за октябрь 2026',
  'Средние доходы за календарный день за октябрь 2026',
  'Сколько трачу за день за октябрь 2026',
  'Средние расходы за календарный день\u202e за октябрь 2026',
  'Средние расходы за «календарный день» за октябрь 2026',
  'Не считай средние расходы за календарный день за октябрь 2026'
 ])assert.deepEqual(cores(bad),[],bad);
 // Unknown remainder is NEVER included in the certified head. The existing
 // common period consumer must refuse it rather than strip or ignore it.
 const raw='Средние расходы за календарный день без возвратов за октябрь 2026', prefix=cores(raw)[0]!;
 assert.equal(raw.slice(prefix.core.end).trim(),'без возвратов за октябрь 2026');
});

const range={from:'2026-10-01',through:'2026-10-31'},period={start:'2026-10-01',end:'2026-11-01'};
const canonicalRequest={ 'analysis.metric':'expenses',[dailyLedgerParameter]:true,rows:{field:'period',op:'eq',value:period}};
const originalQuery=readCapability.parse({name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:range});
test('mean forces the registered boolean and uses the same canonical period conversion',()=>{
 const query=dailyRecognitionQuery(canonicalRequest,input=>{
  assert.deepEqual(input,{'analysis.metric':'expenses',rows:canonicalRequest.rows});
  return {range,period,query:originalQuery};
 });
 assert.equal(dailyLedgerExecutionKey,'exec:compute:report:mean');
 assert.deepEqual(query?.query.options,{analysisMode:'calendar_daily_mean',statistic:'mean'});
 assert.deepEqual(query?.range,range);
 assert.equal(dailyRecognitionQuery({...canonicalRequest,[dailyLedgerParameter]:false},()=>{throw Error('must not construct query');}),null);
 assert.equal(dailyRecognitionQuery({...canonicalRequest,'analysis.grouping':'time'},()=>{throw Error('grouping must not be added');}),null);
 assert.equal(dailyRecognitionQuery(canonicalRequest,()=>null),null);
});

test('trusted display preserves the known mean, distinct period sum, denominator and warning',()=>{
 const query=dailyRecognitionQuery(canonicalRequest,()=>({range,period,query:originalQuery}))!.query;
 const answer={ query, result:{totals:{expenses:'610000'}},
  analysis:{analysisMode:'calendar_daily_mean',statistic:'mean',unit:'money',value:'19677',sum:'610000',calendarDays:31,
   mean:'122000',median:null,minimum:'1000',maximum:'450000',
   notes:['Полнота выписок не подтверждена']}} as Answer;
 assert.deepEqual(verifiedDailyMeanDisplay(answer,range),{query,analysis:{...answer.analysis,mean:null,median:null,minimum:null,maximum:null}});
 assert.equal(verifiedDailyMeanDisplay({...answer,analysis:{...answer.analysis!,sum:'19677'}},range),null);
 assert.equal(verifiedDailyMeanDisplay({...answer,analysis:{...answer.analysis!,calendarDays:0}},range),null);
 assert.equal(verifiedDailyMeanDisplay({...answer,query:{...query,grouping:'time'}},range),null);
});

test('shared calendar dates retain explicit month and year, leap days, and endpoint inclusivity',async()=>{
 const {recognitionCivilRangeCandidates}=await import('../src/analyzer-recognition-civil-range.ts');
 const from=(text:string)=>recognitionCivilRangeCandidates(extract(text),budget(),0,text.length);
 for(const [text,start,end] of [
  ['с 1 по 10 октября 2026','2026-10-01','2026-10-11'],
  ['с 10 по 10 ноября 2026','2026-11-10','2026-11-11'],
  ['со 2 по 29 февраля 2024 года','2024-02-02','2024-03-01'],
  ['с 28 февраля по 2 марта 2024','2024-02-28','2024-03-03'],
  ['с 1 до 10 октября 2026 не включая','2026-10-01','2026-10-10'],
  ['с 1 до 10 октября 2026 включительно','2026-10-01','2026-10-11'],
 ]){
  assert.deepEqual(from(text!),[{start:0,end:text!.length,period:{start,end}}],text);
 }
 for(const bad of [
  'с 30 по 31 февраля 2024','с 10 по 10 ноября','с 12 по 1 ноября 2026',
  'с 31 декабря по 2 января 2026','с 1 до 10 октября 2026','с 1 по 10 октября 2026 не включая',
 ])assert.deepEqual(from(bad),[],bad);
});

test('one issued source proves full ledger mean and refuses a forged period, leftover condition or sum rewrite',async()=>{
 const {issueRecognitionExtractionSource}=await import('../src/analyzer-recognition-extraction-source.ts');
 const {bindRecognitionLedgerQuery,verifyRecognitionLedgerCandidate}=await import('../src/analyzer-recognition-ledger-binding.ts');
 const {recognitionWire,recognitionDigest}=await import('../src/analyzer-recognition-wire.ts');
 const basis={ownerId:'owner',generation:'gen',chatId:'chat',chatEpoch:'epoch',dataRevision:'0',accessRevision:'0',globalRevision:0,
  asOf:'2026-12-18T18:00:00Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
 const text='Сколько трачу за день, включая дни без операций, за октябрь 2026';
 const source=(t:string)=>{
  const basisDigest=recognitionDigest(basis);
  const x=issueRecognitionExtractionSource({requestId:'test',sourceDigest:recognitionDigest(t),basisDigest},t,
    {basisDigest,complete:true,entities:[]},budget());
  assert.equal(x.status,'issued');return x.source;
 };
 const proof=bindRecognitionLedgerQuery(source(text),basis,budget());
 assert.equal(proof.status,'proven', JSON.stringify(proof));
 assert.equal(proof.node.operation,'mean');
 assert.deepEqual(proof.node.parameters,{'analysis.metric':'expenses',[dailyLedgerParameter]:true});
 assert.deepEqual(proof.node.requestedOutputs,[recognitionResultKey]);
 assert.deepEqual(proof.node.conditions,{rows:{field:'period',op:'eq',value:{start:'2026-10-01',end:'2026-11-01'}}});
 assert.ok(proof.obligations.some(row=>row.id==='daily-denominator'));
 assert.equal(verifyRecognitionLedgerCandidate(proof,{...proof.expectedTask,operation:'sum'},budget()),false);
 assert.equal(verifyRecognitionLedgerCandidate(proof,{...proof.expectedTask,conditions:{rows:{field:'period',op:'eq',value:{start:'2026-11-01',end:'2026-12-01'}}}},budget()),false);
 for(const t of [text+' только Т-Банк',text.replace('включая','исключая'),text.replace('октябрь','декабрь')])
  assert.equal(bindRecognitionLedgerQuery(source(t),basis,budget()).status,'unresolved',t);
});

test('C10 daily display rejects wrong provenance, detached analysis, inflated denominator, and unsafe controls',async()=>{
 const {dailyLedgerDisplayLocator,recognitionLedgerDailyMetadata}=await import('../src/analyzer-recognition-ledger-daily.ts');
 const {verifiesRecognitionDisplayMetadata}=await import('../src/analyzer-recognition-display-policy.ts');
 const {recognitionDigest}=await import('../src/analyzer-recognition-wire.ts');
 const query=dailyRecognitionQuery(canonicalRequest,()=>({range,period,query:originalQuery}))!.query;
 const analysis={version:'cashneuro-analysis/1',analysisMode:'calendar_daily_mean',statistic:'mean',unit:'money',
   value:'19677',sum:'610000',count:5,mean:null,median:null,minimum:null,maximum:null,calendarDays:31,
   notes:['Полнота выписок не подтверждена.']} as const;
 const value = structuredClone({query,analysis});
 const provenance={locator:dailyLedgerDisplayLocator,owner:'ledger',scope:'known_workspace_accounts',
   source:'workspace_ledger',flow:'daily_rate',unit:'RUB',encoding:'minor_integer_string',metric:'expenses',period,
   queryDigest:recognitionDigest(query)};
 type Output=Parameters<typeof recognitionLedgerDailyMetadata>[0];
 const output={key:recognitionResultKey,fact:{quality:'partial',type:'display_result',role:'display',
   referenceEligible:false,producer:'daily',output:recognitionResultKey,basisDigest:'b',value,provenance}} as unknown as Output;
 const display=recognitionLedgerDailyMetadata(output);
 assert.ok(display);
 const answer={text:'synthetic fixture',mode:'deterministic',registryVersion:'x',...display} as const;
 const execution={status:'partial',outputs:[{id:'daily',status:'partial',outputs:[output]}]} as unknown as
   Parameters<typeof verifiesRecognitionDisplayMetadata>[1];
 assert.equal(verifiesRecognitionDisplayMetadata(answer,execution),true);
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,analysis:{...answer.analysis,calendarDays:30}},execution),false);
 assert.equal(verifiesRecognitionDisplayMetadata({...answer,result:{} as Answer['result']},execution),false);
 for(const p of [{...provenance,owner:'loan'},{...provenance,locator:'native_result'},{...provenance,queryDigest:'changed'}]){
  assert.equal(recognitionLedgerDailyMetadata({...output,fact:{...output.fact,provenance:p}} as unknown as Output),null);
 }
 for(const changed of [{calendarDays:30},{value:'19678'},{value:'-19677'},{sum:'615000'},
    {mean:'122000'},{minimum:'1'},{maximum:'610000'}]){
  const malformed={...output,fact:{...output.fact,value:{...value,analysis:{...analysis,...changed}}}} as unknown as Output;
  assert.equal(recognitionLedgerDailyMetadata(malformed),null);
 }
 // Verify positive and negative half-kopeck ties on actual closed 2-day projection.
 const twoPeriod={...period,end:'2026-10-03'};
 const twoQuery={...query,filter:{from:period.start,through:'2026-10-02'}};
 for(const sign of ['', '-']){
  const valid={...output,fact:{...output.fact,
    provenance:{...provenance,period:twoPeriod,queryDigest:recognitionDigest(twoQuery)},
    value:{...value,query:twoQuery,analysis:{...analysis,calendarDays:2,sum:sign+'3',value:sign+'2'}}}} as unknown as Output;
  assert.ok(recognitionLedgerDailyMetadata(valid));
 }

});

test('each denominator day has a real IANA civil-date witness, including interior skipped dates and DST',async()=>{
 const {proveRecognitionDailyCalendarDays:days}=await import('../src/analyzer-recognition-ledger-daily.ts');
 const dateLine={start:'2011-12-29',end:'2012-01-02'};
 assert.equal(days(dateLine,'Pacific/Apia',budget()),null,'2011-12-30 is missing although both endpoints exist');
 assert.equal(days(dateLine,'Europe/Moscow',budget()),4,'same date labels exist in a different zone');
 assert.equal(days({start:'2011-12-31',end:'2012-01-02'},'Pacific/Apia',budget()),2);
 assert.equal(days({start:'2026-03-07',end:'2026-03-10'},'America/New_York',budget()),3,'23-hour day counts once');
 assert.equal(days({start:'2026-10-31',end:'2026-11-03'},'America/New_York',budget()),3,'25-hour day counts once');
 assert.equal(days({start:'2020-11-01',end:'2020-11-03'},'America/Havana',budget()),2,'repeated local midnight does not repeat a date');
 assert.equal(days({start:'2024-02-28',end:'2024-03-02'},'Pacific/Kiritimati',budget()),3,'leap day in UTC+14');
 assert.equal(days(dateLine,'+14:00',budget()),null,'numeric offset is not a named zone');
 assert.equal(days({start:'2023-02-29',end:'2023-03-01'},'UTC',budget()),null);
 assert.equal(days({start:'2023-03-02',end:'2023-03-01'},'UTC',budget()),null);
 assert.throws(()=>days(dateLine,'Europe/Moscow',recognitionWorkBudget(1000,()=>0,1)),/ANALYZER_WORK_LIMIT/);
});

test('arithmetically consistent authenticated daily outputs cannot replay a skipped civil-date denominator',async()=>{
 const {currentRecognitionDailyCalendar:current,recognitionLedgerDailyMetadata,dailyLedgerDisplayLocator}=
  await import('../src/analyzer-recognition-ledger-daily.ts');
 const {recognitionDigest}=await import('../src/analyzer-recognition-wire.ts');
 const period={start:'2011-12-29',end:'2012-01-02'};
 const query=readCapability.parse({name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',
   filter:{from:'2011-12-29',through:'2012-01-01'},options:{analysisMode:'calendar_daily_mean',statistic:'mean'}});
 const provenance={locator:dailyLedgerDisplayLocator,owner:'ledger',scope:'known_workspace_accounts',
   source:'workspace_ledger',flow:'daily_rate',unit:'RUB',encoding:'minor_integer_string',metric:'expenses',period,
   queryDigest:recognitionDigest(query)};
 for(const quality of ['exact','partial'] as const){
  const analysis={version:'cashneuro-analysis/1',analysisMode:'calendar_daily_mean',statistic:'mean',unit:'money',
   value:'100',sum:'400',count:1,mean:null,median:null,minimum:null,maximum:null,calendarDays:4,
   notes:quality==='partial'?['Полнота выписок не подтверждена.']:[]};
  const output={key:recognitionResultKey,fact:{quality,type:'display_result',role:'display',
    referenceEligible:false,producer:'daily',output:recognitionResultKey,basisDigest:'b',value:{query,analysis},provenance}} as
      unknown as Parameters<typeof recognitionLedgerDailyMetadata>[0];
  assert.ok(recognitionLedgerDailyMetadata(output),'legacy arithmetic and visible shape alone would accept this');
  const execution={outputs:[{outputs:[output]}]} as unknown as Parameters<typeof current>[0];
  assert.equal(current(execution,'Europe/Moscow'),true);
  assert.equal(current(execution,'Pacific/Apia'),false);
 }
 assert.equal(current(null,'Pacific/Apia'),true,'other routes require no daily proof');
});
