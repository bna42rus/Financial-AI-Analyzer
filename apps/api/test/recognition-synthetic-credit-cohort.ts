import {readFile} from 'node:fs/promises';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import type {AcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

// Only the registered, open development fixtures for the pinned S-C data.
// This is not a scanner or a way to import other (possibly closed) corpora.
export const syntheticCreditCohortPins=Object.freeze({
 'accounting-modes':'f24ae13d76ecd956d8b112e2f5412d3e5a8ef19e94b22f2100b5e416e4c168cb',
 'open-dialogues':'3165110eaecfc2a6491809d6510a8cecead9506cc06a35190665f6c5f186701d',
 'variants':'042a194f0ab48a727fc97efde2e6b307093f72c9f2d9586f71841b30e22c9861',
});
type Key=keyof typeof syntheticCreditCohortPins;
const denied=():never=>{throw Error('SYNTHETIC_CREDIT_PUBLIC_COHORT_DENIED');};
export const creditCohortKey=(v:string):v is Key=>Object.hasOwn(syntheticCreditCohortPins,v);
/** Only the already pinned open diagnostic, or the one closed offline rehearsal.
 * Names, database/configuration/credential overrides and approvals are not CLI inputs. */
export function readSyntheticCreditRunArguments(args:readonly string[]){
 const [revision,...rest]=args;
 if(!revision||!/^[a-f0-9]{40}$(?![\s\S])/u.test(revision))throw Error('SYNTHETIC_CREDIT_COHORT_USAGE');
 if(rest.length===3&&rest[0]==='--rehearse-rollback'&&rest[1]==='--package'&&rest[2]?.startsWith('/')&&!/[\r\n\0]/u.test(rest[2]))
  return {revision,keys:['accounting-modes'] as const,approvedPackage:rest[2]};
 if(rest.some(key=>!creditCohortKey(key))||(new Set(rest)).size!==rest.length)throw Error('SYNTHETIC_CREDIT_COHORT_USAGE');
 return {revision,keys:rest.length?rest:['accounting-modes'],approvedPackage:undefined};
}
export type CreditPublicTurn=AcceptanceFixture['scenarios'][number]['turns'][number];
export function pinSyntheticCreditCohort(key:Key,bytes:string){
 if(!creditCohortKey(key))return denied();
 const cohort=parseAcceptanceFixture(bytes);
 if(cohort.sha256!==syntheticCreditCohortPins[key]||cohort.id!=='credit-ledger-'+key||cohort.dataSet!=='credit_ledger'||cohort.corpus!=='public_dev'||
    cohort.execution!==undefined||cohort.scenarios.some(s=>s.turns.some(t=>t.route!=='server'||
     Object.keys(t).some(k=>!['text','status','route','checks','selection'].includes(k))||
     !t.checks.some(c=>c.path.startsWith('answer.')&&c.path!=='answer.mode'&&c.op!=='absent'))))return denied();
 return cohort;
}
export async function readSyntheticCreditCohorts(keys:readonly string[]){
 if(!keys.length||keys.length>3||new Set(keys).size!==keys.length)return denied();
 return Promise.all(keys.map(async key=>{
  if(!creditCohortKey(key))return denied();
  const file=new URL('../../../docs/architecture/analyzer-v2/fixtures/credit-ledger-'+key+'.json',import.meta.url);
  return pinSyntheticCreditCohort(key,await readFile(file,'utf8'));
 }));
}
export type CreditObservedRoute='SIGNED_LOCAL_RESULT'|'SIGNED_LOCAL_UNAVAILABLE'|'SIGNED_PLANLESS'|'HTTP_WITHOUT_FRESH_SIGNED_HEAD'|'HTTP_REFUSED'|'NOT_RUN_PREDECESSOR';
const object=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&!Array.isArray(o);
export function scoreSyntheticCreditTurn(turn:CreditPublicTurn,route:CreditObservedRoute,http?:Readonly<{status:number;body:unknown}>){
 const {status:transport,body}=http??{};
 // An HTTP error or held turn has no answer. In particular "proposal
 // absent" is not counted as met merely because nothing came back.
 const observed=route!=='NOT_RUN_PREDECESSOR'&&route!=='HTTP_REFUSED'&&transport===200&&object(body)&&object(body.answer)&&
  typeof body.answer.text==='string'&&!!body.answer.text.trim()&&object(body.result)&&typeof body.result.status==='string'?body:null;
 const failed=observed?evaluateChecks(observed,turn.checks):null;
 const nativeStatus=observed?.result&&object(observed.result)&&typeof observed.result.status==='string'?observed.result.status:null;
 const verdict=!failed?'NOT_EVALUATED':failed.length?'ORIGINAL_ASSERTIONS_FAILED':route==='SIGNED_LOCAL_RESULT'?
  'ORIGINAL_ASSERTIONS_MET_NOT_GRADED':'ASSERTIONS_ALONE_NOT_ROUTE_EVIDENCE';
 return {httpStatus:transport??null,route,legacyExpectedStatus:turn.status,nativeStatus,verdict,
  checks:{original:turn.checks.length,evaluated:failed?turn.checks.length:0,met:failed?turn.checks.length-failed.length:0,
   failed:failed?.length??0,notEvaluated:failed?0:turn.checks.length},failedChecks:failed??[]};
}
