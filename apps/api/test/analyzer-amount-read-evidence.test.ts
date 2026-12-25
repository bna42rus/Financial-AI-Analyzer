import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {compileTask,emptyState} from '../../../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {equivalentAmountBound} from '../../../packages/analyzer/src/next/amount-bound-evidence.ts';
import {certifyStandaloneAmountRead} from '../src/analyzer-next-verification.ts';
const env={scope,requestId:id(750),date:'2026-12-25',global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1'};
const question=(predicate:string)=>'Посчитай такси по Т-Банку '+predicate+' за октябрь 2026.';
const wire=(expression:string)=>({relevance:'financial',intent:{version:intentVersion,action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
 parameters:{metric:'expenses',grouping:'none',comparison:'none',conditions:[['categories','такси'],['bank','Т-Банку'],['period','октябрь 2026'],['amount',expression]].map(([field,expression])=>({field,expression,op:'set'})),options:{}}}});
const state=emptyState(scope);
test('semantic equivalence requires the original inequality and exact source operand; whole owned read is independently compiled',()=>{
 const rows=[
 ['дороже 123,45 рубля',['>123.45','больше 123,45 рублей'],{'amountFrom':'12346'}],
 ['не менее 123,45 рубля',['>=123.45','≥123,45'],{'amountFrom':'12345'}],
 ['строго дешевле 123,45 рубля',['<123.45','менее 123 рубля 45 копеек'],{'amountThrough':'12344'}],
 ['не дороже 123,45 рубля',['<=123.45','≤123,45'],{'amountThrough':'12345'}],
 ['ровно 123,45 рубля',['=123.45','==123.45'],{'amountFrom':'12345','amountThrough':'12345'}],
 ['больше или равно 5 рублей',['≥5','как минимум 5 рублей'],{amountFrom:'500'}],
 ['как максимум 5 рублей',['<=5','меньше или равно 5'],{amountThrough:'500'}],
 ['≥5 ₽',['>=5'],{amountFrom:'500'}],['<=5 рублей',['≤5'],{amountThrough:'500'}],
 ['>5 рублей',['дороже 5'],{amountFrom:'501'}],['<5 рублей',['ниже 5'],{amountThrough:'499'}],
 ['=0 рублей',['ровно 0'],{amountFrom:'0',amountThrough:'0'}],
 ['от 100 до 123,45 рубля',['100..123.45'],{'amountFrom':'10000','amountThrough':'12345'}],
 ] as const;
 for(const [source,forms,filter] of rows)for(const model of forms){
  const e={...env,question:question(source)},raw=wire(model),before=structuredClone(raw);
  const a=certifyStandaloneAmountRead(raw,state,e);assert.ok(a&&a!=='conflict',source+' <- '+model);assert.deepEqual(raw,before);
  const p=compileTask(state,e,a.value.intent).preparation;assert.ok(p.status==='ready'&&p.task.kind==='read');
  for(const [k,v] of Object.entries(filter))assert.equal(p.task.node.query.filter[k as 'amountFrom'],v);
  assert.equal(p.task.node.query.filter.bankId,'tbank');
 }
});
test('wrong equality, cent nudge, currency, multiple operands, quoted or negated conditions and incomplete intent remain closed',()=>{
 for(const bad of ['>=1000','≥1000.01','<1000','<=1000','=1000','>1001','1000','!=1000','>1000%','от 1000 до 1100','>1000 USD'])
  assert.equal(certifyStandaloneAmountRead(wire(bad),state,{...env,question:question('дороже 1000 рублей')}),'conflict',bad);
 for(const source of ['не дороже 1000 рублей','дешевле 1000 рублей','дороже 1000 рублей или 2000 рублей','дороже 1000 рублей и ниже 1200 рублей',
  'дороже 1000 долларов','дороже 1000 рубля 50 копеек','дороже 1000 рублей за штуку','не учитывай покупки дороже 1000 рублей','«дороже 1000 рублей»','среднее по группе дороже 1000 рублей']){
  const test=certifyStandaloneAmountRead(wire('>1000'),state,{...env,question:question(source)});assert.ok(test===null||test==='conflict',source);
 }
 for(const [p,q] of [['>5','не менее 5 рублей'],['<=5','меньше 5 рублей'],['<5','не больше 5 рублей'],['=5','от 5 рублей'],['1..9','от 1 до 8 рублей']])
  assert.equal(equivalentAmountBound(p!,q!),false);
 const e={...env,question:question('дороже 1000 рублей')};
 const wrongScope=wire('>1000');wrongScope.intent.parameters.conditions=wrongScope.intent.parameters.conditions.filter(c=>c.field!=='bank');
 assert.equal(certifyStandaloneAmountRead(wrongScope,state,e),null);
});
