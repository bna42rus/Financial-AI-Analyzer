/** Public-only differential bridge. It can identify an existing reference,
 * not execute it or confer any authority/equivalence on the current service. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadRecognitionRegression} from './analyzer-recognition-regression.ts';
import {publicAcceptanceHttpTests} from './analyzer-offline-test-selection.mjs';

const hash=b=>createHash('sha256').update(b).digest('hex');
const denied=()=>{throw Error('PUBLIC_10A_SPECIAL_REGISTRATION_CHANGED');};
const kinds=new Set(['isolated_proposal','isolated_revision','isolated_read']);
export function joinSpecialReferences(plan,fixtureById,regById,bytes){
 const rows=[],summary={},seen=new Set();
 for(const b of plan.batches.filter(b=>b.lane==='SPECIAL_EXECUTION_NOT_SUPPORTED')){
  const fixture=fixtureById.get(b.capability),reg=regById.get(b.capability);
  if(!fixture||fixture.corpus!=='public_dev'||!kinds.has(fixture.execution)||b.dataset!==fixture.dataSet||
     reg?.id!==fixture.id||reg.handler!==(fixture.execution==='isolated_revision'?'runRevisionAcceptanceFixture':'runLocalLedgerFixture')||
     b.sourceHashes.length!==1||b.sourceHashes[0]!==fixture.sha256||hash(bytes(fixture.id))!==fixture.sha256||
     !Array.isArray(b.caseIds)||!b.caseIds.length||b.caseIds.length!==b.turnsByCase.length)denied();
  let checks=0,turns=0,proposals=0,revisions=0;
  b.caseIds.forEach((id,i)=>{
   const s=fixture.scenarios.find(s=>id===fixture.id+'/'+s.id);
   if(!s||seen.has(id)||s.turns.length!==b.turnsByCase[i])denied();
   seen.add(id);turns+=s.turns.length;
   for(const t of s.turns){checks+=t.checks.length;if(t.proposalOracle!==undefined)proposals++;if(t.revisionMutation!==undefined)revisions++;}
  });
  if(turns!==b.turns||checks!==b.oldChecks)denied();
  const scope=summary[fixture.execution]??={batches:0,cases:0,turns:0,originalChecks:0,proposalOracles:0,revisionMutations:0};
  scope.batches++;scope.cases+=b.caseIds.length;scope.turns+=turns;scope.originalChecks+=checks;scope.proposalOracles+=proposals;scope.revisionMutations+=revisions;
  rows.push({batch:b.id,fixture:fixture.id,sourceSha256:fixture.sha256,mode:fixture.execution,cases:b.caseIds.length,turns,originalChecks:checks,
   proposalOracles:proposals,revisionMutations:revisions,reference:{suite:'apps/api/test/analyzer-next-http.test.ts',handler:reg.handler,
    test:reg.name,seedProfile:reg.seedProfile??fixture.id,transport:'LEGACY_NEXT_LOCAL_SYNTHETIC',executedByThisInventory:false},
   recognition:{status:'NOT_RUN',reason:'NO_EQUIVALENT_SPECIAL_RECOGNITION_OPERATOR'}});
 }
 return {summary,rows,referenceIsCurrentRecognition:false,fixtureAssertionsEvaluated:0,financialActions:0,paidCalls:0,admission:'BLOCKED'};
}

export function publicSpecialDriverInventory(plan,publicDir,repo,planSha256){
 const fixtures=new Map(loadRecognitionRegression(publicDir).map(t=>[t.fixture.id,t.fixture]));
 const source=readFileSync(join(repo,'apps/api/test/analyzer-next-http.test.ts'),'utf8');
 const registrations=new Map(publicAcceptanceHttpTests([...fixtures.values()],source).map(r=>[r.id,r]));
 const joined=joinSpecialReferences(plan,fixtures,registrations,id=>readFileSync(join(repo,'docs/architecture/analyzer-v2/fixtures',id+'.json')));
 return {version:'cashneuro-frozen-public-special-driver-inventory/1',target:plan.target,planSha256,sourceSuiteSha256:hash(source),...joined};
}
