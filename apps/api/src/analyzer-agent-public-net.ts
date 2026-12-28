/** Public document reader. No ambient fetch cookies/proxy, private resolver
 * endpoint, shell, browser, cookies or credentials supplied by the model. */
import {lookup as nodeLookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import {request} from 'node:https';
const refused=():never=>{throw new TypeError('AGENT_WEB_DESTINATION_DENIED');};
const deny4=new BlockList();
for(const [ip,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.31.196.0',24],['192.52.193.0',24],['192.88.99.0',24],['192.168.0.0',16],['192.175.48.0',24],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]] as const)deny4.addSubnet(ip,prefix,'ipv4');
const unicast=new BlockList(),deny6=new BlockList();unicast.addSubnet('2000::',3,'ipv6');
for(const [ip,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['2620:4f:8000::',48],['3fff::',20]] as const)deny6.addSubnet(ip,prefix,'ipv6');
export function publicAddress(ip:string){const family=isIP(ip);
 return !ip.includes('%')&&(family===4?!deny4.check(ip,'ipv4'):family===6&&unicast.check(ip,'ipv6')&&!deny6.check(ip,'ipv6'));}
export function publicUrl(raw:string):URL{
 if(typeof raw!=='string'||raw.length>1500||/[\u0000-\u0020\\]/u.test(raw))return refused();
 let u:URL;try{u=new URL(raw);}catch{return refused();}
 const h=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.port||u.username||u.password||!h.includes('.')||isIP(h)||h.includes(':')||h.includes('[')||h.endsWith('.')||
  /(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|example|onion|arpa)$/u.test(h)||!h.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(p)))return refused();
 u.hash='';return u;
}
export type RemoteBody={status:number;url:string;mime:string;bytes:Buffer;transfers:number};
type Resolved={address:string;family:number};
const boundedTime=async<T>(op:Promise<T>,ms:number):Promise<T>=>{let timer:ReturnType<typeof setTimeout>|undefined;
 try{return await Promise.race([op,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('AGENT_WEB_TIMEOUT')),ms);})]);}finally{clearTimeout(timer);}};
export async function fetchPublicDocument(raw:string,opts:{mode:'json'|'document';deadline:number;takeTransfer:()=>void}):Promise<RemoteBody>{
 let u=publicUrl(raw),transfers=0;const until=Math.min(opts.deadline,performance.now()+8000);
 for(let redirects=0;redirects<=2;redirects++){
  const left=Math.floor(until-performance.now());if(left<=0)throw new Error('AGENT_WEB_TIMEOUT');
  opts.takeTransfer();transfers++;
  const resolved:Resolved[]=await boundedTime(nodeLookup(u.hostname,{all:true,verbatim:true}),left);
  if(!resolved.length||resolved.length>32||resolved.some(r=>!publicAddress(r.address)||isIP(r.address)!==r.family))return refused();
  const addr=resolved.find(a=>a.family===4)??resolved[0]!;
  const resp=await new Promise<{status:number;location?:string;mime:string;bytes:Buffer}>((ok,no)=>{
   const remain=Math.floor(until-performance.now());if(remain<=0)return no(new Error('AGENT_WEB_TIMEOUT'));
   const req=request(u,{method:'GET',agent:false,servername:u.hostname,rejectUnauthorized:true,family:addr.family,
    // Pin the already checked address for this TLS connection while preserving
    // normal hostname/certificate verification. Never re-resolve for connect.
    lookup:(_h,options,cb)=>{if(options.all)(cb as unknown as (e:null,r:Resolved[])=>void)(null,[addr]);else cb(null,addr.address,addr.family);},
    headers:{Accept:opts.mode==='json'?'application/json':'text/html,text/plain,application/pdf','Accept-Encoding':'identity','User-Agent':'CashNeuro-Public-Reference/1'},
    signal:AbortSignal.timeout(remain)},r=>{
    const status=r.statusCode??0,mime=String(r.headers['content-type']??'').toLowerCase().split(';')[0]!.trim(),redir=[301,302,303,307,308].includes(status);
    if(redir||status!==200){r.destroy();return ok({status,location:r.headers.location,mime,bytes:Buffer.alloc(0)});}
    if(r.headers['content-encoding']&&!/^identity$/iu.test(r.headers['content-encoding'])||
      !(opts.mode==='json'?mime==='application/json':['text/plain','text/html','application/xhtml+xml','application/pdf'].includes(mime))){
      r.destroy();return no(new Error('AGENT_WEB_TYPE_UNSUPPORTED'));}
    const cap=mime==='application/pdf'?1_000_000:256_000;if(Number(r.headers['content-length']??0)>cap){r.destroy();return no(new Error('AGENT_WEB_SIZE_LIMIT'));}
    let n=0;const chunks:Buffer[]=[];r.on('error',no);r.on('aborted',()=>no(new Error('AGENT_WEB_PARTIAL_BODY')));r.on('data',(b:Buffer)=>{n+=b.length;if(n>cap){r.destroy();no(new Error('AGENT_WEB_SIZE_LIMIT'));}else chunks.push(b);});r.on('end',()=>ok({status,mime,bytes:Buffer.concat(chunks,n)}));
   });req.on('socket',socket=>socket.once('secureConnect',()=>{
    const remote=socket.remoteAddress?.replace(/^::ffff:(?=\d+\.)/iu,'');if(!remote||!publicAddress(remote)||remote!==addr.address)req.destroy(new Error('AGENT_WEB_PEER_MISMATCH'));
   }));req.on('error',no);req.end();
  });
  if([301,302,303,307,308].includes(resp.status)){
   // Search terms are public taxonomy only, but the configured provider must
   // not redirect the search request to an unrelated service.
   if(!resp.location||redirects===2)throw new Error('AGENT_WEB_REDIRECT_LIMIT');
   const dest=publicUrl(new URL(resp.location,u).href);if(opts.mode==='json'&&dest.origin!==u.origin)return refused();u=dest;continue;
  }
  return {...resp,url:u.href,transfers};
 }
 throw new Error('AGENT_WEB_REDIRECT_LIMIT');
}
