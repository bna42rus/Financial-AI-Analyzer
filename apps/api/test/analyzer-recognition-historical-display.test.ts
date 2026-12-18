import assert from 'node:assert/strict';
import test from 'node:test';
import { historicalRecognitionTextDisplay } from '../src/analyzer-recognition-historical-display.ts';
import { recognitionWire } from '../src/analyzer-recognition-wire.ts';
import type { NextRecognitionPublicationReply } from '../src/analyzer-next-store.ts';

const old = { scope:{ownerId:'owner', generation:'gen', chatId:'chat', chatEpoch:'epoch'}, scopeKey:'original-filter',
  accessRevision:'a1', erasureRevision:'erase1', registryVersion:recognitionWire.registry.version, registryHash:recognitionWire.registryHash,
  policyVersion:'v1', zone:'America/New_York', dataRevision:'8',asOf:'2025-11-02T05:30:00.000Z',now:'2025-11-02T05:30:02.000Z' };
const now = { ...old, dataRevision:'9', asOf:'2025-11-03T08:00:00.000Z', now:'2025-11-03T08:01:00.000Z' };
const stored: Pick<NextRecognitionPublicationReply,'answer'|'result'> = {
  answer:{ mode:'deterministic',registryVersion:'finance',generation:'gen',revision:'8',computedAt:old.asOf,
    text:'Доходы за период: 12 345,67 ₽.' },
  result:{ version:'cashneuro-recognition-checkpoint/1', status:'ok',planDigest:'a'.repeat(64),historical:false,replayed:false,
    understandingCalls:0,asOfRevision:'8' }
};
test('display-only projection stamps old signed time/zone/offset and preserves all original text verbatim', () => {
  const before=structuredClone(stored), view=historicalRecognitionTextDisplay(stored,old,now);
  assert.ok(view && Object.isFrozen(view));
  assert.equal(view.computedAt,old.asOf); assert.equal(view.timezone,old.zone); assert.equal(view.revision,'8');
  assert.match(view.text,/02\.11\.2025.*01:30:00.*GMT-4/u);
  assert.match(view.text,/America\/New_York/u); assert.ok(view.text.endsWith('\n'+stored.answer.text));
  assert.deepEqual(stored,before); assert.notEqual(stored.answer,view);
  assert.deepEqual(Object.keys(view).sort(),['text','mode','registryVersion','generation','revision','computedAt','timezone'].sort());
  const secondFold='2025-11-02T06:30:00.000Z';
  const afterDst=historicalRecognitionTextDisplay({...stored,answer:{...stored.answer,computedAt:secondFold}},
    {...old,asOf:secondFold,now:secondFold},now);
  assert.ok(afterDst); assert.match(afterDst.text,/01:30:00.*GMT-5/u);
});
test('stale projection fails closed without complete original/current authority and never drops a rich result', () => {
  for(const field of ['erasureRevision','scopeKey','accessRevision','asOf','zone'] as const) {
    const { [field]:_discard,...incomplete }=old;
    assert.equal(historicalRecognitionTextDisplay(stored,incomplete,now),null);
    assert.equal(historicalRecognitionTextDisplay(stored,incomplete,{...incomplete,dataRevision:'9'}),null);
  }
  for(const cur of [{...now,erasureRevision:'erase2'}, {...now,accessRevision:'a2'}, {...now,scopeKey:'other'},
    {...now,scope:{...now.scope,ownerId:'other'}}, {...now,scope:{...now.scope,chatEpoch:'reset'}},
    {...now,registryHash:'b'.repeat(64)}, {...now,dataRevision:'8'}, {...now,now:'2024-01-01T00:00:00Z'}])
    assert.equal(historicalRecognitionTextDisplay(stored,old,cur),null);
  for(const fields of [{query:{}}, {report:{}}, {proposal:{}}, {calculation:{}}, {provider:{}}, {sources:{}}, {analysis:{}},
    {mode:'ai'}, {revision:'9'}, {generation:'changed'}, {computedAt:now.asOf}, {timezone:'UTC'}, {text:''}])
    assert.equal(historicalRecognitionTextDisplay({...stored,answer:{...stored.answer,...fields}} as typeof stored,old,now),null);
  for(const fields of [{status:'planless'}, {status:'partial'}, {replayed:true}, {historical:true}, {understandingCalls:1},
    {planDigest:null}, {asOfRevision:'9'}])
    assert.equal(historicalRecognitionTextDisplay({...stored,result:{...stored.result,...fields}} as typeof stored,old,now),null);
});
