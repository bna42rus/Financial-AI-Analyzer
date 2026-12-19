/** One true browser-origin public 10A slice. No routes are fulfilled by
 * Playwright, no seeded session/proof, no application JS changes or networks
 * other than ephemeral loopback. Never promotes the full presentation gate. */
import {execFileSync} from 'node:child_process';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile,lstat,realpath,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer as socketServer} from 'node:net';
import {isAbsolute,join,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {BrowserContext,Locator,Page,Request,Response} from '@playwright/test';
import type {PoolClient} from 'pg';
import {recognitionLegacyAssertions} from '../../../scripts/analyzer-recognition-regression.ts';
import {localRecognitionPostgres,matchesPublicBrowserThroughProfile,publicBrowserThroughCase,publicNativeMobileCustomer} from '../../../scripts/run-recognition-public-10a.mjs';
import type {PublicBrowserThroughProfile} from '../../../scripts/run-recognition-public-10a.mjs';
import {verifyNativeRendered} from '../../web/e2e/native-calculation-dom.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {assistantRuntimeManifest} from '../src/analyzer-assistant-manifest.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {matchesRecognitionPublication} from '../src/analyzer-recognition-publication.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {stableJSON} from '../src/finance-history.ts';
import {prepareFinance} from '../src/finance.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {beginLocalRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {gradePublic10aReadEffects,installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {inspectPublic10aEmpty} from './recognition-public-10a-empty.ts';
import {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';
import {public10aBrowserConfirmableOracle,readPublic10aBrowserSchemas,verifiedPublic10aBrowserCalculation,verifiedPublic10aBrowserReload} from './recognition-public-10a-browser-native-proof.ts';
import {exactBrowserControlDownload,verifiedSingleControlProjection} from './recognition-public-10a-browser-control-proof.ts';

const fail=(reason:string):never=>{throw Error('PUBLIC_10A_BROWSER_'+reason);};
const repo=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const target=()=>{
 if(git('status','--porcelain','--untracked-files=normal'))return fail('CLEAN_TARGET_REQUIRED');
 return {sha:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}'),
  registryHash:recognitionWire.registryHash,semanticHash:recognitionWire.semanticHash,
  planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash};
};
const sha=(body:string|Buffer)=>createHash('sha256').update(body).digest('hex');
const loopback='127.0.0.1';
const address=(port:number)=>'http://'+loopback+':'+port;
function onePort():Promise<number>{
 return new Promise((resolve,reject)=>{
  const socket=socketServer().on('error',reject);
  socket.listen(0,loopback,()=>{const at=socket.address();socket.close(err=>{
    if(err||!at||typeof at==='string')return reject(Error('PUBLIC_10A_BROWSER_EPHEMERAL_PORT'));
    resolve(at.port);
  });});
 });
}
type Front={listen():Promise<unknown>;resolvedUrls:{local:string[]}|null;close():Promise<void>};
async function browserFrontend(kind:'admin'|'web',cache:string,apiOrigin:string):Promise<Front>{
 const path=new URL('../../'+kind+'/package.json',import.meta.url), app=fileURLToPath(new URL('.',path));
 const resolved=createRequire(path).resolve('vite');
 const {createServer:createVite}=await import(pathToFileURL(resolved).href) as {createServer(x:unknown):Promise<Front>};
 const front=await createVite({root:app,configFile:join(app,'vite.config.ts'),mode:'test',envDir:false,
  cacheDir:join(cache,kind+'-vite'),logLevel:'silent',server:{host:loopback,port:0,strictPort:true,hmr:false},
  define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(apiOrigin)}});
 try{await front.listen();return front;}catch(e){await front.close();throw e;}
}
function frontOrigin(front:Front){
 const found=front.resolvedUrls?.local[0];if(!found)return fail('FRONTEND_BIND');
 const url=new URL(found);if(url.hostname!==loopback||url.protocol!=='http:'||!url.port)return fail('FRONTEND_BIND');
 return url.origin;
}
const isReply=(origin:string,path:string,method='POST')=>(res:Response)=>
 res.request().method()===method&&new URL(res.url()).origin===origin&&new URL(res.url()).pathname===path;
const activateCustomer=(target:Locator,profile:PublicBrowserThroughProfile)=>profile==='mobile'?target.tap():target.click();
async function observeMobileCustomer(page:Page){
 const viewport=page.viewportSize();
 const device={descriptor:'iPhone 13',viewportWidth:viewport?.width,viewportHeight:viewport?.height,
  ...await page.evaluate(()=>({screenWidth:screen.width,screenHeight:screen.height,devicePixelRatio,
   touch:navigator.maxTouchPoints>0,coarsePointer:matchMedia('(pointer:coarse)').matches})),
 };
 if(!matchesPublicBrowserThroughProfile({engine:'chromium',profile:'mobile',customerDevice:device},'mobile')||
    await page.evaluate(()=>innerWidth)!==publicNativeMobileCustomer.viewportWidth)
    return fail('MOBILE_PROFILE_MISMATCH');
 return device;
}
async function signIn(page:Page,api:string,credentials:{email:string;password:string},profile:PublicBrowserThroughProfile='desktop'){
 const response=page.waitForResponse(isReply(api,'/auth/sign-in/email'));
 await page.getByLabel('Почта',{exact:true}).fill(credentials.email);
 await page.getByLabel('Пароль',{exact:true}).fill(credentials.password);
 await activateCustomer(page.getByRole('button',{name:'Войти',exact:true}),profile);
 if((await response).status()!==200)return fail('SIGN_IN');
}
function otp(secret:string,time=Date.now()){
 if(!/^[A-Z2-7]{16,128}$/u.test(secret))return fail('TOTP_ENROLLMENT');
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 const bits=[...secret].map(ch=>alphabet.indexOf(ch).toString(2).padStart(5,'0')).join('');
 const bytes=Buffer.from((bits.match(/.{8}/gu)??[]).map(b=>parseInt(b,2)));
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(time/30000)));
 const hash=createHmac('sha1',bytes).update(counter).digest(),at=hash.at(-1)!&15;
 return ((hash.readUInt32BE(at)&0x7fffffff)%1000000).toString().padStart(6,'0');
}
async function browserCall(page:Page,url:string,payload?:unknown){
 return page.evaluate(async({url,payload})=>{
  const r=await fetch(url,payload===undefined?{credentials:'include'}:{credentials:'include',method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  return {status:r.status,body:await r.json()};
 },{url,payload});
}
async function enrollAdmin(page:Page,front:string,api:string,credentials:{email:string;password:string}){
 const diagnostics=api+'/control/analyzer-diagnostics?days=7&errors=0';
 await page.goto(front+'/#analyzer');
 if((await browserCall(page,diagnostics)).status!==401)return fail('UNAUTHENTICATED_CONTROL');
 await signIn(page,api,credentials);
 const currentPassword=page.getByLabel('Текущий пароль',{exact:true});
 await currentPassword.waitFor();
 if((await browserCall(page,diagnostics)).status!==403)return fail('PASSWORD_ONLY_CONTROL');
 await currentPassword.fill(credentials.password);
 await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
 const secret=await page.getByLabel('Ключ для ручной настройки',{exact:true}).inputValue();
 await page.getByLabel('Код из приложения',{exact:true}).fill(otp(secret));
 await page.getByRole('button',{name:'Подтвердить',exact:true}).click();
 await page.getByRole('button',{name:'Коды сохранены',exact:true}).click();
 await page.getByText('За выбранный период записей нет.',{exact:true}).waitFor();
 const before=await browserCall(page,diagnostics);
 if(before.status!==200||!verifiedSingleControlProjection(before.body,0,null))return fail('CONTROL_BASELINE');
}

/** Finance's real cookie is scoped away from the control auth realm by
 * service prefix, not merely omitted by CORS or an unauthenticated browser. */
async function financeRealmDenied(page:Page,front:string,api:string){
 const path='/control/analyzer-diagnostics',url=api+path+'?days=7&errors=0';
 await page.goto(front+'/#analyzer');
 const observed=page.waitForResponse(isReply(api,path,'GET'));
 const submitted=await browserCall(page,url);
 const r=await observed,headers=await r.request().allHeaders();
 const names=(headers.cookie??'').split(';').map(x=>x.trim().split('=')[0]??'');
 if(r.status()!==401||submitted.status!==401||submitted.body?.code!=='AUTH_REQUIRED'||headers.origin!==front||
    !names.some(n=>n==='pfa_finance.session_token')||names.some(n=>n.startsWith('pfa_control.')))
    return fail('FINANCE_SESSION_CONTROL_ISOLATION');
}

type TurnPayload={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function readPayload(value:unknown,text:string,generation:string,revision:number):TurnPayload {
 if(!value||typeof value!=='object'||Array.isArray(value))return fail('TURN_SCOPE');
 const r=value as Record<string,unknown>;
 if(!isDeepStrictEqual(Object.keys(r).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])||
    ![r.id,r.chatId,r.chatEpoch].every(v=>typeof v==='string'&&uuid.test(v))||
    r.generation!==generation||r.globalRevision!==revision||r.text!==text)return fail('TURN_SCOPE');
 return r as unknown as TurnPayload;
}

async function run(publicDir:string,outputDir:string,caseId:string,profile:PublicBrowserThroughProfile,firstTurnOnly:boolean){
 if(!isAbsolute(publicDir)||!isAbsolute(outputDir)||!publicBrowserThroughCase(caseId,profile,firstTurnOnly)||
  !localRecognitionPostgres(process.env.SECURITY_TEST_DATABASE_URL))return fail('USAGE');
 const output=await lstat(outputDir);
 if(await realpath(outputDir)!==outputDir||!relative(repo,outputDir).startsWith('..'+sep)||!output.isDirectory()||
    output.uid!==process.getuid?.()||(output.mode&0o077)!==0||(await readdir(outputDir)).length)return fail('PRIVATE_OUTPUT');
 const exact=target(),{cases}=loadPublic10ALedgerCases(publicDir,[caseId],'empty_workspace'),entry=cases[0];
 const row=entry?.turns[0];
 if(!row||entry.blocked||entry.turns.length!==(firstTurnOnly?3:1)||row.turn!==1||
  !public10aBrowserConfirmableOracle(row.expected))return fail('ORIGINAL_CASE_UNSUPPORTED');
 const validators=readPublic10aBrowserSchemas(publicDir);
 const runtimeRelease=(await assistantRuntimeManifest()).sourceSha256;
 const releases=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>releases.close()];
 const financeActor='public-10a-'+randomUUID(),adminActor='public-control-'+randomUUID();
 const credentials={email:financeActor+'@example.test',password:token()+'!Aa'};
 const admin={email:adminActor+'@example.test',password:token()+'!Aa'};
 const within=async<T>(fn:(db:PoolClient)=>Promise<T>)=>{
  const db=await releases.finance.connect();
  try{await db.query('BEGIN');await prepareFinance(db,financeActor);const v=await fn(db);await db.query('COMMIT');return v;}
  catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 };
 const inspect=()=>within(db=>inspectPublic10aEmpty(db,financeActor,runtimeRelease));
 let phase='PREPARE';
 try{
  for(const [realm,id,who]of [['identity',financeActor,credentials],['control',adminActor,admin]] as const){
   await releases.owner.query("INSERT INTO "+realm+".auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public browser 10A',$2,true,now(),now())",[id,who.email]);
   await releases.owner.query("INSERT INTO "+realm+".auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",
    [id+'-account',id,await hashPassword(who.password)]);
  }
  await releases.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[financeActor]);
  await releases.owner.query('INSERT INTO control.security_state(user_id,bootstrap_pending) VALUES($1,true)',[adminActor]);
  await releases.owner.query("INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy) VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{\"source\":\"override\",\"limit\":10000}')",[financeActor]);
  await releases.owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[financeActor]);
  await within(db=>financeProfile(db,financeActor,{timezone:'Europe/Moscow',followsDevice:false}));
  const workspace=await inspect();if(!workspace||workspace.workspaceTotal!==0)return fail('EMPTY_SEAL');

  phase='BIND';
  const financePort=await onePort(),adminPort=await onePort();
  if(financePort===adminPort)return fail('EPHEMERAL_PORT');
  const financeApi=address(financePort),adminApi=address(adminPort);
  const wf=await browserFrontend('web',outputDir,financeApi);close.unshift(()=>wf.close());
  const af=await browserFrontend('admin',outputDir,adminApi);close.unshift(()=>af.close());
  const webOrigin=frontOrigin(wf),adminOrigin=frontOrigin(af);
  if(new Set([webOrigin,adminOrigin,financeApi,adminApi]).size!==4)return fail('ORIGIN_COLLISION');
  const wrappingKey=randomBytes(32);
  let attempts=0,stages:readonly RecognitionHttpStageObservation[]|undefined;
  const config:Config={profile:'finance',pool:releases.finance,baseURL:financeApi,origin:webOrigin,authSecret:token(),wrappingKey,
   environment:'test',analyzerNextEmails:[credentials.email],assistantProvider:createTestAssistantProvider(releases.finance,async()=>{
    attempts++;return fail('PROVIDER_DISALLOWED');
   },{projectId:'test/public-10a-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'})};
  const fin=await createServer(config,createRecognitionHttpTestRuntime(undefined,undefined,s=>{stages=s;}));
  close.unshift(()=>fin.close());
  const ctl=await createServer({profile:'control',pool:releases.control,baseURL:adminApi,origin:adminOrigin,
   authSecret:token(),wrappingKey:randomBytes(32),environment:'test'});
  close.unshift(()=>ctl.close());
  await fin.fastify.listen({host:loopback,port:financePort});
  await ctl.fastify.listen({host:loopback,port:adminPort});
  const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if(exe!==undefined&&!isAbsolute(exe))return fail('CHROMIUM_PATH');
  const browser=await chromium.launch(exe?{executablePath:exe,args:['--disable-dev-shm-usage']}:undefined);
  close.unshift(()=>browser.close());
  const contextOpts={locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block' as const};
  const {defaultBrowserType:_financeEngine,...financeDevice}=devices[profile==='mobile'?publicNativeMobileCustomer.descriptor:'Desktop Chrome']!;
  const {defaultBrowserType:_adminEngine,...adminDevice}=devices['Desktop Chrome']!;
  // Chromium is deliberate for both. The mobile browser emulates a touch
  // viewport, not a physical iPhone or Safari/WebKit.
  const fc=await browser.newContext({...financeDevice,...contextOpts});
  const ac=await browser.newContext({...adminDevice,...contextOpts,acceptDownloads:true});
  // The finance context needs a second, isolated page to attempt control.
  // Never install a second competing context handler which would affect the
  // open finance page; both layers keep accidental external traffic closed.
  const network=(origins:readonly string[])=>async(route:import('@playwright/test').Route)=>
   origins.includes(new URL(route.request().url()).origin)?route.fallback():route.abort();
  await fc.route('**/*',network([webOrigin,financeApi,adminOrigin,adminApi]));
  await ac.route('**/*',network([adminOrigin,adminApi]));
  async function contain(ctx:BrowserContext,allowed:string[]){
   const page=await ctx.newPage();
   await page.route('**/*',network(allowed));
   page.setDefaultTimeout(15_000);return page;
  }
  const customer=await contain(fc,[webOrigin,financeApi]),controller=await contain(ac,[adminOrigin,adminApi]);
  let browserErrors=0;for(const p of [customer,controller])p.on('pageerror',()=>{browserErrors++;});
  phase='CONTROL_AUTH';
  await enrollAdmin(controller,adminOrigin,adminApi,admin);
  phase='FINANCE_AUTH';
  await customer.goto(webOrigin+'/#login');
  await signIn(customer,financeApi,credentials,profile);
  await customer.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();
  const customerDevice=profile==='mobile'?await observeMobileCustomer(customer):undefined;
  // Another page in this exact finance browser context, not a reused control
  // session or an injected cookie. The browser sends the real finance cookie.
  phase='FINANCE_ONLY_CONTROL';
  const scoped=await contain(fc,[adminOrigin,adminApi]);
  await financeRealmDenied(scoped,adminOrigin,adminApi);
  await scoped.close();
/** Real UI performs its initial neutral C04 acknowledgement before the task.
   * Start the measured DB snapshots only after that authenticated setup. */
  const readEffects=await installPublic10aReadEffectsObserver(releases.owner);
  await activateCustomer(customer.getByRole('link',{name:'Анализатор',exact:true}),profile);
  const filters=customer.getByRole('group',{name:'Общие фильтры',exact:true});
  await activateCustomer(filters.getByRole('button',{name:'Сбросить',exact:true}),profile);
  const question=customer.getByLabel('Ваш финансовый вопрос',{exact:true});
  await question.waitFor();
  phase='TURN';
  type Before=ReturnType<typeof beginLocalRecognitionHttpObservation>;
  type Active={payload:TurnPayload;finish:Awaited<Before>;effects:Awaited<ReturnType<typeof readEffects.begin>>};
  let pending:Active|undefined;
  let tasked=0,forbidden=0,requestError:string|undefined;
  customer.on('request',req=>{
   const u=new URL(req.url());
   if(u.origin===financeApi&&['/finance/analyzer-query','/finance/analyzer-propose','/finance/preview',
    '/finance/commit','/finance/edit','/finance/operation','/finance/analyzer-answer-rows'].includes(u.pathname))forbidden++;
  });
  await customer.route(financeApi+'/finance/analyzer-task',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   try{
    if(++tasked!==1)return fail('DUPLICATE_TASK');
    const payload=readPayload(route.request().postDataJSON(),row.expected.text,workspace.generation,1);
    const global=(await releases.owner.query('SELECT revision,snapshot,invalidated FROM finance.analyzer_globals WHERE user_id=$1 AND generation=$2',
     [financeActor,payload.generation])).rows[0];
    if(!global||global.invalidated||Number(global.revision)!==1||!isDeepStrictEqual(global.snapshot,{revision:1,filter:{},touched:{period:1,bank:1,accounts:1,categories:1,search:1}}))
     return fail('REAL_UI_NEUTRAL_CONTEXT');
    const effects=await readEffects.begin(financeActor,payload);
    pending={payload,effects,finish:await beginLocalRecognitionHttpObservation(releases.owner,financeActor,payload)};
    // Continue the original browser request with its original body and cookie.
    await route.continue();
   }catch(e){requestError=e instanceof Error&&/^PUBLIC_10A_BROWSER_[A-Z_]+$/u.test(e.message)?e.message:'PUBLIC_10A_BROWSER_BEFORE_OBSERVATION';await route.abort();}
  });
  // This is the real composer, not browserCall, injection or route.fulfill.
  const taskResponse=customer.waitForResponse(isReply(financeApi,'/finance/analyzer-task'));
  await question.fill(row.expected.text);
  await activateCustomer(customer.getByRole('button',{name:'Отправить вопрос',exact:true}),profile);
  const response=await taskResponse.catch(()=>{if(requestError)throw Error(requestError);return fail('TASK_RESPONSE_UNAVAILABLE');});
  const captured=pending as Active|undefined;
  if(requestError||!captured||response.status()!==200||attempts!==0)return fail('TURN_NETWORK');
  const received=await response.json();
  phase='DURABLE_PROOF';
  const completed=await captured.finish({statusCode:response.status(),json:()=>received},stages);
  const evidence=completed.evidence,payload=captured.payload;
  const signedAnswer=evidence.visibleResponse.body.answer;
  if(signedAnswer.computedAt!==evidence.request.clock||!Number.isFinite(Date.parse(evidence.request.clock)))
   return fail('SIGNED_CLOCK');
  const readOnlyAttestation=await captured.effects(evidence);
  if(!evidence.stageJournal.localRouteTrace||!evidence.semantic||!evidence.plan||!evidence.execution||
    gradePublic10aReadEffects({...evidence.effects,readOnlyAttestation},{...evidence,
     financialBeforeHash:completed.financialBeforeHash,financialAfterHash:completed.financialAfterHash})!=='PASS'||
    (await inspect())?.sealSha256!==workspace.sealSha256)return fail('DURABLE_EFFECTS');
  const original=recognitionLegacyAssertions(row,received);
  if(!original.length||original.some(c=>c.status!=='PASS'))return fail('ORIGINAL_ASSERTIONS');
  const db=await releases.owner.query(`SELECT q.request, s.receipt->'result' AS stored,
    date_trunc('hour',q.created_at) AS bucket,
    (SELECT count(*)::int FROM finance.analyzer_dependency WHERE (user_id,message_id)=(q.user_id,q.id)) AS transactions,
    (SELECT count(*)::int FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=(q.user_id,q.id)) AS statements,
    (SELECT count(*)::int FROM finance.analyzer_task_request) AS total
   FROM finance.analyzer_task_request q JOIN finance.assistant_run s ON (s.user_id,s.request_id)=(q.user_id,q.id)
   WHERE (q.user_id,q.id,q.chat_id,q.chat_epoch,q.generation)=($1,$2,$3,$4,$5)`,
   [financeActor,payload.id,payload.chatId,payload.chatEpoch,payload.generation]);
  const native=db.rows[0],stored=native?.stored;
  if(db.rows.length!==1||!native||native.total!==1||native.transactions!==0||native.statements!==0||
   !isDeepStrictEqual(stored?.reply,received)||
   !matchesRecognitionPublication(evidence.stageJournal.publication,{
    requestId:payload.id,requestFingerprint:sha('cashneuro-next-store/1\0'+stableJSON(native.request)),
    scope:{ownerId:financeActor,chatId:payload.chatId,chatEpoch:payload.chatEpoch,generation:payload.generation},
    sourceDigest:recognitionDigest(row.expected.text),basisDigest:evidence.plan.basisDigest,
    resultDigest:recognitionDigest(stored),planDigest:received.result.planDigest,
    dependencyDigest:recognitionDigest({transactions:[],statementFiles:[]}),
   },wrappingKey))return fail('SIGNED_PUBLICATION');
  phase='CUSTOMER_RENDER';
  // The new single-task workspace and exact persisted request above bind this
  // singleton. The original question is an assertion, not a row selector.
  const article=customer.getByRole('log',{name:'Сообщения диалога'}).getByRole('article');
  await expect(article).toHaveCount(1);
  await expect(article.getByText(row.expected.text,{exact:true})).toHaveCount(1);
  const calculation=verifiedPublic10aBrowserCalculation(evidence,validators,row.expected);
  if(!calculation||(calculation.kind==='cash_schedule')!==firstTurnOnly)return fail('UNVERIFIED_NATIVE_PROFILE');
  const scheduleRows=calculation.kind==='cash_schedule'&&'days'in calculation?calculation.days?.length??0:calculation.rows.length;
  await verifyNativeRendered(article,calculation,received.result.planDigest,profile);
  const userViewPrivacy=async()=>{
   const userDom=await article.textContent()??'';
   if([payload.id,payload.chatId,payload.chatEpoch,payload.generation,evidence.stageJournal.publication.mac,
    evidence.stageJournal.publication.resultDigest].some(v=>userDom.includes(v))||
    await customer.evaluate(()=>document.documentElement.scrollWidth>innerWidth))return fail('CUSTOMER_RENDER_PRIVACY');
  };
  await userViewPrivacy();

  phase='CUSTOMER_RELOAD';
  const reloadEffects=await readEffects.begin(financeActor,payload);
  const oldDocument=await customer.evaluate(()=>performance.timeOrigin);
  const reloadRequests=new WeakSet<Request>();
  let newDocument=false;
  customer.once('framenavigated',frame=>{if(frame===customer.mainFrame())newDocument=true;});
  customer.on('request',req=>{if(newDocument)reloadRequests.add(req);});
  const stateReply=isReply(financeApi,'/finance/analyzer-state');
  const rehydrated=customer.waitForResponse(r=>reloadRequests.has(r.request())&&stateReply(r));
  await customer.reload({waitUntil:'domcontentloaded'});
  const state=await rehydrated;
  const wire=await state.json();
  if(state.status()!==200||await customer.evaluate(()=>performance.timeOrigin)===oldDocument||
    !verifiedPublic10aBrowserReload(wire,payload,signedAnswer,received.result.asOfRevision))return fail('RELOAD_PUBLICATION');
  if(customerDevice&&!isDeepStrictEqual(customerDevice,await observeMobileCustomer(customer)))return fail('MOBILE_RELOAD_PROFILE');
  await verifyNativeRendered(article,calculation,received.result.planDigest,profile);
  await userViewPrivacy();
  const afterReload=await reloadEffects(evidence);
  if(gradePublic10aReadEffects({...evidence.effects,readOnlyAttestation:afterReload},{...evidence,
   financialBeforeHash:completed.financialBeforeHash,financialAfterHash:completed.financialAfterHash})!=='PASS')
   return fail('RELOAD_EFFECTS');

  phase='CONTROL_DOWNLOAD';
  const refreshed=controller.waitForResponse(isReply(adminApi,'/control/analyzer-diagnostics','GET'));
  await controller.getByRole('button',{name:'Обновить журнал',exact:true}).click();
  const journal=await refreshed;
  const apiProjection=await journal.json(),actualBucket=native.bucket.toISOString();
  if(journal.status()!==200||!verifiedSingleControlProjection(apiProjection,1,null,actualBucket))return fail('CONTROL_PROJECTION');
  const item=controller.locator('article').filter({hasText:'Сервер без модели'});
  await expect(item).toHaveCount(1);await expect(item).toContainText('Выполнен');
  await expect(item).toContainText('0 выз.');await expect(item).toContainText('0 ₽');
  const downloaded=controller.waitForEvent('download');
  await controller.getByRole('button',{name:'Скачать журнал JSON',exact:true}).click();
  const download=await downloaded;
  const where=await download.path();
  if(!where||!/^cashneuro-analyzer-\d{4}-\d{2}-\d{2}\.json$/u.test(download.suggestedFilename()))return fail('DOWNLOAD');
  const bytes=await readFile(where);
  if(!exactBrowserControlDownload(apiProjection,bytes,1,null,actualBucket))return fail('DOWNLOAD_BYTES');
  const privateMarkers=[credentials.email,credentials.password,admin.email,admin.password,financeActor,adminActor,
   payload.id,payload.chatId,payload.chatEpoch,payload.generation,payload.text,evidence.stageJournal.publication.mac,
   evidence.stageJournal.publication.resultDigest,received.result.planDigest];
  const controlVisible=await controller.locator('main').textContent()??'';
  if(privateMarkers.some(v=>bytes.includes(v)||controlVisible.includes(v))||forbidden||tasked!==1||attempts||browserErrors||
   !isDeepStrictEqual(exact,target()))return fail('FINAL_INVARIANT');
  return {version:'cashneuro-public-10a-browser-through/1',target:exact,caseId,turn:1,admission:'BLOCKED',presentation:'NOT_RUN',
   ...(firstTurnOnly?{scope:'first_turn_only',
    followUps:entry.turns.slice(1).map(t=>({turn:t.turn,status:'NOT_RUN'}))}:{}),
   paidCalls:0,oldChecks:original.length,verifiedNativeProfile:true,browser:{engine:'chromium',profile,...(customerDevice?{customerDevice}:{}),runtimeTaskCount:1,
    local:true,requestSigned:true,protectedEffects:'unchanged',nativeKind:calculation.kind,
    sameSignedAnswerAfterReload:true,clockMatchesSignedAnswer:true,chart:calculation.rows.length>=2?'verified':'required_absence_verified',
    ...(firstTurnOnly?{scheduleUnit:'day'}:{}),
    scheduleTable:scheduleRows>0?'verified':'required_absence_verified',scheduleRows},
   control:{authorizedBy:'password_and_totp',unauthenticatedDenied:true,passwordOnlyDenied:true,financeOnlyDenied:true,
    status:'completed',route:'server',calls:0,paidAtoms:'0',heldAtoms:'0',timingSamples:0,sanitizedDownload:true}};
 }catch(error){
  if(error instanceof Error&&/^PUBLIC_10A_BROWSER_[A-Z_]+$/u.test(error.message))throw error;
  return fail(phase+'_FAILED');
 }finally{
  let cleanupFailed=false;
  for(const dispose of close)try{await dispose();}catch{cleanupFailed=true;}
  if(cleanupFailed)fail('CLEANUP');
 }
}
try{
 const [publicDir,outputDir,caseId,profile='desktop',...tail]=process.argv.slice(2);
 const firstTurnOnly=tail.length===1&&tail[0]==='--first-turn-only';
 if(!publicDir||!outputDir||!caseId||(tail.length&&!firstTurnOnly)||(profile!=='desktop'&&profile!=='mobile'))fail('USAGE');
 console.log(JSON.stringify(await run(publicDir!,outputDir!,caseId!,profile as PublicBrowserThroughProfile,firstTurnOnly),null,2));
}catch(error){
 const reason=error instanceof Error&&/^PUBLIC_10A_BROWSER_[A-Z_]+$/u.test(error.message)?error.message:'PUBLIC_10A_BROWSER_FAILED';
 console.error(JSON.stringify({version:'cashneuro-public-10a-runtime/1',admission:'BLOCKED',reason}));process.exitCode=1;
}
