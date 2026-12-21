import {constants,fstatSync,lstatSync,mkdirSync,openSync,closeSync,unlinkSync,linkSync,writeFileSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const fail=()=>{throw Error('PUBLIC_10A_LOCAL_INDEX_INVALID');};
export const local10aIndexLockName='.index.lock';
function dirAt(path,owned){
 try{mkdirSync(path,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
 const s=lstatSync(path);if(!s.isDirectory()||realpathSync(path)!==path||
    (owned&&(s.uid!==process.getuid()||(s.mode&0o077)!==0)))fail();
}
function lockIndex(fd){
 const st=fstatSync(fd);
 if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size!==0)fail();
 // flock belongs to the inherited open file description. The parent keeps
 // its descriptor until the index operation ends, including across child runs.
 const result=spawnSync('python3',['-I','-S','-B','-c',[
  'import fcntl, sys',
  'try: fcntl.flock(3, fcntl.LOCK_EX | fcntl.LOCK_NB)',
  'except BlockingIOError: sys.exit(75)',
 ].join('\n')],{stdio:['ignore','ignore','ignore',fd],timeout:5000});
 if(result.status===75)throw Error('PUBLIC_10A_LOCAL_PLAN_LOCKED');
 if(result.status!==0)throw Error('PUBLIC_10A_LOCAL_LOCK_UNAVAILABLE');
}
export function withLocal10aIndexLock(dir,action,{readOnly=false}={}){
 const flags=constants.O_NOFOLLOW|constants.O_NONBLOCK|
  (readOnly?constants.O_RDONLY:constants.O_CREAT|constants.O_RDWR);
 let fd;
 try{fd=openSync(join(dir,local10aIndexLockName),flags,0o600);}
 catch(error){if(readOnly&&error.code==='ENOENT')return action(false);throw error;}
 try{
  lockIndex(fd);
  return action(true);
 }finally{closeSync(fd);}
}
/** The stored reports are local observation receipts, not release authority.
 * Never sum per-batch whole-corpus NOT_RUN denominators. Index only the exact
 * original batch/turns actually observed for the same immutable target. */
export function storedLocalBatches({root,target,planSha256,allTurns,eligible,validate,onValidated,runNext,runAll=false}){
 if(!/^[a-f0-9]{40}$/.test(target.sha)||!/^[a-f0-9]{64}$/.test(planSha256))fail();
 let dir=join(root,'artifacts');dirAt(dir,false);
 for(const part of ['public-10a-local',target.sha,planSha256]){dir=join(dir,part);dirAt(dir,true);}
 const pending=join(dir,'.receipt.tmp');
 return withLocal10aIndexLock(dir,()=>{
  const tmp=lstatSync(pending,{throwIfNoEntry:false});
  if(tmp){
   if(!tmp.isFile()||tmp.nlink>2||tmp.uid!==process.getuid()||(tmp.mode&0o077)!==0)fail();
   // If the previous process died after linking a final receipt, dropping
   // its temporary name leaves the final file to be independently validated.
   unlinkSync(pending);
  }
  const records=[],seen=new Set();
  function record(data,b,bytes){
   if(!b||seen.has(b.id))fail();
   validate(data,b);
   const digest=createHash('sha256').update(bytes).digest('hex');
   onValidated?.(data,b,digest);
   const r=data.report.runtime,j=data.report.joined;
   records.push({batch:b.id,dataset:b.dataset,plannedTurns:b.turns,observedTurns:r.observedTurns,
    legacyChecks:{PASS:j.migration.legacyChecks.PASS,FAIL:j.migration.legacyChecks.FAIL},
    sha256:digest});seen.add(b.id);
  }
  for(const entry of readdirSync(dir).sort()){
   if(entry===local10aIndexLockName)continue;
   if(!/^B[0-9]{3}\.json$/.test(entry))fail();
   const path=join(dir,entry),st=lstatSync(path);
   if(!st.isFile()||st.nlink!==1||st.uid!==process.getuid()||(st.mode&0o077)!==0||st.size>4_000_000)fail();
   const bytes=readFileSync(path);record(JSON.parse(bytes),eligible.find(b=>entry===b.id+'.json'),bytes);
  }
  const remaining=eligible.filter(b=>!seen.has(b.id));
  let recorded=null;
  for(const next of runNext?(runAll?remaining:remaining.slice(0,1)):[]){
   const data=runNext(next),bytes=JSON.stringify(data,null,2)+'\n';record(data,next,bytes);
   writeFileSync(pending,bytes,{flag:'wx',mode:0o600,flush:true});
   try{linkSync(pending,join(dir,next.id+'.json'));}finally{unlinkSync(pending);}
   recorded=next.id;
  }
  const observed=records.reduce((n,r)=>n+r.observedTurns,0);
  return {version:'cashneuro-public-10a-local-index/1',target,planSha256,admission:'BLOCKED',paidCalls:0,recorded,
   recordedBatches:records.length,eligibleBatches:eligible.length,nextBatch:eligible.find(b=>!seen.has(b.id))?.id??null,
   allPublicTurns:allTurns,observedPublicTurns:observed,unobservedPublicTurns:allTurns-observed,rows:records,
   modelAcceptance:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY'};
 });
}
