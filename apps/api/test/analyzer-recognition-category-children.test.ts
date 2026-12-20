import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCategoryChildren,categoryChildrenGrantCurrent} from '../src/analyzer-recognition-category-children.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {expenseCategoryAdapterVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>s.id.startsWith('a03-children-'));
const ids=[0,1,2,3,4,5].map(i=>`541e58de-31cc-4641-b94c-00000000000${i}`);
const categories=['Продукты','Транспорт','Еда вне дома','Связь и интернет','Мобильная связь'].map((name,i)=>
 ({id:ids[i]!,name,parentId:i===4?ids[3]!:null,role:'expense'}));
const basis={ownerId:'catalog-owner',generation:ids[1]!,chatId:ids[2]!,chatEpoch:ids[3]!,certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',
 checkpointHead:null,checkpointMac:null,expenseCategoryAdapter:expenseCategoryAdapterVersion,timezone:'Europe/Moscow',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function maybeIssue(text:string,current=basis,rows=categories,exact=new Set(rows.map(r=>r.id)),accounts:{id:string;name:string}[]=[]){
 const frame={requestId:ids[0]!,basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 return issueRecognitionCatalogSource(frame,text,{catalog:{categories:rows,accounts,counterparties:[]},
  exactNames:{categories:exact,accounts:new Set(accounts.map(r=>r.id)),counterparties:new Set()}},b());
}
function issue(...args:Parameters<typeof maybeIssue>){
 const source=maybeIssue(...args);assert.equal(source.status,'issued');return source.source;
}

test('all unchanged B085 children requests use the registered literal-only read display, including the owned leaf',async()=>{
 assert.equal(cases.length,4);
 const t=[categories[0]!,categories[1]!,categories[2]!,categories[4]!];
 for(const [i,c] of cases.entries()){
  const source=issue(c.turns[0]!.text),g=bindRecognitionCategoryChildren(source,basis,b());assert.ok(g,c.id);
  assert.deepEqual(g.scope.category,{id:t[i]!.id,parentId:t[i]!.parentId,name:t[i]!.name});
  const envelope=(await compileRecognitionPlan({basis,requestId:source.frame.requestId,sourceDigest:source.frame.sourceDigest,nodes:[g.node],bindings:[]},{
   current:async()=>categoryChildrenGrantCurrent(g,basis),verifyNode:async(n,d)=>d.owner==='ledger_source:category_children'&&d.adapter==='ledger_subject'&&n.id===g.node.id,
   verifyBinding:async()=>false,
  },b())).envelope;assert.ok(envelope);
  const step=envelope.plan.steps[0]!,d=recognitionStepDescriptor(envelope,step);
  assert.deepEqual(step,{id:'ledger-category-children',action:'read',source:'exec:read:report:category_children',
   inputs:{'analysis.source.categoryQuote':t[i]!.name}});
  assert.equal(d.outputs[0]?.reference,false);assert.deepEqual(envelope.bindings,[]);
  retireRecognitionExtractionSource(source);
 }
});

test('unverified source, missing/ambiguous category, foreign entity roles and changed authorization refuse at C04',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const wrong of [text+' и измени категорию',text.replace('Продукты','Неизвестный раздел'),text.replace('«Продукты»','Продукты'),
  text.replace('«Продукты»','«Продукты"'),text.replace('все подкатегории','все операции'),text.replace('моей','чужой')]){
  const issued=maybeIssue(wrong);
  if(issued.status==='issued')assert.equal(bindRecognitionCategoryChildren(issued.source,basis,b()),null,wrong);
  else assert.equal(issued.status,'unresolved');
 }
 assert.equal(bindRecognitionCategoryChildren(issue(text,basis,categories,new Set()),basis,b()),null);
 assert.equal(bindRecognitionCategoryChildren(issue(text,basis,[...categories,{...categories[0]!,id:ids[5]!,parentId:ids[1]!}]),basis,b()),null);
 assert.equal(bindRecognitionCategoryChildren(issue(text,basis,categories,undefined,[{id:ids[5]!,name:'Продукты'}]),basis,b()),null);
 assert.equal(bindRecognitionCategoryChildren(issue(text,basis,[...categories,{...categories[0]!,id:ids[5]!,name:'ПРОДУКТЫ'}]),basis,b()),null);
 const source=issue(text),g=bindRecognitionCategoryChildren(source,basis,b());assert.ok(g);
 assert.equal(bindRecognitionCategoryChildren(source,basis,b(1)),null);
 assert.equal(categoryChildrenGrantCurrent({...g},basis),false);assert.equal(categoryChildrenGrantCurrent(g,{...basis,accessRevision:'4'}),false);
 retireRecognitionExtractionSource(source);assert.equal(categoryChildrenGrantCurrent(g,basis),false);
});
