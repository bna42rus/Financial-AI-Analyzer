import {strict as assert} from 'node:assert';
import test from 'node:test';
import {recognitionCheckpointVersion} from '../src/analyzer-recognition-read-contract.ts';
import {decodeRecognitionSectionReportLabel,sectionReportLabelVersion} from '../src/analyzer-recognition-section-report-label.ts';

test('named return accepts only one data-free exact current report label shape',()=>{
 const origin={version:recognitionCheckpointVersion,head:'06f1d2b7-5859-4efe-a1db-8f02ee5d507c',mac:'b'.repeat(64)} as const;
 const author='45d5ad08-b789-4bdb-b5e6-d686ff05418c';
 const raw={version:sectionReportLabelVersion,label:'t1',authorizedBy:author,origin,originPlanDigest:'a'.repeat(64)};
 const decoded=decodeRecognitionSectionReportLabel(raw,author,origin);
 assert.deepEqual(decoded,raw);assert.ok(Object.isFrozen(decoded)&&Object.isFrozen(decoded?.origin));
 for(const bad of [{...raw,label:'t2'}, {...raw,authorizedBy:origin.head}, {...raw,amountMinor:'1020000'},
  {...raw,origin:{...origin,mac:'c'.repeat(64)}},{...raw,origin:{...origin,ledger:[]}},
  {...raw,originPlanDigest:'old-plan'},{...raw,version:'cashneuro-recognition-section-report-label/2'}]){
  assert.equal(decodeRecognitionSectionReportLabel(bad,author,origin),null);
 }
 assert.equal(decodeRecognitionSectionReportLabel(raw,origin.head,origin),null);
});
