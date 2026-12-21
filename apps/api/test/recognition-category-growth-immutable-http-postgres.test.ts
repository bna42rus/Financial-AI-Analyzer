/** D54 independent immutable B088 inputs and separate authored scope checks.
 * Genuine HTTP sessions and signed C10, but never an archived grade/T8. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {readFrozenCategoryGrowthBaseline,readFrozenCategoryGrowthVariant} from './recognition-category-comparison-frozen.ts';
import {runHistoricalCategoryGrowthBrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {setupCategoryComparisonHttp,opening,signIn,obj,normalized,origin,task,state,labels,jan,feb,mar,oct,nov,may,june,next,
 type Pin,type Server,type Wire} from './recognition-category-comparison-http-fixture.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {syntheticCreditProtectedState} from './run-recognition-synthetic-credit-cohort.ts';

const runtime=()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonHistoryView:true});
const title='Категории с ростом чистых расходов по двум последним сверенным отчётам.';
const fields=['analysis','query','categoryGroups','categoryComparison','report','result','widget','proposal'];
const plain=(r:Wire)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));
 return r.value as NextRecognitionPublicationReply;
};
function noGrowth(r:Wire){
 assert.ok([200,401,403,404,409].includes(r.status),JSON.stringify(r.value));
 const value=obj(r.value),answer=obj(value.answer),result=obj(value.result);
 assert.equal(result.planDigest??null,null);assert.equal(result.understandingCalls??0,0);
 for(const key of fields)assert.ok(!Object.hasOwn(answer,key),'withheld result exposed '+key);
 assert.ok(!JSON.stringify(value).includes(title));
 assert.doesNotMatch(JSON.stringify(value),/расходы по категориям выросли|изменение \+|1[\s\u00a0]101,12|709,00 ₽/iu);
}
function signedGrowth(r:Wire,b:Pin,replay=false){
 const v=plain(r);assert.equal(v.id,b.id);assert.equal(v.answer.generation,b.generation);
 assert.equal(v.answer.mode,'deterministic');assert.equal(v.result.status,'planless');assert.equal(v.result.planDigest,null);
 assert.equal(v.result.understandingCalls,0);assert.equal(v.result.replayed,replay);assert.equal(v.result.historical,false);
 for(const key of fields)assert.ok(!Object.hasOwn(v.answer,key),'private view must not expose '+key);
 assert.ok(v.answer.text.startsWith(title+'\n'),v.answer.text);
 return v;
}
const price=(v:bigint)=>{
 const n=v<0n?-v:v;return (v<0n?'−':'')+String(n/100n).replace(/\B(?=(\d{3})+(?!\d))/gu,' ')+','+String(n%100n).padStart(2,'0')+' ₽';
};
const pct=(v:bigint,b:bigint)=>{
 if(b<=0n)return null;
 const n=(v-b)*10000n/b,abs=n<0n?-n:n;
 return (n<0n?'−':n>0n?'+':'')+(abs/100n)+','+String(abs%100n).padStart(2,'0')+' %';
};

test('D54 exact B088 three turns resolve only genuinely adjacent signed historical reports, not a scan of previous results',
 {timeout:115_000},async t=>{
 const h=await setupCategoryComparisonHttp(t),off=await h.start(createRecognitionHttpTestRuntime()),candidate=await h.start(runtime());
 const explicit=await h.start(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonView:true}));
 const cookie=await signIn(off,h.owner),foreignApp=await h.start(runtime(),h.warm,h.foreign),other=await signIn(foreignApp,h.foreign);
 const initialized=await off.post('/finance/analyzer-context',{generation:h.snapshot.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
 assert.equal(initialized.status,200,JSON.stringify(initialized.value));
 const before=await syntheticCreditProtectedState(h.pg);
 const [first,second,third]=readFrozenCategoryGrowthBaseline();
 assert.ok(first&&second&&third);
 const stock=async(s:Server,p:Pin,amount:string)=>{
  const v=plain(await s.post(task,p,cookie));assert.equal(v.id,p.id);assert.equal(v.result.status,'ok');
  assert.match(String(v.result.planDigest),/^[a-f0-9]{64}$/u);
  assert.equal(v.result.understandingCalls,0);assert.equal(v.answer.analysis?.value,amount);return v;
 };
 const signed=async(p:Pin)=>(await h.pg.owner.query(`SELECT t.expected,t.reply,r.receipt,m.answer,
  (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations,
  (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files
  FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
  JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id)
  WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,p.id])).rows[0];
 const head=async(p:Pin)=>(await h.pg.owner.query(`SELECT conversation FROM finance.assistant_conversation
  WHERE user_id=$1 AND chat_id=$2 AND chat_epoch=$3`,[h.owner.id,p.chatId,p.chatEpoch])).rows[0]?.conversation;
 async function history(a:string,b:string,totals:readonly [string,string],lead?:Readonly<{text:string;total:string}>){
  const firstBody=await opening(off,cookie,h.snapshot.generation,lead?.text??a);
  if(lead)await stock(off,firstBody,lead.total);
  const old=lead?next(firstBody,a):firstBody,latest=next(old,b);
  await stock(off,old,totals[0]);await stock(off,latest,totals[1]);
  const pa=await signed(old),pb=await signed(latest);
  assert.ok(pa&&pb);assert.match(String(pa.receipt.conversation.publication.mac),/^[a-f0-9]{64}$/u);
  assert.equal(pb.expected.checkpointHead,old.id);assert.equal(pb.expected.checkpointMac,pa.receipt.conversation.publication.mac);
  assert.equal((await head(latest)).head,latest.id);
  return {old,latest,pa,pb,question:next(latest,third!)};
 }
 // Archived bytes are unchanged. Only the authenticated diagnostic ledger
 // has these synthetic amounts, not the formal frozen dataset/DTO oracle.
 const original=await history(first,second,['34165','70900']);
 const published=signedGrowth(await candidate.post(task,original.question,cookie),original.question);
 const doc=await signed(original.question);assert.ok(doc);
 assert.equal(doc.expected.checkpointHead,original.latest.id);
 assert.equal(doc.expected.checkpointMac,original.pb.receipt.conversation.publication.mac);
 assert.equal((await head(original.question)).head,original.question.id);
 assert.doesNotMatch(JSON.stringify([doc.reply,doc.answer]),/Еда вне дома|197,83|177,85/u);
 assert.deepEqual(doc.receipt.calls,[]);
 const stage=doc.receipt.result.staged;
 assert.equal(stage.execution,null);assert.equal(stage.planDigest,null);assert.equal(stage.outcomes.length,1);
 const marker=stage.outcomes[0].output;
 assert.equal(marker.version,'cashneuro-recognition-protected-ledger-view/4');assert.equal(marker.view,'expense_category_history_growth');
 assert.equal(marker.frame.requestId,original.question.id);
 assert.equal(marker.parent.head,original.latest.id);
 assert.equal(marker.parent.mac,original.pb.receipt.conversation.publication.mac);
 const durableHistory=marker.categoryHistory;
 for(const d of [durableHistory.accountsDigest,durableHistory.partitionDigest,durableHistory.planDigest])assert.match(d,/^[a-f0-9]{64}$/u);
 assert.deepEqual(durableHistory.members.map((m:{checkpoint:unknown})=>m.checkpoint),[original.pa,original.pb].map(known=>({
  version:'cashneuro-recognition-checkpoint/1',head:known.reply.id,mac:known.receipt.conversation.publication.mac,
 })));
 assert.deepEqual(durableHistory.members.map((m:{planDigest:string})=>m.planDigest),[original.pa.reply.result.planDigest,original.pb.reply.result.planDigest]);
 for(const m of durableHistory.members)for(const d of [m.planDigest,m.manifestDigest,m.displayDigest])assert.match(d,/^[a-f0-9]{64}$/u);
 assert.deepEqual(durableHistory.roots.map((root:{window:unknown})=>root.window),[oct,nov].map(w=>({from:w.from,through:w.through})));
 assert.match(String(doc.receipt.conversation.publication.mac),/^[a-f0-9]{64}$/u);
 assert.deepEqual(doc.files,[...h.snapshot.historicBase.files,...h.snapshot.historicTarget.files].sort());
 assert.deepEqual(doc.operations,[...h.snapshot.historicBase.transactionIds,...h.snapshot.historicTarget.transactionIds].sort());
 for(const cleanupId of [...h.snapshot.ids,...doc.operations,...doc.files,original.old.id,original.latest.id])
  assert.ok(!JSON.stringify(published).includes(cleanupId));

 const joins=(await h.pg.owner.query<{id:string;day:string;name:string;minor:string}>(`SELECT
  t.id,o.operation_date->>'date' AS day,c.name,o.amount_minor::text AS minor
  FROM finance.analyzer_dependency d JOIN finance.transaction t ON (d.user_id,d.transaction_id)=(t.user_id,t.id)
  JOIN finance.source_observation o ON (t.user_id,t.source_observation_id)=(o.user_id,o.id)
  JOIN finance.category c ON (t.user_id,t.category_id)=(c.user_id,c.id)
  WHERE d.user_id=$1 AND d.message_id=$2 ORDER BY day,o.amount_minor`,[h.owner.id,original.question.id])).rows;
 const sums=([oct,nov]).map(w=>joins.filter(row=>row.day>=w.from&&row.day<=w.through));
 assert.deepEqual(sums.map(rows=>rows.reduce((n,r)=>n-BigInt(r.minor),0n)),[34165n,70900n]);
 const forGroup=(idx:number,name:string)=>sums[idx]!.filter(r=>r.name===name).reduce((n,r)=>n-BigInt(r.minor),0n);
 const numbered=(['Еда вне дома',labels[1],labels[2]]).map(name=>({name,old:forGroup(0,name),fresh:forGroup(1,name)}))
  .map(g=>({...g,difference:g.fresh-g.old})).filter(g=>g.difference>0n).sort((a,b)=>a.difference>b.difference?-1:1);
 assert.deepEqual(numbered.map(x=>[x.name,x.difference]),[[labels[2],19783n],['Еда вне дома',17785n]]);
 const text=normalized(published.answer.text);
 assert.ok(text.includes(oct.from)&&text.includes(oct.through)&&text.includes(nov.from)&&text.includes(nov.through));
 const positiveLines=text.split('\n').filter(line=>numbered.some(x=>line.includes(x.name)));
 assert.equal(positiveLines.length,2);
 for(const [i,row] of numbered.entries()){
  const line=positiveLines[i]!;assert.ok(line.includes(row.name));assert.ok(line.includes('+'+price(row.difference)));
  const rate=pct(row.fresh,row.old);
  if(rate)assert.ok(line.includes(rate));else assert.match(line,/процент не определён|без процента/u);
 }
 assert.ok(!text.includes(labels[1]),'a decline is not a growing category');

 // Authored reverse report order and a pre-pair valid but irrelevant
 // report; exact old+new month operands should be only the adjacent pair.
 const reverse=await history('Покажи расходы за март 2024 года по категориям','Покажи расходы за январь 2024 года по категориям',
  ['100022','110112'],{text:first,total:'34165'});
 const backward=signedGrowth(await candidate.post(task,reverse.question,cookie),reverse.question);
 const reversedText=normalized(backward.answer.text);
 assert.ok(reversedText.indexOf(jan.from)<reversedText.indexOf(mar.from));
 assert.ok(reversedText.includes('+304,92 ₽')&&reversedText.includes('+61,58 %'));
 assert.ok(!reversedText.includes(oct.from));
 const backwardsPin=await signed(reverse.question);assert.ok(backwardsPin);
 assert.deepEqual(backwardsPin.files,[...h.snapshot.base.files,...h.snapshot.target.files].sort());
 const chronological=backwardsPin.receipt.result.staged.outcomes[0].output.categoryHistory;
 assert.deepEqual(chronological.members.map((m:{checkpoint:{head:string}})=>m.checkpoint.head),[reverse.old.id,reverse.latest.id]);
 assert.deepEqual(chronological.roots.map((root:{window:unknown})=>root.window),[jan,mar].map(w=>({from:w.from,through:w.through})));

 const emptyPair=await history('Покажи расходы за февраль 2024 года по категориям','Покажи расходы за март 2024 года по категориям',['0','100022']);
 const zero=signedGrowth(await candidate.post(task,emptyPair.question,cookie),emptyPair.question);
 assert.ok(zero.answer.text.includes(feb.from)&&zero.answer.text.includes(feb.through));
 assert.match(zero.answer.text,/процент не определён|без процента/u);assert.doesNotMatch(zero.answer.text,/\d+,\d+ %|NaN|∞/u);
 assert.deepEqual((await signed(emptyPair.question)).files,[...h.snapshot.zero,...h.snapshot.target.files].sort());

 const onlyOne=await opening(off,cookie,h.snapshot.generation,second);await stock(off,onlyOne,'70900');
 noGrowth(await candidate.post(task,next(onlyOne,third),cookie));
 const mixed=await opening(off,cookie,h.snapshot.generation,first);await stock(off,mixed,'34165');
 const wrong=next(mixed,'Покажи сумму расходов за октябрь 2026 года');await stock(off,wrong,'34165');
 const afterGap=next(wrong,second);await stock(off,afterGap,'70900');
 assert.equal((await signed(afterGap)).expected.checkpointHead,wrong.id);
 noGrowth(await candidate.post(task,next(afterGap,third),cookie));
 const dup=await history(second,second,['70900','70900']);
 noGrowth(await candidate.post(task,dup.question,cookie));
 const ambiguous=await history('Покажи расходы за май 2024 года по категориям','Покажи расходы за июнь 2024 года по категориям',['7312','10323']);
 assert.ok(may.through<june.from);
 noGrowth(await candidate.post(task,ambiguous.question,cookie));

 // The unmodified Nov/Dec sibling still has no admissible exact December
 // predecessor. No fabricated closed window/account cert is installed.
 const [n,d,historical]=readFrozenCategoryGrowthVariant('conversational');assert.ok(n&&d&&historical);
 const hint=await opening(off,cookie,h.snapshot.generation,n);await stock(off,hint,'70900');
 const missing=next(hint,d),missingReply=await off.post(task,missing,cookie);
 assert.ok(missingReply.status===409||missingReply.status===200&&obj(obj(missingReply.value).result).status!=='ok');
 noGrowth(await candidate.post(task,next(missing,historical),cookie));

 const stockPair=await history(first,second,['34165','70900']);
 noGrowth(await off.post(task,stockPair.question,cookie));
 noGrowth(await foreignApp.post(task,original.question,other));
 noGrowth(await off.post(task,original.question,cookie));noGrowth(await explicit.post(task,original.question,cookie));
 const transcript=await off.post(state,{chatId:original.question.chatId},cookie);
 assert.equal(transcript.status,200);assert.doesNotMatch(JSON.stringify(transcript.value),/изменение \+197,83|изменение \+177,85/u);

 await candidate.close();let cold=await h.start(runtime(),h.provider());
 const originalPin=JSON.stringify(doc.receipt);
 const lookups=syntheticCalendarLookupCount(h.warm);
 const replay=signedGrowth(await cold.post(task,original.question,cookie),original.question,true);
 assert.deepEqual(replay.answer,published.answer);assert.ok(syntheticCalendarLookupCount(h.warm)-lookups>=4);
 assert.equal(JSON.stringify((await signed(original.question)).receipt),originalPin);
 assert.equal((await cold.post(task,emptyPair.question,cookie)).status,200);

 // Independent scope: a successful view is not a permanent coordinate in
 // history. Observe a genuine subsequent head if the current read-only
 // runtime supports it; otherwise recreate the actual chat and prove that
 // the old epoch and request cannot be reused.
 const superseded=await history(first,second,['34165','70900']);
 signedGrowth(await cold.post(task,superseded.question,cookie),superseded.question);
 const extra=next(superseded.question,'Покажи расходы за март 2024 года по категориям');
 const later=await cold.post(task,extra,cookie),active=await head(extra);
 if(active?.head===extra.id){
  assert.equal(later.status,200);assert.equal((await cold.post(task,superseded.question,cookie)).status,409);
  console.log('D54_PREVIOUS_PRIVATE_VIEW_REFUSED_AFTER_NEW_ACTUAL_HEAD');
 }else{
  assert.equal(active?.head,superseded.question.id);
  assert.equal((await off.post('/finance/analyzer-chat',{id:extra.chatId,delete:true},cookie)).status,200);
  const reopened=await off.post('/finance/analyzer-chat',{id:extra.chatId,create:true},cookie);
  assert.equal(reopened.status,200);assert.notEqual(obj(reopened.value).chatEpoch,extra.chatEpoch);
  const old=await cold.post(task,superseded.question,cookie);
  assert.ok([404,409].includes(old.status));noGrowth(old);
  console.log('D54_REPLACED_CHAT_EPOCH_DID_NOT_REOPEN_OLD_PRIVATE_VIEW');
 }

 if(process.env.CASHNEURO_TEST_CATEGORY_GROWTH_BROWSER==='1'){
  await runHistoricalCategoryGrowthBrowserDiagnostic({
   origin,warm:cold,owner:h.owner,foreign:h.foreign,generation:h.snapshot.generation,text:third,
   restart:async()=>{const port=Number(new URL(cold.target).port);await cold.close();cold=await h.start(runtime(),h.provider(),h.owner,port);return cold;},
   verify:(status,value,scope,replayed)=>{
    const checked=signedGrowth({status,value,cookie:''},scope,replayed);
    assert.equal(checked.answer.text,published.answer.text);return checked;
   },
  },[{text:first,minor:'34165'},{text:second,minor:'70900'}]);
 }
 h.calendar.forget(h.snapshot.historicBase.emptyFile);
 const revoked=await cold.post(task,original.question,cookie);
 assert.equal(revoked.status,409);noGrowth(revoked);
 assert.equal((await cold.post(task,emptyPair.question,cookie)).status,200,'unrelated comparison stays authorized');
 assert.equal((await cold.post(task,reverse.question,cookie)).status,200,'a revoked valid pre-pair distractor is not consulted');
 assert.equal(await syntheticCreditProtectedState(h.pg),before);
 assert.equal(h.outbound(),0);
 console.log('D54_B088_UNCHANGED_THREE_ACTUAL_TURNS; TWO_EXACT_RELATED_HEADS; AUTHORED_ZERO_REVERSE_BLOCKED_AMBIGUITY; NO_OLD_GRADE');
});
