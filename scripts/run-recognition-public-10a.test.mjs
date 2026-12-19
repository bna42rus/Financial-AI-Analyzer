import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {localRecognitionPostgres,matchesPublicBrowserThroughProfile,matchesPublicBrowserThroughSlice,parseRecognitionOfflineArguments,publicCashBrowserFirstTurnCase,publicNativeBrowserOriginal,publicNativeMobileCustomer} from './run-recognition-public-10a.mjs';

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
