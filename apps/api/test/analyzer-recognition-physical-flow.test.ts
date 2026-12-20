import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {initialSemantics} from '../../../packages/finance-core/src/model.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionPhysicalFlow,observeRecognitionPhysicalFlow,isIssuedRecognitionPhysicalFlow,recognitionPhysicalFlowQuery} from '../src/analyzer-recognition-physical-flow.ts';
import type {SealedRecognitionPlan} from '../src/analyzer-recognition-plan.ts';
import {recognitionDigest,recognitionWire,type JsonObject} from '../src/analyzer-recognition-wire.ts';
const b=()=>recognitionWorkBudget(1000,()=>0,65536);
const basis:JsonObject={ownerId:'owner',generation:'generation',chatId:'chat',chatEpoch:'epoch',accessRevision:'0',dataRevision:'0',
 globalRevision:0,timezone:'Europe/Moscow',asOf:'2026-12-15T10:00:00.000Z',registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash};
const issued=(text:string,context=basis)=>{
 const frame={requestId:'same-turn',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(context)};
 const s=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());
 assert.equal(s.status,'issued');return s.source;
};
const window=(start:string,end:string)=>({range:{from:start,through:new Date(Date.parse(end)-86400000).toISOString().slice(0,10)},period:{start,end}});
test('whole monetary question independently proves one side of signed physical movement plus one bounded historic period',()=>{
 for(const [text,direction,key] of [
  ['Сколько всего поступило за октябрь 2026?','credit','amountFrom'],
  ['Сколько всего списано за октябрь 2026?','debit','amountThrough'],
  ['Сколько зачислено в октябре?','credit','amountFrom'],
  ['Какова сумма зачислений за прошлый месяц?','credit','amountFrom'],
  ['Посчитай сумму списаний с 1 по 30 ноября 2026','debit','amountThrough'],
  ['В ноябре 2026 сколько списали?','debit','amountThrough'],
 ] as const){
  const s=issued(text),p=bindRecognitionPhysicalFlow(s,basis,b());assert.ok(p,text);
  assert.equal(p.direction,direction);
  assert.deepEqual(p.node.requestedOutputs,['result.display']);
  const rows=(p.node.conditions?.rows as {and:unknown[]}).and;
  assert.deepEqual(rows[1],{field:'operationAmount',op:direction==='credit'?'gt':'lt',value:{basis:'signed_operation',unit:'RUB',minor:'0'}},text);
  const plan={...s.frame,nodes:[p.node],visibleRoots:[p.node.id],bindings:[],blocked:[],pruned:[],plan:{outputs:[{ref:p.node.id,output:'result.display'}]}} as unknown as SealedRecognitionPlan;
  const input={...p.node.parameters,...p.node.conditions};
  const verified=recognitionPhysicalFlowQuery(p,s,plan,p.node.id,input,window);
  assert.equal(verified?.query.filter[key],direction==='credit'?'1':'-1');assert.equal(verified?.query.filter.amountBasis,'signed_operation');
  assert.equal(verified?.query.metric,'turnover');
  assert.equal(recognitionPhysicalFlowQuery(p,s,plan,p.node.id,{...input,bank:'other'},window),null);
  assert.equal(recognitionPhysicalFlowQuery(p,issued(text),plan,p.node.id,input,window),null);
  assert.equal(isIssuedRecognitionPhysicalFlow({...p},s),false);
  retireRecognitionExtractionSource(s);assert.equal(isIssuedRecognitionPhysicalFlow(p,s),false);
 }
});
test('list wording, counts, quotes, amounts, added scope and stale head are not physical totals',()=>{
 for(const text of ['Сколько покупок списали за ноябрь 2026?','Посчитай платежи за октябрь 2026','Сколько операций поступило за октябрь 2026',
  'Покажи зачисления за октябрь 2026','Сколько было поступлений за октябрь 2026','Не показывай сумму списаний за октябрь 2026',
  'Сколько поступило за октябрь 2026, без переводов','Сколько списано больше 100 рублей за октябрь 2026',
  'Сколько поступило по Сберу за октябрь 2026','Сколько всего поступило за октябрь 2026 и сколько списалось',
  'Сколько поступило за декабрь 2026','Сколько списано сегодня','Сколько за октябрь 2026?','Сколько «поступило» за октябрь 2026'])
  assert.equal(bindRecognitionPhysicalFlow(issued(text),basis,b()),null,text);
 for(const ctx of [{...basis,checkpointHead:'known'}, {...basis,globalScope:'filtered'}]){
  assert.equal(bindRecognitionPhysicalFlow(issued('Сколько списано за октябрь 2026?',ctx),ctx,b()),null);
 }
});
const part=(id:string,amountMinor:string,included=true)=>({id,amountMinor,included,componentId:null,allocationId:null,role:'neutral' as const,categoryId:null,subcategoryId:null,basis:[]});
function row(id:string,amountMinor:string,parts:ReturnType<typeof part>[],reasons:string[]=[]):OperationRow{
 return {id,amountMinor,parts,accountId:'own',date:{precision:'day',date:'2026-10-25'},analyticsRole:'neutral',reviewReasons:reasons,
  decompositionActive:true,excludedMinor:'0',neutralMinor:'0',unresolvedMinor:'0',comment:'synthetic',classification:initialSemantics('own_transfer')};
}
test('native terminal portions confirm but cannot inflate a whole physical operation; duplicate or incomplete coverage refuses',()=>{
 const range={from:'2026-10-01',through:'2026-10-31'},incoming=row('in','100',[part('1','60'),part('2','40')]),
  outbound=row('out','-9223372036854775808',[part('3','-9223372036854775808')]),excluded=row('excluded','30',[part('4','30',false)]),
  zero=row('zero','0',[part('5','0')]);
 const all=[incoming,outbound,excluded,zero];
 assert.deepEqual(observeRecognitionPhysicalFlow(all,range,'credit',b()),{sum:'100',operationIds:['in']});
 assert.deepEqual(observeRecognitionPhysicalFlow(all,range,'debit',b()),{sum:'9223372036854775808',operationIds:['out']});
 assert.deepEqual(observeRecognitionPhysicalFlow([zero],range,'debit',b()),{sum:'0',operationIds:[]});
 for(const rows of [[incoming,incoming], [{...incoming,reviewReasons:['possible_duplicate']}], [row('mixed','100',[part('6','101'),part('7','-1')])],
  [row('missing','100',[part('8','99')])],[row('partial','100',[part('9','60'),part('10','40',false)])],
  [row('repeated','100',[part('11','50'),part('11','50')])]])
  assert.equal(observeRecognitionPhysicalFlow(rows,range,'credit',b()),null);
});
