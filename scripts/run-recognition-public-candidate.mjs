import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,isAbsolute} from 'node:path';
import {withPinned10AInputs} from './run-recognition-public-10a.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=/^[a-f0-9]{40}$/u,err=code=>{throw Error('PUBLIC_10A_CANDIDATE_'+code);};
function target(){
 const git=(...args)=>execFileSync('git',['--no-optional-locks','-C',root,...args],{encoding:'utf8'}).trim();
 if(git('status','--porcelain','--untracked-files=normal'))err('CLEAN_CHECKOUT_REQUIRED');
 return {sha:git('rev-parse','HEAD^{commit}'),tree:git('rev-parse','HEAD^{tree}')};
}
export function parsePublicCandidateArguments(args){
 const [mode,flag,file,...rest]=args;
 if(!['--inventory','--observe','--archived-calendar','--observe-dialogue'].includes(mode)||flag!=='--package'||!isAbsolute(file??'')||
    (mode==='--inventory'?rest.length!==0:rest.length<3||rest.length>9||!sha.test(rest[0])||
    !/^--dataset=candidate-[12]$/u.test(rest[1])||rest.slice(2).some(id=>!(mode==='--observe-dialogue'?/^CAN-D(?:07-0[1-3]|05-03)-[12]$/u:/^CAN-O[0-9]{2}-[0-9]{2}-[12]$/u).test(id))||
    new Set(rest.slice(2)).size!==rest.length-2||
    mode==='--observe-dialogue'&&rest.length>6||mode==='--archived-calendar'&&(rest.length>8||rest.slice(2).some(id=>!/^CAN-O03-0[1-6]-[12]$/u.test(id)))))err('USAGE');
 return {mode,file,rest};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const {mode,file,rest}=parsePublicCandidateArguments(process.argv.slice(2)),identity=target();
  if(mode!=='--inventory'&&identity.sha!==rest[0])err('EXACT_TARGET_REQUIRED');
  const result=withPinned10AInputs(file,input=>{
   const child=spawnSync(process.execPath,['--import','tsx',join(root,'apps/api/test/run-recognition-public-candidate.ts'),input,mode,...rest],
    {cwd:join(root,'apps/api'),encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:600000,maxBuffer:512000});
   if(child.status!==0){
    let failure;try{failure=JSON.parse((child.stderr??'').trim().split('\n').at(-1));}catch{}
    err(['INPUT_CHANGED','ISOLATED_PG_REQUIRED','AUTH_FAILED','DATASET_CHANGED','HTTP_UNAVAILABLE','UNEXPECTED_EFFECT','PROVIDER_FORBIDDEN','HARNESS_FAILED',
     'ARCHIVE_SCOPE_DENIED','MIXED_TRANSPORT','LOOPBACK_HTTP_REQUIRED','PUBLIC_10A_EFFECTS_OBSERVER_UNAVAILABLE','OFFLINE_RECOGNITION_HTTP_OBSERVATION_INVALID','DIALOGUE_HEAD_UNVERIFIED'].includes(failure?.reason)?failure.reason:'RUNNER_UNAVAILABLE');
   }
   const parsed=JSON.parse(child.stdout);
   if(parsed?.version!=='cashneuro-public-candidate-local/1'||parsed.admission!=='BLOCKED'||parsed.paidCalls!==0||
      parsed.grader!=='NOT_RUN'||(mode!=='--inventory'&&parsed.dataset!==rest[1].slice(10)))err('UNVERIFIED_REPORT');
   return parsed;
  });
  if(JSON.stringify(target())!==JSON.stringify(identity))err('TARGET_CHANGED');
  console.log(JSON.stringify({...result,target:identity},null,2));
  if(mode!=='--inventory')process.exitCode=2;
 }catch(e){console.error(JSON.stringify({version:'cashneuro-public-candidate-error/1',admission:'BLOCKED',paidCalls:0,
  reason:/^PUBLIC_10A_(?:CANDIDATE_[A-Z_]+|APPROVED_ARCHIVE_REQUIRED)$/u.test(e?.message)?e.message:'PUBLIC_10A_CANDIDATE_FAILED'}));process.exitCode=2;}
}
