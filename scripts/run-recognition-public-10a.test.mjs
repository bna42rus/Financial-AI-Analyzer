import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {localRecognitionPostgres,parseRecognitionOfflineArguments} from './run-recognition-public-10a.mjs';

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
