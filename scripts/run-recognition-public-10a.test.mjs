import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {localRecognitionPostgres,matchesPublicBrowserThroughProfile,matchesPublicBrowserThroughSlice,matchesPublicIsolatedRefreshReport,matchesPublicOwnedOutputDiagnostic,publicIsolatedRefreshCase,parseRecognitionOfflineArguments,publicCashBrowserFirstTurnCase,publicNativeBrowserOriginal,publicNativeMobileCustomer} from './run-recognition-public-10a.mjs';

test('single operator command allows only absolute approved archive and explicit bounded public scenario IDs',()=>{
 const path='/tmp/package.zip', id='empty-calculators-and-routes/deposit-base';
 assert.deepEqual(parseRecognitionOfflineArguments(['--package',path,id]),{filename:path,dataset:'standard_ledger',cases:[id]});
 assert.equal(parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace',id]).dataset,'empty_workspace');
 assert.equal(parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace','--browser-replay=/tmp/private-replay',id]).replayDirectory,'/tmp/private-replay');
 for(const args of [[],['--package','relative.zip',id],['--package',path,'--dataset=independent',id],
  ['--package',path,'--dataset=standard_ledger'],['--package',path,id,id],['--package',path,'../secret'],
  ['--package',path,id,'--arbitrary'],['--package',path,'--browser-replay=/tmp/private-replay',id],
  ['--package',path,'--dataset=empty_workspace','--browser-replay=relative',id],['--package',path,...Array.from({length:65},(_,i)=>'public/case'+i)]])
  assert.throws(()=>parseRecognitionOfflineArguments(args),/PUBLIC_10A_OPERATOR_USAGE/u);
});

test('operator command denies remote, alias, redirectable and non-database destinations',()=>{
 for(const url of ['postgresql://postgres@127.0.0.1:55432/postgres','postgres://localhost:55432/postgres'])
  assert.equal(localRecognitionPostgres(url),true,url);
 for(const url of ['https://localhost/postgres','postgresql://example.test/postgres','postgresql://127.0.0.1.example.test/postgres',
  'postgresql://localhost/postgres?host=example.test','postgresql://127.0.0.1:55432/postgres#x','postgresql:///postgres',''])
  assert.equal(localRecognitionPostgres(url),false,url);
});

test('browser-through cannot run a different fixture, replay, or more than one case',()=>{
 const path='/tmp/package.zip',id='empty-calculators-and-routes/annuity-zero';
 for(const selected of [id,'empty-calculators-and-routes/deposit-base','empty-calculators-and-routes/goal-term-boundary',
   'empty-calculators-and-routes/saving-goal-baseline']) {
   const parsed=parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace','--browser-through',selected]);
   assert.equal(parsed.browserThrough,true);assert.deepEqual(parsed.cases,[selected]);
 }
 for(const args of [['--browser-through',id],['--dataset=standard_ledger','--browser-through',id],
  ['--dataset=empty_workspace','--browser-through',id,id],
  ['--dataset=empty_workspace','--browser-through','empty-calculators-and-routes/deposit-context'],
  ['--dataset=empty_workspace','--browser-through','empty-calculators-and-routes/deposit-base','empty-calculators-and-routes/goal-term-boundary'],
  ['--dataset=empty_workspace','--browser-through','standard-ledger-additional-reconciliation/n19-daily-baseline'],
  ['--dataset=empty_workspace','--browser-through','--browser-replay=/tmp/private-replay',id],
  ['--dataset=empty_workspace','--browser-replay=/tmp/private-replay','--browser-through',id]])
  assert.throws(()=>parseRecognitionOfflineArguments(['--package',path,...args]),/PUBLIC_10A_OPERATOR_USAGE/u);
});

test('mobile browser-through is explicit and stays single-case public-only with no replay fallback',()=>{
 const path='/tmp/package.zip',id='empty-calculators-and-routes/goal-term-boundary';
 const inEmpty=(...args)=>parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace',...args]);
 assert.equal(inEmpty('--browser-through',id).browserProfile,'desktop');
 assert.deepEqual(inEmpty('--browser-through=mobile',id),{filename:path,dataset:'empty_workspace',cases:[id],
  browserThrough:true,browserProfile:'mobile'});
 for(const args of [[id,'--browser-through=mobile'],['--browser-through=tablet',id],['--browser-through=desktop',id],
  ['--browser-through=mobile',id,id],['--browser-through=mobile','--browser-through',id],
  ['--browser-through=mobile','--browser-replay=/tmp/private',id],
  ['--browser-through=mobile','empty-calculators-and-routes/deposit-context']])
  assert.throws(()=>inEmpty(...args),/PUBLIC_10A_OPERATOR_USAGE/u);
 assert.throws(()=>parseRecognitionOfflineArguments(['--package',path,'--dataset=standard_ledger','--browser-through=mobile',id]),
  /PUBLIC_10A_OPERATOR_USAGE/u);
});

test('operator verifies the mobile device witness rather than accepting a renamed desktop report',()=>{
 const desktop={engine:'chromium',profile:'desktop'};
 const mobile={engine:'chromium',profile:'mobile',customerDevice:{...publicNativeMobileCustomer}};
 assert.equal(matchesPublicBrowserThroughProfile(desktop,'desktop'),true);
 assert.equal(matchesPublicBrowserThroughProfile(mobile,'mobile'),true);
 assert.equal(matchesPublicBrowserThroughProfile(desktop,'mobile'),false);
 assert.equal(matchesPublicBrowserThroughProfile(mobile,'desktop'),false);
 for(const wrong of [{...mobile,engine:'webkit'},{...mobile,customerDevice:undefined},
  {...mobile,customerDevice:{...mobile.customerDevice,touch:false}},
  {...mobile,customerDevice:{...mobile.customerDevice,coarsePointer:false}},
  {...mobile,customerDevice:{...mobile.customerDevice,viewportWidth:1280}},
  {...mobile,customerDevice:{...mobile.customerDevice,secret:'synthetic only'}}])
   assert.equal(matchesPublicBrowserThroughProfile(wrong,'mobile'),false);
 assert.equal(matchesPublicBrowserThroughProfile({...desktop,customerDevice:mobile.customerDevice},'desktop'),false);
});

test('only the pinned cash first turn is explicitly admitted in the desktop browser slice',()=>{
 const path='/tmp/package.zip',id=publicCashBrowserFirstTurnCase;
 const inEmpty=(...args)=>parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace',...args]);
 assert.deepEqual(inEmpty('--browser-through','--first-turn-only',id),{filename:path,dataset:'empty_workspace',cases:[id],
  browserThrough:true,browserProfile:'desktop',firstTurnOnly:true});
 assert.equal(publicNativeBrowserOriginal(id),false,'the original 13 one-turn case set is unchanged');
 for(const args of [[id,'--first-turn-only'],['--first-turn-only',id],['--browser-through',id],
  ['--browser-through=mobile','--first-turn-only',id],['--browser-through','--first-turn-only',id,id],
  ['--browser-through','--first-turn-only',id+'-conversational'],
  ['--browser-through','--first-turn-only','empty-calculators-and-routes/goal-term-boundary'],
  ['--browser-through','--first-turn-only','--browser-replay=/tmp/private',id]])
  assert.throws(()=>inEmpty(...args),/PUBLIC_10A_OPERATOR_USAGE/u);
});

test('first-turn report does not imply either cash continuation or a monthly chart was observed',()=>{
 const cash={caseId:publicCashBrowserFirstTurnCase,turn:1,scope:'first_turn_only',oldChecks:8,
  followUps:[{turn:2,status:'NOT_RUN'},{turn:3,status:'NOT_RUN'}],
  browser:{engine:'chromium',profile:'desktop',nativeKind:'cash_schedule',runtimeTaskCount:1,
   scheduleUnit:'day',scheduleRows:3,chart:'required_absence_verified',scheduleTable:'verified'}};
 assert.equal(matchesPublicBrowserThroughSlice(cash,true),true);
 assert.equal(matchesPublicBrowserThroughSlice(cash),false);
 assert.equal(matchesPublicBrowserThroughSlice({caseId:'empty-calculators-and-routes/deposit-base',turn:1}),true);
 for(const wrong of [{...cash,scope:undefined},{...cash,turn:2},{...cash,oldChecks:24},{...cash,followUps:[]},
  {...cash,followUps:[{turn:2,status:'PASS'},cash.followUps[1]]},{...cash,followUps:[cash.followUps[1],cash.followUps[0]]},
  {...cash,browser:{...cash.browser,chart:'verified'}},{...cash,browser:{...cash.browser,scheduleUnit:'month'}},
  {...cash,browser:{...cash.browser,runtimeTaskCount:2}},{...cash,browser:{...cash.browser,profile:'mobile'}},
 ])assert.equal(matchesPublicBrowserThroughSlice(wrong,true),false);
});

test('original special refresh requires the dedicated option and one exact public case',()=>{
 const path='/tmp/package.zip',id=publicIsolatedRefreshCase;
 const parse=(...args)=>parseRecognitionOfflineArguments(['--package',path,...args]);
 assert.deepEqual(parse('--dataset=standard_ledger','--isolated-bank-refresh',id),{filename:path,
  dataset:'standard_ledger',isolatedBankRefresh:true,cases:[id]});
 assert.equal(parse(id).isolatedBankRefresh,undefined);
 for(const args of [[id,'--isolated-bank-refresh'],['--isolated-bank-refresh',id,id],
  ['--isolated-bank-refresh',id+'-different'],['--isolated-bank-refresh','../special'],
  ['--dataset=credit_ledger','--isolated-bank-refresh',id],['--dataset=empty_workspace','--isolated-bank-refresh',id],
  ['--isolated-bank-refresh','--browser-through',id],['--browser-through','--isolated-bank-refresh',id],
  ['--browser-replay=/tmp/private','--isolated-bank-refresh',id],['--isolated-bank-refresh',id,'--browser-replay=/tmp/private']])
    assert.throws(()=>parse(...args),/PUBLIC_10A_OPERATOR_USAGE/u);
});

test('held refresh report rejects mixed checkout, mutation, and promotion of the authored control',()=>{
 const sha='a'.repeat(40),tree='b'.repeat(40);
 const held={caseId:publicIsolatedRefreshCase,dataset:'standard_ledger',lane:'DIAGNOSTIC_ONLY_ORIGINAL_SPECIAL_REMAINS_HELD',
  target:{sha,tree},admission:'BLOCKED',formal10A:'NOT_RUN',formalT8:'NOT_RUN',independent10B:'NOT_ACCESSED',
  paidCalls:0,providerCalls:0,baselineSealVerified:true,originalSealStillCurrent:true,mutation:'NOT_ATTEMPTED',
  realStatementCompleteness:'NOT_ATTESTED',originalDiagnostic:'FIRST_TURN_NO_VERIFIED_LOCAL_ROUTE_SECOND_NOT_RUN',
  originalTurns:[{turn:1,transport:'AUTHENTIC_LOCAL_HTTP',status:'NO_VERIFIED_LOCAL_ROUTE',originalAssertionsNotEvaluated:6,
   signedPublicationObserved:true,protectedReadEffects:'NO_DURABLE_WRITE_OBSERVED'},
   {turn:2,status:'NOT_RUN_PRIOR_ORIGINAL_TURN_UNAVAILABLE',originalAssertionsNotEvaluated:11}],
  independentPositiveControl:{origin:'AUTHORED_EXPLICIT_SUM_SEPARATE_CHAT',transport:'AUTHENTIC_LOCAL_HTTP',
   signedNativeStatus:'partial',bankScopeAndAmountVerified:true,protectedReadEffects:'NO_DURABLE_WRITE_OBSERVED',
   selection:'MATCHED',originalAssertionsCredited:0}};
 assert.equal(matchesPublicIsolatedRefreshReport(held,sha,tree),true);
 assert.equal(matchesPublicIsolatedRefreshReport(held,tree,sha),false);
 for(const wrong of [{...held,target:{sha,tree:sha}},{...held,originalSealStillCurrent:false},{...held,formal10A:'PASS'},
  {...held,formalT8:'PASS'},{...held,providerCalls:1},{...held,joined:{}},{...held,mutation:'APPLIED'},
  {...held,originalTurns:[held.originalTurns[0],held.originalTurns[0]]},
  {...held,originalTurns:[held.originalTurns[0],{...held.originalTurns[1],originalAssertions:{met:11,failed:0}}]},
  {...held,independentPositiveControl:{...held.independentPositiveControl,originalAssertionsCredited:1}}])
   assert.equal(matchesPublicIsolatedRefreshReport(wrong,sha,tree),false);
});

test('owned format choice diagnostics accept only a bounded standard-ledger first-turn mode',()=>{
 const id='standard-ledger-dialogues/read-plan-only-baseline',pkg='/tmp/package.zip',flag='--observe-owned-output-choice';
 const prefix=['--package',pkg,'--dataset=standard_ledger',flag];
 assert.deepEqual(parseRecognitionOfflineArguments([...prefix,id]),{filename:pkg,dataset:'standard_ledger',cases:[id],ownedOutputDiagnostic:true});
 for(const argv of [[...prefix],[...prefix,id,id],[...prefix,id,'--browser-through'],[...prefix,id,'--turn=2'],
  [...prefix,id,'--clock=2026-12-17T09:00:00Z'],[...prefix.slice(0,2),'--dataset=credit_ledger',flag,id],
  [...prefix,...Array.from({length:17},(_,i)=>'standard-ledger-dialogues/case-'+i)]])
  assert.throws(()=>parseRecognitionOfflineArguments(argv),/PUBLIC_10A_OPERATOR_USAGE/u);
 const sha='a'.repeat(40),tree='b'.repeat(40);
 const x={caseId:id,turn:1,heldFollowUpTurns:3,originalAssertionsCredited:0,status:'SIGNED_CLARIFICATION_ONLY',httpStatus:200,
  protectedStateUnchanged:true,ownReplay:true,anonymousReplayDenied:true,currentHeadVerified:true,liveFifteenMinuteLifetime:true};
 const report={version:'cashneuro-public-10a-owned-output-opening/1',target:{sha,tree},dataset:'standard_ledger',
  status:'OWNED_OUTPUT_OPENING_DIAGNOSTIC_NOT_ACCEPTED',scope:'FIRST_TURN_ONLY',transport:'LOOPBACK_HTTP_TCP',
  formal10A:'NOT_RUN',formalT8:'NOT_RUN',closed10B:'NOT_ACCESSED_SEPARATE_OPERATOR_ONLY',admission:'BLOCKED',paidCalls:0,providerCalls:0,
  localPlanTurns:0,legacyAssertionsCredited:0,signedClarificationTurns:1,heldFollowUpTurns:3,outcomes:[x]};
 assert.equal(matchesPublicOwnedOutputDiagnostic(report,sha,tree,[id]),true);
 for(const value of [
  {...report,localPlanTurns:1},{...report,legacyAssertionsCredited:4},{...report,formal10A:'PASS'},{...report,joined:{}},
  {...report,target:{sha:tree,tree}},{...report,heldFollowUpTurns:0},{...report,outcomes:[{...x,turn:2}]},
  {...report,outcomes:[{...x,ownReplay:false}]},{...report,outcomes:[{...x,liveFifteenMinuteLifetime:false}]},
  {...report,outcomes:[{...x,calculation:{}}]},{...report,outcomes:[{...x,status:'CAPTURED_NOT_GRADED'}]},
 ])assert.equal(matchesPublicOwnedOutputDiagnostic(value,sha,tree,[id]),false);
});

test('signed outcome gap probe cannot change dataset, clock, dependencies or turn at the CLI',()=>{
 const flag='--observe-gap-results',id='standard-ledger-deep-analytics/category-growth-comparison-baseline',args=['--package','/archive.zip',flag,id];
 assert.deepEqual(parseRecognitionOfflineArguments(args),{filename:'/archive.zip',dataset:'standard_ledger',cases:[id],gapDiagnostic:true});
 for(const bad of [[...args,'--turn=2'],[...args,'--clock=2026-10-01'],[...args,id],
  [...args.slice(0,2),'--dataset=credit_ledger',flag,id],[...args,'--observe-owned-output-choice'],
 ])assert.throws(()=>parseRecognitionOfflineArguments(bad),/PUBLIC_10A_OPERATOR_USAGE/u);
});
