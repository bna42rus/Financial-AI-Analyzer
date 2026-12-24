import assert from 'node:assert/strict';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {offerStatedCalculatorIntent,bindRecognitionCalculatorQuery,admitStatedCalculatorIntent} from '../src/analyzer-recognition-calculator-binding.ts';
import {statedSingletonOutputBound} from '../src/analyzer-recognition-stated-application.ts';
import {recognitionExecutionKey,projectRecognition} from '../src/analyzer-recognition-catalogue.ts';
import {invokeRecognitionCalculator} from '../src/analyzer-recognition-calculators.ts';
import {issueRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {partitionRecognitionQuotedReply} from '../src/analyzer-recognition-cases.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
import {recognitionContract,prepareRecognitionDispatch,type RecognitionCertificate} from '../src/analyzer-recognition-dispatch.ts';
import {declaredExamples,declaredReplies,olderScalarExamples,olderScalarReplies} from './recognition-declared-finance-examples.ts';
const budget=()=>recognitionWorkBudget(1000,()=>0,65_536),base={registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),checkpointHead:null,checkpointMac:null};
function extract(text:string){const frame={requestId:'declared-single',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(base)};
 const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(r.status,'issued');return r.source;}
const cert:RecognitionCertificate={contract:recognitionContract,primaryProfileId:'local',revision:'local',deploymentScope:'test',provider:'cloud',
 endpoint:'https://foundation-models.api.cloud.ru/v1/chat/completions',model:'unconnected-test',counterId:'fixture',templateHash:'single-layout',maxRequestBytes:262144,pathMaxRequestBytes:262144,contextLimit:8000,outputLimit:2048,p95Ms:25,timeoutMs:800,features:[],price:{currency:'RUB',version:'not-paid',inputRubPerMillion:'1',outputRubPerMillion:'1'}};
const ports={now:()=>1,current:async()=>true,countTokens:async(_b:string,wireDigest:string)=>({wireDigest,model:cert.model,method:'exact' as const,counterId:cert.counterId,templateHash:cert.templateHash,inputBound:550})};
function clause(text:string){return text.replace(/^(?:Посчитай|Вычисли|Рассчитай) /u,'');}
async function run(text:string,task:JsonObject){
 const s=extract(text);assert.equal(offerStatedCalculatorIntent(s,base,budget()),null);
 const o=offerStatedCalculatorIntent(s,base,budget(),true);assert.ok(o,text);assert.equal(o.version,'cashneuro-stated-calculator-intent/2');
 const maxOutputTokens=statedSingletonOutputBound(o,s);assert.ok(maxOutputTokens);
 const body=JSON.stringify({tasks:[task]});assert.ok(Buffer.byteLength(body)<=maxOutputTokens);
 const qb={...s.frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:[o.candidate],complete:true},qb,[],cert.maxRequestBytes);
 assert.equal(p.status,'projection_ready');
 const q=await prepareRecognitionDispatch({original:text,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:cert.primaryProfileId,requiredFeatures:[],maxOutputTokens,deadline:13000,tailMs:2000},cert,ports);
 assert.equal(q.status,'ready');assert.equal(JSON.parse(JSON.parse(q.quote.body).messages[1].content).original,text);
 const decoded=partitionRecognitionQuotedReply(body,q.quote,p.projection,budget(),()=>o.owner),result=admitStatedCalculatorIntent(o,decoded,p.projection,s,base,budget());
 assert.equal(admitStatedCalculatorIntent(o,decoded,p.projection,s,base,budget()),null);return result;
}
for(const [owner,text] of [...declaredExamples,...olderScalarExamples])test('single declared C07 preserves complete source and native calculation: '+owner,async()=>{
 const literal=bindRecognitionCalculatorQuery(extract(text),base,budget());assert.equal(literal.status,'proven');
 assert.equal(offerStatedCalculatorIntent(extract(text),base,budget(),true),null);
 for(const original of [clause(text)+'. Что получится?','Какой будет итог? '+clause(text)]){
  const task=Object.hasOwn(declaredReplies,owner)?(declaredReplies as unknown as Record<string,JsonObject>)[owner]!:literal.expectedTask;
  const proved=await run(original,task);assert.ok(proved,owner);
  assert.equal(proved.node.operation,owner);assert.equal(proved.node.proof,'model_only');assert.deepEqual(proved.node.parameters,literal.node.parameters);
  assert.deepEqual(invokeRecognitionCalculator(recognitionExecutionKey(proved.node),proved.node.variant!,proved.node.parameters!,budget()),
   invokeRecognitionCalculator(recognitionExecutionKey(literal.node),literal.node.variant!,literal.node.parameters!,budget()));
 }
});
test('single version does not dispatch when stated conditions incomplete, dependent, mixed, quoted or historical',async()=>{
 const t=clause(declaredExamples.find(x=>x[0]==='credit_holiday')![1]);
 for(const malformed of [t.replace('12% годовых','12% в месяц'),t.replace('новый срок после каникул: 12 месяцев','новый срок после каникул: из прошлого расчета'),t.replace('без погашения тела в период каникул; ',''),t.replace('присоединить проценты к долгу','«присоединить проценты к долгу»'),t+'. Что получится?; отдельно: Посчитай 15% от 2847 рублей'])assert.equal(offerStatedCalculatorIntent(extract(malformed+'. Что получится?'),base,budget(),true),null);
 const correct=t+'. Что получится?',forged={...declaredReplies.credit_holiday,parameters:{...declaredReplies.credit_holiday.parameters,'loan.holidayMonths':'3'}} as JsonObject;
 assert.equal(await run(correct,forged),null);
 const source=extract(correct);assert.equal(offerStatedCalculatorIntent(source,{...base,checkpointHead:'other'},budget(),true),null);
});
import {starterCategories} from '../../../packages/finance-core/src/starter.ts';
import {issueRecognitionCatalogSource} from '../src/analyzer-recognition-entity-source.ts';
test('new singleton permits only exact manual finance wording, not a homonymous account or a category lookup',()=>{
 const stock=Object.entries(starterCategories).flatMap(([role,groups])=>groups.flatMap((group,i)=>group.map((name,j)=>({role,name,id:role+':'+i+':'+j,parentId:j?role+':'+i+':0':null}))));
 function src(original:string,account:string|null){
  const accounts=account?[{id:'secret-single-account-test',name:account}]:[];
  const x=issueRecognitionCatalogSource({requestId:'stock-single',sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(base)},original,
   {catalog:{accounts,categories:stock,counterparties:[]},exactNames:{categories:new Set(stock.map(x=>x.id)),accounts:new Set(accounts.map(x=>x.id)),counterparties:new Set<string>()}},budget());
  assert.equal(x.status,'issued');return x.source;
 }
 const source=clause(declaredExamples.find(x=>x[0]==='credit_holiday')![1])+'. Что получится?';
 const s=src(source,null);assert.ok(s.evidence.lexical.some(e=>e.kind==='entity'&&s.evidence.text.slice(e.start,e.end)==='проценты'));
 assert.equal(offerStatedCalculatorIntent(s,base,budget()),null);
 assert.ok(offerStatedCalculatorIntent(s,base,budget(),true));
 for(const name of ['Проценты','отсрочка'])assert.equal(offerStatedCalculatorIntent(src(source,name),base,budget(),true),null);
 for(const text of [source.replace('присоединить проценты к долгу','проценты'),source.replace('присоединить проценты к долгу','присоединить «Проценты» к долгу'),source.replace('0 рублей.','0 рублей; из категории Проценты.')])
  assert.equal(offerStatedCalculatorIntent(src(text,null),base,budget(),true),null);
});
test('a fresh registered scalar title and complete independent assignments preserve native values and the original source spans',()=>{
 for(const [owner,original] of olderScalarExamples){
  const literal=bindRecognitionCalculatorQuery(extract(original),base,budget());assert.equal(literal.status,'proven');
  const bare=clause(original),colon=bare.indexOf(':'),head=bare.slice(0,colon+1),fields=bare.slice(colon+1).split(';');
  for(const joiner of [':',' = ',' — ']){
   const text=head+' '+[...fields].reverse().map(f=>f.trim().replace(':',joiner)).join('; ');
   const p=bindRecognitionCalculatorQuery(extract(text),base,budget());
   assert.equal(p.status,'proven',owner+' '+joiner);assert.equal(p.node.operation,owner);
   assert.deepEqual(p.node.parameters,literal.node.parameters);assert.deepEqual(p.expectedTask.parameters,literal.expectedTask.parameters);
   assert.ok(p.obligations.every(o=>o.start>=0&&o.start<o.end&&o.end<=text.length));
  }
 }
 const refinance=clause(olderScalarExamples.find(e=>e[0]==='refinance')![1]);
 for(const s of [refinance.replace('оба кредита аннуитетные;',''),refinance.replace('0% годовых','2%'),refinance+'; переведи деньги',
  refinance+'; новая ставка: 0% годовых',refinance.replace('12000 рублей','деньги со счёта'),refinance.replace('12000 рублей','12000 USD'),
  refinance.replace('12000 рублей','12000 рублей или 9000 рублей'),refinance.replace(':',' или инвестиции:'),refinance+'?']){
  assert.notEqual(bindRecognitionCalculatorQuery(extract(s),base,budget()).status,'proven',s);
 }
});
test('synthetic proposal-only C07 selects no owner before interpretation; post-selection does not trust a changed operand or premise',async()=>{
 const {proposalCandidates}=await import('../src/analyzer-recognition-proposal-scope.ts');
 const raw=olderScalarExamples.find(e=>e[0]==='refinance')![1],table=raw.slice(raw.indexOf(':')),text='Мне бы понять, что даст рефинансирование'+table;
 const task=olderScalarReplies.refinance as unknown as JsonObject,wrongAmount={...task,parameters:{...task.parameters as JsonObject,'loan.remainingBalance':'100'}};
 const ownerNotPreselected=async(qtext:string,proposal:JsonObject)=>{
  const s=extract(qtext);assert.equal(bindRecognitionCalculatorQuery(s,base,budget()).status,'unresolved');assert.equal(offerStatedCalculatorIntent(s,base,budget(),'declared_finance'),null);
  const o=offerStatedCalculatorIntent(s,base,budget(),'synthetic_proposal');assert.ok(o,qtext);assert.equal(o.owner,null);assert.equal(o.candidate,null);
  const qb={...s.frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:proposalCandidates,complete:true},qb,[],16384);assert.equal(p.status,'projection_ready');
  assert.deepEqual(p.projection.leafCandidates,proposalCandidates);
  const maxOutputTokens=statedSingletonOutputBound(o,s);assert.ok(maxOutputTokens);
  const q=await prepareRecognitionDispatch({original:qtext,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:'local',requiredFeatures:[],maxOutputTokens,deadline:6000,tailMs:2000},cert,ports);assert.equal(q.status,'ready');
  const decoded=partitionRecognitionQuotedReply(JSON.stringify({tasks:[proposal]}),q.quote,p.projection,budget(),()=>null);
  return admitStatedCalculatorIntent(o,decoded,p.projection,s,base,budget());
 };
 const accepted=await ownerNotPreselected(text,task);assert.ok(accepted,text);assert.equal(accepted.node.operation,'refinance');assert.equal(accepted.node.proof,'model_only');
 for(const [t,p] of [[text,wrongAmount],[text.replace('оба кредита аннуитетные; ',''),task],
  [text.replace('0% годовых','2% в месяц'),task], [text,olderScalarReplies.loan_capacity]] as [string,JsonObject][])assert.equal(await ownerNotPreselected(t,p),null);
 // A local calculation, a private selector and an authored C06 must not cause another call.
 for(const q of [raw,'Покажи по моей выписке 1000 рублей за 2 месяца',text+' номер карты 1234 1234 1234 1234'])
  assert.equal(offerStatedCalculatorIntent(extract(q),base,budget(),'synthetic_proposal'),null,q);
});
test('a pinned registry intersection admits only flat independently witnessed terms; one C07 proposal per supported canonical family',async()=>{
 const {proposalRegistryInventory,registryProposalSelection}=await import('../src/analyzer-recognition-proposal-registry.ts');
 const {alternativeExamples,alternativeReplies}=await import('./recognition-alternative-c07-examples.ts');
 const inv=proposalRegistryInventory();assert.ok(inv.pinned);assert.equal(inv.total,59);assert.equal(inv.eligible.length,27);
 assert.equal(inv.blocked.bond_risk,'SOURCE_SLOT_OR_RECURSIVE_WITNESS_NOT_COVERED');assert.equal(inv.blocked.card_grace,'REQUIRED_SOURCE_PREMISE_OUTSIDE_DISCLOSURE_SCOPE');assert.equal(inv.blocked.cashflow_calendar,'NO_GENERAL_DECLARATIVE_SOURCE_POLICY');
 const got=new Set<string>(),replies:Record<string,JsonObject>={...declaredReplies,...olderScalarReplies,...alternativeReplies} as unknown as Record<string,JsonObject>;
 for(const [owner,t] of [...declaredExamples,...olderScalarExamples,...alternativeExamples]){
  if(!inv.eligible.includes(owner))continue;
  const text='Помоги понять, что даст '+clause(t),s=extract(text),selection=registryProposalSelection(s,base,budget());
  assert.ok(selection&&selection.owners.includes(owner),owner);
  const local=bindRecognitionCalculatorQuery(extract(t),base,budget());assert.equal(local.status,'proven');
  assert.equal(bindRecognitionCalculatorQuery(s,base,budget()).status,'unresolved');
  const o=offerStatedCalculatorIntent(s,base,budget(),'synthetic_registry_proposal');assert.ok(o);assert.equal(o.owner,null);
  assert.equal(o.version,'cashneuro-fresh-proposal/2');assert.equal(o.candidate,null);
  const qb={...s.frame,contextDigest:recognitionDigest([])},p=projectRecognition({candidates:selection.candidates,complete:true},qb,[],cert.maxRequestBytes);
  assert.equal(p.status,'projection_ready');assert.deepEqual(p.projection.leafCandidates,selection.candidates);
  const bound=statedSingletonOutputBound(o,s);assert.equal(bound,selection.bound);assert.ok(bound&&bound<=2048);
  const q=await prepareRecognitionDispatch({original:text,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:'local',requiredFeatures:[],maxOutputTokens:bound,deadline:13000,tailMs:2000},cert,ports);assert.equal(q.status,'ready');
  const d=partitionRecognitionQuotedReply(JSON.stringify({tasks:[replies[owner]]}),q.quote,p.projection,budget(),()=>null);
  const proof=admitStatedCalculatorIntent(o,d,p.projection,s,base,budget());assert.equal(proof?.node.operation,owner,owner);assert.deepEqual(proof.node.parameters,local.node.parameters);
  assert.deepEqual(invokeRecognitionCalculator(recognitionExecutionKey(proof.node),'registered',proof.node.parameters!,budget()),invokeRecognitionCalculator(recognitionExecutionKey(local.node),'registered',local.node.parameters!,budget()));
  if(owner==='fee_tariff_bounded'||owner==='deposit_early_close'){
   const raw=replies[owner]!,params=raw.parameters as JsonObject,next=owner==='fee_tariff_bounded'?
    {...params,'scenario.minimumFee':params['scenario.maximumFee'],'scenario.maximumFee':params['scenario.minimumFee']}:
    {...params,'deposit.closeCapitalization':!params['deposit.closeCapitalization']};
   const another=offerStatedCalculatorIntent(s,base,budget(),'synthetic_registry_proposal');assert.ok(another);
   const freshQuote=await prepareRecognitionDispatch({original:text,context:[],projection:p.projection,basis:qb,deploymentScope:'test',primaryProfileId:'local',requiredFeatures:[],maxOutputTokens:bound,deadline:13000,tailMs:2000},cert,ports);assert.equal(freshQuote.status,'ready');
   const tampered=partitionRecognitionQuotedReply(JSON.stringify({tasks:[{...raw,parameters:next}]}),freshQuote.quote,p.projection,budget(),()=>null);
   assert.equal(admitStatedCalculatorIntent(another,tampered,p.projection,s,base,budget()),null);
  }
  got.add(owner);
 }
 assert.deepEqual([...got].sort(),inv.eligible);
 // No owner and not enough witnessed roles to narrow the union: don't pick
 // an arbitrary top-N just to fit the model or the user's budget.
 assert.equal(registryProposalSelection(extract('Помоги мне, есть 1000 рублей и 20 рублей, как посчитать?'),base,budget()),null);
});
