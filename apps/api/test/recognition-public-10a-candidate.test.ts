import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {candidateDiagnosticSupported,selectedPublicCandidates} from './recognition-public-10a-candidate-input.ts';
import {parsePublicCandidateArguments} from '../../../scripts/run-recognition-public-candidate.mjs';
test('only fixed single-turn public diagnostic excerpts cannot be relabelled to alternate dataset',()=>{
 assert.equal(candidateDiagnosticSupported('CAN-O01-02-1'),true);
 for(const id of ['CAN-D01-02-1','CAN-O01-02-3','CAN-O03-01-1','CAN-O10-01-1','open-unknown'])assert.equal(candidateDiagnosticSupported(id),false);
 const rows=[{id:'CAN-O01-02-1',dataset:'candidate-1' as const,family:1,turns:['frozen'],lane:'LOCAL_HTTP_DIAGNOSTIC_ONLY'},
  {id:'CAN-O01-02-2',dataset:'candidate-2' as const,family:1,turns:['frozen'],lane:'LOCAL_HTTP_DIAGNOSTIC_ONLY'}];
 const input={datasets:{} as Parameters<typeof selectedPublicCandidates>[0]['datasets'],cases:rows,factSources:{}};
 assert.deepEqual(selectedPublicCandidates(input,'candidate-1',['CAN-O01-02-1']),[rows[0]]);
 for(const ids of [['CAN-O01-02-2'],['CAN-O01-02-1','CAN-O01-02-1'],['CAN-O10-01-1'],[]])
   assert.throws(()=>selectedPublicCandidates(input,'candidate-1',ids),/INPUT_CHANGED/u);
});
test('candidate operator does not accept a URL, relative archive, more than seven rows, clock, output or extra commands',()=>{
 const sha='a'.repeat(40),ok=['--observe','--package','/tmp/approved.zip',sha,'--dataset=candidate-1','CAN-O01-02-1'];
 assert.deepEqual(parsePublicCandidateArguments(ok)?.rest,ok.slice(3));
 for(const argv of [[...ok,'--clock=2026-12-17T09:00:00Z'],[...ok,'CAN-O01-02-1'],ok.map(a=>a.replace('/tmp/approved.zip','./relative.zip')),
  ok.map(a=>a.replace('/tmp/approved.zip','https://invalid.test/archive.zip')),ok.map(a=>a.replace('candidate-1','credit_ledger')),
  ok.map(a=>a.replace('CAN-O01-02-1','CAN-D01-02-1')),['--inventory','--package','/tmp/approved.zip','--emit-expectations']])
   assert.throws(()=>parsePublicCandidateArguments(argv),/USAGE/u);
});
