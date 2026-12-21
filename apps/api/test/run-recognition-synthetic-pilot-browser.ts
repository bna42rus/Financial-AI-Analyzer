/** Offline compiled UI -> same IPv4 loopback -> stock Fin API -> native
 * candidate -> disposable PostgreSQL. No grading or deployment authority. */
import {randomBytes,randomUUID} from 'node:crypto';
import {get} from 'node:http';
import {isAbsolute} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {chromium,devices,expect} from '@playwright/test';
import type {Page,Response} from '@playwright/test';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {recognitionSyntheticCandidateVersion} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {readSyntheticCandidateSettings,syntheticCandidateNamespace} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {inspectInstalledSyntheticRecognitionPilotArtifact,issueInstalledSyntheticRecognitionPilotPermit,retireInstalledSyntheticRecognitionPilotPermit,type InstalledSyntheticRecognitionPilotPermit} from '../src/analyzer-recognition-installed-pilot-authority.ts';
import {launchInstalledSyntheticRecognitionPilot} from '../src/analyzer-recognition-installed-pilot.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {isolatedSyntheticCreditPostgres,seedSyntheticCreditActor,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {inspectPilotBrowserDistribution,openPilotBrowserSocket,pilotLoopbackOrigin,pilotSha256} from './recognition-synthetic-pilot-browser-socket.ts';

type Body={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const task='/finance/analyzer-task',state='/finance/analyzer-state';
const creditPrompt='Покажи выплаты по кредиту за октябрь 2026';
const savedUnavailable='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';
const legacyPaths=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);
const norm=(s:string)=>s.replace(/\s+/gu,' ').trim();
function need(v:unknown,code:string):asserts v{if(!v)throw Error('PILOT_BROWSER_'+code);}
let phase='ARGUMENTS';
let safeLocalPaths:()=>string[]=()=>[];
let comparisonWitness:unknown;
async function denied(probe:()=>Promise<unknown>,reason:RegExp,code:string){
 try{await probe();}catch(e){if(e instanceof Error&&reason.test(e.message))return;throw e;}
 need(false,code);
}
const originResponse=(origin:string,path:string,method='POST')=>(r:Response)=>r.request().method()===method&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
async function post(page:Page,path:string,body:object){
 return page.evaluate(async({path,body})=>{
  const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  return {status:r.status,body:await r.json(),cache:r.headers.get('cache-control')};
 },{path,body});
}
function loopbackListenerClosed(port:number):Promise<boolean>{
 return new Promise(resolve=>{
  const r=get({host:'127.0.0.1',port,path:'/health',agent:false,timeout:1400},reply=>{reply.resume();resolve(false);});
  r.once('timeout',()=>{resolve(false);r.destroy();});
  r.once('error',(e:NodeJS.ErrnoException)=>resolve(e.code==='ECONNREFUSED'));
 });
}
function refused(r:Awaited<ReturnType<typeof post>>,statuses:readonly number[],path:string){
 need(statuses.includes(r.status)&&r.cache==='no-store'&&r.body?.code&&['answer','result','chats'].every(k=>!Object.hasOwn(r.body,k)),path);
}

async function run([revision,dist,portArg,viewport='desktop',pgProfile='diagnostic',...rest]:string[]){
 need(revision&&/^[a-f0-9]{40}$/u.test(revision)&&dist&&/^39\d{3}$/u.test(portArg??'')&&!rest.length&&
  ['desktop','touch'].includes(viewport)&&(pgProfile==='diagnostic'||pgProfile==='scram-wave'),'ARGUMENTS_DENIED');
 const port=Number(portArg),origin=pilotLoopbackOrigin(port);
 const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 need(exe&&isAbsolute(exe),'VETTED_LOCAL_CHROMIUM_REQUIRED');
 phase='EXACT_BUILD';
 const pilot=await inspectInstalledSyntheticRecognitionPilotArtifact(),artifact=pilot.artifact;need(artifact.revision===revision,'WRONG_CHECKOUT');
 const compiled=await inspectPilotBrowserDistribution(dist,artifact.revision,origin);
 phase='DISPOSABLE_PG';
 await isolatedSyntheticCreditPostgres(pgProfile);
 const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 let app:Awaited<ReturnType<typeof createServer>>|undefined;
 let permit:InstalledSyntheticRecognitionPilotPermit|undefined;
 let installed:Awaited<ReturnType<typeof launchInstalledSyntheticRecognitionPilot>>|undefined;
 try{
  const owner=await seedSyntheticCreditActor(pg),other=await seedSyntheticCreditActor(pg);
  need(owner.id!==other.id&&owner.dataset.identities.every(a=>other.dataset.identities.every(b=>a.transactionId!==b.transactionId)), 'SYNTHETIC_OWNERS_NOT_DISTINCT');
  const backendPort=port===39999?port-1:port+1,backend=pilotLoopbackOrigin(backendPort);
  const cfg:Config={profile:'finance',pool:pg.finance,baseURL:backend,origin,authSecret:randomBytes(32).toString('hex'),wrappingKey:randomBytes(32),environment:'test'};
  const socket=await openPilotBrowserSocket(port,backendPort,compiled);safeLocalPaths=socket.deniedPaths;close.unshift(()=>socket.close());
  const startStock=async()=>{app=await createServer(cfg);need(await app.fastify.listen({host:'127.0.0.1',port:backendPort})===backend,'ACTUAL_STOCK_LISTENER_REQUIRED');socket.activate();};
  const stopApp=async()=>{socket.disable();const live=app,pilot=installed;app=undefined;installed=undefined;if(pilot)await pilot.close();if(live)await live.close();};
  close.unshift(stopApp);
  close.unshift(async()=>{if(permit)retireInstalledSyntheticRecognitionPilotPermit(permit);});
  phase='COMPILED_BROWSER_STOCK_OFF';
  await startStock();
  const browser=await chromium.launch({executablePath:exe,args:['--disable-dev-shm-usage']});close.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[viewport==='touch'?'iPhone 13':'Desktop Chrome']!;
  const observed={pageErrors:0,externalRequests:0,legacyWidgetEscapes:0,pilotSubmissions:0,entryResponses:0};
  let phasePilot=false;
  const pageFor=async(actor:typeof owner)=>{
   const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await context.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.fallback();observed.externalRequests++;return r.abort();});
   const page=await context.newPage();page.setDefaultTimeout(20000);
   page.on('pageerror',()=>observed.pageErrors++);
   page.on('request',req=>{const url=new URL(req.url());if(phasePilot&&url.origin===origin&&legacyPaths.has(url.pathname))observed.legacyWidgetEscapes++;});
   const entry=page.waitForResponse(originResponse(origin,'/'+compiled.entry,'GET'));
   await page.goto(origin+'/#login',{waitUntil:'domcontentloaded'});
   const js=await entry;need(js.status()===200&&pilotSha256(await js.body())===compiled.entrySha256,'ACTUAL_COMPILED_ENTRY_MISMATCH');observed.entryResponses++;
   const reply=page.waitForResponse(originResponse(origin,'/auth/sign-in/email'));
   await page.getByLabel('Почта',{exact:true}).fill(actor.email);await page.getByLabel('Пароль',{exact:true}).fill(actor.password);
   await page.getByRole('button',{name:'Войти',exact:true}).click();need((await reply).status()===200,'REAL_SIGN_IN_FAILED');
   await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();return page;
  };
  const page=await pageFor(owner),outsider=await pageFor(other);
  const stockBook=await post(page,state,{});need(stockBook.status===200&&stockBook.body.taskProtocol===undefined,'STOCK_MODE_MUST_NOT_HAVE_CANDIDATE_PROTOCOL');
  const stockHealth=await page.request.get(origin+'/health');need(stockHealth.status()===200,'STOCK_APP_HEALTH_REQUIRED');
  const unopened={id:randomUUID(),chatId:randomUUID(),chatEpoch:randomUUID(),generation:owner.owner.generation,globalRevision:0,text:creditPrompt};
  refused(await post(page,task,unopened),[503],'STOCK_TASK_NOT_OFF');
  phase='NEGATIVE_STARTUP_PINS';
  const settings={version:recognitionSyntheticCandidateVersion,policy:'synthetic_approved_s_c_credit_only',modelPolicy:'disabled',
   artifact,database:owner.database,owner:owner.owner,dataset:owner.dataset,permitId:randomUUID(),validUntilMs:Date.now()+240000};
  // Valid-looking alternate database pin, with the same already authenticated
  // disposable real pool. No connection to a different or production database.
  const wrongDb=owner.database.name.replace(/[a-f0-9]$/u,m=>m==='0'?'1':'0');
  const issue=(overrides:object={},entry=pilot.entrySha256)=>issueInstalledSyntheticRecognitionPilotPermit(cfg,{...settings,permitId:randomUUID(),...overrides},entry);
  need(await issue({artifact:{...artifact,revision:'0'.repeat(40)}})===null,'WRONG_SHA_ACCEPTED');
  need(await issue({},'0'.repeat(64))===null,'WRONG_LAUNCHER_ENTRY_ACCEPTED');
  need(await issue({database:{...owner.database,name:wrongDb}})===null,'WRONG_DB_ACCEPTED');
  need(await issue({validUntilMs:Date.now()-1})===null,'EXPIRED_PERMIT_ACCEPTED');
  const copiedConfigPermit=await issue();need(copiedConfigPermit,'COPY_CONTROL_PERMIT_REQUIRED');
  await denied(()=>launchInstalledSyntheticRecognitionPilot({...cfg},copiedConfigPermit),/INSTALLED_SYNTHETIC_PILOT_DENIED/u,'COPIED_CONFIG_ACCEPTED');
  retireInstalledSyntheticRecognitionPilotPermit(copiedConfigPermit);
  const noTestPath=await page.request.post(origin+'/__test/cashneuro/budgeted-analyzer',{headers:{origin},data:unopened});
  need(noTestPath.status()===404&&(await page.request.get(origin+'/health')).status()===200,'DENIED_STARTUP_OR_TEST_PATH_AFFECTED_STOCK');
  await stopApp();
  phase='ACTIVATE_TEST_ONLY_NO_MODEL';
  permit=await issueInstalledSyntheticRecognitionPilotPermit(cfg,settings,pilot.entrySha256)??undefined;
  need(permit,'ACTUAL_INSTALLED_PERMIT_REQUIRED');
  const binding={deterministicRecognition:recognitionSyntheticCandidateVersion,candidateNamespace:syntheticCandidateNamespace(readSyntheticCandidateSettings(settings))} as const;
  installed=await launchInstalledSyntheticRecognitionPilot(cfg,permit);
  need(installed.address===backend,'ACTUAL_CANDIDATE_LISTENER_REQUIRED');socket.activate();
  const consumed=permit;await denied(()=>launchInstalledSyntheticRecognitionPilot(cfg,consumed),/INSTALLED_SYNTHETIC_PILOT_DENIED/u,'DUPLICATE_LAUNCH_NOT_DENIED');
  need((await page.request.get(origin+'/health')).status()===200,'DUPLICATE_LAUNCH_MUST_NOT_ABORT_FIRST');
  const noScriptedRuntime=await page.request.post(backend+'/__test/cashneuro/budgeted-analyzer',{headers:{origin},data:unopened});
  need(noScriptedRuntime.status()===404&&!(await noScriptedRuntime.json()).answer,'INSTALLED_PILOT_MUST_NOT_MOUNT_SCRIPTED_MODEL_FIXTURE');
  phasePilot=true;phase='STANDARD_UI_SETTINGS_AND_FILTERS';
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  phase='SETTINGS_INTERFACE_TAB';
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  phase='SETTINGS_PERIOD_PICKER';
  await page.getByLabel('Период по умолчанию',{exact:true}).click();
  const picker=page.locator('[data-choice-picker]');await expect(picker).toBeVisible();
  await picker.locator('[data-choice-option="all"]').click();
  phase='SETTINGS_APPLY_NEUTRAL_PERIOD';
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  phase='ANALYZER_OPEN_AND_RESET_FILTERS';
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const protectedBefore=await syntheticCreditProtectedState(pg,'browser-neutral-context');
  phase='ACTUAL_COMPILED_PILOT_SUBMIT';
  const input=page.getByLabel('Ваш финансовый вопрос',{exact:true}),send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
  await input.fill(creditPrompt);await expect(send).toBeEnabled();
  const [http]=await Promise.all([page.waitForResponse(originResponse(origin,task)),send.click()]);
  const body=http.request().postDataJSON() as Body,reply=await http.json() as NextRecognitionPublicationReply;
  observed.pilotSubmissions++;
  need(same(Object.keys(body).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&body.text===creditPrompt&&body.generation===owner.owner.generation&&
   Number.isSafeInteger(body.globalRevision)&&http.status()===200&&(await http.headerValue('cache-control'))==='no-store'&&reply.id===body.id&&
   reply.result.status==='partial'&&reply.result.understandingCalls===0&&reply.result.replayed===false&&reply.answer.query?.metric==='loan_payments'&&
   reply.answer.analysis?.value==='4000000'&&reply.answer.analysis.count===2,'LOCAL_PARTIAL_RESULT_NOT_BOUND');
  const article=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  await expect(article).toHaveCount(1);
  const rendered=article.getByText(reply.answer.text,{exact:true});await expect(rendered).toBeVisible();
  need(/(?:^|\D)40[ \u00a0\u202f]?000(?:,00)?[ \u00a0\u202f]*₽/u.test(await rendered.innerText())&&/полнота выписок не подтверждена/iu.test(await rendered.innerText()),
   'VISIBLE_RESULT_MUST_STATE_UNCONFIRMED_COVERAGE');
  phase='INDEPENDENT_NATIVE_C10_AND_REAL_RELOAD';
  const scope={ownerId:owner.id,chatId:body.chatId,chatEpoch:body.chatEpoch,generation:body.generation};
  const head=await withinSyntheticCreditActor(pg,owner.id,async db=>{
   const head=await readCandidateDialogueHead(db,scope);need(head&&head.head===body.id,'SIGNED_HEAD_REQUIRED');
   const reader=recognitionPublicationReader(scope,cfg.wrappingKey,undefined,undefined,undefined,true,true,true,undefined,undefined,true,binding);
   const proof=await reader.readPublicationHead(db,head);need(proof&&same(proof.stored.reply,reply)&&!proof.callState&&
    proof.recordedSourceDigest===recognitionDigest(body.text),'SIGNED_BYTE_REPLY_INVALID');
   await reader.guardGlobal(db,proof.expected,proof.inputGlobal);
   const deps=(await db.query<{id:string}>('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[owner.id,body.id])).rows.map(d=>d.id);
   need(same(deps,owner.dataset.identities.map(i=>i.transactionId).sort())&&
    (await db.query('SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[owner.id,body.id])).rowCount===0,'SIGNED_OBSERVED_SOURCES_ONLY');
   return head;
  });
  const current=(value:Awaited<ReturnType<typeof post>>['body'])=>value?.chats?.find((c:{id:string})=>c.id===body.chatId)?.messages?.find((m:{id:string})=>m.id===body.id);
  const priorDocument=await page.evaluate(()=>performance.timeOrigin),newState=page.waitForResponse(originResponse(origin,state));
  await page.reload({waitUntil:'domcontentloaded'});
  const open=await newState,book=await open.json(),opened=current(book);
  const originalChatTitle=book?.chats?.find((c:{id:string})=>c.id===body.chatId)?.title as unknown;
  need(open.status()===200&&typeof originalChatTitle==='string'&&originalChatTitle.length>0&&await page.evaluate(()=>performance.timeOrigin)!==priorDocument&&
   opened?.recognitionDisplay?.kind==='current_verified'&&same(opened.answer,reply.answer),'FRESH_CURRENT_TRANSCRIPT_REQUIRED');
  await expect(article.getByText(reply.answer.text,{exact:true})).toBeVisible();
  const replay=await post(page,task,body);
  need(replay.status===200&&replay.body.result?.replayed===true&&replay.body.result.understandingCalls===0&&same(replay.body.answer,reply.answer),'SAME_ID_NOT_IDEMPOTENT');
  phase='OWNER_EPOCH_NO_MODEL_NO_PRIVATE_SCOPE';
  refused(await post(outsider,task,body),[403],'FOREIGN_TASK_NOT_DENIED');
  refused(await post(outsider,state,{chatId:body.chatId}),[403],'FOREIGN_STATE_NOT_DENIED');
  const wrongEpoch={...body,id:randomUUID(),chatEpoch:randomUUID()};
  refused(await post(page,task,wrongEpoch),[403,404,409],'WRONG_EPOCH_NOT_DENIED');
  const legacy=await page.request.post(origin+'/finance/analyzer-query',{headers:{origin},data:{...body,id:randomUUID()}});
  const legacyBody=await legacy.json();need(legacy.status()===503&&legacyBody.code==='AI_UNAVAILABLE'&&!legacyBody.answer,'CANDIDATE_LEGACY_FALLBACK_NOT_CLOSED');
  const create=await post(page,'/finance/analyzer-chat',{id:randomUUID(),create:true});
  need(create.status===200&&create.body.id!==body.chatId&&create.body.chatEpoch,'SECOND_CHAT_REQUIRED');
  const incomparable=await post(page,task,{...body,id:randomUUID(),chatId:create.body.id,chatEpoch:create.body.chatEpoch,text:'Покажи выплаты по кредиту за ноябрь 2026'});
  need(incomparable.status===200&&incomparable.body.result?.status==='unavailable'&&incomparable.body.result?.understandingCalls===0&&
   !incomparable.body.answer?.analysis&&!/[0-9]\s*₽/u.test(norm(incomparable.body.answer?.text??'')),'UNCERTIFIED_WINDOW_MUST_NOT_BE_ZERO');
  // Do not mistake authored S-C fixture authority for the separate private
  // D56/57 comparison profile or for a complete certified expense statement.
  const comparisonChat=await post(page,'/finance/analyzer-chat',{id:randomUUID(),create:true});
  need(comparisonChat.status===200&&comparisonChat.body.chatEpoch,'COMPARISON_CONTROL_CHAT_REQUIRED');
  const held=await post(page,task,{...body,id:randomUUID(),chatId:comparisonChat.body.id,chatEpoch:comparisonChat.body.chatEpoch,
   text:'Сравни расходы по счетам «Учебный кредит 1» и «Учебный кредит 2» за октябрь 2026 года.'});
  comparisonWitness={http:held.status,status:held.body.result?.status??null,mode:held.body.answer?.mode??null,
   notice:held.body.answer?.notice?.code??null,plan:!!held.body.result?.planDigest,hasAmount:/[0-9]\s*₽/u.test(norm(held.body.answer?.text??'')),
   hasAnalysis:!!held.body.answer?.analysis,hasReport:!!held.body.answer?.report,hasOutput:!!held.body.result?.outcome,
   understandingCalls:held.body.result?.understandingCalls??null};
  // The actual incumbent returns a truthful planless unavailable answer on
  // this unsupported comparison. HTTP 200 alone proves nothing about support.
  need(held.status===200&&same(comparisonWitness,{http:200,status:'planless',mode:'unavailable',notice:null,plan:false,
   hasAmount:false,hasAnalysis:false,hasReport:false,hasOutput:false,understandingCalls:0})&&held.body.answer.text.trim().length>0,
   'UNAPPROVED_COMPARISON_CANNOT_COMPUTE');
  const journal=async()=>recognitionDigest((await pg.owner.query(`SELECT to_jsonb(q) AS claim,to_jsonb(a) AS run,to_jsonb(m) AS message,
    (SELECT jsonb_agg(d.transaction_id ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=q.user_id AND d.message_id=q.id) AS source
    FROM finance.analyzer_task_request q JOIN finance.assistant_run a ON (a.user_id,a.request_id)=(q.user_id,q.id)
    JOIN finance.analyzer_message m ON (m.user_id,m.id)=(q.user_id,q.id) WHERE q.user_id=$1 AND q.id=$2`,[owner.id,body.id])).rows);
  const committed=await journal();need(committed!==recognitionDigest([]),'SAVED_C10_REQUIRED');
  phase='RETIRE_PILOT_NO_DISCLOSURE';
  retireInstalledSyntheticRecognitionPilotPermit(permit);
  const late={...body,id:randomUUID()};
  refused(await post(page,task,late),[503],'RETIRED_NEW_TASK_NOT_DENIED');
  refused(await post(page,task,body),[503],'RETIRED_SAME_ID_NOT_DENIED');
  refused(await post(page,state,{chatId:body.chatId}),[503],'RETIRED_TRANSCRIPT_NOT_DENIED');
  need(await issueInstalledSyntheticRecognitionPilotPermit(cfg,settings,pilot.entrySha256)===null,'REISSUED_PERMIT_ACCEPTED');
  const retired=permit;await denied(()=>launchInstalledSyntheticRecognitionPilot(cfg,retired),/INSTALLED_SYNTHETIC_PILOT_DENIED/u,'REUSED_PERMIT_ACCEPTED');
  phase='ORDINARY_ROLLBACK_SAME_ORIGIN';
  await stopApp();const closedHealth=await loopbackListenerClosed(backendPort);
  need(closedHealth,'RETIRE_MUST_CLOSE_REAL_LISTENER');phasePilot=false;await startStock();
  refused(await post(page,task,body),[503],'ORDINARY_ROLLBACK_REPLAY_NOT_DENIED');
  const rolled=page.waitForResponse(originResponse(origin,state));await page.reload({waitUntil:'domcontentloaded'});
  const ordinary=await rolled,ordinaryBook=await ordinary.json();
  need(ordinary.status()===200&&ordinaryBook.taskProtocol===undefined,'ROLLBACK_PROJECTION_MUST_BE_ORDINARY');
  const scopedOrdinary=await post(page,state,{chatId:body.chatId}),shown=current(scopedOrdinary.body);
  need(scopedOrdinary.status===200&&shown?.recognitionDisplay?.kind==='historical_unavailable'&&same(shown.answer,
   {text:savedUnavailable,mode:'unavailable',registryVersion:reply.answer.registryVersion}),'ROLLBACK_TRANSCRIPT_UNREDACTED');
  // Direct controls may have created newer chats. Reopen the original through
  // the actual history control instead of assuming it is still default.
  const savedNotice=article.getByText(savedUnavailable,{exact:true});
  if(!await savedNotice.isVisible()){
   let saved=page.getByRole('complementary',{name:'История диалогов'}).getByRole('button',{name:originalChatTitle,exact:true});
   if(!await saved.isVisible()){
    await page.getByRole('region',{name:'Финансовый диалог'}).getByRole('button',{name:'Диалоги',exact:true}).click();
    saved=page.getByRole('dialog',{name:'Диалоги',exact:true}).getByRole('button',{name:originalChatTitle,exact:true});
   }
   await saved.click();
  }
  await expect(savedNotice).toBeVisible();
  await expect(article.getByText(reply.answer.text,{exact:true})).toHaveCount(0);
  need((await page.request.get(origin+'/health')).status()===200&&await journal()===committed&&same(await withinSyntheticCreditActor(pg,owner.id,db=>readCandidateDialogueHead(db,scope)),head)&&
   (await pg.owner.query('SELECT 1 FROM finance.analyzer_task_request WHERE user_id=$1 AND id=ANY($2::uuid[])',[owner.id,[late.id,wrongEpoch.id,unopened.id]])).rowCount===0,'ROLLBACK_MUST_NOT_TOUCH_RECEIPT_OR_ALLOW_WRITE');
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   need((await pg.owner.query('SELECT 1 FROM '+name+' LIMIT 1')).rowCount===0,'NO_COMMERCE_OR_PROVIDER_ROWS');
  need(observed.entryResponses===2&&observed.pilotSubmissions===1&&observed.pageErrors===0&&observed.externalRequests===0&&observed.legacyWidgetEscapes===0&&
   await syntheticCreditProtectedState(pg,'browser-neutral-context')===protectedBefore&&same(await inspectInstalledSyntheticRecognitionPilotArtifact(),pilot),'ISOLATION_AND_EFFECTS_NOT_INTACT');
  return {version:'cashneuro-synthetic-no-model-pilot-compiled-smoke/1',target:artifact,origin,viewport,
   browser:browser.version(),artifact:{entry:compiled.entry,entrySha256:compiled.entrySha256,inventorySha256:compiled.digest,assets:compiled.assetCount,launcherSha256:pilot.entrySha256},
   observed,stockDefaultOff:true,activeSameIdAndColdDocument:true,syntheticObservedSources:2,scope:'S-C_OBSERVATIONS_ONLY',otherProfileComparisonHeld:comparisonWitness,scriptedModelEndpointUnmapped:true,money:'40000.00 RUB partial',
   foreignOwnerDenied:true,wrongEpochDenied:true,wrongDatabaseAndShaDenied:true,wrongLauncherEntryDenied:true,copiedConfigDenied:true,expiredPermitDenied:true,rollback:{disabled:true,actualListenerClosed:true,stockHealthy:true,receiptPreserved:true,ordinaryAnswerRedacted:true},
   providerCalls:0,paidCalls:0,network:'FIXED_BROWSER_ORIGIN_RELAY_TO_BOUND_IPV4_LOOPBACK_API',unroutedLocalPaths:socket.deniedPaths(),staging:'NOT_DEPLOYED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED'} as const;
 }finally{
  let errors=0;
  for(const wait of close)try{await wait();}catch{errors++;}
  need(errors===0,'DISPOSABLE_CLEANUP_FAILED');
 }
}
try{console.log(JSON.stringify(await run(process.argv.slice(2)),null,2));}
catch(e){const code=e instanceof Error?e.message:'';console.error(JSON.stringify({version:'cashneuro-synthetic-no-model-pilot-compiled-smoke/1',phase,status:'UNAVAILABLE',
 reason:/^[A-Z_]{1,120}$/u.test(code)?code:e instanceof Error?e.name:'Error',unroutedLocalPaths:safeLocalPaths(),...(comparisonWitness?{comparisonWitness}:{}),staging:'NOT_DEPLOYED'}));process.exitCode=1;}
