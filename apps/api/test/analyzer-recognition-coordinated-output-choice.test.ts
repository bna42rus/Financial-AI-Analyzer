import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerOutputChoiceOpening} from '../src/analyzer-recognition-ledger-output-choice-c06.ts';
import {admitRecognitionCoordinatedPublicConcept,admitRecognitionScopedPublicConcept,bindRecognitionCoordinatedLedgerOutputWithDefinition,
 readRecognitionCoordinatedLedgerOutputChoiceDraft,recognitionCoordinatedLedgerOutputChoiceVersion} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {readFrozenB121ExpenseConcept} from './recognition-b121-original.ts';

const basis:JsonObject={ownerId:'ledger-private-owner-911',generation:'private-generation-912',chatId:'private-chat-913',chatEpoch:'private-epoch-914',
 dataRevision:'8',accessRevision:'9',erasureRevision:'10',globalRevision:3,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 timezone:'Europe/Moscow',asOf:'2026-12-21T11:00:00.000Z'};
const budget=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const frame=(text:string,b:JsonObject,requestId:string)=>({requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)});
function issue(text:string,b=basis,id='same-request-id',name?:string){
 const result=issueRecognitionCatalogSource(frame(text,b,id),text,{
  catalog:{accounts:name?[{id:'finance-account-700080',name}]:[],categories:[],counterparties:[]},
  exactNames:{accounts:new Set(name?['finance-account-700080']:[]),categories:new Set(),counterparties:new Set()},
 },budget());
 assert.equal(result.status,'issued');return result.source;
}
const old=readFrozenB121ExpenseConcept();
const native='Покажи расходы за октябрь 2026';
const separator=' и расскажи, ';
const publicQuestion='что такое инфляция';
const expected={metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'}} as const;

test('B121 original admits exactly one owned native sum/list question and a separately proved public definition',()=>{
 assert.equal(old.text,native+separator+publicQuestion);
 const source=issue(old.text),initial=bindRecognitionCoordinatedLedgerOutputWithDefinition(source,basis,budget());assert.ok(initial);
 assert.equal(initial.version,recognitionCoordinatedLedgerOutputChoiceVersion);
 assert.deepEqual(initial.selector,expected);
 assert.deepEqual(initial.alternatives,['total','rows']);
 const inflation=findFinancialGlossaryTerm('инфляция');assert.ok(inflation);
 assert.deepEqual(initial.definition,{concept:inflation.term,definition:inflation.definition});
 assert.equal(initial.definitionDigest,recognitionDigest(inflation.definition));
 assert.equal(initial.frame,source.frame);
 assert.equal(initial.publicSourceDigest,recognitionDigest(publicQuestion));
 assert.deepEqual(Object.keys(initial).sort(),['alternatives','claimsDigest','definition','definitionDigest','frame','partitionDigest','publicSourceDigest','selector','version']);
 const proof=readRecognitionCoordinatedLedgerOutputChoiceDraft(initial,source,basis);assert.ok(proof);
 for(const [span,bytes] of [[proof.nativeExtent,native],[proof.separatorExtent,separator],[proof.glossaryExtent,publicQuestion],
  [proof.operator,'Покажи'],[proof.mention,'расходы'],[proof.periodSpan,'за октябрь 2026']] as const)
  assert.equal(old.text.slice(span.start,span.end),bytes);
 assert.deepEqual(bindRecognitionCoordinatedLedgerOutputWithDefinition(source,basis,budget()),initial);
 const alternate=bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(native+separator+'что такое капитализация'),basis,budget());assert.ok(alternate);
 assert.deepEqual(alternate.selector,initial.selector);
 assert.notEqual(alternate.claimsDigest,initial.claimsDigest);
 assert.notEqual(alternate.partitionDigest,initial.partitionDigest);
 // The exact B121 request is not admitted unchanged to either execution
 // binder or to the old whole-turn C06 opening.
 assert.equal(admitRecognitionCoordinatedPublicConcept(source,basis,budget()),null);
 assert.equal(admitRecognitionScopedPublicConcept(source,basis,budget()),null);
 assert.equal(bindRecognitionLedgerOutputChoiceOpening(source,basis,budget()),null);
 assert.equal(readRecognitionCoordinatedLedgerOutputChoiceDraft(structuredClone(initial),source,basis),null);
 assert.equal(readRecognitionCoordinatedLedgerOutputChoiceDraft(initial,issue(old.text),basis),null);
 assert.equal(readRecognitionCoordinatedLedgerOutputChoiceDraft(initial,source,{...basis,erasureRevision:'11'}),null);
 retireRecognitionExtractionSource(source);
 assert.equal(readRecognitionCoordinatedLedgerOutputChoiceDraft(initial,source,basis),null);
});

test('the closed choice is general across established native selectors and catalog concepts, not a B121 phrase rule',()=>{
 for(const [text,metric,start,end,concept] of [
  ['Покажи доходы за ноябрь 2026 года, и объясни, что значит волатильность?','income','2026-11-01','2026-12-01','волатильность'],
  ['Покажи расходы за январь 2024 года и поясни, что означает ликвидность.','expenses','2024-01-01','2024-02-01','ликвидность'],
  ['Покажи расходы за октябрь 2026 и что такое риск и доходность?','expenses','2026-10-01','2026-11-01','риск и доходность'],
 ] as const){
  const source=issue(text),draft=bindRecognitionCoordinatedLedgerOutputWithDefinition(source,basis,budget());assert.ok(draft,text);
  assert.deepEqual(draft.selector,{metric,period:{start,end}});
  assert.equal(draft.definition.concept,concept);
  assert.deepEqual(draft.alternatives,['total','rows']);
 }
 const explicit='Покажи сумму расходов за октябрь 2026';
 assert.ok(admitRecognitionCoordinatedPublicConcept(issue(explicit+separator+publicQuestion),basis,budget()));
 assert.ok(admitRecognitionScopedPublicConcept(issue(explicit+'; отдельно: '+publicQuestion),basis,budget()));
 assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(explicit+separator+publicQuestion),basis,budget()),null);
 const oldOpening=bindRecognitionLedgerOutputChoiceOpening(issue(native),basis,budget());assert.deepEqual(oldOpening?.selector,expected);
 assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(native),basis,budget()),null);
});

test('rejects private or coupled meaning, bad source/scope, output already chosen, added clauses/effects and unknown definitions',()=>{
 for(const text of [
  'Покажи список расходных операций за октябрь 2026'+separator+publicQuestion,
  'Покажи расходы по Т-Банку за октябрь 2026'+separator+publicQuestion,
  'Покажи расходы за октябрь 2026 года по категориям'+separator+publicQuestion,
  'Покажи расходы за декабрь 2026'+separator+publicQuestion,
  'Покажи мои расходы за октябрь 2026 по моей карте'+separator+publicQuestion,
  'А теперь за октябрь 2026'+separator+publicQuestion,
  native+' и расходы за ноябрь 2026'+separator+publicQuestion,
  native+separator+publicQuestion+' и объясни, что такое вклад',
  native+separator+publicQuestion+' по этим расходам',
  native+separator+publicQuestion+' и отправь 24 рубля',
  native+separator+publicQuestion+' Иван',
  native+separator+publicQuestion+' 112.03',
  native+separator+publicQuestion+' author@example.test',
  native+separator+publicQuestion+'\u200f',
  native+' «'+separator+publicQuestion+'»',
  native+' и не расскажи, '+publicQuestion,
  native+' и расскажи мне о трате, '+publicQuestion,
  native+' и расскажи, что такое нераспознанный термин',
  native+'; отдельно: '+publicQuestion,
 ])assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(text),basis,budget()),null,text);
 for(const name of ['Инфляция','Расскажи','Расходы'])
  assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(old.text,basis,'named-probe',name),basis,budget()),null,name);
 const raw=issueRecognitionExtractionSource(frame(old.text,basis,'generic-source'),old.text,
  {basisDigest:recognitionDigest(basis),entities:[],complete:true},budget());assert.equal(raw.status,'issued');
 assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(raw.source,basis,budget()),null);
 for(const b of [{...basis,checkpointHead:'nonempty'},{...basis,globalScope:'filtered'},{...basis,accessRevision:'invalid'},
  {...basis,registryHash:'other'}])assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(old.text,b),b,budget()),null);
 assert.equal(bindRecognitionCoordinatedLedgerOutputWithDefinition(issue(old.text),basis,budget(1)),null);
});
