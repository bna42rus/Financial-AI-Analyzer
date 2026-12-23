import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from '../src/server.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {installRecognitionMarketProfile} from '../src/analyzer-recognition-market-publication.ts';
import {replayRecognitionMarketPages,retireRecognitionMarketPages} from '../src/analyzer-recognition-market-display.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';

test('ordinary market read posts a dated display only, cold replay under identical source, no retention after retirement',{timeout:90000},async t=>{
 const h=await setupExactUnifiedArchiveTwoMonthFixture(t,39768),{config,pg}=h;
 const at=new Date().toISOString(),y=at.slice(0,4),url='https://rosvoenipoteka.ru/rp/lichnaya_informaciya/ejegodnie_vznosi';
 const page='<p>Размер ежегодного накопительного взноса</p><table><tr><th>Год</th><th>Сумма взноса, руб.</th></tr><tr><td>'+y+'</td><td>120 000,06</td></tr></table>';
 const d=at.slice(0,10),from=new Date(d+'T00:00:00Z');from.setUTCDate(from.getUTCDate()-90);
 const soapRequest='<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRateXML xmlns="http://web.cbr.ru/"><fromDate>'+from.toISOString()+'</fromDate><ToDate>'+d+'T23:59:59</ToDate></KeyRateXML></soap:Body></soap:Envelope>';
 const pages=[{url,body:page},{url:'https://government.ru/news/52278/',body:'<html>ИТ-ипотека: учебная справка.</html>'},
  {url:'https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx',soapRequest,body:'<KR><DT>'+d+'</DT><Rate>7.23</Rate></KR>'},
  {url:'https://www.cbr.ru/scripts/XML_daily.asp?date_req='+d.split('-').reverse().join('/'),body:'<ValCurs Date="'+d.split('-').reverse().join('.')+'"><Valute><CharCode>CNY</CharCode><Nominal>10</Nominal><Value>123,45</Value></Valute></ValCurs>'},
  {url:'https://www.asv.org.ru/insurance/',body:'<title>Учебная справка АСВ о страховании вкладов</title>'}];
 const start=async(rows:typeof pages|undefined,profile:'market/1'|'official/2'='official/2')=>{
  const archive=recognitionCalendarTrust(h.provider);assert.ok(isOperatorStatementArchive(archive));
  const rt=await issueRecognitionApplicationRuntime(config,archive);
  const c=rows&&replayRecognitionMarketPages(at,rows),retire=c&&installRecognitionMarketProfile(config,rt,h.enrollment.scope.ownerId,c,profile);
  const server=await createServer(config,undefined,rt);
  try{await server.fastify.listen({host:'127.0.0.1',port:39768});}
  catch(e){await server.close();retire?.();if(c)retireRecognitionMarketPages(c);retireRecognitionDeterministicRuntime(rt);throw e;}
  return async()=>{try{await server.close();}finally{retire?.();if(c)retireRecognitionMarketPages(c);retireRecognitionDeterministicRuntime(rt);}};
 };
 const post=async(path:string,body:object,cookie=h.ownerCookie)=>{
  const r=await fetch(config.baseURL+'/finance/'+path,{method:'POST',headers:{origin:config.origin,cookie,'content-type':'application/json'},
   body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});return {s:r.status,v:await r.json()};
 };
 const generation=h.enrollment.scope.generation;
 let stop=await start(pages);
 try{
  const c=await post('analyzer-context',{generation});assert.equal(c.s,200,JSON.stringify(c.v));
  const fresh=async(text:string)=>{const chatId=randomUUID();const r=await post('analyzer-chat',{id:chatId,create:true});assert.equal(r.s,200);
   return {id:randomUUID(),generation,chatId,chatEpoch:r.v.chatEpoch,globalRevision:c.v.revision,text};};
  const saved:{q:Awaited<ReturnType<typeof fresh>>;a:object}[]=[];
  for(const [text,verdict,pattern] of [['Размер ежегодного взноса НИС','ok',/120[ \u00a0\u202f]?000,06/],
    ['Ставка по ИТ-ипотеке','partial',/Подтверждённой средневзвешенной ставки в источнике нет/],
    ['Покажи средние ставки по вкладам','unavailable',/Данных недостаточно/],
    ['Ключевая ставка ЦБ на '+d,'ok',/7,23% годовых/],
    ['Пересчитай 3,50 CNY в рубли по курсу ЦБ на '+d,'ok',/43,21 ₽/],
    ['Официальный источник: страхование вкладов','partial',/Сама ссылка не подтверждает применимость/] ] as const){
   const q=await fresh(text);const r=await post('analyzer-task',q);
   assert.equal(r.s,200,JSON.stringify(r.v));assert.equal(r.v.result.status,verdict,JSON.stringify(r.v));assert.equal(r.v.result.understandingCalls,0);
   assert.match(r.v.result.planDigest,/^[a-f0-9]{64}$/);assert.match(r.v.answer.text,/Учебный снимок официального источника/);
   assert.match(r.v.answer.text,pattern);assert.equal(r.v.answer.calculation,undefined);
   const audit=await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[h.enrollment.scope.ownerId,q.id]);
   const receipt=audit.rows[0]?.receipt;assert.deepEqual(receipt.calls,[]);assert.ok(receipt.conversation.publication);
   saved.push({q,a:r.v.answer});
  }
  const visible=async(q:typeof saved[number]['q'],expected:string|undefined)=>{
   const s=await post('analyzer-state',{chatId:q.chatId,search:''});assert.equal(s.s,200,JSON.stringify(s.v));
   const m=s.v.chats.find((x:{id:string})=>x.id===q.chatId)?.messages.find((x:{id:string})=>x.id===q.id);assert.ok(m);
   if(expected){assert.equal(m.recognitionDisplay.kind,'current_verified');assert.equal(m.answer.text,expected);}
   else{assert.equal(m.recognitionDisplay.kind,'historical_unavailable');assert.doesNotMatch(m.answer.text,/120[ \u00a0\u202f]?000|официального источника на/);}
  };
  await stop();stop=await start(pages);
  for(const {q,a} of saved){const rr=await post('analyzer-task',q);assert.equal(rr.s,200,JSON.stringify(rr.v));assert.equal(rr.v.result.replayed,true);assert.deepEqual(rr.v.answer,a);
   await visible(q,rr.v.answer.text);
   assert.ok([403,404].includes((await post('analyzer-state',{chatId:q.chatId,search:''},h.foreignCookie)).s));
  }
  await stop();stop=await start(pages,'market/1');
  for(const {q,a} of saved.slice(0,3)){const rr=await post('analyzer-task',q);assert.equal(rr.s,200,JSON.stringify(rr.v));assert.deepEqual(rr.v.answer,a);}
  for(const {q} of saved.slice(3)){const rr=await post('analyzer-task',q);assert.equal(rr.s,409,JSON.stringify(rr.v));await visible(q,undefined);}
  for(const changed of [[...pages.slice(1),{url,body:page.replace('120 000,06','119 000,00')}],undefined]){
   await stop();stop=await start(changed);
   const q=saved[0]!.q;const rr=await post('analyzer-task',q);assert.equal(rr.s,409,JSON.stringify(rr.v));await visible(q,undefined);
  }
  const rows=await pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request) AS attempts,(SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,(SELECT count(*)::int FROM finance.analyzer_dependency) AS tx,(SELECT count(*)::int FROM finance.analyzer_statement_dependency) AS files');
  assert.deepEqual(rows.rows[0],{attempts:0,holds:0,tx:0,files:0});
 }finally{await stop();}
});
