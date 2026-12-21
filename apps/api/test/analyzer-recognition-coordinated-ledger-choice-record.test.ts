import assert from 'node:assert/strict';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {coordinatedLedgerChoiceQuestionNotice,coordinatedLedgerChoiceQuestionVersion,coordinatedLedgerChoiceResolutionVersion,
 coordinatedPublicDefinitionPin,readCoordinatedPublicDefinition,type CoordinatedLedgerChoiceDraft}
 from '../src/analyzer-recognition-coordinated-ledger-choice-record.ts';
import {isOwnedChoiceQuestion,ownedChoiceLive,ownedChoiceOpeningMatches,ownedChoiceQuestion,ownedChoiceQuestionAnswer,
 ownedChoiceQuestionReceiptVersion,ownedChoiceResolutionReceiptVersion,ownedChoiceResolutionVersionFor,readOwnedChoiceRecord,
 validOwnedChoiceExpected} from '../src/analyzer-recognition-owned-choice.ts';
import {recognitionCheckpointVersion,recognitionCoordinatedLedgerChoice,recognitionLedgerOutputChoice} from '../src/analyzer-recognition-read-contract.ts';
import type {Expected} from '../src/analyzer-recognition-read-contract.ts';
import type {NextRecognitionStaged} from '../src/analyzer-next-store.ts';

const digest='a'.repeat(64),frame={requestId:'00000000-0000-4000-8000-000000000001',sourceDigest:digest,basisDigest:digest};
const expected:Expected={recognitionScopeVersion:1,erasureRevision:'0',globalRevision:0,dataRevision:'10',accessRevision:'20',
 timezone:'Europe/Moscow',checkpointHead:null,checkpointMac:null,ownedChoiceVersion:recognitionCoordinatedLedgerChoice};
const selector={metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'}} as const;
const budget=()=>recognitionWorkBudget(performance.now()+2000,()=>performance.now());
const now='1796227200000000';
test('coordinated question contains only current registered education and has a separately versioned closed opening',()=>{
 const term=findFinancialGlossaryTerm('инфляция');assert.ok(term);
 const publicDefinition=coordinatedPublicDefinitionPin(term.term,term.definition,digest);assert.ok(publicDefinition);
 assert.equal(readCoordinatedPublicDefinition(publicDefinition),term.definition);
 assert.equal(coordinatedPublicDefinitionPin('инфляции',term.definition,digest),null);
 assert.equal(coordinatedPublicDefinitionPin(term.term,term.definition+'!',digest),null);
 assert.equal(readCoordinatedPublicDefinition({...publicDefinition,untrusted:'ignored'}),null);
 assert.equal(readCoordinatedPublicDefinition({...publicDefinition,sourceDigest:'x'}),null);
 const draft:CoordinatedLedgerChoiceDraft={version:recognitionCoordinatedLedgerChoice,frame,claimsDigest:digest,
  partitionDigest:digest,accountsDigest:digest,alternatives:['total','rows'],selector,publicDefinition};
 const reply=ownedChoiceQuestionAnswer(draft);assert.ok(reply);assert.deepEqual(Object.keys(reply).sort(),['mode','notice','registryVersion','text']);
 assert.equal(reply.notice?.code,coordinatedLedgerChoiceQuestionNotice);
 assert.ok(reply.text.startsWith(term.definition+'\n\nНужна общая сумма или список операций?'));
 const staged:NextRecognitionStaged={planDigest:null,execution:null,outcomes:[{id:'request',status:'clarify',nodes:[]}]};
 assert.equal(ownedChoiceOpeningMatches(staged,reply,draft),true);
 assert.equal(ownedChoiceOpeningMatches(staged,{...reply,text:'Неподтверждено 100 ₽.'},draft),false);
 const question=ownedChoiceQuestion(draft,now);assert.equal(question.version,coordinatedLedgerChoiceQuestionVersion);
 const oldDraft={version:recognitionLedgerOutputChoice,frame,claimsDigest:digest,selector,accountsDigest:digest} as const;
 const old=ownedChoiceQuestion(oldDraft,now);
 assert.equal(old.version,ownedChoiceQuestionReceiptVersion);
 assert.equal(ownedChoiceQuestionAnswer(oldDraft)?.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 assert.ok(isOwnedChoiceQuestion(question));assert.ok(isOwnedChoiceQuestion(old));
 const parse=(v:unknown,e:Expected=expected)=>readOwnedChoiceRecord(v,e,frame,110,budget());
 assert.deepEqual(parse(question),question);
 assert.deepEqual(parse(old,{...expected,ownedChoiceVersion:recognitionLedgerOutputChoice}),old);
 assert.equal(parse({ ...question,version:ownedChoiceQuestionReceiptVersion }),null);
 assert.equal(parse({ ...old,version:coordinatedLedgerChoiceQuestionVersion }),null);
 assert.equal(parse({...question,draft:{...draft,alternatives:['rows','total']}}),null);
 const end=BigInt(now)+900_000_000n;assert.equal(question.expiresAtUs,end.toString());
 assert.equal(ownedChoiceLive(question,(BigInt(now)-1n).toString()),false);
 assert.equal(ownedChoiceLive(question,now),true);
 assert.equal(ownedChoiceLive(question,(end-1n).toString()),true);
 assert.equal(ownedChoiceLive(question,end.toString()),false);
});
test('coordinated selection cannot replay as legacy or introduce merchant alternatives',()=>{
 const parent={version:recognitionCheckpointVersion,head:frame.requestId,mac:digest};
 const child={...frame,requestId:'00000000-0000-4000-8000-000000000002'};
 const resolution={version:ownedChoiceResolutionVersionFor(recognitionCoordinatedLedgerChoice),choiceVersion:recognitionCoordinatedLedgerChoice,
  frame:child,parent,targetDigest:digest,selection:'total',resolvedAtUs:now};
 const childExpected={...expected,checkpointHead:parent.head,checkpointMac:parent.mac,ownedChoiceTargetDigest:digest};
 const parse=(v:unknown,e:Expected=childExpected)=>readOwnedChoiceRecord(v,e,child,12,budget());
 assert.equal(resolution.version,coordinatedLedgerChoiceResolutionVersion);
 assert.deepEqual(parse(resolution),resolution);
 assert.deepEqual(parse({...resolution,selection:'rows'}),{...resolution,selection:'rows'});
 assert.equal(parse({...resolution,selection:'merchant_groups'}),null);
 assert.equal(parse({...resolution,version:ownedChoiceResolutionReceiptVersion}),null);
 assert.equal(parse(resolution,{...childExpected,ownedChoiceVersion:recognitionLedgerOutputChoice}),null);
 assert.equal(validOwnedChoiceExpected({...childExpected,ownedChoiceMerchantGroups:true}),false);
});
