import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import reporter,{literalRecognitionHttpTestInventory,literalRecognitionHttpTestNames,recognitionHttpShardManifest,selectRecognitionHttpCases,verifyRecognitionHttpShardReport} from './recognition-offline-wave-shards.mjs';
const script=fileURLToPath(new URL('./run-recognition-offline-wave.sh',import.meta.url));
const call=(...args)=>spawnSync('/bin/bash',[script,...args],{encoding:'utf8'});
test('offline launcher parses and documents fixed profiles',()=>{
  assert.equal(spawnSync('/bin/bash',['-n',script]).status,0);
  const help=call('--help');
  assert.equal(help.status,0); assert.match(help.stdout,/erasure-rows/u); assert.match(help.stdout,/browser-mobile/u); assert.match(help.stdout,/purchase-browser/u); assert.match(help.stdout,/synthetic-candidate-trial/u); assert.match(help.stdout,/--shard 1\|2\|3\|4/u);
});
test('restore, external URL injection, arbitrary commands and missing vetted inputs are never launched',()=>{
  for(const [args,expected] of [
    [['--suite','pre-erasure-restore'],/restore profiles are unsupported/u],
    [['--suite','backup-restore'],/restore profiles are unsupported/u],
    [['--database-url','postgresql://example.invalid/anything'],/Unknown option/u],
    [['--','curl'],/Unknown option/u],
    [['--suite','erasure-rows','--port','127.0.0.1:56401'],/distinct local port/u],
    [['--suite','erasure-rows','--pg-bin','relative','--port','56401'],/vetted absolute directory/u],
    [['--suite','browser-desktop','--pg-bin','/tmp','--port','56401'],/vetted Chromium/u],
    [['--suite','erasure-rows','--pg-bin','/tmp','--port','56401','--chromium','/some/chromium'],/only available for browser suites/u],
    [['--suite','purchase-browser','--pg-bin','/tmp','--port','56401'],/vetted Chromium/u],
    [['--suite','purchase-browser','--pg-bin','/tmp','--port','56401','--chromium','/bin/bash','--public-archive','/tmp/fake.zip'],/does not use a 10A archive/u],
    [['--suite','browser-desktop','--pg-bin','/tmp','--port','56401','--chromium','/bin/bash'],/approved absolute 10A archive/u],
    [['--suite','synthetic-candidate-trial','--pg-bin','/tmp','--port','56401'],/full lowercase --candidate-sha/u],
    [['--suite','synthetic-candidate-trial','--pg-bin','/tmp','--port','56401','--candidate-sha','a'.repeat(40)],/approved absolute 10A archive/u],
    [['--suite','synthetic-candidate-trial','--pg-bin','/tmp','--port','56401','--candidate-sha','a'.repeat(40),'--public-archive','https://example.test/a.zip'],/approved absolute 10A archive/u],
    [['--suite','synthetic-candidate-trial','--pg-bin','/tmp','--port','56401','--candidate-sha','a'.repeat(40),'--public-archive',script,'--chromium','/bin/bash'],/does not accept a browser executable/u],
    [['--suite','synthetic-candidate-trial','--pg-bin','/tmp','--port','56401','--approve'],/Unknown option/u],
    [['--suite','erasure-rows','--pg-bin','/tmp','--port','56401','--candidate-sha','a'.repeat(40)],/only available for synthetic-candidate-trial/u],
    [['--suite','erasure-rows','--suite','recognition-http'],/Duplicate option/u],
    [['--suite','recognition-http','--shard','1','--shard','2'],/Duplicate option/u],
    [['--suite','recognition-http','--shard'],/Missing option value/u],
    [['--suite','recognition-http','--shard','0'],/fixed HTTP shard/u],
    [['--suite','recognition-http','--shard','5'],/fixed HTTP shard/u],
    [['--suite','recognition-http','--shard','1; sleep 2'],/fixed HTTP shard/u],
    [['--suite','recognition-http','--name-pattern','a.*'],/Unknown option/u],
    [['--suite','recognition-http','--restore-path','/tmp/restore'],/Unknown option/u],
    [['--suite','erasure-rows','--shard','1'],/only available for recognition-http/u],
    [['--suite','recognition-http','--shard','1','--pg-bin','/tmp','--port','56401','--public-archive','/tmp/a.zip'],/only available for browser suites/u],
  ]) {
    const run=call(...args); assert.equal(run.status,2); assert.match(run.stderr,expected); assert.doesNotMatch(run.stdout,/Report:/u);
  }
});

const mainSource=()=>readFileSync(new URL('../apps/api/test/analyzer-recognition-http-postgres.test.ts',import.meta.url),'utf8');

test('all four HTTP shards partition the exact literal inventory, with title-safe regex and no fixed corpus count',async()=>{
  const inventory=await literalRecognitionHttpTestNames(mainSource());
  const profiles=['1','2','3','4'].map(id=>selectRecognitionHttpCases(inventory,id));
  assert.deepEqual(profiles.flatMap(p=>p.selection),inventory);
  const sizes=profiles.map(p=>p.selection.length);
  assert.ok(Math.max(...sizes)-Math.min(...sizes)<=1);
  for(const p of profiles){
    const matcher=new RegExp(p.pattern,'u');
    assert.deepEqual(inventory.filter(n=>matcher.test(n)),p.selection);
    assert.ok(!matcher.test(p.selection[0]+'\n'));
  }
  const {pattern}=selectRecognitionHttpCases(['sum (2 + 3)? [RUB].*','b','c','d','e'],'1');
  assert.match('sum (2 + 3)? [RUB].*',new RegExp(pattern,'u'));
  assert.doesNotMatch('sum (2 + 3)? R.*',new RegExp(pattern,'u'));
});

test('syntax inventory rejects duplicate, dynamic, nested, ambiguous or missing declarations before starting PostgreSQL',async()=>{
  const prefix="import {test} from 'node:test';\n";
  const base=prefix+"test('a',()=>{});test('b',()=>{});test('c',()=>{});test('d',()=>{});";
  assert.deepEqual(await literalRecognitionHttpTestNames(base),['a','b','c','d']);
  assert.deepEqual(await literalRecognitionHttpTestNames(base.replace('{test}','{test,type TestContext}')),['a','b','c','d']);
  const grouped=prefix.replace('{test}','{test,describe}')+
    "describe('suite',{concurrency:false},()=>{test('a',()=>{});test('b',()=>{});});test('c',()=>{});test('d',()=>{});";
  assert.deepEqual(await literalRecognitionHttpTestNames(grouped),['suite a','suite b','c','d']);
  for(const s of [grouped.replace('concurrency:false','concurrency:true'),
     grouped.replace("describe('suite'", "describe('a'"),
     grouped.replace("test('a',()=>{})","describe('nested',{concurrency:false},()=>{test('a',()=>{})})"),
     grouped.replace("test('c',()=>{})","test('suite a',()=>{})"),
     grouped.replace("test('d',()=>{})","test('a',()=>{})"),
     prefix,base.replace('{test}','{test,TestContext}'),base.replace('{test}','{test,type Assertion}'),
     base.replace('{test}','{test,type TestContext as Alias}'),base.replace('{test}','{type test,type TestContext}'),
     base+"test('a',()=>{});",base+"test(`computed ${Date.now()}`,()=>{});",base+"test.skip('x',()=>{});",
     base+"test('outer',t=>t.test('inner',()=>{}));",base+"const wrapped=test; wrapped('extra',()=>{});",
     base+"import('node:test');",base.replace('{test}','{test,describe}'),base+"test('dangling', (=>" ])
    await assert.rejects(literalRecognitionHttpTestNames(s),/RECOGNITION_HTTP_SHARD_INVENTORY_INVALID/u);
});

test('case manifest does not turn a file pseudo-pass, partial pass, or mismatched source into exact evidence',()=>{
  const source=Buffer.from('synthetic unit source'),inventory=['alpha','beta','gamma','delta','epsilon','zeta','eta','theta'];
  const expected=recognitionHttpShardManifest(source,inventory,'1').manifest;
  const {cases}=expected;
  const caseEvent=name=>({name,title:name,suite:null,nesting:0,fixture:true,passed:true});
  const summary={success:true,counts:{tests:2,passed:2,failed:0,skipped:0,todo:0,cancelled:0,suites:0}};
  const report={outcomes:cases.map(caseEvent),suiteOutcomes:[],summary};
  assert.equal(verifyRecognitionHttpShardReport(structuredClone(expected),report,expected),2);
  for(const output of [
    {...report,outcomes:[caseEvent('test/analyzer-recognition-http-postgres.test.ts')]},
    {...report,outcomes:[caseEvent('alpha'),caseEvent('alpha')]},
    {...report,outcomes:[caseEvent('alpha'),{...caseEvent('beta'),fixture:false}]},
    {...report,outcomes:[caseEvent('alpha'),{...caseEvent('beta'),passed:false}]},
    {...report,outcomes:[caseEvent('alpha'),{...caseEvent('beta'),nesting:1}]},
    {...report,summary:{...summary,counts:{...summary.counts,skipped:1}}},
    {...report,summary:null},
  ])assert.throws(()=>verifyRecognitionHttpShardReport(structuredClone(expected),output,expected),/RECOGNITION_HTTP_SHARD_EVIDENCE_INVALID/u);
  const changed=recognitionHttpShardManifest(Buffer.from('changed source'),inventory,'1').manifest;
  assert.throws(()=>verifyRecognitionHttpShardReport(changed,report,expected),/RECOGNITION_HTTP_SHARD_EVIDENCE_INVALID/u);
  const other=recognitionHttpShardManifest(source,inventory,'2').manifest;
  const coherentWrongShard={...report,outcomes:other.cases.map(caseEvent)};
  assert.equal(verifyRecognitionHttpShardReport(other,coherentWrongShard,other),2);
  assert.throws(()=>verifyRecognitionHttpShardReport(other,coherentWrongShard,expected),/RECOGNITION_HTTP_SHARD_EVIDENCE_INVALID/u);
});

test('serial-suite evidence binds full title, nesting, fixture and suite completion',async()=>{
 const source="import {test,describe} from 'node:test';describe('suite',{concurrency:false},()=>{test('a',()=>{});test('b',()=>{});test('c',()=>{});test('d',()=>{});});";
 const inventory=await literalRecognitionHttpTestInventory(source);
 const expected=recognitionHttpShardManifest(Buffer.from(source),inventory,'1').manifest;
 const summary={success:true,counts:{tests:1,passed:1,failed:0,skipped:0,todo:0,cancelled:0,suites:1}};
 const [c]=expected.caseDetails,fixture=fileURLToPath(new URL('../apps/api/test/analyzer-recognition-http-postgres.test.ts',import.meta.url));
 const events=[
  {type:'test:pass',data:{name:c.title,nesting:1,file:fixture,details:{type:'test',classname:c.suite}}},
  {type:'test:pass',data:{name:c.suite,nesting:0,file:fixture,details:{type:'suite'}}},
  {type:'test:summary',data:summary}];
 let output='';for await(const part of reporter(events))output+=part;
 const report=JSON.parse(output);
 assert.equal(verifyRecognitionHttpShardReport(expected,report,expected),1);
 for(const changed of [{...report,suiteOutcomes:[]},{...report,outcomes:[{...report.outcomes[0],suite:'other'}]},
   {...report,outcomes:[{...report.outcomes[0],nesting:0}]},{...report,suiteOutcomes:[{...report.suiteOutcomes[0],passed:false}]}])
   assert.throws(()=>verifyRecognitionHttpShardReport(expected,changed,expected),/RECOGNITION_HTTP_SHARD_EVIDENCE_INVALID/u);
});
