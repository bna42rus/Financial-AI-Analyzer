import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {isAbsolute} from 'node:path';
import {test} from 'node:test';
import {chromium,devices,expect} from '@playwright/test';
import type {Page,Response} from '@playwright/test';
import {createServer} from '../src/server.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionProtectedCategoryComparisonView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {launchExactUnifiedArchivePilot} from './recognition-exact-unified-archive-listener.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';
import {archivedBrowserPilotPath as pilotPath,archivedBrowserPilotRun as runPath,archivedBrowserPilotState as statePath,openExactArchiveBrowserRelay} from './recognition-exact-unified-archive-browser-relay.ts';
import {inspectPilotBrowserDistribution,pilotLoopbackOrigin,pilotSha256} from './recognition-synthetic-pilot-browser-socket.ts';

const output=/Итого:\s*350,00 ₽\s*→\s*400,00 ₽;\s*изменение\s*\+50,00 ₽;\s*\+14,28 %/u;
const money=/[0-9]\s*₽|Чистые расходы по категориям по двум сверенным периодам|current_verified/u;
const norm=(s:string)=>s.replace(/\s+/gu,' ').trim();
const host='127.0.0.1';
const title='Синтетический пилот анализатора',runLabel='Сравнить расходы',stateLabel='Проверить сохранённый результат';
function tcpClosed(port:number):Promise<boolean>{
 return new Promise(ok=>{
  const s=connect(port,host);s.setTimeout(1500);
  s.once('connect',()=>{s.destroy();ok(false);});s.once('timeout',()=>{s.destroy();ok(false);});
  s.once('error',(e:NodeJS.ErrnoException)=>ok(e.code==='ECONNREFUSED'));
 });
}
const capture=(origin:string,path:string,method='POST')=>(r:Response)=>{
 const u=new URL(r.url());return u.origin===origin&&u.pathname===path&&!u.search&&r.request().method()===method;
};

// Browser automation never sets a cookie, submits a raw task/ID or fulfils a
// network response. Finance's compiled UI is used for genuine DOM sign-in
// only. The independent panel directly binds that same browser origin.
test('standalone archive pilot renders only live signed fixed-case state after real DOM auth, reload and March withdrawal',{timeout:115_000},async t=>{
 const revision=process.env.CASHNEURO_TEST_BROWSER_REVISION,dist=process.env.CASHNEURO_TEST_BROWSER_DIST,exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 assert.ok(revision&&/^[a-f0-9]{40}$/u.test(revision)&&dist&&isAbsolute(dist)&&exe&&isAbsolute(exe),'exact local distribution and vetted Chromium required');
 const viewport=process.env.CASHNEURO_TEST_BROWSER_VIEW??'desktop';assert.ok(viewport==='desktop'||viewport==='touch');
 const pilotPort=39765,authPort=39766,origin=pilotLoopbackOrigin(pilotPort),authURL=pilotLoopbackOrigin(authPort);
 const artifact=await inspectSyntheticCandidateArtifact();assert.equal(artifact.revision,revision);
 const compiled=await inspectPilotBrowserDistribution(dist,revision,origin);
 const h=await setupExactUnifiedArchiveTwoMonthFixture(t,pilotPort,{browserAuth:true});assert.ok(h.browserAuth);
 const fixtureAuth=h.browserAuth;assert.equal(h.config.baseURL,origin);assert.equal(h.config.origin,origin);
 const scope=h.enrollment.scope;assert.ok(h.tasks.length===1&&h.tasks[0]?.body.id===scope.requestId);
 const costs=async()=>((await h.pg.owner.query(`SELECT
  (SELECT count(*)::int FROM commerce.analyzer_request) AS attempts,
  (SELECT count(*)::int FROM commerce.ai_cost_reservation) AS holds,
  (SELECT count(*)::int FROM commerce.analyzer_usage) AS units`)).rows[0]);
 const claim=async()=>((await h.pg.owner.query(`SELECT q.state,q.expected,q.request,q.reply,a.receipt,m.answer,c.conversation
  FROM finance.analyzer_task_request q JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id)
  JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id)
  JOIN finance.assistant_conversation c ON (c.user_id,c.chat_id,c.chat_epoch,c.generation)=(q.user_id,q.chat_id,q.chat_epoch,q.generation)
  WHERE q.user_id=$1 AND q.id=$2`,[scope.ownerId,scope.requestId])).rows[0]);
 let relay:Awaited<ReturnType<typeof openExactArchiveBrowserRelay>>|undefined,stock:Awaited<ReturnType<typeof createServer>>|undefined;
 let launcher:Awaited<ReturnType<typeof launchExactUnifiedArchivePilot>>|undefined,browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
 const seen={pageErrors:0,externalRequests:0,blockedRawRequests:0,pilotPosts:[] as string[],stockCompiledEntries:0};
 const phase={value:'INITIAL'};
 const mark=(next:string)=>{phase.value=next;console.log('D63_PHASE '+next);};
 try{
  mark('START_TEMPORARY_STOCK_AUTH');
  stock=await createServer({...h.config,baseURL:authURL});
  assert.equal(await stock.fastify.listen({host,port:authPort}),authURL);
  relay=await openExactArchiveBrowserRelay(pilotPort,authPort,compiled);
  mark('START_CHROMIUM');
  browser=await chromium.launch({executablePath:exe,args:['--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  const {defaultBrowserType:_,...device}=devices[viewport==='touch'?'iPhone 13':'Desktop Chrome']!;
  const pageFor=async(actor:typeof fixtureAuth.owner)=>{
   assert.ok(browser);
   const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.href==='about:blank')return route.fallback();
    if(u.origin!==origin){seen.externalRequests++;return route.abort();}
    return route.fallback(); // Do not replace/route the actual pilot response.
   });
   const page=await context.newPage();page.setDefaultTimeout(18000);
   page.on('pageerror',()=>{seen.pageErrors++;});
   page.on('request',req=>{
    const path=new URL(req.url()).pathname;
    if(['/finance/analyzer-query','/finance/analyzer-task','/finance/analyzer-state','/finance/analyzer-propose','/finance/commit'].includes(path))seen.blockedRawRequests++;
    if(path===runPath||path===statePath)seen.pilotPosts.push(path+':'+req.method()+':'+req.postData());
   });
   mark('LOAD_COMPILED_STOCK_ENTRY');
   const response=page.waitForResponse(capture(origin,'/'+compiled.entry,'GET'));
   await page.goto(origin+'/#login',{waitUntil:'domcontentloaded'});
   const entry=await response;assert.equal(entry.status(),200);assert.equal(pilotSha256(await entry.body()),compiled.entrySha256);seen.stockCompiledEntries++;
   mark('SUBMIT_ORDINARY_AUTH_FORM');
   const signedIn=page.waitForResponse(capture(origin,'/auth/sign-in/email'));
   await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
   await page.getByRole('button',{name:'Войти',exact:true}).click();assert.equal((await signedIn).status(),200);
   mark('VERIFY_ORDINARY_AUTH_NAVIGATION');
   await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
   return page;
  };
  mark('REAL_DOM_AUTH_BOTH_ACTORS');
  const page=await pageFor(fixtureAuth.owner),foreign=await pageFor(fixtureAuth.foreign);
  const issuedCookie=async(p:Page)=>(await p.context().cookies(origin)).map(c=>c.name+'='+c.value).join('; ');
  mark('VERIFY_BROWSER_ISSUED_SESSION');
  const ownerCookie=await issuedCookie(page),foreignCookie=await issuedCookie(foreign);
  assert.ok(ownerCookie&&foreignCookie&&ownerCookie!==foreignCookie&&ownerCookie!==h.ownerCookie&&foreignCookie!==h.foreignCookie);
  assert.equal(await fixtureAuth.newEnrollmentFromBrowserCookie(foreignCookie),null);
  const enrollment=await fixtureAuth.newEnrollmentFromBrowserCookie(ownerCookie);assert.ok(enrollment);
  assert.notEqual(enrollment.scope.sessionId,scope.sessionId);
  assert.deepEqual({...enrollment.scope,sessionId:scope.sessionId},scope);
  assert.equal(await claim(),undefined);
  // Free the original browser origin. Then the browser navigates directly
  // to the actual pilot on that exact socket; the auth relay is gone.
  mark('LEAVE_STOCK_DOCUMENTS');
  await Promise.all([page.goto('about:blank'),foreign.goto('about:blank')]);
  mark('CLOSE_TEMPORARY_STOCK_SOCKET');
  await relay.close();relay=undefined;await stock.close();stock=undefined;
  assert.ok(await tcpClosed(pilotPort)&&await tcpClosed(authPort));
  mark('DIRECT_ACTUAL_PILOT');
  const start=(provider=h.provider,pin=enrollment)=>launchExactUnifiedArchivePilot(h.config,provider,pin,h.tasks,h.anchorFiles,h.expectedEntrySha256);
  launcher=await start(); assert.equal(launcher.address,origin);
  const htmlSha=createHash('sha256').update(await readFile(new URL('./recognition-exact-unified-archive-browser.html',import.meta.url))).digest('hex');
  const moduleSha=createHash('sha256').update(await readFile(new URL('./recognition-exact-unified-archive-browser.mjs',import.meta.url))).digest('hex');
  const load=async(p:Page,reload=false)=>{
   const prior=await p.evaluate(()=>performance.timeOrigin),before=seen.pilotPosts.length;
   const script=p.waitForResponse(capture(origin,pilotPath+'/client.js','GET'));
   const html=reload?await p.reload({waitUntil:'domcontentloaded'}):await p.goto(origin+pilotPath,{waitUntil:'domcontentloaded'});
   assert.ok(html);assert.equal(html.status(),200);assert.equal(await html.headerValue('cache-control'),'no-store');
   assert.match(await html.headerValue('content-security-policy')??'',/connect-src 'self'/u);
   assert.equal(pilotSha256(await html.body()),htmlSha);
   const js=await script;assert.equal(js.status(),200);assert.equal(pilotSha256(await js.body()),moduleSha);
   assert.notEqual(await p.evaluate(()=>performance.timeOrigin),prior);
   await expect(p.getByRole('heading',{name:title,exact:true})).toBeVisible();
   await expect(p.getByRole('button',{name:stateLabel,exact:true})).toBeEnabled();
   await expect(p.getByRole('button',{name:runLabel,exact:true})).toBeEnabled();
   await expect(p.getByText(output)).toHaveCount(0);assert.equal(seen.pilotPosts.length,before,'no implicit POST on document load');
   await expect(p.locator('input,textarea,select,iframe')).toHaveCount(0);
  };
  await load(page);
  const foreignGets=seen.pilotPosts.length,denial=await foreign.goto(origin+pilotPath,{waitUntil:'domcontentloaded'});
  assert.ok(denial);assert.equal(denial.status(),401);assert.equal(await denial.headerValue('cache-control'),'no-store');
  assert.doesNotMatch(await denial.text(),money);
  await expect(foreign.getByRole('button',{name:runLabel,exact:true})).toHaveCount(0);
  assert.equal(seen.pilotPosts.length,foreignGets);await page.bringToFront();
  const know=async(r:Response)=>{
   assert.equal(r.status(),200);assert.equal(await r.headerValue('cache-control'),'no-store');
   assert.deepEqual(r.request().postDataJSON(),{});
   const value=await r.json();assert.deepEqual(Object.keys(value).sort(),['status','text']);assert.equal(value.status,'current_verified');
   assert.equal(typeof value.text,'string');assert.match(norm(value.text),output);
   assert.match(value.text,/Транспорт: 110,01 ₽ → 310,05 ₽; изменение \+200,04 ₽; \+181,83 %/u);
   assert.match(value.text,/Еда вне дома: 239,99 ₽ → 89,95 ₽; изменение −150,04 ₽; −62,51 %/u);
   const result=page.getByRole('region',{name:'Подтверждённый результат',exact:true});
   await expect(result.getByText(output)).toBeVisible();
   assert.equal(norm(await result.innerText()),norm(value.text));
   return value as {status:'current_verified';text:string};
  };
  mark('EXPLICIT_CLICK_NATIVE_TASK_AND_CURRENT_STATE');
  const activeRun=page.waitForResponse(capture(origin,runPath)),activeState=page.waitForResponse(capture(origin,statePath));
  await page.getByRole('button',{name:runLabel,exact:true}).click();
  const initial=await activeRun;assert.equal(initial.status(),200);assert.equal(await initial.headerValue('cache-control'),'no-store');
  assert.deepEqual(initial.request().postDataJSON(),{});assert.deepEqual(await initial.json(),{status:'completed'});
  const verified=await know(await activeState);
  const signed=await claim();assert.ok(signed);assert.equal(signed.state,'completed');
  assert.equal(signed.expected.protectedLedgerView,recognitionProtectedCategoryComparisonView);
  assert.equal(signed.expected.protectedComparisonProfile,recognitionUnifiedProtectedComparisonProfile);
  assert.equal(signed.conversation.head,scope.requestId);assert.match(signed.conversation.mac,/^[a-f0-9]{64}$/u);
  assert.equal(signed.receipt.conversation.publication.mac,signed.conversation.mac);assert.deepEqual(signed.receipt.calls,[]);
  assert.equal(signed.reply.answer.text,protectedLedgerViewPlaceholder);assert.equal(signed.answer.text,protectedLedgerViewPlaceholder);
  const forbidden=[scope.requestId,scope.chatId,scope.generation,enrollment.scope.sessionId,signed.conversation.mac,...h.anchorFiles];
  for(const id of forbidden)assert.ok(!verified.text.includes(id));
  const refresh=async()=>{
   const [r]=await Promise.all([page.waitForResponse(capture(origin,statePath),{timeout:14000}),
    page.getByRole('button',{name:stateLabel,exact:true}).click({timeout:8000})]);
   return r;
  };
  const declined=async(r:Response)=>{
   assert.equal(r.status(),409);assert.equal(await r.headerValue('cache-control'),'no-store');
   assert.deepEqual(r.request().postDataJSON(),{});
   // The UI intentionally discards a non-200 Fetch body. Do not deadlock
   // waiting for an unconsumed CDP body; raw API refusal/body is covered
   // independently by the authenticated D62 TCP witness. Verify actual
   // browser network denial and its resulting literal DOM separately.
   await expect(page.getByText(output)).toHaveCount(0);
   await expect(page.getByText('Сохранённый расчёт недоступен.',{exact:true})).toBeVisible();
  };
  mark('HARD_RELOAD_THEN_EXPLICIT_CURRENT');
  await load(page,true);assert.deepEqual(await know(await refresh()),verified);assert.deepEqual(await claim(),signed);
  mark('NEW_DIRECT_LISTENER_AND_REAL_CURRENT_COOKIE');
  await launcher.close();launcher=undefined;assert.ok(await tcpClosed(pilotPort));
  // Ordinary startup cannot serve the pilot even while both sources and the
  // exact signed head are still current. No fabricated transcript or fallback.
  stock=await createServer(h.config);assert.equal(await stock.fastify.listen({host,port:pilotPort}),origin);
  const stillCurrentButStock=await page.goto(origin+pilotPath,{waitUntil:'domcontentloaded'});
  assert.ok(stillCurrentButStock);assert.equal(stillCurrentButStock.status(),404);
  assert.doesNotMatch(await stillCurrentButStock.text(),money);assert.deepEqual(await claim(),signed);
  await stock.close();stock=undefined;assert.ok(await tcpClosed(pilotPort));
  const pin=await fixtureAuth.newEnrollmentFromBrowserCookie(ownerCookie);assert.ok(pin);assert.equal(pin.scope.sessionId,enrollment.scope.sessionId);
  const cold=await h.openProvider();assert.notEqual(cold,h.provider);
  launcher=await start(cold,pin);await load(page,true);assert.deepEqual(await know(await refresh()),verified);
  mark('REVOKE_ONE_DURABLE_MARCH_ATTESTATION');
  await h.revokeMarch();
  mark('INDEPENDENT_JANUARY_RECHECK');await h.assertJanuaryStillCertified(cold);
  mark('DOM_EXPLICIT_STATE_AFTER_MARCH_REVOKED');
  const invalid=await refresh();mark('BROWSER_RECEIVED_REVOCATION_HTTP');await declined(invalid);
  mark('DOM_CLEARS_OLD_FIGURE');
  mark('POST_REVOCATION_HARD_RELOAD');await load(page,true);
  mark('POST_REVOCATION_EXPLICIT_STATE');await declined(await refresh());
  assert.deepEqual(await claim(),signed);
  mark('RESTORE_DEFAULT_OFF_STOCK');
  await launcher.close();launcher=undefined;assert.ok(await tcpClosed(pilotPort));
  stock=await createServer(h.config);assert.equal(await stock.fastify.listen({host,port:pilotPort}),origin);
  const defaultDark=await page.goto(origin+pilotPath,{waitUntil:'domcontentloaded'});
  assert.ok(defaultDark);assert.equal(defaultDark.status(),404);assert.doesNotMatch(await defaultDark.text(),money);
  const session=await page.goto(origin+'/session',{waitUntil:'domcontentloaded'});assert.ok(session);assert.equal(session.status(),200);
  assert.deepEqual(await claim(),signed);assert.deepEqual(await costs(),{attempts:0,holds:0,units:0});
  assert.equal(seen.pageErrors,0);assert.equal(seen.externalRequests,0);assert.equal(seen.blockedRawRequests,0);assert.equal(seen.stockCompiledEntries,2);
  assert.deepEqual(seen.pilotPosts,[runPath,...Array.from({length:5},()=>statePath)].map(path=>path+':POST:{}'));
  assert.deepEqual(await inspectSyntheticCandidateArtifact(),artifact);
  console.log('D63_DIRECT_BROWSER_WITNESS '+JSON.stringify({revision,tree:artifact.tree,viewport,browser:browser.version(),
   compiledAuthEntrySha256:compiled.entrySha256,compiledAuthInventorySha256:compiled.digest,pilotHtmlSha256:htmlSha,pilotModuleSha256:moduleSha,
   oneExplicitRun:true,protectedStateReads:5,marchOnlyRevocation:true,unchangedSignedReceipt:true,ordinaryStockPrivate404:true,
   noCallerScopeFromBrowser:true,externalRequests:0,legacyCalls:0,paidCalls:0}));
 }catch(error){console.error('D63_BROWSER_PHASE '+phase.value);throw error;}
 finally{let errors=0;for(const close of [()=>relay?.close(),()=>launcher?.close(),()=>stock?.close(),()=>browser?.close()])try{await close();}catch{errors++;}
  assert.equal(errors,0,'all own disposable sockets/browser must be closed');}
});
