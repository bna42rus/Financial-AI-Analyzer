import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerComparison} from '../src/analyzer-recognition-ledger-comparison.ts';
import {recognitionGroupedPeriodTarget} from '../src/analyzer-recognition-ledger-binding.ts';
import {isRecognitionOwnedChoiceVersion,recognitionCheckpointVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindDraftYearQuestion,draftMonthYearVersion,draftYearQuestionText,preflightDraftYearReply} from './recognition-comparison-year-clarification-candidate.ts';
import type {DraftLiveMonthYearWitness} from './recognition-comparison-year-clarification-candidate.ts';

const work=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis:JsonObject={ownerId:'synthetic-owner',chatId:'test-chat',chatEpoch:'first-epoch',generation:'gen',
 dataRevision:'8',accessRevision:'2',erasureRevision:'1',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow',certificate:recognitionDigest(null)};
const openId='87875022-bc80-46f8-b483-e1c502d23719',replyId='a726eb23-e298-46cd-acb4-9ed099b00499';
const mac='c'.repeat(64),openUs=String(BigInt(Date.parse(String(basis.asOf)))*1000n),nowUs=String(BigInt(openUs)+2_000_000n);
const live:JsonObject={...basis,checkpointHead:openId,checkpointMac:mac,asOf:'2026-12-19T15:00:01.000Z'};
function issue(text:string,b:JsonObject=basis,id=openId){
 const frame={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},work());
 assert.equal(result.status,'issued');return result.source;
}
function candidate(text:string){
 const opening=issue(text),question=bindDraftYearQuestion(opening,basis,work());assert.ok(question,text);
 // A deterministic proposal witness for pure compatibility only, not a MAC
 // issued or accepted by the financial app.
 const witness:DraftLiveMonthYearWitness={version:draftMonthYearVersion,state:'current_unconsumed',
  checkpoint:{version:recognitionCheckpointVersion,head:openId,mac},questionDigest:recognitionDigest(question),
  issuedAtUs:openUs,expiresAtUs:String(BigInt(openUs)+900_000_000n)};
 const resolve=(q:string,b=live,w=witness,c=nowUs,id=replyId)=>preflightDraftYearReply(opening,basis,issue(q,b,id),b,w,c,work());
 return {opening,question,witness,resolve};
}

test('draft requires two whole named yearless months and asks only for missing intent or years',()=>{
 const open=candidate('Сравни октябрь и сентябрь');
 assert.deepEqual(open.question.missing,['years','metric']);
 assert.match(draftYearQuestionText(open.question),/расходы или общие доходы/u);
 assert.doesNotMatch(draftYearQuestionText(open.question),/[0-9]|synthetic-owner|87875022|RUB|₽/u);
 assert.equal(open.question.metric,null);
 const explicit=candidate('Сопоставь расходы за февраль с апрелем!');
 assert.deepEqual(explicit.question.missing,['years']);assert.equal(explicit.question.metric,'expenses');
 assert.deepEqual(explicit.question.months.map(x=>x.month),['february','april']);
 assert.doesNotMatch(draftYearQuestionText(explicit.question),/расходы или|[0-9]/u);
 for(const q of ['Сравни расходы за октябрь 2026 и сентябрь','Сравни расходы за 4 октября и сентябрь',
  'Сравни октябрь и октябрь','Сравни октябрь и сентябрь и ноябрь','Сравни октябрь или сентябрь',
  'Сравни расходы за октябрь и сентябрь по Т-Банку','Сравни расходы по категориям за октябрь и сентябрь',
  'Сравни «октябрь» и сентябрь','Сравни октябрь и сентябрь в процентах','Сравни октябрь и сентябрь; удали отчёт',
 ])assert.equal(bindDraftYearQuestion(issue(q),basis,work()),null,q);
 assert.equal(bindDraftYearQuestion(open.opening,live,work()),null);
 assert.equal(bindDraftYearQuestion(open.opening,basis,work(1)),null);
 assert.equal(isRecognitionOwnedChoiceVersion(draftMonthYearVersion),false);
 assert.equal(bindRecognitionLedgerComparison(open.opening,basis,work()).status,'unresolved');
});

test('draft accepts explicit same-year or separate month-year roles and never guesses a missing metric or year',()=>{
 const typed=candidate('Сравни доходы за октябрь и за сентябрь');
 const both='Оба месяца за 2026 год',one=typed.resolve(both);assert.ok(one);
 assert.equal(one.metric,'income');assert.equal(one.assignment,'same_year_explicit');
 assert.deepEqual(one.slots.map(x=>[x.month,x.year,both.slice(x.replyYearSpan.start,x.replyYearSpan.end)]),
  [['october',2026,'2026'],['september',2026,'2026']]);
 const two='Сентябрь 2025 года, октябрь 2024 года';
 const separate=typed.resolve(two);assert.ok(separate);assert.equal(separate.assignment,'per_named_month');
 assert.deepEqual(separate.slots.map(x=>[x.month,x.year,two.slice(x.replyYearSpan.start,x.replyYearSpan.end)]),
  [['october',2024,'2024'],['september',2025,'2025']]);
 assert.equal(separate.order,'second_minus_first');assert.equal(Object.hasOwn(separate,'plan'),false);
 const bare=candidate('Сравни октябрь и сентябрь');
 assert.equal(bare.resolve(both),null);
 assert.equal(bare.resolve('Расходы за оба месяца 2026 года')?.metric,'expenses');
 assert.equal(bare.resolve('Доходы за октябрь 2025 и сентябрь 2026')?.metric,'income');
 for(const q of ['2026','Да','В том же году','Октябрь 2026','Октябрь и сентябрь 2026',
  'Октябрь 2026, октябрь 2025','Октябрь 2026, ноябрь 2026','Оба месяца 2027','Оба месяца 0000','Оба месяца 26',
  'Оба месяца 2026 или 2025','Оба месяца 2026, но расходы','Расходы за оба месяца 2026','Оба месяца 2026, без доставки',
  'Оба месяца 2026 и посчитай ежемесячный кредит','Оба месяца 2026 рублей','«Оба месяца 2026»','Оба месяца −2026',
 ])assert.equal(typed.resolve(q),null,q);
 const open=candidate('Сравни доходы за декабрь и сентябрь');
 assert.equal(open.resolve('Оба месяца 2026'),null,'a determined but incomplete month is not a closed interval');
 assert.ok(open.resolve('Оба месяца 2025'));
});

test('draft compatibility requires the same still-current unconsumed witness, same signed scope and database-time TTL',()=>{
 const {opening,resolve,witness}=candidate('Сравни расходы за ноябрь и март');
 const answer='Ноябрь 2026, март 2025';
 assert.ok(resolve(answer));
 const altered:JsonObject[]=[{ownerId:'different'},{chatId:'different'},{chatEpoch:'different'},{generation:'different'},
  {dataRevision:'9'},{accessRevision:'3'},{erasureRevision:'2'},{globalRevision:4},{timezone:'UTC'},{globalScope:'filtered'},
  {globalSnapshotDigest:'f'.repeat(64)},{checkpointMac:'f'.repeat(64)},{checkpointHead:replyId},{certificate:'f'.repeat(64)},
  {asOf:'2026-12-19T14:59:59.000Z'},{asOf:'2026-12-19T15:00:03.000Z'},
 ];
 for(const patch of altered)assert.equal(resolve(answer,{...live,...patch}),null,JSON.stringify(patch));
 assert.equal(resolve(answer,live,{...witness,state:'consumed'}),null);
 assert.equal(resolve(answer,live,{...witness,questionDigest:'f'.repeat(64)}),null);
 assert.equal(resolve(answer,live,{...witness,expiresAtUs:String(BigInt(witness.expiresAtUs)+1n)}),null);
 assert.equal(resolve(answer,live,witness,witness.expiresAtUs),null);
 assert.equal(resolve(answer,live,witness,String(BigInt(witness.expiresAtUs)-1n))?.assignment,'per_named_month');
 assert.equal(resolve(answer,live,witness,nowUs,openId),null);
 const reply=issue(answer,live,replyId);retireRecognitionExtractionSource(reply);
 assert.equal(preflightDraftYearReply(opening,basis,reply,live,witness,nowUs,work()),null);
 retireRecognitionExtractionSource(opening);assert.equal(resolve(answer),null);
});

test('the existing explicit financial comparator and D29 grouped target keep their independent policies',()=>{
 const explicit='Сравни расходы за октябрь 2026 и сентябрь 2025';
 const verified=bindRecognitionLedgerComparison(issue(explicit),basis,work());
 assert.equal(verified.status,'proven');
 assert.deepEqual(verified.periods,[{start:'2026-10-01',end:'2026-11-01'},{start:'2025-09-01',end:'2025-10-01'}]);
 assert.equal(bindDraftYearQuestion(issue(explicit),basis,work()),null);
 const grouped='А теперь за сентябрь';
 assert.deepEqual(recognitionGroupedPeriodTarget(issue(grouped,live,replyId),live,work()),{start:'2026-09-01',end:'2026-10-01'});
 assert.equal(bindDraftYearQuestion(issue(grouped),basis,work()),null);
});
