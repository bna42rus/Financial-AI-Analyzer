import {test} from 'node:test';
import assert from 'node:assert/strict';
import {savingsFollowup,nextComparableSavingsMonth} from '../src/next/savings-followup.ts';
test('savings review requires exactly one complete baseline and a later completed month',()=>{
 assert.deepEqual(nextComparableSavingsMonth('2026-10-01','2026-10-31','2026-12-01'),{from:'2026-11-01',through:'2026-11-30',complete:true});
 assert.equal(nextComparableSavingsMonth('2026-10-01','2026-10-15','2026-12-01'),null);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-10')?.complete,false);
 assert.equal(nextComparableSavingsMonth('2026-11-01','2026-11-30','2026-12-31')?.complete,false);
 assert.equal(savingsFollowup('Проверь, сработал ли прошлый план экономии через месяц и измени бюджет'),null);
 assert.deepEqual(savingsFollowup('Объясни основание экономии по категории «Продукты»'),{kind:'explain',category:'продукты'});
});
