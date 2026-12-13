/** Root-issued, exact-request authorization for a finite staging test batch. */
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { rubAtoms, tokenCost } from '../../../packages/analyzer/src/cost.ts';
import type { DispatchBound, TokenPrice } from '../../../packages/analyzer/src/cost.ts';
import { deepSeekStrongPilotProfile } from '../../../packages/analyzer/src/cloud-model-prices.ts';
import { costPolicy } from './analyzer-cost.ts';
import { acceptanceSealDirectory } from './analyzer-acceptance-seal.ts';
import { parseStagingAcceptancePermit } from '../../../packages/analyzer/src/staging-acceptance-authorization.ts';
import type { StagingAcceptancePermit } from '../../../packages/analyzer/src/staging-acceptance-authorization.ts';
export { parseStagingAcceptancePermit, acceptancePermitMatches, acceptanceQuestionHash }
 from '../../../packages/analyzer/src/staging-acceptance-authorization.ts';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const directory = acceptanceSealDirectory;
function denied():never { throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED'); }

export async function readStagingAcceptancePermit(run:string) {
 if(!uuid.test(run))return denied();
 const configuration=directory+'/authorization-'+run+'.json';
 let file;
 try { file=await open(configuration,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW); }
 catch(error){ if((error as NodeJS.ErrnoException).code==='ENOENT')return undefined; throw error; }
 try {
  for(const name of ['/etc',directory]){
   const info=await lstat(name);
   if(!info.isDirectory()||info.uid!==0||(info.mode&0o022)!==0)return denied();
  }
  try{
   await lstat(directory+'/paused-'+run);
   return denied();
  }catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;}
  const info=await file.stat();
  if(!info.isFile()||info.uid!==0||(info.mode&0o022)!==0||info.nlink!==1||info.size>16384)return denied();
  const raw=await file.readFile();
  if(raw.length!==info.size)return denied();
  return {permit:parseStagingAcceptancePermit(JSON.parse(raw.toString('utf8'))),
   binding:createHash('sha256').update(raw).digest('hex')};
 }finally{await file.close();}
}

/** Amount is the sum of all maximum quotes of the approved requests.
 * There is no independent project money ceiling (ex. 150 RUB) for this batch.
 * Lower-layer decimal bounds and reconciliation continue to apply. */
export function acceptanceBatchPolicy(permit:StagingAcceptancePermit, weak:(DispatchBound&{price:TokenPrice})) {
 const atoms=acceptanceBatchQuote(permit.requests.length,weak);
 if(permit.quoteAtoms!==atoms.toString())return denied();
 const projectLimitRub=(atoms/rubAtoms).toString()+'.'+(atoms%rubAtoms).toString().padStart(9,'0');
 return costPolicy({projectId:'staging/acceptance/'+permit.runId,projectPeriodStart:permit.startsAt,
  projectPeriodEnd:permit.expiresAt,projectLimitRub,price:weak.price});
}
export function acceptanceBatchQuote(requests:number,weak:(DispatchBound&{price:TokenPrice})){
 if(!Number.isSafeInteger(requests)||requests<1||requests>25)return denied();
 const strong=deepSeekStrongPilotProfile;
 const each=2n*tokenCost(weak.price,weak.inputTokens,weak.outputTokens)+tokenCost(strong.price,strong.inputTokens,strong.outputTokens);
 return each*BigInt(requests);
}
