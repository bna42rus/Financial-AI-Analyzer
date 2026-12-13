/** Prepare an unsigned exact-batch draft. It cannot authorize transport. */
import { randomUUID } from 'node:crypto';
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
if(!fixturePath||!selectors||!evidencePath||!userId||!startsAt||!expiresAt||!target||extra.length||!isAbsolute(target))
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
verifyOfflineAcceptanceEvidence(registered,JSON.parse(readAcceptanceBytes(evidencePath,16_000_000,
 'STAGING_ACCEPTANCE_DRAFT_EVIDENCE_REQUIRED').text),head);
const model=createCloudAssistantModel({apiKey:'synthetic-draft-key-no-transport'},async()=>{throw Error('DRAFT_CANNOT_SEND');});
const requests=fixture.scenarios.flatMap(s=>s.turns.map(t=>({id:randomUUID(),questionSha256:acceptanceQuestionHash(t.text)})));
const draft=parseStagingAcceptancePermit({version:'cashneuro-staging-acceptance-authorization/1',runId:randomUUID(),
 sourceSha256:(await assistantRuntimeManifest()).sourceSha256,userId,dataset:fixture.dataSet,startsAt,expiresAt,requests,
 quoteAtoms:acceptanceBatchQuote(requests.length,{...model.bound,price:candidates['cloud-oss'].price}).toString()});
const path=join(dir,'authorization-'+draft.runId+'.json');
writeFileSync(path,JSON.stringify(draft)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({version:'cashneuro-staging-acceptance-draft/1',sha:head,runId:draft.runId,requests:requests.length,
 paidCalls:0,activation:'owner_required'}));
