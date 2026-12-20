import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { readRecognitionReconcileLiveInputsLocked as read } from '../src/analyzer-recognition-obligation-reconcile-live-inputs.ts';
import type { RecognitionObligationReconcilePin as Pin } from '../src/analyzer-recognition-obligation-reconcile-candidate.ts';
import { snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import {storedSettlements} from '../src/obligations.ts';
import type {Obligation} from '../../../packages/analyzer/src/obligations.ts';

const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0'),
 snapshot={revision:0,filter:{},touched:{}};
const pin:Pin={ownerId:'owned-synthetic',chatId:id(1),chatEpoch:id(2),generation:id(3),dataRevision:'1',accessRevision:'0',
 erasureRevision:'0',globalRevision:0,timezone:'Europe/Moscow',asOf:'2026-03-20T20:00:00.000Z',
 ...snapshotProof(snapshot,0),globalScope:'unfiltered'};
const due='2026-02-28',actual='2026-03-01',opId=id(20),termId=id(7),obs=id(30),row=id(31),file=id(32),batch=id(33);
const window={from:'2026-02-01',through:'2026-02-28'},selection={scope:'all',names:[],settlementMode:'actual'} as const;
const entry={label:'Never returned private label',kind:'mandatory',certainty:'confirmed',amountRubles:'1001.56',firstDate:due,repeat:'once'};
const settlement={id:opId,obligation_id:termId,due_date:due,actual_date:actual,amount_minor:'48937',entry_hash:'b'.repeat(64),operation_hash:'c'.repeat(64)};
const stamped={revision:'1',timezone:pin.timezone,globalRevision:'0',snapshot,invalidated:false,now:new Date('2026-03-20T21:00:00.000Z')};
const physical={id:opId,revision:'2',selectedObservation:obs};
const source={physicalId:opId,observationId:obs,forwardRowId:row,rowId:row,reverseObservationId:obs,rowStatus:'imported',
 fileId:file,blocked:false,fileCancelled:false,batchId:batch,batchStatus:'partial',batchCancelled:false,batchGeneration:pin.generation};
const noSource={...source,forwardRowId:null,rowId:null,reverseObservationId:null,rowStatus:null,fileId:null,
 blocked:null,fileCancelled:null,batchId:null,batchStatus:null,batchCancelled:null,batchGeneration:null};
function fixture(overrides:Partial<{scope:unknown[];physical:unknown[];paths:unknown[];settlements:unknown[]}>={}){
 const calls:{sql:string;params:unknown[]}[]=[];
 const db={async query(sql:string,params:unknown[]){
  calls.push({sql,params});assert.match(sql,/^\s*(SELECT|WITH observations)\b/u);
  assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|set_config)\b/u);
  if(sql.includes('FROM finance.workspace w')&&sql.includes('pg_catalog.pg_locks'))return {rows:overrides.scope??[stamped]};
  if(sql.includes('FROM finance.obligation WHERE'))return {rows:[{id:termId,revision:'0',enabled:true,entry}]};
  if(sql.includes('FROM finance.obligation_settlement'))return {rows:overrides.settlements??[settlement]};
  if(sql.includes('WITH observations'))return {rows:overrides.paths??[source]};
  assert.match(sql,/FROM finance\.transaction t/u);return {rows:overrides.physical??[physical]};
 }} as unknown as PoolClient;
 return {db,calls};
}
const go=(f:ReturnType<typeof fixture>,p=pin)=>read(f.db,p,window,{...selection,names:[]},recognitionWorkBudget(performance.now()+5000));

test('direct-only boundary checks actual owned locks and includes due OR actual, never raw amounts or a finance fact',async()=>{
 const f=fixture(),result=await go(f);assert.ok(result);
 assert.equal(result.status,'locked_direct_source_inputs_only');
 assert.deepEqual(result.operations,[{id:opId,canonicalId:opId,revision:'2',selectedObservation:obs,
  observations:[{id:obs,source:'live_import',edge:{observationId:obs,rowId:row,fileId:file,batchId:batch}}]}]);
 assert.deepEqual(result.obligations,[{id:termId,revision:'0',role:'display'}]);
 const linked=result.settlements[0]!;
 assert.equal(linked.dueInWindow,true);assert.equal(linked.actualInWindow,false);assert.equal(linked.eligibleDateBounds,true);
 assert.match(linked.recordDigest,/^[a-f0-9]{64}$/u);
 assert.doesNotMatch(JSON.stringify(result),/Never returned|48937|1001\.56|operation_hash|entry_hash/u);
 assert.equal(f.calls.length,5);
 assert.match(f.calls[0]!.sql,/current_user='finance_api'.*app\.user_id/su);
 assert.match(f.calls[0]!.sql,/access-cycle:.*finance-workspace:/su);
 assert.deepEqual(f.calls[0]!.params,[pin.ownerId,pin.chatId,pin.chatEpoch,pin.generation,pin.dataRevision,pin.accessRevision,pin.erasureRevision]);
 assert.match(f.calls[2]!.sql,/due_date BETWEEN .* OR actual_date BETWEEN .*LIMIT 4001/u);
 assert.deepEqual(f.calls[2]!.params,[pin.ownerId,[termId],window.from,window.through]);
 assert.match(f.calls[3]!.sql,/current_user='finance_api'.*merged_into_id IS NULL.*FROM finance\.link l.*FOR SHARE OF t/su);
 assert.match(f.calls[4]!.sql,/r\.id=o\.import_row_id OR r\.observation_id=o\.id/u);
 for(const call of f.calls)assert.equal(call.params[0],pin.ownerId);
 const linkedByActual=fixture({settlements:[{...settlement,due_date:'2026-01-29',actual_date:'2026-02-05'}]});
 const other=(await go(linkedByActual))?.settlements[0];
 assert.equal(other?.dueInWindow,false);assert.equal(other?.actualInWindow,true);
});

test('direct proof denies missing/cancelled/inconsistent provenance, unknown graph or stale authority without converting to empty',async()=>{
 for(const bad of [
  {...source,forwardRowId:null},{...source,reverseObservationId:id(51)},{...source,rowId:null},{...source,fileCancelled:true},
  {...source,blocked:true},{...source,batchCancelled:true},{...source,batchStatus:'invalidated'},{...source,batchGeneration:id(99)},
 ])assert.equal(await go(fixture({paths:[bad]})),null);
 for(const over of [{physical:[]},{paths:[]},{paths:[source,source]},{paths:[{...noSource,observationId:id(99)}]}])
   assert.equal(await go(fixture(over)),null);
 const notLocked=fixture({scope:[]});assert.equal(await go(notLocked),null);assert.equal(notLocked.calls.length,1);
 const stale=fixture({scope:[{...stamped,invalidated:true}]});assert.equal(await go(stale),null);assert.equal(stale.calls.length,1);
 const noLinks=fixture({settlements:[]}),empty=await go(noLinks);assert.ok(empty);
 assert.deepEqual(empty.operations,[]);assert.equal(noLinks.calls.length,3);
 const owned=await go(fixture({paths:[noSource]}));
 assert.equal(owned?.operations[0]?.observations[0]?.source,'no_import_edges');
});


test('new due-only N39 reader stops at sentinel 129 before any occurrence selection; ordinary due-or-actual keeps its cap',async()=>{
 let query:string='';
 const stub=(n:number)=>({query:async(sql:string)=>{query=sql;return {rows:Array.from({length:n},()=>settlement)};}}) as unknown as PoolClient;
 const terms=[{id:termId}] as Obligation[];
 assert.equal((await storedSettlements(stub(128),pin.ownerId,terms,window.from,window.through,true)).length,128);
 assert.match(query,/due_date BETWEEN .*LIMIT 129$/u);assert.doesNotMatch(query,/OR actual_date/u);
 await assert.rejects(storedSettlements(stub(129),pin.ownerId,terms,window.from,window.through,true),{status:400});
 assert.equal((await storedSettlements(stub(129),pin.ownerId,terms,window.from,window.through)).length,129);
 assert.match(query,/due_date BETWEEN .* OR actual_date BETWEEN .*LIMIT 4001$/u);
});
