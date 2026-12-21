/** D56 composition diagnostic: all primary requests use one actual listener,
 * one authenticated session and the same immutable corpus text. Not grading. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {readFrozenCategoryGrowthBaseline,readFrozenExpenseOperandComparison as frozen,
 readFrozenExplicitNamedCategorySibling} from './recognition-category-comparison-frozen.ts';
import {setupExpenseOperandComparisonHttp,windows} from './recognition-expense-operand-comparison-fixture.ts';
import {opening,signIn,obj,normalized,origin,task,state,next,type Pin,type Wire} from './recognition-category-comparison-http-fixture.ts';
import {runHistoricalCategoryGrowthBrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const runtime=()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeUnifiedLedgerComparisonViews:true});
const title={
 history:'Категории с ростом чистых расходов по двум последним сверенным отчётам.',
 periods:'Чистые расходы по категориям по двум сверенным периодам.',
 accounts:'Чистые расходы по двум счетам за ',
 categories:'Чистые расходы по двум категориям за ',
};
const titles=Object.values(title),sha=/^[a-f0-9]{64}$/u;
type Route=keyof typeof title;
const plain=(r:Wire)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));return r.value as NextRecognitionPublicationReply;
};
function nothingPrivate(r:Wire){
 assert.ok([200,401,403,404,409].includes(r.status),JSON.stringify(r.value));
 const value=obj(r.value),answer=obj(value.answer),result=obj(value.result);
 assert.equal(result.understandingCalls??0,0);
 assert.ok(!titles.some(t=>JSON.stringify(value).includes(t)),JSON.stringify(value));
}
function noAmount(r:Wire){
 nothingPrivate(r);
 const value=obj(r.value),answer=obj(value.answer),result=obj(value.result);
 assert.equal(result.planDigest??null,null);
 for(const key of ['analysis','query','categoryGroups','report','result','widget','proposal'])assert.ok(!Object.hasOwn(answer,key),key);
 assert.doesNotMatch(typeof answer.text==='string'?answer.text:'',/\d(?:[\s\u00a0\u202f,.]*\d)*\s*(?:₽|руб\.)/u);
}
function native(r:Wire,p:Pin,amount:string,grouping:'category'|'none'){
 const v=plain(r);assert.equal(v.id,p.id);assert.equal(v.answer.generation,p.generation);
 assert.equal(v.result.status,'ok');assert.equal(v.result.understandingCalls,0);
 assert.match(String(v.result.planDigest),sha);assert.equal(v.answer.analysis?.value,amount);assert.equal(v.answer.query?.grouping,grouping);
 assert.ok(!titles.some(t=>v.answer.text.startsWith(t)));return v;
}
function privateView(r:Wire,p:Pin,key:Route,replayed=false){
 const v=plain(r);assert.equal(v.id,p.id);assert.equal(v.answer.generation,p.generation);
 assert.equal(v.answer.mode,'deterministic');assert.equal(v.result.status,'planless');assert.equal(v.result.planDigest,null);
 assert.equal(v.result.understandingCalls,0);assert.equal(v.result.historical,false);assert.equal(v.result.replayed,replayed);
 assert.ok(v.answer.text.startsWith(title[key]),v.answer.text);
 for(const field of ['analysis','query','categoryGroups','report','result','widget','proposal'])assert.ok(!Object.hasOwn(v.answer,field),field);
 return v;
}

test('D56 original previous reports, explicit windows and owned pairs coexist without profile switch, broad delegation or unsigned fallback',
 {timeout:135_000},async t=>{
 const h=await setupExpenseOperandComparisonHttp(t,[
  {account:0,category:1,minor:'-100521'},{account:1,category:0,minor:'-92893'},{account:2,category:2,minor:'-44444'},
 ]);
 const f=h.snapshot,live=await h.start(runtime()),cookie=await signIn(live,h.owner);
 // Ordinary control and an exact old cross-profile reader cannot replace the
 // authority of the all-three isolated candidate.
 const ordinary=await h.start(createRecognitionHttpTestRuntime());
 const oldPeriods=await h.start(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonView:true}));
 const foreign=await h.start(runtime(),h.warm,h.foreign),other=await signIn(foreign,h.foreign);
 const initialized=await live.post('/finance/analyzer-context',{generation:f.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
 assert.equal(initialized.status,200,JSON.stringify(initialized.value));
 const before=await syntheticCreditProtectedState(h.pg);
 const [first,second,question]=readFrozenCategoryGrowthBaseline();assert.ok(first&&second&&question);
 const history=await opening(live,cookie,f.generation,first),newer=next(history,second),growth=next(newer,question);
 const nativeOctober=native(await live.post(task,history,cookie),history,'259451','category');
 const nativeNovember=native(await live.post(task,newer,cookie),newer,'237858','category');
 const historyReply=privateView(await live.post(task,growth,cookie),growth,'history');
 const growthText=normalized(historyReply.answer.text),food=growthText.indexOf('Еда вне дома:'),transport=growthText.indexOf('Транспорт:');
 assert.ok(food>=0&&food<transport&&growthText.includes('+298,89 ₽')&&growthText.includes('+40,65 ₽'),growthText);
 assert.ok(!growthText.includes('Учебный резерв:'));
 const request=async(key:Route,text:string)=>{
  const p=await opening(live,cookie,f.generation,text);
  return {p,key,reply:privateView(await live.post(task,p,cookie),p,key)};
 };
 const explicit='Сравни расходы по категориям за октябрь 2026 года и за ноябрь 2026 года';
 const periods=await request('periods',explicit);
 assert.match(normalized(periods.reply.answer.text),/Итого: 2 594,51 ₽ → 2 378,58 ₽; изменение −215,93 ₽/u);
 const accounts=await request('accounts',frozen('accounts','baseline'));
 assert.match(normalized(accounts.reply.answer.text),/«Учебный счёт Т-Банка»: 1 005,09 ₽\.\n«Учебный счёт Сбера»: 588,14 ₽\.\nРазница между счетами: 416,95 ₽/u);
 const categories=await request('categories',frozen('categories','baseline'));
 assert.match(normalized(categories.reply.answer.text),/«Транспорт»: 888,28 ₽\.\n«Еда вне дома»: 706,32 ₽/u);
 assert.doesNotMatch(categories.reply.answer.text,/разница|изменение|процент/iu);
 // The ordinary native path still works on this exact user/session after
 // all three protected view families; not an accidental switch of profile.
 const nativePlain=await opening(live,cookie,f.generation,'Покажи сумму расходов за октябрь 2026 года');
 native(await live.post(task,nativePlain,cookie),nativePlain,'259451','none');
 const enriched=[{p:growth,key:'history' as const,reply:historyReply},periods,accounts,categories];
 const stored=async(p:Pin)=>(await h.pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.answer,
  (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
  (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations
  FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
  JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,p.id])).rows[0];
 const [octStored,novStored]=await Promise.all([stored(history),stored(newer)]);
 for(const nativeRow of [octStored,novStored])assert.ok(!Object.hasOwn(nativeRow.expected,'protectedComparisonProfile'));
 assert.equal(novStored.expected.checkpointHead,history.id);
 assert.equal(novStored.expected.checkpointMac,octStored.receipt.conversation.publication.mac);
 const stateRows=new Map<string,string>();
 for(const x of enriched){
  const r=await stored(x.p);assert.ok(r);assert.deepEqual(r.receipt.calls,[]);
  assert.equal(r.expected.protectedComparisonProfile,'cashneuro-isolated-unified-ledger-comparison/1');
  assert.match(r.receipt.conversation.publication.mac,sha);
  assert.notEqual(obj(obj(r.reply).answer).text,x.reply.answer.text);assert.notEqual(obj(r.answer).text,x.reply.answer.text);
  const wrapped=r.receipt.result.staged;
  assert.equal(wrapped.execution,null);assert.equal(wrapped.planDigest,null);assert.equal(wrapped.outcomes.length,1);
  const marker=wrapped.outcomes[0].output;
  const version=x.key==='history'?4:x.key==='periods'?3:5;
  assert.equal(marker.version,'cashneuro-recognition-protected-ledger-view/'+version);
  assert.equal(marker.frame.requestId,x.p.id);
  if(x.key==='history'){
   assert.deepEqual(marker.categoryHistory.members.map((v:{checkpoint:{head:string};planDigest:string})=>[v.checkpoint.head,v.planDigest]),
    [[history.id,nativeOctober.result.planDigest],[newer.id,nativeNovember.result.planDigest]]);
   assert.equal(marker.parent.head,newer.id);assert.equal(marker.parent.mac,novStored.receipt.conversation.publication.mac);
  }else assert.equal(marker.parent,null);
  assert.equal(marker.view,x.key==='history'?'expense_category_history_growth':x.key==='periods'?'expense_category_period_comparison':'expense_entity_period_comparison');
  const expectedFiles=x.key==='history'||x.key==='periods'?[...Object.values(f.oct.files),...Object.values(f.nov.files)]:
   x.key==='accounts'?f.accounts.slice(0,2).map(a=>f.oct.files[a.id]):Object.values(f.oct.files);
  // Whole grouped roots retain the certified source population including
  // neutral rows, without treating those rows as contributors to expenses.
  // Named roots are narrower terminal operands, not all statement rows.
  const broad=x.key==='history'||x.key==='periods';
  const expectedOperations=[...f.oct.rows,...(broad?f.nov.rows:[])].filter(r=>broad||r.categoryId!==null&&
   (x.key!=='accounts'||r.accountId!==f.accounts[2]!.id)&&(x.key!=='categories'||r.categoryId!==f.categories[2]!.id)).map(r=>r.transactionId);
  assert.deepEqual(r.files,expectedFiles.sort(),x.key);assert.deepEqual(r.operations,expectedOperations.sort(),x.key);
  if(broad)assert.deepEqual(r.operations,[...new Set([...octStored.operations,...novStored.operations])].sort());
  for(const id of [...r.files,...r.operations])assert.ok(!JSON.stringify(x.reply).includes(id));
  stateRows.set(x.p.id,JSON.stringify(r));
  const stock=await ordinary.post(state,{chatId:x.p.chatId},cookie);
  assert.equal(stock.status,200);assert.ok(!JSON.stringify(stock.value).includes(x.reply.answer.text));
 }
 // Identical historical wording without a current C10 pair, unqualified
 // comparisons, and older structural fixture inputs cannot reveal numbers.
 const lonely=await opening(live,cookie,f.generation,first);
 native(await live.post(task,lonely,cookie),lonely,'259451','category');
 for(const p of [
  next(lonely,question),
  next(growth,'А теперь за январь 2025 года'),
  await opening(live,cookie,f.generation,readFrozenExplicitNamedCategorySibling()),
  await opening(live,cookie,f.generation,frozen('accounts','structural')),
  await opening(live,cookie,f.generation,explicit.replace('октябрь 2026 года','октябрь')),
  await opening(live,cookie,f.generation,frozen('accounts','baseline')+'; отдельно: '+question),
 ]){
  noAmount(await live.post(task,p,cookie));
  const unknown=await stored(p);
  assert.ok(!unknown||!unknown.expected.protectedLedgerView,'unadmitted source cannot acquire a completed protected discriminator');
 }
 for(const x of [enriched[0]!,accounts]){
  noAmount(await foreign.post(task,x.p,other));
  noAmount(await ordinary.post(task,x.p,cookie));
 }
 // Same subtype, same real owner and request bytes, wrong signed runtime
 // identity: the old /3 profile is not interchangeable with unified /3.
 noAmount(await oldPeriods.post(task,periods.p,cookie));
 const prior=await opening(oldPeriods,cookie,f.generation,explicit);
 privateView(await oldPeriods.post(task,prior,cookie),prior,'periods');
 const priorRow=await stored(prior);assert.ok(priorRow);
 assert.ok(!Object.hasOwn(priorRow.expected,'protectedComparisonProfile'));
 noAmount(await live.post(task,prior,cookie));
 assert.equal(JSON.stringify(await stored(prior)),JSON.stringify(priorRow));
 // Fresh process-local runtime and actual TCP restart, without changing
 // the auth cookie, request, evidence, publication or financial state.
 await live.close();let cold=await h.start(runtime(),h.provider());
 for(const x of enriched){
  const count=syntheticCalendarLookupCount(h.warm);
  assert.deepEqual(privateView(await cold.post(task,x.p,cookie),x.p,x.key,true).answer,x.reply.answer);
  assert.ok(syntheticCalendarLookupCount(h.warm)-count>=2);
  assert.equal(JSON.stringify(await stored(x.p)),stateRows.get(x.p.id));
 }
 if(process.env.CASHNEURO_TEST_COMPARISON_ROUTING_BROWSER==='1'){
  await runHistoricalCategoryGrowthBrowserDiagnostic({
   origin,warm:cold,owner:h.owner,foreign:h.foreign,generation:f.generation,text:question,
   restart:async()=>{const port=Number(new URL(cold.target).port);await cold.close();cold=await h.start(runtime(),h.provider(),h.owner,port);return cold;},
   verify:(status,value,scope,replayed)=>{
    const seen=privateView({status,value,cookie:''},scope,'history',replayed);
    assert.equal(seen.answer.text,historyReply.answer.text);return seen;
   },
  },[{text:first,minor:'259451'},{text:second,minor:'237858'}]);
 }
 h.calendar.forget(f.oct.files[f.accounts[2]!.id]!);
 for(const x of [enriched[0]!,periods,categories]){
  const stale=await cold.post(task,x.p,cookie);assert.equal(stale.status,409);noAmount(stale);
  assert.equal(JSON.stringify(await stored(x.p)),stateRows.get(x.p.id));
 }
 // Same month, but this third account was never an operand of the account
 // pair, so an unrelated certificate retirement must not widen its scope.
 privateView(await cold.post(task,accounts.p,cookie),accounts.p,'accounts',true);
 const bye=await cold.post('/auth/sign-out',{},cookie);assert.equal(bye.status,200);
 const expired=await cold.post(task,accounts.p,cookie);assert.equal(expired.status,401);noAmount(expired);
 assert.equal(await syntheticCreditProtectedState(h.pg),before);
 assert.equal(h.outbound(),0);
 console.log('D56_ONE_LISTENER_ONE_OWNER; TWO_SIGNED_ORDINARY_B088_PREFIXES_AND_PRIVATE_3_4_5; AUTHORITY_AND_OWNED_SCOPE_SURVIVE_NO_FALLBACK');
});

test('D57 only a fully independent native task may replace a current protected comparison; complete exact new scope and atomic current replay',
 {timeout:140_000},async t=>{
 const h=await setupExpenseOperandComparisonHttp(t,[
  {account:0,category:1,minor:'-100521'},{account:1,category:0,minor:'-92893'},{account:2,category:2,minor:'-44444'},
 ]);
 const f=h.snapshot,options={writeUnifiedLedgerComparisonViews:true} as const;
 let withdrawAtFence=false,fences=0;
 const denialFile=f.jan.files[f.accounts[2]!.id]!,oldHistoryFile=f.oct.files[f.accounts[2]!.id]!;
 const profile=()=>createRecognitionHttpTestRuntime(undefined,async()=>{
  if(withdrawAtFence){withdrawAtFence=false;fences++;h.calendar.forget(denialFile);}
 },undefined,options);
 const live=await h.start(profile()),cookie=await signIn(live,h.owner);
 const foreign=await h.start(profile(),h.warm,h.foreign),other=await signIn(foreign,h.foreign);
 const stock=await h.start(createRecognitionHttpTestRuntime());
 const initialized=await live.post('/finance/analyzer-context',{generation:f.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
 assert.equal(initialized.status,200,JSON.stringify(initialized.value));
 const before=await syntheticCreditProtectedState(h.pg);
 const [first,second,question]=readFrozenCategoryGrowthBaseline();assert.ok(first&&second&&question);
 const provenance=async(p:Pin)=>(await h.pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.answer,
  (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
  (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations
  FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
  JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,p.id])).rows[0];
 const head=async(p:Pin)=>(await h.pg.owner.query(`SELECT conversation FROM finance.assistant_conversation
  WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3`,[h.owner.id,p.chatId,p.chatEpoch])).rows[0]?.conversation;
 const nativeText='Покажи сумму расходов за январь 2025 года';
 const grouped=await opening(live,cookie,f.generation,first),more=next(grouped,second),old=next(more,question);
 native(await live.post(task,grouped,cookie),grouped,'259451','category');
 native(await live.post(task,more,cookie),more,'237858','category');
 const previous=privateView(await live.post(task,old,cookie),old,'history');
 const prior=await provenance(old);assert.ok(prior);
 const previousHead=await head(old);
 assert.equal(Object.keys(previousHead).includes('head'),true);assert.equal(previousHead.head,old.id);
 // A real predecessor cannot silently become the operand of an anaphoric
 // short period, a multi-clause query or a new conversation scope.
 for(const text of ['А теперь за январь 2025 года',nativeText+'; отдельно: '+question]){
  const rejected=next(old,text);
  noAmount(await live.post(task,rejected,cookie));
  assert.equal(await provenance(rejected),undefined);
  assert.deepEqual(await head(old),previousHead);
 }
 privateView(await live.post(task,old,cookie),old,'history',true);
 const successor=next(old,nativeText);
 noAmount(await foreign.post(task,successor,other));
 assert.deepEqual(await head(old),previousHead);
 const result=native(await live.post(task,successor,cookie),successor,'49000','none');
 assert.equal(result.answer.query?.metric,'expenses');
 assert.deepEqual(result.answer.query?.filter,{from:windows.jan.from,through:windows.jan.through});
 assert.ok(!JSON.stringify(result.answer).includes('Еда вне дома')&&!JSON.stringify(result.answer).includes('Транспорт'));
 const current=await provenance(successor);assert.ok(current);
 assert.equal(current.expected.checkpointHead,old.id);assert.equal(current.expected.checkpointMac,prior.receipt.conversation.publication.mac);
 assert.ok(!Object.hasOwn(current.expected,'protectedLedgerView'));
 assert.ok(!Object.hasOwn(current.expected,'protectedComparisonProfile'));
 assert.equal(current.expected.protectedComparisonFreshTopic,'cashneuro-isolated-protected-fresh-ledger-topic/1');
 assert.deepEqual(current.receipt.calls,[]);
 assert.deepEqual(current.files,Object.values(f.jan.files).sort());
 assert.deepEqual(current.operations,f.jan.rows.map(r=>r.transactionId).sort());
 assert.equal((await head(successor)).head,successor.id);
 assert.deepEqual(await provenance(old),prior,'old signed bytes remain intact, but a retired head never discloses');
 const deniedOld=await live.post(task,old,cookie);assert.equal(deniedOld.status,409);noAmount(deniedOld);
 noAmount(await stock.post(task,successor,cookie));
 const descendant=next(successor,'Покажи сумму расходов за ноябрь 2026 года');
 noAmount(await live.post(task,descendant,cookie));
 assert.equal(await provenance(descendant),undefined);assert.equal((await head(successor)).head,successor.id);
 const publicTranscript=await stock.post(state,{chatId:old.chatId},cookie);
 assert.equal(publicTranscript.status,200);assert.ok(!JSON.stringify(publicTranscript.value).includes(previous.answer.text));

 // Trigger an actual withdrawal only after the independently authored
 // successor was staged, and require the protected head to remain current.
 const account=await opening(live,cookie,f.generation,frozen('accounts','baseline'));
 privateView(await live.post(task,account,cookie),account,'accounts');
 const heldHead=await head(account),fenced=next(account,nativeText);
 withdrawAtFence=true;
 const stopped=await live.post(task,fenced,cookie);
 assert.equal(fences,1,'signed C10 hook actually ran after evaluation');
 assert.equal(stopped.status,409);noAmount(stopped);
 assert.equal(await provenance(fenced),undefined);
 assert.deepEqual(await head(account),heldHead);
 privateView(await live.post(task,account,cookie),account,'accounts',true);
 await withinSyntheticCreditActor(h.pg,h.owner.id,db=>h.calendar.record(db,h.owner.id,f.generation,f.jan.seeds));
 await live.close();const cold=await h.start(profile(),h.provider());
 const clicks=syntheticCalendarLookupCount(h.warm);
 const replay=native(await cold.post(task,successor,cookie),successor,'49000','none');
 assert.equal(replay.result.replayed,true);assert.deepEqual(replay.answer,result.answer);
 assert.ok(syntheticCalendarLookupCount(h.warm)>clicks,'cold current independently reattests successor evidence');
 assert.deepEqual(await provenance(successor),current);
 const oldAfterRestart=await cold.post(task,old,cookie);assert.equal(oldAfterRestart.status,409);noAmount(oldAfterRestart);
 noAmount(await foreign.post(task,successor,other));

 // The January calculation depends only on January. Reopening its result
 // still requires the live original authorization chain, not old figures.
 h.calendar.forget(f.narrower.files[f.accounts[0]!.id]!);
 assert.deepEqual(native(await cold.post(task,successor,cookie),successor,'49000','none').answer,result.answer);
 h.calendar.forget(oldHistoryFile);
 const staleAncestor=await cold.post(task,successor,cookie);assert.equal(staleAncestor.status,409);noAmount(staleAncestor);
 await withinSyntheticCreditActor(h.pg,h.owner.id,db=>h.calendar.record(db,h.owner.id,f.generation,f.oct.seeds));
 assert.deepEqual(native(await cold.post(task,successor,cookie),successor,'49000','none').answer,result.answer);
 h.calendar.forget(denialFile);
 const staleSuccessor=await cold.post(task,successor,cookie);assert.equal(staleSuccessor.status,409);noAmount(staleSuccessor);
 assert.deepEqual(await provenance(successor),current);
 assert.equal((await head(successor)).head,successor.id);
 assert.equal(await syntheticCreditProtectedState(h.pg),before);assert.equal(h.outbound(),0);
 console.log('D57_CURRENT_SIGNED_HEAD_REPLACED_ONLY_BY_OWN_INDEPENDENT_CERTIFIED_SOURCE; PROFILE_SOURCE_AND_ATOMIC_C10_REATTESTATION');
});
