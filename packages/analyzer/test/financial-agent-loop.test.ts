import test from 'node:test';
import assert from 'node:assert/strict';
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
test('one repair for an objectively invalid answer; known input is not delegated to another verifier',async()=>{
 const {p}=setup([],async()=>{});let n=0;p.ask=async()=>{n++;return {version:agentVersion,kind:'finish',blocks:[{kind:'conclusion',segments:[{text:'Фейковая ставка 99%'}]}],sourceRefs:[],nextSteps:[],unresolved:[]};};
 const r=await runAgentLoop(p);assert.equal(n,2);assert.equal(r.advice.status,'unavailable');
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
