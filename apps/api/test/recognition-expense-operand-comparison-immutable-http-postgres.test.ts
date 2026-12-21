/** D55 field diagnostics against immutable public source phrases. Not corpus
 * grading: the owned ledger, published output schema and evidence are separate. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {readFrozenExpenseOperandComparison as frozen} from './recognition-category-comparison-frozen.ts';
import {origin,task,state,opening,signIn,obj,normalized,next,type Pin,type Wire} from './recognition-category-comparison-http-fixture.ts';
import {accountNames,categoryNames,foreignAccount,foreignCategory,setupExpenseOperandComparisonHttp,windows} from './recognition-expense-operand-comparison-fixture.ts';
import {runExpenseOperandComparisonBrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {syntheticCalendarLookupCount} from './recognition-synthetic-window-evidence.ts';
import {syntheticCreditProtectedState} from './run-recognition-synthetic-credit-cohort.ts';

const sha=/^[a-f0-9]{64}$/u,amount=/[0-9](?:[\s.,]*[0-9])*\s*(?:₽|руб(?:\.|л[ьяей])?)/iu;
const typed=(r:Wire)=>{
 assert.equal(r.status,200,JSON.stringify(r.value));return r.value as NextRecognitionPublicationReply;
};
function noComparison(r:Wire){
 assert.ok([200,401,403,404,409].includes(r.status),JSON.stringify(r.value));
 const value=obj(r.value),answer=obj(value.answer),result=obj(value.result);
 assert.doesNotMatch(typeof answer.text==='string'?answer.text:'',amount);
 assert.equal(result.planDigest??null,null);assert.equal(result.understandingCalls??0,0);
 for(const field of ['analysis','query','categoryComparison','categoryGroups','report','result','widget','proposal'])
  assert.equal(Object.hasOwn(answer,field),false,field);
}
const money=(minor:bigint)=>{
 const a=minor<0n?-minor:minor;
 return (minor<0n?'−':'')+String(a/100n).replace(/\B(?=(\d{3})+(?!\d))/gu,' ')+','+String(a%100n).padStart(2,'0')+' ₽';
};
type Shape=Readonly<{role:'account'|'category';period:Readonly<{from:string;through:string}>;
 labels:readonly [string,string];amounts:readonly [bigint,bigint];difference:boolean}>;
function projection(r:Wire,b:Pin,shape:Shape,replay=false){
 const v=typed(r);assert.equal(v.id,b.id);assert.equal(v.answer.mode,'deterministic');assert.equal(v.answer.generation,b.generation);
 assert.equal(v.result.status,'planless');assert.equal(v.result.planDigest,null);assert.equal(v.result.understandingCalls,0);
 assert.equal(v.result.historical,false);assert.equal(v.result.replayed,replay);
 for(const k of ['analysis','query','categoryGroups','report','result','widget','proposal','notice'])assert.ok(!Object.hasOwn(v.answer,k),k);
 const {from,through}=shape.period,head=shape.role==='account'?'счетам':'категориям',between=shape.role==='account'?'счетами':'категориями';
 const delta=shape.amounts[0]-shape.amounts[1];
 assert.deepEqual(normalized(v.answer.text).split('\n'),[
  'Чистые расходы по двум '+head+' за '+from+' – '+through+' по сверенным выпискам.',
  ...shape.labels.map((label,i)=>'«'+label+'»: '+money(shape.amounts[i]!)+'.'),
  ...(shape.difference?['Разница между '+between+': '+money(delta<0n?-delta:delta)+'.']:[]),
 ]);
 return v;
}
const answerText=(x:unknown)=>obj(obj(x).answer).text;
const optIn=()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeExpenseEntityComparisonView:true});

test('D55 immutable same-month expense operand pairs use actual independent own statements, with distinct scope/roles and signed private readback',
 {timeout:140_000},async t=>{
 const h=await setupExpenseOperandComparisonHttp(t),f=h.snapshot;
 const ordinary=await h.start(createRecognitionHttpTestRuntime()),old=await h.start(createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeCategoryComparisonView:true}));
 const candidate=await h.start(optIn()),cookie=await signIn(ordinary,h.owner);
 const foreignApp=await h.start(optIn(),h.warm,h.foreign),outsider=await signIn(foreignApp,h.foreign);
 const initialized=await ordinary.post('/finance/analyzer-context',{generation:f.generation,
  change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
 assert.equal(initialized.status,200,JSON.stringify(initialized.value));
 const before=await syntheticCreditProtectedState(h.pg);
 const allBooks=[f.oct,f.nov,f.jan,f.partial,f.narrower];
 // Independent physical data surface. This query does not invoke or import C09,
 // review its projection as an oracle, or assume where a merchant came from.
 const rows=(await h.pg.owner.query<{day:string;account_id:string;category_id:string|null;amount_minor:string;id:string}>(`SELECT
  s.operation_date->>'date' AS day,s.account_id,t.category_id,s.amount_minor::text AS amount_minor,t.id
  FROM finance.transaction t JOIN finance.source_observation s ON (t.user_id,t.source_observation_id)=(s.user_id,s.id)
  WHERE t.user_id=$1 AND t.id=ANY($2::uuid[]) ORDER BY (s.operation_date->>'date'),s.amount_minor`,
  [h.owner.id,allBooks.flatMap(b=>b.rows.map(r=>r.transactionId))])).rows;
 assert.equal(rows.length,allBooks.reduce((n,b)=>n+b.rows.length,0));
 type Role='accounts'|'categories';type Book=typeof f.oct;
 type Pair=Readonly<{role:Role;text:string;book:Book;order?:readonly [number,number];difference?:boolean}>;
 async function verifySaved(pair:Pair){
  const order=pair.order??[0,1],kind=pair.role==='accounts'?'account':'category';
  const descriptor=order.map(i=>f[pair.role][i]!), [lhs,rhs]=descriptor;
  assert.ok(lhs&&rhs);
  const scope=rows.filter(r=>r.day>=pair.book.window.from&&r.day<=pair.book.window.through&&r.category_id!==null);
  const select=(id:string)=>scope.filter(r=>(kind==='account'?r.account_id:r.category_id)===id);
  const left=select(lhs.id),right=select(rhs.id),total=(xs:typeof rows)=>xs.reduce((sum,r)=>sum-BigInt(r.amount_minor),0n);
  const shape:Shape={role:kind,period:pair.book.window,labels:[lhs.name,rhs.name],amounts:[total(left),total(right)],difference:pair.difference??kind==='account'};
  const b=await opening(candidate,cookie,f.generation,pair.text);
  const result=projection(await candidate.post(task,b,cookie),b,shape);
  const written=(await h.pg.owner.query(`SELECT t.reply,a.receipt,
   (SELECT array_agg(d.file_id::text ORDER BY d.file_id) FROM finance.analyzer_statement_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS files,
   (SELECT array_agg(d.transaction_id::text ORDER BY d.transaction_id) FROM finance.analyzer_dependency d WHERE d.user_id=$1 AND d.message_id=$2) AS operations
   FROM finance.analyzer_task_request t JOIN finance.assistant_run a ON (t.user_id,t.id)=(a.user_id,a.request_id)
   WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,b.id])).rows[0];assert.ok(written);
  assert.match(String(written.receipt.conversation.publication.mac),sha);assert.deepEqual(written.receipt.calls,[]);
  const staged=written.receipt.result.staged;
  assert.equal(staged.execution,null);assert.equal(staged.planDigest,null);assert.equal(staged.outcomes.length,1);
  const marker=staged.outcomes[0].output;
  assert.equal(marker.version,'cashneuro-recognition-protected-ledger-view/5');
  assert.equal(marker.view,'expense_entity_period_comparison');assert.equal(marker.parent,null);
  assert.equal(marker.frame.requestId,b.id);
  const pins=marker.entityComparison;
  assert.equal(pins.role,kind);assert.equal(pins.roots.length,2);
  assert.match(pins.partitionDigest,sha);assert.match(pins.planDigest,sha);
  assert.deepEqual(pins.window,{from:pair.book.window.from,through:pair.book.window.through});
  for(const key of ['rootId','selectorDigest'])
   assert.equal(new Set(pins.roots.map((root:Record<string,string>)=>root[key])).size,2,key);
  for(const root of pins.roots)for(const d of [root.selectorDigest,root.manifestDigest,root.terminalDigest,root.transactionsDigest,root.statementFilesDigest])assert.match(d,sha);
  const files=(kind==='account'?[lhs,rhs]:f.accounts).map(a=>pair.book.files[a.id]).sort();
  const ids=[...left,...right].map(r=>r.id).sort();
  assert.deepEqual(written.files,files);assert.deepEqual(written.operations??[],ids);
  for(const id of [...files,...ids,...descriptor.map(x=>x.id)])assert.ok(!JSON.stringify(result).includes(id!));
  const placeholder=answerText(written.reply);
  assert.notEqual(placeholder,result.answer.text);
  assert.doesNotMatch(String(placeholder),amount);
  return {b,result,shape,saved:JSON.stringify(written.receipt)};
 }
 const originals=['baseline','conversational','boundary'] as const;
 const observed:Awaited<ReturnType<typeof verifySaved>>[]=[];
 for(const role of ['accounts','categories'] as const){
  for(const [i,variant] of originals.entries()){
   const text=frozen(role,variant),book=[f.oct,f.nov,f.jan][i]!;
   observed.push(await verifySaved({role,text,book}));
  }
 }
 assert.deepEqual(observed.map(x=>x.shape.amounts),[[100509n,58814n],[7721n,11691n],[49000n,0n],[88828n,70632n],[11691n,7721n],[49000n,0n]]);
 // Submit both untouched originals under ordinary authority with fresh IDs as
 // well. An existing fallback remains distinct and may not advertise /5.
 for(const role of ['accounts','categories'] as const){
  const submitted=await opening(ordinary,cookie,f.generation,frozen(role,'baseline'));
  const r=await ordinary.post(task,submitted,cookie);
  assert.doesNotMatch(JSON.stringify(r.value),/Чистые расходы по двум (?:счетам|категориям) за |expense_entity_period_comparison/u);
  console.log('D55_ORDINARY_ORIGINAL',role,r.status,obj(obj(r.value).result).status??'no-result');
 }

 const pair=(role:Role,a:string,b:string,period:string,delta='')=>
  'Сравни расходы по '+(role==='accounts'?'счетам':'категориям')+' «'+a+'» и «'+b+'» '+period+delta;
 const reverse=await verifySaved({role:'accounts',text:pair('accounts',accountNames[1],accountNames[0],'за октябрь 2026 года','. Покажи разницу в рублях'),
  order:[1,0],book:f.oct});
 const narrower=await verifySaved({role:'accounts',text:pair('accounts',accountNames[0],accountNames[1],'за август 2024 года'),
  book:f.narrower,difference:false});
 assert.deepEqual(reverse.shape.amounts,[58814n,100509n]);assert.deepEqual(narrower.shape.amounts,[23000n,17000n]);
 observed.push(reverse,narrower);
 for(const text of [
  frozen('accounts','structural'),frozen('categories','structural'),
  pair('accounts',accountNames[0],accountNames[0],'за октябрь 2026'),
  pair('accounts',accountNames[0],foreignAccount,'за октябрь 2026'),
  pair('accounts',accountNames[0],categoryNames[0],'за октябрь 2026'),
  pair('accounts',accountNames[0],accountNames[1],'за октябрь'),
  pair('accounts',accountNames[0],accountNames[1],'за июль 2024'),
  pair('categories',categoryNames[0],categoryNames[1],'за август 2024'),
  pair('categories',categoryNames[0],categoryNames[1],'за июль 2024'),
  pair('categories',categoryNames[0],categoryNames[0],'за октябрь 2026'),
  pair('categories',categoryNames[0],foreignCategory,'за октябрь 2026'),
  pair('categories',categoryNames[3],categoryNames[4],'за октябрь 2026'),
 ]){
  const rejected=await opening(candidate,cookie,f.generation,text);
  noComparison(await candidate.post(task,rejected,cookie));
 }
 // One actual boundary check per role is enough. Preserve the native
 // per-owner task rate limit instead of multiplying identical probes.
 for(const x of [observed[0]!,observed[3]!]){
  noComparison(await foreignApp.post(task,x.b,outsider));
  noComparison(await ordinary.post(task,x.b,cookie));
  noComparison(await old.post(task,x.b,cookie));
  const stock=await ordinary.post(state,{chatId:x.b.chatId},cookie);
  assert.equal(stock.status,200);
  assert.ok(!JSON.stringify(stock.value).includes(x.result.answer.text));
 }
 await candidate.close();let cold=await h.start(optIn(),h.provider());
 for(const x of observed){
  const lookups=syntheticCalendarLookupCount(h.warm);
  assert.deepEqual(projection(await cold.post(task,x.b,cookie),x.b,x.shape,true).answer,x.result.answer);
  assert.ok(syntheticCalendarLookupCount(h.warm)-lookups>=2,'cold read consulted current evidence, not a cached retired answer');
  const native=(await h.pg.owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[h.owner.id,x.b.id])).rows[0];
  assert.equal(JSON.stringify(native.receipt),x.saved);
 }
 if(process.env.CASHNEURO_TEST_EXPENSE_OPERAND_COMPARISON_BROWSER==='1'){
  await runExpenseOperandComparisonBrowserDiagnostic({
   origin,warm:cold,owner:h.owner,foreign:h.foreign,generation:f.generation,text:frozen('accounts','baseline'),
   restart:async()=>{const port=Number(new URL(cold.target).port);await cold.close();cold=await h.start(optIn(),h.provider(),h.owner,port);return cold;},
   verify:(status,value,scope,replayed)=>projection({status,value,cookie:''},scope,observed[0]!.shape,replayed),
  });
 }
 // Exact request ID cannot be rebound to a different original string.
 noComparison(await cold.post(task,{...observed[0]!.b,text:frozen('categories','baseline')},cookie));
 const superseded=observed[4]!;
 const replacement=next(superseded.b,'Покажи расходы за ноябрь 2026 года по категориям');
 // This exclusive standalone diagnostic has no implicit same-chat route:
 // an unrelated question cannot advance or corrupt the current private view.
 const refused=await cold.post(task,replacement,cookie);
 assert.equal(refused.status,409);assert.equal(obj(refused.value).code,'AI_STATE_CHANGED');noComparison(refused);
 projection(await cold.post(task,superseded.b,cookie),superseded.b,superseded.shape,true);
 const retired=await ordinary.post('/finance/analyzer-chat',{id:replacement.chatId,delete:true},cookie);
 assert.equal(retired.status,200);assert.equal(obj(retired.value).deleted,true);
 const reopened=await ordinary.post('/finance/analyzer-chat',{id:replacement.chatId,create:true},cookie);
 assert.equal(reopened.status,200);const chatEpoch=obj(reopened.value).chatEpoch;
 assert.ok(typeof chatEpoch==='string'&&chatEpoch!==replacement.chatEpoch);
 const stale=await cold.post(task,superseded.b,cookie);assert.ok([404,409].includes(stale.status));noComparison(stale);
 const fresh=next({...superseded.b,chatEpoch},superseded.b.text);
 projection(await cold.post(task,fresh,cookie),fresh,superseded.shape);
 console.log('D55_EXCLUSIVE_SAME_CHAT_FOLLOWUP_REFUSED; RECREATED_EPOCH_REFUSED_OLD_SIGNED_ID');
 // The third October account participates in the category, not either named
 // account. Withdraw its authority, then withdraw one actual named operand.
 h.calendar.forget(f.oct.files[f.accounts[2]!.id]!);
 const revokedCategory=await cold.post(task,observed[3]!.b,cookie);assert.equal(revokedCategory.status,409);noComparison(revokedCategory);
 projection(await cold.post(task,observed[0]!.b,cookie),observed[0]!.b,observed[0]!.shape,true);
 h.calendar.forget(f.oct.files[f.accounts[1]!.id]!);
 const revokedAccount=await cold.post(task,observed[0]!.b,cookie);assert.equal(revokedAccount.status,409);noComparison(revokedAccount);
 projection(await cold.post(task,observed[1]!.b,cookie),observed[1]!.b,observed[1]!.shape,true);
 assert.equal(await syntheticCreditProtectedState(h.pg),before);assert.equal(h.outbound(),0);
 console.log('D55_SIX_IMMUTABLE_SAME_MONTH_FORMS_SOURCE_DIAGNOSTIC; TWO_STRUCTURAL_HELD; ACTIVE_OWNER_AND_SELECTED_CERTIFICATE_SCOPES; NO_MODEL_OR_BUSINESS_WRITES');
});
