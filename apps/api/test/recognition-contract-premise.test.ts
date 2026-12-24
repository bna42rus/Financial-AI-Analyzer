import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {proveGoalNetIncomeGap,proposeGoalNetIncomeCompletion,isIssuedRecognitionPendingCalculatorClarification} from '../src/analyzer-recognition-calculator-binding.ts';
import {financialPremiseClarificationVersion as version} from '../src/analyzer-recognition-read-contract.ts';
import {olderScalarExamples} from './recognition-declared-finance-examples.ts';
import {readFileSync} from 'node:fs';
const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 checkpointHead:null,checkpointMac:null,asOf:'2026-12-18T19:00:00.000Z'};
function src(text:string,bs:JsonObject=basis,id='first'){const f={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(bs)};
 const x=issueRecognitionExtractionSource(f,text,{basisDigest:f.basisDigest,complete:true,entities:[]},b());assert.equal(x.status,'issued');return x.source;}
const original=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-budget-natural-scenarios.json',import.meta.url),'utf8')) as {scenarios:{id:string;turns:{text:string}[]}[]};
const fees=original.scenarios.filter(x=>x.id.startsWith('natural-fee-tariff-')).map(x=>x.turns[0]!.text);
test('registered one-premise questions must preserve every operand, bind only their own exact premise and expire at the same exclusive boundary',()=>{
 const fixtures:Array<readonly [string,string,string]>=[...fees.map(x=>[x,'fee_tariff','Для одной операции без минимума и максимума комиссии'] as const),
  ['Фактически списано 280 рублей комиссии; формула тарифа: 80 рублей + 2%; для одной операции на 10000 рублей; сравни комиссию с тарифом.','fee_tariff','Для одной операции без минимума и максимума комиссии'] as const];
 for(const [owner,text] of olderScalarExamples){
  const removed=text.replace(/аннуитет; |; аннуитет$|оба кредита аннуитетные; |без доходов; |на одну операцию по заданному тарифу без минимума и максимума; |для одной операции по указанному тарифу; /iu,'');
  if(removed===text)continue;
  const answer=owner==='refinance'?'Оба кредита аннуитетные':owner==='cash_runway'?'Сценарий без доходов':owner==='fee_tariff_bounded'?'Для одной операции с указанными минимумом и максимумом комиссии':owner==='fee_tariff'?'Для одной операции без минимума и максимума комиссии':'Аннуитетный график';
  fixtures.push([removed,owner,answer]);
 }
 assert.ok(fixtures.length>=8);
 for(const [text,owner,answer] of fixtures){
  const s=src(text);assert.equal(proveGoalNetIncomeGap(s,basis,b()),null,'old capability remains unchanged');
  const gap=proveGoalNetIncomeGap(s,basis,b(),true);assert.ok(gap&&gap.version===version,text);assert.equal(gap.owner,owner);assert.ok(isIssuedRecognitionPendingCalculatorClarification(gap,s));
  const child={...basis,checkpointHead:s.frame.requestId,checkpointMac:'f'.repeat(64),clarificationTargetDigest:recognitionDigest(gap),clarificationProtocol:version,asOf:'2026-12-18T19:00:01.000Z'};
  const ask=(reply:string,bs:JsonObject=child)=>proposeGoalNetIncomeCompletion(gap,text.length,basis,src(reply,bs,'second'),bs,b());
  const ok=ask(answer);assert.equal(ok.status,'completion_proposed',text);assert.deepEqual(ok.completion.node.parameters,gap.draft.parameters);
  for(const bad of ['Да',answer+'; увеличь сумму до 2000 рублей',answer+'?', 'Не '+answer])assert.equal(ask(bad).status,'invalid_reply');
  for(const bs of [{...child,ownerId:'another'},{...child,checkpointMac:''},{...child,asOf:'2026-12-18T19:15:00.000Z'}])assert.equal(ask(answer,bs).status,'invalid_reply');
 }
 assert.ok(fees.length>=3);
 for(const text of [fees[0]!.replace('1%',''),fees[0]!.replace('10000 рублей','10000 USD'),fees[0]!.replace('50 рублей','50 рублей или 200 рублей'),fees[0]!+' Переведи деньги.',
  'Рефинансирование: остаток 12000 рублей, текущая ставка 0%, оставшийся срок 12 месяцев, новая ставка 0%, новый срок 12 месяцев, разовые расходы 100 рублей.'])
  assert.equal(proveGoalNetIncomeGap(src(text),basis,b(),true),null,text);
});
