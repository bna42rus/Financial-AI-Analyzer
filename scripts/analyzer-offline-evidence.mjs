/** Strict aggregation of synthetic HTTP evidence only. No provider, DB, or
 * network access. A missing row is NOT_RUN, never a successful check. */
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {verifyServerEquivalence} from './analyzer-server-route-equivalence.ts';
import {fixtureRouteMatches} from './analyzer-acceptance-fixture.ts';
import {validOracleDay} from './analyzer-calendar-oracle.ts';
const sha=/^[a-f0-9]{64}$/u,revision=/^[a-f0-9]{40}$/u;
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const calendarEvidenceMatches=(expected,anchor)=>expected===undefined?anchor===undefined:validOracleDay(anchor);
const atoms=v=>typeof v==='string'&&/^\d{1,40}$/u.test(v);
export const routeCallCounts={server:[0],weak_one:[1],weak_review:[2],strong_direct:[1],strong_direct_review:[2],recovery_truncation:[2,3],recovery_invalid_interpretation:[2,3],recovery_semantic:[2],recovery_invalid_review:[3]};
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,100}$/u.test(v)?v:null;
const id=v=>typeof v==='string'&&/^[a-z0-9-]{1,100}$/u.test(v)?v:null;
/** The isolated proposal lane carries explicit observed confirmation and
 * identity evidence. Ordinary live-safe fixtures cannot supply this marker. */
function proposalEvidenceMatches(expected,actual){
 if(!expected)return actual===undefined;
 if(!actual||actual.sourceVerified!==true||actual.previewConfirmed!==true||actual.referencesMatched!==(expected.references?.length??0))return false;
 const exact=(a,b)=>a===undefined?b===undefined:Array.isArray(b)&&b.every(integer)&&JSON.stringify([...a].sort((x,y)=>x-y))===JSON.stringify([...b].sort((x,y)=>x-y));
 return exact(expected.labels,actual.labels)&&exact(expected.impact,actual.impact)&&
  (expected.labels!==undefined?actual.forgeryRejected===true:actual.forgeryRejected===undefined);
}
function revisionEvidenceMatches(expected,actual){
 if(!expected)return actual===undefined;
 return !!actual&&actual.kind===expected.kind&&actual.applied===true&&actual.priorAnswerUnchanged===true&&
  (expected.kind==='global_selection'?actual.globalChanged===true&&actual.dataChanged===false:actual.dataChanged===true&&actual.globalChanged===false);
}
function offlineMeasurements(rows,observed){
 const samples=rows.filter(r=>r.ms!==null).map(r=>r.ms).sort((a,b)=>a-b),percentile=p=>samples.length?samples[Math.ceil(p*samples.length)-1]:null;
 const sum=k=>rows.reduce((n,r)=>n+(r[k]??0),0);
 return {observed,msP50:percentile(.5),msP95:percentile(.95),simulatedCalls:sum('calls'),simulatedInputTokens:sum('inputTokens'),simulatedOutputTokens:sum('outputTokens'),simulatedSpentAtoms:rows.reduce((n,r)=>n+BigInt(r.simulatedSpentAtoms??'0'),0n).toString()};
}
export function offlineEvidence(fixtures,log,commit){
 if(!revision.test(commit))throw Error('OFFLINE_EVIDENCE_REVISION_REQUIRED');
 const planned=new Map(),turns=new Map();
 for(const f of fixtures){
  if(!sha.test(f.sha256)||f.corpus!=='public_dev')throw Error('OFFLINE_EVIDENCE_FIXTURE_INVALID');
  for(const s of f.scenarios)for(const [i,t] of s.turns.entries()){
   const name=s.id+'-t'+String(i+1).padStart(2,'0'),key=f.sha256+'/'+name;
   if(planned.has(key))throw Error('OFFLINE_EVIDENCE_DUPLICATE_PLAN');
   turns.set(key,t);planned.set(key,{fixture:f.id,sha256:f.sha256,case:name,links:s.links,variant:s.variant,expectedRoute:t.route,turn:i+1,...(t.calendarOracle?{calendarOracle:t.calendarOracle}:{}),...(f.execution!==undefined?{execution:f.execution}:{}),...(t.proposalOracle?{proposalOracle:t.proposalOracle}:{}),...(t.revisionMutation?{revisionMutation:t.revisionMutation}:{}),status:'NOT_RUN',reason:'EVIDENCE_MISSING',ms:null,calls:null,inputTokens:null,outputTokens:null,simulatedSpentAtoms:null,heldAtoms:null});
  }
 }
 const seen=new Set(),violations=[];
 for(const line of log.split('\n')){
  const marker='ACCEPTANCE_OFFLINE ',at=line.indexOf(marker);if(at<0)continue;
  let row;try{row=JSON.parse(line.slice(at+marker.length));if(!row||typeof row!=='object'||Array.isArray(row))throw Error();}catch{violations.push('MALFORMED_RECORD');continue;}
  const key=row.fixture+'/'+row.case,entry=planned.get(key);
  if(!entry||row.kind!=='synthetic_http'){violations.push('UNKNOWN_RECORD');continue;}
  if(seen.has(key)){violations.push('DUPLICATE_RECORD');entry.status='FAIL';entry.reason='DUPLICATE_RECORD';continue;}seen.add(key);
  if(!['PASS','FAIL','BLOCKED'].includes(row.status)){violations.push('INVALID_STATUS');entry.status='FAIL';entry.reason='INVALID_STATUS';continue;}
  if(row.status==='BLOCKED'){entry.status='BLOCKED';entry.reason=code(row.reason)??'DEPENDENCY_FAILED';continue;}
  const measurements=[row.ms,row.calls,row.inputTokens,row.outputTokens].every(integer)&&atoms(row.spentAtoms)&&atoms(row.heldAtoms);
  const checks=Array.isArray(row.checks)?row.checks.map(c=>({id:id(c?.check),path:typeof c?.path==='string'&&/^(?:answer|result)(?:\.[A-Za-z0-9_]+)+$/u.test(c.path)?c.path:null,op:id(c?.op)})):null;
  const route=typeof row.actualRoute==='string'&&fixtureRouteMatches(entry.expectedRoute,row.actualRoute)&&Object.hasOwn(routeCallCounts,row.actualRoute)&&routeCallCounts[row.actualRoute].includes(row.calls);
  const exact=Array.isArray(row.links)&&JSON.stringify(row.links)===JSON.stringify(entry.links)&&row.variant===entry.variant;
  const zeroLocal=row.actualRoute!=='server'||row.calls===0&&row.inputTokens===0&&row.outputTokens===0&&row.spentAtoms==='0';
  const equivalent=row.routeOk===false&&verifyServerEquivalence(entry.sha256,entry.case,entry.expectedRoute,row,turns.get(key));
  const proofOk=row.routeEquivalence===undefined?!equivalent:equivalent;
  const passed=proofOk&&row.status==='PASS'&&measurements&&row.heldAtoms==='0'&&row.statusOk===true&&(row.routeOk===true&&route||equivalent)&&exact&&checks?.length===0&&zeroLocal&&calendarEvidenceMatches(entry.calendarOracle,row.calendarAnchor)&&
    (entry.execution!==undefined?row.isolatedUnchanged===true:row.isolatedUnchanged===undefined)&&proposalEvidenceMatches(entry.proposalOracle,row.proposalObservation)&&revisionEvidenceMatches(entry.revisionMutation,row.mutationObservation);
  Object.assign(entry,{...(equivalent?{routeEquivalence:row.routeEquivalence}:{}),status:passed?'PASS':'FAIL',reason:passed?null:row.status==='PASS'?'INVALID_PASS_EVIDENCE':code(row.reason)??'ORACLE_OR_ROUTE_MISMATCH',actualRoute:typeof row.actualRoute==='string'&&id(row.actualRoute.replaceAll('_','-'))?row.actualRoute:null,code:code(row.code),failedAssertions:checks??[],...(entry.calendarOracle?{calendarAnchor:validOracleDay(row.calendarAnchor)?row.calendarAnchor:null}:{}),...(entry.execution!==undefined?{isolatedUnchanged:row.isolatedUnchanged===true}:{}),...(entry.proposalOracle?{proposalObservation:row.proposalObservation??null}:{}),...(entry.revisionMutation?{mutationObservation:row.mutationObservation??null}:{}),ms:integer(row.ms)?row.ms:null,calls:integer(row.calls)?row.calls:null,inputTokens:integer(row.inputTokens)?row.inputTokens:null,outputTokens:integer(row.outputTokens)?row.outputTokens:null,simulatedSpentAtoms:atoms(row.spentAtoms)?row.spentAtoms:null,heldAtoms:atoms(row.heldAtoms)?row.heldAtoms:null});
  if(row.status==='PASS'&&!passed)violations.push('INVALID_PASS_EVIDENCE');
 }
 const rows=[...planned.values()],counts=Object.fromEntries(['PASS','FAIL','BLOCKED','NOT_RUN'].map(status=>[status,rows.filter(r=>r.status===status).length]));
 return {version:'cashneuro-offline-acceptance-evidence/1',commit,kind:'synthetic_http',paidCalls:0,actualProviderSpendAtoms:'0',status:counts.PASS===rows.length&&rows.length>0&&!violations.length?'PASS':'INCOMPLETE_OR_FAILED',planned:rows.length,counts,violations,measurements:offlineMeasurements(rows,seen.size),rows};
}
/** Validate the entire report against the immutable public fixture inventory.
 * A caller may not substitute a selected subset or a report from another SHA.
 * This is a structural gate for operator-supplied CI/staging evidence, not an
 * authentication signature, nor an independent-quality certificate. */
export function verifyOfflineAcceptanceEvidence(fixtures,report,commit){
 const fail=()=>{throw Error('ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED');};
 if(!revision.test(commit)||!report||report.version!=='cashneuro-offline-acceptance-evidence/1'||report.kind!=='synthetic_http'||report.commit!==commit||
    report.paidCalls!==0||report.actualProviderSpendAtoms!=='0'||report.status!=='PASS'||!Array.isArray(report.violations)||report.violations.length||!Array.isArray(report.rows))fail();
 const expected=new Map(),turns=new Map();
 for(const f of fixtures){if(!sha.test(f.sha256)||f.corpus!=='public_dev')fail();}
 for(const f of fixtures)for(const s of f.scenarios)for(const [i,t] of s.turns.entries()){
  const name=s.id+'-t'+String(i+1).padStart(2,'0'),key=f.sha256+'/'+name;
  if(expected.has(key))fail();
  turns.set(key,t);expected.set(key,{fixture:f.id,sha256:f.sha256,case:name,links:s.links,variant:s.variant,expectedRoute:t.route,turn:i+1,...(t.calendarOracle?{calendarOracle:t.calendarOracle}:{}),...(f.execution!==undefined?{execution:f.execution}:{}),...(t.proposalOracle?{proposalOracle:t.proposalOracle}:{}),...(t.revisionMutation?{revisionMutation:t.revisionMutation}:{})});
 }
 if(!expected.size||report.planned!==expected.size||report.rows.length!==expected.size||
    report.counts?.PASS!==expected.size||['FAIL','BLOCKED','NOT_RUN'].some(k=>report.counts?.[k]!==0)||Object.keys(report.counts??{}).length!==4)fail();
 for(const row of report.rows){
  const key=row?.sha256+'/'+row?.case,want=expected.get(key);
  if(!want||Object.keys(want).some(k=>JSON.stringify(row[k])!==JSON.stringify(want[k]))||row.status!=='PASS'||row.reason!==null||['execution','calendarOracle','proposalOracle','revisionMutation'].some(k=>!same(row[k],want[k]))||
     !calendarEvidenceMatches(want.calendarOracle,row.calendarAnchor)||
     (want.execution!==undefined?row.isolatedUnchanged!==true:row.isolatedUnchanged!==undefined)||!proposalEvidenceMatches(want.proposalOracle,row.proposalObservation)||!revisionEvidenceMatches(want.revisionMutation,row.mutationObservation)||!Array.isArray(row.failedAssertions)||row.failedAssertions.length||!(row.routeEquivalence===undefined?fixtureRouteMatches(want.expectedRoute,row.actualRoute):verifyServerEquivalence(want.sha256,want.case,want.expectedRoute,row,turns.get(key)))||
     !Object.hasOwn(routeCallCounts,row.actualRoute)||!routeCallCounts[row.actualRoute].includes(row.calls)||
     ![row.ms,row.calls,row.inputTokens,row.outputTokens].every(integer)||!atoms(row.simulatedSpentAtoms)||row.heldAtoms!=='0'||
     row.actualRoute==='server'&&(row.inputTokens!==0||row.outputTokens!==0||row.simulatedSpentAtoms!=='0'))fail();
  expected.delete(key);
 }
 if(expected.size)fail();
 const measured=offlineMeasurements(report.rows,report.rows.length);
 if(!report.measurements||Object.keys(report.measurements).length!==Object.keys(measured).length||Object.keys(measured).some(k=>report.measurements[k]!==measured[k])||['simulatedCalls','simulatedInputTokens','simulatedOutputTokens'].some(k=>!integer(measured[k])))fail();
 return {commit,planned:report.planned,status:'PUBLIC_SYNTHETIC_OFFLINE_PASS',paidCalls:0};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [path,commit,...extra]=process.argv.slice(2);
 if(!path||!commit||extra.length)throw Error('OFFLINE_EVIDENCE_ARGUMENTS');
 const {loadPublicAcceptanceFixtures}=await import('./analyzer-v2-coverage.mjs');
 const result=offlineEvidence(await loadPublicAcceptanceFixtures(),await readFile(path,'utf8'),commit);
 console.log(JSON.stringify(result,null,2));
 if(result.status!=='PASS')process.exitCode=2;
}
