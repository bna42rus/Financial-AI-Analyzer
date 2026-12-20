import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {bindRecognitionCalculatorQuery} from '../src/analyzer-recognition-calculator-binding.ts';
import {proveRecognitionLoanTermsGap} from '../src/analyzer-recognition-loan-terms-gap.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveLoanTwoConfirmationsPreflight,proposeLoanTwoConfirmationsPreflightReply} from '../src/analyzer-recognition-loan-two-confirmations-preflight.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis:JsonObject={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 asOf:'2026-12-18T19:00:00.000Z',checkpointHead:null,checkpointMac:null};
function source(text:string,requestId='original',scope=basis,entities:{name:string;id:string;role:string}[]=[]){
 const d=recognitionDigest(scope),r=issueRecognitionExtractionSource({requestId,sourceDigest:recognitionDigest(text),basisDigest:d},
  text,{complete:true,entities,basisDigest:d},budget());assert.equal(r.status,'issued',text);return r.source;
}
const time={...basis,asOf:'2026-12-18T19:01:00.000Z'};
const spelling='Рассчитайте заём на пятьдесят тысяч под пятнадцать процентов на два года.';
const reverse='Сопоставьте дифференцированные и аннуитетные платежи: Кредит 9500 под 12,5% на 3 месяца.';
const forward='Сравни аннуитетные и дифференцированные платежи: Кредит на 8200 под 9% на 1 год';
const proposal='Ставка кредита: 12,50% годовых; сумма кредита: 9500 рублей';

test('original request can be described source-only without changing the prior signed multi-gap protocol or issuing money',()=>{
 const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-finance-deep-variants.json',import.meta.url));
 assert.equal(createHash('sha256').update(raw).digest('hex'),'716013dffac2ad177760fcf2ae29319a4dbc2b47800bbbe7b4c772107bae6db9');
 const scenario=parseAcceptanceFixture(raw.toString()).scenarios.find(s=>s.id==='loan-two-schemes-baseline');
 assert.ok(scenario?.turns[0]);const o=source(scenario.turns[0].text);
 assert.equal(bindRecognitionCalculatorQuery(o,basis,budget()).status,'unresolved');
 assert.equal(proveRecognitionLoanTermsGap(o,basis,budget()).status,'unresolved');
 const r=proveLoanTwoConfirmationsPreflight(o,basis,budget());assert.equal(r.status,'two_confirmations_required');
 assert.equal(r.proof.authority,'source_only_not_signed');assert.equal(r.proof.principalMagnitude.value,'1000000');
 assert.equal(r.proof.principalMagnitude.currency,'unspecified');assert.equal(r.proof.duration.months,'60');
 assert.equal(r.proof.rateMagnitude.value,'20');assert.equal(r.proof.rateMagnitude.cadence,'unknown');
 assert.deepEqual(r.proof.missing.map(x=>x.requires),['explicit_RUB_currency','explicit_nominal_annual_cadence']);
 assert.deepEqual(r.proof.schemes,{kind:'registered_default_enumeration',values:['annuity','differentiated']});
 for(const field of ['calculation','pending','parameters','node','plan','scalar','receipt'])assert.equal(Object.hasOwn(r.proof,field),false);
});

test('a whole authored reply verifies both facts exactly and retains independent ordered schemes and prior term',()=>{
 for(const [text,answer,values,order] of [
  [reverse,proposal,{principalMinor:'950000',annualRate:'12.5',months:'3'},['differentiated','annuity']],
  [forward,'Сумма кредита: 8 200 рублей; ставка кредита: 9% годовых',{principalMinor:'820000',annualRate:'9',months:'12'},['annuity','differentiated']],
  [spelling,'Сумма кредита: 50000 ₽\nСтавка кредита: 15 процентов годовых.',{principalMinor:'5000000',annualRate:'15',months:'24'},['annuity','differentiated']],
 ] as const){
  const o=source(text),r=proveLoanTwoConfirmationsPreflight(o,basis,budget());assert.equal(r.status,'two_confirmations_required',text);
  for(const s of r.proof.schemes.kind==='two_named_hypothetical_schemes'?r.proof.schemes.choices:[]){
   assert.match(text.slice(s.span.start,s.span.end),s.mode==='annuity'?/^аннуитет/u:/^дифференцирован/u);
  }
  const d=proposeLoanTwoConfirmationsPreflightReply(r.proof,o,source(answer,'reply',time),time,budget());
  assert.equal(d.status,'explicit_reply_consistent_source_only',answer+': '+JSON.stringify(d));assert.deepEqual(d.confirmed,values);assert.deepEqual(d.proposedSchemeOrder,order);
  assert.equal(d.targetDigest,recognitionDigest(r.proof));assert.equal(d.evidence.length,2);
  for(const field of ['calculation','pending','node','plan','scalar','receipt'])assert.equal(Object.hasOwn(d,field),false);
 }
});

test('unqualified drafts never admit product/action scope or a known currency/period as missing',()=>{
 for(const text of [reverse.replace('9500','9500 ₽'),reverse.replace('9500','9500 долларов'),reverse.replace('12,5%','12,5% годовых'),
  reverse.replace('12,5%','12,5% за месяц'),reverse.replace('12,5%','0%'),reverse.replace('9500','плюс 9500'),reverse.replace('9500','9–10'),
  reverse.replace('3 месяца','3 недели'),reverse.replace('3 месяца','610 месяцев'),reverse.replace('3 месяца','3 месяца на 4 месяца'),
  reverse.replace('Кредит','Мой кредит'),reverse.replace(' и аннуитетные',' и дифференцированные'),reverse.replace(' и аннуитетные',' или аннуитетные'),
  reverse.replace('Кредит','Оформи кредит'),reverse+' Оформи кредит',reverse.replace(/\.$/u,'?'),
 ])assert.equal(proveLoanTwoConfirmationsPreflight(source(text),basis,budget()).status,'unresolved',text);
 assert.equal(proveLoanTwoConfirmationsPreflight(source(reverse,'owner',basis,[{name:'Кредит',id:'known-account',role:'account'}]),basis,budget()).status,'unresolved');
 assert.equal(proveLoanTwoConfirmationsPreflight(source(reverse),basis,budget(3)).status,'unresolved');
});

test('loss, copying, uncertain provenance, different revisions or incomplete/changed confirmations stay unproved',()=>{
 const o=source(reverse),r=proveLoanTwoConfirmationsPreflight(o,basis,budget());assert.equal(r.status,'two_confirmations_required');
 for(const text of [proposal.replace('9500 рублей','9600 рублей'),proposal.replace('9500 рублей','9500'),proposal.replace('9500 рублей','9500 евро'),
  proposal.replace('12,50% годовых','15% годовых'),proposal.replace('12,50% годовых','12,50% в месяц'),proposal.replace('12,50% годовых','12,50%'),
  proposal.replace('12,50% годовых','12,50% эффективных годовых'), 'Ставка кредита: 12,50% годовых', 'Сумма кредита: 9500 рублей',
  proposal+'; срок кредита: 4 месяца',proposal+'; тип платежей: аннуитет',proposal+'; перечисли деньги',proposal+'?',
  proposal.replace('Ставка кредита','Ставка вклада'),proposal.replace('Ставка кредита:','Ставка:'),
 ])assert.equal(proposeLoanTwoConfirmationsPreflightReply(r.proof,o,source(text,'reply',time),time,budget()).status,'unresolved',text);
 for(const newScope of [{...time,dataRevision:'8'},{...time,erasureRevision:'1'},{...time,accessRevision:'4'},{...time,ownerId:'other'},
  {...time,chatEpoch:'19880d44-aba2-11ee-9342-325096b39f47'},{...time,globalRevision:3},{...time,asOf:'2026-12-18T18:59:00.000Z'},
  {...time,certificate:'a'.repeat(64)},{...time,checkpointHead:'minted-by-caller'},{...time,loanTermsVersion:'pretend'}]){
  assert.equal(proposeLoanTwoConfirmationsPreflightReply(r.proof,o,source(proposal,'reply',newScope),newScope,budget()).status,'unresolved');
 }
 const reply=source(proposal,'reply',time);
 assert.equal(proposeLoanTwoConfirmationsPreflightReply(structuredClone(r.proof),o,reply,time,budget()).status,'unresolved');
 assert.equal(proposeLoanTwoConfirmationsPreflightReply(r.proof,source(reverse),reply,time,budget()).status,'unresolved');
 assert.equal(proposeLoanTwoConfirmationsPreflightReply(r.proof,o,source(proposal,'original',time),time,budget()).status,'unresolved');
 retireRecognitionExtractionSource(o);assert.equal(proposeLoanTwoConfirmationsPreflightReply(r.proof,o,reply,time,budget()).status,'unresolved');
});
