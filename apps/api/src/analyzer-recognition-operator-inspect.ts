/** Local Git/public-code preflight. Intentionally cannot read credentials or mint any permit. */
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assistantRuntimeManifest} from './analyzer-assistant-manifest.ts';
import {counterEvidencePolicy,counterReviewMembers,readReviewedCounterEvidence} from './analyzer-recognition-counter-evidence.ts';
import {minimizedPolicy} from './analyzer-recognition-minimized-policy.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import {releaseContractPins} from './analyzer-recognition-staging-release.ts';
import {stagedProfileSpecs} from './analyzer-recognition-staging-profile-policy.ts';
import {proposalRegistryInventory} from './analyzer-recognition-proposal-registry.ts';
import {nativeSharedMonthlyAiCostVersion} from './analyzer-native-shared-monthly-cost.ts';
import {baseMonthlyCost,rubAtoms} from '../../../packages/analyzer/src/cost.ts';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const git=(...args:string[])=>execFileSync('git',['--no-optional-locks','--no-replace-objects','-c','core.fsmonitor=false','-c','core.untrackedCache=false',...args],{cwd:root,encoding:'utf8',timeout:15000,maxBuffer:16<<20,stdio:['ignore','pipe','ignore']}).trim();
const okSha=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{40}$/u.test(s);
function clean(sha:string){return git('rev-parse','--verify','HEAD')===sha&&git('status','--porcelain=v1','--untracked-files=normal')===''&&
 git('ls-files','-v').split('\n').every(s=>s.startsWith('H '));}
export async function inspectOperatorCandidate(sha:string,review?:{directory:string;approved:string}){
 if(!okSha(sha)||!clean(sha))throw Error('EXACT_CLEAN_CHECKOUT_REQUIRED');
 const tree=git('rev-parse','--verify','HEAD^{tree}'),manifest=await assistantRuntimeManifest();if(!okSha(tree)||!proposalRegistryInventory().pinned)throw Error('ARTIFACT_OR_SOURCE_REGISTRY_CHANGED');
 const artifact={revision:sha,tree,sourceSha256:manifest.sourceSha256},proof=review&&await readReviewedCounterEvidence(review.directory,review.approved,artifact);
 if(!clean(sha))throw Error('EXACT_CLEAN_CHECKOUT_REQUIRED');
 return {mode:'offline_operator_inspection/1',decision:'BLOCKED_NOT_AUTHORIZED',mayServe:false,paidCalls:0,networkCalls:0,artifact,runtimeFiles:manifest.files,
  provider:counterEvidencePolicy.provider,model:counterEvidencePolicy.model,endpoint:counterEvidencePolicy.endpoint,minimizedPolicy,
  basePins:releaseContractPins,registry:stagedProfileSpecs.proposal.registry,preparationPolicy:stagedProfileSpecs.proposal,counterPolicy:counterEvidencePolicy,
  counterReview:proof?{state:'INDEPENDENTLY_PINNED_BYTES_MATCH_NOT_A_PROVIDER_ATTESTATION',evidenceSha256:proof.evidenceSha256,modelMetadataSha256:proof.modelMetadataSha256,
   expiresAt:proof.expiresAt,maxTokensPerByte:proof.maxTokensPerByte,fixedTokens:proof.fixedTokens}:{state:'MISSING_INDEPENDENT_DEPLOYMENT_AND_TOKEN_BOUND_PROOF',members:counterReviewMembers},
  limits:{oneWeakCall:minimizedPolicy.maxCalls,sharedMonthlyRub:(baseMonthlyCost/rubAtoms).toString(),costPolicy:nativeSharedMonthlyAiCostVersion,projectCapRub:null,currentTariff:null,ownerGranted:false},
  remaining:[...(!proof?['INDEPENDENT_COUNTER_REVIEW']:[]),'CURRENT_TARIFF_AND_APPROVED_PROJECT_BUDGET','CURRENT_OWNER_DB_KMS_ARCHIVE_AND_SEPARATE_SIGNATURES','TRUSTED_LAUNCHER_REVOCATION_AND_RESTORE','RELEASE_ACCEPTANCE_AND_OWNER_ACTIVATION'],
  configurationDigest:recognitionDigest({artifact,registry:stagedProfileSpecs.proposal.registry,policy:minimizedPolicy})};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{const a=process.argv.slice(2);if(a[0]!=='--sha'||!okSha(a[1])||!(a.length===2||a.length===6&&a[2]==='--counter-dir'&&a[4]==='--independent-sha256'))throw Error('INVALID_ARGUMENTS');
  const report=await inspectOperatorCandidate(a[1]!,a.length===6?{directory:a[3]!,approved:a[5]!}:undefined);process.stdout.write(JSON.stringify(report,null,2)+'\n');
 }catch(e){const code=e instanceof Error&&['EXACT_CLEAN_CHECKOUT_REQUIRED','CURRENT_INDEPENDENT_COUNTER_EVIDENCE_REQUIRED','ARTIFACT_OR_SOURCE_REGISTRY_CHANGED','INVALID_ARGUMENTS'].includes(e.message)?e.message:'INSPECTION_FAILED';
  process.stderr.write(JSON.stringify({decision:'BLOCKED',code,mayServe:false,paidCalls:0})+'\n');}
 process.exitCode=2; // Even a complete public dossier is not release or spend authority.
}
