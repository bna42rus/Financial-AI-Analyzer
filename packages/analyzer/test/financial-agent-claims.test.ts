import test from 'node:test';import assert from 'node:assert/strict';
import {AgentFacts,type AgentBasis,type AgentFact} from '../src/agent/facts.ts';
import {decodeClaims,permittedFrames} from '../src/agent/claim-wire.ts';
import {actionSchema,calculatorWireSchema,modelAction} from '../src/agent/model-wire.ts';
import {assertClosedSchema} from '../src/closed-schema.ts';
import {renderAdvice} from '../src/agent/answer.ts';
import {SourceBook} from '../src/agent/reference.ts';
import {writerPolicy,incompatibleClaim} from '../src/agent/writer-policy.ts';
const basis:AgentBasis={ownerId:'x',chatId:'h',chatEpoch:'e',generation:'g',requestId:'i',dataRevision:'r',accessRevision:'a',globalRevision:0};
function fixture(name='Бассейн'){
 const f=new AgentFacts(basis),book=new SourceBook(basis),period={from:'2026-03-01',through:'2026-03-31'};
 const common={scopeLabel:'Расходы',direction:'expense' as const,period,unit:'money' as const,coverage:'partial' as const,sourceKind:'ledger' as const,meaning:'flow' as const,sourceRefs:[],dependencies:[]};
 const [total,group]=f.addBatch(basis,[{...common,method:'sum',label:'Всего',outputKey:'sum',value:'139710'},{...common,withinBatchWhole:'sum',method:'group_sum',label:name,outputKey:'group1',value:'73111'}]);
 const getFact=(r:string)=>f.get(basis,r),c={getFact,dated:()=>false,incompatible:(s:string)=>incompatibleClaim(s,f.list(basis),'unknown'),required:[] as string[]};
 const scope={...writerPolicy(f.list(basis)),maxCalls:3,admitted:()=>true,checkArgs:()=>{},fact:getFact,source:()=>{},missingField:()=>false};
 return {total:total!,group:group!,c,f,book,scope};
}
test('natural inline substitution and typed statement use the exact user category and amount, without protocol or label leakage',()=>{
 for(const cat of ['Бассейн','Мой кружок','Прокат велосипеда']){
  const {group,c,f,book,scope}=fixture(cat),ref=group.ref,str='На '+cat.toLowerCase()+' ушло {'+ref+'}.';
  for(const clause of [{type:'answer',text:str},{type:'fact',as:'spending',ref}]){
   const raw={kind:'finish',parts:[clause,{type:'recommendation',text:'Проверьте, остались ли неиспользованные занятия.'}]};
   assertClosedSchema(raw,actionSchema([],[],true,false,1,[ref],[],true));
   const a=decodeClaims(raw,scope,c);const out=renderAdvice(a.action,basis,f,book,false);
   assert.match(out.blocks[0]!.text,/731,11 ₽/);assert.match(out.blocks[0]!.text,new RegExp(cat,'iu'));assert.doesNotMatch(out.blocks[0]!.text,/\{f\d+\}|:.*:/);assert.equal(a.claimMeta.issues.length,0);
  }
 }
});
test('wrong type, substituted label and dependent conclusion cannot survive; independent observation and review step can',()=>{
 const {total,group,c,scope}=fixture();
 const a=decodeClaims({kind:'finish',parts:[{type:'fact',as:'available',ref:group.ref},{type:'answer',text:'Значит, деньги уже доступны.',after:[1]},
 {type:'answer',text:'На другой кружок ушло {'+group.ref+'}.'},{type:'fact',ref:total.ref},{type:'recommendation',text:'Сверьте операции с выпиской.'}]},scope,c);
 assert.equal(a.claimMeta.authored,2);assert.equal(a.claimMeta.issues.length,3);assert.equal(a.claimMeta.issues[1]!.code,'AGENT_CLAIM_DEPENDENCY');
 assert.ok(!JSON.stringify(a.action).includes('деньги уже доступны'));assert.ok(!JSON.stringify(a.action).includes('другой кружок'));
});
test('aggregation meaning, coverage and verified relation cannot be selected by matching units or identical numbers alone',()=>{
 const {group,total,c,scope}=fixture();const x:AgentFact={...group,method:'minimum'};assert.ok(permittedFrames(x).includes('minimum'));assert.ok(!permittedFrames(x).includes('mean'));
 for(const as of ['available','mean','target','source','scenario','minimum','share'])assert.throws(()=>decodeClaims({kind:'finish',parts:[{type:'fact',as,ref:group.ref}]},scope,c));
 const ratio:AgentFact={...total,unit:'percent',method:'ratio',sourceKind:'calculation',dependencies:[group.ref,total.ref]};
 assert.ok(permittedFrames(ratio,()=>false,c.getFact).includes('share'));assert.ok(!permittedFrames({...ratio,dependencies:[total.ref,group.ref]},()=>false,c.getFact).includes('share'));
});
test('one required operand slot accepts a literal OR one checked reference, never omitted or doubled',()=>{
 const shape={type:'object',additionalProperties:false,properties:{kind:{type:'string',enum:['goal_term']},annualRatePercent:{type:'string'},months:{type:'integer'},other:{type:'boolean'}},required:['kind','annualRatePercent','months','other']};
 const fn=(x:any)=>assertClosedSchema(x,calculatorWireSchema(shape));
 fn({kind:'goal_term',annualRatePercent:{ref:'f8'},months:5,other:true});fn({kind:'goal_term',annualRatePercent:'0',months:{ref:'c1.duration'},other:true});
 for(const a of [{kind:'goal_term',months:5,other:true},{kind:'goal_term',annualRatePercent:'0',other:true},{kind:'goal_term',months:5,annualRatePercent:{ref:'f8',value:1},other:true}])assert.throws(()=>fn(a));
 const c={tool:'calculator.run',args:{kind:'goal_term',annualRatePercent:{ref:'f8'},months:5,other:true}},request={kind:'tools',calls:[c]};
 const wire=actionSchema([{tool:'calculator.run',schema:shape}],[],false,true,1,['f8'],[],true);assertClosedSchema(request,wire);
 const {scope}=fixture();const d=modelAction(request,{...scope,fact:()=>{}},[{id:'calculator.run',version:'1',effect:'calculate'}],()=>shape);
 assert.equal(d.action.kind,'tools');if(d.action.kind==='tools')assert.deepEqual(d.action.calls[0]!.bindings,[{targetField:'annualRatePercent',factRef:'f8'}]);
 assert.throws(()=>assertClosedSchema({kind:'tools',calls:[{...c,bindings:[]}]},wire));assert.throws(()=>modelAction({kind:'tools',calls:[{...c,bindings:[]}]},scope,[],()=>shape));
});
test('a model can select a proved relation but cannot infer a balance from a flow or sum alternatives',async()=>{
 const {claimRelations}=await import('../src/agent/claim-wire.ts');
 const {group,total,f,c,scope,book}=fixture('Хобби'),date='2026-03-31',rs=claimRelations([total,group],date);
 assert.deepEqual(rs.map(r=>[r.kind,r.left,r.right]),[['part_of',group.ref,total.ref]]);
 const d=decodeClaims({kind:'finish',parts:[{type:'relation',id:rs[0]!.id},{type:'recommendation',text:'Проверьте состав этой группы.'}]},scope,{...c,date,relations:rs});
 const txt=renderAdvice(d.action,basis,f,book,false).blocks[0]!.text;assert.match(txt,/входит/);assert.match(txt,/731,11 ₽/);assert.match(txt,/1\s?397,10 ₽/);
 assert.throws(()=>decodeClaims({kind:'finish',parts:[{type:'relation',id:'rel98'}]},scope,{...c,date,relations:rs}),/SUPPORTED/);
 const due={...group,meaning:'reserve_target' as const,reserveBasis:{purpose:'emergency' as const,asOf:date},wholeRef:undefined};
 assert.ok(!claimRelations([total,due],date).some(r=>r.kind==='reserve_coverage'));
});
test('schema omits impossible financial frames and dated balance claims, permits partial advice without fabricated conclusion',()=>{
 const {c,group,scope}=fixture();const f=group.ref,wire=actionSchema([],[],true,false,1,[f],[],true,new Map([[f,permittedFrames(group)]]));
 assert.throws(()=>assertClosedSchema({kind:'finish',parts:[{type:'fact',ref:f,as:'available'}]},wire));
 const v=decodeClaims({kind:'finish',parts:[{type:'answer',text:'У вас 35000 ₽.'},{type:'recommendation',text:'Сверьте поступления с выпиской.'}]},scope,c);
 assert.equal(v.claimMeta.authored,1);assert.equal(v.claimMeta.issues.length,1);assert.ok(v.action.blocks.some(x=>x.kind==='recommendation'));
 const stale={...group,meaning:'stock' as const,coverage:'exact' as const,period:{from:'2026-03-30',through:'2026-03-30'}};assert.ok(!permittedFrames(stale,()=>false,c.getFact,'2026-03-31').includes('available'));
});
test('published consultation schema requires a conclusion or fact AND advice; missing source or borrowed outcome is not promoted',()=>{
 const {c,scope}=fixture();const s=actionSchema([],[],true,false,1,[],[],true);
 assert.throws(()=>assertClosedSchema({kind:'finish',parts:[{type:'answer',text:'Это общий принцип.'}]},s));
 assert.throws(()=>assertClosedSchema({kind:'finish',parts:[{type:'recommendation',text:'Сверьте условия.'}]},s));
 const r=decodeClaims({kind:'finish',parts:[{type:'answer',text:'Условия зависят от договора.'},{type:'recommendation',text:'Сверьте условия.'}],ask:{field:'income',question:'Сколько доход?'}},scope,c);
 assert.equal(r.claimMeta.issues[0]?.code,'AGENT_INVALID_PENDING');assert.equal(r.action.nextSteps.length,0);
});
test('a later scenario can reuse an already applied operand but cannot reinterpret it as a new literal or another reference',()=>{
 const s=calculatorWireSchema({type:'object',properties:{kind:{type:'string',enum:['a']},months:{type:'integer'}},required:['kind','months'],additionalProperties:false},undefined,{months:'f3'});
 assertClosedSchema({kind:'a',months:{ref:'f3'}},s);
 for(const months of [23,29,{ref:'f2'},{ref:'c2.duration'}])assert.throws(()=>assertClosedSchema({kind:'a',months},s));
});
