/** Stock DOM only: ordinary sign-in, ordinary chat and fresh browser-assigned
 * IDs, actual API and PostgreSQL. No injected cookies/requests, path override,
 * route fulfillment, special UI, pre-enrolled request or model connection. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium,devices,expect,type Response} from '@playwright/test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {isOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {createServer} from '../src/server.ts';
import {setupExactUnifiedArchiveTwoMonthFixture} from './recognition-exact-unified-archive-data.ts';
import {openPilotBrowserSocket,inspectPilotBrowserDistribution,pilotLoopbackOrigin,pilotSha256} from './recognition-synthetic-pilot-browser-socket.ts';

const question='Сравни расходы по категориям за январь 2024 года и за март 2024 года';
const totals=/Итого:\s*350,00 ₽\s*→\s*400,00 ₽;\s*изменение\s*\+50,00 ₽/u;
const held='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';
const task='/finance/analyzer-task',state='/finance/analyzer-state',host='127.0.0.1';
const match=(origin:string,path:string,method='POST')=>(r:Response)=>r.url()===origin+path&&r.request().method()===method;

test('stock Finance DOM runs a new composition and reloads only authorized archived sources', {timeout:140_000},async t=>{
 const dist=process.env.CASHNEURO_TEST_BROWSER_DIST,revision=process.env.CASHNEURO_TEST_BROWSER_REVISION,
  exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,profile=process.env.CASHNEURO_TEST_BROWSER_VIEW??'desktop';
 assert.ok(dist&&dist.startsWith('/')&&revision&&/^[a-f0-9]{40}$/u.test(revision)&&exe&&exe.startsWith('/'));
 assert.ok(profile==='desktop'||profile==='touch');
 const port=39765,backendPort=39766,origin=pilotLoopbackOrigin(port);
 assert.equal((await inspectSyntheticCandidateArtifact()).revision,revision);
 const compiled=await inspectPilotBrowserDistribution(dist,revision,origin);
 const fixture=await setupExactUnifiedArchiveTwoMonthFixture(t,port,{browserAuth:true});assert.ok(fixture.browserAuth);
 const config={...fixture.config,baseURL:pilotLoopbackOrigin(backendPort)};
 const archive=recognitionCalendarTrust(fixture.provider);assert.ok(isOperatorStatementArchive(archive));
 const runtime=await issueRecognitionApplicationRuntime(config,archive);
 try{
  let server=await createServer(config,undefined,runtime);
  try{
   assert.equal(await server.fastify.listen({host,port:backendPort}),config.baseURL);
   const socket=await openPilotBrowserSocket(port,backendPort,compiled);
   try{
    socket.activate();
    const browser=await chromium.launch({executablePath:exe,args:['--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    try{
     const {defaultBrowserType:_,...device}=devices[profile==='touch'?'iPhone 13':'Desktop Chrome']!;
     const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
     let external=0,unexpected=0,errors=0;
     await context.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.fallback();external++;return r.abort();});
     const page=await context.newPage();page.setDefaultTimeout(18_000);
     page.on('pageerror',()=>errors++);page.on('request',r=>{if(/^\/(?:__test|finance\/analyzer-(?:query|propose|answer-rows))\b/u.test(new URL(r.url()).pathname))unexpected++;});
     const js=page.waitForResponse(match(origin,'/'+compiled.entry,'GET'));
     await page.goto(origin+'/#login',{waitUntil:'domcontentloaded'});
     assert.equal(pilotSha256(await (await js).body()),compiled.entrySha256);
     const actor=fixture.browserAuth.owner;
     await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
     const login=page.waitForResponse(match(origin,'/auth/sign-in/email'));
     await page.getByRole('button',{name:'Войти',exact:true}).click();assert.equal((await login).status(),200);
     await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
     // Choose a neutral workspace filter through the actual Finance controls.
     await page.getByRole('link',{name:'Настройки',exact:true}).click();
     await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
     await page.getByLabel('Период по умолчанию',{exact:true}).click();
     await page.locator('[data-choice-picker] [data-choice-option="all"]').click();
     await page.getByRole('button',{name:'Применить',exact:true}).click();
     await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
     await page.getByRole('link',{name:'Анализатор',exact:true}).click();
     await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
     // A chat's real default title is also «Новый диалог»; its title button has no add icon.
     const newDialog=page.getByRole('button',{name:'Новый диалог',exact:true}).filter({has:page.locator('svg')});
     if(!await newDialog.isVisible())await page.getByRole('button',{name:'Диалоги',exact:true}).click();
     const newChat=page.waitForResponse(match(origin,'/finance/analyzer-chat'));await newDialog.click();assert.equal((await newChat).status(),200);
     const send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
     await page.getByLabel('Ваш финансовый вопрос',{exact:true}).fill(question);
     const terminal=page.waitForResponse(match(origin,task));await send.click();
     const http=await terminal,body=http.request().postDataJSON();assert.equal(http.status(),200,JSON.stringify(await http.json()));
     const reply=await http.json();assert.equal(reply.id,body.id);assert.equal(body.text,question);assert.equal(reply.result.understandingCalls,0);
     assert.notEqual(body.id,fixture.enrollment.scope.requestId);assert.notEqual(body.chatId,fixture.enrollment.scope.chatId);
     assert.equal(reply.result.status,'planless');assert.match(reply.answer.text,totals);
     const article=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
     await expect(article).toHaveCount(1);await expect(article.getByText(totals)).toBeVisible();
     const read=(book:{chats:{id:string;messages:{id:string;recognitionDisplay:{kind:string};answer:{text:string}}[]}[]})=>book.chats.find(c=>c.id===body.chatId)?.messages.find(m=>m.id===body.id);
     const originalDocument=await page.evaluate(()=>performance.timeOrigin);
     const loaded=page.waitForResponse(match(origin,state));
     await page.reload({waitUntil:'domcontentloaded'});
     const reopened=read(await (await loaded).json());assert.equal(reopened?.recognitionDisplay.kind,'current_verified');
     assert.equal(reopened.answer.text,reply.answer.text);assert.notEqual(await page.evaluate(()=>performance.timeOrigin),originalDocument);
     await expect(article.getByText(totals)).toBeVisible();
     // A source can disappear without changing the displayed revision. When
     // a subsequent real read cannot reach the server, no formerly verified
     // amount may remain in the DOM. Restore actual connectivity, then retry.
     const search=page.getByRole('searchbox',{name:'Поиск диалогов',exact:true});
     if(!await search.isVisible())await page.getByRole('button',{name:'Диалоги',exact:true}).click();
     await server.close(); // the relay cannot forward to any running backend
     const failed=page.waitForResponse(match(origin,state));
     await search.fill('Сравни');assert.equal((await failed).status(),502);

     const dialog=page.getByRole('dialog',{name:'Диалоги',exact:true});
     if(await dialog.isVisible())await dialog.getByRole('button',{name:'Закрыть',exact:true}).last().click();
     await expect(article.getByText(totals)).toHaveCount(0);
     await expect(article.getByText('Для отображения расчёта нужен актуальный ответ сервера.',{exact:true})).toBeVisible();
     server=await createServer(config,undefined,runtime);assert.equal(await server.fastify.listen({host,port:backendPort}),config.baseURL);
     const retry=page.waitForResponse(match(origin,state));
     await page.getByRole('button',{name:'Повторить загрузку диалогов',exact:true}).click();assert.equal((await retry).status(),200);
     await expect(article.getByText(totals)).toBeVisible();
     await fixture.revokeMarch();
     const lost=page.waitForResponse(match(origin,state));await page.reload({waitUntil:'domcontentloaded'});
     const withheld=read(await (await lost).json());assert.equal(withheld?.recognitionDisplay.kind,'historical_unavailable');
     assert.equal(withheld.answer.text,held);await expect(article.getByText(held,{exact:true})).toBeVisible();
     await expect(page.getByText(totals)).toHaveCount(0);assert.deepEqual({external,unexpected,errors},{external:0,unexpected:0,errors:0});
     console.log('STOCK_DOM_NEW_CHAT_TASK_SIGNED_STATE_AND_WITHDRAWAL',profile);
    }finally{await browser.close();}
   }finally{await socket.close();}
  }finally{await server.close();}
 }finally{retireRecognitionDeterministicRuntime(runtime);}
});
