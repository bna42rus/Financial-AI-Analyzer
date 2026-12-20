import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObligationEntry,clipObligation,calculateObligationPlan,checkRegistrySelection,materializeRegistryCalendar,selectRegistry,obligationOccurrences,adjustObligationPlan} from '../src/obligations.ts';
import type {ObligationSettlement} from '../src/obligations.ts';
import type {CalendarEntry} from '../src/cashflow-calendar.ts';
const rent:CalendarEntry={label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'100',firstDate:'2024-01-31',repeat:'months',interval:1,endDate:'2030-01-31',dayRule:'anchor'};
test('long-lived saved recurrence is clipped without losing original month day or skipping leap day',()=>{
 const parsed=parseObligationEntry(rent);assert.equal(parsed.endDate,'2030-01-31');
 const clipped=clipObligation(parsed,'2024-02-01','2024-05-31');
 assert.deepEqual(clipped.map(e=>[e.firstDate,e.endDate]),[['2024-02-29','2024-02-29'],['2024-03-31','2024-05-31']]);
 const plan=calculateObligationPlan({initialRubles:'1000',reserveRubles:'100',asOf:'2024-02-01',through:'2024-05-31',planCoverage:'partial'},[{id:'rent',revision:'0',enabled:true,entry:rent}]);
 const r=plan.result;if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 assert.deepEqual(r.calendar.rows.filter(row=>row.mandatoryMinor!=='0').map(row=>row.date),['2024-02-29','2024-03-31','2024-04-30','2024-05-31']);
});
test('daily series is clipped by original phase and EOM keeps calendar convention',()=>{
 const daily:CalendarEntry={label:'Доход',kind:'income',certainty:'conditional',amountRubles:'50',firstDate:'2024-01-01',repeat:'days',interval:3,endDate:'2030-01-01'};
 assert.deepEqual(clipObligation(daily,'2024-01-02','2024-01-09').map(e=>[e.firstDate,e.endDate]),[['2024-01-04','2024-01-07']]);
 assert.deepEqual(clipObligation({...rent,dayRule:'end_of_month'},'2024-02-01','2024-05-31').map(e=>[e.firstDate,e.endDate]),[['2024-02-29','2024-05-31']]);
 assert.deepEqual(clipObligation(rent,'2031-01-01','2031-02-01'),[]);
 for(const invalid of [{...rent,firstDate:'2024-02-30'},{...rent,endDate:'2023-01-01'},{...rent,amountRubles:'0'},{...rent,dayRule:undefined},{...rent,label:'карта 1234567890123456'},{...rent,extra:true}])assert.throws(()=>parseObligationEntry(invalid));
});
test('no disabled, duplicate, or inferred money inputs; selected rows outside period are explicit',()=>{
 const row={id:'rent',revision:'0',enabled:true,entry:rent},p={initialRubles:'1000',reserveRubles:'100',asOf:'2031-01-01',through:'2031-01-02',planCoverage:'partial'};
 const result=calculateObligationPlan(p,[row]);assert.deepEqual(result.included,[]);assert.deepEqual(result.outsideWindow,['rent']);
 assert.throws(()=>calculateObligationPlan(p,[row,row]));assert.throws(()=>calculateObligationPlan(p,[{...row,enabled:false}]));
 assert.throws(()=>calculateObligationPlan({...p,initialRubles:undefined},[row]));
 assert.throws(()=>calculateObligationPlan({...p,through:'2035-01-01'},[row]));
});

test('confirmed actuals: split payments, overpayment, early and late, no double count or stale application',()=>{
 const row={id:'rent',revision:'0',enabled:true,entry:{...rent,firstDate:'2024-01-31',endDate:'2024-04-30'}};
 const actuals=[{id:'early',obligationId:'rent',dueDate:'2024-02-29',actualDate:'2024-01-30',amountMinor:'4000',valid:true},{id:'paid',obligationId:'rent',dueDate:'2024-02-29',actualDate:'2024-02-29',amountMinor:'7000',valid:true},{id:'late',obligationId:'rent',dueDate:'2024-01-31',actualDate:'2024-02-02',amountMinor:'10000',valid:true},{id:'partial',obligationId:'rent',dueDate:'2024-03-31',actualDate:'2024-03-01',amountMinor:'3000',valid:true},{id:'stale',obligationId:'rent',dueDate:'2024-04-30',actualDate:'2024-04-01',amountMinor:'10000',valid:false}];
 const plan=calculateObligationPlan({initialRubles:'1000',reserveRubles:'0',asOf:'2024-02-01',through:'2024-04-30',planCoverage:'partial'},[row],actuals);
 const r=plan.result;if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-02-29')?.mandatoryMinor,'7000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-02-02')?.mandatoryMinor,'10000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-03-01')?.mandatoryMinor,'3000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-03-31')?.mandatoryMinor,'7000');
 assert.equal(r.calendar.rows.find(x=>x.date==='2024-04-30')?.mandatoryMinor,'10000');
 assert.deepEqual(plan.settlementSummary,{linkedOperations:4,reflectedBeforeOpening:1,actualWithinWindow:3,staleLinks:1,dependencyIds:['early','paid','late','partial']});
 assert.throws(()=>calculateObligationPlan({initialRubles:'1000',reserveRubles:'0',asOf:'2024-02-01',through:'2024-04-30',planCoverage:'partial'},[row],[actuals[0]!,actuals[0]!]));
});

test('registry source selector materializes only owned revision-pinned rows, excludes names, preserves manual flows and rejects duplicate or ungrounded selection',()=>{
 const snapshot={revision:'5',entries:[{id:'one',revision:'0',enabled:true,entry:rent},{id:'two',revision:'0',enabled:true,entry:{...rent,label:'Связь'}},{id:'off',revision:'0',enabled:false,entry:{...rent,label:'Пауза'}}],settlements:[]};
 const selection=checkRegistrySelection({scope:'exclude',names:['Связь'],settlementMode:'planned'},'По моим обязательствам кроме «Связь»');
 const raw={registrySelection:selection,asOf:'2024-02-01',through:'2024-03-31',initialRubles:'500',reserveRubles:'0',planCoverage:'partial',manualEntries:[{label:'Новый доход',kind:'income',certainty:'conditional',amountRubles:'20',firstDate:'2024-02-02',repeat:'once'}]};
 const r=materializeRegistryCalendar(raw,snapshot,'5');assert.equal(r.source.selectedCount,1);assert.deepEqual((r.raw as any).entries.map((e:any)=>e.label),['Аренда','Аренда','Новый доход']);
 assert.equal('registrySelection'in r.raw,false);
 assert.throws(()=>materializeRegistryCalendar(raw,snapshot,'6'));
 assert.throws(()=>materializeRegistryCalendar({...raw,entries:[]},snapshot,'5'));
 assert.throws(()=>materializeRegistryCalendar({...raw,manualEntries:[rent]},snapshot,'5'));
 assert.throws(()=>materializeRegistryCalendar({...raw,planCoverage:'declared_complete'},snapshot,'5'));
 assert.throws(()=>checkRegistrySelection({scope:'include',names:['Связь'],settlementMode:'planned'},'Посчитай мои обязательства'));
 assert.throws(()=>selectRegistry(snapshot,{scope:'include',names:['Пауза'],settlementMode:'planned'}));
 assert.equal(selectRegistry(snapshot,{scope:'include',names:['Пауза'],settlementMode:'planned'},false).length,1);
});

test('registry source proof cannot omit named exclusions, change inclusion to exclusion, or silently change plan versus actual mode',()=>{
 const all={scope:'all',names:[],settlementMode:'planned'} as const;
 const exclude={scope:'exclude',names:['Связь','Аренда'],settlementMode:'planned'} as const;
 const include={scope:'include',names:['Связь','Аренда'],settlementMode:'planned'} as const;
 // Use ordinary mutable wire objects, as in provider JSON.
 const sel=(s:typeof all|typeof include|typeof exclude)=>({...s,names:[...s.names]});
 const prefix='По моим обязательствам';
 const excluded=prefix+' кроме «Связь» и «Аренда»';
 assert.throws(()=>checkRegistrySelection(sel(all),prefix,excluded),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 assert.throws(()=>checkRegistrySelection({...sel(exclude),names:['Связь']},prefix+' кроме «Связь»',excluded),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 assert.throws(()=>checkRegistrySelection(sel(include),excluded),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 assert.deepEqual(checkRegistrySelection(sel(exclude),excluded),sel(exclude));
 const included=prefix+' «Связь», «Аренда»';
 assert.deepEqual(checkRegistrySelection(sel(include),included),sel(include));
 assert.throws(()=>checkRegistrySelection(sel(all),prefix,included),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 const actual={scope:'all',names:[],settlementMode:'actual'} as const;
 const act={...actual,names:[]};
 for(const text of [prefix+' с учетом фактических платежей',prefix+' с учетом уже оплаченных сумм',prefix+' с фактом']){
  assert.deepEqual(checkRegistrySelection(act,prefix,text),act);
  assert.throws(()=>checkRegistrySelection(sel(all),prefix,text),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 }
 for(const text of [prefix,prefix+' без учета фактических платежей',prefix+' только по плану']){
  assert.throws(()=>checkRegistrySelection(act,prefix,text),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
  assert.deepEqual(checkRegistrySelection(sel(all),prefix,text),sel(all));
 }
 assert.throws(()=>checkRegistrySelection(act,prefix,prefix+' без учета факта, с учетом фактических платежей'),/TASK_OBLIGATION_SELECTION_UNRESOLVED/u);
 // Quoted names are data, not commands or evidence of settlement mode.
 assert.deepEqual(checkRegistrySelection({scope:'include',names:['Фактические платежи'],settlementMode:'planned'},prefix+' «Фактические платежи»'),{scope:'include',names:['Фактические платежи'],settlementMode:'planned'});
});

test('named registry selection does not absorb separately named manual schedules or confirmed plan conditions',()=>{
 const source='По моим обязательствам «Аренда» и новый график «Кредит», подтвержденные платежи по плану';
 assert.deepEqual(checkRegistrySelection({scope:'include',names:['Аренда'],settlementMode:'planned'},source),{scope:'include',names:['Аренда'],settlementMode:'planned'});
});

test('reconciliation distinguishes valid links, stale rows, unlink, overpay and out-of-window cash',()=>{
 // This is the pure projection *after* the owned settlement reader has
 // verified links. These booleans are synthetic, not C04/SQL authority.
 const due='2024-02-29',row={id:'rent',revision:'7',enabled:false,entry:{
  label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'1000',firstDate:due,repeat:'once',
 } as const};
 const valid:ObligationSettlement={id:'first-owned-operation',obligationId:row.id,dueDate:due,actualDate:'2024-02-28',amountMinor:'40000',valid:true};
 const stale:ObligationSettlement={...valid,id:'stale-owned-operation',actualDate:due,amountMinor:'99900',valid:false};
 const over:ObligationSettlement={...valid,id:'second-owned-operation',actualDate:due,amountMinor:'70000'};
 const read=(links:ObligationSettlement[])=>obligationOccurrences([row],due,due,links)[0]!;
 const money=(r:ReturnType<typeof read>)=>[r.status,r.plannedMinor,r.actualMinor,r.remainingMinor,r.deltaMinor,r.staleCount];
 const partial=read([valid,stale]);
 assert.deepEqual(money(partial),['partial','100000','40000','60000','-60000',1]);
 assert.deepEqual(partial.matches.map(x=>[x.id,x.valid]),[[valid.id,true],[stale.id,false]],
  'stale link is still a material input: it accounts for the displayed stale count');
 assert.deepEqual(money(read([valid,over,stale])),['overpaid','100000','110000','0','10000',1]);
 assert.deepEqual(money(read([over])),['partial','100000','70000','30000','-30000',0],'unlink is removal of evidence only');
 assert.deepEqual(money(read([stale])),['unmatched','100000','0','100000','-100000',1]);
 assert.deepEqual(money(read([])),['unmatched','100000','0','100000','-100000',0],
  'unmatched is absence of valid explicit links, not a financial claim that nothing was paid');
 const after={...valid,actualDate:'2024-03-01'};
 assert.equal(read([after]).actualMinor,'40000','linked amount for this due occurrence is not the in-period cash flow');
 assert.deepEqual(adjustObligationPlan([row],due,due,[after]).amendments,[],
  'a linked movement after through must not become cash in the selected window');
 assert.deepEqual(adjustObligationPlan([row],due,due,[valid]).summary,
  {linkedOperations:1,reflectedBeforeOpening:1,actualWithinWindow:0,staleLinks:0,dependencyIds:[valid.id]});
 assert.throws(()=>read([valid,{...stale,id:valid.id}]));
});
test('fixed-base calendar neither repeats pre-opening cash nor carries one occurrence overpay to a same-day schedule',()=>{
 const due='2024-06-02',next='2024-06-03';
 const entry={label:'Один договор',amountRubles:'1000.01',kind:'mandatory',certainty:'confirmed',firstDate:due,
  endDate:next,repeat:'days',interval:1,} as const;
 const a={id:'a',revision:'0',enabled:true,entry},b={id:'b',revision:'0',enabled:true,entry:{...entry,label:'Другой договор'}};
 const actuals:ObligationSettlement[]=[
  {id:'early-a',obligationId:a.id,dueDate:due,actualDate:'2024-06-01',amountMinor:'40007',valid:true},
  {id:'same-day-a',obligationId:a.id,dueDate:due,actualDate:due,amountMinor:'34994',valid:true},
  {id:'same-day-b',obligationId:b.id,dueDate:due,actualDate:due,amountMinor:'100015',valid:true},
 ];
 const matches=obligationOccurrences([a,b],due,next,actuals);
 assert.deepEqual(matches.map(r=>[r.obligationId,r.dueDate,r.actualMinor,r.remainingMinor,r.status]).sort(),
  [['a',due,'75001','25000','partial'],['a',next,'0','100001','unmatched'],
   ['b',due,'100015','0','overpaid'],['b',next,'0','100001','unmatched']]);
 const plan=calculateObligationPlan({initialRubles:'5000',reserveRubles:'0',asOf:due,through:next,planCoverage:'partial'},[a,b],actuals);
 const r=plan.result;if(!('metrics'in r)||!r.calendar)assert.fail('calendar');
 // The selected day contains the current cash movements plus the remaining
 // plan only: 349.94 + 1000.15 + 250.00. The earlier 400.07 is in opening.
 assert.deepEqual(r.calendar.rows.map(row=>[row.date,row.mandatoryMinor]),[[due,'160009'],[next,'200002']]);
 assert.equal(plan.settlementSummary.reflectedBeforeOpening,1);
 assert.equal(plan.settlementSummary.actualWithinWindow,2);
});

test('reconciliation has inclusive civil dates with a hard finite bound',()=>{
 const row={id:'rent',revision:'0',enabled:true,entry:{label:'Аренда',kind:'mandatory',certainty:'confirmed',
  amountRubles:'100',firstDate:'2024-01-01',repeat:'once',} as const};
 const repeated={...row,entry:{...row.entry,repeat:'days' as const,interval:1,endDate:'2026-12-31'}};
 assert.equal(obligationOccurrences([row],'2024-01-01','2024-01-01',[]).length,1);
 assert.equal(obligationOccurrences([row],'2024-01-02','2026-12-31',[]).length,0);
 assert.equal(obligationOccurrences([repeated],'2024-01-01','2026-12-31',[]).length,1096);
 assert.throws(()=>obligationOccurrences([row],'2024-01-01','2027-01-01',[]));
 assert.throws(()=>obligationOccurrences([row],'2024-01-02','2024-01-01',[]));
 assert.throws(()=>obligationOccurrences(Array.from({length:4},(_,i)=>({...repeated,id:'daily-'+i,entry:{...repeated.entry,label:'Обязательство '+i}})),
  '2024-01-01','2026-12-31',[]),'a 4001st due rejects the projection instead of losing later linked facts');
});
