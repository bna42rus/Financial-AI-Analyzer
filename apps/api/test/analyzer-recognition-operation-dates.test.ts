import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionOperationDates,operationDatesGrantCurrent} from '../src/analyzer-recognition-operation-dates.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {expenseCategoryAdapterVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>s.id.startsWith('a02-dates-'));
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

test('all unchanged A02 dates compile only the registered exact date/amount root and no financial Ref',async()=>{
 const expected=[['2026-10-02','2400 рублей','240000'],['2026-11-06','2000 рублей','200000'],
  ['2026-12-01','800 рублей','80000'],['2026-10-02','2401 рубль','240100']] as const;
 assert.equal(cases.length,4);
 for(const [i,c] of cases.entries()){
  const s=issue(c.turns[0]!.text),g=bindRecognitionOperationDates(s,basis,b());assert.ok(g,c.id);
  const [day,quote,minor]=expected[i]!;assert.deepEqual(g.scope,{day,minor,today:'2026-12-20'});
  const params={'analysis.source.dateQuote':day,'analysis.source.amountQuote':quote};
  const plan=(await compileRecognitionPlan({basis,requestId:s.frame.requestId,sourceDigest:s.frame.sourceDigest,nodes:[g.node],bindings:[]},{
   current:async()=>operationDatesGrantCurrent(g,basis),verifyNode:async(n,d)=>n.id===g.node.id&&d.owner==='ledger_source:operation_dates'&&d.adapter==='ledger_subject',
   verifyBinding:async()=>false,
  },b())).envelope;assert.ok(plan);const step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
  assert.deepEqual(step,{id:'ledger-operation-dates',action:'read',source:'exec:read:report:operation_dates',inputs:params});
  assert.equal(d.outputs[0]?.reference,false);assert.deepEqual(plan.bindings,[]);
  retireRecognitionExtractionSource(s);
 }
});

test('A02 requires one explicit valid operation date and positive exact booked RUB without other scopes or copied proof',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const x of [text+' и измени проводку',text+' по моему Сберу',text.replace('2400 рублей','0 рублей'),text.replace('2400 рублей','2400'),
  text.replace('2400 рублей','-2400 рублей'),text.replace('2400 рублей','2400,001 рубля'),text.replace('2400 рублей','2400 USD'),
  text.replace('2026-10-02','2026-02-29'),text.replace('2026-10-02','2027-10-01'),text.replace('2026-10-02','10-02'),
  text.replace('2026-10-02','2026-10-02 или 2026-10-01'),text.replace('2400 рублей','2400 рублей или 1 рубль'),text.replace('операции и проводки','проводки'),
  text.replace('2026-10-02','0000-10-02'),text.replace('2026-10-02','2026-10-02\u200b')]){
  const s=tryIssue(x);if(s.status==='issued')assert.equal(bindRecognitionOperationDates(s.source,basis,b()),null,x);
 }
 const alternative=issue(text.replace('2400 рублей','2 400,01 рубля'));
 assert.equal(bindRecognitionOperationDates(alternative,basis,b())?.scope.minor,'240001');
 const source=issue(text),g=bindRecognitionOperationDates(source,basis,b());assert.ok(g);
 assert.equal(operationDatesGrantCurrent({...g},basis),false);assert.equal(operationDatesGrantCurrent(g,{...basis,dataRevision:'7'}),false);
 assert.equal(bindRecognitionOperationDates(source,basis,b(1)),null);retireRecognitionExtractionSource(source);
 assert.equal(operationDatesGrantCurrent(g,basis),false);
});
