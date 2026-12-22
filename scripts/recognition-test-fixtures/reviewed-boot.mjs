/** Test-only measurement. Reviewed bytes are never imported or executed. */
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
export const names=['implementation-manifest.json','registry-v11.json','model-prompt-v11.md','semantic.schema.json','plan.schema.json','request-byte-policy.json'];
export const boot=['main','server','analyzer-next-config','analyzer-recognition-application-startup','analyzer-recognition-local-composition',
  'analyzer-recognition-local-policy','analyzer-recognition-deterministic-runtime'].map(file=>'apps/api/src/'+file+'.ts');
export const pins=names=>names.map(file=>({file,matches:true}));
// Independent test oracle: exact byte-level SHA-256 values at the historical
// revision, not exported from the checker and never derived from current HEAD.
// The test data is read as text; no historical boot source is imported/run.
const reviewedRevision='8fd519361770fb7eeafdcb8a27ab0e86aa3c847b';
export const historicalHashes=[
  "1df6e52b45f560226c74b6c462788b595e33755c9dfaad17bc3b63915878ba30",
  "8658d53367cb9e524e82783530984d2556a3c0a881db91a055bec159a9f8bf64",
  "87f7d483d261c422f4d536ebeb9ccc25089851da95a28afb3fcf5d7dfea1ea85",
  "96f1bcb0b8f91cb680e18d130c5940702fb4eeb47f281bf7c27183f2498559ff",
  "5d59cc1a5d54990fc459f1346b89a54e52a8c68ed58d050dd3584e6756366998",
  "5624a1b86ddc2fbcaf5616f269109466fc4241645ba66707c42496f9ebd799bf",
  "ea13e0876aafc8d5d600bd79b848dd91c88bb6b92558a39747bff5a63a9bff66"
];
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function historicalSources(){
  const data=await readFile(new URL('./boot-'+reviewedRevision+'.json.gz',import.meta.url));
  const sources=JSON.parse(gunzipSync(data,{maxOutputLength:128*1024}).toString('utf8'));
  assert.deepEqual(Object.keys(sources).sort(),[...boot].sort());
  assert.deepEqual(boot.map(file=>digest(sources[file])),historicalHashes);
  return sources;
}
export async function withDisposableCheckout(sources,run){
  const base=await mkdtemp(join(tmpdir(),'cn-operator-test-'));
  const git=(...args)=>execFileSync('git',args,{cwd:base,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const commit=message=>git('-c','user.name=Synthetic','-c','user.email=synthetic@example.test','commit','-qm',message);
  try{
    await cp(new URL('../check-recognition-release-preflight.mjs',import.meta.url),join(base,'scripts','preflight.mjs'),{recursive:true});
    for(const file of boot){
      await mkdir(dirname(join(base,file)),{recursive:true});
      await writeFile(join(base,file),sources[file]);
    }
    for(const file of names){
      const path='packages/analyzer/contracts/recognition/'+file;
      await cp(new URL('../../'+path,import.meta.url),join(base,path),{recursive:true});
    }
    git('init','-q'); git('add','--','.'); commit('Synthetic source checkout');
    const preflight=(...extra)=>{
      const head=git('rev-parse','HEAD');
      const result=spawnSync(process.execPath,['scripts/preflight.mjs','--sha',head,...extra],{cwd:base,encoding:'utf8'});
      assert.equal(result.status,2,result.stderr);
      const info=JSON.parse(result.stdout);
      assert.equal(info.git.revision,head);
      assert.equal(info.git.expectedMatch,true);
      assert.equal(info.decision,'BLOCKED');
      assert.equal(info.deploymentAuthorized,false);
      assert.equal(info.deployed,false);
      assert.equal(info.paidCalls,0);
      assert.deepEqual(info.contractPins,pins(names));
      assert.ok(info.blockers.includes('OWNER_DEPLOYMENT_APPROVAL_NOT_ATTESTED'));
      return info;
    };
    return await run({base,git,commit,preflight});
  }finally{await rm(base,{recursive:true,force:true});}
}
export function assertBoot(info,expected){
  assert.deepEqual(info.bootPins,expected);
  const known=expected.every(row=>row.matches);
  assert.equal(info.blockers.includes('RECOGNITION_RUNTIME_TEST_ONLY'),known);
  assert.equal(info.blockers.includes('RECOGNITION_RUNTIME_SELECTION_NOT_AUDITED'),!known);
}
