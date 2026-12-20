import {strict as assert} from 'node:assert';
import test from 'node:test';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {recognitionMerchantCaptionCoverage,verifiedCategoryLedgerDisplay} from '../src/analyzer-recognition-ledger-category.ts';

const range={from:'2026-10-01',through:'2026-10-31'},metric='expenses' as const;
const query=readCapability.parse({name:'query_finances',grouping:'merchant',comparison:'none',metric,filter:range,options:{topN:50}});
const point=(key:string,label:string,v:string)=>({key,label,values:{expenses:v},filter:{...range,metric,merchant:key,merchantExact:true},previousFilter:null});
function sample(){
 return {query,analysis:{statistic:'sum',unit:'money',value:'300',sum:'300',count:2},result:{filter:range,comparisonFilter:null,
  totals:{expenses:'300'},groupCount:2,points:[point('source A','Магазин A','200'),point('source B','Магазин B','100')]}} as unknown as Answer;
}
function row(k:string,label:string,minor:string):OperationRow{
 return {classification:{merchant:{value:k},kind:{value:'purchase'}},displayName:{title:label},parts:[{role:'expense',amountMinor:minor,basis:[]}]} as unknown as OperationRow;
}
test('merchant caption collisions, stale aliases and widened filters never masquerade as a complete display',()=>{
 const good=sample(),bound=verifiedCategoryLedgerDisplay(good,range,'unverified','merchant');assert.ok(bound);
 assert.deepEqual(bound.display.groups,[{label:'Магазин A',amountMinor:'200'},{label:'Магазин B',amountMinor:'100'}]);
 assert.ok(!JSON.stringify(bound).includes('source A')); const same=sample();same.result!.points[1]!.label='МАГАЗИН A';
 assert.equal(verifiedCategoryLedgerDisplay(same,range,'unverified','merchant'),null);
 const widened=sample();delete widened.result!.points[0]!.filter.merchantExact;assert.equal(verifiedCategoryLedgerDisplay(widened,range,'unverified','merchant'),null);
 const wrong=sample();wrong.result!.points[0]!.filter.merchant='Магазин A';assert.equal(verifiedCategoryLedgerDisplay(wrong,range,'unverified','merchant'),null);
 const truncated=sample();truncated.result!.groupCount=51;assert.equal(verifiedCategoryLedgerDisplay(truncated,range,'unverified','merchant'),null);
 assert.equal(verifiedCategoryLedgerDisplay(good,range,'partial','category'),null);
 const names=recognitionMerchantCaptionCoverage(good.result,metric);assert.ok(names);
 assert.equal(names.accept(row('source A','Магазин A','-200')),true);assert.equal(names.complete(),false);
 assert.equal(names.accept(row('source A','Другой магазин','-1')),false);
 assert.equal(names.accept(row('source B','Магазин B','-100')),true);assert.equal(names.complete(),true);
});
