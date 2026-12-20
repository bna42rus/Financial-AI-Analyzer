/** Synthetic local Chromium → actual React task → real Fastify auth/HTTP →
 * disposable PostgreSQL 18. Not the frozen 10A or independent 10B gate. */
import {execFileSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer as createListener} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {Locator,Page,Response} from '@playwright/test';
import type {PoolClient} from 'pg';
import type {RecognitionPurchaseList} from '../../../packages/analyzer/src/types.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {seedAnalyzerStandardLedger} from '../src/analyzer-standard-ledger.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {RecognitionExpenseLoanFixture} from '../src/analyzer-recognition-expense-loan-fixture.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {seedSyntheticPurchaseMonth} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState} from './run-recognition-synthetic-credit-cohort.ts';

const host='127.0.0.1',prefix='PURCHASE_LIST_BROWSER_',purchaseAsk='Покажи покупки за январь 2024 от 1200 рублей.';
const shortOpening='Покажи расходы за январь 2024',shortChoice='Список операций';
const standaloneAsk='Покажи список операций, учтённых в расходах за январь 2024';
type Mode='purchase-list'|'operation-short-choice'|'operation-standalone';
function command(args:string[]):Mode{
 if(!args.length)return 'purchase-list';
 if(args.length===1&&args[0]==='--operation-short-choice')return 'operation-short-choice';
 if(args.length===1&&args[0]==='--operation-standalone')return 'operation-standalone';
 return fail('USAGE');
}
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
type Payload={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const fail=(code:string):never=>{throw new Error(prefix+code);};
function need(v:unknown,code:string):asserts v{if(!v)fail(code);}
const oracle:RecognitionPurchaseList={version:'cashneuro-recognition-purchase-list/1',count:1,totalMinor:'120001',
 rows:[{day:'2024-01-15',purchaseMinor:'120001',expenseMinor:'120001'}]};
const replyAt=(origin:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const bind=(value:unknown,generation:string,text:string):Payload=>{
 const p=value as Payload;
 need(p&&same(Object.keys(p).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&
  [p.id,p.chatId,p.chatEpoch].every(id=>uuid.test(id))&&p.generation===generation&&p.text===text&&
  Number.isSafeInteger(p.globalRevision)&&p.globalRevision>=1,'ACTUAL_BROWSER_REQUEST');
 return p;
};
const createActor=()=>{const id='synthetic-purchase-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
async function login(page:Page,front:string,api:string,actor:ReturnType<typeof createActor>){
 await page.goto(front+'/#login');
 const pending=page.waitForResponse(replyAt(api,'/auth/sign-in/email'));
 await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 need((await pending).status()===200,'REAL_SIGN_IN');
 await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
}
async function assertRendered(article:Locator){
 const table=article.getByRole('table',{name:'Покупки, учтённые в расходах',exact:true});
 await expect(table).toBeVisible();
 for(const label of ['Дата','Полная сумма покупки','Учтено в расходах'])
  await expect(table.getByRole('columnheader',{name:label,exact:true})).toHaveCount(1);
 const rows=table.getByRole('row');await expect(rows).toHaveCount(2);
 const cells=rows.nth(1).getByRole('cell');await expect(cells).toHaveCount(3);
 await expect(cells.nth(0)).toHaveText('15.01.2024');
 for(const i of [1,2])await expect(cells.nth(i)).toHaveText(/1\s200,01 ₽/u);
 await expect(article).not.toContainText(/Приватный синтетический продавец|Синтетическое содержимое выписки/u);
 await expect(article.getByRole('button',{name:/Открыть в операциях|Как рассчитано/u})).toHaveCount(0);
}
const operationsOracle={version:'cashneuro-recognition-operation-list/1',metric:'expenses',from:'2024-01-01',through:'2024-01-31',
 rows:[{day:'2024-01-15',contributionMinor:'2525'},{day:'2024-01-15',contributionMinor:'120001'}]};
async function assertRenderedOperations(article:Locator){
 const table=article.getByRole('table',{name:'Операции, учтённые в расходах',exact:true});await expect(table).toBeVisible();
 for(const label of ['Дата','Вклад в расходы'])await expect(table.getByRole('columnheader',{name:label,exact:true})).toHaveCount(1);
 const rows=table.getByRole('row');await expect(rows).toHaveCount(3);
 for(const [i,amount] of [[1,'25,25 ₽'],[2,/^1\s200,01 ₽$/u]] as const){
  const cells=rows.nth(i).getByRole('cell');await expect(cells).toHaveCount(2);
  await expect(cells.nth(0)).toHaveText('15.01.2024');await expect(cells.nth(1)).toHaveText(amount);
 }
 await expect(article.getByRole('button')).toHaveCount(0);
 await expect(article.getByRole('link')).toHaveCount(0);
 await expect(article).not.toContainText(/Приватный синтетический продавец|Синтетическое содержимое выписки/u);
}
function redacted(raw:unknown,privateIds:readonly string[]){
 const encoded=JSON.stringify(raw);
 return !/selectionDigest|windowDigest|operationId|Приватный синтетический продавец|Синтетическое содержимое выписки/u.test(encoded)&&
  privateIds.every(id=>!encoded.includes(id));
}
async function run(mode:Mode){
 const operations=mode!=='purchase-list',short=mode==='operation-short-choice';
 const answerKey=operations?'operationList':'purchaseList',expected=operations?operationsOracle:oracle;
 const ask=short?shortChoice:operations?standaloneAsk:purchaseAsk;
 const dbURL=new URL(process.env.SECURITY_TEST_DATABASE_URL??'http://invalid.local');
 need(['postgres:','postgresql:'].includes(dbURL.protocol)&&dbURL.hostname===host&&dbURL.pathname==='/postgres'&&
  /^56[0-9]{3}$/u.test(dbURL.port)&&!dbURL.search&&!dbURL.hash,'DISPOSABLE_LOOPBACK_DATABASE_ONLY');
 need(!git('status','--porcelain','--untracked-files=normal'),'CLEAN_COMMITTED_TREE_REQUIRED');
 const commit=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
 const cache=await mkdtemp(join(tmpdir(),'cn-purchase-vite-'));
 const cleanup:(()=>Promise<unknown>)[]=[()=>rm(cache,{recursive:true,force:true})];
 let phase='POSTGRES';
 try{
  if(operations)await isolatedSyntheticCreditPostgres();
  const pg=await postgresFixture();cleanup.unshift(()=>pg.close());
  const actor=createActor(),other=createActor();
  const within=async <T>(id:string,action:(db:PoolClient)=>Promise<T>)=>{
   const db=await pg.finance.connect();
   try{await db.query('BEGIN');await prepareFinance(db,id);const v=await action(db);await db.query('COMMIT');return v;}
   catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  };
  phase='SYNTHETIC_ACCOUNTS';
  for(const a of [actor,other]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic purchase browser',$2,true,now(),now())",[a.id,a.email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-account',a.id,await hashPassword(a.password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[a.id]);
   await within(a.id,db=>financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false}));
  }
  await within(actor.id,db=>seedAnalyzerStandardLedger(db,actor.id));
  const workspace=await within(actor.id,db=>financeView(db,actor.id));
  phase='LOOPBACK_NETWORK';
  type App=Awaited<ReturnType<typeof createServer>>;
  let off:App|undefined,on:App|undefined,foreign:App|undefined;
  const listener=createListener((req,res)=>{
   const app=foreign??on??off;
   if(!app){res.statusCode=503;res.end();return;}app.fastify.routing(req,res);
  });
  listener.listen(0,host);await once(listener,'listening');
  cleanup.unshift(()=>new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok())));
  const address=listener.address();need(address&&typeof address!=='string'&&address.address===host,'FASTIFY_LOOPBACK');
  const api='http://'+host+':'+address.port,webPath=new URL('../../web/package.json',import.meta.url), appDir=fileURLToPath(new URL('.',webPath));
  type Front={listen():Promise<unknown>;resolvedUrls:{local:string[]}|null;close():Promise<void>};
  const {createServer:createVite}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as
   {createServer(config:unknown):Promise<Front>};
  const vite=await createVite({root:appDir,configFile:join(appDir,'vite.config.ts'),mode:'test',envDir:false,
   cacheDir:cache,logLevel:'silent',server:{host,port:0,strictPort:true,hmr:false},
   define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
  cleanup.unshift(()=>vite.close());await vite.listen();
  const front=new URL(vite.resolvedUrls?.local[0]??'');
  need(front.protocol==='http:'&&front.hostname===host&&front.port&&front.origin!==api,'VITE_LOOPBACK');
  let providerAttempts=0;
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerAttempts++;return fail('NO_PROVIDER_CALL_ALLOWED');},
   {projectId:'test/purchase-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
  const config:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:front.origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test',assistantProvider:provider,analyzerNextEmails:[actor.email]};
  const authority=syntheticRecognitionCalendar(provider);
  const exact=await within(actor.id,db=>seedSyntheticPurchaseMonth(db,actor.id,authority,'01','all','-120001',operations?['-2525']:[]));
  const ready=async(runtime:Parameters<typeof createServer>[1],email=actor.email)=>{
   const app=await createServer({...config,analyzerNextEmails:[email]},runtime);
   cleanup.unshift(()=>app.close());await app.fastify.ready();return app;
  };
  off=await ready(createRecognitionHttpTestRuntime());
  phase='CHROMIUM';
  const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  need(!exe||isAbsolute(exe),'CHROMIUM_PATH');
  const browser=await chromium.launch(exe?{executablePath:exe,args:['--disable-dev-shm-usage']}:undefined);
  cleanup.unshift(()=>browser.close());
  const {defaultBrowserType:_,...desktop}=devices['Desktop Chrome']!;
  let pageErrors=0;
  const newPage=async()=>{
   const c=await browser.newContext({...desktop,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await c.route('**/*',r=>[api,front.origin].includes(new URL(r.request().url()).origin)?r.fallback():r.abort());
   const page=await c.newPage();page.setDefaultTimeout(15_000);page.on('pageerror',()=>{pageErrors++;});return page;
  };
  phase='LOGIN_AND_CLEAR_GLOBALS';
  const page=await newPage(),outsider=await newPage();
  await login(page,front.origin,api,actor);await login(outsider,front.origin,api,other);
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await page.getByLabel('Период по умолчанию',{exact:true}).click();
  const periodPicker=page.locator('[data-choice-picker]');
  await expect(periodPicker).toBeVisible();
  await periodPicker.locator('[data-choice-option="all"]').click();
  await expect(periodPicker).toBeHidden();
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const messages=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  phase='FRESH_POST';
  let captured:Readonly<{body:Payload;scope?:RecognitionExpenseLoanFixture}>|undefined,routeError:unknown;
  let taskSends=0,unsafeActions=0;
  page.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===api&&['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit'].includes(u.pathname))unsafeActions++;
   if(u.origin===api&&u.pathname==='/finance/analyzer-task'&&req.method()==='POST')taskSends++;
  });
  const protectedBefore=operations?await syntheticCreditProtectedState(pg,'browser-neutral-context'):undefined;
  const askBrowser=async(question:string)=>{
   const task=page.waitForResponse(replyAt(api,'/finance/analyzer-task'));
   await page.getByLabel('Ваш финансовый вопрос',{exact:true}).fill(question);
   await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();
   return task.catch(e=>{throw routeError??e;});
  };
  if(operations)on=await ready(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeOwnedChoiceClarification:true}));
  else await page.route(api+'/finance/analyzer-task',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   try{
    need(!captured&&!on,'SINGLE_PROBE');
    const body=bind(route.request().postDataJSON(),workspace.generation,ask);
    const scope={ownerId:actor.id,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation,
     requestId:body.id,sourceDigest:recognitionDigest(body.text)};
    on=await ready(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{purchaseAmountFixture:scope}));
    captured={body,scope};
    // No headers, cookies, payload or response are forged, replaced or replayed here.
    await route.continue();
   }catch(e){routeError=e;await route.abort();}
  });
  let prior:Payload|undefined;
  if(short){
   phase='REAL_OPENING';
   const opened=await askBrowser(shortOpening),reply=await opened.json() as NextRecognitionPublicationReply;
   prior=bind(opened.request().postDataJSON(),workspace.generation,shortOpening);
   need(opened.status()===200&&noStore(await opened.allHeaders())&&reply.id===prior.id&&reply.result.status==='planless'&&
    reply.result.planDigest===null&&reply.result.understandingCalls===0&&reply.answer.mode==='clarification'&&
    reply.answer.notice?.code==='ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED'&&!(answerKey in reply.answer),'AUTHENTIC_PLANLESS_FORMAT_CHOICE');
   await expect(messages).toHaveCount(1);
   await expect(messages.nth(0)).toContainText('Нужна общая сумма или список операций?');
   await expect(messages.nth(0).getByRole('table')).toHaveCount(0);
  }
  phase='LOCAL_LIST_POST';
  const response=await askBrowser(ask);
  if(!operations)await page.unroute(api+'/finance/analyzer-task');
  const actual=bind(response.request().postDataJSON(),workspace.generation,ask);
  if(!operations)need(captured&&same(captured.body,actual),'CAPTURED_REAL_HTTP');
  if(prior)need(prior.id!==actual.id&&prior.chatId===actual.chatId&&prior.chatEpoch===actual.chatEpoch&&
   prior.generation===actual.generation&&prior.globalRevision===actual.globalRevision,'SAME_OWNED_CHOICE_SCOPE');
  const body=actual,scope=captured?.scope,reply=await response.json() as NextRecognitionPublicationReply;
  const listPayload=reply.answer as NextRecognitionPublicationReply['answer']&{operationList?:unknown};
  const privateIds=[...exact.transactionIds,...exact.files];
  need(response.status()===200&&noStore(await response.allHeaders())&&reply.id===body.id&&reply.result.status==='ok'&&
   !reply.result.replayed&&!reply.result.historical&&reply.result.understandingCalls===0&&
   same(listPayload[answerKey],expected)&&redacted(reply.answer,privateIds)&&!reply.answer.query&&!reply.answer.result&&
   !reply.answer.widget&&!reply.answer.proposal,'REAL_SIGNED_HTTP_LIST');
  phase='SIGNED_DATABASE_PIN';
  await within(actor.id,async db=>{
   const row=(await db.query(`SELECT t.state,t.reply,t.request->'body' AS body,a.conversation
    FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a
    ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
    WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)`,
    [actor.id,body.id,body.chatId,body.chatEpoch,body.generation])).rows[0];
   need(row?.state==='completed'&&row.conversation?.head===body.id&&same(row.body,body)&&same(row.reply,reply),'OWNED_HTTP_ROW');
   const readScope={ownerId:actor.id,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation};
   const reader=recognitionPublicationReader(readScope,config.wrappingKey,recognitionCalendarTrust(provider),undefined,scope,
    false,false,false,undefined,undefined,false,undefined,operations);
   const v=await reader.readPublicationHead(db,row.conversation);
   need(v?.currentLedgerWindowPolicy&&v.checkpoint.head===body.id&&v.recordedSourceDigest===recognitionDigest(body.text)&&
    v.callState===undefined&&v.hasDependencies&&same(v.stored.reply,reply)&&same(v.stored.ledgerWindows?.[0]?.fileIds,exact.files),'ORIGINAL_SIGNED_WINDOW');
   if(operations){
    need(await reader.ownedChoiceDisclosureCurrent(db,v),'VERIFIED_OWNED_LIST_DISCLOSURE');
    if(prior){
     need(v.expected.checkpointHead===prior.id&&typeof v.expected.ownedChoiceTargetDigest==='string'&&
      (await db.query("SELECT receipt->'result'->'ownedChoice'->>'selection' AS selection FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)",
       [actor.id,body.id])).rows[0]?.selection==='rows','SIGNED_SHORT_CHOICE_PARENT');
    }else{
     need(v.expected.checkpointHead===null&&v.expected.checkpointMac===null&&v.expected.ownedChoiceStandalone===true&&
      v.expected.ownedChoiceTargetDigest===undefined,'SIGNED_STANDALONE_WITHOUT_CHOICE_PARENT');
    }
   }
  });
  phase='DESKTOP_DOM';
  const answerArticle=messages.nth(short?1:0),render=operations?assertRenderedOperations:assertRendered;
  await expect(messages).toHaveCount(short?2:1);await render(answerArticle);
  const reload=async()=>{
   const timeOrigin=await page.evaluate(()=>performance.timeOrigin);
   const next=page.waitForResponse(replyAt(api,'/finance/analyzer-state'));
   await page.reload({waitUntil:'domcontentloaded'});
   const r=await next,s=await r.json();
   need(r.status()===200&&noStore(await r.allHeaders())&&await page.evaluate(()=>performance.timeOrigin)!==timeOrigin,'FRESH_AUTHENTICATED_RELOAD');
   const row=s.chats?.find((c:{id:string})=>c.id===body.chatId)?.messages?.find((m:{id:string})=>m.id===body.id);
   need(row?.id===body.id&&row.actionId===null,'RELOAD_CHAT_MESSAGE');
   return row;
  };
  phase='RELOAD_FRESH';
  const restored=await reload();
  need(restored.recognitionDisplay?.kind==='current_verified'&&same(restored.answer[answerKey],expected)&&redacted(restored.answer,privateIds),'RELOAD_VERIFIED_LIST');
  await render(answerArticle);
  phase='FOREIGN_SCOPE';
  foreign=await ready(createRecognitionHttpTestRuntime(),other.email);
  const forbidden=await outsider.evaluate(async({api,request})=>{
   const result=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify({chatId:request.chatId})});
   return {status:result.status,body:await result.json()};
  },{api,request:body}).finally(()=>{foreign=undefined;});
  need(forbidden.status===404&&!Object.hasOwn(forbidden.body,'chats'),'FOREIGN_ACTOR_DENIED');
  phase='REVOKED_WINDOW_RELOAD';
  authority.forget(exact.files[0]!);
  const withdrawn=await reload();
  need(withdrawn.recognitionDisplay?.kind==='historical_unavailable'&&!withdrawn.answer[answerKey]&&redacted(withdrawn.answer,privateIds),'RELOAD_REVOKED_LIST_HIDDEN');
  await expect(answerArticle.getByRole('table')).toHaveCount(0);
  await expect(answerArticle).toContainText('Сохранённый расчёт недоступен');
  need(taskSends===(short?2:1)&&providerAttempts===0&&unsafeActions===0&&pageErrors===0,'NO_ALTERNATE_ROUTE_OR_RUNTIME_ERRORS');
  if(operations)need(await syntheticCreditProtectedState(pg,'browser-neutral-context')===protectedBefore,'PROTECTED_FINANCIAL_STATE_CHANGED');
  return {version:operations?'cashneuro-operation-list-browser-diagnostic/1':'cashneuro-purchase-list-browser-diagnostic/1',
   ...(operations?{mode,origin:'AUTHORED_SYNTHETIC',taskSends,unsafeActions,protectedEffects:0}:{}),scope:'synthetic_loopback_desktop_only',commit,tree,
   status:'passed',checks:['real_auth','real_task','signed_postgres_window','typed_rub_table','authenticated_reload','foreign_actor_denied','revoked_window_redaction'],
   browser:'chromium',providerAttempts,formal10A:false,formal10B:false,noDeployment:true};
 }catch(error){
  if(error instanceof Error&&error.message.startsWith(prefix))throw error;
  throw new Error(prefix+phase);
 }finally{
  let failed=false;for(const close of cleanup){try{await close();}catch{failed=true;}}
  if(failed)fail('CLEANUP');
 }
}
try{console.log(JSON.stringify(await run(command(process.argv.slice(2)))));}catch(e){console.error(e instanceof Error&&e.message.startsWith(prefix)?e.message:prefix+'BOOTSTRAP');process.exitCode=1;}
