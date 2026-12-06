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
before(async()=>{pg=await postgresFixture();config={profile:'finance',pool:pg.finance,baseURL:'http://127.0.0.1:3034',origin:web,authSecret:token(),wrappingKey:randomBytes(32),environment:'test'};server=await createServer(config);await server.app.listen(3034,'127.0.0.1');child=spawn('pnpm',['--filter','@finance/web','dev','--port','5184','--strictPort'],{cwd:new URL('../../../',import.meta.url),env:{...process.env,VITE_API_ORIGIN:config.baseURL},stdio:'ignore'});for(let i=0;i<100;i++){try{if((await fetch(web)).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('Analyzer UI did not start');});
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
 await page.reload();await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();await expect(log).toContainText('246,90 ₽');await send('Мои расходы за сентябрь 2026');await expect.poll(async()=>((await within(db=>analyzerState(db,'operator',{chatId:saved.id}))).chats[0]?.messages.length)).toBe(3);await expect(log.getByRole('button',{name:'Как рассчитано'})).toHaveCount(3);await log.getByRole('button',{name:'Как рассчитано'}).last().click();await expect(page.getByRole('dialog',{name:'Как рассчитан ответ'})).toContainText('Расходы: 246,90 ₽. Операций в контексте: 2.');await page.getByRole('dialog',{name:'Как рассчитан ответ'}).getByRole('button',{name:'Закрыть',exact:true}).click();
 await expect(log.getByRole('button',{name:'Изменить данные',exact:true})).toHaveCount(0);await expect(log.getByRole('button',{name:'Сохранить на Обзор',exact:true})).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await mkdir(new URL('../analyzer-previews/',import.meta.url),{recursive:true});await page.screenshot({path:new URL(`../analyzer-previews/analyzer-${mobile?'mobile':'desktop'}.png`,import.meta.url).pathname,fullPage:true});assert.deepEqual(failures,[]);assert.deepEqual(await page.evaluate(()=>Object.keys(sessionStorage)),[]);assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),['finance-interface-epoch-v1']);
 }finally{await context.close();await browser.close();}
});


for(const mobile of [false,true])test('obligations panel: observed candidate, confirmation, persistent schedule and calculation ('+(mobile?'mobile':'desktop')+')',{timeout:180000},async()=>{
 await pg.owner.query('TRUNCATE identity.auth_user,identity.rate_limit,finance.workspace CASCADE');
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('operator','Synthetic operator','operator@example.test',true,now(),now())");
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES('operator-account','operator','operator','credential',$1,now(),now())",[await hashPassword(password)]);
 await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('operator',true)");
 const chatId=randomUUID(),account=randomUUID(),messageId=randomUUID();
 await within(async db=>{
  await acceptAccount(db,'operator',importEpoch(await financeView(db,'operator')),{id:account,bankId:'tbank',systemName:'Synthetic schedule account',type:'bank_account'});
  const s=await financeView(db,'operator'),category=s.categories.find(c=>c.name==='Продукты'&&!c.parentId)!.id;
  for(const date of ['2026-09-10','2026-10-10','2026-11-10'])await syntheticOperations(db,'operator',1,account,category,'Synthetic recurring service',{date,amountMinor:'-10000'});
  const query={name:'query_finances' as const,metric:'gross_expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{from:'2026-09-01',through:'2026-11-30'},options:{purpose:'recurring' as const}};
  const {answer,dependencyIds}=await calculateAnalyzerQuery(db,'operator',query,new Date('2026-11-30T12:00:00Z'),{mode:'deterministic',periodFromQuestion:true,followUp:false,timezone:'Etc/UTC'});
  assert.equal(answer.analysis?.recurringFlows?.flows.length,1);
  await db.query("INSERT INTO finance.analyzer_chat(user_id,id,title) VALUES('operator',$1,'Recurring flows')",[chatId]);
  await db.query("INSERT INTO finance.analyzer_message(user_id,id,chat_id,question,answer,context,request) VALUES('operator',$1,$2,'Регулярные расходы',$3,$4,$5)",[messageId,chatId,JSON.stringify(answer),JSON.stringify(query),JSON.stringify({chatId,text:'Регулярные расходы',filter:query.filter,contextId:null})]);
  await db.query("INSERT INTO finance.analyzer_dependency(user_id,message_id,transaction_id) SELECT 'operator',$1,unnest($2::uuid[])",[messageId,dependencyIds]);
 });
 const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']}),context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},locale:'ru-RU',timezoneId:'Europe/Moscow'}),page=await context.newPage();
 page.setDefaultTimeout(30000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const panel=page.getByRole('region',{name:'Реестр обязательств'}),editor=panel.getByRole('form',{name:'Условия потока'}),planner=panel.getByRole('form',{name:'Расчёт календаря'});
 const stored=()=>pg.owner.query("SELECT entry,enabled FROM finance.obligation WHERE user_id='operator'");
 try{
  await page.goto(web+'/#login');await page.getByLabel('Почта',{exact:true}).fill('operator@example.test');await page.getByLabel('Пароль',{exact:true}).fill(password);await page.getByRole('button',{name:'Войти',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('button',{name:'Проверить и добавить в план',exact:true}).click();
  await expect(editor).toContainText('Наблюдение:');assert.equal((await stored()).rowCount,0);
  await expect(editor.getByLabel('Сумма, ₽',{exact:true})).toHaveValue('100.00');
  await expect(editor.getByLabel('Первая дата',{exact:true})).toHaveValue('');
  await expect(editor.getByLabel('Вид',{exact:true})).toHaveValue('');
  await editor.getByLabel('Название',{exact:true}).fill('Подписка');
  await editor.getByLabel('Вид',{exact:true}).selectOption('mandatory');
  await editor.getByLabel('Уверенность',{exact:true}).selectOption('confirmed');
  await editor.getByLabel('Первая дата',{exact:true}).fill('2027-01-31');
  await editor.getByLabel('Периодичность',{exact:true}).selectOption('months');
  await editor.getByLabel('Повторять до (включительно)',{exact:true}).fill('2030-01-31');
  await editor.getByLabel('Правило дня',{exact:true}).selectOption('anchor');
  await editor.getByRole('button',{name:'Подтвердить и сохранить',exact:true}).click();
  await expect(editor).toHaveCount(0);assert.equal((await stored()).rowCount,1);
  await panel.getByLabel('Выбрать Подписка',{exact:true}).check();
  await planner.getByLabel('Начало',{exact:true}).fill('2027-02-27');
  await planner.getByLabel('Конец',{exact:true}).fill('2027-03-02');
  await planner.getByLabel('Ликвидные деньги на начало, ₽',{exact:true}).fill('500');
  await planner.getByLabel('Защищённый резерв, ₽',{exact:true}).fill('100');
  await planner.getByRole('button',{name:'Рассчитать без ИИ',exact:true}).click();
  const schedule=panel.getByRole('region',{name:'Денежные потоки и резерв по датам'});
  await expect(schedule).toBeVisible();await expect(schedule.getByRole('row').filter({hasText:'2027-02-28'})).toContainText('100 ₽');
  await expect(panel).toContainText('Полнота плана не заявлена');
  await panel.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.reload();await expect(page.getByRole('navigation',{name:'Разделы сайта',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Анализатор',exact:true}).click();await page.getByRole('button',{name:'Обязательства',exact:true}).click();
  await expect(panel.getByRole('row').filter({hasText:'Подписка'})).toBeVisible();
  await panel.getByRole('button',{name:'Приостановить',exact:true}).click();
  await expect(panel.getByLabel('Выбрать Подписка',{exact:true})).toBeDisabled();assert.equal((await stored()).rows[0].enabled,false);
  await panel.getByRole('button',{name:'Возобновить',exact:true}).click();
  await expect(panel.getByLabel('Выбрать Подписка',{exact:true})).toBeEnabled();
  await panel.getByRole('button',{name:'Удалить',exact:true}).click();
  assert.equal((await stored()).rowCount,1);
  await panel.getByRole('button',{name:'Удалить запись',exact:true}).click();
  await expect(panel).toContainText('Нет сохранённых потоков.');assert.equal((await stored()).rowCount,0);
  assert.equal((await pg.owner.query("SELECT count(*)::int AS n FROM finance.transaction WHERE user_id='operator'")).rows[0].n,3);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 }finally{await context.close();await browser.close();}
});
