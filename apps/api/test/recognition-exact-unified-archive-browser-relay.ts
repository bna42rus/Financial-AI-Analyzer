/** Test-only finite compiled Finance sign-in relay. It is physically closed
 * before the separate pilot directly binds the same real browser origin.
 * It never changes body, cookie, origin, request identifiers or responses. */
import {once} from 'node:events';
import {createServer,request} from 'node:http';
import {pilotLoopbackOrigin,type inspectPilotBrowserDistribution} from './recognition-synthetic-pilot-browser-socket.ts';

const host='127.0.0.1';
export const archivedBrowserPilotPath='/__test/cashneuro/exact-archive-pilot';
export const archivedBrowserPilotRun=archivedBrowserPilotPath+'/run';
export const archivedBrowserPilotState=archivedBrowserPilotPath+'/state';
const stockGets=new Set(['/health','/session','/public/maintenance','/access/maintenance','/access/tariffs','/finance/state','/finance/epoch']);
const stockPosts=new Set(['/auth/sign-in/email','/access/profile/timezone','/finance/profile','/finance/overview','/finance/summary','/finance/imports']);
const requestHeaders=new Set(['accept','content-type','content-length','origin','cookie','user-agent','referer','sec-fetch-mode','sec-fetch-site','sec-fetch-dest','sec-fetch-user']);
const replyHeaders=new Set(['content-type','content-length','cache-control','set-cookie','vary','referrer-policy','x-content-type-options',
 'content-security-policy','cross-origin-resource-policy','retry-after']);

export async function openExactArchiveBrowserRelay(port:number,backendPort:number,compiled:Awaited<ReturnType<typeof inspectPilotBrowserDistribution>>){
 const origin=pilotLoopbackOrigin(port),authority=new URL(origin).host,backendAuthority=new URL(pilotLoopbackOrigin(backendPort)).host;
 if(backendPort===port)throw Error('ARCHIVE_BROWSER_RELAY_PORT_COLLISION');
 const listener=createServer((req,res)=>{
  const fail=(status:number)=>{if(res.headersSent){res.destroy();return;}res.writeHead(status,{'cache-control':'no-store'});res.end();};
  if(req.headers.host!==authority||req.headers.origin!==undefined&&req.headers.origin!==origin){fail(403);return;}
  if(compiled.staticAsset(req,res))return;
  if(!req.url||!(req.method==='GET'?stockGets.has(req.url):req.method==='POST'&&stockPosts.has(req.url))){fail(404);return;}
  const headers={...Object.fromEntries(Object.entries(req.headers).filter(([k])=>requestHeaders.has(k))),host:backendAuthority};
  const forwarded=request({host,port:backendPort,method:req.method,path:req.url,headers,agent:false,timeout:14000},reply=>{
   if(reply.socket.remoteAddress!==host||reply.socket.remotePort!==backendPort){reply.destroy();fail(502);return;}
   res.writeHead(reply.statusCode??502,Object.fromEntries(Object.entries(reply.headers).filter(([k])=>replyHeaders.has(k))));
   reply.once('error',()=>fail(502));reply.pipe(res);
  });
  forwarded.once('error',()=>fail(502));forwarded.once('timeout',()=>forwarded.destroy());
  req.once('aborted',()=>forwarded.destroy());res.once('close',()=>{if(!res.writableFinished)forwarded.destroy();});req.pipe(forwarded);
 });
 listener.listen(port,host);await once(listener,'listening');
 const addr=listener.address();
 if(!addr||typeof addr==='string'||addr.address!==host||addr.port!==port){listener.close();throw Error('ARCHIVE_BROWSER_WRONG_SOCKET');}
 return {origin,close:async()=>new Promise<void>((ok,bad)=>{
  listener.close(e=>e?bad(e):ok());
  // Only this test-only sign-in relay is being retired. Do not retain a
  // browser keepalive across the subsequent direct same-origin bind.
  listener.closeAllConnections();
 })} as const;
}
