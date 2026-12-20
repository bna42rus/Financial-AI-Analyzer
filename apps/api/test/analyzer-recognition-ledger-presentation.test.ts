import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionLedgerQuery } from '../src/analyzer-recognition-ledger-binding.ts';
import { bindRecognitionLedgerPresentation, defaultRecognitionLedgerPresentation, projectRecognitionLedgerStyle, verifyRecognitionLedgerPresentation } from '../src/analyzer-recognition-ledger-presentation.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const baseline: JsonObject = { ownerId:'owner', generation:'generation', chatId:'chat', chatEpoch:'epoch',
  dataRevision:'0', accessRevision:'0', globalRevision:0, asOf:'2026-12-18T19:00:00.000Z',
  timezone:'Europe/Moscow', registryVersion:recognitionWire.registry.version!, registryHash:recognitionWire.registryHash };
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function issue(text:string, entities:{id:string;name:string;role:string}[] = []) {
  const basisDigest=recognitionDigest(baseline);
  return issueRecognitionExtractionSource({requestId:'unit',sourceDigest:recognitionDigest(text),basisDigest},text,
    {basisDigest,complete:true,entities},b());
}
function issued(...args:Parameters<typeof issue>) {
  const source=issue(...args);
  assert.equal(source.status,'issued',args[0]);
  return source.source;
}
const totals='Сумма доходов за октябрь 2026 года';
const task:JsonObject={action:'compute',subject:'report',operation:'sum',parameters:{'analysis.metric':'income'},
  conditions:{rows:{field:'period',op:'eq',value:{start:'2026-10-01',end:'2026-11-01'}}},
  presentation:{format:'text',detail:'short'}};

test('C04 separately proves exact financial core and only interprets a safely isolated style slot',()=>{
  const questions=[
    totals+'; подача ответа: «читаю на бегу»',
    'Подсчитай доходы за октябрь 2026 года; стиль ответа: «пишу с телефона в пути»',
    'сколько заработано за октябрь 2026 года; стиль ответа: "времени у меня в обрез".',
  ];
  for(const question of questions) {
    const source=issued(question), candidate=bindRecognitionLedgerPresentation(source,baseline,b());
    assert.ok(candidate,question);
    assert.equal(candidate.envelope.detail,'interpret');
    // Ordinary segment recognition cannot detach a quote unauthenticated.
    assert.equal(bindRecognitionLedgerQuery(source,baseline,b(),{...candidate.envelope.core,id:'ledger-total'}).status,'unresolved');
    assert.equal(bindRecognitionLedgerPresentation(structuredClone(source),baseline,b()),null);
    assert.equal(verifyRecognitionLedgerPresentation(candidate,structuredClone(source),task,b()),null);
    assert.equal(verifyRecognitionLedgerPresentation(candidate,source,null,b()),null);
    const noCertificate=defaultRecognitionLedgerPresentation(candidate,source,b());
    assert.equal(noCertificate?.node.proof,'true');
    assert.equal(noCertificate?.presentationDefaulted,true);
    assert.deepEqual(noCertificate?.node.parameters,candidate.core.node.parameters);
    assert.equal(noCertificate?.semantic.tasks[0]?.presentation,undefined);
    assert.equal(defaultRecognitionLedgerPresentation(candidate,structuredClone(source),b()),null);
    const valid=verifyRecognitionLedgerPresentation(candidate,source,task,b());
    assert.ok(valid);
    assert.equal(valid.node.proof,'model_only');
    assert.deepEqual(valid.node.requestedOutputs,['report.total']);
    assert.ok(valid.obligations.every(o=>o.end<=candidate.envelope.core.end));
    assert.deepEqual(valid.semantic.tasks[0]?.presentation,{format:'text',detail:'short'});
    for(const tampered of [
      {...task,presentation:{format:'table',detail:'short'}},
      {...task,presentation:{format:'text',detail:'detailed'}},
      {...task,parameters:{'analysis.metric':'expenses'}},
      {...task,conditions:{rows:{field:'account',op:'eq',value:'id'}}},
      {...task,emit:false}, {...task,action:'propose_change'},
    ]) assert.equal(verifyRecognitionLedgerPresentation(candidate,source,tampered,b()),null);
    retireRecognitionExtractionSource(source);
    assert.equal(verifyRecognitionLedgerPresentation(candidate,source,task,b()),null);
  }
});

test('dictionary style is local; effect, unknown scope or hard evidence are not treated as style',()=>{
  const known=issued(totals+'; стиль ответа: «без лишних подробностей»');
  const positive=bindRecognitionLedgerPresentation(known,baseline,b());
  assert.equal(positive?.envelope.detail,'short');
  const proof=verifyRecognitionLedgerPresentation(positive!,known,null,b());
  assert.equal(proof?.node.proof,'true');
  assert.equal(proof?.obligations.at(-1)?.atom.kind,'presentation');
  assert.equal(verifyRecognitionLedgerPresentation(positive!,known,task,b()),null);
  assert.equal(defaultRecognitionLedgerPresentation(positive!,known,b()),null);
  const denied=[
    totals+'; стиль ответа: «не учитывай кафе»',
    totals+'; стиль ответа: «за четырнадцать дней»',
    totals+'; стиль ответа: «читаю на бегу»; переведи деньги',
    totals+'; стиль ответа: «читаю на бегу',
    totals+'; стиль ответа: «буду читать табличку», без кафе',
    totals+'; стиль ответа: «читаю на бегу» и «только кафе»',
    totals+'; стиль ответа: «читаю на бегу»; отдельно: сколько потратил',
    'Где деньги за октябрь 2026 года; стиль ответа: «читаю на бегу»',
    'Рассчитай сумму доходов за октябрь 2026 года без кафе; стиль ответа: «читаю на бегу»',
  ];
  for(const text of denied) {
    const source=issue(text);
    assert.equal(source.status==='issued'?bindRecognitionLedgerPresentation(source.source,baseline,b()):null,null,text);
  }
  const named=issued(totals+'; стиль ответа: «читаю на бегу»',[{name:'на бегу',role:'category',id:'local'}]);
  assert.equal(bindRecognitionLedgerPresentation(named,baseline,b()),null);
});

test('only an issued whole ledger sum and one separate unresolved style field can narrow to the ledger family',()=>{
 const text=totals+'; подача ответа: «читаю на бегу»',source=issued(text),offer=bindRecognitionLedgerPresentation(source,baseline,b())!;
 const needs=[{id:'request'}],scope=projectRecognitionLedgerStyle(offer,source,needs)!;
 assert.equal(scope.fullSource,true);assert.equal(scope.canValidate,true);assert.equal(scope.complete,true);
 assert.deepEqual(scope.candidates,['family:ledger']);
 const {id:_id,...financialCore}=offer.core.expectedTask;
 assert.deepEqual(scope.context,[{kind:'verified_read_only_core',task:financialCore,permittedPresentation:{format:'text',detail:['short','normal'],scope:'optional_quoted_presentation_only'}}]);
 assert.doesNotMatch(JSON.stringify(scope.context),/ownerId|basisDigest|referenceValue|amountMinor|dataRevision/);
 assert.equal(projectRecognitionLedgerStyle(offer,source,[{id:'request'},{id:'r2'}]),null);
 assert.equal(projectRecognitionLedgerStyle(offer,source,[{id:'r2'}]),null);
 assert.equal(projectRecognitionLedgerStyle(offer,issued(text),needs),null);
 assert.equal(projectRecognitionLedgerStyle(structuredClone(offer),source,needs),null);
 const local=issued(totals+'; стиль ответа: «кратко»'),direct=bindRecognitionLedgerPresentation(local,baseline,b())!;
 assert.equal(direct.envelope.detail,'short');assert.equal(projectRecognitionLedgerStyle(direct,local,needs),null);
 assert.equal(bindRecognitionLedgerPresentation(issued(text+' И переведи деньги.'),baseline,b()),null);
 retireRecognitionExtractionSource(source);assert.equal(projectRecognitionLedgerStyle(offer,source,needs),null);
});
