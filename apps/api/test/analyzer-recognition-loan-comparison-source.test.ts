import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { evaluateChecks, parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, bindRecognitionExplicitLoanComparison, isIssuedRecognitionExplicitLoanComparison,
  verifyRecognitionCalculatorCandidate } from '../src/analyzer-recognition-calculator-binding.ts';
import { recognitionCalculatorExecutionPorts } from '../src/analyzer-recognition-calculator-execution.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { readRecognitionLoanComparisonSource } from '../src/analyzer-recognition-loan-comparison-source.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,checkpointHead:null,checkpointMac:null};
const head='Сопоставьте два варианта кредита: первый вариант: ';
const terms='Кредит: сумма 12000 рублей; ставка 12% годовых; срок 3 месяца; схема дифференцированная';
const terms2='Кредит: схема дифференцированная; срок 4 месяца; ставка 12% годовых; сумма 12000 рублей';
const comparison=head+terms+'; второй вариант: '+terms2;
const strategies=head+terms2+'; досрочные взносы 2:3000 рублей уменьшить срок; второй вариант: '+terms2+'; досрочные взносы 2:3000 рублей уменьшить платеж';
function admission(text:string,data:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[],sharedSchemes=false){
  const frame={requestId:'hypothetical-loan-comparison',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(data)};
  const original=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
  assert.equal(original.status,'issued');
  return {source:original.source,result:bindRecognitionExplicitLoanComparison(original.source,data,budget(),sharedSchemes)};
}
async function execute(text:string,sharedSchemes=false){
  const {source,result}=admission(text,basis,[],sharedSchemes);assert.equal(result.status,'comparison',text+': '+JSON.stringify(result));
  const {pair}=result;assert.ok(isIssuedRecognitionExplicitLoanComparison(pair,source));
  assert.equal(isIssuedRecognitionExplicitLoanComparison({...pair},source),false);
  const split=readRecognitionLoanComparisonSource(source,budget(),sharedSchemes);assert.equal(split.status,'partition');
  assert.equal(bindRecognitionCalculatorQuery(source,basis,budget(),split.rows[0].extent).status,'unresolved','cannot use an issued span as one standalone option');
  const nodes=pair.proofs.map(p=>p.node),current=async()=>true,reject=async()=>false;
  const compiled=await compileRecognitionPlan({...source.frame,basis,nodes,bindings:[]},{current,verifyBinding:reject,
    verifyNode:async node=>pair.proofs.some(p=>isDeepStrictEqual(node,p.node)&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,budget()))},budget());
  assert.ok(compiled.envelope);
  const executed=await executeRecognitionPlan(compiled.envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
    verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_LOAN_COMPARISON_REFERENCE');},
    validateMaterialized:async(_s,_d,sources)=>!sources.length,classifyError:async()=>'global'},budget());
  assert.deepEqual(executed.metrics,{invocations:2,materializations:0});
  const sections=executed.outputs.map(row=>{
    const o=row.outputs[0];assert.equal(o?.key,recognitionResultKey);assert.ok(o.fact.quality==='exact');
    assert.equal(o.fact.type,'display_result');assert.equal(o.fact.referenceEligible,false);assert.deepEqual(o.fact.provenance.sourceReceipts,[]);
    return {calculation:o.fact.value};
  });
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedRecognitionExplicitLoanComparison(pair,source),false);
  return {sections,pair};
}

test('safe original boundaries preserve both complete native outputs; bare nonzero rates in nine original pairs stay unavailable',async()=>{
  const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
  const original=parseAcceptanceFixture(bytes.toString('utf8')).scenarios.filter(x=>/^(?:loan-different-offers|prepayment-two-strategies|prepayment-timing)-/u.test(x.id));
  const axes=new Set<string>();let passed=0,held=0,assertions=0;
  for(const entry of original){
    assert.equal(entry.turns.length,1);
    const turn=entry.turns[0]!;
    if(!entry.id.endsWith('-boundary')){
      assert.deepEqual(admission(turn.text).result,{status:'unresolved',reason:'both_explicit_loan_options_required'});held++;continue;
    }
    const {sections,pair}=await execute(turn.text);axes.add(pair.axis);
    assert.deepEqual(evaluateChecks({answer:{report:{sections}}},turn.checks),[],entry.id);
    assert.ok(pair.proofs.every(p=>p.obligations.some(o=>o.atom.normalization==='explicit_zero_fixed_loan_rate_invariant')));
    passed++;assertions+=turn.checks.length;
  }
  assert.deepEqual([passed,held,assertions],[3,9,82]);
  assert.deepEqual(axes,new Set(['terms','prepayment_timing','prepayment_strategy']));
});

test('annual supplied in both complete nonzero options; exact distinct prepayment strategy and whole input proof',async()=>{
  const {sections,pair}=await execute(comparison);assert.equal(pair.axis,'terms');
  assert.deepEqual(sections.map(s=>(s.calculation as JsonObject).totalPaidMinor),['1224000','1230000']);
  const {pair:prepayments}=await execute(strategies);assert.equal(prepayments.axis,'prepayment_strategy');
  assert.deepEqual(prepayments.proofs.map(p=>(p.node.parameters!['loan.prepayments'] as JsonObject[])[0]!['loan.prepayments.strategy']),['reduce_term','reduce_payment']);
  for(const [i,p] of pair.proofs.entries()){
    const label=p.obligations.find(o=>o.atom.role==='explicit_ordered_loan_alternative')!;
    assert.equal(comparison.slice(label.start,label.end),i===0?'первый вариант:':'второй вариант:');
    assert.equal(verifyRecognitionCalculatorCandidate(p,{...p.expectedTask,parameters:{...p.node.parameters,'loan.annualRate':'0'}},budget()),false);
  }
});

test('does not drop an option, synthesize terms, infer an action or compare unrelated loans/compound edits',()=>{
  for(const bad of [
    comparison.replace('12% годовых','12%'),comparison.replace('12% годовых','12% в месяц'),
    comparison.replace('12000 рублей','12000'),comparison.replace('12000 рублей','12000 USD'),
    comparison.replace('; схема дифференцированная; второй','; второй'),comparison.replace(terms2,terms),
    comparison.replace(terms2,terms2.replace('12000 рублей','16000 рублей')),
    comparison.replace('второй вариант','первый вариант'),comparison+'; вариант 3: '+terms,
    comparison+'; возьми кредит',comparison+'; отдельно: посчитай 17% от 100 рублей',
    comparison.replace('дифференцированная; второй','дифференцированная?; второй'),
    comparison.replace('12% годовых; срок','12% годовых؟; срок'),comparison+'？',comparison+'? ',
    comparison.replace(terms2,'Кредит: как в первом варианте'),comparison.replace(terms2,'Кредит: платежи из моей выписки'),
    strategies.replace('2:3000 рублей уменьшить срок','5:3000 рублей уменьшить срок'),
    strategies.replace('2:3000 рублей уменьшить срок','2:2500 рублей уменьшить срок'),
    strategies.replace('2:3000 рублей уменьшить срок','1:3000 рублей уменьшить срок'),
    strategies.replace('2:3000 рублей уменьшить срок','2:3000 рублей уменьшить срок и 2:100 рублей уменьшить срок'),
    strategies.replace('; досрочные взносы 2:3000 рублей уменьшить срок',''),
  ])assert.notEqual(admission(bad).result.status,'comparison',bad);
  assert.equal(admission(comparison,{...basis,checkpointHead:'known-active-head',checkpointMac:'mac'}).result.status,'unresolved');
  assert.equal(admission(comparison,{...basis,globalRevision:1,globalScope:'restricted',globalSnapshotDigest:'9'.repeat(64)}).result.status,'unresolved');
  assert.equal(admission(comparison,basis,[{name:'кредит',role:'account',id:'synthetic-named-account'}]).result.status,'unresolved');
});


test('synthetic asymmetric timing really leaves one native result and one unapplied event before C10 policy',async()=>{
  const fixed='Кредит: сумма 12000 рублей; ставка 0%; срок 12 месяцев; схема аннуитетная';
  const a=fixed+'; досрочные взносы 6:7000 рублей уменьшить срок и 7:500 рублей уменьшить срок';
  const b=fixed+'; досрочные взносы 2:7000 рублей уменьшить срок и 4:500 рублей уменьшить срок';
  const admitted=admission(head+a+'; второй вариант: '+b);
  assert.equal(admitted.result.status,'comparison');assert.equal(admitted.result.pair.axis,'prepayment_timing');
  const p=admitted.result.pair,current=async()=>true,reject=async()=>false;
  const plan=await compileRecognitionPlan({...admitted.source.frame,basis,nodes:p.proofs.map(x=>x.node),bindings:[]},{current,verifyBinding:reject,
    verifyNode:async node=>p.proofs.some(x=>isDeepStrictEqual(x.node,node)&&verifyRecognitionCalculatorCandidate(x,x.expectedTask,budget()))},budget());
  assert.ok(plan.envelope);
  const out=await executeRecognitionPlan(plan.envelope,{...recognitionCalculatorExecutionPorts(),current,claimExecution:current,
    verifyResultBinding:reject,materialize:async()=>{throw Error('UNEXPECTED_LOAN_COMPARISON_REFERENCE');},
    validateMaterialized:async(_s,_d,sources)=>!sources.length,classifyError:async()=>'global'},budget());
  assert.equal(out.status,'partial');
  assert.deepEqual(out.outputs.map(x=>x.outputs[0]?.fact.quality),['unavailable','exact']);
  assert.deepEqual(out.outputs[0]?.outputs[0]?.fact,{quality:'unavailable',reason:'calculator_unapplied_prepayment'});
});

const sharedLoan='Сравни аннуитетные и дифференцированные платежи: Кредит: сумма 12000 рублей; ставка 12% годовых; срок 3 месяца';
const reverseLoan='Сопоставьте дифференцированный и аннуитетный платёж: Кредит 9600 рублей под 15% годовых на 2 месяца.';

test('closed shared terms prove each explicit scheme on its own original span and preserve requested order',async()=>{
 for(const [text,terms,order,totals] of [
  [sharedLoan,['1200000','12','3'],['annuity','differentiated'],['1224080','1224000']],
  [reverseLoan,['960000','15','2'],['differentiated','annuity'],['978000','978037']],
  ['Сравни аннуитет и дифференцированные платежи: Кредит: срок 7 месяцев; ставка 0% годовых; сумма 7850 рублей',
   ['785000','0','7'],['annuity','differentiated'],['785000','785000']],
 ] as const){
  assert.equal(admission(text).result.status,'absent','closed by default');
  const {pair,sections}=await execute(text,true);assert.equal(pair.axis,'payment_scheme');
  assert.deepEqual(pair.proofs.map(x=>x.node.parameters?.['loan.payment']),order);
  for(const p of pair.proofs){
   assert.deepEqual(['loan.principal','loan.annualRate','loan.months'].map(k=>p.node.parameters?.[k]),terms);
   const proof=p.obligations.find(o=>o.id.endsWith(':loan.payment:value'));assert.ok(proof);
   const term=text.slice(proof.start,proof.end);
   assert.match(term,p.node.parameters?.['loan.payment']==='annuity'?/^аннуитет/u:/^дифференцирован/u);
  }
  assert.deepEqual(sections.map(x=>(x.calculation as JsonObject).totalPaidMinor),totals);
 }
});

test('shared scheme proof cannot infer currency/cadence, choose one scheme, inherit a term or clip a second action',()=>{
 for(const text of [
  sharedLoan.replace('12000 рублей','12000'),sharedLoan.replace('12000 рублей','12000 евро'),
  sharedLoan.replace('12% годовых','12%'),sharedLoan.replace('12% годовых','12% в месяц'),
  sharedLoan.replace('12% годовых','12% эффективных годовых'),sharedLoan.replace('12% годовых','0%'),
  sharedLoan.replace('3 месяца','3 недели'),sharedLoan.replace('3 месяца','как прежде'),
  sharedLoan.replace('аннуитетные и дифференцированные','аннуитетные и аннуитетные'),
  sharedLoan.replace('аннуитетные и дифференцированные','аннуитетные или дифференцированные'),
  sharedLoan.replace('аннуитетные и дифференцированные','аннуитетные и обычные'),
  sharedLoan.replace('Кредит:','Мой договор:'),sharedLoan+'; срок 4 месяца',
  sharedLoan+'; схема аннуитетная',sharedLoan+'; досрочные взносы 1:100 рублей уменьшить срок',
  sharedLoan+'; оформи кредит',sharedLoan.replace('аннуитетные','«аннуитетные»'),sharedLoan+'?',
 ])assert.notEqual(admission(text,basis,[],true).result.status,'comparison',text);
 assert.equal(admission(sharedLoan,{...basis,checkpointHead:'another-active-head',checkpointMac:'mac'},[],true).result.status,'unresolved');
 assert.equal(admission(sharedLoan,basis,[{name:'кредит',role:'account',id:'synthetic-named-account'}],true).result.status,'unresolved');
});
