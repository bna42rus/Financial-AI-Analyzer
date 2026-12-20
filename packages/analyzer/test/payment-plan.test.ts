import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paymentOccurrences} from '../src/payment-plan.ts';

test('monthly dates return to the original day after a shorter month',()=>{
 const schedule={anchor:'2024-01-31',start:'2024-01-31',repeat:'monthly' as const,endDate:null,cutoff:null};
 assert.deepEqual([...paymentOccurrences(schedule,'2024-02-01','2024-05-01')],['2024-02-29','2024-03-31','2024-04-30']);
 assert.deepEqual([...paymentOccurrences(schedule,'2025-02-01','2025-03-31')],['2025-02-28','2025-03-31']);
 assert.deepEqual([...paymentOccurrences({...schedule,start:'2025-02-28',endDate:'2025-03-31'},'2025-02-01','2025-04-30')],['2025-02-28','2025-03-31']);
});
test('yearly leap day, weekly day-only, and inclusive end with exclusive cutoff',()=>{
 const yearly={anchor:'2024-02-29',start:'2024-02-29',repeat:'yearly' as const,endDate:null,cutoff:null};
 assert.deepEqual([...paymentOccurrences(yearly,'2025-01-01','2028-03-01')],['2025-02-28','2026-02-28','2027-02-28','2028-02-29']);
 const weekly={anchor:'2026-03-08',start:'2026-03-08',repeat:'weekly' as const,endDate:'2026-03-22',cutoff:null};
 assert.deepEqual([...paymentOccurrences(weekly,'2026-03-09','2026-04-01')],['2026-03-15','2026-03-22']);
 assert.deepEqual([...paymentOccurrences({...weekly,cutoff:'2026-03-22'},'2026-03-09','2026-04-01')],['2026-03-15']);
 assert.deepEqual([...paymentOccurrences({...weekly,repeat:'once',endDate:null},'2026-03-09','2026-04-01')],[]);
});
