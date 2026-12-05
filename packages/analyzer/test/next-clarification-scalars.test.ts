import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scalarClarificationEdits} from '../src/next/clarification-scalars.ts';
import {preservesClarification} from '../src/next/clarification-guard.ts';
test('typed scalar clarification only resolves unique roles, including explicit corrections',()=>{
 const fields=['principalRubles','annualRatePercent','months'],missing=['principalRubles','annualRatePercent'];
 const q='500к, 10%';
 assert.deepEqual(scalarClarificationEdits(q,fields,missing)?.map(({field,value})=>({field,value})),[{field:'principalRubles',value:'500000'},{field:'annualRatePercent',value:'10'}]);
 for(const s of ['500к, 800к, 10%','500, 10%','500к, 10%, 20 лет','500к, 10% и покажи расходы','сумма кредита 500к или 800к'])assert.equal(scalarClarificationEdits(s,fields,missing),null,s);
 assert.equal(scalarClarificationEdits('50к',['targetRubles','initialRubles'],['targetRubles','initialRubles']),null);
 const correction='Исправь срок на 24 месяца, сумма кредита 120к, ставка 0%';
 const edits=scalarClarificationEdits(correction,fields,missing);
 assert.ok(edits);assert.ok(preservesClarification({months:12},missing,edits as any,correction,fields));
 assert.ok(!preservesClarification({months:12},missing,[{field:'months',op:'set',value:24,quote:'24 месяца'}],'24 месяца',fields));
 assert.ok(!preservesClarification({months:12},missing,[{field:'principalRubles',op:'set',value:'10',quote:q},{field:'annualRatePercent',op:'set',value:'10',quote:q}],q,fields));
});
