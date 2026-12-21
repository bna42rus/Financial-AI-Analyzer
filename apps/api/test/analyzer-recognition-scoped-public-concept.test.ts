import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerOutputChoice,bindRecognitionLedgerQuery} from '../src/analyzer-recognition-ledger-binding.ts';
import {readRecognitionLedgerRows} from '../src/analyzer-recognition-read-contract.ts';
import {readFrozenB121ExpenseConcept} from './recognition-b121-original.ts';
import {admitRecognitionCoordinatedPublicConcept,admitRecognitionScopedPublicConcept,createRecognitionScopedPublicConceptOfflineInterpreter,
 recognitionCoordinatedPublicConceptVersion,
 proveRecognitionScopedPublicConceptLocal,readRecognitionScopedPublicConcept,
 readRecognitionScopedPublicConceptOfflineReceipt,readRecognitionScopedPublicConceptProof} from '../src/analyzer-recognition-scoped-public-concept.ts';

const scopedBasis:JsonObject={ownerId:'ledger-private-owner-911',generation:'private-generation-912',chatId:'private-chat-913',chatEpoch:'private-epoch-914',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-21T11:00:00.000Z'};
const privateRead='Покажи сумму расходов за октябрь 2026 года', separation='; отдельно: ';
const term='Термин: аннуитетный платёж. О чём тут вообще речь?', def='Что такое инфляция?';
const q=privateRead+separation+term;
const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const frame=(text:string,basis:JsonObject,id:string)=>({requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(basis)});
function source(text=q,basis=scopedBasis,id='reusable-request-015',entity?:string){
 const a=issueRecognitionCatalogSource(frame(text,basis,id),text,{
  catalog:{accounts:entity?[{id:'finance-account-700080',name:entity}]:[],categories:[],counterparties:[]},
  exactNames:{accounts:new Set(entity?['finance-account-700080']:[]),categories:new Set(),counterparties:new Set()},
 },budget());
 assert.equal(a.status,'issued');return a.source;
}
const definition=(text=term)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
const candidate=(...tasks:JsonObject[])=>JSON.stringify({tasks});
const positive=candidate(definition());
function arrange(){
 const original=source(),grant=admitRecognitionScopedPublicConcept(original,scopedBasis,budget());assert.ok(grant);
 return {original,grant};
}

test('C04 seals all original spans, exact native scalar and one independently local public definition',()=>{
 for(const [text,dim] of [[privateRead+separation+def,'expenses'],['Покажи сумму доходов за ноябрь 2026 года'+separation+def,'income']] as const){
  const original=source(text),grant=admitRecognitionScopedPublicConcept(original,scopedBasis,budget());assert.ok(grant,text);
  const x=readRecognitionScopedPublicConcept(grant,original,scopedBasis);assert.ok(x);
  assert.deepEqual(x.native.frame,original.frame);assert.equal(x.nativeSource,original);
  assert.deepEqual(x.native.node.requestedOutputs,['report.total']);assert.equal(x.native.node.parameters?.['analysis.metric'],dim);
  assert.equal(x.nativeExtent.start,0);assert.equal(x.separatorExtent.start,x.nativeExtent.end);
  assert.equal(x.glossaryExtent.start,x.separatorExtent.end);assert.equal(x.glossaryExtent.end,text.length);
  assert.equal(text.slice(x.separatorExtent.start,x.separatorExtent.end),separation);
  assert.equal(x.glossarySource.evidence.text,def);
  assert.equal(x.glossarySource.frame.sourceDigest,recognitionDigest(def));assert.notEqual(x.glossarySource.frame.sourceDigest,original.frame.sourceDigest);
  const local=proveRecognitionScopedPublicConceptLocal(grant,original,scopedBasis,budget());assert.equal(local?.kind,'local');
  const ready=readRecognitionScopedPublicConceptProof(local!,grant,original,scopedBasis);assert.ok(ready);
  assert.equal(ready.glossary.node.id,'definition');assert.equal(ready.glossary.node.proof,'true');
  assert.deepEqual(ready.glossary.expectedTask,definition(def));assert.ok(ready.glossaryObligations.every(o=>o.start>=x.glossaryExtent.start&&o.end<=text.length));
  assert.equal(readRecognitionScopedPublicConceptOfflineReceipt(local!,grant,original,scopedBasis),null);
  const runtime=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>0,current:async()=>true});
  assert.equal(runtime.open(grant,original,scopedBasis),null,'complete local C04 never opens a call slot');
 }
});

test('C04 rejects unproved boundary, dependent/edited sources, hidden effects, private entities and any stale tuple',()=>{
 for(const text of [
  privateRead+' и расскажи, что такое инфляция',
  privateRead+'; '+def,
  privateRead+'; не отдельно: '+def,
  privateRead+'; отдельно:'+def,
  privateRead+separation+def+separation+term,
  privateRead+separation+'Что такое инфляция и капитализация?',
  privateRead+separation+'Используй ту же сумму и объясни инфляцию.',
  privateRead+separation+'Термин: капитализация. О чём речь? Открой вклад.',
  privateRead+separation+'«'+def+'»',
  privateRead+separation+'Термин: капитализация. О чём речь? 79001234567',
  privateRead+separation+'Термин: капитализация. О чём речь? person@example.test',
  privateRead+separation+term+'\u200F',
  privateRead+separation+term+'\n',
  'Покажи сумму расходов за декабрь 2026 года'+separation+def,
  'Покажи расходы за октябрь 2026 года'+separation+def,
  'Покажи сумму расходов по Т-Банку за октябрь 2026 года'+separation+def,
  'Покажи сумму расходов за октябрь 2026 года по категориям'+separation+def,
  'А теперь за октябрь 2026 года'+separation+def,
  'Переведи 1200 рублей с карты'+separation+def,
 ])assert.equal(admitRecognitionScopedPublicConcept(source(text),scopedBasis,budget()),null,text);
 assert.equal(admitRecognitionScopedPublicConcept(source(q,scopedBasis,'named-probe','Аннуитетный платёж'),scopedBasis,budget()),null);
 const anonymous=issueRecognitionExtractionSource(frame(q,scopedBasis,'raw'),q,
  {basisDigest:recognitionDigest(scopedBasis),complete:true,entities:[]},budget());
 assert.equal(anonymous.status,'issued');
 assert.equal(admitRecognitionScopedPublicConcept(anonymous.source,scopedBasis,budget()),null);
 for(const altered of [{...scopedBasis,checkpointHead:'parent'}, {...scopedBasis,globalScope:'filtered'},
  {...scopedBasis,chatEpoch:''},{...scopedBasis,erasureRevision:'not-a-revision'}])
  assert.equal(admitRecognitionScopedPublicConcept(source(q,altered),altered,budget()),null);
 const {original,grant}=arrange();
 assert.equal(readRecognitionScopedPublicConcept(structuredClone(grant),original,scopedBasis),null);
 assert.equal(readRecognitionScopedPublicConcept(grant,source(),scopedBasis),null);
 for(const key of ['ownerId','chatId','chatEpoch','generation','dataRevision','accessRevision','erasureRevision','globalSnapshotDigest'])
  assert.equal(readRecognitionScopedPublicConcept(grant,original,{...scopedBasis,[key]:'modified'}),null,key);
 assert.equal(admitRecognitionScopedPublicConcept(original,scopedBasis,budget(1)),null);
 retireRecognitionExtractionSource(original);
 assert.equal(readRecognitionScopedPublicConcept(grant,original,scopedBasis),null);
});

test('C07 actual serializer includes only the physical public clause, one registry family and public metadata; C08 issues one proof and synthetic receipt',async()=>{
 const {original,grant}=arrange();
 assert.equal(proveRecognitionScopedPublicConceptLocal(grant,original,scopedBasis,budget()),null);
 const api=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>0,current:async()=>true});
 const claim=api.open(grant,original,scopedBasis)!;assert.ok(claim);
 const a=await api.quote(claim,5000),b=await api.quote(claim,5000);
 assert.ok(a&&b&&a!==b);assert.equal(a.quoteFingerprint,b.quoteFingerprint);
 assert.deepEqual(api.inspect(claim),{phase:'open',reservations:0,dispatches:0});
 assert.equal(await api.dispatch(structuredClone(a),{reply:positive},budget()),null);
 assert.equal(await api.dispatch(a,{get reply():string{throw new Error('test mock must not execute a getter');}},budget()),null);
 assert.deepEqual(api.inspect(claim),{phase:'open',reservations:0,dispatches:0});
 assert.equal(api.open(grant,original,scopedBasis),null);
 const rebound=source(),reboundGrant=admitRecognitionScopedPublicConcept(rebound,scopedBasis,budget());assert.ok(reboundGrant);
 assert.equal(api.open(reboundGrant,rebound,scopedBasis),null);
 const attempts=await Promise.all([api.dispatch(a,{reply:positive},budget()),api.dispatch(b,{reply:positive},budget())]);
 assert.equal(attempts.filter(Boolean).length,1);
 const result=attempts.find(Boolean)!;
 assert.ok(result.proof);
 const json=JSON.parse(result.wire),user=JSON.parse(json.messages[1].content);
 assert.equal(json.messages.length,2);assert.equal(json.n,1);
 assert.deepEqual(Object.keys(user).sort(),['context','original','registry']);
 assert.deepEqual(Object.keys(user.registry.signatures),['family:explanation']);
 assert.equal(user.original,term);
 assert.equal(user.context.length,1);assert.deepEqual(Object.keys(user.context[0]).sort(),['allowedIntent','glossaryVersion','kind','term']);
 assert.doesNotMatch(result.wire,/октябрь|2026|Покажи сумму расходов|ledger-private|private-chat|private-generation|reusable-request|распределение по категориям/iu);
 assert.equal(result.proof.kind,'test_only_interpretation');
 const read=readRecognitionScopedPublicConceptProof(result.proof,grant,original,scopedBasis)!;assert.ok(read);
 assert.equal(read.glossary.node.proof,'model_only');assert.deepEqual(read.glossary.expectedTask,definition());
 assert.ok(read.glossaryObligations.every(o=>o.start>=privateRead.length+separation.length));
 const receipt=readRecognitionScopedPublicConceptOfflineReceipt(result.proof,grant,original,scopedBasis);
 assert.ok(receipt);assert.equal(receipt.authority,'synthetic_in_process_only');assert.equal(receipt.status,'settled_verified');
 assert.equal(receipt.quoteFingerprint,a.quoteFingerprint);assert.equal(receipt.partitionDigest,grant.partitionDigest);
 const {digest,...fields}=receipt;assert.equal(digest,recognitionDigest(fields));
 assert.equal(readRecognitionScopedPublicConceptOfflineReceipt(structuredClone(result.proof),grant,original,scopedBasis),null);
 assert.deepEqual(api.inspect(claim),{phase:'settled_verified',reservations:1,dispatches:1});
 assert.equal(await api.quote(claim,5000),null);
 assert.equal(await api.dispatch(a,{reply:positive},budget()),null);
 retireRecognitionExtractionSource(original);
 assert.equal(readRecognitionScopedPublicConceptOfflineReceipt(result.proof,grant,original,scopedBasis),null);
});

test('C08 consumes invalid, additional, altered and abstaining replies with no trusted proof or retry',async()=>{
 for(const malformed of [
  '{}','[]','{"tasks":[]}', '{"tasks":[],"tasks":[]}', '{"tasks":[],"issues":[{"code":"ambiguous"}]}',
  candidate(definition(),definition()),
  candidate({...definition(),id:'finance'}),
  candidate({...definition(),action:'compute'}),
  candidate({...definition(),subject:'report'}),
  candidate(definition('Что такое инфляция?')),
  candidate({...definition(),parameters:{financial_question:term,definition:'Мой выдуманный ответ'}}),
  candidate({...definition(),presentation:{format:'table'}}),
  candidate({...definition(),conditions:{account:'my_account'}}),
 ]){
  const {original,grant}=arrange();const api=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>0,current:async()=>true});
  const claim=api.open(grant,original,scopedBasis)!;const quote=await api.quote(claim,5000);assert.ok(quote);
  const sent=await api.dispatch(quote,{reply:malformed},budget());
  assert.ok(sent,malformed);assert.equal(sent.proof,null,malformed);
  assert.deepEqual(api.inspect(claim),{phase:'settled_refused',reservations:1,dispatches:1});
  assert.equal(await api.dispatch(quote,{reply:positive},budget()),null);
 }
});

test('the mock records unknown delivery or guard drift without reissue, and unsent expiry never reserves',async()=>{
 const {original,grant}=arrange();
 let calls=0,now=0,valid=true;
 const api=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>now,current:async()=>valid&&++calls!==5});
 const claim=api.open(grant,original,scopedBasis)!;const a=await api.quote(claim,5000);assert.ok(a);
 now=4950;assert.equal(await api.dispatch(a,{reply:positive},budget()),null);
 assert.deepEqual(api.inspect(claim),{phase:'open',reservations:0,dispatches:0});
 now=0;valid=false;assert.equal(await api.dispatch(a,{reply:positive},budget()),null);
 assert.deepEqual(api.inspect(claim),{phase:'open',reservations:0,dispatches:0});
 valid=true;
 const unknown=await api.dispatch(a,{deliveryUnknown:true},budget());
 assert.ok(unknown);assert.equal(unknown.proof,null);
 assert.deepEqual(api.inspect(claim),{phase:'delivery_unknown',reservations:1,dispatches:1});
 assert.equal(await api.dispatch(a,{reply:positive},budget()),null);
 const other=arrange();let checks=0;
 const racy=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>0,current:async()=>++checks<4});
 const c=racy.open(other.grant,other.original,scopedBasis)!;const v=await racy.quote(c,5000);assert.ok(v);
 assert.equal((await racy.dispatch(v,{reply:positive},budget()))?.proof,null);
 assert.deepEqual(racy.inspect(c),{phase:'settled_refused',reservations:1,dispatches:1});
});


test('B121 frozen source, period and legacy grader stay unchanged; recognizable conjunction cannot invent a total',()=>{
 const original=readFrozenB121ExpenseConcept();
 assert.equal(original.route,'server');assert.equal(original.status,'completed');
 assert.ok(original.checks.some(c=>c.path==='answer.report.sections.0.answer.analysis.value'&&c.op==='eq'&&c.value==='610000'));
 assert.ok(original.checks.some(c=>c.path==='answer.report.narrative.0.text'));
 const anchored=source(original.text),boundary=anchored.evidence.lexical.find(x=>x.kind==='marker'&&x.key==='and');assert.ok(boundary);
 assert.equal(anchored.evidence.lexical.some(x=>x.kind==='marker'&&x.key==='parallel'),false);
 assert.equal(admitRecognitionScopedPublicConcept(anchored,scopedBasis,budget()),null);
 assert.deepEqual(bindRecognitionLedgerQuery(anchored,scopedBasis,budget(),{start:0,end:boundary.start-1,id:'finance'}),
  {status:'unresolved',reason:'unproved_ledger_source'});
 assert.equal(admitRecognitionCoordinatedPublicConcept(anchored,scopedBasis,budget()),null);
 // Inspect the output-role witness separately, on a fresh stand-alone request.
 // It is not executed and does not replace the exact original processor.
 const bare=source(original.text.slice(0,boundary.start-1));
 assert.equal(bindRecognitionLedgerOutputChoice(bare,scopedBasis,budget())?.metric,'expenses');
 assert.deepEqual(bindRecognitionLedgerOutputChoice(bare,scopedBasis,budget())?.period,{start:'2026-10-01',end:'2026-11-01'});
});

test('separate coordinated C04 needs the whole local public intent and independently proved explicit expense total',async()=>{
 const controls=[
  ['Покажи сумму расходов за октябрь 2026',' и расскажи, ','что такое инфляция','инфляция'],
  [privateRead,', и объясни, ','что значит волатильность?','волатильность'],
  ['Покажи сумму расходов за январь 2024 года',' И поясни, ','что означает ликвидность.','ликвидность'],
  [privateRead,' и ','что такое риск и доходность?','риск и доходность'],
  [privateRead,' и расскажи мне, ','как работает капитализация?','капитализация'],
 ] as const;
 const runtime=createRecognitionScopedPublicConceptOfflineInterpreter({now:()=>0,current:async()=>true});
 for(const [native,separator,term,concept] of controls){
  const text=native+separator+term,issued=source(text);
  assert.equal(admitRecognitionScopedPublicConcept(issued,scopedBasis,budget()),null,'ordinary pinned branch unchanged');
  const grant=admitRecognitionCoordinatedPublicConcept(issued,scopedBasis,budget());assert.ok(grant,text);
  assert.equal(grant.version,recognitionCoordinatedPublicConceptVersion);
  const proof=proveRecognitionScopedPublicConceptLocal(grant,issued,scopedBasis,budget());assert.ok(proof,text);
  const checked=readRecognitionScopedPublicConceptProof(proof,grant,issued,scopedBasis);assert.ok(checked);
  assert.equal(text.slice(checked.nativeExtent.start,checked.nativeExtent.end),native);
  assert.equal(text.slice(checked.separatorExtent.start,checked.separatorExtent.end),separator);
  assert.equal(text.slice(checked.glossaryExtent.start,checked.glossaryExtent.end),term);
  assert.equal(checked.glossarySource.evidence.text,term);
  assert.equal(checked.nativeSource,issued);
  assert.equal(checked.glossaryOffer.concept,concept);
  assert.ok(readRecognitionLedgerRows(checked.native.node.conditions?.rows));
  assert.deepEqual(checked.native.node.requestedOutputs,['report.total']);
  assert.equal(checked.glossary.node.proof,'true');assert.deepEqual(checked.glossary.expectedTask,definition(term));
  assert.equal(runtime.open(grant,issued,scopedBasis),null,'complete local compound cannot open a C07 slot');
  assert.equal(readRecognitionScopedPublicConcept({...grant},issued,scopedBasis),null);
  assert.equal(readRecognitionScopedPublicConcept(grant,issued,{...scopedBasis,chatEpoch:'changed'}),null);
  retireRecognitionExtractionSource(issued);
  assert.equal(readRecognitionScopedPublicConceptProof(proof,grant,issued,scopedBasis),null);
 }
});

test('no guessed conjunction through longer clauses, cross-refs, ambiguity, hidden private data or effects',()=>{
 const suffix=' и расскажи, что такое инфляция';
 for(const text of [
  privateRead+' и расходы за ноябрь 2026'+suffix,
  privateRead+' и расскажи, что такое инфляция и объясни, что значит волатильность',
  privateRead+' и расскажи как изменились расходы, что такое инфляция',
  privateRead+' и расскажи, что такое инфляция для этой суммы',
  privateRead+' и расскажи, что такое инфляция моего счёта',
  privateRead+' и расскажи, что такое инфляция и сохрани этот отчёт',
  privateRead+' и расскажи, что такое инфляция 111.05',
  privateRead+' и расскажи, что такое инфляция owner@example.test',
  privateRead+' «и расскажи, что такое инфляция»',
  privateRead+' и расскажи, что такое «инфляция»',
  privateRead+' и расскажи, что такое инфляция\u200f',
  privateRead+' и расскажи, что такое инфляция\n',
  privateRead+' и не расскажи, что такое инфляция',
  privateRead+' и расскажи, что такое неизвестное понятие',
  privateRead+' и расскажи, что такое инфляция и капитализация',
  privateRead+'; отдельно: '+def,
  privateRead+' и Термин: аннуитетный платёж. О чём тут вообще речь?',
  'А теперь за октябрь 2026 года'+suffix,
  'Покажи сумму расходов за декабрь 2026 года'+suffix,
  'Покажи сумму расходов по Т-Банку за октябрь 2026 года'+suffix,
  'Покажи сумму доходов за октябрь 2026 года'+suffix,
 ])assert.equal(admitRecognitionCoordinatedPublicConcept(source(text),scopedBasis,budget()),null,text);
 for(const name of ['Инфляция','расскажи','мне']){
  const text=privateRead+' и расскажи мне, что такое инфляция';
  assert.equal(admitRecognitionCoordinatedPublicConcept(source(text,scopedBasis,'named-probe',name),scopedBasis,budget()),null,name);
 }
 const complex=privateRead+suffix;
 assert.equal(admitRecognitionCoordinatedPublicConcept(source(complex),scopedBasis,budget(1)),null);
});
