import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalScopedCompoundIds} from '../src/analyzer-recognition-scoped-compound-lineage.ts';
const a='77777777-1111-2222-3333-444444444444',b='eeeeeeee-1111-2222-3333-444444444444';
test('identity pins are an exact set independent of the order returned by live statement readers',()=>{
 const original=Object.freeze([b,a]);
 assert.deepEqual(canonicalScopedCompoundIds(original),[a,b]);assert.deepEqual(original,[b,a]);
 assert.ok(Object.isFrozen(canonicalScopedCompoundIds(original)));
 assert.deepEqual(canonicalScopedCompoundIds([b,a]),canonicalScopedCompoundIds([a,b]));
});
test('duplicates, empty, malformed or oversized identity lists are not repaired by normalization',()=>{
 for(const bad of [[a,b,a],[a,a],[b.slice(0,-1)],[a,b.toUpperCase()],[a+'\n'],[],Array(1),Array(1001).fill(a)])
  assert.equal(canonicalScopedCompoundIds(bad),null);
});
