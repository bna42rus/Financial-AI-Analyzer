/** Native stock DOM, actual same-owner new chat and read-only native preview,
 * no route fulfillment, injected IDs/cookies or mutation request. The relay
 * admits only the extra preview path; finance commit remains unlisted. */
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
const host='127.0.0.1',port=39764,backendPort=39770,question='Переименуй категорию «Транспорт» в «Учебные поездки».';
const origin=pilotLoopbackOrigin(port),match=(path:string,method='POST')=>(r:Response)=>r.url()===origin+path&&r.request().method()===method;
test('stock browser receives genuine current structured preview, cannot apply; reload reuses exact action', {timeout:140_000},async t=>{
 const dist=process.env.CASHNEURO_TEST_BROWSER_DIST,revision=process.env.CASHNEURO_TEST_BROWSER_REVISION,
  exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,profile=process.env.CASHNEURO_TEST_BROWSER_VIEW??'desktop';
 assert.ok(typeof dist==='string'&&dist.startsWith('/')&&typeof revision==='string'&&/^[a-f0-9]{40}$/u.test(revision)&&typeof exe==='string'&&exe.startsWith('/'));assert.ok(profile==='desktop'||profile==='touch');
 assert.equal((await inspectSyntheticCandidateArtifact()).revision,revision);
 const compiled=await inspectPilotBrowserDistribution(dist,revision,origin),f=await setupExactUnifiedArchiveTwoMonthFixture(t,port,{browserAuth:true});
 assert.ok(f.browserAuth);const config={...f.config,baseURL:pilotLoopbackOrigin(backendPort)},archive=recognitionCalendarTrust(f.provider);assert.ok(isOperatorStatementArchive(archive));
 const rt=await issueRecognitionApplicationRuntime(config,archive),owner=f.enrollment.scope.ownerId;
 const sourceSnapshot=async()=>(await f.pg.owner.query(`SELECT w.generation,w.revision::text,c.id,c.name FROM finance.workspace w JOIN finance.category c USING(user_id) WHERE w.user_id=$1 ORDER BY c.id`,[owner])).rows;
 const initial=await sourceSnapshot();assert.ok(initial.some(r=>r.name==='Транспорт')&&!initial.some(r=>r.name==='Учебные поездки'));
 const initialActions=(await f.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[owner])).rows[0].n;
 const app=await createServer(config,undefined,rt);
 try{
  assert.equal(await app.fastify.listen({host,port:backendPort}),config.baseURL);
  const socket=await openPilotBrowserSocket(port,backendPort,compiled,{structuredPreviewOnly:true});
  try{
   socket.activate();const b=await chromium.launch({executablePath:exe,args:['--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
   try{
    const {defaultBrowserType:_,...device}=devices[profile==='touch'?'iPhone 13':'Desktop Chrome']!;
    const c=await b.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});let external=0,unexpected=0,errors=0,proposes=0;
    await c.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.fallback();external++;return r.abort();});
    const page=await c.newPage();page.setDefaultTimeout(18_000);
    page.on('pageerror',()=>errors++);page.on('request',r=>{const p=new URL(r.url()).pathname;if(p==='/finance/analyzer-propose')proposes++;if(/^\/(?:__test|finance\/(?:commit|preview|analyzer-(?:query|answer-rows)))\b/u.test(p))unexpected++;});
    const js=page.waitForResponse(match('/'+compiled.entry,'GET'));await page.goto(origin+'/#login',{waitUntil:'domcontentloaded'});assert.equal(pilotSha256(await (await js).body()),compiled.entrySha256);
    await page.getByLabel('Почта',{exact:true}).fill(f.browserAuth.owner.email);await page.getByLabel('Пароль',{exact:true}).fill(f.browserAuth.owner.password);
    const login=page.waitForResponse(match('/auth/sign-in/email'));await page.getByRole('button',{name:'Войти',exact:true}).click();assert.equal((await login).status(),200);
    await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
    await page.getByRole('link',{name:'Настройки',exact:true}).click();await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
    await page.getByLabel('Период по умолчанию',{exact:true}).click();await page.locator('[data-choice-picker] [data-choice-option="all"]').click();
    await page.getByRole('button',{name:'Применить',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
    await page.getByRole('link',{name:'Анализатор',exact:true}).click();await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
    const newDialog=page.getByRole('button',{name:'Новый диалог',exact:true}).filter({has:page.locator('svg')});if(!await newDialog.isVisible())await page.getByRole('button',{name:'Диалоги',exact:true}).click();
    const fresh=page.waitForResponse(match('/finance/analyzer-chat'));await newDialog.click();assert.equal((await fresh).status(),200);
    await page.getByLabel('Ваш финансовый вопрос',{exact:true}).fill(question);const answer=page.waitForResponse(match('/finance/analyzer-task'));
    await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();const response=await answer,body=response.request().postDataJSON();assert.equal(response.status(),200,await response.text());
    const result=await response.json();assert.equal(result.id,body.id);assert.equal(body.text,question);assert.equal(result.result.understandingCalls,0);assert.equal(result.answer.recognitionStructuredPreview.mode,'preview_only');
    const article=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article'),panel=article.getByRole('region',{name:'Предварительное предложение'});
    const onlyButton=panel.getByRole('button',{name:'Проверить последствия',exact:true});await expect(onlyButton).toBeVisible();await expect(panel.getByRole('button')).toHaveCount(1);
    await expect(panel).toContainText('применение недоступно');assert.equal(proposes,0);
    const first=page.waitForResponse(match('/finance/analyzer-propose'));await onlyButton.click();const a=await first;assert.equal(a.status(),200,await a.text());const p=await a.json();
    assert.equal(p.status,'previewed');assert.equal(p.recognitionPreviewOnly,true);assert.equal(p.requiresConfirmation,true);await expect(panel).toContainText('Затрагиваемых финансовых операций:');
    await expect(panel.getByRole('button')).toHaveCount(1);await expect(article.getByRole('button',{name:'Применить',exact:true})).toHaveCount(0);
    assert.deepEqual(await sourceSnapshot(),initial);
    const loaded=page.waitForResponse(match('/finance/analyzer-state'));await page.reload({waitUntil:'domcontentloaded'});const book=await (await loaded).json();
    const m=book.chats.find((x:{id:string})=>x.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);assert.equal(m?.recognitionDisplay.kind,'current_verified');assert.equal(m.answer.recognitionStructuredPreview.mode,'preview_only');
    await expect(onlyButton).toBeVisible();const second=page.waitForResponse(match('/finance/analyzer-propose'));await onlyButton.click();const r=await second;assert.equal(r.status(),200);assert.deepEqual(await r.json(),p);
    await expect(panel).toContainText('Данные не изменены');assert.deepEqual(await sourceSnapshot(),initial);
    const journal=(await f.pg.owner.query("SELECT status,intent->'recognitionPreviewOnly' AS marker FROM finance.action WHERE user_id=$1 AND id=$2",[owner,p.actionId])).rows[0];
    assert.equal(journal?.status,'previewed');assert.equal(journal.marker?.requestId,body.id);assert.equal((await f.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[owner])).rows[0].n,initialActions+1);
    assert.deepEqual({external,unexpected,errors,proposes},{external:0,unexpected:0,errors:0,proposes:2});assert.equal(socket.deniedPaths().some(x=>x==='/finance/commit'),false);
    console.log('STOCK_DOM_STRUCTURED_NATIVE_PREVIEW_NO_APPLY_RELOAD',profile);
   }finally{await b.close();}
  }finally{await socket.close();}
 }finally{await app.close();retireRecognitionDeterministicRuntime(rt);}
});
