/** Compiled diagnostic served on the registered loopback browser origin.
 * Real BetterAuth, real Fastify task API and disposable PG; not a stock UI. */
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium,expect as playwrightExpect} from '@playwright/test';
import type {BrowserContext,Response} from '@playwright/test';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';

const expect=playwrightExpect.configure({timeout:8_000}),host='127.0.0.1';
const web=fileURLToPath(new URL('../../web/',import.meta.url));
const html='e2e/b121-coordinated-diagnostic.html',task='/finance/analyzer-task';
type Actor=Readonly<{email:string;password:string}>;
type Pin=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Input=Readonly<{origin:string;warm:{target:string};restart:()=>Promise<{target:string}>;owner:Actor;foreign:Actor;
 generation:string;text:string;verify:(status:number,value:unknown,scope:Pin,replay:boolean)=>NextRecognitionPublicationReply}>;
type GroupedPrefix=readonly [Readonly<{text:string;minor:string}>,Readonly<{text:string;minor:string}>];
const at=(target:string,path:string,method='POST')=>(res:Response)=>res.request().method()===method&&
 new URL(res.url()).origin===target&&new URL(res.url()).pathname===path;

export const runB121BrowserDiagnostic=(input:Input)=>runSignedTextBrowserDiagnostic(input,'b121');
export const runCategoryComparisonBrowserDiagnostic=(input:Input)=>runSignedTextBrowserDiagnostic(input,'category-comparison');
export const runHistoricalCategoryGrowthBrowserDiagnostic=(input:Input,prefix:GroupedPrefix)=>runSignedTextBrowserDiagnostic(input,'category-growth',prefix);
export const runExpenseOperandComparisonBrowserDiagnostic=(input:Input)=>runSignedTextBrowserDiagnostic(input,'expense-operand-comparison');
async function runSignedTextBrowserDiagnostic(input:Input,view:'b121'|'category-comparison'|'category-growth'|'expense-operand-comparison',prefix?:GroupedPrefix){
 const {origin,warm,owner,foreign,generation,text}=input,{target}=warm;
 const comparison=view!=='b121',history=view==='category-growth',operand=view==='expense-operand-comparison';
 assert.equal(!!prefix,history);
 const articleName=comparison?'Подписанное сравнение':'Подписанное уточнение';
 const heading=(replayed:boolean)=>(replayed?'Сохранённое ':'Новое ')+(comparison?'сравнение':'уточнение');
 const browserBinary=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 assert.ok(!browserBinary||isAbsolute(browserBinary));
 assert.equal(new URL(origin).hostname,host);assert.equal(new URL(target).hostname,host);
 const dir=await mkdtemp(join(tmpdir(),'cn-signed-text-diagnostic-'));
 const webRequire=createRequire(join(web,'package.json'));
 const {build}=await import(pathToFileURL(webRequire.resolve('vite')).href) as {build(options:unknown):Promise<unknown>};
 const files=new Map<string,{type:string;bytes:Buffer}>();
 const serve=createServer((request,response)=>{
  const file=files.get(new URL(request.url??'/',origin).pathname);
  if(request.method!=='GET'||!file){response.writeHead(404,{'cache-control':'no-store'});response.end();return;}
  response.writeHead(200,{'content-type':file.type,'cache-control':'no-store','referrer-policy':'no-referrer'});response.end(file.bytes);
 });
 let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
 try{
  await build({root:web,configFile:false,mode:'test',publicDir:false,logLevel:'silent',
   build:{outDir:dir,emptyOutDir:true,rolldownOptions:{input:join(web,html)}}});
  const pageBytes=await readFile(join(dir,html)),entry=/<script[^>]+src="([^"]+\.js)"/u.exec(pageBytes.toString('utf8'))?.[1];
  assert.ok(entry&&/^\/assets\/[A-Za-z0-9_-]+\.js$/u.test(entry));const js=await readFile(join(dir,entry.slice(1)));
  files.set('/'+html,{type:'text/html; charset=utf-8',bytes:pageBytes});files.set(entry,{type:'text/javascript; charset=utf-8',bytes:js});
  serve.listen(Number(new URL(origin).port),host);await once(serve,'listening');
  browser=await chromium.launch({executablePath:browserBinary,args:['--disable-dev-shm-usage'],timeout:12_000});
  const main=await browser.newContext({locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'}),
   other=await browser.newContext({locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
  let offNetwork=0,errors=0;
  async function login(ctx:BrowserContext,a:Actor){
   await ctx.route('**/*',r=>{if([origin,target].includes(new URL(r.request().url()).origin))return r.continue();offNetwork++;return r.abort();});
   const wire=await ctx.request.post(target+'/auth/sign-in/email',{headers:{origin},data:{email:a.email,password:a.password},timeout:10_000});
   assert.equal(wire.status(),200,await wire.text());
  }
  await login(main,owner);await login(other,foreign);
  const a=await main.request.post(target+'/finance/analyzer-chat',{headers:{origin},data:{id:randomUUID(),create:true},timeout:10_000});
  assert.equal(a.status(),200,await a.text());const chat=await a.json() as {id:string;chatEpoch:string};
  const b:Pin={id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch,generation,globalRevision:0,text};
  // History is formed by two genuine owner-signed normal requests in this
  // exact browser-authenticated chat, never an injected head or fake reply.
  for(const item of prefix??[]){
   const body={...b,id:randomUUID(),text:item.text};
   const earlier=await main.request.post(target+task,{headers:{origin},data:body,timeout:10_000});
   assert.equal(earlier.status(),200,await earlier.text());
   const row=await earlier.json() as NextRecognitionPublicationReply;
   assert.equal(row.id,body.id);assert.equal(row.result.status,'ok');assert.equal(row.result.understandingCalls,0);
   assert.match(String(row.result.planDigest),/^[a-f0-9]{64}$/u);
   assert.equal(row.answer.query?.grouping,'category');assert.equal(row.answer.analysis?.value,item.minor);
  }
  const link=origin+'/'+html+'#'+new URLSearchParams({id:b.id,chatId:b.chatId,chatEpoch:b.chatEpoch,generation,api:target,...(comparison?{view}:{})});
  const page=await main.newPage();page.setDefaultTimeout(9_000);page.setDefaultNavigationTimeout(11_000);
  page.on('pageerror',()=>{errors++;});
  const module=page.waitForResponse(at(origin,entry,'GET'));assert.equal((await page.goto(link))?.status(),200);
  const received=await module;assert.equal(received.status(),200);assert.deepEqual(await received.body(),js);
  await page.getByLabel('Проверочный вопрос',{exact:true}).fill(text);
  const [submitted]=await Promise.all([page.waitForResponse(at(target,task)),page.getByRole('button',{name:'Выполнить проверку'}).click()]);
  assert.deepEqual(submitted.request().postDataJSON(),b);assert.equal(submitted.status(),200);
  const original=input.verify(submitted.status(),await submitted.json(),b,false);
  const article=page.getByRole('article',{name:articleName});
  await expect(article.getByRole('heading',{name:heading(false)})).toBeVisible();
  assert.equal(await article.locator('p').textContent(),original.answer.text);
  const reloadUrl=page.url();assert.match(reloadUrl,/mode=read/u);assert.equal(new URL(reloadUrl).hash.includes(encodeURIComponent(text)),false);
  assert.equal((await input.restart()).target,target,'new actual API listener binds same diagnostic address');
  const [replay]=await Promise.all([page.waitForResponse(at(target,task)),page.reload()]);
  assert.deepEqual(replay.request().postDataJSON(),b);assert.equal(replay.status(),200);input.verify(replay.status(),await replay.json(),b,true);
  assert.equal(page.url(),reloadUrl);await expect(article.getByRole('heading',{name:heading(true)})).toBeVisible();
  assert.equal(await article.locator('p').textContent(),original.answer.text);
  const outsider=await other.newPage();outsider.setDefaultTimeout(9_000);outsider.on('pageerror',()=>{errors++;});await outsider.goto(link);
  await outsider.getByLabel('Проверочный вопрос',{exact:true}).fill(text);
  const [denied]=await Promise.all([outsider.waitForResponse(at(target,task)),outsider.getByRole('button',{name:'Выполнить проверку'}).click()]);
  assert.ok([403,404,409].includes(denied.status()));
  await expect(outsider.getByRole('alert')).toHaveAttribute('data-denial',String(denied.status()));await expect(outsider.getByRole('article')).toHaveCount(0);
  const stopped=await main.request.post(target+'/auth/sign-out',{headers:{origin},data:{},timeout:10_000});
  assert.equal(stopped.status(),200,await stopped.text());
  const [closed]=await Promise.all([page.waitForResponse(at(target,task)),page.reload()]);assert.equal(closed.status(),401);
  await expect(page.getByRole('alert')).toHaveAttribute('data-denial','401');await expect(article).toHaveCount(0);
  assert.deepEqual({offNetwork,errors},{offNetwork:0,errors:0});
  console.log(history?'B088_CATEGORY_GROWTH_CHROMIUM_DIAGNOSTIC':operand?'B084_EXPENSE_OPERAND_CHROMIUM_DIAGNOSTIC':comparison?'CATEGORY_COMPARISON_CHROMIUM_DIAGNOSTIC':'B121_CHROMIUM_DIAGNOSTIC',browser.version(),createHash('sha256').update(js).digest('hex'),
   (history?'ORIGINAL_B088':operand?'ORIGINAL_B084':comparison?'AUTHORED_COMPARISON':'ORIGINAL')+'_RENDERED; REAL_SAME_ID_RESTART_RELOAD; OUTSIDER_AND_SIGN_OUT_DARK');
 }finally{
  await browser?.close();
  if(serve.listening)await new Promise<void>((ok,bad)=>{serve.close(e=>e?bad(e):ok());serve.closeAllConnections();});
  await rm(dir,{recursive:true,force:true});
 }
}
