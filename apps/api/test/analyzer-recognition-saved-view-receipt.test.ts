import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionCheckpointVersion,savingsHorizonClarificationVersion} from '../src/analyzer-recognition-read-contract.ts';
import {decodeRecognitionSavedViewReceipt,inspectRecognitionSavedViewStaging,recognitionSavedCashViewPlaceholder, recognitionSavedDepositExplanationPlaceholder,recognitionSavedLoanExplanationPlaceholder,
 recognitionSavedViewReadBlocked,recognitionSavedViewShape,recognitionSavedViewVersion} from '../src/analyzer-recognition-saved-view-receipt.ts';
import type {RecognitionSavedView} from '../src/analyzer-recognition-saved-view-receipt.ts';

const frame={requestId:'962b2b58-2996-4b79-a1bd-e22fc87b2fb8',sourceDigest:'b'.repeat(64),basisDigest:'c'.repeat(64)};
const parent={version:recognitionCheckpointVersion,head:'24a9b91d-5e88-4386-8bda-f9d4db7013ae',mac:'d'.repeat(64)};
const chart={version:recognitionSavedViewVersion,view:'loan_payment_interest_chart',frame,parent,parentPlanDigest:'e'.repeat(64)};
const item={id:'request',status:'view_ready',output:chart};
const staged={outcomes:[item],execution:null,planDigest:null};

test('the closed saved-view descriptor carries only a view, its own frame, the direct native checkpoint and plan digest',()=>{
 for(const [view,owner,format] of [
  ['loan_payment_interest_chart','loan','chart'],['cash_shortage_days','cash_schedule','table'],['cash_minimum_opening','cash_schedule','number'],
  ['deposit_result_plain','deposit','text'],['deposit_result_formula','deposit','text'],
  ['loan_result_plain','loan','text'],['loan_result_formula','loan','text'],
 ] as const){
  const copy=structuredClone({...chart,view});
  const result=decodeRecognitionSavedViewReceipt(copy,frame);
  assert.deepEqual(result,copy);assert.ok(result&&Object.isFrozen(result)&&Object.isFrozen(result.frame)&&Object.isFrozen(result.parent));
  assert.notEqual(result.frame,copy.frame);assert.notEqual(result.parent,copy.parent);
  copy.frame.sourceDigest='0'.repeat(64);copy.parent.mac='1'.repeat(64);
  assert.equal(result.frame.sourceDigest,frame.sourceDigest);assert.equal(result.parent.mac,parent.mac);
  const shape=recognitionSavedViewShape(view satisfies RecognitionSavedView);
  assert.deepEqual(shape,{owner,presentation:{format,detail:'normal'}});assert.ok(Object.isFrozen(shape.presentation));
  assert.deepEqual(inspectRecognitionSavedViewStaging({...staged,outcomes:[{...item,output:{...chart,view}}]},frame),
   {status:'marked_view',receipt:result});
 }
});

test('rejects unknown capability, copied private values, extra properties and foreign, noncanonical or reflexive frames',()=>{
 for(const value of [null,[],{...chart,view:'constructor'},{...chart,view:'__proto__'},{...chart,view:'loan.table'},
  {...chart,version:'cashneuro-recognition-saved-view/2'},{...chart,amountMinor:'500'},{...chart,calculation:{}},
  {...chart,[Symbol('extra')]:1},Object.defineProperty({...chart},'source',{value:'private'}),
  {...chart,frame:{...frame,extra:'private'}},{...chart,parent:{...parent,extra:'private'}},
  {...chart,parent:Object.defineProperty({...parent},'extra',{value:'private'})},
  {...chart,frame:{...frame,requestId:frame.requestId.toUpperCase()}},{...chart,parent:{...parent,head:frame.requestId}},
  {...chart,frame:{...frame,requestId:parent.head}},{...chart,parent:{...parent,version:'other'}},
  {...chart,parent:{...parent,mac:'f'.repeat(63)}},{...chart,parent:{...parent,head:'invalid'}},
  {...chart,frame:{...frame,requestId:frame.requestId+'\n'}},{...chart,parent:{...parent,head:parent.head+'\n'}},
  {...chart,frame:{...frame,basisDigest:'b'.repeat(64)}},{...chart,frame:{...frame,sourceDigest:'c'.repeat(64)}},
  {...chart,parentPlanDigest:'A'.repeat(64)},{...chart,parentPlanDigest:chart.parentPlanDigest+'\n'},
  {...chart,frame:{...frame,sourceDigest:'b'.repeat(63)}}, {...chart,frame:{...frame,basisDigest:'G'.repeat(64)}},
 ]) assert.equal(decodeRecognitionSavedViewReceipt(value,frame),null);
});

test('malformed markers cannot fall through as ordinary text or generic commands; unrelated old receipts remain unrelated',()=>{
 const badOutput={...chart,version:'cashneuro-recognition-saved-view/2'};
 for(const value of [
  {...staged,execution:{}},{...staged,planDigest:'a'.repeat(64)},{...staged,copied:{}},
  {...staged,outcomes:[item,item]},{...staged,outcomes:item},{...staged,outcomes:[{...item,output:badOutput}]},
  {...staged,outcomes:[{...item,status:'command_ready'}]},{...staged,outcomes:[{...item,id:'another'}]},
  {...staged,outcomes:[{...item,nodes:[]}]},{...staged,outcomes:[{...item,output:null}]},
  {...staged,outcomes:[{id:'request',status:'limited',output:{version:'cashneuro-recognition-saved-view'}}]},
 ]) {
  assert.deepEqual(inspectRecognitionSavedViewStaging(value,frame),{status:'invalid'});
  assert.equal(recognitionSavedViewReadBlocked(value,'Другой ответ',frame),true);
 }
 assert.equal(recognitionSavedViewReadBlocked(staged,'',frame),true,'valid shape is not admission');
 for(const version of ['cashneuro-recognition-scalar-gap/1',savingsHorizonClarificationVersion]){
  const ordinary={...staged,outcomes:[{id:'request',status:'clarify',nodes:[],pendingClarification:{version}}]};
  assert.deepEqual(inspectRecognitionSavedViewStaging(ordinary,frame),{status:'not_view'});
  assert.equal(recognitionSavedViewReadBlocked(ordinary,'Обычное уточнение',frame),false);
  for(const placeholder of [recognitionSavedCashViewPlaceholder,recognitionSavedDepositExplanationPlaceholder,recognitionSavedLoanExplanationPlaceholder])
   assert.equal(recognitionSavedViewReadBlocked(ordinary,placeholder,frame),true);
 }
});
