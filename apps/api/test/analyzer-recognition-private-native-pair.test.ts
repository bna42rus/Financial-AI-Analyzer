import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,bindRecognitionPrivateNativeSegment} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {recognitionIndependentSegments} from '../src/analyzer-recognition-branch-isolation.ts';
import {offerStatedPair,readStatedPairProjection,quoteStatedPair,readStatedPairQuote,admitStatedPairReply,readCheckedStatedPair} from '../src/analyzer-recognition-stated-pair.ts';
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {alternativeExamples,alternativeReplies} from './recognition-alternative-c07-examples.ts';
import {privateNativeExamples as cases} from './recognition-private-native-segment-examples.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
const stock=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
function extract(original:string){const frame={requestId:'private-native',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(base)};
 const x=issueRecognitionCatalogSource(frame,original,{catalog:{accounts:[],categories:stock,counterparties:[]},exactNames:{categories:new Set(stock.map(x=>x.id)),accounts:new Set<string>(),counterparties:new Set<string>()}},budget());
 assert.equal(x.status,'issued');return x.source;
}
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'local',revision:'local',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'unconnected-test',counterId:'fixture',templateHash:'pair-layout',maxRequestBytes:262144,pathMaxRequestBytes:262144,contextLimit:8000,outputLimit:2048,p95Ms:25,timeoutMs:800,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const ports={now:()=>1,current:async()=>true,countTokens:async(_b:string,wireDigest:string)=>({wireDigest,model:cert.model,method:'exact' as const,counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})};
const publicClause=alternativeExamples[0]![1].replace(/^Рассчитай /u,'')+'. Что получится?',cut='; отдельно: ';
for(const [kind,text,metric,value,secret] of cases)test('private native sibling never discloses authored label or operands: '+kind,async()=>{
 const literal=bindRecognitionCalculatorQuery(extract(text),base,budget());assert.equal(literal.status,'proven',kind);
 for(const [i,original] of [text+cut+publicClause,publicClause+cut+text].entries()){
  const s=extract(original),segments=recognitionIndependentSegments(s,budget());assert.ok(segments);assert.equal(segments.length,2);
  assert.equal(bindRecognitionPrivateNativeSegment(s,base,{...segments[i]!},budget()),null);
  const local=bindRecognitionPrivateNativeSegment(s,base,segments[i]!,budget());assert.ok(local,kind+':'+i);assert.deepEqual(local.node.parameters,literal.node.parameters);
  for(const old of ['original','registered_scalar','declared_finance','alternative_finance'] as const)assert.equal(offerStatedPair(s,base,budget(),old),null);
  const p=offerStatedPair(s,base,budget(),'private_native');assert.ok(p,kind+':'+i);assert.equal(p.version,'cashneuro-stated-independent-calculation/5');
  const o=readStatedPairProjection(p,s,base);assert.deepEqual(o?.sections.map(x=>x.original),[publicClause]);assert.deepEqual(o?.native,['part-'+(i+1)]);
  const t=await quoteStatedPair(p,s,base,cert,13000,ports);assert.ok(t);const q=readStatedPairQuote(t,p,s,base);assert.ok(q);
  const payload=JSON.parse(JSON.parse(q.body).messages[1].content);assert.equal(payload.original,publicClause);assert.deepEqual(payload.context,[]);assert.ok(!payload.original.includes(secret));assert.ok(!payload.original.includes(text));
  const checked=admitStatedPairReply(t,p,s,base,JSON.stringify({tasks:[alternativeReplies.deposit_net]}),budget());assert.ok(checked);
  const nodes=readCheckedStatedPair(checked,p,s,base);assert.ok(nodes);
  assert.deepEqual(nodes.map(p=>p.node.proof),i===0?['true','model_only']:['model_only','true']);
  const n=nodes[i]!.node,c=invokeRecognitionCalculator(recognitionExecutionKey(n),n.variant!,n.parameters!,budget());
  assert.ok('metrics' in c);assert.equal(c.metrics.find(m=>m.metricId===metric)?.value,value);
  assert.deepEqual(c,invokeRecognitionCalculator(recognitionExecutionKey(literal.node),literal.node.variant!,literal.node.parameters!,budget()));
 }
});
test('unproved private quote, dependent/extra clause, cross-scope values, copied scope and model-owned labels are not authorized',async()=>{
 const t=cases[0]![1],safe=t+cut+publicClause;
 for(const bad of [safe.replace('формула A − B','формула A**B'),safe.replace('4,25 рубля','из второго расчёта'),safe.replace(cut,'; затем: '),
  safe.replace('ставка вклада: 12% годовых','ставка вклада: «12% годовых»'),safe+'; отдельно: '+publicClause,
  safe.replace('«Личный исходный остаток»','«A» «B»'),publicClause+cut+publicClause]){
  assert.equal(offerStatedPair(extract(bad),base,budget(),'private_native'),null,bad);
 }
 const s=extract(safe),p=offerStatedPair(s,base,budget(),'private_native');assert.ok(p);
 const token=await quoteStatedPair(p,s,base,cert,13000,ports);assert.ok(token);
 const bad={...alternativeReplies.deposit_net,parameters:{...alternativeReplies.deposit_net.parameters,'deposit.principal':'425'}} as JsonObject;
 assert.equal(admitStatedPairReply(token,p,s,base,JSON.stringify({tasks:[bad]}),budget()),null);
});
import {bindPrivateNativeCalculatorGroup,livePrivateNativeCalculatorGroup} from '../src/analyzer-recognition-stated-pair.ts';
test('all-local complex-native group uses the same absolute proof partition for every exact branch; no C07 grant',()=>{
 const natural='Посчитай 15% от 2847 рублей';
 for(const rows of [[cases[0]!,cases[3]!],[cases[6]!,cases[5]!,cases[1]!],cases.slice(0,5),[cases[2]!,cases[4]!]]){
  const original=rows.map(c=>c[1]).join(cut),s=extract(original),segments=recognitionIndependentSegments(s,budget());assert.ok(segments);
  const group=bindPrivateNativeCalculatorGroup(s,base,segments,budget());assert.ok(group,original);
  assert.ok(livePrivateNativeCalculatorGroup(group,s,base));assert.equal(livePrivateNativeCalculatorGroup({...group},s,base),false);
  assert.deepEqual(group.proofs.map(x=>x.node.operation),rows.map(r=>r[0]));assert.deepEqual(group.proofs.map(x=>x.node.id),rows.map((_,i)=>'part-'+(i+1)));
  for(const [i,p] of group.proofs.entries()){assert.equal(p.node.proof,'true');assert.equal(p.frame.sourceDigest,s.frame.sourceDigest);
   const whole=bindRecognitionCalculatorQuery(extract(rows[i]![1]),base,budget());assert.equal(whole.status,'proven');assert.deepEqual(p.node.parameters,whole.node.parameters);}
  for(const policy of ['original','registered_scalar','declared_finance','alternative_finance','private_native'] as const)assert.equal(offerStatedPair(s,base,budget(),policy),null);
  assert.equal(bindPrivateNativeCalculatorGroup(s,base,segments.map(x=>({...x})),budget()),null);
 }
 const s=extract(cases[6]![1]+cut+natural),segments=recognitionIndependentSegments(s,budget());assert.ok(segments);
 const group=bindPrivateNativeCalculatorGroup(s,base,segments,budget());assert.ok(group);assert.deepEqual(group.proofs.map(x=>x.node.operation),['bonus_goal','percentage']);
 for(const text of [cases[0]![1]+cut+cases[6]![1].replace('рублей','долларов'),
  cases[0]![1].replace('формула A − B','формула из второго раздела')+cut+natural,
  cases[0]![1]+cut+publicClause,
  natural+cut+natural]){
  const source=extract(text),s=recognitionIndependentSegments(source,budget());assert.ok(s);assert.equal(bindPrivateNativeCalculatorGroup(source,base,s,budget()),null);
 }
});
