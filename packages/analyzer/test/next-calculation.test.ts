import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PrototypeSession} from '../src/next/workflow.ts';
import {prepareTask,taskProjection} from '../src/next/tasks.ts';
import {intentVersion} from '../src/next/intent.ts';
import {localCalculatorIntent} from '../src/next/local-calculators.ts';
import {calculatorExamples,exampleMatches} from './fixtures/next-calculators.ts';
import {scope,catalog,account,id} from './fixtures/next-finances.ts';
const env=(n:number,question:string)=>({scope,requestId:id(n),question,date:'2026-11-29',global:{revision:0,filter:{accountIds:[account],amountFrom:'999999999'},touched:{}},dataRevision:'synthetic/1',accessRevision:'synthetic/1',catalog});
const intent=(calculator:string,edits:unknown[],binding:unknown={mode:'new'})=>({version:intentVersion,action:'calculate',binding,parameters:{calculator,edits},presentation:{format:'auto',detail:'normal'}});
const edits=(input:Record<string,unknown>,quote:string)=>Object.entries(input).filter(([k])=>k!=='kind').map(([field,value])=>({field,op:'set',value,quote}));
async function run(session:PrototypeSession,n:number,question:string,value:unknown){
 const e=env(n,question);return session.run(e,{async understand(){return {relevance:'financial',intent:value};}},{current:()=>e,async authorize(){},async review(){return true;},tools:{async guard(){},async read(){throw Error('Hypothetical calculator must not read operations');}}});
}
test('all fourteen existing non-loan calculators traverse the normal task workflow and match independent integer-cent vectors',async()=>{
 assert.equal(calculatorExamples.length,14);
 for(const [i,c]of calculatorExamples.entries()){
  const session=new PrototypeSession(scope),r=await run(session,7000+i,c.question,intent(c.input.kind,edits(c.input,c.question)));
  if(r.status!=='completed'||r.outcome.kind!=='calculation')throw Error(c.id+': '+JSON.stringify(r));
  assert.equal(exampleMatches(c,r.outcome.result),true,c.id);assert.equal(session.snapshot().history[0]?.kind,'calculation');
  const restored=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(session.snapshot())));assert.deepEqual(restored.snapshot(),session.snapshot());
  const wrong=structuredClone(r.outcome.result);if('metrics'in wrong)wrong.metrics[0]!.value='wrong';else if(wrong.kind==='deposit')wrong.endingMinor='wrong';else if(wrong.kind==='real_return')wrong.realReturnPercent='wrong';
  if('metrics'in wrong){const key=Object.keys(c.numbers)[0]!;const parts=key.split('.');(wrong.metrics[Number(parts[1])] as any)[parts[2]!]='wrong';}assert.equal(exampleMatches(c,wrong),false,c.id);
 }
});
test('deposit continuation preserves explicit false and zero; clear and missing remain different across clarification',async()=>{
 let s=new PrototypeSession(scope);const c=calculatorExamples[0]!;
 assert.equal((await run(s,7100,c.question,intent('deposit',edits(c.input,c.question)))).status,'completed');
 const q='Без капитализации, пополнение 0 рублей.';
 let r=await run(s,7101,q,intent('deposit',[{field:'capitalization',op:'set',value:false,quote:'Без капитализации'},{field:'monthlyAdditionRubles',op:'set',value:'0',quote:'0 рублей'}],{mode:'continue',conditions:'pin'}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation'||r.outcome.result.kind!=='deposit')throw Error('deposit');
 assert.equal(r.outcome.result.input.capitalization,false);assert.equal(r.outcome.result.input.monthlyAdditionRubles,'0');assert.equal(r.outcome.result.interestMinor,'2000');
 r=await run(s,7102,'Ставку убери.',intent('deposit',[{field:'annualRatePercent',op:'clear'}],{mode:'continue',conditions:'pin'}));
 assert.equal(r.status,'waiting');assert.deepEqual(taskProjection(s.snapshot()).pending?.missing,['annualRatePercent']);assert.equal(taskProjection(s.snapshot()).pending?.calculator,'deposit');
 s=PrototypeSession.fromTrustedCheckpoint(scope,JSON.parse(JSON.stringify(s.snapshot())));
 r=await run(s,7103,'0%',intent('deposit',[{field:'annualRatePercent',op:'set',value:'0',quote:'0%'}],{mode:'answer',clarification:s.snapshot().pending!.handle,option:null}));
 if(r.status!=='completed'||r.outcome.kind!=='calculation'||r.outcome.result.kind!=='deposit')throw Error('deposit');assert.equal(r.outcome.result.interestMinor,'0');assert.equal(r.outcome.result.input.capitalization,false);
});
test('a generic calculator never borrows another family, UI money filters or an unquoted number',async()=>{
 const s=new PrototypeSession(scope),c=calculatorExamples[0]!;await run(s,7200,c.question,intent('deposit',edits(c.input,c.question)));
 assert.throws(()=>prepareTask(s.snapshot(),env(7201,'Посчитай резерв.'),intent('reserve',[],{mode:'continue',conditions:'pin'})),/TASK_CONTEXT_INCOMPATIBLE/);
 assert.throws(()=>prepareTask(s.snapshot(),env(7202,'Ставка прежняя.'),intent('deposit',[{field:'annualRatePercent',op:'set',value:'12',quote:'12%'}],{mode:'continue',conditions:'pin'})),/TASK_EVIDENCE_MISSING/);
 const r=prepareTask(s.snapshot(),env(7203,'Новый вклад.'),intent('deposit',[]));assert.equal(r.status,'waiting');if(r.status==='waiting')assert.ok(r.missing.includes('capitalization'));
});

test('an explicit no-contribution continuation clears the old deposit amount without changing unstated terms',async()=>{
 const original={kind:'deposit',principalRubles:'100000',annualRatePercent:'12',months:2,capitalization:true,monthlyAdditionRubles:'1000'};
 const first='Вклад 100000 рублей под 12% годовых на 2 месяца с капитализацией и с пополнением 1000 рублей в месяц.';
 const s=new PrototypeSession(scope);
 assert.equal((await run(s,7300,first,intent('deposit',edits(original,first)))).status,'completed');
 const checkpoint=JSON.parse(JSON.stringify(s.snapshot())),pin={mode:'continue',conditions:'pin'};
 const {monthlyAdditionRubles:_,...terms}=original;
 for(const [question,changes,addition,ending] of [
  ['А если без ежемесячных пополнений?',[],'0','10201000'],
  ['Пополнений не будет, остальное не меняй.',[],'0','10201000'],
  ['Оставь сумму и ставку. Пересчитай без пополнений.',[{field:'monthlyAdditionRubles',op:'clear'}],undefined,'10201000'],
  ['Оставь вклад с пополнениями.',[],'1000','10402000'],
  ['Не без пополнений.',[],'1000','10402000'],
  ['Что будет без пополнений только в первом месяце?',[],'1000','10402000'],
 ] as const){
  const saved=PrototypeSession.fromTrustedCheckpoint(scope,checkpoint);
  const result=await run(saved,7301,question,intent('deposit',[...changes],pin));
  if(result.status!=='completed'||result.outcome.kind!=='calculation'||result.outcome.result.kind!=='deposit')assert.fail(question);
  assert.deepEqual(result.outcome.result.input,{...terms,...(addition===undefined?{}:{monthlyAdditionRubles:addition})},question);
  assert.equal(result.outcome.result.endingMinor,ending,question);
 }
});

test('whole deposit clauses handle zero contributions locally and leave additional conditions visible',()=>{
 const state=new PrototypeSession(scope).snapshot();
 const question='Посчитай вклад 75000 рублей под 10% годовых на 2 месяца с капитализацией и без ежемесячных пополнений.';
 const plan=localCalculatorIntent(question,state);
 const prepared=prepareTask(state,env(7400,question),plan);
 if(prepared.status!=='ready'||prepared.task.kind!=='calculation'||prepared.task.input.kind!=='deposit')assert.fail('expected a deposit');
 assert.equal(prepared.task.input.monthlyAdditionRubles,'0');
 for(const added of [' в первом месяце',' и комиссией 500 рублей',' либо с пополнением 500 рублей']){
  assert.equal(localCalculatorIntent(question.slice(0,-1)+added+'.',state),null);
 }
});
