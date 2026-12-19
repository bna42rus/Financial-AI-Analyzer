/** Public-only freeze boundary. No package, corpus, attestation, environment
 * config path or evidence arguments are accepted. No private runner invoked. */
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectRecognitionCandidate} from './check-recognition-release-preflight.mjs';

const oid=value=>typeof value==='string' && value.length===40 && /^[a-f0-9]+$/u.test(value);
const alwaysOpen=Object.freeze({
  runtimeConfiguration:'NOT_FROZEN',
  public10ACompletedOnExactTarget:'NOT_ATTESTED',
  independent10BOperatorAndOracle:'NOT_ATTESTED',
  independent10BExecutionAdapter:'NOT_ATTESTED',
  independent10BCorpus:'NOT_ACCESSED',
  independent10BRawObservations:'NOT_ACCESSED',
  independent10BGrade:'NOT_RUN',
});

export function public10BPrelaunch({expectedSha,expectedTree,candidate}={}){
  const git=candidate?.git;
  const exact=oid(expectedSha) && oid(expectedTree) && git?.expectedMatch===true &&
    git.revision===expectedSha && git.tree===expectedTree;
  const clean=git?.clean===true;
  const blockers=[];
  if(!exact)blockers.push('EXACT_CANDIDATE_SHA_AND_TREE_NOT_VERIFIED');
  if(!clean)blockers.push('CANDIDATE_CHECKOUT_NOT_CLEAN');
  const matches=pins=>Array.isArray(pins) && pins.length>0 && pins.every(p=>p?.matches===true);
  const contract=matches(candidate?.contractPins),boot=matches(candidate?.bootPins);
  if(!contract)blockers.push('ACTIVE_CONTRACT_HASH_MISMATCH');
  if(!boot)blockers.push('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED');
  const target=exact && clean && contract && boot ? {
    version:'cashneuro-recognition-10b-public-target/1',
    revision:expectedSha,tree:expectedTree,bootstrap:'AUDITED_TEST_ONLY',
  } : null;
  blockers.push('RECOGNITION_AUTHORIZED_10B_RUNTIME_NOT_ATTESTED','CANDIDATE_RUNTIME_CONFIGURATION_NOT_FROZEN',
    'PUBLIC_10A_COMPLETION_NOT_ATTESTED','INDEPENDENT_10B_OPERATOR_AND_ORACLE_NOT_ATTESTED',
    'INDEPENDENT_10B_EXECUTION_ADAPTER_NOT_ATTESTED','INDEPENDENT_10B_NOT_ATTESTED');
  return {
    version:'cashneuro-recognition-10b-public-prelaunch/1',decision:'BLOCKED',permissionToRunClosed10B:false,
    deploymentAuthorized:false,providerCalls:0,archiveAccess:'NOT_ACCESSED',
    publicTarget:target&&{...target,sha256:createHash('sha256').update(JSON.stringify(target)+'\n').digest('hex')},
    open:{...alwaysOpen},blockers,
  };
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const args=process.argv.slice(2);
  if(args.length!==4 || args[0]!=='--sha' || args[2]!=='--tree' || !oid(args[1]) || !oid(args[3])){
    console.error('RECOGNITION_10B_PUBLIC_USAGE: --sha <full Git SHA> --tree <full Git tree>');
  }else{
    try{
      // Do not pass an archive argument, even to hash it. This reads Git and
      // the release preflight's fixed public contract/boot paths only.
      const candidate=await inspectRecognitionCandidate({expectedSha:args[1]});
      console.log(JSON.stringify(public10BPrelaunch({expectedSha:args[1],expectedTree:args[3],candidate}),null,2));
    }catch{console.error('RECOGNITION_10B_PUBLIC_PREFLIGHT_FAILED');}
  }
  process.exitCode=2;
}
