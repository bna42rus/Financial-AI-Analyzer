import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gapCases,gapDate,gapFixture,assessGap} from '../src/analyzer-next-gap-pilot.ts';
import {createPilotSuite} from '../src/analyzer-next-pilot-suite.ts';
import {calculateWidget,parseWidget} from '../../../packages/finance-core/src/overview.ts';
import {runDeliveryTurn} from '../src/analyzer-next-delivery-pilot.ts';
import type {AssistantJournal} from '../src/assistant-workflow.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import {id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';

test('each of the 111 previously uncovered tasks occurs once in a small batch',()=>{
 const acceptance=readFileSync(new URL('../../../docs/architecture/analyzer-v2/acceptance-20261202.md',import.meta.url),'utf8');
 const ids=[...acceptance.matchAll(/^\| (A\d\d-\d\d) \| — \| — \| — \|/gmu)].map(m=>m[1]);
 const catalogue=JSON.parse(readFileSync(new URL('../../../docs/architecture/analyzer-v2/coverage.json',import.meta.url),'utf8'));
 const tasks=gapCases.filter(c=>c.approved);
 assert.equal(ids.length,111);
 assert.deepEqual(tasks.map(c=>c.id),ids);
 assert.equal(new Set(tasks.map(c=>c.question)).size,111);
 let total=0;
 for(let batch=1;batch<=9;batch++){
  const suite=createPilotSuite('gaps',gapFixture.catalog,batch);
  assert.ok(suite.cases.length>0&&suite.cases.length<=17);
  assert.ok(suite.gapCases);
  const batchCases=suite.gapCases.filter(c=>c.approved);
  total+=batchCases.length;
  assert.ok(suite.gapCases.some(c=>c.requiresModel));
  for(const c of batchCases)assert.notEqual(c.question,catalogue.tasks.find((t:{id:string})=>t.id===c.id).question);
 }
 assert.equal(total,111);
 assert.throws(()=>createPilotSuite('gaps',gapFixture.catalog,0),/PILOT_GAP_BATCH_INVALID/u);
 assert.throws(()=>createPilotSuite('gaps',gapFixture.catalog,'1'),/PILOT_GAP_BATCH_INVALID/u);
});

test('first wave date fixtures distinguish off-by-one errors and both comparison intervals',()=>{
 const metric='expenses', now=new Date(gapDate+'T12:00:00Z');
 for(const c of gapCases.filter(c=>c.batch===1&&c.expected['answer.query.filter.from'])){
  const filter={from:c.expected['answer.query.filter.from'],through:c.expected['answer.query.filter.through']};
  const comp=c.expected['answer.result.comparisonFilter.from']?
   {kind:'custom',from:c.expected['answer.result.comparisonFilter.from'],through:c.expected['answer.result.comparisonFilter.through']}:{kind:'none'};
  const result=calculateWidget(parseWidget({id:scope.chatId,name:'Проверка календаря',metrics:[metric],filter,comparison:comp,
   grouping:'none',chart:'table',topN:10}),gapFixture.rows,gapFixture.catalog,{},now,'Europe/Moscow',true);
  assert.equal(result.totals.expenses,c.expected['answer.analysis.value'],c.id);
  if(comp.kind==='custom')assert.equal((BigInt(result.totals.expenses!)-BigInt(result.previousTotals.expenses!)).toString(),c.expected['answer.analysis.comparison.difference']);
 }
 const posted=gapFixture.rows.find(row=>row.id===id(418))!;
 assert.deepEqual(posted.date,{precision:'day',date:'2025-08-31'});
 assert.deepEqual(posted.postedDate,{precision:'day',date:'2025-09-02'});
});

test('the oracle never accepts unverified text or an absent model receipt',()=>{
 const manual=gapCases.find(c=>c.id==='A02-10')!;
 const result={result:{status:'explanation'},answer:{text:'Сравните обе даты'}};
 assert.equal(assessGap(manual,result,true).status,'REVIEW');
 assert.equal(assessGap(manual,result,false).status,'FAIL');
 const scalar=gapCases.find(c=>c.id==='A10-05')!;
 assert.equal(assessGap(scalar,{result:{status:'completed'},answer:{calculation:{kind:'loan_capacity',metrics:[{value:'1880000'}]}}},true).status,'REVIEW');
 assert.equal(assessGap(scalar,{result:{status:'completed'},answer:{calculation:{kind:'loan_capacity',metrics:[{value:'1800000'}]}}},true).status,'FAIL');
});


test('the marked language probes reach the model via normal routing',async()=>{
 const signal=Symbol('model required');
 for(const [index,c] of gapCases.entries()){
  if(!c.requiresModel)continue;
  const journal:AssistantJournal={receipt:{fingerprint:'0'.repeat(64),calls:[]},async persist(){},
   async reserve(){assert.fail('unexpected reservation');},async settle(){assert.fail('unexpected settlement');}};
  const env={scope,requestId:id(index+5000),question:c.question,date:gapDate,global:{revision:0,filter:{},touched:{}},
   dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog:gapFixture.catalog};
  await assert.rejects(runDeliveryTurn(c,new PrototypeSession(scope),env,()=>{throw signal;},journal,async()=>{},'replay_only',gapFixture),
   error=>error===signal,c.id);
 }
});
