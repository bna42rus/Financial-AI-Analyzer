/** Compiled Finance → actual Chromium auth/Fastify → disposable PG18.
 * Selected and whole merchant details are supplemental views, never a 10A/T8 gate. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer as listener} from 'node:http';
import {createRequire} from 'node:module';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium,devices,expect as playwrightExpect} from '@playwright/test';
import type {Locator,Page,Response} from '@playwright/test';
import {chooseOption} from '../../web/e2e/choice-picker.ts';
import {assertConnectedBrowserEntry} from '../../../scripts/connected-browser-entry.mts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {protectedLedgerViewPlaceholder} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,commitFinance,editFinance,financeView,importEpoch,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

const expect=playwrightExpect.configure({timeout:15_000}),host='127.0.0.1';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8'}).trim();
const hash=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const archived='docs/architecture/analyzer-v2/fixtures/standard-ledger-deep-analytics.json';
const pinned='4c1b2687eabaf024d022f52d704d2d3547c2764df9d54d0301cc2b2f906cdfdb';
const archivedId='merchant-and-drilldown-baseline';
const october=[
 ['2026-10-02','Магазин A','240000','2 400,00'],
 ['2026-10-05','Такси C','60000','600,00'],
 ['2026-10-08','Магазин B','160000','1 600,00'],
 ['2026-10-11','Кафе D','100000','1 000,00'],
 ['2026-10-22','Связь E','50000','500,00'],
] as const;
const normalized=(value:string)=>value.replace(/[\u00a0\u202f]/gu,' ');
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const at=(origin:string,path:string,method='POST')=>(r:Response)=>r.request().method()===method&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const shop='Учебная лавка',neighbor='Учебная лавка на другом конце',zero='Учебный ноль';
const merchantRows=[['90000',neighbor],['74999',shop]] as const;
const selectedLines=['Операции продавца «Учебная лавка» за 2024-01-01 – 2024-01-31.','Чистые расходы: 749,99 ₽.',
 '2024-01-15: −250,01 ₽','2024-01-15: 1 000,00 ₽'];
const allLines=['Операции, учтённые в итоге за 2024-01-01 – 2024-01-31.','Итого: 1 649,99 ₽.',
 ...['−250,01','−50,00','50,00','900,00','1 000,00'].map(amount=>'2024-01-15: '+amount+' ₽')];
type Body=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Message={id:string;recognitionDisplay?:{kind:string};answer:NextRecognitionPublicationReply['answer']};
type Book={chats:{id:string;messages:Message[]}[]};
const plainKeys=['computedAt','generation','mode','registryVersion','revision','text'];
const profile=process.argv[2]??'desktop';
const legacy=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);

async function run(){
 assert.ok(['desktop','mobile'].includes(profile)&&process.argv.slice(2).length<=1);
 assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
 const revision=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
 const archive=await readFile(join(root,archived));assert.equal(hash(archive),pinned);
 const fixture=parseAcceptanceFixture(archive.toString('utf8')),scenario=fixture.scenarios.find(s=>s.id===archivedId);
 assert.ok(fixture.corpus==='public_dev'&&fixture.dataSet==='standard_ledger'&&scenario?.turns.length===3);
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 assert.ok(!executablePath||isAbsolute(executablePath));
 const cleanup:(()=>Promise<unknown>)[]=[];
 try{
  await isolatedSyntheticCreditPostgres();
  const pg=await postgresFixture();cleanup.unshift(()=>pg.close());
  const pgVersion=(await pg.owner.query("SELECT current_setting('server_version_num') AS value")).rows[0]?.value;
  assert.match(pgVersion,/^18\d{4}$/u);
  const proof=await readFile(join(root,'pnpm-lock.yaml'));
  assert.deepEqual(proof,await readFile(join(root,'node_modules/.pnpm/lock.yaml')));
  assert.equal(process.versions.node.split('.')[0],'24');
  assert.equal(execFileSync('pnpm',['--version'],{cwd:root,encoding:'utf8'}).trim(),'11.25.0');
  const actor=(prefix:string)=>{const id='synthetic-'+prefix+'-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
  const owner=actor('merchant-browser'),foreign=actor('merchant-foreign');
  for(const a of [owner,foreign]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic browser',$2,true,now(),now())",[a.id,a.email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":25}')",[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[a.id]);
   await withinSyntheticCreditActor(pg,a.id,db=>financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false}));
  }
  let providerCalls=0;
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error('MODEL_OUTBOUND_FORBIDDEN');},
   {projectId:'test/merchant-compiled-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
  const cert=syntheticRecognitionCalendar(provider);
  const entry=(kind:'purchase'|'refund'|'transfer_in',merchantText:string,amountMinor:string,role:'expense'|'neutral'='expense')=>({kind,merchantText,amountMinor,role});
  const data=await withinSyntheticCreditActor(pg,owner.id,async db=>{
   for(const systemName of ['Учебный исходный счёт','Учебный пустой счёт']){
    const w=await financeView(db,owner.id);
    await acceptAccount(db,owner.id,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName});
   }
   const jan=await seedSyntheticMetricStatementWindow(db,owner.id,cert,{from:'2024-01-01',through:'2024-01-31',day:'2024-01-15'},'all',[
    entry('purchase',shop,'-120001'),entry('refund',shop,'25001'),entry('purchase',neighbor,'-90000'),
    entry('transfer_in',shop,'7000','neutral'),entry('purchase',zero,'-5000'),entry('refund',zero,'5000'),
   ]);
   const w=await financeView(db,owner.id),actionId=randomUUID();
   await previewFinance(db,owner.id,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'components',id:jan.transactionId,
    parts:[{type:'other',role:'expense',amountMinor:'-100000'},{type:'other',role:'neutral',amountMinor:'-20001'}]}});
   await commitFinance(db,owner.id,{actionId});
   // The category deliberately has the same caption as the selected merchant,
   // but contains the neighboring merchant's 900 RUB expense. Explicit store
   // role must not bind to this catalog name or to that operation.
   const collidingCategory=randomUUID(),updated=await financeView(db,owner.id);
   await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner.id,collidingCategory,shop]);
   await editFinance(db,owner.id,{actionId:randomUUID(),generation:updated.generation,revision:updated.revision,
    intent:{kind:'operation',id:jan.transactionIds[2]!,patch:{role:'expense',categoryId:collidingCategory,subcategoryId:null}}});
   // Populate the archived October slot independently on the same D43 owner.
   // The amounts and five civil dates mirror its expense rows, but account
   // distributions and the separate certificate are authored diagnostics.
   const oct=await seedSyntheticMetricStatementWindow(db,owner.id,cert,{from:'2026-10-01',through:'2026-10-31',day:'2026-10-15'},'all',
    october.map(([civilDay,merchantText,minor])=>({...entry('purchase',merchantText,'-'+minor),civilDay})));
   return {jan,oct,generation:w.generation,accounts:w.accounts.map(a=>a.id),collidingCategory};
  });
  const constrainedMoney=await syntheticCreditProtectedState(pg,'browser-neutral-context');
  let app:Awaited<ReturnType<typeof createServer>>|undefined,foreignApp:typeof app,currentForeign=false;
  const socket=listener((req,res)=>{const server=currentForeign?foreignApp:app;if(server)server.fastify.routing(req,res);else{res.statusCode=503;res.end();}});
  socket.listen(0,host);await once(socket,'listening');
  cleanup.unshift(()=>new Promise<void>((ok,bad)=>socket.close(e=>e?bad(e):ok())));
  const address=socket.address();assert.ok(address&&typeof address!=='string'&&address.address===host);
  const api='http://'+host+':'+address.port,webPath=new URL('../../web/package.json',import.meta.url),web=fileURLToPath(new URL('.',webPath));
  const dist=join(web,'dist');
  execFileSync(process.execPath,['scripts/build-connected-web.mjs','finance',revision],{cwd:root,timeout:45_000,stdio:'pipe',
   env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',VITE_API_ORIGIN:api,
    PNPM_CONFIG_OFFLINE:'true',PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN:'false',NODE_OPTIONS:'--max-old-space-size=620'}});
  const entryPath=await assertConnectedBrowserEntry(dist),bytes=await readFile(join(dist,entryPath));
  assert.deepEqual(JSON.parse(await readFile(join(dist,'release.json'),'utf8')),{schema:'cashneuro-web-build/1',revision,profile:'finance',mode:'connected',apiOrigin:api});
  const {preview}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as
   {preview(config:unknown):Promise<{resolvedUrls:{local:string[]}|null;close():Promise<void>}>};
  const staticFiles=await preview({root:web,configFile:join(web,'vite.config.ts'),mode:'test',envDir:false,
   logLevel:'silent',preview:{host,port:0,strictPort:true}});
  cleanup.unshift(()=>staticFiles.close());
  const front=new URL(staticFiles.resolvedUrls?.local[0]??'');
  assert.equal(front.hostname,host);assert.notEqual(front.origin,api);
  const auth={profile:'finance' as const,pool:pg.finance,baseURL:api,origin:front.origin,
   authSecret:token(),wrappingKey:randomBytes(32),environment:'test' as const,assistantProvider:provider};
  const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
  app=await createServer({...auth,analyzerNextEmails:[owner.email]},createRecognitionHttpTestRuntime(undefined,undefined,
   rows=>{if(rows[0])stages.set(rows[0].requestId,rows);},{writeProtectedLedgerViews:true,writeOwnedChoiceClarification:true}));
  cleanup.unshift(()=>app!.close());await app.fastify.ready();
  foreignApp=await createServer({...auth,analyzerNextEmails:[foreign.email]},createRecognitionHttpTestRuntime());
  cleanup.unshift(()=>foreignApp!.close());await foreignApp.fastify.ready();
  const browser=await chromium.launch({executablePath,args:['--disable-dev-shm-usage']});cleanup.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[profile==='mobile'?'iPhone 13':'Desktop Chrome']!;
  let offNetwork=0,unsafe=0,pageErrors=0,reloads=0,posts=0,foreignDenials=0;
  async function login(person:typeof owner){
   const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await context.route('**/*',r=>{if([api,front.origin].includes(new URL(r.request().url()).origin))return r.continue();offNetwork++;return r.abort();});
   const page=await context.newPage();page.on('pageerror',()=>pageErrors++);
   page.on('request',req=>{const u=new URL(req.url());if(u.origin!==api)return;if(legacy.has(u.pathname))unsafe++;});
   const main=page.waitForResponse(at(front.origin,'/'+entryPath,'GET'));
   assert.equal((await page.goto(front.origin+'/#login'))?.status(),200);
   const asset=await main;assert.equal(asset.request().resourceType(),'script');
   assert.equal(asset.status(),200);assert.deepEqual(await asset.body(),bytes);
   await page.getByLabel('Почта',{exact:true}).fill(person.email);await page.getByLabel('Пароль',{exact:true}).fill(person.password);
   const [signed]=await Promise.all([page.waitForResponse(at(api,'/auth/sign-in/email')),page.getByRole('button',{name:'Войти',exact:true}).click()]);
   assert.equal(signed.status(),200);await expect(page.getByRole('navigation',{name:'Разделы сайта'})).toBeVisible();
   return page;
  }
  const page=await login(owner),outside=await login(foreign);
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await chooseOption(page.getByLabel('Период по умолчанию',{exact:true}),'all');
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const log=page.getByRole('log',{name:'Сообщения диалога',exact:true}),articles=log.getByRole('article');
  const newChat=async()=>{
   const createIcon={has:page.locator('svg.lucide-plus')};
   let control=page.locator('aside[aria-label="История диалогов"]').getByRole('button',{name:'Новый диалог',exact:true}).filter(createIcon);
   if(!await control.isVisible()){
    await page.locator('section[aria-label="Финансовый диалог"]').getByRole('button',{name:'Диалоги',exact:true}).click();
    control=page.getByRole('dialog',{name:'Диалоги',exact:true}).getByRole('button',{name:'Новый диалог',exact:true}).filter(createIcon);
   }
   const [r]=await Promise.all([page.waitForResponse(x=>at(api,chat)(x)&&x.request().postDataJSON()?.create===true),control.click()]);
   assert.equal(r.status(),200);const chatIds=await r.json() as {id:string;chatEpoch:string};
   await expect(articles).toHaveCount(0);return chatIds;
  };
  const submit=async(text:string,c:{id:string;chatEpoch:string},count:number,status:number|'archived-unmodified'=200)=>{
   const composer=page.getByLabel('Ваш финансовый вопрос',{exact:true}),send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
   await composer.fill(text);await expect(send).toBeEnabled();
   const [r]=await Promise.all([page.waitForResponse(at(api,task)),profile==='mobile'?send.tap():send.click()]);
   posts++;const b=r.request().postDataJSON() as Body,reply=await r.json() as NextRecognitionPublicationReply&{code?:string};
   const actual=r.status();assert.ok(noStore(await r.allHeaders()));
   if(status==='archived-unmodified')assert.ok(actual===200||actual===409,JSON.stringify(reply));
   else assert.equal(actual,status,JSON.stringify(reply));
   assert.equal(b.chatId,c.id);assert.equal(b.chatEpoch,c.chatEpoch);assert.equal(b.generation,data.generation);assert.equal(b.text,text);
   await expect(page.locator('[data-pending-question]')).toHaveCount(0);
   await expect(articles).toHaveCount(status==='archived-unmodified'&&actual===409?count-1:count);
   if(actual!==200){assert.equal(reply.answer,undefined);return {b,reply,actual};}
   assert.equal(reply.id,b.id);assert.equal(reply.result.understandingCalls,0);assert.ok(!reply.result.replayed&&!reply.result.historical);
   return {b,reply,actual};
  };
  const post=async(p:Page,path:string,payload:unknown)=>p.evaluate(async({url,payload})=>{
   const r=await fetch(url,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
   return {status:r.status,cache:r.headers.get('cache-control')??'',body:await r.json()};
  },{url:api+path,payload});
  const reload=async(b:Body)=>{
   const before=await page.evaluate(()=>performance.timeOrigin);
   await page.reload({waitUntil:'domcontentloaded'});
   await expect(page.getByLabel('Ваш финансовый вопрос',{exact:true})).toBeVisible();
   assert.notEqual(await page.evaluate(()=>performance.timeOrigin),before);
   const r=await post(page,state,{chatId:b.chatId});
   assert.equal(r.status,200);assert.ok(noStore({'cache-control':r.cache}));reloads++;
   return (r.body as Book).chats.find(c=>c.id===b.chatId)?.messages.find(m=>m.id===b.id);
  };
  const checkArchive=async()=>{
   const p=await newChat(),[first,second,third]=scenario.turns as [typeof scenario.turns[number],typeof scenario.turns[number],typeof scenario.turns[number]];
   const opening=await submit(first.text,p,1);
   assert.equal(opening.reply.answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
   assert.equal(opening.reply.result.planDigest,null);assert.equal(opening.reply.answer.analysis,undefined);
   const report={id:scenario.id,fixtureSha256:pinned,originalOpening:'SIGNED_CLARIFICATION_ONLY',
    certifiedOctoberFiles:data.oct.seeds.length,matchingFrozenFields:'NOT_GRADED',
    openingVisibleMismatches:evaluateChecks(opening.reply,first.checks).map(x=>x.check)};
   const h=async()=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[owner.id,p.id])).rows[0]?.conversation;
   assert.equal((await h())?.head,opening.b.id);
   const grouped=await submit(second.text,p,2,'archived-unmodified');
   if(grouped.actual===409){
    assert.equal(grouped.reply.code,'ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE');
    assert.equal((await h())?.head,opening.b.id);
    assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,grouped.b.id])).rowCount,0);
    return {...report,originalGrouping:'UNCONFIRMED_REFUSED_409',originalGroupingCode:grouped.reply.code,originalThird:'HELD_NOT_SUBMITTED',insertedTotalReply:false};
   }
   const a=grouped.reply.answer,status=grouped.reply.result;
   assert.equal(status.status,'ok');assert.match(status.planDigest??'',/^[a-f0-9]{64}$/u);
   assert.equal(a.merchantGroups?.sourceCoverage,'reconciled');assert.equal(a.merchantGroups?.metric,'expenses');
   assert.equal(a.merchantGroups?.totalMinor,'610000');assert.equal(a.analysis?.sum,'610000');
   assert.equal(a.analysis?.count,5);assert.equal(a.query?.grouping,'merchant');assert.equal(a.result,undefined);
   assert.deepEqual(a.query?.filter,{from:'2026-10-01',through:'2026-10-31'});
   const expected=[...october].sort((x,y)=>Number(y[2])-Number(x[2]));
   assert.deepEqual(a.merchantGroups?.groups,expected.map(([,label,amountMinor])=>({label,amountMinor})));
   const visibleGroupMismatch=evaluateChecks(grouped.reply,second.checks).map(x=>x.check);
   assert.deepEqual(visibleGroupMismatch,['group-count','point-values']);
   assert.equal((await h())?.head,grouped.b.id);
   const groupStage=stages.get(grouped.b.id);
   assert.ok(groupStage&&isDeliveredRecognitionHttpStages(groupStage)&&groupStage.some(x=>x.stage==='compiled_plan'&&x.planDigest===status.planDigest));
   const groupedReceipt=(await pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE (user_id,request_id)=($1,$2)',[owner.id,grouped.b.id])).rows[0]?.receipt;
   assert.equal(groupedReceipt?.result?.ownedChoice?.selection,'merchant_groups');
   assert.equal(groupedReceipt.result.ownedChoice.parent.head,opening.b.id);
   assert.deepEqual(groupedReceipt.result.staged.execution.metrics,{invocations:1,materializations:0});
   assert.deepEqual(groupedReceipt.calls,[]);
   async function showGroup(){
    const table=articles.nth(1).getByRole('table',{name:'Расходы по продавцам',exact:true});
    await expect(table).toBeVisible();
    await expect(table.getByRole('row')).toHaveCount(7);
    for(const [i,[,name,,rubles]] of expected.entries()){
     const row=table.getByRole('row').nth(i+1);
     await expect(row.getByRole('rowheader')).toHaveText(name);
     assert.equal(normalized(await row.getByRole('cell').innerText()),rubles+' ₽');
    }
    await expect(table.getByRole('rowheader').last()).toHaveText('Итог по сверенным выпискам');
    assert.equal(normalized(await table.getByRole('cell').last().innerText()),'6 100,00 ₽');
   }
   await showGroup();
   const savedGroup=await reload(grouped.b);
   assert.equal(savedGroup?.recognitionDisplay?.kind,'current_verified');assert.deepEqual(savedGroup?.answer,a);
   await showGroup();
   const againGroup=await post(page,task,grouped.b);
   assert.equal(againGroup.status,200);assert.equal(againGroup.body.result.replayed,true);assert.deepEqual(againGroup.body.answer,a);
   const detail=await submit(third.text,p,3,'archived-unmodified');
   if(detail.actual===409){
    assert.equal((await h())?.head,grouped.b.id);
    assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,detail.b.id])).rowCount,0);
    return {...report,originalGrouping:'VISIBLE_TYPED_GROUPING',visibleGroupMismatch,
     originalThird:'REFUSED_409',originalThirdCode:detail.reply.code,insertedTotalReply:false};
   }
   const persisted=((await pg.owner.query<{question:string}>('SELECT question FROM finance.analyzer_message WHERE (user_id,chat_id)=($1,$2) ORDER BY created_at,id',[owner.id,p.id])).rows).map(x=>x.question);
   assert.deepEqual(persisted,scenario.turns.map(x=>x.text));
   const rows=['Операции, учтённые в итоге за 2026-10-01 – 2026-10-31.','Итого: 6 100,00 ₽.',
    // The existing signed operation-list contract renders newest civil days first.
    ...[...october].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,,,rubles])=>day+': '+rubles+' ₽')];
   assert.equal(detail.reply.result.status,'planless');assert.equal(detail.reply.result.planDigest,null);
   assert.deepEqual(Object.keys(detail.reply.answer).sort(),plainKeys);
   assert.deepEqual(normalized(detail.reply.answer.text).split('\n'),rows);
   const visibleDetailMismatch=evaluateChecks(detail.reply,third.checks).map(x=>x.check);
   assert.deepEqual(visibleDetailMismatch,['metric','from','through','total','group']);
   const journal=async()=>(await pg.owner.query(
    'SELECT t.expected,m.answer,m.action_id,s.receipt,a.conversation FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(t.user_id,t.id) JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation) WHERE t.user_id=$1 AND t.id=$2',
    [owner.id,detail.b.id])).rows[0];
   const stored=await journal(),signed=stored?.receipt?.result?.staged?.outcomes[0]?.output;
   assert.equal(stored?.action_id,null);assert.equal(stored.answer.text,protectedLedgerViewPlaceholder);
   assert.equal(stored.expected.protectedLedgerView,'merchant_report_total_operations');
   assert.equal(stored.receipt.result.staged.planDigest,null);assert.equal(stored.receipt.result.staged.execution,null);
   assert.deepEqual(stored.receipt.calls,[]);
   assert.equal(signed?.parent?.head,grouped.b.id);assert.equal(signed?.version,'cashneuro-recognition-protected-ledger-view/1');
   assert.equal(signed.transactionsDigest,recognitionDigest([...data.oct.transactionIds].sort()));
   assert.equal(signed.statementFilesDigest,recognitionDigest(data.oct.files));
   assert.equal(stored.conversation.head,detail.b.id);assert.equal(stored.conversation.mac,stored.receipt.conversation.publication.mac);
   assert.ok(!(stages.get(detail.b.id)??[]).some(row=>row.stage==='compiled_plan'));
   for(const id of [owner.id,foreign.id,...data.accounts,...data.oct.files,...data.oct.transactionIds])
    assert.ok(!JSON.stringify(detail.reply.answer).includes(id));
   await assertVisible(articles.nth(2),rows);
   const saved=await reload(detail.b);
   assert.equal(saved?.recognitionDisplay?.kind,'current_verified');assert.deepEqual(saved?.answer,detail.reply.answer);
   await assertVisible(articles.nth(2),rows);
   const again=await post(page,task,detail.b);
   assert.equal(again.status,200);assert.equal(again.body.result.replayed,true);assert.deepEqual(again.body.answer,detail.reply.answer);
   assert.deepEqual(await journal(),stored);
   currentForeign=true;
   try{
    const session=await outside.evaluate(async url=>await (await fetch(url,{credentials:'include'})).json(),api+'/session');
    assert.equal(session.scope,'active');assert.equal(session.email,foreign.email);
    const denied=await post(outside,task,detail.b),read=await post(outside,state,{chatId:detail.b.chatId});
    assert.equal(denied.status,409);assert.equal(denied.body.answer,undefined);
    assert.equal(read.status,404);assert.equal(read.body.chats,undefined);foreignDenials+=2;
   }finally{currentForeign=false;}
   const expectRevoked=async()=>{
    const denied=await post(page,task,detail.b);
    assert.equal(denied.status,409);assert.equal(denied.body.answer,undefined);
    const history=await reload(detail.b);assert.equal(history?.recognitionDisplay?.kind,'historical_unavailable');
    const last=articles.last();await expect(last).toContainText('Сохранённый расчёт недоступен');
    await expect(last).not.toContainText('6 100,00 ₽');
   };
   cert.forget(data.oct.emptyFile);await expectRevoked();
   await withinSyntheticCreditActor(pg,owner.id,db=>cert.record(db,owner.id,data.generation,data.oct.seeds));
   assert.deepEqual((await reload(detail.b))?.answer,detail.reply.answer);
   assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,opening.b.id])).rowCount,1);
   await expectRevoked();
   return {...report,originalGrouping:'VISIBLE_TYPED_GROUPING',visibleGroupMismatch,originalThird:'VISIBLE_SIGNED_READ_ONLY',
    visibleDetailMismatch,period:['2026-10-01','2026-10-31'],totalMinor:'610000',groups:5,rows:5,insertedTotalReply:false,
    exactAuthReloadAndReplay:true,foreignDenials:2,revoked:['empty_account_certificate','initial_format_question']};
  };
  const archiveBoundary=await checkArchive();
  const assertGroups=async(x:Awaited<ReturnType<typeof submit>>,article:Locator)=>{
   const a=x.reply.answer,signed=x.reply.result,expected=merchantRows.map(([amountMinor,label])=>({label,amountMinor}));
   assert.deepEqual(a.merchantGroups?.groups,expected);assert.equal(a.merchantGroups?.sourceCoverage,'reconciled');
   assert.equal(a.merchantGroups?.totalMinor,'164999');assert.equal(a.merchantGroups?.metric,'expenses');
   assert.equal(a.analysis?.count,5);assert.equal(a.result,undefined);
   const observed=stages.get(x.b.id);
   assert.ok(observed&&isDeliveredRecognitionHttpStages(observed)&&observed.some(s=>s.stage==='compiled_plan'&&s.planDigest===signed.planDigest));
   const table=article.getByRole('table',{name:'Расходы по продавцам',exact:true});await expect(table).toBeVisible();
   await expect(table.getByRole('row')).toHaveCount(4);await expect(table.getByRole('columnheader')).toHaveText(['Продавец','Сумма']);
   const rows=table.getByRole('row');
   for(const [i,[money,label]] of [['900,00 ₽',neighbor],['749,99 ₽',shop],['1 649,99 ₽','Итог по сверенным выпискам']].entries()){
    await expect(rows.nth(i+1).getByRole('rowheader')).toHaveText(label!);
    assert.equal(normalized(await rows.nth(i+1).getByRole('cell').innerText()),money);
   }
   await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
  };
  async function assertVisible(article:Locator,lines:readonly string[]){
   const output=article.locator('p').filter({hasText:lines[0]!});
   await expect(output).toHaveCount(1);await expect(output).toBeVisible();
   assert.deepEqual(normalized(await output.innerText()).split('\n'),lines);
   assert.equal(await output.evaluate(node=>getComputedStyle(node).whiteSpace),'pre-wrap');
   for(const role of ['button','link','table','img'] as const)await expect(article.getByRole(role)).toHaveCount(0);
  }
  const results=[];
  for(const mode of ['whole_from_choice','exact_merchant_from_total'] as const){
   const ids=await newChat(),usesChoice=mode==='whole_from_choice';
   let index=0,question:Body|undefined;
   if(usesChoice){
    const c=await submit('Покажи расходы за январь 2024 года',ids,++index);
    assert.equal(c.reply.answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');assert.equal(c.reply.result.planDigest,null);
    question=c.b;
   }
   const total=await submit(usesChoice?'Общую сумму':'Расходы за январь 2024 года',ids,++index);
   assert.equal(total.reply.result.status,'ok');assert.equal(total.reply.answer.analysis?.sum,'164999');
   const group=await submit('А теперь по магазинам?',ids,++index);
   await assertGroups(group,articles.nth(index-1));
   if(!usesChoice){
    const unspecific=await submit('Покажи операции по магазину «Учебная»',ids,index,409);
    assert.equal(unspecific.reply.code,'DEPENDENCY_UNAVAILABLE');
    assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,unspecific.b.id])).rowCount,0);
   }
   const details=await submit(usesChoice?'Покажи операции, из которых получился итог':'Покажи операции по магазину «'+shop+'»',ids,++index);
   const v=details.reply,lines=usesChoice?allLines:selectedLines;
   assert.equal(v.result.status,'planless');assert.equal(v.result.planDigest,null);assert.deepEqual(Object.keys(v.answer).sort(),plainKeys);
   assert.deepEqual(normalized(v.answer.text).split('\n'),lines);
   await assertVisible(articles.nth(index-1),lines);
   for(const id of [owner.id,foreign.id,data.collidingCategory,...data.accounts,...data.jan.files,...data.jan.transactionIds])
    assert.ok(!JSON.stringify(v.answer).includes(id));
   const stored=async()=>await pg.owner.query(
    'SELECT t.expected,m.answer,m.action_id,s.receipt,a.conversation FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(t.user_id,t.id) JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation) WHERE t.user_id=$1 AND t.id=$2',
    [owner.id,details.b.id]);
   const journal=(await stored()).rows[0];
   assert.ok(journal);assert.equal(journal.action_id,null);assert.equal(journal.answer.text,protectedLedgerViewPlaceholder);
   assert.equal(journal.expected.protectedLedgerView,usesChoice?'merchant_report_total_operations':'selected_merchant_operations');
   assert.deepEqual(journal.receipt.calls,[]);assert.equal(journal.receipt.result.staged.planDigest,null);
   assert.equal(journal.receipt.result.staged.execution,null);
   assert.equal(journal.conversation.head,details.b.id);assert.equal(journal.conversation.mac,journal.receipt.conversation.publication.mac);
   const signed=journal.receipt.result.staged.outcomes[0]?.output;
   assert.equal(signed?.version,'cashneuro-recognition-protected-ledger-view/1');assert.equal(signed.parent.head,group.b.id);
   assert.equal(signed.statementFilesDigest,recognitionDigest(data.jan.files));
   const contributorIds=(usesChoice?[0,1,2,4,5]:[0,1]).map(i=>data.jan.transactionIds[i]!).sort();
   // A selected bucket commits the complete grouped parent as a conservative
   // withdrawal fence, not just displayed contributors. Its text must still
   // include only the two exact native terminal contributions proved above.
   const proofParents=(await pg.owner.query<{transaction_id:string}>('SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1',[owner.id,group.b.id])).rows.map(r=>r.transaction_id);
   assert.ok(contributorIds.every(id=>proofParents.includes(id)));
   const idsExpected=usesChoice?contributorIds:proofParents;
   assert.equal(signed.transactionsDigest,recognitionDigest(idsExpected));
   const audit=(await pg.owner.query(
    'SELECT ARRAY(SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS ids, ARRAY(SELECT file_id FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS files',
    [owner.id,details.b.id])).rows[0];
   assert.deepEqual(audit,{ids:idsExpected,files:data.jan.files});
   assert.ok(!(stages.get(details.b.id)??[]).some(row=>row.stage==='compiled_plan'));
   const reopened=await reload(details.b);assert.equal(reopened?.recognitionDisplay?.kind,'current_verified');
   assert.deepEqual(reopened?.answer,v.answer);await assertVisible(articles.nth(index-1),lines);
   const again=await post(page,task,details.b);assert.equal(again.status,200);
   assert.equal(again.body.result.replayed,true);assert.deepEqual(again.body.answer,v.answer);
   assert.deepEqual((await stored()).rows[0],journal);
   currentForeign=true;
   try{
    const session=await outside.evaluate(async url=>await (await fetch(url,{credentials:'include'})).json(),api+'/session');
    assert.equal(session.scope,'active');assert.equal(session.email,foreign.email);
    const denied=await post(outside,task,details.b),read=await post(outside,state,{chatId:details.b.chatId});
    assert.equal(denied.status,409);assert.equal(denied.body.answer,undefined);
    assert.equal(read.status,404);assert.equal(read.body.chats,undefined);foreignDenials+=2;
   }finally{currentForeign=false;}
   if(usesChoice)cert.forget(data.jan.emptyFile);
   else assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,group.b.id])).rowCount,1);
   const withdrawn=await post(page,task,details.b);assert.equal(withdrawn.status,409);assert.equal(withdrawn.body.answer,undefined);
   const unavailable=await reload(details.b);assert.equal(unavailable?.recognitionDisplay?.kind,'historical_unavailable');
   assert.deepEqual(Object.keys(unavailable?.answer??{}).sort(),['mode','registryVersion','text']);
   const last=articles.last();await expect(last).toContainText('Сохранённый расчёт недоступен');
   await expect(last).not.toContainText(usesChoice?'1 649,99 ₽':'749,99 ₽');
   if(usesChoice){
    await withinSyntheticCreditActor(pg,owner.id,db=>cert.record(db,owner.id,data.generation,data.jan.seeds));
    assert.deepEqual((await reload(details.b))?.answer,v.answer);
    assert.ok(question);
    assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner.id,question.id])).rowCount,1);
    const denyAncestor=await post(page,task,details.b);assert.equal(denyAncestor.status,409);assert.equal(denyAncestor.body.answer,undefined);
    assert.equal((await reload(details.b))?.recognitionDisplay?.kind,'historical_unavailable');
   }
   results.push({mode,rows:contributorIds.length,boundTransactionDependencies:idsExpected.length,signedStatementFiles:data.jan.files.length,negativeRefundVisible:true,
    totalMinor:usesChoice?'164999':'74999',explicitMerchantBeatsCollidingCategory:!usesChoice,immutableReadOnlyReceipt:true,foreignDenials:2,
    revoked:usesChoice?['empty_account_certificate','initial_format_question']:['grouped_parent']});
  }
  for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   assert.equal((await pg.owner.query('SELECT 1 FROM '+table+' LIMIT 1')).rowCount,0);
  assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),constrainedMoney);
  assert.equal(providerCalls,0);assert.equal(unsafe,0);assert.equal(offNetwork,0);assert.equal(pageErrors,0);
  assert.equal(git('rev-parse','HEAD'),revision);assert.equal(git('rev-parse','HEAD^{tree}'),tree);
  assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
  console.log(JSON.stringify({version:'cashneuro-merchant-compiled-browser/1',status:archiveBoundary.originalThird==='VISIBLE_SIGNED_READ_ONLY'?'PASS':'ARCHIVED_CONTINUATION_BLOCKED',revision,tree,profile,pgVersion,
   compiledEntrySha256:hash(bytes),archiveBoundary,authored:results,browserTaskPosts:posts,hardReloads:reloads,foreignDenials,
   providerCalls,legacyCalls:unsafe,offNetwork,formal10A:false,formalT8:false,formal10B:false,noDeployment:true}));
  if(archiveBoundary.originalThird!=='VISIBLE_SIGNED_READ_ONLY')process.exitCode=2;
 }finally{for(const dispose of cleanup)await dispose();}
}
await run();
