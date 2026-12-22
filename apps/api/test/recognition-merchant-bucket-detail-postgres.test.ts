import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import {createServer as listener} from 'node:http';
import {test} from 'node:test';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import type {NextRecognitionPublicationReply} from '../src/analyzer-next-store.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {prepareRecognitionDraftOutput,recheckRecognitionDraftOutput} from '../src/analyzer-recognition-proposal-output.ts';
import {compileRecognitionSelectionAssignment,prepareRecognitionSelectionAssignment} from '../src/analyzer-recognition-proposal-operand.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {envelope,hashPassword,token} from '../src/crypto.ts';
import {readRecognitionOperationList,verifyRecognitionLedgerOutputChoicePublication,type RecognitionOperationListAnswer} from '../src/analyzer-recognition-ledger-operation-list.ts';
import {isRecognitionLedgerOutputChoiceSelector,type RecognitionLedgerOutputChoiceSelector} from '../src/analyzer-recognition-ledger-output-choice-c06.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {recognitionCalendarTrust} from '../src/analyzer-recognition-ledger-window.ts';
import {ownedLedgerStandaloneVersion} from '../src/analyzer-recognition-owned-choice.ts';
import {recognitionLedgerOutputChoice} from '../src/analyzer-recognition-read-contract.ts';
import {acceptAccount,commitFinance,editFinance,financeView,importEpoch,prepareFinance,previewFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import type {Config} from '../src/types.ts';
import {postgresFixture} from './postgres.ts';
import {explicitMerchantDetailLabel,inspectMerchantBucketDetail} from './recognition-merchant-bucket-detail-candidate.ts';
import {reopenPrivateMerchantRows,stagePrivateMerchantRows} from './recognition-merchant-bucket-private-replay.ts';
import {explicitPrivateMerchantReceiptClaims} from './recognition-merchant-bucket-private-replay-schema.ts';
import {yandexCatalogWithNameEvidence} from '../src/yandex-runtime.ts';
import {readCandidateDialogueHead} from './recognition-public-10a-candidate-head.ts';
import {isolatedSyntheticCreditPostgres,syntheticCreditProtectedState,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {seedSyntheticMetricStatementMonth} from './recognition-synthetic-purchase.ts';
import {syntheticCalendarLookupCount,syntheticRecognitionCalendar} from './recognition-synthetic-window-evidence.ts';

const connection=process.env.SECURITY_TEST_DATABASE_URL,zero='Учебный ноль',shop='Учебная лавка',neighbor='Учебная лавка на другом конце';
const detail=(label:string)=>'Покажи операции по магазину «'+label+'»';

test('explicit merchant bucket preflight accepts exactly one quoted caption (no inference from the aggregate)',()=>{
 assert.throws(()=>createRecognitionHttpTestRuntime(undefined,undefined,undefined,
  {writeProtectedLedgerViews:true,writeDepositExplanationView:true}),/TEST_CONFIGURATION_DENIED/u);
 assert.equal(explicitMerchantDetailLabel(detail(shop)),shop);
 assert.equal(explicitMerchantDetailLabel('Выведите операции по продавцу «Лавка.РФ»?'),'Лавка.РФ');
 for(const source of ['Покажи операции, из которых получился итог', 'Покажи операции первого магазина',detail(' Лавка'),
  detail('А» или «Б'),detail('Б')+' за ноябрь',detail('Б')+' и измени категорию',detail('А\u200dБ'),detail('u'.repeat(121))]){
  assert.equal(explicitMerchantDetailLabel(source),null);
 }
});

test('protected ledger views retain exact category share, merchant and total contributors across replay and reauthorization',
 {skip:connection?false:'Requires an isolated loopback PostgreSQL 18 boundary'},async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture();t.after(()=>pg.close());
 const password=token()+'!Aa',stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const owner='synthetic-d37-merchant-'+randomUUID(),outsider='synthetic-d37-outsider-'+randomUUID();
 const within=<T>(fn:Parameters<typeof withinSyntheticCreditActor<T>>[2])=>withinSyntheticCreditActor(pg,owner,fn);
 for(const user of [owner,outsider]){
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic category learner',$2,true,now(),now())",[user,user+'@example.test']);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-login',user,await hashPassword(password)]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[user]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[user]);
  await withinSyntheticCreditActor(pg,user,async db=>{await prepareFinance(db,user);await financeProfile(db,user,{timezone:'Europe/Moscow',followsDevice:false});});
 }
 let outbound=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('MODEL_OUTBOUND_FORBIDDEN');},
  {projectId:'test/signed-merchant-detail-preflight',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const authority=syntheticRecognitionCalendar(provider),key=randomBytes(32);
 const category=randomUUID(),emptyCategory=randomUUID(),categoryLabel=shop,emptyCategoryLabel='Учебная парковка';
 const data=await within(async db=>{
  for(const name of ['Учебный исходный счёт','Учебный пустой счёт']){
   const w=await financeView(db,owner);await acceptAccount(db,owner,importEpoch(w),{id:randomUUID(),bankId:'tbank',type:'bank_account',systemName:name});
  }
  const entry=(kind:'purchase'|'refund'|'transfer_in',merchantText:string,amountMinor:string,role:'expense'|'neutral'='expense')=>({kind,merchantText,amountMinor,role});
  const jan=await seedSyntheticMetricStatementMonth(db,owner,authority,'01','all',[
   entry('purchase',shop,'-120001'),entry('refund',shop,'25001'),entry('purchase',neighbor,'-90000'),
   entry('transfer_in',shop,'7000','neutral'),entry('purchase',zero,'-5000'),entry('refund',zero,'5000'),
  ]);
  const w=await financeView(db,owner),actionId=randomUUID();
  await previewFinance(db,owner,{actionId,generation:w.generation,revision:w.revision,intent:{kind:'components',id:jan.transactionId,
   parts:[{type:'other',role:'expense',amountMinor:'-100000'},{type:'other',role:'neutral',amountMinor:'-20001'}]}});
  await commitFinance(db,owner,{actionId});
  await db.query("INSERT INTO finance.category(user_id,id,name,role) VALUES($1,$2,$3,'expense'),($1,$4,$5,'expense')",
   [owner,category,categoryLabel,emptyCategory,emptyCategoryLabel]);
  const updated=await financeView(db,owner);
  await editFinance(db,owner,{actionId:randomUUID(),generation:updated.generation,revision:updated.revision,
   intent:{kind:'operation',id:jan.transactionIds[2]!,patch:{role:'expense',categoryId:category,subcategoryId:null}}});
  const mar=await seedSyntheticMetricStatementMonth(db,owner,authority,'03','one',[entry('purchase',shop,'-9900')]);
  const may=await seedSyntheticMetricStatementMonth(db,owner,authority,'05','all',[
   entry('purchase','Лавка Ёж','-2300'),entry('purchase','Лавка Еж','-4700'),
  ]);
  return {jan,mar,may,generation:w.generation,accounts:w.accounts.map(a=>a.id)};
 });
 let ownerApp:Awaited<ReturnType<typeof createServer>>|undefined,foreignApp:Awaited<ReturnType<typeof createServer>>|undefined;
 const bind=async(pick:()=>typeof ownerApp)=>{
  const socket=listener((req,res)=>{const a=pick();if(a)a.fastify.routing(req,res);else{res.statusCode=503;res.end();}});
  await new Promise<void>((ok,bad)=>{socket.once('error',bad);socket.listen(0,'127.0.0.1',ok);});
  t.after(()=>new Promise<void>((ok,bad)=>socket.close(e=>e?bad(e):ok())));
  const address=socket.address();assert.ok(address&&typeof address==='object'&&address.address==='127.0.0.1');
  return `http://127.0.0.1:${address.port}`;
 };
 const api=await bind(()=>ownerApp),foreignApi=await bind(()=>foreignApp);
 const cfg:Config={profile:'finance',pool:pg.finance,baseURL:api,origin:api,authSecret:token(),wrappingKey:key,environment:'test',
  assistantProvider:provider,analyzerNextEmails:[owner+'@example.test']};
 ownerApp=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,undefined,rows=>{
  const id=rows[0]?.requestId;if(id)stages.set(id,rows);
 }));
 foreignApp=await createServer({...cfg,origin:foreignApi,baseURL:foreignApi,analyzerNextEmails:[outsider+'@example.test']},createRecognitionHttpTestRuntime());
 t.after(async()=>{await Promise.all([ownerApp!.close(),foreignApp!.close()]);});
 await Promise.all([ownerApp.fastify.ready(),foreignApp.fastify.ready()]);
 function post(target:string,path:string,body:unknown,cookie=''){return fetch(target+path,{method:'POST',redirect:'error',
  headers:{origin:target,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});}
 async function auth(target:string,id:string){
  const reply=await post(target,'/auth/sign-in/email',{email:id+'@example.test',password});assert.equal(reply.status,200);
  const cookie=reply.headers.getSetCookie().map(s=>s.split(';',1)[0]).join('; ');
  const {rows}=await pg.owner.query<{id:string}>('SELECT id FROM identity.auth_session WHERE user_id=$1',[id]);
  assert.ok(cookie&&rows.length===1);return {cookie,session:{ownerId:id,sessionId:rows[0]!.id}};
 }
 const mine=await auth(api,owner),foreign=await auth(foreignApi,outsider);
 const finance=await syntheticCreditProtectedState(pg,'browser-neutral-context');
 async function fresh(text:string){
  const reply=await post(api,'/finance/analyzer-chat',{id:randomUUID(),create:true},mine.cookie);assert.equal(reply.status,200);
  const chat=await reply.json() as {id:string;chatEpoch:string};
  return {id:randomUUID(),chatId:chat.id,chatEpoch:chat.chatEpoch,generation:data.generation,globalRevision:0,text};
 }
 type Body=Awaited<ReturnType<typeof fresh>>;
 async function run(body:Body){
  const res=await post(api,'/finance/analyzer-task',body,mine.cookie);
  const reply=await res.json() as NextRecognitionPublicationReply;
  assert.equal(res.status,200,JSON.stringify(reply));assert.equal(reply.id,body.id);assert.equal(reply.result.understandingCalls,0);return reply;
 }
 const original=await fresh('Расходы за январь 2024 года');
 const initial=await run(original);assert.equal(initial.result.status,'ok');assert.equal(initial.answer.analysis?.sum,'164999');
 const child={...original,id:randomUUID(),text:'А теперь по магазинам?'};
 const response=await run(child);assert.equal(response.result.status,'ok');assert.ok(response.answer.merchantGroups);
 assert.deepEqual(response.answer.merchantGroups.groups,[{label:neighbor,amountMinor:'90000'},{label:shop,amountMinor:'74999'}]);
 const journal=stages.get(child.id);assert.ok(journal&&isDeliveredRecognitionHttpStages(journal));
 assert.ok(journal.some(s=>s.stage==='compiled_plan'&&s.planDigest===response.result.planDigest));
 const scope={ownerId:owner,chatId:child.chatId,chatEpoch:child.chatEpoch,generation:child.generation};
 const pin=await within(db=>readCandidateDialogueHead(db,scope));assert.ok(pin&&pin.head===child.id);
 const fixture={scope,provider,key,session:mine.session,within};
 const journalDigest=async()=>recognitionDigest((await pg.owner.query(`SELECT
    ARRAY(SELECT id FROM finance.analyzer_task_request WHERE user_id=$1 ORDER BY id) AS requests,
    ARRAY(SELECT id FROM finance.analyzer_message WHERE user_id=$1 ORDER BY id) AS messages,
    ARRAY(SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 ORDER BY chat_id) AS heads`,[owner])).rows);
 const untouched=await journalDigest();
 const vaultKey=randomBytes(32),firstVault=envelope(vaultKey),storage=await mkdtemp(join(tmpdir(),'cn-merchant-private-d38-'));
 t.after(()=>rm(storage,{recursive:true,force:true}));
 const file=join(storage,'receipt.envelope.json');
 const issued=await stagePrivateMerchantRows(fixture,pin,detail(shop),firstVault);assert.ok(issued);
 await writeFile(file,issued,{encoding:'utf8',mode:0o600,flag:'wx'});
 const privateClaims=explicitPrivateMerchantReceiptClaims(JSON.parse(firstVault.open(issued)));assert.ok(privateClaims);
 assert.equal(Object.keys(privateClaims).length,8);
 assert.ok(!JSON.stringify(privateClaims).includes(shop));
 for (const id of [owner,child.id,child.chatId,pin.mac,...data.accounts,...data.jan.files,...data.jan.transactionIds])
  assert.ok(!JSON.stringify(privateClaims).includes(id));
 // Only encrypted bytes leave issuance. A fresh decoder and DB reader have
 // no stored Answer object or in-process grant to reuse on reload.
 const load=()=>readFile(file,'utf8');
 const reopen=async(text=detail(shop),sameScope=fixture)=>reopenPrivateMerchantRows({...sameScope},pin,text,await load(),envelope(Buffer.from(vaultKey)));
 const privateRows=await reopen();
 assert.deepEqual(privateRows,{version:'cashneuro-private-merchant-bucket-rows/1',status:'verified_current_only',metric:'expenses',unit:'RUB',
  from:'2024-01-01',through:'2024-01-31',merchantCaption:shop,totalMinor:'74999',
  rows:[{day:'2024-01-15',contributionMinor:'-25001'},{day:'2024-01-15',contributionMinor:'100000'}]});
 const liveHistory=await post(api,'/finance/analyzer-state',{chatId:child.chatId},mine.cookie);assert.equal(liveHistory.status,200);
 const liveBook=await liveHistory.json(),active=liveBook.chats.find((c:{id:string})=>c.id===child.chatId)?.messages.find((m:{id:string})=>m.id===child.id);
 assert.equal(active?.recognitionDisplay?.kind,'current_verified');assert.deepEqual(active?.answer,response.answer);
 assert.ok(!Object.hasOwn(active?.answer??{},'merchantBucketRows'));
 assert.deepEqual(await reopen(),privateRows);
 assert.equal(await reopen(detail(shop)+'!'),null,'receipt never accepts even a different whole request');
 assert.equal(await reopen(detail(shop),{...fixture,session:foreign.session}),null);
 assert.equal(await reopen(detail(shop),{...fixture,scope:{...scope,chatEpoch:randomUUID()}}),null);
 assert.equal(await reopenPrivateMerchantRows(fixture,pin,detail(shop),issued,envelope(randomBytes(32))),null);
 assert.equal(await reopenPrivateMerchantRows(fixture,pin,detail(shop),JSON.stringify(privateClaims),envelope(vaultKey)),null);
 assert.equal(await journalDigest(),untouched);
 let reread=0;
 const candidate=await inspectMerchantBucketDetail(fixture,pin,detail(shop),async()=>{reread++;});
 assert.deepEqual(candidate,{version:'cashneuro-merchant-bucket-detail-preflight/1',metric:'expenses',unit:'RUB',from:'2024-01-01',through:'2024-01-31',
  label:shop,totalMinor:'74999',rows:[{day:'2024-01-15',contributionMinor:'-25001'},{day:'2024-01-15',contributionMinor:'100000'}]});
 assert.equal(reread,1);
 for(const id of [owner,outsider,original.id,child.id,child.chatId,child.chatEpoch,scope.generation,pin.mac,...data.accounts,...data.jan.files,...data.jan.transactionIds])
  assert.ok(!JSON.stringify(candidate).includes(id));
 for(const text of [detail('Учебная'),detail(shop.toLowerCase()),detail(zero),'Покажи операции, из которых получился итог'])
  assert.equal(await inspectMerchantBucketDetail(fixture,pin,text),null);
 assert.equal(await inspectMerchantBucketDetail({...fixture,session:foreign.session},pin,detail(shop)),null);
 assert.equal(await inspectMerchantBucketDetail({...fixture,scope:{...scope,chatId:randomUUID()}},pin,detail(shop)),null);
 const withdrawn=await inspectMerchantBucketDetail(fixture,pin,detail(shop),async()=>{authority.forget(data.jan.emptyFile);});
 assert.equal(withdrawn,null);assert.equal(await inspectMerchantBucketDetail(fixture,pin,detail(shop)),null);
 assert.equal(await reopen(),null,'a durable ticket must not replay withdrawn or incomplete source');
 const state=await post(api,'/finance/analyzer-state',{chatId:child.chatId},mine.cookie);assert.equal(state.status,200);
 const current=await state.json();assert.ok(!JSON.stringify(current).includes('74999'));
 const staleEntry=current.chats.find((c:{id:string})=>c.id===child.chatId)?.messages.find((m:{id:string})=>m.id===child.id);
 assert.equal(staleEntry?.recognitionDisplay?.kind,'historical_unavailable');
 assert.deepEqual(Object.keys(staleEntry?.answer??{}).sort(),['mode','registryVersion','text']);
 assert.equal((await post(api,'/finance/analyzer-task',child,mine.cookie)).status,409);
 assert.equal(await journalDigest(),untouched);
 assert.equal((await post(foreignApi,'/finance/analyzer-state',{chatId:child.chatId},foreign.cookie)).status,404);
 assert.equal((await post(api,'/finance/analyzer-answer-rows',{answerId:child.id,offset:0},mine.cookie)).status,404);
 // Restore the artificial source proof, then inspect independent partial and
 // colliding populations. Neither a name nor a shown partial sum is authority.
 await within(db=>authority.record(db,owner,scope.generation,data.jan.seeds));
 const partial=await fresh('Покажи расходы по магазинам за март 2024 года');
 const part=await run(partial);assert.equal(part.result.status,'partial');assert.equal(part.answer.merchantGroups?.sourceCoverage,'unverified');
 const partialScope={ownerId:owner,chatId:partial.chatId,chatEpoch:partial.chatEpoch,generation:partial.generation};
 const partialPin=await within(db=>readCandidateDialogueHead(db,partialScope));assert.ok(partialPin);
 assert.equal(await inspectMerchantBucketDetail({...fixture,scope:partialScope},partialPin,detail(shop)),null);
 const collision=await run(await fresh('Покажи расходы по магазинам за май 2024 года'));
 assert.equal(collision.result.status,'unavailable');assert.equal(collision.answer.merchantGroups,undefined);
 const publicAttempt=await run({...child,id:randomUUID(),text:detail(shop)});
 assert.equal(publicAttempt.result.planDigest,null);assert.equal(publicAttempt.answer.result,undefined);
 assert.ok(!Object.hasOwn(publicAttempt.answer,'merchantBucketDetail')&&!Object.hasOwn(publicAttempt.answer,'operationList'));
 assert.equal(await inspectMerchantBucketDetail(fixture,pin,detail(shop)),null,'prior head is no longer active');
 assert.equal(await reopen(),null,'a durable ticket must not reopen an inactive previously authorized head');
 const standalone=await fresh('Покажи расходы по магазинам за январь 2024 года');
 assert.equal((await run(standalone)).result.status,'ok');
 const soloScope={ownerId:owner,chatId:standalone.chatId,chatEpoch:standalone.chatEpoch,generation:standalone.generation};
 const soloPin=await within(db=>readCandidateDialogueHead(db,soloScope));assert.ok(soloPin);
 const solo={...fixture,scope:soloScope};assert.deepEqual(await inspectMerchantBucketDetail(solo,soloPin,detail(shop)),candidate);
 // Independent live control: switch only this separate loopback test app
 // to the existing owned-list opt-in, not an actual merchant detail writer.
 const choiceApp=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeOwnedChoiceClarification:true}));
 t.after(()=>choiceApp.close());await choiceApp.fastify.ready();
 const ordinaryApp=ownerApp;ownerApp=choiceApp;
 const listText='Покажи список операций по расходам за январь 2024 года';
 const ordinaryList=await fresh(listText),listReply=await run(ordinaryList);
 assert.equal(listReply.result.status,'ok');
 const plainAnswer=listReply.answer as RecognitionOperationListAnswer;
 assert.equal(plainAnswer.operationList?.version,'cashneuro-recognition-operation-list/1');
 assert.equal(plainAnswer.operationList.rows.length,5,'old list is the whole scoped period, not the two selected merchant contributions');
 const afterNarrowing=await run(await fresh(listText+' по магазину «'+shop+'»'));
 assert.equal(afterNarrowing.result.planDigest,null);assert.ok(!Object.hasOwn(afterNarrowing.answer,'operationList'));
 const listScope={ownerId:owner,chatId:ordinaryList.chatId,chatEpoch:ordinaryList.chatEpoch,generation:ordinaryList.generation};
 await within(async db=>{
  const h=await readCandidateDialogueHead(db,listScope);assert.ok(h&&h.head===ordinaryList.id);
  const reader=recognitionPublicationReader(listScope,key,recognitionCalendarTrust(provider),undefined,undefined,false,false,false,undefined,undefined,false,undefined,true);
  const r=await reader.readPublicationHead(db,h);assert.ok(r&&await reader.ownedChoiceDisclosureCurrent(db,r));
  assert.deepEqual(r.stored.reply,listReply);
  const record=r.stored.ownedChoice;assert.ok(record?.version===ownedLedgerStandaloneVersion&&record.draft.version===recognitionLedgerOutputChoice);
  const {selector,accountsDigest}=record.draft;
  const line=(await db.query<{transactions:string[];statementFiles:string[]}>(`SELECT
   ARRAY(SELECT transaction_id FROM finance.analyzer_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS transactions,
   ARRAY(SELECT file_id FROM finance.analyzer_statement_dependency WHERE (user_id,message_id)=($1,$2) ORDER BY 1) AS "statementFiles"`,[owner,ordinaryList.id])).rows[0]!;
  const lineage={...line,windows:r.stored.ledgerWindows};
  // This is the bare C10 projection after the real signed reader has
  // authenticated the publication envelope's current identity stamps.
  const {generation,revision,computedAt,...bare}=r.stored.reply.answer;
  assert.equal(generation,listScope.generation);assert.equal(revision,r.expected.dataRevision);assert.equal(computedAt,r.recordedAt);
  const valid=(staged=r.stored.staged,answer=bare,selection=selector)=>
   verifyRecognitionLedgerOutputChoicePublication(staged,answer,r.recordedBasis,selection,'rows',lineage,accountsDigest);
  assert.equal(valid(),true);
  // Read-only candidate operand: start with an actual, current HTTP/SQL C10
  // list. This does not claim that the proposal HTTP route is installed.
  const draftBasis={...r.recordedBasis,checkpointHead:h.head,checkpointMac:h.mac,asOf:(await db.query('SELECT clock_timestamp() AS t')).rows[0].t.toISOString()};
  const text='Задай комментарий «Моя заметка» для операций из последнего списка',id=randomUUID();
  const frame={requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(draftBasis)};
  const b=()=>recognitionWorkBudget(performance.now()+5000);
  const source=issueRecognitionCatalogSource(frame,text,await yandexCatalogWithNameEvidence(db,owner),b());assert.ok(source.status==='issued');
  const plan=await compileRecognitionSelectionAssignment(source.source,draftBasis,b());assert.ok(plan);
  const protectedCounts=()=>db.query(`SELECT w.revision::text,(SELECT count(*)::text FROM finance.action a WHERE a.user_id=w.user_id) AS actions,
   (SELECT count(*)::text FROM finance.transaction t WHERE t.user_id=w.user_id) AS transactions,
   (SELECT count(*)::text FROM finance.analyzer_message m WHERE m.user_id=w.user_id) AS messages FROM finance.workspace w WHERE w.user_id=$1`,[owner]).then(v=>v.rows);
  const initial=await protectedCounts(),draft=await prepareRecognitionSelectionAssignment(db,reader,plan,source.source,b());
  assert.ok(draft);assert.equal(draft.mode,'draft_only');assert.equal(draft.requiresConfirmation,true);assert.ok(!Object.hasOwn(draft,'actionId'));
  assert.equal(draft.proposal.sourceAnswerId,h.head);assert.equal(draft.proposal.intent.kind,'bulk_operations');
  assert.deepEqual(draft.proposal.intent.operationIds,line.transactions);assert.equal(line.transactions.length,5);
  assert.deepEqual(draft.proposal.intent.patch,{comment:'Моя заметка'});assert.deepEqual(await protectedCounts(),initial);
  const combined=`Для операций из последнего ответа задай категорию «${categoryLabel}» и комментарий «Мои, проверенные покупки».`;
  const nextFrame={...frame,requestId:randomUUID(),sourceDigest:recognitionDigest(combined)};
  const openSource=async()=>{
   const candidate=issueRecognitionCatalogSource(nextFrame,combined,await yandexCatalogWithNameEvidence(db,owner),b());assert.ok(candidate.status==='issued');
   const bound=await compileRecognitionSelectionAssignment(candidate.source,draftBasis,b());assert.ok(bound);return {source:candidate.source,plan:bound};
  };
  const next=await openSource(),combinedDraft=await prepareRecognitionSelectionAssignment(db,reader,next.plan,next.source,b());assert.ok(combinedDraft);
  assert.deepEqual(combinedDraft.proposal.intent.patch,{categoryId:category,subcategoryId:null,comment:'Мои, проверенные покупки'});
  const prepared=await prepareRecognitionDraftOutput(db,reader,next.plan,next.source,b());assert.ok(prepared);
  assert.deepEqual(prepared.display.fields,[{label:'Категория',value:categoryLabel},{label:'Комментарий',value:'Мои, проверенные покупки'}]);
  for(const payload of [prepared.placeholder,prepared.record])assert.ok(!JSON.stringify(payload).includes(categoryLabel)&&!JSON.stringify(payload).includes('проверенные покупки'));
  for(const payload of [prepared.placeholder,prepared.display,prepared.record])assert.ok(!Object.hasOwn(payload,'actionId')&&!Object.hasOwn(payload,'intent')&&!Object.hasOwn(payload,'proposal'));
  assert.equal(await withinSyntheticCreditActor(pg,outsider,foreignDb=>prepareRecognitionDraftOutput(foreignDb,reader,next.plan,next.source,b())),null);
  retireRecognitionExtractionSource(next.source);
  const again=await openSource();assert.deepEqual(await recheckRecognitionDraftOutput(db,reader,again.plan,again.source,structuredClone(prepared.record),b()),prepared.display);
  assert.equal(await recheckRecognitionDraftOutput(db,reader,again.plan,again.source,{...prepared.record,version:'other-purpose'},b()),null);
  authority.forget(data.jan.emptyFile);
  try{const reopened=await recheckRecognitionDraftOutput(db,reader,again.plan,again.source,prepared.record,b()).catch((e:unknown)=>{
   if(!(e instanceof Error)||!('code' in e)||e.code!=='AI_STATE_CHANGED')throw e;return null;});assert.equal(reopened,null);}
  finally{await authority.record(db,owner,listScope.generation,data.jan.seeds);retireRecognitionExtractionSource(again.source);}
  assert.deepEqual(await protectedCounts(),initial);
  retireRecognitionExtractionSource(source.source);assert.equal(await prepareRecognitionSelectionAssignment(db,reader,plan,source.source,b()),null);
  const narrowed={...selector,merchant:shop} as RecognitionLedgerOutputChoiceSelector;
  assert.equal(isRecognitionLedgerOutputChoiceSelector(narrowed),false);
  assert.equal(await readRecognitionOperationList({basis:r.recordedBasis,
   within:async()=>assert.fail('rejected selector must not read financial rows'),readExactLedgerCalendar:async()=>assert.fail('rejected selector must not read certificates')},
   narrowed,accountsDigest,()=>true,recognitionWorkBudget(performance.now()+5000)),null);
  assert.equal(valid(r.stored.staged,bare,narrowed),false);
  const adapted=structuredClone(r.stored.staged),fact=adapted.execution?.outputs[0]?.outputs[0]?.fact;
  assert.ok(fact?.quality==='exact');
  const q=readCapability.parse({name:'query_finances',grouping:'none',comparison:'none',metric:'expenses',
   filter:{from:'2024-01-01',through:'2024-01-31',merchant:shop,merchantExact:true}});
  Reflect.set(fact.provenance,'queryDigest',recognitionDigest(q));
  assert.equal(valid(adapted),false,'same rows under a distinct native query digest are not an old-signed approval');
  const extra={...bare,operationList:{...plainAnswer.operationList!,merchantCaption:shop}};
  assert.equal(valid(r.stored.staged,extra),false);
 });
 // Stock POST and fresh HTTP instance, initially under the existing local test-list profile.
 const httpDraft={...ordinaryList,id:randomUUID(),text:'Для всех операций из последнего списка задай комментарий «Проверено семьёй».'};
 const sourceHead=await within(db=>readCandidateDialogueHead(db,listScope));assert.ok(sourceHead);
 const beforeDraft=await pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[owner]);
 const made=await run(httpDraft);assert.equal(made.result.status,'ok');assert.equal(made.result.replayed,false);
 assert.equal(made.answer.text,'Черновик для операций из последнего списка: 5. Комментарий: «Проверено семьёй». Ничего не изменено.');
 assert.ok(!made.answer.proposal&&!Object.hasOwn(made.answer,'intent')&&!Object.hasOwn(made,'actionId'));
 const rr=(await pg.owner.query(`SELECT m.answer,m.action_id,(SELECT count(*)::int FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(m.user_id,m.id)) AS n
 FROM finance.analyzer_message m WHERE m.user_id=$1 AND m.id=$2`,[owner,httpDraft.id])).rows[0]!;
 assert.equal(rr.n,5);assert.equal(rr.action_id,null);assert.ok(!JSON.stringify(rr.answer).includes('семьёй'));
 const coldPreviewApp=await createServer(cfg,createRecognitionHttpTestRuntime(undefined,undefined,undefined,{writeOwnedChoiceClarification:true}));
 t.after(()=>coldPreviewApp.close());await coldPreviewApp.fastify.ready();ownerApp=coldPreviewApp;
 const again=await run(httpDraft);assert.equal(again.result.replayed,true);assert.equal(again.answer.text,made.answer.text);assert.equal(again.result.planDigest,made.result.planDigest);
 const statePreview=async()=>{const res=await post(api,'/finance/analyzer-state',{chatId:ordinaryList.chatId},mine.cookie);assert.equal(res.status,200);return await res.json() as {chats:{messages:{id:string;answer:{text:string;mode:string};actionId:null}[]}[]};};
 const exposed=(await statePreview()).chats.flatMap(c=>c.messages).find(m=>m.id===httpDraft.id);assert.equal(exposed?.answer.text,made.answer.text);assert.equal(exposed?.actionId,null);
 const wrong=await post(foreignApi,'/finance/analyzer-task',httpDraft,foreign.cookie);assert.ok([400,403,404,409].includes(wrong.status));assert.ok(!(await wrong.text()).includes('Проверено семьёй'));
 assert.deepEqual(await within(db=>readCandidateDialogueHead(db,listScope)),sourceHead);
 assert.deepEqual((await pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[owner])).rows,beforeDraft.rows);
 authority.forget(data.jan.emptyFile);
 try{
  const blocked=await post(api,'/finance/analyzer-task',httpDraft,mine.cookie);assert.equal(blocked.status,409);
  const hidden=(await statePreview()).chats.flatMap(c=>c.messages).find(m=>m.id===httpDraft.id);assert.equal(hidden?.answer.mode,'unavailable');
 }finally{await within(db=>authority.record(db,owner,listScope.generation,data.jan.seeds));}
 ownerApp=ordinaryApp;
 const protectedProfile=()=>createRecognitionHttpTestRuntime(undefined,async()=>{
  const action=beforePublish;beforePublish=undefined;await action?.();
 },undefined,{writeProtectedLedgerViews:true,writeOwnedChoiceClarification:true});
 let beforePublish:(()=>Promise<void>)|undefined;
 const protectedApp=await createServer(cfg,protectedProfile());t.after(()=>protectedApp.close());await protectedApp.fastify.ready();
 ownerApp=protectedApp;
 const groupedForProtection=await fresh('Покажи расходы по магазинам за январь 2024 года');
 assert.equal((await run(groupedForProtection)).result.status,'ok');
 const protectedSeller={...groupedForProtection,id:randomUUID(),text:detail(shop)};
 // The one catalog hit for this label is a category. The raw merchant group
 // above has the very same caption and a different 749.99 RUB contribution.
 const metadata=await within(db=>yandexCatalogWithNameEvidence(db,owner));
 assert.deepEqual(metadata.catalog.categories.filter(x=>x.name===shop).map(x=>x.id),[category]);
 assert.ok(metadata.exactNames.categories.has(category));
 assert.ok(![...metadata.catalog.accounts,...metadata.catalog.counterparties].some(x=>x.name===shop));
 const rawCorpus=await readFile(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-analytical-comparison.json',import.meta.url));
 assert.equal(createHash('sha256').update(rawCorpus).digest('hex'),'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f');
 const originals=(JSON.parse(rawCorpus.toString()).scenarios as {links:string[];variant:string;turns:{text:string}[]}[])
  .filter(c=>c.links.includes('A03-06')&&c.variant!=='conversational');
 assert.equal(originals.length,3);
 const withheld=await fresh(`Какую долю всех расходов занимает «${shop}» за январь 2024 года?`);
 const gaps=[withheld,...await Promise.all(originals.map(c=>fresh(c.turns[0]!.text)))];
 const beforeCorrection=await journalDigest(),beforeReads=syntheticCalendarLookupCount(provider);
 for(const g of gaps){
  const res=await post(api,'/finance/analyzer-task',g,mine.cookie);
  assert.equal(res.status,409);assert.deepEqual(await res.json(),{code:'ANALYZER_SHARE_NAME_ROLE_REQUIRED'});
  assert.equal((await pg.owner.query('SELECT 1 FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[owner,g.id])).rowCount,0);
 }
 assert.equal(await journalDigest(),beforeCorrection);assert.equal(syntheticCalendarLookupCount(provider),beforeReads);assert.equal(outbound,0);
 // A full explicit request in the same still-empty chat is independently
 // authorized. There is no C06 question, implicit default, or financial Ref.
 const protectedShare={...withheld,id:randomUUID(),text:withheld.text.replace('занимает «','занимает категория «')};

 const throughTotal=await fresh('Покажи расходы по магазинам за январь 2024 года');
 assert.equal((await run(throughTotal)).result.status,'ok');
 const protectedTotal={...throughTotal,id:randomUUID(),text:'Покажи операции, из которых получился итог'};
 const throughPlainTotal=await fresh('Расходы за январь 2024 года');
 assert.equal((await run(throughPlainTotal)).answer.analysis?.sum,'164999');
 const protectedPlainTotal={...throughPlainTotal,id:randomUUID(),text:'Выведите все операции, учтённые в итоге'};
 const openingChoice=await fresh('Покажи расходы за январь 2024 года');
 const openingAnswer=await run(openingChoice);
 assert.equal(openingAnswer.answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 assert.equal(openingAnswer.result.planDigest,null);
 const unconfirmedRegroup={...openingChoice,id:randomUUID(),text:'А теперь по магазинам?'};
 const incompleteChoice=await fresh('Покажи расходы за март 2024 года');
 assert.equal((await run(incompleteChoice)).answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 assert.equal((await post(api,'/finance/analyzer-task',{...incompleteChoice,id:randomUUID(),text:unconfirmedRegroup.text},mine.cookie)).status,409);
 const confirmed={...openingChoice,id:randomUUID(),text:'Общую сумму'};
 const sumAnswer=await run(confirmed);
 assert.equal(sumAnswer.result.status,'ok');assert.equal(sumAnswer.answer.analysis?.sum,'164999');
 const regroup={...unconfirmedRegroup,id:randomUUID()};
 const regroupAnswer=await run(regroup);
 assert.deepEqual(regroupAnswer.answer.merchantGroups?.groups,response.answer.merchantGroups?.groups);
 const fromChoice={...regroup,id:randomUUID(),text:protectedTotal.text};
 const openingListChoice=await fresh(openingChoice.text);
 assert.equal((await run(openingListChoice)).answer.notice?.code,'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED');
 const selectedList=await run({...openingListChoice,id:randomUUID(),text:'Список операций'});
 assert.equal((selectedList.answer as RecognitionOperationListAnswer).operationList?.rows.length,5);
 assert.equal((await post(api,'/finance/analyzer-task',{...openingListChoice,id:randomUUID(),text:regroup.text},mine.cookie)).status,409);
 const sellerAnswer=await run(protectedSeller),shareAnswer=await run(protectedShare),totalAnswer=await run(protectedTotal),
  plainTotalAnswer=await run(protectedPlainTotal),choiceTotalAnswer=await run(fromChoice);
 assert.deepEqual(sellerAnswer.answer.text.replace(/[\u00a0\u202f]/gu,' '),
  'Операции продавца «Учебная лавка» за 2024-01-01 – 2024-01-31.\nЧистые расходы: 749,99 ₽.\n2024-01-15: −250,01 ₽\n2024-01-15: 1 000,00 ₽');
 assert.match(shareAnswer.answer.text,/54,55%/u);
 assert.match(shareAnswer.answer.text.replace(/[\u00a0\u202f]/gu,' '),/Расходы по категории: 900,00 ₽. Все чистые расходы: 1 649,99 ₽/u);
 const [title,total,...rows]=totalAnswer.answer.text.replace(/[\u00a0\u202f]/gu,' ').split('\n');
 assert.equal(title,'Операции, учтённые в итоге за 2024-01-01 – 2024-01-31.');
 assert.equal(total,'Итого: 1 649,99 ₽.');
 assert.deepEqual(rows,['−250,01','−50,00','50,00','900,00','1 000,00'].map(amount=>`2024-01-15: ${amount} ₽`));
 assert.equal(plainTotalAnswer.answer.text,totalAnswer.answer.text);
 assert.equal(choiceTotalAnswer.answer.text,totalAnswer.answer.text);
 const zeroTotal=await fresh('Доходы за январь 2024 года');
 const zeroTotalAnswer=await run(zeroTotal);
 assert.equal(zeroTotalAnswer.result.status,'ok');assert.equal(zeroTotalAnswer.answer.analysis?.sum,'0');
 const emptyList=await run({...zeroTotal,id:randomUUID(),text:protectedTotal.text});
 assert.match(emptyList.answer.text,/Итого: 0,00 ₽\.\nВ подтверждённом периоде таких операций нет\./u);
 const partialTotal=await fresh('Расходы за март 2024 года');
 assert.equal((await run(partialTotal)).result.status,'partial');
 assert.equal((await post(api,'/finance/analyzer-task',{...partialTotal,id:randomUUID(),text:protectedTotal.text},mine.cookie)).status,409);
 const exactZero=await run(await fresh(protectedShare.text.replace(categoryLabel,emptyCategoryLabel)));
 assert.match(exactZero.answer.text,/0,00%/u);
 const rejected=await fresh(protectedShare.text.replace('январь','март'));
 assert.equal((await post(api,'/finance/analyzer-task',rejected,mine.cookie)).status,409);
 const byMerchantNameOnly=await fresh(detail(shop));
 assert.equal((await post(api,'/finance/analyzer-task',byMerchantNameOnly,mine.cookie)).status,409);
 async function view(body:Body){
  const reply=await post(api,'/finance/analyzer-state',{chatId:body.chatId},mine.cookie);assert.equal(reply.status,200);
  return (await reply.json()).chats.find((c:{id:string})=>c.id===body.chatId)?.messages.find((m:{id:string})=>m.id===body.id);
 }
 for(const [body,expected] of [[protectedSeller,sellerAnswer],[protectedShare,shareAnswer],
  [protectedTotal,totalAnswer],[protectedPlainTotal,plainTotalAnswer],[fromChoice,choiceTotalAnswer]] as const){
  assert.equal(expected.result.planDigest,null);
  assert.deepEqual(Object.keys(expected.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  const ledger=(await pg.owner.query(`SELECT r.receipt,m.answer FROM finance.assistant_run r JOIN finance.analyzer_message m
   ON (m.user_id,m.id)=(r.user_id,r.request_id) WHERE r.user_id=$1 AND r.request_id=$2`,[owner,body.id])).rows[0];
  assert.equal(ledger.answer.text,'Сохранённый просмотр финансовых данных.');
  assert.equal(ledger.receipt.result.staged.outcomes[0].output.version,'cashneuro-recognition-protected-ledger-view/1');
  assert.deepEqual(ledger.receipt.calls,[]);
  for(const id of [category,emptyCategory,...data.jan.files,...data.jan.transactionIds])
   assert.ok(!JSON.stringify(expected).includes(id));
  const repeat=await run(body);assert.equal(repeat.result.replayed,true);assert.deepEqual(repeat.answer,expected.answer);
  const shown=await view(body);assert.equal(shown?.recognitionDisplay.kind,'current_verified');assert.deepEqual(shown.answer,expected.answer);
  const foreignRequest=await post(foreignApi,'/finance/analyzer-task',body,foreign.cookie);
  assert.ok([403,404,409].includes(foreignRequest.status));assert.equal((await foreignRequest.json()).answer,undefined);
  assert.equal((await post(api,'/finance/analyzer-answer-rows',{answerId:body.id,offset:0},mine.cookie)).status,404);
 }
 ownerApp=ordinaryApp;
 assert.equal((await post(api,'/finance/analyzer-task',protectedShare,mine.cookie)).status,409);
 assert.equal((await view(protectedShare))?.recognitionDisplay.kind,'historical_unavailable');
 const restartedProfile=await createServer(cfg,protectedProfile());t.after(()=>restartedProfile.close());await restartedProfile.fastify.ready();
 ownerApp=restartedProfile;
 assert.deepEqual((await view(protectedSeller))?.answer,sellerAnswer.answer);
 assert.deepEqual((await run(protectedShare)).answer,shareAnswer.answer);
 assert.deepEqual((await view(protectedTotal))?.answer,totalAnswer.answer);
 assert.deepEqual((await view(protectedPlainTotal))?.answer,plainTotalAnswer.answer);
 assert.deepEqual((await view(fromChoice))?.answer,choiceTotalAnswer.answer);
 const interrupted=await fresh(protectedShare.text);
 beforePublish=async()=>authority.forget(data.jan.emptyFile);
 assert.equal((await post(api,'/finance/analyzer-task',interrupted,mine.cookie)).status,409);
 assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner,interrupted.id])).rowCount,0);
 for(const body of [protectedSeller,protectedShare,protectedTotal,protectedPlainTotal,fromChoice]){
  assert.equal((await post(api,'/finance/analyzer-task',body,mine.cookie)).status,409);
  assert.equal((await view(body))?.recognitionDisplay.kind,'historical_unavailable');
 }
 await within(db=>authority.record(db,owner,scope.generation,data.jan.seeds));
 assert.deepEqual((await view(protectedShare))?.answer,shareAnswer.answer);
 assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',[owner,openingChoice.id])).rowCount,1);
 assert.equal((await post(api,'/finance/analyzer-task',fromChoice,mine.cookie)).status,409);
 assert.equal((await view(fromChoice))?.recognitionDisplay.kind,'historical_unavailable');
 assert.equal((await pg.owner.query('DELETE FROM finance.analyzer_message WHERE (user_id,id)=($1,$2)',
  [owner,groupedForProtection.id])).rowCount,1);
 assert.equal((await post(api,'/finance/analyzer-task',protectedSeller,mine.cookie)).status,409);
 assert.equal((await view(protectedSeller))?.recognitionDisplay.kind,'historical_unavailable');
 ownerApp=ordinaryApp;
 const standaloneTicket=await stagePrivateMerchantRows(solo,soloPin,detail(shop),firstVault);assert.ok(standaloneTicket);
 const signOut=await post(api,'/auth/sign-out',{},mine.cookie);assert.equal(signOut.status,200);
 assert.equal(await reopenPrivateMerchantRows(solo,soloPin,detail(shop),standaloneTicket,envelope(vaultKey)),null);
 ownerApp=restartedProfile;
 assert.equal((await post(api,'/finance/analyzer-state',{chatId:protectedShare.chatId},mine.cookie)).status,401);

 assert.equal(await inspectMerchantBucketDetail(solo,soloPin,detail(shop)),null,'ended owner session never reopens a healthy signed report');
 for(const name of ['commerce.analyzer_request','commerce.ai_cost_reservation','commerce.analyzer_usage'])
  assert.equal((await pg.owner.query('SELECT 1 FROM '+name+' LIMIT 1')).rowCount,0);
 assert.equal(await syntheticCreditProtectedState(pg,'browser-neutral-context'),finance);assert.equal(outbound,0);
});
