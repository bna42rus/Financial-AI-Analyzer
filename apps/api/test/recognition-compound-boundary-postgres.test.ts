import {strict as assert} from 'node:assert';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';
import {createTestAssistantProvider} from '../src/analyzer-assistant-provider.ts';
import {recognitionContract,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {createRecognitionHttpTestRuntime,isDeliveredRecognitionHttpStages,type RecognitionHttpStageObservation} from '../src/analyzer-recognition-engine.ts';
import {boundAmountOutsideDomain} from '../src/analyzer-recognition-execute.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {completionEndpoints} from '../src/benchmark-transport.ts';
import {hashPassword,token} from '../src/crypto.ts';
import {financeView} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {createServer} from '../src/server.ts';
import {beginLocalRecognitionHttpObservation,beginSyntheticParserRecognitionHttpObservation} from './recognition-independent-http-evidence.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {postgresFixture} from './postgres.ts';

const exhibits=new URL('../../../docs/architecture/analyzer-v2/fixtures/',import.meta.url);
function frozenCase(name:string,pin:string,id:string){
 const bytes=readFileSync(new URL(name+'.json',exhibits));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),pin);
 const entry=parseAcceptanceFixture(bytes.toString()).scenarios.find(x=>x.id===id);
 assert.ok(entry);return entry;
}
const glossary='Термин: аннуитетный платёж. О чём тут вообще речь?';
const explanation=(text:string)=>({action:'explain',subject:'financial_concept',parameters:{financial_question:text}});
const positive='Рассчитай кредит: сумма кредита: 24000 рублей; ставка кредита: 12% годовых; срок кредита: 1 месяц; тип платежей: дифференцированные';
const joined='График накоплений: начальная сумма из раздела 1 (проценты по кредиту), ставка 0%, срок 12 месяцев, пополнения в конце месяца 1: 2000 рублей';
const dependent='Процент от суммы: сумма из раздела 2 (итог накоплений), процент 10%';
const untouched='Процент от суммы: сумма из раздела 1 (тело кредита), процент 2%';
const sentence=(...x:string[])=>x.join('. ')+'.';

test('compound HTTP preserves signed typed values and fails closed at the separate one-call interpretation boundary',async t=>{
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),liveServers:Awaited<ReturnType<typeof createServer>>[]=[];
 t.after(async()=>{try{await Promise.all(liveServers.reverse().map(s=>s.close()));}finally{await pg.close();}});
 const user='d45-compound-'+randomUUID(),email=user+'@example.test',password=token()+'!Aa';
 await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Synthetic compound',$2,true,now(),now())",[user,email]);
 await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[user]);
 await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[user+'-auth',user,await hashPassword(password)]);
 await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
  VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":25}')`,[user]);
 await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
  SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',25,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[user]);
 const generation=await withinSyntheticCreditActor(pg,user,async db=>{
  await financeProfile(db,user,{timezone:'Europe/Moscow',followsDevice:false});return (await financeView(db,user)).generation;
 });
 let outbound=0,modelCalls=0,tokenCounts=0;
 const provider=createTestAssistantProvider(pg.finance,async()=>{outbound++;throw Error('OUTBOUND_PROVIDER_FORBIDDEN');},
  {projectId:'test/d45-compound-boundary',projectPeriodStart:'2020-01-01T00:00:00Z',projectPeriodEnd:'2100-01-01T00:00:00Z',projectLimitRub:'25'});
 const certificate:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'d45-compound-synthetic',revision:'fixed-test-only',
  provider:'cloud',endpoint:completionEndpoints.cloud,model:provider.model.bound.modelVersion,counterId:'d45-synthetic-exact',templateHash:'d45-synthetic-template',
  deploymentScope:'test',pathMaxRequestBytes:262144,maxRequestBytes:262144,contextLimit:32768,outputLimit:1800,p95Ms:200,timeoutMs:5000,features:[],price:provider.policy.price};
 const origin='https://app.example.test', stages=new Map<string,readonly RecognitionHttpStageObservation[]>();
 const sink=(x:readonly RecognitionHttpStageObservation[])=>{const id=x[0]?.requestId;if(id)stages.set(id,x);};
 const config={profile:'finance' as const,pool:pg.finance,origin,baseURL:origin,authSecret:token(),wrappingKey:randomBytes(32),
  environment:'test' as const,assistantProvider:provider,analyzerNextEmails:[email]};
 const openServer=async(runtime:ReturnType<typeof createRecognitionHttpTestRuntime>)=>{
  const app=await createServer(config,runtime);liveServers.push(app);return app.fastify.listen({host:'127.0.0.1',port:0});
 };
 const local=await openServer(createRecognitionHttpTestRuntime(undefined,undefined,sink,{writeSectionChainEdit:true,writeSectionChainRestore:true}));
 const interpreter=await openServer(createRecognitionHttpTestRuntime({certificate,
  async countTokens(_body,wireDigest,active){
   tokenCounts++;return {wireDigest,model:active.model,counterId:active.counterId,templateHash:active.templateHash,inputBound:3000,method:'exact'};
  },
  async complete(body){
   modelCalls++;const send=JSON.parse(body),sent=JSON.parse(send.messages[1].content);
   assert.equal(send.messages.length,2);assert.equal(send.n,1);
   assert.deepEqual(Object.keys(sent).sort(),['context','original','registry']);
   assert.deepEqual(Object.keys(sent.registry.signatures),['family:explanation']);
   assert.equal(sent.original,glossary);
   assert.equal(sent.context.length,1);assert.equal(sent.context[0].kind,'public_glossary_term');
   assert.deepEqual(Object.keys(sent.context[0]).sort(),['allowedIntent','glossaryVersion','kind','term']);
   assert.doesNotMatch(JSON.stringify(sent),/24000|224000|ownerId|basisDigest|finance\.transaction|example\.test/u);
   return Response.json({model:certificate.model,choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify({tasks:[explanation(sent.original)]})}}],
    usage:{prompt_tokens:1200,completion_tokens:40,total_tokens:1240}});
  },
 },undefined,sink));
 let cookie='';
 async function post(url:string,path:string,body:unknown){
  const res=await fetch(url+path,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body)});
  const reply=await res.json();return {statusCode:res.status,json:()=>reply,cookies:res.headers.getSetCookie()};
 }
 const logged=await post(local,'/auth/sign-in/email',{email,password});
 assert.equal(logged.statusCode,200);cookie=logged.cookies.map(s=>s.split(';')[0]).join('; ');assert.ok(cookie);
 const chat=async(url:string)=>{
  const response=await post(url,'/finance/analyzer-chat',{id:randomUUID(),create:true});assert.equal(response.statusCode,200);
  const c=response.json();return {chatId:c.id as string,chatEpoch:c.chatEpoch as string,generation,globalRevision:0};
 };
 type Request=Awaited<ReturnType<typeof chat>>&{id:string;text:string};
 const input=(pin:Awaited<ReturnType<typeof chat>>,text:string):Request=>({...pin,id:randomUUID(),text});
 const send=(url:string,req:Request)=>post(url,'/finance/analyzer-task',req);
 const ok=async(url:string,req:Request)=>{const a=await send(url,req);assert.equal(a.statusCode,200,JSON.stringify(a.json()));return a;};
 const money=(section:{calculation?:{metrics:{metricId:string;value:string}[]}})=>section.calculation?.metrics.find(x=>x.metricId==='share')?.value;
 const observedLocal=async(url:string,req:Request)=>{
  const observe=await beginLocalRecognitionHttpObservation(pg.owner,user,req);
  const result=await ok(url,req);const evidence=await observe(result,stages.get(req.id));
  assert.equal(evidence.financialBeforeHash,evidence.financialAfterHash);
  assert.equal(evidence.evidence.stageJournal.observedCallReceipts,0);
  assert.equal(evidence.evidence.stageJournal.observedReservations,0);
  return {reply:result.json(),...evidence.evidence};
 };

 // Real frozen empty-workspace sequence. The new JSON remains the new JSON:
 // only independently shown values, never mutate expectations or claim their PASS.
 const frozen=frozenCase('empty-advanced-dialogues','2edbff70133cd53b4a56fcec8018224e3d216cbc2f825e07fab3ac9f0f9868eb','typed-dependent-graph');
 const fChat=await chat(local);
 for(const [i,turn] of frozen.turns.entries()){
  const req=input(fChat,turn.text), actual=await observedLocal(local,req);
  assert.equal(actual.reply.result.status,'ok');assert.equal(actual.reply.result.understandingCalls,0);
  assert.equal(money(actual.reply.answer.report.sections[2]),['1020000','2020000','1020000'][i]);
  assert.deepEqual(actual.execution?.metrics,{invocations:3,materializations:2});
  assert.equal(actual.stageJournal.localRouteTrace?.dispatches,0);
 }

 // Both native branches remain independent with a nondispatched parser mounted.
 const p=input(await chat(interpreter),sentence(positive,joined,dependent,untouched));
 const actual=await observedLocal(interpreter,p);
 assert.equal(actual.reply.result.status,'ok');
 const [loan,saved,share,sibling]=actual.reply.answer.report.sections;
 assert.equal(loan.calculation.interestMinor,'24000');
 assert.equal(saved.calculation.input.initialRubles,'240');
 assert.equal(share.calculation.input.baseRubles,'2240');
 assert.equal(money(share),'22400');assert.equal(money(sibling),'48000');
 assert.deepEqual(actual.plan?.bindings.map(b=>[b.producer,b.output,b.consumer]),[
  ['t1','loan.interest','t2'],['t2','savings_schedule.ending','t3'],['t1','loan.principal','t4']]);
 assert.deepEqual(actual.execution?.metrics,{invocations:4,materializations:3});
 assert.equal(actual.stageJournal.localRouteTrace?.dispatches,0);

 // C09 rejects one typed amount and prunes only its descendant; the
 // independent branch still reads its real signed loan principal.
 const huge=input(await chat(interpreter),sentence(positive.replace('24000 рублей','10000 миллиардов рублей'),
  joined.replace('проценты по кредиту','общая сумма выплат'),dependent,untouched));
 const partial=await observedLocal(interpreter,huge);
 assert.equal(partial.reply.result.status,'partial');
 assert.equal(partial.reply.answer.report.sections[1].calculation,undefined);
 assert.equal(partial.reply.answer.report.sections[2].calculation,undefined);
 assert.equal(money(partial.reply.answer.report.sections[3]),'20000000000000');
 assert.deepEqual(partial.execution?.nodeStates,[['t1','ok'],['t2',boundAmountOutsideDomain],['t3','dependency_unavailable'],['t4','ok']]);
 assert.deepEqual(partial.execution?.metrics,{invocations:2,materializations:1});
 assert.equal(partial.stageJournal.localRouteTrace?.dispatches,0);

 const unsent=await observedLocal(local,input(await chat(local),glossary));
 assert.equal(unsent.reply.result.planDigest,null);assert.equal(unsent.reply.answer.mode,'unavailable');
 for(const text of [sentence(positive,joined,dependent,untouched)+' '+glossary,
  'Рассчитай процент от суммы: исходная сумма: 2500 рублей; процент: 10 процентов; отдельно: '+glossary]){
  const mixed=await observedLocal(interpreter,input(await chat(interpreter),text));
  assert.equal(mixed.reply.result.planDigest,null);assert.equal(mixed.reply.answer.report,undefined);
  assert.equal(mixed.reply.result.understandingCalls,0);
 }
 assert.equal(modelCalls,0);assert.equal(tokenCounts,0);

 const single=input(await chat(interpreter),glossary);
 const verifier=await beginSyntheticParserRecognitionHttpObservation(pg.owner,user,single);
 const first=await ok(interpreter,single),result=first.json();
 // This evidence helper's old model category only accepts counterfactual
 // parser stages. Join the genuine glossary stages below to the authenticated
 // durable receipt; do not relabel this a local or legacy observation.
 const delivered=await verifier(first);
 assert.equal(delivered.financialBeforeHash,delivered.financialAfterHash);
 assert.equal(delivered.evidence.stageJournal.observedCallReceipts,1);
 assert.equal(delivered.evidence.stageJournal.observedReservations,1);
 const journal=stages.get(single.id);assert.ok(journal&&isDeliveredRecognitionHttpStages(journal));
 assert.deepEqual(journal.map(s=>s.stage),['verified_model_glossary','compiled_plan','coordinator_trace']);
 assert.ok(journal.every(s=>s.requestId===single.id&&s.sourceDigest===recognitionDigest(glossary)&&s.basisDigest===delivered.evidence.stageJournal.publication.basisDigest));
 const [meaning,plan,trace]=journal;
 assert.ok(meaning?.stage==='verified_model_glossary'&&plan?.stage==='compiled_plan'&&trace?.stage==='coordinator_trace');
 assert.equal(trace.trace.stages.filter(s=>s.stage==='dispatch_port_entered').length,1);
 assert.equal(trace.trace.stages.at(-1)?.stage,'committed');
 assert.deepEqual(meaning.sourceProof.expectedTask,explanation(glossary));assert.equal(meaning.sourceProof.node.proof,'model_only');
 assert.equal(plan.planDigest,result.result.planDigest);assert.equal(recognitionDigest(plan.plan),plan.planDigest);
 assert.deepEqual(plan.plan.outputs,[{ref:'definition',output:'result.display'}]);assert.deepEqual(plan.bindings,[]);
 assert.deepEqual(delivered.evidence.execution?.metrics,{invocations:1,materializations:0});
 assert.equal(result.result.understandingCalls,1);assert.equal(result.answer.mode,'ai');assert.equal(result.answer.calculation,undefined);
 assert.match(result.answer.text,/^Понял это как вопрос о значении термина\. Аннуитетный/u);
 const repeat=await ok(interpreter,single);
 assert.equal(repeat.json().result.replayed,true);assert.equal(repeat.json().result.understandingCalls,0);assert.deepEqual(repeat.json().answer,result.answer);
 assert.equal(modelCalls,1);assert.equal(tokenCounts,1);assert.equal(outbound,0);
});
