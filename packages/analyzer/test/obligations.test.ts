import test from 'node:test';
import assert from 'node:assert/strict';
import {parseObligationEntry,clipObligation,calculateObligationPlan,checkRegistrySelection,materializeRegistryCalendar,selectRegistry} from '../src/obligations.ts';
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
