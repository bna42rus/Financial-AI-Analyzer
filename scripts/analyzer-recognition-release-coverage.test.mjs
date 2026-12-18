import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginCoverage,coverageLanes,declaredRecognitionVariants,recordDeliveredCoverage} from './analyzer-recognition-release-accounting.ts';
import {safeFailureContext,suiteVerdict} from './analyzer-recognition-release-coverage.mjs';

test('uses pinned endpoint/variant selectors, not a count of the model projection or unit fixtures',()=>{
 const rows=declaredRecognitionVariants(),deposit=rows.filter(r=>r.owner==='deposit'),inventory=beginCoverage().finish();
 assert.ok(deposit.some(r=>r.variant==='registered'));
 assert.ok(rows.some(r=>r.key==='exec:compute:report:sum'&&r.variant===null&&!r.internal));
 assert.equal(inventory.registered.calculatorVariants,64);
 assert.equal(inventory.visible.local.exact.length,0);
 assert.equal(inventory.visible.local.notObservedExactVisible.length,inventory.registered.publicSignaturesAndVariants);
});
test('compile, partial and parser-only cannot promote local exact; no source or fact values in output',()=>{
 const rows=declaredRecognitionVariants(),bin=coverageLanes(rows);
 const dep=rows.find(r=>r.owner==='deposit'&&r.variant==='registered');
 const key='exec:compute:report:sum';
 bin.note('local',key,null,'partial');bin.note('local',key,null,'partial');
 bin.note('synthetic_parser',key,null,'exact');bin.note('local',dep.key,dep.variant,'exact');
 const report=bin.summary();
 assert.deepEqual(report.local.exact,[{key:dep.key,variant:'registered'}]);
 assert.deepEqual(report.local.compiled.length,2);
 assert.deepEqual(report.synthetic_parser.exact,[{key,variant:null}]);
 assert.ok(report.local.notObservedExactVisible.some(r=>r.key===key));
 assert.throws(()=>bin.note('local','private prompt',null,'exact'),/INVALID/u);
 assert.throws(()=>bin.note('local',dep.key,'made-up alias','exact'),/INVALID/u);
 assert.throws(()=>bin.note('arbitrary-source',key,null,'exact'),/INVALID/u);
 assert.ok(!JSON.stringify(report).includes('private prompt'));
});
test('a pasted plan or a copied stage cannot create run evidence',()=>{
 const b=beginCoverage();
 try{assert.throws(()=>recordDeliveredCoverage('local',[{stage:'compiled_plan'}],{}),/INVALID/u);}
 finally{assert.equal(b.finish().visible.local.compiled.length,0);}
});
test('empty, skipped, todo, cancelled, or failing test suites never support evidence',()=>{
 const counts={tests:1,passed:1,failed:0,skipped:0,todo:0,cancelled:0};
 assert.ok(suiteVerdict({success:true,counts}));
 assert.ok(!suiteVerdict({success:true,counts:{...counts,tests:0,passed:0}}));
 for(const field of ['skipped','todo','cancelled','failed'])assert.ok(!suiteVerdict({success:true,counts:{...counts,[field]:1}}));
 assert.ok(!suiteVerdict({success:false,counts}));
});

test('failure diagnostics whitelist public relative test locations; never log failed inputs or arbitrary error text',()=>{
 const file='/temporary/checkout/apps/api/test/analyzer-recognition-wire.test.ts';
 const data=safeFailureContext('local_modules',{counts:{tests:1,failed:1,extra:'private'}},[
  {file,line:31,name:'private question',message:'private reply'}, {file:'/secret',line:9},
  {file:'/private.txt',line:3},{file,line:'private line'}],[file,'/private.txt']);
 assert.deepEqual(data.publicTestLocations,['analyzer-recognition-wire.test.ts:31']);
 assert.deepEqual(data.counts,{tests:1,passed:null,failed:1,skipped:null,todo:null,cancelled:null});
 assert.ok(!JSON.stringify(data).includes('private')&&!JSON.stringify(data).includes('checkout'));
});

test('source-mapped declarations replace a transpiler location without exposing titles or payloads',()=>{
 const file='/temporary/checkout/apps/api/test/analyzer-recognition-wire.test.ts';
 const unknown={file,line:7,name:'user-generated question'};
 const known={file,line:8,name:'committed assertion title'};
 const data=safeFailureContext('authenticated_http_pg',{counts:{tests:2,failed:2}},[unknown,known],[file],
   new Map([[file,new Map([['committed assertion title',137]])]]));
 assert.deepEqual(data.publicTestLocations,['analyzer-recognition-wire.test.ts:137','analyzer-recognition-wire.test.ts:7']);
 assert.ok(!JSON.stringify(data).includes('question')&&!JSON.stringify(data).includes('title'));
});
