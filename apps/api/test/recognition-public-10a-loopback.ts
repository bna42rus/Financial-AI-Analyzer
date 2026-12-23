/** Actual HTTP for isolated open-case diagnostics. No browser, proxy, redirects, or network target option. */
import {request as httpRequest} from 'node:http';
export type PublicDiagnosticHttpResponse=Readonly<{statusCode:number;json():unknown;cookies:readonly string[]}>;
export type PublicDiagnosticHttpPath='/auth/sign-in/email'|'/finance/analyzer-context'|'/finance/analyzer-chat'|'/finance/analyzer-task'|'/finance/analyzer-state';
const paths=new Set<string>(['/auth/sign-in/email','/finance/analyzer-context','/finance/analyzer-chat','/finance/analyzer-task','/finance/analyzer-state']);
export const isPublicDiagnosticHttpPath=(value:unknown):value is PublicDiagnosticHttpPath=>typeof value==='string'&&paths.has(value);
export const publicDiagnosticLoopback='127.0.0.1';
export function publicDiagnosticPost(port:number,path:PublicDiagnosticHttpPath,payload:Record<string,unknown>,origin:string,cookie?:string){
 return postLocal(port,path,payload,origin,cookie,false);
}
/** Only the dedicated structured-preview diagnostic calls this fixed path. */
export function publicDiagnosticNativePreview(port:number,payload:Record<string,unknown>,origin:string,cookie:string){
 return postLocal(port,'/finance/analyzer-propose',payload,origin,cookie,true);
}
function postLocal(port:number,path:string,payload:Record<string,unknown>,origin:string,cookie:string|undefined,preview:boolean){
 return new Promise<PublicDiagnosticHttpResponse>((resolve,reject)=>{
  const raw=JSON.stringify(payload);
  const localFailure=()=>Error('LOOPBACK_HTTP_REQUIRED');
  if((preview?path!=='/finance/analyzer-propose':!isPublicDiagnosticHttpPath(path))||!Number.isSafeInteger(port)||port<1||port>65535)return reject(localFailure());
  // node:http with a fixed numeric host and no proxy, redirects, or reused agent.
  const call=httpRequest({hostname:publicDiagnosticLoopback,port,path,method:'POST',agent:false,timeout:30_000,
   headers:{origin,'content-type':'application/json','content-length':Buffer.byteLength(raw),...(cookie?{cookie}:{})}},response=>{
   if(response.socket.remoteAddress!==publicDiagnosticLoopback||response.socket.remotePort!==port)return call.destroy(localFailure());
   const chunks:Buffer[]=[];let size=0;
   response.on('data',(chunk:Buffer)=>{
    size+=chunk.length;
    if(size>1_048_576)call.destroy(localFailure());else chunks.push(chunk);
   });
   response.once('error',()=>reject(localFailure()));
   response.once('end',()=>resolve({statusCode:response.statusCode??0,json:()=>JSON.parse(Buffer.concat(chunks).toString('utf8')),
    cookies:(response.headers['set-cookie']??[]).map(c=>c.split(';',1)[0]!)}));
  });
  call.once('timeout',()=>call.destroy(localFailure()));
  call.once('error',()=>reject(localFailure()));
  call.end(raw);
 });
}
