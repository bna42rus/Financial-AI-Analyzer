import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {independentPublicGroupedOpening,public10aFailedPathEvidence} from './recognition-public-10a-gap-result.ts';

test('grouped opening requires one intact explicit owned month and display dimension',()=>{
 assert.deepEqual(independentPublicGroupedOpening('Покажи расходы за октябрь 2026 по категориям'),
  {metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'}});
 for(const bad of ['Покажи расходы за октябрь по категориям','Покажи расходы за октябрь 2026 по категориям и по банкам',
  'Покажи расходы за октябрь 2026 по категориям. Сохрани.', 'Покажи расходы за октябрь 2026 по категориям\n',
  'Покажи расходы за октябрь 2026 по категориям кроме еды','Покажи доходы за ноябрь и декабрь 2026 по категориям']){
  assert.equal(independentPublicGroupedOpening(bad),null,bad);
 }
});
test('failed paths do not leak amounts or mislabel a present value as missing',()=>{
 const dummy={answer:{query:{metric:'expenses'},result:{points:[]},analysis:{value:'synthetic-secret'}}};
 const got=public10aFailedPathEvidence(dummy,[
  {id:'numeric',path:'answer.analysis.value',op:'eq',value:'expected-secret'},
  {id:'missing',path:'answer.widget.points',op:'length',value:1},
  {id:'present-empty',path:'answer.result.points',op:'length',value:3},
  {id:'expected-absent',path:'answer.query',op:'absent'},
  {id:' met',path:'answer.query.metric',op:'eq',value:'expenses'},
 ]);
 assert.deepEqual(got,[
  {check:'numeric',path:'answer.analysis.value',op:'eq',observation:'PATH_PRESENT_PREDICATE_DIFFERS'},
  {check:'missing',path:'answer.widget.points',op:'length',observation:'PATH_ABSENT'},
  {check:'present-empty',path:'answer.result.points',op:'length',observation:'PATH_PRESENT_PREDICATE_DIFFERS'},
  {check:'expected-absent',path:'answer.query',op:'absent',observation:'PATH_PRESENT_PREDICATE_DIFFERS'},
 ]);
 assert.doesNotMatch(JSON.stringify(got),/secret| met/u);
});
