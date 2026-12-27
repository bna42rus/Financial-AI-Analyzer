/** Normal authenticated Staging HTTP calls; uses the existing server cost cap.
 * No SQL, financial writes, arbitrary URLs, automatic retries or secret output. */
import {randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync,readSync,writeSync} from 'node:fs';
import {readAcceptanceBytes,readAcceptanceFixtureInput} from './analyzer-acceptance-input.ts';
import {deepSeekStrongPilotProfile,acceptanceBatchMode} from '../packages/analyzer/src/cloud-model-prices.ts';
import {rubAmount,tokenCost,tokenPrice} from '../packages/analyzer/src/cost.ts';
import {extendedCases,focusedCases,efficiencyCases,catalogueA14toA19Cases,catalogueA20toA24Cases,routingCases,routingCanaryCases,routingRecoveryCases,checkCanaryPath} from './analyzer-live-cases.ts';
import type {LiveCase,RoutingCase,RoutingCanaryCase} from './analyzer-live-cases.ts';
import {novelCases} from './analyzer-live-novel-cases.ts';
import {makeTestChatRoom,resumeFailedTestCases,resumeTestChats} from './analyzer-live-chat-slots.ts';
import {inspectRoutingWorkspace,verifyRoutingSession,verifyActiveRoutingSession,assertUnchangedRoutingWorkspace} from './analyzer-routing-preflight.ts';
import {calculatorRublesMinor} from '../packages/analyzer/src/calculators.ts';
import {knownRoutingResponseFailure,routingLedgerSafe,routingResumeResults,selectRoutingCases,stopsRoutingRun} from './analyzer-routing-selection.ts';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
import {createAcceptancePacer} from './analyzer-acceptance-pacing.ts';
import {summarizeAnalyzerRun,accountProjectPeriodCost} from './analyzer-run-metrics.ts';
import type {RouteSample} from './analyzer-run-metrics.ts';
import {acceptanceFixtureCases,evaluateFixtureTurn,observedAcceptanceRoute,weakOnlyRouteMatches,routeObservationSummary,selectAcceptanceScenarios,acceptanceReleaseEvidence,assertLiveAcceptanceFixture,assertRegisteredPublicAcceptanceFixture,acceptanceValueAt} from './analyzer-acceptance-fixture.ts';
import type {FixtureLiveCase} from './analyzer-acceptance-fixture.ts';
import {acceptanceClockDay} from './analyzer-calendar-oracle.ts';
import {verifyOfflineAcceptanceEvidence} from './analyzer-offline-evidence.mjs';
import {loadPublicAcceptanceFixtures} from './analyzer-v2-coverage.mjs';
import {openAcceptanceJournal} from './analyzer-acceptance-journal.ts';
import {acceptanceQuestionHash,parseStagingAcceptancePermit} from '../packages/analyzer/src/staging-acceptance-authorization.ts';
const extended=process.argv.includes('--extended'),focused=process.argv.includes('--focused'),efficiency=process.argv.includes('--efficiency'),catalogue=process.argv.includes('--a14-a19');
const finalCatalogue=process.argv.includes('--a20-a24'), catalogueSuite=catalogue||finalCatalogue;
const novelRetest=process.argv.includes('--novel-retest');
const novel=process.argv.includes('--novel')||novelRetest;
const canary=process.argv.includes('--routing-canary');
const comparison=process.argv.includes('--routing');
if(canary&&comparison)throw Error('ONE_SUITE_REQUIRED');
const routing=canary||comparison;
const preflightOnly=process.argv.includes('--preflight-only');
if(preflightOnly&&!routing)throw Error('ROUTING_SELECTOR_INVALID');
function option(name:string){
 const args=process.argv.slice(2).filter(arg=>arg.startsWith(name+'='));
 if(args.length>1||args.length&&!routing)throw Error('ROUTING_SELECTOR_INVALID');
 return args[0]?.slice(name.length+1);
}
const names=option('--cases')?.split(','),group=option('--group'),resume=option('--resume-results');
const fixtureFile=option('--acceptance-fixture'),scenarioIds=option('--acceptance-scenarios')?.split(','),offlineFile=option('--acceptance-offline-evidence');
const journalDir=option('--acceptance-journal-dir');
const permitPath=option('--acceptance-authorization');
if(offlineFile&&!fixtureFile)throw Error('ACCEPTANCE_FIXTURE_SELECTOR_INVALID');
if(scenarioIds&&!fixtureFile)throw Error('ACCEPTANCE_SCENARIO_SELECTION_INVALID');
if(fixtureFile&&(!canary||names||group||resume))throw Error('ACCEPTANCE_FIXTURE_SELECTOR_INVALID');
const acceptanceFixture=fixtureFile?selectAcceptanceScenarios(readAcceptanceFixtureInput(fixtureFile,{sourceRoot:process.env.CASHNEURO_ACCEPTANCE_SOURCE_ROOT}),scenarioIds):null;
if(acceptanceFixture){
 assertLiveAcceptanceFixture(acceptanceFixture);
 if(acceptanceFixture.corpus==='public_dev')assertRegisteredPublicAcceptanceFixture(acceptanceFixture,await loadPublicAcceptanceFixtures());
}
const isolatedPermit=permitPath?parseStagingAcceptancePermit(JSON.parse(
 readAcceptanceBytes(permitPath,16384,'STAGING_ACCEPTANCE_AUTHORIZATION_DENIED').text)):null;
const approvedRequests=new Map<string,string>();
if(isolatedPermit){
 if(!acceptanceFixture||isolatedPermit.dataset!==acceptanceFixture.dataSet)
  throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
 const turns=acceptanceFixture.scenarios.flatMap(s=>s.turns.map((t,i)=>({name:s.id+'-t'+String(i+1).padStart(2,'0'),text:t.text})));
 if(turns.length!==isolatedPermit.requests.length)throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
 for(const [index,turn] of turns.entries()){
  const request=isolatedPermit.requests[index]!;
  if(request.questionSha256!==acceptanceQuestionHash(turn.text))throw Error('STAGING_ACCEPTANCE_AUTHORIZATION_DENIED');
  approvedRequests.set(turn.name,request.id);
 }
}
const releaseEvidence=acceptanceFixture?acceptanceReleaseEvidence(process.env.CASHNEURO_ACCEPTANCE_RUNNER_SHA,process.env.CASHNEURO_ACCEPTANCE_ACTIVE_SHA):null;
if(journalDir&&(!acceptanceFixture||preflightOnly))throw Error('ACCEPTANCE_JOURNAL_SCOPE_INVALID');
if(acceptanceFixture&&!preflightOnly&&(!journalDir||!releaseEvidence||!offlineFile||!process.env.CASHNEURO_ACCEPTANCE_SOURCE_ROOT))
 throw Error('ACCEPTANCE_JOURNAL_AND_EXACT_RELEASE_REQUIRED');
let offlineEvidenceSha:string|null=null;
if(acceptanceFixture&&releaseEvidence){
 if(!preflightOnly&&!offlineFile)throw Error('ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED');
 if(offlineFile){
  const evidence=readAcceptanceBytes(offlineFile,16_000_000,'ACCEPTANCE_OFFLINE_EVIDENCE_REQUIRED');
  verifyOfflineAcceptanceEvidence(await loadPublicAcceptanceFixtures(),JSON.parse(evidence.text),releaseEvidence.runnerSha);
  offlineEvidenceSha=createHash('sha256').update(evidence.bytes).digest('hex');
 }
}
if(names?.some(name=>!/^[a-z0-9-]{1,80}$/u.test(name))||group&&!['server','weak','strong','recovery'].includes(group)||
   group==='recovery'&&!canary)throw Error('ROUTING_SELECTOR_INVALID');
const testChatLog=process.env.CASHNEURO_CONFIRMED_TEST_CHAT_LOG;
const resumeRequest=process.env.CASHNEURO_RETEST_REQUEST, resumeChat=process.env.CASHNEURO_RETEST_CHAT;
const failedLog=process.env.CASHNEURO_RETEST_RESULT_LOG;
if(testChatLog&&!novelRetest)throw Error('TEST_CHAT_REMOVAL_SCOPE_INVALID');
if((resumeRequest||resumeChat)&&(!novelRetest||testChatLog||!resumeRequest||!resumeChat))throw Error('RETEST_RESUME_SCOPE_INVALID');
if(failedLog&&(!novelRetest||testChatLog||resumeRequest||resumeChat))throw Error('RETEST_TARGET_SCOPE_INVALID');
const useStdin=process.argv.includes('--credentials-stdin');
const routingAccount=process.env.CASHNEURO_ROUTING_ACCOUNT;
if(routing!==Boolean(routingAccount)||routing&&!useStdin)throw Error('ROUTING_ACCOUNT_SCOPE_INVALID');
const localOnly=focused||catalogueSuite||!!failedLog;
if([extended,focused,efficiency,catalogue,finalCatalogue,novel,routing].filter(Boolean).length>1)throw Error('ONE_SUITE_REQUIRED');
const liveMode=process.argv.slice(2).filter(v=>!['--extended','--focused','--efficiency','--a14-a19','--a20-a24','--novel','--novel-retest','--credentials-stdin','--routing','--routing-canary','--preflight-only'].includes(v)&&!['--cases=','--group=','--resume-results=','--acceptance-fixture=','--acceptance-scenarios=','--acceptance-offline-evidence=','--acceptance-journal-dir=','--acceptance-authorization='].some(prefix=>v.startsWith(prefix))).join(' ');
const serverCap=isolatedPermit?(liveMode==='--live --within-approved-batch'?(
 (BigInt(isolatedPermit.quoteAtoms)/1000000000n)+'.'+(BigInt(isolatedPermit.quoteAtoms)%1000000000n).toString().padStart(9,'0')
):undefined):/^--live --within-server-cap-rub=(100|150)$/.exec(liveMode)?.[1];
if(!serverCap)throw Error('Use the authorized live wrapper');
const stopRub=process.env.CASHNEURO_SMOKE_STOP_RUB??(acceptanceFixture?serverCap:'5'),stopAtoms=rubAmount(stopRub);
if(stopAtoms<=0n||stopAtoms>rubAmount(serverCap))throw Error('RUN_STOP_INVALID');
const credentials=useStdin?readFileSync(0,'utf8').split('\0'):null;
if(credentials&&(credentials.length!==3||credentials[2]!==''))throw Error('LOGIN_INPUT_INVALID');
const email=credentials?.[0]??process.env.CASHNEURO_SMOKE_EMAIL;
const password=credentials?.[1]??process.env.CASHNEURO_SMOKE_PASSWORD;
credentials?.fill('');
delete process.env.CASHNEURO_SMOKE_EMAIL;delete process.env.CASHNEURO_SMOKE_PASSWORD;
if(!email||!password)throw Error('LOGIN_REQUIRED');
if(routingAccount&&email.toLowerCase()!==routingAccount.toLowerCase())throw Error('ROUTING_ACCOUNT_MISMATCH');
const origin='https://test.cashneuro.ru',base='http://127.0.0.1:3000',cookies=new Map<string,string>();
const pace=createAcceptancePacer(()=>performance.now(),ms=>delay(ms));
const bridgeFd=process.env.CASHNEURO_ACCEPTANCE_BRIDGE_FD;
if(bridgeFd&&(!isolatedPermit||!/^\d{1,5}$/u.test(bridgeFd)||Number(bridgeFd)<3))
 throw Error('STAGING_ACCEPTANCE_BRIDGE_INVALID');
const sharedSession=process.env.CASHNEURO_NATIVE_CAMPAIGN_SESSION;
if(sharedSession!==undefined&&(sharedSession!=='cashneuro-test-client-session/1'||!bridgeFd||!isolatedPermit||!routingAccount||
 preflightOnly||!canary||!acceptanceFixture||releaseEvidence?.runnerSha!==releaseEvidence?.deployedSha))throw Error('STAGING_CAMPAIGN_SCOPE_CHANGED');
function bridge(payload:unknown){
 const fd=Number(bridgeFd),request=Buffer.from(JSON.stringify(payload)+'\n');
 if(request.length>32000)throw Error('STAGING_ACCEPTANCE_BRIDGE_REQUEST_TOO_LARGE');
 let written=0;
 while(written<request.length)written+=writeSync(fd,request,written,request.length-written);
 const response=Buffer.alloc(1_048_576);
 let length=0;
 while(length<response.length){
  const count=readSync(fd,response,length,response.length-length,null);
  if(count<=0)throw Error('STAGING_ACCEPTANCE_BRIDGE_CLOSED');
  length+=count;
  if(response[length-1]===10)return JSON.parse(response.subarray(0,length).toString('utf8'));
 }
 throw Error('STAGING_ACCEPTANCE_BRIDGE_RESPONSE_TOO_LARGE');
}
async function request(method:'GET'|'POST',path:string,body?:unknown){
 if(method==='POST'&&acceptanceFixture)await pace(path);
 const headers=new Headers({origin,cookie:[...cookies].map(([k,v])=>k+'='+v).join('; ')});
 if(isolatedPermit&&path==='/finance/analyzer-task')headers.set('x-cashneuro-acceptance-run',isolatedPermit.runId);
 if(method==='POST')headers.set('content-type','application/json');
 let r:Response;
 if(bridgeFd){
  const remote=bridge({op:'http',method,path,body,cookie:headers.get('cookie')});
  const projected=new Headers();
  for(const value of remote.cookies)projected.append('set-cookie',value);
  r=new Response(remote.body||null,{status:remote.status,headers:projected});
 }else{
  r=await fetch(base+path,{method,headers,body:JSON.stringify(body),signal:AbortSignal.timeout(180000),redirect:'error'});
 }
 for(const raw of r.headers.getSetCookie()){const pair=raw.split(';')[0]!,i=pair.indexOf('=');if(i>0)cookies.set(pair.slice(0,i),pair.slice(i+1));}
 const data=await r.json() as any;
 if(!r.ok)throw Error(typeof data.code==='string'?data.code:'HTTP_'+r.status);
 return data;
}
const post=(path:string,body:unknown)=>request('POST',path,body);
const get=(path:string)=>request('GET',path);
const requestIds:string[]=[],measurements:{ms:number;calls:number}[]=[],routeSamples:RouteSample[]=[];
const acceptanceRows=new Map<string,{expected?:string;actual?:ReturnType<typeof observedAcceptanceRoute>;ok:boolean}>();
let plannedCases:{name:string;expected?:string}[]=acceptanceFixture?.scenarios.flatMap(s=>s.turns.map((t,i)=>({name:s.id+'-t'+String(i+1).padStart(2,'0'),expected:t.route})))??[];
const runId=isolatedPermit?.runId??randomUUID();
let weakOnly=false;
function logAcceptanceManifest(){
 const git=spawnSync('git',['rev-parse','HEAD'],{cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8',timeout:5000,maxBuffer:4096});
 const candidate=git.stdout?.trim(),runnerSha=git.status===0&&/^[a-f0-9]{40}$/u.test(candidate??'')?candidate:null;
 console.log('ACCEPTANCE_MANIFEST '+JSON.stringify({version:'cashneuro-live-evidence/1',runId,kind:weakOnly?'staging_weak_only_comparison':'staging_live',...(releaseEvidence??{runnerSha,deployedSha:null,deploymentVerification:'NOT_VERIFIED_BY_RUNNER'}),offlineEvidenceSha,fixture:acceptanceFixture?{id:acceptanceFixture.id,sha256:acceptanceFixture.sha256,corpus:acceptanceFixture.corpus,independence:'DECLARED_NOT_VERIFIED',dataSet:acceptanceFixture.dataSet}:null,planned:plannedCases}));
}
let activeCase:{name:string;id:string;started:number}|undefined;
const caseStatuses=new Map<string,'PASS'|'FAIL'|'BLOCKED'|'NOT_RUN'>();
const rub=(atoms:string|bigint)=>{const n=BigInt(atoms);return (n/1000000000n)+'.'+(n%1000000000n).toString().padStart(9,'0');};
function cost(){
 if(bridgeFd){
  const report=bridge({op:'cost',ids:requestIds});
  if(report.code)throw Error(report.code);
  if(report.version!=='analyzer-cost-diagnostic/1'||!report.accountFound||
     report.requests.some((r:any)=>!r.requestFound||r.modelCalls===null||Number(r.modelCalls)!==Number(r.calls)))
   throw Error('COST_RECEIPT_INCONSISTENT');
  return report;
 }
 const args=[isolatedPermit?'/usr/local/lib/cashneuro-staging-operations-v1/scripts/diagnose-analyzer-cost-staging.py':
  '/usr/local/lib/cashneuro-ssh-status-v1/scripts/diagnose-analyzer-cost-staging.py',
  isolatedPermit?'--acceptance-request-ids-stdin':'--request-ids-stdin'];
 const root=process.getuid?.()===0;
 if(root)throw Error('ACCEPTANCE_RUNNER_REQUIRES_NONROOT');
 const child=spawnSync('/usr/bin/sudo',['-n','--','/usr/bin/python3','-I',...args],{input:JSON.stringify({ids:requestIds,email,...(isolatedPermit?{run:isolatedPermit.runId}:{})}),encoding:'utf8',timeout:25000,maxBuffer:1048576,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}});
 if(child.error&&'code' in child.error&&child.error.code==='ETIMEDOUT')throw Error('COST_DIAGNOSTIC_TIMEOUT');
 if(child.error)throw Error('COST_DIAGNOSTIC_START_FAILED');
 if(child.status!==0){
  let code:unknown;
  try{code=JSON.parse(child.stdout).code;}catch{}
  if(typeof code==='string'&&/^[A-Z][A-Z0-9_]{1,80}$/.test(code))throw Error(code);
  if(!root&&/sudo:.*(?:password|terminal|not allowed|not permitted)/i.test(child.stderr))throw Error('COST_SUDO_SESSION_REQUIRED');
  throw Error('COST_DIAGNOSTIC_FAILED');
 }
 const report=JSON.parse(child.stdout);if(report.version!=='analyzer-cost-diagnostic/1'||!report.accountFound)throw Error('COST_ACCOUNT_NOT_FOUND');
 if(report.requests.some((r:any)=>!r.requestFound||r.modelCalls===null||Number(r.modelCalls)!==Number(r.calls)))throw Error('COST_RECEIPT_INCONSISTENT');return report;
}
const runSpent=(r:any)=>r.requests.reduce((sum:bigint,v:any)=>sum+BigInt(v.spentAtoms)+BigInt(v.heldAtoms),0n);
function checkNovelBudget(report:any){
 if(!novel)return;
 const limit=BigInt(report.limitAtoms),held=BigInt(report.heldAtoms),remaining=limit-BigInt(report.spentAtoms)-held;
 if(held!==0n)throw Error('AI_COST_RECONCILIATION_REQUIRED');
 if(runSpent(report)+remaining>stopAtoms)throw Error('RUN_BUDGET_CANNOT_BE_ENFORCED');
}
let failed=0,tested=0,total=0,stopped=false;
let completedSummary=false,semanticObserved=false;
let journal:ReturnType<typeof openAcceptanceJournal>|undefined;

try{
 let accounting=cost();const initialOccupied=BigInt(accounting.spentAtoms)+BigInt(accounting.heldAtoms);
 if(isolatedPermit)weakOnly=acceptanceBatchMode(isolatedPermit.requests.length,{price:tokenPrice(accounting.price),inputTokens:131072,outputTokens:2400},isolatedPermit.quoteAtoms)==='weak_only';
 if(acceptanceFixture)logAcceptanceManifest();
 if(BigInt(accounting.limitAtoms)!==rubAmount(serverCap))throw Error('SERVER_CAP_CHANGED');
 if(acceptanceFixture)console.log('ACCEPTANCE_PRICING '+JSON.stringify({runId,weak:tokenPrice(accounting.price),strong:deepSeekStrongPilotProfile.price,serverLimitAtoms:accounting.limitAtoms}));
 console.log(`MONTH: spent ${rub(accounting.spentAtoms)} RUB, held ${rub(accounting.heldAtoms)} RUB; configured price ${JSON.stringify(accounting.price)}`);
 console.log(`PREVIOUS_DIAGNOSTIC: ${accounting.previousDiagnostic.requests} requests, ${accounting.previousDiagnostic.calls} model calls, ${rub(accounting.previousDiagnostic.spentAtoms)} RUB; separate from the monthly total.`);
 console.log(`RUN_STOP: ${stopRub} RUB; checked before the next question. An in-flight question settles under the ${serverCap} RUB server cap.`);
 checkNovelBudget(accounting);
 const login=sharedSession?null:await post('/auth/sign-in/email',{email,password});
 type SelectedCase=LiveCase&{route?:'local'|'model';status?:RoutingCanaryCase['status'];path?:RoutingCanaryCase['path'];acceptance?:FixtureLiveCase['acceptance']};
 let virtual:SelectedCase[]=[], needsStrong=false;
 if(routingAccount){
  if(sharedSession)await verifyActiveRoutingSession(get,routingAccount);
  else await verifyRoutingSession(get,login,routingAccount);
  const health=await get('/health');
  const virtualChat=async(title:string)=>({chatId:title,chatEpoch:title});
  const base=acceptanceFixture?await acceptanceFixtureCases(acceptanceFixture,virtualChat):canary?await routingCanaryCases(virtualChat):await routingCases(virtualChat);
  const recovery=canary&&(group==='strong'||group==='recovery'||names?.some(name=>name.startsWith('recovery-'))||resume)?
   await routingRecoveryCases(virtualChat):[];
  const previous=resume?routingResumeResults(readFileSync(resume,'utf8')):undefined;
  virtual=acceptanceFixture?base:selectRoutingCases([...base,...recovery],{names,group,previous});
  const needsWeak=virtual.some(c=>c.acceptance?c.acceptance.expected.route!=='server':c.route==='model'&&c.path!=='direct_strong');
  needsStrong=!weakOnly&&virtual.some(c=>c.acceptance?c.acceptance.expected.route!=='server':c.path!==undefined&&['direct_strong','conditional_wire','conditional_semantic'].includes(c.path));
  if(health.status!=='ok'||health.profile!=='finance'||needsWeak&&health.models?.weak!=='ready'||
     needsStrong&&health.models?.strong!=='ready'||!canary&&needsWeak&&health.models?.strong!=='disabled')throw Error('ROUTING_MODEL_NOT_READY');
 }
 const prepared=routing?await inspectRoutingWorkspace(post,accounting,new Set(virtual.map(c=>c.chat.chatId)).size,acceptanceFixture?.dataSet??'empty_workspace'):null;
 if(prepared){
  const weak=tokenCost(accounting.price,131072,2400);
  const strong=tokenCost(deepSeekStrongPilotProfile.price,deepSeekStrongPilotProfile.inputTokens,deepSeekStrongPilotProfile.outputTokens);
  const maximum=virtual.reduce((max,c)=>{
   const path=c.path;
   const pending=c.route==='local'?0n:c.acceptance?(weakOnly?3n*weak:2n*weak+strong):path==='direct_strong'?strong:path==='conditional_wire'||path==='conditional_semantic'?2n*weak+strong:2n*weak;
   return pending>max?pending:max;
  },0n);
  const {remaining,extra}=prepared.state.customerBudget;
  if(!Number.isSafeInteger(remaining)||!Number.isSafeInteger(extra)||remaining<0||extra<0||
     BigInt(remaining+extra)*10_000_000n<maximum||
     BigInt(accounting.limitAtoms)-BigInt(accounting.spentAtoms)-BigInt(accounting.heldAtoms)<maximum)throw Error('ROUTING_RESERVATION_CAPACITY_REQUIRED');
 }
 const summary=prepared?.summary??await post('/finance/summary',{compact:true});
 const state=prepared?.state??await post('/finance/analyzer-state',{});
 if(!state.assistantProtocol||!state.taskProtocol)throw Error('ASSISTANT_NOT_ACTIVE');
 const resumed=failedLog?await resumeFailedTestCases(post,state,failedLog):resumeRequest&&resumeChat?await resumeTestChats(post,state,resumeRequest,resumeChat):null;
 if(novelRetest&&!resumed)await makeTestChatRoom(post,state,testChatLog);
 const context=prepared?.context??await post('/finance/analyzer-context',{generation:summary.generation});
 if(routingAccount){
  console.log('ROUTING_PREFLIGHT '+JSON.stringify({authenticated:true,accountVerified:true,analyzerAccess:true,emptyWorkspace:!prepared?.seal,dataSet:acceptanceFixture?.dataSet??'empty_workspace',budgetAvailable:true}));
 }
 if(preflightOnly){
  console.log('ACCEPTANCE_PREFLIGHT_ONLY; NO CASES RUN');
  if(acceptanceFixture)console.log('ACCEPTANCE_PREFLIGHT '+JSON.stringify({fixture:acceptanceFixture.id,sha256:acceptanceFixture.sha256,scenarios:acceptanceFixture.scenarios.length,turns:plannedCases.length,release:releaseEvidence,offlineEvidenceSha,paidCalls:0}));
  await post('/auth/sign-out',{});
  process.exit(0);
 }
 if(journalDir&&acceptanceFixture&&releaseEvidence&&offlineEvidenceSha){
  journal=openAcceptanceJournal(journalDir,process.env.CASHNEURO_ACCEPTANCE_SOURCE_ROOT!,{
   runId,runnerSha:releaseEvidence.runnerSha,deployedSha:releaseEvidence.deployedSha,
   fixtureSha:acceptanceFixture.sha256,evidenceSha:offlineEvidenceSha,
   planned:plannedCases.map(c=>c.name),scenarios:acceptanceFixture.scenarios.map(s=>s.id),
  });
  if(journal.paused())throw Error('ACCEPTANCE_PAUSED');
 }
 const create=async(title:string)=>{const id=randomUUID(),c=await post('/finance/analyzer-chat',{id,create:true});await post('/finance/analyzer-chat',{id,title});return {chatId:id,chatEpoch:c.chatEpoch};};
 const dates=catalogueSuite||novel||routing?null:await create('Автопроверка: расходы и контекст'),loan=catalogueSuite||novel||routing?null:await create('Автопроверка: кредит');
 const query=(month:string,group?:string)=>(a:any)=>a?.query?.metric==='expenses'&&a.query.filter.from===`2026-${month}-01`&&(!group||a.query.grouping===group);
 const calc=(payment:string,rate='22')=>(a:any)=>a?.calculation?.kind==='loan'&&calculatorRublesMinor(a.calculation.input.principalRubles)==='50000000'&&a.calculation.input.months===60&&a.calculation.input.payment===payment&&calculatorRublesMinor(a.calculation.input.annualRatePercent)===calculatorRublesMinor(rate);
 const selectedChats=new Map<string,Awaited<ReturnType<typeof create>>>();
 if(routing&&!acceptanceFixture)for(const {chat} of virtual)if(!selectedChats.has(chat.chatId))selectedChats.set(chat.chatId,await create(chat.chatId));
 const cases:SelectedCase[]=routing?(acceptanceFixture?virtual:virtual.map(c=>({...c,chat:selectedChats.get(c.chat.chatId)!}))):novel?(resumed??await novelCases(create,!novelRetest)):dates&&loan?[
  {name:'expenses-october',chat:dates,text:'Сколько я потратил за октябрь 2026 года?',check:query('10')},
  {name:'group-followup',chat:dates,text:'А по категориям?',check:query('10','category')},
  {name:'month-followup',chat:dates,text:'А за сентябрь?',check:query('09','category')},
  {name:'compare-followup',chat:dates,text:'Сравни эти два месяца. Где расходы выросли сильнее всего?',check:a=>query('10','category')(a)&&a.query.comparison==='custom'&&a.query.options.comparisonPeriod.from==='2026-09-01'},
  {name:'loan-question',chat:loan,text:'Кредит 500000 рублей на 5 лет под 22% годовых. Сколько платить в месяц?',check:a=>a?.mode==='clarification'||a?.report?.sections.some((s:any)=>calc('annuity')({calculation:s.calculation}))&&a.report.sections.some((s:any)=>calc('differentiated')({calculation:s.calculation}))},
  {name:'explain-followup',chat:loan,text:'А в чем разница между аннуитетным и дифференцированным, как узнать какой у меня?',check:a=>a?.mode==='ai'&&/аннуитет/iu.test(a.text)&&/дифференц/iu.test(a.text)&&/договор|график|выписк|банк/iu.test(a.text)},
  {name:'choose-payment',chat:loan,text:'Дифференцированный',check:calc('differentiated')},
  {name:'switch-payment',chat:loan,text:'А ануитентный?',check:calc('annuity')},
  {name:'compare-loans',chat:loan,text:'Покажи аннуитетный и дифференцированный при ставке 25%, остальные условия сохрани',check:a=>a?.report?.sections.some((s:any)=>calc('annuity','25')({calculation:s.calculation}))&&a.report.sections.some((s:any)=>calc('differentiated','25')({calculation:s.calculation}))},
  {name:'which-cheaper',chat:loan,text:'Что выгоднее в итоге и на сколько рублей?',check:a=>{const sections=a?.report?.sections??[],annuity=sections.find((s:any)=>calc('annuity','25')({calculation:s.calculation}))?.calculation,differentiated=sections.find((s:any)=>calc('differentiated','25')({calculation:s.calculation}))?.calculation;return !!annuity&&!!differentiated&&sections.some((s:any)=>s.derived?.unit==='money'&&s.derived.value===(BigInt(annuity.interestMinor)-BigInt(differentiated.interestMinor)).toString());}},
  {name:'payment-chart',chat:loan,text:'У дифференцированного покажи график платежей с основным долгом и процентами, условия сохрани',check:a=>calc('differentiated','25')(a)||a?.report?.sections.some((s:any)=>calc('differentiated','25')({calculation:s.calculation}))},
 ]:await (finalCatalogue?catalogueA20toA24Cases(create):catalogueA14toA19Cases(create));
 const failedChats=new Set<string>();
 if(focused)cases.splice(0,cases.length,...await focusedCases(create));else if(efficiency)cases.splice(0,cases.length,...await efficiencyCases(create));else if(extended)cases.push(...await extendedCases(create));total=cases.length;
 plannedCases=cases.map(c=>({name:c.name,expected:c.acceptance?.expected.route??c.path}));
 if(!acceptanceFixture)logAcceptanceManifest();
 const checked=new Map<string,{ok:boolean;ms:number;cost:bigint}>();
 for(const c of cases){
  if(journal?.paused()){stopped=true;console.log('STOP: ACCEPTANCE_PAUSED');break;}
  if(failedChats.has(c.chat.chatId)&&!c.independent){console.log(`SKIP ${c.name}: prior dependent case failed; no request sent`);caseStatuses.set(c.name,'BLOCKED');console.log('ACCEPTANCE_CASE '+JSON.stringify({runId,case:c.name,status:'BLOCKED',reason:'DEPENDENCY_FAILED',ms:null,calls:null}));continue;}
  if(runSpent(accounting)>=stopAtoms||BigInt(accounting.spentAtoms)+BigInt(accounting.heldAtoms)-initialOccupied>=stopAtoms){stopped=true;console.log('STOP: RUN_COST_THRESHOLD; remaining questions were not sent.');break;}
  if(novel)checkNovelBudget(cost());
  if(routing)await assertUnchangedRoutingWorkspace(post,summary,prepared?.seal);
  let chat=c.chat;
  if(c.acceptance&&journal){
   const existing=selectedChats.get(chat.chatId);
   if(existing)chat=existing;
   else{
    journal.claim(c.acceptance.scenario);
    const created=await create(chat.chatId);
    selectedChats.set(c.chat.chatId,created);
    chat=created;
   }
   if(journal.paused()){stopped=true;console.log('STOP: ACCEPTANCE_PAUSED');break;}
  }
  const id=approvedRequests.get(c.name)??randomUUID();
  journal?.record({event:'request',case:c.name,requestId:id});
  requestIds.push(id);const calendarStarted=c.acceptance?.expected.calendarOracle?acceptanceClockDay():undefined;const started=performance.now();activeCase={name:c.name,id,started};const r=await post('/finance/analyzer-task',{id,...chat,generation:summary.generation,globalRevision:context.revision,text:c.text});
  const ms=Math.round(performance.now()-started);accounting=cost();
  const receipt=accounting.requests.find((v:any)=>v.id===id);if(!receipt)throw Error('COST_RECEIPT_MISSING');
  if(routing)await assertUnchangedRoutingWorkspace(post,summary,prepared?.seal);
  const code=r.code??r.result?.code??r.answer?.notice?.code;
  const routeOk=c.route==='model'?(weakOnly||Number(receipt.calls)>0):!(localOnly||c.route==='local')||Number(receipt.calls)===0;
  const path=c.path?checkCanaryPath(c.path,receipt):null;
  semanticObserved||=path?.semanticObserved===true;
  const billingSafe=!routing||routingLedgerSafe(receipt,canary&&!weakOnly,accounting.price);
  let selection:number[]|undefined;
  const sectionSelections=new Map<string,number[]>();
  let rowLabels:Map<string,number>|undefined;
  if(c.acceptance&&prepared?.seal){
   const labels=new Map(prepared.seal.labels.map((id,i)=>[id,i+1]));rowLabels=labels;
   const selected=async(query:any)=>{
    if(!query||typeof query.metric!=='string'||!query.filter)return undefined;
    const value=await post('/finance/operations-selection',{generation:summary.generation,revision:summary.revision,query:{filter:{...query.filter,metric:query.metric}}});
    if(!Array.isArray(value.operationIds))throw Error('ACCEPTANCE_SELECTION_INVALID');
    return value.operationIds.map((id:string)=>labels.get(id)??-1);
   };
   if(c.acceptance.expected.selection!==undefined||c.acceptance.expected.calendarOracle)selection=await selected(r.answer?.query);
   for(const expected of c.acceptance.expected.sectionSelections??[]){
    const ids=await selected(acceptanceValueAt(r,expected.path));
    if(ids)sectionSelections.set(expected.path,ids);
   }
   await assertUnchangedRoutingWorkspace(post,summary,prepared.seal);
  }
  const calendarAnchor=calendarStarted===acceptanceClockDay()?calendarStarted:undefined;
  const fixtureResult=c.acceptance?evaluateFixtureTurn(c.acceptance,r,receipt,selection,sectionSelections,rowLabels,calendarAnchor):null;
  const comparisonRouteOk=Boolean(weakOnly&&fixtureResult&&c.acceptance&&weakOnlyRouteMatches(c.acceptance.expected.route,fixtureResult.actualRoute));
  const modelOk=!routing||billingSafe&&(fixtureResult?(weakOnly?comparisonRouteOk:fixtureResult.routeOk):path?path.ok:Number(receipt.calls)<=2);
  const answerOk=c.check(r.answer)&&(!fixtureResult||fixtureResult.checks.length===0&&r.answer?.proposal===undefined),statusOk=(!c.status||r.result?.status===c.status)&&(!fixtureResult||fixtureResult.statusOk);
  const ok=answerOk&&routeOk&&modelOk&&statusOk;failed+=Number(!ok);if(!ok)failedChats.add(c.chat.chatId);tested++;measurements.push({ms,calls:Number(receipt.calls)});
  checked.set(c.name,{ok,ms,cost:BigInt(receipt.spentAtoms)});
  if(r.result?.replayed===true)throw Error('LIVE_REQUEST_UNEXPECTED_REPLAY');
  routeSamples.push({ok,ms,calls:Number(receipt.calls),inputTokens:Number(receipt.inputTokens),outputTokens:Number(receipt.outputTokens),
   spentAtoms:receipt.spentAtoms,heldAtoms:receipt.heldAtoms,route:receipt.timings?.route,reviewDecision:receipt.timings?.reviewDecision,
   routeReason:receipt.timings?.routeReason,readCache:receipt.timings?.readCache,billing:receipt.billing});
  const actual=observedAcceptanceRoute(receipt);
  acceptanceRows.set(c.name,{expected:c.acceptance?.expected.route??c.path,actual,ok});caseStatuses.set(c.name,ok?'PASS':'FAIL');
  console.log('ACCEPTANCE_CASE '+JSON.stringify({runId,case:c.name,requestId:id,status:ok?'PASS':'FAIL',links:c.acceptance?.links??[],variant:c.acceptance?.variant,scenario:c.acceptance?.scenario,turn:c.acceptance?.turn,
   ...(c.acceptance?.expected.calendarOracle?{calendarAnchor}:{}),expectedRoute:c.acceptance?.expected.route??c.path??c.route,actualStatus:r.result?.status??null,actualRoute:actual,modelMode:weakOnly?'weak_only':'mixed',originalRouteOk:fixtureResult?.routeOk??null,route:receipt.timings?.route,routeReason:receipt.timings?.routeReason,reviewDecision:receipt.timings?.reviewDecision,reviewRisk:receipt.timings?.reviewRisk??null,conditionProof:receipt.timings?.conditionProof??null,
   ...(c.acceptance?.scenario==='open-concept-pending-loan'&&c.acceptance?.turn===2?{wordingCriterion:'duration-yield-sensitivity/1',originalYieldLiteral:String(r.answer?.text??'').includes('доходности')}:{}),
   firstFailure:receipt.timings?.firstFailure??null,code:code??null,billingChecked:routing,checks:{answer:answerOk,status:statusOk,route:routeOk&&modelOk,billing:routing?billingSafe:null},failedAssertions:fixtureResult?.checks??[],
   failureClass:ok?null:!billingSafe?'BILLING_OR_RECEIPT':!statusOk?'OUTCOME_MISMATCH':!routeOk||!modelOk?'ROUTE_MISMATCH':'ANSWER_ORACLE_MISMATCH',
   ms,calls:receipt.calls,inputTokens:receipt.inputTokens,outputTokens:receipt.outputTokens,spentAtoms:receipt.spentAtoms,heldAtoms:receipt.heldAtoms,models:receipt.models,billing:receipt.billing,timings:receipt.timings,replayed:false}));
  journal?.record({event:'result',case:c.name,requestId:id,status:ok?'PASS':'FAIL'});
  activeCase=undefined;
  console.log(`${ok?'PASS':'FAIL'} ${c.name}: ${code??r.answer?.mode}, ${ms} ms, ${rub(receipt.spentAtoms)} RUB, ${receipt.calls} model calls, ${receipt.inputTokens}/${receipt.outputTokens} tokens`);
  if(receipt.transport?.length)console.log('TRANSPORT_DIAGNOSTIC '+JSON.stringify({case:c.name,requestId:id,heldRub:rub(receipt.heldAtoms),calls:receipt.transport}));
  if(novel||routing)console.log('RESULT_JSON '+JSON.stringify({case:c.name,requestId:id,
   ok,mode:r.answer?.mode,code,route:c.route,calls:receipt.calls,inputTokens:receipt.inputTokens,outputTokens:receipt.outputTokens,
   ...(routing?{status:r.result?.status,actualRoute:Number(receipt.calls)>0?'model':'no_model_call',models:receipt.models,routeOk,modelOk,billingSafe,...(path?{expectedPath:c.path,semanticObserved:path.semanticObserved}:{})}:{}),
   spentRub:rub(receipt.spentAtoms),timings:receipt.timings,ms,
   ...(routing?{billing:receipt.billing}:{}),
   chart:r.answer?.result?{type:r.answer.result.chart,points:r.answer.result.points?.length,operations:r.answer.result.operationCount}:null}));
  if(novel&&r.answer?.presentation?.format==='chart'&&r.answer?.result?.operationCount===0)
   console.log(`OBSERVATION ${c.name}: no matching rows in this account; empty-series behavior checked`);
  if(localOnly&&Number(receipt.calls)>0){stopped=true;console.log('STOP: FOCUSED_UNEXPECTED_MODEL_CALL');break;}
  if(routing&&(!billingSafe||c.route==='local'&&Number(receipt.calls)>0)){
   stopped=true;console.log('STOP: ROUTING_UNSAFE_LEDGER_OR_LOCAL_DISPATCH');break;
  }
  if(!ok&&!acceptanceFixture)console.log(JSON.stringify({case:c.name,requestId:id,mode:r.answer?.mode,code,query:r.answer?.query?{metric:r.answer.query.metric,grouping:r.answer.query.grouping,from:r.answer.query.filter.from,through:r.answer.query.filter.through,comparison:r.answer.query.comparison}:undefined,calculation:r.answer?.calculation?.input,sections:r.answer?.report?.sections.map((s:any)=>({label:s.label,input:s.calculation?.input,error:s.error?.code}))}));
  if(stopsRoutingRun(code,routing&&billingSafe&&knownRoutingResponseFailure(receipt)))throw Error(code);
  if(acceptanceFixture&&!ok){stopped=true;console.log('STOP: ACCEPTANCE_FIRST_FAILURE');break;}
 }
 console.log('RUN_METRICS '+JSON.stringify(summarizeAnalyzerRun(routeSamples,total,'staging_live')));
 completedSummary=true;
 if(canary)console.log('SEMANTIC_ESCALATION '+(semanticObserved?'OBSERVED':'NOT_OBSERVED'));
 console.log('ACCEPTANCE_ROUTES '+JSON.stringify(routeObservationSummary(plannedCases.map(c=>acceptanceRows.get(c.name)??{expected:c.expected,ok:false}),stopped||caseStatuses.size<plannedCases.length)));
 console.log(`RESULT: ${tested-failed}/${total}; tested ${tested}, failures ${failed}, not run ${total-tested}; no financial data changed; diagnostic chats retained.`);
 if(novel||finalCatalogue)for(const block of [...(novel?['A14','A15','A16','A17','A18','A19']:[]),'A20','A21','A22','A23','A24']){
  const targets=cases.filter(c=>c.name.startsWith(block+'-'));
  if(!targets.length)continue;
  const results=targets.flatMap(c=>checked.has(c.name)?[checked.get(c.name)!]:[]);
  const pass=results.filter(c=>c.ok).length,values=results.map(c=>c.ms).sort((a,b)=>a-b);
  const blockCost=cases.filter(c=>c.name.startsWith(block+'-')||c.name.startsWith('setup-'+block+'-'))
   .reduce((sum,c)=>sum+(checked.get(c.name)?.cost??0n),0n);
  console.log(`BLOCK ${block} ${pass}/${targets.length}; fail=${results.length-pass}; not_run=${targets.length-results.length}; p95=${values[Math.ceil((values.length-1)*.95)]??'-'}ms; new_cost=${rub(blockCost)} RUB`);
 }
 const sum=runSpent(accounting);console.log(`RUN_COST: ${rub(sum)} RUB; MONTH_SPENT: ${rub(accounting.spentAtoms)} RUB; MONTH_HELD: ${rub(accounting.heldAtoms)} RUB`);
 for(const kind of ['local','model'] as const){const values=measurements.filter(v=>(v.calls>0)===(kind==='model')).map(v=>v.ms).sort((a,b)=>a-b);if(values.length)console.log(`LATENCY ${kind}: n=${values.length}, p50=${values[Math.floor((values.length-1)*.5)]} ms, p95=${values[Math.ceil((values.length-1)*.95)]} ms`);}
 process.exitCode=failed||stopped?1:0;
}catch(e){if(activeCase){caseStatuses.set(activeCase.name,'BLOCKED');console.log('ACCEPTANCE_CASE '+JSON.stringify({runId,case:activeCase.name,requestId:activeCase.id,status:'BLOCKED',reason:'REQUEST_OR_RECEIPT_INCOMPLETE',ms:Math.round(performance.now()-activeCase.started),calls:null,inputTokens:null,outputTokens:null,spentAtoms:null,heldAtoms:null}));}
 if(plannedCases.length&&!completedSummary)console.log('ACCEPTANCE_ROUTES '+JSON.stringify(routeObservationSummary(plannedCases.map(c=>acceptanceRows.get(c.name)??{expected:c.expected,ok:false}),true)));
 if(total&&!completedSummary){try{console.log('RUN_METRICS '+JSON.stringify(summarizeAnalyzerRun(routeSamples,total,'staging_live')));}catch{console.error('RUN_METRICS_UNAVAILABLE');}}if((novel||routing)&&total&&!completedSummary)console.log(`RESULT: ${tested-failed}/${total}; tested ${tested}, failures ${failed}, not run ${total-tested}`);console.error(e instanceof Error&&/^[A-Z0-9_]+$/.test(e.message)?e.message:'LIVE_CHECK_STOPPED');process.exitCode=1;}
finally{
 for(const c of plannedCases)if(!caseStatuses.has(c.name)){caseStatuses.set(c.name,'NOT_RUN');console.log('ACCEPTANCE_CASE '+JSON.stringify({runId,case:c.name,status:'NOT_RUN',reason:'BATCH_INCOMPLETE',ms:null,calls:null,inputTokens:null,outputTokens:null,spentAtoms:null,heldAtoms:null}));}
 if(plannedCases.length)console.log('ACCEPTANCE_SUMMARY '+JSON.stringify({runId,planned:plannedCases.length,...Object.fromEntries(['PASS','FAIL','BLOCKED','NOT_RUN'].map(status=>[status,[...caseStatuses.values()].filter(s=>s===status).length]))}));
 if(requestIds.length){try{const r=cost();console.log(`ACCOUNTING: run ${rub(runSpent(r))} RUB, monthly available ${rub(BigInt(r.limitAtoms)-BigInt(r.spentAtoms)-BigInt(r.heldAtoms)>0n?BigInt(r.limitAtoms)-BigInt(r.spentAtoms)-BigInt(r.heldAtoms):0n)} RUB`);
 if(acceptanceFixture)console.log('ACCEPTANCE_FINAL_ACCOUNTING '+JSON.stringify({runId,requests:r.requests.map((v:any)=>({id:v.id,calls:Number(v.calls),inputTokens:Number(v.inputTokens),outputTokens:Number(v.outputTokens),spentAtoms:v.spentAtoms,heldAtoms:v.heldAtoms})),monthlySpentAtoms:r.spentAtoms,monthlyHeldAtoms:r.heldAtoms,limitAtoms:r.limitAtoms}));
 console.log('ACCOUNT_PROJECT_PERIOD '+JSON.stringify(accountProjectPeriodCost(r)));}catch{console.error('COST_DIAGNOSTIC_FAILED');process.exitCode=1;}}
 if(!sharedSession&&cookies.size)await post('/auth/sign-out',{}).catch(()=>{});cookies.clear();
 journal?.record({event:'runner_exit',outcome:process.exitCode===0?'complete':'stopped'});
}
