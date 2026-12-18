/** Public synthetic fixtures only. Does not read the independent corpus, claim
 * full 10A/10B acceptance or contact a model. Run from apps/api with --import tsx. */
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {run} from 'node:test';
import {beginCoverage} from './analyzer-recognition-release-accounting.ts';
import {recognitionWire} from '../apps/api/src/analyzer-recognition-wire.ts';

const repo=fileURLToPath(new URL('../',import.meta.url)), api=resolve(repo,'apps/api'), tests=join(api,'test');
const manifest=JSON.parse(readFileSync(join(repo,'packages/analyzer/contracts/recognition/implementation-manifest.json'),'utf8'));
const git=(...args)=>execFileSync('git',['-C',repo,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
function checkout(){
 if(git('status','--porcelain','--untracked-files=normal'))throw Error('CLEAN_CHECKOUT_REQUIRED');
 return {commit:git('rev-parse','--verify','HEAD^{commit}'),tree:git('rev-parse','--verify','HEAD^{tree}')};
}
export function suiteVerdict(summary){
 const c=summary?.counts;
 return Boolean(summary?.success && c && Number.isSafeInteger(c.tests) && c.tests>0 && c.tests===c.passed &&
  [c.failed,c.cancelled,c.skipped,c.todo].every(v=>v===0));
}
const countFields=['tests','passed','failed','skipped','todo','cancelled'];
// tsx can report generated line 7/8 for dozens of real test declarations.
// Exact source literals let us locate the authored declaration without
// exposing the event title, exception, response, path or test input.
function publicDeclarationLines(files){
 const result=new Map();
 for(const file of files){
  const found=new Map(),lines=readFileSync(file,'utf8').split(/\r?\n/u);
  for(const [i,line] of lines.entries()){
   const name=/^\s*test\((['"])([^'"\\]{1,250})\1\s*,/u.exec(line)?.[2];
   if(name)found.set(name,found.has(name)?null:i+1);
  }
  result.set(file, found);
 }
 return result;
}
export function safeFailureContext(phase,summary,failedCases,files,declarations=new Map()){
 if(!['local_modules','authenticated_http_pg'].includes(phase))throw Error('INVALID_SUITE_PHASE');
 const allow=new Map(files.map(file=>[file,file.split('/').at(-1)]).filter(([,name])=>/^analyzer-recognition-[a-z0-9-]+\.test\.ts$/u.test(name)));
 const wrong=new Set();
 for(const event of failedCases){
  const name=allow.get(event?.file), sourceLine=declarations.get(event?.file)?.get(event?.name),line=sourceLine??event?.line;
  if(name&&Number.isSafeInteger(line)&&line>0)wrong.add(name+':'+line);
 }
 return {code:'PUBLIC_OFFLINE_SUITE_FAILED',phase,
  counts:Object.fromEntries(countFields.map(key=>{const n=summary?.counts?.[key];return [key,Number.isSafeInteger(n)&&n>=0?n:null];})),
  publicTestLocations:[...wrong].sort()};
}
class FailedPublicSuite extends Error{
 constructor(details){super('PUBLIC_OFFLINE_SUITE_FAILED');this.details=details;}
}
async function suite(files,isolation,phase){
 if(!files.length)throw Error('TEST_SUITE_MISSING');
 let summary;
 const failures=[];
 for await(const event of run({files,concurrency:1,isolation})){
  if(event.type==='test:summary'&&!event.data.file)summary=event.data;
  if(event.type==='test:fail'&&failures.length<100)failures.push({file:event.data.file,line:event.data.line,name:event.data.name});
 }
 if(!suiteVerdict(summary))throw new FailedPublicSuite(safeFailureContext(phase,summary,failures,files,publicDeclarationLines(files)));
 // Emit only quantities; no transient data, private output, paths or stack traces.
 return {suites:files.length,testsPassed:summary.counts.passed};
}
export async function collectReport(options){
 const target=checkout(), bin=beginCoverage();
 try{
  let localModules=null,authenticatedHttpPostgres=null;
  if(options.run){
   if(process.cwd()!==api)throw Error('RUN_FROM_API');
   const url=new URL(process.env.SECURITY_TEST_DATABASE_URL??'http://invalid/');
   if(!['postgresql:','postgres:'].includes(url.protocol)||!['localhost','127.0.0.1'].includes(url.hostname))
    throw Error('LOCAL_DISPOSABLE_PG18_REQUIRED');
   const unit=readdirSync(tests).filter(s=>/^analyzer-recognition-[a-z0-9-]+\.test\.ts$/u.test(s)&&!s.includes('postgres')).sort().map(f=>join(tests,f));
   localModules=await suite(unit,'process','local_modules');
   authenticatedHttpPostgres=await suite([join(tests,'analyzer-recognition-http-postgres.test.ts')],'none','authenticated_http_pg');
  }
  const after=checkout();
  if(after.commit!==target.commit||after.tree!==target.tree)throw Error('CHECKOUT_CHANGED');
  const measurement=bin.finish();
  if(options.run&&!measurement.visible.local.compiled.length)throw Error('NO_AUTHENTICATED_HTTP_WITNESS');
  return {version:'cashneuro-recognition-public-coverage/1',target,registryHash:recognitionWire.registryHash,
   activeContract:{semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,promptHash:recognitionWire.promptHash,
    registryVersion:recognitionWire.registry.version,bytePolicy:recognitionWire.bytePolicy.version},
   declaredModelOperations:manifest.modelOperationCount,declaredModelSignatures:manifest.modelExposedSignatures,
   run:options.run?'PUBLIC_OFFLINE_FIXTURE':'INVENTORY_ONLY',localModules,authenticatedHttpPostgres,...measurement,
   offlineAdmission:'BLOCKED',stage10A:'NOT_GRADED',stage10B:'NOT_GRADED',live:'NOT_RUN',
   stage10Gates:manifest.stage10Gates.map(gate=>({gate,status:'NOT_ATTESTED_BY_THIS_CHECK'})),
   blockers:[...(measurement.visible.local.notObservedExactVisible.length?['PUBLIC_VISIBLE_REGISTRY_REACHABILITY_INCOMPLETE']:[]),
    'C04_TO_C10_END_TO_END_OBLIGATIONS_NOT_GRADED','10A_REFERENCE_REGRESSION_NOT_GRADED','10B_INDEPENDENT_ACCEPTANCE_NOT_GRADED']};
 }catch(error){try{bin.finish();}catch{} throw error;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args.length!==1||!['--inventory','--run','--check'].includes(args[0]))throw Error('INVALID_ARGUMENTS');
  const report=await collectReport({run:args[0]!=='--inventory'});
  console.log(JSON.stringify(report,null,2));
  if(args[0]==='--check'&&report.offlineAdmission!=='READY')process.exitCode=2;
 }catch(error){
  // Never publish arbitrary exception text (may contain URLs or financial data).
  const allowed=['CLEAN_CHECKOUT_REQUIRED','CHECKOUT_CHANGED','RUN_FROM_API','LOCAL_DISPOSABLE_PG18_REQUIRED','PUBLIC_OFFLINE_SUITE_FAILED',
   'TEST_SUITE_MISSING','NO_AUTHENTICATED_HTTP_WITNESS','INVALID_ARGUMENTS','RECOGNITION_RELEASE_COVERAGE_INVALID'];
  console.error(error instanceof FailedPublicSuite ? JSON.stringify(error.details) :
   allowed.includes(error?.message)?error.message:'PUBLIC_OFFLINE_COVERAGE_FAILED');process.exitCode=2;
 }
}
