import {readFile,writeFile} from 'node:fs/promises';
import {loadFullPool} from './analyzer-full-pool.mjs';
import {deliveryCases} from '../apps/api/src/analyzer-next-delivery-pilot.ts';

const [logFile,localFile,reportFile]=process.argv.slice(2);
if(!logFile||!localFile||!reportFile||process.argv.length!==5)throw Error('DELIVERY_SUMMARY_ARGUMENTS');
const [log,scopeChecks,pool]=await Promise.all([readFile(logFile,'utf8'),readFile(localFile,'utf8').then(JSON.parse),loadFullPool()]);
const outcomes=new Map(),casesById=new Map(deliveryCases.map(c=>[c.id,c]));
for(const line of log.split('\n')){
 if(!line.startsWith('DELIVERY_RESULT '))continue;
 const row=JSON.parse(line.slice('DELIVERY_RESULT '.length)),expected=casesById.get(row.id);
 if(!expected||row.block!==expected.block||row.approved!==expected.approved||!['PASS','FAIL'].includes(row.status)||outcomes.has(row.id))throw Error('DELIVERY_SUMMARY_INVALID_CASE');
 outcomes.set(row.id,row);
}
const cases=deliveryCases.map(c=>outcomes.get(c.id)??{id:c.id,block:c.block,approved:c.approved,status:'NOT_RUN'});
const resultsByApproved=new Map(cases.filter(c=>c.approved).map(c=>[c.approved,c]));
const local=new Map(scopeChecks.measurements.map(row=>[row.id,row]));
const catalog=pool.cases.map(c=>{
 const sample=resultsByApproved.get(c.id),scope=local.get(c.id);
 return {id:c.id,source:c.source,question:c.question,criterion:c.criterion,
  status:sample?.status==='PASS'?'SAMPLE_PASS':sample?.status==='FAIL'?'SAMPLE_FAIL':scope?.status??'NOT_RUN',
  sampleId:sample?.id,reason:scope?.reason};
});
const costs=atoms=>String(atoms/1000000000n)+'.'+String(atoms%1000000000n).padStart(9,'0');
const blocks=[...new Set(cases.map(c=>c.block))].map(block=>{
 const rows=cases.filter(c=>c.block===block),measured=rows.filter(r=>r.status!=='NOT_RUN');
 const byLatency=measured.map(r=>r.ms).sort((a,b)=>a-b);
 const stats={block,passed:rows.filter(r=>r.status==='PASS').length,failed:rows.filter(r=>r.status==='FAIL').length,
  notRun:rows.length-measured.length,recordedCalls:measured.reduce((n,r)=>n+r.calls,0),
  p50Ms:byLatency[Math.ceil(byLatency.length/2)-1]??null,p95Ms:byLatency[Math.ceil(byLatency.length*.95)-1]??null,
  newCostRub:costs(measured.reduce((n,r)=>n+BigInt(r.newCostAtoms),0n))};
 console.log(`BLOCK ${block} ${stats.passed}/${rows.length}; fail=${stats.failed}; not_run=${stats.notRun}; p50=${stats.p50Ms??'-'}ms; p95=${stats.p95Ms??'-'}ms; calls=${stats.recordedCalls}; new_cost=${stats.newCostRub} RUB`);
 return stats;
});
const coverage={total:catalog.length,samplePass:catalog.filter(c=>c.status==='SAMPLE_PASS').length,
 sampleFail:catalog.filter(c=>c.status==='SAMPLE_FAIL').length,localScopePass:scopeChecks.counts.OFFLINE_SCOPE_PASS,
 localScopeFail:scopeChecks.counts.OFFLINE_SCOPE_FAIL,notRun:catalog.filter(c=>c.status==='NOT_RUN').length};
console.log(`CATALOG ${coverage.total}; sample_pass=${coverage.samplePass}; sample_fail=${coverage.sampleFail}; scope_pass=${coverage.localScopePass}; scope_fail=${coverage.localScopeFail}; not_run=${coverage.notRun}`);
await writeFile(reportFile,JSON.stringify({version:'cashneuro-analyzer-delivery/1',blocks,coverage,cases,catalog},null,2)+'\n',{mode:0o600,flag:'wx'});
