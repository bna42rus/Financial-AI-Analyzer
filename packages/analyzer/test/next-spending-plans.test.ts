import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSpendingPlan} from '../src/next/spending-plans.ts';
test('spending plan language consumes the whole question and keeps distinct amount and category roles',()=>{
 assert.deepEqual(parseSpendingPlan('Как освободить десять тысяч в месяц с 1 октября по 30 ноября 2026'),{mode:'spending_target',target:'десять тысяч',period:'с 1 октября по 30 ноября 2026'});
 assert.deepEqual(parseSpendingPlan('Сравни экономию на такси и доставках, если сократить такси на 10% и доставки на 30% за октябрь 2026'),{mode:'spending_alternatives',percents:[10,30],period:'за октябрь 2026'});
 assert.deepEqual(parseSpendingPlan('Раздели траты на работу и личные, считая «Такси» рабочими, а «Продукты» личными за октябрь 2026'),{mode:'spending_partition',partition:'purpose',groups:{first:['такси'],second:['продукты']},period:'за октябрь 2026'});
 for(const q of ['Сравни экономию на такси и доставках, если сократить такси на 101% и доставки на 10%','Раздели траты на работу и личные, считая «Такси» обязательными, а «Продукты» личными','Раздели траты на работу и личные и удали операции','Как освободить 1000 рублей в месяц и измени бюджеты'])assert.equal(parseSpendingPlan(q),null,q);
});

test('delegated partition supports the short request without inventing personal facts',()=>{
 assert.deepEqual(parseSpendingPlan('Разнеси на обязательные и необязательные, сам выбери критерий за октябрь 2026'),{mode:'spending_partition',partition:'necessity',period:'за октябрь 2026'});
});
