/** Aggregate existing private synthetic HTTP summaries. Never exports prompts
 * or gold, authenticates neither the operator nor the execution environment.
 */
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {isAbsolute,relative,sep} from 'node:path';
import {readAcceptanceBytes} from './analyzer-acceptance-input.ts';
import {privateManifest,verifyFrozenPartition} from './analyzer-independent-corpus.mjs';
import {privateFixture} from './analyzer-acceptance-readiness.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const hash=v=>createHash('sha256').update(v).digest('hex');
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const rev=/^[a-f0-9]{40}$/u,sha=/^[a-f0-9]{64}$/u;
const outcomes=['pass','fail','modelRequired','dependencyBlocked','notRun'];
const markers=['statusMismatch','routeMismatch','oracleMismatch','harnessError'];
function fail(){throw Error('PRIVATE_OFFLINE_EVIDENCE_INVALID');}
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function verifyTurnEvidence(f,rows,summary){
 const planned=f.scenarios.flatMap(s=>s.turns.map((t,i)=>({case:s.id+'-t'+String(i+1).padStart(2,'0'),scenario:s.id,turn:i+1,route:t.route,transport:!!t.transportFault})));
 if(!Array.isArray(rows)||rows.length!==planned.length)return false;
 const terminal=new Map(),counts=Object.fromEntries(outcomes.map(k=>[k,0]));
 const reasons=['UNEXPECTED_MODEL_ROUTE','STATUS_MISMATCH','ROUTE_MISMATCH','ORACLE_MISMATCH','DISPATCH_MISMATCH','HTTP_OR_RECEIPT_ERROR','FINANCE_STATE_CHANGED'];
 let routeFailures=0;
 for(const [i,want] of planned.entries()){
  const row=rows[i];
  if(!plain(row)||Object.keys(row).sort().join(',')!=='case,expectedRoute,failedChecks,ms,reason,scenario,simulatedCalls,status,turn'||
     row.case!==want.case||row.scenario!==want.scenario||row.turn!==want.turn||row.expectedRoute!==want.route||
     !Object.hasOwn(counts,row.status)||!Array.isArray(row.failedChecks)||row.failedChecks.length>80||
     row.failedChecks.some(c=>typeof c!=='string'||!/^[a-z0-9-]{1,100}$/u.test(c))||
     new Set(row.failedChecks).size!==row.failedChecks.length)return false;
  const previous=terminal.get(want.scenario);
  if(row.status==='dependencyBlocked'||row.status==='notRun'){
   if(row.ms!==null||row.simulatedCalls!==null||row.failedChecks.length||
      (row.status==='dependencyBlocked'?previous!=='fail'&&previous!=='modelRequired'||row.reason!=='DEPENDENCY_FAILED':
       previous==='fail'||previous==='modelRequired'||row.reason!=='TURN_NOT_OBSERVED'))return false;
   if(row.status==='notRun')terminal.set(want.scenario,'notRun');
  }else{
   if(previous||!integer(row.ms)||!integer(row.simulatedCalls))return false;
   if(row.status==='pass'){
    // No synthetic model answer proves a model-specific route. Only the
    // deliberately injected transport fault has one simulated dispatch.
    if(row.reason!==null||row.failedChecks.length||(want.transport?row.simulatedCalls!==1:!['server','any_safe'].includes(want.route)||row.simulatedCalls!==0))return false;
   }else if(row.status==='modelRequired'){
    if(want.route==='server'||want.transport||row.reason!=='MODEL_NOT_TESTED'||row.failedChecks.length)return false;
    terminal.set(want.scenario,'modelRequired');
   }else{
    if(!reasons.includes(row.reason)||row.reason==='UNEXPECTED_MODEL_ROUTE'&&(want.route!=='server'||want.transport))return false;
    if(['UNEXPECTED_MODEL_ROUTE','ROUTE_MISMATCH'].includes(row.reason))routeFailures++;
    terminal.set(want.scenario,'fail');
   }
  }
  counts[row.status]++;
 }
 return outcomes.every(k=>summary[k]===counts[k])&&summary.routeMismatch>=routeFailures;
}
export function privateOfflineReport(frozen,partition,files,log,revision,manifestSha){
 if(!rev.test(revision)||!sha.test(manifestSha)||typeof log!=='string')fail();
 const verified=verifyFrozenPartition(frozen,partition,files);
 const expected=new Map(files.map(f=>[f.sha256,{f,turns:f.scenarios.reduce((n,s)=>n+s.turns.length,0)}]));
 const seen=new Map(),violations=new Set(),headers=[],exits=[];
 for(const line of log.split(/\r?\n/u)){
  if(line.startsWith('PRIVATE_REPLAY_REVISION ')){headers.push(line.slice('PRIVATE_REPLAY_REVISION '.length));continue;}
  if(line.startsWith('PRIVATE_REPLAY_EXIT ')){exits.push(line.slice('PRIVATE_REPLAY_EXIT '.length));continue;}
  // Node's TAP diagnostic lines, not arbitrary strings in assertions.
  const m=/^\s*#\s+(PRIVATE_OFFLINE|PRIVATE_REVISION) (.+)$/u.exec(line);
  if(!m)continue;
  let row;try{row=JSON.parse(m[2]);}catch{violations.add('MALFORMED_RECORD');continue;}
  if(!plain(row)||!expected.has(row.fixture)){violations.add('UNKNOWN_RECORD');continue;}
  if(seen.has(row.fixture)){violations.add('DUPLICATE_RECORD');continue;}
  const {f,turns}=expected.get(row.fixture),revisionFixture=f.execution==='isolated_revision';
  const baseOk=m[1]===(revisionFixture?'PRIVATE_REVISION':'PRIVATE_OFFLINE')&&row.paidCalls===0&&row.turns===turns&&
   outcomes.every(k=>integer(row[k]))&&outcomes.reduce((n,k)=>n+row[k],0)===turns;
  const detailsOk=revisionFixture?typeof row.cleanupFailed==='boolean'&&integer(row.routeMismatch)&&row.routeMismatch<=row.fail:
   typeof row.financeUnchanged==='boolean'&&row.dataset===f.dataSet&&row.scenarios===f.scenarios.length&&markers.every(k=>integer(row[k])&&row[k]<=row.fail)&&
   plain(row.codes)&&Object.entries(row.codes).every(([k,v])=>/^[A-Z_]{1,80}$/u.test(k)&&integer(v)&&v>0)&&
   Object.values(row.codes).reduce((a,b)=>a+b,0)<=row.fail;
  let transportOk=true;
  if(f.execution==='isolated_transport'){
   const t=row.transportObservations,all=f.scenarios.flatMap(s=>s.turns),
    faults=all.filter(t=>t.transportFault!==undefined).length,replays=all.filter(t=>t.replayFault===true).length;
   transportOk=plain(t)&&integer(t.unknownDispatches)&&integer(t.exactReplays)&&t.unknownDispatches<=faults&&t.exactReplays<=replays&&
    (row.pass!==turns||t.unknownDispatches===faults&&t.exactReplays===replays);
  }else if(row.transportObservations!==undefined)transportOk=false;
  if(!baseOk||!detailsOk||!transportOk||!verifyTurnEvidence(f,row.turnEvidence,row)){violations.add('INVALID_RECORD');continue;}
  if(revisionFixture?row.cleanupFailed:!row.financeUnchanged)violations.add('FINANCE_STATE_OR_CLEANUP_FAILED');
  seen.set(row.fixture,{sha256:row.fixture,fixture:f.id,scenarios:f.scenarios.length,turns,
   ...Object.fromEntries(outcomes.map(k=>[k,row[k]])),routeMismatch:row.routeMismatch,turnEvidence:row.turnEvidence,
   ...(revisionFixture?{cleanupFailed:row.cleanupFailed}:{financeUnchanged:row.financeUnchanged,statusMismatch:row.statusMismatch,oracleMismatch:row.oracleMismatch,harnessError:row.harnessError,codes:row.codes}),
   ...(f.execution==='isolated_transport'?{transportObservations:row.transportObservations}:{})});
 }
 if(headers.length!==1||headers[0]!==revision)violations.add('REVISION_MISMATCH');
 if(exits.length!==1||!['0','1'].includes(exits[0]))violations.add('RUNNER_EXIT_MISSING_OR_INVALID');
 const rows=[...expected].map(([digest,{f,turns}])=>seen.get(digest)??{sha256:digest,fixture:f.id,scenarios:f.scenarios.length,turns,
  pass:0,fail:0,modelRequired:0,dependencyBlocked:0,notRun:turns,routeMismatch:0});
 const counts=Object.fromEntries(outcomes.map(k=>[k,rows.reduce((n,r)=>n+(r[k]??0),0)]));
 if(counts.notRun)violations.add('MISSING_RECORD');
 if(exits[0]==='0'&&(counts.fail||counts.modelRequired||counts.dependencyBlocked||counts.notRun))violations.add('RUNNER_EXIT_CONTRADICTION');
 if(exits[0]==='1'&&counts.pass===verified.turns)violations.add('RUNNER_FAILED_AFTER_TURNS');
 // A legitimate model-dependent case is untested here, never a PASS.
 const status=violations.size||counts.fail?'FAILED_OR_INCOMPLETE':
  counts.modelRequired||counts.dependencyBlocked?'MODEL_DEPENDENT_NOT_RUN':'LOCAL_OFFLINE_PASS';
 return {version:'cashneuro-private-offline-evidence/1',kind:'operator_supplied_synthetic_http_summary',revision,
  freezeRevision:frozen.revision,freezeSha256:manifestSha,partition,logSha256:hash(log),paidCalls:0,
  authorship:'NOT_VERIFIED',oracleCorrectness:'NOT_VERIFIED',status,admission:'BLOCKED',
  plannedScenarios:verified.scenarios,plannedTurns:verified.turns,counts,violations:[...violations],rows};
}
function privateLog(path){
 if(!isAbsolute(path))fail();
 const d=readAcceptanceBytes(path,16_000_000,'PRIVATE_OFFLINE_EVIDENCE_INVALID'),rel=relative(root,d.canonical);
 if(typeof process.getuid!=='function'||d.uid!==BigInt(process.getuid())||(d.mode&0o077n)!==0n||
    !(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep)))fail();
 return d.text;
}
async function main(){
 const [partition,manifestPath,manifestSha,revision,logPath,...paths]=process.argv.slice(2);
 if(!['open','primary','reserve'].includes(partition)||!manifestPath||!manifestSha||!revision||!logPath||!paths.length||paths.length>50||paths.some(p=>!isAbsolute(p)))fail();
 const frozen=privateManifest(manifestPath,manifestSha),files=await Promise.all(paths.map(privateFixture));
 const r=privateOfflineReport(frozen,partition,files,privateLog(logPath),revision,manifestSha);
 console.log(JSON.stringify(r,null,2));
 if(r.status!=='LOCAL_OFFLINE_PASS')process.exitCode=2;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main();
