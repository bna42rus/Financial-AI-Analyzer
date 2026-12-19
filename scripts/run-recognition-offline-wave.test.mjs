import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./run-recognition-offline-wave.sh',import.meta.url));
const call=(...args)=>spawnSync('/bin/bash',[script,...args],{encoding:'utf8'});
test('offline launcher parses and documents fixed profiles',()=>{
  assert.equal(spawnSync('/bin/bash',['-n',script]).status,0);
  const help=call('--help');
  assert.equal(help.status,0); assert.match(help.stdout,/erasure-rows/u); assert.match(help.stdout,/browser-mobile/u); assert.match(help.stdout,/purchase-browser/u);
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
    [['--suite','erasure-rows','--suite','recognition-http'],/Duplicate option/u],
  ]) {
    const run=call(...args); assert.equal(run.status,2); assert.match(run.stderr,expected); assert.doesNotMatch(run.stdout,/Report:/u);
  }
});
