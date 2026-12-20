import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createServer as reserveSocket} from 'node:net';
import {isAbsolute,join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium,expect as playwrightExpect} from '@playwright/test';
import type {Page,Response} from '@playwright/test';
import {assertConnectedBrowserEntry} from '../../../scripts/connected-browser-entry.mts';
import {hashPassword,token} from '../src/crypto.ts';
import {createServer} from '../src/server.ts';
import {postgresFixture} from './postgres.ts';

// Standalone opt-in packaging smoke. Uses the real builder, two independent
// synthetic access realms and the existing disposable PG18 fixtures. It does
// not attest Recognition, run paid providers, contact a site or deploy.
const project=fileURLToPath(new URL('../../../',import.meta.url));
const host='127.0.0.1';
const read=(path:string)=>readFile(join(project,path));
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
const git=(...args:string[])=>execFileSync('git',args,{cwd:project,encoding:'utf8'}).trim();
const http=(port:number)=>`http://${host}:${port}`;
const expect=playwrightExpect.configure({timeout:15_000});
const reply=(origin:string,path:string,method='GET')=>(response:Response)=>
 response.request().method()===method&&new URL(response.url()).origin===origin&&new URL(response.url()).pathname===path;
async function reserve(){
 const socket=reserveSocket();
 const port=await new Promise<number>((resolve,reject)=>{
  socket.once('error',reject);socket.listen(0,host,()=>{
   const address=socket.address();if(address===null||typeof address==='string')return reject(Error('LOOPBACK_PORT_UNBOUND'));
   resolve(address.port);
  });
 });
 const release=()=>new Promise<void>((resolve,reject)=>{
  if(!socket.listening)return resolve();socket.close(err=>err?reject(err):resolve());
 });
 return {port,origin:http(port),release};
}
function code(secret:string){
 assert.match(secret,/^[A-Z2-7]{16,128}$/u);
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 const bits=[...secret].map(ch=>alphabet.indexOf(ch).toString(2).padStart(5,'0')).join('');
 const key=Buffer.from((bits.match(/.{8}/gu)??[]).map(b=>parseInt(b,2)));
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30_000)));
 const digest=createHmac('sha1',key).update(counter).digest(),offset=digest.at(-1)!&15;
 return ((digest.readUInt32BE(offset)&0x7fffffff)%1_000_000).toString().padStart(6,'0');
}
async function signIn(page:Page,api:string,credentials:{email:string;password:string}){
 const signed=page.waitForResponse(reply(api,'/auth/sign-in/email','POST'));
 await page.getByLabel('Почта',{exact:true}).fill(credentials.email);
 await page.getByLabel('Пароль',{exact:true}).fill(credentials.password);
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 assert.equal((await signed).status(),200);
}
async function diagnostics(page:Page,api:string){
 return page.evaluate(async url=>(await fetch(url,{credentials:'include'})).status,api+'/control/analyzer-diagnostics?days=7&errors=0');
}
async function preview(app:'web'|'admin',port:number){
 const root=join(project,'apps',app),resolved=createRequire(join(root,'package.json')).resolve('vite');
 const vite=await import(pathToFileURL(resolved).href) as {preview(options:unknown):Promise<{close():Promise<void>;resolvedUrls:{local:string[]}|null}>};
 const server=await vite.preview({root,configFile:join(root,'vite.config.ts'),mode:'test',envDir:false,
  logLevel:'silent',preview:{host,port,strictPort:true}});
 try{assert.deepEqual(server.resolvedUrls?.local,[http(port)+'/']);return server;}
 catch(error){await server.close();throw error;}
}

test('connected Finance and Control artifacts load modules and authenticate via real loopback PG18',
 {skip:process.env.CASHNEURO_CONNECTED_ARTIFACT_SMOKE!=='1',timeout:150_000},async t=>{
  const revision=git('rev-parse','--verify','HEAD^{commit}'),tree=git('rev-parse','--verify','HEAD^{tree}');
  assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
  assert.equal(process.versions.node.split('.')[0],'24');
  assert.equal(execFileSync('pnpm',['--version'],{cwd:project,encoding:'utf8'}).trim(),'11.25.0');
  const lock=await read('pnpm-lock.yaml');assert.deepEqual(lock,await read('node_modules/.pnpm/lock.yaml'));
  const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if(executablePath!==undefined)assert.ok(isAbsolute(executablePath));
  const close:(()=>Promise<unknown>)[]=[];
  t.after(async()=>{for(const cleanup of close){await cleanup();}});
  const pg=await postgresFixture();close.unshift(()=>pg.close());
  const dbVersion=(await pg.owner.query("SELECT current_setting('server_version_num') AS value")).rows[0]?.value;
  assert.match(dbVersion,/^18[0-9]{4}$/u);
  const ports:Awaited<ReturnType<typeof reserve>>[]=[];
  close.unshift(async()=>{for(const socket of ports)await socket.release();});
  for(let i=0;i<4;i++)ports.push(await reserve());
  const [webFront,adminFront,financeApi,controlApi]=ports;
  assert.ok(webFront&&adminFront&&financeApi&&controlApi);
  assert.equal(new Set(ports.map(p=>p.port)).size,4);
  const finance=await createServer({profile:'finance',pool:pg.finance,baseURL:financeApi.origin,origin:webFront.origin,
   authSecret:token(),wrappingKey:randomBytes(32),environment:'test'});
  const control=await createServer({profile:'control',pool:pg.control,baseURL:controlApi.origin,origin:adminFront.origin,
   authSecret:token(),wrappingKey:randomBytes(32),environment:'test'});
  close.unshift(()=>finance.close(),()=>control.close());
  await financeApi.release();await finance.fastify.listen({host,port:financeApi.port});
  await controlApi.release();await control.fastify.listen({host,port:controlApi.port});
  const user={email:'finance-'+randomUUID()+'@example.test',password:token()+'!Aa'};
  const admin={email:'control-'+randomUUID()+'@example.test',password:token()+'!Aa'};
  for(const [realm,id,who] of [['identity','customer',user],['control','owner',admin]] as const){
   await pg.owner.query(`INSERT INTO ${realm}.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic smoke',$2,true,now(),now())`,[id,who.email]);
   await pg.owner.query(`INSERT INTO ${realm}.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())`,[id+'-credential',id,await hashPassword(who.password)]);
  }
  await pg.owner.query("INSERT INTO identity.security_state(user_id,indefinite) VALUES('customer',true)");
  await pg.owner.query("INSERT INTO control.security_state(user_id,bootstrap_pending) VALUES('owner',true)");
  assert.equal((await (await fetch(financeApi.origin+'/health')).json()).profile,'finance');
  assert.equal((await (await fetch(controlApi.origin+'/health')).json()).profile,'control');
  const browser=await chromium.launch({executablePath,args:['--disable-dev-shm-usage']});
  close.unshift(()=>browser.close());
  for(const [app,profile,frontend,api,credentials] of [
   ['web','finance',webFront,financeApi,user],['admin','control',adminFront,controlApi,admin],
  ] as const){
   execFileSync(process.execPath,['scripts/build-connected-web.mjs',profile,revision],{cwd:project,timeout:45_000,
    env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',VITE_API_ORIGIN:api.origin,VITE_FINANCE_ORIGIN:webFront.origin,
     PNPM_CONFIG_OFFLINE:'true',PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN:'false',NODE_OPTIONS:'--max-old-space-size=620'},stdio:'pipe'});
   const dist=join('apps',app,'dist');
   const manifest={schema:'cashneuro-web-build/1',revision,profile,mode:'connected',apiOrigin:api.origin};
   assert.deepEqual(JSON.parse((await read(join(dist,'release.json'))).toString()),manifest);
   const module=await assertConnectedBrowserEntry(join(project,dist));
   const bytes=await read(join(dist,module));
   await frontend.release();const server=await preview(app,frontend.port);close.unshift(()=>server.close());
   const context=await browser.newContext({locale:'ru-RU',timezoneId:'Europe/Moscow',serviceWorkers:'block'});
   try{
    const allowed=new Set([frontend.origin,api.origin]),offTarget:string[]=[],errors:Error[]=[];
    await context.route('**/*',route=>{
     const origin=new URL(route.request().url()).origin;
     if(allowed.has(origin))return route.continue();offTarget.push(origin);return route.abort();
    });
    const page=await context.newPage();page.on('pageerror',error=>errors.push(error));
    const connected=page.waitForResponse(reply(api.origin,'/session'));
    const script=page.waitForResponse(reply(frontend.origin,'/'+module));
    const pageResponse=await page.goto(frontend.origin+(app==='web'?'/#login':'/#analyzer'));
    assert.equal(pageResponse?.status(),200);
    const browserEntry=await script;
    assert.equal(browserEntry.status(),200);assert.equal(browserEntry.request().resourceType(),'script');
    assert.match(browserEntry.headers()['content-type']??'',/javascript/u);
    assert.deepEqual(await browserEntry.body(),bytes);
    assert.ok([200,401].includes((await connected).status()));
    await expect(page.getByRole('button',{name:'Войти',exact:true})).toBeVisible();
    if(app==='admin')assert.equal(await diagnostics(page,api.origin),401);
    await signIn(page,api.origin,credentials);
    if(app==='admin'){
     const password=page.getByLabel('Текущий пароль',{exact:true});await password.waitFor();
     assert.equal(await diagnostics(page,api.origin),403);
     await password.fill(credentials.password);await page.getByRole('button',{name:'Начать настройку',exact:true}).click();
     await page.getByLabel('Код из приложения',{exact:true}).fill(code(await page.getByLabel('Ключ для ручной настройки',{exact:true}).inputValue()));
     await page.getByRole('button',{name:'Подтвердить',exact:true}).click();
     await page.getByRole('button',{name:'Коды сохранены',exact:true}).click();
     await expect(page.getByText('За выбранный период записей нет.',{exact:true})).toBeVisible();
     assert.equal(await diagnostics(page,api.origin),200);
     await page.reload();await expect(page.getByText('За выбранный период записей нет.',{exact:true})).toBeVisible();
    }else{
     const nav=page.getByRole('navigation',{name:'Разделы сайта',exact:true});await expect(nav).toBeVisible();
     await page.reload();await expect(nav).toBeVisible();
    }
    assert.deepEqual(offTarget,[]);assert.deepEqual(errors,[]);
    assert.deepEqual(await (await fetch(frontend.origin+'/release.json')).json(),manifest);
    t.diagnostic(JSON.stringify({profile,built:'staging',served:'compiled loopback preview',revision,tree,
     lockSha256:hash(lock),entry:module,entrySha256:hash(bytes),entryBytes:bytes.length,postgresVersionNum:dbVersion,
     authenticated:true,authorizedReload:true,totp:app==='admin',browserExternalRequests:offTarget.length,
     paidCalls:0,recognitionAttested:false,stagingInstalled:false}));
   }finally{await context.close();}
  }
  assert.equal(git('status','--porcelain','--untracked-files=normal'),'');
 });
