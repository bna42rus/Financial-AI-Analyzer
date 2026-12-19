import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionExpenseCategoryScope,isIssuedRecognitionExpenseCategoryScope} from '../src/analyzer-recognition-expense-category-scope.ts';
import {bindRecognitionLedgerQuery,readRecognitionExpenseCategoryPeriod} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import type {YandexCatalogNameEvidence} from '../src/yandex-runtime.ts';

const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,
 ownerId:'synthetic-expense-category',generation:'39892829-727b-4787-891c-967951fb8bc7',dataRevision:'7',accessRevision:'3',
 asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow'} satisfies JsonObject;
const budget=()=>recognitionWorkBudget(1000,()=>0);
const id='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef0',id2='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef1';
const category={id,name:'Ёлки и подарки',role:'expense',parentId:null};
const catalog={accounts:[],categories:[category],counterparties:[]};
const expense='Сумма расходов за январь 2024 в категории «Ёлки и подарки»?';
const issue=(text=expense,c:YandexCatalogNameEvidence['catalog']=catalog,b:JsonObject=basis,exact=true)=>{
 const result=issueRecognitionCatalogSource({requestId:'category-scope-test',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)},text,
  {catalog:c,exactNames:{categories:new Set(exact?c.categories.map(x=>x.id):[]),
  accounts:new Set(c.accounts.map(x=>x.id)),counterparties:new Set(c.counterparties.map(x=>x.id))}},budget());
 assert.equal(result.status,'issued',text);
 return result.source;
};

test('exact owned root scope and the closed civil period have independent original evidence; no unfiltered authority',()=>{
 const source=issue(),bound=bindRecognitionExpenseCategoryScope(source,basis,budget());
 assert.ok(bound);
 assert.equal(expense.slice(bound.core.start,bound.core.end),'Сумма расходов за январь 2024');
 assert.equal(expense.slice(bound.role.start,bound.role.end),'категории');
 assert.deepEqual(bound.category,{id,name:category.name});
 assert.deepEqual(readRecognitionExpenseCategoryPeriod(source,basis,bound,budget()),{start:'2024-01-01',end:'2024-02-01'});
 const nested=issue(expense,{...catalog,categories:[category,{...category,id:id2,name:'Подарки'}]});
 assert.equal(bindRecognitionExpenseCategoryScope(nested,basis,budget())?.category.id,id);
 assert.equal(bindRecognitionLedgerQuery(source,basis,budget()).status,'unresolved');
 assert.equal(readRecognitionExpenseCategoryPeriod(source,basis,structuredClone(bound),budget()),null);
 assert.equal(readRecognitionExpenseCategoryPeriod(issue(),basis,bound,budget()),null);
 assert.equal(isIssuedRecognitionExpenseCategoryScope(bound,source,{...basis,dataRevision:'8'}),false);
 retireRecognitionExtractionSource(source);
 assert.equal(readRecognitionExpenseCategoryPeriod(source,basis,bound,budget()),null);
});

test('wrong role, normalized collisions, ID-as-name and mixed, inferred, unknown or incomplete scopes cannot bind',()=>{
 for(const data of [
  {...catalog,categories:[{...category,role:'income'}]},
  {...catalog,categories:[{...category,role:'both'}]},
  {...catalog,categories:[{...category,parentId:id2},{id:id2,name:'Прочее',role:'expense',parentId:null}]},
  {...catalog,categories:[category,{...category,id:id2,name:'Елки и подарки'}]},
  {...catalog,accounts:[{id:id2,name:category.name}]},
  {...catalog,categories:[]},
 ])assert.equal(bindRecognitionExpenseCategoryScope(issue(expense,data),basis,budget()),null);
 assert.equal(bindRecognitionExpenseCategoryScope(issue(expense,catalog,basis,false),basis,budget()),null);
 const literalIdName={...catalog,categories:[{...category,name:id}]};
 assert.equal(bindRecognitionExpenseCategoryScope(issue(expense.replace(category.name,id),literalIdName),basis,budget()),null);
 const restricted={...basis,globalScope:'restricted',globalSnapshotDigest:'1'.repeat(64)};
 assert.equal(bindRecognitionExpenseCategoryScope(issue(expense,catalog,restricted),restricted,budget()),null);
 for(const text of [
  expense.replace('в категории','по категории'),expense.replace('в категории','по категориям'),
  expense.replace('в категории','по счёту'),expense.replace('«Ёлки и подарки»',`«${id}»`),
  expense.replace('Ёлки','Елки'),expense.replace('Ёлки','ёлки'),expense.replace('«Ёлки и подарки»','Ёлки и подарки'),
  expense+' И покажи доходы',expense+' «Еще одна»',expense.replace('«','«не '),
  expense.replace('в категории','не в категории'),expense.replace('2024 в','2024 только в'),
  expense.replace('расходов','доходов'),expense.replace('Сумма расходов','Сколько расходов'),expense.replace('январь 2024','февраль 2080'),
  expense.replace('январь 2024','январь'),expense.replace('январь 2024','31 февраля 2024'),
  expense.replace('январь 2024','с 2024-02-22 по 2024-02-20'),
 ]) {
  const s=issue(text),scope=bindRecognitionExpenseCategoryScope(s,basis,budget());
  assert.equal(scope&&readRecognitionExpenseCategoryPeriod(s,basis,scope,budget()),null,text);
 }
});

test('isolated category grant seals one existing display-only leaf, not data authority or a reusable Ref',async()=>{
 const {expenseCategoryAdapterVersion}=await import('../src/analyzer-recognition-read-contract.ts');
 const {bindRecognitionExpenseCategoryGrant,expenseCategoryGrantCurrent}=await import('../src/analyzer-recognition-expense-category-publication.ts');
 const b={...basis,expenseCategoryAdapter:expenseCategoryAdapterVersion,globalScope:'unfiltered',globalSnapshotDigest:'1'.repeat(64),
  checkpointHead:null,checkpointMac:null,certificate:recognitionDigest(null)};
 const source=issue(expense,catalog,b);
 const g=bindRecognitionExpenseCategoryGrant(source,b,budget());assert.ok(g);
 assert.deepEqual(g.node.requestedOutputs,['result.display']);
 assert.deepEqual(g.node.conditions?.rows,{and:[{field:'period',op:'eq',value:{start:'2024-01-01',end:'2024-02-01'}},
  {field:'category',op:'eq',value:id}]});
 assert.ok(expenseCategoryGrantCurrent(g,b));assert.equal(expenseCategoryGrantCurrent(structuredClone(g),b),false);
 assert.equal(expenseCategoryGrantCurrent(g,{...b,dataRevision:'99'}),false);
 assert.equal(bindRecognitionExpenseCategoryGrant(issue(),basis,budget()),null);
 const read={...b,checkpointHead:id,checkpointMac:'2'.repeat(64)};
 assert.equal(bindRecognitionExpenseCategoryGrant(issue(expense,catalog,read),read,budget()),null);
 retireRecognitionExtractionSource(source);
 assert.equal(expenseCategoryGrantCurrent(g,b),false);
});
