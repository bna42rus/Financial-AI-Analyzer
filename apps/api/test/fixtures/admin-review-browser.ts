/** Local build -> browser -> stock Fastify handler -> real PG18, with synthetic auth only. */
import assert from 'node:assert/strict';
import type {FastifyInstance} from 'fastify';
import {chromium,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
export async function inspectBuiltReview(api:FastifyInstance,origin:string,jar:Map<string,string>,reqId:string,question:string,final:string){
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,args:['--disable-dev-shm-usage']});
 try{
  const c=await browser.newContext({serviceWorkers:'block'});await c.addCookies([...jar].map(([name,value])=>({name,value,url:origin,secure:true,httpOnly:true,sameSite:'Strict'})));
  let opened=0;
  await c.route('**/*',async r=>{
   const url=new URL(r.request().url()),path=url.pathname;if(url.origin!==origin)return r.abort(); // never contact staging
   if(path==='/'||/^\/(?:assets|brand)\/[a-zA-Z0-9._-]+$/u.test(path)){
    const bytes=await readFile(new URL('../../../admin/dist'+(path==='/'?'/index.html':path),import.meta.url));
    return r.fulfill({body:bytes,contentType:path==='/'?'text/html':path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':'image/svg+xml'});
   }
   if(!path.startsWith('/control/')&&path!=='/session')return r.abort();
   const headers=await r.request().allHeaders();const res=await api.inject({method:r.request().method()==='POST'?'POST':'GET',url:path+url.search,headers:{origin,cookie:headers.cookie??'','content-type':headers['content-type']??'application/json'},...(r.request().method()==='POST'?{payload:r.request().postDataJSON()}:{})});
   if(path==='/control/analyzer-review-detail'){assert.equal(res.statusCode,200,res.body);opened++;}
   return r.fulfill({status:res.statusCode,contentType:'application/json',body:res.body});
  });
  const page=await c.newPage();await page.goto(origin+'/#users');await page.getByRole('link',{name:'Анализатор',exact:true}).click();
  await page.getByRole('button',{name:'Открыть запросы пользователей'}).click();assert.equal(opened,0);
  await page.getByRole('button',{name:new RegExp(reqId)}).click();const card=page.getByRole('article',{name:'Карточка запроса'});
  await expect(card).toContainText(question);await expect(card).toContainText('Исходные ответы модели');await expect(card).toContainText(final);
  await expect(card).toContainText('REVIEW_AUTHORED_NUMBER');await expect(card).toContainText('parts[0].text');assert.equal(opened,1);
  await page.getByRole('button',{name:'Закрыть карточку'}).click();await expect(card).toHaveCount(0);
 }finally{await browser.close();}
}
