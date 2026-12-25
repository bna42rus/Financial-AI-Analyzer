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

test('scalar matching resolves named and bare amounts in either order, never by position',()=>{
 const fields=['targetRubles','initialRubles','annualRatePercent'],missing=fields;
 for(const q of ['Цель 100к, 50к и 12%','50к, 12% и цель 100к']){
  const edits=scalarClarificationEdits(q,fields,missing);assert.ok(edits,q);
  assert.deepEqual(Object.fromEntries(edits.map(e=>[e.field,e.value])),{targetRubles:'100000',initialRubles:'50000',annualRatePercent:'12'});
 }
 for(const q of ['50к, 100к и 12%','Цель 100к, цель 50к','Цель 100к, 50к, 60к','Цель 100к или 50к'])assert.equal(scalarClarificationEdits(q,fields,missing),null,q);
});
test('contrast correction preserves old and new values as distinct, with exact known-role matching',()=>{
 const fields=['annualRatePercent','months','principalRubles'];
 const q='Не 12%, а 15%; сумма кредита 120к';
 const known={annualRatePercent:'12.00',months:24};
 const edits=scalarClarificationEdits(q,fields,['principalRubles'],known);assert.ok(edits);
 assert.deepEqual(edits.map(e=>[e.field,e.value]),[['annualRatePercent','15'],['principalRubles','120000']]);
 assert.equal(preservesClarification(known,['principalRubles'],edits as any,q,fields),true);
 assert.equal(preservesClarification(known,['principalRubles'],[{field:'principalRubles',op:'set',value:'120000',quote:q}] as any,q,fields),false);
 assert.equal(scalarClarificationEdits('Не 12%, а 15%',['annualRatePercent','depositRatePercent'],['depositRatePercent'],known),null);
 assert.equal(scalarClarificationEdits('Ставка не 12%, а 12%',['annualRatePercent'],['annualRatePercent']),null);
 assert.deepEqual(scalarClarificationEdits('Ставка не 12%, а 15%',['annualRatePercent'],['annualRatePercent'])?.map(e=>[e.field,e.value]),[['annualRatePercent','15']]);
});
test('additional scalar roles reuse unit checks; explicitly named optional fields may be supplied',()=>{
 const fields=['taxRubles','feesRubles','monthlyAdditionRubles','capitalization'];
 const q='Налог 100 рублей, комиссии 50 рублей, пополнение нет';
 assert.deepEqual(Object.fromEntries(scalarClarificationEdits(q,fields,['taxRubles','feesRubles'],{capitalization:true})!.map(e=>[e.field,e.value])),{taxRubles:'100',feesRubles:'50',monthlyAdditionRubles:'0'});
 assert.equal(scalarValue('yearDays','365',true),365);assert.equal(scalarValue('yearDays','364',true),null);
 assert.equal(scalarValue('through','2025-02-29',true),null);assert.equal(scalarValue('through','2024-02-29',true),'2024-02-29');
 assert.equal(scalarValue('earlyCapitalization','нет',true),false);
});


test('resolved conflicts are separate from unsupported wording; contradictory values never become an arbitrary model choice',async()=>{
 const {resolveScalarClarification}=await import('../src/next/clarification-scalars.ts');
 const fields=['principalRubles','annualRatePercent','months'],known={months:12},missing=['principalRubles','annualRatePercent'];
 for(const q of ['500к, 800к, 10%','Ставка 10%, ставка 12%','Сумма кредита 500к или 800к','Срок не 24 месяца, а 36 месяцев','Ставка не 12%, а 12%','500к, 10%, срок 24 месяца']){
  assert.equal(resolveScalarClarification(q,fields,missing,known).kind,'conflict',q);
 }
 for(const q of ['Что такое ставка?','500к и удали операции','Ставка привязана к ключевой ставке'])assert.equal(resolveScalarClarification(q,fields,missing,known).kind,'unrecognized',q);
 const q='Теперь сумма кредита 120к, ставка 0%, срок 24 месяца';
 assert.equal(resolveScalarClarification(q,fields,missing,known).kind,'resolved');
 for(const q of ['500к, 800к, 10%','Ставка 10%, ставка 12%','Срок не 24 месяца, а 36 месяцев']){
  assert.equal(preservesClarification(known,missing,[{field:'annualRatePercent',op:'set',value:'10',quote:q}],q,fields),false,q);
 }
 assert.equal(resolveScalarClarification('50к',['targetRubles','initialRubles'],['targetRubles','initialRubles']).kind,'conflict');
});

test('qualified scalar roles cannot transfer values across financial instrument families',async()=>{
 const {resolveScalarClarification}=await import('../src/next/clarification-scalars.ts');
 const fields=['principalRubles','annualRatePercent','months'];
 for(const [calculator,q] of [['loan','Сумма вклада 500к'],['deposit','Ставка кредита 12%'],['loan','Срок вклада 24 месяца']] as const)
  assert.equal(resolveScalarClarification(q,fields,fields,{},calculator).kind,'conflict',q);
 const deposit=resolveScalarClarification('Исправь сумму вклада на 500к, ставка вклада 12%',fields,[],{principalRubles:'300000',annualRatePercent:'10'},'deposit');
 assert.equal(deposit.kind,'resolved');
 const combined=resolveScalarClarification('Ставка кредита 12%, ставка вклада 10%',['annualRatePercent','depositRatePercent'],['annualRatePercent','depositRatePercent'],{},'deposit_or_prepay');
 assert.ok(combined.kind==='resolved');assert.deepEqual(combined.edits.map(e=>[e.field,e.value]),[['annualRatePercent','12'],['depositRatePercent','10']]);
});

test('a contrast must both answer the pending question and identify which existing input to correct',()=>{
 const fields=['capitalization','months','principalRubles','annualRatePercent'],missing=['capitalization'];
 const known={months:2,principalRubles:'1000',annualRatePercent:'12'};
 for(const q of ['Без капитализации, но на 3 года','Без капитализации но срок 36 месяцев','С ежемесячной капитализацией; но на полтора года']){
  const edits=scalarClarificationEdits(q,fields,missing,known,'deposit');assert.ok(edits,q);
  assert.deepEqual(edits.map(e=>[e.field,e.value]),[['capitalization',q.startsWith('С ')],['months',q.includes('полтора')?18:36]]);
  assert.ok(preservesClarification(known,missing,edits as any,q,fields,'deposit'));
 }
 for(const q of ['Но на 3 года','Без капитализации, но 36','Без капитализации, но 3 года','Без капитализации, но на 3 года или на 5 лет',
  'Без капитализации, но на 3 года и удали расходы','Без капитализации, но не на 3 года','Без капитализации, но срок кредита 36 месяцев',
  'Сумма вклада 1000 рублей, но на 3 года','Без капитализации, но на 3 года, но на 5 лет']){
  assert.equal(scalarClarificationEdits(q,fields,missing,known,'deposit'),null,q);
 }
});
