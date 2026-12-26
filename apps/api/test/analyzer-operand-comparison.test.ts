import test from 'node:test';
import assert from 'node:assert/strict';
import {fundingOperand} from '../../../packages/analyzer/src/next/funding-operand.ts';
import {localFreshScenarioIntent,consistentFreshReferences} from '../../../packages/analyzer/src/next/fresh-scenarios.ts';
import {savedComparison} from '../../../packages/analyzer/src/next/saved-scenario-comparison.ts';
import {weakUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {bindFreshScenarioReply} from '../src/analyzer-next-scenario-projection.ts';
const d=(n:number)=>({kind:'calculation',calculator:'deposit',handle:'t'+n}),s:any={running:null,pending:null,failure:null,active:'t3',history:[d(1),d(2),{kind:'deposit_comparison',scenarios:['t1','t2'],handle:'t3'}]};
const q='По двум предыдущим вариантам вклада выбери тот, где суммарные начисленные проценты больше. Сколько составляет разница?';
test('comparison binds the active result pair, metric, direction and difference, including the opposite objective',()=>{
 for(const [request,key,dir] of [[q,'interest','max'],[q.replace('больше','меньше'),'interest','min'],['Сопоставь два последних вклада по итоговой сумме; покажи разницу в рублях','value','max']]){
  assert.deepEqual(savedComparison(request!,s)?.parameters,{scenarios:['t1','t2'],criterion:key,objective:dir});
 }
 const loan={...s,active:'t2',history:[1,2].map(n=>({kind:'loan',handle:'t'+n,results:[{input:{}}]}))};
 assert.equal(savedComparison('Из двух предыдущих кредитов выбери тот, где первый платеж меньше. На сколько рублей?',loan)?.parameters.criterion,'payment');
 for(const bad of [q+' Но исключи комиссии.',q.replace('проценты','проценты и комиссия'),q.replace('двум','трем'),q+' Нарисуй график',q.replace('больше','не больше'),q+' В долларах.'])assert.equal(savedComparison(bad,s),null,bad);
 for(const other of [{...s,pending:{}},{...s,active:'t4',history:[...s.history,{kind:'read',handle:'t4'}]},{...s,history:[d(1),s.history[2]]},{...s,history:[d(1),{...d(2),obligationSource:{}},s.history[2]]}])assert.equal(savedComparison(q,other),null);
});
const h='Сравни новые варианты по итоговой сумме: вариант 1: ',a='положу сто тысяч на год, процентов не будет, капитализация ежемесячная',b='отложу те же сто тысяч на год без новых взносов, ставка двенадцать процентов годовых';
test('whole-source facts stay inside their operand, even when amounts/spelling or clause order vary',()=>{
 const full=h+a+'; вариант 2: '+b,plan=localFreshScenarioIntent(s,full);assert.equal(plan?.action,'report');
 if(plan?.action!=='report')throw Error('report');
 const [v1,v2]=plan.parameters.steps.map(z=>z.intent);if(v1?.action!=='calculate'||v2?.action!=='calculate')throw Error('calculator');
 assert.equal(v1.parameters.calculator,'deposit');assert.equal(v2.parameters.calculator,'savings_schedule');
 assert.ok(!v1.parameters.edits.some(e=>e.field==='monthlyAdditionRubles'));assert.ok(!v2.parameters.edits.some(e=>String(e.field)==='capitalization'));
 assert.equal(fundingOperand('отложу 250 000 рублей на два года, ставка 8% годовых, без пополнений')?.complete,true);
 for(const bad of [full.replace('те же сто тысяч','те же пять тысяч'),full.replace('взносов','взносов в долларах'),full+' с издержками 10%',full+' и положу остаток в фонд',full.replace('годовых','в месяц'),full.replace('без новых взносов','без новых взносов, но побольше')])assert.equal(localFreshScenarioIntent(s,bad),null,bad);
 assert.equal(consistentFreshReferences([{body:b,quote:b}]),false);
});
test('typed slots carry proved data, reject invalid production layout, repeated or invented values, variant-crossing quotes',()=>{
 const question=h+a+'; вариант 2: '+b.replace('без новых взносов',''),input:any={version:'cashneuro-analyzer-next-workflow/1',date:'2026-12-01',question,context:{active:null,pending:null,tasks:[]}},c=weakUnderstandingCall(input,undefined,true);
 assert.equal((c.input as any).operandContract.operands[0].mode,'use_source');
 const reply=(parameters:any)=>({relevance:'financial',intent:{action:'compare_variants',operands:[{mode:'use_source',key:'v1'},{mode:'fill',key:'v2',parameters}]}});
 const bound=bindFreshScenarioReply(reply({calculator:'savings_schedule',edits:[]}),c,question) as any;
 assert.equal(bound.intent.action,'report');assert.equal(bound.intent.parameters.steps[1].intent.parameters.edits.length,3);
 for(const bad of [
 {relevance:'financial',intent:{steps:[{action:'calculate',intent:{calculator:'deposit',edits:[]}}]}},
 reply({calculator:'deposit',edits:[]}),reply({calculator:'savings_schedule',edits:[{op:'set',field:'initialRubles',quote:'сто тысяч',value:'100000'}]}),
 reply({calculator:'savings_schedule',edits:[{op:'set',field:'additions',quote:'ставка двенадцать процентов годовых',value:[]}]}),
 reply({calculator:'savings_schedule',edits:[{op:'set',field:'additions',quote:a,value:[]}]})])assert.throws(()=>bindFreshScenarioReply(bad,c,question));
});
test('the same saved-group grammar reuses registry metrics without treating every criterion as money',async()=>{
 const {scenarioRequest}=await import('../../../packages/analyzer/src/next/scenario-alternatives.ts');
 for(const [text,criterion] of [['по сроку достижения цели','goal_months'],['по дефициту ликвидности','liquidity_gap'],['по итоговой сумме','ending']]){
  assert.deepEqual(scenarioRequest('Сопоставь последние два сценария '+text+'. Покажи разницу'),{kind:'rank',criterion});
 }
 assert.deepEqual(scenarioRequest('Сопоставь последние два сценария по цвету. Покажи разницу'),{kind:'rank',criterion:null});
});

test('operand clarification names its slot and never moves an answer to a sibling',async()=>{
 const question=h+'положу сто тысяч на год, процентов не будет; вариант 2: '+b,ctx:any={version:'cashneuro-analyzer-next-workflow/1',date:'2026-12-01',question,context:{active:null,pending:null,tasks:[]}},c=weakUnderstandingCall(ctx,undefined,true);
 const v=bindFreshScenarioReply({relevance:'clarify_operand',key:'v1',missing:'dependency'},c,question) as any;
 const {gapText,resolveGap}=await import('../src/analyzer-prompt-policy.ts');const g={...v.missing,known:[]};
 assert.match(gapText(g,question),/Вариант 1/);
 const resolved=resolveGap(g,question,'капитализация ежемесячная','2026-12-01');
 assert.ok(resolved?.includes('процентов не будет, капитализация ежемесячная; вариант 2:'));
 assert.throws(()=>bindFreshScenarioReply({relevance:'clarify_operand',key:'v1',missing:'capital'},c,question));
 assert.throws(()=>bindFreshScenarioReply({relevance:'clarify_operand',key:'v2',missing:'duration'},c,question));
});
