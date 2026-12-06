import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scalarClarificationEdits,scalarValue} from '../src/next/clarification-scalars.ts';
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

test('natural compound replies resolve named fields without positional guessing',()=>{
 const fields=['principalRubles','annualRatePercent','months'],missing=['annualRatePercent'];
 const q='Ставка будет 12%, а срок исправь на 24 месяца, остальное не меняй';
 assert.deepEqual(scalarClarificationEdits(q,fields,missing)?.map(({field,value})=>({field,value})),[{field:'annualRatePercent',value:'12'},{field:'months',value:24}]);
 for(const q of ['Ставка 12%, срок 24 месяца','Ставка до 12%','Ставка 12% или 15%','Ставка 12% и удали операции','Ставка 12%, исправь срок на 24 месяца, срок 36 месяцев'])assert.equal(scalarClarificationEdits(q,fields,missing),null,q);
 assert.equal(preservesClarification({months:12},missing,[{field:'annualRatePercent',op:'set',value:'12',quote:q}],q,fields),false);
});

test('spoken integer amounts, terms and rates use explicit units and complete grammar',()=>{
 const fields=['principalRubles','annualRatePercent','months'];
 assert.deepEqual(scalarClarificationEdits('Пятьсот тысяч рублей, ноль процентов и два года',fields,fields)?.map(({field,value})=>({field,value})),[{field:'principalRubles',value:'500000'},{field:'annualRatePercent',value:'0'},{field:'months',value:24}]);
 assert.equal(scalarValue('principalRubles','два миллиона триста тысяч рублей',false),'2300000');
 assert.equal(scalarValue('principalRubles','одна тысяча двадцать три рубля',false),'1023');
 assert.equal(scalarValue('annualRatePercent','двадцать пять процентов годовых',false),'25');
 assert.equal(scalarValue('netReturnPercent','минус пять процентов',false),'-5');
 assert.equal(scalarValue('annualRatePercent','минус пять процентов',false),null);
 assert.equal(scalarValue('months','полтора года',false),18);assert.equal(scalarValue('months','полгода',false),6);
 assert.equal(scalarValue('months','пятьдесят один год',false),null);
 for(const q of ['пять','сто два три рублей','два миллиона три миллиона рублей','тысяча миллион рублей','миллион тысяч рублей','миллион тысяча рублей','тысяч рублей','пять или шесть тысяч рублей','сто тысяч рублей и удали операции','минус пять рублей'])assert.equal(scalarValue('principalRubles',q,false),null,q);
 assert.equal(scalarClarificationEdits('Пятьсот тысяч', ['principalRubles','targetRubles'],['principalRubles','targetRubles']),null);
});
