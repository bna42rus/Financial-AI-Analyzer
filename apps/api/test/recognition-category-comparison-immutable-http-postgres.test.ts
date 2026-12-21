/** D53 separate source diagnostics, not the frozen grader. Synthetic amounts
 * do not reproduce the archived ledger or count toward original acceptance. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {readFrozenCategoryGrowthBaseline,readFrozenExplicitNamedCategorySibling} from './recognition-category-comparison-frozen.ts';
import {runCategoryComparisonBrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {syntheticCreditProtectedState} from './run-recognition-synthetic-credit-cohort.ts';
import {origin,task,state,labels,jan,feb,mar,next,normalized,setupCategoryComparisonHttp as setup,signIn,opening,obj,
 type Pin,type Wire,type ComparisonFixtureWindow} from './recognition-category-comparison-http-fixture.ts';

const displayTitle='Чистые расходы по категориям по двум сверенным периодам.';
const pair='Сопоставить расходы за январь 2024 года по категориям и расходы по категориям за март 2024 года.';
const reverse='Сопоставь расходы по категориям за январь 2024 года относительно периода с 2024-03-01 по 2024-03-31.';
const empty='Сравни расходы по категориям за февраль 2024 года и за март 2024 года.';
const typed=(r:Wire)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));
 return r.value as NextRecognitionPublicationReply;
};
function noComparison(r:Wire){
 assert.ok([200,401,403,404,409].includes(r.status),JSON.stringify(r.value));
 const value=obj(r.value),answer=obj(value.answer),result=obj(value.result);
 assert.doesNotMatch(JSON.stringify(value),/Чистые расходы по категориям по двум сверенным периодам|процент не определён: база не положительна/u);
 assert.equal(result.planDigest??null,null);assert.equal(result.understandingCalls??0,0);
 for(const field of ['analysis','query','categoryComparison','categoryGroups','report','result','widget','proposal'])
  assert.equal(Object.hasOwn(answer,field),false,field);
}
const optIn=()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonView:true});

function signedProjection(r:Wire,b:Pin,lines:readonly string[],replay=false){
 const v=typed(r);assert.equal(v.id,b.id);assert.equal(v.answer.mode,'deterministic');
 assert.equal(v.answer.generation,b.generation);assert.equal(v.result.status,'planless');
 assert.equal(v.result.planDigest,null);assert.equal(v.result.understandingCalls,0);assert.equal(v.result.historical,false);
 assert.equal(v.result.replayed,replay);
 for(const k of ['analysis','query','categoryGroups','report','result','widget','proposal'])assert.ok(!Object.hasOwn(v.answer,k),k);
 assert.deepEqual(normalized(v.answer.text).split('\n'),[displayTitle,...lines]);
 return v;
}

test('D53 immutable contextual and named-filter comparisons stay held; authored signed pairs trace to real own category rows and two windows',
 {timeout:115_000},async t=>{
 const h=await setup(t),ordinary=await h.start(createRecognitionHttpTestRuntime()),candidate=await h.start(optIn()),cookie=await signIn(ordinary,h.owner);
 const foreignApp=await h.start(optIn(),h.warm,h.foreign),outsider=await signIn(foreignApp,h.foreign);
 const initialized=await ordinary.post('/finance/analyzer-context',{generation:h.snapshot.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
 assert.equal(initialized.status,200,JSON.stringify(initialized.value));
 const before=await syntheticCreditProtectedState(h.pg);
 const [first,second,askHistory]=readFrozenCategoryGrowthBaseline();
 assert.ok(first&&second&&askHistory);
 const historical=await opening(ordinary,cookie,h.snapshot.generation,first);
 const follow=next(historical,second),oldGoal=next(follow,askHistory);
 for(const [turn,sum] of [[historical,'34165'],[follow,'70900']] as const){
  const r=typed(await ordinary.post(task,turn,cookie));
  assert.equal(r.result.status,'ok');assert.match(String(r.result.planDigest),/^[a-f0-9]{64}$/u);
  assert.equal(r.answer.analysis?.value,sum);assert.equal(r.result.understandingCalls,0);
 }
 // Independent exact historical third turn still needs two authorized
 // current conversation sources and ranking, not a standalone pair.
 noComparison(await candidate.post(task,oldGoal,cookie));
 const named=readFrozenExplicitNamedCategorySibling();
 const other=await opening(candidate,cookie,h.snapshot.generation,named);
 noComparison(await candidate.post(task,other,cookie));
 const off=await opening(ordinary,cookie,h.snapshot.generation,pair);
 noComparison(await ordinary.post(task,off,cookie));

 const declaration=(await h.pg.owner.query<{day:string;name:string;minor:string;id:string}>(`SELECT
  s.operation_date->>'date' AS day,c.name,s.amount_minor::text AS minor,o.id
  FROM finance.transaction o JOIN finance.source_observation s ON (o.user_id,o.source_observation_id)=(s.user_id,s.id)
  JOIN finance.category c ON (o.user_id,o.category_id)=(c.user_id,c.id)
  WHERE o.user_id=$1 AND o.id=ANY($2::uuid[]) ORDER BY (s.operation_date->>'date'),s.amount_minor`,
  [h.owner.id,[...h.snapshot.base.transactionIds,...h.snapshot.target.transactionIds]])).rows;
 assert.deepEqual(declaration.map(x=>[x.day,x.name,x.minor]),[
  ['2024-01-15',labels[1],'-60601'],['2024-01-15',labels[0],'-60001'],['2024-01-15',labels[0],'10490'],
  ['2024-03-15',labels[0],'-80003'],['2024-03-15',labels[2],'-20019'],
 ]);
 const amount=(x:bigint)=>{
  const a=x<0n?-x:x;
  return (x<0n?'−':'')+String(a/100n).replace(/\B(?=(\d{3})+(?!\d))/gu,' ')+','+String(a%100n).padStart(2,'0')+' ₽';
 };
 const pct=(target:bigint,base:bigint)=>{
  if(base<=0n)return 'процент не определён: база не положительна';
  const rounded=(target-base)*10_000n/base,abs=rounded<0n?-rounded:rounded;
  return (rounded<0n?'−':rounded>0n?'+':'')+(abs/100n)+','+String(abs%100n).padStart(2,'0')+' %';
 };
 const total=(prefix:string,base:bigint,target:bigint)=>prefix+': '+amount(base)+' → '+amount(target)+'; изменение '+
  (target>base?'+':'')+amount(target-base)+'; '+pct(target,base)+'.';
 const tuples=[{text:pair,base:jan,current:mar,bookBase:h.snapshot.base.files,bookCurrent:h.snapshot.target.files},
  {text:reverse,base:mar,current:jan,bookBase:h.snapshot.target.files,bookCurrent:h.snapshot.base.files},
  {text:empty,base:feb,current:mar,bookBase:h.snapshot.zero,bookCurrent:h.snapshot.target.files}];
 const seen:{b:Pin;lines:string[];r:NextRecognitionPublicationReply;saved:string}[]=[];
 const sum=(period:ComparisonFixtureWindow,name?:string)=>declaration.filter(r=>r.day>=period.from&&r.day<=period.through&&(!name||name===r.name))
   .reduce((a,r)=>a-BigInt(r.minor),0n);
 for(const x of tuples){
  const b=await opening(candidate,cookie,h.snapshot.generation,x.text);
  const lines=[
   'Базовый период: '+x.base.from+' – '+x.base.through+'. Сравниваемый период: '+x.current.from+' – '+x.current.through+'.',
   total('Итого',sum(x.base),sum(x.current)),
   ...[labels[0],labels[2],labels[1]].flatMap(n=>sum(x.base,n)||sum(x.current,n)?[total(n,sum(x.base,n),sum(x.current,n))]:[]),
  ];
  const r=signedProjection(await candidate.post(task,b,cookie),b,lines);
  const written=(await h.pg.owner.query(`SELECT t.reply,a.receipt,
   (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
   (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations
   FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (t.user_id,t.id)=(a.user_id,a.request_id)
   WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,b.id])).rows[0];assert.ok(written);
  assert.match(String(written.receipt.conversation.publication.mac),/^[a-f0-9]{64}$/u);
  assert.deepEqual(written.receipt.calls,[]);
  const staged=written.receipt.result.staged;
  assert.equal(staged.execution,null);assert.equal(staged.planDigest,null);assert.equal(staged.outcomes.length,1);
  const marker=staged.outcomes[0].output;
  assert.equal(marker.version,'cashneuro-recognition-protected-ledger-view/3');
  assert.equal(marker.view,'expense_category_period_comparison');assert.equal(marker.parent,null);
  assert.equal(marker.frame.requestId,b.id);
  const pins=marker.categoryComparison;
  assert.match(pins.partitionDigest,/^[a-f0-9]{64}$/u);assert.match(pins.planDigest,/^[a-f0-9]{64}$/u);
  assert.deepEqual(pins.roots.map((root:{window:unknown})=>root.window),
   [x.base,x.current].map(w=>({from:w.from,through:w.through})));
  assert.equal(new Set(pins.roots.map((root:{rootId:string})=>root.rootId)).size,2);
  for(const root of pins.roots)for(const d of [root.manifestDigest,root.contributorDigest,root.transactionsDigest,root.statementFilesDigest])
   assert.match(d,/^[a-f0-9]{64}$/u);
  assert.deepEqual(written.files,[...x.bookBase,...x.bookCurrent].sort());
  const ids=declaration.filter(row=>[x.base,x.current].some(w=>row.day>=w.from&&row.day<=w.through)).map(row=>row.id).sort();
  assert.deepEqual(written.operations,ids);
  for(const id of [...h.snapshot.ids,...ids,...written.files])assert.ok(!JSON.stringify(r).includes(id));
  assert.doesNotMatch(JSON.stringify(written.reply),/Чистые расходы по категориям по двум сверенным периодам/u);
  seen.push({b,lines,r,saved:JSON.stringify(written.receipt)});
 }
 assert.equal(sum(jan),110112n);assert.equal(sum(mar),100022n);assert.equal(sum(feb),0n);
 // Each of the two collision operands independently has a real, fully
 // certified named group. The failure is the ambiguous correspondence,
 // not lack of an operand, date, permission or source history.
 for(const [text,minor] of [
  ['Покажи расходы за май 2024 года по категориям','7312'],
  ['Покажи расходы за июнь 2024 года по категориям','10323'],
 ] as const){
  const one=await opening(ordinary,cookie,h.snapshot.generation,text);
  const r=typed(await ordinary.post(task,one,cookie));
  assert.equal(r.result.status,'ok');assert.equal(r.answer.analysis?.value,minor);
 }
 for(const text of [
  pair.replace('январь 2024 года','январь'),pair.replace('март 2024 года','январь 2024 года'),
  'Сравни расходы по категориям за май 2024 года и за июнь 2024 года.',
  'Сравни расходы по категориям за январь 2024 года и за июль 2024 года.',
 ]){
  const rejected=await opening(candidate,cookie,h.snapshot.generation,text);
  noComparison(await candidate.post(task,rejected,cookie));
 }
 for(const x of seen){
  noComparison(await foreignApp.post(task,x.b,outsider));
  noComparison(await ordinary.post(task,x.b,cookie));
  const stock=await ordinary.post(state,{chatId:x.b.chatId},cookie);
  assert.equal(stock.status,200);assert.doesNotMatch(JSON.stringify(stock.value),/Чистые расходы по категориям по двум сверенным периодам|Общая категория:/u);
 }
 await candidate.close();
 let cold=await h.start(optIn(),h.provider());
 for(const x of seen){
  const lookups=syntheticCalendarLookupCount(h.warm);
  const reloaded=signedProjection(await cold.post(task,x.b,cookie),x.b,x.lines,true);
  assert.deepEqual(reloaded.answer,x.r.answer);
  assert.ok(syntheticCalendarLookupCount(h.warm)-lookups>=4,'cold read revalidated both real evidence windows, not a cached Answer');
  const native=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[h.owner.id,x.b.id])).rows[0];
  assert.equal(JSON.stringify(native.receipt),x.saved,'replaying the view must not replace the signed stored receipt');
 }
 if(process.env.CASHNEURO_TEST_CATEGORY_COMPARISON_BROWSER==='1'){
  await runCategoryComparisonBrowserDiagnostic({
   origin,warm:cold,owner:h.owner,foreign:h.foreign,generation:h.snapshot.generation,text:pair,
   restart:async()=>{const port=Number(new URL(cold.target).port);await cold.close();cold=await h.start(optIn(),h.provider(),h.owner,port);return cold;},
   verify:(status,value,scope,replayed)=>signedProjection({status,value,cookie:''},scope,seen[0]!.lines,replayed),
  });
 }
 h.calendar.forget(h.snapshot.base.emptyFile);
 const revoked=await cold.post(task,seen[0]!.b,cookie);assert.equal(revoked.status,409);noComparison(revoked);
 assert.equal((await cold.post(task,seen[2]!.b,cookie)).status,200,'unrelated comparison does not lose current access');
 assert.equal(await syntheticCreditProtectedState(h.pg),before);
 assert.equal(h.outbound(),0);
 console.log('D53_FROZEN_B088_HISTORY_HELD; B084_NAMED_SCOPE_HELD; AUTHORED_CURRENT_THREE_OWNED_CATEGORY_PROJECTIONS; REPLAY_REVOCATION_AND_NO_MODEL');
});
