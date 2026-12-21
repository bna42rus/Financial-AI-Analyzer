/** Read-only verification of the checkout-bound local rehearsal. It does
 * not import or execute the measured checkout and cannot start its runtime. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstat,readFile,readdir,realpath} from 'node:fs/promises';
import {basename,isAbsolute,join,normalize,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';

const revision='5e35afed8a03982897c0da0c0678ae5eb82c1d19';
const tree='88b8820150e344c7d30b4aee00d8fa3236ea1925';
const assistantSourceSha256='50c16a05159d1f1441b3bab1ecb7ecdc32c3bc4e8544f10451a742646a164591';
const target=Object.freeze({revision,tree,assistantSourceSha256});
export const exactArchivePilotCheckoutFiles=Object.freeze({
 entry:'apps/api/test/recognition-exact-unified-archive-listener.ts',
 html:'apps/api/test/recognition-exact-unified-archive-browser.html',
 browser:'apps/api/test/recognition-exact-unified-archive-browser.mjs',
});
const sourceInspector='apps/api/src/analyzer-assistant-manifest.ts';
const assignedEntryHash='e9b6e95b08a740c74603f630fd2140666aa2c8cb8a9e6c11e2b16985ffee5ea6';
const assignedFormatHash='e7df6fe197d58e9d617609137de752beb89330fca96da2a6311654802fb639cd';
const maxFile=131072;
const hex=b=>createHash('sha256').update(b).digest('hex');
const denied=()=>new TypeError('EXACT_ARCHIVE_PILOT_BUNDLE_DENIED');
const rootFile=(root,path)=>join(root,...path.split('/'));
const childEnv=Object.freeze(Object.fromEntries([
 ...Object.entries(process.env).filter(([k])=>!/^GIT_/u.test(k)),
 ['GIT_NO_REPLACE_OBJECTS','1'],['GIT_NO_LAZY_FETCH','1'],['GIT_TERMINAL_PROMPT','0'],
]));

async function localDir(path){
 if(typeof path!=='string'||!isAbsolute(path)||normalize(path)!==path||await realpath(path)!==path||!(await lstat(path)).isDirectory())throw denied();
 return path;
}
async function readExactFile(path,maxBytes=maxFile){
 const initial=await lstat(path,{bigint:true});
 if(!initial.isFile()||initial.nlink!==1n||initial.size<1n||initial.size>BigInt(maxBytes)||await realpath(path)!==path)throw denied();
 const bytes=await readFile(path),after=await lstat(path,{bigint:true});
 if(!after.isFile()||initial.ino!==after.ino||initial.dev!==after.dev||initial.size!==after.size||
    initial.mtimeNs!==after.mtimeNs||initial.ctimeNs!==after.ctimeNs||bytes.byteLength!==Number(initial.size))throw denied();
 return bytes;
}
const git=(checkout,...args)=>execFileSync('git',['--no-optional-locks','-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null',
 '-c','core.untrackedCache=false','-C',checkout,...args],{env:childEnv,timeout:6000,maxBuffer:2_000_000,stdio:['ignore','pipe','ignore']});
function checkGit(checkout){
 if(git(checkout,'rev-parse','--show-toplevel').toString('utf8').trim()!==checkout||
    git(checkout,'rev-parse','--verify','HEAD').toString('utf8').trim()!==revision||
    git(checkout,'rev-parse','--verify','HEAD^{tree}').toString('utf8').trim()!==tree||
    git(checkout,'status','--porcelain=v1','--untracked-files=normal').byteLength!==0)throw denied();
 // No hidden edits via assume-unchanged or sparse skip-worktree flags.
 const entries=git(checkout,'ls-files','-v','-z').toString('utf8').split('\0');
 if(entries.length<2||entries.slice(0,-1).some(row=>!row.startsWith('H ')))throw denied();
}

/** Reproduce the pinned incumbent source manifest's traversal and digest
 * over regular captured bytes. Inspecting an extracted bundle must not
 * execute code from a checkout before that checkout is verified. */
async function capturedAssistantSource(checkout){
 const base=pathToFileURL(checkout+'/'),pending=['apps/api/src/main.ts','package.json','pnpm-lock.yaml'].map(path=>new URL(path,base));
 const queued=new Set(pending.map(url=>url.href)),source=new Map();
 const enqueue=(url)=>{
  if(!url.href.startsWith(base.href)||url.protocol!=='file:'||url.search||url.hash)throw denied();
  if(!queued.has(url.href)){queued.add(url.href);pending.push(url);}
 };
 let size=0;
 for(let i=0;i<pending.length;i++){
  const url=pending[i];
  if(pending.length>1000||!url.href.startsWith(base.href)||url.protocol!=='file:'||url.search||url.hash)throw denied();
  const bytes=await readExactFile(fileURLToPath(url),4_000_000);
  size+=bytes.byteLength;if(size>64_000_000)throw denied();
  const text=bytes.toString('utf8');
  source.set(url.href.slice(base.href.length),hex(text));
  if(!/\.(?:ts|js|mjs)$/u.test(url.pathname))continue;
  for(const pattern of [/^\s*import\s+(?:[^;'"`]+\s+from\s+)?['"](\.[^'"`]+)['"]/gmu,
   /^\s*export\s+(?:type\s+)?(?:\{[^}]*\}|\*)\s+from\s+['"](\.[^'"`]+)['"]/gmu,
   /\bimport\(\s*['"](\.[^'"`]+)['"]\s*\)/gu]){
   for(const match of text.matchAll(pattern))enqueue(new URL(match[1],url));
  }
 }
 return hex(JSON.stringify(Object.fromEntries([...source].sort(([a],[b])=>a.localeCompare(b)))));
}

export async function inspectExactArchivePilotCheckout(path){
 try{
  const checkout=await localDir(path);
  checkGit(checkout);
  const copies={};
  for(const [name,file] of [...Object.entries(exactArchivePilotCheckoutFiles),['inspector',sourceInspector]]){
   const bytes=await readExactFile(rootFile(checkout,file));
   if(!bytes.equals(git(checkout,'show',revision+':'+file)))throw denied();
   copies[name]=bytes;
  }
  if(await capturedAssistantSource(checkout)!==assistantSourceSha256||hex(copies.entry)!==assignedEntryHash)throw denied();
  checkGit(checkout);
  return Object.freeze({checkout,target,entry:Object.freeze({path:exactArchivePilotCheckoutFiles.entry,sha256:assignedEntryHash}),
   html:copies.html,browser:copies.browser});
 }catch{throw denied();}
}

async function verifyBundle(checkout){
 const here=await localDir(fileURLToPath(new URL('.',import.meta.url)).slice(0,-1));
 if(basename(here)!=='pilot')throw denied();
 const filenames=await readdir(here);
 if(!same(filenames.sort(),['README.md','format.mjs','launch.mjs','manifest.json','ui.html','ui.mjs']))throw denied();
 const names=['README.md','launch.mjs','ui.html','ui.mjs','format.mjs'];
 const payload=new Map(await Promise.all(names.map(async name=>['pilot/'+name,await readExactFile(join(here,name))])));
 const raw=await readExactFile(join(here,'manifest.json'),32_768);
 // Independently pin the unpacked parser before evaluating the already
 // captured bytes. A file replaced after ZIP verification is not executed.
 const format=payload.get('pilot/format.mjs');
 if(!format||hex(format)!==assignedFormatHash)throw denied();
 const {parseExactArchivePilotBundleManifest,verifyExactArchivePilotBundlePayload}=await import('data:text/javascript;base64,'+format.toString('base64'));
 const manifest=parseExactArchivePilotBundleManifest(raw.toString('utf8'));
 if(!verifyExactArchivePilotBundlePayload(manifest,payload))throw denied();
 const pins=await inspectExactArchivePilotCheckout(checkout);
 if(!same(manifest.target,pins.target)||!same(manifest.entry,pins.entry)||!pins.html.equals(payload.get('pilot/ui.html'))||
    !pins.browser.equals(payload.get('pilot/ui.mjs')))throw denied();
 return pins;
}

/** This receipt is compatibility evidence, not launch authorization. */
export async function verifyExactArchivePilotCheckout(checkout){
 try{
  const p=await verifyBundle(checkout);
  return Object.freeze({status:'VERIFIED_LOCAL_CHECKOUT_ONLY',target:p.target,entry:p.entry,modelCalls:0,paidCalls:0,releaseAdmission:'BLOCKED'});
 }catch{throw denied();}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  if(process.argv.length!==4||process.argv[2]!=='--check-checkout')throw denied();
  console.log(JSON.stringify(await verifyExactArchivePilotCheckout(process.argv[3]),null,2));
 }catch{console.error('EXACT_ARCHIVE_PILOT_BUNDLE_DENIED');process.exitCode=2;}
}
