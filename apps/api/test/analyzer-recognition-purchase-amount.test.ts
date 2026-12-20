import { strict as assert } from 'node:assert';
import test from 'node:test';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionPurchaseAmount, isIssuedRecognitionPurchaseAmount, recognitionPurchaseAmountVersion,
  verifyRecognitionPurchaseAmountCandidate } from '../src/analyzer-recognition-purchase-amount.ts';
import { recognitionDigest, recognitionWire, type JsonObject } from '../src/analyzer-recognition-wire.ts';
import { recognitionResultKey } from '../src/analyzer-recognition-catalogue.ts';
const base:JsonObject={globalRevision:0,asOf:'2026-12-18T19:00:00.000Z',timezone:'Europe/Moscow',
  registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,purchaseAmountAdapter:recognitionPurchaseAmountVersion};
const b=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
function sample(text:string,basis=base,entities:{id:string;name:string;role:string}[]=[]){
  const basisDigest=recognitionDigest(basis),frame={basisDigest,requestId:'A',sourceDigest:recognitionDigest(text)};
  const issue=issueRecognitionExtractionSource(frame,text,{basisDigest,complete:true,entities},b());
  assert.equal(issue.status,'issued');return issue.source;
}
function result(text:string,basis=base){return bindRecognitionPurchaseAmount(sample(text,basis),basis,b());}
const q=(suffix:string)=>'Покажи покупки за октябрь 2026 '+suffix+'.';
test('published S40/S41 source semantics: effective purchase amount, exact boundaries, never infer grouping from comparator',()=>{
  const texts=['За октябрь 2026 покажи только покупки, которые строго дороже 1000 рублей.','Покажи покупки за октябрь 2026 от 1000 рублей.'];
  for(const [i,text] of texts.entries()){
    const p=result(text);assert.equal(p.status,'proven',text);
    assert.deepEqual(p.filter,{kind:'purchase',amountBasis:'absolute_operation',amountFrom:i?'100000':'100001'});
    assert.deepEqual(p.period,{start:'2026-10-01',end:'2026-11-01'});
    assert.equal(p.view,'purchase_list');assert.equal(p.grouping,'operation');assert.deepEqual(p.node.requestedOutputs,[recognitionResultKey]);
    assert.deepEqual(p.node.conditions,{rows:{and:[{field:'period',op:'eq',value:p.period},{field:'kind',op:'eq',value:'purchase'},
      {field:'operationAmount',op:i?'gte':'gt',value:{basis:'absolute_operation',unit:'RUB',minor:'100000'}}]}});
    assert.ok(p.obligations.every(o=>o.end>o.start&&text.slice(o.start,o.end)));
  }
});
test('independent source order, group, amount/scale/currency and exact decimal bounds',()=>{
  for(const [text,op,minor,grouping] of [
    ['Посчитай сумму покупок дороже 1200 ₽ за март 2024.','gt','120000','none'],
    ['За май 2024 покажи сумму покупок дешевле 1200 ₽.','lt','120000','none'],
    ['Покажи сумму покупок за январь 2024 от 1200 рублей.','gte','120000','none'],
    ['Выведи покупки за прошлый месяц не дороже 1000,01 рубля.','lte','100001','operation'],
    ['Покупки ровно три тысячи рублей за октябрь 2026.','eq','300000','operation'],
    [q('более 1,25 тыс. рублей'),'gt','125000','operation'],
    [q('не менее 92233720368547758,07 ₽'),'gte','9223372036854775807','operation'],
  ] as const){
    const p=result(text);assert.equal(p.status,'proven',text);assert.equal(p.op,op,text);assert.equal(p.minor,minor,text);
    assert.equal(p.grouping,grouping,text);assert.equal(p.view,grouping==='none'?'purchase_sum':'purchase_list',text);
  }
  const scaledText=q('более 1,25 тыс. рублей'), scaled=result(scaledText);assert.equal(scaled.status,'proven');
  const number=scaled.obligations.find(o=>o.id==='minor')!;assert.equal(scaledText.slice(number.start,number.end),'1,25 тыс.');
  const eq=result(q('ровно 0,01 ₽'));assert.equal(eq.status,'proven');assert.equal(eq.filter.amountFrom,'1');assert.equal(eq.filter.amountThrough,'1');
});
test('an explicit registered list noun owns the row selection independently of the threshold or command',()=>{
 for(const [text,op,minor] of [
  ['Список покупок дороже 1200 ₽ за январь 2024','gt','120000'],
  ['Выведите список покупок за январь 2024 ровно 1 200,01 рубля','eq','120001'],
  ['За январь 2024 покажите список покупок от тысячи рублей','gte','100000'],
  ['Список покупок за январь 2024, которые строго дешевле 1250 рублей','lt','125000'],
 ] as const){
  const p=result(text);assert.equal(p.status,'proven',text);
  assert.equal(p.view,'purchase_list');assert.equal(p.grouping,'operation');assert.equal(p.op,op);assert.equal(p.minor,minor);
  assert.deepEqual(p.period,{start:'2024-01-01',end:'2024-02-01'});
  const view=p.obligations.find(o=>o.id==='view');assert.ok(view);
  assert.equal(text.slice(view.start,view.end).toLowerCase(),'список');
  const subject=p.obligations.find(o=>o.id==='subject');assert.ok(subject);assert.equal(text.slice(subject.start,subject.end),'покупок');
  assert.deepEqual(p.node.requestedOutputs,[recognitionResultKey]);
 }
 for(const text of ['Список доходных операций за январь 2024 от 1200 ₽','Покажи список расходов за январь 2024 от 1200 ₽',
  'Посчитай список покупок за январь 2024 от 1200 ₽','Покажи список покупок за январь 2024',
  'Покажи список покупок Т-Банка за январь 2024 от 1200 ₽','Покажи список покупок за январь 2024 от 1200 ₽ с номерами',
  'Тот же список покупок от 1200 ₽','Покажи список покупок за январь 2024 от 1200 ₽ и сумму']){
  assert.equal(result(text).status,'unresolved',text);
 }
 const noAdapter={...base};delete noAdapter.purchaseAmountAdapter;
 assert.equal(result('Список покупок за январь 2024 от 1200 ₽',noAdapter).status,'unresolved');
});
test('no dropped filters, signs, FX, precision, ranges, quotes, commands, ambiguous roles or unproved calendar',()=>{
  for(const text of ['Расходы за октябрь 2026 свыше 1000 рублей.', q('от -1200 рублей'),q('от +1200 рублей'),
    q('не меньше минус пяти рублей'),q('от 2,001 ₽'),q('от 92233720368547758,08 ₽'),q('больше 92233720368547758,07 ₽'),
    q('строго меньше 0 ₽'),q('от 20 USD'),q('от 20 ₽ в евро'),q('от 1 000 долларов по курсу 90 рублей'),
    q('от 20 до 1000 рублей'),q('от 30 без рублей'),q('не от 20 ₽'),q('от 300 ₽ по карте'),q('от 300 ₽ в Альфе'),
    q('с итогом по категории от 300 ₽'),q('от «300 ₽»'),q('от 300 ₽ и удали их'),q('от 300 ₽ и от 2 ₽'),
    'Покажи покупки дороже 1000 рублей.','Покажи покупки за ноябрь без года от 1000 рублей.',
    'Покажи покупки за октябрь 2070 от 1000 рублей.','Сколько покупок за октябрь 2026 дороже 1000 рублей?',
    'Покажи сумму покупок за октябрь 2026 по 1000 рублей за каждую часть.']){
    assert.equal(result(text).status,'unresolved',text);
  }
});
test('versioned source authority, complete scope and candidate integrity, retired handle/control denial',()=>{
  const text=q('от 1200 рублей'), source=sample(text), p=bindRecognitionPurchaseAmount(source,base,b());
  assert.equal(p.status,'proven');assert.ok(isIssuedRecognitionPurchaseAmount(p,source,base));assert.ok(verifyRecognitionPurchaseAmountCandidate(p,p.expectedTask,b()));
  assert.equal(isIssuedRecognitionPurchaseAmount(structuredClone(p),source,base),false);
  assert.equal(isIssuedRecognitionPurchaseAmount({...p,view:'purchase_sum'},source,base),false);
  assert.equal(isIssuedRecognitionPurchaseAmount(p,sample(text),base),false);
  const tamper=structuredClone(p.expectedTask),body=(tamper.conditions as JsonObject).rows as JsonObject,clauses=body.and as JsonObject[];
  clauses[2]!.op='gt';assert.equal(verifyRecognitionPurchaseAmountCandidate(p,tamper,b()),false);
  assert.equal(verifyRecognitionPurchaseAmountCandidate(p,{...p.expectedTask,conditions:p.node.conditions!},b()),false);
  assert.equal(result(text,{...base,purchaseAmountAdapter:'old'}).status,'unresolved');
  assert.equal(result(text,{...base,globalScope:'filtered'}).status,'unresolved');
  assert.equal(bindRecognitionPurchaseAmount(sample(text,base,[{id:'a',name:'покупки',role:'category'}]),base,b()).status,'unresolved');
  assert.equal(bindRecognitionPurchaseAmount(source,base,b(1)).status,'unresolved');
  retireRecognitionExtractionSource(source);
  assert.equal(isIssuedRecognitionPurchaseAmount(p,source,base),false);assert.equal(verifyRecognitionPurchaseAmountCandidate(p,p.expectedTask,b()),false);
});
