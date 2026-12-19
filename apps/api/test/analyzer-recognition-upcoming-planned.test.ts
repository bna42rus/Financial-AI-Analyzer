import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { recognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { parseAcceptanceFixture } from '../../../scripts/analyzer-acceptance-fixture.ts';
import { issueRecognitionExtractionSource, retireRecognitionExtractionSource } from '../src/analyzer-recognition-extraction-source.ts';
import { bindRecognitionUpcomingPlannedSource,readRecognitionUpcomingPlannedLocked,upcomingCivilWindow } from '../src/analyzer-recognition-upcoming-planned.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonObject } from '../src/analyzer-recognition-wire.ts';

const budget=()=>recognitionWorkBudget(1000,()=>0,65536);
const scope={ownerId:'n39-test-fixture',chatId:'00000000-0000-4000-8000-000000000001',chatEpoch:'00000000-0000-4000-8000-000000000002',
 generation:'00000000-0000-4000-8000-000000000003'};
const basis:JsonObject={...scope,globalScope:'unfiltered',globalRevision:0,globalSnapshotDigest:'b'.repeat(64),checkpointHead:null,checkpointMac:null,
 asOf:'2024-02-26T22:23:00.000Z',timezone:'Europe/Moscow'};
function issue(text:string,b:JsonObject=basis){
 const frame={requestId:'approved-upcoming-local-source',sourceDigest:recognitionDigest(text),basisDigest:recognitionDigest(b)};
 const r=issueRecognitionExtractionSource(frame,text,{basisDigest:frame.basisDigest,complete:true,entities:[]},budget());assert.equal(r.status,'issued');
 return r.source;
}
const bind=(text:string,b:JsonObject=basis)=>bindRecognitionUpcomingPlannedSource(issue(text,b),b,budget());

test('the eight unchanged original N39 and A13-08 turns prove the exact saved-outgoing window and refuse zero days',()=>{
 const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-isolated-upcoming-payments.json',import.meta.url));
 assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),'eec3fabc8d91ec9ef92615b09b907702a7a6d6ee');
 const scenarios=parseAcceptanceFixture(bytes.toString('utf8')).scenarios;
 assert.equal(scenarios.length,8);
 for(const scenario of scenarios){
  const turn=scenario.turns[0]!,r=bind(turn.text);
  const old=turn.checks.find(c=>c.id==='days')?.value;
  if(turn.status==='ambiguous'){assert.deepEqual(r,{status:'unavailable',reason:'horizon_outside_domain'});continue;}
  assert.equal(r.status,'proved');
  assert.equal(r.proof.scope,scenario.links.includes('A13-08')?'mandatory_outgoing':'all_outgoing');
  assert.equal(r.proof.days,Number(/^Ближайшие (\d+) календарных/u.exec(String(old))?.[1]));
  const h=r.proof.horizon;
  if(h.kind==='numeric_days')assert.match(turn.text.slice(h.span.start,h.span.end),/^\d+ (?:день|дня|дней)$/u);
  else if(h.kind==='two_weeks')assert.equal(turn.text.slice(h.span.start,h.span.end),'две недели');
  else assert.equal(h.kind,'approved_default');
 }
});

test('same closed grammar rejects contradictory horizon, bank filter, commands, transformed amounts and detached context',()=>{
 const request='Покажи предстоящие платежи на ближайшие 14 дней';
 for(const text of [
  'Какие выплаты предстоят через две недели на 14 дней','Какие выплаты предстоят через две недели на 90 дней',
  request.replace('14','014'),request.replace('14','１４'),request.replace('14','−14'),request.replace('14','1,4'),
  request.replace('14','14/7'),request.replace('14','14–20'),request+' с этого счета',request+' и оплати их',
  request+'; создай напоминание',request+' без аренды',request+' во вторник',request+'?!','«'+request+'»',
 ])assert.deepEqual(bind(text),{status:'unavailable',reason:'source_unproved'},text);
 for(const days of [0,91,99,999])assert.deepEqual(bind(request.replace('14',String(days))),{status:'unavailable',reason:'horizon_outside_domain'});
 for(const days of [1,90])assert.equal(bind(request.replace('14',String(days))).status,'proved');
 assert.equal(bind(request,{...basis,globalScope:'restricted'}).status,'unavailable');
 assert.equal(bind(request,{...basis,checkpointHead:scope.chatId}).status,'unavailable');
});

test('civil horizon includes today, including leap day and clock changes; it is not N times 24 local hours',()=>{
 assert.deepEqual(upcomingCivilWindow('2024-02-26T22:23:00.000Z','Europe/Moscow',14),{from:'2024-02-27',through:'2024-03-11'});
 assert.deepEqual(upcomingCivilWindow('2024-03-10T07:01:00.000Z','America/New_York',1),{from:'2024-03-10',through:'2024-03-10'});
 assert.deepEqual(upcomingCivilWindow('2024-03-10T07:01:00.000Z','America/New_York',90),{from:'2024-03-10',through:'2024-06-07'});
 assert.deepEqual(upcomingCivilWindow('2026-12-31T23:59:00.000Z','Pacific/Kiritimati',2),{from:'2027-01-01',through:'2027-01-02'});
 for(const days of [0,91,1.5,NaN])assert.equal(upcomingCivilWindow('2024-03-10T07:01:00.000Z','America/New_York',days),null);
 assert.equal(upcomingCivilWindow('2024-03-10','America/New_York',1),null);
 assert.equal(upcomingCivilWindow('2024-03-10T07:01:00.000Z','Unknown/Timezone',1),null);
 assert.equal(upcomingCivilWindow('9999-12-31T07:01:00.000Z','Etc/UTC',2),null);
});

test('forged or retired source and substituted basis cannot reach data',async()=>{
 const source=issue('Покажи предстоящие платежи'),r=bindRecognitionUpcomingPlannedSource(source,basis,budget());assert.equal(r.status,'proved');
 const deny=new Proxy({}, {get(){throw Error('UNEXPECTED_DATABASE');}}) as PoolClient;
 assert.equal((await readRecognitionUpcomingPlannedLocked(deny,scope,structuredClone(r.proof),source,basis,budget())).status,'unavailable');
 assert.equal((await readRecognitionUpcomingPlannedLocked(deny,scope,r.proof,source,{...basis,dataRevision:'22'},budget())).status,'unavailable');
 retireRecognitionExtractionSource(source);
 assert.equal((await readRecognitionUpcomingPlannedLocked(deny,scope,r.proof,source,basis,budget())).status,'unavailable');
});
