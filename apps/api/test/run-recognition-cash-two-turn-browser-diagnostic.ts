/** Authenticated loopback desktop diagnostic of the first two frozen cash turns.
 * Optional --three-turn=<variant> also verifies the owner-selected manual
 * continuation, without converting deferred display into completed execution.
 * No mode is a public 10A CLI run, T8 attestation, production capability or 10B. */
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
import {verifyNativeRendered} from '../../web/e2e/native-calculation-dom.ts';
import {chooseOption} from '../../web/e2e/choice-picker.ts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {localRecognitionPostgres} from '../../../scripts/run-recognition-public-10a.mjs';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantRuntimeManifest} from '../src/analyzer-assistant-manifest.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionSavedCashViewPlaceholder,recognitionSavedViewVersion} from '../src/analyzer-recognition-saved-view-receipt.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {inspectAuthenticSavedView} from './recognition-saved-view-diagnostic.ts';
import {inspectPublic10aEmpty} from './recognition-public-10a-empty.ts';

const FAIL_PREFIX='CASH_TWO_TURN_BROWSER_', host='127.0.0.1';
const fail=(code:string):never=>{throw Error(FAIL_PREFIX+code);};
function need(v:unknown,code:string): asserts v{if(!v)fail(code);}
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const sha=(v:Buffer)=>createHash('sha256').update(v).digest('hex');
const originalFixtureSha256='716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9';
// Independent displayed-money oracles in rubles, not values extracted from
// the response under test. These are four synthetic fixtures, never routing rules.
const oracles={
 baseline:{shortage:/2026-12-10: −1\s000,00 ₽/u,minimum:'6 000,00 ₽'},
 conversational:{shortage:/2026-12-12: −1\s000,00 ₽/u,minimum:'11 000,00 ₽'},
 structural:{shortage:/2026-12-13: −1\s500,00 ₽/u,minimum:'9 500,00 ₽'},
 boundary:{shortage:/^По введённому плану на конец каждого указанного дня дефицита нет\./u,minimum:'1 000,00 ₽'},
} as const;
type Variant=keyof typeof oracles;
const selected=process.argv[3],extended=selected!==undefined;
const reportVersion=extended?'cashneuro-manual-cash-three-turn-browser-diagnostic/1':'cashneuro-public-cash-two-turn-browser-diagnostic/1';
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
function native(answer:Answer){
 const value=answer.calculation;
 need(value?.kind==='cash_schedule'&&value.input.kind==='cash_schedule'&&'metrics'in value&&
  value.metrics.length===4&&value.days?.length,'NATIVE_MANUAL_CASH');
 return value;
}
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const amountCopy=/₽|2026-12-10:|closingMinor|minimumOpeningMinor|additionalReserveMinor|initialRubles|cashneuro-scenario/u;
async function assertRendered(article:Locator,answer:Answer,payload:Payload,privatePins:readonly string[],ordinal:number,variant:Variant){
 await expect(article.getByText(payload.text,{exact:true})).toHaveCount(1);
 await verifyNativeRendered(article,native(answer),privatePins[0]!,'desktop');
 await expect(article.getByRole('button')).toHaveCount(0);
 const dom=await article.textContent()??'';
 need(privatePins.every(pin=>!dom.includes(pin))&&!dom.includes(recognitionSavedCashViewPlaceholder),'DOM_PRIVATE_BOUNDARY');
 if(ordinal===1){
  await expect(article.getByText(/не сведения о реальных счетах/u)).toBeVisible();
  const prose=article.getByText(oracles[variant].shortage);
  await expect(prose).toHaveCount(1);await expect(prose).toBeVisible();
 }
 if(ordinal===2){
  // The number must appear in the answer to *this question*, not merely
  // inside the original parent's expandable table or a previous chat item.
  need(answer.text.startsWith('По введённому плану '),'MANUAL_SCOPE_FIRST');
  const lead=article.getByText(/^По введённому плану /u);
  await expect(lead).toHaveCount(1);await expect(lead).toBeVisible();
  const sentence=((await lead.textContent())??'').split(/[.!?]/u,1)[0]!.replace(/\s/gu,' ');
  const figures=sentence.match(/(?:\d{1,3}(?: \d{3})+|\d+)(?:,\d{2})? ₽/gu)??[];
  need(same(figures,[oracles[variant].minimum])&&/на (?:старте|начало)/u.test(sentence),'EXACT_MANUAL_OPENING_NOT_SHORTFALL');
  await expect(article.getByText(/не сведения о реальных счетах/u)).toBeVisible();
 }
}

async function run(cache:string,suffix:Variant){
 const variant='cash-plan-and-shortage-'+suffix,caseId='empty-finance-deep-variants/'+variant;
 need(isAbsolute(cache)&&localRecognitionPostgres(process.env.SECURITY_TEST_DATABASE_URL),'LOOPBACK_PRIVATE_FIXTURE_REQUIRED');
 const permissions=await lstat(cache);
 need(await realpath(cache)===cache&&relative(repo,cache).startsWith('..'+sep)&&permissions.isDirectory()&&
  permissions.uid===process.getuid?.()&&(permissions.mode&0o077)===0&&!(await readdir(cache)).length,'PRIVATE_OUTPUT');
 const exact=target(),path=join(repo,'docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json');
 const bytes=await readFile(path);need(await realpath(path)===path&&sha(bytes)===originalFixtureSha256,'PINNED_PUBLIC_SOURCE');
 const fixture=parseAcceptanceFixture(bytes.toString('utf8')),scenario=fixture.scenarios.find(x=>x.id===variant);
 need(fixture.corpus==='public_dev'&&fixture.dataSet==='empty_workspace'&&scenario?.turns.length===3&&
  scenario.turns.every(t=>t.route==='server'&&t.status==='completed'&&t.checks.length===8),'PINNED_PUBLIC_BASELINE');
 const originalTurns=extended?scenario.turns:scenario.turns.slice(0,2);
 const runtimeRelease=(await assistantRuntimeManifest()).sourceSha256;
 const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 const fixtureActor=():Credentials=>{
  const id='public-cash-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};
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
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public cash browser',$2,true,now(),now())",[a.id,a.email]);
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
  let reader:App|undefined, writer:App|undefined, activeWriter=false, foreignProbe:App|undefined;
  // Actual Node HTTP streams go directly into Fastify's router. Only authorized fresh follow-up submissions reach the isolated
  // optional writer. Everything else uses read-only/default admission; no
  // intercepted request, response or authentication is replaced.
  const listener=createListener((req,res)=>{
   const app=foreignProbe??(req.method==='POST'&&req.url==='/finance/analyzer-task'?(activeWriter?writer:reader):reader);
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
   cacheDir:join(cache,'cash-vite'),logLevel:'silent',server:{host,port:0,strictPort:true,hmr:false},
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
   },{projectId:'test/public-cash-two-turn-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'})};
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
  let deliveredOpening:readonly RecognitionHttpStageObservation[]|undefined,deliveredView=0,openingDeliveries=0;
  reader=await ready(createRecognitionHttpTestRuntime(undefined,undefined,s=>{deliveredOpening=s;openingDeliveries++;}));
  writer=await ready(createRecognitionHttpTestRuntime(undefined,undefined,()=>{deliveredView++;},{writeCashInspectionView:true}));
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
  const savedWitnesses:Awaited<ReturnType<typeof inspectAuthenticSavedView>>[]=[];
  let turnsSent=0,outsideCalls=0,routeError:string|undefined;
  const syncs:Response[]=[];
  page.on('response',response=>{
   if(isReply(api,'/finance/analyzer-context')(response)&&response.request().postDataJSON()?.change)syncs.push(response);
  });
  for(const client of [page,outsider])client.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===api&&['/finance/analyzer-query','/finance/analyzer-propose','/finance/preview','/finance/commit',
    '/finance/edit','/finance/analyzer-answer-rows'].includes(u.pathname))outsideCalls++;
  });
  let forwarded:Payload|undefined;
  await page.route(api+'/finance/analyzer-task',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   try{
    const ordinal=turnsSent++,expected=originalTurns[ordinal];
    need(expected&&ordinal===seen.length&&!activeWriter&&!forwarded,'UNEXPECTED_FRESH_REQUEST');
    const payload=readPayload(route.request().postDataJSON(),expected.text,workspace!.generation);
    need((ordinal===0||payload.chatId===seen[0]!.payload.chatId&&payload.chatEpoch===seen[0]!.payload.chatEpoch&&
     !seen.some(prior=>prior.payload.id===payload.id)),'SAME_OWNED_CHAT');
    const live=(await pg.owner.query('SELECT revision,snapshot,invalidated FROM finance.analyzer_globals WHERE user_id=$1 AND generation=$2',
     [actor.id,payload.generation])).rows[0];
    const sync=syncs[ordinal],initialRevision=ordinal===0?payload.globalRevision:seen[0]!.payload.globalRevision;
    const touch={period:initialRevision,bank:initialRevision,accounts:initialRevision,categories:initialRevision,search:initialRevision};
    const request=sync?.request().postDataJSON(),snapshot={revision:payload.globalRevision,filter:{},touched:touch};
    need(syncs.length===ordinal+1&&sync?.status()===200,'NEUTRAL_HTTP_ACK');
    need(request.generation===payload.generation&&same(request.change.filter,{})&&
     same([...request.change.touched].sort(),ordinal===0?Object.keys(touch).sort():[]),'NEUTRAL_ORIGINAL_CHANGE');
    need(request.change.revision===payload.globalRevision-(ordinal===0?1:0)&&
     (ordinal===0||payload.globalRevision===initialRevision),'NEUTRAL_REVISION_STABLE');
    need(same(await sync.json(),snapshot)&&live&&!live.invalidated&&Number(live.revision)===payload.globalRevision&&
     same(live.snapshot,snapshot),'ORIGINAL_NEUTRAL_SCOPE');
    forwarded=payload;activeWriter=ordinal>0;
    await route.continue();
   }catch(error){
    routeError=error instanceof Error&&error.message.startsWith(FAIL_PREFIX)?error.message:FAIL_PREFIX+'BROWSER_REQUEST';
    await route.abort();
   }
  });

  async function inspectTurn(payload:Payload,answer:NextRecognitionPublicationReply,ordinal:number){
   return within(actor.id,async db=>{
    const scope={ownerId:actor.id,chatId:payload.chatId,chatEpoch:payload.chatEpoch,generation:payload.generation};
    const owned=(await db.query(`SELECT t.request->'body' AS body,t.reply,t.state,t.input->>'now' AS clock,
      a.conversation,m.answer,m.context,m.action_id,j.receipt FROM finance.analyzer_task_request t
      JOIN finance.assistant_conversation a ON (a.user_id,a.chat_id,a.chat_epoch,a.generation)=(t.user_id,t.chat_id,t.chat_epoch,t.generation)
      JOIN finance.analyzer_message m ON (m.user_id,m.id,m.chat_id)=(t.user_id,t.id,t.chat_id)
      JOIN finance.assistant_run j ON (j.user_id,j.request_id)=(t.user_id,t.id)
      WHERE (t.user_id,t.id,t.chat_id,t.chat_epoch,t.generation)=($1,$2,$3,$4,$5)`,
     [actor.id,payload.id,payload.chatId,payload.chatEpoch,payload.generation])).rows[0];
    need(owned&&owned.state==='completed'&&same(owned.body,payload)&&owned.conversation?.head===payload.id&&owned.context===null&&
      owned.action_id===null&&owned.clock===answer.answer.computedAt,'OWNED_HTTP_ROW');
    const publicationReader=recognitionPublicationReader(scope,key),pin=owned.conversation as RecognitionCheckpoint;
    const verified=await publicationReader.readPublicationHead(db,pin);
    need(verified&&verified.recordedSourceDigest===recognitionDigest(payload.text)&&verified.callState===undefined&&
     !verified.hasDependencies&&same(owned.reply,verified.stored.reply)&&same(owned.answer,verified.stored.reply.answer)&&
     same(owned.receipt?.result,verified.stored)&&same(owned.receipt.calls,[]),'ACTUAL_SIGNED_RECEIPT');
    if(ordinal===0){
     const stages=deliveredOpening;
     const proof=stages?.find(s=>s.stage==='compiled_plan');
     need(stages&&isDeliveredRecognitionHttpStages(stages)&&proof&&stages.every(s=>s.requestId===payload.id&&
       s.sourceDigest===verified.recordedSourceDigest&&s.basisDigest===verified.recordedBasisDigest)&&
      proof.nodes.length===1&&proof.nodes[0]?.operation==='cash_schedule'&&proof.bindings.length===0&&
      proof.planDigest===recognitionDigest(proof.plan)&&proof.planDigest===answer.result.planDigest&&
      verified.recordedBasis.checkpointHead===null&&verified.recordedBasis.checkpointMac===null&&
      same(verified.stored.reply,answer)&&verified.stored.staged.execution?.status==='ok','OPENING_SIGNED_NATIVE');
    }else{
     const first=seen[0]!,stored=verified.stored,staging=stored.staged;
     const predecessor=seen[ordinal-1]!,view=ordinal===1?'cash_shortage_days':'cash_minimum_opening';
     const descriptor={version:recognitionSavedViewVersion,view,
      frame:{requestId:payload.id,sourceDigest:verified.recordedSourceDigest,basisDigest:verified.recordedBasisDigest},
      parent:first.pin,parentPlanDigest:first.answer.result.planDigest};
     need(verified.expected.cashInspectionView===view&&verified.expected.checkpointHead===predecessor.pin.head&&
      verified.expected.checkpointMac===predecessor.pin.mac&&same(staging,{outcomes:[{id:'request',status:'view_ready',output:descriptor}],
       execution:null,planDigest:null})&&stored.reply.result.status==='planless'&&stored.reply.result.planDigest===null&&
      stored.reply.answer.text===recognitionSavedCashViewPlaceholder&&
      same(Object.keys(stored.reply.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text'])&&
      !amountCopy.test(JSON.stringify(owned)),'CHILD_SIGNED_DESCRIPTOR_WITHOUT_COPY');
     const original=await publicationReader.readPublicationHead(db,first.pin);
     need(original&&same(original.stored.reply,first.answer)&&same(native(first.answer.answer),native(answer.answer)),
      'UNCHANGED_SIGNED_PARENT_PRESENTATION');
     const bound=await inspectAuthenticSavedView(db,key,{scope,body:payload,priorBody:predecessor.payload,
      parentBody:first.payload,visible:answer,parentVisible:first.answer,view,stagesForChild:deliveredView});
     // The final reader-only replay revisits the same database row. Do not
     // count it as another new saved view or original assertion execution.
     if(ordinal===seen.length)savedWitnesses.push(bound);
    }
    return pin;
   });
  }
  const privatePins=(current:Seen)=>[current.pin.mac,current.payload.id,current.payload.chatId,current.payload.chatEpoch,
   current.payload.generation,seen[0]!.answer.result.planDigest!];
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
    need(response.status()===200&&noStore(await response.allHeaders())&&await page.evaluate(()=>performance.timeOrigin)!==before,
     'AUTHORIZED_FRESH_RELOAD');
    const chat=body?.chats?.[0],items=chat?.messages;
    need(body?.chats?.length===1&&chat.id===current.payload.chatId&&chat.chatEpoch===current.payload.chatEpoch&&
     Array.isArray(items)&&items.length===ordinal+1,'RELOAD_CHAT_SEQUENCE');
    for(let i=0;i<items.length;i++){
     const item=items[i],earlier=seen[i]!,kind=i===ordinal?'current_verified':'historical_unavailable';
     need(item.id===earlier.payload.id&&item.question===earlier.payload.text&&item.actionId===null&&
      same(item.recognitionDisplay,{version:'cashneuro-recognition-transcript/1',kind,generation:workspace!.generation,observedRevision:rev}),
      'RELOAD_AUTHORIZED_VISIBILITY');
     if(i===ordinal)need(same(item.answer,current.answer.answer),'RELOAD_SAME_CURRENT_ANSWER');
     else need(item.answer?.mode==='unavailable'&&!amountCopy.test(JSON.stringify(item.answer))&&
      !Object.hasOwn(item.answer,'calculation')&&item.answer.text!==recognitionSavedCashViewPlaceholder,'NO_OLD_DISPLAY_FALLBACK');
    }
    await expect(messages).toHaveCount(ordinal+1);
    for(let i=0;i<ordinal;i++){
     const old=messages.nth(i);
     await expect(old.getByRole('status')).toContainText('Сохранённый расчёт недоступен');
     await expect(old.getByRole('table')).toHaveCount(0);
     await expect(old.getByRole('img')).toHaveCount(0);
     await expect(old.getByRole('button')).toHaveCount(0);
    }
    await assertRendered(messages.nth(ordinal),current.answer.answer,current.payload,privatePins(current),ordinal,suffix);
   }finally{page.off('framenavigated',onFrame);page.off('request',onRequest);}
  }

  let checks=0;
  for(const [ordinal,expected]of originalTurns.entries()){
   phase=ordinal===0?'OPENING':ordinal===1?'SHORTAGE_VIEW':'MINIMUM_OPENING_VIEW';
   const received=page.waitForResponse(isReply(api,'/finance/analyzer-task'),{timeout:12_000});
   await box.fill(expected.text);await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();
   const http=await received.catch(()=>{if(routeError)throw Error(routeError);return fail('REAL_TASK_RESPONSE');});
   const payload=forwarded as Payload|undefined,answer=await http.json() as NextRecognitionPublicationReply;
   activeWriter=false;forwarded=undefined;
   need(payload&&http.status()===200&&noStore(await http.allHeaders())&&answer.id===payload.id&&
    answer.result.status===(ordinal===0?'ok':'planless')&&!answer.result.replayed&&!answer.result.historical&&
    (ordinal===0?!!answer.result.planDigest:answer.result.planDigest===null)&&answer.result.understandingCalls===0&&
    answer.answer.mode==='deterministic'&&providerAttempts===0,'FRESH_AUTHORIZED_TASK');
   need(evaluateChecks(answer,expected.checks).length===0,'UNCHANGED_PUBLIC_ASSERTIONS');checks+=expected.checks.length;
   const pin=await inspectTurn(payload,answer,ordinal);
   const current={payload,answer,pin};seen.push(current);
   await expect(messages).toHaveCount(ordinal+1);
   await assertRendered(messages.nth(ordinal),answer.answer,payload,privatePins(current),ordinal,suffix);
   phase='RELOAD';await reload(ordinal);
  }
  await page.unroute(api+'/finance/analyzer-task');
  const last=originalTurns.length-1,current=seen[last]!;
  phase='READER_ONLY_REPLAY';
  const replay=await page.evaluate(async({api,payload})=>{
   const r=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},
    body:JSON.stringify(payload)});
   return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};
  },{api,payload:current.payload});
  need(replay.status===200&&noStore({'cache-control':replay.cache??''})&&same(replay.body,{...current.answer,
   result:{...current.answer.result,replayed:true}}),'CURRENT_READER_ONLY_REPLAY');
  const browserStored=await page.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)]);
  need(browserStored.every(v=>!amountCopy.test(v)&&!v.includes(recognitionSavedCashViewPlaceholder)),'NO_BROWSER_PERSISTENCE');

  phase='FOREIGN_ACTOR';
  foreignProbe=await ready(createRecognitionHttpTestRuntime(),other.email);
  const rejected=await outsider.evaluate(async({api,payload,email})=>{
   const session=await fetch(api+'/session',{credentials:'include'}),account=await session.json();
   const headers={'content-type':'application/json'};
   const state=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers,body:JSON.stringify({chatId:payload.chatId})});
   const retry=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers,body:JSON.stringify(payload)});
   const stateBody=await state.json(),taskBody=await retry.json();
   return {active:session.status===200&&account.scope==='active'&&account.email===email,state:state.status,retry:retry.status,
    noTaskAnswer:!!taskBody&&!Object.hasOwn(taskBody,'answer'),noStateAnswer:!!stateBody&&!Object.hasOwn(stateBody,'chats')};
  },{api,payload:current.payload,email:other.email}).finally(()=>{foreignProbe=undefined;});
  need(same(rejected,{active:true,state:404,retry:409,noTaskAnswer:true,noStateAnswer:true}),'FOREIGN_ACTIVE_SCOPE');
  need(same(await inspectTurn(current.payload,current.answer,last),current.pin),'REPLAYS_KEEP_CURRENT_CHILD_BYTE_FREE');

  phase='TERMINAL';
  const scoped=await pg.owner.query(`SELECT
   (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$1 AND state='completed') AS owner_completed,
   (SELECT count(*)::int FROM finance.analyzer_task_request WHERE user_id=$2) AS foreign_requests,
   (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1) AS owner_messages,
   (SELECT count(*)::int FROM finance.assistant_run WHERE user_id=$1) AS owner_runs,
   (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=ANY($3::text[])) AS requests,
   (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=ANY($3::text[])) AS reservations,
   (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=ANY($3::text[])) AS usage,
   (SELECT count(*)::int FROM finance.analyzer_obligation_dependency WHERE user_id=ANY($3::text[])) AS obligation_edges`,
   [actor.id,other.id,[actor.id,other.id]]);
  need(same(scoped.rows[0],{owner_completed:originalTurns.length,foreign_requests:0,owner_messages:originalTurns.length,owner_runs:originalTurns.length,requests:0,reservations:0,usage:0,obligation_edges:0})&&
   (await inspect(actor.id))?.sealSha256===workspace.sealSha256&&(await inspect(other.id))?.sealSha256===foreignWorkspace.sealSha256&&
   turnsSent===originalTurns.length&&!outsideCalls&&!providerAttempts&&!pageErrors&&!routeError&&openingDeliveries===1&&deliveredView===0&&checks===8*originalTurns.length&&
   savedWitnesses.length===originalTurns.length-1&&same(target(),exact),'EXACT_DIAGNOSTIC_TERMINAL');
  const originalChecks=originalTurns.map((t,i)=>({turn:i+1,visibleAssertionIds:t.checks.map(c=>c.id),scope:'VISIBLE_ASSERTIONS_ONLY'}));
  if(extended)return {version:reportVersion,target:exact,caseId,originalFixtureSha256,scope:'single_original_manual_cash_dialogue',
   browser:'chromium_desktop_loopback',actualTurns:3,oldChecks:checks,savedWitnesses,originalChecks,paidCalls:0,authorizedCurrentReloads:3,
   explicitlyLabeledManualMinimum:true,readerOnlyReplay:true,formerAnswersSuppressed:true,otherActiveActorDenied:true,
   derivedChildrenStoreNoNativeAnswer:true,followUpExecution:'planless_verified_projection_only',admission:'BLOCKED',presentation:'NOT_RUN'};
  return {version:reportVersion,target:exact,caseId,originalFixtureSha256,scope:'baseline_first_two_turns_only',browser:'chromium_desktop_loopback',
   actualTurns:2,oldChecks:checks,savedWitnesses,originalChecks,paidCalls:0,authorizedCurrentReloads:2,readerOnlyReplay:true,formerAnswerSuppressed:true,
   otherActiveActorDenied:true,derivedChildStoresNoNativeAnswer:true,followUps:[{turn:3,status:'NOT_RUN'}],admission:'BLOCKED',presentation:'NOT_RUN'};
 }catch(error){
  if(error instanceof Error&&new RegExp('^'+FAIL_PREFIX+'[A-Z_]+$','u').test(error.message))throw error;
  if(process.env.CASHNEURO_LOCAL_BROWSER_DIAGNOSTICS==='1')console.error(error instanceof Error?error.name:'DiagnosticFailure');
  return fail(phase+'_FAILED');
 }finally{
  let failed=false;for(const dispose of close)try{await dispose();}catch{failed=true;}
  if(failed)fail('CLEANUP');
 }
}
try{
 const [cache,flag,...extra]=process.argv.slice(2),match=flag?.match(/^--three-turn=(baseline|conversational|structural|boundary)$/u);
 need(cache&&!extra.length&&(!extended||!!match),'USAGE');
 const suffix=(match?.[1]??'baseline') as Variant;
 console.log(JSON.stringify(await run(cache,suffix),null,2));
}catch(error){
 const reason=error instanceof Error&&/^CASH_TWO_TURN_BROWSER_[A-Z_]+$/u.test(error.message)?error.message:FAIL_PREFIX+'FAILED';
 console.error(JSON.stringify({version:reportVersion,admission:'BLOCKED',presentation:'NOT_RUN',reason}));
 process.exitCode=1;
}
