import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,rm,writeFile} from 'node:fs/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recognitionOperatorReport} from './check-recognition-release-preflight.mjs';

const names=['implementation-manifest.json','registry-v11.json','model-prompt-v11.md','semantic.schema.json','plan.schema.json','request-byte-policy.json'];
const boot=['main','server','analyzer-next-config','analyzer-recognition-local-composition',
  'analyzer-recognition-local-policy','analyzer-recognition-deterministic-runtime'].map(file=>'apps/api/src/'+file+'.ts');
const pins=names=>names.map(file=>({file,matches:true}));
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

test('CLI is read-only and fail-closed in a clean and dirty exact disposable checkout',async()=>{
  const base=await mkdtemp(join(tmpdir(),'cn-operator-test-'));
  const git=(...args)=>execFileSync('git',args,{cwd:base,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  try{
    await cp(new URL('./check-recognition-release-preflight.mjs',import.meta.url),join(base,'scripts','preflight.mjs'),{recursive:true});
    for (const file of boot) await cp(new URL('../'+file,import.meta.url),join(base,file),{recursive:true});
    git('init','-q');
    git('add','--','scripts/preflight.mjs',...boot);
    git('-c','user.name=Synthetic','-c','user.email=synthetic@example.test','commit','-qm','Synthetic source pin');
    const checkout=git('rev-parse','HEAD');
    const preflight=(...extra)=>spawnSync(process.execPath,['scripts/preflight.mjs','--sha',checkout,...extra],{cwd:base,encoding:'utf8'});
    const clean=preflight();
    assert.equal(clean.status,2,clean.stderr);
    const info=JSON.parse(clean.stdout);
    assert.equal(info.git.revision,checkout);
    assert.equal(info.git.clean,true);
    assert.ok(info.blockers.includes('APPROVED_PACKAGE_NOT_PROVIDED'));
    // The local synthetic prototype changes these two boot paths. A clean
    // checkout alone must not replace the independently reviewed route pins.
    const pendingBootReview=new Set([boot[1],boot[5]]);
    assert.deepEqual(info.bootPins,boot.map(file=>({file,matches:!pendingBootReview.has(file)})));
    assert.ok(info.blockers.includes('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED'));
    assert.ok(!info.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'));
    assert.equal(info.deploymentAuthorized,false);
    assert.equal(git('status','--porcelain'),'');
    const untracked=join(base,'private-fixture.bin');
    await writeFile(untracked,'synthetic non-package content');
    const altered=preflight('--package',untracked);
    assert.equal(altered.status,2,altered.stderr);
    assert.doesNotMatch(altered.stdout,/private-fixture|non-package content/);
    const blocked=JSON.parse(altered.stdout);
    assert.equal(blocked.git.clean,false);
    assert.ok(blocked.blockers.includes('APPROVED_PACKAGE_HASH_MISMATCH'));
    assert.equal(git('rev-parse','HEAD'),checkout);
    const server=join(base,boot[1]);
    await writeFile(server,'// synthetic unreviewed boot');
    const changed=preflight();
    assert.equal(changed.status,2,changed.stderr);
    const changedBoot=JSON.parse(changed.stdout);
    assert.ok(changedBoot.blockers.includes('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED'));
    assert.ok(!changedBoot.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'));
    assert.equal(changedBoot.deploymentAuthorized,false);
    await cp(new URL('../'+boot[1],import.meta.url),server);
    const policy=join(base,boot[4]);
    await writeFile(policy,'// synthetic unreviewed local policy');
    const changedPolicy=JSON.parse(preflight().stdout);
    assert.ok(changedPolicy.blockers.includes('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED'));
    assert.deepEqual(changedPolicy.bootPins,boot.map(file=>({file,matches:!pendingBootReview.has(file)&&file!==boot[4]})));
    await rm(policy);
    const missing=preflight();
    assert.equal(missing.status,2,missing.stderr);
    assert.ok(JSON.parse(missing.stdout).blockers.includes('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED'));
  }finally{await rm(base,{recursive:true,force:true});}
});
