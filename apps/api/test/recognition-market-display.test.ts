import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionWire,recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {executeRecognitionPlan} from '../src/analyzer-recognition-execute.ts';
import {recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {replayRecognitionMarketPages,retireRecognitionMarketPages,bindRecognitionMarketDisplay,verifyRecognitionMarketNode,recognitionMarketDisplayPorts} from '../src/analyzer-recognition-market-display.ts';
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536),at='2026-11-17T12:00:00.000Z',day=at.slice(0,10);
const ix='https://www.cbr.ru/statistics/bank_sector/int_rat/',table=ix+'0926/',q='Покажи средние ставки по вкладам';
const source=(text:string)=>{
 const f={requestId:'synthetic-market-read',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const s=issueRecognitionExtractionSource(f,text,{basisDigest:f.basisDigest,complete:true,entities:[]},budget());assert.equal(s.status,'issued');return s.source;
};
const marketHtml=(row='Вклады физических лиц',short='12,8%',long='11,8%',published='10.11.2026')=>'<html><div>Дата последнего обновления: '+published+'</div><h2>Сентябрь 2026 года</h2><table><tr><th></th><th>Краткосрочные</th><th>Долгосрочные</th></tr><tr><th></th><th>Прирост за период, п.п.</th><th>Прирост за период, п.п.</th></tr><tr><th></th><th>Сентябрь 2026</th><th>Ср. значение за предыдущие 12 мес.</th><th>м/м</th><th>г/г</th><th>Сентябрь 2026</th><th>Ср. значение за предыдущие 12 мес.</th><th>м/м</th><th>г/г</th></tr><tr><td>'+row+'</td><td>'+short+'</td><td>13,8%</td><td>0,0</td><td>-2,5</td><td>'+long+'</td><td>11,4%</td><td>+0,7</td><td>-1,2</td></tr></table><p>Данные по операциям в рублях. Краткосрочные – операции на срок до 1 года; долгосрочные – операции на срок свыше 1 года.</p><p>Ставка по рыночным рублевым ИЖК составила 18,0%, а по льготным – 5,8%.</p><p>Рыночные ИЖК включают кредиты, ставки по которым не субсидируются из средств федерального бюджета.</p></html>';
const rows=(body=marketHtml())=>[{url:ix,body:'<a href="/statistics/bank_sector/int_rat/0926/">Сентябрь</a>'},{url:table,body}];
async function run(text:string,pages:readonly import('../src/analyzer-recognition-market-display.ts').CapturedPage[],date=day,instant=at,profile:import('../src/analyzer-recognition-official-intent.ts').OfficialProfile='market/1'){
 const s=source(text),c=replayRecognitionMarketPages(instant,pages),b=bindRecognitionMarketDisplay(s,'market',profile);assert.ok(b,text);
 const current=async()=>true,deny=async()=>false;
 try{
  const {envelope}=await compileRecognitionPlan({basis,...s.frame,nodes:[b.node],bindings:[]},{current,verifyBinding:deny,verifyNode:async(n,d,f)=>verifyRecognitionMarketNode(b,n,d,f)},budget());assert.ok(envelope);
  return await executeRecognitionPlan(envelope,{...recognitionMarketDisplayPorts(b,c,date),current,claimExecution:current,
   verifyResultBinding:deny,validateMaterialized:current,materialize:async()=>{throw Error('UNEXPECTED');},classifyError:async()=>'local'},budget());
 }finally{retireRecognitionMarketPages(c);retireRecognitionExtractionSource(s);}
}
test('frozen market read uses only dated original official adapter through C04 and C09 and exposes display only',async()=>{
 const r=await run(q,rows());assert.equal(r.status,'ok',JSON.stringify(r.nodeStates));assert.equal(r.outputs[0]!.outputs.length,1);
 const result=r.outputs[0]!.outputs[0]!;assert.equal(result.key,recognitionResultKey);const f=result.fact;assert.equal(f.quality,'exact');
 assert.equal(f.referenceEligible,false);assert.deepEqual(f.provenance.sourceUrls,[table]);
 const data=JSON.parse(JSON.stringify(f.value));assert.equal(data.sourceKind,'synthetic_official_source_replay');assert.equal(data.personalEligibility,'not_established');
 assert.equal(data.sources[0].publishedDate,'2026-11-10');assert.equal(data.sources[0].retrievedAt,at);
 assert.deepEqual(data.sources[0].facts.map((x:{value:string})=>x.value),['2026-09','12.8% годовых','11.8% годовых']);assert.match(data.sources[0].notice,/не предложение банка/);
 for(const [text,rs] of [[q,rows(marketHtml('Вклады физических лиц','12,8%','11,8%','20.11.2026'))],
 [q,rows(marketHtml('Ипотека'))],[q,[{url:ix,body:'<p>нет источника</p>'}]]] as const){
  const failed=await run(text,[...rs]);assert.equal(failed.status,'unavailable');assert.equal(failed.outputs[0]!.outputs[0]!.fact.quality,'unavailable');
 }
 const stale=await run(q,rows(),'2027-03-01','2027-03-01T10:00:00.000Z');assert.equal(stale.status,'unavailable');
 const old=await run(q,rows(),'2026-11-18');assert.equal(old.status,'unavailable');
});
test('program guidance without a weighted statistical dataset is partial and never a personal or numerical rate',async()=>{
 const result=await run('Ставка по ИТ-ипотеке',[{url:'https://government.ru/news/52278/',body:'<html>ИТ-ипотека: официальная справка.</html>'}]);
 assert.equal(result.status,'partial',JSON.stringify(result));const f=result.outputs[0]!.outputs[0]!.fact;assert.equal(f.quality,'partial');assert.equal(f.referenceEligible,false);
 const v=JSON.parse(JSON.stringify(f.value));assert.equal(v.personalEligibility,'not_established');assert.equal(v.numericEvidence,false);assert.ok(v.sources[0].facts.every((x:{unit:string})=>x.unit==='text'));
});
test('no bank offers, formula dependencies, mixed requests, fake snapshots or forged output authorities',async()=>{
 for(const bad of ['Ставка по вкладу в моем банке','Покажи предложения банков по военной ипотеке','Ставки банков по военной ипотеке',
  q+' и посчитай мой вклад',q+' на 2020 год',q+' https://example.net','возьми 8% как ставку Банка России']){
  const s=source(bad);try{assert.equal(bindRecognitionMarketDisplay(s),null,bad);}finally{retireRecognitionExtractionSource(s);}
 }
 assert.throws(()=>replayRecognitionMarketPages(at,[{url:'https://example.net',body:'12'}]),/INVALID/);
 const s=source(q);try{
  const b=bindRecognitionMarketDisplay(s)!;assert.ok(b);
  await assert.rejects(compileRecognitionPlan({basis,...s.frame,nodes:[{...b.node,requestedOutputs:['deposit.annualRate']}],bindings:[]},
    {current:async()=>true,verifyBinding:async()=>false,verifyNode:async(n,d,f)=>verifyRecognitionMarketNode(b,n,d,f)},budget()),/NODE_PROOF/);
 }finally{retireRecognitionExtractionSource(s);}
});
test('one existing source reader preserves separate credit, mortgage and annual NIS measures; no monthly income from NIS',async()=>{
 const retail=await run('Средняя ставка по розничным кредитам',rows(marketHtml('Кредиты физическим лицам','8,12%','3,01%')));
 assert.equal(retail.status,'ok');const a=retail.outputs[0]!.outputs[0]!.fact;assert.equal(a.quality,'exact');
 const value=JSON.parse(JSON.stringify(a.value));assert.deepEqual(value.sources[0].facts.map((f:{value:string})=>f.value),['2026-09','8.12% годовых','3.01% годовых']);
 const mortgage=await run('Рыночная ставка по ипотеке',rows());assert.equal(mortgage.status,'ok');const b=mortgage.outputs[0]!.outputs[0]!.fact;assert.equal(b.quality,'exact');assert.match(JSON.parse(JSON.stringify(b.value)).sources[0].notice,/не ПСК/);
 const n='https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi';
 const body='<p>Размер ежегодного накопительного взноса</p><table><tr><th>Год</th><th>Сумма взноса, руб.</th></tr><tr><td>2026</td><td>120 000,06</td></tr></table>';
 const nis=await run('Размер ежегодного взноса НИС',[{url:n,body}]);assert.equal(nis.status,'ok');const c=nis.outputs[0]!.outputs[0]!.fact;assert.equal(c.quality,'exact');assert.equal(c.referenceEligible,false);
 const v=JSON.parse(JSON.stringify(c.value));assert.equal(v.sources[0].facts[1].minor,'12000006');assert.match(v.sources[0].facts[2].label,/Условный месячный эквивалент/);assert.equal(v.personalEligibility,'not_established');
 const wrongYear=await run('Размер ежегодного взноса НИС',[{url:n,body:body.replace('2026','2025')}]);assert.equal(wrongYear.status,'unavailable');
});

test('current market display expires at UTC midnight; no future capture or backwards read clock',async()=>{
 const {marketCaptureCurrent:current}=await import('../src/analyzer-recognition-market-publication.ts');
 const at='2026-10-25T18:00:00.000Z',issue='2026-10-25T18:00:02.000Z';
 assert.equal(current(at,issue,new Date('2026-10-25T23:59:59.999Z')),true);
 assert.equal(current(at,issue,new Date('2026-10-26T00:00:00.000Z')),false);
 assert.equal(current(issue,at,new Date(issue)),false);
 assert.equal(current(at,issue,new Date(at)),false);
 assert.equal(current(at,issue,undefined),false);
});
test('official/2 uses native key-rate SOAP, currency quotation by nominal and whole dated request; no derived reference',async()=>{
 const soapUrl='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',d='2026-10-25';
 const soapRequest='<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRateXML xmlns="http://web.cbr.ru/"><fromDate>2026-07-27T00:00:00.000Z</fromDate><ToDate>2026-10-25T23:59:59</ToDate></KeyRateXML></soap:Body></soap:Envelope>';
 const fx='https://www.cbr.ru/scripts/XML_daily.asp?date_req=25/10/2026';
 const xml='<ValCurs Date="24.10.2026"><Valute><CharCode>CNY</CharCode><Nominal>10</Nominal><Value>123,45</Value></Valute></ValCurs>';
 const pages=[{url:soapUrl,soapRequest,body:'<KR><DT>2026-10-23</DT><Rate>7.23</Rate></KR>'},{url:fx,body:xml}];
 const oracle=async(text:string,p=pages)=>{const a=await run(text,p,d,d+'T10:00:00.000Z','official/2'),r=a.outputs[0]!.outputs[0]!.fact;
  if(r.quality==='unavailable')return {quality:r.quality,src:null,reason:r.reason};
  assert.equal(r.referenceEligible,false);const v=JSON.parse(JSON.stringify(r.value));assert.equal(v.personalEligibility,'not_established');
  return {quality:r.quality,src:v.sources[0],reason:undefined};};
 const kr=await oracle('Покажи ключевую ставку Банка России на 2026-10-25');assert.equal(kr.quality,'exact',kr.reason);assert.equal(kr.src.publishedDate,'2026-10-23');assert.equal(kr.src.facts[0].value,'7,23% годовых');
 const quote=await oracle('Официальный курс CNY на 2026-10-25');assert.equal(quote.quality,'exact',quote.reason);assert.equal(quote.src.publishedDate,'2026-10-24');assert.equal(quote.src.facts[1].value,'10');
 const cv=await oracle('Пересчитай 3,50 CNY в рубли по курсу ЦБ на 2026-10-25');assert.equal(cv.quality,'exact',cv.reason);
 assert.equal(cv.src.facts.at(-1).minor,'4321','3.50 × 123.45 / 10 = 43.2075 RUB, displayed to nearest kopek');
 assert.equal((await oracle('Ключевая ставка ЦБ на 2026-10-25',[{...pages[0]!,soapRequest:soapRequest.replace('25T23','24T23')}])).quality,'unavailable');
 assert.equal((await oracle('Курс USD на 2026-10-25')).quality,'unavailable');
 assert.equal((await oracle('Курс CNY на 2026-10-25',[{url:fx,body:xml.replace('24.10.2026','24.09.2026')}])).quality,'unavailable');
});
test('official guidance is a sourced page, not entitlement; original profile, ambiguity and extra actions cannot request it',async()=>{
 const url='https://www.asv.org.ru/insurance/',qq='Официальный источник: страхование вкладов';
 const a=await run(qq,[{url,body:'<title>Учебная справка АСВ о страховании вкладов</title>'}],day,at,'official/2');
 const f=a.outputs[0]!.outputs[0]!.fact;assert.equal(f.quality,'partial');assert.equal(f.referenceEligible,false);
 const v=JSON.parse(JSON.stringify(f.value));assert.equal(v.sources[0].url,url);assert.match(v.sources[0].notice,/не подтверждает применимость/);assert.equal(v.resultScope,'source_page_only_no_applicability');
 for(const [text,profile] of [[qq,'market/1'],['Курс USD и EUR на сегодня','official/2'],['Курс USD в моем банке','official/2'],['Какая ключевая ставка или процент по вкладу','official/2'],['Верни сумму налога на вклад','official/2'],['Переведи 5 USD и 90 EUR в рубли','official/2'],['Курс USD на 2026-02-31','official/2']] as const){
  const s=source(text);try{assert.equal(bindRecognitionMarketDisplay(s,'market',profile),null,text);}finally{retireRecognitionExtractionSource(s);}
 }
});
