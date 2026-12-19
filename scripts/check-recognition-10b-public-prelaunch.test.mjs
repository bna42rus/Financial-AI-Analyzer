import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {public10BPrelaunch} from './check-recognition-10b-public-prelaunch.mjs';

const sha='a'.repeat(40),tree='b'.repeat(40),requested={expectedSha:sha,expectedTree:tree};
const candidate={git:{revision:sha,tree,clean:true,expectedMatch:true},contractPins:[{matches:true}],bootPins:[{matches:true}]};
test('even an exact audited public checkout is a handoff identity, not a closed allowance or grade',()=>{
  const result=public10BPrelaunch({...requested,candidate});
  assert.equal(result.decision,'BLOCKED');
  assert.equal(result.permissionToRunClosed10B,false);
  assert.equal(result.deploymentAuthorized,false);
  assert.equal(result.providerCalls,0);
  assert.equal(result.archiveAccess,'NOT_ACCESSED');
  assert.equal(result.open.independent10BCorpus,'NOT_ACCESSED');
  assert.equal(result.open.independent10BGrade,'NOT_RUN');
  assert.match(result.publicTarget.sha256,/^[a-f0-9]{64}$/u);
  assert.deepEqual(result,public10BPrelaunch({...requested,candidate}));
  assert.ok(result.blockers.includes('PUBLIC_10A_COMPLETION_NOT_ATTESTED'));
  assert.ok(result.blockers.includes('INDEPENDENT_10B_NOT_ATTESTED'));
});
test('wrong SHA/tree, dirty source or unverified public pins emits no freeze-target digest',()=>{
  for(const [request,report] of [
    [{expectedSha:'d'.repeat(40)},candidate], [{expectedTree:'d'.repeat(40)},candidate],
    [{...requested},{...candidate,git:{...candidate.git,clean:false}}],
    [{...requested},{...candidate,contractPins:[{matches:false}]}],
    [{...requested},{...candidate,bootPins:[]}],
    [{...requested},null],
  ]){
    const r=public10BPrelaunch({...requested,...request,candidate:report});
    assert.equal(r.publicTarget,null);assert.equal(r.permissionToRunClosed10B,false);
  }
});
test('public CLI rejects package, corpus and previous-report paths without opening them',()=>{
  const cli=fileURLToPath(new URL('./check-recognition-10b-public-prelaunch.mjs',import.meta.url));
  for(const opt of ['--package','--manifest','--capture','--config','--reuse-r11-report','--closed-root']){
    const child=spawnSync(process.execPath,[cli,'--sha',sha,'--tree',tree,opt,'/does-not-exist'],{encoding:'utf8'});
    assert.equal(child.status,2);assert.match(child.stderr,/^RECOGNITION_10B_PUBLIC_USAGE:/u);assert.equal(child.stdout,'');
  }
});
