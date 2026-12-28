import test from 'node:test';
import assert from 'node:assert/strict';
import {publicAddress,publicUrl} from '../src/analyzer-agent-public-net.ts';
import {createPublicWeb,parseWebConfig} from '../src/analyzer-agent-web.ts';
import {SourceBook} from '../../../packages/analyzer/src/agent/reference.ts';
import {AgentFacts} from '../../../packages/analyzer/src/agent/facts.ts';
import {AgentRegistry} from '../../../packages/analyzer/src/agent/registry.ts';
const config={searchEndpoint:'https://search.provider.org/search',officialHosts:['cbr.ru']},b={ownerId:'owner',requestId:'request',chatId:'chat',chatEpoch:'one',generation:'g',dataRevision:'r',accessRevision:'a',globalRevision:0};
test('only public HTTPS documents and approved vocabulary; no arbitrary user query or stale candidate',async()=>{
 for(const a of ['127.0.0.1','169.254.169.254','10.0.0.1','192.0.2.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1','2002::1'])assert.equal(publicAddress(a),false);
 assert.equal(publicAddress('8.8.8.8'),true);for(const u of ['http://cbr.ru/','https://user:pass@cbr.ru/','https://127.0.0.1/','https://host.local/','https://cbr.ru:444/'])assert.throws(()=>publicUrl(u));
 assert.throws(()=>parseWebConfig({...config,terms:{user:'Личный запрос 6000000'}}));
 const book=new SourceBook(b,'2099-12-28'),fs=new AgentFacts(b,128,s=>book.has(b,s));const urls:string[]=[];
 const web=createPublicWeb(config,b,book,'2099-12-28',performance.now()+8000,2,async(url,o)=>{
  o.takeTransfer();urls.push(url);const search=o.mode==='json';
  return {status:200,url,mime:search?'application/json':'text/html',bytes:Buffer.from(search?JSON.stringify({results:[{url:'https://cbr.ru/deposit',title:'Пример источника'}]}):'<p>Условия вклада зависят от срока размещения и возможности пополнения.</p>'),transfers:1};
 });
 const reg=new AgentRegistry({basis:b,check:async()=>b},fs,web.adapters),c=(tool:string,args:Record<string,unknown>)=>({id:'c1',tool,toolVersion:'1',args,bindings:[],after:[]});
 await assert.rejects(reg.execute(c('sources.search',{query:'мои операции'})));await assert.rejects(reg.execute(c('sources.read',{candidate:'w1'})));assert.equal(urls.length,0);
 const hits=await reg.execute(c('sources.search',{topics:['deposit']}));assert.equal(hits.facts.length,0);assert.equal(hits.web?.candidates?.[0]?.authority,'official');assert.ok(new URL(urls[0]!).searchParams.get('q')?.includes('вклады'));
 const data=await reg.execute(c('sources.read',{candidate:'w1'}));assert.equal(data.status,'partial');assert.equal(data.facts[0]?.sourceKind,'public');assert.equal(data.facts[0]?.unit,'text');
 assert.equal(book.get(b,data.facts[0]!.sourceRefs[0]!).url,'https://cbr.ru/deposit');const exhausted=await reg.execute(c('sources.read',{candidate:'w1'}));assert.equal(exhausted.warnings[0],'AGENT_EXTERNAL_LIMIT');assert.equal(urls.length,2);
});
test('failed source and unknown PDF are not a current rate; restart restores the remaining external budget',async()=>{
 const bday='2099-12-28',mk=(book:SourceBook,fn:Parameters<typeof createPublicWeb>[6])=>createPublicWeb(config,b,book,bday,performance.now()+8000,3,fn);
 for(const failure of ['403','pdf','timeout']){
  const pages:string[]=[];
  const fetcher:Parameters<typeof createPublicWeb>[6]=async(url,o)=>{o.takeTransfer();pages.push(o.mode);
   if(o.mode==='json')return {status:200,url,mime:'application/json',bytes:Buffer.from(JSON.stringify({results:[{url:'https://cbr.ru/conditions',title:'Условия'}]})),transfers:1};
   if(failure==='timeout')throw Error('AGENT_WEB_TIMEOUT');
   return {status:failure==='403'?403:200,url,mime:'application/pdf',bytes:Buffer.from('test'),transfers:1};
  };
  const make=(book:SourceBook)=>{const web=mk(book,fetcher);return {web,reg:new AgentRegistry({basis:b,check:async()=>b},new AgentFacts(b,128,s=>book.has(b,s)),web.adapters)};};
  const start=make(new SourceBook(b,bday)),call=(tool:string,args:Record<string,unknown>)=>({tool,id:'c1',args,toolVersion:'1',bindings:[],after:[]});
  const found=await start.reg.execute(call('sources.search',{topics:['deposit']}));
  const second=make(new SourceBook(b,bday));second.web.restore(found.web!);const inspected=await second.reg.execute(call('sources.read',{candidate:'w1'}));
  assert.equal(inspected.status,'unavailable');assert.deepEqual(inspected.facts,[]);assert.ok(inspected.warnings.length);assert.deepEqual(pages,['json','document']);
 }
});
