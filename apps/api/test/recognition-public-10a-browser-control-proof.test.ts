import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {exactBrowserControlDownload,verifiedSingleControlProjection} from './recognition-public-10a-browser-control-proof.ts';
import {parseAnalyzerDiagnostics} from '../../admin/src/analyzer-diagnostics.ts';

const release='a'.repeat(64),bucket='2026-01-03T11:00:00.000Z';
const reply=()=>({
 version:'cashneuro-analyzer-diagnostics/1',generatedAt:'2026-01-03T11:30:00Z',from:'2025-12-27T11:30:00Z',through:'2026-01-03T11:30:00Z',
 errorsOnly:false,sampleLimited:false,omitted:0,
 summary:{requests:1,errors:0,completed:1,limited:0,calls:0,unknown:0,paid_atoms:'0',held_atoms:'0',timing_samples:0,
   avg_server_ms:null,pending:0,dispatching:0,cancelled:0,unrelated:0,recovered:0,p50_server_ms:null,p95_server_ms:null},
 records:[{bucket,release,status:'completed',route:'server',cause:null,code:null,server_ms:null,calls:0,unknown:0,paid_atoms:'0',
   held_atoms:'0',models:[],dispatching:0}],routeCounts:{server:1},
 monetary:{calls:0,paid_atoms:'0',held_atoms:'0',detached_calls:0,detached_paid_atoms:'0',detached_held_atoms:'0',
   outstanding_unknown:0,outstanding_active:0,outstanding_held_atoms:'0'},
});
test('single control proof accepts only the expected minute-decoupled bucket and exact downloadable bytes',()=>{
 const oracle=reply(),download=Buffer.from(JSON.stringify(parseAnalyzerDiagnostics(oracle),null,2));
 assert.ok(verifiedSingleControlProjection(oracle,1,release,bucket));
 assert.ok(verifiedSingleControlProjection({...oracle,records:[{...oracle.records[0],release:null}]},1,null,bucket));
 assert.ok(exactBrowserControlDownload(oracle,download,1,release,bucket));
 assert.equal(exactBrowserControlDownload(oracle,Buffer.concat([download,Buffer.from(' ')]),1,release,bucket),false);
 assert.equal(verifiedSingleControlProjection(oracle,1,release,'2026-01-03T12:00:00Z'),null);
 assert.equal(verifiedSingleControlProjection(oracle,1,'b'.repeat(64),bucket),null);
 assert.equal(verifiedSingleControlProjection(oracle,0,release),null);
});
test('projection and download prohibit extra private fields and unsupported legitimate-looking receipts',()=>{
 for(const bad of [
  {...reply(),raw:'synthetic only'},
  {...reply(),monetary:{...reply().monetary,held_atoms:'1'}},
  {...reply(),summary:{...reply().summary,avg_server_ms:0,timing_samples:1}},
  {...reply(),records:[{...reply().records[0],chatId:'synthetic only'}]},
  {...reply(),records:[{...reply().records[0],route:'primary'}]},
  {...reply(),records:[{...reply().records[0],cause:'invalid_wire'}]},
  {...reply(),records:[{...reply().records[0],models:['private-unregistered-label']}]},
 ])assert.equal(verifiedSingleControlProjection(bad,1,release,bucket),null);
});

test('recorded view is a safe journal label but cannot satisfy an exact calculation proof',()=>{
 const oracle=reply(),recorded={...oracle.records[0],status:'recorded_view',route:null};
 const input={...oracle,records:[{...recorded,privatePayload:'never exported'}]};
 const parsed=parseAnalyzerDiagnostics(input);
 assert.equal(parsed?.records[0]?.status,'recorded_view');
 assert.equal(JSON.stringify(parsed).includes('never exported'),false);
 assert.equal(verifiedSingleControlProjection({...oracle,records:[recorded]},1,release,bucket),null);
 for(const wrong of [{server_ms:0},{route:'server'},{calls:1},{held_atoms:'1'},{code:'OTHER'},{models:['other']}])
   assert.equal(parseAnalyzerDiagnostics({...oracle,records:[{...recorded,...wrong}]})?.records[0]?.status,'unknown');
});
