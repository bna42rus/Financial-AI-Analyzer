/** Same immutable bytes for validation, hashing and execution. No external
 * commands, network, model calls, writes or repository mutation. */
import {openSync,closeSync,fstatSync,readSync,realpathSync,constants} from 'node:fs';
import {relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseAcceptanceFixture} from './analyzer-acceptance-fixture.ts';
const repository=fileURLToPath(new URL('../',import.meta.url));
const outside=(root:string,target:string)=>{
 const rel=relative(realpathSync(root),target);
 return isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep);
};
export function readAcceptanceBytes(path:string,max:number,code:string){
 const fail=():never=>{throw Error(code);};
 if(!Number.isSafeInteger(max)||max<1||max>16_000_000||!path||path.includes('\0'))return fail();
 let fd:number;
 try{fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);}catch{return fail();}
 try{
  const before=fstatSync(fd,{bigint:true});
  if(!before.isFile()||before.size<1n||before.size>BigInt(max))return fail();
  const bytes=Buffer.alloc(Number(before.size)+1);
  let length=0;
  while(length<bytes.length){
   const n=readSync(fd,bytes,length,bytes.length-length,null);
   if(!n)break;length+=n;
  }
  const after=fstatSync(fd,{bigint:true});
  if(length!==Number(before.size)||after.size!==before.size||after.mtimeNs!==before.mtimeNs||after.ctimeNs!==before.ctimeNs||
   after.mode!==before.mode||after.uid!==before.uid||after.ino!==before.ino||after.dev!==before.dev)return fail();
  // Bind the path used for privacy checks to the file descriptor, not to
  // a subsequently swapped pathname. Linux is the supported staging host.
  const canonical=realpathSync('/proc/self/fd/'+fd);
  const bytesRead=bytes.subarray(0,length);
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytesRead);
  return {text,bytes:bytesRead,canonical,mode:after.mode,uid:after.uid};
 }catch{return fail();}finally{closeSync(fd);}
}
export function readAcceptanceFixtureInput(path:string,{requirePrivate=false,sourceRoot}:{requirePrivate?:boolean;sourceRoot?:string}={}){
 const fail=():never=>{throw Error('ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED');};
 const data=readAcceptanceBytes(path,2_000_000,requirePrivate?'ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED':'ACCEPTANCE_FIXTURE_INVALID');
 const checkPrivate=()=>{
  if((data.mode&0o077n)!==0n||typeof process.getuid!=='function'||data.uid!==BigInt(process.getuid())||
   !outside(repository,data.canonical)||sourceRoot&&!outside(sourceRoot,data.canonical))return fail();
 };
 if(requirePrivate)checkPrivate();
 const fixture=parseAcceptanceFixture(data.text);
 if(requirePrivate&&fixture.corpus==='public_dev')return fail();
 if(fixture.corpus!=='public_dev'&&!requirePrivate)checkPrivate();
 return fixture;
}
