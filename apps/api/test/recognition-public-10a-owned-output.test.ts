import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {authenticOwnedOutputQuestion,independentPublicOwnedOutputChoice,provesOwnedOutputLifetime,publicOwnedOutputOpening} from './recognition-public-10a-owned-output.ts';
import {isPublicDiagnosticHttpPath} from './recognition-public-10a-loopback.ts';

test('closed independently specified intervals are views, not assumed sum, list, category or bank instructions',()=>{
 assert.deepEqual(independentPublicOwnedOutputChoice('Покажи расходы за ноябрь 2026'),
  {metric:'expenses',period:{start:'2026-11-01',end:'2026-12-01'}});
 assert.deepEqual(independentPublicOwnedOutputChoice('Покажите доходы с 27 февраля по 29 февраля 2024 года.'),
  {metric:'income',period:{start:'2024-02-27',end:'2024-03-01'}});
 assert.deepEqual(independentPublicOwnedOutputChoice('Покажи расходы с 1 по 1 декабря 2025'),
  {metric:'expenses',period:{start:'2025-12-01',end:'2025-12-02'}});
 for(const unsafe of [
  'Покажи расходы за ноябрь','Покажи сумму расходов за ноябрь 2026','Покажи список операций по расходам за ноябрь 2026',
  'Покажи расходы по Т-Банку за ноябрь 2026','Покажи расходы за ноябрь 2026 по категориям',
  'Покажи расходы за ноябрь 2026 без переводов','Покажи расходы за «ноябрь 2026»','Покажи доходы с 1 марта по 31 февраля 2024',
  'Покажи доходы с 28 по 29 февраля 2025','Покажи доходы с 30 ноября по 1 октября 2026','Покажи расходы за ноябрь 2026. Сохрани.',
  'Покажи расходы за ноябрь 2026\n',
 ])assert.equal(independentPublicOwnedOutputChoice(unsafe),null,unsafe);
});

test('public migration admission never consumes later turns or honors their mutation, fault or proposal fields',()=>{
 const first={turn:1,fixture:{corpus:'public_dev',dataSet:'standard_ledger'},expected:{route:'server',text:'Покажи расходы за октябрь 2026'}};
 const entry=(turn=first,blocked:string|null=null)=>({caseId:'open/real-example',blocked,turns:[
  turn,{turn:2,fixture:turn.fixture,expected:{text:'Список операций',revisionMutation:{kind:'test'}}},
 ]}) as unknown as Parameters<typeof publicOwnedOutputOpening>[0];
 assert.deepEqual(publicOwnedOutputOpening(entry()),{source:first.expected.text,selector:{metric:'expenses',period:{start:'2026-10-01',end:'2026-11-01'}}});
 assert.deepEqual(publicOwnedOutputOpening(entry({...first,fixture:{...first.fixture,corpus:'independent_holdout'}})),
  {hold:'ORIGINAL_FIRST_TURN_NOT_READ_ONLY'});
 assert.deepEqual(publicOwnedOutputOpening(entry(first,'SPECIAL_EXECUTION_NOT_SUPPORTED')),{hold:'ORIGINAL_SPECIAL_DRIVER_REQUIRED'});
 assert.deepEqual(publicOwnedOutputOpening(entry({...first,expected:{...first.expected,text:'Покажи расходы Сбера за октябрь 2026'}})),
  {hold:'UNSCOPED_EXPLICIT_DATE_CHOICE_UNPROVED'});
 assert.equal(isPublicDiagnosticHttpPath('/finance/analyzer-task'),true);
 assert.equal(isPublicDiagnosticHttpPath('/finance/commit'),false);
});

test('15 minutes is a server-clock exclusive deadline and a question cannot expose a result or private ledger reference',()=>{
 const now=1_800_000_000_000_000n,s=String(now),end=String(now+900_000_000n);
 assert.equal(provesOwnedOutputLifetime(s,end,s,s),true);
 assert.equal(provesOwnedOutputLifetime(s,end,String(now-1n),String(now+899_999_999n)),true);
 assert.equal(provesOwnedOutputLifetime(s,end,s,end),false);
 assert.equal(provesOwnedOutputLifetime(s,end,s,String(now-1n)),false);
 assert.equal(provesOwnedOutputLifetime(s,end,String(now+1n),String(now+2n)),false);
 assert.equal(provesOwnedOutputLifetime(s,String(now+900_000_001n),s,s),false);
 assert.equal(provesOwnedOutputLifetime(Number(now),end,s,s),false);
 const a={computedAt:'2026-12-21T00:00:00Z',generation:'fixture',mode:'clarification',registryVersion:'11',
  notice:{kind:'clarification',code:'ANALYZER_LEDGER_OUTPUT_CHOICE_REQUIRED'},revision:'0',
  text:'Нужна общая сумма или список операций? Ответьте «сумму» или «список операций».'};
 const result={status:'planless',planDigest:null,understandingCalls:0,historical:false};
 const body={answer:a,result};
 const check=(v:unknown)=>authenticOwnedOutputQuestion(v as Parameters<typeof authenticOwnedOutputQuestion>[0]);
 assert.equal(check(body),true);
 for(const extra of [{operationList:[]},{query:{}},{analysis:{sum:'0'}},{calculation:{}},{report:{}},{reference:'not allowed'}, {mode:'unavailable'}])
  assert.equal(check({...body,answer:{...a,...extra}}),false);
 assert.equal(check({...body,result:{...result,planDigest:'a'.repeat(64)}}),false);
 assert.equal(check({...body,result:{...result,understandingCalls:1}}),false);
});
