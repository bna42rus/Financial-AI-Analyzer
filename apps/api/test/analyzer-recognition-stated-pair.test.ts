import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {offerStatedPair,readStatedPairProjection} from '../src/analyzer-recognition-stated-pair.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
const A='Вклад: сумма 2300 рублей; ставка 12% годовых; срок 6 месяцев; капитализация нет. Что получится?',B='Ежемесячный взнос на цель: цель 50000 рублей; начальная сумма 2000 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев. Какой будет итог?',N='Посчитай 15% от 2847 рублей';
function extract(text:string){const frame={requestId:'pair',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(base)};
 const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(r.status,'issued');return r.source;}
for(const [a,bb,ids,native] of [[A,B,['part-1','part-2'],[]],[N,A,['part-2'],['part-1']],[B,N,['part-1'],['part-2']],[A,A,['part-1','part-2'],[]]] as const){
 test('C04 proof over original disjoint clauses, no companion disclosure: '+a.slice(0,7)+' + '+bb.slice(0,7),()=>{
  const s=extract(a+'; отдельно: '+bb),pair=offerStatedPair(s,base,b());assert.ok(pair,'expected admitted independently sourced pair');const offer=readStatedPairProjection(pair,s,base);assert.ok(offer);
  assert.deepEqual(offer.sections.map(x=>x.id),ids);assert.deepEqual(offer.native,native);assert.deepEqual(offer.sections.map(x=>x.original),[a,bb].filter(x=>x!==N));assert.ok(!JSON.stringify(offer).includes('2847'));
  assert.equal(readStatedPairProjection({...pair},s,base),null);assert.equal(readStatedPairProjection(pair,s,{...base,globalRevision:1}),null);retireRecognitionExtractionSource(s);assert.equal(readStatedPairProjection(pair,s,base),null);
 });
}
test('no C07 offer for two local clauses, dependent, absent currency/cadence, unproved, quoted or private clause',()=>{
 for(const phrase of [N+'; отдельно: '+N,A+'; затем используй его результат: '+B,A+'; отдельно: '+B.replace('0% годовых','4%'),A+'; отдельно: '+B.replace('50000 рублей','50000 евро'),A+'; отдельно: покажи расходы по моему счёту',A+'; «отдельно»: '+B,A+'; отдельно: '+B+'; отдельно: '+N])assert.equal(offerStatedPair(extract(phrase),base,b()),null,phrase);
});

import {quoteStatedPair,readStatedPairQuote,admitStatedPairReply,readCheckedStatedPair} from '../src/analyzer-recognition-stated-pair.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {recognitionExecutionKey} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'pair-offline',revision:'pair/1',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'offline-only',counterId:'fixture',templateHash:'pair-layout',maxRequestBytes:262144,pathMaxRequestBytes:262144,contextLimit:8000,outputLimit:900,p95Ms:25,timeoutMs:800,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const da={action:'compute',subject:'deposit',operation:'deposit_projection',parameters:{'deposit.principal':'230000','deposit.annualRate':'12','deposit.months':'6','deposit.capitalization':false}};
const mb={action:'compute',subject:'savings',operation:'goal_contribution',parameters:{'savings.target':'5000000','savings.initialCapital':'200000','savings.annualRate':'0','savings.months':'6'}};
async function actual(a:string,bb:string,rows:readonly object[]){const s=extract(a+'; отдельно: '+bb),pair=offerStatedPair(s,base,b());assert.ok(pair);
 const t=await quoteStatedPair(pair,s,base,cert,13000,{now:()=>1,current:async()=>true,countTokens:async(_body,wireDigest)=>({wireDigest,model:cert.model,method:'exact',counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})});assert.ok(t);
 const q=readStatedPairQuote(t,pair,s,base);assert.ok(q);const payload=JSON.parse(JSON.parse(q.body).messages[1].content);assert.deepEqual(payload.context,[]);assert.ok(!q.body.includes('2847'));
 assert.equal(payload.original,a===N?bb:bb===N?a:s.evidence.text);assert.equal(admitStatedPairReply({...t},pair,s,base,JSON.stringify({tasks:rows}),b()),null);
 const result=admitStatedPairReply(t,pair,s,base,JSON.stringify({tasks:rows}),b());assert.equal(admitStatedPairReply(t,pair,s,base,JSON.stringify({tasks:rows}),b()),null);
 return result&&readCheckedStatedPair(result,pair,s,base);}
test('one genuine C07 wire, with either two scoped replies or a single unmodified clause and untouched local sibling',async()=>{
 for(const [a,bb,tasks] of [[A,B,[da,mb]],[B,A,[{...mb,id:'part-1'},{...da,id:'part-2'}]],[N,B,[mb]],[B,N,[mb]],[A,A,[da,da]]] as const){
  const nodes=await actual(a,bb,tasks);assert.ok(nodes);assert.deepEqual(nodes.map(p=>p.node.id),['part-1','part-2']);
  assert.deepEqual(nodes.map(p=>p.node.proof),[a,bb].map(x=>x===N?'true':'model_only'));
  for(const p of nodes){const params=p.node.parameters;assert.ok(params);const c=invokeRecognitionCalculator(recognitionExecutionKey(p.node),p.node.variant??'registered',params,b());
   if(c.kind==='deposit')assert.equal(c.endingMinor,'243800');else if(c.kind==='savings_goal')assert.equal(c.metrics.find(m=>m.metricId==='monthly_addition')?.value,'800000');}
 }
});
test('C07 declines swapped/additional/duplicated rows, copied IDs, missing scope and altered or borrowed financial values',async()=>{
 for(const rows of [[mb,da],[da],[da,mb,mb],[da,da],[{...da,id:'part-2'},mb],[da,{...mb,parameters:{...mb.parameters,'savings.initialCapital':'230000'}}],
  [da,{...mb,parameters:{...mb.parameters,'savings.target':{ref:'part-1',output:'ending'}}}],[{...da,conditions:{always:true}},mb]])assert.equal(await actual(A,B,rows),null);
});

import {recognitionIndependentSegments} from '../src/analyzer-recognition-branch-isolation.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
const scalarExamples=[
  ['loan_capacity','Рассчитай кредит под заданный платеж: ставка кредита: 0% годовых; ежемесячный платеж: 999,75 рублей в месяц; срок кредита: 12 месяцев; тип платежей: аннуитет'],
  ['loan_term','Посчитай срок погашения кредита: аннуитет; тело кредита: 11997 рублей; размер платежа: 999,75 рублей в месяц; годовая ставка: 0% годовых'],
  ['fee_tariff_bounded','Ограниченная комиссия: для одной операции по указанному тарифу; исходная сумма: 999,99 рублей; процент: 2%; постоянная часть комиссии: 10 рублей; минимальная комиссия: 2 рубля; потолок комиссии: 25 рублей; списанная комиссия: 28 рублей'],
  ['reserve','Рассчитай размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей'],
  ['cash_runway','Посчитай на сколько хватит денег: без доходов; уже накоплено: 2501 рубль; расходы на жизнь: 1000 рублей в месяц'],
  ['refinance','Вычисли рефинансирование: оба кредита аннуитетные; остаток долга: 12000 рублей; текущая ставка: 0% годовых; текущий срок: 12 месяцев; новая ставка: 0% годовых; новый срок: 24 месяца; разовые расходы: 200 рублей'],
  ['fee_tariff','Расчет комиссии: на одну операцию по заданному тарифу без минимума и максимума; исходная сумма: 999,99 рублей; процент: 2%; фиксированная комиссия: 10 рублей; фактическая комиссия: 28 рублей'],
 ] as const;
test('typed scalar-finance registry: locally proved finance siblings do not enter C07; a copied R17 range, unstated rule or cross-section input is not proof',async()=>{
 const scenarios=scalarExamples;
 for(const [owner,native] of scenarios){
  const s=extract(native+'; отдельно: '+A),segments=recognitionIndependentSegments(s,b());assert.ok(segments?.[0]);
  const local=bindRecognitionCalculatorQuery(s,base,b(),segments[0]);assert.equal(local.status,'proven',owner+': '+JSON.stringify(local));
  assert.equal(local.node.operation,owner);assert.equal(local.node.proof,'true');
  assert.equal(bindRecognitionCalculatorQuery(s,base,b(),{...segments[0]}).status,'unresolved','identical offsets must not suffice');
  const o=offerStatedPair(s,base,b());assert.ok(o,owner);const brief=readStatedPairProjection(o,s,base);assert.ok(brief);
  assert.deepEqual(brief.sections.map(x=>x.original),[A]);assert.deepEqual(brief.native,['part-1']);
 }
 const good=scenarios.find(x=>x[0]==='cash_runway')![1];for(const bad of [good.replace('без доходов; ',''),good.replace('1000 рублей в месяц','1000 рублей'),good.replace('2501 рубль','из раздела 2')]){
  assert.equal(offerStatedPair(extract(bad+'; отдельно: '+A),base,b()),null,bad);
 }
});

test('v2 only: seven registered role families admit only the same owned typed terms in the quoted independent extent',async()=>{
 for(const [owner,exact] of scalarExamples){
  const literal=bindRecognitionCalculatorQuery(extract(exact),base,b());assert.equal(literal.status,'proven',owner);
  const statement=exact.replace(/^(?:Рассчитай|Вычисли|Посчитай) /u,''),clause=statement+'. Что получится?';
  const s=extract(clause+'; отдельно: '+N);
  assert.equal(offerStatedPair(s,base,b()),null,owner+' is not in the old interpreted-family policy');
  const o=offerStatedPair(s,base,b(),'registered_scalar');assert.ok(o,owner+': explicit contingent scope');
  const scope=readStatedPairProjection(o,s,base);assert.ok(scope);assert.deepEqual(scope.sections,[{id:'part-1',candidate:'calc:'+owner,original:clause}]);assert.deepEqual(scope.native,['part-2']);
  const q=await quoteStatedPair(o,s,base,cert,13000,{now:()=>1,current:async()=>true,countTokens:async(_b,wireDigest)=>({wireDigest,model:cert.model,method:'exact',counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})});assert.ok(q);
  const result=admitStatedPairReply(q,o,s,base,JSON.stringify({tasks:[literal.expectedTask]}),b());
  assert.ok(result,owner+': row must match the checked registry and all units/premises');const nodes=readCheckedStatedPair(result,o,s,base);assert.ok(nodes);
  assert.equal(nodes[0]?.node.operation,owner);assert.equal(nodes[0]?.node.proof,'model_only');assert.deepEqual(nodes[0]?.node.parameters,literal.node.parameters);assert.equal(nodes[1]?.node.proof,'true');
 }
});
test('expanded interpretation still refuses unknown income, wrong APR cadence, wrong cashflow unit, fee bounds and values borrowed from the other branch',async()=>{
 const get=(owner:string)=>scalarExamples.find(x=>x[0]===owner)![1].replace(/^(?:Рассчитай|Вычисли|Посчитай) /u,'');
 // The registered cash-buffer expense policy proves monthly cadence from
 // a complete explicit role label. Removing only the redundant unit suffix
 // does not make this original source ambiguous; retain it as a positive control.
 const labelled=get('reserve').replace('1250,50 рублей в месяц','1250,50 рублей');
 const labelledSource=extract(labelled+'. Что получится?; отдельно: '+N);
 const labelledOffer=offerStatedPair(labelledSource,base,b(),'registered_scalar');
 assert.ok(labelledOffer,'explicit monthly role is independently sufficient');
 assert.deepEqual(readStatedPairProjection(labelledOffer,labelledSource,base)?.sections,
  [{id:'part-1',candidate:'calc:reserve',original:labelled+'. Что получится?'}]);
 for(const malformed of [labelled.replace('траты в месяц:','траты:'),
   get('reserve').replace('1250,50 рублей в месяц','1250,50 рублей в год'),
   get('cash_runway').replace('без доходов; ',''),
   get('refinance').replace('оба кредита аннуитетные; ',''),
   get('loan_capacity').replace('0% годовых','2% за месяц'),
   get('fee_tariff_bounded').replace('потолок комиссии: 25 рублей; ','')]){
  assert.equal(offerStatedPair(extract(malformed+'. Что получится?; отдельно: '+N),base,b(),'registered_scalar'),null,malformed);
 }
 const reserveText=get('reserve'),text=reserveText+'. Что получится?; отдельно: '+N,original=scalarExamples.find(x=>x[0]==='reserve')![1];
 const fixed=bindRecognitionCalculatorQuery(extract(original),base,b());assert.equal(fixed.status,'proven');
 for(const changed of [{'budget.available':'284700'},{'budget.reserveMonths':'2'},{'budget.monthlyExpenses':{ref:'part-2',output:'share'}}]){
  const source=extract(text),o=offerStatedPair(source,base,b(),'registered_scalar');assert.ok(o);
  const t=await quoteStatedPair(o,source,base,cert,13000,{now:()=>1,current:async()=>true,countTokens:async(_b,wireDigest)=>({wireDigest,model:cert.model,method:'exact',counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})});assert.ok(t);
  const row:Record<string,unknown>={...fixed.expectedTask,parameters:{...fixed.node.parameters,...changed}};
  assert.equal(admitStatedPairReply(t,o,source,base,JSON.stringify({tasks:[row]}),b()),null);
 }
});
test('two supported cases of one public fee operation remain distinct in either order; case inference cannot borrow the other scope',async()=>{
 const names=['fee_tariff','fee_tariff_bounded'] as const;
 const data=names.map(name=>{const phrase=scalarExamples.find(x=>x[0]===name)![1],p=bindRecognitionCalculatorQuery(extract(phrase),base,b());assert.equal(p.status,'proven');return {clause:phrase+'. Что получится?',task:p.expectedTask,owner:name};});
 for(const reverse of [false,true])for(const swap of [false,true]){
  const list=reverse?[data[1]!,data[0]!]:data,s=extract(list.map(x=>x.clause).join('; отдельно: ')),o=offerStatedPair(s,base,b(),'registered_scalar');assert.ok(o);
  const t=await quoteStatedPair(o,s,base,cert,13000,{now:()=>1,current:async()=>true,countTokens:async(_b,wireDigest)=>({wireDigest,model:cert.model,method:'exact',counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})});assert.ok(t);
  const rows=list.map(x=>x.task);if(swap)rows.reverse();const check=admitStatedPairReply(t,o,s,base,JSON.stringify({tasks:rows}),b());
  if(swap)assert.equal(check,null);else {assert.ok(check);assert.deepEqual(readCheckedStatedPair(check,o,s,base)?.map(p=>p.node.operation),list.map(x=>x.owner));}
 }
});
test('the frozen portfolio coupon mode «отдельно» is not an independent financial subtask',async()=>{
 const {readFileSync}=await import('node:fs'),{parseAcceptanceFixture}=await import('../../../scripts/analyzer-acceptance-fixture.ts');
 const f=parseAcceptanceFixture(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url),'utf8'));
 const text=f.scenarios.find(s=>s.id==='portfolio-cashflows')?.turns[0]?.text;assert.ok(text?.includes('режим купонов: отдельно'));
 const s=extract(text!);assert.equal(offerStatedPair(s,base,b()),null);assert.equal(offerStatedPair(s,base,b(),'registered_scalar'),null);
});
