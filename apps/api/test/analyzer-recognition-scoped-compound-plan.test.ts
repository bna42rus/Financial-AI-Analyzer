import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {compileRecognitionScopedCompoundPlan,executeRecognitionScopedCompoundPlan,isIssuedRecognitionScopedCompoundPlan,
 readRecognitionScopedCompoundResult} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import type {ScopedCompoundResultProof} from '../src/analyzer-recognition-scoped-compound-plan.ts';
import {admitRecognitionScopedPublicConcept,proveRecognitionScopedPublicConceptLocal} from '../src/analyzer-recognition-scoped-public-concept.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now());
const basis:JsonObject={ownerId:'scoped-owner',generation:'same-generation',chatId:'same-owner-chat',chatEpoch:'same-epoch',
 checkpointHead:null,checkpointMac:null,globalScope:'unfiltered',globalRevision:0,
 globalSnapshotDigest:recognitionDigest({filter:{}}),accessRevision:'3',erasureRevision:'0',dataRevision:'9',
 certificate:recognitionDigest(null),timezone:'Europe/Moscow',asOf:'2026-12-20T14:00:00.000Z',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const text='Покажи сумму расходов за октябрь 2026 года; отдельно: Что такое инфляция?';
const issue=(original=text,active=basis,requestId='scope-request')=>{
 const s=issueRecognitionCatalogSource({requestId,sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(active)},original,
  {catalog:{accounts:[],categories:[],counterparties:[]},exactNames:{accounts:new Set(),categories:new Set(),counterparties:new Set()}},budget());
 assert.equal(s.status,'issued');return s.source;
};
const create=(s:ReturnType<typeof issue>,b=basis)=>{
 const g=admitRecognitionScopedPublicConcept(s,b,budget());assert.ok(g);
 const p=proveRecognitionScopedPublicConceptLocal(g,s,b,budget());assert.ok(p);
 return {g,p};
};

test('C09 seals the complete disjoint native total and only a public definition, retaining both original plan digests',async()=>{
 const source=issue(),{g,p}=create(source);
 const proof=await compileRecognitionScopedCompoundPlan(g,p,source,basis,async()=>true,budget());
 assert.ok(proof);
 assert.deepEqual(proof.plan.steps.map(x=>[x.id,x.action]),[['finance','compute'],['definition','explain']]);
 assert.deepEqual(proof.plan.outputs,[{ref:'finance',output:'report.total'},{ref:'definition',output:'result.display'}]);
 assert.equal(proof.outerPlanDigest,recognitionDigest(proof.plan));
 assert.equal(proof.native.planDigest,recognitionDigest({steps:[proof.plan.steps[0]],outputs:[proof.plan.outputs[0]]}));
 assert.equal(proof.glossary.planDigest,recognitionDigest({steps:[proof.plan.steps[1]],outputs:[proof.plan.outputs[1]]}));
 assert.notEqual(proof.outerPlanDigest,proof.native.planDigest);assert.notEqual(proof.outerPlanDigest,proof.glossary.planDigest);
 assert.equal(proof.native.sourceDigest,source.frame.sourceDigest);
 assert.equal(proof.glossary.sourceDigest,recognitionDigest('Что такое инфляция?'));
 assert.ok(proof.native.extent.end<proof.glossary.extent.start);
 assert.doesNotMatch(JSON.stringify(proof.plan.steps[1]),/расход|октябрь|2026|workspace|owner|1800/u);
 assert.equal(isIssuedRecognitionScopedCompoundPlan({...proof},source,basis),false);
 assert.equal(isIssuedRecognitionScopedCompoundPlan(proof,issue(),basis),false);
 assert.equal(isIssuedRecognitionScopedCompoundPlan(proof,source,{...basis,accessRevision:'4'}),false);
 assert.ok(isIssuedRecognitionScopedCompoundPlan(proof,source,basis));
 const fake:ScopedCompoundResultProof={version:'cashneuro-recognition-scoped-compound-result/1',frame:proof.frame,resultDigest:proof.outerPlanDigest};
 assert.equal(readRecognitionScopedCompoundResult(fake,proof,source,basis),null,'compiled children are not executed results');
 let claims=0;
 const absent=await executeRecognitionScopedCompoundPlan(proof,{basis,within:async()=>{throw Error('READ_WITHOUT_CERTIFIER');}},
  async()=>{claims++;return true;},budget());
 assert.equal(absent,null);assert.equal(claims,0);
 retireRecognitionExtractionSource(source);
 assert.equal(isIssuedRecognitionScopedCompoundPlan(proof,source,basis),false);
});

test('rejects copied semantic proofs, replayed frames, no independent extent, unresolved interpretation and stale authority',async()=>{
 const source=issue(),{g,p}=create(source),current=async()=>true;
 assert.equal(await compileRecognitionScopedCompoundPlan({...g},p,source,basis,current,budget()),null);
 assert.equal(await compileRecognitionScopedCompoundPlan(g,{...p},source,basis,current,budget()),null);
 assert.equal(await compileRecognitionScopedCompoundPlan(g,p,issue(text,basis,'copy-request'),basis,current,budget()),null);
 assert.equal(await compileRecognitionScopedCompoundPlan(g,p,source,basis,async()=>false,budget()),null);
 for(const wrong of [
  text.replace('; отдельно:',' и расскажи'),text.replace('; отдельно:',';'),text+'; отдельно: что такое дефляция?',
  text.replace('октябрь 2026','декабрь 2026'),text.replace('инфляция','инфляция и эти расходы'),
 ]){
  assert.equal(admitRecognitionScopedPublicConcept(issue(wrong),basis,budget()),null,wrong);
 }
 const model=issue(text.replace('Что такое инфляция?','Термин: инфляция. О чём тут вообще речь?'));
 const modelGrant=admitRecognitionScopedPublicConcept(model,basis,budget());assert.ok(modelGrant);
 assert.equal(proveRecognitionScopedPublicConceptLocal(modelGrant,model,basis,budget()),null,'no synthetic confirmation cannot masquerade as an exact glossary result');
 retireRecognitionExtractionSource(source);
 assert.equal(await compileRecognitionScopedCompoundPlan(g,p,source,basis,current,budget()),null);
});
