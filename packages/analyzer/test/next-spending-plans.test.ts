import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSpendingPlan} from '../src/next/spending-plans.ts';
import {resolveScopedSelection,newScopedReadContext,scopedReadPatch,applyScopedReadPatch,isContextualScopedRead} from '../src/next/scoped-selection.ts';
import {scope,catalog,id} from './fixtures/next-finances.ts';
test('spending plan language consumes the whole question and keeps distinct amount and category roles',()=>{
 assert.deepEqual(parseSpendingPlan('Как освободить десять тысяч в месяц с 1 октября по 30 ноября 2026'),{mode:'spending_target',target:'десять тысяч',period:'с 1 октября по 30 ноября 2026'});
 assert.deepEqual(parseSpendingPlan('Сравни экономию на такси и доставках, если сократить такси на 10% и доставки на 30% за октябрь 2026'),{mode:'spending_alternatives',percents:[10,30],period:'за октябрь 2026'});
 assert.deepEqual(parseSpendingPlan('Раздели траты на работу и личные, считая «Такси» рабочими, а «Продукты» личными за октябрь 2026'),{mode:'spending_partition',partition:'purpose',groups:{first:['такси'],second:['продукты']},period:'за октябрь 2026'});
 for(const q of ['Сравни экономию на такси и доставках, если сократить такси на 101% и доставки на 10%','Раздели траты на работу и личные, считая «Такси» обязательными, а «Продукты» личными','Раздели траты на работу и личные и удали операции','Как освободить 1000 рублей в месяц и измени бюджеты'])assert.equal(parseSpendingPlan(q),null,q);
});

test('delegated partition supports the short request without inventing personal facts',()=>{
 assert.deepEqual(parseSpendingPlan('Разнеси на обязательные и необязательные, сам выбери критерий за октябрь 2026'),{mode:'spending_partition',partition:'necessity',period:'за октябрь 2026'});
});

test('temporary partition patch preserves criteria, period and exact source evidence',()=>{
 const question='Раздели траты на обязательные и необязательные, считая «Продукты» обязательными, а «Такси» необязательными за октябрь 2026';
 const env={scope,requestId:id(944),question,date:'2026-11-25',global:{revision:0,filter:{},touched:{}},accessRevision:'synthetic/1',dataRevision:'synthetic/1',catalog};
 const initial=resolveScopedSelection({kind:'scoped_selection',questionQuote:question},env);assert.ok(isContextualScopedRead(initial));if(initial.mode!=='spending_partition')assert.fail();
 const ctx=newScopedReadContext(initial,env),q='Такси считай обязательными',patch=scopedReadPatch(q,ctx,env.date);assert.ok(patch);
 const amended=applyScopedReadPatch(ctx,patch,{...env,question:q});assert.equal(amended.mode,'spending_partition');if(amended.mode!=='spending_partition')assert.fail();
 assert.deepEqual(amended.groups,initial.groups);assert.deepEqual(amended.period,initial.period);assert.deepEqual(amended.overrides,[{categoryId:catalog.categories.find(c=>c.name==='Такси')!.id,group:'first'}]);
 const next=newScopedReadContext(amended,env),show=scopedReadPatch('Покажи теперь только обязательные',next,env.date);assert.ok(show);
 const selected=applyScopedReadPatch(next,show,env);assert.equal(selected.mode,'spending_partition');if(selected.mode==='spending_partition')assert.equal(selected.view,'first');
 assert.equal(scopedReadPatch('Такси считай обязательными и удали операции',next,env.date),null);
 assert.throws(()=>applyScopedReadPatch(next,show,{...env,accessRevision:'changed'}),/TASK_SCOPED_UNION_STALE/);
});

test('savings alternatives retain the exact plan while changing one rate, goal and bonus',()=>{
 const question='Сравни экономию при сокращении категории «Продукты» на 20% и категории «Такси» на 30% за октябрь 2026';
 const env={scope,requestId:id(945),question,date:'2026-11-25',global:{revision:0,filter:{},touched:{}},accessRevision:'synthetic/1',dataRevision:'synthetic/1',catalog};
 const initial=resolveScopedSelection({kind:'scoped_selection',questionQuote:question},env);if(initial.mode!=='spending_alternatives')assert.fail();
 let ctx=newScopedReadContext(initial,env);
 for(const q of ['Теперь второй вариант на 26%','Сложи экономию, если можно','С учетом общей экономии рассчитай накопление на цель: цель 12000 рублей; начальная сумма 0 рублей; ставка 0%; срок 12 месяцев; премия в конце месяца 3: 2400 рублей','Премию пока не учитывай']){
  const patch=scopedReadPatch(q,ctx,env.date);assert.ok(patch,q);const next=applyScopedReadPatch(ctx,patch,{...env,question:q});if(next.mode!=='spending_alternatives')assert.fail();ctx=newScopedReadContext(next,env);
 }
 assert.deepEqual(ctx.request.percents,[20,26]);assert.deepEqual(ctx.request.groups,initial.groups);assert.equal(ctx.request.combine,true);assert.equal(ctx.request.goal?.targetRubles,'12000');assert.deepEqual(ctx.request.goal?.additions,[]);
 assert.equal(scopedReadPatch('Теперь второй вариант на 120%',ctx,env.date),null);
 assert.equal(scopedReadPatch('Сложи экономию и измени операции',ctx,env.date),null);
});
