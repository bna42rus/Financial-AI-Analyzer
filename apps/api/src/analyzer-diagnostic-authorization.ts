/** Owner-issued single-slot operator smoke. This is NOT acceptance evidence, and
 * its directory, permit syntax, project and HTTP selector are disjoint. */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open,lstat} from 'node:fs/promises';
import {rubAtoms,tokenCost} from '../../../packages/analyzer/src/cost.ts';
import type {DispatchBound,TokenPrice} from '../../../packages/analyzer/src/cost.ts';
import {costPolicy} from './analyzer-cost.ts';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u,digest=/^[a-f0-9]{64}$/u;
export const diagnosticDirectory='/etc/cashneuro-analyzer-diagnostics';
const fail=():never=>{throw Error('STAGING_DIAGNOSTIC_DENIED');};
const isRecord=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v:Record<string,unknown>,fields:string[])=>Object.keys(v).sort().join('|')===fields.sort().join('|');
export const rub=(atoms:bigint)=>(atoms/rubAtoms)+'.'+(atoms%rubAtoms).toString().padStart(9,'0');
export async function readDiagnostic(run:string){
 if(!uuid.test(run))return fail();
 for(const path of ['/etc',diagnosticDirectory]){const d=await lstat(path);if(!d.isDirectory()||d.uid!==0||(d.mode&0o022)!==0)return fail();}
 const f=await open(diagnosticDirectory+'/'+run+'.json',constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const st=await f.stat();if(!st.isFile()||st.uid!==0||st.nlink!==1||(st.mode&0o022)!==0||st.size<1||st.size>4096)return fail();
  const raw=await f.readFile();if(st.size!==raw.length)return fail();
  return {value:JSON.parse(raw.toString('utf8')) as unknown,hash:createHash('sha256').update(raw).digest('hex')};
 }finally{await f.close();}
}
export function admitDiagnostic(raw:unknown,run:string,owner:string,source:string,body:unknown,now:Date,cwd:string,bound:DispatchBound,price:TokenPrice){
 if(!isRecord(raw)||!isRecord(body)||!keys(raw,['version','run','request','user','source','sha','bodyHash','seal','start','end','capAtoms'])||
  !keys(body,['id','chatId','chatEpoch','generation','globalRevision','text'])||raw.version!=='cashneuro-staging-diagnostic/1'||
  raw.run!==run||!uuid.test(run)||!uuid.test(String(raw.request))||body.id!==raw.request||raw.user!==owner||!owner||
  raw.source!==source||!digest.test(source)||typeof raw.sha!=='string'||!/^[a-f0-9]{40}$/u.test(raw.sha)||
  cwd!=='/srv/cashneuro/staging/backend-releases/'+raw.sha+'/apps/api'||typeof raw.seal!=='string'||!digest.test(raw.seal)||
  !uuid.test(String(body.chatId))||typeof body.text!=='string'||Object.values(body).some(v=>typeof v!=='string'&&typeof v!=='number')||
  createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(body).sort(([a],[b])=>a<b?-1:1)))).digest('hex')!==raw.bodyHash)return fail();
 const iso=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 if(!iso(raw.start)||!iso(raw.end)||now.getTime()<Date.parse(raw.start)||now.getTime()>=Date.parse(raw.end)||Date.parse(raw.end)-Date.parse(raw.start)>300_000||
  typeof raw.capAtoms!=='string'||!/^\d{1,11}$/u.test(raw.capAtoms)||bound.modelVersion!=='openai/gpt-oss-120b'||bound.inputTokens!==131072||bound.outputTokens!==2400)return fail();
 const quote=tokenCost(price,bound.inputTokens,bound.outputTokens);
 if(quote<=0n||quote>BigInt(raw.capAtoms)||BigInt(raw.capAtoms)>10n*rubAtoms)return fail();
 return {request:raw.request as string,seal:raw.seal,policy:costPolicy({projectId:'staging/diagnostic/'+run,projectPeriodStart:raw.start,projectPeriodEnd:raw.end,projectLimitRub:rub(quote),price})};
}
