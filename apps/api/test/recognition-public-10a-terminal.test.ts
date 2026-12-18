import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { grade10ATerminal,grade10AExplicitPresentation } from './recognition-public-10a-terminal.ts';
import { recognitionPublicationVersion } from '../src/analyzer-recognition-publication.ts';
import { recognitionCheckpointVersion } from '../src/analyzer-recognition-read-contract.ts';
import { recognitionDigest } from '../src/analyzer-recognition-wire.ts';
import type { JsonValue } from '../src/analyzer-recognition-wire.ts';

const yes={status:'completed',checks:[]};
const hex='3'.repeat(64), requestId='protected-fixture';
const make=(status:'ok'|'partial'|'unavailable'|'planless',answerExtra:Record<string,unknown>={})=>{
 const planDigest=status==='planless'?null:hex;
 const quality={ok:'exact',partial:'partial',unavailable:'unavailable',planless:'unavailable'}[status];
 const output={status,outputs:[{key:'report.total',fact:{quality}}]};
 const execution=planDigest?{status,outputs:[output]}:undefined;
 const outcomes=planDigest?[{status:'semantic_ready'}]:[{status:'unavailable'}];
 const body={id:requestId,answer:{mode:['ok','partial'].includes(status)?'deterministic':'unavailable',text:'Approved test answer.',...answerExtra},
   result:{planDigest,status,version:recognitionCheckpointVersion,historical:false,replayed:false,understandingCalls:0}};
 const publication={requestId,version:recognitionPublicationVersion,planDigest,sourceDigest:hex,basisDigest:hex,
  resultDigest:recognitionDigest({reply:body,staged:{outcomes,execution:execution??null,planDigest}} as JsonValue)};
 const stageJournal={publication,outcomes,requestState:'completed',observedLane:'local',observedCallReceipts:0,observedReservations:0};
 return {execution,stageJournal,visibleResponse:{body,httpStatus:200}};
};
test('old completed is not satisfied by committed partial, unavailable or planless response',()=>{
 assert.deepEqual(grade10ATerminal(yes,make('partial'),true),{status:'NEEDS_REVIEW',reason:'PARTIAL_DIFFERS_FROM_COMPLETED'});
 for(const status of ['unavailable','planless'] as const)
  assert.deepEqual(grade10ATerminal(yes,make(status),false),{status:'FAIL',reason:'NO_EXECUTED_RESULT_FOR_COMPLETED'});
});
test('positive terminal equivalence requires matched exact visible facts and a proven direct graph',()=>{
 assert.deepEqual(grade10ATerminal(yes,make('ok'),true),{status:'PASS',reason:'SAME_COMPLETE_RESULT'});
 assert.equal(grade10ATerminal(yes,make('ok'),false).status,'NEEDS_REVIEW');
 assert.equal(grade10ATerminal({status:'waiting',checks:[]},make('ok'),true).status,'FAIL');
 assert.equal(grade10ATerminal({status:'ambiguous',checks:[]},make('planless'),false).status,'NEEDS_REVIEW');
});
test('changed or missing persistence, replay, and synthetic parser cannot attest a terminal label',()=>{
 assert.equal(grade10ATerminal(yes,{},true).status,'NOT_RUN');
 const x=make('ok');x.visibleResponse.body.result.replayed=true;
 assert.equal(grade10ATerminal(yes,x,true).status,'NOT_RUN');
 const y=make('ok');y.visibleResponse.body.result.historical=true;
 assert.equal(grade10ATerminal(yes,y,true).status,'NOT_RUN');
 const z=make('ok');z.stageJournal.observedLane='synthetic_parser';
 assert.equal(grade10ATerminal(yes,z,true).status,'NOT_RUN');
 assert.equal(grade10ATerminal(yes,{...make('ok'),execution:undefined},true).status,'NOT_RUN');
});
test('explicit old presentation mismatch fails, but a matching field cannot pass full presentation',()=>{
 const presentation={...yes,checks:[{path:'answer.presentation.format',op:'eq',value:'table'}]};
 assert.equal(grade10AExplicitPresentation(presentation,make('partial')),'FAIL');
 assert.equal(grade10AExplicitPresentation(presentation,make('partial',{presentation:{format:'table'}})),'NOT_RUN');
 const chart={...yes,checks:[{path:'answer.result.chart',op:'eq',value:'bar'}]};
 assert.equal(grade10AExplicitPresentation(chart,make('ok',{result:{chart:'line'}})),'FAIL');
 assert.equal(grade10AExplicitPresentation(chart,{}),'NOT_RUN');
 assert.equal(grade10AExplicitPresentation(yes,make('ok')),'NOT_RUN');
});
