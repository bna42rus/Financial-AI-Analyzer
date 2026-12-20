import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {allowedOwnedOperationListAnswer,ownedLedgerStandaloneVersion,readOwnedChoiceRecord,
 validOwnedChoiceExpected,ownedChoiceQuestion} from '../src/analyzer-recognition-owned-choice.ts';
import type {RecognitionStandaloneLedgerRows} from '../src/analyzer-recognition-owned-choice.ts';
import type {Expected} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDepositCapitalizationChoice,recognitionLedgerOutputChoice} from '../src/analyzer-recognition-read-contract.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536),frame={requestId:'synthetic',sourceDigest:'b'.repeat(64),basisDigest:'c'.repeat(64)};
const base:Expected={ownedChoiceVersion:recognitionLedgerOutputChoice,recognitionScopeVersion:1,
 checkpointHead:null,checkpointMac:null,globalRevision:0,dataRevision:'0',accessRevision:'0',erasureRevision:'0',timezone:'Europe/Moscow'};
const draft={version:recognitionLedgerOutputChoice,frame,claimsDigest:'d'.repeat(64),accountsDigest:'e'.repeat(64),
 selector:{metric:'income' as const,period:{start:'2024-03-01',end:'2024-04-01'}}};

test('a direct operation list is distinct from a typed question, cannot rehydrate as a C06 parent, and has no TTL field',()=>{
 const direct={version:ownedLedgerStandaloneVersion,draft},pending=ownedChoiceQuestion(draft,'1797702000000001');
 const expected={...base,ownedChoiceStandalone:true as const};
 assert.ok(validOwnedChoiceExpected(expected));assert.deepEqual(readOwnedChoiceRecord(direct,expected,frame,100,budget()),direct);
 assert.equal(readOwnedChoiceRecord(direct,base,frame,100,budget()),null);
 assert.equal(readOwnedChoiceRecord(pending,expected,frame,100,budget()),null);
 assert.equal(readOwnedChoiceRecord(direct,{...expected,ownedChoiceTargetDigest:'a'.repeat(64)},frame,100,budget()),null);
 assert.equal(readOwnedChoiceRecord(direct,{...expected,ownedChoiceVersion:recognitionDepositCapitalizationChoice},frame,100,budget()),null);
 for(const keys of [{expiresAtUs:'1797702900000001'},{parent:{head:'anything'}},{amountMinor:'500'}, {issuedAtUs:'1797702000000001'}]){
  assert.equal(readOwnedChoiceRecord({...direct,...keys},expected,frame,100,budget()),null);
 }
 const another={...frame,sourceDigest:'a'.repeat(64)};
 assert.equal(readOwnedChoiceRecord(direct,expected,another,100,budget()),null);
});

test('the first publication refuses a list without a current issued ledger rows grant',()=>{
 const ordinary={registryVersion:'test',mode:'deterministic' as const,text:'Ordinary answer'};
 const hasList={...ordinary,operationList:{metric:'income',rows:[]}};
 assert.equal(allowedOwnedOperationListAnswer(ordinary,undefined),true);
 assert.equal(allowedOwnedOperationListAnswer(hasList,undefined),false);
 const undefinedOwnList={...ordinary,operationList:undefined};
 assert.equal(allowedOwnedOperationListAnswer(undefinedOwnList,undefined),false);
 assert.equal(allowedOwnedOperationListAnswer(hasList,{kind:'standalone_ledger_rows',version:recognitionLedgerOutputChoice,
  draft,selector:draft.selector,selection:'rows'} as unknown as RecognitionStandaloneLedgerRows),false);
});
