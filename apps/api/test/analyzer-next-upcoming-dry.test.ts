import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import {obligationDialog,obligationDialogRequest} from '../src/analyzer-obligation-dialog.ts';
import {upcomingPaymentRequest,upcomingPayments} from '../src/analyzer-next-upcoming.ts';
import {executeNextTurn} from '../src/analyzer-next-turn.ts';
import type {AssistantJournal} from '../src/assistant-workflow.ts';
import {PrototypeSession} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
import {obligationOccurrences,parseObligationEntry} from '../../../packages/analyzer/src/obligations.ts';
import type {Obligation,ObligationSettlement} from '../../../packages/analyzer/src/obligations.ts';
import {detectRecurringFlows} from '../../../packages/analyzer/src/recurring-flows.ts';
import type {FlowObservation} from '../../../packages/analyzer/src/recurring-flows.ts';
import {calendarDay} from '../../../packages/finance-core/src/budgets.ts';
import {id,scope,catalog} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {evaluateChecks,parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-isolated-upcoming-payments.json',import.meta.url));
const fixture=parseAcceptanceFixture(bytes.toString('utf8'));
const env=(question:string):Environment=>({scope,requestId:id(950),question,date:'2024-02-27',timezone:'Europe/Moscow',
 global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1'});
const denyDb=new Proxy({}, {get(){return assert.fail('N39 early guard must not ask for a database connection or operation');}}) as PoolClient;

test('all eight immutable A13-08/N39 turns preserve their legacy calendar and outgoing/mandatory role',()=>{
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'eec3fabc8d91ec9ef92615b09b907702a7a6d6ee');
 assert.equal(fixture.scenarios.length,8);
 for(const scenario of fixture.scenarios){
  assert.equal(scenario.turns.length,1);
  const turn=scenario.turns[0]!,mandatoryOnly=scenario.links.includes('A13-08');
  const expected=turn.checks.find(c=>c.id==='days')?.value;
  const horizon=typeof expected==='string'?Number(/^Ближайшие (\d+) календарных/u.exec(expected)?.[1]):0;
  assert.ok(expected!==undefined||turn.status==='ambiguous');
  assert.deepEqual(obligationDialogRequest(turn.text),{kind:'upcoming',days:horizon,mandatoryOnly},scenario.id);
 }
 for(const days of [1,7,14,90,91])for(const mandatoryOnly of [true,false]){
  const dayWord=days===1||days===91?'день':'дней';
  const base=mandatoryOnly?'покажи обязательные платежи':'покажи предстоящие платежи';
  assert.deepEqual(upcomingPaymentRequest(base+' на ближайшие '+days+' '+dayWord),{kind:'upcoming',days,mandatoryOnly});
 }
 for(const text of ['Покажи предстоящие платежи на ближайшие 2,5 дня',
  'Покажи предстоящие платежи на ближайшие 14 дней и оплати их',
  'Покажи обязательные платежи на ближайшие 14 дней по выбранному счёту'])
  assert.equal(obligationDialogRequest(text),null);
});

test('legacy N39 refuses zero, out-of-range and incompatible banking scope before finance or provider',async()=>{
 const boundary=fixture.scenarios.find(s=>s.id==='upcoming-two-weeks-boundary')?.turns[0];assert.ok(boundary);
 const zero=env(boundary.text),session=new PrototypeSession(scope),before=session.snapshot();
 const journal:AssistantJournal={receipt:{fingerprint:'a'.repeat(64),calls:[]},
  persist:async()=>assert.fail('never journal a model decision'),reserve:async()=>assert.fail('never reserve'),
  settle:async()=>assert.fail('never settle'),recordDispatch:async()=>assert.fail('never dispatch')};
 let authorized=0;
 const r=await executeNextTurn(session,zero,()=>assert.fail('no model'),journal,
  async()=>{authorized++;},async()=>assert.fail('no finance graph'),'replay_only',
  {obligations:request=>obligationDialog(denyDb,scope.ownerId,zero,request)});
 assert.equal(r.result.status,boundary.status);assert.equal(r.result.understandingCalls,0);
 assert.deepEqual(evaluateChecks(r,boundary.checks),[]);
 assert.deepEqual(r.dependencyIds,[]);assert.ok(authorized>0);assert.deepEqual(journal.receipt.calls,[]);
 assert.deepEqual(session.snapshot(),before);
 for(const days of [0,-1,91,1.5,Infinity]){
  const answer=await upcomingPayments(denyDb,scope.ownerId,zero,{kind:'upcoming',days,mandatoryOnly:false});
  assert.equal(answer.clarification,true);assert.match(answer.text,/от 1 до 90 календарных дней/u);assert.deepEqual(answer.dependencyIds,[]);
 }
 for(const filter of [{accountIds:[id(951)]},{bankId:'tbank'},{calendarBasis:'posted' as const}]){
  const answer=await upcomingPayments(denyDb,scope.ownerId,{...zero,global:{...zero.global,filter}},
   {kind:'upcoming',days:14,mandatoryOnly:true});
  assert.equal(answer.clarification,true);assert.match(answer.text,/Снимите фильтры/u);assert.deepEqual(answer.dependencyIds,[]);
 }
});

const start='2024-02-27',end='2024-03-11';
const entry=(label:string,kind:'mandatory'|'discretionary'|'income'|'savings',certainty:'confirmed'|'conditional',amountRubles:string,firstDate:string,
 extras:Record<string,unknown>={})=>parseObligationEntry({label,kind,certainty,amountRubles,firstDate,repeat:'once',...extras});
const calendar=(id:string,entry:Obligation['entry'],enabled=true):Obligation=>({id,revision:'0',enabled,entry});

test('dry evidence partitions known due, conditional due, and possible repetitions; no combined payable',()=>{
 // This is the independent arithmetic oracle, not the database-backed
 // wrapper/renderer. Read/lineage completeness is deliberately not asserted.
 const book=[
  calendar('rent',entry('Учебная аренда','mandatory','confirmed','1000','2024-02-29')),
  calendar('weekly',entry('Еженедельно','mandatory','confirmed','200','2024-03-01',{repeat:'days',interval:7,endDate:'2024-03-31'})),
  calendar('conditional',entry('Условно','mandatory','conditional','300','2024-03-03')),
  calendar('outside',entry('Вне окна','mandatory','confirmed','900','2024-03-12')),
  calendar('paused',entry('На паузе','mandatory','confirmed','700','2024-02-28'),false),
  calendar('discretionary',entry('Необязательно','discretionary','confirmed','150','2024-03-02')),
  calendar('incoming',entry('Поступление','income','confirmed','5000','2024-02-29')),
  calendar('savings',entry('Накопление','savings','confirmed','100','2024-03-04')),
 ];
 const sum=(rows:ReturnType<typeof obligationOccurrences>,key:'plannedMinor'|'remainingMinor')=>rows.reduce((n,r)=>n+BigInt(r[key]),0n);
 const linked:ObligationSettlement={id:'synthetic-explicit-link',obligationId:'rent',dueDate:'2024-02-29',actualDate:start,amountMinor:'40000',valid:true};
 for(const mandatoryOnly of [true,false]){
  const selected=book.filter(row=>row.enabled&&['mandatory',...(mandatoryOnly?[]:['discretionary'])].includes(row.entry.kind));
  const groups=(links:ObligationSettlement[])=>{
   const due=obligationOccurrences(selected,start,end,links);
   return {known:due.filter(row=>selected.some(r=>r.id===row.obligationId&&r.entry.certainty==='confirmed')),
    conditional:due.filter(row=>selected.some(r=>r.id===row.obligationId&&r.entry.certainty==='conditional'))};
  };
  const without=groups([]),withLink=groups([linked]);
  const planned=mandatoryOnly?140000n:155000n;
  assert.equal(sum(without.known,'plannedMinor'),planned);
  assert.equal(without.known.length,mandatoryOnly?3:4);
  assert.equal(sum(without.conditional,'plannedMinor'),30000n);
  assert.deepEqual(without.known.filter(r=>r.obligationId==='weekly').map(r=>r.dueDate),['2024-03-01','2024-03-08']);
  assert.deepEqual([sum(withLink.known,'plannedMinor'),sum(withLink.known,'remainingMinor'),sum(withLink.conditional,'plannedMinor')],
   [planned,planned-40000n,30000n]);
 }
 const historical=(identity:string,dates:string[],accountId='owned synthetic account'):FlowObservation[]=>
  dates.map((date,i)=>({identity,date,accountId,label:identity,categoryId:'expense',categoryLabel:'Расход',kind:'expense_candidate',amountMinor:'12000',operationId:identity+accountId+i}));
 const observations=[
  ...historical('Учебная аренда',['2024-02-09','2024-02-16','2024-02-23']), // same label as saved, not the same authority
  ...historical('Устаревший',['2024-01-18','2024-01-25','2024-02-01']),
  ...historical('Разовый',['2024-02-25']),
  ...historical('Нельзя склеивать счета',['2024-02-09','2024-02-16'],'synthetic account A'),
  ...historical('Нельзя склеивать счета',['2024-02-23'],'synthetic account B'),
 ];
 const observed=detectRecurringFlows(observations,start,{unidentifiedCount:0,ambiguousCount:0,unusableDateCount:0});
 assert.equal(observed.limited,false);
 const candidate=observed.flows.filter(f=>f.status==='observed_pattern'&&f.nextDate&&f.nextDate>=start&&f.nextDate<=end);
 assert.deepEqual(candidate.map(r=>[r.label,r.nextDate,r.typicalMinor,r.count]),[['Учебная аренда','2024-03-01','12000',3]]);
 assert.equal(observed.flows.find(f=>f.label==='Устаревший')?.status,'overdue_or_stale');
 assert.equal(observed.flows.some(f=>f.label==='Разовый'),false);
});

test('dry civil horizons include today across leap February and a local daylight-saving change',()=>{
 const leap=new Date('2024-02-27T00:15:00Z');
 assert.equal(calendarDay(leap,'Europe/Moscow'),start);
 assert.equal(calendarDay(leap,'America/Los_Angeles'),'2024-02-26');
 const dst=new Date('2026-03-07T04:30:00Z');
 assert.equal(calendarDay(dst,'America/New_York'),'2026-03-06');
 for(const [from,through,days]of [
  [start,start,1], [start,end,14], ['2024-02-26','2024-03-10',14], ['2026-03-06','2026-06-03',90],
 ] as const){
  const a=obligationDialogRequest('Покажи предстоящие платежи на ближайшие '+days+(days===1?' день':' дней'));
  assert.ok(a?.kind==='upcoming');assert.equal(a.days,days);
  const daily=calendar('daily',entry('По одному дню','mandatory','confirmed','1',from,{repeat:'days',interval:1,endDate:through}));
  const dates=obligationOccurrences([daily],from,through,[]).map(r=>r.dueDate);
  assert.equal(dates.length,a.days);assert.equal(dates[0],from);assert.equal(dates.at(-1),through);
 }
});
