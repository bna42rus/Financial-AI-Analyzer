import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

// The archive's separate grader expects the old report DTO. This helper can
// only return the unmodified original case, never update or derive a grade.
export function readFrozenB121ExpenseConcept(){
 const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/standard-ledger-open-dialogues.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'fdb95a2c43b08959890c255963ff3488808189dc61b78d5644e311964eec0956');
 const fixture=parseAcceptanceFixture(bytes.toString('utf8'));
 const scenario=fixture.scenarios.find(s=>s.id==='independent-expenses-and-concept');
 assert.ok(fixture.corpus==='public_dev'&&fixture.dataSet==='standard_ledger'&&scenario?.turns.length===1);
 return scenario.turns[0]!;
}
