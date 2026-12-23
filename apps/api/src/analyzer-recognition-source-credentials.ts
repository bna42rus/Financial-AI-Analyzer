/** Strict common operator-source credential decoding. This module can never
 * issue runtime authority, install a release or sign owner evidence. */
import {fstatSync,readSync} from 'node:fs';
import {isStatementCalendarZone} from './analyzer-statement-calendar-proof.ts';
import {maxOperatorStatementSources,openOperatorStatementArchive} from './analyzer-statement-source-archive.ts';
export type Approval=Parameters<typeof openOperatorStatementArchive>[0];
export const denied=():never=>{throw new Error('ANALYZER_APPLICATION_SOURCE_DENIED');};
export const fields=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&
 Reflect.ownKeys(x).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
const profileFields=['profileId','verifierId','sourceBank','keyId','hash','authority','sourceZone','tzdb'] as const;
const label=(s:unknown):s is string=>typeof s==='string'&&s.length>0&&s.length<=81&&/^[a-z][a-z0-9_-]*$(?![\s\S])/u.test(s);
export const maxManifestBytes=12*1024;
export function readProfile(value:unknown):Approval{
 if(!fields(value,profileFields))return denied();
 const {profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb}=value;
 if(!label(profileId)||!label(verifierId)||!label(sourceBank)||sourceBank==='other'||!label(keyId)||
  typeof hash!=='string'||hash.length!==64||!/^[a-f0-9]+$/u.test(hash)||
  authority!=='verified_bank_declaration'&&authority!=='trusted_declaration_reader'||
  !isStatementCalendarZone(sourceZone)||typeof tzdb!=='string'||
  !/^\d{4}[a-z]$(?![\s\S])/u.test(tzdb)||tzdb!==process.versions.tz)return denied();
 return Object.freeze({profileId,verifierId,sourceBank,keyId,hash,authority,sourceZone,tzdb});
}
export function parseSourceJson(text:string):unknown{
 if(typeof text!=='string'||Buffer.byteLength(text)>maxManifestBytes)return denied();
 try{
  const parsed:unknown=JSON.parse(text);
  if(text.replace(/[ \t\n\r]/gu,'')!==JSON.stringify(parsed))return denied();
  return parsed;
 }catch{return denied();}
}
/** No paths, env-provided secret, pipe, socket, symlink resolution or repeated
 * reads. Both inherited fds are consumed and closed before the HTTP listener
 * starts. Only a source profile, not a financial row or statement, is read. */
export function readDescriptor(fd:number,secretLength?:number):Buffer{
 const secret=secretLength!==undefined;
 const before=fstatSync(fd,{bigint:true}),uid=process.geteuid?.();
 if(!before.isFile()||uid===undefined||before.uid!==0n&&before.uid!==BigInt(uid)||
  (before.mode&(secret?0o077n:0o022n))!==0n||before.size<1n||before.size>BigInt(secret?32*maxOperatorStatementSources:maxManifestBytes)||secret&&before.size!==BigInt(secretLength))return denied();
 const buf=Buffer.alloc(Number(before.size));let done=false;
 try{
  if(readSync(fd,buf,0,buf.length,0)!==buf.length)return denied();
  const after=fstatSync(fd,{bigint:true});
  if(before.dev!==after.dev||before.ino!==after.ino||before.mode!==after.mode||before.uid!==after.uid||
   before.size!==after.size||before.ctimeNs!==after.ctimeNs||before.mtimeNs!==after.mtimeNs)return denied();
  done=true;return buf;
 }finally{if(!done)buf.fill(0);}
}
