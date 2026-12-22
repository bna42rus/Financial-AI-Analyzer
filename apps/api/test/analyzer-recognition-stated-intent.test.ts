/** Source and single C07 catalogue frame only; not a provider, budget receipt or publication. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {admitStatedCalculatorIntent,bindRecognitionCalculatorQuery,offerStatedCalculatorIntent,proveRecognitionDepositIntentOffer,
 verifyRecognitionCalculatorCandidate} from '../src/analyzer-recognition-calculator-binding.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {projectRecognition,recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {partitionRecognitionQuotedReply} from '../src/analyzer-recognition-cases.ts';
import {prepareRecognitionDispatch,recognitionContract} from '../src/analyzer-recognition-dispatch.ts';
import type {RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'stated-offline',revision:'stated/1',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'offline-only',counterId:'test-counter',templateHash:'test-template',pathMaxRequestBytes:262144,
 maxRequestBytes:262144,contextLimit:16000,outputLimit:1000,p95Ms:2000,timeoutMs:10000,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const cases:ReadonlyArray<{owner:string;terms:string;metric:string;value:string;subject:string;operation:string;params:JsonObject}>=[{owner:'deposit',terms:'Вклад: срок 6 месяцев; сумма 2300 рублей; ставка 12% годовых; капитализация нет',metric:'ending',value:'243800',
 subject:'deposit',operation:'deposit_projection',params:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}},
 {owner:'savings_goal',terms:'Ежемесячный взнос на цель: цель 50000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев',metric:'monthly_addition',value:'800000',
 subject:'savings',operation:'goal_contribution',params:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.months':'6'}},
 {owner:'goal_term',terms:'Срок накопления: ежемесячное пополнение 3000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; цель 50000 рублей',metric:'months',value:'16',
 subject:'savings',operation:'goal_term',params:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.monthlyAddition':'300000'}}];
function extract(text:string,basis:JsonObject=base){const frame={requestId:'s',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)},s=issueRecognitionExtractionSource(frame,text,
 {basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(s.status,'issued');return s.source;}
for(const c of cases)test('single source-locked C07 recipe '+c.owner,async()=>{
 const raw={action:'compute',subject:c.subject,operation:c.operation,parameters:c.params},ask=c.terms+'. Какой будет итог?';
 assert.equal(bindRecognitionCalculatorQuery(extract(c.terms),base,b()).status,'proven');assert.equal(offerStatedCalculatorIntent(extract(c.terms),base,b()),null);
 if(c.owner!=='deposit')assert.equal(proveRecognitionDepositIntentOffer(extract(ask),base,b()),null,'old rehearsal remains deposit only');
 const tryRow=async(row:JsonObject,original=ask)=>{const s=extract(original),o=offerStatedCalculatorIntent(s,base,b());assert.ok(o);assert.equal(o.owner,c.owner);assert.equal(offerStatedCalculatorIntent(s,base,b()),null);
  const basis={...s.frame,contextDigest:recognitionDigest([])},plan=projectRecognition({candidates:[o.candidate],complete:true},basis,[],262144);assert.equal(plan.status,'projection_ready');
  const prep=await prepareRecognitionDispatch({original,context:[],projection:plan.projection,basis,deadline:13000,tailMs:1000,primaryProfileId:cert.primaryProfileId,
   deploymentScope:'test',requiredFeatures:[],maxOutputTokens:250},cert,{now:()=>1,current:async()=>true,countTokens:async(_body,wireDigest)=>({wireDigest,model:cert.model,method:'exact',counterId:cert.counterId,templateHash:cert.templateHash,inputBound:400})});assert.equal(prep.status,'ready');
  const decoded=partitionRecognitionQuotedReply(JSON.stringify({tasks:[row]}),prep.quote,plan.projection,b(),()=>o.owner);
  assert.equal(admitStatedCalculatorIntent({...o},decoded,plan.projection,s,base,b()),null);
  const answer=admitStatedCalculatorIntent(o,decoded,plan.projection,s,base,b());assert.equal(admitStatedCalculatorIntent(o,decoded,plan.projection,s,base,b()),null);
  if(answer)assert.ok(verifyRecognitionCalculatorCandidate(answer,answer.expectedTask,b()));return answer;};
 for(const source of [ask,'Какой будет итог? '+c.terms]){const p=await tryRow(raw,source);assert.ok(p);assert.equal(p.node.proof,'model_only');
  assert.ok(p.node.parameters);const calc=invokeRecognitionCalculator(recognitionExecutionKey(p.node),'registered',p.node.parameters,b());assert.equal(calc.kind,c.owner);
  const value=calc.kind==='deposit'?calc.endingMinor:'metrics' in calc?calc.metrics.find(m=>m.metricId===c.metric)?.value:undefined;
  assert.equal(value,c.value);}
 const [key]=Object.keys(c.params);assert.equal(await tryRow({...raw,parameters:{...c.params,[key!]:'777777777'}}),null);
 for(const text of [ask.replace(/\d+% годовых/u,'12% в месяц'),ask.replace(/\d+% годовых/u,'12%'),ask+' Затем покажи мои счета.',
  'Посчитай 12% от моего баланса. '+ask,ask.replace('рублей','долларов')])assert.equal(offerStatedCalculatorIntent(extract(text),base,b()),null,text);
 const old={...base,checkpointHead:'previous',checkpointMac:'old'};assert.equal(offerStatedCalculatorIntent(extract(ask,old),old,b()),null);
});
