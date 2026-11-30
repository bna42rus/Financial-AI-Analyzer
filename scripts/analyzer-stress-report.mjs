import {readFile,writeFile} from 'node:fs/promises';
import {stressLocalCases,stressPaidCases,stressSignature} from '../apps/api/src/analyzer-next-stress-cases.ts';
import {runDeliveryTurn} from '../apps/api/src/analyzer-next-delivery-pilot.ts';
import {PrototypeSession} from '../packages/analyzer/src/next/workflow.ts';
import {scope,catalog,id} from '../packages/analyzer/test/fixtures/next-finances.ts';

const local=stressLocalCases(),paid=stressPaidCases,all=[...local,...paid];
const coverage=JSON.parse(await readFile(new URL('../docs/architecture/analyzer-v2/coverage.json',import.meta.url),'utf8'));
const covered=new Set(all.map(c=>c.block));
const approved=new Set(coverage.tasks.map(c=>c.id));
if(new Set(all.map(c=>c.id)).size!==all.length||all.some(c=>!c.question||!Object.keys(c.expected).length||c.approved&&!approved.has(c.approved))||
   coverage.groups.some(g=>!covered.has(g.id))||coverage.dialogs.some(d=>!paid.some(c=>c.chain===d.id&&c.requiresModel)))throw Error('STRESS_MANIFEST_INVALID');

const [mode,path,paidPath]=process.argv.slice(2);
const write=(file,data)=>writeFile(file,JSON.stringify(data,null,2)+'\n',{mode:0o600});
const stats={version:'cashneuro-analyzer-stress/1',signature:stressSignature,local:all.filter(c=>!c.requiresModel).length,
 model:paid.filter(c=>c.requiresModel).length,dialogues:new Set(paid.map(c=>c.chain).filter(c=>/^D\d\d$/.test(c))).size,
 catalogBlocks:coverage.groups.length,linkedIds:new Set(all.flatMap(c=>c.approved?[c.approved]:[])).size};

function rows(){
 const plan=[];
 for(const c of all)plan.push({id:c.id,block:c.block,chain:c.chain,approved:c.approved??'',route:c.requiresModel?'MODEL_EXPECTED':'LOCAL_ONLY',
  question:c.question,expectedStatus:c.status,oracle:JSON.stringify(c.expected)});
 const exactApproved=new Set(plan.map(c=>c.approved));
 for(const c of coverage.tasks)if(!exactApproved.has(c.id))plan.push({id:'audit-'+c.id,block:c.group,chain:'',approved:c.id,
  route:'NEEDS_CASE_OR_EVIDENCE',question:c.question,expectedStatus:'NOT_RUN',oracle:c.criterion});
 return plan;
}
function csv(values){
 const columns=['id','block','chain','approved','route','question','expectedStatus','oracle'];
 return '\uFEFF'+[columns.join(';'),...values.map(row=>columns.map(key=>'"'+String(row[key]).replaceAll('"','""')+'"').join(';'))].join('\r\n')+'\r\n';
}
const noModel=Symbol('intent would reach the model');
const model=()=>{throw noModel;};
function journal(){return {receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){throw Error('OFFLINE_PERSIST_DENIED');},
 async reserve(){throw Error('OFFLINE_RESERVE_DENIED');},async settle(){throw Error('OFFLINE_SETTLE_DENIED');}};}
const percentile=(samples,q)=>[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*q)-1]??null;
const brief=(result)=>({status:result.result.status,code:result.answer.notice?.code??result.result.code});
async function offline(){
 const outcomes=[],sessions=new Map(),failed=new Set();
 for(const [index,c] of all.entries()){
  if(c.requiresModel||failed.has(c.chain)){
   outcomes.push({id:c.id,status:c.requiresModel?'WAITS_FOR_MODEL':'SKIPPED'});failed.add(c.chain);continue;
  }
  const session=sessions.get(c.chain)??new PrototypeSession(scope);
  sessions.set(c.chain,session);
  const env={scope,catalog,requestId:id(700000+index),question:c.question,date:'2026-11-25',
   global:{revision:0,filter:{},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1'};
  let result;const started=performance.now();
  try{result=await runDeliveryTurn(c,session,env,model,journal(),async()=>{},'replay_only');}
  catch(error){if(error!==noModel)throw error;}
  const status=!result?'NEEDS_MODEL':result.matches?'PASS':'FAIL';
  outcomes.push({id:c.id,status,ms:Math.round(performance.now()-started),...(result&&status==='FAIL'?brief(result):{})});
  if(status!=='PASS')failed.add(c.chain);
 }
 const counts=Object.fromEntries(['PASS','FAIL','NEEDS_MODEL','SKIPPED','WAITS_FOR_MODEL'].map(status=>[status,outcomes.filter(r=>r.status===status).length]));
 const timings=outcomes.flatMap(c=>c.status==='PASS'?[c.ms]:[]);
 return {stats,counts,latency:{p50Ms:percentile(timings,.5),p95Ms:percentile(timings,.95)},paidCalls:0,outcomes};
}

if(mode==='--list'&&path&&!paidPath){
 await writeFile(path,csv(rows()),{mode:0o600});console.log('QUESTION_LIST '+JSON.stringify({...stats,rows:rows().length}));
}else if(mode==='--offline'&&path&&!paidPath){
 const report=await offline();await write(path,report);
 console.log('OFFLINE '+JSON.stringify({...report.counts,...report.latency}));
 for(const c of report.outcomes.filter(c=>['FAIL','NEEDS_MODEL'].includes(c.status)).slice(0,25))console.log('OFFLINE_CASE '+JSON.stringify(c));
}else if(mode==='--summary'&&path&&paidPath){
 const actual=new Map();
 const byId=new Map(paid.map(c=>[c.id,c]));
 const lines=(await readFile(paidPath,'utf8')).split('\n');
 for(const line of lines){
  if(!line.startsWith('DELIVERY_RESULT '))continue;
  const row=JSON.parse(line.slice('DELIVERY_RESULT '.length)),expected=byId.get(row.id);
  if(!expected||actual.has(row.id)||row.block!==expected.block||row.modelRequired!==expected.requiresModel||
     !['PASS','FAIL','SKIPPED','BUDGET_BLOCKED'].includes(row.status))throw Error('STRESS_LOG_INVALID');
  actual.set(row.id,row);
 }
 const results=paid.map(c=>actual.get(c.id)??{id:c.id,block:c.block,modelRequired:c.requiresModel,status:'NOT_RUN'});
 function summarize(measured){
  const done=measured.filter(c=>c.status==='PASS'||c.status==='FAIL'),fresh=done.filter(c=>c.newCalls>0);
  const raw=measured.reduce((n,c)=>n+BigInt(c.newCostAtoms??'0'),0n);
  const rub=(raw/1000000000n)+'.'+String(raw%1000000000n).padStart(9,'0');
  return {total:measured.length,pass:done.filter(c=>c.status==='PASS').length,fail:done.filter(c=>c.status==='FAIL').length,
   blocked:measured.filter(c=>c.status==='BUDGET_BLOCKED').length,skipped:measured.filter(c=>c.status==='SKIPPED').length,
   notRun:measured.filter(c=>c.status==='NOT_RUN').length,
   calls:measured.reduce((n,c)=>n+(c.newCalls??0),0),replayed:done.filter(c=>c.replayed&&!c.newCalls).length,
   p50Ms:percentile(fresh.map(c=>c.ms),.5),p95Ms:percentile(fresh.map(c=>c.ms),.95),
   understandP95Ms:percentile(fresh.flatMap(c=>c.understandMs==null?[]:[c.understandMs]),.95),
   reviewP95Ms:percentile(fresh.flatMap(c=>c.reviewMs==null?[]:[c.reviewMs]),.95),runRub:rub};
 }
 const ledger=lines.findLast(line=>line.startsWith('RESULT '))??null;
 const summary={...stats,ledger,model:summarize(results.filter(c=>c.modelRequired)),seeds:summarize(results.filter(c=>!c.modelRequired)),
  blocks:Object.fromEntries([...new Set(results.map(c=>c.block))].map(block=>[block,summarize(results.filter(c=>c.block===block))]))};
 await write(path,{...summary,results});
 console.log('STRESS_MODEL '+JSON.stringify(summary.model));
 console.log('STRESS_SEEDS '+JSON.stringify(summary.seeds));
 for(const [block,r] of Object.entries(summary.blocks))console.log('STRESS_BLOCK '+block+' '+JSON.stringify({pass:r.pass,fail:r.fail,blocked:r.blocked,skipped:r.skipped,notRun:r.notRun,calls:r.calls,p95Ms:r.p95Ms,runRub:r.runRub}));
}else throw Error('STRESS_REPORT_ARGUMENTS');
