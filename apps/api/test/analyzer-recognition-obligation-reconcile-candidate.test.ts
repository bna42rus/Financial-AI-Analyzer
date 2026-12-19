import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { initialSemantics } from '../../../packages/finance-core/src/model.ts';
import type { OperationRow } from '../../../packages/finance-core/src/operations.ts';
import type { Obligation } from '../../../packages/analyzer/src/obligations.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { stableJSON } from '../src/finance-history.ts';
import { evaluateRecognitionObligationReconcileCandidate as evaluate } from '../src/analyzer-recognition-obligation-reconcile-candidate.ts';
import type { RecognitionObligationReconcileCandidate as Candidate } from '../src/analyzer-recognition-obligation-reconcile-candidate.ts';

const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const pin:Candidate['pin']={ownerId:'owned-synthetic',chatId:id(1),chatEpoch:id(2),generation:id(3),dataRevision:'4',accessRevision:'5',
 erasureRevision:'6',globalRevision:7,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),timezone:'Europe/Moscow',asOf:'2026-03-20T20:00:00.000Z'};
const window={from:'2026-02-01',through:'2026-02-28'},selection={scope:'all',names:[],settlementMode:'actual'} as const;
const a:Obligation={id:id(10),revision:'0',enabled:true,entry:{label:'Аренда',amountRubles:'1000',kind:'mandatory',certainty:'confirmed',repeat:'once',firstDate:'2026-02-03'}};
const b:Obligation={id:id(11),revision:'9',enabled:false,entry:{...a.entry,label:'Пауза',firstDate:'2026-01-28'}};
const hash=(v:unknown)=>createHash('sha256').update(stableJSON(v)).digest('hex');
type Entry=Candidate['settlements'][number];
type File=Extract<Entry['component'][number]['sources'],{kind:'imported'}>['edges'][number];
const file:File={ownerId:pin.ownerId,observationId:id(81),rowId:id(82),fileId:id(83),batchId:id(84),rowStatus:'imported',
 fileBlocked:false,fileCancelledAt:null,batchStatus:'completed'};
function operation(txid:string,actual:string,amount:string,imports:OperationRow['imports']=[]):OperationRow {
 // The original authorized operationsDataset fields read by payment() are
 // real and exact fixture values; no alternative payment implementation.
 return {id:txid,date:{precision:'day',date:actual},accountId:id(40),amountMinor:'-'+amount,
  classification:initialSemantics('purchase','DO NOT RETURN MERCHANT','-'+amount),analyticsRole:'expense',linked:false,
  parts:[],reviewReasons:[],decompositionActive:false,unresolvedMinor:'0',neutralMinor:'0',excludedMinor:'0',comment:'DO NOT RETURN COMMENT',imports};
}
function item(n:number,term:Obligation,actual:string,amount:string,options:{due?:string;missing?:boolean;merged?:boolean;file?:boolean}={}):Entry{
 const tx=id(n),canonical=options.merged?id(n+100):tx;
 const physical=operation(tx,actual,amount,options.file?[{batchId:file.batchId,fileId:file.fileId}]:[]);
 const {date,accountId,amountMinor,classification,parts,linked,financialContract,reviewReasons}=physical;
 const component:Entry['component']=[{ownerId:pin.ownerId,transactionId:tx,revision:'2',
  sources:options.file?{kind:'imported',edges:[{...file}]}:{kind:'no_applicable_imports'}},
  ...(options.merged?[{ownerId:pin.ownerId,transactionId:canonical,revision:'3',sources:{kind:'no_applicable_imports' as const}}]:[])];
 const fp=hash({id:tx,date,accountId,amountMinor,classification,parts,linked,financialContract,reviewReasons});
 return {ownerId:pin.ownerId,row:{id:tx,obligation_id:term.id,due_date:options.due??term.entry.firstDate,actual_date:actual,
  amount_minor:amount,entry_hash:hash(term.entry),operation_hash:fp},canonicalId:canonical,component,
  projection:options.missing?{kind:'proved_absent'}:{kind:'exact',operation:{...physical,id:canonical}}};
}
const candidate=(items:readonly Entry[],entries:Obligation[]=[a,b]):Candidate=>({pin,book:{generation:pin.generation,entries},settlements:items});
const budget=()=>recognitionWorkBudget(performance.now()+5000);
const run=(input:Candidate,w=window,selected={...selection,names:[] as string[]})=>evaluate(pin,w,selected,input,budget());

test('uses actual shared financial verification and keeps due-window and linked-actual axes separate',()=>{
 const partial=item(70,a,'2026-03-01','40000',{file:true}),paidOutsideDue=item(71,b,'2026-02-02','19000');
 const result=run(candidate([partial,paidOutsideDue]));assert.ok(result);
 assert.equal(result.status,'unissued_candidate_only');
 assert.deepEqual(result.display.inWindowDue,[{label:a.entry.label,kind:'mandatory',date:'2026-02-03',plannedMinor:'100000',
  confirmedLinkedMinor:'40000',remainingToReconcileMinor:'60000',overpaidLinkedMinor:'0',linkStatus:'linked_progress_only',staleLinkCount:0}]);
 assert.deepEqual(result.display.inWindowActual,[{label:b.entry.label,kind:'mandatory',date:'2026-02-02',linkedMinor:'19000',dueInWindow:false}]);
 assert.equal(result.display.orphanedRecordedLinkCount,0,'a valid due outside the report is not an orphan');
 assert.deepEqual(result.lineage.statementFileIds,[file.fileId]);
 assert.ok(!JSON.stringify(result.lineage).includes('40000')&&!JSON.stringify(result.lineage).includes(a.entry.label));
 assert.doesNotMatch(JSON.stringify(result),/DO NOT RETURN/u);
 assert.equal(Object.isFrozen((partial.component[0]!.sources as {edges:readonly File[]}).edges[0]),false,'no writes or freezes on caller/master data');
 const over=run(candidate([item(70,a,'2026-02-01','110000')]));
 assert.equal(over?.display.inWindowDue[0]?.remainingToReconcileMinor,'0');
 assert.equal(over?.display.inWindowDue[0]?.overpaidLinkedMinor,'10000');
});

test('retains stale, missing effective, merged and orphaned material edges but no old amounts',()=>{
 const stale=item(70,a,'2026-02-03','49999',{merged:true,file:true});
 const missing=item(71,a,'2026-02-02','89999',{missing:true});
 const orphan=item(72,a,'2026-02-08','10999',{due:'2026-02-06'});
 const result=run(candidate([orphan,stale,missing]));assert.ok(result);
 assert.equal(result.display.staleLinkCount,3);assert.equal(result.display.orphanedRecordedLinkCount,1);
 assert.equal(result.display.inWindowDue[0]?.linkStatus,'no_valid_links');
 assert.equal(result.display.inWindowDue[0]?.staleLinkCount,2);
 assert.equal(result.display.inWindowDue[0]?.confirmedLinkedMinor,'0');assert.deepEqual(result.display.inWindowActual,[]);
 assert.doesNotMatch(JSON.stringify(result.display),/49999|89999|10999/u);
 assert.deepEqual(result.lineage.settlements.map(e=>[e.identity[0],e.canonicalId,e.effective]),[
  [stale.row.id,stale.canonicalId,'exact'],[missing.row.id,missing.canonicalId,'proved_absent'],[orphan.row.id,orphan.canonicalId,'exact']]);
 assert.ok(result.lineage.operations.some(e=>e.id===stale.row.id));
 assert.ok(result.lineage.operations.some(e=>e.id===stale.canonicalId));
 assert.deepEqual(result.lineage.statementFileIds,[file.fileId]);
 const old=item(73,a,'2026-02-03','49999');
 const invalid=run(candidate([{...old,row:{...old.row,operation_hash:'c'.repeat(64)}}]));
 assert.equal(invalid?.display.inWindowDue[0]?.linkStatus,'no_valid_links');
 assert.equal(invalid?.lineage.settlements.length,1);
});

test('future payments under the pinned civil day and distant links never become payments',()=>{
 const bounded=run(candidate([item(70,a,'2026-04-04','40000'),item(71,a,'2026-03-15','15000')]));
 assert.equal(bounded?.display.inWindowDue[0]?.staleLinkCount,2);
 assert.equal(bounded?.display.inWindowDue[0]?.remainingToReconcileMinor,'100000');
 const localPin={...pin,asOf:'2026-02-02T21:04:00.000Z'};
 const today=item(70,a,'2026-02-03','21000');
 const civil=evaluate(localPin,window,{...selection,names:[]},{...candidate([today]),pin:localPin},budget());
 assert.equal(civil?.display.inWindowDue[0]?.confirmedLinkedMinor,'21000','the date comes from the pinned zone, not UTC midnight');
 const later=item(71,a,'2026-02-04','22000');
 assert.equal(evaluate(localPin,window,{...selection,names:[]},{...candidate([later]),pin:localPin},budget())?.display.staleLinkCount,1);
});

test('rejects unknown selection, foreign owned witness, unsupported source and mixed/incomplete window',()=>{
 const original=item(70,a,'2026-02-03','40000',{file:true}),empty=run(candidate([]));assert.ok(empty);
 assert.equal(empty.display.inWindowDue[0]?.linkStatus,'no_valid_links');
 assert.equal(run(candidate([original,original])),null);
 assert.equal(run(candidate([original]),{from:'2025-01-01',through:'2028-01-02'}),null);
 assert.equal(run(candidate([original]),{from:'2026-02-30',through:'2026-03-05'}),null);
 assert.equal(run(candidate([original]),{from:'2026-03-01',through:'2026-03-02'}),null);
 const inputs:unknown[]=[
  {...candidate([original]),pin:{...pin,chatEpoch:id(95)}},
  candidate([{...original,ownerId:'other'}]),
  candidate([{...original,canonicalId:id(93)}]),
  candidate([{...original,component:[]}]),
  candidate([{...original,component:[{...original.component[0]!,ownerId:'other'}]}]),
  candidate([{...original,component:[{...original.component[0]!,sources:{kind:'imported',edges:[{...file,ownerId:'other'}]}}]}]),
  candidate([{...original,component:[{...original.component[0]!,sources:{kind:'imported',edges:[{...file,fileBlocked:true} as unknown as File]}}]}]),
  candidate([{...original,component:[{...original.component[0]!,sources:{kind:'no_applicable_imports'}}]}]),
  candidate([{...original,projection:{kind:'unknown'} as unknown as Entry['projection']}]),
  candidate([original,item(71,a,'2026-02-03','1000',{file:true})]), // one ingestion row cannot attach to two physical IDs
 ];
 for(const bad of inputs)assert.equal(run(bad as Candidate),null);
 assert.equal(evaluate(pin,window,{scope:'include',names:['Неизвестное'],settlementMode:'actual'},candidate([]),budget()),null);
 const excluded=evaluate(pin,window,{scope:'exclude',names:[b.entry.label],settlementMode:'actual'},candidate([]),budget());
 assert.deepEqual(excluded?.lineage.obligations,[{id:a.id,revision:'0',role:'display'},{id:b.id,revision:'9',role:'selector_witness'}]);
 assert.equal(evaluate(pin,window,{...selection,names:[]},candidate([original]),recognitionWorkBudget(performance.now()+1000,undefined,1)),null);
});
