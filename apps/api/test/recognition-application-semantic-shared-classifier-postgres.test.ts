import {privateNativeExamples} from './recognition-private-native-segment-examples.ts';
import {alternativeExamples} from './recognition-alternative-c07-examples.ts';
/** End-to-end cross-product budget. No balance, cost, request, request ID or
 * assistant reply is pre-installed. The classifier worker independently earns
 * its true reservation and settles against the same actor/month in SQL. */
import {installPrivateNativePairAuthority,installAlternativeFinanceSingleAuthority,installAlternativeFinancePairAuthority,installDeclaredFinanceSingleAuthority,installDeclaredFinancePairAuthority,installRegisteredStatedPairAuthority,installPairedCalculatorAuthority,installStatedCalculatorAuthority} from '../src/analyzer-recognition-stated-application.ts';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createServer} from '../src/server.ts';
import {createRecognitionApplicationSemanticRuntime} from '../src/analyzer-recognition-application-semantic-runtime.ts';
import {retireRecognitionDeterministicRuntime} from '../src/analyzer-recognition-deterministic-runtime.ts';
import {readRecognitionCalendarSnapshots} from '../src/analyzer-recognition-ledger-window.ts';
import {openOperatorStatementArchive,retireOperatorStatementArchive} from '../src/analyzer-statement-source-archive.ts';
import {withinSyntheticCreditActor} from './run-recognition-synthetic-credit-cohort.ts';
import {recordIndependentSyntheticArchive} from './recognition-operator-statement-evidence.ts';
import {setupBudgetedUnifiedObserved,post,scopedQuestion,nativeQuestion,publicQuestion,exactAtoms} from './recognition-budgeted-unified-compound-observer.ts';
import {CLASSIFIER,HOLD,ACTUAL,mixed,native,publicOnly} from './recognition-budgeted-observation-assertions.ts';

for(const lane of ['exact','over'] as const)test('ordinary app uses the classifier and interpreter shared RUB cap: '+lane,{timeout:130_000},async t=>{
 const h=await setupBudgetedUnifiedObserved(t,lane,'one_bank_statements');
 // Original classifier fixture has a tariff and a worker allowlist. The
 // standard app separately requires a current legitimate test entitlement.
 await h.pg.owner.query(`INSERT INTO commerce.manual_grant(id,email,term,access_type,quota_policy,reason,creator,state,user_id,activated_at)
  VALUES($1,$2,'{}','Paid',$4::jsonb,'Synthetic classifier and standard app','synthetic-test','active',$3,clock_timestamp())`,
  [h.owner.id+'-grant',h.owner.email,h.owner.id,JSON.stringify({source:'override',limit:10000})]);
 await h.stageClassifier();
 const nativeId=randomUUID();await h.initializeNativeContext(nativeId);await h.closeBootstrap();
 const before=await h.cost(),start=CLASSIFIER+(lane==='exact'?0n:1n);
 assert.equal(exactAtoms(before),start);
 assert.equal(before.length,1);assert.equal(before[0]?.step,'classification');assert.equal(before[0]?.state,'settled');
 const profile={sourceBank:'tbank',profileId:'synthetic-cross-budget-statement',verifierId:'independent-budget-evidence',
  keyId:'synthetic-cross-budget-receipt',hash:'8'.repeat(64),authority:'trusted_declaration_reader',sourceZone:'Europe/Moscow',tzdb:process.versions.tz!} as const;
 const key=randomBytes(32);
 const snaps=await withinSyntheticCreditActor(h.pg,h.owner.id,db=>readRecognitionCalendarSnapshots(db,{ownerId:h.owner.id,generation:h.seed.generation},h.seed.files));
 assert.equal(snaps.size,2);
 for(const seed of h.seed.seeds){
  const origin=await h.pg.owner.query(`SELECT a.bank_id AS account_bank,f.bank AS file_bank
   FROM finance.account a JOIN finance.ingestion_file f ON f.user_id=a.user_id
   WHERE a.user_id=$1 AND a.id=$2 AND f.id=$3`,[h.owner.id,seed.accountId,seed.fileId]);
  assert.deepEqual(origin.rows,[{account_bank:'tbank',file_bank:'tbank'}]);
 }
 await recordIndependentSyntheticArchive(h.pg.owner,{owner:h.owner.id,generation:h.seed.generation},h.seed.seeds,snaps,profile,key,'7'.repeat(64));
 const archive=openOperatorStatementArchive(profile,key);
 const {profile:role,baseURL,origin,authSecret,wrappingKey,pool,environment}=h.config;
 const config={profile:role,baseURL,origin,authSecret,wrappingKey,pool,environment};
 let observed=0,fault:unknown;let requestId='';
 const rt=await createRecognitionApplicationSemanticRuntime(config,archive,h.assistant,h.owner.id,async wire=>{
  observed++;
  try{
   assert.equal(lane,'exact');
   publicOnly(wire,h);
   const payload=JSON.parse(JSON.parse(wire).messages[1].content);assert.equal(payload.original,publicQuestion);
   const rows=await h.cost();assert.equal(exactAtoms(rows),100_000_000_000n);
   const active=rows.find(x=>x.request_id===requestId);
   assert.equal(active?.state,'reserved');assert.equal(active.reserved_atoms,HOLD.toString());
   return JSON.stringify({tasks:[{action:'explain',subject:'financial_concept',parameters:{financial_question:payload.original}}]});
  }catch(e){fault=e;return null;}
 });
 const terms='Ежемесячный взнос на цель: цель 8800 рублей; начальная сумма 1600 рублей; ставка накоплений 0% годовых; срок накопления 6 месяцев';
 const asked=terms+'. Что получится?';let financial=0;
 installStatedCalculatorAuthority(config,rt,h.assistant,h.owner.id,async wire=>{
  financial++;const data=JSON.parse(JSON.parse(wire).messages[1].content);assert.equal(data.original,asked);assert.deepEqual(data.context,[]);
  return JSON.stringify({tasks:[{action:'compute',subject:'savings',operation:'goal_contribution',parameters:{'savings.target':'880000',
   'savings.initialCapital':'160000','savings.annualRate':'0','savings.months':'6'}}]});
 });
 let pairCalls=0;installPairedCalculatorAuthority(config,rt,h.assistant,h.owner.id,async()=>{pairCalls++;throw new Error('PAIR_MUST_BE_DENIED_BEFORE_DISPATCH');});
 let expandedCalls=0;installRegisteredStatedPairAuthority(config,rt,h.assistant,h.owner.id,async()=>{expandedCalls++;throw new Error('EXTENDED_PAIR_MUST_BE_DENIED_BEFORE_DISPATCH');});
 let declaredCalls=0;installDeclaredFinancePairAuthority(config,rt,h.assistant,h.owner.id,async()=>{declaredCalls++;throw new Error('DECLARED_PAIR_MUST_BE_DENIED_BEFORE_DISPATCH');});
 let declaredSingleCalls=0;installDeclaredFinanceSingleAuthority(config,rt,h.assistant,h.owner.id,async()=>{declaredSingleCalls++;throw new Error('DECLARED_SINGLE_MUST_BE_DENIED_BEFORE_DISPATCH');});
 let alternativeCalls=0;const denyAlternative=async()=>{alternativeCalls++;throw new Error('ALTERNATIVE_MUST_BE_DENIED_BEFORE_DISPATCH');};
 installAlternativeFinanceSingleAuthority(config,rt,h.assistant,h.owner.id,denyAlternative);
 installAlternativeFinancePairAuthority(config,rt,h.assistant,h.owner.id,denyAlternative);
 let privateCalls=0;installPrivateNativePairAuthority(config,rt,h.assistant,h.owner.id,async()=>{privateCalls++;throw new Error('PRIVATE_PAIR_MUST_BE_DENIED_BEFORE_DISPATCH');});
 const server=await createServer(config,undefined,rt),address=await server.fastify.listen({host:'127.0.0.1',port:0});
 try{
  async function fresh(text:string){
   const chatId=randomUUID(),c=await post(address,'/finance/analyzer-chat',{id:chatId,create:true},h.auth.cookie);
   assert.equal(c.status,200,JSON.stringify(c.value));assert.equal(c.value.id,chatId);
   return {id:randomUUID(),chatId,chatEpoch:String(c.value.chatEpoch),generation:h.seed.generation,globalRevision:0,text};
  }
  const ordinary=await fresh(nativeQuestion);native(await post(address,'/finance/analyzer-task',ordinary,h.auth.cookie),ordinary);
  assert.equal(observed,0);assert.deepEqual(await h.cost(),before);
  const p=await fresh(scopedQuestion);requestId=p.id;
  const r=await post(address,'/finance/analyzer-task',p,h.auth.cookie);
  if(fault)throw fault;
  if(lane==='exact'){
   mixed(r,p);assert.equal(observed,1);
   const settled=await h.cost(),row=settled.find(x=>x.request_id===p.id);assert.equal(row?.state,'settled');
   assert.equal(row.settled_atoms,ACTUAL.toString());assert.equal(exactAtoms(settled),CLASSIFIER+ACTUAL);
   const next=await fresh(scopedQuestion),denied=await post(address,'/finance/analyzer-task',next,h.auth.cookie);
   assert.equal(denied.status,409,JSON.stringify(denied.value));assert.equal(denied.value.code,'AI_USER_COST_EXHAUSTED');
   assert.deepEqual(await h.cost(),settled);assert.equal(observed,1);
  }else{
   assert.equal(r.status,409,JSON.stringify(r.value));assert.equal(r.value.code,'AI_USER_COST_EXHAUSTED');
   assert.equal(observed,0);assert.deepEqual(await h.cost(),before);
  }
  const beforeTerms=await h.cost(),literal=await fresh(terms),direct=await post(address,'/finance/analyzer-task',literal,h.auth.cookie);
  assert.equal(direct.status,200);assert.equal((direct.value.result as {understandingCalls:number}).understandingCalls,0);assert.equal(financial,0);assert.deepEqual(await h.cost(),beforeTerms);
  const actual=await fresh(asked),answer=await post(address,'/finance/analyzer-task',actual,h.auth.cookie);
  if(lane==='exact'){
   // After 64 RUB of classification + 11.84 RUB of actual glossary use, 35.20 RUB cannot be reserved.
   assert.equal(answer.status,409,JSON.stringify(answer.value));assert.equal(answer.value.code,'AI_USER_COST_EXHAUSTED');assert.deepEqual(await h.cost(),beforeTerms);assert.equal(financial,0);
  }else{
   // The independently fixed 35.20 RUB stated-terms wire still fits after the 36 RUB public quote was refused.
   assert.equal(answer.status,200,JSON.stringify(answer.value));assert.equal(financial,1);const value=answer.value.answer as {calculation:{metrics:{metricId:string;value:string}[]}};
   assert.equal(value.calculation.metrics.find(m=>m.metricId==='monthly_addition')?.value,'120000');const after=await h.cost(),row=after.find(x=>x.request_id===actual.id);
   assert.deepEqual([row?.reserved_atoms,row?.settled_atoms],['35200000000',ACTUAL.toString()]);assert.equal(exactAtoms(after),CLASSIFIER+1n+ACTUAL);
  }
  const currentCost=await h.cost(),pair=await fresh('Посчитай 15% от 2847 рублей; отдельно: '+asked),refused=await post(address,'/finance/analyzer-task',pair,h.auth.cookie);
  assert.equal(refused.status,409,JSON.stringify(refused.value));assert.equal(refused.value.code,'AI_USER_COST_EXHAUSTED');
  assert.equal(pairCalls,0);assert.deepEqual(await h.cost(),currentCost);
  const extra=await fresh('размер подушки: траты в месяц: 1250,50 рублей в месяц; месяцев резерва: 3 месяца; свободные средства: 1000 рублей. Что получится?; отдельно: Посчитай 15% от 2847 рублей');
  const deniedExpanded=await post(address,'/finance/analyzer-task',extra,h.auth.cookie);assert.equal(deniedExpanded.status,409,JSON.stringify(deniedExpanded.value));
  assert.equal(deniedExpanded.value.code,'AI_USER_COST_EXHAUSTED');assert.equal(expandedCalls,0);assert.deepEqual(await h.cost(),currentCost);
  const current=await fresh('доступность покупки: цена покупки: 10000 рублей; свободные средства: 12000 рублей; доход на руки: 5000 рублей в месяц; расходы на жизнь: 4000 рублей в месяц; защищенный остаток: 3000 рублей; горизонт сценария: 3 месяца. Что получится?; отдельно: Посчитай 15% от 2847 рублей');
  const deny=await post(address,'/finance/analyzer-task',current,h.auth.cookie);assert.equal(deny.status,409,JSON.stringify(deny.value));assert.equal(deny.value.code,'AI_USER_COST_EXHAUSTED');
  assert.equal(declaredCalls,0);assert.deepEqual(await h.cost(),currentCost);
  const single=await fresh('доступность покупки: цена покупки: 10000 рублей; свободные средства: 12000 рублей; доход на руки: 5000 рублей в месяц; расходы на жизнь: 4000 рублей в месяц; защищенный остаток: 3000 рублей; горизонт сценария: 3 месяца. Что получится?');
  const deniedSingle=await post(address,'/finance/analyzer-task',single,h.auth.cookie);assert.equal(deniedSingle.status,409,JSON.stringify(deniedSingle.value));assert.equal(deniedSingle.value.code,'AI_USER_COST_EXHAUSTED');
  assert.equal(declaredSingleCalls,0);assert.deepEqual(await h.cost(),currentCost);
  const termsAlternative=alternativeExamples[0]![1].replace(/^(?:Рассчитай|Посчитай|Вычисли) /u,'')+'. Что получится?';
  for(const text of [termsAlternative,termsAlternative+'; отдельно: Посчитай 15% от 2847 рублей']){
   const q=await fresh(text),answer=await post(address,'/finance/analyzer-task',q,h.auth.cookie);assert.equal(answer.status,409,JSON.stringify(answer.value));assert.equal(answer.value.code,'AI_USER_COST_EXHAUSTED');
   assert.equal(alternativeCalls,0);assert.deepEqual(await h.cost(),currentCost);
  }
  const privatePair=await fresh(privateNativeExamples[0]![1]+'; отдельно: '+termsAlternative);
  const deniedPrivate=await post(address,'/finance/analyzer-task',privatePair,h.auth.cookie);assert.equal(deniedPrivate.status,409,JSON.stringify(deniedPrivate.value));assert.equal(deniedPrivate.value.code,'AI_USER_COST_EXHAUSTED');
  assert.equal(privateCalls,0);assert.deepEqual(await h.cost(),currentCost);
  assert.deepEqual(h.counters(),{classifier:1,outbound:0});
 }finally{await server.close();retireRecognitionDeterministicRuntime(rt);retireOperatorStatementArchive(archive);key.fill(0);}
});
