/** Supplemental diagnostics, deliberately separate from the official grader.
 * Use only public frozen archive bytes and the existing Chromium harnesses. */
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {isDeepStrictEqual as same} from 'node:util';
import {localRecognitionPostgres,withPinned10AInputs} from './run-recognition-public-10a.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=/^[a-f0-9]{40}$/u, fail=reason=>{throw Error('PUBLIC_SAVED_VIEW_'+reason);};
const fixture='docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json';
const pinned='716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9';
const mode=/^--(cash=(baseline|conversational|structural|boundary)|loan-boundary)$/u;
const git=(...args)=>execFileSync('git',['--no-optional-locks','-C',root,...args],{encoding:'utf8'}).trim();
const target=()=>{if(git('status','--porcelain','--untracked-files=normal'))fail('CLEAN_TARGET_REQUIRED');return {commit:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}')};};
const hash=b=>createHash('sha256').update(b).digest('hex');
export function parsePublicSavedViewArguments(args){
 const [p,path,q,commit,selector]=args,match=mode.exec(selector??'');
 if(args.length!==5||p!=='--package'||q!=='--sha'||!isAbsolute(path??'')||!sha.test(commit??'')||!match)fail('USAGE');
 return {path,commit,variant:match[2]??null};
}
export function checkPublicSavedViewReport(report,expected,owner){
 const {caseId,turns}=expected,loan=owner==='loan',observed=loan?1:3;
 const commit=report?.target?.commit??report?.commit,tree=report?.target?.tree??report?.tree;
 const variant=loan?'cashneuro-public-loan-chart-diagnostic/1':'cashneuro-manual-cash-three-turn-browser-diagnostic/1';
 if(report?.version!==variant||report.admission!=='BLOCKED'||report.paidCalls!==0||report.caseId!==caseId||
   report.originalFixtureSha256!==pinned||report.actualTurns!==observed||commit!==expected.commit||tree!==expected.tree||
   !Array.isArray(report.originalChecks)||report.originalChecks.length!==observed)fail('UNATTESTED');
 const originalChecks=report.originalChecks.map((result,i)=>{
  const checked=turns[i].checks.map(c=>c.id);
  if(result?.turn!==i+1||result?.scope!=='VISIBLE_ASSERTIONS_ONLY'||!same(result.visibleAssertionIds,checked)||
   new Set(checked).size!==checked.length||loan&&(!Array.isArray(result.mismatches)||!result.mismatches.length||
    new Set(result.mismatches).size!==result.mismatches.length||result.mismatches.some(id=>!checked.includes(id))))fail('ORIGINAL_ASSERTIONS_SUBSTITUTED');
  return {turn:i+1,visibleAssertionIds:checked,visibleMismatches:loan?result.mismatches:[],officialGrade:'NOT_RUN'};
 });
 if(loan){
  if(report.scope!=='original_first_turn_cadence_only'||report.grade!=='NOT_RUN'||report.formal10A!==false||report.formal10B!==false||
     report.noDeployment!==true||!same(report.followUps,[{turn:2,status:'NOT_RUN',reason:'FROZEN_DIALOGUE_HAS_NO_RATE_CADENCE_CONFIRMATION'}]))
   fail('UNATTESTED');
 }else{
  const w=report.savedWitnesses,expectedViews=['cash_shortage_days','cash_minimum_opening'];
  if(report.scope!=='single_original_manual_cash_dialogue'||report.followUpExecution!=='planless_verified_projection_only'||
   report.presentation!=='NOT_RUN'||report.readerOnlyReplay!==true||report.derivedChildrenStoreNoNativeAnswer!==true||
   report.formerAnswersSuppressed!==true||report.otherActiveActorDenied!==true||report.authorizedCurrentReloads!==3||
   report.oldChecks!==turns.reduce((n,t)=>n+t.checks.length,0)||!Array.isArray(w)||w.length!==2||
   w.some((row,i)=>!same(row,{view:expectedViews[i],currentScopedChild:true,nativeParentReopened:true,predecessorReopened:true,
    sameNativeCalculation:true,childRedactedAtRest:true,noNewExecutionStages:true,noProviderRows:true,financialOracle:'NOT_RUN',
    independence:'ADDITIVE_DIAGNOSTIC_ONLY'})))fail('UNATTESTED');
 }
 return {version:'cashneuro-public-saved-view-supplement/1',target:{commit,tree},caseId,
  specifiedOriginalTurns:turns.length,originalTurnsObserved:observed,
  verification:loan?'ORIGINAL_RATE_CONFIRMATION_REQUIRED_NO_CHART_OBSERVED':'SIGNED_PARENT_REOPENED_IN_BROWSER_NO_NEW_CALCULATION',
  savedViewsObserved:loan?0:2,originalChecks,followUps:loan?report.followUps:[],
  independentClosed10B:'NOT_ACCESSED',official10A:'NOT_GRADED',admission:'BLOCKED',paidCalls:0,noDeployment:true};
}
function run(args){
 const {path,commit,variant}=parsePublicSavedViewArguments(args),exact=target();
 if(commit!==exact.commit||!localRecognitionPostgres(process.env.SECURITY_TEST_DATABASE_URL))fail('LOCAL_EXACT_TARGET_REQUIRED');
 return withPinned10AInputs(path,(publicDir,privateDir)=>{
  const bytes=readFileSync(join(publicDir,'legacy',fixture));
  if(hash(bytes)!==pinned||hash(readFileSync(join(root,fixture)))!==pinned)fail('ORIGINAL_FIXTURE_CHANGED');
  const source=JSON.parse(bytes),id=variant?'cash-plan-and-shortage-'+variant:'loan-monthly-graph-boundary';
  const archived=source.scenarios.filter(s=>s.id===id);
  if(archived.length!==1||source.corpus!=='public_dev'||source.dataSet!=='empty_workspace'||
    archived[0].turns.length!==(variant?3:2))fail('ORIGINAL_FIXTURE_CHANGED');
  const expected={...exact,caseId:source.id+'/'+id,turns:archived[0].turns},cache=join(privateDir,'browser');
  mkdirSync(cache,{mode:0o700});
  const argv=variant?['test/run-recognition-cash-two-turn-browser-diagnostic.ts',cache,'--three-turn='+variant]:
   ['test/run-recognition-loan-chart-browser-diagnostic.ts','--public-boundary'];
  const child=spawnSync(process.execPath,['--import','tsx',...argv],{cwd:join(root,'apps/api'),encoding:'utf8',stdio:['ignore','pipe','pipe'],
   timeout:240000,maxBuffer:160000});
  if(child.status!==0)fail('AUTHENTIC_BROWSER_UNAVAILABLE');
  if(!same(target(),exact))fail('TARGET_CHANGED');
  return checkPublicSavedViewReport(JSON.parse(child.stdout),expected,variant?'cash':'loan');
 });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2));process.exitCode=2;}
 catch(e){console.error(JSON.stringify({version:'cashneuro-public-saved-view-supplement/1',admission:'BLOCKED',
  reason:/^PUBLIC_SAVED_VIEW_[A-Z_]+$/u.test(e?.message)?e.message:'PUBLIC_SAVED_VIEW_DIAGNOSTIC_UNAVAILABLE'}));process.exitCode=2;}
}
