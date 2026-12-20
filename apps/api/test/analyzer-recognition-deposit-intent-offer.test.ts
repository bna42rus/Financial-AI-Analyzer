import {strict as assert} from 'node:assert';
import {isDeepStrictEqual} from 'node:util';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {AssistantError} from '../../../packages/analyzer/src/assistant-plan.ts';
import {admitRecognitionDepositIntentCandidate,bindRecognitionCalculatorQuery,proveRecognitionDepositIntentOffer,
 verifyRecognitionCalculatorCandidate} from '../src/analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorExecutionPorts} from '../src/analyzer-recognition-calculator-execution.ts';
import {projectRecognition,recognitionExecutionKey,recognitionResultKey} from '../src/analyzer-recognition-catalogue.ts';
import {partitionRecognitionQuotedReply,partitionRecognitionReply} from '../src/analyzer-recognition-cases.ts';
import {prepareRecognitionDispatch,recognitionContract,recognitionDispatchBody} from '../src/analyzer-recognition-dispatch.ts';
import type {RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from '../src/analyzer-recognition-extraction-source.ts';
import {recognitionNativeCalculator} from '../src/analyzer-recognition-native-calculators.ts';
import {coordinateRecognitionTurn,isIssuedRecognitionStaged} from '../src/analyzer-recognition-turn.ts';
import type {RecognitionCoordinatorPorts} from '../src/analyzer-recognition-turn.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';

const certificate:RecognitionCertificate={
 contract:recognitionContract,primaryProfileId:'deposit-offer-offline',revision:'test/deposit-offer/1',deploymentScope:'test',
 provider:'cloud',endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',
 model:'offline-deposit-intent-only',counterId:'test-counter',templateHash:'test-template',
 pathMaxRequestBytes:262144,maxRequestBytes:262144,contextLimit:16000,outputLimit:1000,p95Ms:2000,timeoutMs:10000,
 features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'},
};
const basis={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,
 globalRevision:0,checkpointHead:null,checkpointMac:null};
const budget=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
const terms='Вклад: сумма 100000 рублей; ставка 12% годовых; срок 12 месяцев; капитализация нет';
const question=terms+'. Что получится к концу срока?';
const alternate='Депозит: срок 12 месяцев; капитализация нет; ставка 12% годовых; сумма 100000 рублей; Какой будет итог?';
const rawParams={'deposit.principal':'100000 рублей','deposit.annualRate':'12% годовых','deposit.months':'12 месяцев','deposit.capitalization':'нет'};
const nativeParams={'deposit.principal':'10000000','deposit.annualRate':'12','deposit.months':'12','deposit.capitalization':false};
const family={action:'compute',subject:'deposit',operation:'deposit_projection'};
const candidate={...family,parameters:rawParams};
const makeWire=(row:JsonObject=candidate)=>JSON.stringify({tasks:[row]});
const dormant='offline-proof/no-provider';
type Ports=RecognitionCoordinatorPorts<typeof dormant>;
type Staged=Parameters<Ports['commit']>[1];
type Proven=NonNullable<ReturnType<typeof admitRecognitionDepositIntentCandidate>>;
function extract(text:string,frame:RecognitionSourceFrame,entities:{id:string;name:string;role:string}[]=[]){
 const issued=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},budget());
 assert.equal(issued.status,'issued');return issued.source;
}
function harness(original:string,raw=makeWire(),options:{deliveryUnknown?:true;denyAfterSend?:true;off?:true;noCertificate?:true;tooManyTokens?:true}={}){
 let allowed=true,uncertainDelivery=false,source:RecognitionExtractionSource|undefined,p:Proven|null=null,
  o:ReturnType<typeof proveRecognitionDepositIntentOffer>=null;
 let saved:Staged|null=null,frameForReplay:RecognitionSourceFrame|undefined;
 const events={projects:0,dispatches:0,verified:0,executed:0,commits:0,releases:0};
 const proofFacts={origin:'local',access:'allowed',schemaOK:true,catalogComplete:true,representable:'true',sourceIntact:true,
  budgetAvailable:true,proofPossible:true,action:'compute'} as const;
 const native=recognitionCalculatorExecutionPorts();
 const ports:Ports={
  now:()=>performance.now(),
  authorize:async()=>allowed,
  claim:async frame=>uncertainDelivery?{state:'blocked'}:saved?isDeepStrictEqual(frameForReplay,{requestId:frame.requestId,sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest})?
   {state:'replay',result:saved}:{state:'blocked'}:{state:'claimed',ticket:dormant},
  async extract(original,frame){
   source=extract(original,frame);
   return {sourceDigest:frame.sourceDigest,basisDigest:frame.basisDigest,evidence:{}};
  },
  async bind(envelope,frame,w){
   const local=bindRecognitionCalculatorQuery(source!,frame.basis,w);
   if(local.status==='proven')p=local;
   else if(!options.off)o=proveRecognitionDepositIntentOffer(source!,frame.basis,w);
   return {...envelope,partition:p?'exact_partition':'opaque',branches:[{id:'calculator',nodes:p?[p.node]:[],
    facts:{...proofFacts,proof:p?'true':'unknown',modelPermitted:!!o&&!p}}]};
  },
  async resolve(){return assert.fail('Unexpected repair, authorization or catalogue request');},
  async project(needs){
   assert.ok(o&&needs.length===1&&needs[0]!.id==='calculator'&&!needs[0]!.nodes.length);events.projects++;
   return {candidates:['calc:deposit'],complete:true,context:[],canValidate:true,fullSource:true,requiredFeatures:[]};
  },
  async countTokens(_body,wireDigest){
   return {wireDigest,model:certificate.model,method:'exact',counterId:certificate.counterId,templateHash:certificate.templateHash,
    inputBound:options.tooManyTokens?certificate.contextLimit:1600};
  },
  async dispatch(quote,ticket){
   assert.equal(ticket,dormant);
   const payload=JSON.parse(JSON.parse(recognitionDispatchBody(quote,certificate)).messages[1].content);
   assert.equal(payload.original,original,'no rewriting, truncation or hidden terms');
   assert.deepEqual(Object.keys(payload).sort(),['context','original','registry']);
   assert.deepEqual(payload.context,[]);
   assert.deepEqual(Object.keys(payload.registry.signatures),['calc:deposit_projection']);
   assert.deepEqual(payload.registry.index.computeBySubject,{deposit:['deposit_projection']});
   events.dispatches++;
   if(options.denyAfterSend)allowed=false;
   if(options.deliveryUnknown){uncertainDelivery=true;throw new AssistantError('ASSISTANT_DELIVERY_UNKNOWN');}
   return {value:raw};
  },
  sourceCase:()=>o?'deposit':null,
  async verifyCandidate(rows,projection,needs,envelope,local,frame,w){
   assert.ok(o&&needs.length===1&&local.length===1&&!local[0]!.nodes.length);events.verified++;
   p=admitRecognitionDepositIntentCandidate(o,rows,projection,source!,frame.basis,w);
   return {...envelope,partition:'exact_partition',fullCoverage:!!p,localPreserved:true,branches:p?
    [{id:'calculator',nodes:[p.node],facts:{...proofFacts,proof:p.node.proof,modelPermitted:false,hardChecks:['pass','pass','pass','pass','pass','pass','pass','pass','pass']}}]:[]};
  },
  async resolveData(){return assert.fail('No account or financial source reads');},
  async resolveViewsAndCommands(){return assert.fail('No command or view');},
  async graph(outcomes){
   assert.ok(p&&outcomes.length===1&&isDeepStrictEqual(outcomes[0]?.nodes,[p.node]));
   return {nodes:[p.node],bindings:[]};
  },
  planProof:{current:async()=>allowed,verifyBinding:async()=>false,async verifyNode(n,d,f,w){
   return !!p&&d.key===recognitionExecutionKey(p.node)&&f.basisDigest===p.frame.basisDigest&&f.sourceDigest===p.frame.sourceDigest&&
    isDeepStrictEqual(n,p.node)&&verifyRecognitionCalculatorCandidate(p,p.expectedTask,w);
  }},
  execution:()=>({...native,claimExecution:async()=>allowed,current:async()=>allowed,verifyResultBinding:async()=>false,
   async materialize(){return assert.fail('No Ref/history/derived financial operand');},
   validateMaterialized:async(_s,_d,receipts)=>receipts.length===0,
   async invoke(...xs){events.executed++;return native.invoke(...xs);},classifyError:async()=>'global'}),
  async commit(_,result,current){
   if(!await current()||!source||!isIssuedRecognitionStaged(result,source.frame))return false;
   events.commits++;saved=result;frameForReplay=source.frame;return true;
  },
  async release(){events.releases++;},
 };
 const input={requestId:'synthetic-deposit-interpretation',basis,original,deadline:performance.now()+12000,tailMs:1000,
  certificate:options.noCertificate?null:certificate,deploymentScope:'test',primaryProfileId:certificate.primaryProfileId,maxOutputTokens:200};
 return {events,run:()=>coordinateRecognitionTurn(input,ports),proof:()=>p,retire:()=>source&&retireRecognitionExtractionSource(source)};
}
function amount(r:Awaited<ReturnType<ReturnType<typeof harness>['run']>>){
 assert.equal(r.status,'committed');const root=r.result.execution?.outputs[0];assert.ok(root);
 const o=root.outputs.find(o=>o.key===recognitionResultKey);assert.ok(o?.fact.quality==='exact'&&o.fact.type==='display_result');
 return {r:r.result,output:o,fact:o.fact};
}
test('exact local deposit dispatches zero; a genuinely ambiguous outcome has one bound mock interpretation with native money only',async()=>{
 const direct=harness('Рассчитай '+terms+'.'),local=await direct.run();
 assert.equal((amount(local).fact.value as JsonObject).endingMinor,'11200000');
 assert.equal(direct.events.dispatches,0);assert.equal(direct.events.projects,0);
 for(const [text,wire] of [[question,makeWire()], [alternate,makeWire({...family,id:'calculator',parameters:nativeParams})]] as const){
  const h=harness(text,wire),a=amount(await h.run());
  assert.equal((a.fact.value as JsonObject).endingMinor,'11200000');
  assert.equal(a.fact.referenceEligible,false);assert.equal(a.output.key,recognitionResultKey);
  assert.deepEqual(a.r.execution?.metrics,{invocations:1,materializations:0});
  assert.deepEqual(a.r.execution?.outputs[0]?.outputs.map(o=>o.key),[recognitionResultKey]);
  assert.match(recognitionNativeCalculator('deposit')!.render(a.fact.value as never),/112[\s\u00a0]000/u);
  assert.deepEqual(h.proof()?.node.parameters,nativeParams);
  assert.equal(h.proof()?.node.proof,'model_only');
  assert.equal(a.r.outcomes[0]?.status,'interpreted_needs_compilation');
  const witness=h.proof()?.obligations.find(o=>o.atom.role==='interpreted_same_deposit_ending');
  assert.ok(witness);assert.match(text.slice(witness.start,witness.end),/\?$/u);
  h.retire();assert.equal((await h.run()).status,'replay');
  assert.deepEqual(h.events,{projects:1,dispatches:1,verified:1,executed:1,commits:1,releases:0});
 }
});
test('question-first requires a complete stated deposit and preserves the exact original question and amounts',async()=>{
 const premises='Депозит: срок 8 месяцев; ставка 15% годовых; капитализация нет; сумма 84000 рублей';
 const wire=makeWire({...family,parameters:{'deposit.principal':'84000 рублей','deposit.annualRate':'15% годовых',
   'deposit.months':'8 месяцев','deposit.capitalization':'нет'}});
 const heading='Каков же итог в конце срока?';
 const original=heading+'\u00a0'+premises+'.';
 const h=harness(original,wire),a=amount(await h.run());
 assert.equal((a.fact.value as JsonObject).endingMinor,'9240000');
 assert.equal(a.fact.referenceEligible,false);
 const witness=h.proof()?.obligations.find(o=>o.atom.role==='interpreted_same_deposit_ending');
 assert.deepEqual(witness&&[witness.start,witness.end],[0,heading.length]);
 for(const obligation of h.proof()?.obligations.filter(o=>o.atom.kind==='parameter')??[])
  assert.ok(obligation.start>heading.length&&obligation.end<=original.length,obligation.id);
 assert.deepEqual(h.events,{projects:1,dispatches:1,verified:1,executed:1,commits:1,releases:0});

 for(const bad of [
  'Для моего счета. '+original, 'Не '+original, heading+premises, original+' Переведи деньги.',
  original+' Какой будет итог?', 'И '+original, original.replace('15% годовых','15%'),
  original.replace('15% годовых','15% годовых?'), original.replace('8 месяцев','8 месяцев？'),
  original.replace('84000 рублей','84000 рублей?'), original.replace('\u00a0','\u200b'),
  original.replace('Депозит:','Рассчитай депозит:'), original.replace('Депозит:','Кредит:'),
  original.replace('Каков же итог в конце срока?', 'Сколько составят проценты?'),
 ]){
  const n=harness(bad,wire),declined=await n.run();
  assert.equal(declined.status,'committed',bad);assert.equal(declined.result.planDigest,null,bad);
  assert.equal(n.events.projects,0,bad);assert.equal(n.events.dispatches,0,bad);assert.equal(n.events.executed,0,bad);
 }
});
test('incomplete terms, clearly different outcomes, extra conditions and user/account lookalikes offer no model',async()=>{
 for(const bad of [
  question.replace('12% годовых','12%'),question.replace('12% годовых','0%'),question.replace('12% годовых','12% в месяц'),
  terms+'?; Что получится к концу срока?',terms+'？; Какой будет итог?',
  question.replace('12% годовых;','12% годовых?;'),
  question.replace('100000 рублей','100000 долларов'),question.replace('100000 рублей','100000'),
  question.replace('; капитализация нет',''),question.replace('сумма 100000 рублей','сумма 100000 рублей; сумма 2000 рублей'),
  question.replace('Что получится к концу срока?','Сколько составят проценты по вкладу?'),
  question.replace('Что получится к концу срока?','Что получится к концу срока и какой вклад выгоднее?'),
  question+' А продли его.',question.replace('Вклад:','Мой вклад:'),'Рассчитай '+question,'Не '+question,
  question.replace('Вклад:','Вклад «банк»:'),
 ]){
  const h=harness(bad),r=await h.run();assert.equal(r.status,'committed',bad);assert.equal(r.result.planDigest,null,bad);
  assert.equal(h.events.dispatches,0,bad);assert.equal(h.events.executed,0,bad);
 }
 const noCertificate=harness(question,makeWire(),{noCertificate:true});
 assert.equal((await noCertificate.run()).status,'committed');assert.equal(noCertificate.events.dispatches,0);
 const disabled=harness(question,makeWire(),{off:true});assert.equal((await disabled.run()).status,'committed');
 assert.equal(disabled.events.dispatches,0);
 const oversized=harness(question,makeWire(),{tooManyTokens:true});assert.equal((await oversized.run()).status,'committed');
 assert.equal(oversized.events.projects,1);assert.equal(oversized.events.dispatches,0);assert.equal(oversized.events.executed,0);
});
test('same intent lane carries an externally unchangeable monthly contribution, not a second meaning for net interest',async()=>{
 const q=terms+'; ежемесячное пополнение: 200 рублей в месяц. Какой получится результат в конце срока?';
 const params={...rawParams,'deposit.monthlyAddition':'200 рублей в месяц'};
 const accepted=harness(q,makeWire({...family,parameters:params}));
 const a=amount(await accepted.run());
 assert.equal((a.fact.value as JsonObject).endingMinor,'11453200');
 assert.equal((a.fact.value as JsonObject).interestMinor,'1213200');
 assert.equal(accepted.events.dispatches,1);assert.equal(accepted.events.executed,1);
 for(const supplied of [rawParams,{...params,'deposit.monthlyAddition':'0 рублей'}]){
  const h=harness(q,makeWire({...family,parameters:supplied})),r=await h.run();
  assert.equal(r.status,'committed');assert.equal(r.result.execution,null);
  assert.equal(h.events.dispatches,1);assert.equal(h.events.executed,0);
 }
});
test('the mock can select only the offered interpretation or decline; protocol mutations never execute',async()=>{
 for(const raw of [
  makeWire({...candidate,parameters:{...rawParams,'deposit.principal':'1 рубль'}}),
  makeWire({...candidate,parameters:{...rawParams,'deposit.annualRate':'12% в месяц'}}),
  makeWire({...candidate,parameters:{...rawParams,'deposit.capitalization':true}}),
  makeWire({...candidate,parameters:{...rawParams,'deposit.monthlyAddition':'200 рублей'}}),
  makeWire({...candidate,parameters:{...rawParams,'deposit.principal':{ref:'earlier',output:'report.total'}}}),
  makeWire({...candidate,operation:'deposit'}),makeWire({...candidate,subject:'loan'}),makeWire({...candidate,id:'invented'}),
  makeWire({...candidate,emit:false}),makeWire({...candidate,endingMinor:'11200000'}),
  makeWire({...candidate,conditions:{rows:{field:'period',op:'eq',value:{start:'2025-01-01',end:'2026-01-01'}}}}),
  JSON.stringify({tasks:[candidate,{...candidate,id:'other'}]}),JSON.stringify({tasks:[candidate],issues:[]}),
  JSON.stringify({tasks:[],issues:[]}),'{',
 ]){
  const h=harness(question,raw),a=await h.run();assert.equal(a.status,'committed',raw);
  assert.equal(a.result.execution,null,raw);assert.equal(a.result.outcomes[0]?.status,'unresolved',raw);
  assert.equal(h.events.dispatches,1,raw);assert.equal(h.events.executed,0,raw);
  assert.equal((await h.run()).status,'replay');assert.equal(h.events.dispatches,1);
 }
 const lost=harness(question,makeWire(),{deliveryUnknown:true}),a=await lost.run();
 assert.deepEqual(a,{status:'blocked',detail:'delivery_unknown'});
 assert.deepEqual(await lost.run(),{status:'blocked',detail:'request_in_progress'});
 assert.equal(lost.events.dispatches,1);assert.equal(lost.events.commits,0);
 const expired=harness(question,makeWire(),{denyAfterSend:true}),r=await expired.run();assert.equal(r.status,'blocked');
 assert.equal(expired.events.dispatches,1);assert.equal(expired.events.verified,0);assert.equal(expired.events.executed,0);assert.equal(expired.events.commits,0);
});
test('offer is a current frame, is not an executable node and cannot be copied, widened or consumed a second time',async()=>{
 const frame={requestId:'offer',basisDigest:recognitionDigest(basis),sourceDigest:recognitionDigest(question)};
 const s=extract(question,frame),b=budget(),offer=proveRecognitionDepositIntentOffer(s,basis,b);
 assert.ok(offer);assert.equal('node' in offer,false);
 assert.equal(proveRecognitionDepositIntentOffer(s,basis,b),null,'one offer per issued source');
 assert.equal(proveRecognitionDepositIntentOffer(structuredClone(s),basis,b),null);
 assert.equal(proveRecognitionDepositIntentOffer(extract(question,frame,[{id:'own',name:'Вклад',role:'account'}]),basis,b),null);
 const different={...basis,checkpointHead:'another-head',checkpointMac:'other'};
 assert.equal(proveRecognitionDepositIntentOffer(extract(question,{...frame,basisDigest:recognitionDigest(different)}),different,b),null);
 const pb={...frame,contextDigest:recognitionDigest([])};
 const project=projectRecognition({candidates:['calc:deposit'],complete:true},pb,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
 assert.equal(project.status,'projection_ready');
 const qualify=async(projection:typeof project.projection)=>{
  const prepared=await prepareRecognitionDispatch({original:question,context:[],projection,basis:pb,deadline:performance.now()+12000,
    tailMs:1000,primaryProfileId:certificate.primaryProfileId,deploymentScope:'test',requiredFeatures:[],maxOutputTokens:200},
    certificate,{now:()=>performance.now(),current:async()=>true,
    countTokens:async(_body,wireDigest)=>({wireDigest,model:certificate.model,method:'exact',
      counterId:certificate.counterId,templateHash:certificate.templateHash,inputBound:1600})});
  assert.equal(prepared.status,'ready');
  return partitionRecognitionQuotedReply(makeWire(),prepared.quote,projection,b,()=> 'deposit');
 };
 const parsedOnly=partitionRecognitionReply(makeWire(),project.projection,pb,b,()=> 'deposit');
 const partition=await qualify(project.projection);
 assert.equal(partition.rows[0]?.status,'candidate');
 assert.deepEqual(parsedOnly,partition);
 assert.equal(admitRecognitionDepositIntentCandidate(offer,parsedOnly,project.projection,s,basis,b),null);
 assert.equal(admitRecognitionDepositIntentCandidate(offer,structuredClone(partition),project.projection,s,basis,b),null);
 assert.equal(admitRecognitionDepositIntentCandidate(structuredClone(offer),partition,project.projection,s,basis,b),null);
 assert.equal(admitRecognitionDepositIntentCandidate(offer,partition,project.projection,extract(question,frame),basis,b),null);
 const broader=projectRecognition({candidates:['calc:deposit_projection'],complete:true},pb,[],recognitionWire.bytePolicy.semanticMaxRequestBytes);
 assert.equal(broader.status,'projection_ready');assert.ok(broader.projection.allowedCases['calc:deposit_projection']!.length>1);
 const broadSource=extract(question,frame),broadOffer=proveRecognitionDepositIntentOffer(broadSource,basis,b)!;
 assert.equal(admitRecognitionDepositIntentCandidate(broadOffer,partition,broader.projection,broadSource,basis,b),null);
 const broadPartition=await qualify(broader.projection);
 assert.equal(admitRecognitionDepositIntentCandidate(broadOffer,broadPartition,broader.projection,broadSource,basis,b),null);
 assert.equal(admitRecognitionDepositIntentCandidate(broadOffer,partition,project.projection,broadSource,basis,b),null);

 assert.ok(admitRecognitionDepositIntentCandidate(offer,partition,project.projection,s,basis,b));
 assert.equal(admitRecognitionDepositIntentCandidate(offer,partition,project.projection,s,basis,b),null);
 const original=extract(question,frame),fresh=proveRecognitionDepositIntentOffer(original,basis,b)!;
 retireRecognitionExtractionSource(original);
 assert.equal(admitRecognitionDepositIntentCandidate(fresh,partition,project.projection,original,basis,b),null);
});
