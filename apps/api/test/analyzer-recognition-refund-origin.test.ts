import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionRefundOrigin,refundOriginGrantCurrent} from '../src/analyzer-recognition-refund-origin.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {expenseCategoryAdapterVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-followups.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'ea105868678adaa2baeb55d226a90ec4459851810407096fa2efa155979b46aa');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>/^refund.*origin/u.test(s.id));
const id=(n:number)=>`541e58de-31cc-4641-b94c-${String(n).padStart(12,'0')}`;
const basis={ownerId:'catalog-owner',generation:id(6),chatId:id(7),chatEpoch:id(8),certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',
 checkpointHead:null,checkpointMac:null,expenseCategoryAdapter:expenseCategoryAdapterVersion,timezone:'Europe/Moscow',asOf:'2026-12-20T14:00:00.000Z',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function tryIssue(text:string,current=basis){
 const frame={requestId:id(9),basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 return issueRecognitionCatalogSource(frame,text,{catalog:{categories:[],accounts:[],counterparties:[]},
  exactNames:{categories:new Set(),accounts:new Set(),counterparties:new Set()}},b());
}
function issue(...args:Parameters<typeof tryIssue>){const s=tryIssue(...args);assert.equal(s.status,'issued');return s.source;}

test('all unchanged refund-origin prompts compile only the two exact role literals and a non-Ref read',async()=>{
 const expected=[['октябре 2026','ноябре 2026','2026-10-01','2026-10-31','2026-11-01','2026-11-30'],
  ['ноябре 2026','декабре 2026','2026-11-01','2026-11-30','2026-12-01','2026-12-31'],
  ['октябре 2025','ноябре 2026','2025-10-01','2025-10-31','2026-11-01','2026-11-30']] as const;
 assert.equal(cases.length,3);
 for(const [i,c] of cases.entries()){
  const s=issue(c.turns[0]!.text),g=bindRecognitionRefundOrigin(s,basis,b());assert.ok(g,c.id);
  const [purchase,refund,pFrom,pThrough,rFrom,rThrough]=expected[i]!;
  assert.deepEqual(g.scope,{purchase:{from:pFrom,through:pThrough},refund:{from:rFrom,through:rThrough},today:'2026-12-20'});
  const params={'analysis.source.purchaseQuote':purchase,'analysis.source.refundQuote':refund};
  const plan=(await compileRecognitionPlan({basis,requestId:s.frame.requestId,sourceDigest:s.frame.sourceDigest,nodes:[g.node],bindings:[]},{
   current:async()=>refundOriginGrantCurrent(g,basis),verifyNode:async(n,d)=>n.id===g.node.id&&d.owner==='ledger_source:refund_origin'&&d.adapter==='ledger_subject',
   verifyBinding:async()=>false,
  },b())).envelope;assert.ok(plan);const step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
  assert.deepEqual(step,{id:'ledger-refund-origin',action:'read',source:'exec:read:report:refund_origin',inputs:params});
  assert.equal(d.outputs[0]?.reference,false);assert.deepEqual(plan.bindings,[]);retireRecognitionExtractionSource(s);
 }
});

test('refund origin refuses borrowed year, swapped month roles, another operation, extra scope and copied proof',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const x of [text+' И исправь операцию.',text.replace('октябре 2026','октябре'),text.replace('ноябре 2026','ноябре'),
  'Почему возврат за октябрьскую покупку уменьшил ноябрь?',text.replace('октябре 2026','декабре 2026'),
  text.replace('ноябре 2026','ноябре 2027'),text.replace('возврат','перевод'),text.replace('расходы','доходы'),
  text.replace('октябре 2026','октябре 2026 по Сберу'),text.replace('ноябре 2026','ноябре 2026 в категории «Продукты»')]){
  const s=tryIssue(x);if(s.status==='issued')assert.equal(bindRecognitionRefundOrigin(s.source,basis,b()),null,x);
 }
 const sameMonth=issue(text.replace('октябре 2026','ноябре 2026'));
 assert.ok(bindRecognitionRefundOrigin(sameMonth,basis,b()),'two independent role positions can name a single month');
 const source=issue(text),g=bindRecognitionRefundOrigin(source,basis,b());assert.ok(g);
 assert.equal(refundOriginGrantCurrent({...g},basis),false);assert.equal(refundOriginGrantCurrent(g,{...basis,dataRevision:'7'}),false);
 assert.equal(bindRecognitionRefundOrigin(source,basis,b(1)),null);retireRecognitionExtractionSource(source);
 assert.equal(refundOriginGrantCurrent(g,basis),false);
});
