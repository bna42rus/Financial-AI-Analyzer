import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionCategoryOrigin,categoryOriginGrantCurrent} from '../src/analyzer-recognition-category-origin.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {compileRecognitionPlan,recognitionStepDescriptor} from '../src/analyzer-recognition-plan.ts';
import {expenseCategoryAdapterVersion} from '../src/analyzer-recognition-read-contract.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-evidence-and-transfer-scope.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'2e82d3eefa0ee03eee124c174152aa1f69e24f7e9541ccb20c36a519d371a7ec');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>s.id.startsWith('a03-category-origin-'));
const id=(n:number)=>`541e58de-31cc-4641-b94c-${String(n).padStart(12,'0')}`;
const categories=['Продукты','Связь и интернет','Мобильная связь','Транспорт','Такси'].map((name,i)=>
 ({id:id(i),name,parentId:i===2?id(1):i===4?id(3):null,role:'expense'}));
const basis={ownerId:'catalog-owner',generation:id(6),chatId:id(7),chatEpoch:id(8),certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',
 checkpointHead:null,checkpointMac:null,expenseCategoryAdapter:expenseCategoryAdapterVersion,timezone:'Europe/Moscow',asOf:'2026-12-20T14:00:00.000Z',
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function tryIssue(text:string,current=basis,rows=categories){
 const frame={requestId:id(9),basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 return issueRecognitionCatalogSource(frame,text,{catalog:{categories:rows,accounts:[],counterparties:[]},
  exactNames:{categories:new Set(rows.map(r=>r.id)),accounts:new Set(),counterparties:new Set()}},b());
}
function issue(...args:Parameters<typeof tryIssue>){const s=tryIssue(...args);assert.equal(s.status,'issued');return s.source;}

test('all four exact B085 origin questions compile three source literals and read-only non-Ref display',async()=>{
 const expected=[['Магазин A',0,'за октябрь 2026','2026-10-01','2026-11-01','purchase'],
  ['Связь E',2,'за ноябрь 2026','2026-11-01','2026-12-01','debit'],['Такси C',4,'с 1 по 5 октября 2026','2026-10-01','2026-10-06','debit'],
  ['Магазин A',3,'за октябрь 2026','2026-10-01','2026-11-01','purchase']] as const;
 assert.equal(cases.length,4);
 for(const [i,c] of cases.entries()){
  const s=issue(c.turns[0]!.text),g=bindRecognitionCategoryOrigin(s,basis,b());assert.ok(g,c.id);
  const [m,category,p,start,end,kind]=expected[i]!;
  assert.deepEqual(g.period,{start,end});assert.equal(g.scope.category.id,id(category));assert.equal(g.scope.metric,kind);
  const params={'analysis.source.merchantQuote':m,'analysis.source.categoryQuote':categories[category]!.name,'analysis.source.periodQuote':p};
  const plan=(await compileRecognitionPlan({basis,requestId:s.frame.requestId,sourceDigest:s.frame.sourceDigest,nodes:[g.node],bindings:[]},{
   current:async()=>categoryOriginGrantCurrent(g,basis),verifyNode:async(n,d)=>n.id===g.node.id&&d.owner==='ledger_source:category_origin'&&d.adapter==='ledger_subject',
   verifyBinding:async()=>false,
  },b())).envelope;assert.ok(plan);const step=plan.plan.steps[0]!,d=recognitionStepDescriptor(plan,step);
  assert.deepEqual(step,{id:'ledger-category-origin',action:'read',source:'exec:read:report:category_origin',inputs:params});
  assert.equal(d.outputs[0]?.reference,false);assert.deepEqual(plan.bindings,[]);
  retireRecognitionExtractionSource(s);
 }
});

test('source evidence refuses bad quote roles, competing names, extra clauses, missing year and copied proof',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const x of [text+' и измени категорию',text.replace('«Продукты»','«Несуществующая»'),text.replace('«Продукты»','Продукты'),
  text.replace('«Продукты»','«Продукты"'),text.replace('октябрь 2026','октябрь'),text.replace('октябрь 2026','декабрь 2026'),
  text.replace('в магазине','в категории'),text+' по моему Сберу']){
  const s=tryIssue(x);if(s.status==='issued')assert.equal(bindRecognitionCategoryOrigin(s.source,basis,b()),null,x);
 }
 assert.equal(bindRecognitionCategoryOrigin(issue(text,basis,[...categories,{...categories[0]!,id:id(5),parentId:id(1)}]),basis,b()),null);
 const source=issue(text),g=bindRecognitionCategoryOrigin(source,basis,b());assert.ok(g);
 assert.equal(categoryOriginGrantCurrent({...g},basis),false);assert.equal(categoryOriginGrantCurrent(g,{...basis,dataRevision:'7'}),false);
 assert.equal(bindRecognitionCategoryOrigin(source,basis,b(1)),null);retireRecognitionExtractionSource(source);
 assert.equal(categoryOriginGrantCurrent(g,basis),false);
});
