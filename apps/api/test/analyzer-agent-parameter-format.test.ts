import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculatorCapabilities,calculateFinancial} from '../../../packages/analyzer/src/calculators.ts';
import {calculatorExamples} from '../../../packages/analyzer/test/fixtures/next-calculators.ts';
import {canonicalArgs,quantity,civilDay,rangeKey,finiteEnum,parameterFormats,type ParamShape} from '../../../packages/analyzer/src/agent/parameter-format.ts';
import {emptyState} from '../../../packages/analyzer/src/next/tasks.ts';
import {catalog,scope,id} from '../../../packages/analyzer/test/fixtures/next-finances.ts';
import {assembleAgentTools} from '../src/analyzer-agent-registry.ts';
import {assembleRecall} from '../src/analyzer-agent-recall.ts';
import {publicToolDirectory} from '../../../packages/analyzer/src/agent/step-menu.ts';
import {assertClosedSchema} from '../../../packages/analyzer/src/closed-schema.ts';
import {actionSchema,modelAction} from '../../../packages/analyzer/src/agent/model-wire.ts';
const pack=(k:string,s:ParamShape,v:unknown)=>{const x=canonicalArgs('calculator.run',{[k]:v},{type:'object',properties:{[k]:s}}) as Record<string,unknown>;return x[k];};
test('M21 field census uses every actual calculator schema and nested union arm',()=>{
 let top=0,leaves=0,nested=0,unions=0,distinct=new Set<string>();
 function check(k:string,s:any,depth:number){
  if(s.anyOf){unions++;for(const arm of s.anyOf)check(k,arm,depth);return;}
  if(s.items){const input=Object.freeze([]);assert.deepEqual(pack(k,s,input),input);check(k+'[]',s.items,depth+1);return;}
  if(s.properties){for(const [f,v] of Object.entries(s.properties))check(f,v,depth+1);return;}
  leaves++;if(depth)nested++;
  let good:unknown,alt:unknown;
  if(s.enum){good=s.enum[0];alt=typeof good==='number'?String(good):good;}
  else if(s.type==='null'){good=alt=null;}
  else if(s.type==='integer'){good=Math.max(s.minimum??0,1);alt=String(good);}
  else if(s.type==='boolean'){good=false;alt='нет';}
  else if(k.endsWith('Rubles')){good='1230.5';alt='1 230,50 ₽';}
  else if(k==='percent'||k.endsWith('Percent')||/^percent[ABC]$/u.test(k)){good='12.5';alt='12,50%';}
  else if(s.pattern==='^\\d{4}-\\d{2}-\\d{2}$'){good='2026-10-15';alt='15.10.2026';}
  else if(s.pattern?.includes('0-9]{1,6}')){good=alt='1.234567';}
  else{good=alt=s.pattern?.startsWith('^[a-z]')?'a':'A';}
  const actual=pack(k,s,alt);assert.deepEqual(actual,pack(k,s,good),k+' '+JSON.stringify(s));assertClosedSchema(actual,s);
  if(!s.enum&&(k.endsWith('Rubles')||k.endsWith('Percent'))&&s.type==='string')assert.throws(()=>pack(k,s,k.endsWith('Rubles')?'12%':'12 ₽'),/PARAMETER_FORMAT/u);
 }
 assert.equal(calculatorCapabilities.length,59);for(const c of calculatorCapabilities)for(const [k,v] of Object.entries(c.schema.properties)){top++;if(k!=='kind')distinct.add(k);check(k,v,0);}
 assert.equal(top,393);assert.equal(distinct.size,162);assert.ok(nested>100&&unions>5);console.log('M21_FIELDS '+JSON.stringify({variants:59,top,nonDiscriminator:top-59,distinctParameterNames:distinct.size,scalarArms:leaves,nestedScalarArms:nested,unions}));
});
test('M21 equivalent typed form keeps native result; wrong dimensions, impossible dates and unsafe coercions reject',()=>{
 const cases=parameterFormats;for(const [d,s] of [['rubles',cases.RUB],['percent',cases.percent],['months',cases.duration]] as const){for(const a of s.also)assert.equal(quantity(a,d,'value'),quantity(s.canonical,d,'value'));}
 const dec={type:'string',pattern:'^-?[0-9]+(?:[.,][0-9]{1,2})?$'};assert.equal(pack('annualRatePercent',dec,'12% годовых'),'12');assert.equal(pack('monthlyIncomeRubles',dec,'20 000 ₽/мес.'),'20000');assert.throws(()=>pack('principalRubles',dec,'20 000 ₽/мес.'));assert.throws(()=>pack('annualRatePercent',dec,'1% в месяц'));assert.throws(()=>pack('changePercent',dec,'12% годовых'));
 const same=[['1234.50','1 234,50 ₽','1,234.50','1.234,50','1\u202f234,50 RUB',{value:123450,unit:'коп.'}]];for(const a of same)for(const v of a)assert.equal(quantity(v,'rubles','x'),'1234.5');
 for(const v of ['1,234','1.234','1 2 34','1,20.00','1e3','12 EUR','1.5 коп.',{value:100,unit:'USD'},Infinity,Number.MAX_SAFE_INTEGER,{},[]])assert.throws(()=>quantity(v,'rubles','x'),/PARAMETER_FORMAT/);
 assert.equal(quantity('1 год','months','t'),12);assert.equal(quantity('2 недели','days','t'),14);assert.throws(()=>quantity('1 месяц','days','t'));assert.throws(()=>quantity('0.25 месяца','months','t'));assert.equal(quantity(0.1,'percent','p'),'0.1');assert.equal(quantity({value:0.1,unit:'ratio'},'percent','p'),'10');assert.throws(()=>quantity('10 п.п.','percent','p'));
 assert.equal(quantity('полгода','months','m'),6);assert.equal(quantity('две тысячи рублей','rubles','m'),'2000');assert.equal(quantity('1,25 тыс. ₽','rubles','m'),'1250');assert.equal(quantity('десять процентов','percent','p'),'10');assert.throws(()=>quantity('10 RUR','rubles','m'));
 assert.equal(civilDay('29.02.2024'),'2024-02-29');for(const s of ['29.02.2026','31.04.2026','10/11/2026','2026-01-01T23:00:00-03:00'])assert.equal(civilDay(s),undefined);assert.equal(rangeKey('2026-10-31 — 2026-10-01'),undefined);
 const inputs=[...calculatorExamples.map(x=>x.input),{kind:'loan',principalRubles:'24000',annualRatePercent:'0',months:6,payment:'annuity'}];
 for(const input of inputs){const cap=calculatorCapabilities.find(c=>c.kind===input.kind)!;const enc=(v:any,k=''):any=>Array.isArray(v)?v.map(x=>enc(x)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x,k)])):typeof v==='string'&&k.endsWith('Rubles')?{value:v,unit:'RUB'}:typeof v==='string'&&k.endsWith('Percent')?{value:v,unit:'percent'}:typeof v==='number'?String(v):typeof v==='boolean'?(v?'да':'нет'):v;
  const normalized=canonicalArgs('calculator.run',enc(input),cap.schema);assert.deepEqual(calculateFinancial(normalized),calculateFinancial(input),input.kind);}
});
test('M21 actual tool inventory: every public tool, every variant of discovered argument types, no calls or private transfers',()=>{
 const basis={...scope,requestId:id(90),dataRevision:'1',accessRevision:'1',globalRevision:0},state=emptyState(scope),env={scope,requestId:basis.requestId,accessRevision:'1',dataRevision:'1',global:{revision:0,filter:{},touched:{}},question:'Мне нужен финансовый план',date:'2027-01-01',catalog};
 (state as any).chatMemory=Array.from({length:9},(_,i)=>({id:id(20+i),access:'1',date:env.date,global:0,data:'1',question:'Условия варианта '+i,calculation:{kind:'deposit',principalRubles:String(10000+i),months:3,annualRatePercent:'10',capitalization:false},...(i===8?{published:{fact:{label:'Доходы',unit:'money',value:'10000',coverage:'partial',sourceKind:'ledger',method:'sum',period:{from:'2026-10-01',through:'2026-10-31'},dependencies:[],sourceRefs:[]}}}:{})}));
 (state.history as any[]).push({kind:'read',handle:'t1',requestId:id(22)});
 const bad=()=>{throw Error('UNEXPECTED_IO');},recall=assembleRecall(state,env,{known:[],oldInputs:[],declinesLedger:false,allowPublished:true,link:bad}),common:any={basis,state,environment:env,questionDate:env.date,guard:bad,within:bad,keepLineage:bad,calendar:{now:new Date(env.date),timezone:'Europe/Moscow'},comparable:()=>false,ground:bad,issuedQueries:[{label:'Октябрь',query:{name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',filter:{from:'2026-10-01',through:'2026-10-31'}},exploratory:true}],allowHistory:true,allowObligations:true,allowBudget:()=>true,scenarios:true,reference:true,recallAdapters:recall?.adapters,resolveSource:bad,explicitProposal:{change:{},sourceAnswerId:null},web:{config:{searchEndpoint:'https://example.org/search',officialHosts:['cbr.ru']},deadline:1000,maxTransfers:1}};
 const regs=[assembleAgentTools({...common,allowHousehold:true}).registry,assembleAgentTools({...common,planOnly:{question:env.question}}).registry];const all=new Set(regs.flatMap(r=>r.catalog().map(d=>d.id)));assert.deepEqual([...all].sort(),Object.entries(publicToolDirectory).flatMap(([p,v])=>v.split(' ').map(x=>p+'.'+x)).sort());assert.equal(all.size,24);
 for(const id of all){const reg=regs.find(r=>r.admitted(id,'1'))!,s=reg.describe(id,id==='calculator.run'?'deposit':undefined).inputSchema as ParamShape;
  const alien={ownerId:'other'};assert.deepEqual(canonicalArgs(id,alien,s),alien);assert.throws(()=>assertClosedSchema(canonicalArgs(id,alien,s),s));
 }
 const act=(id:string,args:any)=>{const r=regs.find(r=>r.admitted(id,'1'))!,shape=r.describe(id).inputSchema;return canonicalArgs(id,args,shape);};
 assert.deepEqual(act('analytics.read',{view:'FORECAST',names:['Личный бюджет'],date:'15.10.2026'}),{view:'forecast',names:['Личный бюджет'],date:'2026-10-15'});
 assert.deepEqual(act('history.list',{page:'1'}),{page:1});assert.deepEqual(act('scenario.assume',{field:'months',value:'1 год'}),{field:'months',value:'12'});
 assert.deepEqual(act('sources.search',{topics:['DEPOSIT']}),{topics:['deposit']});assert.deepEqual(act('sources.read',{candidate:' W1 '}),{candidate:' W1 '});assert.deepEqual(act('ledger.query',{scopeRef:' R1 '}),{scopeRef:' R1 '});assert.deepEqual(act('ledger.details',{scopeRef:'r1',view:'CATEGORIES'}),{scopeRef:'r1',view:'categories'});
 const scenario=recall!.book.wire.scenarios.find(x=>x.type==='deposit')!.id;
 const allSamples:Record<string,Record<string,unknown>>={'calculator.describe':{kind:'deposit'},'catalog.describe':{id:'scenario.portion'},'ledger.query':{scopeRef:'r1'},'ledger.details':{scopeRef:'r1',view:'categories'},'ledger.select':{metric:'income',period:'за октябрь 2026'},'analytics.cashflow':{window:'three_closed_months'},'analytics.planbasis':{purpose:'compare_own_monthly_capacity',quote:env.question},'analytics.read':{view:'forecast',names:['Учебный'],date:'15.10.2026'},'obligations.window':{view:'summary',from:'02.01.2027',through:'08.01.2027'},'obligations.read':{},'history.list':{page:'1'},'history.inputs':{scenario,part:'1'},'history.read':{result:'t1'},'history.disclosed':{},'history.revise':{scenario,changes:[{field:'months',unit:'years',value:'1',quote:'год'}]},'scenario.assume':{field:'months',value:'полгода'},'scenario.compare':{left:'f1',op:'difference',right:'f2'},'scenario.compose':{left:'f1',op:'sum',right:'f2'},'scenario.portion':{base:'f1',percent:'f2'},'sources.reference':{kind:'currency',currency:'usd',date:'15.10.2026',amount:'1 000,50 USD'},'sources.search':{topics:['DEPOSIT']},'sources.read':{candidate:'w1'},'proposal.prepare':{}};
 assert.equal(Object.keys(allSamples).length+1,all.size);for(const [tool,args] of Object.entries(allSamples)){const reg=regs.find(r=>r.admitted(tool,'1'))!,schema=reg.describe(tool).inputSchema;const value=act(tool,args);try{assertClosedSchema(value,schema);}catch{assert.fail(tool+' '+JSON.stringify(value)+' '+JSON.stringify(schema));}}
 assert.deepEqual(act('sources.reference',allSamples['sources.reference']),{kind:'currency',currency:'USD',date:'2026-10-15',amount:'1000.5'});assert.throws(()=>act('sources.reference',{...allSamples['sources.reference'],amount:'10 ₽'}));assert.deepEqual((act('history.revise',allSamples['history.revise']) as any).changes[0],{field:'months',unit:'months',value:12,quote:'год'});
 const n={type:'object',properties:{scopeRef:{type:'string',enum:['r1']},date:{type:'string',enum:['2026-10-15']}},required:['scopeRef','date'],additionalProperties:false};
 assert.deepEqual(canonicalArgs('analytics.read',{scopeRef:'r1',date:'15.10.2026'},n),{scopeRef:'r1',date:'2026-10-15'});assert.throws(()=>assertClosedSchema(canonicalArgs('analytics.read',{scopeRef:'R1',date:'15.10.2026'},n),n));
});

test('M21 all 59 actual calculator families: model wire and native runtime equivalent results',async()=>{
 const {readFileSync}=await import('node:fs'),vectors=JSON.parse(readFileSync(new URL('./fixtures/m21-native-arguments.json',import.meta.url),'utf8'));
 assert.deepEqual(Object.keys(vectors).sort(),calculatorCapabilities.map(c=>c.kind).sort());
 function alternative(k:string,v:any):any{
  if(Array.isArray(v))return v.map(x=>alternative(k+'[]',x));
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([f,x])=>[f,alternative(f,x)]));
  if(typeof v==='boolean')return v?'да':'нет';if(typeof v==='number')return String(v);
  if(typeof v==='string'){if(k==='kind')return v.toUpperCase().replaceAll('_',' ');
   if(k.endsWith('Rubles'))return {value:v.replace('.',','),unit:'RUB'};
   if(k.endsWith('Percent')||/^percent(?:[ABC])?$/u.test(k))return v.replace('.',',')+'%';
   if(/^\d{4}-\d{2}-\d{2}$/u.test(v))return v.split('-').reverse().join('.');
  }return v;
 }
 for(const cap of calculatorCapabilities){
  const base=vectors[cap.kind],encoded=alternative('',base);const decoded=modelAction({kind:'tools',calls:[{tool:'calculator.run',args:encoded}]},{maxCalls:1,admitted:(t,v)=>t==='calculator.run'&&v==='1',checkArgs:c=>assertClosedSchema(c.args,cap.schema),fact:()=>assert.fail(),source:()=>assert.fail(),missingField:()=>false},[{id:'calculator.run',effect:'calculate',version:'1'}],(_tool,kind)=>{assert.equal(kind,cap.kind);return cap.schema;});
  assert.equal(decoded.action.kind,'tools');if(decoded.action.kind!=='tools')assert.fail(cap.kind);assert.equal(decoded.errors.length,0);
  const raw=decoded.action.calls[0]!.args,before=calculateFinancial(base),after=calculateFinancial(raw);
  assert.deepEqual(after,before,cap.kind);
  assert.deepEqual(canonicalArgs('calculator.run',raw,cap.schema),raw,cap.kind+' idempotent');
 }
});
test('M21 no ambiguity in duplicated source or binding; wrong unit or role cannot hide behind spelling',()=>{
 const schema={type:'object',properties:{kind:{type:'string',enum:['deposit']},principalRubles:{type:'string',pattern:'^[0-9]+(?:[.,][0-9]{1,2})?$'},sourceEvidence:{type:'array',items:{type:'object',properties:{field:{type:'string',enum:['principalRubles']},quote:{type:'string'}}}}},required:['kind','principalRubles'],additionalProperties:false};const run=(c:any)=>modelAction({kind:'tools',calls:[c]},{maxCalls:1,admitted:()=>true,checkArgs:()=>{},fact:(r:string)=>assert.equal(r,'f1'),source:()=>{},missingField:()=>false},[{id:'calculator.run',effect:'calculate',version:'1'}],()=>schema);
 const E={field:'principalRubles',quote:'100 ₽'},c={tool:'calculator.run',args:{kind:'deposit',principalRubles:{value:'100 ₽',quote:E.quote},sourceEvidence:[E]}},ref={targetField:'principalRubles',factRef:'f1'};assert.deepEqual((run(c).action as any).calls[0].args.sourceEvidence,[E]);assert.throws(()=>run({...c,args:{...c.args,sourceEvidence:[{...E,quote:'другая сумма'}]}}));
 const dup=run({...c,args:{...c.args,principalRubles:{value:100,quote:E.quote,conditional:'нет'},sourceEvidence:[{...E,conditional:false}]}});assert.equal((dup.action as any).calls[0].args.sourceEvidence[0].conditional,false);assert.throws(()=>run({...c,args:{...c.args,principalRubles:{value:100,quote:E.quote,conditional:'не уверен'}}}));
 const b={tool:'calculator.run',args:{kind:'deposit',principalRubles:{ref:'f1'}},bindings:[ref]};assert.deepEqual((run(b).action as any).calls[0].bindings,[ref]);assert.throws(()=>run({...b,bindings:[{...ref,factRef:'f2'}]}));assert.throws(()=>run({...c,args:{...c.args,sourceEvidence:null}}));
});

test('M21 typed filters compare amount AND operator to the original and preserve identity',async()=>{
 const {fromSourceSelection}=await import('../src/analyzer-agent-selection.ts');const e:any={scope,question:'Покажи расходы категория Продукты за октябрь 2026 строго дороже 1 000 рублей.',date:'2027-01-01',global:{filter:{},revision:1},catalog,ownedBankIds:[],ledgerPartialRoles:[]},x={banks:[],merchants:[],overflow:false};const quoted='строго дороже 1 000 рублей';
 const select=(amount:unknown,category='Продукты')=>fromSourceSelection(e,emptyState(scope),x as any,{metric:'expenses',period:'2026-10',category,amount} as any);
 for(const a of [{op:'gt',value:100000,unit:'kopecks',quote:quoted},{literal:'> 1000 ₽',quote:quoted},quoted]){const r=select(a);assert.equal(r.kind,'selected');if(r.kind==='selected')assert.equal(r.options[0]?.query.filter.amountFrom,'100001');}
 for(const a of [{op:'gte',value:'1000.01',quote:quoted},{op:'gt',value:'1001',quote:quoted},{op:'lt',value:'1000',quote:quoted},{op:'gt',value:'1000',quote:'1 000 рублей'}])assert.notEqual(select(a).kind,'selected');
 assert.notEqual(select(quoted,'Несуществующее имя').kind,'selected');
 for(const [sym,op,expected] of [['>','gt','100001'],['>=','gte','100000'],['≥','gte','100000']] as const){const source=sym+' 1 000 ₽';const actual={...e,question:e.question.replace(quoted,source)};const r=fromSourceSelection(actual,emptyState(scope),x as any,{metric:'expenses',period:'2026-10',category:'Продукты',amount:{op,value:1000,quote:source}});assert.equal(r.kind,'selected',source);if(r.kind==='selected')assert.equal(r.options[0]!.query.filter.amountFrom,expected);}

});
test('M21 actual provider request recommends canonical typed forms and separates verbatim evidence',async()=>{
 const {assistantWireBody}=await import('../src/assistant-transport.ts'),{flashModel}=await import('../../../packages/analyzer/src/cloud-model-prices.ts'),{agentSystemPrompt}=await import('../../../packages/analyzer/src/agent/prompt.ts');
 const cap=calculatorCapabilities.find(c=>c.kind==='deposit')!,s=actionSchema([{tool:'calculator.run',kind:'deposit',schema:cap.schema}],[],false,true,1);const call:any={phase:'agent_action',protocol:'cashneuro-agent/1',prompt:agentSystemPrompt,input:{schemas:[{tool:'calculator.run',kind:'deposit',schema:cap.schema}]},schema:s};const wire=JSON.parse(assistantWireBody(call,{modelVersion:flashModel,outputTokens:2400},'cashneuro-intent-prototype/1')),system=wire.messages[0].content,doc=JSON.parse(system.slice(system.indexOf('\nJSON Schema:\n')+'\nJSON Schema:\n'.length));assert.deepEqual(doc['x-input-formats'],parameterFormats);assert.equal(wire.response_format.type,'json_object');assert.equal(JSON.parse(wire.messages[1].content).schemas[0].schema,undefined);assert.ok(JSON.stringify(doc).includes('principalRubles'));assert.ok(Buffer.byteLength(JSON.stringify(doc['x-input-formats']))<1600);
});
