import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {entitySeedProfile,summarizePublicSpecialPreviewTurn} from './recognition-public-10a-special-preview.ts';
const fixture=(id:string)=>parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+id+'.json',import.meta.url),'utf8'));
// This tests the admission rule against checked-in source examples, not
// archive authenticity or case grade. The pinned CLI separately loads original bytes.
test('same old seed and exact single-turn proved owner admit only diagnostic, never legacy proposal credit',()=>{
 const f=fixture(entitySeedProfile);
 const turns=f.scenarios.flatMap(s=>s.turns.map((expected,i)=>({caseId:f.id+'/'+s.id,turn:i+1,fixture:f,scenario:s,expected,probeRequired:false})));
 const observed=turns.map(summarizePublicSpecialPreviewTurn),admitted=observed.filter(a=>a.admission==='SUBMIT_ORIGINAL_FRESH_CHAT_DIAGNOSTIC');
 assert.equal(admitted.length,48);assert.equal(admitted.filter(a=>a.blockers.includes('CURRENT_EXACT_CATALOGUE_PARENT_ROLE_REQUIRED')).length,4);
 assert.ok(admitted.every(a=>a.originalProposalOracle&&a.blockers.includes('ORIGINAL_STRUCTURED_PROPOSAL_ORACLE_REQUIRED')&&a.blockers.includes('STRUCTURED_STOCK_PREVIEW_VERIFICATION_REQUIRED')&&!a.blockers.includes('ORIGINAL_FRESH_CHAT_HAS_NO_SIGNED_PARENT')));
 for(const [i,t] of turns.entries()){
  assert.equal(observed[i]!.fixtureSha256,f.sha256);assert.equal(observed[i]!.sourceDigest,recognitionDigest(t.expected.text));assert.equal(observed[i]!.oracleDigest,recognitionDigest(t.expected));
  assert.equal(observed[i]!.caseGrade,'NOT_RUN');assert.equal(observed[i]!.originalAssertionsCredited,0);
 }
 const first=turns[0]!;
 assert.throws(()=>summarizePublicSpecialPreviewTurn({...first,fixture:{...f,corpus:'independent_holdout'}}),/PUBLIC_ONLY/);
 assert.throws(()=>summarizePublicSpecialPreviewTurn({...first,expected:{...first.expected,text:'other'}}),/PUBLIC_ONLY/);
});
test('foreign seed profiles and revision/sequence requirements stay unsubmitted even if source is recognized',()=>{
 for(const id of ['standard-ledger-isolated-linked-proposals','standard-ledger-isolated-operation-proposals','standard-ledger-isolated-read-refresh']){
  const f=fixture(id);
  for(const s of f.scenarios)for(const [i,expected] of s.turns.entries()){
   const info=summarizePublicSpecialPreviewTurn({caseId:f.id+'/'+s.id,turn:i+1,fixture:f,scenario:s,expected,probeRequired:false});
   assert.equal(info.admission,'NOT_RUN');assert.equal(info.originalAssertionsCredited,0);
   if(f.execution==='isolated_revision')assert.ok(info.blockers.includes('ORIGINAL_REVISION_MUTATION_REQUIRED'));
  }
 }
});
