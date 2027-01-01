import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blockedLiteralReason,scalarDisplayClause,planLedgerEntities,bindLedgerRead,proveCompleteLedger,proveSpecializedLedger} from '../src/analyzer-ledger-entities.ts';
import {paidLedgerReplies,paidLedgerQuestion} from './fixtures/grounded-ledger-receipts.ts';
import {catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {compileTask,emptyState} from '../../../packages/analyzer/src/next/tasks.ts';
import {certifyStandaloneAmountRead,independentlyVerified} from '../src/analyzer-next-verification.ts';
const env={scope,requestId:id(75),date:'2026-12-25',global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1',question:paidLedgerQuestion};
const x={banks:['tbank','sber','Учебный банк'],merchants:['Лавка','Учебный магазин'],overflow:false},state=emptyState(scope);
test('both complete paid receipts previously fail, new scope independently proves all four filters',()=>{
 for(const r of paidLedgerReplies){
  const before=structuredClone(r),old=certifyStandaloneAmountRead(r,state,env);assert.equal(old,null);
  assert.throws(()=>compileTask(state,env,r.intent),/TASK_AMOUNT_LITERAL_REQUIRED/);
  const plan=planLedgerEntities(env,x);assert.ok(plan?.status==='ready');
  const current={...env,readEntityBindings:plan.bindings};const v=bindLedgerRead(r,plan,current,state);assert.ok(v);
  const p=compileTask(state,current,v.intent).preparation;assert.ok(p.status==='ready'&&p.task.kind==='read');
  assert.deepEqual(p.task.node.query.filter,{from:'2026-10-01',through:'2026-10-31',categoryIds:[catalog.categories[0]!.id],bankId:'tbank',amountFrom:'100001',amountBasis:'absolute_operation'});assert.deepEqual(r,before);
  const hints=JSON.stringify(plan.hints);assert.ok(!hints.includes(catalog.categories[0]!.id)&&!hints.includes('Лавка'));
  const bad=structuredClone(r);bad.intent.parameters.conditions[1]!.expression='Лавка';assert.throws(()=>bindLedgerRead(bad,plan,current,state),/TASK_READ_SCOPE_CONFLICT/);
  bad.intent.parameters.conditions[1]!.expression='Сбер';assert.throws(()=>bindLedgerRead(bad,plan,current,state),/TASK_READ_SCOPE_CONFLICT/);
  bad.intent.parameters.conditions=r.intent.parameters.conditions.map(c=>c.field==='amount'?{...c,expression:'>=1000'}:c);assert.throws(()=>bindLedgerRead(bad,plan,current,state),/TASK_AMOUNT_LITERAL_REQUIRED/);
 }
});
test('unknowns, near candidates, cross-role collisions, overflow, custom bank and store',()=>{
 const plan=(q:string,extra=x)=>planLedgerEntities({...env,question:q},extra);
 for(const [role,name] of [['категории','Продуктв'],['банку','Т-Бнк'],['счёту','Учебный счт'],['контрагенту','Нет Такого'],['магазину','Неизвестный магазин']]){
  const r=plan('Покажи расходы по '+role+' «'+name+'» за октябрь 2026');assert.equal(r?.status,'ask',role);
  if(name==='Продуктв'){assert.ok(r?.status==='ask'&&r.options[0]?.label.includes('Продукты'));}
 }
 const e={...env,question:'Покажи расходы по Лавка за октябрь 2026',catalog:{...catalog,counterparties:[{id:id(78),name:'Лавка'}]}};
 const collision=planLedgerEntities(e,x);assert.ok(collision?.status==='ask');assert.deepEqual(new Set(collision.options.map(o=>o.field)),new Set(['merchant','counterparties']));
 const opt=collision.options.find(o=>o.field==='merchant')!;const v=planLedgerEntities(e,x,[opt]);assert.ok(v?.status==='ready');assert.deepEqual(v.bindings.items[0]?.value,{merchant:'Лавка',merchantExact:true});
 assert.equal(plan('Покажи расходы в магазине «Лавка» за октябрь 2026',{...x,overflow:true})?.status,'ask');
 const custom=plan('Покажи расходы по банку «Учебный банк» за октябрь 2026');assert.ok(custom?.status==='ready');assert.deepEqual(custom.bindings.items[0]?.value,{bankId:'Учебный банк'});
 const store=plan('Покажи расходы в магазине «Т-Банк» за октябрь 2026',{...x,merchants:['Т-Банк']});assert.ok(store?.status==='ready');assert.equal(store.entries[0]!.ref.field,'merchant');
 const remaining=plan('Покажи расходы в категории «Продукты» и передай деньги за октябрь 2026');assert.equal(remaining,null);
});
test('partial evidence vetoes an omitted explicit role but keeps other read semantics unchanged',()=>{
 const e={...env,question:'Сколько денег ушло в категории «Продукты» за неделю?'};
 const p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&!p.complete);const r=structuredClone(paidLedgerReplies[0]!);
 assert.throws(()=>bindLedgerRead(r,p,e,state),/TASK_READ_SCOPE_CONFLICT/);
 r.intent.parameters.conditions=[{field:'categories',op:'set',expression:'Продукты'},{field:'period',op:'set',expression:'за неделю'}];
 const v=bindLedgerRead(r,p,e,state);assert.ok(v);assert.equal(v.intent.parameters.conditions.length,2);
});
test('unrelated catalogue names, private strings and large lists are not sent; partial stores are not zero balances',()=>{
 const e={...env,catalog:{...catalog,accounts:Array.from({length:12},(_,i)=>({...catalog.accounts[0]!,id:id(i+22),name:'Чужое неупомянутое имя '+i})),counterparties:[{id:id(78),name:'Редкое секретное имя'}]}};
 const p=planLedgerEntities(e,x);assert.ok(p?.status==='ready');const text=JSON.stringify(p.hints);
 assert.ok(!text.includes('Редкое')&&!text.includes('Чужое')&&!text.includes('Учебный магазин'));
 assert.equal(planLedgerEntities({...env,question:'Покажи расходы в магазине «Мимо» за октябрь 2026'},x)?.status,'ask');
 const money=planLedgerEntities({...env,question:'Посчитай зарплату за октябрь 2026',catalog:{...catalog,categories:[{id:id(71),role:'income',name:'Зарплату',parentId:null}]}},x);
 assert.ok(money?.status==='ready'&&money.intent.parameters.metric==='income');
});
test('a registered alias binds only to a merchant actually seen by the owner; child role stays a subcategory',()=>{
 const env2={...env,question:'Покажи расходы в магазине «вкусвилла» за октябрь 2026'};
 const yes=planLedgerEntities(env2,{...x,merchants:['ВкусВилл']});assert.ok(yes?.status==='ready');assert.deepEqual(yes.bindings.items[0]?.value,{merchant:'ВкусВилл',merchantExact:true});
 assert.equal(planLedgerEntities(env2,x)?.status,'ask');
 const e={...env,question:'Покажи расходы в подкатегории «Продукты» за октябрь 2026',catalog:{...catalog,categories:[...catalog.categories,{id:id(70),name:'Продукты',parentId:catalog.categories[1]!.id,role:'expense',hidden:false}]}};
 const p=planLedgerEntities(e,x);assert.ok(p?.status==='ready');assert.deepEqual(p.bindings.items[0]?.value,{categoryIds:[catalog.categories[1]!.id],subcategoryIds:[id(70)]});
});

test('arbitrary owner bank with exact label or alias never means merchant, unknown, or other',()=>{
 const banks=['named:северный учебный банк','named:втб','named:альфа-банк','named:райффайзенбанк','other'];
 for(const [alias,id] of [['Северному учебному банку',banks[0]],['VTB',banks[1]],['Альфа-Банку',banks[2]],['Raiffeisen',banks[3]]]){
  const question='Покажи расходы по банку «'+alias+'» за октябрь 2026',e={...env,question};
  const p=planLedgerEntities(e,{banks,merchants:['ВТБ'],overflow:false});assert.ok(p?.status==='ready'&&p.complete,alias);
  const c=compileTask(state,{...e,readEntityBindings:p.bindings},p.intent).preparation;assert.ok(c.status==='ready'&&c.task.kind==='read');assert.equal(c.task.node.query.filter.bankId,id);
 }
 for(const v of ['Чужой банк','Банк не определён'])assert.equal(planLedgerEntities({...env,question:'Покажи расходы по банку «'+v+'» за октябрь 2026'},{banks,merchants:[],overflow:false})?.status,'ask');
 const conflict=planLedgerEntities({...env,question:'Покажи расходы по ВТБ за октябрь 2026'},{banks,merchants:['ВТБ'],overflow:false});assert.equal(conflict?.status,'ask');
});

test('public aliases do not merge two owned issuers, and ambiguous typing does not select a filter',()=>{
 const q='Покажи расходы по банку «Учебный банк» за октябрь 2026';
 const p=planLedgerEntities({...env,question:q},{banks:['named:ао учебный банк','named:ооо учебный банк'],merchants:[],overflow:false});
 assert.ok(p?.status==='ask');assert.equal(p.options.length,2);
});
test('a visual default never interprets missing/contradictory financial operands or guesses a bank/date',async()=>{
 const {localReportIntent}=await import('../../../packages/analyzer/src/next/local-report.ts');
 for(const question of ['Покажи не график расходов по неделям за октябрь 2026','Покажи трафик расходов по неделям за октябрь 2026','Покажи график расходв по неделям за октябрь 2026',
  'Покажи график расходов по неделям без Сбера за октябрь 2026','Покажи график расходов по неделям за октябрь 2026 и верни деньги',
  'Покажи линейный график расходов по категориям за октябрь 2026','Покажи график расходов по неделям за неясный период']){
  assert.notEqual(localReportIntent({...env,question},state)?.presentation.format,'chart',question);
 }
});

test('fronted dates, joined positive roles, inflected names and separate per-purchase predicates remain a single proved read',()=>{
 const q='За октябрь 2026 посчитай расходы по категории «Продукты» и по Т-Банку, покупки строго дороже 1000 рублей.';
 for(const [text,bank,key,bound,month] of [
  [q,'tbank','amountFrom','100001','10'],
  ['В ноябре 2026, покажи траты по Сберу и в категории «Продукты», покупки не выше 1600 рублей.','sber','amountThrough','160000','11'],
  ['За ноябрь 2026 найди расходы по категории «Продукты» и по Сберу, покупки ровно 7 рублей.','sber','amountFrom','700','11']
 ] as const){
  const e={...env,question:text},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&p.complete,text);
  const c=proveCompleteLedger(p,{...e,readEntityBindings:p.bindings},state)?.preparation;assert.ok(c?.status==='ready'&&c.task.kind==='read',text);
  const f=c.task.node.query.filter;assert.equal(f.from,'2026-'+month+'-01');assert.equal(f.through,'2026-'+month+(month==='10'?'-31':'-30'));
  assert.equal(f.bankId,bank);assert.deepEqual(f.categoryIds,[catalog.categories[0]!.id]);assert.equal(f.kind,'purchase');assert.equal(f[key],bound);
 }
 for(const text of [q.replace(' и по',' или по'),q.replace(' и по',' и не по'),q.replace(' и по',' кроме '),q.replace('1000 рублей','1000 рублей и переведи остаток'),q.replace('Т-Банку','Неизвестному Банку'),q.replace('октябрь 2026','октябрь и ноябрь 2026'),q.replace('рублей.','рублей за ноябрь 2026.'),q.replace(' и по',' и и по'),q.replace('покупки строго','сумма по группе строго')]){
  const e={...env,question:text},p=planLedgerEntities(e,x);
  assert.ok(p?.status!=='ready'||!p.complete||!proveCompleteLedger(p,{...e,readEntityBindings:p.bindings},state),text);
 }
});

test('a unique literal owned child outranks a dictionary synonym, never a conflicting literal or partial catalogue',()=>{
 const name='Рестораны и кафе',q='Покажи расходы по категории «'+name+'» за ноябрь 2026';
 const cat=(id0:number,name:string,parentId:string|null)=>({id:id(id0),name,parentId,role:'expense' as const});
 const cs=[cat(71,'Еда вне дома',null),cat(72,name,id(71))],e={...env,question:q,catalog:{...catalog,categories:cs}};
 const v=planLedgerEntities(e,x);assert.ok(v?.status==='ready');assert.deepEqual(v.bindings.items[0]?.value,{categoryIds:[id(71)],subcategoryIds:[id(72)]});
 const dupe=planLedgerEntities({...e,catalog:{...e.catalog,categories:[...cs,cat(73,name,null)]}},x);assert.equal(dupe?.status,'ask');
 assert.equal(planLedgerEntities({...e,ledgerPartialRoles:['categories']},x)?.status,'ask');
});
test('real model savings plan and full local grammar share proof of ALL operands, not only category and period',()=>{
 const e={...env,question:'За октябрь 2026 посчитай экономию, если сократить расходы по категории «Продукты» на 15%'};
 const scope=planLedgerEntities(e,x);assert.ok(scope?.status==='ready'&&!scope.complete);
 const current={...e,readEntityBindings:scope.bindings},p=proveSpecializedLedger(scope,current,state);assert.ok(p);
 const raw={relevance:'financial',intent:{version:'cashneuro-intent-prototype/1',action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},
  parameters:{metric:'expenses',grouping:'category',comparison:null,conditions:[{op:'set',field:'period',expression:'За октябрь 2026'},{op:'set',field:'categories',expression:'«Продукты»'}],options:{purpose:'savings',reductionPercent:15}}}};
 const agrees=(v:unknown)=>{try{const bound=bindLedgerRead(v,scope,current,state);return !!bound&&independentlyVerified(state,current,compileTask(state,current,bound.intent),p.proof);}catch{return false;}};
 assert.ok(agrees(raw));
 for(const options of [{},{purpose:'savings'},{purpose:'savings',reductionPercent:16}])assert.equal(agrees({...raw,intent:{...raw.intent,parameters:{...raw.intent.parameters,options}}}),false);
 for(const quote of ['За ноябрь 2026','За октябрь 2025']){const other=structuredClone(raw);other.intent.parameters.conditions[0]!.expression=quote;assert.equal(agrees(other),false);}
 assert.equal(agrees({relevance:'unrelated',intent:null}),false);
 assert.equal(proveSpecializedLedger(scope,{...current,question:e.question+' и переведи остаток'},state),null);
 assert.equal(proveSpecializedLedger({...scope,locked:[...scope.locked,{field:'metric',quote:'доходы',value:'income'}]},current,state),null);
});

test('operation syntax is not an owner lookup; a share binds the category to exactly one read',async()=>{
 const {localReportIntent,ledgerReportDerivation}=await import('../../../packages/analyzer/src/next/local-report.ts');
 const op='Долю общих расходов',special={...catalog.categories[0]!,id:id(77),name:op};
 const cs={...catalog,categories:[...catalog.categories,special]};
 for(const [text,expected] of [
  ['Покажи долю общих расходов по категории «Продукты» за ноябрь 2026',catalog.categories[0]!.id],
  ['Какую долю всех расходов занимает «Такси» за октябрь 2026?',catalog.categories[1]!.id],
  ['Какая доля всех расходов приходится на «Долю общих расходов» за ноябрь 2026?',id(77)],
 ] as const){
  const e={...env,question:text,catalog:cs};
  const scope=planLedgerEntities(e,x);assert.ok(scope?.status==='operands',text);
  assert.deepEqual(scope.bindings.items.map(b=>b.value),[{categoryIds:[expected]}]);
  const current={...e,readEntityBindings:scope.bindings},it=localReportIntent(current,state);assert.ok(it?.action==='report');
  const p=compileTask(state,current,it).preparation;assert.ok(p.status==='ready'&&p.task.kind==='read_report');
  const [lhs,rhs]=p.task.queries;assert.deepEqual(lhs!.query.filter.categoryIds,[expected]);
  assert.equal(rhs!.query.filter.categoryIds,undefined);assert.equal(lhs!.query.filter.from,rhs!.query.filter.from);assert.equal(lhs!.query.filter.through,rhs!.query.filter.through);
 }
 const regular=planLedgerEntities({...env,catalog:cs,question:'Покажи расходы по категории «Долю общих расходов» за ноябрь 2026'},x);
 assert.ok(regular?.status==='ready'&&regular.complete);assert.deepEqual(regular.entries[0]!.ref.value,{categoryIds:[id(77)]});
 assert.equal(ledgerReportDerivation('Сравни расходы по категориям «Долю общих расходов» и «Такси» за ноябрь 2026'),null);
});
test('unknowns ask for the actual operand; no broadened calculation for extra boolean clauses, duplicate names or incomplete lookup',async()=>{
 const {localReportIntent}=await import('../../../packages/analyzer/src/next/local-report.ts');
 const q='Покажи долю общих расходов по категории «Продукты» за ноябрь 2026';
 const near=planLedgerEntities({...env,question:q.replace('Продукты','Продуктв')},x);assert.ok(near?.status==='ask');
 assert.match(near.text,/Продуктв/u);assert.ok(near.options.some(o=>o.label.includes('Продукты')));
 const typo={...env,question:q.replace('Продукты','Продуктв')},chosen=planLedgerEntities(typo,x,[near.options[0]!]);
 assert.ok(chosen?.status==='operands');const bound={...typo,readEntityBindings:chosen.bindings},it=localReportIntent(bound,state);
 assert.ok(it?.action==='report');const p=compileTask(state,bound,it).preparation;assert.ok(p.status==='ready'&&p.task.kind==='read_report');
 assert.deepEqual(p.task.queries[0]!.query.filter.categoryIds,[catalog.categories[0]!.id]);assert.equal(p.task.queries[1]!.query.filter.categoryIds,undefined);
 const dup={...env,question:q,catalog:{...catalog,categories:[...catalog.categories,{...catalog.categories[0]!,id:id(77)}]}};
 assert.equal(planLedgerEntities(dup,x)?.status,'ask');assert.equal(planLedgerEntities({...env,question:q,ledgerPartialRoles:['categories']},x)?.status,'ask');
 for(const question of [q+' без Сбера',q+' или за декабрь',q+'; переведи деньги',q.replace('по категории','не по категории')]){
  assert.notEqual(planLedgerEntities({...env,question},x)?.status,'operands',question);
  assert.notEqual(localReportIntent({...env,question},state)?.action,'report',question);
 }
});
test('two explicitly named analytical operands are never collapsed to a single global category',async()=>{
 const {localReportIntent}=await import('../../../packages/analyzer/src/next/local-report.ts');
 const question='Сравни расходы по категории «Продукты» за октябрь 2026 и по категории «Такси» за ноябрь 2026',e={...env,question};
 const s=planLedgerEntities(e,x);assert.ok(s?.status==='operands');const current={...e,readEntityBindings:s.bindings};
 const i=localReportIntent(current,state);assert.ok(i?.action==='report');
 const p=compileTask(state,current,i).preparation;assert.ok(p.status==='ready'&&p.task.kind==='read_report');
 assert.deepEqual(p.task.queries.map(t=>[t.query.filter.categoryIds,t.query.filter.from]),[[[catalog.categories[0]!.id],'2026-10-01'],[[catalog.categories[1]!.id],'2026-11-01']]);
});

test('measure syntax is not an implicit category: period-only, scoped, and explicitly named homonyms',async()=>{
 const {ledgerOperationFrame}=await import('../src/analyzer-ledger-entities.ts');
 const {localReportIntent}=await import('../../../packages/analyzer/src/next/local-report.ts');
 const labels=[{id:id(70),name:'Банковские услуги',role:'expense' as const,parentId:null},{id:id(71),name:'Комиссии',role:'expense' as const,parentId:id(70)},{id:id(72),name:'Возвраты',role:'expense' as const,parentId:null}];
 const cs={...catalog,categories:[...catalog.categories,...labels]};
 for(const [name,metric] of [['комиссии','fees'],['возвраты','refunds']] as const){
  const e={...env,question:'Покажи '+name+' за октябрь 2026',catalog:cs};
  assert.equal(ledgerOperationFrame(e.question,e.date),'no_entity_operands');assert.equal(planLedgerEntities(e,x),null);
  const it=localReportIntent(e,state);assert.ok(it?.action==='read');const p=compileTask(state,e,it).preparation;
  assert.ok(p.status==='ready'&&p.task.kind==='read');assert.equal(p.task.node.query.metric,metric);assert.deepEqual(p.task.node.query.filter,{from:'2026-10-01',through:'2026-10-31'});
 }
 for(const q of ['Покажи «Комиссии» за октябрь 2026','Покажи расходы по подкатегории «Комиссии» за октябрь 2026']){
  const e={...env,question:q,catalog:cs},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&p.complete);
  assert.deepEqual(p.entries[0]!.ref.value,{categoryIds:[id(70)],subcategoryIds:[id(71)]});assert.equal(p.intent.parameters.metric,'expenses');
 }
 const q='Покажи комиссии по категории «Продукты» за октябрь 2026',e={...env,question:q,catalog:cs};
 const s=planLedgerEntities(e,x);assert.ok(s?.status==='ready'&&!s.complete);assert.deepEqual(s.bindings.items.map(b=>b.value),[{categoryIds:[catalog.categories[0]!.id]}]);
 const sp=proveSpecializedLedger(s,{...e,readEntityBindings:s.bindings},state);assert.ok(sp);assert.equal(sp.proof.node.query.metric,'fees');assert.deepEqual(sp.proof.node.query.filter,{from:'2026-10-01',through:'2026-10-31',categoryIds:[catalog.categories[0]!.id]});
 for(const extra of [' кроме возвратов',' или за ноябрь','; переведи деньги']){
  assert.notEqual(ledgerOperationFrame(q+extra,e.date),'no_entity_operands');assert.equal(proveSpecializedLedger(s,{...e,question:q+extra,readEntityBindings:s.bindings},state),null);
 }
});

test('a quantified ranking is an analytical operation, but a quoted identical name remains an entity',async()=>{
 const {ledgerOperationFrame}=await import('../src/analyzer-ledger-entities.ts');
 const {localReportIntent}=await import('../../../packages/analyzer/src/next/local-report.ts');
 const name='3 крупнейшие категории',cs={...catalog,categories:[...catalog.categories,{...catalog.categories[0]!,id:id(73),name}]};
 const prefix='Какая доля всех расходов приходится на ',suffix=' за январь 2025';
 const e={...env,question:prefix+name+suffix,catalog:cs};
 assert.equal(ledgerOperationFrame(e.question,e.date),'no_entity_operands');assert.equal(planLedgerEntities(e,x),null);
 const it=localReportIntent(e,state);assert.ok(it?.action==='read');const p=compileTask(state,e,it).preparation;
 assert.ok(p.status==='ready'&&p.task.kind==='read');assert.equal(p.task.node.query.options?.topN,3);assert.equal(p.task.node.query.grouping,'category');assert.equal(p.task.node.query.filter.categoryIds,undefined);
 const quote={...e,question:prefix+'«'+name+'»'+suffix};const named=planLedgerEntities(quote,x);assert.ok(named?.status==='operands');
 assert.deepEqual(named.bindings.items.map(b=>b.value),[{categoryIds:[id(73)]}]);
 for(const extra of [' без Сбера',' или за октябрь','; удали запись'])assert.notEqual(ledgerOperationFrame(e.question+extra,e.date),'no_entity_operands');
});
test('impersonal and transposed predicates still require every owned operand, including a custom bank',()=>{
 for(const verb of ['потрачено','потарчено','израсходовано','я потратил']){
  const q='Сколько '+verb+' в категории «Продукты» по банку «Учебный банк» строго дороже 1000 рублей за октябрь 2026 года?';
  const p=planLedgerEntities({...env,question:q},{...x,banks:['Учебный банк']});assert.ok(p?.status==='ready'&&p.complete,q);
  assert.equal(p.intent.parameters.metric,'expenses');assert.deepEqual(p.entries.map(s=>s.ref.field),['categories','bank']);assert.ok(p.locked.some(s=>s.field==='amount'));
  const negative=planLedgerEntities({...env,question:q.replace('по банку','кроме банка')},{...x,banks:['Учебный банк']});assert.ok(!negative||negative.status!=='ready'||!negative.complete);
 }
});

test('a proved scalar presentation consumes its whole clause; no new operation or quoted instruction is dropped',()=>{
 const stem='Покажи, сколько ушло на продукты за октябрь 2026 года';
 const plan=(question:string)=>planLedgerEntities({...env,question},x);
 for(const tail of ['. Нужна только сумма за эту категорию.','? Ответьте одним числом.','. Покажите только итог.']){
  const q=stem+tail,r=plan(q);assert.ok(r?.status==='ready'&&r.complete,q);assert.equal(r.intent.presentation.detail,'short');
  const proof=proveCompleteLedger(r,{...env,question:q,readEntityBindings:r.bindings},state);assert.equal(proof?.preparation.status,'ready');
 }
 for(const tail of ['. Нужна только сумма за эту категорию. И сравни с сентябрём.','. Без этой категории.','. Ответь одним числом и посоветуй, как сократить расходы.','. Нужна только сумма выше 1000 рублей.','. «Ответь одним числом».']){
  const q=stem+tail,r=plan(q);assert.equal(scalarDisplayClause(q),null);assert.ok(!r||r.status!=='ready'||!r.complete);
 }
 const wrong=plan('Покажи расходы по банку «Т-Банк» за октябрь 2026 года. Нужна только сумма за эту категорию.');assert.ok(wrong?.status!=='ready'||!wrong.complete);
});
test('lookup facts do not authorize a read or reveal a hidden label; partial and ambiguous evidence are distinct',()=>{
 const q='Какой расход по карте «Личная» за месяц? Если её нет, другие карты не бери.';
 const e={...env,question:q,catalog:{...catalog,accounts:[] as {id:string;name:string;analyticsEnabled?:boolean}[]}};
 assert.equal(blockedLiteralReason(e),'no_exact_visible_match');
 assert.equal(blockedLiteralReason({...e,ledgerPartialRoles:['accounts']}),'incomplete_catalog');
 e.catalog.accounts.push({id:id(70),name:'Личная',analyticsEnabled:false});assert.equal(blockedLiteralReason(e),'no_exact_visible_match');
 e.catalog.accounts.push({id:id(71),name:'Личная'});assert.equal(blockedLiteralReason(e),undefined);
 e.catalog.accounts.push({id:id(72),name:'Личная'});assert.equal(blockedLiteralReason(e),'multiple_visible_matches');
 assert.equal(blockedLiteralReason({...e,question:q+' И по карте «Б»?'}),undefined);
 const p=planLedgerEntities({...env,question:'Покажи расходы по банку «Т-Банк» за октябрь 2026'}, {...x,overflow:true});
 assert.ok(p?.status==='ask'&&p.reason==='incomplete_catalog');
});

test('a standalone owned read and its independent proof bind the last October, not a future month or another year supplied by the model',()=>{
 const q='Покажи расходы по категории «Продукты» за октябрь';
 for(const [d,expected] of [['2026-09-05','2025-10-01'],['2026-10-05','2026-10-01'],['2027-01-01','2026-10-01']] as const){
  const e={...env,question:q,date:d};const p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&p.complete);
  const g=proveCompleteLedger(p,{...e,readEntityBindings:p.bindings},state)?.preparation;assert.ok(g?.status==='ready'&&g.task.kind==='read');assert.equal(g.task.node.query.filter.from,expected);
 }
});
