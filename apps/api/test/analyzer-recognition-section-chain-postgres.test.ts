import { strict as assert } from 'node:assert';
import { randomBytes, randomUUID } from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import test from 'node:test';
import { createTestAssistantProvider } from '../src/analyzer-assistant-provider.ts';
import { createRecognitionHttpTestRuntime } from '../src/analyzer-recognition-engine.ts';
import type { RecognitionHttpStageObservation } from '../src/analyzer-recognition-engine.ts';
import {boundAmountOutsideDomain} from '../src/analyzer-recognition-execute.ts';
import { hashPassword, token } from '../src/crypto.ts';
import { financeView, prepareFinance } from '../src/finance.ts';
import { createServer } from '../src/server.ts';
import { postgresFixture } from './postgres.ts';
import { beginLocalRecognitionHttpObservation } from './recognition-independent-http-evidence.ts';

// Loopback-only disposable PG18, test actor and an instrumented local route.
// A calculator-only compound request needs no statement or transaction fixture.
test('HTTP executes the frozen typed opening, edit and named report return; malformed or stale scopes fail closed',async t=>{
 const pg=await postgresFixture(),actor='section-chain',email=actor+'@example.test',password='Section receipt synthetic password 91!';
 const origin='https://app.example.test', stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 let server:Awaited<ReturnType<typeof createServer>>|undefined,readerServer:typeof server,calls=0;
 let beforeCommit:(()=>Promise<void>)|undefined;
 type PendingDrift=Readonly<{id:string;field:'request'|'expected'|'input'|'anchorExact'|'periodExact'}>&{observed:number};
 let drift:PendingDrift|undefined;
 try{
  const {owner}=pg;
  // Fault injection at the runtime client's read boundary only. The database,
  // authenticated endpoint, signed receipts and immutable claim trigger stay
  // real. Never mutate an actual claim or turn off a database protection.
  const probedClients=new WeakSet<object>();
  pg.finance.on('acquire',client=>{
   if(probedClients.has(client))return;
   probedClients.add(client);
   const query=client.query;
   Reflect.set(client,'query',(...args:unknown[])=>{
    const active=drift,stmt=args[0],parameters=args[1];
    const result=Reflect.apply(query,client,args);
    if(!active||typeof stmt!=='string'||!stmt.includes('AS "leaseActive" FROM finance.analyzer_task_request')||
     !Array.isArray(parameters)||parameters[0]!==actor||parameters[1]!==active.id)return result;
    return Promise.resolve(result).then(res=>{
     const row=res.rows[0];
     assert.equal(row.state,'pending');assert.equal(row.leaseActive,true);
     assert.equal(row.expected.sectionChainRestore,'cashneuro-recognition-section-chain-restore/1');
     active.observed++;
     const changed=active.field==='request'?{...row.request,body:{...row.request.body,text:'Синтетическое расхождение'}}:
      active.field==='expected'?{...row.expected,checkpointMac:'f'.repeat(64)}:
      active.field==='input'?{...row.input,timezone:'UTC'}:'2001-02-03 04:05:06.987654+00';
     return {...res,rows:[{...row,[active.field]:changed},...res.rows.slice(1)]};
    });
   });
  });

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
   {projectId:'test/section-reference',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'1'});
  const boot={profile:'finance' as const,pool:pg.finance,baseURL:'https://api.example.test',origin,authSecret:token(),wrappingKey:randomBytes(32),
   environment:'test' as const,assistantProvider:provider,analyzerNextEmails:[email]};
  server=await createServer(boot,createRecognitionHttpTestRuntime(undefined,async()=>{const fn=beforeCommit;beforeCommit=undefined;await fn?.();},rows=>{
    if(rows.length)stages.set(rows[0]!.requestId,rows);
   },{writeSectionChainEdit:true,writeSectionChainRestore:true}));
  readerServer=await createServer(boot,createRecognitionHttpTestRuntime());
  let cookie='';
  const call=(url:string,payload:Record<string,unknown>,target=server,remoteAddress='192.0.2.121')=>target!.fastify.inject({method:'POST',url,remoteAddress,payload,
   headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})}});
  const login=await call('/auth/sign-in/email',{email,password});assert.equal(login.statusCode,200,login.body);
  cookie=login.cookies.map(c=>c.name+'='+c.value).join('; ');
  const profile=await call('/finance/assistant-profile',{timezone:'Europe/Moscow'});assert.equal(profile.statusCode,200,profile.body);
  const open=async()=>{const r=await call('/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(r.statusCode,200,r.body);
   return {chatId:r.json().id as string,chatEpoch:r.json().chatEpoch as string,generation,globalRevision:0};};
  const file=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/empty-advanced-dialogues.json',import.meta.url));
  assert.equal(createHash('sha256').update(file).digest('hex'),'2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb');
  const scenario=parseAcceptanceFixture(file.toString()).scenarios.find(s=>s.id==='typed-dependent-graph')!;
  const text=scenario.turns[0]!.text, initial={...await open(),id:randomUUID(),text};
  const observe=await beginLocalRecognitionHttpObservation(owner,actor,initial);
  const first=await call('/finance/analyzer-task',initial);assert.equal(first.statusCode,200,first.body);
  const reply=first.json();assert.equal(reply.result.status,'ok',first.body);assert.equal(reply.result.understandingCalls,0);
  assert.equal(reply.answer.report.sections.length,3);assert.equal(reply.answer.proposal,undefined);
  assert.deepEqual(reply.answer.report.sections.map((s:{calculation:{kind:string}})=>s.calculation.kind),['deposit','savings_schedule','percentage']);
  assert.equal(reply.answer.report.sections[1].calculation.input.initialRubles,'100000');
  assert.equal(reply.answer.report.sections[2].calculation.input.baseRubles,'102000');
  assert.equal(reply.answer.report.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'1020000');
  const actual=await observe(first,stages.get(initial.id));assert.equal(actual.financialAfterHash,actual.financialBeforeHash);
  assert.deepEqual(actual.evidence.execution?.metrics,{invocations:3,materializations:2});
  assert.deepEqual(actual.evidence.plan?.bindings.map(b=>[b.producer,b.output,b.consumer,b.path]),[
    ['t1','deposit.ending','t2',['inputs','savings.initialCapital']],['t2','savings_schedule.ending','t3',['inputs','scenario.base']]]);
  assert.equal(actual.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const replay=await call('/finance/analyzer-task',initial);assert.equal(replay.statusCode,200,replay.body);
  assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,reply.answer);
  for(const wrong of [
   'В разделе 2: сумма вклада 200000 рублей','В разделе 1: итог вклада 200000 рублей',
   'В разделе 1: сумма вклада 200000 долларов','В разделе 1: сумма вклада 200000 рублей и ставка 12% годовых',
   'В разделе 1: ставка вклада 12%','В разделе 1: сумма вклада 100000 рублей',
  ]){
   const b={...initial,id:randomUUID(),text:wrong};
   const denied=await call('/finance/analyzer-task',b);assert.equal(denied.statusCode,409,denied.body);
   assert.equal((await owner.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,b.id])).rows[0].n,0);
  }
  const editing={...initial,id:randomUUID(),text:scenario.turns[1]!.text};
  const observeEdit=await beginLocalRecognitionHttpObservation(owner,actor,editing);
  const editResponse=await call('/finance/analyzer-task',editing);assert.equal(editResponse.statusCode,200,editResponse.body);
  const edited=editResponse.json();assert.equal(edited.result.status,'ok');assert.equal(edited.result.understandingCalls,0);
  const [ed,es,ep]=edited.answer.report.sections.map((x:{calculation:Record<string,unknown>})=>x.calculation);
  assert.deepEqual(ed.input,{...reply.answer.report.sections[0].calculation.input,principalRubles:'200000'});
  assert.deepEqual(es.input,{...reply.answer.report.sections[1].calculation.input,initialRubles:'200000'});
  assert.deepEqual(ep.input,{...reply.answer.report.sections[2].calculation.input,baseRubles:'202000'});
  assert.equal(ep.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'2020000');
  assert.equal(edited.answer.proposal,undefined);
  const editEvidence=await observeEdit(editResponse,stages.get(editing.id));
  assert.equal(editEvidence.financialBeforeHash,editEvidence.financialAfterHash);
  assert.deepEqual(editEvidence.evidence.execution?.metrics,{invocations:3,materializations:2});
  assert.equal(editEvidence.evidence.stageJournal.localRouteTrace?.dispatches,0);
  for(const edge of editEvidence.evidence.plan!.bindings){
   const parent=edge.proof.parent as {head:string;version:string;mac:string};
   assert.equal(parent.version,'cashneuro-recognition-checkpoint/1');assert.equal(parent.head,initial.id);assert.match(parent.mac,/^[a-f0-9]{64}$/u);
   assert.equal(edge.proof.parentPlanDigest,reply.result.planDigest);
   assert.equal(edge.proof.sourceDigest,createHash('sha256').update(JSON.stringify(editing.text)).digest('hex'));
  }
  const editReplay=await call('/finance/analyzer-task',editing);assert.equal(editReplay.statusCode,200,editReplay.body);
  assert.equal(editReplay.json().result.replayed,true);assert.deepEqual(editReplay.json().answer,edited.answer);
  const deniedRepeat=await call('/finance/analyzer-task',{...editing,id:randomUUID(),text:'В разделе 1: сумма вклада 300000 долларов'});
  assert.equal(deniedRepeat.statusCode,409,deniedRepeat.body);
  const other=await open();
  const foreign=await call('/finance/analyzer-task',{...other,id:randomUUID(),text:editing.text});
  assert.equal(foreign.statusCode,409,foreign.body);
  // The documented tN alias names one signed report, never a step ID.
  const labelRow=(await owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor,editing.id])).rows[0].receipt;
  const label=labelRow.result.sectionReportLabel;
  assert.deepEqual(Object.keys(label).sort(),['authorizedBy','label','origin','originPlanDigest','version']);
  assert.equal(label.label,'t1');assert.equal(label.authorizedBy,editing.id);
  assert.equal(label.origin.head,initial.id);assert.equal(label.originPlanDigest,reply.result.planDigest);
  assert.equal(Object.hasOwn(edited.answer,'sectionReportLabel'),false);
  for(const text of ['Вернись к отчёту t2','Вернись к отчёту t9']){
   const wrong=await call('/finance/analyzer-task',{...editing,id:randomUUID(),text});
   assert.equal(wrong.statusCode,409,wrong.body);
  }
  const activeForReturn=(await owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[actor,initial.chatId])).rows[0].conversation.head;
  assert.equal(activeForReturn,editing.id);
  const returning={...initial,id:randomUUID(),text:scenario.turns[2]!.text};
  await t.test('t3 refuses any drift in the same leased claim before C10 publication',async()=>{
   for(const field of ['request','expected','input','anchorExact','periodExact'] as const){
    const probe:PendingDrift={id:returning.id,field,observed:0};
    beforeCommit=async()=>{drift=probe;};
    const denied=await call('/finance/analyzer-task',returning).finally(()=>{drift=undefined;});
    assert.equal(probe.observed,1,field+' was not compared in the final guarded transaction');
    assert.equal(denied.statusCode,409,field);assert.equal(denied.json().code,'AI_STATE_CHANGED',field);
    assert.doesNotMatch(denied.body,/1020000|Синтетическое расхождение/u);
    assert.equal(stages.has(returning.id),false);
    assert.equal((await owner.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',
     [actor,returning.id])).rows[0].n,0);
    const child=(await owner.query('SELECT state,reply FROM finance.analyzer_task_request WHERE user_id=$1 AND id=$2',
     [actor,returning.id])).rows[0];
    assert.deepEqual(child,{state:'pending',reply:null});
    const receipt=(await owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',
     [actor,returning.id])).rows[0]?.receipt;
    assert.equal(receipt?.result,undefined);assert.equal(receipt?.conversation,undefined);
    assert.equal((await owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',
     [actor,returning.chatId])).rows[0].conversation.head,editing.id);
   }
  });
  // The target did not move: the same unchanged claim can be retried once.
  const observeReturn=await beginLocalRecognitionHttpObservation(owner,actor,returning);
  const restoredResponse=await call('/finance/analyzer-task',returning);
  assert.equal(restoredResponse.statusCode,200,restoredResponse.body);
  const restored=restoredResponse.json();assert.equal(restored.result.status,'ok');assert.equal(restored.result.understandingCalls,0);
  assert.equal(restored.result.replayed,false,'an uncommitted attempt is not a replay');
  assert.deepEqual(restored.answer.report,reply.answer.report);assert.equal(restored.answer.proposal,undefined);
  // The committed archive itself is unchanged. Check physical Answer
  // assertions at their original paths; compare its old-workflow numerical
  // oracle against the independently observed exact C09 fact, not fabricated
  // legacy result.outcome metadata and not a modified acceptance fixture.
  for(const [i,response] of [reply,edited,restored].entries()){
   const checks=scenario.turns[i]!.checks.filter(c=>c.path.startsWith('answer.'));
   assert.deepEqual(evaluateChecks(response,checks),[],`frozen Answer assertions t${i+1}`);
  }
  const evidenceReturn=await observeReturn(restoredResponse,stages.get(returning.id));
  assert.equal(evidenceReturn.financialBeforeHash,evidenceReturn.financialAfterHash);
  assert.deepEqual(evidenceReturn.evidence.execution?.metrics,{invocations:3,materializations:2});
  for(const [i,observed] of [actual,editEvidence,evidenceReturn].entries()){
   const oracle=scenario.turns[i]!.checks.find(c=>c.id==='dependent-value');assert.ok(oracle);
   assert.equal(oracle.path,'result.outcome.sections.2.result.metrics.1.value');
   assert.equal(oracle.op,'eq');
   const fact=observed.evidence.execution?.outputs.find(x=>x.id==='t3')?.outputs[0]?.fact;
   assert.equal(fact?.quality,'exact');
   const native=fact.value as {metrics:{value:string;metricId:string}[]};
   assert.equal(native.metrics[1]?.metricId,'share');assert.equal(native.metrics[1]?.value,oracle.value);
  }
  assert.equal(evidenceReturn.evidence.stageJournal.localRouteTrace?.dispatches,0);
  for(const edge of evidenceReturn.evidence.plan!.bindings){
   assert.deepEqual(edge.proof.label,label);
   assert.equal(edge.proof.sourceDigest,createHash('sha256').update(JSON.stringify(returning.text)).digest('hex'));
  }
  const returnReplay=await call('/finance/analyzer-task',returning,readerServer);
  assert.equal(returnReplay.statusCode,200,returnReplay.body);assert.equal(returnReplay.json().result.replayed,true);
  assert.deepEqual(returnReplay.json().answer,restored.answer);
  // The return remains current, but undermining its exact signed origin
  // denies both replay and transcript. It cannot fall back to stored money.
  const sourceAnswer=(await owner.query('SELECT answer FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,initial.id])).rows[0].answer;
  await owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('SYNTHETIC_TAMPER'::text)) WHERE user_id=$1 AND id=$2",
    [actor,initial.id]);
  try{
   const broken=await call('/finance/analyzer-task',returning,readerServer);
   assert.equal(broken.statusCode,409,broken.body);assert.doesNotMatch(broken.body,/1020000|SYNTHETIC_TAMPER/u);
   const screen=await call('/finance/analyzer-state',{chatId:initial.chatId},readerServer);assert.equal(screen.statusCode,200,screen.body);
   const message=screen.json().chats.find((c:{id:string})=>c.id===initial.chatId)?.messages.find((m:{id:string})=>m.id===returning.id);
   assert.equal(message?.recognitionDisplay.kind,'historical_unavailable');assert.equal(message?.answer.report,undefined);
  }finally{await owner.query('UPDATE finance.analyzer_message SET answer=$3 WHERE user_id=$1 AND id=$2',[actor,initial.id,JSON.stringify(sourceAnswer)]);}
  const supersededEdit=await call('/finance/analyzer-task',editing,readerServer);assert.equal(supersededEdit.statusCode,409,supersededEdit.body);
  const repeatReturn=await call('/finance/analyzer-task',{...returning,id:randomUUID()});assert.equal(repeatReturn.statusCode,409,repeatReturn.body);
  const unnamed=await call('/finance/analyzer-task',{...await open(),id:randomUUID(),text:returning.text});
  assert.equal(unnamed.statusCode,409,unnamed.body);
  for(const [request,chat] of [[text.replace('раздела 1','раздела 3'),await open()],
   [text.replace('(итог накоплений)','(итог вклада)'),await open()],
   [text.slice(text.indexOf('Процент от суммы')),initial]] as const){
   const r=await call('/finance/analyzer-task',{...chat,id:randomUUID(),text:request});assert.equal(r.statusCode,200,r.body);
   assert.equal(r.json().result.planDigest,null,request);assert.equal(r.json().result.understandingCalls,0);
  }
  // A correct amount that exceeds the next calculator's input cap doesn't
  // invalidate the valid producer or a sibling with a different source.
  const raw={...await open(),id:randomUUID(),text:text.replace('100000 рублей','10000000000000 рублей')};
  const guarded=await call('/finance/analyzer-task',raw);assert.equal(guarded.statusCode,409);
  assert.equal(guarded.json().code,'ANALYZER_SOURCE_TEXT_UNAVAILABLE','unbroken number still triggers the existing requisites guard');
  const limitInput={...raw,id:randomUUID(),
   text:text.replace('100000 рублей','10000 миллиардов рублей')+' Процент от суммы: сумма из раздела 1 (итог вклада), процент 2%.'};
  const observeLimit=await beginLocalRecognitionHttpObservation(owner,actor,limitInput);
  const limit=await call('/finance/analyzer-task',limitInput);assert.equal(limit.statusCode,200,limit.body);
  const independent=limit.json();assert.equal(independent.result.status,'partial',limit.body);
  assert.equal(independent.result.understandingCalls,0);assert.equal(independent.answer.proposal,undefined);
  assert.equal(independent.answer.report.sections.length,4);
  const [deposit,savings,percent,sibling]=independent.answer.report.sections;
  assert.equal(deposit.calculation.endingMinor,'1000000000000000');
  assert.equal(savings.calculation.metrics.find((m:{label:string})=>m.label==='Итог накоплений')?.value,'1000000000200000');
  assert.equal(percent.calculation,undefined);
  assert.match(percent.error.text,/превышает допустимый предел/u);
  assert.equal(sibling.calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'20000000000000');
  const actualLimit=await observeLimit(limit,stages.get(limitInput.id));
  assert.equal(actualLimit.financialAfterHash,actualLimit.financialBeforeHash);
  assert.deepEqual(actualLimit.evidence.execution?.metrics,{invocations:3,materializations:2});
  assert.deepEqual(actualLimit.evidence.execution?.nodeStates,[['t1','ok'],['t2','ok'],['t3',boundAmountOutsideDomain],['t4','ok']]);
  assert.equal(actualLimit.evidence.stageJournal.localRouteTrace?.dispatches,0);
  const boundary=await call('/finance/analyzer-task',{...await open(),id:randomUUID(),text:limitInput.text.replace('2000 рублей','0 рублей')});
  assert.equal(boundary.statusCode,200,boundary.body);
  const boundaryResult=boundary.json();assert.equal(boundaryResult.result.status,'ok');assert.equal(boundaryResult.result.understandingCalls,0);
  assert.equal(boundaryResult.answer.report.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'100000000000000');
  const cloned={...await open(),id:randomUUID(),text};
  const clonedHead=await call('/finance/analyzer-task',cloned);
  assert.equal(clonedHead.statusCode,200,clonedHead.body);
  const scopeRealization={...cloned,id:randomUUID(),text:'В разделе 1: срок вклада 2 месяца'};
  const term=await call('/finance/analyzer-task',scopeRealization);
  assert.equal(term.statusCode,200,term.body);
  const termSections=term.json().answer.report.sections;
  assert.equal(termSections[0].calculation.input.months,2);
  assert.deepEqual(termSections[1].calculation.input,reply.answer.report.sections[1].calculation.input);
  assert.deepEqual(termSections[2].calculation.input,reply.answer.report.sections[2].calculation.input);

  const safeDefault={...await open(),id:randomUUID(),text};
  assert.equal((await call('/finance/analyzer-task',safeDefault,readerServer)).statusCode,200);
  const disabled=await call('/finance/analyzer-task',{...safeDefault,id:randomUUID(),text:editing.text},readerServer);
  assert.equal(disabled.statusCode,200,disabled.body);
  assert.equal(disabled.json().result.planDigest,null);assert.equal(disabled.json().answer.report,undefined);

  await t.test('native loan results bind savings and percentage without losing an independent descendant',async()=>{
   const head='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 12% годовых; срок кредита: 1 месяц; тип платежей: дифференцированные';
   const capital='График накоплений: начальная сумма из раздела 1 (проценты по кредиту), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей';
   const percent='Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%';
   const independent='Процент от суммы: сумма из раздела 1 (тело кредита), процент 2%';
   const text=[head,capital,percent,independent].join('. ')+'.';
   const input={...await open(),id:randomUUID(),text};
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,input);
   const actual=await call('/finance/analyzer-task',input);
   assert.equal(actual.statusCode,200,actual.body);const r=actual.json();
   assert.equal(r.result.status,'ok',actual.body);assert.equal(r.result.understandingCalls,0);assert.equal(r.answer.proposal,undefined);
   const [loan,savings,dependent,sibling]=r.answer.report.sections;
   assert.equal(loan.calculation.kind,'loan');assert.equal(loan.calculation.interestMinor,'12000');
   assert.equal(savings.calculation.input.initialRubles,'120');assert.equal(dependent.calculation.input.baseRubles,'2120');
   const share=(section:{calculation:{metrics:{metricId:string;value:string}[]}})=>section.calculation.metrics.find(m=>m.metricId==='share')?.value;
   assert.equal(share(dependent),'21200');assert.equal(share(sibling),'24000');
   const proof=await observe(actual,stages.get(input.id));
   assert.deepEqual(proof.evidence.plan?.bindings.map(b=>[b.producer,b.output,b.consumer,b.path]),[
    ['t1','loan.interest','t2',['inputs','savings.initialCapital']],['t2','savings_schedule.ending','t3',['inputs','scenario.base']],
    ['t1','loan.principal','t4',['inputs','scenario.base']],
   ]);
   assert.equal(proof.evidence.stageJournal.localRouteTrace?.dispatches,0);
   assert.equal(proof.financialAfterHash,proof.financialBeforeHash);
   // The unchanged stored receipt carries no provider or financial-row authority.
   const receipt=(await owner.query('SELECT receipt FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2',[actor,input.id])).rows[0].receipt;
   assert.deepEqual(receipt.calls,[]);assert.ok(receipt.conversation.publication.mac);
   assert.deepEqual(receipt.result.staged.execution.metrics,{invocations:4,materializations:3});
   assert.equal(receipt.result.ledgerWindows,undefined);
   const replay=await call('/finance/analyzer-task',input,readerServer);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,r.answer);
   const display=await call('/finance/analyzer-state',{chatId:input.chatId},readerServer);assert.equal(display.statusCode,200,display.body);
   const message=display.json().chats.find((c:{id:string})=>c.id===input.chatId)?.messages.find((m:{id:string})=>m.id===input.id);
   assert.equal(message?.recognitionDisplay.kind,'current_verified');assert.deepEqual(message?.answer.report,r.answer.report);
   for(const unsupported of [text.replace('тело кредита','ежемесячный платёж'),text.replace('12% годовых','12%'),text+' Используй остаток на счёте.']){
    const declined=await call('/finance/analyzer-task',{...await open(),id:randomUUID(),text:unsupported},readerServer);
    assert.equal(declined.statusCode,200,declined.body);assert.equal(declined.json().result.planDigest,null,unsupported);
    assert.equal(declined.json().answer.report,undefined);assert.equal(declined.json().result.understandingCalls,0);
   }
   const huge={...await open(),id:randomUUID(),text:[head.replace('12000 рублей','10000 миллиардов рублей'),
    capital.replace('проценты по кредиту','общая сумма выплат'),percent,independent].join('. ')+'.'};
   const observeHuge=await beginLocalRecognitionHttpObservation(owner,actor,huge);
   const large=await call('/finance/analyzer-task',huge);assert.equal(large.statusCode,200,large.body);
   const partial=large.json();assert.equal(partial.result.status,'partial',large.body);
   assert.equal(partial.answer.report.sections[1].calculation,undefined);assert.match(partial.answer.report.sections[1].error.text,/превышает допустимый предел/u);
   assert.equal(partial.answer.report.sections[2].calculation,undefined);
   assert.equal(share(partial.answer.report.sections[3]),'20000000000000');
   const verified=await observeHuge(large,stages.get(huge.id));assert.equal(verified.financialAfterHash,verified.financialBeforeHash);
   assert.deepEqual(verified.evidence.execution?.metrics,{invocations:2,materializations:1});
   assert.deepEqual(verified.evidence.execution?.nodeStates,[['t1','ok'],['t2',boundAmountOutsideDomain],['t3','dependency_unavailable'],['t4','ok']]);
   assert.equal(verified.evidence.stageJournal.localRouteTrace?.dispatches,0);
  });

  await t.test('owned finite RUB scaling survives exact named transfers and a signed source-only rebind',async()=>{
   const graph=text.replace('100000 рублей','100,125 тыс. рублей').replace('1: 2000 рублей','1: 2,00050 тыс. рублей');
   const initial={...await open(),id:randomUUID(),text:graph};
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,initial);
   const opened=await call('/finance/analyzer-task',initial);
   assert.equal(opened.statusCode,200);const original=opened.json();assert.equal(original.result.status,'ok');
   const expected=[['t1','deposit.ending','t2',['inputs','savings.initialCapital']],['t2','savings_schedule.ending','t3',['inputs','scenario.base']]];
   type Calculation={input:{principalRubles?:string;initialRubles?:string;baseRubles?:string;additions?:readonly {month:number;amountRubles:string}[]};
     metrics:readonly {metricId:string;value:string}[]};
   const sections=(reply:{answer:{report:{sections:readonly {calculation:Calculation}[]}}})=>
     reply.answer.report.sections.map(s=>s.calculation) as [Calculation,Calculation,Calculation];
   const [dep,savings,percent]=sections(original);
   assert.equal(dep.input.principalRubles,'100125');assert.equal(savings.input.initialRubles,'100125');
   assert.deepEqual(savings.input.additions,[{month:1,amountRubles:'2000.5'}]);assert.equal(percent.input.baseRubles,'102125.5');
   assert.equal(percent.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'1021255');
   const opening=await observe(opened,stages.get(initial.id));assert.equal(opening.financialAfterHash,opening.financialBeforeHash);
   assert.deepEqual(opening.evidence.plan?.bindings.map(b=>[b.producer,b.output,b.consumer,b.path]),expected);
   const badEdit=(suffix:string)=>call('/finance/analyzer-task',{...initial,id:randomUUID(),text:'В разделе 1: сумма вклада '+suffix});
   for(const suffix of ['200 тысяч тыс. рублей','0,200000501 млн рублей','0,2 млн долларов','0,2 млн рублей в месяц']){
    const denied=await badEdit(suffix);assert.equal(denied.statusCode,409,suffix);assert.equal(denied.json().answer,undefined);
   }
   const child={...initial,id:randomUUID(),text:'В разделе 1: сумма вклада 0,2000005 млн руб.'};
   const observeEdit=await beginLocalRecognitionHttpObservation(owner,actor,child);
   const edit=await call('/finance/analyzer-task',child);assert.equal(edit.statusCode,200,edit.body);
   const result=edit.json();assert.equal(result.result.status,'ok');assert.equal(result.result.understandingCalls,0);
   const [cDep,cSavings,cPercent]=sections(result);
   assert.deepEqual(cDep.input,{...dep.input,principalRubles:'200000.5'});
   assert.deepEqual(cSavings.input,{...savings.input,initialRubles:'200000.5'});
   assert.equal(cPercent.input.baseRubles,'202001');
   assert.equal(cPercent.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'2020010');
   const proof=await observeEdit(edit,stages.get(child.id));assert.equal(proof.financialAfterHash,proof.financialBeforeHash);
   assert.deepEqual(proof.evidence.execution?.metrics,{invocations:3,materializations:2});
   assert.deepEqual(proof.evidence.plan?.bindings.map(b=>[b.producer,b.output,b.consumer,b.path]),expected);
   assert.ok(proof.evidence.plan?.bindings.every(b=>(b.proof.parent as {head:string}).head===initial.id));
   const replay=await call('/finance/analyzer-task',child,readerServer);assert.equal(replay.statusCode,200,replay.body);
   assert.equal(replay.json().result.replayed,true);assert.deepEqual(replay.json().answer,result.answer);
   const wrong=await call('/finance/analyzer-task',{...child,text:'В разделе 1: сумма вклада 0,3000005 млн руб.'});
   assert.equal(wrong.statusCode,409,wrong.body);assert.equal(wrong.json().answer,undefined);
  });

  await t.test('a downstream scalar edit keeps its named inputs and signed origin',async()=>{
   const initial={...await open(),id:randomUUID(),text};
   const root=await call('/finance/analyzer-task',initial);
   assert.equal(root.statusCode,200,root.body);
   for(const changed of ['В разделе 2: начальная сумма 200000 рублей','В разделе 3: исходная сумма 200000 рублей']){
    const denied=await call('/finance/analyzer-task',{...initial,id:randomUUID(),text:changed});
    assert.equal(denied.statusCode,409,denied.body);
   }
   const child={...initial,id:randomUUID(),text:'В разделе 3: процент 25%'};
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,child);
   const edited=await call('/finance/analyzer-task',child);
   assert.equal(edited.statusCode,200,edited.body);
   const report=edited.json().answer.report,original=root.json().answer.report;
   assert.deepEqual(report.sections.slice(0,2),original.sections.slice(0,2));
   const share=report.sections[2].calculation;
   assert.deepEqual(share.input,{kind:'percentage',baseRubles:'102000',percent:'25'});
   assert.equal(share.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'2550000');
   const evidence=await observe(edited,stages.get(child.id));
   assert.deepEqual(evidence.evidence.execution?.metrics,{invocations:3,materializations:2});
   assert.equal(evidence.financialBeforeHash,evidence.financialAfterHash);
   const replay=await call('/finance/analyzer-task',child,readerServer);
   assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,edited.json().answer);
   const next={...initial,id:randomUUID(),text:'В разделе 1: сумма вклада 200000 рублей'};
   const again=await call('/finance/analyzer-task',next);
   assert.equal(again.statusCode,200,again.body);
   const againReport=again.json().answer.report;
   assert.equal(againReport.sections[0].calculation.input.principalRubles,'200000');
   assert.deepEqual(againReport.sections[2].calculation.input,{kind:'percentage',baseRubles:'202000',percent:'25'});
   assert.equal(againReport.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'5050000');
   const cold=await call('/finance/analyzer-task',next,readerServer);
   assert.equal(cold.statusCode,200,cold.body);
   assert.deepEqual(cold.json().answer,again.json().answer);
   const returnBody={...initial,id:randomUUID(),text:'Вернись к отчёту t1'};
   const restored=await call('/finance/analyzer-task',returnBody);
   assert.equal(restored.statusCode,200,restored.body);
   assert.deepEqual(restored.json().answer.report,original);
   await owner.query('DELETE FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,child.id]);
   const revoked=await call('/finance/analyzer-task',returnBody,readerServer);
   assert.equal(revoked.statusCode,409,revoked.body);
   assert.equal(revoked.json().answer,undefined);
  });

  await t.test('a formula supplies an exact ruble result, with incompatible units kept out of the downstream calculation',async()=>{
   const suffix=text.slice(text.indexOf('График накоплений')).replace('итог вклада','результат формулы');
   for(const [expression,variable,status,expected] of [
    ['a*2','a (выданная сумма, рубли)=100000','ok','2020000'],
    ['a/3','a (сумма, рубли)=0,01','partial',null],
    ['-a/3','a (сумма, рубли)=0,01','partial',null],
    ['a/2','a (сумма, рубли)=0,01','partial',null],
    ['a','a (поток, рублей в месяц)=100000','partial',null],
   ] as const){
    const body={...await open(),id:randomUUID(),text:'Рассчитай формулу «Гипотеза»: '+expression+'; где '+variable+'. '+suffix};
    const observe=await beginLocalRecognitionHttpObservation(owner,actor,body);
    const response=await call('/finance/analyzer-task',body,server,'192.0.2.122');
    assert.equal(response.statusCode,200,response.body);
    const answer=response.json();
    assert.equal(answer.result.status,status);
    assert.equal(answer.result.understandingCalls,0);
    assert.equal(answer.answer.report.sections[0].calculation.kind,'financial_expression');
    const third=answer.answer.report.sections[2];
    if(expected!==null)assert.equal(third.calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,expected);
    else assert.equal(third.error.code,'UNAVAILABLE');
    const observed=await observe(response,stages.get(body.id));
    assert.equal(observed.financialAfterHash,observed.financialBeforeHash);
    assert.equal(observed.evidence.plan?.bindings[0]?.output,'financial_expression.formula_money');
    assert.equal(observed.evidence.execution?.metrics.materializations,expected===null?0:2);
    const replay=await call('/finance/analyzer-task',body,readerServer,'192.0.2.122');
    assert.equal(replay.statusCode,200,replay.body);
    assert.deepEqual(replay.json().answer,answer.answer);
   }
  });

  await t.test('exact signed monthly and percentage values stay in their own units on authorized replay',async()=>{
   const examples=[
    ['Рассчитай формулу «Поток»: a/2; где a (поток, рублей в месяц)=-246,90. '+
     'Рассчитай формулу «За период»: b*t; где b (поток, рублей в месяц)=из раздела 1 (результат формулы) | t (срок, месяцев)=2.',
     'financial_expression.formula_monthly_money','-123.45','-24690'],
    ['Рассчитай формулу «Доля»: a/b; где a (часть, число)=1 | b (целое, число)=8; результат в процентах. '+
     'Рассчитай формулу «Часть базы»: p*b; где p (доля, %)=из раздела 1 (результат формулы) | b (сумма, рубли)=100.',
     'financial_expression.formula_percentage','12.5','1250'],
   ] as const;
   for(const [graph,wire,expected,minor] of examples){
    const body={...await open(),id:randomUUID(),text:graph},observe=await beginLocalRecognitionHttpObservation(owner,actor,body);
    const reply=await call('/finance/analyzer-task',body,server,'192.0.2.122');
    assert.equal(reply.statusCode,200,reply.body);const r=reply.json();assert.equal(r.result.status,'ok');assert.equal(r.result.understandingCalls,0);
    const dst=r.answer.report.sections[1].calculation;assert.equal(dst.input.formulaVariables[0].value,expected);
    assert.equal(dst.metrics[0].value,minor);const c=await observe(reply,stages.get(body.id));
    assert.deepEqual(c.evidence.execution?.metrics,{invocations:2,materializations:1});assert.equal(c.evidence.plan?.bindings[0]?.output,wire);
    assert.equal(c.financialAfterHash,c.financialBeforeHash);
    const replay=await call('/finance/analyzer-task',body,readerServer,'192.0.2.122');assert.equal(replay.statusCode,200,replay.body);
    assert.deepEqual(replay.json().answer,r.answer);
   }
  });

  await t.test('bound formula variables and their downstream result survive signed replay',async()=>{
   const graph=text.slice(0,text.indexOf('График накоплений'))+
    'Рассчитай формулу «Поправка»: a-b+c; где a (капитал, рубли)=из раздела 1 (итог вклада) | '+
    'b (доход, рубли)=из раздела 1 (начисленные проценты) | c (поправка, рубли)=123,45. '+
    'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
   const address='192.0.2.122',body={...await open(),id:randomUUID(),text:graph};
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,body);
   const response=await call('/finance/analyzer-task',body,server,address);
   assert.equal(response.statusCode,200,response.body);
   const first=response.json(),sections=first.answer.report.sections;
   assert.equal(first.result.status,'ok');assert.equal(first.result.understandingCalls,0);
   assert.deepEqual(sections[1].calculation.input.formulaVariables.map((v:{value:string})=>v.value),['100000','0','123.45']);
   assert.equal(sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'1001235');
   const capture=await observe(response,stages.get(body.id));
   assert.equal(capture.financialBeforeHash,capture.financialAfterHash);
   assert.deepEqual(capture.evidence.execution?.metrics,{invocations:3,materializations:3});
   const revision={...body,id:randomUUID(),text:'В разделе 1: сумма вклада 200000 рублей'};
   const edited=await call('/finance/analyzer-task',revision,server,address);
   assert.equal(edited.statusCode,200,edited.body);
   const changed=edited.json().answer.report.sections;
   assert.deepEqual(changed[1].calculation.input.formulaVariables.map((v:{value:string})=>v.value),['200000','0','123.45']);
   assert.equal(changed[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'2001235');
   const replay=await call('/finance/analyzer-task',revision,readerServer,address);
   assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,edited.json().answer);
  });

  await t.test('the registered loan duration is materialized in months',async()=>{
   const graph='Рассчитай кредит: сумма кредита: 12000 рублей; ставка кредита: 0% годовых; срок кредита: 12 месяцев; тип платежей: аннуитет. '+
    'Рассчитай формулу «Месячный план»: a*t; где a (поток, рублей в месяц)=1000,25 | t (срок, месяцев)=из раздела 1 (срок кредита). '+
    'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
   const body={...await open(),id:randomUUID(),text:graph},observe=await beginLocalRecognitionHttpObservation(owner,actor,body);
   const reply=await call('/finance/analyzer-task',body,server,'192.0.2.122');
   assert.equal(reply.statusCode,200,reply.body);
   const result=reply.json();
   assert.equal(result.result.status,'ok');assert.equal(result.result.understandingCalls,0);
   const sections=result.answer.report.sections;
   assert.deepEqual(sections[1].calculation.input.formulaVariables[1],{key:'t',label:'срок',unit:'months',value:'12'});
   assert.equal(sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'120030');
   const capture=await observe(reply,stages.get(body.id));
   assert.equal(capture.financialBeforeHash,capture.financialAfterHash);
   assert.deepEqual(capture.evidence.execution?.metrics,{invocations:3,materializations:2});
   assert.equal(capture.evidence.plan?.bindings[0]?.output,'loan.months');
  });

  await t.test('a whole-month formula feeds a second formula and is preserved on signed replay',async()=>{
   const graph='Рассчитай формулу «Горизонт»: t/2; где t (срок, месяцев)=12. '+
    'Рассчитай формулу «Месячный план»: a*t; где a (поток, рублей в месяц)=1000,25 | t (срок, месяцев)=из раздела 1 (результат формулы). '+
    'Процент от суммы: сумма из раздела 2 (результат формулы), процент 10%.';
   const body={...await open(),id:randomUUID(),text:graph};
   const observe=await beginLocalRecognitionHttpObservation(owner,actor,body),address='192.0.2.122';
   const reply=await call('/finance/analyzer-task',body,server,address);
   assert.equal(reply.statusCode,200,reply.body);
   const result=reply.json();
   assert.equal(result.result.status,'ok');assert.equal(result.result.understandingCalls,0);
   assert.equal(result.answer.report.sections[1].calculation.input.formulaVariables[1].value,'6');
   assert.equal(result.answer.report.sections[2].calculation.metrics.find((m:{metricId:string})=>m.metricId==='share')?.value,'60015');
   const capture=await observe(reply,stages.get(body.id));
   assert.equal(capture.financialBeforeHash,capture.financialAfterHash);
   assert.deepEqual(capture.evidence.plan?.bindings.map(b=>b.output),['financial_expression.formula_months','financial_expression.formula_money']);
   const replay=await call('/finance/analyzer-task',body,readerServer,address);
   assert.equal(replay.statusCode,200,replay.body);
   assert.deepEqual(replay.json().answer,result.answer);
  });

  const raced={...await open(),id:randomUUID(),text};
  assert.equal((await call('/finance/analyzer-task',raced)).statusCode,200);
  beforeCommit=async()=>{await owner.query("UPDATE finance.analyzer_message SET answer=jsonb_set(answer,'{text}',to_jsonb('SYNTHETIC_TAMPER'::text)) WHERE user_id=$1 AND id=$2",[actor,raced.id]);};
  const delayed={...raced,id:randomUUID(),text:editing.text};
  const lost=await call('/finance/analyzer-task',delayed);assert.equal(lost.statusCode,409,lost.body);
  assert.doesNotMatch(lost.body,/2020000|SYNTHETIC_TAMPER/u);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM finance.analyzer_message WHERE user_id=$1 AND id=$2',[actor,delayed.id])).rows[0].n,0);
  assert.equal((await owner.query('SELECT conversation FROM finance.assistant_conversation WHERE user_id=$1 AND chat_id=$2',[actor,raced.chatId])).rows[0].conversation.head,raced.id);
  assert.equal(calls,0);
  assert.equal((await owner.query('SELECT count(*)::int AS n FROM commerce.ai_cost_reservation WHERE user_id=$1',[actor])).rows[0].n,0);
 }finally{await Promise.all([server?.close(),readerServer?.close()]);await pg.close();}
});
