/** One authenticated loopback browser slice of the unchanged public baseline.
 * Not the public 10A CLI, a T8 attestation, a production capability, or 10B. */
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {createServer as createListener} from 'node:http';
import {createRequire} from 'node:module';
import {isAbsolute,join,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {Locator,Page,Request,Response} from '@playwright/test';
import type {PoolClient} from 'pg';
import {chooseOption} from '../../web/e2e/choice-picker.ts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {localRecognitionPostgres} from '../../../scripts/run-recognition-public-10a.mjs';
import type {CalculatorResult} from '../../../packages/analyzer/src/calculators.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantRuntimeManifest} from '../src/analyzer-assistant-manifest.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionSavingsTargetEditVersion} from '../src/analyzer-recognition-read-contract.ts';
import {savingsTargetEditPlaceholder} from '../src/analyzer-recognition-savings-target-edit-publication.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {inspectPublic10aEmpty} from './recognition-public-10a-empty.ts';

const FAIL_PREFIX='A09_10_BROWSER_', host='127.0.0.1';
const fail=(code:string):never=>{throw Error(FAIL_PREFIX+code);};
function need(v:unknown,code:string): asserts v{if(!v)fail(code);}
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
const originalFixtureSha256='c6527548eb1118df348725c6909ee774fda30e31284e41aaa5ccf7a51aabfea1';
const variantIds=['goal-price-change-baseline','goal-price-change-conversational','goal-price-change-structural','goal-price-change-boundary'] as const;
type Variant=(typeof variantIds)[number];
const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function target(){
 need(!git('status','--porcelain','--untracked-files=normal'),'CLEAN_TARGET_REQUIRED');
 return {commit:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}'),
  registryHash:recognitionWire.registryHash,planHash:recognitionWire.planHash,semanticHash:recognitionWire.semanticHash};
}
type Payload={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function readPayload(raw:unknown,text:string,generation:string):Payload{
 const v=raw as Record<string,unknown>;
 need(v&&Object.getPrototypeOf(v)===Object.prototype&&same(Object.keys(v).sort(),
  ['chatEpoch','chatId','generation','globalRevision','id','text']),'BROWSER_REQUEST_KEYS');
 need([v.id,v.chatId,v.chatEpoch].every(x=>typeof x==='string'&&uuid.test(x)),'BROWSER_REQUEST_IDENTITY');
 need(v.text===text,'BROWSER_REQUEST_ORIGINAL_TEXT');
 need(v.generation===generation,'BROWSER_REQUEST_GENERATION');
 need(typeof v.globalRevision==='number'&&Number.isSafeInteger(v.globalRevision)&&v.globalRevision>=1,'BROWSER_CONTEXT_REVISION');
 return v as unknown as Payload;
}
const isReply=(origin:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&
 new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
type Credentials={id:string;email:string;password:string};
async function signIn(page:Page,front:string,api:string,actor:Credentials){
 await page.goto(front+'/#login');
 const completed=page.waitForResponse(isReply(api,'/auth/sign-in/email'));
 await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 need((await completed).status()===200,'REAL_SIGN_IN');
 await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
}
const toMoney=(minor:string)=>{
 need(/^(?:0|[1-9][0-9]*)$/u.test(minor),'BASELINE_DOM_MONEY');
 const n=BigInt(minor), cents=n%100n;
 return (n/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,' ')+(cents?','+cents.toString().padStart(2,'0'):'')+' ₽';
};
type Savings=CalculatorResult&{kind:'savings_schedule';input:{kind:'savings_schedule';initialRubles:string;annualRatePercent:string;
 months:number;targetRubles:string;additions:{month:number;amountRubles:string}[]};metrics:{label:string;unit:string;value:string}[];
 rows:{month:number;amountMinor:string;closingMinor:string}[];title:string};
function savings(v:Answer['calculation']):Savings{
 need(v?.kind==='savings_schedule'&&v.input.kind==='savings_schedule'&&'metrics'in v&&v.rows.length===4,'NATIVE_SAVINGS');
 return v as Savings;
}
async function assertRendered(article:Locator,answer:Answer,payload:Payload,privatePins:readonly string[]){
 const native=savings(answer.calculation);
 await expect(article).toBeVisible();
 await expect(article.getByText(payload.text,{exact:true})).toHaveCount(1);
 const region=article.getByRole('region',{name:native.title,exact:true});
 await expect(region).toBeVisible();
 const field=(root:Locator,label:string)=>root.locator('dt').and(root.getByText(label,{exact:true})).locator('..');
 for(const metric of native.metrics){
  need(metric.unit==='money','EXPECTED_METRIC_UNIT');
  const pair=field(region.locator('dl').first(),metric.label);await expect(pair).toHaveCount(1);
  await expect(pair.locator('dd')).toHaveText(toMoney(metric.value));
 }
 const chart=article.getByRole('img',{name:/Точные суммы по месяцам доступны в таблице/u});
 await expect(chart).toBeVisible();
 const label=((await chart.getAttribute('aria-label'))??'').replace(/\s/gu,' ');
 need(label.includes(toMoney(native.rows[0]!.closingMinor)+' в первый месяц, '+toMoney(native.rows.at(-1)!.closingMinor)+' в последний'),'NATIVE_CHART_VALUES');
 const summary=article.getByText('Как рассчитано и условия',{exact:true});
 await summary.focus();await expect(summary).toBeFocused();await summary.press('Enter');
 const terms=article.locator('details[open]');await expect(terms).toHaveCount(1);
 for(const [label,value]of [['Начальный капитал, ₽',native.input.initialRubles],['Цель, ₽',native.input.targetRubles],
  ['Срок, мес.',String(native.input.months)],['Годовая ставка, %',native.input.annualRatePercent],
  ['График пополнений',native.input.additions.map(a=>'Месяц '+a.month+': '+a.amountRubles+' ₽').join('; ')]] as const)
  await expect(field(terms.locator('dl').first(),label).locator('dd')).toHaveText(value);
 for(const assumption of native.assumptions)await expect(terms.getByText(assumption,{exact:true})).toBeVisible();
 const table=article.getByRole('region',{name:'Расчётный график сценария',exact:true});
 await expect(table).toBeVisible();await expect(table).toHaveAttribute('tabindex','0');
 await expect(table.getByRole('columnheader')).toHaveText(['Месяц','Платёж / пополнение','Сумма на конец']);
 await expect(table.getByRole('row')).toHaveCount(5);
 for(const [i,row]of native.rows.entries())await expect(table.getByRole('row').nth(i+1).getByRole('cell')).toHaveText(
  [String(row.month),toMoney(row.amountMinor),toMoney(row.closingMinor)]);
 await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
 await expect(article.getByRole('alert')).toHaveCount(0);
 const dom=await article.textContent()??'';
 need(privatePins.every(pin=>!dom.includes(pin)),'CUSTOMER_PRIVATE_MARKER');
}

async function run(cache:string,variant:Variant){
 const caseId='empty-goal-advice/'+variant;
 need(isAbsolute(cache)&&localRecognitionPostgres(process.env.SECURITY_TEST_DATABASE_URL),'LOOPBACK_PRIVATE_FIXTURE_REQUIRED');
 const permissions=await lstat(cache);
 need(await realpath(cache)===cache&&relative(repo,cache).startsWith('..'+sep)&&permissions.isDirectory()&&
  permissions.uid===process.getuid?.()&&(permissions.mode&0o077)===0&&!(await readdir(cache)).length,'PRIVATE_OUTPUT');
 const exact=target(),path=join(repo,'docs/architecture/analyzer-v2/fixtures/empty-goal-advice.json');
 const bytes=await readFile(path);need(await realpath(path)===path&&sha(bytes)===originalFixtureSha256,'PINNED_PUBLIC_SOURCE');
 const fixture=parseAcceptanceFixture(bytes.toString('utf8')),scenario=fixture.scenarios.find(x=>x.id===variant);
 need(fixture.corpus==='public_dev'&&fixture.dataSet==='empty_workspace'&&scenario?.turns.length===2&&
  scenario.turns.every(t=>t.route==='server'&&t.status==='completed'&&t.checks.length===23),'PINNED_PUBLIC_BASELINE');
 const runtimeRelease=(await assistantRuntimeManifest()).sourceSha256;
 const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 const fixtureActor=():Credentials=>{
  const id='public-a09-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};
 };
 const actor=fixtureActor(),other=fixtureActor();
 const within=async<T>(id:string,action:(db:PoolClient)=>Promise<T>)=>{
  const db=await pg.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,id);const v=await action(db);await db.query('COMMIT');return v;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 const inspect=(id:string)=>within(id,db=>inspectPublic10aEmpty(db,id,runtimeRelease));
 let phase='PREPARE';
 try{
  for(const a of [actor,other]){
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public A09 browser',$2,true,now(),now())",[a.id,a.email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-account',a.id,await hashPassword(a.password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[a.id]);
   await pg.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[a.id]);
   await within(a.id,db=>financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false}));
  }
  const workspace=await inspect(actor.id),foreignWorkspace=await inspect(other.id);
  need(workspace&&foreignWorkspace&&workspace.generation!==foreignWorkspace.generation,'EMPTY_ACTORS');

  phase='BIND';
  type App=Awaited<ReturnType<typeof createServer>>;
  let reader:App|undefined, armed:App|undefined, foreignProbe:App|undefined;
  // Actual Node HTTP streams go directly into Fastify's router. Only the
  // test factory changes per observed request ID; no request is forged or
  // fulfilled, and auth/state never go through a writable fixture worker.
  const listener=createListener((req,res)=>{
   const app=foreignProbe??(req.method==='POST'&&req.url==='/finance/analyzer-task'?(armed??reader):reader);
   if(!app){res.statusCode=503;res.end();return;}
   app.fastify.routing(req,res);
  });
  phase='HTTP_BIND';
  listener.listen(0,host);await once(listener,'listening');
  close.unshift(()=>new Promise<void>((resolve,reject)=>listener.close(e=>e?reject(e):resolve())));
  const binding=listener.address();need(binding&&typeof binding!=='string'&&binding.address===host,'HTTP_LOOPBACK');
  const api='http://'+host+':'+binding.port;
  phase='VITE_IMPORT';
  const webPath=new URL('../../web/package.json',import.meta.url), appDir=fileURLToPath(new URL('.',webPath));
  type Front={listen():Promise<unknown>;resolvedUrls:{local:string[]}|null;close():Promise<void>};
  const {createServer:createVite}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as
   {createServer(config:unknown):Promise<Front>};
  phase='VITE_BIND';
  const front=await createVite({root:appDir,configFile:join(appDir,'vite.config.ts'),mode:'test',envDir:false,
   cacheDir:join(cache,'a09-vite'),logLevel:'silent',server:{host,port:0,strictPort:true,hmr:false},
   define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
  close.unshift(()=>front.close());await front.listen();
  const frontAddress=new URL(front.resolvedUrls?.local[0]??'');
  need(frontAddress.hostname===host&&frontAddress.protocol==='http:'&&!!frontAddress.port&&frontAddress.origin!==api,'WEB_LOOPBACK');
  phase='API_CONFIG';
  const web=frontAddress.origin,key=randomBytes(32);
  let providerAttempts=0;
  const config:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:web,authSecret:token(),wrappingKey:key,
   environment:'test',analyzerNextEmails:[actor.email],assistantProvider:createTestAssistantProvider(pg.finance,async()=>{
    providerAttempts++;return fail('PROVIDER_DISALLOWED');
   },{projectId:'test/public-a09-browser-slice',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'})};
  const workers:App[]=[];
  close.unshift(async()=>{for(const r of await Promise.allSettled(workers.map(app=>app.close())))
   if(r.status==='rejected')return fail('API_CLEANUP');});
  async function ready(runtime:Parameters<typeof createServer>[1],email=actor.email){
   // Recognition requires exactly one account per server. The outsider uses
   // another worker with the same real auth realm, not a widened allowlist.
   const app=await createServer({...config,analyzerNextEmails:[email]},runtime);
   workers.push(app);await app.fastify.ready();return app;
  }
  phase='API_READY';
  reader=await ready(createRecognitionHttpTestRuntime());
  phase='CHROMIUM';
  const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  need(!exe||isAbsolute(exe),'CHROMIUM_PATH');
  const browser=await chromium.launch(exe?{executablePath:exe,args:['--disable-dev-shm-usage']}:undefined);
  close.unshift(()=>browser.close());
  const {defaultBrowserType:_,...desktop}=devices['Desktop Chrome']!;
  let pageErrors=0;
  async function browserPage(){
   const context=await browser.newContext({...desktop,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await context.route('**/*',async r=>[api,web].includes(new URL(r.request().url()).origin)?r.fallback():r.abort());
   const page=await context.newPage();page.setDefaultTimeout(15_000);
   page.on('pageerror',()=>{pageErrors++;});return page;
  }
  phase='CONTEXT';
  const page=await browserPage(),outsider=await browserPage();
  phase='LOGIN';
  await signIn(page,web,api,actor);await signIn(outsider,web,api,other);
  phase='NEUTRAL_DEVICE_PREFERENCE';
  // The actual default period otherwise changes to the current month on
  // reload, which is not the unchanged empty-workspace scope under test.
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await chooseOption(page.getByLabel('Период по умолчанию',{exact:true}),'all');
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const box=page.getByLabel('Ваш финансовый вопрос',{exact:true});
  await box.waitFor();
  const messages=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  type Seen={payload:Payload;answer:NextRecognitionPublicationReply;pin:RecognitionCheckpoint};
  const seen:Seen[]=[];
  let turnsSent=0,unexpected=0,routeError:string|undefined;
  const syncs:Response[]=[];
  page.on('response',response=>{
   if(isReply(api,'/finance/analyzer-context')(response)&&response.request().postDataJSON()?.change)syncs.push(response);
  });
  page.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===api&&['/finance/analyzer-query','/finance/analyzer-propose','/finance/preview','/finance/commit',
    '/finance/edit','/finance/analyzer-answer-rows'].includes(u.pathname))unexpected++;
  });
  let active:{payload:Payload;stages?:readonly RecognitionHttpStageObservation[]}|undefined;
  await page.route(api+'/finance/analyzer-task',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   try{
    const ordinal=turnsSent++,expected=scenario!.turns[ordinal];
    need(expected&&ordinal===seen.length&&!armed&&!active,'UNEXPECTED_TASK');
    const payload=readPayload(route.request().postDataJSON(),expected.text,workspace!.generation);
    need((ordinal===0||payload.chatId===seen[0]!.payload.chatId&&payload.chatEpoch===seen[0]!.payload.chatEpoch&&
     payload.id!==seen[0]!.payload.id),'SAME_OWNED_CHAT');
    const live=(await pg.owner.query('SELECT revision,snapshot,invalidated FROM finance.analyzer_globals WHERE user_id=$1 AND generation=$2',
     [actor.id,payload.generation])).rows[0];
    const sync=syncs[ordinal], initialRevision=ordinal===0?payload.globalRevision:seen[0]!.payload.globalRevision;
    const touch={period:initialRevision,bank:initialRevision,accounts:initialRevision,categories:initialRevision,search:initialRevision};
    const request=sync?.request().postDataJSON(), snapshot={revision:payload.globalRevision,filter:{},touched:touch};
    need(syncs.length===ordinal+1&&sync&&sync.status()===200,'NEUTRAL_HTTP_ACK');
    if(process.env.CASHNEURO_LOCAL_BROWSER_DIAGNOSTICS==='1')console.error(JSON.stringify({
     ordinal,revision:payload.globalRevision,expectedPrevious:request.change.revision,
     filterKeys:Object.keys(request.change.filter),touchGroups:request.change.touched,
     exactGeneration:request.generation===payload.generation,liveRevision:Number(live?.revision),
     liveTouchGroups:Object.keys(live?.snapshot?.touched??{}),liveFilterKeys:Object.keys(live?.snapshot?.filter??{})}));
    need(request.generation===payload.generation&&same(request.change.filter,{})&&
     same([...request.change.touched].sort(),ordinal===0?Object.keys(touch).sort():[]),'NEUTRAL_ORIGINAL_CHANGE');
    need(request.change.revision===payload.globalRevision-(ordinal===0?1:0)&&
     (ordinal===0||payload.globalRevision===initialRevision),'NEUTRAL_REVISION_STABLE');
    need(same(await sync.json(),snapshot),'NEUTRAL_ACK_SNAPSHOT');
    need(live&&!live.invalidated&&Number(live.revision)===payload.globalRevision&&same(live.snapshot,snapshot),'ORIGINAL_NEUTRAL_SCOPE');
    const held:{payload:Payload;stages?:readonly RecognitionHttpStageObservation[]}={payload};
    active=held;
    armed=await ready(createRecognitionHttpTestRuntime(undefined,undefined,s=>{held.stages=s;},ordinal===0?
     {savingsScheduleFixtureRequestId:payload.id}:{savingsTargetEditFixtureRequestId:payload.id}));
    // Do not change any incoming URL, payload, headers or authentication.
    await route.continue();
   }catch(error){
    routeError=error instanceof Error&&error.message.startsWith(FAIL_PREFIX)?error.message:FAIL_PREFIX+'BROWSER_REQUEST';
    await route.abort();
   }
  });

  async function inspectTurn(payload:Payload,answer:NextRecognitionPublicationReply,stages:readonly RecognitionHttpStageObservation[]|undefined,ordinal:number){
   const proof=stages?.find(s=>s.stage==='compiled_plan'),sem=stages?.find(s=>s.stage==='verified_local_semantic');
   need(stages&&isDeliveredRecognitionHttpStages(stages)&&proof&&sem&&
    stages.every(s=>s.requestId===payload.id&&s.sourceDigest===recognitionDigest(payload.text)&&s.basisDigest===proof.basisDigest)&&
    sem.mode===(ordinal===0?'hypothetical_savings_schedule':'savings_target_edit')&&proof.nodes.length===1&&
    proof.nodes[0]?.operation==='savings_schedule'&&proof.bindings.length===0&&same(proof.plan.outputs,[{ref:'calculator',output:'result.display'}])&&
    proof.planDigest===recognitionDigest(proof.plan)&&proof.planDigest===answer.result.planDigest,'ACTUAL_COORDINATOR');
   return within(actor.id,async db=>{
    const scope={ownerId:actor.id,chatId:payload.chatId,chatEpoch:payload.chatEpoch,generation:payload.generation};
    const owned=(await db.query(`SELECT t.request->'body' AS body,t.reply,t.state,t.input->>'now' AS clock,
      a.conversation,m.answer,m.context,m.action_id
      FROM finance.analyzer_task_request t JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
      JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
      WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)`,
     [actor.id,payload.id,payload.chatId,payload.chatEpoch,payload.generation])).rows[0];
    need(owned&&owned.state==='completed'&&same(owned.body,payload)&&owned.conversation?.head===payload.id&&owned.context===null&&
      owned.action_id===null&&owned.clock===answer.answer.computedAt,'OWNED_HTTP_ROW');
    const reader=recognitionPublicationReader(scope,key),pin=owned.conversation as RecognitionCheckpoint;
    const verified=await reader.readPublicationHead(db,pin);
    need(verified&&verified.recordedSourceDigest===proof.sourceDigest&&verified.recordedBasisDigest===proof.basisDigest&&
     verified.callState===undefined&&!verified.hasDependencies&&verified.currentPeriodComparisonPolicy&&verified.currentLedgerWindowPolicy&&
     same(owned.reply,verified.stored.reply)&&same(owned.answer,verified.stored.reply.answer),'ACTUAL_SIGNED_RECEIPT');
    if(ordinal===0){
     need(!Object.hasOwn(verified.expected,'savingsTargetEdit')&&verified.recordedBasis.checkpointHead===null&&
      verified.recordedBasis.checkpointMac===null&&same(verified.stored.reply,answer)&&verified.stored.staged.execution?.status==='ok',
      'OPENING_SIGNED_NATIVE');
    }else{
     const stored=verified.stored,receipt=stored.savingsTargetEdit;
     const {generation:_g,revision:_r,computedAt:_c,...visible}=answer.answer;
     need(verified.expected.savingsTargetEdit===recognitionSavingsTargetEditVersion&&receipt&&
      same(receipt.descriptor.parent,seen[0]!.pin)&&receipt.descriptor.parentPlanDigest===seen[0]!.answer.result.planDigest&&
      receipt.nativePlanDigest===answer.result.planDigest&&receipt.answerDigest===recognitionDigest(visible)&&
      same(stored.staged,{outcomes:[],execution:null,planDigest:null})&&stored.reply.result.status==='planless'&&stored.reply.result.planDigest===null&&
      stored.reply.answer.text===savingsTargetEditPlaceholder&&stored.reply.answer.calculation===undefined,'EDIT_SIGNED_DEFERRED');
    }
    return pin;
   });
  }

  async function reload(ordinal:number){
   const current=seen[ordinal]!,rev=current.answer.result.asOfRevision;
   const before=await page.evaluate(()=>performance.timeOrigin),fresh=new WeakSet<Request>();
   let navigated=false;
   const onFrame=(frame:ReturnType<Page['mainFrame']>)=>{if(frame===page.mainFrame())navigated=true;};
   const onRequest=(r:Request)=>{if(navigated)fresh.add(r);};
   page.on('framenavigated',onFrame);page.on('request',onRequest);
   try{
    const observed=page.waitForResponse(r=>fresh.has(r.request())&&isReply(api,'/finance/analyzer-state')(r));
    await page.reload({waitUntil:'domcontentloaded'});
    const response=await observed,body=await response.json();
    need(response.status()===200&&await page.evaluate(()=>performance.timeOrigin)!==before,'ACTUAL_BROWSER_RELOAD');
    const chat=body?.chats?.[0],items=chat?.messages;
    need(body?.chats?.length===1&&chat.id===current.payload.chatId&&chat.chatEpoch===current.payload.chatEpoch&&
     Array.isArray(items)&&items.length===ordinal+1,'RELOAD_CHAT_SEQUENCE');
    for(let i=0;i<items.length;i++){
     const item=items[i],earlier=seen[i]!,kind=i===ordinal?'current_verified':'historical_unavailable';
     need(item.id===earlier.payload.id&&item.question===earlier.payload.text&&item.actionId===null&&
      same(item.recognitionDisplay,{version:'cashneuro-recognition-transcript/1',kind,generation:workspace!.generation,observedRevision:rev}),
      'RELOAD_AUTHORIZED_VISIBILITY');
     if(i===ordinal)need(same(item.answer,current.answer.answer),'RELOAD_SAME_CURRENT_ANSWER');
     else need(item.answer?.mode==='unavailable'&&!Object.hasOwn(item.answer,'calculation')&&
      item.answer.text!==savingsTargetEditPlaceholder,'NO_OLD_DISPLAY_FALLBACK');
    }
    await expect(messages).toHaveCount(ordinal+1);
    if(ordinal===1){
     await expect(messages.first().getByRole('status')).toContainText('Сохранённый расчёт недоступен');
     await expect(messages.first().getByRole('img')).toHaveCount(0);
    }
    await assertRendered(messages.nth(ordinal),current.answer.answer,current.payload,
      [current.pin.mac,current.payload.id,current.payload.chatId,current.payload.chatEpoch,current.payload.generation,current.answer.result.planDigest!]);
   }finally{page.off('framenavigated',onFrame);page.off('request',onRequest);}
  }

  let checks=0;
  for(const [ordinal,expected]of scenario.turns.entries()){
   phase=ordinal===0?'OPENING':'TARGET_EDIT';
   const received=page.waitForResponse(isReply(api,'/finance/analyzer-task'),{timeout:12_000});
   await box.fill(expected.text);await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();
   const http=await received.catch(()=>{if(routeError)throw Error(routeError);return fail('REAL_TASK_RESPONSE');});
   const held=active as NonNullable<typeof active>|undefined,answer=await http.json() as NextRecognitionPublicationReply;
   need(held&&http.status()===200&&answer.id===held.payload.id&&answer.result.status==='ok'&&!answer.result.replayed&&
    answer.result.understandingCalls===0&&answer.result.planDigest&&answer.answer.mode==='deterministic'&&providerAttempts===0,
    'FRESH_NATIVE_TASK');
   need(evaluateChecks(answer,expected.checks).length===0,'UNCHANGED_PUBLIC_ASSERTIONS');checks+=expected.checks.length;
   const pin=await inspectTurn(held.payload,answer,held.stages,ordinal);
   seen.push({payload:held.payload,answer,pin});
   await expect(messages).toHaveCount(ordinal+1);
   await assertRendered(messages.nth(ordinal),answer.answer,held.payload,
    [pin.mac,held.payload.id,held.payload.chatId,held.payload.chatEpoch,held.payload.generation,answer.result.planDigest]);
   if(ordinal===1){
    const first=savings(seen[0]!.answer.answer.calculation),second=savings(answer.answer.calculation);
    const {targetRubles:oldTarget,...oldInput}=first.input,{targetRubles:newTarget,...newInput}=second.input;
    // The exact old and new targets were independently asserted by each
    // unmodified frozen fixture. Hold every other input and row invariant.
    need(oldTarget!==newTarget&&same(oldInput,newInput)&&same(first.rows,second.rows),'ONLY_TARGET_CHANGED');

    phase='FOREIGN_ACTOR';
    // Negative only: this actual other active browser session has an allowlisted
    // actor, but cannot open the observed owner's chat or its exact task ID.
    // Scope the negative worker explicitly to that account; the original
    // request ID is still selected, so only the real owner/epoch can allow it.
    foreignProbe=await ready(createRecognitionHttpTestRuntime(undefined,undefined,undefined,
     {savingsTargetEditFixtureRequestId:held.payload.id}),other.email);
    const rejected=await outsider.evaluate(async({api,payload,email})=>{
     const session=await fetch(api+'/session',{credentials:'include'}),account=await session.json();
     const headers={'content-type':'application/json'};
     const state=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers,body:JSON.stringify({chatId:payload.chatId})});
     const retry=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers,body:JSON.stringify(payload)});
     const stateBody=await state.json(),taskBody=await retry.json();
     return {active:session.status===200&&account.scope==='active'&&account.email===email,
      state:state.status,retry:retry.status,noTaskAnswer:!!taskBody&&!Object.hasOwn(taskBody,'answer'),
      noStateAnswer:!!stateBody&&!Object.hasOwn(stateBody,'chats')};
    },{api,payload:held.payload,email:other.email}).catch(error=>{
     if(process.env.CASHNEURO_LOCAL_BROWSER_DIAGNOSTICS==='1'){
      const message=error instanceof Error?error.message:'';
      console.error(JSON.stringify({foreignDiagnostic:message.includes('__name')?'BROWSER_TRANSPILED_HELPER':message.includes('Failed to fetch')?'BROWSER_NETWORK':'BROWSER_EVALUATION'}));
     }
     return fail('FOREIGN_BROWSER_TRANSPORT');
    }).finally(()=>{foreignProbe=undefined;});
    if(process.env.CASHNEURO_LOCAL_BROWSER_DIAGNOSTICS==='1')console.error(JSON.stringify({foreignObservation:rejected}));
    need(same(rejected,{active:true,state:404,retry:409,noTaskAnswer:true,noStateAnswer:true}),'FOREIGN_ACTIVE_SCOPE');
    need(same(await inspectTurn(held.payload,answer,held.stages,ordinal),pin),'FOREIGN_OWNER_UNCHANGED');
   }
   armed=undefined;active=undefined;
   phase='RELOAD';
   await reload(ordinal);
  }
  phase='TERMINAL';
  const scoped=await pg.owner.query(`SELECT
   (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND state='completed') AS owner_completed,
   (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$2) AS foreign_requests,
   (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1) AS owner_messages,
   (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=ANY($3::text[])) AS requests,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=ANY($3::text[])) AS reservations,
   (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=ANY($3::text[])) AS usage,
   (SELECT count(*)::int FROM finance.analyzer_obligation_dependency WHERE user_id=ANY($3::text[])) AS obligation_edges`,
   [actor.id,other.id,[actor.id,other.id]]);
  need(same(scoped.rows[0],{owner_completed:2,foreign_requests:0,owner_messages:2,requests:0,reservations:0,usage:0,obligation_edges:0})&&
   (await inspect(actor.id))?.sealSha256===workspace.sealSha256&&(await inspect(other.id))?.sealSha256===foreignWorkspace.sealSha256&&
   turnsSent===2&&!unexpected&&!providerAttempts&&!pageErrors&&!routeError&&checks===46&&same(target(),exact),'EXACT_SLICE_TERMINAL');
  return {version:'cashneuro-public-a09-10-browser-slice/1',target:exact,caseId,originalFixtureSha256,
   scope:variant==='goal-price-change-baseline'?'baseline_two_turns_only':'one_original_variant_two_turns_only',browser:'chromium_desktop_loopback',actualTurns:2,oldChecks:checks,paidCalls:0,
   authorizedCurrentReloads:2,formerAnswerSuppressed:true,otherActiveActorDenied:true,
   deferredChildStoresNoNativeAnswer:true,admission:'BLOCKED',presentation:'NOT_RUN'};
 }catch(error){
  if(error instanceof Error&&new RegExp('^'+FAIL_PREFIX+'[A-Z_]+$','u').test(error.message))throw error;
  return fail(phase+'_FAILED');
 }finally{
  let failed=false;for(const dispose of close)try{await dispose();}catch{failed=true;}
  if(failed)fail('CLEANUP');
 }
}
try{
 const [cache,variant='goal-price-change-baseline',...extra]=process.argv.slice(2);
 need(cache&&!extra.length&&variantIds.some(id=>id===variant),'USAGE');
 console.log(JSON.stringify(await run(cache,variant as Variant),null,2));
}catch(error){
 const reason=error instanceof Error&&/^A09_10_BROWSER_[A-Z_]+$/u.test(error.message)?error.message:FAIL_PREFIX+'FAILED';
 console.error(JSON.stringify({version:'cashneuro-public-a09-10-browser-slice/1',admission:'BLOCKED',presentation:'NOT_RUN',reason}));
 process.exitCode=1;
}
