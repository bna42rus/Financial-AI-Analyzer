import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, bindRecognitionLoanResultQuery, isIssuedRecognitionLoanResult } from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionLoanResultScope, proveRecognitionLoanResultScope } from '../src/analyzer-recognition-loan-result-scope.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';

const terms='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 2 месяца; схема аннуитет';
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
  checkpointHead:null,checkpointMac:null};
const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
const generic={id:'category',name:'Проценты',role:'category'};
function extraction(text:string,entities=[generic],b=basis){
 const frame={requestId:'synthetic-role-test',basisDigest:recognitionDigest(b),sourceDigest:recognitionDigest(text)};
 const x=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(x.status,'issued');
 return x.source;
}
const from=(tail:string,base=terms)=>extraction(base+'. '+tail);

test('one loan output role comes from one complete pinned label, separate from the loan terms',()=>{
 for(const [text,output] of [
  ['Сколько всего выплатить?','loan.total_paid'],
  ['Покажи: общая сумма выплат.','loan.total_paid'],
  ['Посчитай проценты по кредиту.','loan.interest'],
  ['Покажи: переплата процентами.','loan.interest'],
  ['Назови рассчитанный ежемесячный платёж.','loan.payment'],
  ['Покажи тело кредита.','loan.principal'],
  ['Покажи рассчитанный срок погашения.','loan.months'],
 ]){
  const source=from(text!),scope=proveRecognitionLoanResultScope(source,basis,budget());
  assert.ok(scope,text);
  assert.equal(isIssuedRecognitionLoanResultScope(scope,source),true);
  assert.equal(source.evidence.text.slice(scope.terms.start,scope.terms.end),terms);
  assert.equal(source.evidence.text.slice(scope.request.start,scope.request.end),text);
  const proof=bindRecognitionLoanResultQuery(source,basis,budget());
  assert.equal(proof?.status,'proven',text);
  assert.equal(proof.node.proof,'true');
  assert.deepEqual(proof.node.requestedOutputs,[output]);
  assert.deepEqual(proof.node.parameters,{'loan.principal':'1200000','loan.annualRate':'12','loan.months':'2','loan.payment':'annuity'});
  assert.deepEqual(Object.keys(proof.expectedTask).sort(),['action','id','operation','parameters','subject']);
  assert.ok(isIssuedRecognitionLoanResult(proof,source));
  assert.equal(isIssuedRecognitionLoanResult(structuredClone(proof),source),false);
  assert.equal(isIssuedRecognitionLoanResult(proof,extraction(source.evidence.text)),false);
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedRecognitionLoanResult(proof,source),false);
 }
 const complete=bindRecognitionCalculatorQuery(extraction('Рассчитай '+terms+'.'),basis,budget());
 assert.equal(complete.status,'proven');
 assert.equal(complete.node.requestedOutputs,undefined,'ordinary native display remains unchanged');
});

test('open how much, row schedule and varying payments cannot become a scalar or a remembered choice',()=>{
 for(const [tail,base,reason] of [
  ['Сколько я заплачу?',terms,'unspecified'],
  ['Сколько мне нужно платить?',terms,'unspecified'],
  ['Покажи график платежей.',terms,'schedule'],
  ['Назови рассчитанный ежемесячный платёж.',terms.replace('аннуитет','дифференцированные платежи'),'varying_payment'],
 ]){
  const source=from(tail!,base),proof=bindRecognitionLoanResultQuery(source,basis,budget());
  assert.equal(proof?.status,'guide',tail);
  assert.equal(proof.reason,reason);
  for(const key of ['node','output','pendingClarification'])assert.ok(!(key in proof));
 }
 const differentiated=from('Сколько всего выплатить?',terms.replace('аннуитет','дифференцированные платежи'));
 assert.equal(bindRecognitionLoanResultQuery(differentiated,basis,budget())?.status,'proven');
});

test('scope never treats multiple results, unknown roles, live data or missing terms as a deterministic calculation',()=>{
 for(const text of [
  terms+'. Покажи проценты по кредиту и общую сумму выплат.',
  terms+'. Покажи проценты по кредиту за октябрь.',
  terms+'. Покажи сумму из предыдущего кредита.',
  terms+'. Покажи экономию процентов.',
  terms+'. Покажи процентную ставку.',
  terms+'. Покажи 20 процентов.',
  terms+'. Покажи проценты по кредиту. А теперь оплати.',
  terms+'. Покажи проценты по кредиту. Сколько всего выплатить?',
  terms+'. Не показывай проценты по кредиту.',
  terms+'. Покажи «проценты по кредиту».',
  terms.replace('12% годовых','12% в месяц')+'. Сколько всего выплатить?',
  terms.replace('12% годовых','12%')+'. Сколько всего выплатить?',
  terms.replace('12000 рублей','12000')+'. Сколько всего выплатить?',
  terms.replace('12000 рублей','12000 долларов')+'. Сколько всего выплатить?',
  terms.replace('Кредит:','Мой кредит:')+'. Сколько всего выплатить?',
  terms+'; досрочные платежи: 1:1000 рублей сократить срок. Сколько всего выплатить?',
  'Сколько всего выплатить?',
 ])assert.equal(bindRecognitionLoanResultQuery(extraction(text),basis,budget()),null,text);
 for(const entity of [{id:'account',name:'Кредит',role:'account'},{id:'category',name:'Проценты по кредиту',role:'category'}]){
  assert.equal(bindRecognitionLoanResultQuery(extraction(terms+'. Покажи проценты по кредиту.',[entity]),basis,budget()),null);
 }
 const restricted={...basis,globalRevision:2};
 assert.equal(bindRecognitionLoanResultQuery(extraction(terms+'. Сколько всего выплатить?',[],restricted),restricted,budget()),null);
});
