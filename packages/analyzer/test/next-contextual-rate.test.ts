import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contextualRate} from '../src/next/contextual-rate.ts';
test('rate-only continuation requires explicit units and verifies previous rate',()=>{
 for(const [q,value] of [['69%','69'],['а 69 процентов','69'],['теперь под 12,5% годовых','12.5'],['то же самое но 69%','69'],['а теперь 69% заместо 22%','69'],['теперь 0% вместо 22%','0']] as const)
  assert.deepEqual(contextualRate(q,'22.00'),{kind:'set',value},q);
 assert.deepEqual(contextualRate('69% вместо 21%','22'),{kind:'conflict'});
 assert.deepEqual(contextualRate('а 69','22'),{kind:'ambiguous'});
 for(const q of ['69% и 800к','69 месяцев','69 рублей','69% от 500000','не 69%','а теперь 69% вместо 22% и измени срок','ставка 69% с третьего месяца'])
  assert.equal(contextualRate(q,'22'),null,q);
});