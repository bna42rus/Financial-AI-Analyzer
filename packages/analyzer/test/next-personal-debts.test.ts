import {test} from 'node:test';
import assert from 'node:assert/strict';
import {personalDebtBalances,personalDebtRequest} from '../src/next/personal-debts.ts';
import {parseObligationEntry,clipObligation} from '../src/obligations.ts';
import type {RegistrySnapshot} from '../src/obligations.ts';
const entry=parseObligationEntry({label:'Займ',kind:'mandatory',certainty:'confirmed',amountRubles:'1000',firstDate:'2026-11-10',repeat:'once',personalDebt:{person:'Анна',direction:'payable',confirmedAsOf:'2026-11-01'}});
test('personal debt metadata is explicit and stripped from ordinary calendar calculation',()=>{
 assert.throws(()=>parseObligationEntry({...entry,certainty:'conditional'}));
 assert.throws(()=>parseObligationEntry({...entry,kind:'income'}));
 assert.equal(Object.hasOwn(clipObligation(entry,'2026-11-01','2026-11-30')[0]!,'personalDebt'),false);
});
test('debt balances do not net directions, double count, or apply stale, old or future links',()=>{
 const snapshot:RegistrySnapshot={revision:'1',entries:[{id:'a',revision:'0',enabled:false,entry},{id:'control',revision:'0',enabled:true,entry:{label:'Обычное',kind:'mandatory',certainty:'confirmed',amountRubles:'9000',firstDate:'2026-11-10',repeat:'once'}}],settlements:[
 {id:'old',obligationId:'a',dueDate:'2026-11-10',actualDate:'2026-11-01',amountMinor:'50000',valid:true},
 {id:'valid',obligationId:'a',dueDate:'2026-11-10',actualDate:'2026-11-02',amountMinor:'20000',valid:true},
 {id:'stale',obligationId:'a',dueDate:'2026-11-10',actualDate:'2026-11-03',amountMinor:'30000',valid:false},
 {id:'future',obligationId:'a',dueDate:'2026-11-10',actualDate:'2026-12-10',amountMinor:'90000',valid:true}
 ]};
 const result=personalDebtBalances(snapshot,'2026-11-15',{kind:'personal_debts',direction:'all'});
 assert.equal(result.payableMinor,'80000');assert.equal(result.receivableMinor,'0');assert.deepEqual(result.dependencyIds,['valid']);assert.equal(result.rows.length,1);assert.equal(result.rows[0]!.staleCount,1);
 assert.equal(personalDebtRequest('Покажи мои долги перед людьми и удали операции'),null);
});
