/** Prepare an unsigned exact-batch draft. It cannot authorize transport. */
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readAcceptanceBytes, readAcceptanceFixtureInput } from './analyzer-acceptance-input.ts';
import { assertRegisteredPublicAcceptanceFixture, selectAcceptanceScenarios } from './analyzer-acceptance-fixture.ts';
import { loadPublicAcceptanceFixtures } from './analyzer-v2-coverage.mjs';
import { verifyOfflineAcceptanceEvidence } from './analyzer-offline-evidence.mjs';
import { assistantRuntimeManifest } from '../apps/api/src/analyzer-assistant-manifest.ts';
import { acceptanceBatchQuote, acceptanceQuestionHash, parseStagingAcceptancePermit } from '../apps/api/src/analyzer-staging-acceptance-authorization.ts';
import { createCloudAssistantModel } from '../apps/api/src/assistant-transport.ts';
import { candidates } from '../apps/api/src/benchmark-transport.ts';
import { execFileSync } from 'node:child_process';

const [fixturePath, selectors, evidencePath, userId, startsAt, expiresAt, target, ...extra] = process.argv.slice(2);
const mode=extra.length===1&&extra[0]==='--weak-only'?'weak_only':'mixed';
if(!fixturePath||!selectors||!evidencePath||!userId||!startsAt||!expiresAt||!target||
 (extra.length!==0&&mode!=='weak_only')||!isAbsolute(target))
 throw Error('STAGING_ACCEPTANCE_DRAFT_ARGUMENTS');
const info=lstatSync(target),dir=realpathSync(target);
const repo=fileURLToPath(new URL('../',import.meta.url));
const rel=relative(repo,dir);
if(!info.isDirectory()||info.uid!==process.getuid?.()||(info.mode&0o077)!==0||(rel!=='..'&&!rel.startsWith('..'+sep)&&!isAbsolute(rel)))
 throw Error('STAGING_ACCEPTANCE_DRAFT_DIRECTORY_PRIVATE_REQUIRED');
const head=execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:repo,encoding:'utf8'}).trim())
 throw Error('STAGING_ACCEPTANCE_DRAFT_CLEAN_SHA_REQUIRED');
const registered=await loadPublicAcceptanceFixtures();
const fixture=selectAcceptanceScenarios(readAcceptanceFixtureInput(fixturePath),selectors.split(','));
assertRegisteredPublicAcceptanceFixture(fixture,registered);
if(fixture.corpus!=='public_dev'&&fixture.corpus!=='independent_holdout')
 throw Error('STAGING_ACCEPTANCE_DRAFT_INDEPENDENT_INPUT_REQUIRED');
if(fixture.dataSet==='empty_workspace'&&mode!=='weak_only')throw Error('STAGING_ACCEPTANCE_EMPTY_WORKSPACE_WEAK_ONLY');
const evidence=readAcceptanceBytes(evidencePath,16_000_000,'STAGING_ACCEPTANCE_DRAFT_EVIDENCE_REQUIRED');
verifyOfflineAcceptanceEvidence(registered,JSON.parse(evidence.text),head);
const model=createCloudAssistantModel({apiKey:'synthetic-draft-key-no-transport'},async()=>{throw Error('DRAFT_CANNOT_SEND');});
const requests=fixture.scenarios.flatMap(s=>s.turns.map(t=>({id:randomUUID(),questionSha256:acceptanceQuestionHash(t.text)})));
const draft=parseStagingAcceptancePermit({version:'cashneuro-staging-acceptance-authorization/1',runId:randomUUID(),
 sourceSha256:(await assistantRuntimeManifest()).sourceSha256,userId,dataset:fixture.dataSet,startsAt,expiresAt,requests,
 quoteAtoms:acceptanceBatchQuote(requests.length,{...model.bound,price:candidates['cloud-oss'].price},mode).toString()});
const path=join(dir,'authorization-'+draft.runId+'.json');
writeFileSync(path,JSON.stringify(draft)+'\n',{flag:'wx',mode:0o600});
if(fixture.corpus!=='public_dev'){
 const bytes=readAcceptanceBytes(fixturePath,2_000_000,'STAGING_ACCEPTANCE_PRIVATE_FIXTURE_REQUIRED');
 if(createHash('sha256').update(bytes.bytes).digest('hex')!==fixture.sha256)
  throw Error('STAGING_ACCEPTANCE_DRAFT_FIXTURE_CHANGED');
 writeFileSync(join(dir,'fixture-'+draft.runId+'.json'),bytes.bytes,{flag:'wx',mode:0o600});
}
writeFileSync(join(dir,'job-'+draft.runId+'.json'),JSON.stringify({
 version:'cashneuro-staging-acceptance-job/1',runId:draft.runId,sha:head,fixture:fixture.id,
 corpus:fixture.corpus,fixtureSha256:fixture.sha256,
 scenarios:fixture.scenarios.map(s=>s.id),evidenceSha256:createHash('sha256').update(evidence.bytes).digest('hex'),
})+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({version:'cashneuro-staging-acceptance-draft/1',sha:head,runId:draft.runId,requests:requests.length,
 modelMode:mode,maximumQuotedAtoms:draft.quoteAtoms,paidCalls:0,activation:'owner_required'}));
