/** Test-only installed-style static Finance origin. No product startup,
 * deployed proxy, Vite dev middleware, route fallback or HTTP mocking. */
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {lstat,readdir,readFile,realpath} from 'node:fs/promises';
import {createServer as createListener,request as loopbackRequest} from 'node:http';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {isAbsolute,join} from 'node:path';
import {isDeepStrictEqual as same} from 'node:util';
import {assertConnectedBrowserEntry} from '../../../scripts/connected-browser-entry.mts';

const host='127.0.0.1';
const types=new Map([['html','text/html; charset=utf-8'],['js','text/javascript; charset=utf-8'],['mjs','text/javascript; charset=utf-8'],
 ['css','text/css; charset=utf-8'],['svg','image/svg+xml'],['png','image/png'],['ico','image/x-icon'],['jpg','image/jpeg'],['webp','image/webp'],
 ['woff','font/woff'],['woff2','font/woff2'],['wasm','application/wasm'],['json','application/json; charset=utf-8']]);
export const pilotSha256=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
export const pilotLoopbackOrigin=(port:number)=>{
 if(!Number.isSafeInteger(port)||port<39000||port>39999)throw Error('PILOT_BROWSER_PORT_DENIED');
 return 'http://'+host+':'+port;
};

export async function inspectPilotBrowserDistribution(dist:string,revision:string,origin:string){
 if(!isAbsolute(dist)||await realpath(dist)!==dist||!(await lstat(dist)).isDirectory())throw Error('PILOT_BROWSER_DIST_DENIED');
 const entry=await assertConnectedBrowserEntry(dist),files=new Map<string,Buffer>();
 let totalBytes=0;
 async function walk(dir:string,prefix=''){
  for(const record of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/u.test(record.name))throw Error('PILOT_BROWSER_PATH_DENIED');
   const name=prefix+record.name,path=join(dir,record.name);
   if(record.isDirectory()){await walk(path,name+'/');continue;}
   if(!record.isFile()||files.size>=256)throw Error('PILOT_BROWSER_FILE_DENIED');
   const f=await lstat(path);
   if(!f.isFile()||f.size>40_000_000||(totalBytes+=f.size)>150_000_000)throw Error('PILOT_BROWSER_FILE_DENIED');
   files.set(name,await readFile(path));
  }
 }
 await walk(dist);
 const proof=files.get('release.json'),html=files.get('index.html'),js=files.get(entry);
 if(!proof||proof.length>2048||!html||!js?.length||!same(JSON.parse(proof.toString('utf8')),
  {schema:'cashneuro-web-build/1',revision,profile:'finance',mode:'connected',apiOrigin:origin})||!js.includes(origin))
  throw Error('PILOT_BROWSER_COMPILED_ORIGIN_DENIED');
 const inventory=[...files].map(([path,bytes])=>Object.freeze({path,size:bytes.length,sha256:pilotSha256(bytes)}));
 const digest=pilotSha256(Buffer.from(JSON.stringify(inventory)));
 // No filesystem lookup per HTTP request. The response is the exact read-only
 // byte snapshot already hashed above, not a mutable path selected by input.
 return {entry,entrySha256:pilotSha256(js),digest,assetCount:files.size,
  staticAsset(req:IncomingMessage,res:ServerResponse):boolean{
   if(req.method!=='GET'||!req.url||req.url.startsWith('//')||req.url.includes('?'))return false;
   const name=req.url==='/'?'index.html':req.url.slice(1);
   if(name==='release.json')return false;
   const bytes=files.get(name);if(!bytes)return false;
   res.writeHead(200,{'content-type':types.get(name.split('.').at(-1)??'')??'application/octet-stream',
    'content-length':bytes.length,'cache-control':'no-store','x-content-type-options':'nosniff'});
   res.end(bytes);return true;
  }} as const;
}

const readPaths=new Set(['/health','/session','/public/maintenance','/access/maintenance','/access/tariffs','/finance/state','/finance/epoch']);
const postPaths=new Set(['/auth/sign-in/email','/finance/profile','/finance/imports','/finance/overview','/finance/summary','/access/profile/timezone',
 '/finance/analyzer-state','/finance/analyzer-context','/finance/analyzer-chat','/finance/analyzer-task','/finance/analyzer-query','/finance/assistant-profile']);
const responseHeaders=new Set(['content-type','content-length','cache-control','set-cookie','vary','referrer-policy','x-content-type-options','retry-after']);
const requestHeaders=new Set(['accept','content-type','content-length','origin','cookie','user-agent','referer','sec-fetch-mode','sec-fetch-site','sec-fetch-dest','sec-fetch-user']);

/** Fixed-address relay only for this browser fixture, never a deployment
 * component. Browser, normal API listener and Postgres are physically local.
 * No headers conveying extra authority and no synthetic responses on API
 * success. The only locally emitted statuses are transport rejection. */
export async function openPilotBrowserSocket(port:number,backendPort:number,distribution:Awaited<ReturnType<typeof inspectPilotBrowserDistribution>>,policy?:Readonly<{structuredPreviewOnly:true}>){
 const origin=pilotLoopbackOrigin(port),authority=new URL(origin).host;
 const backendAuthority=new URL(pilotLoopbackOrigin(backendPort)).host;
 if(backendPort===port)throw Error('PILOT_BROWSER_SOCKET_COLLISION');
 let active=false;
 const denied=new Set<string>();
 const listener=createListener((req,res)=>{
  const fail=(status:number)=>{if(res.headersSent){res.destroy();return;}res.writeHead(status,{'cache-control':'no-store'});res.end();};
  if(req.headers.host!==authority||req.headers.origin!==undefined&&req.headers.origin!==origin){fail(403);return;}
  if(distribution.staticAsset(req,res))return;
  if(!req.url||!(req.method==='GET'?readPaths.has(req.url):req.method==='POST'&&(postPaths.has(req.url)||policy?.structuredPreviewOnly===true&&req.url==='/finance/analyzer-propose'))){
   if(req.url&&/^\/[a-z0-9/-]{1,80}$/u.test(req.url)&&denied.size<16)denied.add(req.url);fail(404);return;
  }
  if(!active){fail(503);return;}
  const headers={...Object.fromEntries(Object.entries(req.headers).filter(([k])=>requestHeaders.has(k))),host:backendAuthority};
  const forwarded=loopbackRequest({host,port:backendPort,method:req.method,path:req.url,headers,agent:false,timeout:16000},reply=>{
   if(reply.socket.remoteAddress!==host||reply.socket.remotePort!==backendPort){reply.destroy();fail(502);return;}
   res.writeHead(reply.statusCode??502,Object.fromEntries(Object.entries(reply.headers).filter(([k])=>responseHeaders.has(k))));
   reply.once('error',()=>fail(502));reply.pipe(res);
  });
  forwarded.once('timeout',()=>forwarded.destroy());forwarded.once('error',()=>fail(502));
  req.once('aborted',()=>forwarded.destroy());res.once('close',()=>{if(!res.writableFinished)forwarded.destroy();});req.pipe(forwarded);
 });
 listener.listen(port,host);await once(listener,'listening');
 const local=listener.address();
 if(!local||typeof local!=='object'||local.address!==host||local.port!==port){listener.close();throw Error('PILOT_BROWSER_LOOPBACK_DENIED');}
 return {origin,activate(){active=true;},disable(){active=false;},deniedPaths:()=>[...denied].sort(),
  close:async()=>{active=false;await new Promise<void>((ok,bad)=>listener.close(e=>e?bad(e):ok()));}} as const;
}
