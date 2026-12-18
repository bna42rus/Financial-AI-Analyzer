import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {localRecognitionPostgres,parseRecognitionOfflineArguments} from './run-recognition-public-10a.mjs';

test('single operator command allows only absolute approved archive and explicit bounded public scenario IDs',()=>{
 const path='/tmp/package.zip', id='empty-calculators-and-routes/deposit-base';
 assert.deepEqual(parseRecognitionOfflineArguments(['--package',path,id]),{filename:path,dataset:'standard_ledger',cases:[id]});
 assert.equal(parseRecognitionOfflineArguments(['--package',path,'--dataset=empty_workspace',id]).dataset,'empty_workspace');
 for(const args of [[],['--package','relative.zip',id],['--package',path,'--dataset=independent',id],
  ['--package',path,'--dataset=standard_ledger'],['--package',path,id,id],['--package',path,'../secret'],
  ['--package',path,id,'--arbitrary'],['--package',path,...Array.from({length:65},(_,i)=>'public/case'+i)]])
  assert.throws(()=>parseRecognitionOfflineArguments(args),/PUBLIC_10A_OPERATOR_USAGE/u);
});

test('operator command denies remote, alias, redirectable and non-database destinations',()=>{
 for(const url of ['postgresql://postgres@127.0.0.1:55432/postgres','postgres://localhost:55432/postgres'])
  assert.equal(localRecognitionPostgres(url),true,url);
 for(const url of ['https://localhost/postgres','postgresql://example.test/postgres','postgresql://127.0.0.1.example.test/postgres',
  'postgresql://localhost/postgres?host=example.test','postgresql://127.0.0.1:55432/postgres#x','postgresql:///postgres',''])
  assert.equal(localRecognitionPostgres(url),false,url);
});
