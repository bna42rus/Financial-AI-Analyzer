import test from 'node:test';
import assert from 'node:assert/strict';
import {AgentFacts,type AgentBasis,type NewFact} from '../src/agent/facts.ts';
import {parseAgentAction,agentVersion,type ToolCall} from '../src/agent/contracts.ts';
import {AgentRegistry,calculatorAdapter} from '../src/agent/registry.ts';
const b:AgentBasis={ownerId:'owner-a',chatId:'00000000-0000-4000-8000-000000000001',chatEpoch:'00000000-0000-4000-8000-000000000002',generation:'00000000-0000-4000-8000-000000000003',requestId:'req-a',dataRevision:'0',globalRevision:2,accessRevision:'0'};
const base:NewFact={label:'Начальный капитал',value:'12345',unit:'money',coverage:'exact',sourceKind:'user',bindFields:['principalRubles'],sourceRefs:[],dependencies:[]};
const req=(args:Record<string,unknown>,i=1):ToolCall=>({id:'c'+i,tool:'calculator.run',toolVersion:'1',args,bindings:[],after:[]});
const input={kind:'deposit',months:12,annualRatePercent:'0',capitalization:false};
test('typed facts bind request, owner, chat, revision and certainty; batch rejection has no side effects',()=>{
 const book=new AgentFacts(b,4),id=book.add(b,base);assert.equal(book.get(b,id).display,'123,45 ₽');
 for(const k of Object.keys(b) as (keyof AgentBasis)[])assert.throws(()=>book.get({...b,[k]:k==='globalRevision'?1:'not-the-same'},id),/BASIS/);
 book.get(b,id).dependencies.push('f1');assert.equal(book.get(b,id).dependencies.length,0);
 assert.throws(()=>book.addBatch(b,[base,{...base,value:'01'}]),/INVALID/);assert.throws(()=>book.get(b,'f2'),/UNKNOWN/);
 const conditional=book.add(b,{...base,sourceKind:'assumption',coverage:'conditional'});
 assert.throws(()=>book.add(b,{...base,sourceKind:'calculation',dependencies:[conditional]}),/COVERAGE/);
 assert.throws(()=>book.add(b,{...base,period:{from:'2026-02-29',through:'2026-03-01'}}),/PERIOD/);
 assert.throws(()=>book.add(b,{...base,coverage:'unknown',value:'0'}),/INVALID/);
 assert.throws(()=>book.add(b,{...base,sourceKind:'public',sourceRefs:['src1']}),/SOURCE/);
});
test('action discriminators, graph, refs, extra fields, unavailable tools and missing field contract',()=>{
 const facts=new AgentFacts(b);facts.add(b,base);
 const registry=new AgentRegistry({basis:b,check:async()=>b},facts,[calculatorAdapter(()=>'conditional')]);
 const scope={maxCalls:4,admitted:registry.admitted,checkArgs:registry.validate,fact:(r:string)=>facts.get(b,r),source:()=>{throw Error('BAD_SOURCE');},missingField:(key:string)=>key==='term'};
 const ok=req({...input,principalRubles:'123.45'});const wire=(...calls:ToolCall[])=>({version:agentVersion,kind:'tools',calls});
 const next={...ok,id:'c2',after:['c1']};assert.equal(parseAgentAction(wire(next,ok),scope).kind,'tools');
 for(const bad of [wire(ok,ok),wire({...ok,after:['c2']},next),wire({...ok,after:['c9']}),wire({...ok,tool:'proposal.commit'}),wire({...ok,toolVersion:'2'}),wire({...ok,args:{...ok.args,ownerId:'someone'}}),wire({...ok,bindings:[{targetField:'principalRubles',factRef:'f1'}]}),{...wire(ok),ownerId:'a'}])assert.throws(()=>parseAgentAction(bad,scope));
 const cl={version:agentVersion,kind:'clarify',field:'term',question:'На какой срок?',options:[]};assert.equal(parseAgentAction(cl,scope).kind,'clarify');assert.throws(()=>parseAgentAction({...cl,field:'income'},scope),/NOT_MISSING/);
 const fi={version:agentVersion,kind:'finish',blocks:[{kind:'conclusion',segments:[{factRef:'f1'}]}],sourceRefs:[],nextSteps:[],unresolved:[]};assert.equal(parseAgentAction(fi,scope).kind,'finish');
 assert.equal(parseAgentAction({...fi,nextSteps:['Доходность 20%']},scope).kind,'finish');assert.throws(()=>parseAgentAction({...fi,nextSteps:['a\u0000b']},scope),/CONTROL_BYTE/);
 assert.throws(()=>parseAgentAction({...fi,sourceRefs:['src1']},scope),/BAD_SOURCE/);assert.throws(()=>parseAgentAction({...fi,blocks:[{kind:'conclusion',segments:[{factRef:'f2'}]}]},scope),/REF_UNKNOWN/);
});
test('existing calculator executes typed bindings and publishes only after freshness recheck',async()=>{
 const facts=new AgentFacts(b),principal=facts.add(b,base);let guards=0;
 const t=req(input);t.bindings=[{targetField:'principalRubles',factRef:principal}];
 const registry=new AgentRegistry({basis:b,check:async()=>{guards++;return b;}},facts,[calculatorAdapter((args)=>{assert.equal(args.kind,'deposit');return 'conditional';})]);
 const out=await registry.execute(t);assert.equal(guards,3);assert.equal(out.status,'ok');assert.equal(out.facts.length,3);assert.equal(out.facts[0]!.display,'123,45 ₽');assert.equal(out.facts[0]!.coverage,'conditional');assert.deepEqual(out.facts[0]!.dependencies,[principal]);
 const wrong=req({kind:'goal_term',targetRubles:'1200',initialRubles:'0',annualRatePercent:'0'});wrong.bindings=[{targetField:'monthlyAdditionRubles',factRef:principal}];
 assert.throws(()=>registry.validate(wrong),/BINDING_ROLE/);
 await assert.rejects(registry.execute({...t,after:['c8']}),/DEPENDENCY_NOT_READY/);
 assert.equal(registry.catalog()[0]?.effect,'calculate');assert.throws(()=>registry.validate({...t,bindings:[{targetField:'months',factRef:principal}]}),/CONFLICT/);
 const other=new AgentFacts(b);other.add(b,base);let n=0;
 const stale=new AgentRegistry({basis:b,check:async()=>++n===1?b:{...b,chatEpoch:'4'}},other,[calculatorAdapter(()=>'exact')]);
 await assert.rejects(stale.execute(t),/BASIS/);assert.throws(()=>other.get(b,'f2'),/UNKNOWN/);
});
test('calculator composition reuses the native monthly/duration registry instead of guessing from equal numbers',async()=>{
 const fs=new AgentFacts(b);const reg=new AgentRegistry({basis:b,check:async()=>b},fs,[calculatorAdapter(()=>'conditional')]);
 const cap=reg.describe('calculator.run','goal_term');assert.deepEqual((cap.inputSchema as any).properties.kind.enum,['goal_term']);
 assert.throws(()=>reg.describe('calculator.run'),/KIND_REQUIRED/);
 const o=await reg.execute(req({kind:'goal_term',targetRubles:'3500000',initialRubles:'50000',monthlyAdditionRubles:'100000',annualRatePercent:'0'}));
 const term=o.facts.find(f=>f.unit==='months')!,addition=o.facts.find(f=>f.bindFields?.includes('monthlyAdditionRubles'))!;
 assert.equal(term.value,'35');assert.ok(term.bindFields?.includes('months'));assert.equal(addition.value,'10000000');assert.ok(!addition.bindFields?.includes('principalRubles'));
 const second=req({kind:'deposit',principalRubles:'50000',annualRatePercent:'0',capitalization:true});
 second.bindings=[{targetField:'months',factRef:term.ref},{targetField:'monthlyAdditionRubles',factRef:addition.ref}];
 const end=await reg.execute(second);assert.equal(end.facts[0]!.value,'355000000');assert.deepEqual(end.facts[0]!.dependencies,[term.ref,addition.ref]);
});
test('discovery returns one original schema and verified scenarios preserve dependencies',async()=>{
 const {scenarioAdapters}=await import('../src/agent/scenarios.ts');
 const fs=new AgentFacts(b),left=fs.add(b,{...base,value:'399'}),right=fs.add(b,{...base,value:'200'});
 const ad=[calculatorAdapter(()=>'conditional'),...scenarioAdapters((a,b)=>a.label===b.label&&a.unit===b.unit)];
 const registry=new AgentRegistry({basis:b,check:async()=>b},fs,ad);
 const c=(tool:string,args:Record<string,unknown>)=>({...req(args),tool});
 const description=await registry.execute(c('calculator.describe',{kind:'deposit'}));
 assert.deepEqual((description.descriptions![0]!.schema as any).properties.kind.enum,['deposit']);
 await assert.rejects(registry.execute(c('catalog.describe',{id:'sources.search'})));
 const s=await registry.execute(c('scenario.compare',{op:'difference',left,right}));assert.equal(s.facts[0]?.value,'199');assert.deepEqual(s.facts[0]?.dependencies,[left,right]);
 const z=fs.add(b,{...base,value:'0'});assert.equal((await registry.execute(c('scenario.compare',{op:'ratio',left,right:z}))).status,'unavailable');
 const mismatch=fs.add(b,{...base,label:'Остаток счёта'});await assert.rejects(registry.execute(c('scenario.compose',{op:'sum',left,right:mismatch})),/NOT_COMPARABLE/);
});
test('reference adapter preserves provenance, dates and rate qualifiers, not a fictional personal deposit rate',async()=>{
 const {referenceAdapter,SourceBook}=await import('../src/agent/reference.ts');
 const sources=new SourceBook(b,'2026-12-28'),facts=new AgentFacts(b,128,r=>sources.has(b,r));
 const adapter=referenceAdapter(b,sources,async request=>({version:'cashneuro-financial-sources/1',request,sources:[{id:'one',title:'Synthetic public example',url:'https://example.test/conditions',retrievedAt:'2026-12-27T12:00:00.000Z',publishedDate:'2026-12-26',facts:[{label:'Предел ставки',value:'до 12%',unit:'percent'}]}]}));
 const reg=new AgentRegistry({basis:b,check:async()=>b},facts,[adapter]);const call={...req({kind:'market_reference',product:'deposit'}),tool:'sources.reference'};
 const v=await reg.execute(call);assert.equal(v.facts[0]?.value,'до 12%');assert.equal(v.facts[0]?.unit,'text');
 assert.equal(sources.get(b,v.facts[0]!.sourceRefs[0]!).publishedDate,'2026-12-26');assert.throws(()=>sources.get({...b,requestId:'other'},'src1'),/BASIS/);
 await assert.rejects(reg.execute({...call,args:{kind:'bank_offers',product:'deposit',banks:[]}}));
});
test('obligations, scoped history, and proposal are not payment, balance or implicit write',async()=>{
 const {historyAdapter,obligationAdapter,proposalAdapter}=await import('../src/agent/other-tools.ts');
 const {emptyState}=await import('../src/next/tasks.ts');
 const fs=new AgentFacts(b),state=emptyState({ownerId:b.ownerId,chatId:b.chatId,chatEpoch:b.chatEpoch,generation:b.generation});let previews=0;
 const read=obligationAdapter(b,async()=>({generation:b.generation,entries:[{id:'one',revision:'1',enabled:true,entry:{label:'Аренда',kind:'mandatory',certainty:'confirmed',amountRubles:'1200',firstDate:'2026-01-01',repeat:'months',interval:1}}]}));
 assert.equal(historyAdapter(b,state),null);assert.throws(()=>historyAdapter({...b,ownerId:'another'},state),/BASIS/);
 const reg=new AgentRegistry({basis:b,check:async()=>b},fs,[read,proposalAdapter(b,async()=>{previews++;})]);
 assert.equal(reg.admitted('proposal.commit','1'),false);
 const p=await reg.execute({...req({}),tool:'proposal.prepare'});assert.equal(previews,1);assert.deepEqual(p.warnings,['AGENT_USER_CONFIRMATION_REQUIRED']);
 const o=await reg.execute({...req({}),tool:'obligations.read'});assert.equal(o.status,'partial');assert.equal(o.facts[0]?.value,'120000');assert.equal(o.facts[0]?.coverage,'conditional');
});
test('durable tool checkpoints cannot replace inputs, repeat a started action or mutate its terminal result',async()=>{
 const {advanceAgentSteps}=await import('../src/agent/progress.ts'),{parseAgentLimits}=await import('../src/agent/limits.ts');
 const policy=parseAgentLimits({version:agentVersion,maxModelCalls:1,maxToolActions:1,maxConcurrentTools:1,maxExternalRequests:0,turnDeadlineMs:1000,maxContextBytes:2048,maxReceiptBytes:4096});
 const a={key:'s0/c1',fingerprint:'a'.repeat(64),state:'started' as const,effect:'propose' as const};
 const open=advanceAgentSteps([],a,policy);assert.throws(()=>advanceAgentSteps(open,a,policy));assert.throws(()=>advanceAgentSteps(open,{...a,key:'s0/c2'},policy));
 const done={...a,state:'done' as const,payload:{status:'prepared'}};assert.throws(()=>advanceAgentSteps(open,{...done,fingerprint:'b'.repeat(64)},policy));
 const closed=advanceAgentSteps(open,done,policy);assert.throws(()=>advanceAgentSteps(closed,done,policy));assert.equal(open[0]?.state,'started');
});
test('unstated amounts in prose and guaranteed investment returns are not financial facts',()=>{
 const scope={maxCalls:1,admitted:()=>true,checkArgs:()=>{},fact:()=>{},source:()=>{},missingField:()=>true};
 const make=(text:string)=>({version:'cashneuro-agent/1',kind:'finish',blocks:[{kind:'conclusion',segments:[{text}]}],nextSteps:[],unresolved:[],sourceRefs:[]});
 for(const t of ['Получите сто тысяч рублей.','Ставка двенадцать процентов.','Акции гарантируют доход.'])assert.deepEqual(parseAgentAction(make(t),scope),make(t));
 assert.equal(parseAgentAction(make('Доход от инвестиций не гарантирован. Сравните условия досрочного снятия.'),scope).kind,'finish');
});

test('generic shares use the issued whole from the same atomic batch, not a matching label, period or scalar',async()=>{
 const {scenarioAdapters,provenRelation,currentDerivation}=await import('../src/agent/scenarios.ts'),fs=new AgentFacts(b);
 assert.equal(currentDerivation('scenario.compare',[]),null);
 const period={from:'2026-04-01',through:'2026-04-30'},base:NewFact={label:'Выборка',unit:'money',value:'9107',sourceKind:'ledger',coverage:'partial',meaning:'flow',period,dependencies:[],sourceRefs:[]};
 for(const [name,sum,val] of [['Велоремонт','9107','2600'],['Связь (план +)','12003','1971']]){
  const batch=()=>fs.addBatch(b,[{...base,value:sum!,method:'sum',outputKey:'sum'},{...base,value:val!,label:name!,outputKey:'group1',method:'group_sum',withinBatchWhole:'sum'}]);
  const [whole,part]=batch(),[other,otherPart]=batch();assert.ok(whole&&part&&other&&otherPart);
  const schema=currentDerivation('scenario.compare',[whole,part]);const {assertClosedSchema}=await import('../src/closed-schema.ts');assertClosedSchema({op:'ratio',left:part.ref,right:whole.ref},schema);assert.throws(()=>assertClosedSchema({op:'sum',left:part.ref,right:whole.ref},schema));assert.throws(()=>assertClosedSchema({op:'ratio',left:whole.ref,right:part.ref},schema));assert.deepEqual(part.dependencies,[whole.ref]);
  const registry=new AgentRegistry({basis:b,check:async()=>b},fs,scenarioAdapters(provenRelation));
  const calc=(op:string,left:string,right:string)=>registry.execute({...req({op,left,right}),tool:'scenario.compare'});
  const o=await calc('ratio',part.ref,whole.ref);assert.equal(o.facts[0]?.unit,'percent');assert.equal(o.facts[0]?.value,((BigInt(val!)*10000n+BigInt(sum!)/2n)/BigInt(sum!)).toString());assert.equal(o.facts[0]?.coverage,'partial');assert.deepEqual(o.facts[0]?.period,period);
  for(const [l,r] of [[part,other],[part,otherPart],[whole,part]])await assert.rejects(calc('ratio',l!.ref,r!.ref),/NOT_COMPARABLE/);
  const size=fs.list(b).length;assert.throws(()=>fs.addBatch(b,[{...base,label:'Неопубликованная строка'},{...base,method:'group_sum',withinBatchWhole:'sum'}]),/PART_BASIS/);assert.equal(fs.list(b).length,size);
 }
});
test('alternate outcomes can have a difference but not be added; changed term, amount or metric does not share the comparison basis',async()=>{
 const {scenarioAdapters,provenRelation}=await import('../src/agent/scenarios.ts'),fs=new AgentFacts(b);
 const reg=new AgentRegistry({basis:b,check:async()=>b},fs,[calculatorAdapter(()=>'conditional'),...scenarioAdapters(provenRelation)]);
 const result=async(rate:string,months:number,principalRubles:string)=>(await reg.execute(req({...input,annualRatePercent:rate,months,principalRubles}))).facts;
 const x=await result('4',7,'2791'),y=await result('8',7,'2791'),z=await result('8',9,'2791'),w=await result('8',7,'1234');
 const calc=(op:string,a:string,b:string)=>reg.execute({...req({op,left:a,right:b}),tool:'scenario.compose'});
 assert.equal((await calc('difference',y[1]!.ref,x[1]!.ref)).facts[0]?.value,(BigInt(y[1]!.value)-BigInt(x[1]!.value)).toString());
 for(const [op,a,other] of [['sum',x[1],y[1]],['difference',x[1],z[1]],['difference',x[1],w[1]],['ratio',x[1],y[2]]] as const)await assert.rejects(calc(op,a!.ref,other!.ref),/NOT_COMPARABLE/);
});

test('M20: overflowing comparison menu never drops the last eligible operand or permits a false relation',async()=>{
 const {scenarioAdapters,provenRelation,currentDerivation}=await import('../src/agent/scenarios.ts'),{assertClosedSchema}=await import('../src/closed-schema.ts'),fs=new AgentFacts(b,128);
 const rows=Array.from({length:30},(_,i)=>({ref:('f'+(i+1)) as any,label:'Сумма '+i,unit:'money',value:String(100+i),coverage:'conditional',sourceKind:'calculation',meaning:'forecast',dependencies:[],sourceRefs:[],comparisonKey:'1'.repeat(64)} as any));
 for(const {ref:_ref,...v} of rows)fs.add(b,v);
 const reg=new AgentRegistry({basis:b,check:async()=>b},fs,scenarioAdapters(provenRelation));
 const actual=fs.list(b),args={op:'difference',left:actual.at(-1)!.ref,right:actual[0]!.ref};
 assertClosedSchema(args,currentDerivation('scenario.compare',actual));const result=await reg.execute({...req(args),tool:'scenario.compare'});assert.equal(result.facts[0]?.value,'29');
 await assert.rejects(reg.execute({...req({...args,right:args.left}),tool:'scenario.compare'}),/NOT_COMPARABLE/);
});
