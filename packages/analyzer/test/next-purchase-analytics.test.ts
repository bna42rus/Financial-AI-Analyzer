import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchaseAnalyticsRequest} from '../src/next/purchase-analytics.ts';
const now='2026-12-09';
test('purchase analytics grammar resolves exact independent chronological periods',()=>{
 assert.deepEqual(purchaseAnalyticsRequest('Какие покупки дороже медианного чека за октябрь 2026?',now),{kind:'purchase_analysis',analysis:'above_median',period:{from:'2026-10-01',through:'2026-10-31'}});
 assert.deepEqual(purchaseAnalyticsRequest('Сравни влияние количества покупок и среднего чека на расходы за ноябрь 2026 и за октябрь 2026',now),{kind:'purchase_analysis',analysis:'frequency_change',before:{from:'2026-10-01',through:'2026-10-31'},after:{from:'2026-11-01',through:'2026-11-30'}});
 assert.equal(purchaseAnalyticsRequest('Посчитай расходы без трёх самых дорогих покупок с 1 октября по 30 ноября 2026',now)?.analysis,'without_top_three');
 for(const q of ['Какие покупки дороже обычного чека за октябрь 2026','Какие покупки дороже медианного чека за октябрь 2026 только в Сбере','Посчитай расходы без трёх самых дорогих покупок','Сравни влияние количества покупок и среднего чека на расходы за ноябрь 2026 и с 1 по 10 ноября 2026','Какие покупки дороже медианного чека за 31 февраля 2026'])
  assert.equal(purchaseAnalyticsRequest(q,now),null,q);
});
