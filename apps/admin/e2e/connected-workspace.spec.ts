import {expect,test} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import type {ViteDevServer} from 'vite';

const api='http://127.0.0.1:3001',financeOrigin='https://finance.example.test';
let server:ViteDevServer,base:string;
test.beforeAll(async()=>{
 server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),cacheDir:'node_modules/.vite-connected-'+process.pid,
  server:{host:'127.0.0.1',port:0},define:{'import.meta.env.VITE_API_ORIGIN':JSON.stringify(api),'import.meta.env.VITE_FINANCE_ORIGIN':JSON.stringify(financeOrigin)}});
 await server.listen();base=server.resolvedUrls!.local[0]!;
});
test.afterAll(async()=>{await server?.close();});

test('tariff dialogs preserve the workspace edges and invitation link has one visible title',async({page})=>{
 const now=new Date().toISOString(),invitation='invite-fixture',url=financeOrigin+'/#invite?token=synthetic';
 await page.route(api+'/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true',
   'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const json=path==='/session'?{scope:'admin',name:'Тест'}:path==='/control/admin-preferences'?{timezone:'device'}:
   path==='/control/commerce-catalog'?{packs:[],plans:Array.from({length:12},(_,i)=>({id:'tariff-'+i,name:'Тест',duration:{kind:'days',count:i+1},priceMinor:'11900',aiQuota:2500,active:true,publicVisible:true}))}:
   path==='/control/workspace-invitations'?{invitations:[{id:invitation,email:'invitation@example.test',createdAt:now,expiresAt:now,state:'active',delivery:'sent',origin:'manual'}]}:
   {token:'synthetic'};
  await route.fulfill({headers,json});
 });
 await page.goto(base+'#tariffs');
 await page.addStyleTag({content:'html::-webkit-scrollbar{width:16px}'});
 const main=page.locator('main'),header=page.locator('[data-admin-shell] > header');
 const edges=async()=>Promise.all([main,header].map(l=>l.evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))));
 await expect(main.getByRole('button',{name:'Изменить',exact:true}).first()).toBeVisible();
 const initial=await edges();
 for(const action of ['Добавить тариф','Изменить','Удалить']){
  await main.getByRole('button',{name:action,exact:true}).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-scroll-locked','1');
  await expect.poll(edges).toEqual(initial);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(edges).toEqual(initial);
 }
 await page.getByRole('link',{name:'Приглашения',exact:true}).click();
 await page.getByText('Подробнее',{exact:true}).click();
 await page.getByRole('button',{name:'Показать ссылку'}).click();
 const dialog=page.getByRole('dialog',{name:'Ссылка приглашения'});
 await expect(dialog.getByText('Ссылка приглашения',{exact:true})).toHaveCount(1);
 await expect(dialog.getByRole('textbox',{name:'Ссылка приглашения'})).toHaveValue(url);
 await expect(dialog.getByRole('button',{name:'Скопировать ссылку'})).toBeVisible();
});

test('Analyzer shows active dispatch and exports only the supplied safe diagnostic record',async({page})=>{
 const projection={version:'cashneuro-analyzer-diagnostics/1',generatedAt:'2026-12-05T07:00:00Z',sampleLimited:false,omitted:0,
  summary:{requests:1,pending:1,dispatching:1,completed:0,limited:0,errors:0,calls:0,unknown:0,paid_atoms:'0',held_atoms:'2250000000',
   timing_samples:0,avg_server_ms:null},records:[{bucket:'2026-12-05T07:00:00Z',status:'pending',route:'strong_direct',code:null,
   cause:null,server_ms:null,calls:0,unknown:0,paid_atoms:'0',held_atoms:'2250000000',models:['deepseek-ai/DeepSeek-V4-Pro']}]};
 await page.route(api+'/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true',
   'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const json=path==='/control/analyzer-sources'?{version:'cashneuro-reference-status/1',sources:[]}:path==='/control/analyzer-diagnostics'?projection:path==='/session'?{scope:'admin',name:'Тест'}:{timezone:'device'};
  await route.fulfill({headers,json});
 });
 await page.goto(base+'#analyzer');
 await expect(page.getByText('1, отправлено модели: 1')).toBeVisible();
 await expect(page.getByText('В обработке',{exact:true})).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const event=page.waitForEvent('download');
 await page.getByRole('button',{name:'Скачать журнал JSON'}).click();
 const download=await event;
 expect(download.suggestedFilename()).toBe('cashneuro-analyzer-2026-12-05.json');
 const bytes=await download.createReadStream(),parts:Buffer[]=[];
 for await(const part of bytes)parts.push(Buffer.from(part));
 expect(JSON.parse(Buffer.concat(parts).toString('utf8'))).toEqual(projection);
});


test('Analyzer diagnostics export strips private extra fields and separates retained monetary receipts',async({page})=>{
 const projection={version:'cashneuro-analyzer-diagnostics/1',generatedAt:'2026-12-05T07:00:00Z',sampleLimited:false,omitted:0,
  summary:{requests:1,pending:0,dispatching:0,completed:1,limited:0,errors:0,calls:1,unknown:0,paid_atoms:'1000000',held_atoms:'0',timing_samples:1,avg_server_ms:100,p50_server_ms:100,p95_server_ms:100,cancelled:0,unrelated:0,recovered:1},
  routeCounts:{strong_escalated:1},monetary:{calls:3,paid_atoms:'3000000',held_atoms:'0',detached_calls:2,detached_paid_atoms:'2000000',detached_held_atoms:'0',outstanding_unknown:1,outstanding_active:0,outstanding_held_atoms:'500000000'},
  records:[{bucket:'2026-12-05T07:00:00Z',status:'completed',route:'strong_escalated',cause:'invalid_review',code:null,server_ms:100,calls:1,unknown:0,paid_atoms:'1000000',held_atoms:'0',models:['deepseek-ai/DeepSeek-V4-Pro']} ]};
 let malformed=false;const privateMarker='private-synthetic-question';
 await page.route(api+'/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  const json=path==='/control/analyzer-sources'?{version:'cashneuro-reference-status/1',sources:[]}:path==='/control/analyzer-diagnostics'?(malformed?{...projection,summary:{...projection.summary,paid_atoms:'not-an-integer'}}:{...projection,privateMarker,records:projection.records.map(r=>({...r,question:privateMarker,user_id:privateMarker})),monetary:{...projection.monetary,payload:privateMarker}}):path==='/session'?{scope:'admin',name:'Тест'}:{timezone:'device'};
  await route.fulfill({headers,json});
 });
 await page.goto(base+'#analyzer');
 await expect(page.getByText('Требуют сверки (все даты)',{exact:true})).toBeVisible();
 await expect(page.getByText('Переключение на сильную модель',{exact:true})).toBeVisible();
 await expect(page.getByText(privateMarker)).toHaveCount(0);
 await expect(page.getByText('Есть неподтверждённые списания.',{exact:false})).toBeVisible();
 const event=page.waitForEvent('download');await page.getByRole('button',{name:'Скачать журнал JSON'}).click();const download=await event;
 const bytes=await download.createReadStream(),parts:Buffer[]=[];for await(const part of bytes)parts.push(Buffer.from(part));
 expect(JSON.parse(Buffer.concat(parts).toString('utf8'))).toEqual(projection);
 malformed=true;await page.getByRole('button',{name:'Обновить журнал'}).click();await expect(page.getByRole('alert')).toContainText('Ответ не прошёл проверку формата');
 await expect(page.getByRole('button',{name:'Скачать журнал JSON'})).toBeDisabled();
 malformed=false;await page.getByRole('button',{name:'Обновить журнал'}).click();await expect(page.getByRole('button',{name:'Скачать журнал JSON'})).toBeEnabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('Analyzer sources: grouped incident, readable values and responsive actions',async({page})=>{
 let clicks=0;
 const source={id:'mortgage_rural',title:'Сельская ипотека',status:'outage',expected:'values',quality:'values',stale:false,
  incidentSince:'2026-12-24T11:00:00Z',recoveredAt:null,lastSnapshot:'2026-12-23T12:00:00Z',checkedAt:'2026-12-24T11:00:00Z',
  attempts:[{role:'primary',url:'https://example.test/1',status:'failed',error:'HTTP_403'},{role:'reserve',url:'https://example.test/2',status:'failed',error:'TIMEOUT_OR_ABORT'}],
  documents:[{code:null,title:'Официальная справка',url:'https://example.test/1',at:'2026-12-23T12:00:00Z',published:null,facts:[{label:'Диапазон',value:'0,1–3% годовых'}],notice:'Не ставка договора.'}]};
 const diagnostic={version:'cashneuro-analyzer-diagnostics/1',generatedAt:'2026-12-25T07:00:00Z',sampleLimited:false,omitted:0,
  summary:{requests:0,completed:0,limited:0,errors:0,calls:0,unknown:0,paid_atoms:'0',held_atoms:'0',timing_samples:0,avg_server_ms:null},records:[]};
 await page.route(api+'/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(path==='/control/analyzer-sources/recheck'){expect(route.request().postDataJSON()).toEqual({id:'mortgage_rural'});clicks++;return route.fulfill({status:202,headers,json:{queued:true}});}
  const json=path==='/control/analyzer-sources'?{version:'cashneuro-reference-status/1',sources:[source]}:path==='/control/analyzer-diagnostics'?diagnostic:path==='/session'?{scope:'admin',name:'Тест'}:{timezone:'device'};
  return route.fulfill({headers,json});
 });
 await page.goto(base+'#analyzer');await expect(page.getByText('Требуют внимания: 1')).toBeVisible();
 const a=await page.getByRole('button',{name:'Обновить журнал'}).boundingBox(),b=await page.getByRole('button',{name:'Скачать журнал JSON'}).boundingBox();
 expect(a&&b&&Math.abs(a.height-b.height)<1).toBeTruthy();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 const check=page.getByRole('checkbox',{name:'Только ошибки и ограничения'});await check.check();await expect(check).toBeChecked();
 const cb=await check.boundingBox(),lab=await check.locator('..').boundingBox();expect(cb&&lab&&cb.width<30&&Math.abs(cb.y+cb.height/2-lab.y-lab.height/2)<2).toBeTruthy();
 await page.getByText('Все источники (1)').click();await page.getByText('Сельская ипотека · Нужна проверка',{exact:true}).click();
 await page.getByText('Данные, доступные анализатору').click();await expect(page.getByText('Диапазон: 0,1–3% годовых')).toBeVisible();
 await page.getByRole('button',{name:'Проверить повторно'}).click();await expect(page.getByRole('button',{name:'Проверка в очереди'})).toBeDisabled();expect(clicks).toBe(1);
});

test('cached tab appears before background response; refresh replaces it and auth loss clears it',async({page})=>{
 let n=0,revisit=false,release!:()=>void,session=true;const gate=new Promise<void>(r=>{release=r;});
 await page.route(api+'/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  if(!session)return route.fulfill({status:401,headers,json:{code:'AUTH_REQUIRED'}});
  if(path==='/control/workspace-requests'){if(revisit){n++;await gate;}return route.fulfill({headers,json:{requests:[{id:'q',type:'deletion',at:'2026-10-10T00:00:00Z',email:revisit?'fresh@example.test':'first@example.test'}]}});}
  return route.fulfill({headers,json:path==='/session'?{scope:'admin',name:'A',email:'a@example.test'}:path==='/control/admin-preferences'?{timezone:'device'}:{orders:[]}});
 });
 await page.goto(base+'#requests');
 const nav=page.getByRole('navigation',{name:'Разделы админки'});
 await expect(page.getByText('first@example.test',{exact:true})).toBeVisible();
 await nav.getByRole('link',{name:'Платежи',exact:true}).click();await expect(page.getByRole('heading',{name:'Платежи',exact:true})).toBeVisible();
 revisit=true;await nav.getByRole('link',{name:'Заявки',exact:true}).click();
 await expect(page.getByText('first@example.test',{exact:true})).toBeVisible();
 await expect(page.getByText('Загружаем заявки…')).toHaveCount(0);
 await expect.poll(()=>n).toBeGreaterThan(0);release();await expect(page.getByText('fresh@example.test',{exact:true})).toBeVisible();
 session=false;await page.getByRole('button',{name:'Обновить данные'}).click();
 await expect(nav).toHaveCount(0);await expect(page.getByText('fresh@example.test',{exact:true})).toHaveCount(0);
});

test('administrator opens one private analyzer thread and clears it on page changes',async({page})=>{
 const q='<script>neverRun()</script> Мой вопрос',id='00000000-0000-4000-8000-000000000022',next='00000000-0000-4000-8000-000000000023',at='2026-12-30T06:00:00.000000Z';let reads=0;
 await page.route(api+'/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,headers={'Access-Control-Allow-Origin':new URL(base).origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let json:any={};
  if(path==='/control/accesses')json={users:[],tariffs:[],hasMore:false};
  if(path==='/session')json={scope:'admin',name:'Тест'};
  if(path==='/control/admin-preferences')json={timezone:'device'};
  if(path==='/control/analyzer-review-page'){const older=!!req.postDataJSON()?.cursor;json={hasMore:!older,nextCursor:older?null:{at,owner:'synthetic',request:id},rows:[{at,owner:'synthetic',request:older?next:id,state:'completed',notes:1,issues:0}]};}
  if(path==='/control/analyzer-review-detail'){reads++;json={at,request:id,state:'completed',published:true,receipt:true,question:q,answer:'Сохранённый итог',calls:[{step:0,state:'received',phase:'agent_action',value:{kind:'finish',parts:[{type:'answer',text:'Исходный ответ'}]}}],notes:[{code:'REVIEW_AUTHORED_NUMBER',path:'parts[0].text',step:0}],errors:[]};}
  await route.fulfill({headers,json});
 });
 await page.goto(base+'#users');await page.getByRole('link',{name:'Анализатор',exact:true}).click();
 await expect(page.getByRole('button',{name:'Открыть запросы пользователей'})).toBeVisible();expect(reads).toBe(0);
 await page.getByRole('button',{name:'Открыть запросы пользователей'}).click();await expect(page.getByRole('button',{name:new RegExp(id)})).toBeVisible();expect(reads).toBe(0);
 await page.getByRole('button',{name:new RegExp(id)}).click();const card=page.getByRole('article',{name:'Карточка запроса'});
 await expect(card).toContainText(q);await expect(card).toContainText('Исходный ответ');await expect(card).toContainText('Сохранённый итог');await expect(card).toContainText('REVIEW_AUTHORED_NUMBER');
 await expect(card.locator('script')).toHaveCount(0);await page.getByRole('button',{name:'Дальше по журналу'}).click();await expect(card).toHaveCount(0);await expect(page.getByRole('button',{name:new RegExp(next)})).toBeVisible();await page.getByRole('button',{name:'К началу'}).click();await expect(page.getByRole('button',{name:new RegExp(id)})).toBeVisible();
 await page.getByRole('button',{name:'Скрыть запросы'}).click();await expect(page.getByText(q,{exact:true})).toHaveCount(0);
});
