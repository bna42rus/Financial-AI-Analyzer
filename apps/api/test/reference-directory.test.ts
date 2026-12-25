import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectReference} from '../src/reference-collect.ts';
import {directory} from '../src/reference-directory-spec.ts';
import {readReference,referenceReport,refreshReferenceTick,requestReferenceRefresh} from '../src/reference-directory.ts';
import {postgresFixture} from './postgres.ts';
import {createServer} from '../src/server.ts';
import {randomBytes} from 'node:crypto';
const spec=directory.find(s=>s.id==='mortgage_rural')!,today=new Date().toISOString().slice(0,10),at=today+'T12:00:00.000Z';
const page=(rate:string)=>new Response('<html><title>Сельская ипотека</title><article><h1>Сельская ипотека</h1><p>Мера поддержки для граждан в сельских населённых пунктах.</p><h4>Процентная ставка</h4><p>от 0,1 до '+rate+' % годовых</p><h4>Срок по кредитному договору</h4></article></html>');
test('official reserve, guidance-only distinction, ambiguous number and outage',async()=>{
 const urls:string[]=[];
 const result=await collectReference(spec,at,async(u,i)=>{urls.push(String(u));assert.equal(i?.redirect,'error');return String(u)===spec.primary?new Response(null,{status:403}):page('3');});
 assert.deepEqual(urls,[spec.primary,spec.reserve]);assert.equal(result.healthy,true);assert.equal(result.attempts[0]?.error,'HTTP_403');
 assert.deepEqual(result.observed?.default?.[0]?.facts.filter(f=>f.unit==='percent').map(f=>f.value),['0,1–3% годовых']);
 const ended=await collectReference(spec,at,async()=>new Response('<title>Сельская ипотека</title><article><h1>Сельская ипотека</h1><p>Описание государственной программы для сельских населённых пунктов. Программа действует до 01.01.2020.</p></article>'));
 assert.equal(ended.healthy,false);assert.equal(ended.attempts[0]?.error,'FINANCIAL_SOURCE_PROGRAM_INACTIVE');
 const dead=await collectReference(spec,at,async()=>new Response(null,{status:403}));assert.equal(dead.observed,null);assert.equal(dead.healthy,false);
 const unrelated=await collectReference(spec,at,async()=>new Response('<title>Сайт банка</title><p>Карта сайта: Сельская ипотека, ставка до 7% годовых</p>'));assert.equal(unrelated.observed,null);
});
test('public directory: real PG persistence, no user network, deduplicated outage, partial fallback, stale and restored',async()=>{
 const pg=await postgresFixture();let app:Awaited<ReturnType<typeof createServer>>|undefined;
 try{
  app=await createServer({profile:'control',pool:pg.control,baseURL:'http://127.0.0.1:39101',origin:'http://127.0.0.1:39102',wrappingKey:randomBytes(32),authSecret:randomBytes(32).toString('hex'),environment:'test'});
  const denied=await app.app.inject({method:'GET',url:'/control/analyzer-sources'});assert.ok([401,403].includes(denied.statusCode));
  const cross=await app.app.inject({method:'POST',url:'/control/analyzer-sources/recheck',headers:{origin:'http://wrong.test'},payload:{id:spec.id}});assert.equal(cross.statusCode,403);
  await assert.rejects(pg.finance.query("INSERT INTO public_reference.refresh(id)VALUES('x')"),/permission denied/);
  await assert.rejects(pg.control.query('SELECT * FROM finance.payment_plan_series'),/permission denied/);
  await pg.owner.query("INSERT INTO public_reference.refresh(id,due_at) SELECT unnest($1::text[]),now()+interval '1 day'",[directory.map(s=>s.id)]);
  await assert.rejects(readReference(pg.finance,spec.request,today),/FINANCIAL_SOURCE_UNAVAILABLE/);
  assert.equal(await requestReferenceRefresh(pg.control,spec.id),true);assert.equal(await requestReferenceRefresh(pg.control,spec.id),false);
  let mode='reserve';let n=0;const io:typeof fetch=async u=>{n++;return mode==='dead'||String(u)===spec.primary?new Response(null,{status:403}):page(mode==='changed'?'2':'3');};
  const again=async()=>{await pg.owner.query("UPDATE public_reference.refresh SET due_at=now() WHERE id=$1",[spec.id]);await refreshReferenceTick(pg.control,io);};
  await again();assert.equal(n,2);const first=(await readReference(pg.finance,spec.request,today)).sources[0]!;assert.equal(n,2);assert.equal(first.url,spec.reserve);
  mode='dead';await again();const incident=(await referenceReport(pg.control)).sources.find(s=>s.id===spec.id)!;assert.ok(incident.incidentSince);assert.equal(incident.status,'outage');assert.match((await readReference(pg.finance,spec.request,today)).sources[0]!.notice!,/последняя проверенная/);
  await again();assert.equal((await referenceReport(pg.control)).sources.find(s=>s.id===spec.id)?.incidentSince,incident.incidentSince);
  await pg.owner.query("UPDATE public_reference.snapshot SET target_day=target_day-10,observed_at=observed_at-interval '10 days' WHERE source_id=$1",[spec.id]);
  await assert.rejects(readReference(pg.finance,spec.request,today),/FINANCIAL_SOURCE_STALE/);
  mode='changed';await again();const healed=(await referenceReport(pg.control)).sources.find(s=>s.id===spec.id)!;assert.equal(healed.status,'ok');assert.equal(healed.incidentSince,null);assert.ok(healed.recoveredAt);assert.match(healed.documents[0]!.facts[1]!.value,/2%/);
  const archives=await pg.owner.query('SELECT count(*)::int n FROM public_reference.snapshot WHERE source_id=$1',[spec.id]);assert.equal(archives.rows[0].n,2);
  const hist={kind:'currency',currency:'USD',date:'2020-03-25',amount:'7.25'};
  await assert.rejects(readReference(pg.finance,hist,today),/HISTORY_PENDING/);
  const req=await pg.owner.query('SELECT id,to_char(day,\'YYYY-MM-DD\') AS day FROM public_reference.backfill');assert.deepEqual(req.rows,[{id:'currency',day:'2020-03-25'}]);
  await refreshReferenceTick(pg.control,async()=>new Response('<ValCurs Date="25.03.2020"><Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Value>68,50</Value></Valute><Valute><CharCode>EUR</CharCode><Nominal>10</Nominal><Value>795,50</Value></Valute></ValCurs>'));
  const historical=await readReference(pg.finance,hist,today);assert.equal(historical.sources[0]!.facts.at(-1)?.minor,'49663');
  await assert.rejects(readReference(pg.finance,{kind:'currency',currency:'USD'},today),/UNAVAILABLE/);
 }finally{await app?.close();await pg.close();}
});
