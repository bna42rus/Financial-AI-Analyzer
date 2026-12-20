import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionExplicitOperationList,bindRecognitionLedgerOutputChoiceOpening,classifyRecognitionLedgerOutputChoiceReply} from '../src/analyzer-recognition-ledger-output-choice-c06.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';

const basis:JsonObject={ownerId:'owner',generation:'gen',chatId:'chat',chatEpoch:'epoch',timezone:'Europe/Moscow',
 asOf:'2026-12-20T14:00:00.000Z',globalScope:'unfiltered',globalSnapshotDigest:'1'.repeat(64),globalRevision:0,
 accessRevision:'1',erasureRevision:'0',dataRevision:'8',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
function extract(text:string,bs=basis,entities:{id:string;name:string;role:string}[]=[]){
 const frame={requestId:'new-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(bs)};
 const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(issued.status,'issued');return issued.source;
}
test('current ledger choice opens from one whole dual-role source and proves exact metric/closed dates',()=>{
 for(const [text,metric] of [['Покажи расходы за октябрь 2026','expenses'],['Покажи доходы за октябрь 2026','income']] as const){
  const source=extract(text),p=bindRecognitionLedgerOutputChoiceOpening(source,basis,b());assert.ok(p);
  assert.deepEqual(p.selector,{metric,period:{start:'2026-10-01',end:'2026-11-01'}});assert.match(p.claimsDigest,/^[a-f0-9]{64}$/u);
  assert.deepEqual(Object.keys(p).sort(),['claimsDigest','selector']);
  assert.equal(bindRecognitionLedgerOutputChoiceOpening(source,{...basis,dataRevision:'9'},b()),null);
  retireRecognitionExtractionSource(source);assert.equal(bindRecognitionLedgerOutputChoiceOpening(source,basis,b()),null);
 }
 for(const text of ['Покажи расходы за декабрь 2026','Покажи расходы за 2024 год и 2025 год','Покажи сумму расходов за октябрь 2026',
  'Покажи расходы по Т-Банку за октябрь 2026','Покажи доходы за октябрь 2026 по магазинам','Сумму','Список операций'])
  assert.equal(bindRecognitionLedgerOutputChoiceOpening(extract(text),basis,b()),null,text);
 const filtered={...basis,globalScope:'filtered'};assert.equal(bindRecognitionLedgerOutputChoiceOpening(extract('Покажи расходы за октябрь 2026',filtered),filtered,b()),null);
});
test('explicit and short replies require independent output role; no imported values, entity, number or flipped scope',()=>{
 for(const [text,choice] of [['Сумму','total'],['Общую сумму.','total'],['Список операций?','rows']] as const)
  assert.equal(classifyRecognitionLedgerOutputChoiceReply(extract(text),basis,b()),choice);
 for(const text of ['Да','1','Первый вариант','Сумму за сентябрь','Список операций по Сберу','Сумму и список','Список покупок','Список\n'])
  assert.equal(classifyRecognitionLedgerOutputChoiceReply(extract(text),basis,b()),null,text);
 assert.equal(classifyRecognitionLedgerOutputChoiceReply(extract('Список',basis,[{id:'one',name:'Список',role:'category'}]),basis,b()),null);
 for(const [text,metric] of [
  ['Покажи список операций, учтённых в расходах за октябрь 2026','expenses'],
  ['Список доходных операций за октябрь 2026','income'],
  ['Покажите список операций по доходам за октябрь 2026','income'],
 ] as const){
  const p=bindRecognitionExplicitOperationList(extract(text),basis,b());assert.ok(p,text);
  assert.deepEqual(p.selector,{metric,period:{start:'2026-10-01',end:'2026-11-01'}});
 }
 for(const text of ['Покажи расходы за октябрь 2026','Список операций','Список покупок за октябрь 2026',
  'Список расходных операций за октябрь 2026 дороже 500 рублей','Список доходных операций за октябрь 2026 по Альфе'])
  assert.equal(bindRecognitionExplicitOperationList(extract(text),basis,b()),null,text);
});
