import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGeneratedHoldout} from './analyzer-generated-holdout.mjs';
import {parseAcceptanceFixture} from './analyzer-acceptance-fixture.ts';
test('200 private candidate scenarios cover twenty families, freeze exact arithmetic, and are deterministic by seed',()=>{
 const a=buildGeneratedHoldout(Buffer.alloc(32,7)),b=buildGeneratedHoldout(Buffer.alloc(32,7)),c=buildGeneratedHoldout(Buffer.alloc(32,8));
 assert.deepEqual(a,b);assert.notDeepEqual(a,c);assert.equal(a.scenarios,200);assert.equal(Object.keys(a.families).length,20);assert.ok(Object.values(a.families).every(n=>n===10));
 assert.equal(a.fixtures.flatMap(f=>f.scenarios).length,200);
 for(const f of a.fixtures){assert.equal(f.corpus,'generated_holdout');assert.ok(f.scenarios.length<=40);assert.ok(f.scenarios.reduce((n,s)=>n+s.turns.length,0)<=60);parseAcceptanceFixture(JSON.stringify(f));}
 assert.throws(()=>buildGeneratedHoldout(Buffer.alloc(1)),/GENERATED_HOLDOUT_SEED_INVALID/);
});
test('independent arithmetic sanity: goal term and deposit comparison are not copied from application output',()=>{
 const a=buildGeneratedHoldout(Buffer.alloc(32,1)),s=a.fixtures.flatMap(f=>f.scenarios);
 const values=t=>Object.fromEntries(t.checks.map(c=>[c.id,c.value]));
 for(const g of s.filter(x=>x.id.startsWith('generated-goal-horizon-'))){
  for(const t of g.turns){const v=values(t),gap=(Number(v.target)-Number(v.initial))*100,monthly=Number(v.monthly),n=Number(v.months);assert.ok((n-1)*monthly<gap&&n*monthly>=gap);}
 }
 for(const d of s.filter(x=>x.id.startsWith('generated-deposit-comparison-'))){const [x,y]=d.turns.map(values);assert.ok(BigInt(x.interest)>=BigInt(y.interest));assert.equal(BigInt(x.ending),BigInt(x.contributed)+BigInt(x.interest));assert.equal(BigInt(y.ending),BigInt(y.contributed)+BigInt(y.interest));}
});

test('many seeds generate full unique candidate inventories without collisions',()=>{for(let i=0;i<32;i++)assert.equal(buildGeneratedHoldout(Buffer.alloc(32,i)).scenarios,200);});

test('additional financial candidates check exact independent cash identities and amortization',()=>{
 const all=buildGeneratedHoldout(Buffer.alloc(32,91)).fixtures.flatMap(f=>f.scenarios);
 const values=t=>Object.fromEntries(t.checks.map(c=>[c.id,c.value]));
 for(const scenario of all){
  const v=values(scenario.turns[0]);
  const n=k=>BigInt(v[k]);
  if(scenario.id.startsWith('generated-secured-cost-')){
   assert.equal(n('metric-0'),(n('input-pricerubles')-n('input-downpaymentrubles'))*100n);
   assert.equal(n('metric-6'),n('input-pricerubles')*100n+n('metric-5'));
  }
  if(scenario.id.startsWith('generated-positive-loan-term-')){
   const rows=v.schedule;assert.equal(rows.at(-1).closingMinor,'0');
   assert.equal(rows.reduce((sum,r)=>sum+BigInt(r.amountMinor),0n),n('metric-2'));
   assert.equal(n('metric-2'),n('input-principalrubles')*100n+n('metric-1'));
   assert.ok(rows.every((r,i)=>i===0||BigInt(r.closingMinor)<BigInt(rows[i-1].closingMinor)));
  }
  if(scenario.id.startsWith('generated-irregular-saving-')){
   assert.equal(n('metric-2'),n('metric-0')+n('metric-1'));
   assert.equal(v.schedule.at(-1).closingMinor,v['metric-2']);
   assert.equal(v.schedule.filter(r=>r.amountMinor!=='0').length,2);
  }
  if(scenario.id.startsWith('generated-runway-')){
   assert.equal(n('metric-0'),n('metric-1')*n('metric-2')+n('metric-3'));
   assert.ok(n('metric-3')<n('metric-1'));
  }
  if(scenario.id.startsWith('generated-purchase-reserve-')){
   assert.equal(n('metric-3'),n('metric-0')+n('metric-1')*BigInt(v['input-months']));
   assert.equal(v.schedule.at(-1).closingMinor,v['metric-3']);
  }
 }
});

test('income shock candidates distinguish a negative monthly flow from the first actually negative balance',()=>{
 const scenarios=buildGeneratedHoldout(Buffer.alloc(32,13)).fixtures.flatMap(f=>f.scenarios).filter(s=>s.id.startsWith('generated-income-shock-'));
 let shortage=0,positive=0;
 for(const s of scenarios){
  const v=Object.fromEntries(s.turns[0].checks.map(c=>[c.id,c.value]));
  const first=v.schedule.find(r=>BigInt(r.closingMinor)<0n);
  assert.equal(v['metric-3'],first?String(first.month):undefined);
  assert.equal(v['metric-count'],first?4:3);
  assert.equal(v.schedule.at(-1).closingMinor,v['metric-2']);
  if(first)shortage++;
  if(BigInt(v['metric-1'])>0n)positive++;
 }
 assert.ok(shortage>0);assert.ok(positive>0);
});
