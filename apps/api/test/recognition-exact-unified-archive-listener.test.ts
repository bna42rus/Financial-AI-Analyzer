import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {recognitionProtectedCategoryComparisonView,recognitionProtectedCategoryHistoryView,
 recognitionProtectedExpenseEntityComparisonView} from '../src/analyzer-recognition-read-contract.ts';
import {createExactUnifiedArchiveInertProvider,readExactUnifiedArchiveTasks} from './recognition-exact-unified-archive-listener.ts';

const ownerId='synthetic-source-archive-0123456789abcdef';
const requestId=randomUUID(),chatId=randomUUID(),chatEpoch=randomUUID(),generation=randomUUID();
const checkedOriginal='Какие категории расходов выросли по сравнению с предыдущим отчётом по категориям?';
const scope={ownerId,sessionId:'synthetic_real_session_placeholder',chatId,chatEpoch,generation,requestId,checkedOriginal,
 dataRevision:'8',accessRevision:'2',erasureRevision:'0',globalRevision:3,statementDependencyDigest:'a'.repeat(64)};
const pin=(id=requestId,text=checkedOriginal)=>({id,text,chatId,chatEpoch,generation,globalRevision:3});

test('fixture enrolls only immutable registered native, category, and history modes; no alternate source or scope',()=>{
 const entries=[{body:pin(),mode:recognitionProtectedCategoryHistoryView},
  {body:pin(randomUUID(),'Покажи сумму расходов за октябрь 2026 года'),mode:'native'},
  {body:pin(randomUUID(),'Сравни расходы по категориям в октябре 2026 года и в ноябре 2026 года'),mode:recognitionProtectedCategoryComparisonView}];
 const allowed=readExactUnifiedArchiveTasks(entries,scope);
 assert.ok(allowed);assert.deepEqual(allowed,entries);
 assert.ok(Object.isFrozen(allowed)&&Object.isFrozen(allowed[0]!.body));
 assert.equal(readExactUnifiedArchiveTasks([...entries,{...entries[0]!}],scope),null);
 for(const mode of [recognitionProtectedExpenseEntityComparisonView,'model','legacy','auto',null]){
  assert.equal(readExactUnifiedArchiveTasks([{body:pin(),mode}],scope),null);
 }
 assert.equal(readExactUnifiedArchiveTasks([{...entries[0],lane:'native'}],scope),null);
 assert.equal(readExactUnifiedArchiveTasks([{...entries[0],body:{...pin(),chatId:randomUUID()}}],scope),null);
 assert.equal(readExactUnifiedArchiveTasks([{...entries[0],body:pin(requestId,checkedOriginal+'!')}],scope),null);
 assert.equal(readExactUnifiedArchiveTasks([{...entries[0],body:{...pin(),globalRevision:4}}],scope),null);
});

test('inert archive provider cannot admit a remote database or another owner; all transport readiness is disabled',async()=>{
 const cfg={host:'127.0.0.1',port:56586,database:'finance_security_test_0123456789abcdef',user:'finance_api'};
 const local=new Pool(cfg),remote=new Pool({...cfg,host:'remote.invalid'}),wrong=new Pool({...cfg,user:'postgres'});
 try{
  assert.throws(()=>createExactUnifiedArchiveInertProvider(remote,ownerId),/DENIED/u);
  assert.throws(()=>createExactUnifiedArchiveInertProvider(wrong,ownerId),/DENIED/u);
  assert.throws(()=>createExactUnifiedArchiveInertProvider(local,'another-owner'),/DENIED/u);
  const p=createExactUnifiedArchiveInertProvider(local,ownerId);
  assert.equal(p.allowed(ownerId+'@example.test'),true);
  assert.equal(p.allowed('somebody-else@example.test'),false);
  assert.deepEqual(p.readiness,{weak:'disabled',strong:'disabled'});
  assert.equal(local.totalCount,0);
 }finally{await Promise.all([local.end(),remote.end(),wrong.end()]);}
});
