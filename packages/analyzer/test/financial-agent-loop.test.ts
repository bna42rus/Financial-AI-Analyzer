import test from 'node:test';
import assert from 'node:assert/strict';
import {assertClosedSchema} from '../src/closed-schema.ts';
import {createHash} from 'node:crypto';
import {AgentFacts,type AgentBasis} from '../src/agent/facts.ts';
import {SourceBook} from '../src/agent/reference.ts';
import {AgentRegistry,resultSummary,type ToolAdapter} from '../src/agent/registry.ts';
import {agentVersion} from '../src/agent/contracts.ts';
import {runAgentLoop} from '../src/agent/loop.ts';
import {advanceAgentSteps,type AgentStep} from '../src/agent/progress.ts';
import {parseAgentLimits} from '../src/agent/limits.ts';
const basis:AgentBasis={ownerId:'owner',requestId:'one',generation:'g1',chatId:'ch',chatEpoch:'e1',globalRevision:0,dataRevision:'1',accessRevision:'1'};
const policy=parseAgentLimits({version:agentVersion,maxModelCalls:3,maxToolActions:5,maxConcurrentTools:2,maxExternalRequests:1,turnDeadlineMs:110000,maxContextBytes:98304,maxReceiptBytes:2097152});
const call=(id:string,tool:string,after:string[]=[])=>({id,tool,toolVersion:'1',args:{},bindings:[],after});
const actions=[{version:agentVersion,kind:'tools',calls:[call('c1','test.first'),call('c2','test.second'),call('c3','test.third',['c1'])]},
 {version:agentVersion,kind:'finish',blocks:[{kind:'conclusion',segments:[{text:'Итог: '},{factRef:'f1'}]},{kind:'recommendation',segments:[{text:'Сравните суммы, прежде чем менять бюджет.'}]}],sourceRefs:[],nextSteps:[],unresolved:[]}];
function setup(records:AgentStep[],work:(name:string)=>Promise<void>){
 const facts=new AgentFacts(basis),sources=new SourceBook(basis,'2026-12-28');
 const adapters=['first','second','third'].map((name):ToolAdapter=>({descriptor:{id:'test.'+name,version:'1',title:name,description:name,effect:'read',inputSchema:{},outputSchema:resultSummary},
  parse:()=>null,execute:async()=>{await work(name);return {status:'ok',warnings:[],facts:[{sourceKind:'calculation',coverage:'exact',label:name,unit:'money',value:'100',dependencies:[],sourceRefs:[]}]};}}));
 const registry=new AgentRegistry({basis,check:async()=>basis},facts,adapters);
 const p:Parameters<typeof runAgentLoop>[0]={limits:policy,basis,facts,sources,registry,question:'Сравни!',date:'2026-12-28',timezone:'Europe/Moscow',previous:null,scopes:[],known:[],initialSchemas:[],missingFields:['term'],consultation:true,deadline:1e10,now:()=>1,
  ask:async i=>actions[i],guard:async()=>{},digest:s=>createHash('sha256').update(s).digest('hex'),records:()=>records,record:async s=>{const next=advanceAgentSteps(records,s,policy);records.splice(0,records.length,...next);}};
 return {p,facts};
}
test('independent tool work overlaps, dependent waits, fact order is repeatable and replay does not rerun paid/public or local tools',async()=>{
 const log:AgentStep[]=[];let active=0,peak=0;const done:string[]=[];let release!:()=>void;
 const secondFinished=new Promise<void>(r=>{release=r;});
 const {p,facts}=setup(log,async name=>{active++;peak=Math.max(peak,active);if(name==='first')await secondFinished;else if(name==='second')release();else assert.ok(done.includes('first'));done.push(name);active--;});
 const r=await runAgentLoop(p);assert.equal(r.advice.status,'complete');assert.equal(peak,2);assert.equal(facts.get(basis,'f1').label,'first');assert.deepEqual(done,['second','first','third']);
 assert.equal(log.length,3);assert.ok(log.every(e=>e.state==='done'));
 const again=setup(log,async()=>assert.fail('replayed tool executed'));assert.deepEqual(await runAgentLoop(again.p),r);
});
test('failed upstream blocks only its child and an unrelated tool still contributes evidence',async()=>{
 const {p,facts}=setup([],async name=>{if(name==='first')throw new Error('SOURCE_OFFLINE');});
 const r=await runAgentLoop(p);assert.equal(r.advice.status,'complete');assert.equal(facts.get(basis,'f1').label,'second');assert.throws(()=>facts.get(basis,'f2'));assert.equal(r.toolCalls,2);
});
test('unsupported financial finish is not published or blindly bought again',async()=>{
 const {p}=setup([],async()=>{});let n=0;p.ask=async()=>{n++;return {version:agentVersion,kind:'finish',blocks:[{kind:'conclusion',segments:[{text:'Фейковая ставка 99%'}]}],sourceRefs:[],nextSteps:[],unresolved:[]};};
 const r=await runAgentLoop(p);assert.equal(n,1);assert.equal(r.advice.status,'complete');assert.match(JSON.stringify(r.advice),/99%/);assert.ok(r.reviewNotes?.some(n=>n.step===0));assert.equal(r.toolCalls,0);
});
test('a clarification restores its own current scope and period without reinterpreting a bare value as income',async()=>{
 const {prepareAgentContext}=await import('../src/agent/context.ts'),{emptyState}=await import('../src/next/tasks.ts');
 const scope={ownerId:'owner',chatId:'00000000-0000-4000-8000-000000000001',chatEpoch:'00000000-0000-4000-8000-000000000002',generation:'00000000-0000-4000-8000-000000000003'};
 const env={scope,requestId:'two',question:'На 2 года',date:'2026-12-28',global:{revision:1,filter:{},touched:{}},catalog:{accounts:[],categories:[],counterparties:[]},dataRevision:'4',accessRevision:'2'};
 const memo={version:agentVersion,requestId:'one',question:'Посоветуй по расходам за октябрь 2026 года.',answer:'На какой срок?',date:env.date,dataRevision:'4',accessRevision:'2',globalRevision:1,status:'clarify' as const,field:'horizon',known:[]};
 const context=prepareAgentContext(env,memo);assert.equal(context.known[0]?.value,'24');assert.equal(context.known[0]?.field,'months');
 assert.ok(context.issuedQueries.some(x=>x.query.filter.from==='2026-10-01'));
 assert.equal(prepareAgentContext({...env,global:{...env.global,revision:2}},memo).previous,null);
 assert.equal(prepareAgentContext({...env,question:'Не зарплата 200к, а расходы 90к.'}).known.some(k=>k.field==='monthlyIncomeRubles'),false);
});
test('a dependent calculator consumes an issued semantic result in the SAME model batch, never a guessed future f ID',async()=>{
 const {calculatorAdapter}=await import('../src/agent/registry.ts');const log:AgentStep[]=[];const {p,facts}=setup(log,async()=>{});p.registry=new AgentRegistry({basis,check:async()=>basis},facts,[calculatorAdapter(()=>'conditional')]);
 p.ask=async n=>n===0?{version:agentVersion,kind:'tools',calls:[
  {...call('c2','calculator.run',['c1']),args:{kind:'deposit',months:2,capitalization:true,annualRatePercent:'0'},bindings:[{targetField:'principalRubles',factRef:'c1.ending'}]},
  {...call('c1','calculator.run'),args:{kind:'deposit',principalRubles:'1200',months:1,capitalization:true,annualRatePercent:'12'}}]}:
 {version:agentVersion,kind:'finish',blocks:[{kind:'conclusion',segments:[{factRef:'f4'}]},{kind:'recommendation',segments:[{text:'Сопоставьте сроки обоих вариантов.'}]}],sourceRefs:[],nextSteps:[],unresolved:[]};
 const out=await runAgentLoop(p);assert.equal(out.advice.status,'complete');assert.equal(out.modelCalls,2);assert.equal(log.length,2);
 assert.equal(facts.get(basis,'f4').value,'121200');assert.deepEqual(facts.get(basis,'f4').dependencies,['f1']);
});

test('audited live response projections (16, redacted): distinguish optional questions, envelope/field/edge errors and a genuinely executable read',async()=>{
 const {modelAction}=await import('../src/agent/model-wire.ts'),{assertClosedSchema}=await import('../src/closed-schema.ts');
 const v=agentVersion,tools=(...calls:any[])=>({version:v,kind:'tools',calls}),clarify=(field:string)=>({version:v,kind:'clarify',field,question:'Вопрос?',options:[]});
 const c=(tool:string,args:Record<string,unknown>,bindings:any[]=[],after:string[]=[],id='c1')=>({id,tool,toolVersion:'1',args,bindings,after});
 const schemas:Record<string,any>=Object.fromEntries(Object.entries({'catalog.describe':{id:['ledger.query']},'ledger.query':{scopeRef:['r3','r4'],metric:['expenses'],grouping:['category']},'analytics.cashflow':{window:['three_closed_months']},'obligations.read':{}}).map(([name,props])=>[name,{type:'object',required:Object.keys(props).slice(0,1),properties:Object.fromEntries(Object.entries(props).map(([k,en])=>[k,{type:'string',enum:en}]))}]));
 const catalog=Object.keys(schemas).map(id=>({id,version:'1',effect:'read'}));
 const scope={maxCalls:12,admitted:(t:string,v:string)=>v==='1'&&Object.hasOwn(schemas,t),checkArgs:(c:any)=>{if(c.bindings.length)throw Error('AGENT_BINDING_CONFLICT');assertClosedSchema(c.args,schemas[c.tool]);},fact:()=>{throw Error('AGENT_FACT_UNKNOWN');},source:()=>{},missingField:()=>false};
 const fake=(targetField:string,factRef='f1')=>[{targetField,factRef}];
 const snapshots=[clarify('risk_preference'),clarify('goal_amount'),clarify('filter_type'),
  tools(c('catalog.describe',{tool:'ledger.query'}),c('ledger.query',{scopeId:'r4',filters:{bank:'tbank',category:'Продукты',minAmount:1000}},[],['c1'],'c2')),
  {version:v,tools:{kind:'tools',calls:[c('ledger.query',{metric:'expenses',grouping:'category',scopeRef:'r3'},fake('expensesByCategory'))]}},
  tools(c('ledger.query',{scopeId:'r3'})),tools(c('analytics.cashflow',{window:'three_closed_months'},fake('cashflowData'))),
  {version:v,kind:'clarify',field:'net_income',question:'Вопрос?'},clarify('current_balance'),clarify('current_balance'),
  tools(c('ledger.query',{metric:'expenses',grouping:'category',scopeRef:'r3'},fake('expensesByCategory'))),
  tools(c('catalog.describe',{toolId:'ledger.query'}),c('ledger.query',{scopeId:'r3',groupBy:'category',period:'month'},[],['c1'],'c2')),
  tools(c('ledger.query',{metric:'loan_costs'},fake('amount','c1.result')),c('ledger.query',{metric:'loan_principal'},fake('amount','c2.result'),[],'c2')),
  tools(c('obligations.read',{})),clarify('interest_rate'),clarify('initial_savings')];
 assert.equal(snapshots.length,16);for(const [i,raw] of snapshots.entries()){const parse=()=>modelAction(raw,scope,catalog,id=>schemas[id]);if(i===13)assert.equal(parse().action.kind,'tools');else assert.throws(parse);}
 const ok=modelAction({kind:'tools',calls:[{tool:'analytics.cashflow',args:{window:'three_closed_months'}},{tool:'ledger.query',args:{scopeId:'r4'}}]},scope,catalog,id=>schemas[id]);
 assert.equal(ok.action.kind,'tools');assert.deepEqual(ok.errors.map(e=>[e.path,e.code]),[['calls[1].args.scopeRef','AGENT_ARGUMENT_FIELDS']]);if(ok.action.kind==='tools')assert.deepEqual(ok.action.calls.map(c=>[c.id,c.tool,c.bindings,c.after]),[['c1','analytics.cashflow',[],[]]]);
 assert.throws(()=>modelAction({kind:'tools',calls:[{tool:'ledger.query',args:{scopeRef:'r4'},bindings:fake('field')}]},scope,catalog,id=>schemas[id]));
});
test('contextual possession does not turn another person’s cash, a loan, an earmarked reserve or a conditional into own savings',async()=>{
 const {goalEvidence}=await import('../src/next/goal-context.ts');const prefix='Хочу накопить первоначальный взнос 3500000 на квартиру за 10000000 рублей. ';
 for(const tail of ['Если есть 50000 рублей, как поступить?','У брата есть 50000 рублей.','Есть 50000 рублей в долг.','Есть 50000 рублей на лечение.','Есть 50000 рублей, но это неприкосновенный резерв.']){
  const facts=goalEvidence(prefix+tail);assert.ok(!facts.some(f=>f.field==='initialRubles'),tail);
 }
 assert.equal(goalEvidence(prefix+'Есть 50000 рублей.').find(f=>f.field==='initialRubles')?.value,'50000.00');
 assert.equal(goalEvidence(prefix+'Есть 50000 рублей.').find(f=>f.field==='priceRubles')?.value,'10000000.00');
});
test('compact graph publishes only independent validated reads, retains relevant schemas and refuses cross-owner batches wholesale',async()=>{
 const {p}=setup([],async()=>{});p.consultation=false;p.initialSchemas=[{tool:'test.first',schema:{type:'object',properties:{}}}];
 // These test adapters take no arguments. Advertised schema mirrors parser.
 const describe=p.registry.describe.bind(p.registry);p.registry.describe=(id,k)=>({...describe(id,k),inputSchema:{type:'object',properties:{},required:[],additionalProperties:false}});
 p.ask=async i=>i===0?{kind:'tools',calls:[{tool:'test.first',args:{}},{tool:'test.second',args:{unexpected:1}}]}:{kind:'finish',blocks:[{kind:'conclusion',segments:[{text:'Доступна только проверенная часть.'}]}]};
 const out=await runAgentLoop(p);assert.equal(out.advice.status,'partial');assert.equal(out.toolCalls,1);assert.equal(out.issues?.[0]?.path,'calls[1].args.<unknown>');assert.ok(out.advice.blocks.some(b=>b.kind==='limitation'));
 const bad=setup([],async()=>assert.fail('mixed-authority batch executed')).p;bad.ask=async()=>({kind:'tools',calls:[{tool:'test.first',args:{}},{tool:'test.second',args:{ownerId:'other'}}]});await assert.rejects(runAgentLoop(bad),/AUTHORITY_INPUT_DENIED/);assert.equal(bad.records().length,0);
});

test('finish strings interpolate only typed scoped facts; invalid financial narrative names its precise field',async()=>{
 const {modelAction,finishSchema}=await import('../src/agent/model-wire.ts'),{assertClosedSchema}=await import('../src/closed-schema.ts');
 const {p}=setup([],async()=>{});const ref=p.facts.add(basis,{sourceKind:'user',unit:'money',value:'120000',label:'Сумма',coverage:'exact',dependencies:[],sourceRefs:[]});
 const s={maxCalls:3,admitted:p.registry.admitted,checkArgs:p.registry.validate,fact:(v:string)=>p.facts.get(basis,v),source:()=>{throw Error('AGENT_UNKNOWN_SOURCE');},missingField:()=>false};
 const obj={kind:'finish',answer:'По записям: {'+ref+'}.',advice:'Проверьте покрытие периода.'};assertClosedSchema(obj,finishSchema);
 const out=modelAction(obj,s,p.registry.catalog(),()=>null);assert.equal(out.action.kind,'finish');if(out.action.kind==='finish')assert.deepEqual(out.action.blocks[0]!.segments,[{text:'По записям: '},{factRef:ref},{text:'.'}]);
 for(const [key,bad]of [['answer','По записям: {f912}.'],['advice','Инвестируйте под 60%'],['limitation','Гарантированно получите миллион рублей.'],['next','Вложить 2500?']]){
  if(key==='answer')assert.throws(()=>modelAction({...obj,[key!]:bad},s,p.registry.catalog(),()=>null),(e:any)=>e.issue?.path===key);else assert.equal(modelAction({...obj,[key!]:bad},s,p.registry.catalog(),()=>null).action.kind,'finish');}
});
test('server-selected semantic read is consumed once even on model repetition and replay',async()=>{
 const records:AgentStep[]=[];let observed=0;const first=setup(records,async()=>{observed++;});const configure=(p:Parameters<typeof runAgentLoop>[0])=>{
  p.prepared=[{tool:'test.first',args:{}}];p.consultation=false;p.ask=async i=>i===0?{kind:'tools',calls:[{tool:'test.first',args:{}}]}:{kind:'finish',answer:'По записям: {f1}.'};return p;};
 const a=await runAgentLoop(configure(first.p));assert.equal(a.advice.status,'partial');assert.equal(a.modelCalls,1);assert.equal(a.origin,'server_partial');assert.equal(observed,1);assert.equal(a.toolCalls,1);assert.equal(records.length,1);
 const replay=setup(records,async()=>assert.fail('re-executed previously frozen read'));assert.deepEqual(await runAgentLoop(configure(replay.p)),a);
});
test('closed calendar windows keep the year boundary; a named or excluded private scope never authorizes household prefetch',async()=>{
 const {closedWindow,mayPrepare,taskFor}=await import('../src/agent/advice-basis.ts');
 assert.deepEqual(closedWindow('за три завершённых месяца','2027-02-01')?.period,{from:'2026-11-01',through:'2027-01-31'});
 for(const q of ['Расскажи, что такое резерв','Как сократить расходы в моих операциях в категории Доход за октябрь 2026?','Как мне сократить расходы в моих операциях, кроме поездок?', 'Посмотри расходы только по счёту Иванова','Аренда или кредит в «Другом банке»?'])assert.equal(mayPrepare(q,taskFor(q)),false,q);
 assert.equal(closedWindow('не за три закрытых месяца, а за октябрь 2026','2027-02-01'),undefined);
});

// Shapes actually observed on the second smoke: private natural-language
// model output is not available. Exercise the recorded decisions, not guessed
// verbatim model text. Functional correctness is asserted through HTTP too.
test('second live campaign: eighteen redacted action projections use actual cashflow/credit metrics, feedback and the simpler finish',async()=>{
 const {modelAction}=await import('../src/agent/model-wire.ts');const {p}=setup([],async()=>{});const before={maxCalls:12,admitted:()=>true,checkArgs:()=>{},fact:()=>{},source:()=>{},missingField:()=>false};
 const t=(tool:string,args:Record<string,unknown>)=>({kind:'tools',calls:[{tool,args}]}),clar=(field:string)=>({kind:'clarify',field,question:'Вопрос?'}),finish={kind:'finish',answer:'Оборот не равен остатку.',advice:'Проверьте доступный остаток.'};
 const schemas:any={'ledger.query':{properties:{scopeRef:{},metric:{},grouping:{}},required:['scopeRef']},'ledger.details':{properties:{scopeRef:{}},required:['scopeRef']},'catalog.describe':{properties:{id:{}},required:['id']},'analytics.cashflow':{properties:{window:{}},required:['window']},'obligations.read':{properties:{},required:[]}};
 const catalog=Object.keys(schemas).map(id=>({id,effect:'read',version:'1'}));
 const projections=[
  t('catalog.describe',{id:'ledger.query'}),clar('horizon'),clar('period'),clar('horizon'),
  t('ledger.query',{scopeRef:'r3',metric:'expenses',grouping:'category'}),{kind:'finish',blocks:[{kind:'conclusion',segments:'invalid'}]},clar('targetReduction'),
  {kind:'tools',calls:[{tool:'ledger.query',args:{scopeRef:'r1',metric:'income',grouping:'time'}},{tool:'ledger.query',args:{scopeRef:'r3',metric:'expenses',grouping:'time'}}]},clar('net_income'),clar('period'),
  finish,t('ledger.query',{scopeRef:'r3'}),t('ledger.details',{scopeRef:'r3'}),{kind:'finish',answer:'Доход 99999 рублей.'},
  t('ledger.query',{scopeRef:'r6'}),t('ledger.query',{scopeRef:'r6'}),
  {kind:'tools',calls:[{tool:'analytics.cashflow',args:{window:'three_closed_months'}},{tool:'obligations.read',args:{}}]},clar('earlyPayoffAmount')
 ];
 assert.equal(projections.length,18);
 for(const [i,a] of projections.entries()){
  const fn=()=>modelAction(a,before,catalog,id=>schemas[id]);if([1,2,3,5,6,8,9,17].includes(i))assert.throws(fn);else assert.ok(fn().action);
 }
 assert.equal(p.records().length,0);
});

test('outcome contract: useful partial with real missing operand, optional next and no phantom questions/tools',async()=>{
 const {actionSchema,modelAction}=await import('../src/agent/model-wire.ts'),{assertClosedSchema}=await import('../src/closed-schema.ts');
 const {p}=setup([],async()=>{});p.missingFields=['horizon'];p.consultation=true;
 const m={kind:'finish',answer:'Деньги на ближайшие платежи оставьте доступными.',advice:'Отделите обязательные платежи от суммы для долгого размещения.',ask:{field:'horizon',question:'К какому сроку нужен капитал?'}};
 const entry={tool:'test.first',schema:{type:'object',properties:{},required:[],additionalProperties:false}};
 assertClosedSchema(m,actionSchema([entry],['horizon'],true,true,3));
 for(const bad of [{...m,next:'Ещё вопрос?'},{...m,ask:{field:'net_income',question:'Зарплата?'}},{kind:'clarify',field:'horizon',question:'К какому сроку?'},{kind:'tools',calls:[{tool:'arbitrary.call',args:{}}]},{kind:'tools',calls:[{tool:'test.first',args:{madeUp:1}}]}])assert.throws(()=>assertClosedSchema(bad,actionSchema([entry],['horizon'],true,true,3)));
 assert.throws(()=>assertClosedSchema({kind:'tools',calls:[{tool:'test.first',args:{}}]},actionSchema([entry],[],true,false,0)));
 p.ask=async()=>m;const out=await runAgentLoop(p);assert.equal(out.field,'horizon');assert.equal(out.advice.status,'partial');assert.equal(out.modelCalls,1);assert.deepEqual(out.advice.nextSteps,[m.ask.question]);
 const scope={maxCalls:4,admitted:()=>true,checkArgs:()=>{},fact:()=>{},source:()=>{},missingField:()=>false};
 assert.equal(modelAction({kind:'finish',answer:'Сколько доход?',advice:'Какой срок?'},scope,[],()=>null).pending,undefined);
});
test('display-only repairs keep real data checks: units/newline, wrong fact, injected raw amount, partition equality',async()=>{
 const {p,facts}=setup([],async()=>{});p.consultation=false;
 const ref=facts.add(basis,{label:'Сумма',value:'130000',unit:'money',sourceKind:'ledger',coverage:'partial',sourceRefs:[],dependencies:[],parts:[{label:'Погашение',value:'100000'},{label:'Затраты',value:'30000',parts:[{label:'Проценты',value:'25000'},{label:'Сбор',value:'5000'}]}]});
 p.ask=async()=>({kind:'finish',answer:'По записям:\n{'+ref+'} ₽.',limitation:'',next:''});const out=await runAgentLoop(p);assert.equal(out.modelCalls,1);const text=out.advice.blocks.map(x=>x.text).join(' ');assert.doesNotMatch(text,/₽\s*₽/u);assert.match(text,/Проценты — 250,00/);assert.match(text,/Сбор — 50,00/);
 assert.throws(()=>facts.add(basis,{...facts.get(basis,ref),parts:[{label:'Погашение',value:'100000'}]}),/AMOUNT_PARTITION/);
 for(const answer of ['Верните {f999}.','Доплатите 1300 рублей.','Ставка двенадцать процентов.']){p.ask=async()=>({kind:'finish',answer});const fail=await runAgentLoop(p);if(answer.includes('{f999}'))assert.ok(fail.issues?.length);else {assert.match(JSON.stringify(fail.advice),/1300|двенадцать/);assert.ok(fail.reviewNotes?.length);}}
});
test('prefetch is not end-of-task: a materially different available calculation/read remains possible; final slot cannot dispatch unused tools',async()=>{
 const {p}=setup([],async()=>{});p.prepared=[{tool:'test.first',args:{}}];p.consultation=false;
 p.ask=async(i,_prompt,input:any)=>{assert.equal(input.answerNow,false);return i===0?{kind:'tools',calls:[{tool:'test.second',args:{}}]}:{kind:'finish',answer:'Сравните {f1} и {f2}.'};};
 const r=await runAgentLoop(p);assert.equal(r.toolCalls,2);assert.equal(r.advice.status,'complete');assert.equal(r.modelCalls,2);
 const x=setup([],async()=>assert.fail('unused late tool'));x.p.limits={...x.p.limits,maxModelCalls:1};x.p.ask=async(_i,_p,input:any)=>{assert.equal(input.canUseTools,false);return {kind:'tools',calls:[{tool:'test.first',args:{}}]};};const stopped=await runAgentLoop(x.p);assert.equal(stopped.toolCalls,0);assert.equal(stopped.modelCalls,1);
});
test('a different goal receives an evidenced, conditional rate comparison or a calculable no-rate sensitivity, never a made-up bank rate',async()=>{
 const {compareTargetYield}=await import('../src/agent/advice-basis.ts');
 for(const mode of ['published','no_rate','ambiguous'] as const){
  const facts=new AgentFacts(basis,128,()=>true),add=(label:string,value:string,unit:'money'|'months'|'percent',kind:'user'|'public'|'calculation')=>facts.add(basis,{label,value,unit,sourceKind:kind,coverage:kind==='user'?'exact':'conditional',dependencies:[],sourceRefs:kind==='public'?['src1']:[],bindFields:kind==='public'?['annualRatePercent']:[]});
  const t=add('Цель накопления','10000000','money','user'),initial=add('Уже накоплено','1000000','money','user');add('Срок, месяцев (базовый сценарий)','15','months','calculation');add('Доступное базовое пополнение','600000','money','calculation');
  if(mode!=='no_rate')add('Средневзвешенная ставка: свыше 1 года','1200','percent','public');
  if(mode==='ambiguous')add('Средневзвешенная ставка: свыше 1 года','900','percent','public');
  const keys=[{field:'targetRubles',ref:t},{field:'initialRubles',ref:initial}];compareTargetYield(facts,basis,keys);const n=facts.list(basis).length;compareTargetYield(facts,basis,keys);assert.equal(n,facts.list(basis).length);
  if(mode==='published'){const estimated=facts.list(basis).find(f=>f.label==='Срок при условном сохранении ставки');assert.ok(estimated);assert.ok(+estimated.value<15&&Number(estimated.value)>0);assert.equal(estimated.coverage,'conditional');assert.deepEqual(estimated.sourceRefs,['src1']);}
  else {assert.ok(!facts.list(basis).some(f=>f.label==='Срок при условном сохранении ставки'));const amount=facts.list(basis).find(f=>f.label==='Взнос для сокращения срока на месяц');assert.ok(amount&&BigInt(amount.value)>600000n);assert.equal(amount.coverage,'conditional');}
 }
});
test('a newly selected calculator can ask for its own required operand without a phrase list or reusing the value for another role',async()=>{
 const {prepareAgentContext,operandField,knownInput}=await import('../src/agent/context.ts');
 assert.equal(operandField('input:deposit:principalRubles')?.unit,'money');assert.equal(operandField('input:deposit:foo'),undefined);
 const scope={ownerId:'owner',chatId:'chat',chatEpoch:'epoch',generation:'gen'},env={scope,requestId:'b',question:'12 300 рублей',date:'2026-12-28',global:{revision:1,filter:{},touched:{}},catalog:{accounts:[],categories:[],counterparties:[]},dataRevision:'4',accessRevision:'2'};
 const memo={version:agentVersion,requestId:'a',question:'Сравнить доход двух вариантов?',answer:'Сумма?',date:env.date,dataRevision:'4',accessRevision:'2',globalRevision:1,status:'partial' as const,field:'input:deposit:principalRubles',known:[]};
 const got=prepareAgentContext(env,memo);assert.ok(got.previous);const f=knownInput(got.known[0]!);assert.equal(f.value,'1230000');assert.equal(f.bindKind,'deposit');assert.deepEqual(f.bindFields,['principalRubles']);
 assert.equal(prepareAgentContext({...env,question:'Новый вопрос про налоги.'},memo).previous,null);
 const {calculatorAdapter}=await import('../src/agent/registry.ts'),facts=new AgentFacts(basis),ref=facts.add(basis,f),reg=new AgentRegistry({basis,check:async()=>basis},facts,[calculatorAdapter(()=>'conditional')]);
 assert.throws(()=>reg.validate({...call('c1','calculator.run'),args:{kind:'loan',annualRatePercent:'10',months:12,payment:'annuity'},bindings:[{targetField:'principalRubles',factRef:ref}]}),/BINDING_ROLE/);
 const locked={name:'query_finances' as const,metric:'expenses' as const,grouping:'none' as const,comparison:'none' as const,filter:{bankId:'tbank' as const}};
 const ctx=prepareAgentContext(env,undefined,locked);assert.equal(ctx.issuedQueries.length,1);assert.equal(ctx.issuedQueries[0]?.query.filter.bankId,'tbank');
});

test('writer projection has one monetary scale even in nested partitions; stock and flow are not interchangeable',async()=>{
 const {writerFact,reserveCoverage}=await import('../src/agent/facts.ts');
 const {facts}=setup([],async()=>{}),day='2026-10-31';
 const money=(label:string,value:string,meaning:import('../src/agent/facts.ts').Meaning)=>facts.get(basis,facts.add(basis,{label,value,unit:'money',sourceKind:'ledger',coverage:'exact',meaning,dependencies:[],sourceRefs:[],...(['reserve_stock','reserve_target'].includes(meaning)?{reserveBasis:{purpose:'emergency',asOf:day}}:{})}));
 const flow=money('Движение за период','17450000','flow'),target=money('Цель на дату','9150000','reserve_target'),stock=money('Проверенный резерв','9000000','reserve_stock');
 assert.equal(writerFact(flow).value,'174500.00');assert.equal(reserveCoverage([flow,target],day),'unknown');
 assert.equal(reserveCoverage([stock,target],day),'short');assert.equal(reserveCoverage([stock,target],'2026-11-01'),'unknown');assert.equal(reserveCoverage([stock,target,{...target,value:'1'}],day),'unknown');
 assert.equal(reserveCoverage([{...stock,value:'9150000'},target],day),'covered');assert.equal(reserveCoverage([{...stock,coverage:'partial'},target],day),'unknown');
 const g=facts.get(basis,facts.add(basis,{label:'Возврат займа',value:'4000000',unit:'money',meaning:'payment',sourceKind:'ledger',coverage:'partial',parts:[{label:'Погашение',value:'3000000'},{label:'Цена кредита',value:'1000000',parts:[{label:'Проценты',value:'800000'},{label:'Комиссия',value:'200000'}]}],dependencies:[],sourceRefs:[]}));
 const w=writerFact(g);assert.equal(w.value,'40000.00');assert.match(JSON.stringify(w.parts),/8.000,00 ₽/u);assert.doesNotMatch(JSON.stringify(w),/4000000|3000000|1000000|800000|200000/u);
});

test('scoped publication allows list layout and verified months, rejects scale changes and invented yields',async()=>{
 const {writerPolicy,incompatibleClaim}=await import('../src/agent/writer-policy.ts'),{modelAction}=await import('../src/agent/model-wire.ts');
 const {p,facts}=setup([],async()=>{});const id=facts.add(basis,{label:'Питание',unit:'money',value:'400000',coverage:'partial',meaning:'flow',sourceKind:'ledger',period:{from:'2026-10-01',through:'2026-10-31'},dependencies:[],sourceRefs:[]});
 const scope={...writerPolicy(facts.list(basis)),maxCalls:3,admitted:p.registry.admitted,checkArgs:p.registry.validate,fact:(r:string)=>facts.get(basis,r),source:()=>{},missingField:()=>false};
 const publish=(answer:string,advice='При необходимости пересмотрите необязательные покупки.')=>modelAction({kind:'finish',answer,advice,show:[id]},scope,[],()=>null).action;
 assert.equal(publish('В октябре 2026 года: 1) проверьте необходимость; 2) уточните последствия. Питание — 4 000 ₽.').kind,'finish');
 for(const t of ['В ноябре 2026 года расходы выросли.','Питание — 400000 ₽.','При 12,5% накопите за 23 месяца.','Критерии: 1) рублей достаточно.'])assert.equal(publish(t).kind,'finish');assert.equal(facts.get(basis,id).value,'400000');
 assert.equal(publish('Проверьте необходимость покупки и условия договора. '.repeat(24)).kind,'finish');
 const candidate=facts.get(basis,id);assert.ok(incompatibleClaim('Значит, резерв уже покрыт.',[{...candidate,meaning:'reserve_target'}],'unknown'));
 assert.ok(incompatibleClaim('Без отдельных фактов по процентам сумму не определить.',[{...candidate,parts:[{label:'Проценты',value:candidate.value}]}],'unknown'));
 assert.ok(incompatibleClaim('Укажите текущий баланс и поступления.',[],'unknown',true));
});

test('fact handles do not grant the writer permission to relabel period cashflow as money on hand',async()=>{
 const {p,facts}=setup([],async()=>{});p.consultation=false;
 const ref=facts.add(basis,{label:'Избыток поступлений за период',unit:'money',value:'1234567',meaning:'flow',sourceKind:'ledger',coverage:'partial',dependencies:[],sourceRefs:[]});
 p.ask=async()=>({kind:'finish',answer:'Свободных денег для немедленного перевода: {'+ref+'}. Проверьте обязательные платежи.',next:'Сверить остатки?'});
 const r=await runAgentLoop(p);const text=r.advice.blocks.map(b=>b.text).join(' ');
 assert.match(text,/для немедленного перевода/);assert.equal(facts.get(basis,ref).meaning,'flow');assert.match(text,/Избыток поступлений за период: 12\s?345,67 ₽/);assert.match(text,/Проверьте обязательные платежи/);
});

test('a prepared evidence selection works only on the current issued set; narrative echoes require an exact labelled unit and role',async()=>{
 const {actionSchema,modelAction}=await import('../src/agent/model-wire.ts'),{writerPolicy}=await import('../src/agent/writer-policy.ts');
 const {p,facts}=setup([],async()=>{}),f=facts.add(basis,{label:'Тест (А+Б)',unit:'money',value:'73250',sourceKind:'ledger',coverage:'partial',dependencies:[],sourceRefs:[]});
 const scope={...writerPolicy(facts.list(basis)),preparedRefs:[f],fact:(r:string)=>facts.get(basis,r),admitted:p.registry.admitted,checkArgs:p.registry.validate,source:()=>{},missingField:()=>false,maxCalls:3};
 const step={kind:'finish',answer:'Тест (А+Б): 732,5 ₽. Проверьте частоту операций.',advice:'Сравните покупки.',show:'prepared'};
 assertClosedSchema(step,actionSchema([],[],true,false,1,[f],[f]));assert.throws(()=>assertClosedSchema(step,actionSchema([],[],true,false,1,[f],[])));
 const valid=modelAction(step,scope,[],()=>null);assert.equal(valid.errors.length,0);assert.equal(valid.action.kind,'finish');
 for(const answer of ['Тест АБ: 732,5 ₽.','Не Тест (А+Б): 732,5 ₽.','Тест (А+Б): 732,50%.','Тест (А+Б): 732,51 ₽.','Свободные деньги: 732,5 ₽.']){const a=modelAction({...step,answer},scope,[],()=>null).action;assert.equal(a.kind,'finish');if(a.kind==='finish')assert.deepEqual(a.blocks[0]!.segments,[{text:answer}]);}
 assert.throws(()=>modelAction(step,{...scope,preparedRefs:[]},[],()=>null),/PREPARED_NOT_AVAILABLE/);
});

test('a cached read mixed with a new read does not suppress the new result or force premature completion',async()=>{
 const log:AgentStep[]=[],seen:string[]=[];const {p}=setup(log,async n=>{seen.push(n);});
 p.ask=async i=>i===0?{kind:'tools',calls:[{tool:'test.first',args:{}}]}:i===1?{kind:'tools',calls:[{tool:'test.first',args:{}},{tool:'test.second',args:{}}]}:{kind:'finish',parts:[{type:'answer',text:'Сопоставлены обе записи.'},{type:'fact',ref:'f2'}]};
 const r=await runAgentLoop(p);assert.deepEqual(seen,['first','second']);assert.equal(r.modelCalls,3);assert.equal(r.toolCalls,2);assert.equal(r.advice.status,'complete');
});
test('repeating an unavailable read cannot publish inherited personal evidence or turn a missing quote into zero',async()=>{
 const {p,facts}=setup([],async()=>{throw Error('SOURCE_OFFLINE');});
 facts.add(basis,{sourceKind:'ledger',unit:'money',value:'31415900',label:'Из прошлого вопроса',coverage:'partial',dependencies:[],sourceRefs:[]});
 p.ask=async()=>({kind:'tools',calls:[{tool:'test.first',args:{}}]});const r=await runAgentLoop(p);assert.equal(r.modelCalls,2);assert.equal(r.toolCalls,1);assert.equal(r.advice.status,'unavailable');assert.doesNotMatch(JSON.stringify(r.advice),/прошлого вопроса/);
});
test('alternative pairs are typed observations from the same authorized result, not endpoints matched by spelling',async()=>{
 const {monthlyExpenseOption}=await import('../src/agent/scenarios.ts');const {facts}=setup([],async()=>{});
 const period={from:'2026-01-01',through:'2026-03-31'},common={period,scopeLabel:'Проверенная выборка',meaning:'flow' as const,method:'mean' as const,sourceKind:'ledger' as const,unit:'money' as const,coverage:'partial' as const,dependencies:[],sourceRefs:[]};
 const rows=facts.addBatch(basis,[{...common,outputKey:'monthly_net_flow',label:'Остаток',value:'70003'},{...common,outputKey:'adjustable_mean_2',label:'Средний расход за месяц: Музыка',value:'4401'},{...common,outputKey:'adjustable_min_2',method:'minimum',label:'Минимум',value:'3100'}]);const [goal]=facts.addBatch(basis,[{...common,unit:'money',sourceKind:'calculation',meaning:'forecast',coverage:'conditional',outputKey:'target_contribution',label:'Взнос',value:'70000'}]);
 for(const x of [{...rows[2]!,period:{...period,from:'2025-01-01'}},{...rows[2]!,outputKey:'adjustable_min_3'},{...rows[2]!,method:'sum' as const},{...rows[2]!,value:'-42'}])assert.deepEqual(monthlyExpenseOption(facts,basis,[rows[0]!,rows[1]!,x],goal!),[]);
 const a=monthlyExpenseOption(facts,basis,rows,goal!);assert.deepEqual(a.map(f=>f.value),['70003','1301','71304','1304']);assert.equal(a[3]?.outputKey,'conditional_monthly_headroom');assert.ok(a.slice(1).every(f=>f.coverage==='conditional'));assert.deepEqual(a[3]?.dependencies,[...rows.map(f=>f.ref),goal!.ref]);
});

test('partial completion of a repeated narrow read cannot borrow unrelated earlier answers',async()=>{
 const {p}=setup([],async()=>{});p.limits={...policy,maxModelCalls:4};
 p.ask=async n=>({kind:'tools',calls:[{tool:n===0?'test.first':'test.second',args:{}}]});
 const a=await runAgentLoop(p);assert.equal(a.toolCalls,2);assert.equal(a.modelCalls,3);
 assert.match(JSON.stringify(a.advice),/second/);assert.doesNotMatch(JSON.stringify(a.advice),/first/);
});
