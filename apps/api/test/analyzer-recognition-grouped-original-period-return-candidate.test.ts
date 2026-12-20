import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {recognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {issueRecognitionExtractionSource,retireRecognitionExtractionSource} from '../src/analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerPeriodEdit,recognitionGroupedPeriodTarget} from '../src/analyzer-recognition-ledger-binding.ts';
import {recognitionDigest,recognitionWire} from '../src/analyzer-recognition-wire.ts';
import type {JsonObject} from '../src/analyzer-recognition-wire.ts';
import {bindDraftGroupedReturnSource,draftGroupedReturnVersion,inspectDraftGroupedReturn} from './recognition-grouped-original-period-return-candidate.ts';

const work=(n=65536)=>recognitionWorkBudget(1000,()=>0,n);
const basis:JsonObject={ownerId:'synthetic',chatId:'one',chatEpoch:'first',generation:'gen',accessRevision:'0',dataRevision:'0',erasureRevision:'0',
 globalRevision:0,globalScope:'unfiltered',globalSnapshotDigest:'a'.repeat(64),
 checkpointHead:'cda685e8-26c2-48c1-8c36-717bd3cffd36',checkpointMac:'f'.repeat(64),
 registryVersion:recognitionWire.registry.version!,registryHash:recognitionWire.registryHash,certificate:recognitionDigest(null),
 asOf:'2026-12-19T15:00:00.000Z',timezone:'Europe/Moscow'};
function issue(text:string,b:JsonObject=basis,entities:{name:string;id:string;role:string}[]=[]){
 const frame={requestId:'draft-return',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const result=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities},work());
 assert.equal(result.status,'issued');return result.source;
}

test('draft original-period return uses a closed whole role with no guessed dates or named arbitrary history',async()=>{
 for(const q of ['Вернись к исходному периоду','А теперь вернись к первоначальному периоду отчёта!',
  'Возвращайся к исходному периоду отчёта','Пересчитай за первоначальный период.','А теперь рассчитай заново за исходный период']){
  const source=issue(q),proof=bindDraftGroupedReturnSource(source,basis,work());assert.ok(proof,q);
  assert.equal(proof.version,draftGroupedReturnVersion);assert.match(q.slice(proof.period.start,proof.period.end),/исходн|первоначальн/u);
  assert.doesNotMatch(JSON.stringify(proof),/2026|total|amount|scope:/u);
  assert.equal(recognitionGroupedPeriodTarget(source,basis,work()),null,'not an active grouped edit target');
  const r=await bindRecognitionLedgerPeriodEdit(source,basis,async()=>assert.fail('the existing runtime may not consult an original-period return'),work());
  assert.equal(r.status,'unresolved');
 }
 for(const q of ['Вернись','Вернись к исходному отчёту','Вернись к отчёту t1','Заново посчитай старую сумму',
  'Вернись к предыдущему периоду','Пересчитай за прошлый период','Вернись к исходному периоду за сентябрь',
  'Вернись к исходному периоду или отчёту t1','Вернись к исходному периоду и к другому','Вернись к исходному периоду по Т-Банку',
  'Вернись к исходному периоду без возвратов','Вернись к исходному периоду; посчитай кредит','Вернись к «исходному периоду»',
  'Вернись к исходному периоду 87875022-bc80-46f8-b483-e1c502d23719'])assert.equal(bindDraftGroupedReturnSource(issue(q),basis,work()),null,q);
});

test('draft refuses foreign or retired evidence, missing checkpoint, overlays and uncertain mode before datastore lookup',async()=>{
 const q='Вернись к исходному периоду',source=issue(q);
 for(const b of [{...basis,checkpointHead:null,checkpointMac:null},{...basis,checkpointHead:'unverified'},
  {...basis,globalScope:'restricted'},{...basis,certificate:'f'.repeat(64)},{...basis,erasureRevision:'unknown'}]){
  assert.equal(bindDraftGroupedReturnSource(issue(q,b),b,work()),null);
 }
 assert.equal(bindDraftGroupedReturnSource(issue(q,basis,[{name:'периоду',id:'account-shadow',role:'account'}]),basis,work()),null);
 assert.equal(bindDraftGroupedReturnSource(source,{...basis,ownerId:'foreign'},work()),null);
 const refuse=async():Promise<never>=>assert.fail('the unsupported request must not read any database');
 const context={basis,within:refuse,readRecognitionExtraction:refuse,readExactLedgerCalendar:refuse};
 // The first guard rejects before any synthetic authority is needed.
 const unusedProvider=null as never;
 assert.equal(await inspectDraftGroupedReturn(structuredClone(source),context,new Uint8Array(32),unusedProvider,work()),null);
 retireRecognitionExtractionSource(source);
 assert.equal(await inspectDraftGroupedReturn(source,context,new Uint8Array(32),unusedProvider,work()),null);
});
