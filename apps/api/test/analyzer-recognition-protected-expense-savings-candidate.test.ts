import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {bindRecognitionLedgerQuery} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import type {YandexCatalogNameEvidence} from '../src/yandex-runtime.ts';
import {bindDraftProtectedExpenseSavings,partitionDraftExpenseBase} from './recognition-protected-expense-savings-candidate.ts';
const work=()=>recognitionWorkBudget(1000,()=>0);
const basis:JsonObject={ownerId:'synthetic-expense',generation:'f9719be0-7325-4e8f-a429-9ef6755826ab',
 dataRevision:'8',accessRevision:'3',erasureRevision:'0',globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'1'.repeat(64),
 checkpointHead:null,checkpointMac:null,certificate:recognitionDigest(null),registryVersion:recognitionWire.registry.version!,
 registryHash:recognitionWire.registryHash,asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
const id='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef0',id2='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef1',id3='17bb4d10-0d33-4cd7-8fa4-b17c4d334ef2';
const left='Тёплый обед',right='Обязательный резерв';
const data={accounts:[],counterparties:[],categories:[{id,name:left,role:'expense',parentId:null},{id:id2,name:right,role:'expense',parentId:null}]};
const original=`Расходы по категориям за январь 2024 года; для условной экономии: допустимая категория: ${left}; защищённая категория: ${right}; первый процент: 0%; второй процент: 12,5%; третий процент: 100%`;
const issue=(text=original,catalog:YandexCatalogNameEvidence['catalog']=data,b:JsonObject=basis)=>{
 const s=issueRecognitionCatalogSource({requestId:'private-expense-test',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)},text,
  {catalog,exactNames:{categories:new Set(catalog.categories.map(row=>row.id)),accounts:new Set(catalog.accounts.map(row=>row.id)),counterparties:new Set()}},work());
 assert.equal(s.status,'issued',text);return s.source;
};
test('closed expense source and distinct typed roles with indexed rates remain private',()=>{
 for(const q of [original,original.replace('первый процент: 0%; второй процент: 12,5%', 'второй процент: 12,50%; первый процент: 0%'),
  original.replace('защищённая','защищенная')]){
  const s=issue(q),p=bindDraftProtectedExpenseSavings(s,basis,work());assert.ok(p,q);
  assert.deepEqual(p.savingsRates.map(row=>row.rate),['0','12.5','100']);
  assert.deepEqual([p.roles.eligible,p.roles.protected].map(x=>q.slice(x.start,x.end)),[left,right]);
  assert.doesNotMatch(JSON.stringify(p),/scenario\.base|17bb4d10/u);assert.equal(bindRecognitionLedgerQuery(s,basis,work()).status,'unresolved');
 }
 assert.deepEqual(bindDraftProtectedExpenseSavings(issue(),basis,work())?.period,{start:'2024-01-01',end:'2024-02-01'});
});
test('wrong roles, overlap, near-match, cropped tail and guessed period cannot bind',()=>{
 for(const q of [original.replace('Расходы','Доходы'),original.replace('январь 2024 года','январь'),
  original.replace('январь 2024 года','январь 2090 года'),original.replace(right,left),original.replace(left,id),
  original.replace(left,'Теплый обед'),original.replace(right,'Без категории'),original.replace(right,right+' или ещё что-то'),
  original.replace('категория: '+left,'категория: «'+left+'»'),original.replace('защищённая категория: '+right+'; ',''),
  original.replace('12,5%','0%'),original.replace('12,5%','-12,5%'),original+'; запиши бюджет'])
  assert.equal(bindDraftProtectedExpenseSavings(issue(q),basis,work()),null,q);
 for(const catalog of [{...data,categories:[{...data.categories[0]!,role:'income'},data.categories[1]!]},
  {...data,categories:[{...data.categories[0]!,parentId:id2},data.categories[1]!]},
  {...data,categories:[...data.categories,{id:id3,name:'Теплый обед',role:'expense',parentId:null}]},
  {...data,accounts:[{id:id3,name:left}]}])assert.equal(bindDraftProtectedExpenseSavings(issue(original,catalog),basis,work()),null);
 const other={...basis,globalScope:'restricted'};assert.equal(bindDraftProtectedExpenseSavings(issue(original,data,other),other,work()),null);
});
test('exact conservation uses stable keys, unassigned is never added to eligible, missing and signed-negative groups stay unavailable',()=>{
 const p={metric:'expenses' as const,totalMinor:'175107',rows:[{key:id,label:'not a key',amountMinor:'99884'},
  {key:id2,label:'not a key either',amountMinor:'73211'},{key:'uncategorized',label:'Без категории',amountMinor:'2012'}]};
 assert.deepEqual(partitionDraftExpenseBase(p,id,id2,work()),{eligibleMinor:'99884',protectedMinor:'73211',unassignedMinor:'2012',totalMinor:'175107'});
 assert.equal(partitionDraftExpenseBase(p,id3,id2,work()),null);assert.equal(partitionDraftExpenseBase(p,id,id,work()),null);
 assert.equal(partitionDraftExpenseBase({...p,totalMinor:'175108'},id,id2,work()),null);
 assert.equal(partitionDraftExpenseBase({...p,rows:[...p.rows,{...p.rows[0]!,amountMinor:'0'}]},id,id2,work()),null);
 assert.equal(partitionDraftExpenseBase({...p,totalMinor:'175106',rows:[...p.rows,{key:id3,label:'refund',amountMinor:'-1'}]},id,id2,work()),null);
 assert.equal(partitionDraftExpenseBase({...p,totalMinor:'1000000000075224',rows:[{...p.rows[0]!,amountMinor:'1000000000000001'},...p.rows.slice(1)]},id,id2,work()),null);
});
