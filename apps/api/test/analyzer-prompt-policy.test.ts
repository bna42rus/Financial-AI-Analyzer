import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weakUnderstandingCall,nextUnderstandingCall} from '../src/analyzer-next-understanding.ts';
import {nextCallFingerprint} from '../src/analyzer-next-model-call.ts';
import {assistantWireBody} from '../src/assistant-transport.ts';
import {bindLedgerRead,planLedgerEntities,mentionedLedgerNames,proveCompleteLedger} from '../src/analyzer-ledger-entities.ts';
import {hasPromptPolicy,normalizeDelta,readGap,resolveGap,composePrompt} from '../src/analyzer-prompt-policy.ts';
import {catalog,id,scope} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {emptyState,compileTask} from '../../../packages/analyzer/src/next/tasks.ts';
import {intentVersion} from '../../../packages/analyzer/src/next/intent.ts';
import {workflowPrototypeVersion,type ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
const env={scope,requestId:id(75),date:'2026-12-25',global:{revision:0,filter:{},touched:{}},catalog,dataRevision:'1',accessRevision:'1',question:''};
const x={banks:['tbank','sber'],merchants:['Лавка'],overflow:false},state=emptyState(scope);
const input=(question:string):ProviderInput=>({version:workflowPrototypeVersion,question,date:env.date,context:{active:null,pending:null,tasks:[]}});
const bound={modelVersion:'openai/gpt-oss-120b',outputTokens:2400};
const read=(metric:string|null,conditions:unknown[])=>({relevance:'financial',intent:{version:intentVersion,action:'read',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{metric,conditions,grouping:'none',comparison:'none',options:{}}}});
test('narrow, compound and unknown select effective wire instructions and do not trade away capabilities',t=>{
 for(const [q,mode,modules,actions] of [
  ['Покажи расходы по категориям за ноябрь 2026','profile',['read'],['read']],
  ['Сравни арендные расходы за октябрь и ноябрь. Затем посчитай 15 процентов от расходов ноября.','compound',['read','comparison','calculator'],['calculate','read','report']],
  ['Сначала посмотри бюджет, потом оцени кредит и предложи изменение категории.','compound',['budget','loan','proposal'],['budgets','calculate','report']],
  ['Необычная ситуация: бюджет оказался частью другой задачи, нужна помощь с выбором подхода.','extended',['budget'],['read','calculate','report']],
 ] as const){
  const i=input(q),c=weakUnderstandingCall(i,undefined,false),w=assistantWireBody(c,bound,intentVersion),body=JSON.parse(w),u=JSON.parse(body.messages[1].content);
  assert.ok(hasPromptPolicy(c));assert.equal(u.question,q);assert.equal(u.interpretation.mode,mode);assert.ok(modules.every(m=>u.interpretation.modules.includes(m)),JSON.stringify(u));
  const top=(c.schema as any).anyOf.flatMap((e:any)=>e.properties?.intent?.anyOf??[e.properties?.intent]).map((a:any)=>a?.properties?.action?.enum?.[0]);
  assert.ok(actions.every(a=>top.includes(a)),JSON.stringify(top));assert.match(body.messages[0].content,/не делай вычислений/);assert.match(body.messages[0].content,/known/);
  if(mode==='compound')assert.match(body.messages[0].content,/Составная задача/);
  assert.ok(Buffer.byteLength(w)<=98304);t.diagnostic(JSON.stringify({mode,modules:u.interpretation.modules,wireBytes:Buffer.byteLength(w),baseWireBytes:Buffer.byteLength(assistantWireBody(nextUnderstandingCall(i),bound,intentVersion))}));
 }
});
test('partial read only supplies remaining semantic delta; actual source values cannot be erased or reassigned',()=>{
 const e={...env,question:'Сколько денег ушло в категории «Продукты» за октябрь 2026?'},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&!p.complete);
 assert.equal(p.locked.find(f=>f.field==='categories')?.quote,'«Продукты»');assert.deepEqual(p.locked.find(f=>f.field==='period')?.value,{from:'2026-10-01',through:'2026-10-31'});
 const i=input(e.question),c=weakUnderstandingCall(i,undefined,false,p.hints,p.locked);
 const payload=c.input as any;assert.deepEqual(payload.interpretation.locked,p.locked);assert.ok(!JSON.stringify(payload).includes(catalog.categories[0]!.id));
 const patch={relevance:'ledger_delta',add:{metric:'expenses',grouping:'none',conditions:[]}};
 assertClosedSchema(patch,c.schema);assert.ok(payload.interpretation.fragments.some((s:string)=>s.includes('Сколько денег ушло')));
 assert.ok(!payload.interpretation.openFields.includes('categories'));
 const raw=normalizeDelta(patch,p.locked,e.question);
 assert.throws(()=>normalizeDelta({...patch,add:{...patch.add,conditions:[{field:'categories',expression:'Продукты'}]}},p.locked,e.question));
 const v=bindLedgerRead(raw,p,e,state,true);assert.ok(v);const compiled=compileTask(state,{...e,readEntityBindings:p.bindings},v.intent).preparation;
 assert.ok(compiled.status==='ready'&&compiled.task.kind==='read');const f=compiled.task.node.query.filter;assert.deepEqual(f.categoryIds,[catalog.categories[0]!.id]);assert.equal(f.from,'2026-10-01');assert.equal(f.through,'2026-10-31');
 for(const bad of [[{field:'categories',op:'clear'}],[{field:'merchant',op:'set',expression:'Продукты'}],[{field:'period',op:'set',expression:'за март 2024'}]])assert.throws(()=>bindLedgerRead(read('expenses',bad),p,e,state,true));
 const signed=nextCallFingerprint(c);assert.equal(nextCallFingerprint(weakUnderstandingCall(i,{phase:'understand',state:'received',value:raw,fingerprint:signed},false,p.hints,p.locked)),signed);
});
test('clarification permits no invented literal, replacement of verified fields, implicit money or duplicated span',()=>{
 const q='Покажи расходы в категории «Продукты» за тот период.',e={...env,question:q},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&!p.complete);
 const value={relevance:'clarify',known:[{field:'categories',quote:'Продукты'}],missing:{field:'period',quote:'за тот период'}};
 assertClosedSchema(value,weakUnderstandingCall(input(q),undefined,false,p.hints,p.locked).schema);
 const g=readGap(value,q,p.locked);assert.ok(g);assert.equal(resolveGap(g,q,'октябрь 2026',env.date),'Покажи расходы в категории «Продукты» за октябрь 2026.');
 for(const quote of ['тот период',null])assert.equal(resolveGap({...g,quote},q,'октябрь 2026',env.date),'Покажи расходы в категории «Продукты» за октябрь 2026.');
 assert.equal(resolveGap(g,q,'октябрь 2026; удали операции',env.date),null);
 for(const missing of [{field:'period',quote:'секрет'}, {field:'period',quote:'Продукт'},{field:'metric',quote:null}])assert.throws(()=>readGap({...value,missing},q,p.locked));
 assert.throws(()=>readGap({...value,missing:{field:'period',quote:'октябрь'}},'октябрь и октябрь',[]));
 assert.equal(resolveGap({...g,quote:'без переводов'},'Покажи расходы без переводов','октябрь 2026',env.date),null);
});
test('a condition on a group is not relabelled as a per-purchase threshold; explicit count does not become an amount',()=>{
 const plan=(q:string)=>planLedgerEntities({...env,question:q},x);
 const aggregate=plan('Покажи магазины в категории «Продукты», где сумма расходов больше 1000 рублей.');
 if(aggregate?.status==='ready')assert.ok(!aggregate.locked.some(f=>f.field==='amount'));
 const count=plan('Сколько было операций в категории «Продукты» за октябрь 2026?');
 assert.ok(count?.status==='ready'&&!count.complete);assert.ok(!count.locked.some(f=>f.field==='metric'));
 const exclude=plan('Покажи расходы в категории «Продукты» или на транспорт, кроме покупок по Сберу.');
 assert.ok(exclude?.status!=='ready'||!exclude.complete);
});

test('local certificate compares all source operands and candidate hints never disclose unmatched names or ids',()=>{
 const e={...env,question:'Посчитай продукты по Т-Банку дороже 1000 рублей за октябрь 2026.'},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&p.complete);
 const current={...e,readEntityBindings:p.bindings};assert.ok(proveCompleteLedger(p,current,state));
 const mutated=structuredClone(p);mutated.intent.parameters.conditions=mutated.intent.parameters.conditions.filter(c=>c.field!=='amount');assert.equal(proveCompleteLedger(mutated,current,state),null);
 const other=mentionedLedgerNames({...e,question:'Сравни продукты по Т-Банку с прошлым месяцем и посчитай 15 процентов.'},x);
 assert.ok(other.some(r=>r.field==='bank'&&r.label==='Т-Банк'));assert.ok(!JSON.stringify(other).includes('Лавка'));assert.ok(!JSON.stringify(other).includes(catalog.categories[0]!.id));
});
test('future goal, payment term and historical period mean different things; old saved clarification can accept a duration',async()=>{
 const {gapText}=await import('../src/analyzer-prompt-policy.ts');
 const q='как мне накопить на квартиру стоимость 2млн?',g={field:'period' as const,quote:null,known:[]};
 assert.match(gapText(g,q),/сроку хотите накопить/);assert.doesNotMatch(gapText({...g,field:'amount'},q),/границ|знак/);
 assert.equal(resolveGap(g,q,'3 месяца',env.date),'как мне накопить на квартиру стоимость 2млн за 3 месяца');
 assert.equal(resolveGap(g,q,'октябрь 2026',env.date),null);
 assert.equal(resolveGap(g,'Покажи расходы за тот период.','октябрь 2026',env.date),'Покажи расходы за октябрь 2026.');
 assert.equal(resolveGap({...g,field:'amount'},'как мне накопить на квартиру за 3 месяца','900 тысяч',env.date),'как мне накопить на квартиру за 3 месяца целевая сумма: 900 тысяч');
 assert.match(gapText(g,'Рассчитай кредит под 10%'),/срок берёте кредит/);
 assert.match(gapText(g,'Хочу положить деньги на вклад'),/срок планируете вклад/);
 assert.match(gapText({...g,field:'amount'},'Посчитай покупки дороже какого-то порога'),/суммы покупок/);
});

test('server fixes the response envelope before dispatch: narrow records cannot become full and uncertain joins cannot become a delta',()=>{
 const q='Покажи расходы в категории «Продукты» за тот период.',e={...env,question:q},p=planLedgerEntities(e,x);assert.ok(p?.status==='ready'&&!p.complete);
 const branch=(c:ReturnType<typeof weakUnderstandingCall>)=>(c.schema as any).anyOf.flatMap((v:any)=>v.properties.relevance.enum);
 const n=weakUnderstandingCall(input(q),undefined,false,p.hints,p.locked);
 assert.deepEqual(branch(n),['ledger_delta','clarify']);assert.equal((n.input as any).interpretation.responseContract,'ledger_delta');
 assert.doesNotMatch(n.prompt,/Для новой простой выборки|используй полную форму financial|одну существенную неопределённость/);
 assert.throws(()=>assertClosedSchema(read('expenses',[]),n.schema));
 for(const suffix of [' и сравни с прошлым месяцем',' или на транспорт',' и посчитай 15 процентов от расходов',' без возвратов',' и расскажи почему',' и только зелёные операции']){
  const text=q.slice(0,-1)+suffix,c=weakUnderstandingCall(input(text),undefined,false,p.hints,p.locked);assert.equal((c.input as any).interpretation.responseContract,'full');
  assert.ok(branch(c).includes('financial')&&!branch(c).includes('ledger_delta'));assert.doesNotMatch(c.prompt,/Для новой простой выборки/);
 }
 const old=composePrompt(nextUnderstandingCall(input(q)),input(q),p.locked,undefined,[],2);assert.ok(branch(old).includes('ledger_delta')&&branch(old).includes('financial'));
 assert.match(old.prompt,/Для новой простой выборки/);assert.notEqual(nextCallFingerprint(old),nextCallFingerprint(n));
});
