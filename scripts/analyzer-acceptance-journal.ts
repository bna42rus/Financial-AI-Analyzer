/** Durable, private operator-run checkpoints. A claimed request is never
 * automatically re-sent. The transcript verifier still owns acceptance. */
import { createHash } from 'node:crypto';
import { closeSync, constants, fsyncSync, fstatSync, lstatSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha = /^[a-f0-9]{40}$/u;
const digest = /^[a-f0-9]{64}$/u;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const scenarioId = /^[a-z0-9][a-z0-9-]{0,99}$/u;
type Binding = {
 runId:string; runnerSha:string; deployedSha:string; fixtureSha:string; evidenceSha:string;
 planned:string[]; scenarios:string[];
};
type Checkpoint =
 | { event:'request'; case:string; requestId:string }
 | { event:'result'; case:string; requestId:string; status:'PASS'|'FAIL' }
 | { event:'runner_exit'; outcome:'complete'|'stopped' };

function within(root:string,path:string){
 const rest=relative(realpathSync(root),path);
 return !isAbsolute(rest) && rest!=='..' && !rest.startsWith('..'+sep);
}
function privateFile(file:number){
 const stat=fstatSync(file);
 if(!stat.isFile()||stat.uid!==process.getuid?.()||stat.nlink!==1||(stat.mode&0o077)!==0)
  throw Error('ACCEPTANCE_JOURNAL_UNTRUSTED');
}
function privateDirectory(path:string){
 if(!isAbsolute(path))throw Error('ACCEPTANCE_JOURNAL_DIRECTORY_PRIVATE_REQUIRED');
 const info=lstatSync(path);
 if(!info.isDirectory()||info.uid!==process.getuid?.()||(info.mode&0o077)!==0)
  throw Error('ACCEPTANCE_JOURNAL_DIRECTORY_PRIVATE_REQUIRED');
 return realpathSync(path);
}
export function openAcceptanceJournal(path:string,sourceRoot:string,binding:Binding){
 if(!isAbsolute(path)||!uuid.test(binding.runId)||![binding.runnerSha,binding.deployedSha].every(v=>sha.test(v))||
    ![binding.fixtureSha,binding.evidenceSha].every(v=>digest.test(v))||
    !binding.scenarios.length||new Set(binding.scenarios).size!==binding.scenarios.length||
    !binding.scenarios.every(v=>scenarioId.test(v))||!binding.planned.every(v=>scenarioId.test(v)))
  throw Error('ACCEPTANCE_JOURNAL_BINDING_INVALID');
 const directory=privateDirectory(path);
 if(within(sourceRoot,directory))
  throw Error('ACCEPTANCE_JOURNAL_DIRECTORY_PRIVATE_REQUIRED');
 const options=constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW;
 const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
 const journal=join(directory,binding.runId+'.jsonl');
 const paused=()=>{
  try{lstatSync(join(directory,'PAUSE'));return true;}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return false;throw error;}
 };
 const createRecord=(path:string,value:unknown)=>{
  const withDirectory=openSync(directory,constants.O_DIRECTORY|constants.O_NOFOLLOW|constants.O_RDONLY);
  try{
   const file=openSync(path,options,0o600);
   try{writeFileSync(file,JSON.stringify(value)+'\n');fsyncSync(file);}
   finally{closeSync(file);}
   fsyncSync(withDirectory);
  }finally{closeSync(withDirectory);}
 };
 if(paused())throw Error('ACCEPTANCE_PAUSED');
 const claims=new Map(binding.scenarios.map(scenario=>[
  scenario,join(directory,hash(JSON.stringify([binding.deployedSha,binding.fixtureSha,scenario]))+'.claim'),
 ]));
 // The wrapper holds a flock on the directory. O_EXCL still protects the
 // claim if another caller skipped the flock. Unstarted scenarios stay free.
 for(const path of claims.values()){
  try{lstatSync(path);throw Error('ACCEPTANCE_SCENARIO_ALREADY_CLAIMED');}
  catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
 }
 createRecord(journal,{version:'cashneuro-acceptance-journal/1',...binding});
 return {
  claim(scenario:string){
   const path=claims.get(scenario);
   if(!path)throw Error('ACCEPTANCE_JOURNAL_BINDING_INVALID');
   if(paused())throw Error('ACCEPTANCE_PAUSED');
   try{createRecord(path,{runId:binding.runId,scenario});}
   catch(error){
    if((error as NodeJS.ErrnoException).code==='EEXIST')throw Error('ACCEPTANCE_SCENARIO_ALREADY_CLAIMED');
    throw error;
   }
  },
  record(checkpoint:Checkpoint){
   const file=openSync(journal,constants.O_WRONLY|constants.O_APPEND|constants.O_NOFOLLOW);
   try{
    privateFile(file);
    writeFileSync(file,JSON.stringify(checkpoint)+'\n');
    fsyncSync(file);
   }finally{closeSync(file);}
  },
  paused,
 };
}

export function acceptanceJournalStatus(path:string,runId:string){
 if(!uuid.test(runId))throw Error('ACCEPTANCE_JOURNAL_BINDING_INVALID');
 const file=openSync(join(privateDirectory(path),runId+'.jsonl'),
  constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  privateFile(file);
  if(fstatSync(file).size>4_000_000)throw Error('ACCEPTANCE_JOURNAL_TOO_LARGE');
  const contents=readFileSync(file,'utf8');
  // An in-progress append is not a recorded checkpoint until its newline.
  const lines=contents.slice(0,contents.lastIndexOf('\n')+1).trimEnd().split('\n');
  const [binding,...events]=lines.map(line=>JSON.parse(line));
  if(binding.version!=='cashneuro-acceptance-journal/1'||binding.runId!==runId||
     !sha.test(binding.deployedSha)||!Array.isArray(binding.planned)||
     !binding.planned.every((value:unknown)=>typeof value==='string'&&scenarioId.test(value))||
     new Set(binding.planned).size!==binding.planned.length)throw Error('ACCEPTANCE_JOURNAL_BINDING_INVALID');
  const submitted=new Map<string,string>(),finished=new Set<string>();
  const planned=new Set(binding.planned);
  let state='incomplete',passed=0,failed=0;
  for(const event of events){
   if(state!=='incomplete')throw Error('ACCEPTANCE_JOURNAL_EVENT_INVALID');
   if(event.event==='request'&&planned.has(event.case)&&uuid.test(event.requestId)&&!submitted.has(event.case)){
    submitted.set(event.case,event.requestId);
   }else if(event.event==='result'&&submitted.has(event.case)&&submitted.get(event.case)===event.requestId&&!finished.has(event.case)&&
      ['PASS','FAIL'].includes(event.status)){
    finished.add(event.case);
    if(event.status==='PASS')passed++;else failed++;
   }else if(event.event==='runner_exit'&&['complete','stopped'].includes(event.outcome)){
    state=event.outcome==='complete'?'runner_complete':'stopped';
   }else{
    throw Error('ACCEPTANCE_JOURNAL_EVENT_INVALID');
   }
  }
  if(state==='runner_complete'&&passed!==planned.size)throw Error('ACCEPTANCE_JOURNAL_EVENT_INVALID');
  return {version:'cashneuro-acceptance-journal-status/1',runId,deployedSha:binding.deployedSha,state,
   planned:planned.size,submitted:submitted.size,passed,failed,unknownDelivery:submitted.size-finished.size,
   acceptance:'VERIFY_TRANSCRIPT_AND_POSTCHECK_REQUIRED'};
 }finally{closeSync(file);}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [command,path,runId,...extra]=process.argv.slice(2);
 if(command!=='--status'||!path||!runId||extra.length)throw Error('ACCEPTANCE_JOURNAL_STATUS_ARGUMENTS');
 console.log(JSON.stringify(acceptanceJournalStatus(path,runId),null,2));
}
