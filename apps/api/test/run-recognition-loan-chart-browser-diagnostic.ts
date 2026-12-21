/** Authenticated Chromium → actual web → Fastify → disposable PG18.
 * The view reopens a signed loan; neither this nor any route is a 10A/10B gate. */
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer as createListener} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {Locator,Page,Response} from '@playwright/test';
import type {PoolClient} from 'pg';
import {chooseOption} from '../../web/e2e/choice-picker.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {assertConnectedBrowserEntry} from '../../../scripts/connected-browser-entry.mts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {inspectAuthenticSavedView} from './recognition-saved-view-diagnostic.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';

import {verifyNativeRendered} from '../../web/e2e/native-calculation-dom.ts';
import {recognitionSavedLoanViewPlaceholder} from '../src/analyzer-recognition-saved-view-receipt.ts';

const host='127.0.0.1',prefix='LOAN_CHART_BROWSER_';
const original='Рассчитай кредит: сумма кредита: 1200 рублей; ставка кредита: 12 процентов годовых; срок кредита: 2 месяца; тип платежей: дифференцированные';
const single='Кредит 1000 рублей под 12% на 1 месяц, дифференцированный платёж.';
const singleZero='Кредит 1000 рублей под 0% на 1 месяц, дифференцированный платёж.';
const cadence='Ставка кредита: 12% годовых';
const chartRequest='Покажи график платежей и процентов';
const selected=process.argv[2]??'--multi',archived=selected==='--public-boundary',
 comparison=['--comparison-compiled','--comparison-compiled-mobile'].includes(selected),
 smallScreen=['--information-compiled-mobile','--comparison-compiled-mobile'].includes(selected),
 information=selected==='--information-compiled'||smallScreen||comparison;
const informationFixture='docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json';
const informationPin='d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab';
const pinnedPublic='716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9';
const loans={
 '--multi':{question:original,confirm:false,single:false,bps:1200,interest:'1800',payment:'121800'},
 '--single-cadence':{question:single,confirm:true,single:true,bps:1200,interest:'1000',payment:'101000'},
 '--single-zero':{question:singleZero,confirm:false,single:true,bps:0,interest:'0',payment:'100000'},
} as const;
type Profile=(typeof loans)[keyof typeof loans];
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8'}).trim();
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
type Payload={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const fail=(code:string):never=>{throw new Error(prefix+code);};
function need(v:unknown,code:string):asserts v{if(!v)fail(code);}
const replyAt=(origin:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const bind=(value:unknown,generation:string,text:string):Payload=>{
 const p=value as Payload;
 need(p&&same(Object.keys(p).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&
  [p.id,p.chatId,p.chatEpoch].every(id=>uuid.test(id))&&p.generation===generation&&p.text===text&&
  Number.isSafeInteger(p.globalRevision)&&p.globalRevision>=1,'ACTUAL_BROWSER_REQUEST');
 return p;
};
const createActor=()=>{const id='synthetic-loan-chart-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
async function login(page:Page,front:string,api:string,actor:ReturnType<typeof createActor>){
 await page.goto(front+'/#login');
 const pending=page.waitForResponse(replyAt(api,'/auth/sign-in/email'));
 await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 need((await pending).status()===200,'REAL_SIGN_IN');
 await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
}
async function assertChart(article:Locator,answer:NextRecognitionPublicationReply,parentDigest:string,profile:Profile){
 const c=answer.answer.calculation;
 if(profile.single){
  need(c?.kind==='loan'&&c.principalMinor==='100000'&&c.regularPaymentMinor===profile.payment&&
   c.interestMinor===profile.interest&&c.totalPaidMinor===profile.payment&&same(c.rows,[{month:1,openingMinor:'100000',
    principalMinor:'100000',paymentMinor:profile.payment,annualRateBps:profile.bps,interestMinor:profile.interest,
    extraMinor:'0',unusedExtraMinor:'0',closingMinor:'0'}]),'SINGLE_PERIOD_INDEPENDENT_KOPECK_ORACLE');
  const expected=profile.confirm?{total:'1 010 ₽',interest:'10 ₽'}:{total:'1 000 ₽',interest:'0 ₽'};
  await expect(article).toHaveCount(1);await expect(article).toBeVisible();
  expect((await article.textContent()??'').includes(parentDigest)).toBe(false);
  const img=article.getByRole('img',{name:/^1-й месяц\./u});await expect(img).toBeVisible();
  const accessible=((await img.getAttribute('aria-label'))??'').replace(/\s/gu,' ');
  need(accessible===`1-й месяц. Весь платёж — ${expected.total}. Основной долг — 1 000 ₽. Проценты — ${expected.interest}. Точные суммы доступны в таблице.`,
   'SINGLE_PERIOD_ACCESSIBLE_TOTAL_AND_PARTS');
  const areas=await img.locator('rect').evaluateAll(nodes=>nodes.map(node=>['x','width','y','height'].map(k=>Number(node.getAttribute(k)))));
  // Exact ratios are independent of money formats. The rectangle's 108px
  // drawing range must represent the proportions 1000:10 or 1000:0.
  const oracle=profile.confirm?[[76,68,132-108*100/101,108*100/101],[76,68,24,108/101]]:[[76,68,24,108]];
  need(areas.length===oracle.length&&areas.every((rect,i)=>rect.every((n,j)=>Math.abs(n-oracle[i]![j]!)<1e-10)),
   'ONE_STACK_REAL_COMPONENTS_ONLY');
  await expect(img.locator('path')).toHaveCount(0);await expect(img.getByText('2-й месяц')).toHaveCount(0);
  await expect(img.getByText(expected.total,{exact:true})).toBeVisible();
  const summary=article.locator('summary');await summary.focus();await expect(summary).toBeFocused();await summary.press('Enter');
  const table=article.getByRole('region',{name:'Расчётный график кредита',exact:true});await expect(table).toBeVisible();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row').nth(1).getByRole('cell')).toHaveText(['1',expected.total,'1 000 ₽',expected.interest,'0 ₽']);
  await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
  return;
 }
 need(c?.kind==='loan'&&c.principalMinor==='120000'&&c.regularPaymentMinor==='61200'&&c.interestMinor==='1800'&&c.totalPaidMinor==='121800'&&
  same(c.rows.map(({month,openingMinor,principalMinor,interestMinor,paymentMinor,closingMinor})=>[month,openingMinor,principalMinor,interestMinor,paymentMinor,closingMinor]),
   [[1,'120000','60000','1200','61200','60000'],[2,'60000','60000','600','60600','0']]),'INDEPENDENT_KOPECK_ORACLE');
 // Check every monthly amount in the accessible table, not a screenshot or just the title.
 await verifyNativeRendered(article,c,parentDigest,'desktop');
 // Independent two-row series: 600-ruble principal per month, then declining interest at 1% monthly.
 const svg=article.getByRole('img',{name:/Ежемесячные платежи: основной долг и проценты/u});
 const paths=await svg.locator('path').evaluateAll(xs=>xs.map(x=>x.getAttribute('d')));
 const payment='M100.00,30.00 L650.00,31.86';
 need(paths.includes('M100.00,33.73 L650.00,33.73 L650.00,220.00 L100.00,220.00 Z')&&
  paths.includes(payment+' L650.00,33.73 L100.00,33.73 Z')&&paths.includes(payment),'PAYMENT_PRINCIPAL_INTEREST_SERIES');
 await expect(article).toContainText('Проценты');await expect(article).toContainText('Линия — весь платёж за месяц');
}
function publicView(v:NextRecognitionPublicationReply['answer']){
 return !['query','result','widget','proposal','report','referenceEligible','sourceReceipts'].some(k=>Object.hasOwn(v,k))&&
  JSON.stringify(v).includes(recognitionSavedLoanViewPlaceholder)===false;
}
async function run(){
 need((archived||information||Object.hasOwn(loans,selected))&&process.argv.slice(2).length<=1,'DIAGNOSTIC_VARIANT');
 const originalCase=archived?await (async()=>{
  const bytes=await readFile(join(repo,'docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json'));
  need(createHash('sha256').update(bytes).digest('hex')===pinnedPublic,'PUBLIC_BOUNDARY_ARCHIVE_PIN');
  const fixture=parseAcceptanceFixture(bytes.toString('utf8')),scenario=fixture.scenarios.find(s=>s.id==='loan-monthly-graph-boundary');
  need(fixture.corpus==='public_dev'&&fixture.dataSet==='empty_workspace'&&scenario?.turns.length===2&&scenario.turns[1]!.text===chartRequest&&
   scenario.turns.every(t=>t.status==='completed'&&t.route==='server'),'PUBLIC_BOUNDARY_ORACLE');
  return scenario;
 })():null;
 const informationCase=information?await (async()=>{
  const bytes=await readFile(join(repo,informationFixture));
  need(createHash('sha256').update(bytes).digest('hex')===informationPin,'INFORMATION_FIXTURE_PIN');
  const fixture=parseAcceptanceFixture(bytes.toString('utf8')),scenario=fixture.scenarios.find(s=>s.id==='loan-missing-rate-dialogue-boundary');
  need(fixture.corpus==='public_dev'&&fixture.dataSet==='empty_workspace'&&scenario?.turns.length===4,'INFORMATION_FIXTURE_SCOPE');
  return scenario;
 })():null;
 const profile=information?loans['--multi']:originalCase?loans['--single-cadence']:loans[selected as keyof typeof loans];
 const dbURL=new URL(process.env.SECURITY_TEST_DATABASE_URL??'http://invalid.local');
 need(['postgres:','postgresql:'].includes(dbURL.protocol)&&dbURL.hostname===host&&dbURL.pathname==='/postgres'&&
  /^56[0-9]{3}$/u.test(dbURL.port)&&!dbURL.search&&!dbURL.hash,'DISPOSABLE_LOOPBACK_DATABASE_ONLY');
 need(!git('status','--porcelain','--untracked-files=normal'),'CLEAN_COMMITTED_TREE_REQUIRED');
 const commit=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
 const cache=await mkdtemp(join(tmpdir(),'cn-loan-chart-vite-'));
 const cleanup:(()=>Promise<unknown>)[]=[()=>rm(cache,{recursive:true,force:true})];
 let phase='POSTGRES';
 try{
  const pg=await postgresFixture();cleanup.unshift(()=>pg.close());
  const actor=createActor(),other=createActor();
  const within=async <T>(id:string,action:(db:PoolClient)=>Promise<T>)=>{
   const db=await pg.finance.connect();
   try{await db.query('BEGIN');await prepareFinance(db,id);const v=await action(db);await db.query('COMMIT');return v;}
   catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  };
  phase='SYNTHETIC_ACCOUNTS';
  for(const a of [actor,other]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic loan chart browser',$2,true,now(),now())",[a.id,a.email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-account',a.id,await hashPassword(a.password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[a.id]);
   await within(a.id,db=>financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false}));
  }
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
  let front:URL,entryWitness:{name:string;digest:string;bytes:Buffer}|null=null;
  if(information){
   const config={root:appDir,configFile:join(appDir,'vite.config.ts'),mode:'test',envDir:false,logLevel:'silent'};
   const {preview}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as
    {preview(config:unknown):Promise<Omit<Front,'listen'>>};
   need(process.versions.node.split('.')[0]==='24'&&execFileSync('pnpm',['--version'],{cwd:repo,encoding:'utf8'}).trim()==='11.25.0'&&
    (await readFile(join(repo,'pnpm-lock.yaml'))).equals(await readFile(join(repo,'node_modules/.pnpm/lock.yaml'))),'OFFLINE_LOCK_PIN');
   execFileSync(process.execPath,['scripts/build-connected-web.mjs','finance',commit],{cwd:repo,timeout:45_000,stdio:'pipe',
    env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',VITE_API_ORIGIN:api,
     PNPM_CONFIG_OFFLINE:'true',PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN:'false',NODE_OPTIONS:'--max-old-space-size=620'}});
   const dist=join(appDir,'dist'),module=await assertConnectedBrowserEntry(dist),bytes=await readFile(join(dist,module));
   need(same(JSON.parse(await readFile(join(dist,'release.json'),'utf8')),{schema:'cashneuro-web-build/1',revision:commit,
    profile:'finance',mode:'connected',apiOrigin:api}),'COMPILED_FINANCE_EXACT_REVISION');
   entryWitness={name:module,bytes,digest:createHash('sha256').update(bytes).digest('hex')};
   const vite=await preview({...config,preview:{host,port:0,strictPort:true}});
   cleanup.unshift(()=>vite.close());front=new URL(vite.resolvedUrls?.local[0]??'');
  }else{
   const {createServer:createVite}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as
    {createServer(config:unknown):Promise<Front>};
   const vite=await createVite({root:appDir,configFile:join(appDir,'vite.config.ts'),mode:'test',envDir:false,
    cacheDir:cache,logLevel:'silent',server:{host,port:0,strictPort:true,hmr:false},
    define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
   cleanup.unshift(()=>vite.close());await vite.listen();front=new URL(vite.resolvedUrls?.local[0]??'');
  }
  need(front.protocol==='http:'&&front.hostname===host&&front.port&&front.origin!==api,'VITE_LOOPBACK');
  let providerAttempts=0;
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerAttempts++;return fail('NO_PROVIDER_CALL_ALLOWED');},
   {projectId:'test/loan-chart-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
  const config:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:front.origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test',assistantProvider:provider,analyzerNextEmails:[actor.email]};
  const ready=async(runtime:Parameters<typeof createServer>[1],email=actor.email)=>{
   const app=await createServer({...config,analyzerNextEmails:[email]},runtime);
   cleanup.unshift(()=>app.close());await app.fastify.ready();return app;
  };
  const delivered=new Map<string,readonly RecognitionHttpStageObservation[]>();
  const record=(rows:readonly RecognitionHttpStageObservation[])=>{const task=rows[0]?.requestId;if(task)delivered.set(task,rows);};
  off=await ready(createRecognitionHttpTestRuntime(undefined,undefined,record));
  on=await ready(createRecognitionHttpTestRuntime(undefined,undefined,record,information?{writeLoanTermsClarification:true}:
   {writeLoanScheduleView:true,...(profile.confirm?{writeLoanRateCadenceClarification:true as const}:{})}));
  phase='CHROMIUM';
  const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  need(!exe||isAbsolute(exe),'CHROMIUM_PATH');
  const browser=await chromium.launch(exe?{executablePath:exe,args:['--disable-dev-shm-usage']}:undefined);
  cleanup.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[smallScreen?'iPhone 13':'Desktop Chrome']!;
  let pageErrors=0;
  const newPage=async()=>{
   const c=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await c.route('**/*',r=>[api,front.origin].includes(new URL(r.request().url()).origin)?r.fallback():r.abort());
   const page=await c.newPage();page.setDefaultTimeout(30_000);page.on('pageerror',()=>{pageErrors++;});return page;
  };
  phase='LOGIN_AND_CLEAR_GLOBALS';
  const page=await newPage(),outsider=await newPage();
  const compiled=entryWitness&&page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).origin===front.origin&&
   new URL(r.url()).pathname==='/'+entryWitness.name);
  await login(page,front.origin,api,actor);await login(outsider,front.origin,api,other);
  if(compiled){const r=await compiled;need(r.status()===200&&r.request().resourceType()==='script'&&
   (await r.body()).equals(entryWitness!.bytes),'BROWSER_EXECUTED_EXACT_COMPILED_ENTRY');}
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await chooseOption(page.getByLabel('Период по умолчанию',{exact:true}),'all');
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const messages=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  let unsafeActions=0,taskPosts=0;
  page.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin!==api)return;
   if(req.method()==='POST'&&u.pathname==='/finance/analyzer-task')taskPosts++;
   if(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit'].includes(u.pathname))unsafeActions++;
  });
  const submit=async(text:string,mode='deterministic')=>{
   const input=page.getByLabel('Ваш финансовый вопрос',{exact:true});
   const send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
   await input.fill(text);await expect(input).toHaveValue(text);await expect(send).toBeEnabled();
   const [http]=await Promise.all([page.waitForResponse(replyAt(api,'/finance/analyzer-task')),send.click()]);
   const payload=bind(http.request().postDataJSON(),workspace.generation,text);
   const answer=await http.json() as NextRecognitionPublicationReply;
   need(http.status()===200&&noStore(await http.allHeaders())&&answer.id===payload.id&&answer.result.understandingCalls===0&&
    !answer.result.replayed&&!answer.result.historical&&answer.answer.mode===mode,'AUTHENTIC_NATIVE_RESPONSE');
   return {payload,answer};
  };
  if(informationCase){
   phase='INFORMATION_QUESTION';
   const first=await submit(informationCase.turns[0]!.text,'clarification');
   const head=async()=>(await pg.owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
    [actor.id,first.payload.chatId])).rows[0]?.conversation;
   const pending=await head();
   need(first.answer.answer.notice?.code==='ANALYZER_LOAN_TERMS_REQUIRED'&&pending?.head===first.payload.id&&
    first.answer.result.planDigest===null&&!first.answer.answer.report&&!first.answer.answer.calculation,'SIGNED_MISSING_RATE_NO_CALCULATION');
   await expect(messages.nth(0)).toContainText('ставка');
   const reload=async()=>{
    const old=await page.evaluate(()=>performance.timeOrigin);
    await page.reload({waitUntil:'domcontentloaded'});
    await expect(page.getByLabel('Ваш финансовый вопрос',{exact:true})).toBeVisible();
    const r=await page.evaluate(async({api,chatId})=>{
     const x=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
      body:JSON.stringify({chatId})});
     return {status:x.status,cache:x.headers.get('cache-control')??'',state:await x.json(),time:performance.timeOrigin};
    },{api,chatId:first.payload.chatId});
    need(r.status===200&&noStore({'cache-control':r.cache})&&r.time!==old,'INFORMATION_HARD_RELOAD');
    const chat=r.state.chats.find((c:{id:string})=>c.id===first.payload.chatId);
    need(chat,'INFORMATION_CHAT_PRESENT');return chat.messages;
   };
   const tryTask=async(p:Page,payload:Payload)=>p.evaluate(async({api,payload})=>{
    const r=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    return {status:r.status,body:await r.json()};
   },{api,payload});
   phase='INFORMATION_WITHOUT_RATE';
   const info=await submit(informationCase.turns[1]!.text,'clarification');
   const b=info.payload,qa=info.answer;
   need(b.chatId===first.payload.chatId&&b.chatEpoch===first.payload.chatEpoch&&qa.answer.notice?.code==='ANALYZER_LOAN_TERMS_EXPLAINED'&&
    qa.result.planDigest===null&&qa.result.status==='planless'&&!qa.answer.report&&!qa.answer.calculation&&!qa.answer.proposal&&
    same(await head(),pending),'INFORMATION_RETAINS_SAME_SIGNED_QUESTION');
   await expect(messages.nth(1)).toContainText('По ставке кредита начисляются проценты на остаток долга.');
   await expect(messages.nth(1)).toContainText('Уже заданные условия сохранены.');
   await expect(messages.nth(1).getByRole('img')).toHaveCount(0);await expect(messages.nth(1).getByRole('table')).toHaveCount(0);
   phase='INFORMATION_READBACK';
   const shown=(await reload()).find((x:{id:string})=>x.id===b.id);
   const explanationReopened=shown?.recognitionDisplay?.kind==='current_verified'&&same(shown.answer,qa.answer);
   if(explanationReopened)await expect(messages.nth(1)).toContainText(qa.answer.text);
   else{
    // Do not skip later checks on a reproducible fail-closed readback. The
    // overall CLI still fails; record this separately from arithmetic.
    need(shown?.recognitionDisplay?.kind==='historical_unavailable'&&!shown.answer.calculation&&!shown.answer.report,
     'UNEXPECTED_INACTIVE_EXPLANATION_PROJECTION');
    await expect(messages.nth(1)).toContainText('Сохранённый расчёт недоступен');
   }
   const again=await tryTask(page,b);need(again.status===200&&again.body.result.replayed===true&&same(again.body.answer,qa.answer),'EXACT_EXPLANATION_REPLAY');
   phase='INFORMATION_ACTUAL_RATE';
   const finish=await submit(informationCase.turns[2]!.text),done=finish.answer,result=done.answer.report?.sections;
   need(finish.payload.chatId===b.chatId&&done.result.status==='ok'&&done.result.planDigest&&result?.length===2,'REAL_RATE_COMPLETES_ONCE');
   const verify=async(article=messages.nth(2))=>{
    for(const [i,s] of result.entries()){
     const c=s.calculation;
     need(c?.kind==='loan'&&c.principalMinor==='1200000'&&c.totalPaidMinor==='1200000'&&c.interestMinor==='0'&&
      c.input.payment===(i===0?'annuity':'differentiated')&&same(c.rows.map(r=>[r.paymentMinor,r.principalMinor,r.interestMinor,r.closingMinor]),
      Array.from({length:12},(_,j)=>['100000','100000','0',String((11-j)*100000)])),'INDEPENDENT_ZERO_RATE_SCHEDULES');
     await verifyNativeRendered(article.getByRole('region',{name:s.label,exact:true}),c,done.result.planDigest!,smallScreen?'mobile':'desktop');
    }
   };
   phase='INFORMATION_RATE_CHARTS';
   await verify();
   const fresh=(await reload()).find((x:{id:string})=>x.id===finish.payload.id);
   need(fresh?.recognitionDisplay?.kind==='current_verified'&&same(fresh.answer,done.answer),'COMPLETION_RELOAD');
   await verify();
   const stale=await tryTask(page,b);need(stale.status===409&&!Object.hasOwn(stale.body,'answer'),'CLOSED_EXPLANATION_NOT_REPLAYABLE');
   let comparisonStatus:number|null=null,comparisonErrorCode:string|null=null,comparisonTitleMatched=false;
   let comparisonVisibleMismatches:string[]|null=null,comparisonCopyStored:boolean|null=null;
   let activePayload=finish.payload,activeArticleIndex=2;
   if(comparison){
    phase='COMPARISON_ORIGINAL_FOURTH_BROWSER_TURN';
    const original=informationCase.turns[3]!,input=page.getByLabel('Ваш финансовый вопрос',{exact:true});
    const send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
    await input.fill(original.text);await expect(send).toBeEnabled();
    const [http]=await Promise.all([page.waitForResponse(replyAt(api,'/finance/analyzer-task')),send.click()]);
    const request=bind(http.request().postDataJSON(),workspace.generation,original.text);
    const answer=await http.json();
    need(request.chatId===finish.payload.chatId&&request.chatEpoch===finish.payload.chatEpoch&&
     request.id!==finish.payload.id&&noStore(await http.allHeaders()),'ORIGINAL_COMPARISON_REQUEST_SCOPE');
    comparisonStatus=http.status();
    if(comparisonStatus===409){
     need(typeof answer.code==='string'&&!Object.hasOwn(answer,'answer'),'BASELINE_COMPARISON_REFUSED');
     comparisonErrorCode=answer.code;
     const active=await head();need(active?.head===finish.payload.id,'REFUSAL_RETAINS_CALCULATION_HEAD');
     const messagesAfterRefusal=await reload();
     need(messagesAfterRefusal.length===3&&
      messagesAfterRefusal.find((x:{id:string})=>x.id===finish.payload.id)?.recognitionDisplay?.kind==='current_verified',
      'REFUSAL_DOES_NOT_PUBLISH_OR_CHANGE_PARENT');
     await verify();
    }else{
     phase='COMPARISON_VERIFIED_PAIR';
     const reply=answer as NextRecognitionPublicationReply;
     need(comparisonStatus===200&&reply.id===request.id&&reply.result.status==='planless'&&reply.result.planDigest===null&&
      reply.result.understandingCalls===0&&!reply.result.replayed&&!reply.result.historical&&reply.answer.mode==='deterministic'&&
      same(reply.answer.report,done.answer.report)&&!reply.answer.calculation&&!reply.answer.proposal&&
      !reply.answer.query&&!reply.answer.sources&&!reply.answer.notice&&
      !reply.answer.report?.narrative.some(x=>x.kind==='recommendation'),'CURRENT_EXACT_PAIR_NO_PROVIDER_OR_RECOMMENDATION');
     comparisonTitleMatched=/равн|одинаков|совпад/iu.test(reply.answer.text)&&
      /комиссии, страховка/iu.test(reply.answer.text)&&
      !/выберите|выбирайте|стоит выбрать|лучший вариант/iu.test(reply.answer.text);
     need(comparisonTitleMatched,'VISIBLE_MODELED_TIE_AND_UNKNOWN_EXTRA_COSTS');
     comparisonVisibleMismatches=evaluateChecks(reply,original.checks).map(x=>x.check);
     need(same(comparisonVisibleMismatches,['comparison','tie']),'DISTINGUISH_UNCHANGED_LEGACY_OUTCOME_FIELDS');
     const observed=delivered.get(request.id)??[];
     const stored=(await pg.owner.query(`SELECT t.expected,m.answer,m.action_id,s.receipt
      FROM finance.analyzer_task_request t JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
      JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(t.user_id,t.id)
      WHERE t.user_id=$1 AND t.id=$2 AND t.chat_id=$3 AND t.chat_epoch=$4 AND t.generation=$5`,
     [actor.id,request.id,request.chatId,request.chatEpoch,request.generation])).rows[0];
     comparisonCopyStored=!!(stored?.answer?.report||stored?.receipt?.result?.reply?.answer?.report);
     need(stored?.action_id===null&&stored.expected?.depositExplanationView==='loan_pair_comparison'&&!comparisonCopyStored&&
      !stored.answer?.calculation&&!stored.answer?.proposal&&stored.receipt?.result?.staged?.execution===null&&
      stored.receipt?.result?.staged?.planDigest===null&&same(stored.receipt?.calls,[])&&
      !observed.some(x=>x.stage==='compiled_plan')&&(await head())?.head===request.id,'SIGNED_VIEW_METADATA_ONLY_NO_NEW_PLAN');
     const comparisonArticle=messages.nth(3);
     await expect(comparisonArticle).toContainText(reply.answer.text);
     await expect(comparisonArticle.getByRole('region',{name:'Сравнение кредитных расчётов',exact:true}).getByRole('row')).toHaveCount(3);
     await verify(comparisonArticle);
     const loaded=(await reload()).find((x:{id:string})=>x.id===request.id);
     need(loaded?.recognitionDisplay?.kind==='current_verified'&&same(loaded.answer,reply.answer),'EXACT_AUTHORIZED_COMPARISON_RELOAD');
     await expect(comparisonArticle).toContainText(reply.answer.text);
     await verify(comparisonArticle);
     const replay=await tryTask(page,request);
     need(replay.status===200&&replay.body.result.replayed===true&&same(replay.body.answer,reply.answer),'EXACT_AUTHORIZED_COMPARISON_REPLAY');
     activePayload=request;activeArticleIndex=3;
    }
   }
   phase='INFORMATION_OUTSIDER';
   foreign=await ready(createRecognitionHttpTestRuntime(),other.email);
   const denied=await outsider.evaluate(async({api,id})=>{
    const s=await fetch(api+'/session',{credentials:'include'}),account=await s.json();
    const r=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
     body:JSON.stringify({chatId:id})});return {account,status:r.status,body:await r.json()};
   },{api,id:b.chatId});
   const wrong=await tryTask(outsider,activePayload).finally(()=>{foreign=undefined;});
   need(denied.account.scope==='active'&&denied.account.email===other.email&&denied.status===404&&
    !Object.hasOwn(denied.body,'chats')&&wrong.status===409&&!Object.hasOwn(wrong.body,'answer'),'AUTHENTIC_OUTSIDER_DENIED');
   phase='INFORMATION_PARENT_DELETION';
   const deleted=await pg.owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor.id,first.payload.id]);
   need(deleted.rowCount===1,'ONLY_EXACT_SYNTHETIC_QUESTION_DELETED');
   const blocked=await tryTask(page,activePayload),redacted=(await reload()).find((x:{id:string})=>x.id===activePayload.id);
   need(blocked.status===409&&!Object.hasOwn(blocked.body,'answer')&&redacted?.recognitionDisplay?.kind==='historical_unavailable'&&
    !redacted.answer.report&&!redacted.answer.calculation,'DELETED_QUESTION_AMOUNTS_HIDDEN');
   await expect(messages.nth(activeArticleIndex-1)).toContainText('Сохранённый расчёт недоступен');
   await expect(messages.nth(activeArticleIndex-1).getByRole('img')).toHaveCount(0);
   await expect(messages.nth(activeArticleIndex-1).getByRole('table')).toHaveCount(0);
   const paid=(await pg.owner.query(`SELECT
    (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations,
    (SELECT count(*)::int FROM finance.transaction WHERE user_id=$1) AS transactions,
    (SELECT count(*)::int FROM finance.action WHERE user_id=$1) AS actions`,[actor.id])).rows[0];
   need(same(paid,{usage:0,reservations:0,transactions:0,actions:0})&&providerAttempts===0&&unsafeActions===0&&pageErrors===0&&
    git('rev-parse','HEAD')===commit&&git('rev-parse','HEAD^{tree}')===tree&&!git('status','--porcelain','--untracked-files=normal'),'CLEAN_READ_ONLY_RESULT');
   return {version:'cashneuro-loan-information-browser-diagnostic/1',status:explanationReopened&&(!comparison||comparisonStatus===200)?'PASS':'FAIL',commit,tree,caseId:informationCase.id,
    method:'compiled_finance_via_authenticated_fastify_and_disposable_pg18',profile:smallScreen?'mobile':'desktop',explanationHardReload:explanationReopened?'CURRENT_VERIFIED':'HISTORICAL_UNAVAILABLE',
    unchangedOpenedTurns:comparison?4:3,unrunFinalTurn:comparison?0:1,fixtureSha256:informationPin,compiledEntrySha256:entryWitness?.digest,
    hardReloads:comparison?4:3,reconstructedCharts:2,rowsPerChart:12,outsiderDenied:2,deletedParentDenied:true,providerAttempts,
    ...(comparison?{untouchedFourthSubmitted:true,fourthTurnHttp:comparisonStatus,fourthTurnErrorCode:comparisonErrorCode,
     modeledTieAndUnknownCosts:comparisonTitleMatched,visibleLegacyMismatches:comparisonVisibleMismatches,comparisonCopyStored}:{}),
    formal10A:false,formalT8:false,formal10B:false,noDeployment:true};
  }
  phase='ACTUAL_NATIVE_LOAN';
  const first=await submit(originalCase?.turns[0]?.text??profile.question,profile.confirm?'clarification':'deterministic');
  if(profile.confirm){
   need(first.answer.answer.notice?.code==='ANALYZER_LOAN_RATE_CADENCE_REQUIRED'&&!first.answer.answer.calculation,'C06_REQUIRED_WITHOUT_DEFAULT');
   await expect(messages.nth(0)).toContainText('12% — за год или за месяц');
   await expect(messages.nth(0).getByRole('img')).toHaveCount(0);
  }
  if(originalCase){
   const b=first.payload,turn=originalCase.turns[0]!;
   need(first.answer.answer.notice?.code==='ANALYZER_LOAN_RATE_CADENCE_REQUIRED'&&!first.answer.answer.calculation&&
    first.answer.result.status==='planless'&&first.answer.result.planDigest===null&&!delivered.has(b.id)&&
    providerAttempts===0&&unsafeActions===0&&pageErrors===0&&Number(taskPosts)===1,'PUBLIC_BOUNDARY_NOT_IMPLICITLY_RESOLVED');
   const observed=await within(actor.id,async db=>{
    const {rows:[r]}=await db.query('SELECT conversation FROM finance.assistant_conversation WHERE (user_id,chat_id,chat_epoch,generation)=($1,$2,$3,$4)',
     [actor.id,b.chatId,b.chatEpoch,b.generation]);
    const reader=recognitionPublicationReader({ownerId:actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation},config.wrappingKey);
    const signed=r?.conversation?.head===b.id?await reader.readPublicationHead(db,r.conversation):null;
    return !!signed&&signed.recordedSourceDigest===recognitionDigest(turn.text)&&same(signed.stored.reply,first.answer)&&
     signed.callState===undefined&&signed.stored.staged.execution===null;
   });
   need(observed&&git('rev-parse','HEAD')===commit&&git('rev-parse','HEAD^{tree}')===tree&&!git('status','--porcelain','--untracked-files=normal'),
    'PUBLIC_CADENCE_OBSERVATION');
   return {version:'cashneuro-public-loan-chart-diagnostic/1',caseId:'empty-finance-deep-variants/'+originalCase.id,
    originalFixtureSha256:pinnedPublic,commit,tree,scope:'original_first_turn_cadence_only',admission:'BLOCKED',grade:'NOT_RUN',
    originalChecks:[{turn:1,visibleAssertionIds:turn.checks.map(c=>c.id),
     mismatches:evaluateChecks(first.answer,turn.checks).map(c=>c.check),scope:'VISIBLE_ASSERTIONS_ONLY'}],
    followUps:[{turn:2,status:'NOT_RUN',reason:'FROZEN_DIALOGUE_HAS_NO_RATE_CADENCE_CONFIRMATION'}],
    actualTurns:1,paidCalls:0,formal10A:false,formal10B:false,noDeployment:true};
  }
  const parent=profile.confirm?await submit(cadence):first,parentDigest=parent.answer.result.planDigest;
  need(parent.answer.result.status==='ok'&&parentDigest&&parent.answer.answer.calculation?.kind==='loan','NATIVE_PARENT');
  const stages=delivered.get(parent.payload.id);
  need(stages&&isDeliveredRecognitionHttpStages(stages)&&stages.some(x=>x.stage==='compiled_plan')&&
   stages.every(x=>x.requestId===parent.payload.id),'NATIVE_PARENT_STAGE_WITNESS');
  const n=profile.confirm?2:1;
  await expect(messages).toHaveCount(n);
  // A question placeholder already occupies an article while C06 is still
  // settling; do not start a follow-up until the real parent result is present.
  await expect(messages.nth(n-1).getByRole('definition').filter({hasText:profile.confirm?'10 ₽':
   profile.single?'1 000 ₽':'612 ₽'}).first()).toBeVisible();
  await expect(page.locator('[data-pending-question]')).toHaveCount(0);
  if(profile.single)await expect(messages.nth(n-1).getByRole('img')).toHaveCount(0);
  phase='ORIGINAL_VIEW_UTTERANCE';
  const child=await submit(chartRequest),b=child.payload;
  need(taskPosts===n+1&&b.id!==parent.payload.id&&b.chatId===parent.payload.chatId&&b.chatEpoch===parent.payload.chatEpoch&&
   b.globalRevision===parent.payload.globalRevision&&child.answer.result.status==='planless'&&child.answer.result.planDigest===null&&
   same(child.answer.answer.presentation,{format:'chart',detail:'normal'})&&same(child.answer.answer.calculation,parent.answer.answer.calculation)&&
   publicView(child.answer.answer),'ACTUAL_UNCHANGED_CHART');
  // Browser requests now reach ordinary reading; the synthetic writer is no longer present.
  on=undefined;
  phase='SIGNED_CHILD_NOT_A_CALCULATION_COPY';
  const scope={ownerId:actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation};
  const {parentAnswer,lineage}=await within(actor.id,async db=>{
   const row=(await db.query(`SELECT t.state,t.reply,t.request->'body' AS original,t.expected,a.conversation,m.answer,m.context,m.action_id,j.receipt
    FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a
    ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
    JOIN finance.analyzer_message m ON (t.user_id,t.id,t.chat_id)=(m.user_id,m.id,m.chat_id)
    JOIN finance.assistant_run j ON (j.user_id,j.request_id)=(t.user_id,t.id)
    WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)`,
    [actor.id,b.id,b.chatId,b.chatEpoch,b.generation])).rows[0];
   need(row?.state==='completed'&&row.conversation?.head===b.id&&same(row.original,b)&&row.context===null&&row.action_id===null&&
    row.expected.loanScheduleView==='loan_payment_interest_chart'&&row.answer.text===recognitionSavedLoanViewPlaceholder&&
    same(Object.keys(row.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text'])&&
    same(row.answer,row.reply.answer)&&same(row.answer,row.receipt.result.reply.answer)&&same(row.receipt.calls,[]),'ONLY_REDACTED_CHILD_STORED');
   const reader=recognitionPublicationReader(scope,config.wrappingKey);
   const signed=await reader.readPublicationHead(db,row.conversation);
   const outcome=signed?.stored.staged.outcomes[0]?.output as {parent?:{head:string};parentPlanDigest?:string}|undefined;
   need(signed&&signed.recordedSourceDigest===recognitionDigest(chartRequest)&&!signed.hasDependencies&&signed.callState===undefined&&
    signed.stored.staged.execution===null&&signed.stored.staged.planDigest===null&&outcome?.parent?.head===parent.payload.id&&
    outcome.parentPlanDigest===parentDigest&&same(signed.stored.reply.answer,row.answer),'CURRENT_CHILD_RETAINS_ONLY_SIGNED_PARENT_PIN');
   const previous=(await db.query(`SELECT j.receipt,m.answer FROM finance.assistant_run j JOIN finance.analyzer_message m
    ON (j.user_id,j.request_id)=(m.user_id,m.id) WHERE j.user_id=$1 AND j.request_id=$2`,[actor.id,parent.payload.id])).rows[0];
   need(previous?.receipt?.result&&same(previous.receipt.result.reply.answer,previous.answer)&&
    same(previous.answer,parent.answer.answer),'SIGNED_PARENT_RECORDED');
   const lineage=await inspectAuthenticSavedView(db,config.wrappingKey,{scope,body:b,priorBody:parent.payload,parentBody:parent.payload,
    visible:child.answer,parentVisible:parent.answer,view:'loan_payment_interest_chart',stagesForChild:delivered.get(b.id)?.length??0});
   return {parentAnswer:previous.answer as NextRecognitionPublicationReply['answer'],lineage};
  });
  phase='EXACT_SERIES_IN_ACTUAL_UI';
  await expect(messages).toHaveCount(n+1);await assertChart(messages.nth(n),child.answer,parentDigest,profile);
  const reload=async()=>{
   const before=await page.evaluate(()=>performance.timeOrigin);
   const next=page.waitForResponse(replyAt(api,'/finance/analyzer-state'));
   await page.reload({waitUntil:'domcontentloaded'});
   const r=await next,s=await r.json();
   need(r.status()===200&&noStore(await r.allHeaders())&&await page.evaluate(()=>performance.timeOrigin)!==before,'FRESH_NO_STORE_RELOAD');
   const row=s.chats?.find((x:{id:string})=>x.id===b.chatId)?.messages?.find((x:{id:string})=>x.id===b.id);
   need(row?.actionId===null,'RELOADED_OWNED_CHILD');
   return row;
  };
  phase='READ_ONLY_RELOAD';
  const firstReload=await reload();
  need(firstReload.recognitionDisplay?.kind==='current_verified'&&same(firstReload.answer,child.answer.answer)&&publicView(firstReload.answer),'EXACT_FRESH_REPLAY');
  await assertChart(messages.nth(n),child.answer,parentDigest,profile);
  const retry=async(p:Page,payload:Payload)=>{
   return p.evaluate(async({api,payload})=>{
    const r=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};
   },{api,payload});
  };
  phase='FOREIGN_ACTIVE_ACTOR';
  foreign=await ready(createRecognitionHttpTestRuntime(),other.email);
  const denied=await outsider.evaluate(async({api,request})=>{
   const session=await fetch(api+'/session',{credentials:'include'}),account=await session.json();
   const state=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify({chatId:request.chatId})});
   return {account,session:session.status,status:state.status,body:await state.json()};
  },{api,request:b});
  const deniedTask=await retry(outsider,b).finally(()=>{foreign=undefined;});
  need(denied.session===200&&denied.account.scope==='active'&&denied.account.email===other.email&&denied.status===404&&
   !Object.hasOwn(denied.body,'chats')&&deniedTask.status===409&&!Object.hasOwn(deniedTask.body,'answer'),'AUTHENTIC_FOREIGN_SCOPE_DENIED');
  phase='PARENT_PROOF_REVOKED';
  // This is a private synthetic corruption injection in the disposable DB,
  // not a user-visible capability or HTTP payload. Keep the immutable ledger
  // receipt byte-for-byte unchanged; its live parent message no longer agrees.
  const corrupted={...parentAnswer,text:'Synthetic integrity failure'};
  const revoke=await pg.owner.query('UPDATE finance.analyzer_message SET answer=$3::jsonb WHERE user_id=$1 AND id=$2',
   [actor.id,parent.payload.id,JSON.stringify(corrupted)]);
  need(revoke.rowCount===1,'SYNTHETIC_PROOF_REVOKED');
  phase='REVOKED_PARENT_RETRY';
  const denyRevoked=await retry(page,b);
  phase='REVOKED_PARENT_RELOAD';
  const redacted=await reload();
  need(denyRevoked.status===409&&!Object.hasOwn(denyRevoked.body,'answer')&&
   redacted.recognitionDisplay?.kind==='historical_unavailable'&&!redacted.answer.calculation&&
   !JSON.stringify(redacted.answer).includes(recognitionSavedLoanViewPlaceholder),'NO_PROJECTION_FROM_BAD_PARENT');
  phase='REVOKED_PARENT_DOM';
  await expect(messages.nth(n).getByRole('img')).toHaveCount(0);
  await expect(messages.nth(n)).toContainText('Сохранённый расчёт недоступен');
  // Restore exactly the original synthetic message so the stale-head probe
  // is a separate negative, not another instance of parent corruption.
  phase='RESTORE_ORIGINAL_SYNTHETIC_PROOF';
  await pg.owner.query('UPDATE finance.analyzer_message SET answer=$3::jsonb WHERE user_id=$1 AND id=$2',
   [actor.id,parent.payload.id,JSON.stringify(parentAnswer)]);
  const freshAgain=await reload();
  need(freshAgain.recognitionDisplay?.kind==='current_verified'&&same(freshAgain.answer,child.answer.answer),'ORIGINAL_PARENT_REINSTATEMENT');
  phase='NEW_ACTUAL_HEAD_BLOCKS_OLDER_VIEW';
  const recent=await submit(original);
  need(recent.payload.chatId===b.chatId&&recent.payload.id!==b.id&&recent.answer.result.status==='ok','NEW_AUTHENTIC_HEAD');
  const stale=await retry(page,b),old=await reload();
  need(stale.status===409&&!Object.hasOwn(stale.body,'answer')&&
   old.recognitionDisplay?.kind==='historical_unavailable'&&!old.answer.calculation,'OLDER_CHART_IS_NOT_REPLAYABLE');
  await expect(messages.nth(n).getByRole('img')).toHaveCount(0);
  const paid=(await pg.owner.query(`SELECT
   (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1) AS usage,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1) AS reservations`,[actor.id])).rows[0];
  need(Number(taskPosts)===n+4&&providerAttempts===0&&unsafeActions===0&&pageErrors===0&&same(paid,{usage:0,reservations:0}),'NO_PROVIDER_ACTION_OR_RUNTIME_ERRORS');
  return {version:'cashneuro-loan-chart-browser-diagnostic/1',scope:'synthetic_loopback_desktop_only',profile:selected,commit,tree,status:'passed',
   checks:['real_auth','unchanged_chart_utterance','exact_complete_loan_rows',profile.single?'single_real_payment_column':'payment_principal_interest_svg_series',
    'signed_redacted_child_without_financial_copy','reader_only_no_store_reload','foreign_active_user_denied','revoked_parent_denied','stale_head_denied'],
   savedWitnesses:[lineage],explicitRateClarification:profile.confirm,browser:'chromium',providerAttempts,formal10A:false,formal10B:false,noDeployment:true};
 }catch(error){
  if(error instanceof Error&&error.message.startsWith(prefix))throw error;
  if(information&&error instanceof Error)console.error(error.message);
  const sqlCode=(error as {code?:unknown}|null)?.code;
  throw new Error(prefix+phase+(typeof sqlCode==='string'&&/^[A-Z0-9]{5}$/u.test(sqlCode)?'_'+sqlCode:''));
 }finally{
  let failed=false;for(const close of cleanup){try{await close();}catch{failed=true;}}
  if(failed)fail('CLEANUP');
 }
}
try{const result=await run();console.log(JSON.stringify(result));if(information&&result.status!=='PASS')process.exitCode=2;}catch(e){console.error(e instanceof Error&&e.message.startsWith(prefix)?e.message:prefix+'BOOTSTRAP');process.exitCode=1;}
