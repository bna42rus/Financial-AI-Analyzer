import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindRecognitionZeroBaseChange,isIssuedZeroBaseProof,recognitionZeroBasePorts,absoluteZeroBaseNode,relativeZeroBaseNode} from '../src/analyzer-recognition-zero-base.ts';
import {literalZeroBaseDiagnosticLane,publicCandidateLiteralZeroBase} from './recognition-public-10a-candidate-zero-base.ts';
import {selectedPublicCandidates} from './recognition-public-10a-candidate-input.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={globalRevision:0,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const issue=(text:string,alt=basis,entities:{id:string;name:string;role:string}[]=[])=>{
 const frame={requestId:'private-synthetic-unit',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(alt)};
 const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,entities,complete:true},budget());
 assert.equal(issued.status,'issued',text);
 return issued.source;
};
test('two existing typed formulas distinguish exact absolute change from undefined relative change and require a live source',()=>{
 for(const [text,minor] of [['Рост с 0 до 1000 рублей в процентах.','100000'],
  ['Снижение с 0 до −300,50 ₽ в процентном выражении.','-30050'],
  ['Изменение с 0 до 0 рублей в процентах.','0']] as const){
  const source=issue(text),p=bindRecognitionZeroBaseChange(source,basis,budget());assert.ok(p,text);
  assert.equal(p.absoluteMinor,minor);
  assert.deepEqual(p.proofs.map(x=>x.node.id),[absoluteZeroBaseNode,relativeZeroBaseNode]);
  assert.deepEqual(p.proofs.map(x=>x.node.parameters?.['formula.expression']),['b-a','(b-a)/a']);
  assert.ok(p.proofs.every(x=>x.node.operation==='financial_expression'&&isIssuedZeroBaseProof(x,source)));
  assert.equal(isIssuedZeroBaseProof(structuredClone(p.proofs[0]),source),false);
  assert.throws(()=>recognitionZeroBasePorts(structuredClone(p)),/UNISSUED/u);
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedZeroBaseProof(p.proofs[0],source),false);
  assert.throws(()=>recognitionZeroBasePorts(p),/UNISSUED/u);
 }
});
test('nonzero, foreign scope, ambiguous currency/direction, copied proof and unconsumed action cannot use zero-base adapter',()=>{
 for(const text of ['Рост с 1 до 1000 рублей в процентах.','Рост с 0 USD до 1000 рублей в процентах.','Рост с 0 до 1000 в процентах.',
  'Рост с 0 до 2000,005 рублей в процентах.','Снижение с 0 до 1000 рублей в процентах.',
  'Рост с 0 до 1000 рублей в процентах; переведи деньги','Рост с 0 до «1000 рублей» в процентах.'])
  assert.equal(bindRecognitionZeroBaseChange(issue(text),basis,budget()),null,text);
 const t='Рост с 0 до 1000 рублей в процентах.';
 assert.equal(bindRecognitionZeroBaseChange(issue(t),{...basis,globalRevision:1},budget()),null);
 assert.equal(bindRecognitionZeroBaseChange(issue(t,basis,[{id:'foo',name:'Рост',role:'account'}]),basis,budget()),null);
 assert.equal(bindRecognitionZeroBaseChange(issue(t),basis,recognitionWorkBudget(1000,()=>0,4)),null);
});
test('public zero-base checker reads original whole RUB but a copied scope cannot drive the approved candidate',()=>{
 const text='Рост с 0 до 2000 рублей в процентах.';
 assert.deepEqual(publicCandidateLiteralZeroBase(text),{endRubles:'2000',absoluteMinor:'200000'});
 assert.equal(publicCandidateLiteralZeroBase('Рост с 1 до 2000 рублей в процентах.'),null);
 const row=Object.freeze({id:'CAN-O05-06-2',dataset:'candidate-2' as const,family:5,turns:[text],lane:literalZeroBaseDiagnosticLane});
 const forged=Object.freeze({datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],cases:[row],factSources:{}});
 assert.throws(()=>selectedPublicCandidates(forged,'candidate-2',[row.id]),/INPUT_CHANGED/u);
});
