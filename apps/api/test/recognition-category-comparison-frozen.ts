import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseAcceptanceFixture} from '../../../scripts/analyzer-acceptance-fixture.ts';

// Verified byte-for-byte against the named public inner archive. These are
// immutable source diagnostic controls only; no grader/expected evaluation.
const pinned={
 'standard-ledger-deep-analytics':'4c1b2687eabaf024d022f52d704d2d3547c2764df9d54d0301cc2b2f906cdfdb',
 'standard-ledger-analytical-comparison':'e492dcf3eb759550fbaceb33a9a9d148a6ca6a7ccf98f9b5f06130dae9debc9f',
} as const;
function frozen(path:keyof typeof pinned,id:string,count:number){
 const bytes=readFileSync(new URL('../../../docs/architecture/analyzer-v2/fixtures/'+path+'.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),pinned[path]);
 const set=parseAcceptanceFixture(bytes.toString('utf8'));
 assert.equal(set.corpus,'public_dev');assert.equal(set.dataSet,'standard_ledger');
 const s=set.scenarios.filter(x=>x.id===id);
 assert.equal(s.length,1);assert.equal(s[0]!.turns.length,count);
 return Object.freeze(s[0]!.turns.map(turn=>turn.text));
}
export function readFrozenCategoryGrowthVariant(variant:'baseline'|'conversational'|'structural'|'boundary'){
 return frozen('standard-ledger-deep-analytics','category-growth-comparison-'+variant,3);
}
export function readFrozenCategoryGrowthBaseline(){return readFrozenCategoryGrowthVariant('baseline');}
export function readFrozenExplicitNamedCategorySibling(){return frozen('standard-ledger-analytical-comparison','independent-expense-slices-baseline',1)[0]!;}

/** Unchanged source bytes only; no fixture values executed or graded. */
export function readFrozenExpenseOperandComparison(role:'accounts'|'categories',variant:'baseline'|'conversational'|'structural'|'boundary'){
 return frozen('standard-ledger-analytical-comparison','expenses-two-'+role+'-'+variant,1)[0]!;
}
