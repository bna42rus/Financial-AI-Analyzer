import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
const root=new URL('../',import.meta.url);
const setup=String.raw`
const option=process.env.TEST_PROBE_OPTION;
process.argv.splice(1,Infinity,'probe',...(process.env.TEST_PROBE_SCOPE==='market'?[]:['--legacy-bank-matrix']),...(option?[option]:[]),...(process.env.TEST_PROBE_DETAILS==='1'?['--details']:[]));
globalThis.fetch=async (input,init)=>{
 const market=process.env.TEST_PROBE_SCOPE==='market';
 if(init.redirect!==(market?'error':'manual'))throw Error('UNSAFE_REDIRECT');
 const url=new URL(input), day=new Date().toISOString().slice(0,10);
 if(market&&/sberbank|tbank|alfabank|vtb\.ru|domrfbank|rshb\.ru/u.test(url.hostname))throw Error('COMMERCIAL_BANK_FORBIDDEN');
 if(url.pathname.includes('DailyInfo'))return new Response('<KeyRateXMLResult><KeyRate><KR><DT>'+day+'T00:00:00</DT><Rate>14</Rate></KR></KeyRate></KeyRateXMLResult>');
 if(url.hostname==='www.cbr.ru'&&url.pathname==='/scripts/XML_daily.asp')return new Response('<ValCurs Date="'+day.split('-').reverse().join('.')+'"><Valute><CharCode>USD</CharCode><Nominal>'+process.env.TEST_PROBE_NOMINAL+'</Nominal><Value>89,24</Value></Valute></ValCurs>');
 if(url.hostname==='domrfbank.ru'&&url.pathname.includes('mortgage'))return new Response('<title>Ипотека</title><h1>Ипотека на готовое жильё</h1><a href="/conditions.pdf">Тарифы</a><script>hidden test content</script>',{headers:{'content-type':'text/html; charset=utf-8'}});
 if(url.hostname==='www.tbank.ru'&&url.pathname.includes('deposit')){
  const cells=(tag,values)=>'<tr>'+values.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')+'</tr>';
  return new Response('<h1>Т-Вклад</h1><table><caption>Действующие тарифы</caption>'+
   cells('th',['Сумма, ₽','Срок, мес.','Ставка, % годовых','Капитализация','Условия','Действует с','Действует по'])+
   cells('td',['От 100000 до 200000','3','12','Нет','Для всех клиентов; без комиссий, пополнения и частичного снятия','2000-01-01','2000-12-31'])+'</table>');
 }
 if(url.hostname==='www.sberbank.ru')return new Response('<h1>Недоступно</h1>');
 if(url.hostname==='alfabank.ru')throw new Error('test',{cause:new AggregateError([Object.assign(new Error(),{code:'CERT_HAS_EXPIRED'})])});
 if(url.hostname==='www.vtb.ru')throw new Error('test',{cause:Object.assign(new Error(),{code:'ENOTFOUND'})});
 if(url.hostname==='www.rshb.ru')throw Object.assign(new Error('test'),{code:'HPE_INVALID_HEADER_TOKEN'});
 return new Response('upstream connect error',{status:503,headers:{server:'envoy'}});
};
await import('./scripts/check-analyzer-public-sources.ts');
`;
function run(option='',details=false,scope='legacy',nominal='1'){
 const r=spawnSync(process.execPath,['--no-warnings','--experimental-transform-types','--input-type=module','--eval',setup],{cwd:root,encoding:'utf8',env:{...process.env,TEST_PROBE_SCOPE:scope,TEST_PROBE_OPTION:option,TEST_PROBE_DETAILS:details?'1':'0',TEST_PROBE_NOMINAL:nominal}});
 assert.equal(r.status,2,r.stderr);
 return [JSON.parse(r.stdout),Buffer.byteLength(r.stdout)];
}
test('full source matrix fits SSH response and preserves verified CBR evidence',()=>{
 const [full,size]=run();
 assert.equal(full.paidCalls,0);
 assert.equal(full.status,'BLOCKED');
 assert.equal(full.observations.length,44);
 assert.ok(size<8192,size);
 for(const source of ['currency','key_rate']){
  const row=full.observations.find(row=>row.source===source);
  assert.deepEqual([row.status,row.response,row.transport],['VERIFIED',200,'HTTP_OK']);
 }
 const expired=full.observations.find(row=>row.host==='www.tbank.ru'&&row.product==='deposit');
 assert.deepEqual([expired.status,expired.response,expired.exactTariffs],['EXACT_TERMS_UNVERIFIED',200,0]);
});
test('mortgage heading is not a tariff and network evidence is distinct from extraction',()=>{
 const [mortgage]=run('--product=secondary_mortgage');
 assert.equal(mortgage.observations.length,14);
 const bank=(host)=>mortgage.observations.find(row=>row.host===host);
 assert.deepEqual([bank('domrfbank.ru').status,bank('domrfbank.ru').response,bank('domrfbank.ru').resultStage,bank('domrfbank.ru').exactTariffs],['EXACT_TERMS_UNVERIFIED',200,'exact_terms',0]);
 assert.deepEqual([bank('www.sberbank.ru').status,bank('www.sberbank.ru').transport,bank('www.sberbank.ru').resultStage],['UNVERIFIED','HTTP_OK','extraction']);
 assert.deepEqual([bank('alfabank.ru').transport,bank('alfabank.ru').networkCode],['TLS_FAILURE','CERT_HAS_EXPIRED']);
 assert.deepEqual([bank('www.vtb.ru').transport,bank('www.vtb.ru').networkCode],['DNS_FAILURE','ENOTFOUND']);
 assert.deepEqual([bank('www.rshb.ru').transport,bank('www.rshb.ru').networkCode],['HTTP_PROTOCOL_FAILURE','HPE_INVALID_HEADER_TOKEN']);
 assert.equal(bank('www.raiffeisen.ru').status,'NOT_LISTED');
});

test('administrative page evidence is opt-in and does not upgrade a source',()=>{
 const [report]=run('--product=secondary_mortgage',true);
 const row=report.pageEvidence.find(row=>row.host==='domrfbank.ru');
 assert.equal(row.title,'Ипотека');
 assert.deepEqual(row.headings,['Ипотека на готовое жильё']);
 assert.equal(row.pdfLinks,1);
 assert.equal(row.contentType,'text/html');
 assert.equal(row.truncated,false);
 assert.equal(JSON.stringify(report.pageEvidence).includes('hidden test content'),false);
 assert.equal(report.observations.find(row=>row.host==='domrfbank.ru').status,'EXACT_TERMS_UNVERIFIED');
});

test('default source preflight now probes the market rather than a commercial bank matrix',()=>{
 const [report]=run('',false,'market','10');
 assert.equal(report.scope,'market-statistics-and-programs');
 assert.equal(report.paidCalls,0);assert.equal(report.observations.length,12);
 assert.ok(report.observations.every(row=>row.source!=='bank_offers'));
 assert.equal(report.observations.find(row=>row.product==='deposit').status,'UNAVAILABLE');
 const currency=report.observations.find(row=>row.source==='currency');
 assert.equal(currency.status,'VERIFIED');
 assert.equal(currency.numericFacts,2);
 assert.deepEqual(currency.quote,{currency:'USD',nominal:'10',rublesPerNominal:'89,24'});
});

test('default market preflight cannot verify a quotation with an invalid nominal',()=>{
 const [report]=run('',false,'market','0');
 const currency=report.observations.find(row=>row.source==='currency');
 assert.equal(currency.status,'UNAVAILABLE');
 assert.equal(currency.code,'FINANCIAL_SOURCE_FORMAT_CHANGED');
 assert.equal(currency.quote,undefined);
});
