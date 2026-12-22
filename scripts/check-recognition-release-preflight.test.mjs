import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {recognitionOperatorReport} from './check-recognition-release-preflight.mjs';
import {assertBoot,boot,digest,historicalHashes,historicalSources,names,pins,withDisposableCheckout} from './recognition-test-fixtures/reviewed-boot.mjs';

const exact={expectedSha:'1'.repeat(40),head:'1'.repeat(40),tree:'2'.repeat(40),clean:true,packageStatus:'match',
  contractPins:pins(names),bootPins:pins(boot)};

test('approved package, clean pinned checkout, and offline artifact matches never authorize shipping',()=>{
  const readyInputs=recognitionOperatorReport({...exact,recognitionReady:true,legacyAllStaging:true,stagingInstalled:true});
  assert.equal(readyInputs.decision,'BLOCKED');
  assert.equal(readyInputs.deploymentAuthorized,false);
  assert.equal(readyInputs.deployed,false);
  assert.equal(readyInputs.paidCalls,0);
  assert.equal(readyInputs.git.expectedMatch,true);
  assert.ok(readyInputs.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'));
  assert.ok(readyInputs.blockers.includes('AUTHENTICATED_STATEMENT_WINDOW_NOT_ATTESTED'));
  assert.ok(readyInputs.blockers.includes('PUBLIC_10A_COMPLETION_NOT_ATTESTED'));
  assert.ok(readyInputs.blockers.includes('INDEPENDENT_10B_NOT_ATTESTED'));
  assert.ok(!readyInputs.blockers.includes('APPROVED_PACKAGE_HASH_MISMATCH'));
});

test('missing pins and altered checkout never borrow the test-only identity or candidate SHA',()=>{
  const invalid=recognitionOperatorReport({...exact,expectedSha:'3'.repeat(40),clean:false,packageStatus:'mismatch',
    contractPins:[],bootPins:[{file:boot[0],matches:true},{file:boot[0],matches:true}]});
  for(const reason of ['EXACT_CANDIDATE_SHA_NOT_VERIFIED','CANDIDATE_CHECKOUT_NOT_CLEAN','APPROVED_PACKAGE_HASH_MISMATCH',
    'ACTIVE_CONTRACT_HASH_MISMATCH','RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED']) assert.ok(invalid.blockers.includes(reason));
  assert.ok(!invalid.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'));
  assert.ok(invalid.bootPins.every(row=>!row.matches));
});

test('CLI recognizes exact historical boot bytes but still blocks and stays read-only',async()=>{
  await withDisposableCheckout(await historicalSources(),async({base,git,preflight})=>{
    const head=git('rev-parse','HEAD');
    const clean=preflight();
    assert.equal(clean.git.clean,true);
    assert.ok(clean.blockers.includes('APPROVED_PACKAGE_NOT_PROVIDED'));
    assertBoot(clean,pins(boot));
    assert.equal(git('status','--porcelain'),'');
    const untracked=join(base,'private-fixture.bin');
    await writeFile(untracked,'synthetic non-package content');
    const blocked=preflight('--package',untracked);
    assert.doesNotMatch(JSON.stringify(blocked),/private-fixture|non-package content/);
    assert.equal(blocked.git.clean,false);
    assert.ok(blocked.blockers.includes('APPROVED_PACKAGE_HASH_MISMATCH'));
    assertBoot(blocked,pins(boot));
    assert.equal(git('rev-parse','HEAD'),head);
  });
});
test('clean current application source is measured per file, not implicitly approved by a green test',async()=>{
  const sources=Object.fromEntries(await Promise.all(boot.map(async file=>[file,await readFile(new URL('../'+file,import.meta.url))])));
  const measured=boot.map((file,i)=>({file,matches:digest(sources[file])===historicalHashes[i]}));
  // These changed sources need separate review. Further files also block if changed.
  for(const file of [boot[1],boot[3]]) assert.equal(measured.find(row=>row.file===file).matches,false,file);
  await withDisposableCheckout(sources,async({git,preflight})=>{
    const info=preflight();
    assert.equal(info.git.clean,true);
    assertBoot(info,measured);
    assert.equal(git('status','--porcelain'),'');
  });
});
test('altering any one reviewed boot source or committing its deletion independently blocks runtime identity',async()=>{
  const sources=await historicalSources();
  await withDisposableCheckout(sources,async({base,git,commit,preflight})=>{
    const soleMismatch=file=>boot.map(path=>({file:path,matches:path!==file}));
    for(const file of boot){
      const path=join(base,file);
      await writeFile(path,sources[file]+'\n// unreviewed fixture edit\n');
      const altered=preflight();
      assert.equal(altered.git.clean,false);
      assertBoot(altered,soleMismatch(file));
      await writeFile(path,sources[file]);
    }
    const removed=boot[4];
    await rm(join(base,removed));
    git('add','-u'); commit('Remove required boot source in fixture');
    const missing=preflight();
    assert.equal(missing.git.clean,true);
    assertBoot(missing,soleMismatch(removed));
  });
});
