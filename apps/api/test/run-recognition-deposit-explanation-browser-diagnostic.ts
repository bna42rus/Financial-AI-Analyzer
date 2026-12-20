/** Chromium/React → actual socket Fastify auth/HTTP → disposable PG18.
 * Authored complete parent, unchanged public view utterances, not formal 10A/T8. */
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
import type {Locator,Response} from '@playwright/test';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages} from '../src/analyzer-recognition-engine.ts';
import type {RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionSavedDepositExplanationPlaceholder,type RecognitionSavedView} from '../src/analyzer-recognition-saved-view-receipt.ts';
import {inspectSyntheticCandidateArtifact} from '../src/analyzer-recognition-synthetic-candidate-policy.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {inspectAuthenticSavedView} from './recognition-saved-view-diagnostic.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const loopback='127.0.0.1',base='DEPOSIT_EXPLANATION_BROWSER_',task='/finance/analyzer-task',state='/finance/analyzer-state';
const exactSha=/^[a-f0-9]{40}$/u,uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const fixturePin='d98ed3df22b91db67780b5312b763f9fae9bc2a4889b75644b6ee02adbd908ab';
const caseId='deposit-explain-immutable-baseline',authoredParent='Вклад 1000 рублей под 12% годовых на 2 месяца с ежемесячной капитализацией.';
const nonCausal='Почему увеличилась сумма расходов?',formula='Проценты за месяц = остаток на начало месяца × (годовая ставка / 100) / 12.';
const finalMoney='1 020,10 ₽',interest='20,10 ₽',contributed='1 000,00 ₽';
const archivedHidden='Сохранённый расчёт недоступен. Для актуальных сумм выполните новый расчёт.';
const normalize=(v:string)=>v.replace(/\s+/gu,' ').trim();
const noStore=(headers:Record<string,string>)=>/\bno-store\b/u.test(headers['cache-control']??'');
const replyAt=(origin:string,path:string)=>(r:Response)=>r.request().method()==='POST'&&new URL(r.url()).origin===origin&&new URL(r.url()).pathname===path;
const legacyPaths=new Set(['/finance/analyzer-query','/finance/analyzer-answer-rows','/finance/analyzer-propose','/finance/preview','/finance/commit']);
type Payload=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Answer=NextRecognitionPublicationReply['answer'];
let phase='ARGUMENTS';
function need(v:unknown,code:string):asserts v{if(!v)throw Error(base+code);}
const safe=(a:Answer)=>!['result','widget','proposal','query','analysis','report','sources','referenceEligible'].some(k=>Object.hasOwn(a,k));
function independentDeposit(a:Answer){
 const d=a.calculation;
 // A 1% monthly rate, per-period kopecks, no deposits after opening.
 return d?.kind==='deposit'&&d.input.capitalization===true&&d.input.months===2&&d.input.annualRatePercent==='12'&&
  d.interestMinor==='2010'&&d.contributedMinor==='100000'&&d.endingMinor==='102010'&&
  same(d.rows.map(row=>[row.month,row.openingMinor,row.interestMinor,row.additionMinor,row.closingMinor]),
   [[1,'100000','1000','0','101000'],[2,'101000','1010','0','102010']]);
}
async function visibleExplanation(article:Locator,answer:Answer,isFormula:boolean){
 await expect(article).toBeVisible();const p=article.locator('p').filter({hasText:'Это сохранённый расчёт по введённым условиям'});
 await expect(p).toHaveCount(1);await expect(p).toBeVisible();
 const text=normalize(await p.innerText()),all=normalize(await article.innerText());
 need(text===normalize(answer.text)&&text.includes('не сведения о реальном вкладе')&&
  text.includes('Внесено: '+contributed+', проценты: '+interest+', итог: '+finalMoney+'.')&&
  text.includes('Налоги, комиссии и ежедневный календарь банка в сценарий не включены.')&&
  all.split('итог: '+finalMoney).length===2&&all.split('проценты: '+interest).length===2,
  'VISIBLE_SIGNED_TEXT_AND_ONE_SUMMARY');
 need(isFormula?text.includes(formula)&&text.includes('Пополнение учитывается после начисления'):
  !text.includes('/ 12')&&text.includes('Проценты начислялись ежемесячно'),'FORMULA_ONLY_ON_REQUEST');
 await expect(article.getByRole('button')).toHaveCount(0);await expect(article.getByRole('link')).toHaveCount(0);
 await expect(article.getByRole('img')).toHaveCount(0);await expect(article.getByRole('table')).toHaveCount(0);
 await expect(article.locator('summary')).toHaveCount(0);
}
async function main([rev,view='desktop',...rest]:string[]){
 need(rev&&exactSha.test(rev)&&['desktop','mobile'].includes(view)&&!rest.length,'USAGE');
 const pin=await inspectSyntheticCandidateArtifact();need(pin.revision===rev,'EXACT_TARGET');
 const fixture=await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-context-and-explanations.json',import.meta.url));
 need(createHash('sha256').update(fixture).digest('hex')===fixturePin,'IMMUTABLE_PUBLIC_FIXTURE');
 const parsed=parseAcceptanceFixture(fixture.toString('utf8')),scenario=parsed.scenarios.find(s=>s.id===caseId);
 need(parsed.corpus==='public_dev'&&parsed.dataSet==='empty_workspace'&&scenario?.turns.length===3&&
  scenario.turns.every(t=>t.route==='server'),'EXACT_PUBLIC_VIEW_SCENARIO');
 const [fromArchive,plain,formulaTurn]=scenario.turns;
 need(fromArchive&&plain&&formulaTurn&&authoredParent!==fromArchive.text,'SEPARATE_AUTHORED_PARENT');
 const chrome=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;need(chrome&&isAbsolute(chrome),'LOCAL_CHROMIUM_REQUIRED');
 phase='POSTGRES';await isolatedSyntheticCreditPostgres();const pg=await postgresFixture(),close:(()=>Promise<unknown>)[]=[()=>pg.close()];
 const within=<T>(actor:string,cb:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,actor,cb);
 try{
  phase='SYNTHETIC_OWNERS';
  async function seedActor(){
   const id='public-10a-deposit-browser-'+randomUUID(),email=id+'@example.test',password=token()+'!Aa';
   await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic deposit browser',$2,true,now(),now())",[id,email]);
   await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[id+'-login',id,await hashPassword(password)]);
   await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[id]);
   await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[id]);
   await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[id]);
   await within(id,async db=>{await prepareFinance(db,id);await financeProfile(db,id,{timezone:'Europe/Moscow',followsDevice:false});});
   return {id,email,password};
  }
  const actor=await seedActor(),other=await seedActor();
  const workspace=await within(actor.id,db=>financeView(db,actor.id));
  let providerCalls=0,app:Awaited<ReturnType<typeof createServer>>|undefined;
  const provider=createTestAssistantProvider(pg.finance,async()=>{providerCalls++;throw Error(base+'PROVIDER_FORBIDDEN');},
   {projectId:'test/deposit-explanation-browser',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'45'});
  phase='ACTUAL_SOCKET_VITE';
  const listener=createListener((req,res)=>{if(!app){res.statusCode=503;res.end();return;}app.fastify.routing(req,res);});
  listener.listen(0,loopback);await once(listener,'listening');close.unshift(()=>new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok())));
  const addr=listener.address();need(addr&&typeof addr==='object'&&addr.address===loopback,'FRONTEND_API_LOOPBACK');
  const api='http://'+loopback+':'+addr.port,webPath=new URL('../../web/package.json',import.meta.url),web=fileURLToPath(new URL('.',webPath));
  const cache=await mkdtemp(join(tmpdir(),'cn-deposit-explanation-vite-'));close.unshift(()=>rm(cache,{recursive:true,force:true}));
  type Front={listen():Promise<unknown>;resolvedUrls:{local:string[]}|null;close():Promise<void>};
  const {createServer:createVite}=await import(pathToFileURL(createRequire(webPath).resolve('vite')).href) as {createServer(config:unknown):Promise<Front>};
  const vite=await createVite({root:web,configFile:join(web,'vite.config.ts'),mode:'test',envDir:false,cacheDir:cache,logLevel:'silent',
   server:{host:loopback,port:0,strictPort:true,hmr:false},define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api)}});
  close.unshift(()=>vite.close());await vite.listen();const front=new URL(vite.resolvedUrls?.local[0]??'');
  need(front.protocol==='http:'&&front.hostname===loopback&&front.port&&front.origin!==api,'VITE_LOOPBACK');
  phase='EXPLICIT_WRITER_AND_DEFAULT_READER';
  const cfg:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:front.origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test',assistantProvider:provider,analyzerNextEmails:[actor.email]};
  const stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
  async function ready(allow:{writeDepositExplanationView?:true},permit=actor.email){
   const runtime=createRecognitionHttpTestRuntime(undefined,undefined,bundle=>{const id=bundle[0]?.requestId;
    if(id&&isDeliveredRecognitionHttpStages(bundle))stages.set(id,bundle);},allow);
   const r=await createServer({...cfg,analyzerNextEmails:[permit]},runtime);close.unshift(()=>r.close());await r.fastify.ready();return r;
  }
  const writer=await ready({writeDepositExplanationView:true}),reader=await ready({}),otherApp=await ready({},other.email);
  app=writer;
  phase='AUTHENTIC_BROWSER_LOGIN';
  const browser=await chromium.launch({executablePath:chrome,args:['--disable-dev-shm-usage']});close.unshift(()=>browser.close());
  const {defaultBrowserType:_,...device}=devices[view==='mobile'?'iPhone 13':'Desktop Chrome']!;
  let pageErrors=0,nonLoopback=0,legacyCalls=0,ownerTaskPosts=0,reloads=0,foreignDenied=0,unexpectedFilter=0;
  async function ownPage(a:typeof actor){
   const ctx=await browser.newContext({...device,locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   await ctx.route('**/*',r=>{if([api,front.origin].includes(new URL(r.request().url()).origin))return r.fallback();nonLoopback++;return r.abort();});
   const page=await ctx.newPage();page.setDefaultTimeout(25_000);page.on('pageerror',()=>pageErrors++);
   await page.goto(front.origin+'/#login');const received=page.waitForResponse(replyAt(api,'/auth/sign-in/email'));
   await page.getByLabel('Почта',{exact:true}).fill(a.email);await page.getByLabel('Пароль',{exact:true}).fill(a.password);
   await page.getByRole('button',{name:'Войти',exact:true}).click();need((await received).status()===200,'REAL_SIGN_IN');
   await page.getByRole('navigation',{name:'Разделы сайта',exact:true}).waitFor();return page;
  }
  const page=await ownPage(actor),outsider=await ownPage(other);
  const articles=page.getByRole('log',{name:'Сообщения диалога',exact:true}).getByRole('article');
  const effects=await syntheticCreditProtectedState(pg,'browser-neutral-context');
  page.on('request',req=>{
   const url=new URL(req.url());if(url.origin!==api)return;
   if(legacyPaths.has(url.pathname))legacyCalls++;
   if(req.method()!=='POST')return;
   if(url.pathname===task)ownerTaskPosts++;
   if(url.pathname==='/finance/analyzer-context'){
    const c=req.postDataJSON()?.change;
    if(c&&(!c.filter||typeof c.filter!=='object'||Object.entries(c.filter).some(([k,v])=>k!=='categoryIds'||!Array.isArray(v)||v.length!==0)))unexpectedFilter++;
   }
  });
  phase='NEUTRAL_USER_FILTER_PREPARATION';
  await page.getByRole('link',{name:'Настройки',exact:true}).click();
  await page.getByRole('navigation',{name:'Подразделы настроек'}).getByRole('button',{name:/^Интерфейс/u}).click();
  await page.getByLabel('Период по умолчанию',{exact:true}).click();const picker=page.locator('[data-choice-picker]');
  await expect(picker).toBeVisible();await picker.locator('[data-choice-option="all"]').click();await expect(picker).toBeHidden();
  await page.getByRole('button',{name:'Применить',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Настройки сохранены.'})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('group',{name:'Общие фильтры',exact:true}).getByRole('button',{name:'Сбросить',exact:true}).click();
  const known=new Set<string>();
  async function newChat(){
   const plus={has:page.locator('svg.lucide-plus')};let control=page.locator('aside[aria-label="История диалогов"]').getByRole('button',{name:'Новый диалог',exact:true}).filter(plus);
   if(!await control.isVisible()){
    await page.locator('section[aria-label="Финансовый диалог"]').getByRole('button',{name:'Диалоги',exact:true}).click();
    control=page.getByRole('dialog',{name:'Диалоги',exact:true}).getByRole('button',{name:'Новый диалог',exact:true}).filter(plus);
   }
   await expect(control).toHaveCount(1);await expect(control).toBeEnabled();
   const [created]=await Promise.all([page.waitForResponse(r=>replyAt(api,'/finance/analyzer-chat')(r)&&r.request().postDataJSON()?.create===true),control.click()]);
   const c=await created.json();need(created.status()===200&&uuid.test(c.id)&&uuid.test(c.chatEpoch)&&!known.has(c.id),'REAL_FRESH_CHAT');
   known.add(c.id);await expect(page.getByRole('heading',{name:'О чём хотите спросить?',exact:true})).toBeVisible();await expect(articles).toHaveCount(0);
   return c as {id:string;chatEpoch:string};
  }
  async function send(text:string,c:{id:string;chatEpoch:string},count:number){
   const input=page.getByLabel('Ваш финансовый вопрос',{exact:true}),button=page.getByRole('button',{name:'Отправить вопрос',exact:true});
   await input.fill(text);await expect(input).toHaveValue(text);await expect(button).toBeEnabled();
   const [rr]=await Promise.all([page.waitForResponse(replyAt(api,task)),button.click()]);
   const b=rr.request().postDataJSON() as Payload,r=await rr.json() as NextRecognitionPublicationReply;
   need(b&&same(Object.keys(b).sort(),['chatEpoch','chatId','generation','globalRevision','id','text'])&&
    b.chatId===c.id&&b.chatEpoch===c.chatEpoch&&uuid.test(b.id)&&b.text===text&&b.generation===workspace.generation&&Number.isSafeInteger(b.globalRevision)&&
    rr.status()===200&&noStore(await rr.allHeaders())&&r.id===b.id&&r.result.understandingCalls===0&&!r.result.replayed&&!r.result.historical&&safe(r.answer),
    'DIRECT_AUTHORIZED_BROWSER_REPLY');
   await expect(page.locator('[data-pending-question]')).toHaveCount(0);await expect(articles).toHaveCount(count);return {b,r};
  }
  async function reload(b:Payload){
   const before=await page.evaluate(()=>performance.timeOrigin),saved=page.waitForResponse(replyAt(api,state));
   await page.reload({waitUntil:'domcontentloaded'});const reply=await saved,book=await reply.json(),now=await page.evaluate(()=>performance.timeOrigin);
   const row=book.chats?.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===b.id);
   need(reply.status()===200&&noStore(await reply.allHeaders())&&now!==before&&reply.request().timing().startTime>=Math.floor(now)&&row?.actionId===null,'REAL_NO_STORE_RELOAD');
   reloads++;return row;
  }
  async function probe(target:typeof page,b:Payload,foreign=false){
   return target.evaluate(async({api,b,foreign})=>{
    let read=null;
    if(foreign){const rr=await fetch(api+'/finance/analyzer-state',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({chatId:b.chatId})});
     const book=await rr.json();read={status:rr.status,chats:Object.hasOwn(book,'chats')};}
    const rr=await fetch(api+'/finance/analyzer-task',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
    const r=await rr.json();return {read,status:rr.status,hasAnswer:Object.hasOwn(r,'answer'),reply:rr.status===200?r:null};
   },{api,b,foreign}).catch(()=>{throw Error(base+'BROWSER_SCOPE_PROBE_RESPONSE_UNAVAILABLE');});
  }
  phase='ORIGINAL_OPENING_REMAINS_UNQUALIFIED';
  const original=await send(fromArchive.text,await newChat(),1);
  need(original.r.result.status==='planless'&&!original.r.result.planDigest&&!original.r.answer.calculation,'FROZEN_OPENING_STAYS_UNRESOLVED');
  const authoredChat=await newChat();
  phase='AUTHORED_COMPLETE_SIGNED_PARENT';
  const native=await send(authoredParent,authoredChat,1);
  need(native.r.result.status==='ok'&&native.r.result.planDigest&&independentDeposit(native.r.answer)&&
   evaluateChecks(native.r,fromArchive.checks).length===0,'INDEPENDENT_DEPOSIT_ARITHMETIC');
  const scope={ownerId:actor.id,chatId:native.b.chatId,chatEpoch:native.b.chatEpoch,generation:native.b.generation};
  await within(actor.id,async db=>{
   const head=await readCandidateDialogueHead(db,scope);need(head?.head===native.b.id,'SIGNED_ROOT_IN_DB');
   const read=recognitionPublicationReader(scope,cfg.wrappingKey),p=await read.readPublicationHead(db,head);
   need(p&&same(p.stored.reply,native.r)&&p.recordedSourceDigest===recognitionDigest(authoredParent)&&
    !p.callState&&!p.hasDependencies&&same(p.stored.staged.execution?.metrics,{invocations:1,materializations:0})&&
    stages.get(native.b.id)?.some(s=>s.stage==='compiled_plan'),'ONE_REAL_AUTHORIZED_PARENT_EXECUTION');
   await read.guardGlobal(db,p.expected,p.inputGlobal);
  });
  phase='NORMAL_NATIVE_DEPOSIT_RETAINS_CHART';
  const nativeChart=articles.nth(0).getByRole('img',{name:/^Сумма по месяцам\./u});
  await expect(nativeChart).toBeVisible();need(normalize(await nativeChart.getAttribute('aria-label')??'').includes(finalMoney),'NATIVE_CHART_USES_AUTHORIZED_AMOUNT');
  let prior=native.b,originalChecks=0,last:Payload|undefined;
  for(const [i,t] of [plain,formulaTurn].entries()){
   phase='ORIGINAL_VIEW_'+(i+1);const child=await send(t.text,authoredChat,i+2),isFormula=i===1;
   const kind:RecognitionSavedView=isFormula?'deposit_result_formula':'deposit_result_plain';
   need(child.r.result.status==='planless'&&child.r.result.planDigest===null&&independentDeposit(child.r.answer)&&
    same(child.r.answer.calculation,native.r.answer.calculation)&&!child.r.answer.text.includes(recognitionSavedDepositExplanationPlaceholder)&&
    evaluateChecks(child.r,t.checks).length===0,'IDENTICAL_ORIGINAL_VIEW_PREDICATES');originalChecks+=t.checks.length;
   phase='ORIGINAL_VIEW_SIGNED_PROOF_'+(i+1);
   const checked=await within(actor.id,db=>inspectAuthenticSavedView(db,cfg.wrappingKey,{scope,body:child.b,priorBody:prior,parentBody:native.b,
    visible:child.r,parentVisible:native.r,view:kind,stagesForChild:stages.get(child.b.id)?.length??0}));
   need(checked.childRedactedAtRest&&checked.sameNativeCalculation&&checked.noNewExecutionStages&&checked.noProviderRows,'NO_NEW_SETTLEMENT_OR_STORED_COPY');
   phase='ORIGINAL_VIEW_VISIBLE_'+(i+1);
   await visibleExplanation(articles.nth(i+1),child.r.answer,isFormula);
   phase='DEFAULT_READER_REOPENS_VIEW_'+(i+1);app=reader;
   const reloaded=await reload(child.b);need(reloaded.recognitionDisplay?.kind==='current_verified'&&reloaded.recognitionDisplay.presentation==='deposit_explanation_text'&&
    same(reloaded.answer,child.r.answer),'REOPEN_SAME_TYPED_VIEW_WITH_WRITER_OFF');
   await visibleExplanation(articles.nth(i+1),child.r.answer,isFormula);
   const replay=await probe(page,child.b);need(replay.status===200&&replay.hasAnswer&&replay.reply?.result?.replayed===true&&
    same(replay.reply?.answer,child.r.answer),'AUTHENTIC_DEFAULT_READ_ONLY_REPLAY');
   phase='FOREIGN_ADMITTED_OWNER_'+(i+1);app=otherApp;
   const f=await probe(outsider,child.b,true).finally(()=>{app=writer;});
   need(f.read?.status===404&&!f.read.chats&&[403,404,409].includes(f.status)&&!f.hasAnswer,'FOREIGN_VIEW_REPLAY_AND_STATE_DENIED');foreignDenied+=2;
   prior=child.b;last=child.b;
  }
  phase='WITHDRAW_SYNTHETIC_PARENT_ONLY';need(last,'FORMULA_CHILD_REQUIRED');app=reader;
  const gone=await within(actor.id,db=>db.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[actor.id,native.b.id]));
  need(gone.rowCount===1,'WITHDRAW_AUTHENTIC_PARENT_MESSAGE');
  const withdrawn=await reload(last);need(withdrawn.recognitionDisplay?.kind==='historical_unavailable'&&!Object.hasOwn(withdrawn.recognitionDisplay,'presentation')&&withdrawn.answer.mode==='unavailable'&&
   withdrawn.answer.text===archivedHidden&&same(Object.keys(withdrawn.answer).sort(),['mode','registryVersion','text']),'WITHDRAWN_VIEW_REDACTED');
  const lastArticle=articles.last();await expect(lastArticle.getByRole('status')).toHaveText(archivedHidden);
  await expect(lastArticle.getByRole('img')).toHaveCount(0);await expect(lastArticle.getByRole('table')).toHaveCount(0);
  need(!normalize(await lastArticle.innerText()).includes(finalMoney),'NO_WITHDRAWN_VALUE_IN_DOM');
  const held=await probe(page,last);need(held.status===409&&!held.hasAnswer,'WITHDRAWN_VIEW_REPLAY_DENIED');
  phase='DEFAULT_WRITER_CANNOT_ISSUE';const offChat=await newChat(),offParent=await send(authoredParent,offChat,1);
  need(offParent.r.result.status==='ok'&&independentDeposit(offParent.r.answer),'DEFAULT_CAN_CALCULATE_NOT_WRITE_VIEW');
  const off=await send(plain.text,offChat,2);need(off.r.result.status==='planless'&&off.r.result.planDigest===null&&!off.r.answer.calculation&&
   !off.r.answer.text.includes('Это сохранённый расчёт по введённым условиям'),'DEFAULT_WRITER_STAYS_OFF');
  await within(actor.id,async db=>{
   const row=await db.query('SELECT expected FROM finance.analyzer_task_request WHERE (user_id,id)=($1,$2)',[actor.id,off.b.id]);
   need(row.rowCount===1&&!Object.hasOwn(row.rows[0].expected,'depositExplanationView'),'NO_DEFAULT_SAVED_VIEW_RECEIPT');
  });
  phase='CAUSE_IS_NOT_DEPOSIT_EXPLANATION';app=writer;
  const unrelatedChat=await newChat(),unrelatedParent=await send(authoredParent,unrelatedChat,1);
  need(unrelatedParent.r.result.status==='ok'&&independentDeposit(unrelatedParent.r.answer),'CAUSE_CONTROL_NATIVE_PARENT');
  const cause=await send(nonCausal,unrelatedChat,2);
  need(cause.r.result.status==='planless'&&!cause.r.result.planDigest&&!cause.r.answer.calculation&&
   !cause.r.answer.text.includes('Это сохранённый расчёт по введённым условиям'),'NO_FABRICATED_CAUSAL_EXPLANATION');
  phase='NO_COMMERCIAL_OR_FINANCIAL_EFFECTS';
  for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
   need((await pg.owner.query('SELECT 1 FROM '+name+' LIMIT 1')).rowCount===0,'ZERO_PROVIDER_RESERVATIONS');
  need(ownerTaskPosts===11&&reloads===3&&foreignDenied===4&&originalChecks===16&&legacyCalls===0&&providerCalls===0&&unexpectedFilter===0&&
   pageErrors===0&&nonLoopback===0&&await syntheticCreditProtectedState(pg,'browser-neutral-context')===effects&&
   same(await inspectSyntheticCandidateArtifact(),pin),'NO_SIDE_EFFECTS_OR_NETWORK_ESCAPE');
  return {version:'cashneuro-deposit-explanation-browser-diagnostic/1',target:pin,caseId,fixtureSha256:fixturePin,
   viewport:view,browser:'CHROMIUM',loopbackHttp:true,disposablePg18:true,authoritativeParent:'AUTHORED_EXPLICIT_CADENCE',
   originalOpening:'OBSERVED_PLANLESS_NO_AUTHORIZED_NATIVE_PARENT',authoredParentOriginalOpeningPredicatesMatched:5,
   originalUnchangedExplanationTurns:2,originalChecks,browserSubmissions:8,actualOwnerTaskPosts:ownerTaskPosts,reloads,foreignDenied,
   defaultReaderReopened:2,defaultWriterDenied:1,withdrawnReplayDenied:1,causalQuestionNotExplained:1,
   narrativeTextSummaryUnique:true,chartsWithSameFinalValue:0,nativeDepositChartPreserved:true,noNewViewExecution:true,noCopiedFinancialResultAtRest:true,
   providerCalls,paidCalls:0,legacyCalls,protectedCommittedStateUnchanged:true,releaseAdmission:'BLOCKED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED'};
 }finally{let failed=false;for(const f of close)try{await f();}catch{failed=true;}if(failed)throw Error(base+'CLEANUP');}
}
try{console.log(JSON.stringify(await main(process.argv.slice(2)),null,2));process.exitCode=2;}
catch(e){const code=e instanceof Error?e.message:'';console.error(JSON.stringify({version:'cashneuro-deposit-explanation-browser-diagnostic/1',phase,
 releaseAdmission:'BLOCKED',formalT8:'NOT_RUN',reason:/^DEPOSIT_EXPLANATION_BROWSER_[A-Z0-9_]{1,60}$/u.test(code)?code:base+'UNAVAILABLE'}));process.exitCode=1;}
