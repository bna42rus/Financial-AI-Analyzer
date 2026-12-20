/** Shape of a separate public opening diagnostic, never an accepted grade. */
const int=x=>Number.isSafeInteger(x)&&x>=0;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const git=x=>typeof x==='string'&&/^[a-f0-9]{40}$/u.test(x);
const exact=(x,keys)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export const public10aGapResultVersion='cashneuro-public-10a-signed-result-gap/1';
export const public10aGapSourceFindings=Object.freeze(['SIGNED_WINDOW_NOT_CERTIFIED','SIGNED_SCOPE_SOURCE_UNPROVED',
 'SIGNED_LINEAGE_UNPROVED','SIGNED_DEPENDENCY_UNAVAILABLE']);
export function validPublic10aGapResult(r,target,cases){
 const fields=['version','analysisOnly','dataset','scope','transport','formal10A','formalT8','closed10B','admission',
  'protectedStateUnchanged','providerCalls','paidCalls','legacyAssertionsCredited','target','outcomes'];
 if(!exact(r,fields)||r.version!==public10aGapResultVersion||r.analysisOnly!=='NOT_ACCEPTANCE_EVIDENCE'||r.admission!=='BLOCKED'||
   r.dataset!=='standard_ledger'||r.scope!=='GROUPED_MONTH_OPENING_ONLY'||r.transport!=='LOOPBACK_HTTP_TCP'||
   r.formal10A!=='NOT_RUN'||r.formalT8!=='NOT_RUN'||r.closed10B!=='NOT_ACCESSED_SEPARATE_OPERATOR_ONLY'||
   r.protectedStateUnchanged!==true||r.providerCalls!==0||r.paidCalls!==0||r.legacyAssertionsCredited!==0||
   !exact(r.target,['sha','tree','registryHash','semanticHash','planHash','promptHash'])||
   !git(r.target.sha)||!git(r.target.tree)||!['registryHash','semanticHash','planHash','promptHash'].every(k=>sha(r.target[k]))||
   r.target.sha!==target?.sha||r.target.tree!==target?.tree||!Array.isArray(cases)||!cases.length||cases.length>16||
   new Set(cases).size!==cases.length||!Array.isArray(r.outcomes)||r.outcomes.length!==cases.length||
   new Set(r.outcomes.map(o=>o?.caseId)).size!==cases.length)return false;
 const common=['caseId','turn','heldFollowUpTurns','fixtureSha256','legacyExpectedStatus','kind'];
 for(const o of r.outcomes){
  if(!o||!cases.includes(o.caseId)||o.turn!==1||!int(o.heldFollowUpTurns)||o.heldFollowUpTurns>=25||
     !sha(o.fixtureSha256)||typeof o.legacyExpectedStatus!=='string')return false;
  switch(o.kind){
   case 'NOT_SUBMITTED':
    if(!exact(o,[...common,'reason'])||!['DIFFERENT_ORIGINAL_DRIVER','GROUPED_MONTH_SOURCE_NOT_ADMITTED'].includes(o.reason))return false;
    break;
   case 'HTTP_RESULT_NOT_CAPTURED':
    if(!exact(o,[...common,'httpStatus'])||!int(o.httpStatus)||o.httpStatus<400||o.httpStatus>599)return false;break;
   case 'NO_PROVED_ROUTE':case 'SIGNED_EXECUTION_NOT_QUALIFIED_AS_RESULT':
    if(!exact(o,[...common,'httpStatus'])||o.httpStatus!==200)return false;break;
   case 'SIGNED_WITHHELD_SOURCE':
    if(!exact(o,[...common,'httpStatus','findings'])||o.httpStatus!==200||!Array.isArray(o.findings)||!o.findings.length||
     new Set(o.findings).size!==o.findings.length||o.findings.some(f=>!public10aGapSourceFindings.includes(f)))return false;break;
   case 'SIGNED_REACHED_RESULT':
    if(!exact(o,[...common,'httpStatus','nativeStatus','failedPaths'])||o.httpStatus!==200||!['ok','partial'].includes(o.nativeStatus)||
     !Array.isArray(o.failedPaths)||o.failedPaths.length>100||new Set(o.failedPaths.map(f=>f?.check)).size!==o.failedPaths.length||
     o.failedPaths.some(f=>!exact(f,['check','path','op','observation'])||typeof f.check!=='string'||typeof f.path!=='string'||
      !['eq','length','contains','point_values','absent'].includes(f.op)||
      !['PATH_ABSENT','PATH_PRESENT_PREDICATE_DIFFERS'].includes(f.observation)||f.op==='absent'&&f.observation==='PATH_ABSENT'))return false;
    break;
   default:return false;
  }
 }
 return true;
}
