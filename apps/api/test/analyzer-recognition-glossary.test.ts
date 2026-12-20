import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { financialConceptText,financialGlossaryVersion,findFinancialGlossaryTerm } from '../../../packages/analyzer/src/financial-concepts.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { executeRecognitionPlan } from '../src/analyzer-recognition-execute.ts';
import { issueRecognitionExtractionSource,retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionGlossary,recognitionGlossaryExecutionKey,recognitionGlossaryPorts,recognitionGlossaryProjection,projectRecognitionGlossaryOffer,
  verifyRecognitionGlossary } from '../src/analyzer-recognition-glossary.ts';
import { compileRecognitionPlan } from '../src/analyzer-recognition-plan.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const basis:JsonObject={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
function issue(text:string,entities:{id:string;name:string;role:string}[]=[]){
  const frame={requestId:'unit',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)};
  const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,entities,complete:true},b());
  assert.equal(result.status,'issued',text);
  return result.source;
}
const expected=(text:string)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
const root=new URL('../../../docs/architecture/analyzer-v2/fixtures/',import.meta.url);
type FrozenFixture = {
  scenarios: {
    id:string;
    turns:{text:string;status:string;checks:{path:string;op:string;value?:string}[]}[];
  }[];
};
const fixture=(file:string)=>JSON.parse(readFileSync(new URL(file+'.json',root),'utf8')) as FrozenFixture;

test('pinned original one-term explanation variants use exact existing definitions and no model',()=>{
  const selected=[
    ...fixture('empty-context-and-explanations').scenarios.filter(x=>/^concept-(annuity|capitalization)-/u.test(x.id)),
    ...fixture('empty-calculators-and-routes').scenarios.filter(x=>/-definition$/u.test(x.id)),
  ];
  assert.equal(selected.length,11);
  for(const entry of selected)for(const t of entry.turns){
    const source=issue(t.text), offer=bindRecognitionGlossary(source,basis,b());
    assert.equal(offer?.route,'local',t.text);
    const proof=verifyRecognitionGlossary(offer!,source,null,b());
    assert.ok(proof,t.text);
    assert.deepEqual(proof.expectedTask,expected(t.text));
    assert.equal(proof.node.proof,'true');
    const definition=findFinancialGlossaryTerm(offer!.concept)!.definition;
    assert.equal(financialConceptText(t.text),definition);
    for(const check of t.checks)
      if(check.path==='answer.text'&&check.op==='contains')assert.ok(definition.includes(check.value!),t.text);
  }
  for(const t of fixture('empty-context-and-explanations').scenarios.filter(x=>/^concept-(prepayment|cashflow)-/u.test(x.id)).flatMap(x=>x.turns))
    assert.equal(bindRecognitionGlossary(issue(t.text),basis,b()),null,t.text);
});

test('one semantic classifier cannot supply a new topic, quote, output, effect or authority',async()=>{
  for(const text of ['Термин: аннуитетный платёж. О чём тут вообще речь?','Капитализация — какой смысл скрывается за этим словом?']){
    const source=issue(text), offer=bindRecognitionGlossary(source,basis,b());
    assert.equal(offer?.route,'interpret',text);
    assert.deepEqual(recognitionGlossaryProjection(offer!),{kind:'public_glossary_term',term:offer!.concept,
      glossaryVersion:financialGlossaryVersion,allowedIntent:'explain_one_known_concept_or_abstain'});
    const proof=verifyRecognitionGlossary(offer!,source,{...expected(text),id:'t1'},b());
    assert.ok(proof);
    assert.equal(proof.node.proof,'model_only');
    assert.equal(verifyRecognitionGlossary(offer!,source,null,b()),null);
    assert.equal(verifyRecognitionGlossary(structuredClone(offer!),source,expected(text),b()),null);
    for(const candidate of [{...expected(text),action:'compute'},{...expected(text),subject:'account'},
      {...expected(text),parameters:{financial_question:'Что такое капитализация?'}},
      {...expected(text),parameters:{financial_question:text,definition:'injected'}},
      {...expected(text),presentation:{format:'table'}},{...expected(text),emit:false}])
      assert.equal(verifyRecognitionGlossary(offer!,source,candidate,b()),null);
    const ports=recognitionGlossaryPorts(proof);
    const graph=await compileRecognitionPlan({...proof.frame,basis,nodes:[proof.node],bindings:[]},{...ports,current:async()=>true},b());
    assert.ok(graph.envelope);
    assert.deepEqual(graph.envelope.plan.steps,[{id:'definition',action:'explain',subject:recognitionGlossaryExecutionKey,
      inputs:expected(text).parameters}]);
    assert.deepEqual(graph.envelope.plan.outputs,[{ref:'definition',output:'result.display'}]);
    const result=await executeRecognitionPlan(graph.envelope,{...ports,current:async()=>true,claimExecution:async()=>true,
      classifyError:async()=>'global'},b());
    assert.equal(result.status,'ok');
    assert.deepEqual(result.metrics,{invocations:1,materializations:0});
    const resultFact=result.outputs[0]?.outputs[0]?.fact;
    assert.ok(resultFact?.quality==='exact');
    assert.equal(resultFact.referenceEligible,false);
    assert.equal(resultFact.value,findFinancialGlossaryTerm(offer!.concept)!.definition);
    assert.throws(()=>recognitionGlossaryPorts(structuredClone(proof)),/ANALYZER_GLOSSARY_PROOF_REQUIRED/u);
    retireRecognitionExtractionSource(source);
    assert.equal(verifyRecognitionGlossary(offer!,source,expected(text),b()),null);
  }
});

test('unsupported goals, PII, effects, references or guessing do not qualify for dispatch',()=>{
  for(const text of ['Объясни, почему досрочное погашение снижает переплату.',
    'Какие данные нужны для расчёта процентов по кредитке?', 'Термин: аннуитетный платёж. Что выгоднее для моего кредита?',
    'Термин: аннуитетный платёж. Марина, о чём речь?', 'Термин: капитализация. О чём речь? Меня зовут Николай Николаев.',
    'Термин: капитализация. О чём речь? 79001234567', 'Термин: капитализация. О чём речь? person@example.test',
    'Термин: капитализация. О чём речь? Открой вклад', 'Термин: капитализация. Не поясняй.',
    'Термин: капитализация. Какой вклад открыть?', 'Термин: капитализация. Какой смысл в моём прошлом расчёте?',
    'Термин: капитализация и аннуитет. О чём речь?', 'Кто-то сказал «объясни капитализацию»', 'Термин: неизвестное понятие. О чём речь?']){
    assert.equal(bindRecognitionGlossary(issue(text),basis,b()),null,text);
  }
  const longer='Расскажи про сложные проценты.';
  for(const name of ['Проценты','сложные']){
    const source=issue(longer,[{name,id:'local',role:'category'}]), topic=bindRecognitionGlossary(source,basis,b());
    assert.equal(topic?.route,'local');
    assert.ok(verifyRecognitionGlossary(topic!,source,null,b()));
  }
  for(const name of ['сложные проценты','Расскажи','про сложные']){
    assert.equal(bindRecognitionGlossary(issue(longer,[{name,id:'local',role:'category'}]),basis,b()),null,name);
  }
  assert.equal(bindRecognitionGlossary(issue('Термин: сложные проценты. О чём тут речь?',
    [{name:'Проценты',id:'local',role:'category'}]),basis,b()),null,'no overlapping dynamic alias in the model lane');
  const q='Термин: капитализация. О чём речь?';
  assert.equal(bindRecognitionGlossary(issue(q,[{id:'local',name:'Капитализация',role:'account'}]),basis,b()),null);
  assert.equal(bindRecognitionGlossary(issue(q),{...basis,accessRevision:'changed'},b()),null);
});

test('C07 permits a narrow explanatory slice only for a current, independently bound whole source and one request',()=>{
 const original='Термин: аннуитетный платёж. О чём тут вообще речь?',source=issue(original),other=issue(original);
 const offer=bindRecognitionGlossary(source,basis,b())!;assert.equal(offer.route,'interpret');
 const needs=[{id:'request'}],scope=projectRecognitionGlossaryOffer(offer,source,needs)!;
 assert.equal(scope.fullSource,true);assert.equal(scope.canValidate,true);assert.equal(scope.complete,true);
 assert.deepEqual(scope.candidates,['family:explanation']);assert.deepEqual(scope.context,[recognitionGlossaryProjection(offer)]);
 for(const n of [[],[{id:'other'}],[{id:'request'},{id:'second'}]])assert.equal(projectRecognitionGlossaryOffer(offer,source,n),null);
 assert.equal(projectRecognitionGlossaryOffer(offer,other,needs),null);
 assert.equal(projectRecognitionGlossaryOffer(structuredClone(offer),source,needs),null);
 const local=issue('Что такое капитализация?'),localOffer=bindRecognitionGlossary(local,basis,b())!;
 assert.equal(localOffer.route,'local');assert.equal(projectRecognitionGlossaryOffer(localOffer,local,needs),null);
 assert.equal(bindRecognitionGlossary(issue(original+' И рассчитай доход.'),basis,b()),null);
 retireRecognitionExtractionSource(source);assert.equal(projectRecognitionGlossaryOffer(offer,source,needs),null);
});
