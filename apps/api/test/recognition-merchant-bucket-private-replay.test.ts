import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {combinePrivateMerchantRows,explicitPrivateMerchantReceiptClaims,privateMerchantReceiptCurrentAt} from './recognition-merchant-bucket-private-replay-schema.ts';

const draft={version:'cashneuro-merchant-bucket-detail-preflight/1',metric:'expenses',unit:'RUB',from:'2024-01-01',through:'2024-01-31',
 label:'Лавка',totalMinor:'74999',rows:[{day:'2024-01-15',contributionMinor:'-25001'},{day:'2024-01-15',contributionMinor:'100000'}]};
const claims={version:'cashneuro-private-merchant-bucket-replay/1',scopeDigest:'a'.repeat(64),sourceDigest:'b'.repeat(64),
 originDigest:'c'.repeat(64),readDigest:'d'.repeat(64),projectionDigest:'e'.repeat(64),issuedAtUs:'1797702000000001',expiresAtUs:'1797702900000001'};

test('private merchant receipt accepts only the new fingerprint contract and exact bounded lifetime',()=>{
 const valid=explicitPrivateMerchantReceiptClaims(claims);assert.deepEqual(valid,claims);assert.ok(valid);
 assert.equal(privateMerchantReceiptCurrentAt(valid,'1797702000000000'),false);
 assert.equal(privateMerchantReceiptCurrentAt(valid,claims.issuedAtUs),true);
 assert.equal(privateMerchantReceiptCurrentAt(valid,'1797702900000000'),true);
 assert.equal(privateMerchantReceiptCurrentAt(valid,claims.expiresAtUs),false);
 for(const row of [{...claims,version:'cashneuro-recognition-owned-ledger-standalone/1'}, {...claims,issuedAtUs:'1797702000000000'},
  {...claims,expiresAtUs:1797702900000001},{...claims,originDigest:'x'},{...claims,rows:draft.rows},
  {...claims,selector:{metric:'expenses',merchant:'Лавка'}},{...claims,expiresAtUs:claims.issuedAtUs}])
  assert.equal(explicitPrivateMerchantReceiptClaims(row),null);
});

test('private merchant projection conserves a bounded complete list of signed terminal contributions',()=>{
 const accepted=combinePrivateMerchantRows(draft);assert.ok(accepted);
 assert.equal(accepted.version,'cashneuro-private-merchant-bucket-rows/1');
 assert.deepEqual(accepted.rows,draft.rows);
 assert.ok(!Object.hasOwn(accepted,'operationList')&&!Object.hasOwn(accepted,'result')&&!Object.hasOwn(accepted,'filter'));
 for(const row of [{...draft,version:'cashneuro-recognition-operation-list/1'}, {...draft,totalMinor:'100000'},
  {...draft,rows:[...draft.rows].reverse()}, {...draft,totalMinor:'0',rows:[]},
  {...draft,rows:draft.rows.map(r=>({...r,operationId:'private'}))},
  {...draft,rows:[{day:'2024-01-32',contributionMinor:'74999'}]},
  {...draft,totalMinor:'51',rows:Array.from({length:51},()=>({day:'2024-01-15',contributionMinor:'1'}))}])
  assert.equal(combinePrivateMerchantRows(row),null);
});
