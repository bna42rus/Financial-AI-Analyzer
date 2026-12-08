import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAcceptancePacer} from './analyzer-acceptance-pacing.ts';
test('large fixture batches respect route and shared write windows without request retries',async()=>{
 let time=0;const delays:number[]=[];
 const pace=createAcceptancePacer(()=>time,async ms=>{delays.push(ms);time+=ms;});
 for(let i=0;i<50;i++)await pace('/finance/analyzer-chat');
 assert.equal(time,0);await pace('/finance/analyzer-chat');assert.equal(time,61000);
 for(let i=0;i<49;i++)await pace('/finance/analyzer-task');
 for(let i=0;i<50;i++)await pace('/finance/analyzer-context');
 assert.equal(time,61000);
 await pace('/finance/analyzer-chat');assert.equal(time,122000);
 assert.deepEqual(delays,[61000,61000]);
});
test('read traffic has separate headroom and per-route bound',async()=>{
 let time=0;const pace=createAcceptancePacer(()=>time,async ms=>{time+=ms;});
 for(let i=0;i<100;i++)await pace('/finance/operations-page');
 await pace('/finance/analyzer-task');assert.equal(time,0);
 await pace('/finance/operations-page');assert.equal(time,61000);
});
