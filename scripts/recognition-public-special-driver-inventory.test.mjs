import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {joinSpecialReferences} from './recognition-public-special-driver-inventory.mjs';
test('reference registration verifies source, scope and orders without grading the recognition lane',()=>{
 const bytes=Buffer.from('fixture'),sha256=createHash('sha256').update(bytes).digest('hex');
 const f={id:'fixture',corpus:'public_dev',dataSet:'standard_ledger',execution:'isolated_proposal',sha256,scenarios:[{id:'one',turns:[{checks:[{}],proposalOracle:{}}]}]};
 const reg={id:f.id,name:'public reference',handler:'runLocalLedgerFixture'};
 const b={id:'B001',dataset:f.dataSet,capability:f.id,lane:'SPECIAL_EXECUTION_NOT_SUPPORTED',caseIds:['fixture/one'],
  turnsByCase:[1],turns:1,oldChecks:1,sourceHashes:[sha256]};
 const run=(fixture=f,registration=reg,batch=b,actual=bytes)=>joinSpecialReferences({batches:[batch]},new Map([[f.id,fixture]]),new Map([[f.id,registration]]),()=>actual);
 const r=run();assert.equal(r.rows[0].recognition.status,'NOT_RUN');assert.equal(r.fixtureAssertionsEvaluated,0);
 assert.equal(r.summary.isolated_proposal.proposalOracles,1);assert.equal(r.rows[0].reference.executedByThisInventory,false);
 for(const args of [[{...f,corpus:'independent_holdout'}],[f,{...reg,handler:'runRevisionAcceptanceFixture'}],
  [f,reg,{...b,caseIds:['fixture/one','fixture/one'],turnsByCase:[1,1]}],[f,reg,b,Buffer.from('different')],[f,reg,{...b,oldChecks:2}]])
  assert.throws(()=>run(...args),/SPECIAL_REGISTRATION_CHANGED/u);
});
