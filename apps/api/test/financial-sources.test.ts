import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFinancialSources,resetFinancialSourceCacheForTests} from '../src/financial-sources.ts';
import {parseFinancialSourceRequest} from '../../../packages/analyzer/src/financial-sources.ts';
const now=()=>new Date('2026-11-17T12:00:00Z');
beforeEach(()=>resetFinancialSourceCacheForTests());
test('CBR key rate reads only a fixed SOAP endpoint, takes the latest nonfuture official record',async()=>{
 let url='',sent:any;const result=await readFinancialSources({kind:'key_rate'},'2026-11-17',async(u,o)=>{url=String(u);sent=o;return new Response('<KeyRateXMLResult><KeyRate><KR><DT>2026-11-16T00:00:00</DT><Rate>14.25</Rate></KR><KR><DT>2026-11-18T00:00:00</DT><Rate>99</Rate></KR></KeyRate></KeyRateXMLResult>');},now);
 assert.equal(url,'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx');assert.equal(sent.method,'POST');assert.equal(sent.redirect,'error');assert.match(sent.body,/<fromDate>/);assert.equal(result.sources[0]!.facts[0]!.value,'14,25% годовых');assert.equal(result.sources[0]!.publishedDate,'2026-11-16');assert.match(result.sources[0]!.url,/cbr.ru/);
});
test('currency conversion preserves decimals and nominal, public cache never includes customer amount',async()=>{
 let calls=0;const fetcher:typeof fetch=async(u)=>{calls++;assert.equal(String(u).includes('123.45'),false);return new Response('<ValCurs Date="17.11.2026"><Valute><CharCode>JPY</CharCode><Nominal>100</Nominal><Value>53,4567</Value></Valute></ValCurs>');};
 const first=await readFinancialSources({kind:'currency',currency:'JPY',amount:'123.45'},'2026-11-17',fetcher,now),second=await readFinancialSources({kind:'currency',currency:'JPY',amount:'100'},'2026-11-17',fetcher,now);assert.equal(first.sources[0]!.facts.at(-1)!.minor,'6599');assert.equal(second.sources[0]!.facts.at(-1)!.minor,'5346');assert.equal(calls,1);
});
test('source unavailable, malformed XML, DTD, unknown currency and future dates never produce guessed facts',async()=>{
 await assert.rejects(readFinancialSources({kind:'key_rate',date:'2026-12-01'},'2026-11-17',async()=>{throw Error('no fetch');},now),/FUTURE_DATE/);
 await assert.rejects(readFinancialSources({kind:'key_rate'},'2026-11-17',async()=>new Response('bad XML'),now),/FORMAT_CHANGED/);
 resetFinancialSourceCacheForTests();await assert.rejects(readFinancialSources({kind:'currency',currency:'USD'},'2026-11-17',async()=>new Response('<!DOCTYPE doc>'),now),/FORMAT_CHANGED/);
 resetFinancialSourceCacheForTests();await assert.rejects(readFinancialSources({kind:'currency',currency:'USD'},'2026-11-17',async()=>new Response('<ValCurs Date="17.11.2026"></ValCurs>'),now),/CURRENCY_UNKNOWN/);
});
test('closed source registry forbids arbitrary URLs, personal searches, unsupported dates and oversized pages',async()=>{
 for(const q of [{kind:'key_rate',url:'http://127.0.0.1'},{kind:'currency',currency:'USD?x=secret'},{kind:'official_guidance',topic:'any query'},{kind:'key_rate',date:'2026-02-30'}])assert.throws(()=>parseFinancialSourceRequest(q));
 await assert.rejects(readFinancialSources({kind:'key_rate'},'2026-11-17',async()=>new Response('a'.repeat(512001)),now),/TOO_LARGE/);
});
test('official guidance verifies a fixed source but does not invent legal applicability or numerical tax rules',async()=>{
 const r=await readFinancialSources({kind:'official_guidance',topic:'tax_deductions'},'2026-11-17',async(u)=>{assert.match(String(u),/^https:\/\/www.nalog.gov.ru\//);return new Response('<!doctype html><html><title>Налоговые вычеты</title><script>bad</script></html>');},now);assert.equal(r.sources[0]!.facts[0]!.value,'Налоговые вычеты');assert.match(r.sources[0]!.notice!,/не подтверждает применимость/);
});

const marketHtml=(row='Вклады физических лиц',short='12,8%',long='11,8%',published='10.11.2026')=>'<html><div>Дата последнего обновления: '+published+'</div><h2>Сентябрь 2026 года</h2><table><tr><td>'+row+'</td><td>'+short+'</td><td>13,8%</td><td>0,0</td><td>-2,5</td><td>'+long+'</td><td>11,4%</td><td>+0,7</td><td>-1,2</td></tr></table><p>Данные по операциям в рублях. Краткосрочные – операции на срок до 1 года; долгосрочные – операции на срок свыше 1 года.</p><p>Ставка по рыночным рублевым ИЖК составила 18,0%, а по льготным – 5,8%.</p><p>Рыночные ИЖК включают кредиты, ставки по которым не субсидируются из средств федерального бюджета.</p></html>';
const index='<a href="/statistics/bank_sector/int_rat/0826/">Август</a><a href="/statistics/bank_sector/int_rat/0926/">Сентябрь</a><a href="/statistics/bank_sector/int_rat/1226/">Будущее</a><a href="https://evil.example/statistics/bank_sector/int_rat/1126/">Чужой</a>';
test('market reference selects latest published month, separates deposit maturities and mortgage market from subsidized rates',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async(u,o)=>{const url=String(u);urls.push(url);assert.equal(o?.redirect,'error');return new Response(url.endsWith('/0926/')?marketHtml():index);};
 const a=await readFinancialSources({kind:'market_reference',product:'deposit'},'2026-11-17',fetcher,now);
 assert.deepEqual(a.sources[0]!.facts.map(f=>f.value),['2026-09','12.8% годовых','11.8% годовых']);
 assert.equal(a.sources[0]!.publishedDate,'2026-11-10');assert.match(a.sources[0]!.notice!,/не предложение банка/);
 await readFinancialSources({kind:'market_reference',product:'deposit'},'2026-11-17',fetcher,now);
 assert.equal(urls.length,2);
 const b=await readFinancialSources({kind:'market_reference',product:'mortgage_market'},'2026-11-17',fetcher,now);
 assert.equal(b.sources[0]!.facts[1]!.value,'18.0% годовых');assert.match(b.sources[0]!.notice!,/не ПСК/);
 assert.ok(urls.every(u=>u==='https://www.cbr.ru/statistics/bank_sector/int_rat/'||u==='https://www.cbr.ru/statistics/bank_sector/int_rat/0926/'));
});
test('market reference fails closed on malformed, stale, future or substituted rates and private parameters',async()=>{
 const request={kind:'market_reference',product:'deposit'};
 assert.throws(()=>parseFinancialSourceRequest({...request,income:'200000'}));
 assert.throws(()=>parseFinancialSourceRequest({...request,url:'https://evil.example/'}));
 const withPage=(page:string):typeof fetch=>async(u)=>new Response(String(u).endsWith('/0926/')?page:index);
 await assert.rejects(readFinancialSources(request,'2026-11-17',withPage(marketHtml('Вклады физических лиц','до 15%')),now),/FORMAT_CHANGED/);
 await assert.rejects(readFinancialSources(request,'2026-11-17',withPage(marketHtml('Вклады физических лиц','12,8%','11,8%','20.11.2026')),now),/DATE_CHANGED/);
 await assert.rejects(readFinancialSources(request,'2027-03-01',async()=>new Response('<a href="/statistics/bank_sector/int_rat/0926/">Сентябрь</a>'),now),/STALE/);
 await assert.rejects(readFinancialSources({kind:'market_reference',product:'mortgage_market'},'2026-11-17',withPage(marketHtml().replace('по рыночным рублевым','по льготным рублевым')),now),/FORMAT_CHANGED/);
});

test('market reference accepts nonbreaking HTML spaces and still rejects different currency',async()=>{
 const request={kind:'market_reference',product:'deposit'};
 const run=(page:string)=>readFinancialSources(request,'2026-11-17',async(u)=>new Response(String(u).endsWith('/0926/')?page:index),now);
 const a=await run(marketHtml().replaceAll(' ','&nbsp;'));
 assert.equal(a.sources[0]!.facts[1]!.value,'12.8% годовых');
 resetFinancialSourceCacheForTests();await assert.rejects(run(marketHtml().replace('операциям в рублях','операциям в долларах')),/FORMAT_CHANGED/);
});

test('program reference never substitutes general market or retail rates',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async(u)=>{urls.push(String(u));return new Response('<title>Семейная ипотека</title><p>6%</p>');};
 const r=await readFinancialSources({kind:'market_reference',product:'mortgage_family'},'2026-11-17',fetcher,now);
 assert.deepEqual(urls,['https://domrfbank.ru/mortgage/programs/family-mortgage/']);
 assert.ok(r.sources[0]!.facts.every(f=>f.unit!=='percent'));
 assert.match(r.sources[0]!.notice!,/не подтверждена/);
 await assert.rejects(readFinancialSources({kind:'market_reference',product:'mortgage_rural'},'2026-11-17',fetcher,now),/UNAVAILABLE/);
});

test('military and military family offers are separate; standard acquisition rate excludes refinance and PСК',async()=>{
 const urls:string[]=[];
 const page=(heading:string,section:string,rate:string,down:string)=>'<h1>'+heading+'</h1><p>Семейная ипотека Ипотечное кредитование</p><p>'+section+': Процентная ставка – '+rate+'% годовых Минимальный первоначальный взнос - от '+down+'% Подробные условия программы</p><p>Рефинансирование: Процентная ставка – от 99% годовых</p><p>ПСК 42%</p>';
 const fetcher:typeof fetch=async(u,o)=>{
  const url=String(u);urls.push(url);assert.equal(o?.redirect,'error');
  if(url.includes('/semeynaya_ipoteka/'))return new Response(page(url.endsWith('pao_promsvyazbank')?'ПАО «Банк ПСБ»':'АО «Банк ДОМ.РФ»','Условия программы',url.endsWith('pao_promsvyazbank')?'от 2,0':'от 6,00','20,1'));
  return new Response(page(url.includes('/vtb/')?'Ипотечное кредитование Банк ВТБ (ПАО)':'Ипотечное кредитование ПАО «Банк ПСБ»','Стандартные условия',url.includes('/vtb/')?'19,00':'от 18,25','5').replace('Подробные условия программы','Подробные условия стандартного кредитования'));
 };
 const a=await readFinancialSources({kind:'market_reference',product:'mortgage_military'},'2026-11-17',fetcher,now);
 assert.deepEqual(a.sources.map(s=>s.facts[0]!.value),['19.00% годовых','от 18.25% годовых']);
 assert.ok(a.sources.every(s=>s.publishedDate===undefined&&s.notice?.includes('средневзвешенная ставка не рассчитана')));
 const b=await readFinancialSources({kind:'market_reference',product:'mortgage_military_family'},'2026-11-17',fetcher,now);
 assert.deepEqual(b.sources.map(s=>s.facts[0]!.value),['от 2.0% годовых','от 6.00% годовых']);
 assert.equal(urls.length,4);assert.ok(urls.every(u=>u.startsWith('https://rosvoenipoteka.ru/prgramms/kreditnie_programmi/')));
 await readFinancialSources({kind:'market_reference',product:'mortgage_military_family'},'2026-11-17',fetcher,now);assert.equal(urls.length,4);
});
test('military offers fail closed on wrong heading or refinancing-only; partial source is labelled',async()=>{
 const request={kind:'market_reference',product:'mortgage_military'};
 const wrong='<h1>Ипотечное кредитование Банк ВТБ</h1><p>Рефинансирование: Процентная ставка – 9% годовых Минимальный первоначальный взнос - от 5%</p>';
 await assert.rejects(readFinancialSources(request,'2026-11-17',async()=>new Response(wrong),now),/UNAVAILABLE/);
 const good='<h1>Ипотечное кредитование Банк ВТБ (ПАО)</h1><p>Стандартные условия: Процентная ставка –19,00% годовых Минимальный первоначальный взнос - от 5% Подробные условия стандартного кредитования</p>';
 const r=await readFinancialSources(request,'2026-11-17',async(u)=>new Response(String(u).includes('/vtb/')?good:wrong),now);
 assert.equal(r.sources.length,1);assert.match(r.sources[0]!.notice!,/часть запрошенной выборки/);
});
test('NIS uses exact year in official contribution table and computes a labelled monthly equivalent',async()=>{
 const table='<h1>Ежегодные взносы</h1><p>Размер ежегодного накопительного взноса</p><table><tr><th>Год</th><th>Сумма взноса, руб.</th></tr><tr><td>2026</td><td>411&nbsp;184,9</td></tr><tr><td>2025</td><td>395 370,1</td></tr></table><table><tr><td>2026</td><td>99999</td><td>99999</td></tr></table>';
 const fetcher:typeof fetch=async(u)=>{assert.equal(String(u),'https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi');return new Response(table);};
 const request={kind:'market_reference',product:'nis_contribution'};
 const r=await readFinancialSources(request,'2026-11-17',fetcher,now);
 assert.equal(r.sources[0]!.facts[1]!.minor,'41118490');assert.equal(r.sources[0]!.facts[2]!.minor,'3426541');assert.match(r.sources[0]!.notice!,/не является гарантированным платежом/);
 await assert.rejects(readFinancialSources(request,'2027-01-01',fetcher,now),/UNAVAILABLE/);
});
