import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {bindRecognitionExpenseCategoryGrant} from '../src/analyzer-recognition-expense-category-publication.ts';
import {expenseCategoryAdapterVersion} from '../src/analyzer-recognition-read-contract.ts';
import {bindRecognitionSubcategoryBreakdownScope} from '../src/analyzer-recognition-subcategory-breakdown-scope.ts';
import {verifiedExpenseSubcategoryGroupValues} from '../src/analyzer-recognition-subcategory-breakdown-display.ts';
import {readRecognitionSubcategoryBreakdownPeriod} from '../src/analyzer-recognition-ledger-binding.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';

const raw=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
assert.equal(createHash('sha256').update(raw).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
const cases=(JSON.parse(raw.toString()).scenarios as {id:string;turns:{text:string}[]}[]).filter(s=>s.id.startsWith('expense-subcategory-breakdown-'));
const categories=['Еда вне дома','Продукты','Транспорт'].map((name,i)=>({name,id:`9d7eadde-31cc-4641-b94c-00000000000${i}`,parentId:null,role:'expense' as const}));
const basis={ownerId:'ledger-owner',generation:'same-generation',chatId:'same-chat',chatEpoch:'same-epoch',certificate:recognitionDigest(null),
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalSnapshotDigest:'a'.repeat(64),globalScope:'unfiltered',
 checkpointHead:null,checkpointMac:null,expenseCategoryAdapter:expenseCategoryAdapterVersion,
 asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const b=(limit=65536)=>recognitionWorkBudget(1000,()=>0,limit);
function issue(text:string,current=basis,rows:readonly {name:string;id:string;parentId:string|null;role:'expense'|'income'}[]=categories){
 const frame={requestId:'same-request',basisDigest:recognitionDigest(current),sourceDigest:recognitionDigest(text)};
 const source=issueRecognitionCatalogSource(frame,text,{catalog:{categories:[...rows],accounts:[],counterparties:[]},
  exactNames:{categories:new Set(rows.map(r=>r.id)),accounts:new Set(),counterparties:new Set()}},b());
 assert.equal(source.status,'issued');return source.source;
}

test('all unchanged public breakdown surfaces bind one owned root, a grouping, and an exact closed period',()=>{
 assert.equal(cases.length,4);
 const periods=[['2026-10-01','2026-11-01'],['2026-11-01','2026-12-01'],['2026-10-01','2026-12-01'],['2025-01-01','2025-02-01']];
 for(const [i,scenario] of cases.entries()){
  const text=scenario.turns[0]!.text,source=issue(text),scope=bindRecognitionSubcategoryBreakdownScope(source,basis,b());assert.ok(scope,text);
  const [start,end]=periods[i]!,category=categories[i===3?1:i]!,g=bindRecognitionExpenseCategoryGrant(source,basis,b());assert.ok(g,text);
  assert.deepEqual(scope.category,{id:category.id,name:category.name});assert.ok('period' in g);assert.deepEqual(g.period,{start,end});
  assert.deepEqual(g.node.parameters,{'analysis.metric':'expenses','analysis.grouping':'subcategory'});
  assert.deepEqual(g.node.conditions?.rows,{and:[{field:'period',op:'eq',value:{start,end}},{field:'category',op:'eq',value:category.id}]});
  assert.deepEqual(g.node.requestedOutputs,['result.display']);assert.equal(g.proof.kind,'breakdown');
  retireRecognitionExtractionSource(source);
 }
});

test('no guessed parent, unquoted category, modified scope, competing predicates, or truncated/misleading display',()=>{
 const text=cases[0]!.turns[0]!.text;
 for(const wrong of [text+' только по Сберу',text+' и по магазинам',text+' кроме такси',text.replace('Еда вне дома','Неизвестный раздел'),
  text.replace('категории','подкатегории'),text.replace('«Еда вне дома»','Еда вне дома'),text.replace('октябрь 2026','октябрь'),
  text.replace('октябрь 2026','декабрь 2026'),text.replace('расходы','доходы'),text.replace('по подкатегориям','по категориям')])
  assert.equal(bindRecognitionExpenseCategoryGrant(issue(wrong),basis,b()),null,wrong);
 assert.equal(bindRecognitionExpenseCategoryGrant(issue(text,basis,categories.map((c,i)=>i===0?{...c,role:'income'}:c)),basis,b()),null);
 const source=issue(text),scope=bindRecognitionSubcategoryBreakdownScope(source,basis,b());assert.ok(scope);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod({...source},basis,scope,b()),null);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,basis,{...scope},b()),null);
 assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,{...basis,dataRevision:'99'},scope,b()),null);
 assert.equal(bindRecognitionSubcategoryBreakdownScope(source,basis,b(1)),null);
 retireRecognitionExtractionSource(source);assert.equal(readRecognitionSubcategoryBreakdownPeriod(source,basis,scope,b()),null);
 const group={label:'Кафе',amountMinor:'500'},other={label:'Без подкатегории',amountMinor:'-100'};
 assert.deepEqual(verifiedExpenseSubcategoryGroupValues([group,other],'400'),[group,other]);
 for(const invalid of [[group],[other,group],[group,{...other,label:'КАФЕ'}],[group,{...other,filter:{}}],[group,{...other,label:categories[0]!.id}]])
  assert.equal(verifiedExpenseSubcategoryGroupValues(invalid,'400'),null);
 assert.equal(verifiedExpenseSubcategoryGroupValues([], '0'),null);
});
