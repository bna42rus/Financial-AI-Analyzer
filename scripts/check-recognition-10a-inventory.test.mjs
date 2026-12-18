import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {check10AIndex,compare10ADeclarationRows} from './check-recognition-10a-inventory.mjs';

test('same length and same keys cannot hide an owner or variant substitution',()=>{
 const expected=[{key:'a',owner:'x',variant:'registered'},{key:'b',owner:'y',variant:null}];
 const changed=[{...expected[0],variant:'sibling'},{...expected[1],owner:'z'}];
 assert.equal(compare10ADeclarationRows(expected,changed).missing.length,2);
 assert.equal(compare10ADeclarationRows(expected,changed).extra.length,2);
 assert.deepEqual(compare10ADeclarationRows(expected,[...expected].reverse()),{expected:2,current:2,missing:[],extra:[]});
 assert.throws(()=>compare10ADeclarationRows(expected,[expected[0],expected[0]]),/DUPLICATE/u);
});
test('never substitutes an arbitrary JSON with copied labels for the exact public package',()=>{
 const dir=mkdtempSync(join(tmpdir(),'cn-index-'));
 try{
  const path=join(dir,'coverage-index.json');
  writeFileSync(path,JSON.stringify({version:'cashneuro-acceptance-coverage/1',signatureRows:[]}));
  assert.throws(()=>check10AIndex(path),/HASH_MISMATCH/u);
  assert.throws(()=>check10AIndex(join(dir,'private.json')),/PUBLIC_10A_COVERAGE_INDEX_REQUIRED/u);
 }finally{rmSync(dir,{recursive:true});}
});
