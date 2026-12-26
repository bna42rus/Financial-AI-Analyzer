import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weakUnderstandingCall,nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {strongPilotUnderstanding} from '../src/analyzer-next-strong-pilot.ts';
import {bindFreshScenarioReply,projectFreshScenarios} from '../src/analyzer-next-scenario-projection.ts';
import {assistantWireBody,createCloudAssistantModel} from '../src/assistant-transport.ts';
import {nextCallFingerprint,nextModelCall} from '../src/analyzer-next-model-call.ts';
import {parseIntent} from '../../../packages/analyzer/src/next/intent.ts';
const f=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
const q=f.scenarios.find((s:any)=>s.id==='alternative-free-numbered').turns[0].text;
const input=(question=q):any=>({version:'cashneuro-analyzer-next-workflow/1',date:'2026-11-15',question,context:{active:null,pending:null,tasks:[]}});
const calculator=(s:any):string[]=>s&&typeof s==='object'?[...(s.properties?.calculator?.enum??[]),...Object.values(s).flatMap(calculator)]:[];
const info=(c:any)=>c.input.scenarioProjection;
test('all offered calculators and their typed values remain reachable without a closed family proof; exact default/historical/strong fingerprints replay',()=>{
 const i=input(),previous=nextUnderstandingCall(i),check=(compact:boolean)=>weakUnderstandingCall(i,undefined,compact);
 const all=new Set(calculator(previous.schema));assert.equal(all.size,50);
 for(const compact of [false,true]){
  const c=check(compact);assert.equal((c.input as any).operandContract.operands.length,2);assert.equal((c.input as any).operandContract.operands.every((o:any)=>o.mode==='use_source'),true);
  assert.deepEqual(new Set(calculator(projectFreshScenarios(previous,i).schema)),all);
  const bound={modelVersion:'openai/gpt-oss-120b',outputTokens:2400};
  assert.ok(Buffer.byteLength(assistantWireBody(c,bound,'cashneuro-intent-prototype/1'))<65536);
  const old=compact?'2b29e6648702f4c76b2d1cf2251126c6286aff4a4beb3fd706d13bb4d3a4a5cf':'6cec290303675b7199ba9771d25a4d12433fe1fb4232de5539e6134c8fa559a6';
  for(const fingerprint of [old,nextCallFingerprint(c)])assert.equal(nextCallFingerprint(weakUnderstandingCall(i,{phase:'understand',fingerprint} as any,compact)),fingerprint);
 }
 assert.equal((strongPilotUnderstanding(i).input as any).operandContract.operands.length,2);
 const old='a8ad82d53a2d6a722f48c12895cb7154f6f013e569a126e714950486c86e20f0';
 assert.equal(nextCallFingerprint(strongPilotUnderstanding(i,{phase:'understand',fingerprint:old} as any)),old);
});
test('unknown operand preserves the callable registry; uniquely labelled operands expose exactly those families; unknown/new fields cannot execute',()=>{
 const i=input('Сравни новые варианты по итоговой сумме: вариант 1: Вклад: сумма 100000 рублей; ставка 0%; срок 12 месяцев; капитализация да; вариант 2: график накоплений: двенадцать процентов за год без новых взносов');
 const p=projectFreshScenarios(nextUnderstandingCall(i),i);
 assert.equal(info(p).mode,'identified');assert.deepEqual(new Set(calculator(p.schema)),new Set(['deposit','savings_schedule']));
 assert.equal(info(p).parts[0].proven,true);assert.equal(info(p).parts[1].proven,undefined);
 const known=info(p).parts[0];const steps=[{key:'v1',sourceQuote:known.sourceQuote,after:[],bindings:[],intent:{provenStep:'v1'}}];
 const value={relevance:'financial',intent:{action:'report',parameters:{steps}}};
 const rebound=bindFreshScenarioReply(value,p,i.question);assert.equal(rebound.intent.parameters.steps[0].intent.parameters.calculator,'deposit');
 for(const change of [{sourceQuote:'вклад'},{key:'v2'},{intent:{provenStep:'v1',edits:[]}},{intent:{action:'calculate',calculator:'loan'}}]){
  assert.throws(()=>bindFreshScenarioReply({...value,intent:{action:'report',steps:[{...steps[0],...change}]}},p,i.question),/SCOPE/);
 }
 const child=rebound.intent.parameters.steps[0].intent;
 assert.throws(()=>parseIntent({...child,parameters:{...child.parameters,calculator:'unregistered_reader'}}));
 assert.throws(()=>parseIntent({...child,parameters:{...child.parameters,edits:[{field:'holidayMonths',op:'set',quote:'12',value:12}]}}));
 const unknown=input(),legacy=nextUnderstandingCall(unknown),schema:any=structuredClone(legacy.schema);
 const calc=schema.anyOf[0].properties.intent.properties.parameters.properties.steps.items.properties.intent.anyOf[0].properties.parameters.anyOf;
 const next=structuredClone(calc[0]);next.properties.calculator.enum=['future_registered_formula'];calc.push(next);
 const updated=projectFreshScenarios({...legacy,schema},unknown);
 assert.ok(calculator(updated.schema).includes('future_registered_formula'));assert.equal(info(updated).mode,'catalog');
 assert.equal(projectFreshScenarios(legacy,input('Сравни полученный результат с текущим остатком')),legacy);
});
test('hard real-wire byte limit stays in force at 98304 with no reservation/fetch on the first extra byte',async()=>{
 const bound={modelVersion:'openai/gpt-oss-120b',outputTokens:2400},c=weakUnderstandingCall(input(),undefined,false);
 const bytes=Buffer.byteLength(assistantWireBody(c,bound,'cashneuro-intent-prototype/1'));
 const fits={...c,prompt:c.prompt+'x'.repeat(98304-bytes)};
 let fetches=0,reserves=0;
 const model=createCloudAssistantModel({apiKey:'synthetic-local-no-network'},async()=>{fetches++;return Response.json({model:bound.modelVersion,usage:{prompt_tokens:2,completion_tokens:2,total_tokens:4},choices:[{finish_reason:'stop',message:{role:'assistant',tool_calls:[],content:'{}'}}]});},'assistant','cashneuro-intent-prototype/1');
 await model.complete(fits,async()=>{reserves++;});assert.equal(fetches,1);assert.equal(reserves,1);
 const tooLarge={...fits,prompt:fits.prompt+'x'},journal:any={receipt:{calls:[]},reserve:async()=>{reserves++;}};
 await assert.rejects(nextModelCall(model,journal,tooLarge),/ASSISTANT_REQUEST_CONTEXT_LIMIT/);assert.equal(fetches,1);assert.equal(reserves,1);assert.deepEqual(journal.receipt.calls,[]);
});
