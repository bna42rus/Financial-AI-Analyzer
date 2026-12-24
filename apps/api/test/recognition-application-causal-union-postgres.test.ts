import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
import {bindApplicationCausalUnion} from '../src/analyzer-recognition-application-causal-source.ts';
import {compileRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import {recognitionApplicationCausalUnionView,recognitionUnifiedProtectedComparisonProfile} from '../src/analyzer-recognition-read-contract.ts';
import {verifyCausalSourceUnion,isCurrentCausalSourceUnion,causalSourceRootPins} from '../src/analyzer-recognition-causal-source-union.ts';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime,recognitionDeterministicRequestBinding} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {createServer} from '../src/server.ts';
import {inspectProtectedLedgerViewStage} from '../src/analyzer-recognition-protected-ledger-view.ts';
import {setupCausalArchive} from './recognition-causal-archive-fixture.ts';

const port=39760,task='/finance/analyzer-task',state='/finance/analyzer-state';
const norm=(s:string)=>s.replace(/[\u00a0\u202f]/gu,' '),sort=(a:readonly string[])=>[...a].sort();
async function start(h:Awaited<ReturnType<typeof setupCausalArchive>>){
 const {generation,config}=h;let current:{rt:Awaited<ReturnType<typeof issueRecognitionApplicationRuntime>>;archive:ReturnType<typeof h.open>};
 async function launch(){
  const archive=h.open(),rt=await issueRecognitionApplicationRuntime(config,archive);current={rt,archive};
  try{const s=await createServer(config,undefined,rt);
   try{assert.equal(await s.fastify.listen({host:'127.0.0.1',port}),config.baseURL);}
   catch(e){await s.close();throw e;}
   return async()=>{try{await s.close();}finally{retireRecognitionDeterministicRuntime(rt);}};
  }catch(e){retireRecognitionDeterministicRuntime(rt);throw e;}
 }
 let stop=await launch();
 try{
  async function post(url:string,body:object,cookie=''){
   const r=await fetch(config.baseURL+url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
    headers:{origin:config.origin,'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(body)});
   return {status:r.status,v:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
  }
  async function login(person:typeof h.owner){const r=await post('/auth/sign-in/email',{email:person.email,password:person.password});assert.equal(r.status,200);assert.ok(r.cookie);return r.cookie;}
  const self=await login(h.owner),other=await login(h.other);
  const g=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},self);
  assert.equal(g.status,200,JSON.stringify(g.v));const globalRevision=g.v.revision;assert.ok(Number.isSafeInteger(globalRevision));
  async function fresh(text:string){
   const chatId=randomUUID(),r=await post('/finance/analyzer-chat',{id:chatId,create:true},self);
   assert.equal(r.status,200);assert.equal(r.v.id,chatId);assert.ok(r.v.chatEpoch);
   return {id:randomUUID(),chatId,chatEpoch:String(r.v.chatEpoch),generation,globalRevision,text};
  }
  type Turn=Awaited<ReturnType<typeof fresh>>;
  async function ask(b:Turn,kind:'ok'|'planless',replay=false){
   const r=await post(task,b,self);assert.equal(r.status,200,JSON.stringify(r.v));const z=r.v.result;
   assert.equal(r.v.id,b.id);assert.equal(z.status,kind,`${b.text}: ${JSON.stringify(r.v)}`);assert.equal(z.replayed,replay);assert.equal(z.understandingCalls,0);
   assert.equal(r.v.answer.mode,'deterministic');if(kind==='planless')assert.equal(z.planDigest,null);else assert.match(z.planDigest,/^[a-f0-9]{64}$/u);
   return r.v.answer;
  }
  async function selected(b:Turn){
   const r=await post(state,{chatId:b.chatId,search:''},self);assert.equal(r.status,200,JSON.stringify(r.v));assert.ok(r.v.quota);
   const chat=r.v.chats.find((c:{id:string})=>c.id===b.chatId);assert.equal(chat.chatEpoch,b.chatEpoch);
   const m=chat.messages.find((x:{id:string})=>x.id===b.id);assert.ok(m);return m;
  }
  async function live(b:Turn,a:unknown){const m=await selected(b);assert.equal(m.recognitionDisplay.kind,'current_verified',b.text+': '+JSON.stringify(m));assert.deepEqual(m.answer,a);}
  async function withheld(b:Turn){const m=await selected(b);assert.equal(m.recognitionDisplay.kind,'historical_unavailable');assert.equal(m.answer.mode,'unavailable');assert.doesNotMatch(m.answer.text,/\d\s*₽/u);}
  const row=async(b:Turn)=>(await h.pg.owner.query(`SELECT t.expected,m.answer,r.receipt,
   ARRAY(SELECT d.file_id::text FROM finance.analyzer_statement_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS files,
   ARRAY(SELECT d.transaction_id::text FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id) ORDER BY 1) AS transactions
   FROM finance.analyzer_task_request t JOIN finance.assistant_run r ON (t.user_id,t.id)=(r.user_id,r.request_id)
   JOIN finance.analyzer_message m ON (t.user_id,t.id)=(m.user_id,m.id) WHERE t.user_id=$1 AND t.id=$2 AND t.state='completed'`,[h.owner.id,b.id])).rows[0];
  return {post,fresh,ask,live,withheld,row,self,other,current:()=>current,restart:async()=>{await stop();stop=await launch();},close:()=>stop()};
 }catch(e){await stop();throw e;}
}
test('new stock /11: cross-bank historical causal source union, exact hidden loan and certified zero, independent current result, cold/revoke',{timeout:140000},async t=>{
 const h=await setupCausalArchive(t,port),{generation,tags}=h;
 const {post,fresh,ask,live,withheld,row,self,other,current,restart,close}=await start(h);
 try{
  const actions=await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id]);
  const q=(period:string)=>'По сверенным выпискам: Покажи сумму расходов за '+period;
  const b=await fresh(q('март 2024 года')),a=await ask(b,'planless');assert.match(norm(a.text),/175,00 ₽/u);assert.match(a.text,/необходимым связанным источникам/u);
  const r=await row(b),staged=r.receipt.result.staged,rc=staged.outcomes[0].output;
  assert.equal(rc.version,'cashneuro-recognition-protected-ledger-view/11');assert.equal(r.expected.protectedLedgerView,'application_causal_ledger_union');
  const selected=sort([tags.independent!,tags.refund!,tags.out!,tags.otherMarch!,tags.purchase!,tags.in!]);
  const expectedFiles=sort(h.records.filter(x=>x.month==='03'||x.month==='01'&&x.bank==='sber').map(x=>x.seed.fileId));
  assert.deepEqual(r.transactions,selected);assert.deepEqual(r.files,expectedFiles);assert.deepEqual(r.receipt.calls,[]);
  assert.ok(!JSON.stringify(r.answer).includes('175'));for(const id of [...selected,...expectedFiles])assert.ok(!JSON.stringify(a).includes(id));
  const down=structuredClone(staged);down.outcomes[0].output.version='cashneuro-recognition-protected-ledger-view/1';assert.equal(inspectProtectedLedgerViewStage(down,rc.frame).status,'invalid');
  const loan='Рассчитай сумму расходов за март 2024 года; затем рассчитай кредит: сумма кредита: итог отчёта; ставка кредита: 0% годовых; срок кредита: 1 месяц; тип платежей: аннуитет; только итог';
  const l=await fresh(loan),la=await ask(l,'planless'),lr=await row(l);assert.match(norm(la.text),/175,00 ₽/u);assert.match(la.text,/кредит|плат[её]ж/iu);assert.deepEqual(lr.transactions,selected);assert.deepEqual(lr.files,expectedFiles);
  const percent=await fresh('Рассчитай сумму расходов за март 2024 года; затем вычисли 12,5% из результата: итог отчёта; только итог'),pa=await ask(percent,'planless'),pr=await row(percent);
  assert.match(norm(pa.text),/21,88 ₽/u);assert.deepEqual(pr.transactions,selected);assert.deepEqual(pr.files,expectedFiles);
  const z=await fresh(q('20 марта 2024 года')),zero=await ask(z,'planless'),zr=await row(z);assert.match(norm(zero.text),/0,00 ₽/u);assert.deepEqual(zr.transactions,sort([tags.out!,tags.in!]));assert.deepEqual(zr.files,expectedFiles);
  const lone=await fresh(q('1 марта 2024 года')),single=await ask(lone,'planless');assert.match(norm(single.text),/200,00 ₽/u);
  const loneRecord=await row(lone);assert.deepEqual(loneRecord.transactions,[tags.independent!]);assert.deepEqual(loneRecord.files,sort(h.records.filter(x=>x.month==='03').map(x=>x.seed.fileId)));
  // Rebuild a hidden source in a separate actual local transaction to
  // inspect private evidence and prove nominal lifetime; it cannot publish.
  const {rt,archive}=current(),binding=recognitionDeterministicRequestBinding(rt),db=await h.pg.finance.connect(),diagnostic=await fresh(loan),work=()=>recognitionWorkBudget(performance.now()+6000);
  try{
   await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[h.owner.id]);
   const revisions=(await db.query(`SELECT w.revision::text AS data,s.epoch::text AS access,c.erasure_revision::text AS erasure FROM finance.workspace w
    JOIN identity.security_state s ON s.user_id=w.user_id JOIN finance.analyzer_chat c ON c.user_id=w.user_id WHERE w.user_id=$1 AND c.id=$2`,[h.owner.id,diagnostic.chatId])).rows[0];
   const basis={ownerId:h.owner.id,generation,chatId:diagnostic.chatId,chatEpoch:diagnostic.chatEpoch,certificate:recognitionDigest(null),dataRevision:revisions.data,accessRevision:revisions.access,erasureRevision:revisions.erasure,
    globalRevision:diagnostic.globalRevision,globalSnapshotDigest:recognitionDigest({filter:{}}),globalScope:'unfiltered',checkpointHead:null,checkpointMac:null,asOf:'2026-12-20T14:00:00.000Z',timezone:'Europe/Moscow',
    registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,protectedLedgerView:recognitionApplicationCausalUnionView,protectedComparisonProfile:recognitionUnifiedProtectedComparisonProfile};
   const frame={requestId:diagnostic.id,sourceDigest:recognitionDigest(loan),basisDigest:recognitionDigest(basis)},s=issueRecognitionCatalogSource(frame,loan,{catalog:{accounts:[],categories:[],counterparties:[]},
    exactNames:{accounts:new Set(),categories:new Set(),counterparties:new Set()}},work());assert.equal(s.status,'issued');const g=bindApplicationCausalUnion(s.source,basis,work());assert.ok(g);
   const {envelope}=await compileRecognitionPlan({...frame,basis,nodes:g.nodes,bindings:g.bindings},{...g.planProof,current:async()=>true},work());assert.ok(envelope);
   const union=await verifyCausalSourceUnion(db,basis,s.source,envelope,archive,binding,work());assert.ok(union);assert.equal(union.evidence.roots.length,1);assert.equal(union.evidence.roots[0]!.visible,false);
   assert.equal(union.evidence.windows.length,2,'March primary plus one Jan account-day shared by both causal rows');assert.deepEqual(union.statementFiles,expectedFiles);
   assert.equal(await isCurrentCausalSourceUnion(db,union,s.source,envelope,basis),true);assert.ok(await causalSourceRootPins(db,union,'t1',s.source,envelope,basis));
   await db.query('COMMIT');await db.query('BEGIN');await db.query("SELECT set_config('app.user_id',$1,true)",[h.owner.id]);
   assert.equal(await isCurrentCausalSourceUnion(db,union,s.source,envelope,basis),false);assert.equal(await causalSourceRootPins(db,union,'t1',s.source,envelope,basis),null);await db.query('ROLLBACK');
  }finally{await db.query('ROLLBACK');db.release();}
  const regular=await fresh('Покажи сумму расходов за март 2024 года');await ask(regular,'ok');assert.equal((await row(regular)).expected.protectedLedgerView,undefined);
  const foreign=await post(state,{chatId:b.chatId,search:''},other);assert.ok([403,404].includes(foreign.status));
  await restart();await live(b,a);await live(l,la);await live(percent,pa);await live(z,zero);await live(lone,single);assert.deepEqual(await ask(l,'planless',true),la);
  // The actual source file is still present. Only its independent Jan
  // attestation is withdrawn: primary March coverage alone must not certify
  // the refunded expense or neutralized zero. The unrelated March day lives.
  await h.withdraw('sber','01');await withheld(b);await withheld(l);await withheld(percent);await withheld(z);await live(lone,single);
  for(const turn of [b,l,percent,z]){const lost=await post(task,turn,self);assert.ok([404,409].includes(lost.status));assert.doesNotMatch(JSON.stringify(lost.v),/175,00|По сверенным выпискам и необходимым/u);}
  assert.deepEqual(await ask(lone,'planless',true),single);
  assert.deepEqual((await h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id])).rows,actions.rows);
  const billing=await h.pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) holds');assert.deepEqual(billing.rows,[{calls:0,holds:0}]);
 }finally{await close();}
});
test('stock goal-history review: authenticated /goal-budget/1 follows the current purpose, three actual PG months, no inferred net, cold readback and certified-source withdrawal',async t=>{
 const h=await setupCausalArchive(t,port,'goal_budget'),a=await start(h);
 try{
  const open=await a.fresh('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей');
  const opening=await a.post(task,open,a.self);assert.equal(opening.status,200,JSON.stringify(opening.v));assert.equal(opening.v.answer.mode,'clarification');
  const b={...open,id:randomUUID(),text:'Проанализируй мои расходы'},q=await a.post(task,b,a.self);
  assert.equal(q.status,200,JSON.stringify(q.v));assert.equal(q.v.result.status,'planless');assert.equal(q.v.result.understandingCalls,0);
  assert.match(norm(q.v.answer.text),/Максимальные месячные расходы: 34 000 ₽/u);assert.match(q.v.answer.text,/Вариант для плана/u);
  const rec=await a.row(b);assert.equal(rec.expected.protectedLedgerView,'application_goal_budget_diagnostic');assert.equal(rec.expected.checkpointHead,open.id);
  assert.deepEqual(rec.transactions,sort(h.records.flatMap(r=>r.txs)));assert.deepEqual(rec.files,sort(h.records.map(r=>r.seed.fileId)));
  await a.restart();await a.live(b,q.v.answer);const again=await a.post(task,b,a.self);assert.equal(again.status,200,JSON.stringify(again.v));assert.equal(again.v.result.replayed,true);assert.deepEqual(again.v.answer,q.v.answer);
  const foreign=await a.post(state,{chatId:b.chatId,search:''},a.other);assert.ok([403,404].includes(foreign.status));
  const unknown=await a.fresh('Хочу накопить 300000 рублей, зарплата 100000 рублей в месяц, накоплено 20000 рублей');
  assert.equal((await a.post(task,unknown,a.self)).status,200);const summary=await a.post(task,{...unknown,id:randomUUID(),text:b.text},a.self);
  assert.equal(summary.status,200,JSON.stringify(summary.v));assert.doesNotMatch(summary.v.answer.text,/Вариант для плана/u);assert.match(summary.v.answer.text,/не доказывают доход на руки/u);
  await h.withdraw('tbank',h.records[1]!.month);await a.withheld(b);const missing=await a.post(task,b,a.self);
  assert.ok([404,409].includes(missing.status));assert.doesNotMatch(JSON.stringify(missing.v),/34\s*000/u);
  const costs=await h.pg.owner.query('SELECT (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) holds');assert.deepEqual(costs.rows,[{calls:0,holds:0}]);
 }finally{await a.close();}
});
test('stock goal-history confirmation: only the current authenticated candidate becomes a planning assumption, no writes, fresh dependencies on replay',async t=>{
 const h=await setupCausalArchive(t,port,'goal_budget'),a=await start(h);
 try{
  const open=await a.fresh('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей'),
   review={...open,id:randomUUID(),text:'Проанализируй мои расходы'},accept={...open,id:randomUUID(),text:'Используй рассчитанный бюджет'};
  const ledgerActions=()=>h.pg.owner.query('SELECT count(*)::int AS n FROM finance.action WHERE user_id=$1',[h.owner.id]);
  const count=await ledgerActions();
  assert.equal((await a.post(task,open,a.self)).status,200);
  assert.equal((await a.post(task,accept,a.self)).status,409,'cannot accept before any diagnostic offer');
  const diag=await a.post(task,review,a.self);assert.equal(diag.status,200,JSON.stringify(diag.v));assert.doesNotMatch(diag.v.answer.text,/принят бюджет/u);
  await a.restart();
  const bare=await a.post(task,{...open,id:randomUUID(),text:'Да'},a.self);assert.ok([404,409].includes(bare.status),JSON.stringify(bare.v));
  const approval=await a.post(task,accept,a.self);assert.equal(approval.status,200,JSON.stringify(approval.v));assert.equal(approval.v.result.understandingCalls,0);
  assert.match(norm(approval.v.answer.text),/принят бюджет на жизнь 34 000(?:,00)? ₽/u);assert.match(norm(approval.v.answer.text),/доступно 56 000(?:,00)? ₽/u);
  const rec=await a.row(accept);assert.equal(rec.expected.protectedLedgerView,'application_goal_budget_confirmed_scenario');assert.equal(rec.expected.checkpointHead,review.id);
  assert.deepEqual(rec.transactions,sort(h.records.flatMap(r=>r.txs)));assert.deepEqual(rec.files,sort(h.records.map(r=>r.seed.fileId)));
  await a.restart();await a.live(accept,approval.v.answer);const replay=await a.post(task,accept,a.self);assert.equal(replay.status,200);assert.equal(replay.v.result.replayed,true);assert.deepEqual(replay.v.answer,approval.v.answer);
  const repeated=await a.post(task,{...accept,id:randomUUID()},a.self);assert.equal(repeated.status,409,'consumed candidate is not the active head');
  const unclear=await a.fresh('Хочу накопить 300000 рублей, зарплата 100000 рублей в месяц, накоплено 20000 рублей');
  assert.equal((await a.post(task,unclear,a.self)).status,200);
  const incomplete=await a.post(task,{...unclear,id:randomUUID(),text:review.text},a.self);assert.equal(incomplete.status,200);assert.doesNotMatch(incomplete.v.answer.text,/Вариант для плана/u);
  assert.equal((await a.post(task,{...unclear,id:randomUUID(),text:accept.text},a.self)).status,409,'approval cannot invent missing net pay');
  await h.withdraw('tbank',h.records[0]!.month);await a.withheld(accept);const gone=await a.post(task,accept,a.self);assert.ok([404,409].includes(gone.status));assert.doesNotMatch(JSON.stringify(gone.v),/56\s*000/u);
  assert.deepEqual((await ledgerActions()).rows,count.rows);
 }finally{await a.close();}
});
test('stock goal edit after accepting an observed budget is a new hypothetical, with exact inputs, current source and cold replay', {timeout:140000},async t=>{
 const h=await setupCausalArchive(t,port,'goal_budget'),a=await start(h);
 const edits:Awaited<ReturnType<typeof a.fresh>>[]=[];
 try{
  const sideEffects=()=>h.pg.owner.query(`SELECT (SELECT count(*)::int FROM finance.action) actions,
   (SELECT count(*)::int FROM commerce.analyzer_request) calls,(SELECT count(*)::int FROM commerce.ai_cost_reservation) reservations,
   (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) FROM finance.transaction x WHERE x.user_id=$1) ledger`,[h.owner.id]);
  const before=await sideEffects();
  assert.ok(before.rows[0].ledger.length>0);assert.equal(before.rows[0].calls,0);assert.equal(before.rows[0].reservations,0);
  for(const [text,free] of [['Теперь на жизнь 50000 рублей','40 000'],['Исправь доход на руки: 100000 рублей в месяц','66 000'],['Теперь на жизнь 100000 рублей',null]] as const){
   const open=await a.fresh('Хочу накопить 300000 рублей, доход на руки: 90000 рублей в месяц, накоплено 20000 рублей');
   const review={...open,id:randomUUID(),text:'Проанализируй мои расходы'},accept={...open,id:randomUUID(),text:'Используй рассчитанный бюджет'};
   for(const q of [open,review,accept])assert.equal((await a.post(task,q,a.self)).status,200);
   const historical=await a.row(accept),edit={...open,id:randomUUID(),text};edits.push(edit);
   if(edits.length===1){
    const bad=await a.post(task,{...edit,id:randomUUID(),text:'Теперь на жизнь 50000 рублей или 2000 рублей'},a.self);
    assert.ok([404,409].includes(bad.status));await a.restart();
   }
   const answer=await a.ask(edit,'planless');
   assert.match(norm(answer.text),/По введённому плану/u);
   if(free===null){assert.match(norm(answer.text),/Свободного ежемесячного остатка нет/u);assert.doesNotMatch(norm(answer.text),/доступно [0-9]/u);}
   else assert.ok(norm(answer.text).includes('доступно '+free+',00 ₽'),answer.text);
   assert.match(answer.text,/операции не изменены/u);
   const child=await a.row(edit);assert.equal(child.expected.protectedLedgerView,'application_goal_budget_explicit_edit');
   assert.equal(child.expected.checkpointHead,accept.id);assert.deepEqual(child.transactions,historical.transactions);assert.deepEqual(child.files,historical.files);
   const forbidden=await a.post(task,edit,a.other);assert.ok([404,409].includes(forbidden.status));assert.doesNotMatch(JSON.stringify(forbidden.v),/доступно/u);
   await a.restart();await a.live(edit,answer);assert.deepEqual(await a.ask(edit,'planless',true),answer);
   assert.deepEqual(await a.row(accept),historical,'no historical assumption or dependencies rewritten');
  }
  await h.withdraw('tbank',h.records[0]!.month);
  for(const edit of edits){await a.withheld(edit);assert.ok([404,409].includes((await a.post(task,edit,a.self)).status));}
  assert.deepEqual((await sideEffects()).rows,before.rows);
 }finally{await a.close();}
});
