import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { RecognitionPlannedObligationWitness } from '../src/analyzer-recognition-obligation-list-bridge.ts';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { issueRecognitionExtractionSource,isIssuedRecognitionExtractionSource,retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { prepareRecognitionPlannedObligationViewLocked,recheckRecognitionPlannedObligationViewLocked } from '../src/analyzer-recognition-obligation-list-bridge.ts';
import { recognitionPlannedObligationIntent, recognitionPlannedObligationPlaceholder, recognitionPlannedObligationReady } from '../src/analyzer-recognition-obligation-list-receipt.ts';
import { snapshotProof } from '../src/analyzer-recognition-publication-reader.ts';
import { coordinateRecognitionTurn,isIssuedRecognitionStaged } from '../src/analyzer-recognition-turn.ts';
import type { RecognitionCoordinatorPorts } from '../src/analyzer-recognition-turn.ts';
import { recognitionDigest,recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const id=(n:number)=>'aaaa0000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={ownerId:'synthetic-bridge-owner',chatId:id(1),chatEpoch:id(2),generation:id(3)};
const snapshot={revision:0,filter:{},touched:{}};
const stamps={timezone:'Europe/Moscow',dataRevision:'9',accessRevision:'3',erasureRevision:'0'};
const basis:JsonObject={...scope,...stamps,...snapshotProof(snapshot,0),globalRevision:0,registryVersion:recognitionWire.registry.version!,
 registryHash:recognitionWire.registryHash,plannedObligationView:recognitionPlannedObligationIntent};
const text='Выведи сохранённые обязательства';
const label='Личное синтетическое название',amount='91872.37';
const bookRow={id:id(8),revision:'4',enabled:true,entry:{label,kind:'mandatory',amountRubles:amount,certainty:'confirmed',
 firstDate:'2027-01-02',repeat:'once'}};
const b=()=>recognitionWorkBudget(performance.now()+10000,()=>performance.now());
const refused=async()=>assert.fail('wrong compiler, dispatcher or generic C10 port');
function changedBookRow(){ return {...bookRow,entry:{...bookRow.entry,amountRubles:'99914.55'}}; }
function fixture(original=text,ownBasis=basis,settings:{empty?:boolean;retireAtPublish?:boolean;oldResult?:unknown;forged?:boolean;recheck?:boolean;amountChanges?:boolean}={}){
 const frame={requestId:id(9),sourceDigest:recognitionDigest(original),basisDigest:recognitionDigest(ownBasis)};
 const source=issueRecognitionExtractionSource(frame,original,{basisDigest:frame.basisDigest,complete:true,entities:[]},b());assert.equal(source.status,'issued');
 const counts={queries:0,publish:0,release:0,claims:0};
 let witness:RecognitionPlannedObligationWitness|undefined;
 const db={async query(sql:string,params:unknown[]){
  counts.queries++;assert.match(sql,/^\s*SELECT/u);assert.doesNotMatch(sql,/finance\.(?:transaction|account|obligation_settlement)|\b(?:INSERT|UPDATE|DELETE)\b/u);
  if(sql.includes('pg_catalog.pg_locks')){
   assert.deepEqual(params,[scope.ownerId,scope.chatId]);
   return {rows:[{...stamps,generation:scope.generation,chatEpoch:scope.chatEpoch,globalGeneration:scope.generation,
    globalRevision:'0',snapshot,invalidated:false}]};
  }
  assert.match(sql,/FROM finance\.obligation WHERE user_id=\$1.*LIMIT 121/u);assert.deepEqual(params,[scope.ownerId]);
  return {rows:settings.empty?[]:[settings.amountChanges&&counts.queries>2?changedBookRow():bookRow]};
 }} as unknown as PoolClient;
 const input={requestId:frame.requestId,original,basis:ownBasis,certificate:null,deploymentScope:'test',
  deadline:performance.now()+8000,tailMs:1000,primaryProfileId:'fixture',maxOutputTokens:100};
 const ports:RecognitionCoordinatorPorts<string>={now:()=>performance.now(),authorize:async()=>true,
  async claim(){counts.claims++;return settings.oldResult?
   {state:'replay',result:settings.oldResult as Parameters<RecognitionCoordinatorPorts<string>['commit']>[1]}:{state:'claimed',ticket:'synthetic'};},
  async extract(){return {...frame,evidence:{}};},bind:refused,resolve:refused,project:refused,countTokens:refused,dispatch:refused,
  sourceCase:()=>assert.fail('source case'),verifyCandidate:refused,resolveData:refused,resolveViewsAndCommands:refused,
  graph:refused,planProof:{current:refused,verifyNode:refused,verifyBinding:refused},execution:()=>assert.fail('financial Plan execution'),
  commit:refused,async release(){counts.release++;retireRecognitionExtractionSource(source.source);},
  plannedObligationView:{async resolveAdmitted(current,ticket,budget){
   assert.equal(current.basisDigest,frame.basisDigest);assert.equal(ticket,'synthetic');
   const loaded=await prepareRecognitionPlannedObligationViewLocked(db,scope,source.source,current.basis,budget);
   if(!loaded)return null;
   assert.ok(loaded.comparison.displayDigest);assert.equal(loaded.comparison.edges.length,settings.empty?0:1);
   assert.ok(!JSON.stringify(loaded.comparison).includes(amount));
   witness=loaded.witness;
   return settings.forged?structuredClone(witness):witness;
  },async publish(ticket,staged,placeholder,live){
   counts.publish++;assert.equal(ticket,'synthetic');assert.equal(placeholder,recognitionPlannedObligationPlaceholder);
   assert.equal(isIssuedRecognitionStaged(staged,frame),false,'generic store cannot accept a special handoff');
   assert.equal(isIssuedRecognitionStaged(staged,frame,'planned_obligation_view'),true);
   assert.equal(isIssuedRecognitionStaged(structuredClone(staged),frame,'planned_obligation_view'),false);
   assert.ok(![label,amount,bookRow.id,'displayDigest'].some(privateValue=>JSON.stringify(staged).includes(privateValue)));
   if(settings.retireAtPublish)retireRecognitionExtractionSource(source.source);
   if(settings.recheck){
    const fresh=witness&&await recheckRecognitionPlannedObligationViewLocked(db,scope,witness,ownBasis,b());
    if(!fresh)return false;
    assert.equal(fresh.display.rows[0]?.amountMinor,'9187237');
   }
   return await live();
  }},
 };
 return {db,frame,input,ports,source:source.source,counts};
}

test('closed C04 registry recipe stages precisely one data-free named lane, then retires the source',async()=>{
 for(const [text,empty] of [[undefined,false],[undefined,true],['Покажи сохранённые обязательства только «'+label+'»',false]] as const){
  const h=fixture(text,basis,{empty});
  const result=await coordinateRecognitionTurn(h.input,h.ports);assert.equal(result.status,'committed');
  assert.deepEqual(h.counts,{queries:2,publish:1,release:0,claims:1});
  assert.deepEqual(Object.keys(result.result.outcomes[0]!).sort(),['id','output','status']);
  assert.equal(result.result.outcomes[0]?.status,recognitionPlannedObligationReady);
  assert.deepEqual(result.result.outcomes[0]?.output && Object.keys(result.result.outcomes[0].output).sort(),['frame','recipeDigest','version']);
  const fixedRecipe={steps:[{id:'obligation-list',action:'read',source:'exec:read:obligation:obligation_list',
   inputs:{'calendar.registrySelection':{'analysis.scope':text?'include':'all','analysis.names':text?[label]:[],
    'analysis.settlementMode':'planned'}}}],outputs:[{ref:'obligation-list',output:'result.display'}]};
  const descriptor=result.result.outcomes[0]?.output;
  assert.ok(descriptor&&typeof descriptor==='object'&&!Array.isArray(descriptor));
  assert.equal(descriptor.recipeDigest,recognitionDigest(fixedRecipe));
  assert.equal(result.result.execution,null);assert.equal(result.result.planDigest,null);
  assert.equal(isIssuedRecognitionStaged(result.result,h.frame,'planned_obligation_view'),false,'no publication authority after the call');
  assert.equal(isIssuedRecognitionExtractionSource(h.source),false);
 }
});

test('wrong scope, unknown names, added work, spoofed witness, retired source and generic replay do not publish',async()=>{
 const extra=[fixture('Покажи сохранённые обязательства только «Неизвестный термин»'),fixture(text+' и переведи 100 рублей'),fixture(text,basis,{forged:true})];
 for(const h of extra){
  assert.equal((await coordinateRecognitionTurn(h.input,h.ports)).status,'blocked');assert.equal(h.counts.publish,0);
  assert.equal(h.counts.release,1);assert.equal(isIssuedRecognitionExtractionSource(h.source),false);
 }
 const stale=fixture(text,basis,{retireAtPublish:true});assert.equal((await coordinateRecognitionTurn(stale.input,stale.ports)).status,'blocked');
 assert.equal(stale.counts.publish,1);assert.equal(stale.counts.release,1);
 const committed=fixture(),first=await coordinateRecognitionTurn(committed.input,committed.ports);assert.equal(first.status,'committed');
 for(const marked of [true,false]){
  const scope={...basis};if(!marked)delete scope.plannedObligationView;
  const replay=fixture(text,scope,{oldResult:first.result});
  assert.deepEqual(await coordinateRecognitionTurn(replay.input,replay.ports),{status:'blocked',detail:'planned_obligation_replay_disabled'});
  assert.equal(replay.counts.publish,0);assert.equal(replay.counts.queries,0);
 }
 const alternatives:JsonObject[]=[{cashInspectionView:'cash_shortage_days'},{clarificationTargetDigest:'a'.repeat(64)},{plannedObligationView:'unknown'},{globalScope:'restricted'}];
 for(const bad of alternatives){
  const h=fixture(text,{...basis,...bad});assert.equal((await coordinateRecognitionTurn(h.input,h.ports)).status,'blocked');
  assert.equal(h.counts.claims,0);assert.equal(h.counts.queries,0);
 }
 const unsupported=fixture();assert.equal((await coordinateRecognitionTurn({...unsupported.input,deploymentScope:'staging'},unsupported.ports)).status,'blocked');
 assert.equal(unsupported.counts.claims,0);
});


test('C10 repeats the owned SELECT; equal edge IDs and revisions never substitute for the identical projected amount',async()=>{
 for(const amountChanges of [true,false]){
  const h=fixture(text,basis,{recheck:true,amountChanges});
  const result=await coordinateRecognitionTurn(h.input,h.ports);
  assert.equal(result.status,amountChanges?'blocked':'committed');
  assert.equal(h.counts.queries,4);assert.equal(h.counts.publish,1);assert.equal(h.counts.release,amountChanges?1:0);
  assert.equal(isIssuedRecognitionExtractionSource(h.source),false);
 }
});
