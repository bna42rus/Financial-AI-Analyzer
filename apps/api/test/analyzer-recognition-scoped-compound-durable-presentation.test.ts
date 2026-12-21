import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {findFinancialGlossaryTerm} from '../../../packages/analyzer/src/financial-concepts.ts';
import {matchesRecognitionDurableScopedCompoundPresentation,recognitionDurableScopedCompoundAnswerVersion,
 recognitionDurableScopedCompoundManifestVersion,recognitionDurableScopedCompoundScopeDigest} from '../src/analyzer-recognition-scoped-compound-durable-presentation.ts';
import {matchesRecognitionScopedCompoundDependencyPins,matchesRecognitionScopedCompoundStagedProjection,
 recognitionScopedCompoundStagedMarkerVersion,recognitionScopedCompoundStagedPresentationVersion}
 from '../src/analyzer-recognition-scoped-compound-staged-projection.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const h=(s:string)=>recognitionDigest(s);
const basis:JsonObject={ownerId:'opaque-owner',chatId:randomUUID(),chatEpoch:randomUUID(),generation:randomUUID(),timezone:'Europe/Moscow',
 accessRevision:'3',dataRevision:'7',erasureRevision:'0',globalRevision:2,globalScope:'unfiltered',globalSnapshotDigest:h('global'),
 checkpointHead:null,checkpointMac:null,registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const term=findFinancialGlossaryTerm('инфляция');assert.ok(term);
const answer={version:recognitionDurableScopedCompoundAnswerVersion,sections:[
 {kind:'certified_ledger_total',metric:'expenses',period:{start:'2024-01-01',end:'2024-02-01'},totalMinor:'128000',count:2},
 {kind:'public_catalog_definition',concept:term.term,definition:term.definition},
]};
function stamp(content:unknown=answer){
 const value={version:recognitionDurableScopedCompoundManifestVersion,
  frame:{requestId:randomUUID(),sourceDigest:h('original'),basisDigest:recognitionDigest(basis)},partitionDigest:h('partition'),
  outerPlanDigest:h('complete'),registryHash:recognitionWire.registryHash,publicationScopeDigest:recognitionDurableScopedCompoundScopeDigest(basis),
  settlement:{bindingVersion:'cashneuro-recognition-scoped-interpretation-test/1',bindingDigest:h('binding'),settlementDigest:h('settlement'),
   requestFingerprint:h('request'),quoteWireDigest:h('quote bytes'),callFingerprint:h('call'),
   bindingScopeDigest:recognitionDigest([basis.ownerId!,basis.chatId!,basis.chatEpoch!,basis.generation!]),acceptedSemanticDigest:h('narrow accepted semantic')},
  native:{role:'certified_ledger_total',nodeId:'finance',planDigest:h('nplan'),receiptDigest:h('nreceipt'),windowDigest:h('manifest'),
   contributorDigest:h('contributors'),transactionsDigest:h('operations'),statementFilesDigest:h('statements')},
  glossary:{role:'public_catalog_definition',nodeId:'definition',planDigest:h('gplan'),sourceDigest:h('public source'),
   receiptDigest:h('greceipt'),definitionDigest:recognitionDigest(term!.definition)},
  canonicalAnswerDigest:recognitionDigest(content as JsonObject)};
 return {...value,resultDigest:recognitionDigest(value)};
}

test('the durable marker is a closed two-section data checksum, not a financial or replay handle',()=>{
 const manifest=stamp();
 assert.equal(matchesRecognitionDurableScopedCompoundPresentation(manifest,answer,basis),true);
 assert.equal(matchesRecognitionDurableScopedCompoundPresentation(JSON.parse(JSON.stringify(manifest)),JSON.parse(JSON.stringify(answer)),basis),true);
 assert.doesNotMatch(JSON.stringify(manifest),/128000|инфляция|opaque-owner|"transactions":|"statementFiles":|"definition":/u);
 for(const changed of [
  {...manifest,version:'cashneuro-recognition-scoped-compound-local-preflight/1'},
  {...manifest,settlement:{...manifest.settlement,quoteWireDigest:h('another quote')}},
  {...manifest,settlement:{...manifest.settlement,requestFingerprint:manifest.settlement.callFingerprint}},
  {...manifest,native:{...manifest.native,transactionsDigest:h('other operations')}},
  {...manifest,glossary:{...manifest.glossary,receiptDigest:h('other definition proof')}},
  {...manifest,native:{...manifest.native,statementFileIds:[randomUUID()]}},
 ])assert.equal(matchesRecognitionDurableScopedCompoundPresentation(changed,answer,basis),false);
 for(const scope of [{...basis,ownerId:'other'},{...basis,chatEpoch:randomUUID()},{...basis,erasureRevision:'8'},
  {...basis,accessRevision:'4'},{...basis,timezone:'UTC'},{...basis,globalScope:'inherited'}])
  assert.equal(matchesRecognitionDurableScopedCompoundPresentation(manifest,answer,scope),false);
 for(const changed of [{...answer,sections:[...answer.sections,{kind:'effect'}]}, {...answer,sections:[...answer.sections].reverse()},
  {...answer,sections:[{...answer.sections[0],totalMinor:'128001'},answer.sections[1]!]}])
  assert.equal(matchesRecognitionDurableScopedCompoundPresentation(manifest,changed,basis),false);
});

test('native number/domain and fixed catalog definition are checked independently of digest equality',()=>{
 const finance=answer.sections[0]!,publicConcept=answer.sections[1]!;
 for(const wrong of [
  {...answer,sections:[{...finance,totalMinor:'128000.0'},publicConcept]},
  {...answer,sections:[{...finance,period:{start:'2024-02-31',end:'2024-03-10'}},publicConcept]},
  {...answer,sections:[{...finance,metric:'turnover'},publicConcept]},
  {...answer,sections:[finance,{...publicConcept,definition:'Подложенная формулировка'}]},
  {...answer,sections:[finance,{...publicConcept,ref:'finance'}]},
 ])assert.equal(matchesRecognitionDurableScopedCompoundPresentation(stamp(wrong),wrong,basis),false);
});

function shape(content:unknown,text:string){
 const presentation={version:recognitionScopedCompoundStagedPresentationVersion,answer:content as JsonObject,text};
 const marker={version:recognitionScopedCompoundStagedMarkerVersion,manifest:stamp(content),presentationDigest:recognitionDigest(presentation)};
 return {marker,presentation};
}

test('scoped staging accepts only canonical render, bound sections and explicit expense protocol',()=>{
 const concept=answer.sections[1]!;
 const suffix=`\n\n${term.term}: ${term.definition}`;
 const standard=`Расходы за 01.01.2024–31.01.2024: 1\u00a0280,00\u00a0₽.${suffix}`;
 let {marker,presentation}=shape(answer,standard);
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis),true);
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(JSON.parse(JSON.stringify(marker)),JSON.parse(JSON.stringify(presentation)),basis),true,
  'wire normalization verifies structure, not the C09/C10 issuer');
 assert.doesNotMatch(JSON.stringify(marker),/128000|инфляция|opaque-owner|"transactions":|"statementFiles":|"text":/u);
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,{...basis,erasureRevision:'1'}),false);
 assert.equal(matchesRecognitionScopedCompoundStagedProjection({...marker,description:'hidden'},presentation,basis),false);
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,{...presentation,html:'not safe'},basis),false);
 const malicious={...presentation};Object.defineProperty(malicious,'text',{get:()=>assert.fail('never run'),enumerable:true});
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,malicious,basis),false);
 for(const body of [standard+'\nДанные подтверждены моделью.',standard.replace('31.01.2024','01.02.2024'),
  standard.replace('1\u00a0280,00','12,80'),standard.replace('Расходы','Доходы')]){
  ({marker,presentation}=shape(answer,body));
  assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis),false,'rehashing edited text does not canonicalize it');
 }
 const finance=answer.sections[0]!;
 const income={...answer,sections:[{...finance,metric:'income'},concept]};
 ({marker,presentation}=shape(income,standard));
 assert.ok(matchesRecognitionDurableScopedCompoundPresentation(marker.manifest,income,basis),'old structural DTO is intentionally wider');
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis),false,'this positive expense route is not permission for income');
 const single={...answer,sections:[{...finance,period:{start:'2024-01-31',end:'2024-02-01'},totalMinor:'-1'},concept]};
 ({marker,presentation}=shape(single,`Расходы за 31.01.2024: −0,01\u00a0₽.${suffix}`));
 assert.equal(matchesRecognitionScopedCompoundStagedProjection(marker,presentation,basis),true,'signed kopecks and half-open one-day period remain exact');
});

test('native pins need every canonical independent dependency, not a row ID copied into marker',()=>{
 const transactions=[randomUUID(),randomUUID()].sort(),statementFiles=[randomUUID(),randomUUID()].sort();
 const raw=stamp();
 const manifest={...raw,native:{...raw.native,role:'certified_ledger_total' as const,
  transactionsDigest:recognitionDigest(transactions),statementFilesDigest:recognitionDigest(statementFiles)}} as
  Parameters<typeof matchesRecognitionScopedCompoundDependencyPins>[0];
 assert.equal(matchesRecognitionScopedCompoundDependencyPins(manifest,{transactions,statementFiles}),true);
 for(const candidate of [
  {transactions:[...transactions].reverse(),statementFiles}, {transactions:[transactions[0],transactions[0]],statementFiles},
  {transactions,statementFiles:statementFiles.slice(0,1)}, {transactions,statementFiles:[...statementFiles,randomUUID()].sort()},
  {transactions,statementFiles,owner:'not native'}, {transactions:[],statementFiles}, {transactions,statementFiles:['not a uuid']},
 ])assert.equal(matchesRecognitionScopedCompoundDependencyPins(manifest,candidate),false);
});
