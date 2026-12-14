import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {rootCertificates} from 'node:tls';
import {readAnalyzerFinancialSources,readFinancialSources,resetFinancialSourceCacheForTests,createPublicFinancialFetch,pinnedBankCertificate} from '../src/financial-sources.ts';
import {bankOfferBanks,bankOfferDirectory,bankOfferPage} from '../../../packages/analyzer/src/bank-offer-directory.ts';
import {bankOfferQuestion} from '../../../packages/analyzer/src/next/local-source.ts';
import {PublicSourceCache} from '../src/public-source-cache.ts';
import {parseFinancialSourceRequest} from '../../../packages/analyzer/src/financial-sources.ts';
import {applyPublicBankScenario,publicBankScenarioSelection} from '../../../packages/analyzer/src/next/public-bank-scenario.ts';
const now=()=>new Date('2026-11-17T12:00:00Z');
beforeEach(()=>resetFinancialSourceCacheForTests());
test('additional bank CA is a narrow fallback after an observed chain error',async()=>{
 const chain=Object.assign(new Error('chain'),{code:'SELF_SIGNED_CERT_IN_CHAIN'});
 const failure=new Error('fetch failed',{cause:chain});
 const calls:string[]=[];
 const normal:typeof fetch=async()=>{throw failure;};
 const fallback=createPublicFinancialFetch(normal,async(url,init)=>{
  calls.push(url.hostname);assert.equal(init.redirect,'error');return new Response('ok');
 });
 const approved=['sber','domrf','alfa','bspb','mkb','mts','psb','sovcom','tbank','uralsib','rshb'] as const;
 const allowed=approved.map(bank=>bankOfferPage(bank,'secondary_mortgage')!.url);
 for(const url of allowed){
  assert.equal(await (await fallback(url,{redirect:'error'})).text(),'ok');
 }
 const sber=allowed[0]!;
 for(const url of ['https://www.cbr.ru/','https://github.com/','https://www.vtb.ru/',
  'https://www.sberbank.ru.evil.test/','http://www.sberbank.ru/',
  'https://www.sberbank.ru:8443/','https://user@www.sberbank.ru/',
  'https://www.sberbank.ru/',sber+'&unknown=1',sber+'#fragment',
  'https://alfabank.ru/','https://www.gazprombank.ru/personal/mortgage/']){
  await assert.rejects(fallback(url,{redirect:'error'}),e=>e===failure);
 }
 for(const init of [{method:'POST',redirect:'error'},{redirect:'follow'},
  {redirect:'error',headers:{Authorization:'secret'}},{redirect:'error',headers:{Cookie:'secret'}},
  {redirect:'error',credentials:'include'},{redirect:'error',signal:AbortSignal.abort()}] as RequestInit[]){
  await assert.rejects(fallback(sber,init),e=>e===failure);
 }
 assert.deepEqual(calls,allowed.map(url=>new URL(url).hostname));
 const issuer=Object.assign(new Error('issuer'),{code:'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'});
 const nested=createPublicFinancialFetch(async()=>{throw new Error('fetch',{cause:new AggregateError([issuer])});},
  async(url)=>{assert.equal(url.hostname,'www.rshb.ru');return new Response('verified retry');});
 assert.equal(await (await nested(allowed.at(-1)!,{redirect:'error'})).text(),'verified retry');
 for(const code of ['CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID','DEPTH_ZERO_SELF_SIGNED_CERT']){
  const invalid=Object.assign(new Error('invalid'),{code});
  const noRetry=createPublicFinancialFetch(async()=>{throw invalid;},async()=>{assert.fail('unexpected fallback');});
  await assert.rejects(noRetry(sber,{redirect:'error'}),e=>e===invalid);
 }
 const dns=Object.assign(new Error('dns'),{code:'EAI_AGAIN'});
 const noRetry=createPublicFinancialFetch(async()=>{throw dns;},async()=>{assert.fail('unexpected fallback');});
 await assert.rejects(noRetry(sber,{redirect:'error'}),e=>e===dns);
 const good=createPublicFinancialFetch(async()=>new Response('normal'),async()=>{assert.fail('unexpected fallback');});
 assert.equal(await (await good(sber,{redirect:'error'})).text(),'normal');
 assert.throws(()=>pinnedBankCertificate(rootCertificates[0]!),/FINANCIAL_SOURCE_BANK_CA_UNTRUSTED/);
 assert.throws(()=>pinnedBankCertificate('invalid certificate'),/FINANCIAL_SOURCE_BANK_CA_UNTRUSTED/);
});
test('a dated applicable tariff can drive a scenario, but a cached or advertised rate cannot',async()=>{
 const request={kind:'bank_offers',banks:['vtb'],product:'deposit'} as const;
 const selection={request:{...request,banks:[...request.banks]},amountMinor:'10000000',months:3};
 const title='<h1>ВТБ-Вклад в рублях до 18% годовых</h1>';
 const cells=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const tariff='<table><caption>Действующие тарифы</caption>'+cells('th',['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по'])+
  cells('td',['От 100000 до 200000','3','12','Нет','Для всех клиентов; без комиссий, пополнения и частичного снятия','2026-11-16','2026-11-30'])+'</table>';
 let html=title+tariff,calls=0;
 const fetcher:typeof fetch=async (url,options)=>{
  assert.equal(String(url),'https://www.vtb.ru/personal/vklady-i-scheta/vtb-vklad-r/');
  assert.equal(options?.body,undefined);
  calls++;
  return new Response(html);
 };
 const date='2026-11-17',published=await readFinancialSources(request,date,fetcher,now);
 const application=applyPublicBankScenario(selection,published,date);
 assert.equal(application.kind==='calculation'&&application.result.kind==='deposit'&&application.result.endingMinor,'10300000');
 assert.equal(applyPublicBankScenario({...selection,months:2},published,date).kind,'missing');
 assert.equal(applyPublicBankScenario({...selection,amountMinor:'9999999'},published,date).kind,'missing');
 const question='Рассчитай вклад ВТБ 100000 рублей на 3 месяца по официальному тарифу';
 const subject={kind:'bank_offer_scenario',bank:'vtb',product:'deposit',amountQuote:'100000 рублей',termQuote:'на 3 месяца'} as const;
 assert.equal(applyPublicBankScenario(publicBankScenarioSelection(subject,question+' с капитализацией'),published,date).kind,'missing');
 assert.throws(()=>publicBankScenarioSelection(subject,question.replace('100000 рублей','до 100000 рублей')),/TASK_EVIDENCE_MISSING/);
 html=title+'<template>'+tariff+'</template>';
 const fresh=await readFinancialSources(request,date,fetcher,now,true);
 assert.equal(calls,2);
 assert.equal(applyPublicBankScenario(selection,fresh,date).kind,'missing');
});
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

const marketHtml=(row='Вклады физических лиц',short='12,8%',long='11,8%',published='10.11.2026')=>'<html><div>Дата последнего обновления: '+published+'</div><h2>Сентябрь 2026 года</h2><table><tr><th></th><th>Краткосрочные</th><th>Долгосрочные</th></tr><tr><th></th><th>Прирост за период, п.п.</th><th>Прирост за период, п.п.</th></tr><tr><th></th><th>Сентябрь 2026</th><th>Ср. значение за предыдущие 12 мес.</th><th>м/м</th><th>г/г</th><th>Сентябрь 2026</th><th>Ср. значение за предыдущие 12 мес.</th><th>м/м</th><th>г/г</th></tr><tr><td>'+row+'</td><td>'+short+'</td><td>13,8%</td><td>0,0</td><td>-2,5</td><td>'+long+'</td><td>11,4%</td><td>+0,7</td><td>-1,2</td></tr></table><p>Данные по операциям в рублях. Краткосрочные – операции на срок до 1 года; долгосрочные – операции на срок свыше 1 года.</p><p>Ставка по рыночным рублевым ИЖК составила 18,0%, а по льготным – 5,8%.</p><p>Рыночные ИЖК включают кредиты, ставки по которым не субсидируются из средств федерального бюджета.</p></html>';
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

const familyFixture='<h1>В программу «Семейная ипотека» внесены изменения</h1><p>24 сентября 2026</p><p>Уточняется, что на всей территории Российской Федерации (за исключением четырех столичных регионов) будут действовать следующие условия:</p>'+[
 [2,10,'пятью и более детьми'],[4,10,'четырьмя детьми'],[6,10,'тремя детьми'],[8,8,'двумя детьми'],[10,6,'одним ребенком']
].map(([rate,cap,child])=>'<p>'+rate+'% годовых, '+cap+' млн руб. максимальная сумма кредита – для семей с '+child+', '+(child==='одним ребенком'?'не достигшим 7 лет':'где хотя бы один ребенок не достиг 7 лет')+' на момент заключения договора;</p>').join('')+'<p>Для столичных регионов, включая Москву, Санкт-Петербург, Московскую и Ленинградскую области, устанавливаются такие условия:</p>'+[
 [4,18,'пятью и более детьми'],[6,18,'четырьмя детьми'],[8,18,'тремя детьми'],[10,15,'двумя детьми'],[12,12,'одним ребенком']
].map(([rate,cap,child])=>'<p>'+rate+'% годовых, '+cap+' млн руб. максимальная сумма кредита – для семей с '+child+', '+(child==='одним ребенком'?'не достигшим 7 лет':'где хотя бы один ребенок не достиг 7 лет')+' на момент заключения договора;</p>').join('')+'<p>При этом ставка по льготному кредиту на строительство частного дома или его завершение останется 6%. Помимо этого, вводится максимальный срок субсидирования льготного ипотечного кредита – до 15 лет.</p><p>Указанные изменения начнут действовать на новые договоры, выданные с 1 октября 2026 года.</p>';
const cbrFamilyFixture='<h1>Семейная ипотека на срок свыше 15 лет</h1><p>9 октября 2026 года</p><p>период государственного субсидирования ставки теперь ограничен 15 годами</p><p>ставка может быть увеличена не более чем на 4 процентных пункта, но не выше ключевой ставки на тот момент плюс 3 процентных пункта</p>';
test('family mortgage reference separates dated nominal rule rows by geography and child count, never calls them weighted averages',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async(u)=>{urls.push(String(u));return new Response(String(u).includes('cbr.ru')?cbrFamilyFixture:familyFixture);};
 const r=await readFinancialSources({kind:'market_reference',product:'mortgage_family'},'2026-11-17',fetcher,now);
 assert.equal(urls.length,2);assert.equal(r.sources.length,2);
 const f=r.sources[0]!.facts;
 assert.equal(f.find(v=>v.label==='Другие регионы, 2 детей — номинальная ставка по шкале')?.value,'8% годовых');
 assert.equal(f.find(v=>v.label==='Москва, МО, Санкт-Петербург, ЛО, 2 детей — номинальная ставка по шкале')?.value,'10% годовых');
 assert.equal(f.find(v=>v.label==='Москва, МО, Санкт-Петербург, ЛО, 2 детей — максимальная льготная сумма')?.minor,'1500000000');
 assert.match(r.sources[0]!.notice!,/не средневзвешенная ставка/);assert.equal(r.sources[0]!.publishedDate,'2026-09-24');
 await assert.rejects(readFinancialSources({kind:'market_reference',product:'mortgage_rural'},'2026-11-17',fetcher,now),/UNAVAILABLE/);
});
test('family mortgage references reject malformed schedule, duplicate rows and dates before effective date',async()=>{
 const request={kind:'market_reference',product:'mortgage_family'};
 await assert.rejects(readFinancialSources(request,'2026-09-30',async()=>new Response(familyFixture),now),/DATE_CHANGED/);
 await assert.rejects(readFinancialSources(request,'2026-11-17',async()=>new Response(familyFixture.replace('двумя детьми','тремя детьми')),now),/FORMAT_CHANGED/);
 await assert.rejects(readFinancialSources(request,'2026-11-17',async()=>new Response('<title>Семейная ипотека 6%</title>'),now),/DATE_CHANGED/);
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

test('bank product source reads only pinned public endpoints and labels headline maximum, nominal range and PSK separately',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async(u,o)=>{
  const url=String(u);urls.push(url);assert.equal(o?.redirect,'error');
  return new Response(url.includes('sberbank.ru')?'<title>Вклад Сбер</title><h1>СберВклад</h1><p>до&nbsp;13,5% годовых</p><h2>Другие продукты</h2><p>до 90% годовых</p>':url.includes('vtb.ru')?'<h1>ВТБ-Вклад в рублях</h1><p>до 14% годовых</p>':'<h1>Вклады</h1><h2>Каталог</h2><p>до 99% годовых</p>');
 };
 const r=await readFinancialSources({kind:'bank_offers',product:'deposit',banks:['sber','vtb','domrf']},'2026-11-17',fetcher,now);
 assert.equal(r.sources.length,3);assert.equal(r.sources.find(s=>s.url.includes('sberbank'))?.facts[1]?.value,'до 13.5% годовых');assert.equal(r.sources.find(s=>s.url.includes('vtb.ru'))?.facts[1]?.value,'до 14% годовых');assert.equal(r.sources.find(s=>s.url.includes('domrf'))?.facts.length,1);
 assert.ok(r.sources.filter(s=>!s.url.includes('domrf')).every(s=>s.notice?.includes('не является минимальной гарантированной ставкой')));
 assert.equal(r.sources.find(s=>s.url.includes('domrf'))?.facts[0]?.label,'Проверенный заголовок каталога');
 assert.equal(urls.length,3);const again=await readFinancialSources({kind:'bank_offers',product:'deposit',banks:['vtb','domrf','sber']},'2026-11-17',fetcher,now);assert.equal(urls.length,3);
 assert.deepEqual(again.sources,r.sources);
 const subset=await readFinancialSources({kind:'bank_offers',product:'deposit',banks:['vtb']},'2026-11-17',fetcher,now);assert.equal(urls.length,3);assert.equal(subset.sources[0]!.id,'s1');assert.equal(subset.sources[0]!.facts[1]!.value,'до 14% годовых');
 const credit=await readFinancialSources({kind:'bank_offers',product:'cash_credit',banks:['vtb']},'2026-11-17',async()=>new Response('<h1>Кредит наличными</h1><p>Полная стоимость кредита (ПСК) – 19,900%-55,400% годовых, ставка 9,6%-40,9% годовых с услугой «Максимум выгоды»(МВ).</p>'),now);
 assert.equal(credit.sources[0]!.facts[1]!.value,'19.900–55.400% годовых');assert.match(credit.sources[0]!.facts[2]!.label,/Максимум выгоды/);assert.equal(credit.sources[0]!.facts[2]!.value,'9.6–40.9% годовых');
});
test('bank source fails closed for an unrelated page, blocked request, ambiguous rate, private params or unregistered bank',async()=>{
 const request={kind:'bank_offers',product:'secondary_mortgage',banks:['sber','vtb']};
 const r=await readFinancialSources(request,'2026-11-17',async(u)=>{if(String(u).includes('sberbank'))throw Error('blocked');return new Response('<h1>Семейная ипотека</h1><p>Ставка 6%</p>');},now);
 assert.ok(r.sources.every(s=>s.facts.length===1&&s.facts[0]!.label==='Статус проверки'));assert.ok(r.sources.every(s=>s.url.startsWith('https://')));
 for(const patch of [{banks:['unknown']},{banks:['vtb','vtb']},{amount:'500000'},{url:'http://127.0.0.1'},{product:'mortgage_family'}])assert.throws(()=>parseFinancialSourceRequest({...request,...patch}));
 const ambiguous=await readFinancialSources({kind:'bank_offers',product:'cash_credit',banks:['vtb']},'2026-11-17',async()=>new Response('<h1>Кредит наличными</h1><p>Полная стоимость кредита (ПСК) – 10%-20% годовых. Полная стоимость кредита (ПСК) – 30%-50% годовых.</p>'),now);
 assert.equal(ambiguous.sources[0]!.facts.length,1);
});

test('official currency rejects duplicate codes, duplicate amounts, zero rates and obsolete records',async()=>{
 const valid='<Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Value>90,12</Value></Valute>';
 const wrap=(rows:string,date='17.11.2026')=>'<ValCurs Date="'+date+'">'+rows+'</ValCurs>';
 for(const [xml,code] of [
  [wrap(valid+valid.replace('90,12','99,12')),'FORMAT_CHANGED'],
  [wrap(valid.replace('</Value>','</Value><Value>91</Value>')),'FORMAT_CHANGED'],
  [wrap(valid.replace('90,12','0')),'FORMAT_CHANGED'],
  [wrap(valid,'01.10.2026'),'STALE'],
  [wrap(valid,'18.11.2026'),'DATE_CHANGED'],
 ]){
  resetFinancialSourceCacheForTests();
  await assert.rejects(readFinancialSources({kind:'currency',currency:'USD'},'2026-11-17',async()=>new Response(xml),now),new RegExp(code!));
 }
 resetFinancialSourceCacheForTests();
 const old=await readFinancialSources({kind:'currency',currency:'USD',date:'2026-11-16'},'2026-11-17',async()=>new Response(wrap(valid,'13.11.2026')),now);
 assert.equal(old.sources[0]!.publishedDate,'2026-11-13');
});
test('key rate records reject contradictory same-day quotes, malformed rows and stale data',async()=>{
 const row=(date:string,rate:string)=>'<KR><DT>'+date+'</DT><Rate>'+rate+'</Rate></KR>';
 for(const [xml,code] of [
  [row('2026-11-16','14.25')+row('2026-11-16','15.25'),'FORMAT_CHANGED'],
  [row('2026-11-16','14.25')+row('2026-11-17','invalid'),'FORMAT_CHANGED'],
  [row('2026-08-01','14.25'),'STALE'],
  [row('2026-11-16','14.25')+row('2026-11-31','15'),'FORMAT_CHANGED'],
 ]){
  resetFinancialSourceCacheForTests();
  await assert.rejects(readFinancialSources({kind:'key_rate'},'2026-11-17',async()=>new Response(xml),now),new RegExp(code!));
 }
 resetFinancialSourceCacheForTests();
 const r=await readFinancialSources({kind:'key_rate'},'2026-11-17',async()=>new Response(row('2026-11-16','14.25')+row('2026-11-16','14,2500')),now);
 assert.equal(r.sources[0]!.publishedDate,'2026-11-16');
 assert.ok(r.sources[0]!.facts[0]!.value.startsWith('14,25'));
});
test('current date is checked even when an explicit historical source date is supplied',async()=>{
 let calls=0;
 await assert.rejects(readFinancialSources({kind:'key_rate',date:'2026-11-16'},'2026-11-31',async()=>{calls++;return new Response('');},now));
 assert.equal(calls,0);
});

test('market table proves current-month columns, group order, publication date and visible rows',async()=>{
 const request={kind:'market_reference',product:'deposit'};
 const index='<a href="/statistics/bank_sector/int_rat/0926/">Сентябрь</a>';
 for(const html of [
  marketHtml().replace('<th>Краткосрочные</th><th>Долгосрочные</th>','<th>Долгосрочные</th><th>Краткосрочные</th>'),
  marketHtml().replace('<th>Сентябрь 2026</th><th>Ср. значение за предыдущие 12 мес.</th>','<th>Ср. значение за предыдущие 12 мес.</th><th>Сентябрь 2026</th>'),
  marketHtml().replace(/<table>[\s\S]*?<\/table>/u,s=>'<!--'+s+'-->'),
  marketHtml().replace('</html>','<div>Дата последнего обновления: 11.11.2026</div></html>'),
 ]){
  resetFinancialSourceCacheForTests();
  await assert.rejects(readFinancialSources(request,'2026-11-17',async u=>new Response(String(u).endsWith('/0926/')?html:index),now),/FORMAT_CHANGED/);
 }
 resetFinancialSourceCacheForTests();
 const r=await readFinancialSources(request,'2026-11-17',async u=>new Response(String(u).endsWith('/0926/')?marketHtml():index),now);
 assert.equal(r.sources[0]!.facts[1]!.value,'12.8% годовых');assert.equal(r.sources[0]!.facts[2]!.value,'11.8% годовых');
});


test('public cache coalesces identical pending requests, isolates adapters and expires without extending age',async()=>{
 let time=Date.parse('2026-11-17T12:00:00Z'),calls=0,release!:()=>void;
 const clock=()=>new Date(time),barrier=new Promise<void>(resolve=>{release=resolve;});
 const xml=(rate:string)=>'<ValCurs Date="17.11.2026"><Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Value>'+rate+'</Value></Valute></ValCurs>';
 const fetcher:typeof fetch=async()=>{calls++;await barrier;return new Response(xml('90,12'));};
 const query={kind:'currency',currency:'USD'};
 const first=readFinancialSources({...query,amount:'1'},'2026-11-17',fetcher,clock);
 const second=readFinancialSources({...query,amount:'2'},'2026-11-17',fetcher,clock);
 assert.equal(calls,1);release();
 const [a,b]=await Promise.all([first,second]);
 assert.equal(a.sources[0]!.facts.at(-1)!.minor,'9012');assert.equal(b.sources[0]!.facts.at(-1)!.minor,'18024');
 a.sources[0]!.facts[2]!.value='invalid mutation';
 const alternate=await readFinancialSources(query,'2026-11-17',async()=>new Response(xml('99,12')),clock);
 assert.equal(alternate.sources[0]!.facts[2]!.value,'99,12');
 time+=14*60000;assert.equal((await readFinancialSources(query,'2026-11-17',fetcher,clock)).sources[0]!.facts[2]!.value,'90,12');assert.equal(calls,1);
 time+=60000;await readFinancialSources(query,'2026-11-17',fetcher,clock);assert.equal(calls,2);
 time-=1000;await readFinancialSources(query,'2026-11-17',fetcher,clock);assert.equal(calls,3);
});
test('failed public lookup is not retained and guidance is date scoped',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async()=>{calls++;if(calls===1)throw Error('transient');return new Response('<title>Официальная страница</title>');};
 const q={kind:'official_guidance',topic:'deposit_insurance'};
 await assert.rejects(readFinancialSources(q,'2026-11-17',fetcher,now),/UNAVAILABLE/);
 await readFinancialSources(q,'2026-11-17',fetcher,now);await readFinancialSources(q,'2026-11-17',fetcher,now);assert.equal(calls,2);
 await readFinancialSources(q,'2026-11-18',fetcher,now);assert.equal(calls,3);
});


test('unavailable bank offers are returned with limitations but not cached as confirmed observations',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async()=>{calls++;return new Response('unavailable',{status:503});};
 const q={kind:'bank_offers',product:'deposit',banks:['sber']};
 const first=await readFinancialSources(q,'2026-11-17',fetcher,now);
 assert.equal(first.sources[0]!.facts[0]!.label,'Статус проверки');
 const second=await readFinancialSources(q,'2026-11-17',fetcher,now);
 assert.deepEqual(second,first);assert.equal(calls,2);
});


test('public cache bounds LRU and a late failed or partial lookup cannot evict its successor',async()=>{
 const cache=new PublicSourceCache<string>(),fetcher:typeof fetch=async()=>new Response('');
 const load=async()=> 'value';
 for(let i=0;i<64;i++)await cache.get(fetcher,'key'+i,0,100,load);
 const retained=cache.get(fetcher,'key0',0,100,load);await retained;
 await cache.get(fetcher,'key64',0,100,load);
 assert.equal(cache.get(fetcher,'key0',0,100,load),retained);
 assert.equal(await cache.get(fetcher,'key1',0,100,async()=> 'reloaded'),'reloaded');
 let reject!:(error:Error)=>void;
 const old=cache.get(fetcher,'race',0,100,()=>new Promise<string>((_,fail)=>{reject=fail;}));
 const newer=cache.get(fetcher,'race',100,100,async()=> 'newer');
 reject(Error('late failure'));await assert.rejects(old,/late failure/);
 assert.equal(cache.get(fetcher,'race',100,100,load),newer);assert.equal(await newer,'newer');
 let partial!:()=>void;
 const pending=cache.get(fetcher,'partial',100,100,onPartial=>new Promise(resolve=>{partial=()=>{onPartial();resolve('partial');};}));
 assert.equal(cache.get(fetcher,'partial',100,100,load),pending);
 partial();assert.equal(await pending,'partial');assert.equal(await cache.get(fetcher,'partial',100,100,load),'value');
 cache.clear();assert.equal(await cache.get(fetcher,'race',100,100,load),'value');
});

test('partial family rules never cache failed supplemental guidance, then complete results coalesce normally',async()=>{
 let main=0,cbr=0,available=false;
 const fetcher:typeof fetch=async u=>{
  if(String(u).includes('cbr.ru')){cbr++;return available?new Response(cbrFamilyFixture):new Response('unavailable',{status:503});}
  main++;return new Response(familyFixture);
 };
 const request={kind:'market_reference',product:'mortgage_family'};
 const partial=await readFinancialSources(request,'2026-11-17',fetcher,now);
 assert.equal(partial.sources.length,1);assert.match(partial.sources[0]!.notice!,/не удалось подтвердить/);
 available=true;
 const complete=await readFinancialSources(request,'2026-11-17',fetcher,now);
 assert.equal(complete.sources.length,2);assert.deepEqual([main,cbr],[2,2]);
 assert.deepEqual(await readFinancialSources(request,'2026-11-17',fetcher,now),complete);assert.deepEqual([main,cbr],[2,2]);
});

test('dated family rule before supplemental publication is not a failed live source',async()=>{
 let main=0,cbr=0;
 const fetcher:typeof fetch=async u=>{if(String(u).includes('cbr.ru')){cbr++;throw Error('not published');}main++;return new Response(familyFixture);};
 const request={kind:'market_reference',product:'mortgage_family'};
 const first=await readFinancialSources(request,'2026-10-05',fetcher,now);
 assert.equal(first.sources.length,1);assert.match(first.sources[0]!.notice!,/ещё не было опубликовано/u);
 assert.deepEqual(await readFinancialSources(request,'2026-10-05',fetcher,now),first);assert.deepEqual([main,cbr],[1,0]);
});


test('public-source admission counts expired or cleared loads until settlement; identical hits stay coalesced',async()=>{
 const {publicSourceLimits}=await import('../src/public-source-cache.ts');
 const cache=new PublicSourceCache<string>(),fetcher:typeof fetch=async()=>new Response('');
 const releases:Array<(value:string)=>void>=[];
 const load=()=>new Promise<string>(resolve=>releases.push(resolve));
 const requests=Array.from({length:publicSourceLimits.activeLoads},(_,i)=>cache.get(fetcher,'pending'+i,0,10,load));
 assert.equal(cache.get(fetcher,'pending0',0,10,load),requests[0]);
 await assert.rejects(cache.get(fetcher,'overflow',0,10,load),/FINANCIAL_SOURCE_BUSY/);
 await assert.rejects(cache.get(fetcher,'pending0',10,10,load),/FINANCIAL_SOURCE_BUSY/);
 cache.clear();await assert.rejects(cache.get(fetcher,'after-clear',11,10,load),/FINANCIAL_SOURCE_BUSY/);
 assert.equal(releases.length,publicSourceLimits.activeLoads);
 releases[0]!('first');await requests[0];
 const replacement=cache.get(fetcher,'new',11,10,load);assert.equal(releases.length,publicSourceLimits.activeLoads+1);
 for(const release of releases)release('done');await Promise.all([...requests,replacement]);
 await assert.rejects(cache.get(fetcher,'sync-failure',12,10,()=>{throw Error('sync failure');}),/sync failure/);
 assert.equal(await cache.get(fetcher,'recovery',12,10,async()=> 'ok'),'ok');
});

test('bank pages with a verified heading but missing numeric conditions are not retained',async()=>{
 let calls=0,complete=false;
 const fetcher:typeof fetch=async()=>{calls++;return new Response(complete?'<h1>СберВклад до 15% годовых</h1>':'<h1>СберВклад</h1>');};
 const q={kind:'bank_offers',product:'deposit',banks:['sber']};
 const partial=await readFinancialSources(q,'2026-11-17',fetcher,now);
 assert.equal(partial.sources[0]!.facts.filter(f=>f.unit==='percent').length,0);
 assert.match(partial.sources[0]!.notice!,/Часть числовых условий не подтверждена/u);
 complete=true;
 const confirmed=await readFinancialSources(q,'2026-11-17',fetcher,now);
 assert.equal(confirmed.sources[0]!.facts.filter(f=>f.unit==='percent').length,1);
 assert.deepEqual(await readFinancialSources(q,'2026-11-17',fetcher,now),confirmed);assert.equal(calls,2);
});


test('overlapping bank selections coalesce per bank and reindex cloned facts independently',async()=>{
 let calls=0,release!:()=>void;
 const gate=new Promise<void>(r=>{release=r;});
 const fetcher:typeof fetch=async u=>{calls++;await gate;return new Response(String(u).includes('vtb.ru')?'<h1>ВТБ-Вклад в рублях до 14% годовых</h1>':'<h1>СберВклад до 13% годовых</h1>');};
 const group=readFinancialSources({kind:'bank_offers',product:'deposit',banks:['vtb','sber']},'2026-11-17',fetcher,now);
 const subset=readFinancialSources({kind:'bank_offers',product:'deposit',banks:['vtb']},'2026-11-17',fetcher,now);
 assert.equal(calls,2);release();const [a,b]=await Promise.all([group,subset]);
 assert.equal(a.sources[1]!.id,'s2');assert.equal(b.sources[0]!.id,'s1');assert.equal(b.sources[0]!.facts[1]!.value,'до 14% годовых');
 a.sources[1]!.facts[1]!.value='changed';
 const again=await readFinancialSources({kind:'bank_offers',product:'deposit',banks:['vtb']},'2026-11-17',fetcher,now);
 assert.equal(again.sources[0]!.facts[1]!.value,'до 14% годовых');assert.equal(calls,2);
});

test('the 14-bank directory drives selection, bounded fetches and conservative catalog caching',async()=>{
 resetFinancialSourceCacheForTests();
 assert.equal(bankOfferBanks.length,14);
 assert.equal(new Set(bankOfferBanks.flatMap(bank=>bankOfferDirectory[bank].aliases)).size,
  bankOfferBanks.reduce((count,bank)=>count+bankOfferDirectory[bank].aliases.length,0));
 const request=bankOfferQuestion('Сравни предложения по вкладам в банках');
 assert.equal(request?.banks.length,14);
 assert.deepEqual(bankOfferQuestion('Покажи ставки по вкладам в Т‑банке и МТС банке')?.banks,['tbank','mts']);
 assert.equal(bankOfferQuestion('Ставки по вкладам в unknown.test'),null);
 const allowed=new Set(bankOfferBanks.flatMap(bank=>bankOfferPage(bank,'deposit')?.url??[]));
 let active=0,peak=0,calls=0;
 const fetcher:typeof fetch=async input=>{
  assert.ok(allowed.has(String(input)));
  peak=Math.max(peak,++active);calls++;
  await Promise.resolve();
  active--;
  return new Response('<h1>Вклады</h1><p>До 99% годовых</p>');
 };
 const now=()=>new Date('2026-12-13T10:00:00Z');
 const result=await readFinancialSources(request,'2026-12-13',fetcher,now);
 assert.equal(calls,13);
 assert.equal(result.sources.length,14);
 assert.deepEqual(result.sources.map(s=>s.id),Array.from({length:14},(_,i)=>'s'+(i+1)));
 assert.ok(result.sources.some(s=>s.facts[0]?.label==='Проверенный заголовок каталога'));
 assert.ok(result.sources.every(s=>!s.publishedBankTerms&&s.facts.every(f=>f.unit!=='percent')));
 assert.ok(peak<=8);
 const second=await readFinancialSources(request,'2026-12-13',fetcher,now);
 assert.deepEqual(second,result);
 assert.equal(calls,17,'catalogs cache, mismatching product pages do not');
});

test('new banking product routes use only official registered URLs and never imply exact fixed terms',async()=>{
 const cases=[
  ['Покажи предложения по накопительным счетам в Альфа-Банке','savings_account','alfa','Накопительный Альфа-Счёт до 15% годовых'],
  ['Покажи предложения по накопительным счетам в Т-Банке','savings_account','tbank','Накопительный счет'],
  ['Покажи предложения по рефинансированию кредитов в Банке ДОМ.РФ','credit_refinance','domrf','Рефинансирование кредитов'],
  ['Покажи предложения по рефинансированию ипотеки в ВТБ','mortgage_refinance','vtb','Рефинансирование ипотеки'],
  ['Покажи предложения по семейной ипотеке в Альфа-Банке','family_mortgage','alfa','Семейная ипотека'],
  ['Покажи предложения по ИТ-ипотеке в Банке ДОМ.РФ','it_mortgage','domrf','Ипотека для ИТ-специалистов'],
 ] as const;
 for(const [question,product,bank,heading] of cases){
  const request=bankOfferQuestion(question);
  assert.deepEqual(request,{kind:'bank_offers',product,banks:[bank]},question);
  const result=await readFinancialSources(request,'2026-11-17',async(url,init)=>{
   assert.equal(String(url),bankOfferPage(bank,product)!.url);
   assert.equal(init?.redirect,'error');
   assert.equal(init?.body,undefined);
   return new Response('<h1>'+heading+'</h1>');
  },now,true);
  const source=result.sources[0]!;
  assert.equal(source.facts[0]!.label,'Проверенный заголовок продукта');
  assert.equal(source.publishedBankTerms,undefined);
 }
 assert.equal(bankOfferQuestion('Какая ставка по семейной ипотеке'),null);
 const missing=await readFinancialSources({kind:'bank_offers',product:'it_mortgage',banks:['raiff']},'2026-11-17',async()=>{assert.fail('unregistered URL');},now);
 assert.equal(missing.sources[0]!.publishedBankTerms,undefined);
});

test('savings account separates daily and monthly-minimum balances, bonus periods and cap',async()=>{
 const {calculateFinancial,parseCalculatorInput}=await import('../../../packages/analyzer/src/calculators.ts');
 const input={kind:'savings_account_contract',principalRubles:'100000',openingDate:'2026-01-01',closingDate:'2026-02-01',
  balanceBasis:'daily',dayBasis:'act365',accrualStart:'opening',accrualEnd:'before_closing',rounding:'at_credit',creditPeriod:'monthly',capitalization:false,
  rateSchedule:[{date:'2026-01-01',annualRatePercent:'36.5',limitRubles:'100000',excessRatePercent:'0'},
   {date:'2026-01-11',annualRatePercent:'18.25',limitRubles:'100000',excessRatePercent:'0'}],
  contributions:[{date:'2026-01-16',amountRubles:'20000'}],withdrawals:[{date:'2026-01-06',amountRubles:'50000'}]};
 const metric=(r:ReturnType<typeof calculateFinancial>,id:string)=>'metrics'in r?r.metrics.find(m=>m.metricId===id)?.value:undefined;
 const daily=calculateFinancial(input);
 assert.equal(daily.kind,'savings_account_contract');
 // 5*100 + 5*50 + 5*25 + 16*35 = 1435 rubles
 assert.equal(metric(daily,'interest'),'143500');assert.equal(metric(daily,'ending'),'7000000');
 assert.equal(metric(daily,'withdrawn'),'5000000');assert.equal(metric(daily,'paid_interest'),'143500');
 const minimum=calculateFinancial({...input,balanceBasis:'monthly_minimum'});
 // Lowest balance 50,000; 10*50 + 21*25 = 1025.
 assert.equal(metric(minimum,'interest'),'102500');
 assert.equal(metric(minimum,'ending'),'7000000');
 assert.equal(metric(minimum,'total_received'),'12102500');
 const capital=calculateFinancial({...input,balanceBasis:'monthly_minimum',capitalization:true});
 assert.equal(metric(capital,'ending'),'7102500');assert.equal(metric(capital,'paid_interest'),'0');
 for(const bad of [{...input,rateSchedule:input.rateSchedule.slice(1)},
  {...input,rateSchedule:[{...input.rateSchedule[0],excessRatePercent:null}]},
  {...input,withdrawals:[{date:'2026-01-06',amountRubles:'200000'}]},
  {...input,contributions:[{date:'2026-02-01',amountRubles:'1'}]},
  {...input,openingDate:'2026-02-30'},
  {...input,unknownField:true}])assert.throws(()=>parseCalculatorInput(bad));
});
test('savings account respects the calendar leap basis, payout and monthly capitalization',async()=>{
 const {calculateFinancial}=await import('../../../packages/analyzer/src/calculators.ts');
 const input={kind:'savings_account_contract',principalRubles:'10000',openingDate:'2024-02-28',closingDate:'2024-03-02',
  balanceBasis:'daily',dayBasis:'actact',accrualStart:'opening',accrualEnd:'before_closing',rounding:'at_credit',creditPeriod:'monthly',capitalization:true,
  rateSchedule:[{date:'2024-02-28',annualRatePercent:'36.6',limitRubles:null,excessRatePercent:null}],contributions:[],withdrawals:[]};
 const r=calculateFinancial(input);
 assert.ok('metrics'in r);
 if('metrics'in r){
  assert.equal(r.metrics.find(m=>m.metricId==='interest')?.value,'3002');
  assert.equal(r.metrics.find(m=>m.metricId==='ending')?.value,'1003002');
  assert.equal(r.rows.length,2);
  assert.equal(r.rows[0]?.amountMinor,'2000');
  assert.equal(r.rows[1]?.amountMinor,'1002');
 }
});

test('complete dated savings-account tariff drives a calendar calculation without leaking user amount',async()=>{
 const question='Рассчитай новый накопительный счёт в Альфа-Банке 100000 рублей на 1 месяц по официальному тарифу без пополнений и снятий';
 const subject={kind:'bank_offer_scenario',bank:'alfa',product:'savings_account',amountQuote:'100000 рублей',termQuote:'на 1 месяц'} as const;
 const selection=publicBankScenarioSelection(subject,question);
 const heading='<h1>Накопительный Альфа-Счёт до 99% годовых</h1>';
 const row=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const columns=['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по','Остаток','База дней','Округление','Выплата','Лимит начисления, ₽','Ставка сверх лимита, % годовых','Повышенная ставка, % годовых','Повышенный период, дней'];
 const conditions='Для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия включён, день закрытия исключён; движения до начисления; неполный месяц пропорционально дням';
 const values=['От 100000 до 200000','1','18.25','Нет',conditions,'2026-01-01','2026-02-01','Минимальный за календарный месяц','ACT/365','При выплате','Ежемесячно','50000','0','36.5','10'];
 const tariff=(entries:string[])=>'<table><caption>Действующие тарифы</caption>'+row('th',columns)+row('td',entries)+'</table>';
 const date='2026-01-01',clock=()=>new Date(date+'T12:00:00Z');
 const read=(html:string)=>readFinancialSources(selection.request,date,async(url,init)=>{
  assert.equal(String(url),bankOfferPage('alfa','savings_account')!.url);
  assert.equal(String(url).includes('100000'),false);assert.equal(init?.body,undefined);
  return new Response(html);
 },clock,true);
 const result=await read(heading+tariff(values));
 const application=applyPublicBankScenario(selection,result,date);
 assert.equal(application.kind,'calculation');
 if(application.kind==='calculation'){
  assert.equal(application.result.kind,'savings_account_contract');
  assert.ok('metrics'in application.result);
  if('metrics'in application.result)assert.equal(application.result.metrics.find(m=>m.metricId==='interest')?.value,'102500');
 }
 const oldAccount=publicBankScenarioSelection(subject,question.replace('новый накопительный','накопительный'));
 assert.equal(applyPublicBankScenario(oldAccount,result,date).kind,'missing');
 const noMovements=publicBankScenarioSelection(subject,question.replace(' без пополнений и снятий',''));
 assert.equal(applyPublicBankScenario(noMovements,result,date).kind,'missing');
 const wrongBasis=publicBankScenarioSelection(subject,question+' на ежедневный остаток');
 assert.equal(applyPublicBankScenario(wrongBasis,result,date).kind,'missing');
 for(const [index,value] of [[4,'Только новые клиенты'],[6,'2026-01-10'],[8,'Неизвестно'],[12,'нет'],[13,'до 36.5']] as const){
  const copy=[...values];copy[index]=value;
  assert.equal(applyPublicBankScenario(selection,await read(heading+tariff(copy)),date).kind,'missing');
 }
 assert.equal(applyPublicBankScenario(selection,await read(heading),date).kind,'missing');
});

test('mortgage tariffs require explicit credit amount, collateral and conditional eligibility',async()=>{
 const question='Рассчитай семейную ипотеку в Альфа-Банке по официальному тарифу; сумма кредита 6000000 рублей; стоимость квартиры 10000000 рублей; на 20 лет; условно при соответствии условиям программы';
 const subject={kind:'bank_offer_scenario',bank:'alfa',product:'family_mortgage',amountQuote:'6000000 рублей',termQuote:'на 20 лет'} as const;
 const selection=publicBankScenarioSelection(subject,question);
 const cells=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const header=['Сумма, ₽','Срок, мес.','Ставка, % годовых','Тип платежа','Условия','Действует с','Действует по','Максимальная доля кредита в стоимости залога, %'];
 const row=['От 100000 до 10000000','240','6','Аннуитетный','Фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг; при соответствии условиям программы','2026-11-16','2026-11-30','80'];
 const read=(entries:string[])=>readFinancialSources(selection.request,'2026-11-17',async()=>new Response('<h1>Семейная ипотека</h1><table><caption>Действующие тарифы</caption>'+cells('th',header)+cells('td',entries)+'</table>'),now,true);
 const result=await read(row),app=applyPublicBankScenario(selection,result,'2026-11-17');
 assert.equal(app.kind==='calculation'&&app.result.kind,'loan');
 if(app.kind==='calculation'&&app.result.kind==='loan')assert.equal(app.result.principalMinor,'600000000');
 for(const modified of [question.replace('условно при соответствии условиям программы',''),question.replace('10000000 рублей','7000000 рублей'),question.replace('сумма кредита','стоимость объекта')])
  assert.equal(applyPublicBankScenario(publicBankScenarioSelection(subject,modified),result,'2026-11-17').kind,'missing');
 const over=[...row];over[7]='50';
 assert.equal(applyPublicBankScenario(selection,await read(over),'2026-11-17').kind,'missing');
 const variable=[...row];variable[4]='Ставка может изменяться';
 assert.equal(applyPublicBankScenario(selection,await read(variable),'2026-11-17').kind,'missing');
});
test('refinancing uses old debt and remaining term separately from new bank terms and transition costs',async()=>{
 const question='Рассчитай рефинансирование кредитов в Банке ДОМ.РФ по официальному тарифу; остаток долга 1000000 рублей; текущая фиксированная ставка 18% годовых; оставшийся срок 36 месяцев; новый срок 24 месяца; текущий график аннуитетный; ежемесячные расходы по старому кредиту 0 рублей; разовые расходы 10000 рублей; условно при соответствии требованиям банка';
 const subject={kind:'bank_offer_scenario',bank:'domrf',product:'credit_refinance',amountQuote:'1000000 рублей',termQuote:'24 месяца'} as const;
 const selection=publicBankScenarioSelection(subject,question);
 const cells=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const html='<h1>Рефинансирование кредитов</h1><table><caption>Действующие тарифы</caption>'+cells('th',['Сумма, ₽','Срок, мес.','Ставка, % годовых','Тип платежа','Условия','Действует с','Действует по'])+cells('td',['От 100000 до 2000000','24','10','Аннуитетный','Фиксированная ставка на весь срок; без комиссий, страхования и обязательных услуг; при соответствии требованиям банка','2026-11-16','2026-11-30'])+'</table>';
 const result=await readFinancialSources(selection.request,'2026-11-17',async(url,init)=>{
  assert.equal(String(url),bankOfferPage('domrf','credit_refinance')!.url);assert.equal(init?.body,undefined);return new Response(html);
 },now,true);
 const app=applyPublicBankScenario(selection,result,'2026-11-17');
 assert.equal(app.kind==='calculation'&&app.result.kind,'refinance_contract');
 if(app.kind==='calculation'&&app.result.kind==='refinance_contract'&&'metrics'in app.result){
  assert.equal(app.result.metrics.find(m=>m.metricId==='cost')?.value,'1000000');
  const old=app.result.scenarios?.[0],fresh=app.result.scenarios?.[1];
  assert.equal(old?.kind==='loan'&&old.input.months,36);
  assert.equal(fresh?.kind==='loan'&&fresh.input.months,24);
 }
 for(const modified of [question.replace('разовые расходы 10000 рублей',''),question.replace('ежемесячные расходы по старому кредиту 0 рублей',''),question.replace('новый срок','оставшийся срок')])
  assert.equal(applyPublicBankScenario(publicBankScenarioSelection(subject,modified),result,'2026-11-17').kind,'missing');
});

test('savings account source calculation preserves dated movements and refuses unverified balance bands',async()=>{
 const question='Рассчитай новый накопительный счёт в Альфа-Банке по официальному тарифу; начальная сумма 100000 рублей; на 1 месяц; пополнения: 2026-01-16: 20000 рублей; снятия: 2026-01-06: 50000 рублей';
 const subject={kind:'bank_offer_scenario',bank:'alfa',product:'savings_account',amountQuote:'100000 рублей',termQuote:'на 1 месяц'} as const;
 const selection=publicBankScenarioSelection(subject,question);
 const heading='<h1>Накопительный Альфа-Счёт</h1>',row=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const columns=['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по','Остаток','База дней','Округление','Выплата','Лимит начисления, ₽','Ставка сверх лимита, % годовых','Повышенная ставка, % годовых','Повышенный период, дней'];
 const conditions='Для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия включён, день закрытия исключён; движения до начисления; неполный месяц пропорционально дням';
 const values=['От 10000 до 200000','1','18.25','Нет',conditions,'2026-01-01','2026-02-01','Ежедневный','ACT/365','При выплате','Ежемесячно','100000','0','36.5','10'];
 const read=(entries:string[])=>readFinancialSources(selection.request,'2026-01-01',async()=>new Response(heading+'<table><caption>Действующие тарифы</caption>'+row('th',columns)+row('td',entries)+'</table>'),()=>new Date('2026-01-01T12:00:00Z'),true);
 const result=await read(values),app=applyPublicBankScenario(selection,result,'2026-01-01');
 assert.equal(app.kind==='calculation'&&app.result.kind,'savings_account_contract');
 if(app.kind==='calculation'&&'metrics'in app.result){
  assert.equal(app.result.metrics.find(m=>m.metricId==='interest')?.value,'143500');
  assert.equal(app.result.metrics.find(m=>m.metricId==='ending')?.value,'7000000');
 }
 const tooNarrow=[...values];tooNarrow[0]='От 60000 до 200000';
 assert.equal(applyPublicBankScenario(selection,await read(tooNarrow),'2026-01-01').kind,'missing');
 for(const modified of [question.replace('начальная сумма','сумма'),question+'; сниму ещё 1000 рублей',question.replace('2026-01-16','2026-02-16'),question.replace('снятия:','расходы:')]){
  assert.equal(applyPublicBankScenario(publicBankScenarioSelection(subject,modified),result,'2026-01-01').kind,'missing');
 }
});

test('refinancing contract compares differentiated and annuity payments with all explicit costs',async()=>{
 const {calculateFinancial}=await import('../../../packages/analyzer/src/calculators.ts');
 const input={kind:'refinance_contract',principalRubles:'120000',currentRatePercent:'12',currentMonths:12,currentPayment:'differentiated',currentMonthlyCostsRubles:'100',
  newRatePercent:'0',newMonths:12,newPayment:'annuity',newMonthlyCostsRubles:'200',upfrontFeesRubles:'3000'};
 const r=calculateFinancial(input);
 assert.equal(r.kind,'refinance_contract');
 assert.ok('metrics'in r);
 if('metrics'in r){
  const value=(id:string)=>r.metrics.find(m=>m.metricId===id)?.value;
  // Old interest 7800 + fees 1200, new monthly costs 2400 + upfront 3000.
  assert.equal(value('current_total'),'12900000');
  assert.equal(value('new_total'),'12540000');
  assert.equal(value('net_result'),'360000');
  assert.equal(value('current_payment'),'1130000');
  assert.equal(value('payment'),'1020000');
  const old=r.scenarios?.[0],fresh=r.scenarios?.[1];
  assert.equal(old?.kind==='loan'&&old.input.payment,'differentiated');
  assert.equal(fresh?.kind==='loan'&&fresh.input.payment,'annuity');
 }
 assert.throws(()=>calculateFinancial({...input,currentMonthlyCostsRubles:undefined}));
 assert.throws(()=>calculateFinancial({...input,newPayment:'unknown'}));
});

test('savings account can start accrual on the following day and include closing day',async()=>{
 const {calculateFinancial}=await import('../../../packages/analyzer/src/calculators.ts');
 const input={kind:'savings_account_contract',principalRubles:'10000',openingDate:'2026-01-15',closingDate:'2026-01-17',balanceBasis:'daily',
  dayBasis:'act365',accrualStart:'following_day',accrualEnd:'before_closing',rounding:'at_credit',creditPeriod:'end',capitalization:false,
  rateSchedule:[{date:'2026-01-15',annualRatePercent:'36.5',limitRubles:null,excessRatePercent:null}],contributions:[],withdrawals:[]};
 const interest=(value:unknown)=>{const r=calculateFinancial(value);return 'metrics'in r?r.metrics.find(m=>m.metricId==='interest')?.value:undefined;};
 assert.equal(interest(input),'1000');
 assert.equal(interest({...input,accrualEnd:'closing'}),'2000');
 assert.equal(interest({...input,accrualStart:'opening',accrualEnd:'closing'}),'3000');
 assert.equal(interest({...input,closingDate:'2026-01-16'}),'0');
});
test('calendar-month promotional period ends on the first day of the next month, not after a fixed day count',async()=>{
 const question='Рассчитай новый накопительный счёт в Альфа-Банке 100000 рублей на 1 месяц по официальному тарифу без пополнений и снятий';
 const subject={kind:'bank_offer_scenario',bank:'alfa',product:'savings_account',amountQuote:'100000 рублей',termQuote:'на 1 месяц'} as const;
 const selection=publicBankScenarioSelection(subject,question);
 const heading='<h1>Накопительный Альфа-Счёт</h1>',row=(tag:string,values:string[])=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
 const columns=['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по','Остаток','База дней','Округление','Выплата','Лимит начисления, ₽','Ставка сверх лимита, % годовых','Повышенная ставка, % годовых','Повышенный период, календарных месяцев'];
 const conditions='Для всех клиентов; без комиссий и иных ограничений; пополнение и снятие разрешены; день открытия исключён, день закрытия исключён; движения до начисления; неполный месяц пропорционально дням';
 const values=['От 10000 до 200000','1','18.25','Нет',conditions,'2026-01-01','2026-03-01','Ежедневный','ACT/365','При выплате','Ежемесячно','Без лимита','Нет','36.5','1'];
 const date='2026-01-15',html=heading+'<table><caption>Действующие тарифы</caption>'+row('th',columns)+row('td',values)+'</table>';
 const result=await readFinancialSources(selection.request,date,async()=>new Response(html),()=>new Date(date+'T12:00:00Z'),true);
 const app=applyPublicBankScenario(selection,result,date);
 assert.equal(app.kind==='calculation'&&app.result.kind,'savings_account_contract');
 if(app.kind==='calculation'&&'metrics'in app.result){
  // January 16–31: 16*100; February 1–14: 14*50.
  assert.equal(app.result.metrics.find(m=>m.metricId==='interest')?.value,'230000');
 }
});

test('active analyzer rejects commercial sources before any transport',async()=>{
 let calls=0;
 const fetcher:typeof fetch=async()=>{calls++;throw Error('must not fetch');};
 await assert.rejects(readAnalyzerFinancialSources({kind:'bank_offers',product:'deposit',banks:['sber']},'2026-11-17',fetcher,now),/BANK_PRODUCT_OUT_OF_SCOPE/);
 assert.equal(calls,0);
});
test('active analyzer uses CBR aggregate rates, never a bank offer',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async u=>{urls.push(String(u));return new Response(String(u).endsWith('/0926/')?marketHtml():index);};
 const r=await readAnalyzerFinancialSources({kind:'market_reference',product:'deposit'},'2026-11-17',fetcher,now);
 assert.equal(r.sources[0]?.facts.find(f=>f.unit==='percent')?.value,'12.8% годовых');
 assert.ok(urls.every(url=>url.startsWith('https://www.cbr.ru/')));
});
test('military program guidance cannot fetch commercial rates or claim a weighted average',async()=>{
 const urls:string[]=[];
 const fetcher:typeof fetch=async u=>{urls.push(String(u));return new Response('<h1>Условия предоставления целевого жилищного займа</h1><p>Ставка банка 10%</p>');};
 const r=await readAnalyzerFinancialSources({kind:'market_reference',product:'mortgage_military'},'2026-11-17',fetcher,now);
 assert.equal(urls.length,1);assert.ok(urls[0]?.startsWith('https://rosvoenipoteka.ru/kontakti_new/'));
 assert.ok(r.sources.every(s=>s.facts.every(f=>f.unit==='text')));
});

test('CBR mortgage wording of October 2026 is preserved as an approximate market reference',async()=>{
 const fetcher:typeof fetch=async u=>new Response(String(u).endsWith('/0926/')?marketHtml().replace('составила 18,0%','оставалась около 18%'):index);
 const r=await readAnalyzerFinancialSources({kind:'market_reference',product:'mortgage_market'},'2026-11-17',fetcher,now);
 assert.equal(r.sources[0]?.facts.find(f=>f.unit==='percent')?.value,'18% годовых');
 assert.match(r.sources[0]?.notice??'',/округлённую оценку/u);
});

test('large official CBR and NIS HTML is bounded independently of ordinary sources',async()=>{
 const padding='<script>'+ 'x'.repeat(650000)+'</script>';
 const deposit=await readAnalyzerFinancialSources({kind:'market_reference',product:'deposit'},'2026-11-17',async u=>new Response((String(u).endsWith('/0926/')?marketHtml():index)+padding),now);
 assert.equal(deposit.sources[0]?.facts[1]?.value,'12.8% годовых');
 const nis='<h1>Ежегодные взносы</h1><p>Размер ежегодного накопительного взноса</p><table><tr><th>Год</th><th>Сумма взноса, руб.</th></tr><tr><td>2026</td><td>411&nbsp;184,9</td></tr></table>';
 const n=await readAnalyzerFinancialSources({kind:'market_reference',product:'nis_contribution'},'2026-11-17',async()=>new Response(nis+padding),now);
 assert.equal(n.sources[0]?.facts[1]?.minor,'41118490');
 for(const product of ['deposit','nis_contribution'] as const)await assert.rejects(readAnalyzerFinancialSources({kind:'market_reference',product},'2026-11-17',async()=>new Response('x'.repeat(4*1024*1024+1)),now),/TOO_LARGE/);
 await assert.rejects(readAnalyzerFinancialSources({kind:'key_rate'},'2026-11-17',async()=>new Response('x'.repeat(512001)),now),/TOO_LARGE/);
});
test('simultaneous market requests share each CBR document without mixing product facts',async()=>{
 const urls:string[]=[];
 const page=marketHtml().replace('</table>','<tr><td>Кредиты физическим лицам</td><td>31,7%</td><td>30,2%</td><td>+0,5</td><td>+3,7</td><td>19,5%</td><td>17,8%</td><td>+3,3</td><td>+2,9</td></tr></table>');
 const fetcher:typeof fetch=async u=>{urls.push(String(u));return new Response(String(u).endsWith('/0926/')?page:index);};
 const results=await Promise.all((['deposit','mortgage_market','retail_credit'] as const).map(product=>readAnalyzerFinancialSources({kind:'market_reference',product},'2026-11-17',fetcher,now)));
 assert.equal(urls.length,2);
 assert.deepEqual(results.map(r=>r.sources[0]?.facts[1]?.value),['12.8% годовых','18.0% годовых','31.7% годовых']);
});
