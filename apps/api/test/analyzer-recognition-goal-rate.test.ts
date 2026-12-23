import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCalculatorQuery,proveGoalRateGap,matchesGoalRateGap,proposeGoalRateCompletion,isIssuedRecognitionPendingCalculatorClarification} from '../src/analyzer-recognition-calculator-binding.ts';
import { issueRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { recognitionDigest, recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:2,
 globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),ownerId:'synthetic-owner',chatId:'39892829-727b-4787-891c-967951fb8bc7',
 chatEpoch:'645a54f6-486a-4a05-991e-dcbc56c293db',generation:'8e4a6a7e-c434-47c6-8098-c6810317c402',dataRevision:'7',
 accessRevision:'3',erasureRevision:'0',semanticHash:recognitionWire.semanticHash,planHash:recognitionWire.planHash,
 promptHash:recognitionWire.promptHash,policyVersion:recognitionWire.bytePolicy.version,certificate:recognitionDigest(null),
 timezone:'Europe/Moscow',anchorAt:'2026-12-10 14:37:05+00',periodStart:'2026-12-10 14:37:05+00',
 checkpointHead:null,checkpointMac:null,asOf:'2026-12-18T19:00:00.000Z'};
function source(text:string,requestId='current-test',issuedBasis:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(issuedBasis)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},b());
 assert.equal(result.status,'issued',text);return result.source;
}
const fixture=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-planning-deep-variants.json',import.meta.url),'utf8')) as {scenarios:{id:string;turns:{text:string}[]}[]};
const cases=fixture.scenarios.filter(row=>/^minimum-(saving-contribution|goal-term)-(baseline|conversational|structural)$/u.test(row.id));
test('six unchanged nonzero original savings rates make no calculation until an explicit, equal, annual savings rate; two independent owners',()=>{
 assert.equal(cases.length,6);
 for(const row of cases){const text=row.turns[0]!.text,s=source(text,row.id),gap=proveGoalRateGap(s,basis,b());assert.ok(gap,text);
  assert.equal(gap.owner,row.id.includes('goal-term')?'goal_term':'savings_goal');assert.ok(matchesGoalRateGap(gap,b(),text.length),row.id);assert.ok(isIssuedRecognitionPendingCalculatorClarification(gap,s));
  assert.equal(isIssuedRecognitionPendingCalculatorClarification(structuredClone(gap),s),false);assert.equal(Object.hasOwn(gap.draft.parameters as JsonObject,'savings.annualRate'),false);
  assert.equal(bindRecognitionCalculatorQuery(s,basis,b()).status,'unresolved');
  const child={...basis,checkpointHead:row.id,checkpointMac:'c'.repeat(64),clarificationTargetDigest:recognitionDigest(gap),clarificationProtocol:gap.version};
  const reply='Ставка накоплений: '+gap.rate.value.replace('.',',')+'% годовых';
  const rec=proposeGoalRateCompletion(gap,text.length,basis,source(reply,'child',child),child,b());assert.equal(rec.status,'completion_proposed',reply);assert.equal(rec.completion.node.operation,gap.owner);
  for(const answer of ['Да',reply.replace('накоплений','кредита'),reply.replace('годовых','в месяц'),reply.replace('%','1%'),reply+'?'])assert.equal(proposeGoalRateCompletion(gap,text.length,basis,source(answer,'child',child),child,b()).status,'invalid_reply',answer);
  for(const override of [{ownerId:'another'},{checkpointHead:'elsewhere'},{asOf:'2026-12-18T19:15:00.000Z'},{asOf:'2026-12-18T18:59:59.999Z'},{dataRevision:'8'},{clarificationProtocol:'cashneuro-recognition-scalar-cadence-gap/1'}]){
   const wrong={...child,...override};assert.equal(proposeGoalRateCompletion(gap,text.length,basis,source(reply,'child',wrong),wrong,b()).status,'invalid_reply');}
 }
});
test('zero stays decided, annual is not a gap, and wrong units, rate roles, ambiguity, unused material and second task never yield a savings-rate target',()=>{
 const o=cases[0]!.turns[0]!.text;for(const text of [o.replace(/ставка [^;]+/u,'ставка 0%'),o.replace('%','% годовых'),o.replace('%','% в месяц'),o.replace('ставка','ставка кредита'),o.replace('рублей','долларов'),o+'; ставка 15%',o+'; перечисли деньги'])assert.equal(proveGoalRateGap(source(text),basis,b()),null,text);
});
