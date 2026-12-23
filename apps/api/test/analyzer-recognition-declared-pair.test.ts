import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {offerStatedPair,readStatedPairProjection,quoteStatedPair,readStatedPairQuote,admitStatedPairReply,readCheckedStatedPair} from '../src/analyzer-recognition-stated-pair.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
function extract(text:string){const frame={requestId:'declared',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(base)};
 const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(r.status,'issued');return r.source;}
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'local',revision:'local',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'unconnected-test',counterId:'fixture',templateHash:'pair-layout',maxRequestBytes:262144,pathMaxRequestBytes:262144,contextLimit:8000,outputLimit:2048,p95Ms:25,timeoutMs:800,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const ports={now:()=>1,current:async()=>true,countTokens:async(_b:string,wireDigest:string)=>({wireDigest,model:cert.model,method:'exact' as const,counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})};
import {declaredExamples as examples} from './recognition-declared-finance-examples.ts';
const native='Посчитай 15% от 2847 рублей',cut='; отдельно: ';
function turn(text:string){return text.replace(/^(?:Посчитай|Вычисли|Рассчитай) /u,'')+'. Что получится?';}
for(const [owner,text,metric,value] of examples)test('declared C07 verifies manual premises before and after a single quote: '+owner,async()=>{
 const literal=bindRecognitionCalculatorQuery(extract(text),base,budget());assert.equal(literal.status,'proven');
 const clause=turn(text),s=extract(clause+cut+native);
 for(const old of ['original','registered_scalar'] as const)assert.equal(offerStatedPair(s,base,budget(),old),null);
 const o=offerStatedPair(s,base,budget(),'declared_finance');assert.ok(o,'missing offered role '+owner);assert.deepEqual(readStatedPairProjection(o,s,base),{sections:[{id:'part-1',candidate:'calc:'+owner,original:clause}],native:['part-2']});
 const token=await quoteStatedPair(o,s,base,cert,13000,ports);assert.ok(token);const q=readStatedPairQuote(token,o,s,base);assert.ok(q);
 assert.ok(!q.body.includes('2847'));assert.equal(JSON.parse(JSON.parse(q.body).messages[1].content).original,clause);
 const body=JSON.stringify({tasks:[literal.expectedTask]});assert.ok(Buffer.byteLength(body)<=q.bound.outputTokens);
 const checked=admitStatedPairReply(token,o,s,base,body,budget());assert.ok(checked);const nodes=readCheckedStatedPair(checked,o,s,base);assert.ok(nodes);
 assert.deepEqual(nodes.map(p=>p.node.proof),['model_only','true']);assert.deepEqual(nodes[0]!.node.parameters,literal.node.parameters);
 const n=nodes[0]!.node;const calc=invokeRecognitionCalculator(recognitionExecutionKey(n),n.variant!,n.parameters!,budget());
 const v='metrics' in calc?calc.metrics.find(m=>m.metricId===metric)?.value:Reflect.get(calc,metric);assert.equal(v,value);
});
test('two longer independent scopes reserve room for their actual reply; wrong enum/date or extra instructions cannot borrow a sibling proof',async()=>{
 const a=examples.find(x=>x[0]==='credit_holiday')![1],b=examples.find(x=>x[0]==='payoff_deadline')![1],s=extract(turn(b)+cut+turn(a));
 const tasks=[b,a].map(t=>{const x=bindRecognitionCalculatorQuery(extract(t),base,budget());assert.equal(x.status,'proven');return x.expectedTask;});
 for(const mutation of ['valid','date','enum','swapped','missing'] as const){
  const o=offerStatedPair(s,base,budget(),'declared_finance');assert.ok(o);assert.equal(await quoteStatedPair(o,s,base,cert,13000,ports,50),null);
  const t=await quoteStatedPair(o,s,base,cert,13000,ports);assert.ok(t);const q=readStatedPairQuote(t,o,s,base);assert.ok(q);assert.ok(q.bound.outputTokens>200);
  const rows=structuredClone(tasks);if(mutation==='date')(rows[0]!.parameters as JsonObject)['calendar.asOf']='2028-01-30';
  if(mutation==='enum')(rows[1]!.parameters as JsonObject)['loan.interestTreatment']='paid';
  if(mutation==='swapped')rows.reverse();if(mutation==='missing')rows.pop();
  assert.equal(!!admitStatedPairReply(t,o,s,base,JSON.stringify({tasks:rows}),budget()),mutation==='valid');
 }
 for(const bad of [a.replace('без погашения тела в период каникул; ',''),a.replace('12% годовых','12% в месяц'),b.replace('30 марта 2028 года','завтра'),b.replace('до даты: 30 марта 2028 года','до даты: из первого расчета')]){
  assert.equal(offerStatedPair(extract(turn(bad)+cut+native),base,budget(),'declared_finance'),null);
 }
});
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
test('typed public words can coincide with stock expense labels; a private account, standalone entity and quoted label never qualify',()=>{
 const stock=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
 function src(original:string,account:string|null){
  const accounts=account?[{id:'secret-account-test',name:account}]:[];
  const x=issueRecognitionCatalogSource({requestId:'stock',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(base)},original,
   {catalog:{accounts,categories:stock,counterparties:[]},exactNames:{categories:new Set(stock.map(x=>x.id)),accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
  assert.equal(x.status,'issued');return x.source;
 }
 const text=turn(examples.find(x=>x[0]==='credit_holiday')![1])+cut+native;
 const s=src(text,null);assert.ok(s.evidence.lexical.some(e=>e.kind==='entity'&&s.evidence.text.slice(e.start,e.end)==='проценты'));
 assert.ok(offerStatedPair(s,base,budget(),'declared_finance'));assert.equal(offerStatedPair(s,base,budget(),'registered_scalar'),null);
 for(const a of ['Проценты','процентами','отсрочка'])assert.equal(offerStatedPair(src(text,a),base,budget(),'declared_finance'),null);
 for(const t of [text.replace('присоединить проценты к долгу','проценты'),text.replace('присоединить проценты к долгу','присоединить «Проценты» к долгу'),text.replace('0 рублей.','0 рублей; категория Проценты.')]){
  assert.equal(offerStatedPair(src(t,null),base,budget(),'declared_finance'),null);
 }
});
