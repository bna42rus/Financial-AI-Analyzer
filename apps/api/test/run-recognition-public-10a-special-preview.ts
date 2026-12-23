/** Explicit stock-HTTP local diagnostic. No production service, no 10B, no
 * model or real mutation. Optional native preview-only journal verification. Original text only; outcomes cannot
 * grant legacy proposal-oracle equivalence. The isolated common seed is shared
 * with the previous driver, without fabricated bank statement completeness. */
import {isDeepStrictEqual as same} from 'node:util';
import {strict as assert} from 'node:assert';
import {explicitlyRequestsRuleMatchPopulation} from '../src/analyzer-recognition-proposal-catalog.ts';
import {recognitionRuleMatchPopulation} from '../src/analyzer-recognition-read-contract.ts';
import {randomBytes,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';
import {registerPublicSpecialPreviewCases,publicSpecialPreviewInventory,publicNativePreviewBatchSize} from './recognition-public-10a-special-preview.ts';
import {seedIsolatedProposalCommon} from './analyzer-isolated-proposal-seed.ts';
import {seedAnalyzerStandardLedger,seedAnalyzerStandardBudgets} from '../src/analyzer-standard-ledger.ts';
import {prepareFinance,financeView,commitFinance} from '../src/finance.ts';
import {financeProfile} from '../src/finance-profile.ts';
import {hashPassword} from '../src/crypto.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';
import {installPublic10aReadEffectsObserver} from './recognition-public-10a-effects.ts';
import {publicDiagnosticNativePreview,publicDiagnosticPost,publicDiagnosticLoopback,type PublicDiagnosticHttpPath} from './recognition-public-10a-loopback.ts';
import {isolatedSyntheticCreditPostgres,withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {postgresFixture} from './postgres.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {issueRecognitionApplicationRuntime,retireRecognitionDeterministicRuntime,recognitionDeterministicRequestBinding,requireDeterministicRecognitionAccess} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {withNextPublicationSession} from '../src/analyzer-next-session-latch.ts';
import {recognitionPublicationReader} from '../src/analyzer-recognition-publication-reader.ts';
import {reopenRecognitionDraft} from '../src/analyzer-recognition-proposal-output.ts';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {createServer} from '../src/server.ts';
import type {AssistantProposal} from '../../../packages/analyzer/src/assistant-changes.ts';
import type {Config} from '../src/types.ts';
import {acceptanceValueAt,evaluateChecks} from '../../../scripts/analyzer-acceptance-fixture.ts';
const port=39771,origin='http://127.0.0.1:'+port;
function target(){
 const git=(...args:string[])=>execFileSync('git',args,{encoding:'utf8'}).trim();
 if(git('status','--porcelain'))throw Error('PUBLIC_SPECIAL_10A_CLEAN_TREE_REQUIRED');
 return {sha:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}')};
}
export async function observePublic10aSpecialPreview(root:string,verifyNativePreview=false,batchNumber?:number,verifyRulePopulation=false){
 const plan=registerPublicSpecialPreviewCases(root),identity=target();
 const batchCount=Math.ceil(plan.admitted.length/publicNativePreviewBatchSize);
 if(batchNumber!==undefined&&(!verifyNativePreview||!Number.isSafeInteger(batchNumber)||batchNumber<1||batchNumber>batchCount))throw Error('PUBLIC_SPECIAL_10A_BATCH_DENIED');
 if(verifyNativePreview&&!verifyRulePopulation&&batchNumber===undefined&&plan.admitted.length>15)throw Error('PUBLIC_SPECIAL_10A_BATCH_REQUIRED');
 // A new disposable cluster is required by isolatedSyntheticCreditPostgres
 // for every batch. Keep the product IP write and per-route limits as-is.
 const selected=verifyRulePopulation?plan.admitted.filter(x=>explicitlyRequestsRuleMatchPopulation(x.original.expected.text)):batchNumber===undefined?plan.admitted:plan.admitted.slice((batchNumber-1)*publicNativePreviewBatchSize,batchNumber*publicNativePreviewBatchSize);
 if(verifyRulePopulation&&(batchNumber!==undefined||!verifyNativePreview||!selected.length||selected.length>publicNativePreviewBatchSize))throw Error('PUBLIC_SPECIAL_RULE_POPULATION_SCOPE_DENIED');
 const batch={number:batchNumber??null,count:batchCount,selectedCases:selected.length,caseIdsDigest:recognitionDigest(selected.map(x=>[x.admission.caseId,x.admission.turn,x.admission.fixtureSha256,x.admission.oracleDigest]))};
 // Common seed alone is deliberately not claimed as a certified bank archive.
 if(!plan.admitted.length)return {version:'cashneuro-public-10a-special-preview-stock/1',target:identity,formalAdmission:'NOT_RUN',observations:[]};
 await isolatedSyntheticCreditPostgres();
 const pg=await postgresFixture(),actor='public-10a-'+randomUUID(),email=actor+'@example.test',password=randomBytes(24).toString('hex')+'!Aa',
  archiveKey=randomBytes(32),archive=openOperatorStatementArchive({sourceBank:'tbank',profileId:'synthetic-unattested-special',verifierId:'independent-local-special',
   keyId:'synthetic-local-special-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!},archiveKey);
 let runtime:Awaited<ReturnType<typeof issueRecognitionApplicationRuntime>>|undefined,app:Awaited<ReturnType<typeof createServer>>|undefined;
 try{
  await pg.owner.query("INSERT INTO identity.auth_user(id,name,email,email_verified,created_at,updated_at) VALUES($1,'Public isolated preview diagnostic',$2,true,now(),now())",[actor,email]);
  await pg.owner.query('INSERT INTO identity.security_state(user_id,indefinite) VALUES($1,true)',[actor]);
  await pg.owner.query("INSERT INTO identity.auth_account(id,user_id,account_id,provider_id,password,created_at,updated_at) VALUES($1,$2,$2,'credential',$3,now(),now())",[actor+'-login',actor,await hashPassword(password)]);
  await pg.owner.query(`INSERT INTO commerce.access_cycle(user_id,anchor_at,timezone,calendar_months,extra_days,indefinite,quota_policy)
    VALUES($1,clock_timestamp()-interval '1 day','Europe/Moscow',0,0,true,'{"source":"override","limit":10000}')`,[actor]);
  await pg.owner.query(`INSERT INTO commerce.access_paid_window(user_id,starts_at,ends_at,kind,quota,allowance_anchor)
    SELECT user_id,anchor_at,anchor_at+interval '1 month','calendar_months',10000,anchor_at FROM commerce.access_cycle WHERE user_id=$1`,[actor]);
  await pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
    VALUES($1,$2,'{}','Paid','{"source":"override","limit":10000}','Synthetic isolated proposal','synthetic-test','active',$3,clock_timestamp())`,[actor+'-grant',email,actor]);
  const {generation,revision,labels}=await withinSyntheticCreditActor(pg,actor,async db=>{
   await prepareFinance(db,actor);await financeProfile(db,actor,{timezone:'Europe/Moscow',followsDevice:false});
   const labels=await seedAnalyzerStandardLedger(db,actor);assert.equal(labels.size,20);
   await seedAnalyzerStandardBudgets(db,actor);
   await seedIsolatedProposalCommon(db,actor,labels);
   await db.query('UPDATE finance.workspace SET revision=revision+1 WHERE user_id=$1',[actor]); // identical old isolated final fence
   const w=await financeView(db,actor);return {generation:w.generation,revision:w.revision,labels};
  });
  assert.equal((await pg.owner.query('SELECT count(*)::int AS n FROM finance.statement_source_attestation WHERE user_id=$1',[actor])).rows[0].n,0);
  const config:Config={profile:'finance',environment:'test',pool:pg.finance,baseURL:origin,origin,authSecret:randomBytes(48).toString('hex'),wrappingKey:randomBytes(32)};
  runtime=await issueRecognitionApplicationRuntime(config,archive);
  app=await createServer(config,undefined,runtime);
  assert.equal(await app.fastify.listen({host:publicDiagnosticLoopback,port}),origin);
  const post=(path:PublicDiagnosticHttpPath,payload:Record<string,unknown>,cookie?:string)=>publicDiagnosticPost(port,path,payload,origin,cookie);
  const auth=await post('/auth/sign-in/email',{email,password});assert.equal(auth.statusCode,200);assert.ok(auth.cookies.length);
  const cookie=auth.cookies.join('; ');
  const ctx=await post('/finance/analyzer-context',{generation,change:{id:randomUUID(),revision:0,filter:{},touched:[]}},cookie);
  assert.equal(ctx.statusCode,200);const globalRevision=(ctx.json() as {revision:number}).revision;assert.ok(Number.isSafeInteger(globalRevision));
  const observer=await installPublic10aReadEffectsObserver(pg.owner),observations=[];
  const ruleReopens:{id:string;actionId:string;tool:{name:string;answerId:string;intent:AssistantProposal['intent']};prior:unknown}[]=[];
  const oldEvents=async()=>new Map<string,number>((await pg.owner.query<{relation:string;operation:string;n:number}>('SELECT relation,operation,count(*)::int AS n FROM public_10a_effect_audit.events GROUP BY relation,operation')).rows.map(x=>[x.relation+':'+x.operation,x.n]));
  const actionsExcept=async(id:string)=>(await pg.owner.query('SELECT to_jsonb(a)::text AS row FROM finance.action a WHERE user_id=$1 AND id<>$2 ORDER BY id',[actor,id])).rows;
  const eventDelta=(before:Map<string,number>,after:Map<string,number>)=>[...new Set([...before.keys(),...after.keys()])].map(k=>[k,(after.get(k)??0)-(before.get(k)??0)] as const).filter(([,n])=>n!==0).sort(([a],[b])=>a.localeCompare(b));
  const reverse=new Map([...labels].map(([label,id])=>[id,label]));
  const reference=async(kind:string,name:string)=>{
   if(!['category','counterparty','rule','budget'].includes(kind))throw Error('PUBLIC_SPECIAL_10A_ORACLE_KIND');
   const sql=kind==='category'?"SELECT c.id,CASE WHEN p.id IS NULL THEN c.name ELSE p.name || ' / ' || c.name END AS name FROM finance.category c LEFT JOIN finance.category p ON (p.user_id,p.id)=(c.user_id,c.parent_id) WHERE c.user_id=$1":'SELECT id,name FROM finance.'+kind+' WHERE user_id=$1';
   const exact=(await pg.owner.query(sql,[actor])).rows.filter(r=>r.name===name);return exact.length===1?exact[0].id:null;
  };
  for(const {original,admission} of selected){
   assert.equal(original.turn,1);assert.equal(original.scenario.turns.length,1);
   const chat=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(chat.statusCode,200);
   const {id:chatId,chatEpoch}=chat.json() as {id:string;chatEpoch:string};
   const payload={id:randomUUID(),chatId,chatEpoch:String(chatEpoch),generation,globalRevision,text:original.expected.text};
   assert.equal(recognitionDigest(payload.text),admission.sourceDigest);
   const effects=await observer.begin(actor,payload),r=await post('/finance/analyzer-task',payload,cookie),raw=r.json();
   if(!await effects.refusalLeftProtectedStateUnchanged())throw Error('PUBLIC_SPECIAL_10A_PROTECTED_STATE_CHANGED');
   const row=(await pg.owner.query(`SELECT t.*,t.anchor_at::text AS "anchorExact",t.period_start::text AS "periodExact"
    FROM finance.analyzer_task_request t WHERE t.user_id=$1 AND t.id=$2`,[actor,payload.id])).rows[0];
   if(row)assert.equal(row.request.body.text,payload.text);
   const journals=(await pg.owner.query(`SELECT
    (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2) AS messages,
    (SELECT count(*)::int FROM finance.analyzer_message WHERE user_id=$1 AND id=$2 AND action_id IS NOT NULL) AS actions,
    (SELECT count(*)::int FROM finance.assistant_run WHERE user_id=$1 AND request_id=$2) AS runs,
    (SELECT count(*)::int FROM commerce.analyzer_request WHERE user_id=$1 AND request_id=$2) AS calls,
    (SELECT count(*)::int FROM commerce.ai_cost_reservation WHERE user_id=$1 AND request_id=$2) AS holds,
    (SELECT count(*)::int FROM commerce.analyzer_usage WHERE user_id=$1 AND request_id=$2) AS usage`,[actor,payload.id])).rows[0];
   assert.equal(journals.actions+journals.calls+journals.holds+journals.usage,0);
   let signedVisible=false;
   if(r.statusCode===200&&row?.state==='completed'){
    const rt=runtime;
    signedVisible=await withinSyntheticCreditActor(pg,actor,async db=>{
     const reader=recognitionPublicationReader({ownerId:actor,chatId,chatEpoch:String(chatEpoch),generation},config.wrappingKey,archive,
      undefined,undefined,true,false,false,undefined,undefined,false,recognitionDeterministicRequestBinding(rt),true,false,false,true,false,false,false,false,true);
     const verified=await reader.readPublication(db,row);
     if(verified.recordedSourceDigest!==admission.sourceDigest||verified.callState||verified.expected.dataRevision!==revision)return false;
     const session=(await db.query('SELECT id FROM identity.auth_session WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',[actor])).rows[0]?.id;
     if(!session)return false;
     const authorize=withNextPublicationSession((c)=>requireDeterministicRecognitionAccess(c,rt,config.pool,actor),actor,session);
     const answer=verified.expected.proposalPreview?await reopenRecognitionDraft(db,reader,verified,payload.text,recognitionWorkBudget(performance.now()+5000),authorize):verified.stored.reply.answer;
     const {answer:seen,...other}=raw as Record<string,unknown>,{answer:_private,...rest}=verified.stored.reply;
     return answer!==null&&same(answer,seen)&&same(other,rest);
    });
   }
   let nativePreview:unknown=null;
   if(verifyNativePreview&&signedVisible){
    const proposal=(raw as {answer?:{proposal?:AssistantProposal}}).answer?.proposal,oracle=original.expected.proposalOracle;
    if(proposal&&oracle){
     const id=randomUUID(),tool={name:'finance_action',answerId:payload.id,intent:proposal.intent};
     const priorActions=await actionsExcept(id),before=await oldEvents();
     // Actual altered intent request, not a simulator or string comparison
     // disguised as authorization. No action may be written on refusal.
     const forged=await publicDiagnosticNativePreview(port,{actionId:id,tool:{...tool,intent:{...proposal.intent,id:randomUUID()}}},origin,cookie);
     assert.equal(forged.statusCode,409);assert.equal((forged.json() as {code?:string}).code,'ANALYZER_PROPOSAL_CHANGED');
     assert.deepEqual(eventDelta(before,await oldEvents()),[]);
     const rPreview=await publicDiagnosticNativePreview(port,{actionId:id,tool},origin,cookie);
     const visible=rPreview.json() as {status?:string;actionId?:string;requiresConfirmation?:boolean;recognitionPreviewOnly?:boolean;impact?:{affectedOperationIds?:string[]}};
     if(rPreview.statusCode===200){
      assert.equal(visible.status,'previewed');assert.equal(visible.actionId,id);assert.equal(visible.requiresConfirmation,true);assert.equal(visible.recognitionPreviewOnly,true);
      assert.deepEqual(eventDelta(before,await oldEvents()),[['finance.action:INSERT',1],['finance.action:UPDATE',1]]);
      assert.deepEqual(await actionsExcept(id),priorActions);
      const journal=(await pg.owner.query("SELECT status,intent->'recognitionPreviewOnly' AS marker FROM finance.action WHERE user_id=$1 AND id=$2",[actor,id])).rows[0];
      assert.equal(journal?.status,'previewed');assert.equal(journal.marker?.requestId,payload.id);assert.equal(journal.marker?.proposalDigest,recognitionDigest(proposal));
      // Exercise the guard inside a transaction explicitly rolled back on
      // any failure. A bug cannot leave an applied operation in this fixture.
      await withinSyntheticCreditActor(pg,actor,async db=>{await assert.rejects(commitFinance(db,actor,{actionId:id}),e=>typeof e==='object'&&e!==null&&'code'in e&&e.code==='RECOGNITION_PREVIEW_ONLY');});
      const repeat=await publicDiagnosticNativePreview(port,{actionId:id,tool},origin,cookie);
      assert.equal(repeat.statusCode,200);assert.deepEqual(repeat.json(),visible);
      const reload=await publicDiagnosticNativePreview(port,{actionId:randomUUID(),tool},origin,cookie);
      assert.equal(reload.statusCode,200);assert.deepEqual(reload.json(),visible);
      assert.deepEqual(eventDelta(before,await oldEvents()),[['finance.action:INSERT',1],['finance.action:UPDATE',1]]);
      const actual=visible.impact?.affectedOperationIds;if(!Array.isArray(actual))throw Error('PUBLIC_SPECIAL_10A_IMPACT_UNPROVED');
      const observed=actual.map(x=>reverse.get(x)??-1).sort((a,b)=>a-b);
      const refs=await Promise.all((oracle.references??[]).map(async ref=>(await reference(ref.kind,ref.name))===acceptanceValueAt(raw,ref.path)));
      if(verifyRulePopulation){
       assert.equal(row.expected.ruleMatchPopulation,recognitionRuleMatchPopulation);
       const terminal=(await pg.owner.query('SELECT id FROM finance.transaction WHERE user_id=$1 AND merged_into_id IS NULL ORDER BY id',[actor])).rows.map(r=>r.id);
       const deps=(await pg.owner.query('SELECT transaction_id AS id FROM finance.analyzer_dependency WHERE user_id=$1 AND message_id=$2 ORDER BY transaction_id',[actor,payload.id])).rows.map(r=>r.id);
       assert.ok(terminal.length>1);assert.deepEqual(deps,terminal);assert.equal((await pg.owner.query('SELECT 1 FROM finance.analyzer_statement_dependency WHERE user_id=$1 AND message_id=$2',[actor,payload.id])).rowCount,0);
       ruleReopens.push({id:payload.id,actionId:id,tool,prior:visible});
      }
      nativePreview={status:'ACTUAL_NONCOMMITTABLE_NATIVE_PREVIEW',forgeryRejected:true,commitDenied:true,idempotent:true,protectedEffectsExceptExactActionJournalVerified:true,
       sourceMatches:oracle.source==='none'&&proposal.sourceAnswerId===null,referencesMatched:refs.filter(Boolean).length,referencesExpected:refs.length,
       impactMatches:oracle.impact===undefined?null:same(observed,[...oracle.impact].sort((a,b)=>a-b)),labelsMatches:oracle.labels===undefined?null:false};
     }else{
      assert.deepEqual(eventDelta(before,await oldEvents()),[]);assert.deepEqual(await actionsExcept(id),priorActions);nativePreview={status:'ACTUAL_PREVIEW_REFUSED',httpStatus:rPreview.statusCode};
     }
    }
   }
   const code=typeof raw==='object'&&raw!==null&&'code'in raw&&typeof raw.code==='string'&&/^[A-Z0-9_]{1,80}$/u.test(raw.code)?raw.code:undefined;
   observations.push({...admission,status:r.statusCode!==200?'AUTHENTIC_HTTP_REFUSAL_NOT_GRADED':signedVisible?'SIGNED_OBSERVATION_NOT_EQUIVALENT':'VISIBLE_NOT_AUTHENTICATED',
    httpStatus:r.statusCode,...(code?{code}:{}),signedVisible,journals,financeUnchanged:true,nativePreview,
    legacyChecks:signedVisible?{failed:evaluateChecks(raw,original.expected.checks),statusMatches:(raw as {result?:{status?:unknown}}).result?.status===original.expected.status}:null,
    originalAssertionsCredited:0,caseGrade:'NOT_RUN'});
  }
  let rulePopulationProof:undefined|{exactOriginals:number;coldNativeReopens:number;revokedAfterChangingNonmatchingOperation:number};
  if(verifyRulePopulation){
   assert.equal(ruleReopens.length,selected.length);
   for(const o of observations){assert.equal(o.signedVisible,true);assert.deepEqual(o.legacyChecks?.failed,[]);}
   // Additional non-oracle compatibility case. Same type of revision, no request to scan saved operations.
   const plainText='Измени правило «Учебное правило»: магазин равен «Тестовый другой магазин»',
    c=await post('/finance/analyzer-chat',{id:randomUUID(),create:true},cookie);assert.equal(c.statusCode,200);
   const plainChat=c.json() as {id:string;chatEpoch:string},plainId=randomUUID();
   const plain=await post('/finance/analyzer-task',{id:plainId,chatId:plainChat.id,chatEpoch:String(plainChat.chatEpoch),generation,globalRevision,text:plainText},cookie);
   assert.equal(plain.statusCode,200);assert.match((plain.json() as {answer:{proposal:AssistantProposal}}).answer.proposal.description[0]!,/не подсчитаны/u);
   const old=(await pg.owner.query(`SELECT t.expected,(SELECT count(*)::int FROM finance.analyzer_dependency d WHERE (d.user_id,d.message_id)=(t.user_id,t.id)) AS n FROM finance.analyzer_task_request t WHERE t.user_id=$1 AND t.id=$2`,[actor,plainId])).rows[0];
   assert.ok(old);assert.equal(old.n,0);assert.equal(Object.hasOwn(old.expected,'ruleMatchPopulation'),false);
   await app.close();retireRecognitionDeterministicRuntime(runtime);runtime=await issueRecognitionApplicationRuntime(config,archive);
   app=await createServer(config,undefined,runtime);assert.equal(await app.fastify.listen({host:publicDiagnosticLoopback,port}),origin);
   for(const o of ruleReopens){const r=await publicDiagnosticNativePreview(port,{actionId:o.actionId,tool:o.tool},origin,cookie);assert.equal(r.statusCode,200);assert.deepEqual(r.json(),o.prior);}
   const nonmatch=(await pg.owner.query("SELECT id FROM finance.transaction WHERE user_id=$1 AND merged_into_id IS NULL AND semantics->'kind'->>'value'<>'purchase' ORDER BY id LIMIT 1",[actor])).rows[0];assert.ok(nonmatch);
   // This mutation is deliberately confined to the disposable test cluster, after all original cases/guarded snapshots.
   // Keep the workspace revision unchanged to prove the finer population pins, never a deployment command.
   assert.equal((await pg.owner.query('UPDATE finance.transaction SET revision=revision+1 WHERE user_id=$1 AND id=$2',[actor,nonmatch.id])).rowCount,1);
   for(const o of ruleReopens){const r=await publicDiagnosticNativePreview(port,{actionId:o.actionId,tool:o.tool},origin,cookie);assert.equal(r.statusCode,409);assert.ok(!(r.json() as {impact?:unknown}).impact);}
   rulePopulationProof={exactOriginals:selected.length,coldNativeReopens:ruleReopens.length,revokedAfterChangingNonmatchingOperation:ruleReopens.length};
  }
  assert.deepEqual(target(),identity);
  return {version:'cashneuro-public-10a-special-preview-stock/1',target:identity,formalAdmission:'NOT_RUN',originalAssertionsCredited:0,providerCalls:0,
   corpus:{cases:plan.manifest.originalCases,turns:plan.manifest.originalTurns,admittedCases:plan.admitted.length},batch,observations,...(rulePopulationProof?{rulePopulationProof}:{})};
 }finally{if(app)await app.close();if(runtime)retireRecognitionDeterministicRuntime(runtime);retireOperatorStatementArchive(archive);archiveKey.fill(0);await pg.close();}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [mode,root,...extra]=process.argv.slice(2);
 if((mode!=='--inventory'&&mode!=='--observe'&&mode!=='--observe-preview'&&mode!=='--observe-preview-batch'&&mode!=='--observe-rule-population')||typeof root!=='string'||!isAbsolute(root)||
  (mode==='--observe-preview-batch'?(extra.length!==1||!/^([1-9][0-9]?)$/u.test(extra[0]!)):extra.length!==0))throw Error('PUBLIC_SPECIAL_10A_USAGE');
 const output=mode==='--inventory'?publicSpecialPreviewInventory(root).manifest:await observePublic10aSpecialPreview(root,mode==='--observe-preview'||mode==='--observe-preview-batch'||mode==='--observe-rule-population',mode==='--observe-preview-batch'?Number(extra[0]):undefined,mode==='--observe-rule-population');
 console.log(JSON.stringify(output));
}
