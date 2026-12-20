/** Actual Chromium + connected UI + localhost application socket + signed
 * C10 + disposable PG18. No HTTP fulfillment/mocked model or T8 verdict. */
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
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import type {RecognitionCheckpoint} from '../src/analyzer-recognition-read-contract.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {issueSyntheticRecognitionCandidateRuntime,recognitionDeterministicRequestBinding,recognitionSyntheticCandidateVersion,retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {readSyntheticCreditCohorts,scoreSyntheticCreditTurn} from './recognition-synthetic-credit-cohort.ts';
import type {CreditPublicTurn} from './recognition-synthetic-credit-cohort.ts';
import {isolatedSyntheticCreditPostgres,seedSyntheticCreditActor,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const host='127.0.0.1',base='SYNTHETIC_CREDIT_BROWSER_';
const task='/finance/analyzer-task',state='/finance/analyzer-state';
const norm=(s:string)=>s.replace(/\s+/gu,' ').trim();
const amount=(minor:string)=>new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(minor)/100)+' ₽';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const exactSha=/^[a-f0-9]{40}$/u;
let phase='ARGUMENTS',controlEvidence:unknown;
function need(v:unknown,code:string):asserts v{if(!v)throw Error(base+code);}
const replyAt=(api:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&new URL(r.url()).origin===api&&new URL(r.url()).pathname===path;
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const noLegacy=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);
type Payload={id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string};
const fixtureId='credit-ledger-accounting-modes';
const disclaimer='Полнота выписок не подтверждена; неизвестный состав платежей не восстановлен.';
const missing='Не могу сравнить режимы: за этот период нет подтверждённых наблюдаемых кредитных платежей.';
const savedUnavailable='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';
type Expected=Readonly<{labels:readonly number[];payment?:string;economic?:string;difference?:string;principal?:string;bank?:'tbank';range?:readonly [string,string]}>;
const expected:readonly Expected[]=[
 {labels:[1,2],payment:'4000000',economic:'1000000',difference:'3000000',principal:'3000000'},
 {labels:[1],payment:'2000000',economic:'500000',difference:'1500000',principal:'1500000',bank:'tbank'},
 {labels:[1,2],payment:'4000000',economic:'1000000',difference:'3000000',principal:'3000000'},
 {labels:[]},
 {labels:[1,2],payment:'4000000',economic:'1000000',difference:'3000000',principal:'3000000',range:['2026-10-10','2026-10-10']},
];
async function hasExactPresentation(article:Locator,answer:NextRecognitionPublicationReply,oracle:Expected,hidden:readonly string[]){
 // Test the actual rendered paragraph and controls rather than deriving a
 // picture from the backend fixture or counting a hidden/offscreen string.
 await expect(article).toHaveCount(1);await expect(article).toBeVisible();
 const paragraph=article.getByText(answer.answer.text,{exact:true});await expect(paragraph).toBeVisible();
 const ariaText=norm(await paragraph.textContent()??'');
 need(ariaText===norm(answer.answer.text)&&hidden.every(x=>!ariaText.includes(x)),'EXACT_VISIBLE_TEXT_WITHOUT_INTERNAL_VALUES');
 if(oracle.payment){
  need(answer.result.status==='partial'&&answer.answer.mode==='deterministic'&&ariaText.includes(disclaimer)&&!ariaText.includes('сверены пустые выписки')&&
   ariaText.includes('Кредитные платежи в выбранной области: '+norm(amount(oracle.payment)))&&
   ariaText.includes('Расходы в экономическом режиме: '+norm(amount(oracle.economic!)))&&
   ariaText.includes('Разница расходов: '+norm(amount(oracle.difference!)))&&
   ariaText.includes('Размеченное тело кредита: '+norm(amount(oracle.principal!)))&&
   (oracle.bank?ariaText.includes('Банк: Т-Банк.'):!ariaText.includes('Банк:')),'PARTIAL_NOT_CERTIFIED_TOTAL');
 }else{
  need(answer.result.status==='unavailable'&&answer.answer.mode==='unavailable'&&ariaText===missing&&!/[0-9]\s*₽/u.test(ariaText)&&
   !ariaText.includes('сверены')&&!Object.hasOwn(answer.answer,'analysis'),'MISSING_WINDOW_IS_NOT_CERTIFIED_ZERO');
 }
 await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
 await expect(article.getByRole('img')).toHaveCount(0);await expect(article.getByRole('table')).toHaveCount(0);
}
function proofAmounts(value:unknown,oracle:Expected){
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const f=value as Record<string,unknown>;
 const [from,through]=oracle.range??['2026-10-01','2026-10-31'];
 return f.from===from&&f.through===through&&f.payments===oracle.payment&&f.cashflow===oracle.payment&&f.economic===oracle.economic&&f.difference===oracle.difference&&
  f.principal===oracle.principal&&f.paymentCount===oracle.labels.length&&f.unresolved==='0';
}
async function bootVite(api:string,cache:string){
 const webPath=new URL('../../web/package.json',import.meta.url),appDir=fileURLToPath(new URL('.',webPath));
 type Front={listen():Promise<unknown>;resolvedUrls:{local:string[]}|null;close():Promise<void>};
 const {createServer:createVite}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as {createServer(config:unknown):Promise<Front>};
 return createVite({root:appDir,configFile:join(appDir,'vite.config.ts'),mode:'test',envDir:false,
  cacheDir:cache,logLevel:'silent',server:{host,port:0,strictPort:true,hmr:false},define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
}
async function main([rev,mode='desktop',...extras]:string[]){
 need(rev&&exactSha.test(rev)&&(mode==='desktop'||mode==='mobile')&&!extras.length,'USAGE');
 const artifact=await inspectSyntheticCandidateArtifact();need(artifact.revision===rev,'EXACT_TARGET');
 const [fixture]=await readSyntheticCreditCohorts(['accounting-modes']);
 const dialogue=fixture?.scenarios.find(s=>s.id==='loan-modes-conversational'),boundary=fixture?.scenarios.find(s=>s.id==='loan-modes-boundary'),
  structural=fixture?.scenarios.find(s=>s.id==='loan-modes-structural');
 need(fixture?.id===fixtureId&&dialogue?.turns.length===3&&boundary?.turns.length===1&&structural?.turns.length===1,'ORIGINAL_COHORT_PIN');
 const exe=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;need(exe&&isAbsolute(exe),'VETTED_LOCAL_CHROMIUM_REQUIRED');
 phase='POSTGRES';await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 try{
  phase='SYNTHETIC_ACTORS';
  const actor=await seedSyntheticCreditActor(pg),other=await seedSyntheticCreditActor(pg);
  need(actor.dataset.identities.every(a=>other.dataset.identities.every(b=>a.transactionId!==b.transactionId&&a.observationId!==b.observationId)),'SYNTHETIC_OWNER_ISOLATION');
  phase='LOCAL_SOCKET_AND_UI';
  const cache=await mkdtemp(join(tmpdir(),'cn-credit-browser-vite-'));close.unshift(()=>rm(cache,{recursive:true,force:true}));
  let app:Awaited<ReturnType<typeof createServer>>|undefined;
  const listener=createListener((req,res)=>{if(!app){res.statusCode=503;res.end();return;}app.fastify.routing(req,res);});
  listener.listen(0,host);await once(listener,'listening');close.unshift(()=>new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok())));
  const addr=listener.address();need(addr&&typeof addr==='object'&&addr.address===host,'FASTIFY_LOOPBACK');
  const api='http://'+host+':'+addr.port,vite=await bootVite(api,cache);close.unshift(()=>vite.close());await vite.listen();
  const front=new URL(vite.resolvedUrls?.local[0]??'');need(front.protocol==='http:'&&front.hostname===host&&front.port&&front.origin!==api,'VITE_LOOPBACK');
  const cfg:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:front.origin,authSecret:randomBytes(32).toString('hex'),wrappingKey:randomBytes(32),environment:'test'};
  const runtime=await issueSyntheticRecognitionCandidateRuntime(cfg,{version:recognitionSyntheticCandidateVersion,policy:'synthetic_approved_s_c_credit_only',
   modelPolicy:'disabled',artifact,database:actor.database,owner:actor.owner,dataset:actor.dataset,permitId:randomUUID(),validUntilMs:Date.now()+240000});
  close.unshift(async()=>retireRecognitionDeterministicRuntime(runtime));
  const binding=recognitionDeterministicRequestBinding(runtime);
  app=await createServer(cfg,undefined,runtime);const running=app;close.unshift(()=>running.close());await app.fastify.ready();
  phase='REAL_BROWSER_SIGN_IN';
  const browser=await chromium.launch({executablePath:exe,args:['--disable-dev-shm-usage']});close.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[mode==='mobile'?'iPhone 13':'Desktop Chrome']!;
  let errors=0,unexpectedOrigin=0,legacyEscape=0,taskPosts=0,reloads=0,neutralPreparations=0,unsafePreparation=0;
  async function pageFor(principal:typeof actor){
   const context=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await context.route('**/*',r=>{if([api,front.origin].includes(new URL(r.request().url()).origin))return r.fallback();unexpectedOrigin++;return r.abort();});
   const page=await context.newPage();page.setDefaultTimeout(25000);page.on('pageerror',()=>errors++);
   await page.goto(front.origin+'/#login');const received=page.waitForResponse(replyAt(api,'/auth/sign-in/email'));
   await page.getByLabel('Почта',{exact:true}).fill(principal.email);await page.getByLabel('Пароль',{exact:true}).fill(principal.password);
   await page.getByRole('button',{name:'Войти',exact:true}).click();need((await received).status()===200,'REAL_SIGN_IN');
   await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();return page;
  }
  const page=await pageFor(actor),outsider=await pageFor(other);
  phase='NEUTRAL_USER_FILTER_PREPARATION';
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  // Keep the actual user interaction without importing the web workspace's
  // Playwright package (which can resolve to a separate locked installation).
  await page.getByLabel('Период по умолчанию',{exact:true}).click();
  const periodPicker=page.locator('[data-choice-picker]');
  await expect(periodPicker).toBeVisible();
  await periodPicker.locator('[data-choice-option="all"]').click();
  await expect(periodPicker).toBeHidden();
  await page.getByRole('button',{name:'Применить',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const setState=await syntheticCreditProtectedState(pg,'browser-neutral-context');
  const articles=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  page.on('request',req=>{
   const url=new URL(req.url());if(url.origin!==api)return;
   if(noLegacy.has(url.pathname))legacyEscape++;
   if(req.method()!=='POST')return;
   if(url.pathname===task)taskPosts++;
   if(url.pathname==='/finance/analyzer-context'){
    const c=req.postDataJSON()?.change;
    if(c){neutralPreparations++;if(!c.filter||typeof c.filter!=='object'||Object.entries(c.filter).some(([k,v])=>k!=='categoryIds'||!Array.isArray(v)||v.length!==0))unsafePreparation++;}
   }
  });
  const observations:(ReturnType<typeof scoreSyntheticCreditTurn>&{caseId:string;turn:number;sourceCount:number;reloads:number})[]=[];
  let previous:RecognitionCheckpoint|null=null;
  let priorPayload:Payload|null=null;
  const priorByChat=new Map<string,(Readonly<{id:string;question:string;registryVersion:string}>)[]>();
  const savedHidden=new Set<string>();let savedReloadChecks=0;
  async function submit(caseId:string,turn:CreditPublicTurn,i:number,articleIndex:number){
   const oracle=expected[i]!;
   const input=page.getByLabel('Ваш финансовый вопрос',{exact:true}),send=page.getByRole('button',{name:'Отправить вопрос',exact:true});
   phase='ORIGINAL_BROWSER_TASK_'+(i+1);
   await input.fill(turn.text);await expect(input).toHaveValue(turn.text);await expect(send).toBeEnabled();
   const [http]=await Promise.all([page.waitForResponse(replyAt(api,task)),send.click()]);
   const b=http.request().postDataJSON() as Payload;
   need(b&&same(Object.keys(b).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&
    [b.id,b.chatId,b.chatEpoch].every(id=>uuid.test(id))&&b.generation===actor.owner.generation&&b.text===turn.text&&Number.isSafeInteger(b.globalRevision),'EXACT_ORIGINAL_BROWSER_REQUEST');
   if(priorPayload)need(b.chatId===priorPayload.chatId&&b.chatEpoch===priorPayload.chatEpoch&&b.id!==priorPayload.id,'EXACT_DIALOGUE_SCOPE');
   const answer=await http.json() as NextRecognitionPublicationReply;
   need(http.status()===200&&noStore(await http.allHeaders())&&answer.id===b.id&&answer.result.understandingCalls===0&&
    !answer.result.replayed&&!answer.result.historical&&answer.result.planDigest,'AUTHENTIC_NATIVE_RESPONSE');
   phase='INDEPENDENT_SIGNED_POSTGRES_VIEW_'+(i+1);
   const scope={ownerId:actor.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation};
   const proof=await withinSyntheticCreditActor(pg,actor.id,async db=>{
    const head=await readCandidateDialogueHead(db,scope);need(head&&head.head===b.id,'SIGNED_HEAD_NOT_CURRENT');
    const reader=recognitionPublicationReader(scope,cfg.wrappingKey,undefined,undefined,undefined,true,true,true,undefined,undefined,true,binding);
    const p=await reader.readPublicationHead(db,head);
    need(p&&same(p.stored.reply,answer)&&p.recordedSourceDigest===recognitionDigest(b.text)&&!p.callState&&
     p.currentLedgerWindowPolicy&&p.currentPeriodComparisonPolicy,'EXACT_SIGNED_BROWSER_REPLY');
    await reader.guardGlobal(db,p.expected,p.inputGlobal);
    need(previous?p.expected.checkpointHead===previous.head&&p.expected.checkpointMac===previous.mac:!p.expected.checkpointHead&&!p.expected.checkpointMac,'EXACT_PREVIOUS_SIGNED_SCOPE');
    const e=p.stored.staged.execution, [o]=e?.outputs??[], [f]=o?.outputs??[];
    need(e&&e.outputs.length===1&&o?.outputs.length===1&&f?.key==='result.display','EXACT_C10_EXECUTION');
    if(oracle.payment)need(e.status==='partial'&&f.fact.quality==='partial'&&f.fact.provenance.coverage==='observed_source_dates_only'&&
     f.fact.provenance.bankId===oracle.bank&&proofAmounts(f.fact.value,oracle),'CURRENT_PARTIAL_CREDIT_PROOF');
    else need(e.status==='unavailable'&&f.fact.quality==='unavailable','NO_COVERAGE_ZERO_DENIED');
    const deps=(await db.query<{id:string}>('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[actor.id,b.id])).rows.map(d=>d.id);
    need(same(deps,oracle.labels.map(n=>actor.labels.get(n)).sort())&&!deps.some(id=>[...other.labels.values()].includes(id))&&
     (await db.query('SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[actor.id,b.id])).rowCount===0,'ONLY_EXPECTED_CURRENT_OWNED_SOURCES');
    return {head,hidden:[b.id,head.mac,answer.result.planDigest!,...deps]};
   });
   phase='DOM_EXACT_AND_NO_LEGACY_CONTROLS_'+(i+1);
   await expect(page.locator('[data-pending-question]')).toHaveCount(0);await expect(articles).toHaveCount(articleIndex+1);
   await hasExactPresentation(articles.nth(articleIndex),answer,oracle,proof.hidden);
   // The next view must come from a fresh document and a no-store response,
   // not browser application caches or the optimistic previous message.
   phase='FRESH_SIGNED_RELOAD_'+(i+1);
   const before=await page.evaluate(()=>performance.timeOrigin),saved=page.waitForResponse(replyAt(api,state));
   await page.reload({waitUntil:'domcontentloaded'});
   const rr=await saved,book=await rr.json(),now=await page.evaluate(()=>performance.timeOrigin);
   const rows=book.chats?.find((c:{id:string})=>c.id===b.chatId)?.messages;
   const current=Array.isArray(rows)?rows[articleIndex]:null;
   need(rr.status()===200&&noStore(await rr.allHeaders())&&now!==before&&rr.request().timing().startTime>=Math.floor(now)&&
    Array.isArray(rows)&&rows.length===articleIndex+1&&current?.id===b.id&&current.question===turn.text&&
    current.recognitionDisplay?.kind==='current_verified'&&current.actionId===null&&same(current.answer,answer.answer),'EXACT_RELOADED_LATEST_HEAD');
   await expect(articles).toHaveCount(articleIndex+1);await hasExactPresentation(articles.nth(articleIndex),answer,oracle,proof.hidden);
   // An old partial receipt was observed signed/current at its own turn.
   // Reopening the newer head must not treat that old result as a saved
   // current number, a reconstructable chart, or a fresh calculation.
   phase='SAVED_PRIOR_PARTIAL_RELOAD_'+(i+1);
   const earlier=priorByChat.get(b.chatId)??[];
   need(earlier.length===articleIndex,'EXACT_SAVED_ORDER');
   for(const [j,old] of earlier.entries()){
    const shown=rows[j],item=articles.nth(j);
    need(shown?.id===old.id&&shown.question===old.question&&shown.actionId===null&&
     shown.recognitionDisplay?.kind==='historical_unavailable'&&shown.recognitionDisplay.generation===b.generation&&
     shown.recognitionDisplay.observedRevision===current.recognitionDisplay.observedRevision&&
     same(shown.answer,{text:savedUnavailable,mode:'unavailable',registryVersion:old.registryVersion}),'NO_STALE_PARTIAL_REPLY_AFTER_RELOAD');
    await expect(item.getByText('Анализатор · сохранённый расчёт',{exact:true})).toBeVisible();
    await expect(item.getByRole('status')).toHaveText(savedUnavailable);
    await expect(item.getByRole('img')).toHaveCount(0);await expect(item.getByRole('table')).toHaveCount(0);
    await expect(item.getByRole('link')).toHaveCount(0);await expect(item.getByRole('button')).toHaveCount(0);
    savedReloadChecks++;savedHidden.add(old.id);
   }
   earlier.push({id:b.id,question:turn.text,registryVersion:answer.answer.registryVersion});priorByChat.set(b.chatId,earlier);
   reloads++;previous=proof.head;priorPayload=b;
   observations.push({caseId,turn:articleIndex+1,sourceCount:oracle.labels.length,reloads:1,
    ...scoreSyntheticCreditTurn(turn,oracle.payment?'SIGNED_LOCAL_RESULT':'SIGNED_LOCAL_UNAVAILABLE',{status:200,body:answer})});
   return b;
  }
  const turns=dialogue.turns;
  for(const [i,t] of turns.entries())await submit(dialogue.id,t,i,i);
  async function beginSeparateChat(kind:'BOUNDARY'|'STRUCTURAL'){
  phase=kind+'_READABLE_CHAT_CONTROL';
  controlEvidence=await page.evaluate(()=>({width:innerWidth,
   controls:[...document.querySelectorAll('button')].map(b=>({label:(b.textContent??'').trim(),
    visible:b.getClientRects().length>0&&getComputedStyle(b).visibility==='visible',enabled:!b.disabled,
    sidebar:!!b.closest('aside[aria-label="История диалогов"]'),modal:!!b.closest('dialog,[role="dialog"]'),
    addIcon:!!b.querySelector(':scope > svg.lucide-plus')}))
    .filter(x=>x.label==='Новый диалог'||x.label==='Диалоги')}));
  // A saved untitled chat may have the same visible name. Identify the creation
  // control by its own Plus icon and still require its actual accessible name.
  const creationIcon={has:page.locator('svg.lucide-plus')};
  const desktopNew=page.locator('aside[aria-label="История диалогов"]').getByRole('button',{name:'Новый диалог',exact:true}).filter(creationIcon);
  let create=desktopNew;
  if(!await desktopNew.isVisible()){
   phase=kind+'_HISTORY_TOGGLE';
   await page.locator('section[aria-label="Финансовый диалог"]').getByRole('button',{name:'Диалоги',exact:true}).click();
   create=page.getByRole('dialog',{name:'Диалоги',exact:true}).getByRole('button',{name:'Новый диалог',exact:true}).filter(creationIcon);
  }
  phase=kind+'_NEW_CHAT_CONTROL_ENABLED';
  await expect(create).toHaveCount(1);await expect(create).toHaveAccessibleName('Новый диалог');await expect(create).toBeEnabled();
  phase=kind+'_REAL_CHAT_CREATE';
  const [created]=await Promise.all([page.waitForResponse(r=>replyAt(api,'/finance/analyzer-chat')(r)&&r.request().postDataJSON()?.create===true),create.click()]);
  const newChat=await created.json();need(created.status()===200&&uuid.test(newChat.id)&&uuid.test(newChat.chatEpoch)&&!priorByChat.has(newChat.id),'NEW_DISTINCT_CHAT_RESPONSE');
  phase=kind+'_EMPTY_CHAT_VISIBLE';
  await expect(page.getByRole('heading',{name:'О чём хотите спросить?',exact:true})).toBeVisible();await expect(articles).toHaveCount(0);
  previous=null;priorPayload=null;return newChat as Readonly<{id:string;chatEpoch:string}>;
  }
  const newChat=await beginSeparateChat('BOUNDARY');
  const last=await submit(boundary.id,boundary.turns[0]!,3,0);need(last.chatId===newChat.id&&last.chatEpoch===newChat.chatEpoch,'BOUNDARY_ATTACHED_TO_NEW_CHAT');
  const structuralChat=await beginSeparateChat('STRUCTURAL');
  const loanScalar=await submit(structural.id,structural.turns[0]!,4,0);
  need(loanScalar.chatId===structuralChat.id&&loanScalar.chatEpoch===structuralChat.chatEpoch,'STRUCTURAL_ATTACHED_TO_NEW_CHAT');
  phase='AUTHENTIC_FOREIGN_SCOPE_AND_EFFECTS';
  const denied=await outsider.evaluate(async({api,b})=>{
   const r=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({chatId:b.chatId})});
   const t=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
   return {read:r.status,send:t.status,state:await r.json(),answer:await t.json()};
  },{api,b:last});
  need(denied.read===403&&denied.send===403&&!Object.hasOwn(denied.state,'chats')&&!Object.hasOwn(denied.answer,'answer'),'FOREIGN_ACTOR_DENIED_ON_SAME_SOCKET');
  for(const table of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   need((await pg.owner.query('SELECT 1 FROM '+table+' LIMIT 1')).rowCount===0,'ZERO_PROVIDER_AND_COMMERCIAL_EFFECTS');
  need(taskPosts===5&&reloads===5&&savedHidden.size===2&&savedReloadChecks===3&&legacyEscape===0&&unsafePreparation===0&&errors===0&&unexpectedOrigin===0&&
   await syntheticCreditProtectedState(pg,'browser-neutral-context')===setState,'NO_SIDE_EFFECTS_OR_LEGACY_ESCAPE');
  need(same(await inspectSyntheticCandidateArtifact(),artifact),'EXACT_TARGET_END');
  return {version:'cashneuro-synthetic-credit-browser-diagnostic/1',target:artifact,fixtureId,fixtureSha256:fixture.sha256,viewport:mode,
   actualBrowser:'CHROMIUM',loopbackHttp:true,disposablePg18:true,paidCalls:0,providerCalls:0,protectedCommittedStateUnchanged:true,
   actualBrowserTasks:taskPosts,reloads,savedPostReload:{kind:'PROJECTION_GUARD_NOT_AUTHORED_ORACLE',distinctSupersededReplies:savedHidden.size,observations:savedReloadChecks},neutralUiPreparations:neutralPreparations,foreignDenied:2,legacyEscapes:0,
   formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED',releaseAdmission:'BLOCKED',turns:observations};
 }finally{for(const cleanup of close){try{await cleanup();}catch{/* Never disclose filesystem or credentials. */}}}
}
try{console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));process.exitCode=2;}
catch(error){const code=error instanceof Error?error.message:'';console.error(JSON.stringify({version:'cashneuro-synthetic-credit-browser-diagnostic/1',
 releaseAdmission:'BLOCKED',formalT8:'NOT_RUN',phase,...(/^(?:BOUNDARY|STRUCTURAL)_/u.test(phase)?{controlEvidence}:{}),reason:/^SYNTHETIC_CREDIT_BROWSER_[A-Z0-9_]{1,60}$/u.test(code)?code:base+'UNAVAILABLE'}));process.exitCode=1;}
