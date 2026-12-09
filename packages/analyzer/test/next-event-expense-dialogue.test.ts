import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventExpenseDialogue,eventExpenseWindow} from '../src/next/event-expense-dialogue.ts';
import {purchaseAnalyticsRequest,localSplitPurchaseSubject} from '../src/next/purchase-analytics.ts';
test('event window uses an explicit event date, includes event day only after and never infers it from operations',()=>{
 const today='2026-12-09';
 const missing=eventExpenseDialogue('Покажи расходы за время до и после смены работы',today);
 assert.equal(missing?.kind,'waiting');
 const date=eventExpenseDialogue('2026-11-04',today,missing?.kind==='waiting'?missing.fields:undefined);
 assert.equal(date?.kind,'waiting');
 assert.deepEqual(eventExpenseDialogue('по 3 дня',today,date?.kind==='waiting'?date.fields:undefined),{kind:'ready',request:{kind:'purchase_analysis',analysis:'expense_period_change',before:{from:'2026-11-01',through:'2026-11-03'},after:{from:'2026-11-04',through:'2026-11-06'},eventDate:'2026-11-04'}});
 assert.equal(eventExpenseWindow('2026-12-08',3,today),null);
 assert.equal(eventExpenseWindow('2026-02-29',3,today),null);
 assert.equal(eventExpenseDialogue('по 1 дню',today,{eventDate:'2026-11-04'})?.kind,'ready');
 assert.equal(eventExpenseDialogue('Расходы за ноябрь 2026',today,{eventDate:'2026-11-04'}),null);
 assert.equal(purchaseAnalyticsRequest('Проверь полноту выписок за ноябрь 2026 только в Сбере',today),null);
 assert.equal(localSplitPurchaseSubject('Покажи только части смешанных покупок по категории «Продукты» за март 2026',today)?.conditions[0]?.field,'categories');
});
