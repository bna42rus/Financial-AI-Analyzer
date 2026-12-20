/** Review-only mechanical crosswalk: no official grader or runtime imports,
 * no computation in the analyzer, no claim of authentic observed evidence.
 * Fixture bytes below were independently matched to the approved public ZIP. */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isDeepStrictEqual as same } from 'node:util';
import { parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';

type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x:unknown,keys:readonly string[]):x is Obj=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const pinned=[
 ['empty-budget-natural-scenarios','91cf8bb021507d3e5e98d75904c7028a858982e3a21be87ed7cdffd2acfb9353'],
 ['empty-budget-scenario-adapters','ff86d2c2dc0c9a10772cde0052f6334a159447cedeed37e109199185f6cfb5b5'],
] as const;
const cohorts=['N30','N31','N32'] as const;
const owners=['delivery_savings','transit_savings','savings_alternatives'] as const;
type Owner=typeof owners[number];
const visible='answer.calculation.';
const layout={
 delivery_savings:{subject:'budget',input:['deliveryRubles','replacementRubles','weeklyCount','weeks']},
 transit_savings:{subject:'budget',input:['taxiRubles','transitRubles','residualTaxiRubles','months']},
 savings_alternatives:{subject:'savings',input:['baseRubles','percentA','percentB','percentC']},
} as const;
function hundredths(value:unknown){
 if(typeof value!=='string')throw new Error('Review profile requires a decimal string');
 const m=/^(0|[1-9][0-9]{0,20})(?:\.([0-9]{1,2}))?$(?![\s\S])/u.exec(value);
 if(!m)throw new Error('Review profile requires explicit canonical decimal units');
 return 100n*BigInt(m[1]!)+BigInt((m[2]??'').padEnd(2,'0'));
}
function count(value:unknown,min:number,max:number){
 if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new Error('Review profile count outside exact range');
 return BigInt(value);
}
function reference(owner:Owner,input:Obj){
 const {subject}=layout[owner],sig={action:'compute',subject,operation:owner};
 const metrics:{metricId:string;unit:string;value:string}[]=[];
 const add=(metricId:string,value:bigint,unit='money')=>metrics.push({metricId,unit,value:String(value)});
 let parameters:Obj;
 if(owner==='delivery_savings'){
  const price=hundredths(input.deliveryRubles),replacement=hundredths(input.replacementRubles),
   weekly=count(input.weeklyCount,0,1000),weeks=count(input.weeks,1,520),replacements=weekly*weeks;
  parameters={'budget.deliveryCost':String(price),'scenario.replacementCost':String(replacement),
   'scenario.weeklyCount':String(weekly),'scenario.weeks':String(weeks)};
  add('avoided_count',replacements,'count');add('weekly_saving',weekly*price-weekly*replacement);
  add('before',price*replacements);add('after',replacement*replacements);add('saving',(price-replacement)*replacements);
 }else if(owner==='transit_savings'){
  const taxi=hundredths(input.taxiRubles),pass=hundredths(input.transitRubles),residual=hundredths(input.residualTaxiRubles),months=count(input.months,1,600);
  parameters={'budget.taxiCost':String(taxi),'budget.transitCost':String(pass),'budget.residualTaxiCost':String(residual),'scenario.months':String(months)};
  add('before',taxi);add('after',pass+residual);add('monthly_saving',taxi-pass-residual);
  add('saving',months*taxi-months*pass-months*residual);
 }else{
  const base=hundredths(input.baseRubles),percents=[input.percentA,input.percentB,input.percentC],bps=percents.map(hundredths);
  if(bps.some(r=>r>10_000n)||new Set(bps).size!==3)throw new Error('Three distinct explicit alternative rates required');
  parameters={'scenario.base':String(base),'budget.alternativePercent':percents};
  add('base',base);
  for(const [i,p] of bps.entries()){
   const product=base*p,whole=product/10_000n,remainder=product%10_000n;
   const saving=whole+(remainder*2n>=10_000n?1n:0n);
   add(`percent_${i+1}`,p,'percent');add(`saving_${i+1}`,saving);add(`remaining_${i+1}`,base-saving);
  }
 }
 const id='calculator',output='result.display';
 const step={id,action:'compute',operation:`exec:compute:${subject}:${owner}`,inputs:parameters};
 return {id,sig,parameters,metrics,executionKey:step.operation,
  graph:{steps:[step],outputs:[{ref:id,output}]},
  node:{id,...sig,visible:true,variant:'registered',proof:'true',parameters,requestedOutputs:[output]}};
}

function frozenProfiles(){
 return pinned.flatMap(([id,sha])=>{
  const file=readFileSync(new URL(`../../../docs/architecture/analyzer-v2/fixtures/${id}.json`,import.meta.url));
  assert.equal(createHash('sha256').update(file).digest('hex'),sha);
  const fixture=parseAcceptanceFixture(file.toString('utf8'));
  assert.equal(fixture.id,id);assert.equal(fixture.dataSet,'empty_workspace');assert.equal(fixture.corpus,'public_dev');
  return fixture.scenarios.flatMap(s=>{
   const position=cohorts.findIndex(n=>s.links.includes(n));
   if(position<0)return [];
   const owner=owners[position]!,turn=s.turns[0]!;
   assert.equal(s.links.length,1);assert.equal(s.turns.length,1);assert.equal(turn.status,'completed');assert.equal(turn.route,'server');
   const original=new Map(turn.checks.map(c=>[c.path,c]));
   assert.equal(original.size,turn.checks.length);
   const input=Object.fromEntries(layout[owner].input.map(k=>[k,original.get(visible+'input.'+k)?.value]));
   const wanted=reference(owner,input);
   const expectedChecks=[['kind','eq',owner],...Object.entries(input).map(([k,v])=>['input.'+k,'eq',v]),
    ...wanted.metrics.map((m,i)=>[`metrics.${i}.value`,'eq',m.value]),['metrics','length',wanted.metrics.length],['rows','eq',[]]];
   assert.equal(original.size,expectedChecks.length+1);
   for(const [k,op,value] of expectedChecks){
    const check=original.get(visible+k);assert.ok(check,`${id}/${s.id}/${k}`);
    assert.equal(check.op,op);assert.deepEqual(check.value,value);
   }
   assert.equal(original.get('answer.proposal')?.op,'absent');
   return [{owner,input,wanted,checks:original.size,caseId:`${id}/${s.id}`}];
  });
 });
}

function compareMechanicalSpecimen(profile:ReturnType<typeof frozenProfiles>[number],sample:unknown){
 const {wanted,input,owner}=profile;
 if(!fields(sample,['task','node','plan','bindings','visibleRoots','result','answer'])||
    !same(sample.task,{...wanted.sig,parameters:wanted.parameters})||!same(sample.node,wanted.node)||
    !same(sample.plan,wanted.graph)||!same(sample.bindings,[])||!same(sample.visibleRoots,[wanted.id])||
    !fields(sample.result,['version','kind','input','metrics','rows','title','assumptions'])||
    sample.result.version!=='cashneuro-scenario/1'||sample.result.kind!==owner||!same(sample.result.input,{kind:owner,...input})||
    !same(sample.result.rows,[])||typeof sample.result.title!=='string'||!sample.result.title.trim()||
    !Array.isArray(sample.result.assumptions)||sample.result.assumptions.length===0||
    sample.result.assumptions.some(x=>typeof x!=='string'||!x.trim())||!Array.isArray(sample.result.metrics)||
    sample.result.metrics.length!==wanted.metrics.length)return false;
 for(const [i,m] of sample.result.metrics.entries()){
  if(!fields(m,['metricId','unit','value','label'])||typeof m.label!=='string'||!m.label.trim())return false;
  const {label:_visible,...identity}=m;
  if(!same(identity,wanted.metrics[i]))return false;
 }
 return fields(sample.answer,['mode','text','calculation'])&&sample.answer.mode==='deterministic'&&
  typeof sample.answer.text==='string'&&!!sample.answer.text.trim()&&same(sample.answer.calculation,sample.result);
}

test('review-only: the frozen 24 completed old profiles independently conserve signed amounts, cadence and indexed alternatives',()=>{
 const all=frozenProfiles();assert.equal(all.length,24);assert.equal(new Set(all.map(x=>x.caseId)).size,24);
 assert.equal(all.reduce((s,x)=>s+x.checks,0),344);
 for(const owner of owners)assert.equal(all.filter(x=>x.owner===owner).length,8);
});

test('review-only specimen rejects a wrong unit/sign/alternative order, changed horizon, Ref, effect or hidden second result',()=>{
 const all=frozenProfiles();
 for(const owner of owners){
  const p=all.find(x=>x.owner===owner&&x.caseId.endsWith('-structural'))!;
  const value={version:'cashneuro-scenario/1',kind:owner,input:{kind:owner,...p.input},
   metrics:p.wanted.metrics.map(m=>({...m,label:'Mechanical specimen'})),rows:[],title:'Specimen',assumptions:['No runtime proof']};
  const specimen={task:{...p.wanted.sig,parameters:p.wanted.parameters},node:p.wanted.node,plan:p.wanted.graph,bindings:[],
   visibleRoots:['calculator'],result:value,answer:{mode:'deterministic',text:'Specimen',calculation:value}};
  assert.equal(compareMechanicalSpecimen(p,specimen),true); // Not an observed application response.
  for(const mutate of [
   (s:typeof specimen)=>{s.result.metrics[0]!.unit='other';},
   (s:typeof specimen)=>{s.result.metrics.at(-1)!.value='1000000000';},
   (s:typeof specimen)=>{s.result.metrics.reverse();},
   (s:typeof specimen)=>{Object.assign(s.plan.steps[0]!.inputs,{newHorizon:'12'});},
   (s:typeof specimen)=>{Object.assign(s,{bindings:[{ref:'earlier',output:'report.total'}]});},
   (s:typeof specimen)=>{Object.assign(s.answer,{proposal:'not allowed'});},
   (s:typeof specimen)=>{s.plan.outputs.push({ref:'calculator',output:'report.total'});},
   (s:typeof specimen)=>{s.answer.calculation=structuredClone(s.result);s.answer.calculation.input.kind='other' as Owner;},
  ]){
   const changed=structuredClone(specimen);mutate(changed);
   assert.equal(compareMechanicalSpecimen(p,changed),false);
  }
 }
});
