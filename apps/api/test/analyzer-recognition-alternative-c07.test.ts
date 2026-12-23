import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,offerStatedCalculatorIntent,admitStatedCalculatorIntent} from '../src/analyzer-recognition-calculator-binding.ts';
import {statedSingletonOutputBound} from '../src/analyzer-recognition-stated-application.ts';
import {recognitionExecutionKey,projectRecognition} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {offerStatedPair,readStatedPairProjection,quoteStatedPair,readStatedPairQuote,admitStatedPairReply,readCheckedStatedPair} from '../src/analyzer-recognition-stated-pair.ts';
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionContract,prepareRecognitionDispatch,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {partitionRecognitionQuotedReply} from '../src/analyzer-recognition-cases.ts';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {alternativeExamples as examples,alternativeReplies as replies} from './recognition-alternative-c07-examples.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
const stock=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
function extract(original:string,account:string|null=null){const frame={requestId:'alternative',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(base)};
 const accounts=account?[{id:'secret-account-test',name:account}]:[];
 const x=issueRecognitionCatalogSource(frame,original,{catalog:{accounts,categories:stock,counterparties:[]},exactNames:{categories:new Set(stock.map(x=>x.id)),accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
 assert.equal(x.status,'issued');return x.source;
}
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'local',revision:'local',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'unconnected-test',counterId:'fixture',templateHash:'pair-layout',maxRequestBytes:262144,pathMaxRequestBytes:262144,contextLimit:8000,outputLimit:2048,p95Ms:25,timeoutMs:800,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const ports={now:()=>1,current:async()=>true,countTokens:async(_b:string,wireDigest:string)=>({wireDigest,model:cert.model,method:'exact' as const,counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})};
const N='Посчитай 15% от 2847 рублей',cut='; отдельно: ';
function clause(text:string){return text.replace(/^(?:Посчитай|Вычисли|Рассчитай) /u,'')+'. Что получится?';}
async function singleton(text:string,task:JsonObject){
 const s=extract(text);assert.equal(offerStatedCalculatorIntent(s,base,budget()),null);assert.equal(offerStatedCalculatorIntent(s,base,budget(),true),null);
 const o=offerStatedCalculatorIntent(s,base,budget(),'alternative_finance');assert.ok(o,text);
 assert.equal(o.version,'cashneuro-stated-calculator-intent/3');
 const maxOutputTokens=statedSingletonOutputBound(o,s);assert.ok(maxOutputTokens);
 const qb={...s.frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:[o.candidate],complete:true},qb,[],cert.maxRequestBytes);assert.equal(p.status,'projection_ready');
 const q=await prepareRecognitionDispatch({original:text,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:cert.primaryProfileId,requiredFeatures:[],maxOutputTokens,deadline:13000,tailMs:2000},cert,ports);assert.equal(q.status,'ready');
 const body=JSON.stringify({tasks:[task]});assert.ok(Buffer.byteLength(body)<=q.quote.bound.outputTokens);
 assert.equal(JSON.parse(JSON.parse(q.quote.body).messages[1].content).original,text);
 return admitStatedCalculatorIntent(o,partitionRecognitionQuotedReply(body,q.quote,p.projection,budget(),()=>o.owner),p.projection,s,base,budget());
}
for(const [kind,text,metric,value] of examples)test('banking alternatives with fully stated terms: native, singleton /3 and scoped pair /4: '+kind,async()=>{
 const literal=bindRecognitionCalculatorQuery(extract(text),base,budget());assert.equal(literal.status,'proven');assert.equal(offerStatedCalculatorIntent(extract(text),base,budget(),'alternative_finance'),null);
 const stated=clause(text),single=await singleton(stated,replies[kind] as JsonObject);assert.ok(single);assert.equal(single.node.proof,'model_only');assert.deepEqual(single.node.parameters,literal.node.parameters);
 const n=single.node,c=invokeRecognitionCalculator(recognitionExecutionKey(n),n.variant!,n.parameters!,budget());
 assert.ok('metrics' in c);assert.equal(c.metrics.find(m=>metric.startsWith('label:')?m.label===metric.slice(6)&&m.metricId===undefined:m.metricId===metric)?.value,value);
 for(const original of [stated+cut+N,N+cut+stated]){
  const s=extract(original);for(const old of ['original','registered_scalar','declared_finance'] as const)assert.equal(offerStatedPair(s,base,budget(),old),null);
  const pair=offerStatedPair(s,base,budget(),'alternative_finance');assert.ok(pair,kind+':'+original);assert.equal(pair.version,'cashneuro-stated-independent-calculation/4');
  assert.deepEqual(readStatedPairProjection(pair,s,base)?.sections.map(x=>x.original),[stated]);
  const tok=await quoteStatedPair(pair,s,base,cert,13000,ports);assert.ok(tok);const q=readStatedPairQuote(tok,pair,s,base);assert.ok(q);assert.ok(!q.body.includes('2847'));
  const check=admitStatedPairReply(tok,pair,s,base,JSON.stringify({tasks:[replies[kind]]}),budget());assert.ok(check);
  const nodes=readCheckedStatedPair(check,pair,s,base);assert.ok(nodes);
  assert.deepEqual(nodes.find(x=>x.node.operation===kind)?.node.parameters,literal.node.parameters);assert.equal(nodes.find(x=>x.node.operation==='percentage')?.node.proof,'true');
 }
});
test('wrong interest basis, hidden fee and cross-scope assumptions remain unavailable; whole personal named-formula and bonus rows are never offered',async()=>{
 const t=examples.find(x=>x[0]==='savings_rate_change')![1],q=clause(t);
 const seed=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-scenario-adapters.json',import.meta.url),'utf8'));
 const bonus=seed.scenarios.find(x=>x.id.startsWith('bonus-goal-')&&!x.turns[0]!.text.includes('ставка 12%'))?.turns[0]?.text;assert.ok(bonus);
 const allocation='Распределение по приоритетам за месяц: зарплата нетто: 100000 рублей в месяц; расходы на жизнь: 60000 рублей в месяц; приоритеты: «Личное» = 30000 рублей | «Ремонт» = 20000 рублей | «Резерв» = 10000 рублей';
 for(const native of [bonus,allocation,'Вычисли показатель «Личный резерв»: B = 4,25 рубля; формула A − B; A = -6,75 рубля']){
  assert.equal(bindRecognitionCalculatorQuery(extract(native),base,budget()).status,'proven');
  assert.equal(offerStatedCalculatorIntent(extract(native),base,budget(),'alternative_finance'),null);
  assert.equal(offerStatedPair(extract(q+cut+native),base,budget(),'alternative_finance'),null);
 }
 const neg=[q.replace('365 дней','360 дней'),q.replace('20% годовых','20% в месяц'),q.replace('без налога и издержек; ',''),q.replace('простые проценты с округлением в конце; ',''),q.replace('20% годовых','ставка из другого расчёта'),
  'Вычисли показатель «Личный резерв»: B = 4,25 рубля; формула A − B; A = -6,75 рубля. Что получится?'];
 for(const text of neg){assert.equal(offerStatedCalculatorIntent(extract(text),base,budget(),'alternative_finance'),null);assert.equal(offerStatedPair(extract(text+cut+N),base,budget(),'alternative_finance'),null);}
 assert.equal(offerStatedCalculatorIntent(extract(q,'Проценты'),base,budget(),'alternative_finance'),null);
 const changed={...replies.savings_rate_change,parameters:{...replies.savings_rate_change.parameters,'scenario.yearDays':'366'}} as JsonObject;
 assert.equal(await singleton(q,changed),null);
});
