import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {exactArchivePilotBundleEntry as entry,exactArchivePilotBundleFiles as paths,exactArchivePilotBundleManifestPath as manifestPath,
 exactArchivePilotBundlePurpose as purpose,exactArchivePilotBundleTarget as target,exactArchivePilotBundleVersion as version,
 parseExactArchivePilotBundleManifest as parse,serializeExactArchivePilotBundleManifest as serialize,
 verifyExactArchivePilotBundlePayload as verify} from './exact-archive-pilot-bundle-format.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const actual=async name=>readFile(new URL('../apps/api/test/recognition-exact-unified-archive-browser.'+name,import.meta.url));
async function specimen(){
 const payload=new Map(paths.map(name=>[name,Buffer.from('isolated fixture: '+name)]));
 payload.set('pilot/ui.html',await actual('html'));payload.set('pilot/ui.mjs',await actual('mjs'));
 const spec={version,purpose,target:{...target},entry:{...entry},
  payload:paths.map(path=>({path,sha256:sha(payload.get(path)),bytes:payload.get(path).length})),
  modelCalls:0,paidCalls:0,releaseAdmission:'BLOCKED'};
 return {spec,payload};
}

test('D63 source origin and exact browser assets agree with the immutable Git object',async()=>{
 const git=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,timeout:10_000,maxBuffer:65_536});
 assert.equal(git('rev-parse',target.revision+'^{tree}').toString('utf8').trim(),target.tree);
 assert.equal(sha(git('show',target.revision+':'+entry.path)),entry.sha256);
 for(const ext of ['html','mjs'])assert.deepEqual(git('show',target.revision+':apps/api/test/recognition-exact-unified-archive-browser.'+ext),await actual(ext));
 const {spec,payload}=await specimen(),raw=serialize(spec),decoded=parse(raw);
 assert.deepEqual(decoded,spec);assert.deepEqual(verify(raw,payload),spec);
 assert.ok(Object.isFrozen(decoded)&&Object.isFrozen(decoded.payload)&&Object.isFrozen(decoded.payload[0]));
 assert.equal(raw.endsWith('\n'),true);
});

test('rejects wrong exact artifact or entry, extra authority, odd scope or hidden secret-bearing metadata',async()=>{
 const {spec}=await specimen();
 const wrong=[
  {...spec,releaseAdmission:'AUTHORIZED'}, {...spec,modelCalls:1}, {...spec,paidCalls:-0}, {...spec,env:'staging'},
  {...spec,target:{...spec.target,revision:'0'.repeat(40)}},{...spec,target:{...spec.target,tree:'0'.repeat(40)}},
  {...spec,target:{...spec.target,assistantSourceSha256:'0'.repeat(64)}},
  {...spec,entry:{...spec.entry,path:'apps/api/src/main.ts'}},{...spec,entry:{...spec.entry,sha256:'0'.repeat(64)}},
  {...spec,entry:{...spec.entry,owner:'not packaged'}},{...spec,purpose:'DEPLOY'},
  {...spec,session:'read only? no'},{...spec,password:'not packaged'},
  {...spec,payload:[...spec.payload].reverse()}, {...spec,payload:spec.payload.slice(1)},
  {...spec,payload:spec.payload.map((p,i)=>i===0?{...p,path:'../README.md'}:p)},
  {...spec,payload:spec.payload.map((p,i)=>i===0?{...p,bytes:1e6}:p)},
  {...spec,payload:spec.payload.map((p,i)=>i===2?{...p,sha256:'0'.repeat(64)}:p)},
  {...spec,payload:spec.payload.map((p,i)=>i===3?{...p,bytes:p.bytes-1}:p)},
  {...spec,payload:Object.assign([...spec.payload],{secret:'must reject'})},
  Object.assign(Object.create({credential:'must reject'}),spec),
 ];
 for(const raw of wrong)assert.throws(()=>parse(raw),/MANIFEST_DENIED/u);
 const withGetter={...spec,get entry(){assert.fail('never invoke supplied getter');}};
 assert.throws(()=>parse(withGetter),/MANIFEST_DENIED/u);
});

test('the canonical manifest transport cannot hide an extra value behind duplicate members',async()=>{
 const {spec}=await specimen(),raw=serialize(spec);
 assert.throws(()=>parse(raw.replace('"paidCalls": 0','"paidCalls": 1,\n  "paidCalls": 0')),/MANIFEST_DENIED/u);
 assert.throws(()=>parse(raw.replace('"target": {','"target": {},\n  "target": {')),/MANIFEST_DENIED/u);
 assert.throws(()=>parse(JSON.stringify(spec)),/MANIFEST_DENIED/u);
 assert.throws(()=>parse(raw+'\n'),/MANIFEST_DENIED/u);
});

test('payload integrity requires all and only the five documented verified bytes',async()=>{
 const {spec,payload}=await specimen();
 for(const path of paths){
  const corrupted=new Map(payload),original=corrupted.get(path);
  const bytes=Buffer.from(original);bytes[0]^=1;corrupted.set(path,bytes);
  assert.throws(()=>verify(spec,corrupted),/PAYLOAD_DENIED/u,path);
  assert.throws(()=>verify(spec,new Map([...payload].filter(([p])=>p!==path))),/PAYLOAD_DENIED/u,path);
 }
 assert.throws(()=>verify(spec,new Map([...payload,[manifestPath,Buffer.from(serialize(spec))]])),/PAYLOAD_DENIED/u);
 assert.throws(()=>verify(spec,new Map([...payload,['pilot/.env',Buffer.from('must not include')]])),/PAYLOAD_DENIED/u);
});
