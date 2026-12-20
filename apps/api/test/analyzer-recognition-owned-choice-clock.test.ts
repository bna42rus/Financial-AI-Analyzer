import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {ownedChoiceLive,ownedChoiceQuestion} from '../src/analyzer-recognition-owned-choice.ts';
import {recognitionLedgerOutputChoice} from '../src/analyzer-recognition-read-contract.ts';

test('both owned choice subtypes use one exact exclusive 15 minute window, without JavaScript clock rounding',()=>{
 const pending=ownedChoiceQuestion({
  version:recognitionLedgerOutputChoice,frame:{requestId:'synthetic-example',sourceDigest:'b'.repeat(64),basisDigest:'c'.repeat(64)},
  claimsDigest:'d'.repeat(64),accountsDigest:'e'.repeat(64),
  selector:{metric:'expenses',period:{start:'2026-01-01',end:'2026-02-01'}},
 },'1797702000000001');
 assert.equal(pending.expiresAtUs,'1797702900000001');
 for(const [stamp,expected] of [
  ['1797702000000000',false],['1797702000000001',true],['1797702900000000',true],
  ['1797702900000001',false],['1797702900000002',false],[1797702000000001,false],['+1797702000000001',false],
 ] as const)assert.equal(ownedChoiceLive(pending,stamp),expected,String(stamp));
});
