import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {possibleRecognitionLoanTermsOpening,matchesRecognitionCalculatorClarificationShape,bindRecognitionCalculatorOrClarification} from '../src/analyzer-recognition-calculator-binding.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {isIssuedRecognitionLoanTermsGap,isIssuedRecognitionLoanTermsResolution,loanTermsGapVersion,recognitionLoanTermsGapPrompt,
 matchesRecognitionLoanTermsGapShape,proveRecognitionLoanTermsGap,proposeRecognitionLoanTermsGapReply,recognitionFixedProductGapSlots,reissueRecognitionLoanTermsGapSource}
 from '../src/analyzer-recognition-loan-terms-gap.ts';

import {prepareRecognitionLoanPaymentPair} from '../src/analyzer-recognition-loan-payment-pair.ts';
import {verifyRecognitionLoanTermsSemantic} from '../src/analyzer-recognition-loan-terms-semantics.ts';
import {recognitionCheckpointVersion} from '../src/analyzer-recognition-read-contract.ts';
import {validLoanTermsExpected} from '../src/analyzer-recognition-loan-terms-c10.ts';
import type {Expected} from '../src/analyzer-recognition-read-contract.ts';

test('admission prefilter uses registered loan names, and never authorizes or reads other families',()=>{
 for(const t of ['Кредит на 15 лет','ЗАЁМ: срок 12 месяцев','Займ на 1 год','Потребительский кредит: сумма 1000 рублей',
  '  Рассчитайте   кредит: сумма кредита: 50000 ₽','Вычисли расчёт кредита: срок кредита: 12 месяцев'])
  assert.equal(possibleRecognitionLoanTermsOpening(t),true,t);
 for(const t of ['Рассчитай вклад: сумма 100000 рублей','Сколько я потратил?','Сравни кредит и вклад',
   'Покажи выплаты по кредиту за октябрь','Пересчитай без капитализации','Рассчитай'])
  assert.equal(possibleRecognitionLoanTermsOpening(t),false,t);
 const source='Кредит неизвестно какой';
 assert.ok(possibleRecognitionLoanTermsOpening(source));assert.notEqual(pendingOrUnresolved(source),'loan_terms_gap');
});

function pendingOrUnresolved(text:string){
 const src=source(text,'prior');
 try{return proveRecognitionLoanTermsGap(src,prior,budget()).status;}finally{retireRecognitionExtractionSource(src);}
}

test('signed multi-gap scope rejects unknown and mutually exclusive adapters',()=>{
 const e:Expected={loanTermsVersion:loanTermsGapVersion,checkpointHead:null,checkpointMac:null,recognitionScopeVersion:1,
  erasureRevision:'0',globalRevision:0,dataRevision:'0',accessRevision:'0',timezone:'Europe/Moscow'};
 assert.equal(validLoanTermsExpected(e,true),true);
 assert.equal(validLoanTermsExpected(e,false),false);
 for(const key of ['depositEdit','expenseCategoryAdapter','recurringHistoryAdapter','futureCapability','clarificationProtocol'])
  assert.equal(validLoanTermsExpected({...e,[key]:'not-an-authority'},true),false,key);
});

const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const prior:JsonObject={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 asOf:'2026-12-18T19:00:00.000Z',checkpointHead:null,checkpointMac:null};
function source(text:string,requestId:string,basis=prior,entities:{name:string;id:string;role:string}[]=[]){
 const basisDigest=recognitionDigest(basis),r=issueRecognitionExtractionSource({requestId,sourceDigest:recognitionDigest(text),basisDigest},
  text,{complete:true,entities,basisDigest},budget());assert.equal(r.status,'issued',text);return r.source;
}
function pending(text='Кредит на 15 лет'){
 const first=source(text,'prior'),r=proveRecognitionLoanTermsGap(first,prior,budget());
 assert.equal(r.status,'loan_terms_gap',text);
 return {text,first,gap:r.gap};
}
function follow(p:ReturnType<typeof pending>,text:string,changes:Partial<JsonObject>={}){
 const basis={...prior,checkpointHead:p.first.frame.requestId,checkpointMac:'f'.repeat(64),
  clarificationProtocol:loanTermsGapVersion,clarificationTargetDigest:recognitionDigest(p.gap),
  asOf:'2026-12-18T19:01:00.000Z',...changes};
 const s=source(text,'reply',basis);
 return {source:s,basis,result:proposeRecognitionLoanTermsGapReply(p.gap,p.text.length,prior,s,basis,budget())};
}

test('C04 emits ordered typed missing principal and rate; one source keeps the stated duration, no calculator or invented method',()=>{
 const p=pending();
 assert.deepEqual(p.gap.draft.parameters,{'loan.months':'180'});
 assert.deepEqual(p.gap.missing.map(({path,unit})=>[path,unit]),[[['loan.principal'],'RUB'],[['loan.annualRate'],'percent_per_year']]);
 assert.match(recognitionLoanTermsGapPrompt(p.gap).text,/сумма кредита в рублях.*ставка/u);
 assert.ok(isIssuedRecognitionLoanTermsGap(p.gap,p.first));
 assert.ok(!isIssuedRecognitionLoanTermsGap(structuredClone(p.gap),p.first));
 assert.equal(Object.hasOwn(p.gap,'node'),false);
 assert.ok(matchesRecognitionLoanTermsGapShape(structuredClone(p.gap),budget(),p.text.length));
 assert.equal(matchesRecognitionLoanTermsGapShape({...p.gap,missing:[...p.gap.missing].reverse()},budget(),p.text.length),false);
 assert.equal(matchesRecognitionLoanTermsGapShape({...p.gap,obligations:p.gap.obligations.slice(1)},budget(),p.text.length),false);
 retireRecognitionExtractionSource(p.first);
 assert.ok(!isIssuedRecognitionLoanTermsGap(p.gap,p.first));
 for(const text of ['Кредит','Кредит на 0 месяцев','Кредит на 601 месяц','Кредит на 12 дней','Кредит на 12 месяцев и оформи',
   'Кредит на 12–15 лет','Кредит на 12 месяцев на 15 лет','Кредит на 12 месяцев под 8%',
   'Вклад 10000 рублей на 12 месяцев без капитализации']){
   assert.equal(proveRecognitionLoanTermsGap(source(text,'prior'),prior,budget()).status,'unresolved',text);
 }
 assert.equal(proveRecognitionLoanTermsGap(source('Кредит на 12 месяцев','prior',prior,
   [{name:'кредит',id:'some-account',role:'account'}]),prior,budget()).status,'unresolved');
});

test('both frozen B055 replies request explicit currency instead of manufacturing RUB; explicit positive analogues satisfy C06',()=>{
 for(const [text,invalid,valid,principal,months] of [
  ['Кредит на 15 лет','500к, 0%','500000 рублей, 0%','50000000','180'],
  ['Кредит на 12 месяцев','Исправь срок на 24 месяца, сумма кредита 120к, ставка 0%',
   'Исправь срок на 24 месяца, сумма кредита 120000 рублей, ставка 0%','12000000','24']
 ] as const){
  const p=pending(text);
  assert.deepEqual(follow(p,invalid).result,{status:'clarification_required',reason:'explicit_currency_required',path:['loan.principal']});
  const out=follow(p,valid);assert.equal(out.result.status,'completion_proposed',valid);
  const proof=out.result.result;
  assert.deepEqual(proof.terms,{'loan.principal':principal,'loan.annualRate':'0','loan.months':months});
  assert.deepEqual(proof.payment,{kind:'registered_policy',policy:'loan_payment_enumeration/1',values:['annuity','differentiated']});
  assert.ok(isIssuedRecognitionLoanTermsResolution(proof,out.source));
  assert.ok(!isIssuedRecognitionLoanTermsResolution(structuredClone(proof),out.source));
  const rate=proof.obligations.find(o=>o.atom.normalization==='explicit_zero_fixed_loan_rate_invariant')?.atom;
  assert.equal(rate?.unit,'percent');
  assert.equal(proof.inherited.some(o=>o.atom.role==='loan.months'),months==='180');
  assert.equal(proof.obligations.some(o=>o.atom.role==='explicit_slot_replacement'),months==='24');
  retireRecognitionExtractionSource(out.source);
  assert.ok(!isIssuedRecognitionLoanTermsResolution(proof,out.source));
 }
});

test('role binding is order-insensitive, nonzero requires its full cadence, only explicit correction can replace a known value',()=>{
 const p=pending('Рассчитай кредит: срок кредита: 12 месяцев; сумма кредита: 120000 рублей');
 assert.deepEqual(p.gap.missing.map(x=>x.path),[['loan.annualRate']]);
 const a=follow(p,'Тип платежей: аннуитет; годовая ставка: 9,5% годовых');
 assert.equal(a.result.status,'completion_proposed');
 assert.deepEqual(a.result.result.payment,{kind:'explicit',value:'annuity'});
 assert.equal(a.result.result.terms['loan.annualRate'],'9.5');
 assert.equal(a.result.result.terms['loan.months'],'12');
 for(const text of ['ставка 9%','ставка 9% в месяц','ставка вклада: 9% годовых',
    'Срок кредита 24 месяца, 0%', 'Измени: 24 месяца, 0%',
    'Измени срок на 24 месяца, ещё 25 месяцев, 0%', '0% и оформи кредит','0%?',
    '0%; 0%','0%, «10% годовых»','0%; досрочные платежи: 500 ₽']){
   assert.equal(follow(p,text).result.status,'invalid_reply',text);
 }
 const scaled=follow(pending(),'0%, 500 тыс. рублей').result;
 assert.equal(scaled.status,'completion_proposed');
 assert.equal(scaled.result.terms['loan.principal'],'50000000');
 const noFull=follow(pending(),'0%').result;
 assert.deepEqual(noFull,{status:'clarification_required',reason:'remaining_material_fields',missing:['loan.principal']});
});

test('scope, source, digest and chronological checks fail closed; prior single-slot deposit contract remains unchanged',()=>{
 const p=pending();
 for(const change of [{ownerId:'another'},{chatId:'other'},{chatEpoch:'another'},{generation:'other'},{checkpointHead:'other'},
  {checkpointMac:null},{dataRevision:'8'},{accessRevision:'4'},{erasureRevision:'1'},
  {globalSnapshotDigest:'b'.repeat(64)},{asOf:'2026-12-18T18:59:59.000Z'},{clarificationTargetDigest:'0'.repeat(64)},
  {clarificationProtocol:'cashneuro-recognition-scalar-gap/1'},{purchaseAmountAdapter:'cashneuro-recognition-purchase-amount/1'}])
  assert.equal(follow(p,'500000 рублей, 0%',change).result.status,'invalid_reply');
 const draft=bindRecognitionCalculatorOrClarification(source('Рассчитай вклад 10000 ₽ на 12 месяцев без капитализации','old'),prior,budget());
 assert.equal(draft.status,'clarification_pending');
 assert.ok(matchesRecognitionCalculatorClarificationShape(draft.gap,budget()));
 const addressed=recognitionFixedProductGapSlots('deposit',['deposit.annualRate'],budget());
 assert.deepEqual(addressed,[{path:draft.gap.path,unit:draft.gap.unit,descriptorDigest:draft.gap.descriptorDigest}]);
 assert.equal(recognitionFixedProductGapSlots('deposit',['loan.annualRate'],budget()),null);
});

test('a persisted clone cannot mint a C06 proof; exact authorized original reissue and retirement are enforced',()=>{
 const p=pending(),persisted=structuredClone(p.gap),again={...p,gap:persisted};
 assert.equal(follow(again,'500000 ₽, 0%.').result.status,'invalid_reply');
 assert.equal(reissueRecognitionLoanTermsGapSource({...persisted,missing:[]},p.first,prior,budget()),null);
 const original=source(p.text,'prior'),revived=reissueRecognitionLoanTermsGapSource(persisted,original,prior,budget());
 assert.ok(revived);
 const x=follow({...p,first:original,gap:revived},'500000 ₽, 0%.');
 assert.equal(x.result.status,'completion_proposed');
 assert.ok(isIssuedRecognitionLoanTermsResolution(x.result.result,x.source));
 retireRecognitionExtractionSource(original);
 assert.ok(!isIssuedRecognitionLoanTermsResolution(x.result.result,x.source));
});


test('a whole meta-question targets only the missing signed roles; it cannot change loan terms or run a calculator',()=>{
 const one=pending('Кредит 120000 рублей на 12 месяцев'),several=pending('Кредит на 15 лет');
 for(const [draft,question,tail] of [
  [one,'Какие именно данные нужны и почему ты без них не можешь ответить точно?','annualRate'],
  [one,'Зачем нужна годовая ставка?','annualRate'],[several,'Что ещё уточнить?','principal+annualRate']
 ] as const){
  const f=follow(draft,question);
  assert.deepEqual(f.result,{status:'gap_information',branch:'loan-gap-information-v1:'+tail});
  retireRecognitionExtractionSource(f.source);
 }
 for(const q of ['Какой срок?','Зачем нужна ставка? Возьми 20%.','Что ещё уточнить? Отмени кредит.',
  '«Какие именно данные нужны?»','Не спрашивай, зачем нужна ставка','Ставка: 7% в месяц']){
  assert.notEqual(follow(one,q).result.status,'gap_information',q);
 }
 assert.equal(follow(one,'Зачем нужна ставка?',{accessRevision:'200'}).result.status,'invalid_reply');
 retireRecognitionExtractionSource(one.first);assert.equal(follow(one,'Что ещё нужно?').result.status,'invalid_reply');
 retireRecognitionExtractionSource(several.first);
});


test('continuation Semantic requires the exact issued reply, exact parent and the two rechecked native bindings',()=>{
 const p=pending('Кредит 120000 рублей на 12 месяцев'),f=follow(p,'Ставка: 7% годовых');
 assert.equal(f.result.status,'completion_proposed');
 const a={kind:'complete' as const,result:f.result.result,source:f.source,original:p.first,parent:{gap:p.gap,
  digest:recognitionDigest(p.gap),basis:prior,text:p.text,checkpoint:{version:recognitionCheckpointVersion,head:'prior',mac:'f'.repeat(64)}}} as const;
 const pair=prepareRecognitionLoanPaymentPair(a.result,a.source,f.basis,isIssuedRecognitionLoanTermsResolution,budget());
 assert.ok(pair);
 const approved=verifyRecognitionLoanTermsSemantic(a,f.basis,pair.nodes,budget());assert.ok(approved);
 assert.equal(approved.semantic.tasks.length,2);
 assert.equal(approved.proofs[0]?.node.parameters?.['loan.annualRate'],'7');
 assert.equal(approved.proofs[0]?.node.parameters?.['loan.principal'],'12000000');
 for(const candidate of [
  {...a,result:structuredClone(a.result)},
  {...a,source:source(f.source.evidence.text,'reply',f.basis)},
  {...a,original:source(p.text,'prior')},
  {...a,parent:{...a.parent,digest:'a'.repeat(64)}},
  {...a,parent:{...a.parent,checkpoint:{...a.parent.checkpoint,mac:'a'.repeat(64)}}}
 ])assert.equal(verifyRecognitionLoanTermsSemantic(candidate,f.basis,pair.nodes,budget()),null);
 assert.equal(verifyRecognitionLoanTermsSemantic(a,{...f.basis,ownerId:'another'},pair.nodes,budget()),null);
 assert.equal(verifyRecognitionLoanTermsSemantic(a,f.basis,pair.nodes.toReversed(),budget()),null);
 const [first,second]=pair.nodes;
 assert.equal(verifyRecognitionLoanTermsSemantic(a,f.basis,[{...first,parameters:{...first.parameters,'loan.annualRate':'8'}},second],budget()),null);
 retireRecognitionExtractionSource(p.first);
 assert.equal(verifyRecognitionLoanTermsSemantic(a,f.basis,pair.nodes,budget()),null);
 retireRecognitionExtractionSource(f.source);
});
