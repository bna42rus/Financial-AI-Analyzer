#!/usr/bin/env node
/** Offline-only deterministic package of the local synthetic pilot recipe.
 * The protected runtime remains in an exact, real Git checkout. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstat,readFile,realpath,writeFile} from 'node:fs/promises';
import {basename,dirname,isAbsolute,normalize,relative,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectExactArchivePilotCheckout} from './exact-archive-pilot-bundle-launch.mjs';
import {serializeExactArchivePilotBundleManifest,verifyExactArchivePilotBundlePayload}
 from './exact-archive-pilot-bundle-format.mjs';

const denial=()=>new TypeError('EXACT_ARCHIVE_PILOT_PACK_DENIED');
const sha256=b=>createHash('sha256').update(b).digest('hex');
const fixed=(name)=>readFile(new URL(name,import.meta.url));
const packPython=`import base64, io, json, stat, sys, zipfile
members=json.load(sys.stdin)
out=io.BytesIO()
with zipfile.ZipFile(out,mode='w',compression=zipfile.ZIP_STORED) as z:
    for pair in members:
        name, raw = pair
        info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
        info.create_system=3
        info.external_attr=(stat.S_IFREG | 0o600)<<16
        info.compress_type=zipfile.ZIP_STORED
        z.writestr(info,base64.b64decode(raw,validate=True))
sys.stdout.buffer.write(out.getvalue())`;

export async function buildExactArchivePilotBundle(checkoutPath,out){
 try{
  if(typeof out!=='string'||!isAbsolute(out)||normalize(out)!==out||!/^[-a-zA-Z0-9._]{1,108}\.zip$/u.test(basename(out))||
     await realpath(dirname(out))!==dirname(out)||!(await lstat(dirname(out))).isDirectory())throw denial();
  const exact=await inspectExactArchivePilotCheckout(checkoutPath);
  const outside=relative(exact.checkout,out);
  if(outside!=='..'&&!outside.startsWith('../'))throw denial();
  const payload=new Map([
   ['pilot/README.md',await fixed('./exact-archive-pilot-bundle-README.md')],
   ['pilot/launch.mjs',await fixed('./exact-archive-pilot-bundle-launch.mjs')],
   ['pilot/ui.html',exact.html],
   ['pilot/ui.mjs',exact.browser],
   ['pilot/format.mjs',await fixed('./exact-archive-pilot-bundle-format.mjs')],
  ]);
  const manifest=serializeExactArchivePilotBundleManifest({
   version:'cashneuro-exact-archive-pilot-bundle/1',purpose:'LOCAL_SYNTHETIC_ONLY_CHECKOUT_REQUIRED',
   target:exact.target,entry:exact.entry,
   payload:[...payload].map(([path,bytes])=>({path,sha256:sha256(bytes),bytes:bytes.byteLength})),
   modelCalls:0,paidCalls:0,releaseAdmission:'BLOCKED',
  });
  if(!verifyExactArchivePilotBundlePayload(manifest,payload))throw denial();
  const members=[...payload,['pilot/manifest.json',Buffer.from(manifest)]].sort(([a],[b])=>a<b?-1:a>b?1:0);
  const bytes=execFileSync('python3',['-I','-S','-B','-c',packPython],{
   input:JSON.stringify(members.map(([name,data])=>[name,data.toString('base64')])),
   maxBuffer:1_000_000,timeout:6000,stdio:['pipe','pipe','ignore'],
  });
  if(bytes.byteLength<100||bytes.byteLength>900_000)throw denial();
  await writeFile(out,bytes,{flag:'wx',mode:0o600,flush:true});
  return Object.freeze({filename:basename(out),sha256:sha256(bytes),size:bytes.byteLength,
   target:exact.target,status:'BUILT_LOCAL_CHECKOUT_BOUND_ONLY',paidCalls:0,releaseAdmission:'BLOCKED'});
 }catch{throw denial();}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [checkoutFlag,checkout,outFlag,out]=process.argv.slice(2);
  if(process.argv.length!==6||checkoutFlag!=='--checkout'||outFlag!=='--out')throw denial();
  console.log(JSON.stringify(await buildExactArchivePilotBundle(checkout,out),null,2));
 }catch{console.error('EXACT_ARCHIVE_PILOT_PACK_DENIED');process.exitCode=2;}
}
