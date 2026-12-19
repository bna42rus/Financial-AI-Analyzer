import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { financeView, prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { analyzerCycle } from '../src/analyzer.ts';
import { issueRecognitionCatalogSource } from '../src/analyzer-recognition-entity-source.ts';
import { retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { readCurrentRecognitionLoanScheduleViewLocked } from '../src/analyzer-recognition-loan-schedule-view-reader.ts';
import { prepareRecognitionLoanScheduleView } from '../src/analyzer-recognition-loan-schedule-view.ts';
import { recognitionPublicationReader } from '../src/analyzer-recognition-publication-reader.ts';
import { isRecognitionCheckpoint } from '../src/analyzer-recognition-read-contract.ts';
import { inspectRecognitionSavedViewStaging, recognitionSavedLoanViewPlaceholder } from '../src/analyzer-recognition-saved-view-receipt.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import { yandexCatalogWithNameEvidence } from '../src/yandex-runtime.ts';

// The native loan settles on the real authenticated HTTP route. The new
// test uses both an independent locked read and the actual C10 task route;
// no external model or live ledger data.
test('an authenticated native loan yields one transient chart only at its current signed parent',async()=>{
 const pg=await postgresFixture(),actor='signed-loan-view',email=actor+'@example.test',password='Signed loan synthetic password 91!';
 const origin='https://app.example.test',key=randomBytes(32);
 let server:Awaited<ReturnType<typeof createServer>>|undefined,readerServer:typeof server,calls=0;
 let beforeCommit:(()=>Promise<void>)|undefined;
 try{
  const {owner}=pg;
  await owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic section user',$2,true,now(),now())",[actor,email]);
  await owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  await owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-account',actor,await hashPassword(password)]);
  await owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":1000}')`,[actor]);
  await owner.query("INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor) SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',1000,anchor_at FROM commerce.access_cycle WHERE user_id=$1",[actor]);
  const db=await pg.finance.connect();let generation:string;
  try{
   await db.query('BEGIN');await prepareFinance(db,actor);generation=(await financeView(db,actor)).generation;
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
  const provider=createTestAssistantProvider(pg.finance,async()=>{calls++;throw Error('forbidden provider');},
   {projectId:'test/signed-loan-view',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'});
  const boot={profile:'finance' as const,pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:key,
   environment:'test' as const,assistantProvider:provider,analyzerNextEmails:[email]};
  server=await createServer(boot,createRecognitionHttpTestRuntime(undefined,async()=>{const lower=beforeCommit;beforeCommit=undefined;await lower?.();},undefined,{writeLoanScheduleView:true,writeLoanRateCadenceClarification:true}));
  readerServer=await createServer(boot,createRecognitionHttpTestRuntime());
  let cookie='';
  const call=(url:string,payload:Record<string,unknown>,target=server)=>target!.fastify.inject({method:'POST',url,remoteAddress:'192.0.2.121',payload,
   headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
  const login=await call('/auth/sign-in/email',{email,password});assert.equal(login.statusCode,200,login.body);
  cookie=login.cookies.map(c=>c.name+'='+c.value).join('; ');
  const profile=await call('/finance/assistant-profile',{timezone:'Europe/Moscow'});assert.equal(profile.statusCode,200,profile.body);
  const open=async()=>{const r=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(r.statusCode,200,r.body);
   return {chatId:r.json().id as string,chatEpoch:r.json().chatEpoch as string,generation,globalRevision:0};};
  const budget=()=>recognitionWorkBudget(performance.now()+5000,()=>performance.now());
  const chart='Покажи график платежей и процентов без пересчёта';
  const original='Рассчитай кредит: сумма кредита: 1200 рублей; ставка кредита: 12 процентов годовых; срок кредита: 2 месяца; тип платежей: дифференцированные';
  const row={...await open(),id:randomUUID(),text:original};
  const settled=await call('/finance/analyzer-task',row);assert.equal(settled.statusCode,200,settled.body);
  const answer=settled.json().answer;assert.equal(answer.calculation.kind,'loan');
  const scope={ownerId:actor,chatId:row.chatId,chatEpoch:row.chatEpoch,generation};
  const projectionTx=await pg.finance.connect();
  try{
   await projectionTx.query('BEGIN');
   await projectionTx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['analyzer-chat:'+actor+':'+row.chatId]);
   const workspace=await prepareFinance(projectionTx,actor);
   const pin=(await projectionTx.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[actor,row.chatId])).rows[0].conversation;
   assert.ok(isRecognitionCheckpoint(pin));
   const reader=recognitionPublicationReader(scope,key),prior=await reader.readPublicationHead(projectionTx,pin);
   assert.ok(prior);
   const cycle=await analyzerCycle(projectionTx,actor),now=(await projectionTx.query('SELECT clock_timestamp() AS ts')).rows[0].ts.toISOString();
   const global=(await projectionTx.query('SELECT snapshot FROM finance.analyzer_globals WHERE user_id=$1',[actor])).rows[0].snapshot;
   const epoch=(await projectionTx.query('SELECT epoch::text AS epoch FROM identity.security_state WHERE user_id=$1',[actor])).rows[0].epoch;
   const erasure=(await projectionTx.query('SELECT erasure_revision::text AS revision FROM finance.analyzer_chat WHERE user_id=$1 AND id=$2',[actor,row.chatId])).rows[0].revision;
   const basis=reader.recognitionBasis({expected:{checkpointMac:pin.mac,checkpointHead:pin.head,recognitionScopeVersion:1,
    erasureRevision:erasure,globalRevision:0,dataRevision:workspace.revision,accessRevision:epoch,timezone:'Europe/Moscow'},
    request:{recognition:{certificate:String(prior.recordedBasis.certificate)}},input:{now,global},anchorExact:cycle.anchorExact,periodExact:cycle.startExact},true);
   const names=await yandexCatalogWithNameEvidence(projectionTx,actor),requestId=randomUUID();
   const issue=(text=chart,b=basis,id=requestId)=>{
    const source=issueRecognitionCatalogSource({requestId:id,sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)},text,names,budget());
    assert.equal(source.status,'issued');return source.source;
   };
   const source=issue(),read=(s=source,b=basis,sk=key,actorScope=scope)=>
    readCurrentRecognitionLoanScheduleViewLocked(projectionTx,actorScope,sk,s,b,budget());
   const result=await read();assert.ok(result,'current signed loan candidate');
   assert.deepEqual(result.presentation.presentation,{format:'chart',detail:'normal'});
   assert.deepEqual(result.presentation.calculation,answer.calculation);
   assert.notEqual(result.presentation.calculation,prior.stored.reply.answer.calculation);
   assert.deepEqual(result.presentation.calculation?.kind==='loan' ? result.presentation.calculation.rows.map(r=>
    [r.month,r.openingMinor,r.principalMinor,r.paymentMinor,r.interestMinor,r.closingMinor]):[],[
     [1,'120000','60000','61200','1200','60000'],[2,'60000','60000','60600','600','0'],
   ]);
   assert.equal(result.receipt.parentPlanDigest,settled.json().result.planDigest);
   assert.deepEqual(Object.keys(result.receipt).sort(),['frame','parent','parentPlanDigest','version','view']);
   assert.deepEqual(inspectRecognitionSavedViewStaging({outcomes:[{id:'request',status:'view_ready',output:result.receipt}],
    execution:null,planDigest:null},source.frame),{status:'marked_view',receipt:result.receipt});
   assert.equal(await read(issue('Пересчитай график платежей и процентов')),null);
   assert.equal(await read(issue(chart,basis,row.id)),null,'no self-reference');
   assert.equal(await read(source,basis,randomBytes(32)),null,'parent signature required');
   assert.equal(await read(source,basis,key,{...scope,ownerId:'another-owner'}),null);
   const drifts:JsonObject[]=[{checkpointHead:randomUUID()},{checkpointMac:'a'.repeat(64)},{dataRevision:'999'},{accessRevision:'999'},
    {erasureRevision:'999'},{timezone:'UTC'},{globalSnapshotDigest:'1'.repeat(64)},{anchorAt:'foreign cycle'}];
   for(const patch of drifts){
    const drift={...basis,...patch};assert.equal(await read(issue(chart,drift),drift),null,JSON.stringify(patch));
   }
   for(const mutate of [
    (x:typeof prior)=>{Reflect.set(x.stored.staged.execution!.metrics,'materializations',1);},
    (x:typeof prior)=>{Reflect.set(x.stored.staged.outcomes[0]!.nodes![0]!,'requestedOutputs',['loan.interest']);},
    (x:typeof prior)=>{Reflect.set(x.stored.reply.answer,'calculation',{...answer.calculation,interestMinor:'1'});},
    // Both result copies agree, but its payment composition no longer reconciles.
    (x:typeof prior)=>{
     const out=x.stored.staged.execution!.outputs[0]!.outputs[0]!.fact;
     assert.equal(out.quality,'exact');
     const bad=structuredClone(answer.calculation);bad.rows[1].interestMinor='1';
     Reflect.set(out,'value',bad);Reflect.set(x.stored.reply.answer,'calculation',bad);
    },
   ]){
    const changed:typeof prior=structuredClone(prior);mutate(changed);
    assert.equal(prepareRecognitionLoanScheduleView(source,basis,pin,changed,budget()),null);
   }
   retireRecognitionExtractionSource(source);
   assert.equal(await read(),null);
   assert.equal((await projectionTx.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1',[actor])).rows[0].n,1);
   assert.equal((await projectionTx.query('SELECT count(*)::int AS n FROM finance.analyzer_task_request WHERE user_id=$1',[actor])).rows[0].n,1);
   await projectionTx.query('COMMIT');
  }catch(e){await projectionTx.query('ROLLBACK');throw e;}finally{projectionTx.release();}
  const version={...row,id:randomUUID(),text:chart};
  const shown=await call('/finance/analyzer-task',version);assert.equal(shown.statusCode,200,shown.body);
  const completed=shown.json();assert.deepEqual(completed.answer.presentation,{format:'chart',detail:'normal'});
  assert.deepEqual(completed.answer.calculation,answer.calculation);
  assert.deepEqual([completed.result.status,completed.result.planDigest,completed.result.understandingCalls,completed.result.historical],
   ['planless',null,0,false]);
  const saved=(await owner.query(`SELECT t.expected,m.answer,r.receipt FROM finance.analyzer_task_request t JOIN finance.analyzer_message m
   ON (m.user_id,m.id)=(t.user_id,t.id) JOIN finance.assistant_run r ON (r.user_id,r.request_id)=(t.user_id,t.id)
   WHERE t.user_id=$1 AND t.id=$2`,[actor,version.id])).rows[0];assert.ok(saved);
  assert.equal(saved.expected.loanScheduleView,'loan_payment_interest_chart');
  assert.equal(Object.hasOwn(saved.expected,'cashInspectionView'),false);
  assert.equal(saved.answer.text,recognitionSavedLoanViewPlaceholder);
  assert.deepEqual(Object.keys(saved.answer).sort(),['computedAt','generation','mode','registryVersion','revision','text']);
  assert.deepEqual(saved.receipt.result.reply.answer,saved.answer);
  const staged=saved.receipt.result.staged;
  assert.equal(staged.execution,null);assert.equal(staged.planDigest,null);assert.deepEqual(saved.receipt.calls,[]);
  assert.equal(staged.outcomes[0].output.parent.head,row.id);
  assert.equal(staged.outcomes[0].output.parentPlanDigest,settled.json().result.planDigest);
  assert.deepEqual(Object.keys(staged.outcomes[0].output).sort(),['frame','parent','parentPlanDigest','version','view']);
  for(const table of ['analyzer_dependency','analyzer_statement_dependency'])
   assert.equal((await owner.query('SELECT count(*)::int AS n FROM finance.'+table+' WHERE user_id=$1 AND message_id=$2',[actor,version.id])).rows[0].n,0);
  const replay=await call('/finance/analyzer-task',version,readerServer);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,completed.answer);
  const showState=async()=>{
   const state=await call('/finance/analyzer-state',{chatId:row.chatId},readerServer);assert.equal(state.statusCode,200,state.body);
   return state.json().chats.find((c:{id:string})=>c.id===row.chatId)?.messages.find((m:{id:string})=>m.id===version.id);
  };
  assert.deepEqual((await showState()).answer,completed.answer);
  const repeat=await call('/finance/analyzer-task',{...version,id:randomUUID()});
  assert.equal(repeat.statusCode,409,repeat.body);
  const noParent=await call('/finance/analyzer-task',{...await open(),id:randomUUID(),text:chart});
  assert.equal(noParent.statusCode,409,noParent.body);
  const noWriterChat=await open();
  const nativeBefore=await call('/finance/analyzer-task',{...noWriterChat,id:randomUUID(),text:original},readerServer);
  assert.equal(nativeBefore.statusCode,200,nativeBefore.body);
  const withWriterDisabled=await call('/finance/analyzer-task',{...noWriterChat,id:randomUUID(),text:chart},readerServer);
  assert.equal(withWriterDisabled.statusCode,200,withWriterDisabled.body);
  assert.equal(Object.hasOwn(withWriterDisabled.json().answer,'calculation'),false);
  // A new native turn replaces chart authority; no backwards chart replay or transcript disclosure.
  const next=await call('/finance/analyzer-task',{...row,id:randomUUID(),text:original});
  assert.equal(next.statusCode,200,next.body);
  const stale=await call('/finance/analyzer-task',version,readerServer);assert.equal(stale.statusCode,409,stale.body);
  assert.equal((await showState()).recognitionDisplay.kind,'historical_unavailable');
  assert.equal(Object.hasOwn((await showState()).answer,'calculation'),false);
  // A state change between resolution and C10 settlement cannot expose rows or move the head.
  const interrupted={...row,id:randomUUID(),text:chart};
  beforeCommit=async()=>{await owner.query('UPDATE finance.analyzer_chat SET erasure_revision=erasure_revision+1 WHERE user_id=$1 AND id=$2',[actor,row.chatId]);};
  const lost=await call('/finance/analyzer-task',interrupted);
  assert.equal(lost.statusCode,409,lost.body);
  assert.doesNotMatch(lost.body,/61200|60600|paymentMinor|interestMinor/u);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
   [actor,interrupted.id])).rows[0].n,0);
  assert.equal((await owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
   [actor,row.chatId])).rows[0].conversation.head,next.json().id);
  // A real C06 question -> explicit confirmed annual rate -> read-only chart.
  const gap={...await open(),id:randomUUID(),text:'Кредит 12000 рублей под 20% на 1 год, аннуитетный платёж.'};
  const asked=await call('/finance/analyzer-task',gap);assert.equal(asked.statusCode,200,asked.body);
  assert.equal(asked.json().answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED');
  assert.match(asked.json().answer.text,/20% — за год или за месяц/u);
  for(const text of ['Покажи график платежей и процентов','Ставка кредита: 20% в месяц','Ставка кредита: 21% годовых']){
   const refused=await call('/finance/analyzer-task',{...gap,id:randomUUID(),text});
   assert.equal(refused.statusCode,409,refused.body);assert.match(refused.body,/ANALYZER_CLARIFICATION_ANSWER_INCOMPATIBLE/u);
  }
  const exact={...gap,id:randomUUID(),text:'Ставка кредита: 20,00% годовых'};
  const confirmed=await call('/finance/analyzer-task',exact);assert.equal(confirmed.statusCode,200,confirmed.body);
  const c06loan=confirmed.json();
  assert.equal(c06loan.answer.calculation.input.annualRatePercent,'20');
  assert.equal(c06loan.answer.calculation.rows.length,12);assert.equal(c06loan.answer.calculation.rows[0].interestMinor,'20000');
  const resolvedChart={...gap,id:randomUUID(),text:'Покажи график платежей и процентов'};
  const resolved=await call('/finance/analyzer-task',resolvedChart);
  assert.equal(resolved.statusCode,200,resolved.body);
  assert.deepEqual(resolved.json().answer.calculation,c06loan.answer.calculation);
  assert.deepEqual(resolved.json().answer.presentation,{format:'chart',detail:'normal'});
  assert.equal(resolved.json().result.planDigest,null);assert.equal(resolved.json().result.understandingCalls,0);
  const updatedChart=(await owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor,resolvedChart.id])).rows[0].receipt;
  assert.equal(updatedChart.result.reply.answer.text,recognitionSavedLoanViewPlaceholder);
  assert.equal(Object.hasOwn(updatedChart.result.reply.answer,'calculation'),false);
  assert.equal(updatedChart.result.staged.outcomes[0].output.parent.head,exact.id);
  assert.equal(updatedChart.result.staged.outcomes[0].output.parentPlanDigest,c06loan.result.planDigest);
  const sameChart=await call('/finance/analyzer-task',resolvedChart,readerServer);assert.equal(sameChart.statusCode,200,sameChart.body);
  assert.deepEqual(sameChart.json().answer,resolved.json().answer);
  const getChart=async()=>{
   const state=await call('/finance/analyzer-state',{chatId:gap.chatId},readerServer);assert.equal(state.statusCode,200,state.body);
   return state.json().chats.find((c:{id:string})=>c.id===gap.chatId)?.messages.find((m:{id:string})=>m.id===resolvedChart.id);
  };
  assert.deepEqual((await getChart()).answer,resolved.json().answer);
  // No fallback to a valid native row if its own C06 question can no longer be authenticated.
  await owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('SYNTHETIC_TAMPER'::text)) WHERE user_id=$1 AND id=$2",
    [actor,gap.id]);
  const staleCadence=await call('/finance/analyzer-task',resolvedChart,readerServer);
  assert.equal(staleCadence.statusCode,409,staleCadence.body);
  const redacted=await getChart();assert.equal(redacted.recognitionDisplay.kind,'historical_unavailable');
  assert.equal(Object.hasOwn(redacted.answer,'calculation'),false);
  // A10-04 one-row arithmetic boundary using supported role-bound wording.
  // This is a focused backend regression, not a run of the frozen dialogue.
  for(const [annualRate,interest,payment] of [['12','1000','101000'],['0','0','100000']] as const){
   const b={...await open(),id:randomUUID(),
    text:`Кредит 1000 рублей под ${annualRate}% на 1 месяц, дифференцированный платёж.`};
   let initial=await call('/finance/analyzer-task',b);
   assert.equal(initial.statusCode,200,initial.body);
   if(annualRate!=='0'){
    assert.equal(initial.json().answer.notice?.code,'ANALYZER_LOAN_RATE_CADENCE_REQUIRED',initial.body);
    initial=await call('/finance/analyzer-task',{...b,id:randomUUID(),text:'Ставка кредита: 12% годовых'});
    assert.equal(initial.statusCode,200,initial.body);
   }
   const calculation=initial.json().answer.calculation;
   assert.equal(calculation?.kind,'loan',initial.body);
   assert.deepEqual(calculation.rows,[{month:1,openingMinor:'100000',annualRateBps:Number(annualRate)*100,
    interestMinor:interest,principalMinor:'100000',paymentMinor:payment,extraMinor:'0',unusedExtraMinor:'0',closingMinor:'0'}]);
   const request={...b,id:randomUUID(),text:'Покажи график платежей и процентов'};
   const result=await call('/finance/analyzer-task',request);
   assert.equal(result.statusCode,200,result.body);
   const quoted=result.json();
   assert.deepEqual(quoted.answer.calculation,calculation);
   assert.deepEqual(quoted.answer.presentation,{format:'chart',detail:'normal'});
   assert.deepEqual([quoted.result.status,quoted.result.planDigest,quoted.result.understandingCalls,quoted.result.historical],
    ['planless',null,0,false]);
   const replay=await call('/finance/analyzer-task',request,readerServer);
   assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,quoted.answer);
   const state=await call('/finance/analyzer-state',{chatId:b.chatId},readerServer);assert.equal(state.statusCode,200,state.body);
   const m=state.json().chats.find((c:{id:string})=>c.id===b.chatId)?.messages.find((m:{id:string})=>m.id===request.id);
   assert.equal(m?.recognitionDisplay.kind,'current_verified');
   assert.deepEqual(m.answer,quoted.answer);
   const saved=(await owner.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,request.id])).rows[0];
   assert.equal(saved.answer.text,recognitionSavedLoanViewPlaceholder);
   assert.equal(Object.hasOwn(saved.answer,'calculation'),false);
  }
  assert.equal(calls,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.analyzer_usage WHERE user_id=$1',[actor])).rows[0].n,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 }finally{await Promise.all([server?.close(),readerServer?.close()]);await pg.close();}
});
