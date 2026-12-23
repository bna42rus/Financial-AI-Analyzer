import test from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {registeredMonthlyFinanceRolePolicy} from '../src/analyzer-recognition-literal-normalization.ts';
import {monthlyExamples,shortenedMonthlyHeading,excludedMonthlyHeadings} from './recognition-month-heading-examples.ts';
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0};
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
function proof(text:string){
 const frame={requestId:'monthly-source-only',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
 const source=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(source.status,'issued');
 try{return bindRecognitionCalculatorQuery(source.source,basis,budget());}finally{retireRecognitionExtractionSource(source.source);}
}
test('registered expense and insurance roles supply monthly dimension; loan/card payment units remain explicit',()=>{
 for(const [text,owner] of monthlyExamples){
  const short=shortenedMonthlyHeading(text);assert.notEqual(short,text,owner);
  const a=proof(text),b=proof(short);assert.equal(a.status,'proven',owner);assert.equal(b.status,'proven',owner);
  assert.equal(b.node.operation,owner);assert.deepEqual(a.node.parameters,b.node.parameters);
  const claims=b.obligations.filter(x=>x.atom.normalization===registeredMonthlyFinanceRolePolicy);assert.ok(claims.length>=2,owner);
  assert.ok(claims.every(x=>x.atom.unit==='RUB'),'raw RUB must not be presented as explicitly written rubles/month');
 }
 for(const text of excludedMonthlyHeadings)assert.notEqual(proof(text).status,'proven',text);
});
