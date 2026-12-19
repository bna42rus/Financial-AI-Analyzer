import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import {candidateArchiveCalendarSupported,originalArchiveCalendarCase} from './recognition-public-10a-candidate-input.ts';
import {inspectArchiveCalendar} from './recognition-public-10a-archive-calendar.ts';
import {parsePublicCandidateArguments} from '../../../scripts/run-recognition-public-candidate.mjs';
test('archive clock supports only frozen family-3 standalone IDs and is never a CLI clock value',()=>{
 const sha='a'.repeat(40),argv=['--archived-calendar','--package','/tmp/approved.zip',sha,'--dataset=candidate-1','CAN-O03-01-1'];
 assert.deepEqual(parsePublicCandidateArguments(argv).rest,argv.slice(3));
 assert.equal(candidateArchiveCalendarSupported('CAN-O03-06-2'),true);
 for(const id of ['CAN-D03-01-1','CAN-O02-01-1','CAN-O03-07-1','CAN-O03-06-3','CAN-O03-06-1\n']){
  assert.equal(candidateArchiveCalendarSupported(id),false);
  assert.throws(()=>parsePublicCandidateArguments([...argv.slice(0,-1),id]),/USAGE/u);
 }
 assert.throws(()=>parsePublicCandidateArguments([...argv,'2026-12-17T09:00:00.000Z']),/USAGE/u);
});
test('structural copies cannot issue an archived clock even with plausible synthetic UUIDs and the exact clock',()=>{
 const actor='public-10a-'+randomUUID(),generation=randomUUID(),dataset='candidate-1' as const,id=randomUUID();
 const source={clock:'2026-12-17T12:00:00+03:00',caseId:'CAN-O03-01-1'};
 assert.equal(originalArchiveCalendarCase(source,dataset,'CAN-O03-01-1'),null);
 for(const foreign of [true,false]){
  const selectedScope={actor,generation,dataset,foreign,rows:11,sourceClock:source.clock,timezone:'Europe/Moscow'};
  assert.throws(()=>inspectArchiveCalendar({source,selectedScope,request:{actor,generation,dataset,id,caseId:source.caseId,
   sourceDigest:'0'.repeat(64)}}),/ARCHIVE_SCOPE_DENIED/u);
 }
});
