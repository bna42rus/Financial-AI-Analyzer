/** Stock compiled Finance login/ordinary withholding + isolated compiled
 * diagnostic presentation over the real private Fastify/PG, never 10A/T8. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,realpath,rm,stat} from 'node:fs/promises';
import {createServer as listener} from 'node:http';
import type {Server} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {extname,isAbsolute,join,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium,devices,expect as playwrightExpect} from '@playwright/test';
import type {BrowserContext,Page,Response} from '@playwright/test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {assertConnectedBrowserEntry} from '../../../scripts/connected-browser-entry.mts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {registerScopedCompoundHttpFixture,scopedCompoundReadPath,scopedCompoundWritePath,startScopedCompoundHttpFixture} from './recognition-scoped-compound-http-fixture.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticCalendarLookupCount,syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

const expect=playwrightExpect.configure({timeout:15_000}),host='127.0.0.1';
const root=fileURLToPath(new URL('../../../',import.meta.url)),web=join(root,'apps','web');
const git=(...args:string[])=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8'}).trim();
const hash=(body:Buffer)=>createHash('sha256').update(body).digest('hex');
const task='/finance/analyzer-task',state='/finance/analyzer-state',chat='/finance/analyzer-chat';
const question='Термин: аннуитетный платёж. О чём тут вообще речь?';
const mixed='Покажи сумму расходов за январь 2024 года; отдельно: '+question;
const semantics=JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:question}}]});
const privatePrefix='/__test-ui/',html='e2e/scoped-compound-private-diagnostic.html';
const original='docs/architecture/analyzer-v2/fixtures/standard-ledger-open-dialogues.json';
const pinned='fdb95a2c43b08959890c255963ff3488808189dc61b78d5644e311964eec0956';
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
async function bounded<T>(label:string,action:Promise<T>){
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([action,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error(label+': timed out')),8000);})]);}
 finally{if(timer)clearTimeout(timer);}
}
const at=(origin:string,path:string,method='POST')=>(r:Response)=>r.request().method()===method&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const normalize=(text:string)=>text.replace(/[\u00a0\u202f]/gu,' ').replace(/\s+/gu,' ').trim();
const mimes:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
 '.json':'application/json','.png':'image/png','.webp':'image/webp','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
const open=async(server:Server)=>{server.listen(0,host);await once(server,'listening');const addr=server.address();
 assert.ok(addr&&typeof addr!=='string'&&addr.address===host);return 'http://'+host+':'+addr.port;};
const close=(s:Server)=>new Promise<void>((ok,bad)=>{s.close(e=>e?bad(e):ok());s.closeAllConnections();});
const legacy=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);
const actor=()=>{const id='synthetic-scoped-concept-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
const profile=process.argv[2]??'desktop';

async function run(){
 assert.ok(['desktop','mobile'].includes(profile)&&process.argv.slice(2).length<=1);
 assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
 const revision=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}');
 assert.equal(hash(await readFile(join(root,original))),pinned);
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 assert.ok(!executablePath||isAbsolute(executablePath));
 const cleanup:(()=>Promise<unknown>)[]=[];
 try{
  await isolatedSyntheticCreditPostgres();
  const pg=await postgresFixture();cleanup.unshift(()=>pg.close());
  console.log(profile+': disposable PostgreSQL ready');
  const pgVersion=(await pg.owner.query("SELECT current_setting('server_version_num') AS value")).rows[0]?.value;
  assert.match(pgVersion,/^18\d{4}$/u);
  const proof=await readFile(join(root,'pnpm-lock.yaml'));
  assert.deepEqual(proof,await readFile(join(root,'node_modules/.pnpm/lock.yaml')));
  assert.equal(process.versions.node.split('.')[0],'24');
  assert.equal(execFileSync('pnpm',['--version'],{cwd:root,encoding:'utf8'}).trim(),'11.25.0');
  const owner=actor(),foreign=actor();
  for(const a of [owner,foreign]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic browser',$2,true,now(),now())",[a.id,a.email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":25}')",[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[a.id]);
   await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
  }
  let outbound=0,dispatches=0,coldDispatch=0,offNetwork=0,unsafe=0,pageErrors=0;
  const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},
   {projectId:'test/scoped-concept/d49-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
  const writeProvider=provider(),calendar=syntheticRecognitionCalendar(writeProvider);
  const seed=await withinSyntheticCreditActor(pg,owner.id,async db=>{
   const epoch=importEpoch(await financeView(db,owner.id));
   await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:'Синтетический счёт A'});
   await acceptAccount(db,owner.id,epoch,{id:randomUUID(),bankId:'sber',type:'bank_account',systemName:'Синтетический счёт B'});
   const data=await seedSyntheticMetricStatementMonth(db,owner.id,calendar,'01','all',[
    {amountMinor:'-120001',kind:'purchase',role:'expense'},{amountMinor:'-7999',kind:'purchase',role:'expense'}]);
   const w=await financeView(db,owner.id);
   return {...data,generation:w.generation,revision:w.revision};
  });
  assert.equal(seed.files.length,2);
  const privateDist=await mkdtemp(join(tmpdir(),'cn-private-browser-build-')),dist=join(web,'dist');
  cleanup.unshift(()=>rm(privateDist,{recursive:true,force:true}));
  // No test bundle in the released Finance dist. Same localhost frontend
  // origin with two disjoint static roots; no response interception or proxy.
  const staticServer=listener((req,res)=>{void (async()=>{
   try{
    if(req.method!=='GET'&&req.method!=='HEAD')throw Error('method');
    const target=new URL(req.url??'/','http://127.0.0.1');
    const privateUI=target.pathname.startsWith(privatePrefix),base=resolve(privateUI?privateDist:dist);
    const rel=decodeURIComponent(privateUI?target.pathname.slice(privatePrefix.length):target.pathname.slice(1))||'index.html';
    if(rel.split('/').some(s=>s==='.'||s==='..')||rel.includes('\\'))throw Error('path');
    const file=await realpath(resolve(base,rel));
    if(!file.startsWith(base+sep)||!(await stat(file)).isFile())throw Error('file');
    res.writeHead(200,{'content-type':mimes[extname(file)]??'application/octet-stream','cache-control':'no-store','referrer-policy':'no-referrer'});
    if(req.method==='HEAD')res.end();else res.end(await readFile(file));
   }catch{if(!res.headersSent)res.writeHead(404,{'cache-control':'no-store'});res.end();}
  })();});
  const front=await open(staticServer);cleanup.unshift(()=>close(staticServer));
  let stock:Awaited<ReturnType<typeof createServer>>|undefined;
  const socket=listener((req,res)=>{
   if(stock)stock.fastify.routing(req,res);else{res.statusCode=503;res.end();}
  });
  const api=await open(socket);cleanup.unshift(()=>close(socket));
  execFileSync(process.execPath,['scripts/build-connected-web.mjs','finance',revision],{cwd:root,timeout:65000,stdio:'pipe',
   env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',VITE_API_ORIGIN:api,
    PNPM_CONFIG_OFFLINE:'true',PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN:'false',NODE_OPTIONS:'--max-old-space-size=620'}});
  console.log(profile+': connected Finance build ready');
  const entry=await assertConnectedBrowserEntry(dist),stockBytes=await readFile(join(dist,entry));
  assert.deepEqual(JSON.parse(await readFile(join(dist,'release.json'),'utf8')),{schema:'cashneuro-web-build/1',revision,profile:'finance',mode:'connected',apiOrigin:api});
  const webRequire=createRequire(join(web,'package.json'));
  const {build}=await import(pathToFileURL(webRequire.resolve('vite')).href) as {build(options:unknown):Promise<unknown>};
  const {default:react}=await import(pathToFileURL(webRequire.resolve('@vitejs/plugin-react')).href) as {default:()=>unknown};
  await build({root:web,configFile:false,plugins:[react()],mode:'test',publicDir:false,base:privatePrefix,logLevel:'silent',
   build:{outDir:privateDist,emptyOutDir:true,rolldownOptions:{input:join(web,html)}}});
  const diagnostic=await readFile(join(privateDist,html),'utf8');
  const privateEntry=/<script[^>]+src="([^"]+\.js)"/u.exec(diagnostic)?.[1];
  assert.ok(privateEntry&&privateEntry.startsWith(privatePrefix));
  const privateBytes=await readFile(join(privateDist,privateEntry.slice(privatePrefix.length)));
  console.log(profile+': separate diagnostic build ready');
  // Both listeners share stock BetterAuth secret, base origin and finance DB.
  // Browser calls the private fixture itself, not a relay changing its Host.
  const config={profile:'finance' as const,pool:pg.finance,baseURL:front,origin:front,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test' as const,assistantProvider:writeProvider,analyzerNextEmails:[owner.email]};
  stock=await createServer(config,createRecognitionHttpTestRuntime());
  cleanup.unshift(()=>stock!.close());await stock.fastify.ready();
  const browser=await chromium.launch({executablePath,args:['--disable-dev-shm-usage'],timeout:12000});cleanup.unshift(()=>browser.close());
  console.log(profile+': Chromium '+browser.version()+' ready');
  const {defaultBrowserType:_,...device}=devices[profile==='mobile'?'iPhone 13':'Desktop Chrome']!;
  const origins=new Set([front,api]);
  async function login(person:typeof owner){
   const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   context.setDefaultTimeout(10000);context.setDefaultNavigationTimeout(12000);
   console.log(profile+': stock login '+(person.id===owner.id?'owner':'outsider')+' started');
   await context.route('**/*',r=>{if(origins.has(new URL(r.request().url()).origin))return r.continue();offNetwork++;return r.abort();});
   const page=await pageFrom(context);
   const main=page.waitForResponse(at(front,'/'+entry,'GET'));
   assert.equal((await page.goto(front+'/#login'))?.status(),200);
   const asset=await main;assert.equal(asset.request().resourceType(),'script');
   assert.equal(asset.status(),200);assert.deepEqual(await asset.body(),stockBytes);
   console.log(profile+': stock compiled entry served');
   await page.getByLabel('Почта',{exact:true}).fill(person.email);await page.getByLabel('Пароль',{exact:true}).fill(person.password);
   const [signed]=await Promise.all([page.waitForResponse(at(api,'/auth/sign-in/email')),page.getByRole('button',{name:'Войти',exact:true}).click()]);
   console.log(profile+': stock login HTTP '+signed.status());
   assert.equal(signed.status(),200);await expect(page.getByRole('navigation',{name:'Разделы сайта'})).toBeVisible();
   console.log(profile+': stock authenticated navigation visible');
   return {page,context};
  }
  async function pageFrom(context:BrowserContext){
   const page=await context.newPage();page.on('pageerror',error=>{pageErrors++;console.error(profile+': page error: '+error.message);});
   page.on('requestfailed',req=>{const u=new URL(req.url());console.error(profile+': '+u.pathname+' failed: '+req.failure()?.errorText);});
   page.on('response',r=>{if(r.status()>=400)console.log(profile+': HTTP '+r.status()+' '+new URL(r.url()).pathname);});
   page.on('request',req=>{const u=new URL(req.url());if(u.origin===api&&legacy.has(u.pathname))unsafe++;});
   return page;
  }
  const main=await login(owner),outside=await login(foreign);
  async function post(p:Page,origin:string,path:string,payload:unknown){
   return p.evaluate(async({url,payload})=>{
    const response=await fetch(url,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},cache:'no-store',body:JSON.stringify(payload)});
    return {status:response.status,payload:await response.json(),cache:response.headers.get('cache-control')??''};
   },{url:origin+path,payload});
  }
  const created=await post(main.page,api,chat,{id:randomUUID(),create:true});assert.equal(created.status,200);
  assert.ok(typeof created.payload.id==='string'&&typeof created.payload.chatEpoch==='string');
  const selected={id:randomUUID(),chatId:created.payload.id as string,chatEpoch:created.payload.chatEpoch as string,generation:seed.generation};
  const request={...selected,globalRevision:0,text:mixed};
  const sessions=(await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[owner.id])).rows;
  assert.equal(sessions.length,1);
  const registration=registerScopedCompoundHttpFixture({config,scope:{ownerId:owner.id,sessionId:sessions[0]!.id,request}});
  let fixture=await startScopedCompoundHttpFixture(registration,{provider:writeProvider,mode:'write',script:{reply:semantics},observeDispatch:n=>{dispatches+=n;}});
  cleanup.unshift(()=>fixture.close());
  const endpoint=fixture.origin;origins.add(endpoint);
  console.log(profile+': isolated write listener ready');
  const diag=await pageFrom(main.context);
  const link=new URL(privatePrefix+html,front);
  Object.entries({...selected,fixture:endpoint,mode:'write'}).forEach(([name,value])=>link.searchParams.set(name,value));
  const diagModule=diag.waitForResponse(at(front,privateEntry,'GET'));
  assert.equal((await diag.goto(link.href))?.status(),200);
  const diagAsset=await diagModule;assert.equal(diagAsset.request().resourceType(),'script');
  assert.equal(diagAsset.status(),200);assert.deepEqual(await diagAsset.body(),privateBytes);
  await diag.getByLabel('Проверочный вопрос',{exact:true}).fill(mixed);
  const send=diag.getByRole('button',{name:'Выполнить проверку',exact:true});
  const [written]=await Promise.all([diag.waitForResponse(at(endpoint,scopedCompoundWritePath)),profile==='mobile'?send.tap():send.click()]);
  assert.equal(written.status(),200);assert.ok(noStore(await written.allHeaders()));assert.deepEqual(written.request().postDataJSON(),request);
  console.log(profile+': scoped write HTTP '+written.status());
  const originalReply=await written.json();
  assert.equal(originalReply.id,request.id);assert.equal(originalReply.result.understandingCalls,1);assert.equal(originalReply.result.replayed,false);
  const declared=await pg.owner.query<{minor:string;currency:string;kind:string;date:string;id:string}>(`SELECT t.id,o.amount_minor::text AS minor,o.currency,
   o.source_kind AS kind,o.operation_date->>'date' AS date
   FROM finance.analyzer_dependency d JOIN finance.transaction t ON (d.user_id,d.transaction_id)=(t.user_id,t.id)
   JOIN finance.source_observation o ON (t.user_id,t.source_observation_id)=(o.user_id,o.id)
   WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY o.amount_minor`,[owner.id,request.id]);
  assert.deepEqual(declared.rows.map(x=>[x.minor,x.currency,x.kind,x.date]),[
   ['-120001','RUB','purchase','2024-01-15'],['-7999','RUB','purchase','2024-01-15'],
  ]);
  assert.deepEqual(declared.rows.map(x=>x.id).sort(),[...seed.transactionIds].sort());
  const total=declared.rows.reduce((sum,row)=>sum-BigInt(row.minor),0n);
  assert.equal(total,128000n);
  const files=(await pg.owner.query<{id:string;count:number}>(`SELECT d.file_id AS id,f.statement_declared_rows AS count
   FROM finance.analyzer_statement_dependency d JOIN finance.ingestion_file f ON (d.user_id,d.file_id)=(f.user_id,f.id)
   WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY d.file_id`,[owner.id,request.id])).rows;
  assert.deepEqual(files.map(f=>f.id),[...seed.files].sort());
  assert.deepEqual(files.map(f=>Number(f.count)).sort((a,b)=>a-b),[0,2]);
  const term=findFinancialGlossaryTerm('аннуитетный платёж');assert.ok(term);
  const exact=normalize(originalReply.answer.text);
  assert.equal(exact,'Расходы за 01.01.2024–31.01.2024: 1 280,00 ₽. '+term.term+': '+normalize(term.definition));
  const display=diag.getByRole('article',{name:'Подписанный ответ'});
  await expect(display.getByRole('heading',{name:'Новый ответ'})).toBeVisible();
  assert.equal(normalize(await display.locator('p').innerText()),exact);
  const stored=async()=>(await pg.owner.query(`SELECT t.state,t.reply,m.answer,a.receipt,
   (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2) AS attempts,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2 AND state='settled') AS settlements,
   (SELECT sum(units)::int FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS units
   FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (t.user_id,t.id)=(a.user_id,a.request_id)
   JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2`,[owner.id,request.id])).rows;
  const rows=await stored();assert.equal(rows.length,1);
  assert.equal(rows[0]!.state,'completed');assert.equal(rows[0]!.attempts,1);assert.equal(rows[0]!.settlements,1);assert.equal(rows[0]!.units,1);
  assert.deepEqual(rows[0]!.receipt.result.presentation.answer.sections.map((x:{kind:string})=>x.kind),['certified_ledger_total','public_catalog_definition']);
  assert.ok(!JSON.stringify(rows[0]!.reply).includes(originalReply.answer.text));
  const snapshot=recognitionDigest(rows);
  assert.equal(dispatches,1);assert.equal(coldDispatch,0);assert.equal(outbound,0);

  const sameUrl=diag.url();assert.equal(new URL(sameUrl).searchParams.get('mode'),'read');
  await fixture.close();
  const readProvider=provider();
  fixture=await startScopedCompoundHttpFixture(registration,{provider:readProvider,mode:'replay',observeDispatch:()=>{coldDispatch++;throw Error('COLD_DISPATCH_FORBIDDEN');}});
  assert.equal(fixture.origin,endpoint,'replay binds exactly the original loopback origin');
  console.log(profile+': isolated read listener rebound');
  const before=syntheticCalendarLookupCount(readProvider);
  const [reopened]=await Promise.all([diag.waitForResponse(at(endpoint,scopedCompoundReadPath)),diag.reload()]);
  assert.equal(diag.url(),sameUrl);assert.equal(reopened.status(),200);assert.ok(noStore(await reopened.allHeaders()));assert.deepEqual(reopened.request().postDataJSON(),selected);
  console.log(profile+': scoped cold read HTTP '+reopened.status());
  const saved=await reopened.json();
  assert.deepEqual(saved.reply.answer,originalReply.answer);assert.deepEqual(saved.reply.result,{...originalReply.result,replayed:true,understandingCalls:0});
  assert.deepEqual(saved.presentation.answer.sections,[
   {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:total.toString(),count:2},
   {kind:'public_catalog_definition',concept:term.term,definition:term.definition},
  ]);
  await expect(display.getByRole('heading',{name:'Сохранённый ответ'})).toBeVisible();
  assert.equal(normalize(await display.locator('p').innerText()),exact);
  assert.equal(syntheticCalendarLookupCount(readProvider)-before,2,'one current source certificate per file, not execution plus verification');
  assert.equal(recognitionDigest(await stored()),snapshot);

  // The actual stock analyzer never receives the private typed output.
  await main.page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await expect(main.page.getByRole('region',{name:'Финансовый диалог'})).toBeVisible();
  const ordinaryTask=await post(main.page,api,task,request);assert.equal(ordinaryTask.status,409);
  assert.equal(ordinaryTask.payload.answer,undefined);
  const ordinaryState=await post(main.page,api,state,{chatId:request.chatId});assert.equal(ordinaryState.status,200);
  assert.doesNotMatch(JSON.stringify(ordinaryState.payload),/128000|1[\s\u00a0\u202f]280,00/u);
  assert.ok(!JSON.stringify(ordinaryState.payload).includes(term.definition));
  assert.doesNotMatch(await main.page.locator('body').innerText(),/1[\s\u00a0\u202f]280,00/u);
  console.log(profile+': stock and ordinary routes withheld signed payload');

  const guest=await pageFrom(outside.context);
  const [foreignReply]=await Promise.all([bounded('outsider POST response',guest.waitForResponse(at(endpoint,scopedCompoundReadPath))),
   bounded('outsider DOM navigation',guest.goto(sameUrl,{waitUntil:'domcontentloaded'}))]);
  assert.equal(foreignReply.status(),401);assert.ok(noStore(foreignReply.headers()));
  console.log(profile+': outsider denied HTTP headers verified');
  await expect(guest.getByRole('alert')).toHaveText('Ответ недоступен для этой сессии или области.');
  await expect(guest.getByRole('alert')).toHaveAttribute('data-denial','AUTH_REQUIRED');
  await expect(guest.getByRole('article',{name:'Подписанный ответ'})).toHaveCount(0);

  calendar.forget(seed.emptyFile);
  console.log(profile+': outsider denial rendered, now withdrawing source certificate');
  const [revoked]=await Promise.all([bounded('revoked POST response',diag.waitForResponse(at(endpoint,scopedCompoundReadPath))),
   bounded('revoked DOM reload',diag.reload({waitUntil:'domcontentloaded'}))]);
  assert.equal(revoked.status(),404);assert.ok(noStore(revoked.headers()));
  await expect(diag.getByRole('alert')).toHaveText('Ответ недоступен для этой сессии или области.');
  await expect(diag.getByRole('alert')).toHaveAttribute('data-denial','NOT_FOUND');
  await expect(display).toHaveCount(0);
  assert.doesNotMatch(await diag.locator('body').innerText(),/1[\s\u00a0\u202f]280,00/u);
  assert.equal(recognitionDigest(await stored()),snapshot);
  assert.equal(dispatches,1);assert.equal(coldDispatch,0);assert.equal(outbound,0);
  assert.equal(offNetwork,0);assert.equal(unsafe,0);assert.equal(pageErrors,0);
  assert.equal((await withinSyntheticCreditActor(pg,owner.id,db=>financeView(db,owner.id))).revision,seed.revision);
  console.log(JSON.stringify({profile,revision,tree,pgVersion,stockEntrySha256:hash(stockBytes),diagnosticEntrySha256:hash(privateBytes),
   originalHash:pinned,stockRole:'authenticated ordinary denial only',display:'separate compiled diagnostic',verifiedMinor:String(total),
   files:files.length,contributors:declared.rows.length,sameIdHardReload:true,liveCertificateLookups:2,foreign:401,revoked:404,
   privateModelDispatches:dispatches,coldDispatch,outbound,units:rows[0]!.units,unchangedSignedReceipt:true}));
 }catch(error){console.error(profile+': first failure before cleanup:',error);throw error;}
 finally{for(const end of cleanup)await end();}
}
void run().catch(error=>{console.error(error);process.exitCode=1;});
