import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import type {ChildProcess} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {chromium,expect as playwrightExpect} from '@playwright/test';
import {postgresFixture} from './postgres.ts';
import {syntheticOperations} from './operations-fixture.ts';
import {createServer} from '../src/server.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {prepareFinance,financeView,importEpoch,acceptAccount} from '../src/finance.ts';
import {analyzerState,calculateAnalyzerQuery} from '../src/analyzer.ts';
import type {Config} from '../src/types.ts';
const expect=playwrightExpect.configure({timeout:30000});
let pg:Awaited<ReturnType<typeof postgresFixture>>,server:Awaited<ReturnType<typeof createServer>>,child:ChildProcess,config:Config;
const web='http://127.0.0.1:5184',password='Synthetic Analyzer browser password 123!';
before(async()=>{pg=await postgresFixture();config={profile:'finance',pool:pg.finance,baseURL:'http://127.0.0.1:3034',origin:web,authSecret:token(),wrappingKey:randomBytes(32),environment:'test'};server=await createServer(config);await server.app.listen(3034,'127.0.0.1');child=spawn('pnpm',['--config.verify-deps-before-run=false','--filter','@finance/web','dev','--port','5184','--strictPort'],{cwd:new URL('../../../',import.meta.url),env:{...process.env,VITE_API_ORIGIN:config.baseURL},stdio:'ignore'});for(let i=0;i<100;i++){try{if((await fetch(web)).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Analyzer UI did not start');});
after(async()=>{child?.kill('SIGTERM');await server?.close();await pg?.close();});
async function within<T>(fn:(db:import('pg').PoolClient)=>Promise<T>){const db=await pg.finance.connect();try{await db.query('BEGIN');await prepareFinance(db,'operator');const r=await fn(db);await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
for(const mobile of [false,true])test(`real Analyzer: saved chats, fresh context, fixed confirmed scope, History/Undo and reload (${mobile?'mobile':'desktop'})`,{timeout:180000},async()=>{
 await pg.owner.query('TRUNCATE identity.auth_user,identity.rate_limit,finance.workspace CASCADE');await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('operator','Synthetic operator','operator@example.test',true,now(),now())");await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('operator-account','operator','operator','credential',$1,now(),now())",[await hashPassword(password)]);await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('operator',true)");
 const account=randomUUID();await within(async db=>{await acceptAccount(db,'operator',importEpoch(await financeView(db,'operator')),{id:account,bankId:'tbank',systemName:'Synthetic Analyzer account',type:'bank_account'});const s=await financeView(db,'operator'),category=s.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id;await syntheticOperations(db,'operator',2,account,category);});
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']}),context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},locale:'ru-RU',timezoneId:'Pacific/Honolulu'}),page=await context.newPage();page.setDefaultTimeout(30000);
 const failures:string[]=[];page.on('pageerror',e=>failures.push(e.message));
 async function send(text:string){const input=page.getByLabel('Ваш финансовый вопрос',{exact:true});await input.fill(text);await expect(input).toHaveValue(text);await page.getByRole('button',{name:'Отправить вопрос',exact:true}).click();}
 try{await page.goto(web+'/#login');await page.getByLabel('Почта',{exact:true}).fill('operator@example.test');await page.getByLabel('Пароль',{exact:true}).fill(password);await page.getByRole('button',{name:'Войти',exact:true}).click();await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();const log=page.getByRole('log',{name:'Сообщения диалога'});await send('Мои расходы за сентябрь 2026');await expect(log).toContainText('246,90 ₽');await expect(log).toContainText('Период взят из вопроса');await page.getByRole('button',{name:'Лимит Анализатора'}).click();await expect(page.getByRole('dialog',{name:'Лимит Анализатора'})).toBeVisible();await page.getByRole('dialog',{name:'Лимит Анализатора'}).getByRole('button',{name:'Закрыть',exact:true}).click();const saved=(await within(db=>analyzerState(db,'operator',{}))).chats[0]!;assert.equal(saved.messages.length,1);assert.equal(saved.messages[0].answer.result.totals.expenses,'24690');
 await expect(log.getByRole('button',{name:'Исключить операции ответа',exact:true})).toHaveCount(0);
 await page.reload();await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();await expect(log).toContainText('246,90 ₽');await send('Мои расходы за сентябрь 2026');await expect.poll(async()=>((await within(db=>analyzerState(db,'operator',{chatId:saved.id}))).chats[0]?.messages.length)).toBe(2);await expect(log.getByRole('button',{name:'Как рассчитано'})).toHaveCount(2);await log.getByRole('button',{name:'Как рассчитано'}).last().click();await expect(page.getByRole('dialog',{name:'Как рассчитан ответ'})).toContainText('Расходы: 246,90 ₽. Операций в контексте: 2.');await page.getByRole('dialog',{name:'Как рассчитан ответ'}).getByRole('button',{name:'Закрыть',exact:true}).click();
 await expect(log.getByRole('button',{name:'Изменить данные',exact:true})).toHaveCount(0);await expect(log.getByRole('button',{name:'Сохранить на Обзор',exact:true})).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await mkdir(new URL('../analyzer-previews/',import.meta.url),{recursive:true});await page.screenshot({path:new URL(`../analyzer-previews/analyzer-${mobile?'mobile':'desktop'}.png`,import.meta.url).pathname,fullPage:true});assert.deepEqual(failures,[]);assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage)),[]);assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),['finance-interface-epoch-v1']);
 }finally{await context.close();await browser.close();}
});

for(const mobile of [false,true])test(`payment plan: separate screen, persistent entries, dual marks and month navigation (${mobile?'mobile':'desktop'})`,{timeout:180000},async()=>{
 await pg.owner.query('TRUNCATE identity.auth_user,identity.rate_limit,finance.workspace CASCADE');
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('operator','Synthetic operator','operator@example.test',true,now(),now())");
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('operator-account','operator','operator','credential',$1,now(),now())",[await hashPassword(password)]);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('operator',true)");
 const chatId=randomUUID(),account=randomUUID(),messageId=randomUUID();
 await within(async db=>{
  await acceptAccount(db,'operator',importEpoch(await financeView(db,'operator')),{id:account,bankId:'tbank',systemName:'Synthetic schedule account',type:'bank_account'});
  const s=await financeView(db,'operator'),category=s.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id;
  for(const date of ['2026-09-10','2026-10-10','2026-11-10'])
   await syntheticOperations(db,'operator',1,account,category,'Synthetic recurring service',{date,amountMinor:'-10000'});
  const query={name:'query_finances' as const,metric:'gross_expenses' as const,grouping:'none' as const,comparison:'none' as const,
   filter:{from:'2026-09-01',through:'2026-11-30'},options:{purpose:'recurring' as const}};
  const {answer,dependencyIds}=await calculateAnalyzerQuery(db,'operator',query,new Date('2026-11-30T12:00:00Z'),{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:'Etc/UTC'});
  assert.equal(answer.analysis?.recurringFlows?.flows.length,1);
  await db.query("INSERT INTO finance.analyzer_chat(user_id,id,title) VALUES('operator',$1,'Recurring flows')",[chatId]);
  await db.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES('operator',$1,$2,'Регулярные расходы',$3,$4,$5)",[messageId,chatId,JSON.stringify(answer),JSON.stringify(query),JSON.stringify({chatId,text:'Регулярные расходы',filter:query.filter,contextId:null})]);
  await db.query("INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT 'operator',$1,unnest($2::uuid[])",[messageId,dependencyIds]);
 });
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:mobile?{width:360,height:800}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,locale:'ru-RU',timezoneId:'Europe/Moscow'});
 const page=await context.newPage(),errors:string[]=[],assistantWork:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{if(/\/finance\/analyzer-(task|query|context|propose|task-cancel)$/.test(request.url()))assistantWork.push(request.url());});
 const editor=page.getByRole('form'),day=page.getByRole('button',{name:/^15 .*, Списание, Поступление$/});
 async function create(type:'outflow'|'inflow',title:string,amount:string){
  await page.getByRole('button',{name:'Добавить',exact:true}).click();
  await editor.getByLabel('Тип',{exact:true}).selectOption(type);
  await editor.getByLabel('Название',{exact:true}).fill(title);
  await editor.getByLabel('Сумма, ₽',{exact:true}).fill(amount);
  await expect(editor.getByLabel('Повторение',{exact:true})).toHaveValue('once');
  await editor.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(page.getByText('Запись сохранена.',{exact:true})).toBeVisible();
  await expect(editor).toHaveCount(0);
 }
 try{
  await page.goto(web+'/#login');
  await page.getByLabel('Почта',{exact:true}).fill('operator@example.test');
  await page.getByLabel('Пароль',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  const chat=page.getByRole('region',{name:'Финансовый диалог'});
  await expect(chat.getByText('Регулярные расходы',{exact:true})).toBeVisible();
  await expect(chat.getByRole('button',{name:'Обязательства',exact:true})).toHaveCount(0);
  await expect(chat.getByRole('button',{name:'Проверить и добавить в план',exact:true})).toHaveCount(0);
  await chat.getByRole('button',{name:'План платежей',exact:true}).click();
  await expect(page).toHaveURL(/#payment-plan$/);
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'План платежей',exact:true})).toBeVisible();
  await expect(page.getByText('Пока нет ближайших запланированных записей.',{exact:true})).toBeVisible();
  const calendarBox=await page.getByRole('region',{name:await page.locator('#plan-month').innerText()}).boundingBox();
  const listBox=await page.getByRole('region',{name:'Ближайшие записи'}).boundingBox();
  assert.ok(calendarBox&&listBox&&listBox.y>=calendarBox.y+calendarBox.height,'list follows the calendar on all viewport sizes');
  const current=await page.locator('#plan-month').textContent();
  await page.getByRole('button',{name:'Следующий месяц',exact:true}).click();
  await expect(page.locator('#plan-month')).not.toHaveText(current!);
  await page.getByRole('button',{name:/^15 .* г\.$/}).click();
  await expect(page.getByText('На этот день ничего не запланировано.',{exact:true})).toBeVisible();
  await create('outflow','Подписка','139,57');
  await create('inflow','Стипендия','3000');
  await expect(day).toHaveAttribute('aria-pressed','true');
  await expect(day.locator('[data-payment-type]')).toHaveCount(2);
  await expect(day).toHaveText('15');
  await expect(page.getByText('−139,57 ₽',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/#payment-plan$/);
  await expect(page.getByRole('heading',{name:'Ближайшие записи',exact:true})).toBeVisible();
  await expect(page.getByText('Подписка',{exact:true})).toBeVisible();
  await expect(page.getByText('Стипендия',{exact:true})).toBeVisible();
  await expect(page.locator('#plan-month')).toHaveText(current!);
  await page.getByRole('button',{name:'Следующий месяц',exact:true}).click();
  await day.click();
  await expect(page.getByText('−139,57 ₽',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Изменить Подписка',exact:true}).click();
  await editor.getByLabel('Сумма, ₽',{exact:true}).fill('140.02');
  await editor.getByRole('button',{name:'Сохранить',exact:true}).click();
  await expect(page.getByText('−140,02 ₽',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Удалить Подписка',exact:true}).click();
  await editor.getByRole('button',{name:'Удалить запись',exact:true}).click();
  await expect(day).toHaveCount(0);
  await expect(page.getByRole('button',{name:/^15 .*, Поступление$/})).toHaveAttribute('aria-pressed','true');
  if(!mobile){
   const month=(await page.locator('time').getAttribute('datetime'))!.slice(0,7);
   await page.getByRole('button',{name:'Добавить',exact:true}).click();
   await editor.getByLabel('Название',{exact:true}).fill('Регулярная подписка');
   await editor.getByLabel('Сумма, ₽',{exact:true}).fill('100');
   await editor.getByLabel('Дата',{exact:true}).fill(month+'-08');
   await editor.getByLabel('Повторение',{exact:true}).selectOption('weekly');
   await expect(editor.getByLabel('Повторять до (необязательно)',{exact:true})).toHaveValue('');
   await editor.getByRole('button',{name:'Сохранить',exact:true}).click();
   await expect(page.getByText('−100 ₽',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Изменить Регулярная подписка',exact:true}).click();
   await expect(editor.getByRole('radio',{name:'Только этот',exact:true})).toBeChecked();
   await editor.getByLabel('Сумма, ₽',{exact:true}).fill('150');
   await editor.getByRole('button',{name:'Сохранить',exact:true}).click();
   await expect(page.getByText('−150 ₽',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:/^15 .*, Списание, Поступление$/}).click();
   await expect(page.getByText('−100 ₽',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:/^22 .*, Списание$/}).click();
   await page.getByRole('button',{name:'Изменить Регулярная подписка',exact:true}).click();
   await editor.getByRole('radio',{name:'Этот и следующие',exact:true}).check();
   await editor.getByLabel('Сумма, ₽',{exact:true}).fill('200');
   await editor.getByRole('button',{name:'Сохранить',exact:true}).click();
   await expect(page.getByText('−200 ₽',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:/^15 .*, Списание, Поступление$/}).click();
   await page.getByRole('button',{name:'Удалить Регулярная подписка',exact:true}).click();
   await editor.getByRole('radio',{name:'Этот и следующие',exact:true}).check();
   await editor.getByRole('button',{name:'Удалить запись',exact:true}).click();
   await expect(page.getByRole('button',{name:/^22 .* г\.$/})).toBeVisible();
   await page.getByRole('button',{name:/^8 .*, Списание$/}).click();
   await expect(page.getByText('−150 ₽',{exact:true})).toBeVisible();
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.getByRole('button',{name:'К анализатору',exact:true}).click();
  await expect(chat.getByText('Регулярные расходы',{exact:true})).toBeVisible();
  assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM finance.transaction WHERE user_id='operator'")).rows[0].n,3);
  assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id='operator'")).rows[0].n,0);
  assert.deepEqual(assistantWork,[]);assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});
