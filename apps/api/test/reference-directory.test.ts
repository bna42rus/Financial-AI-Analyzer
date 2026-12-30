import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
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
test('program withdrawal survives publisher outage and process restart; only fresh confirmed terms can reopen it',async()=>{
 const pg=await postgresFixture({beforeProgramGuardMigration:true});
 const ok=(v:string,explicit:boolean)=>new Response('<title>Сельская ипотека</title><article><h1>Сельская ипотека</h1><p>Описание государственной программы для сельских населённых пунктов. '+(explicit?'Статус программы: действует.':'')+'</p><h4>Процентная ставка</h4><p>до '+v+' % годовых</p><h4>Срок кредита</h4></article>');
 const withdrawn=()=>new Response('<title>Сельская ипотека</title><article><h1>Сельская ипотека</h1><p>Описание государственной программы для сельских населённых пунктов. Статус программы: приостановлена.</p></article>');
 const down=()=>new Response(null,{status:503});
 try{
  await pg.owner.query("INSERT INTO public_reference.refresh(id,due_at) SELECT unnest($1::text[]),now()+interval '1 day'",[directory.map(s=>s.id)]);
  // Upgrade from 0081: do not infer continued availability from erased attempt history.
  const it=directory.find(s=>s.id==='mortgage_it')!;
  await pg.owner.query('UPDATE public_reference.refresh SET checked_at=now(),attempts=$2 WHERE id=$1',[it.id,JSON.stringify([{role:'reserve',url:it.reserve,status:'failed',error:'FINANCIAL_SOURCE_PROGRAM_INACTIVE'}])]);
  await pg.owner.query("UPDATE public_reference.refresh SET checked_at=now(),attempts='[]' WHERE id='mortgage_military'");
  await pg.owner.query(await readFile(new URL('../../../packages/database/migrations/0082_public_program_withdrawal.sql',import.meta.url),'utf8'));
  const migration=(await referenceReport(pg.control)).sources;
  assert.equal(migration.find(s=>s.id===it.id)?.status,'withdrawn');
  assert.equal(migration.find(s=>s.id==='mortgage_military')?.status,'confirmation_required');
  await pg.owner.query("UPDATE public_reference.refresh SET due_at=now()+interval '1 day'");
  const go=async(primary:()=>Response,reserve:()=>Response)=>{
   const calls:string[]=[]; await pg.owner.query('UPDATE public_reference.refresh SET due_at=now() WHERE id=$1',[spec.id]);
   await refreshReferenceTick(pg.control,async u=>{calls.push(String(u));if(String(u)===spec.primary)return primary();assert.equal(String(u),spec.reserve);return reserve();});
   assert.deepEqual(calls,[spec.primary,spec.reserve]);return (await referenceReport(pg.control)).sources.find(s=>s.id===spec.id)!;
  };
  await go(()=>ok('3',false),down);
  const values=async()=>(await readReference(pg.finance,spec.request,today)).sources[0]!.facts.filter(f=>f.unit==='percent').map(f=>f.value);
  assert.deepEqual(await values(),['до 3% годовых']);
  const deny=async()=>assert.rejects(readReference(pg.finance,spec.request,today),/FINANCIAL_SOURCE_PROGRAM_INACTIVE/);
  const closed=await go(()=>ok('3',true),withdrawn);assert.equal(closed.status,'withdrawn');assert.equal(closed.incidentSince,null);await deny();
  const noNetwork=await go(down,down);assert.equal(noNetwork.status,'withdrawn');assert.equal(noNetwork.holdSince,closed.holdSince);
  assert.ok(noNetwork.incidentSince);assert.deepEqual(noNetwork.attempts.map(a=>a.error),['HTTP_503','HTTP_503']);await deny();
  // Fresh process, clean module state and new finance DB session. Local disposable fixture credentials only.
  const {host,port,user,password,database}=pg.finance.options;
  const cold=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',`
   import fs from 'node:fs'; import {Pool} from 'pg'; import {readReference} from './src/reference-directory.ts';
   const {config,req,date}=JSON.parse(fs.readFileSync(0,'utf8'));const db=new Pool(config);
   try{await readReference(db,req,date);process.exitCode=2;}catch(e){if(e.code!=='FINANCIAL_SOURCE_PROGRAM_INACTIVE')process.exitCode=3;}finally{await db.end();}
  `],{cwd:new URL('../',import.meta.url),timeout:20000,input:JSON.stringify({config:{host,port,user,password,database},req:spec.request,date:today})});assert.equal(cold.status,0);
  // A contradictory publisher or the withdrawing site's unqualified old rate cannot release the hold.
  assert.equal((await go(()=>ok('3',true),down)).status,'withdrawn');await deny();
  assert.equal((await go(down,()=>ok('4',false))).status,'withdrawn');await deny();
  const restored=await go(()=>ok('3',true),()=>ok('4',true));assert.equal(restored.status,'ok');assert.equal(restored.holdSince,null);
  assert.deepEqual(await values(),['до 4% годовых']);
  assert.equal((await go(down,down)).status,'outage');assert.deepEqual(await values(),['до 4% годовых']);
  assert.equal((await pg.owner.query('SELECT count(*)::int n FROM public_reference.snapshot WHERE source_id=$1',[spec.id])).rows[0].n,2);
 }finally{await pg.close();}
});

test('independent IT bulletin: scoped maximum, deadline, ambiguity, withdrawal and expiry even during outage',async()=>{
 const it=directory.find(s=>s.id==='mortgage_it')!,day='2026-12-25T10:00:00Z';
 // Short synthetic equivalent markup, no third-party page stored in the repository.
 const bulletin=(additional='')=>new Response('<h1>Федеральная IT-ипотека</h1><p>16 декабря 2026</p><h2>Как работает льготная программа сейчас</h2><ul><li>Максимальная процентная ставка по кредиту выросла с 4 до 7% годовых.</li>'+additional+'</ul><h2>Что ждет айтишников с 1 января</h2><p>Договор по действующим федеральным условиям можно до 31 декабря 2026 года включительно.</p>');
 const down=()=>new Response(null,{status:403});
 const io:typeof fetch=async u=>String(u)===it.independent?bulletin():down();
 const got=await collectReference(it,day,io);assert.equal(got.healthy,true);assert.equal(got.attempts.length,3);
 const doc=got.observed!.default![0]!;assert.equal(doc.url,it.independent);assert.equal(doc.publishedDate,'2026-12-16');
 assert.deepEqual(doc.facts.map(f=>f.value),['до 7% годовых','2026-12-31']);
 const expired=await collectReference(it,'2027-01-01T10:00:00Z',io);assert.equal(expired.healthy,false);
 assert.equal(expired.attempts.at(-1)?.error,'FINANCIAL_SOURCE_PROGRAM_INACTIVE');
 const broken=await collectReference(it,day,async u=>String(u)===it.independent?bulletin('<li>процентная ставка 9% другой программы</li>'):down());assert.equal(broken.healthy,false);
 const wrong=await collectReference(it,day,async u=>String(u)===it.independent?bulletin():new Response('<title>ИТ-ипотека</title><article><h1>ИТ-ипотека</h1>Программа жилищного кредитования для работников ИТ-компаний.<h2>Процентная ставка</h2><p>до 4 % годовых</p><h2>Срок</h2></article>'));
 assert.equal(wrong.healthy,false);assert.ok(wrong.attempts.some(a=>a.error==='FINANCIAL_SOURCE_RULE_CONFLICT'));
 const held=await collectReference(it,day,io,day.slice(0,10),[it.primary]);assert.equal(held.healthy,false);
 const row={target:'2026-12-31',observed_at:new Date('2026-12-31T12:00:00Z'),quality:'values',facts:{default:[{...doc,facts:doc.facts.slice(0,1)}]}};
 await assert.rejects(readReference({query:async()=>({rows:[row]})} as never,it.request,'2027-01-01'),/FINANCIAL_SOURCE_STALE/);
});

test('official legal reference never promotes a title, an altered opinion, missing date or unavailable page to a rule',async()=>{
 const rule=directory.find(s=>s.id==='consumer_credit_repayment')!;
 assert.equal(rule.request.kind,'official_guidance');assert.equal(rule.reserve,undefined);
 for(const body of ['<title>Досрочный возврат</title>','<h1>Взимание комиссии за досрочный возврат кредита</h1><p>Договор всё определяет.</p>','<h1>Другие условия</h1>Ответственное структурное подразделение. Последнее обновление страницы: 09.11.2026']){
  let n=0;const r=await collectReference(rule,'2026-12-30T01:00:00.000Z',async(url,init)=>{n++;assert.equal(url,rule.primary);assert.equal(init?.redirect,'error');return new Response(body);});assert.equal(n,1);assert.equal(r.healthy,false);assert.equal(r.observed,null);
 }
});
