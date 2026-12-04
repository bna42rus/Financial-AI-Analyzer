import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,taskProjection} from '../../../packages/analyzer/src/next/tasks.ts';
import {workflowPrototypeVersion} from '../../../packages/analyzer/src/next/workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {expandedUnderstandingCall,nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {understandingFamily} from '../src/analyzer-next-contract.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';

const bound={modelVersion:'openai/gpt-oss-120b',outputTokens:2400};
const input=(question:string):ProviderInput=>({version:workflowPrototypeVersion,question,date:'2026-12-04',context:taskProjection(emptyState(scope))});
const bytes=(call:ReturnType<typeof nextUnderstandingCall>)=>Buffer.byteLength(assistantWireBody(call,bound,'cashneuro-intent-prototype/1'));
const examples=[
 ['read','Сколько потратил за осень на такси?','read'],
 ['comparison','Сопоставь два прежних отчёта.','compare'],
 ['loan','Рассчитай кредит на 400 тыс рублей на пять лет под 14%.','calculate'],
 ['savings','Рассчитай вклад 75000 рублей под 10% на два месяца без пополнений.','calculate'],
 ['calculator','На сколько месяцев хватит финансовой подушки в 200000 рублей?','calculate'],
 ['budget','Покажи прогноз по сохранённому бюджету.','budgets'],
 ['explanation','Объясни, откуда взялся результат.','explain'],
 ['proposal','Создай контрагента «Учебный магазин».','propose'],
 ['source','Какая сейчас ключевая ставка?','source'],
] as const;
test('specialized contracts reduce the actual HTTP body and retain pre-change fingerprints',t=>{
 for(const [family,question,action] of examples){
  const original=expandedUnderstandingCall(input(question)),current=nextUnderstandingCall(input(question));
  assert.equal(understandingFamily(question),family);
  assert.ok(JSON.stringify(current.schema).includes('"'+action+'"'),family);
  assert.ok(bytes(current)<bytes(original)*0.75,family);
  assert.deepEqual(nextUnderstandingCall(input(question),{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(original)}),original);
  assert.deepEqual(nextUnderstandingCall(input(question),{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(current)}),current);
  t.diagnostic(family+' '+bytes(original)+' -> '+bytes(current)+' bytes');
 }
});
test('mixed, unclassified and open clarification requests retain the expanded contract',()=>{
 for(const question of ['Сравни кредит с вкладом с ежемесячными взносами.', 'Посчитай расходы и доходы за октябрь.', 'Найди план на осень; потом напиши вывод.', 'А со следующего месяца?']){
  assert.deepEqual(nextUnderstandingCall(input(question)),expandedUnderstandingCall(input(question)));
 }
 const pending=input('Покажи расходы за ноябрь');
 pending.context.pending={handle:'c1',kind:'calculation',calculator:'deposit',missing:['months']};
 assert.deepEqual(nextUnderstandingCall(pending),expandedUnderstandingCall(pending));
});
test('only an explicit independent task omits history, with replay of the old projection',()=>{
 const previous=input('Новый расчёт: посчитай кредит 365000 рублей на два года под 18%.');
 previous.context.tasks.push({handle:'t1',kind:'calculation',calculator:'deposit',input:{principalRubles:'12000'}});
 previous.context.active='t1';
 const current=nextUnderstandingCall(previous);
 assert.deepEqual((current.input as ProviderInput).context,{active:null,pending:null,tasks:[]});
 const old=expandedUnderstandingCall(previous);
 assert.deepEqual(nextUnderstandingCall(previous,{phase:'understand',state:'sent',fingerprint:nextCallFingerprint(old)}),old);
 for(const question of ['Новый расчёт: посчитай тот же кредит под 18%.','Посчитай 365000 рублей под 18%.','Новый вопрос: сопоставь кредит и сохранённый вклад.']){
  const call=nextUnderstandingCall({...previous,question});
  assert.equal((call.input as ProviderInput).context.tasks.length,1,question);
 }
});
