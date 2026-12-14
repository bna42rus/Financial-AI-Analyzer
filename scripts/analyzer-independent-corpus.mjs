/** Owner-side corpus inventory and freeze. No network, model calls, writes,
 * execution, or admission. Questions and financial gold never leave private files.
 */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {acceptanceReadiness,distinctOpenAssignments,distinctDialogueAssignments,privateFixture} from './analyzer-acceptance-readiness.mjs';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {coverageUrl,sourceUrl,validateCoverage,r11AcceptanceManifest,loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
import {loadPublicCasebook} from './analyzer-public-casebook.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=(v)=>createHash('sha256').update(v).digest('hex');
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/u.test(v);
const fail=(code='INDEPENDENT_CORPUS_INVALID')=>{throw Error(code);};
const groups=['open','primary','reserve'];
const records=files=>files.flatMap(f=>f.scenarios.map(s=>({scenario:s})));
const id=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,59}$/u.test(v);
function inventory(files,kind='independent_holdout',maxFiles=50){
 if(!Array.isArray(files)||files.length<1||files.length>maxFiles)fail();
 const rows=files.map(f=>{
  if(f.corpus!==kind||!id(f.id)||!hex(f.sha256,64)||!Array.isArray(f.scenarios)||!f.scenarios.length)fail();
  return {id:f.id,sha256:f.sha256,dataset:f.dataSet,execution:f.execution??null,scenarios:f.scenarios.length,
   turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0)};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(rows.map(r=>r.id)).size!==rows.length||new Set(rows.map(r=>r.sha256)).size!==rows.length)fail('INDEPENDENT_CORPUS_DUPLICATE_FILE');
 return rows;
}
function count(rows){return rows.reduce((n,r)=>n+r.scenarios,0);}
function partition(files,group,dialogIds){
 const rows=inventory(files),cases=records(files);
 if(group==='open'){
  if(cases.length!==120||cases.some(r=>r.scenario.variant!=='open')||distinctOpenAssignments(cases)!==120)
   fail('INDEPENDENT_OPEN_PARTITION_INCOMPLETE');
 }else if(cases.length!==dialogIds.length||distinctDialogueAssignments(cases,dialogIds,1)!==dialogIds.length){
  fail('INDEPENDENT_DIALOGUE_PARTITION_INCOMPLETE');
 }
 return rows;
}
/** Exactly 120 open, 30 initial and 30 reserve cases, in disjoint files.
 * A smaller/extra candidate pool may be evaluated with normal readiness,
 * but only an explicitly selected complete partition is frozen here. */
export function freezeIndependentCorpus({revision,manifest,publicFixtures,casebook,open,primary,reserve,generated=[]}){
 if(!hex(revision,40)||!Array.isArray(manifest.dialogs)||manifest.dialogs.length!==30)fail();
 const dialogIds=manifest.dialogs.map(d=>d.id).sort();
 if(!isDeepStrictEqual(dialogIds,Array.from({length:30},(_,i)=>'D'+String(i+1).padStart(2,'0'))))fail();
 const all=[...open,...primary,...reserve];
 const inv={open:partition(open,'open',dialogIds),primary:partition(primary,'primary',dialogIds),reserve:partition(reserve,'reserve',dialogIds)};
 // A fixture identity or bytes must not occur in another partition, even
 // when the scenario IDs differ. File IDs are part of runner evidence.
 inventory(all,'independent_holdout',150);
 if(generated.length)inventory(generated,'generated_holdout');
 const r=acceptanceReadiness(manifest,publicFixtures,[...all,...generated],casebook);
 if(r.independent.uniqueUnseenCandidates!==180||r.independent.declaredScenarios!==180||
    r.independent.candidateOpenCases<120||r.independent.candidateDialogueAssignmentsWithReserve!==60||
    r.independent.candidateCombinedAssignments<180||r.missingLiveDataSets.length)
  fail('INDEPENDENT_CORPUS_NOVELTY_OR_COVERAGE_FAILED');
 return {version:'cashneuro-independent-corpus-freeze/1',revision,status:'BLOCKED_PENDING_INDEPENDENT_REVIEW',
  paidCalls:0,authorship:'NOT_VERIFIED',oracleCorrectness:'NOT_VERIFIED',reserveConfidentiality:'OPERATOR_REQUIRED',
  dialogueIds:dialogIds,partitions:inv,counts:{open:120,primary:30,reserve:30,total:180},
  generatedComparisonFiles:generated.length,publicInventorySha256:sha(JSON.stringify(manifest.publicFixtures))};
}
export function privateManifest(path,expected){
 if(!isAbsolute(path)||!hex(expected,64))fail('INDEPENDENT_CORPUS_MANIFEST_INVALID');
 const f=readAcceptanceBytes(path,1_000_000,'INDEPENDENT_CORPUS_MANIFEST_INVALID');
 const rel=relative(root,f.canonical);
 if(typeof process.getuid!=='function'||f.uid!==BigInt(process.getuid())||(f.mode&0o077n)!==0n||
    !(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))||sha(f.bytes)!==expected)fail('INDEPENDENT_CORPUS_MANIFEST_INVALID');
 return JSON.parse(f.text);
}
function validFrozenInventory(frozen){
 const inv=frozen.partitions;
 if(!inv||Object.keys(inv).length!==3||!isDeepStrictEqual(frozen.counts,{open:120,primary:30,reserve:30,total:180})||
    !hex(frozen.publicInventorySha256,64)||!Number.isSafeInteger(frozen.generatedComparisonFiles)||
    frozen.generatedComparisonFiles<0||frozen.generatedComparisonFiles>50||
    frozen.reserveConfidentiality!=='OPERATOR_REQUIRED')return false;
 const seenIds=new Set(),seenHashes=new Set();
 for(const group of groups){
  const rows=inv[group];
  if(!Array.isArray(rows)||rows.length<1||rows.length>50)return false;
  let previous='';
  for(const row of rows){
   if(!row||Object.keys(row).sort().join(',')!=='dataset,execution,id,scenarios,sha256,turns'||
      !id(row.id)||!hex(row.sha256,64)||seenIds.has(row.id)||seenHashes.has(row.sha256)||
      previous&&previous.localeCompare(row.id)>=0||
      !['empty_workspace','standard_ledger','goal_history','credit_ledger'].includes(row.dataset)||
      ![null,'isolated_proposal','isolated_read','isolated_revision','isolated_transport'].includes(row.execution)||
      !Number.isSafeInteger(row.scenarios)||row.scenarios<1||row.scenarios>80||
      !Number.isSafeInteger(row.turns)||row.turns<row.scenarios||row.turns>128||
      group!=='open'&&row.turns<4*row.scenarios||
      row.execution!==null&&(row.scenarios!==1||row.dataset!=='standard_ledger'))return false;
   seenIds.add(row.id);seenHashes.add(row.sha256);previous=row.id;
  }
  if(count(rows)!==(group==='open'?120:30))return false;
 }
 return true;
}
export function verifyFrozenPartition(frozen,kind,files){
 if(!frozen||frozen.version!=='cashneuro-independent-corpus-freeze/1'||frozen.status!=='BLOCKED_PENDING_INDEPENDENT_REVIEW'||
    frozen.paidCalls!==0||!hex(frozen.revision,40)||frozen.authorship!=='NOT_VERIFIED'||frozen.oracleCorrectness!=='NOT_VERIFIED'||
    !isDeepStrictEqual(frozen.dialogueIds,Array.from({length:30},(_,i)=>'D'+String(i+1).padStart(2,'0')))||
    !groups.includes(kind)||!validFrozenInventory(frozen))fail('INDEPENDENT_CORPUS_MANIFEST_INVALID');
 const rows=partition(files,kind,frozen.dialogueIds);
 if(!isDeepStrictEqual(rows,frozen.partitions[kind]))fail('INDEPENDENT_CORPUS_PARTITION_CHANGED');
 return {version:'cashneuro-independent-corpus-partition-check/1',partition:kind,freezeRevision:frozen.revision,
  files:rows.length,scenarios:count(rows),turns:rows.reduce((n,r)=>n+r.turns,0),
  status:'EXACT_BYTES_MATCH_NOT_ADMITTED',paidCalls:0,authorship:'NOT_VERIFIED',oracleCorrectness:'NOT_VERIFIED'};
}
async function main(){
 const [mode,...args]=process.argv.slice(2);
 if(!['--freeze','--verify-open','--verify-primary','--verify-reserve'].includes(mode)||args.length>155)fail('INDEPENDENT_CORPUS_ARGUMENTS');
 const paths={open:[],primary:[],reserve:[],generated:[]};let manifestPath,manifestSha;
 for(const arg of args){
  const i=arg.indexOf('='),name=arg.slice(0,i),value=arg.slice(i+1);
  if(i<1||!value)fail('INDEPENDENT_CORPUS_ARGUMENTS');
  if(groups.concat('generated').includes(name.slice(2))&&name.startsWith('--')){
   if(!isAbsolute(value))fail('INDEPENDENT_CORPUS_ARGUMENTS');paths[name.slice(2)].push(value);
  }else if(name==='--manifest'&&!manifestPath)manifestPath=value;
  else if(name==='--manifest-sha'&&!manifestSha)manifestSha=value;
  else fail('INDEPENDENT_CORPUS_ARGUMENTS');
 }
 if(mode==='--freeze'){
  if(manifestPath||manifestSha||groups.some(k=>!paths[k].length))fail('INDEPENDENT_CORPUS_ARGUMENTS');
  const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  if(execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:root,encoding:'utf8'}).trim())fail('INDEPENDENT_CORPUS_CLEAN_SHA_REQUIRED');
  const matrix=JSON.parse(await readFile(coverageUrl,'utf8'));
  await validateCoverage(matrix,await readFile(sourceUrl,'utf8'));
  const manifest=await r11AcceptanceManifest(matrix),publicFixtures=await loadPublicAcceptanceFixtures(),casebook=await loadPublicCasebook(manifest);
  const loaded={};for(const k of [...groups,'generated'])loaded[k]=await Promise.all(paths[k].map(privateFixture));
  console.log(JSON.stringify(freezeIndependentCorpus({revision,manifest,publicFixtures,casebook,...loaded}),null,2));
 }else{
  const kind=mode.slice('--verify-'.length);
  if(!manifestPath||!manifestSha||!paths[kind].length||Object.keys(paths).some(k=>k!==kind&&paths[k].length))fail('INDEPENDENT_CORPUS_ARGUMENTS');
  const frozen=privateManifest(manifestPath,manifestSha),files=await Promise.all(paths[kind].map(privateFixture));
  console.log(JSON.stringify(verifyFrozenPartition(frozen,kind,files),null,2));
 }
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main();
