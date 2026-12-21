import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recognitionExactCategoryTransactionDigest as categoryDigest} from '../src/analyzer-recognition-ledger-execution.ts';
import {recognitionDigest} from '../src/analyzer-recognition-wire.ts';

test('category exact receipt validates the same dependency membership even when dates and UUID order disagree',()=>{
 const a='11111111-1111-4111-8111-111111111111',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
 // The ledger selector visits the earlier civil date first, deliberately
 // the higher UUID. Generic signed provenance still uses lexicographic IDs.
 const ledgerDateOrder=Object.freeze([b,a]);
 const expectedProvenance=recognitionDigest([a,b]);
 assert.notEqual(recognitionDigest(ledgerDateOrder),expectedProvenance,'previous private receipt check rejected this valid population');
 assert.equal(categoryDigest(ledgerDateOrder),expectedProvenance);
 assert.equal(categoryDigest([a,b]),expectedProvenance);
 assert.deepEqual(ledgerDateOrder,[b,a],'never sort the operations or underlying receipt in place');
});

test('same canonical category lineage codec preserves exact membership and existing certified-empty digest',()=>{
 const a='11111111-1111-4111-8111-111111111111',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  c='22222222-2222-4222-8222-222222222222';
 assert.notEqual(categoryDigest([a,c]),categoryDigest([a,b]));
 assert.notEqual(categoryDigest([a]),categoryDigest([a,b]));
 assert.equal(categoryDigest([a,a]),null,'duplicates are not silently erased');
 assert.equal(categoryDigest([]),recognitionDigest([]),'same digest for a separately proved empty period');
});
