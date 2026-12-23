import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { bindRecognitionCalculatorQuery, bindRecognitionCalculatorOrClarification, bindRecognitionCalculatorWithSavingsHorizon,
  isRecognitionLoanRateCadenceSourceProof, proveRecognitionLoanRateCadenceSource as candidate,
  proveRecognitionLoanRateCadenceReply as confirm } from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 asOf:'2026-12-18T19:00:00.000Z'};
function source(text:string,requestId='current-test',issuedBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(issuedBasis)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(result.status,'issued',text);return result.source;
}
const loan='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 20%; срок кредита: 12 месяцев; тип платежей: аннуитет';
const nominal='Кредит 12000 рублей под 20% на 1 год, дифференцированный платёж.';
const origin=source(loan,'parent');

test('staged local dialogue issues only pre-existing scoped hypothetical gaps on fresh input; old native grant still has no C06',async()=>{
 const api=await import('../src/analyzer-recognition-staging-native.ts'),fresh={...basis,checkpointHead:null,checkpointMac:null};
 for(const [text,version] of [[loan,'cashneuro-recognition-scalar-cadence-gap/1'],
  ['Рассчитай необходимый взнос: цель накопления: 120000 рублей; начальный капитал: 0 рублей; ставка накоплений: 0% годовых','cashneuro-recognition-scalar-gap/2']] as const){
  const issued=source(text,'stage',fresh),pending=api.bindRecognitionStagingDialogueGap(issued,fresh,b());
  assert.ok(pending);assert.ok(api.stageDialogueProtocol(pending.version));assert.equal(pending.version,version);
  assert.equal(api.bindRecognitionStagingNativeHypothesis(issued,fresh,b()),null);
  for(const changed of [{...fresh,globalScope:'filtered'},{...fresh,checkpointHead:'unrelated'}, {...fresh,clarificationTargetDigest:'a'.repeat(64)}]){
   assert.equal(api.bindRecognitionStagingDialogueGap(source(text,'scope',changed),changed,b()),null);
  }
  retireRecognitionExtractionSource(issued);assert.equal(api.bindRecognitionStagingDialogueGap(issued,fresh,b()),null);
 }
 for(const text of ['Сколько я потратил?',loan.replace('20%','20% годовых'),loan+'; отдельно: посчитай 15% от 100 рублей']){
  assert.equal(api.bindRecognitionStagingDialogueGap(source(text,'negative',fresh),fresh,b()),null);
 }
});

test('closed named and nominal loan grammar keeps original rate as a separate positive scalar, not an annual input or executable node',()=>{
 for(const row of [
  {text:'\t'+loan,value:'20',raw:'20',unit:'%',role:'ставка кредита',payment:'annuity'},
  {text:nominal,value:'20',raw:'20',unit:'%',role:'под',payment:'differentiated'},
  {text:loan.replace('20%','двадцать процентов'),value:'20',raw:'двадцать',unit:'процентов',role:'ставка кредита',payment:'annuity'},
  {text:loan.replace('20%','20,50 процента'),value:'20.5',raw:'20,50',unit:'процента',role:'ставка кредита',payment:'annuity'},
  {text:'Кредит: схема погашения дифференцированная; ставка кредита: 20%; сумма кредита: 12\u00a0000 рублей; срок кредита: 1 год',
   value:'20',raw:'20',unit:'%',role:'ставка кредита',payment:'differentiated'},
 ]){
  const s=source(row.text),out=candidate(s,basis,b());assert.equal(out.status,'loan_rate_cadence_source_proof',row.text);
  const p=out.proof;assert.ok(isRecognitionLoanRateCadenceSourceProof(p,s));
  assert.equal(p.version,'cashneuro-recognition-scalar-cadence-gap/1');assert.equal(p.owner,'loan');
  assert.deepEqual(p.draft.parameters,{'loan.principal':'1200000','loan.months':'12','loan.payment':row.payment});
  assert.deepEqual(p.path,['loan.annualRate']);assert.equal(p.destinationUnit,'percent_per_year');assert.match(p.descriptorDigest,/^[a-f0-9]{64}$/u);
  assert.equal(p.rate.value,row.value);assert.equal(p.rate.unit,'percent');assert.equal(p.rate.cadence,'unknown');
  assert.equal(p.rate.occurrence,'calculator:loan.annualRate');
  for(const key of ['role','unit','value'] as const){
    const s=p.rate.spans[key];assert.equal(row.text.slice(s.start,s.end),key==='value'?row.raw:row[key]);
  }
  assert.equal(p.obligations.length,9);assert.ok(p.obligations.every(o=>o.atom.path[1]!=='loan.annualRate'&&o.end<=row.text.length));
  assert.equal(Object.hasOwn(out,'gap'),false);assert.equal(Object.hasOwn(p,'node'),false);
  assert.equal(Object.hasOwn(p,'plan'),false);assert.ok(Object.isFrozen(p.rate.spans.unit));
  assert.equal(bindRecognitionCalculatorQuery(s,basis,b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorOrClarification(s,basis,b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorWithSavingsHorizon(s,basis,b()).status,'unresolved');
 }
});

test('unknown cadence is not a fallback for other missing, unsupported, hazardous or already decided meanings',()=>{
 for(const text of [loan.replace('20%','20% годовых'),loan.replace('20%','20 процентов в месяц'),loan.replace('20%','20% в месяц'),
  loan.replace('20%','20% в неделю'),loan.replace('20%','20 п.п.'),loan.replace('20%','20'),loan.replace('20%','0 процентов'),
  loan.replace('20%','-20%'),loan.replace('20%','1000,01%'),loan.replace('20%','20,001%'),loan.replace('20%','двадцать тысяч процентов'),
  loan.replace('20%','12–20%'),loan.replace('20%','"20%"'),loan.replace('20%','не 20%'),loan.replace('20%','эффективная 20%'),
  loan.replace('ставка кредита','годовая ставка'),loan.replace('ставка кредита','ставка вклада'),loan.replace('12000 рублей','0 рублей'),
  loan.replace('12000 рублей','12000 долларов'),loan.replace('12 месяцев','601 месяц'),loan.replace('12 месяцев','12 дней'),
  loan.replace('; тип платежей: аннуитет',''),loan.replace('аннуитет','равные регулярные платежи'),loan+'; ставка кредита: 11% годовых',
  loan+'; ставка кредита: 11%',loan+'; перечисли со счёта',loan+'; досрочное погашение: 100 рублей',loan+'; и посчитай итог расходов',
  loan.replace('Рассчитай','Оформи'),loan.replace('Рассчитай кредит','Рассчитай ипотечный график'),
  nominal.replace('20%','20 процентов в месяц'),nominal.replace('20%','20% годовых')])
    assert.equal(candidate(source(text),basis,b()).status,'unresolved',text);
 const restricted={...basis,globalScope:'restricted'};
 assert.equal(candidate(source(loan,'parent',restricted),restricted,b()).status,'unresolved');
 assert.equal(candidate(source(loan),{...basis,globalRevision:3},b()).status,'unresolved');
 assert.equal(candidate(source(loan,'parent',basis,[{name:'кредит',id:'hidden-account',role:'account'}]),basis,b()).status,'unresolved');
 assert.equal(candidate(origin,basis,b(12)).status,'unresolved');
 const zero=nominal.replace('20%','0%');assert.equal(bindRecognitionCalculatorQuery(source(zero),basis,b()).status,'proven');
 const yearly=loan.replace('20%','20% годовых');assert.equal(bindRecognitionCalculatorQuery(source(yearly),basis,b()).status,'proven');
});

test('only a whole labeled and equal-number annual reply is a new literal proof, never a cross-turn execution grant',()=>{
 const p=candidate(origin,basis,b());assert.equal(p.status,'loan_rate_cadence_source_proof');
 for(const text of ['Ставка кредита: 20% годовых','Ставка кредита: 20,00% годовых','Ставка кредита: двадцать процентов годовых',
  'Ставка кредита: 20 процентов в год']){
  const result=confirm(p.proof,origin,source(text,'reply'),basis,b());assert.equal(result.status,'loan_rate_cadence_confirmed',text);
  assert.equal(result.literal.normalizedValue,'20');assert.equal(result.literal.sourceUnit,'percent_per_year');assert.equal(result.literal.cadence,'year');
  assert.equal(result.literal.frame.requestId,'reply');assert.ok(text.slice(result.literal.spans.label.start,result.literal.spans.label.end));
  assert.ok(text.slice(result.literal.spans.value.start,result.literal.spans.value.end));assert.match(text.slice(result.literal.spans.unit.start,result.literal.spans.unit.end),/год/u);
  assert.deepEqual(Object.keys(result).sort(),['literal','status']);
 }
 for(const text of ['Ставка кредита: 21% годовых','Ставка кредита: 20% в месяц','Ставка кредита: 20%','Ставка кредита: 20 п.п.',
  'Ставка кредита: 20% годовых; пересчитай','Ставка кредита: 20% эффективных годовых','ПСК: 20% годовых','20% годовых',
  'Да','Покажи график платежей и процентов','Ставка кредита: не 20% годовых','Ставка кредита: 20–30 процентов годовых',
  'Ставка вклада: 20% годовых','Ставка кредита: 20% годовых?','Ставка кредита: 20,001% годовых','Годовая ставка: 20,000% годовых','Ставка кредита: 20.00% годовых'])
    assert.equal(confirm(p.proof,origin,source(text,'reply'),basis,b()).status,'invalid_reply',text);
 const text='Ставка кредита: 20% годовых',reply=source(text,'reply');
 assert.equal(confirm(structuredClone(p.proof),origin,reply,basis,b()).status,'invalid_reply');
 assert.equal(confirm(p.proof,origin,source(text,'parent'),basis,b()).status,'invalid_reply');
 assert.equal(confirm(p.proof,origin,reply,{...basis,globalRevision:3},b()).status,'invalid_reply');
 const parent=source(loan,'erasable'),p2=candidate(parent,basis,b());assert.equal(p2.status,'loan_rate_cadence_source_proof');
 retireRecognitionExtractionSource(parent);assert.equal(confirm(p2.proof,parent,reply,basis,b()).status,'invalid_reply');
});


test('a separately issued reply must preserve the initial scope, policy and calendar and cannot move time backwards',()=>{
 const p=candidate(origin,basis,b());assert.equal(p.status,'loan_rate_cadence_source_proof');
 const text='Ставка кредита: 20% годовых';
 const next={...basis,asOf:'2026-12-18T19:01:05.000Z',checkpointHead:'parent',checkpointMac:'c'.repeat(64)};
 assert.equal(confirm(p.proof,origin,source(text,'next',next),next,b()).status,'loan_rate_cadence_confirmed');
 for(const field of Object.keys(basis)){
  const value=field==='asOf'?'2026-12-18T18:59:59.999Z':field==='globalRevision'?3:typeof Reflect.get(basis,field)==='string'?'4':false;
  const changed={...next,[field]:value};
  assert.equal(confirm(p.proof,origin,source(text,'next',changed),changed,b()).status,'invalid_reply',field);
 }
 const missing={...next} as JsonObject;delete missing.ownerId;
 assert.equal(confirm(p.proof,origin,source(text,'next',missing),missing,b()).status,'invalid_reply');
 assert.equal(candidate(source(loan,'parent',missing),missing,b()).status,'unresolved');
 const alternative={...next,contextVersion:'changed-protocol'};
 assert.equal(confirm(p.proof,origin,source(text,'next',alternative),alternative,b()).status,'invalid_reply');
});

test('all four original graph openings bind short loan labels but keep nonzero bare rates out of execution',()=>{
 const fixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url),'utf8')) as
  {scenarios:{id:string;turns:{text:string}[]}[]};
 const openings=fixture.scenarios.filter(x=>x.id.startsWith('loan-monthly-graph-'));
 const expected=[
  ['20','100000000','60','annuity'],['17','15000000','18','differentiated'],
  ['12','12000000','24','annuity'],['12','100000','1','differentiated'],
 ] as const;
 assert.equal(openings.length,expected.length);
 for(const [i,row] of openings.entries()){
  const text=row.turns[0]!.text,[rate,principal,months,payment]=expected[i]!,original=source(text,row.id);
  const out=candidate(original,basis,b());
  assert.equal(out.status,'loan_rate_cadence_source_proof',row.id);
  assert.deepEqual(out.proof.draft.parameters,{'loan.principal':principal,'loan.months':months,'loan.payment':payment});
  assert.equal(out.proof.rate.value,rate);
  assert.equal(out.proof.rate.cadence,'unknown');
  assert.equal(text.slice(out.proof.rate.spans.role.start,out.proof.rate.spans.role.end),'ставка');
  assert.deepEqual(out.proof.obligations.filter(x=>x.id.endsWith(':role')).map(x=>text.slice(x.start,x.end)).sort(),['срок','сумма','схема']);
  assert.equal(bindRecognitionCalculatorQuery(original,basis,b()).status,'unresolved');
  assert.equal(bindRecognitionCalculatorOrClarification(original,basis,b()).status,'unresolved');
  const corrected=text.replace(rate+'%',rate+'% годовых');
  assert.equal(candidate(source(corrected),basis,b()).status,'unresolved');
  const verified=bindRecognitionCalculatorQuery(source(corrected),basis,b());
  assert.equal(verified.status,'proven',corrected);
  assert.deepEqual(verified.node.parameters,{'loan.principal':principal,'loan.annualRate':rate,'loan.months':months,'loan.payment':payment});
  const reply=source('Ставка кредита: '+rate+'% годовых',row.id+'-confirm');
  assert.equal(confirm(out.proof,original,reply,basis,b()).status,'loan_rate_cadence_confirmed');
 }
});

test('named-loan aliases stay tied to the explicit loan header and reject conflicts and wrong dimensions',()=>{
 const named='Кредит: сумма 1000 рублей; ставка 12%; срок 1 месяц; схема дифференцированная';
 const annual=(text:string)=>text.replace('12%','12% годовых');
 for(const text of [
  named.replace('Кредит: ',''),
  named.replace('Кредит: ','Задача: '),
  named.replace('Кредит: ','Вклад: '),
  named.replace('Кредит: ','Кредитная карта: '),
  named.replace('Кредит: ','Не кредит: '),
  named.replace('Кредит: ','Оформи кредит: '),
  named.replace('Кредит:','Кредит;'),
  named.replace('сумма 1000 рублей','сумма вклада 1000 рублей'),
  named.replace('ставка 12%','ставка вклада 12%'),
  named.replace('срок 1 месяц','срок вклада 1 месяц'),
  named.replace('сумма 1000 рублей','сумма 1000 евро'),
  named.replace('сумма 1000 рублей','сумма 1000'),
  named.replace('срок 1 месяц','срок 1 день'),
  named.replace('срок 1 месяц','срок 601 месяц'),
  named.replace('схема дифференцированная','схема равные платежи'),
  named.replace('схема дифференцированная','схема ежемесячная'),
  named.replace('ставка 12%','сумма 12%'),
  named.replace('ставка 12%','"ставка" 12%'),
  named.replace('сумма 1000 рублей','сумма 1000 рублей; сумма кредита 2000 рублей'),
  named.replace('срок 1 месяц','срок 1 месяц; срок кредита 2 месяца'),
  named.replace('ставка 12%','ставка 12%; ставка кредита 12%'),
  named.replace('схема дифференцированная','схема дифференцированная; тип платежей аннуитет'),
  named+'; Вклад: сумма 1000 рублей',
  named+'; перечисли деньги',
 ]){
  assert.equal(candidate(source(text),basis,b()).status,'unresolved',text);
  assert.equal(bindRecognitionCalculatorQuery(source(annual(text)),basis,b()).status,'unresolved',annual(text));
 }
 const split=source(annual(named));
 assert.equal(bindRecognitionCalculatorQuery(split,basis,b(),{start:0,end:split.evidence.text.length,id:'split-loan'}).status,'unresolved');
 const collision=source(named,'entity-heading',basis,[{name:'ставка',id:'synthetic-account',role:'account'}]);
 assert.equal(candidate(collision,basis,b()).status,'unresolved');
 assert.equal(candidate(source(named.replace('12%','12% в месяц')),basis,b()).status,'unresolved');
 const bareZero=source(named.replace('12%','0%'));
 assert.equal(candidate(bareZero,basis,b()).status,'unresolved','zero does not open a positive-rate cadence clarification');
 assert.equal(bindRecognitionCalculatorQuery(bareZero,basis,b()).status,'unresolved','named grammar does not expand the nominal-only zero rule');
 const explicitZero=source(named.replace('12%','0% годовых'));
 assert.equal(bindRecognitionCalculatorQuery(explicitZero,basis,b()).status,'proven');
 const alternate=source('Кредит: срок 23 месяца; схема аннуитетная; ставка 7,5% годовых; сумма 83400 рублей');
 const bound=bindRecognitionCalculatorQuery(alternate,basis,b());
 assert.equal(bound.status,'proven',JSON.stringify(bound));
});
