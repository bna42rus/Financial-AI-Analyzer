/** D53 separate source diagnostics, not the frozen grader. Synthetic amounts
 * do not reproduce the archived ledger or count toward original acceptance. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test,type TestContext} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import type {PoolClient} from 'pg';
import {hashPassword,token} from '../src/crypto.ts';
import {acceptAccount,editFinance,financeView,importEpoch,prepareFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {runCategoryComparisonBrowserDiagnostic} from './recognition-b121-coordinated-browser.ts';
import {readFrozenCategoryGrowthBaseline,readFrozenExplicitNamedCategorySibling} from './recognition-category-comparison-frozen.ts';
import {seedSyntheticMetricStatementWindow} from './recognition-synthetic-purchase.ts';
import {syntheticCalendarLookupCount,syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';

const address='127.0.0.1',origin='http://127.0.0.1:43096',task='/finance/analyzer-task',state='/finance/analyzer-state';
const labels=['Общая категория','Только январь','Только март','Учебная ёлка','Учебная елка'] as const;
const displayTitle='Чистые расходы по категориям по двум сверенным периодам.';
const pair='Сопоставить расходы за январь 2024 года по категориям и расходы по категориям за март 2024 года.';
const reverse='Сопоставь расходы по категориям за январь 2024 года относительно периода с 2024-03-01 по 2024-03-31.';
const empty='Сравни расходы по категориям за февраль 2024 года и за март 2024 года.';
type Runtime=Parameters<typeof createServer>[1];
type DB=Awaited<ReturnType<typeof postgresFixture>>;
type Person=ReturnType<typeof actor>;
type Calendar=ReturnType<typeof syntheticRecognitionCalendar>;
type Window=Readonly<{from:string;through:string;day:string}>;
type Pin=Readonly<{id:string;chatId:string;chatEpoch:string;generation:string;globalRevision:number;text:string}>;
type Wire=Readonly<{status:number;value:unknown;cookie:string}>;
const actor=()=>{const id='d53-category-compare-'+randomUUID();return {id,email:id+'@example.test',password:token()+'!Aa'};};
const window=(ym:string,n:number)=>({from:ym+'-01',through:ym+'-'+n,day:ym+'-15'});
const jan=window('2024-01',31),feb=window('2024-02',29),mar=window('2024-03',31),may=window('2024-05',31),june=window('2024-06',30),
 july=window('2024-07',31),oct=window('2026-10',31),nov=window('2026-11',30);
const next=(b:Pin,text:string):Pin=>({...b,id:randomUUID(),text});
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const normalized=(text:string)=>text.replace(/[\u00a0\u202f]/gu,' ');

async function prepareActor(pg:DB,a:Person){
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic comparison',$2,true,now(),now())",[a.id,a.email]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[a.id+'-auth',a.id,await hashPassword(a.password)]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[a.id]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[a.id]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[a.id]);
 await withinSyntheticCreditActor(pg,a.id,async db=>{await prepareFinance(db,a.id);await financeProfile(db,a.id,{timezone:'Europe/Moscow',followsDevice:false});});
}
async function emptyCertificates(db:PoolClient,owner:string,authority:Calendar,w:Window){
 const state=await financeView(db,owner),batch=randomUUID();
 await db.query("INSERT INTO finance.ingestion_batch(user_id,id,generation,key_version,request_digest,versions,status) VALUES($1,$2,$3,$4,repeat('e',64),'{}','completed')",[owner,batch,state.generation,randomUUID()]);
 const seeds:Parameters<Calendar['record']>[3][number][]=[];
 for(const [i,a] of state.accounts.entries()){
  const file=randomUUID();
  await db.query(`INSERT INTO finance.ingestion_file(user_id,id,batch_id,position,bank,file_hmac,rows_found,blocked,
   statement_from,statement_through,statement_basis,statement_declared_rows,statement_rows_reconciled,statement_account_id)
   VALUES($1,$2,$3,$4,$5,$6,0,false,$7,$8,'operation',0,true,$9)`,[owner,file,batch,i+1,a.bankId,file.replace(/-/gu,'').repeat(2),w.from,w.through,a.id]);
  seeds.push({fileId:file,accountId:a.id,from:w.from,through:w.through,rows:[]});
 }
 assert.equal(seeds.length,2);
 await authority.record(db,owner,state.generation,seeds);
 return seeds.map(s=>s.fileId).sort();
}

async function setup(t:TestContext){
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),owner=actor(),foreign=actor();
 const apps=new Set<Awaited<ReturnType<typeof createServer>>>();
 t.after(async()=>{try{await Promise.all([...apps].map(a=>a.close()));}finally{await pg.close();}});
 for(const a of [owner,foreign])await prepareActor(pg,a);
 let outbound=0;
 const provider=()=>createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},{
  projectId:'test/d53-immutable-category-comparison',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25',
 });
 const warm=provider(),calendar=syntheticRecognitionCalendar(warm);
 const snapshot=await withinSyntheticCreditActor(pg,owner.id,async db=>{
  const epoch=importEpoch(await financeView(db,owner.id));
  for(const [i,bankId] of ['tbank','sber'].entries())await acceptAccount(db,owner.id,epoch,
   {id:randomUUID(),bankId,systemName:'Синтетический счёт '+i,type:'bank_account'});
  const ids:string[]=labels.map(()=>randomUUID());
  for(const [i,id] of ids.entries())await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense')",[owner.id,id,labels[i]]);
  async function seed(w:Window,entries:readonly (readonly [string,number])[],cert:'all'|'one'='all'){
   const book=await seedSyntheticMetricStatementWindow(db,owner.id,calendar,w,cert,entries.map(([amountMinor])=>
    ({amountMinor,kind:BigInt(amountMinor)>0n?'refund':'purchase',role:'expense',merchantText:'Учебный продавец'})));
   for(const [i,id] of book.transactionIds.entries()){
    const current=await financeView(db,owner.id);
    await editFinance(db,owner.id,{actionId:randomUUID(),generation:current.generation,revision:current.revision,
     intent:{kind:'operation',id,patch:{categoryId:ids[entries[i]![1]]!,subcategoryId:null}}});
   }
   return book;
  }
  const base=await seed(jan,[['-60001',0],['10490',0],['-60601',1]]);
  const target=await seed(mar,[['-80003',0],['-20019',2]]);
  const zero=await emptyCertificates(db,owner.id,calendar,feb);
  const a=await seed(may,[['-7312',3]]);
  const b=await seed(june,[['-10323',4]]);
  const partial=await seed(july,[['-48201',0]],'one');
  const namedInArchive=(await financeView(db,owner.id)).categories.find(c=>c.name==='Еда вне дома'&&!c.parentId);
  assert.ok(namedInArchive,'frozen named-scope control must have a genuine owned category');
  const namedIndex=ids.length;ids.push(namedInArchive.id);
  const historicBase=await seed(oct,[['-33332',namedIndex],['-833',1]]);
  const historicTarget=await seed(nov,[['-51117',namedIndex],['-19783',2]]);
  const w=await financeView(db,owner.id);
  return {generation:w.generation,ids,base,target,zero,a,b,partial,historicBase,historicTarget};
 });
 const config:Config={profile:'finance',pool:pg.finance,environment:'test',baseURL:origin,origin,authSecret:token(),wrappingKey:randomBytes(32),
  assistantProvider:warm};
 async function start(runtime:Runtime,p=warm,subject=owner,port=0){
  const app=await createServer({...config,assistantProvider:p,analyzerNextEmails:[subject.email]},runtime);apps.add(app);
  const target=await app.fastify.listen({host:address,port});
  assert.equal(new URL(target).hostname,address);
  return {target,post:(path:string,body:object,cookie='')=>post(target,path,body,cookie),
   close:async()=>{await app.close();apps.delete(app);}};
 }
 return {pg,owner,foreign,provider,warm,calendar,snapshot,start,outbound:()=>outbound};
}
async function post(target:string,path:string,body:object,cookie=''):Promise<Wire>{
 const request=await fetch(target+path,{method:'POST',signal:AbortSignal.timeout(10_000),redirect:'error',
  headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
 return {status:request.status,value:await request.json(),cookie:request.headers.getSetCookie().map(x=>x.split(';')[0]).join('; ')};
}
type Server=Awaited<ReturnType<Awaited<ReturnType<typeof setup>>['start']>>;
async function signIn(s:Server,p:Person){
 const r=await s.post('/auth/sign-in/email',{email:p.email,password:p.password});
 assert.equal(r.status,200,JSON.stringify(r.value));assert.ok(r.cookie);return r.cookie;
}
async function opening(s:Server,cookie:string,generation:string,text:string):Promise<Pin>{
 const chat=await s.post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);
 assert.equal(chat.status,200,JSON.stringify(chat.value));const row=obj(chat.value);
 assert.equal(typeof row.id,'string');assert.equal(typeof row.chatEpoch,'string');
 return {id:randomUUID(),chatId:row.id as string,chatEpoch:row.chatEpoch as string,generation,globalRevision:0,text};
}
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
 const sum=(period:Window,name?:string)=>declaration.filter(r=>r.day>=period.from&&r.day<=period.through&&(!name||name===r.name))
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
