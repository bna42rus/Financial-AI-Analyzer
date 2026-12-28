/** Local, repeatable, synthetic only. No staging SSH or provider credentials. */
import {readFile,mkdtemp,writeFile,chmod} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../',import.meta.url));
const file=await readFile(join(root,'docs/architecture/analyzer-v2/financial-agent/acceptance-v1.json')),manifest=JSON.parse(file);
const manifestSha256=createHash('sha256').update(file).digest('hex');
const mode=process.argv.slice(2);if(mode.length!==1||!['--plan','--local','--native-local'].includes(mode[0]))throw Error('Use --plan or --local (never sends paid requests)');
const meta={version:'cashneuro-financial-agent-qa/1',sha:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),dirty:!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),manifestSha256,corpus:manifest.corpus.map(x=>x.id),mode:mode[0],formalAcceptance:false,liveProviderCallsAdded:0};
console.log(JSON.stringify(meta));if(mode[0]==='--plan')process.exit(0);
const url=new URL(process.env.SECURITY_TEST_DATABASE_URL??'https://invalid/');
if(!['postgresql:','postgres:'].includes(url.protocol)||!['127.0.0.1','localhost'].includes(url.hostname)||url.pathname!=='/postgres'||url.search||
 process.env.CASHNEURO_DISPOSABLE_AGENT_TEST_CLUSTER!=='1')throw Error('An isolated disposable local PostgreSQL 18 is required. Never point tests at a running staging or user database.');
const dir=await mkdtemp(join(tmpdir(),'cashneuro-agent-qa-'));await chmod(dir,0o700);
const env={...process.env,CASHNEURO_SYNTHETIC_AGENT_REPORT:join(dir,'turns.jsonl')};
// Transport for all agent scenarios is an in-test function; no external credentials used.
for(const k of Object.keys(env))if(/(?:CLOUDRU|CLOUD_RU|YANDEX|FOUNDATION_|OPENAI_|FINANCIAL_AGENT_WEB)/u.test(k))delete env[k];
const groups=[
 ['native-operator',root,['-IB','tools/financial-agent-native/test_campaign.py'],'python3'],
 ['contracts',root,['--test','packages/analyzer/test/financial-agent-contract.test.ts','packages/analyzer/test/financial-agent-loop.test.ts','packages/analyzer/test/condition-coverage.test.ts','packages/analyzer/test/calculators.test.ts','packages/analyzer/test/next-goal-budget.test.ts','packages/analyzer/test/next-goal-mortgage.test.ts']],
 ['sources',join(root,'apps/api'),['--import','tsx','--test','test/financial-agent-web.test.ts','test/financial-sources.test.ts']],
 ['http-browser',join(root,'apps/api'),['--import','tsx','--test','--test-concurrency=1','--test-name-pattern='+manifest.integrationTestPattern,'test/analyzer-next-http.test.ts']],
 ['shared-accounting',join(root,'apps/api'),['--import','tsx','--test','--test-concurrency=1','test/analyzer-cost.test.ts','test/analyzer-dispatch-admission.test.ts','test/analyzer-statement-dependencies-postgres.test.ts']],
];
const chosen=mode[0]==='--native-local'?[groups[0],['native-http',join(root,'apps/api'),['--import','tsx','--test','--test-concurrency=1','--test-name-pattern=^N: ','test/analyzer-next-http.test.ts']]]:groups;
const results=[];for(const [id,cwd,args,bin=process.execPath] of chosen){const start=Date.now(),child=spawn(bin,args,{cwd,env,stdio:['ignore','pipe','pipe']});let log='';
 for(const stream of [child.stdout,child.stderr])stream.on('data',c=>{log+=c.toString();});
 const exit=await new Promise((ok,no)=>{child.on('error',no);child.on('close',(code,signal)=>ok({code,signal}));});
 const py=bin==='python3',pyCount=Number(/Ran (\d+) tests?/u.exec(log)?.[1]??0),valid=exit.code===0&&(py?pyCount>0&&/^OK$/mu.test(log):/(?:#|ℹ) pass [1-9]\d*/u.test(log)&&/(?:#|ℹ) fail 0\b/u.test(log));
 const row={id,pass:py?(valid?pyCount:0):Number(/(?:#|ℹ) pass (\d+)/u.exec(log)?.[1]??0),fail:Number(/(?:#|ℹ) fail (\d+)/u.exec(log)?.[1]??0),status:valid?'PASS':'FAIL',milliseconds:Date.now()-start,...exit};results.push(row);
 await writeFile(join(dir,id+'.log'),log,{mode:0o600});console.log(JSON.stringify(row));
}
const final={...meta,results,status:results.every(x=>x.status==='PASS')?'LOCAL_PASS':'LOCAL_FAIL',unproven:['live_provider','live_source_availability','independent_holdout','operator_rollout'],reportDirectory:dir};
await writeFile(join(dir,'report.json'),JSON.stringify(final,null,2),{mode:0o600});console.log(JSON.stringify(final));process.exitCode=final.status==='LOCAL_PASS'?0:1;
