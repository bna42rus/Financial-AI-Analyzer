/** A deliberately exact one-turn diagnostic scope, no reconstruction from DOM
 * labels and no silent allowance for unknown export fields. */
import {isDeepStrictEqual} from 'node:util';
import {parseAnalyzerDiagnostics} from '../../admin/src/analyzer-diagnostics.ts';

type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x:unknown,keys:readonly string[]):x is Obj=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const bucket=(x:unknown)=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&Date.parse(x)%3_600_000===0;
const top=['version','generatedAt','from','through','errorsOnly','sampleLimited','summary','routeCounts','monetary','omitted','records'];
const rows=['bucket','release','status','route','cause','code','server_ms','calls','unknown','paid_atoms','held_atoms','models','dispatching'];

export function verifiedSingleControlProjection(raw:unknown,n:0|1,release:string|null,expectedBucket?:string) {
 const p=parseAnalyzerDiagnostics(raw);
 if((release!==null&&!/^[a-f0-9]{64}$/u.test(release))||!p||!exact(raw,top)||!Array.isArray(raw.records)||
    !isDeepStrictEqual(p,raw)||p.records.length!==n||p.sampleLimited||p.omitted!==0||p.errorsOnly!==false||
    !isDeepStrictEqual(p.summary,{requests:n,completed:n,errors:0,limited:0,calls:0,unknown:0,paid_atoms:'0',held_atoms:'0',
       timing_samples:0,avg_server_ms:null,pending:0,dispatching:0,cancelled:0,unrelated:0,recovered:0,
       p50_server_ms:null,p95_server_ms:null})||
    !isDeepStrictEqual(p.routeCounts,n?{server:1}:{})||
    !isDeepStrictEqual(p.monetary,{calls:0,paid_atoms:'0',held_atoms:'0',detached_calls:0,detached_paid_atoms:'0',
       detached_held_atoms:'0',outstanding_unknown:0,outstanding_active:0,outstanding_held_atoms:'0'}))return null;
 if(n){
   const r=raw.records[0];
   if(!exact(r,rows)||!bucket(r.bucket)||!expectedBucket||typeof r.bucket!=='string'||
      Date.parse(r.bucket)!==Date.parse(expectedBucket)||!isDeepStrictEqual(r,{bucket:r.bucket,release,status:'completed',route:'server',
       cause:null,code:null,server_ms:null,calls:0,unknown:0,paid_atoms:'0',held_atoms:'0',models:[],dispatching:0}))return null;
 }
 return p;
}

export function exactBrowserControlDownload(api:unknown,bytes:Buffer,n:0|1,release:string|null,expectedBucket?:string){
 const proof=verifiedSingleControlProjection(api,n,release,expectedBucket);
 if(!proof||bytes.length===0||bytes.length>20_000)return false;
 return bytes.equals(Buffer.from(JSON.stringify(proof,null,2),'utf8'));
}
