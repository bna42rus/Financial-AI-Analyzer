/** 10B offline test adapter: snapshot observed values, never infer proof or
 * grade turns. Evidence and request text may be sensitive even in synthetic
 * runs. Keep bundles outside source control, under the independent operator.
 */
import {createHash} from 'node:crypto';
import {lstatSync,mkdirSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import {isAbsolute,join,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {types} from 'node:util';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';

export const independentEvidenceKeys=Object.freeze([
 'request','routing','semantic','plan','context','execution','selectionCoverage',
 'visibleResponse','effects','stageJournal','externalSource','fault'
]);
const repository=fileURLToPath(new URL('../',import.meta.url));
const indexPath='capture-index.json';
const version='cashneuro-independent-offline-index/1';
const maxFile=4_000_000,maxTurns=4000;
const sha=/^[a-f0-9]{64}$/u,revision=/^[a-f0-9]{40,64}$/u;
const turnFields=['turnId','scenarioId','fixtureId'];
const captureFields=[...turnFields,'requestId','paidCalls','financialBeforeHash','financialAfterHash','evidence'];
const invalid=()=>{throw Error('INDEPENDENT_OBSERVATION_INVALID');};
const mismatch=()=>{throw Error('INDEPENDENT_OBSERVATION_DIGEST_OR_PATH_MISMATCH');};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const isSha=value=>typeof value==='string'&&sha.test(value);
const id=value=>typeof value==='string'&&value.length<=512&&value.trim().length>0&&!/[\x00-\x1F\x7F]/u.test(value);
const isObject=v=>!!v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const hasOwn=(v,k)=>Object.hasOwn(v,k);
const fields=(v,ks)=>isObject(v)&&Object.keys(v).length===ks.length&&ks.every(k=>hasOwn(v,k));
function outsideRepository(path){
 const r=relative(realpathSync(repository),path);
 return isAbsolute(r)||r==='..'||r.startsWith('..'+sep);
}
function dir(path){
 if(typeof path!=='string'||!isAbsolute(path)||typeof process.getuid!=='function')return invalid();
 const d=lstatSync(path,{bigint:true});
 if(d.uid!==BigInt(process.getuid())||!d.isDirectory()||(d.mode&0o777n)!==0o700n||
    realpathSync(path)!==path||!outsideRepository(path))return invalid();
 return path;
}
function identity(targetSha,frozenManifestSha256){
 if(typeof targetSha!=='string'||!revision.test(targetSha)||!isSha(frozenManifestSha256))return invalid();
 return {targetSha,frozenManifestSha256};
}
function turnIds(v){return turnFields.every(k=>id(v[k]));}
function validateTurn(turn){
 if(!isObject(turn)||!turnIds(turn)||!id(turn.requestId)||turn.paidCalls!==0||
   !(turn.financialBeforeHash===null||isSha(turn.financialBeforeHash))||
   !(turn.financialAfterHash===null||isSha(turn.financialAfterHash)))return invalid();
}
// Reject lossy JSON encodings instead of changing an observation: undefined,
// Infinity, BigInt, getters/custom toJSON and non-JSON object types must be
// projected to a JSON snapshot by the owning harness using its real codec.
function jsonSnapshot(v){
 const ancestors=new Set();
 function take(x,depth){
  if(x===null||typeof x==='boolean'||typeof x==='string'||typeof x==='number'&&Number.isFinite(x)&&!Object.is(x,-0))return x;
  if(depth>100||types.isProxy(x)||ancestors.has(x))return invalid();
  const array=Array.isArray(x);
  if(array?Object.getPrototypeOf(x)!==Array.prototype:!isObject(x))return invalid();
  const keys=Object.keys(x),own=Reflect.ownKeys(x);
  if(array&&(keys.length!==x.length||keys.some((k,i)=>k!==String(i)))||
     own.length!==keys.length+(array?1:0))return invalid();
  const snapshot=array?Object.setPrototypeOf([],null):Object.create(null);
  ancestors.add(x);
  for(const key of keys){
   const entry=Object.getOwnPropertyDescriptor(x,key);
   if(!entry||!hasOwn(entry,'value'))return invalid();
   Object.defineProperty(snapshot,key,{value:take(entry.value,depth+1),enumerable:true});
  }
  ancestors.delete(x);
  return snapshot;
 }
 return take(v,0);
}
function encodeSnapshot(v){
 const bytes=Buffer.from(JSON.stringify(v)+'\n');
 if(bytes.length>maxFile)return invalid();
 return bytes;
}
function jsonBytes(v){return encodeSnapshot(jsonSnapshot(v));}
function ref(path,bytes){return {path,sha256:hash(bytes)};}
function store(root,path,bytes){
 // The operator owns the private directory; reject replaced/symlinked paths.
 dir(root);
 if(path.includes('/'))dir(join(root,path.split('/')[0]));
 // Exclusive create; published files are private and read-only. Independent
 // pinning of the index's digest, not a local chmod, detects owner changes.
 writeFileSync(join(root,path),bytes,{flag:'wx',mode:0o400,flush:true});
 return ref(path,bytes);
}
function checkedRead(root,r,expected){
 if(!fields(r,['path','sha256'])||r.path!==expected||!isSha(r.sha256))return mismatch();
 const path=join(root,expected);
 const data=readAcceptanceBytes(path,maxFile,'INDEPENDENT_OBSERVATION_DIGEST_OR_PATH_MISMATCH');
 if(data.canonical!==path||data.uid!==BigInt(process.getuid())||(data.mode&0o777n)!==0o400n||
    hash(data.bytes)!==r.sha256)return mismatch();
 try{return JSON.parse(data.text);}catch{return mismatch();}
}
const filename=i=>String(i+1).padStart(4,'0');
const turnPath=i=>'turns/'+filename(i)+'.json';
const evidencePath=(i,key)=>'evidence/'+filename(i)+'-'+key+'.json';

/**
 * Output directory must already be a fresh canonical absolute 0700 directory
 * outside the checkout. Bind identity from the actually running frozen harness,
 * not values inside a fixture. Request ID identifies one observed attempt (as
 * in the 10A trace). Include the real transport/idempotency ID separately in
 * request evidence; replay can reuse it without duplicating an attempt ID.
 * A trustworthy caller supplies real observations
 * from a disposable fixture and ensures network/provider delivery is disabled.
 */
export function createIndependentObservationCapture({outputDirectory,targetSha,frozenManifestSha256}){
 const frozen=identity(targetSha,frozenManifestSha256),root=dir(outputDirectory);
 if(readdirSync(root).length!==0)return invalid();
 mkdirSync(join(root,'turns'),{mode:0o700});
 mkdirSync(join(root,'evidence'),{mode:0o700});
 const rows=[],turnIdsSeen=new Set(),requestIdsSeen=new Set();
 let closed=false;
 return Object.freeze({
  record(input){
   if(closed||rows.length===maxTurns)return invalid();
   const turn=jsonSnapshot(input);
   if(!fields(turn,captureFields))return invalid();
   validateTurn(turn);
   if(turnIdsSeen.has(turn.turnId)||requestIdsSeen.has(turn.requestId)||!isObject(turn.evidence)||
      Object.keys(turn.evidence).some(k=>!independentEvidenceKeys.includes(k)))return invalid();
   const artifacts=new Map(),evidence=Object.fromEntries(independentEvidenceKeys.map(k=>[k,null]));
   for(const key of independentEvidenceKeys){
    if(!hasOwn(turn.evidence,key)||turn.evidence[key]===null)continue;
    const value=turn.evidence[key];
    // The existing 10A validator grades routing, not this writer. Prevent a
    // real trace for another request from being filed under the current one.
    if(key==='routing'&&(!isObject(value)||value.requestId!==turn.requestId))return invalid();
    const path=evidencePath(rows.length,key),bytes=encodeSnapshot(value);
    artifacts.set(path,bytes);
    evidence[key]=ref(path,bytes);
   }
   const path=turnPath(rows.length),bytes=jsonBytes({...turn,...frozen,evidence});
   try{
    for(const [name,artifact] of artifacts)store(root,name,artifact);
    const row=store(root,path,bytes);
    rows.push(row);
    turnIdsSeen.add(turn.turnId);requestIdsSeen.add(turn.requestId);
    return Object.freeze({...row});
   }catch(error){closed=true;throw error;}
  },
  finish(){
   if(closed)return invalid();
   closed=true;
   return Object.freeze(store(root,indexPath,jsonBytes({version,...frozen,rows})));
  },
 });
}

/**
 * Verify only identity, exact bytes and coverage (IDs/order from the frozen
 * input index, never gold). External reviewers grade the evidence with the
 * unchanged 10A validator and their independent oracle. Even complete capture
 * does not authenticate its operator, the environment, or semantic correctness.
 */
export function verifyIndependentObservationCapture({outputDirectory,targetSha,frozenManifestSha256,indexSha256,expectedTurns}){
 const frozen=identity(targetSha,frozenManifestSha256),root=dir(outputDirectory);
 if(!isSha(indexSha256)||!Array.isArray(expectedTurns)||!expectedTurns.length||expectedTurns.length>maxTurns)return invalid();
 const turns=Array.from(jsonSnapshot(expectedTurns));
 if(turns.some(t=>!fields(t,turnFields)||!turnIds(t)))return invalid();
 const expected=new Map(turns.map((t,i)=>[t.turnId,{...t,ordinal:i}]));
 if(expected.size!==turns.length)return invalid();
 const index=checkedRead(root,{path:indexPath,sha256:indexSha256},indexPath);
 if(!fields(index,['version','targetSha','frozenManifestSha256','rows'])||index.version!==version||
    index.targetSha!==frozen.targetSha||index.frozenManifestSha256!==frozen.frozenManifestSha256||
    !Array.isArray(index.rows)||index.rows.length>expected.size)return invalid();
 // Reject leftover/unindexed files, including a half-written row from a
 // crashed writer. A legitimate skipped turn simply has no files at all.
 if(readdirSync(root).sort().join(',')!=='capture-index.json,evidence,turns')return invalid();
 const turnsDir=dir(join(root,'turns')),evidenceDir=dir(join(root,'evidence'));
 const artifactNames=new Set(),rowNames=new Set(),unavailable=[],requests=new Set();
 let previous=-1;
 for(const [i,rowRef] of index.rows.entries()){
  const path=turnPath(i),row=checkedRead(root,rowRef,path);
  rowNames.add(filename(i)+'.json');
  validateTurn(row);
  const planned=expected.get(row.turnId);
  if(!fields(row,[...captureFields,'targetSha','frozenManifestSha256'])||
     row.targetSha!==frozen.targetSha||row.frozenManifestSha256!==frozen.frozenManifestSha256||
     !planned||planned.ordinal<=previous||planned.scenarioId!==row.scenarioId||planned.fixtureId!==row.fixtureId||
     requests.has(row.requestId)||!fields(row.evidence,independentEvidenceKeys))return invalid();
  expected.delete(row.turnId);requests.add(row.requestId);previous=planned.ordinal;
  const missing=[];
  for(const key of independentEvidenceKeys){
   const link=row.evidence[key];
   if(link===null){missing.push(key);continue;}
   const name=filename(i)+'-'+key+'.json',artifact=checkedRead(root,link,evidencePath(i,key));
   if(artifact===null||key==='routing'&&(!isObject(artifact)||artifact.requestId!==row.requestId))return invalid();
   artifactNames.add(name);
  }
  for(const key of ['financialBeforeHash','financialAfterHash'])if(row[key]===null)missing.push(key);
  if(missing.length)unavailable.push({turnId:row.turnId,missing});
 }
 function checkAll(directory,names){
  const files=readdirSync(directory);
  if(files.length!==names.size||files.some(name=>!names.has(name)))return invalid();
 }
 checkAll(turnsDir,rowNames);checkAll(evidenceDir,artifactNames);
 const missingTurns=[...expected.keys()];
 return {version,...frozen,indexSha256,
  status:missingTurns.length||unavailable.length?'INCOMPLETE':'CAPTURED_NOT_GRADED',
  admission:'BLOCKED',observedTurns:index.rows.length,expectedTurns:expectedTurns.length,missingTurns,unavailable};
}

function main(){
 const args=process.argv.slice(2);
 if(args.length!==6)return invalid();
 const [outputDirectory,targetSha,frozenManifestSha256,indexSha256,expectedPath,expectedSha]=args;
 if(!isAbsolute(expectedPath)||!isSha(expectedSha)||typeof process.getuid!=='function')return invalid();
 const expected=readAcceptanceBytes(expectedPath,maxFile,'INDEPENDENT_OBSERVATION_INVALID');
 if(!outsideRepository(expected.canonical)||expected.uid!==BigInt(process.getuid())||(expected.mode&0o077n)!==0n)return invalid();
 if(hash(expected.bytes)!==expectedSha)return mismatch();
 const report=verifyIndependentObservationCapture({
  outputDirectory,targetSha,frozenManifestSha256,indexSha256,expectedTurns:JSON.parse(expected.text),
 });
 console.log(JSON.stringify(report,null,2));
 if(report.status==='INCOMPLETE')process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{main();}catch(error){
  // Never emit paths, observations, prompts or raw exception messages to TAP.
  console.error(error instanceof Error&&error.message==='INDEPENDENT_OBSERVATION_DIGEST_OR_PATH_MISMATCH'?
   error.message:'INDEPENDENT_OBSERVATION_INVALID');
  process.exitCode=2;
 }
}
