import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {categoryBucketEvidence,comparePublicCategoryPresentation,verifyCurrentCategoryPresentation,type Opening} from './recognition-public-category-browser-facts.ts';

const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',c='10000000-0000-4000-8000-000000000003';
const part=(id:string,key:string,label:string,amountMinor:string)=>({id,key,label,amountMinor});
const some=[part('first',b,'Бета','500'),part('second',a,'Янтарь','600'),part('refund',a,'Янтарь','-100'),
 part('extra',c,'Глина','20')];
const observed={caption:'Расходы по категориям',verification:'observed_only',reconciledNoticeCount:0,incompleteNoticeCount:1} as const;

test('current category audit separates owned key identity, tied order and source-first order',()=>{
 const evidence=categoryBucketEvidence(some);
 assert.deepEqual(evidence.exactKeyOrder,[a,b,c]);
 assert.deepEqual(evidence.groups.map(g=>g.label),['Янтарь','Бета','Глина']); // not alphabetical
 assert.deepEqual(evidence.sourceOccurrenceGroups.map(g=>g.label),['Бета','Янтарь','Глина']);
 assert.equal(evidence.totalMinor,'1020');
 assert.deepEqual(evidence.groups.map(g=>g.amountMinor),['500','500','20']);
 assert.equal(verifyCurrentCategoryPresentation(evidence.groups,evidence.groups,observed).orderedCurrentCategoryRowsMatch,true);
 assert.throws(()=>verifyCurrentCategoryPresentation(evidence.groups,[evidence.groups[1]!,evidence.groups[0]!,evidence.groups[2]!],observed));
});

test('current category audit refuses repeat parts, merged aliases and duplicate/missing source warnings',()=>{
 assert.throws(()=>categoryBucketEvidence([...some,some[0]!]));
 assert.throws(()=>categoryBucketEvidence([...some,part('alias',b,'Чужая подпись','100')]));
 assert.throws(()=>categoryBucketEvidence([...some,part('collision',c,'бета','100')]));
 assert.throws(()=>categoryBucketEvidence([part('classified','uncategorized','Бета','100')]));
 const {groups}=categoryBucketEvidence(some);
 assert.throws(()=>verifyCurrentCategoryPresentation(groups,groups,{...observed,incompleteNoticeCount:0}));
 assert.throws(()=>verifyCurrentCategoryPresentation(groups,groups,{...observed,incompleteNoticeCount:2}));
 assert.throws(()=>verifyCurrentCategoryPresentation(groups,groups,{...observed,reconciledNoticeCount:1}));
 assert.throws(()=>verifyCurrentCategoryPresentation(groups,groups,{...observed,caption:'Расходы по продавцам'}));
});

test('missing frozen selector stays a failure even when count and amount multiset match',()=>{
 const expected={checks:[{id:'length',path:'answer.result.points',op:'length',value:2},
  {id:'ordered',path:'answer.result.points',op:'point_values',value:{metric:'expenses',values:['20','500']}}]} as Opening['expected'];
 const opening={expected,pointCount:2,pointAmounts:['20','500']} as Opening;
 const source=categoryBucketEvidence([part('first',a,'Янтарь','20'),part('next',b,'Бета','500')]);
 const result=comparePublicCategoryPresentation(opening,{answer:{categoryGroups:source.groups}},source.groups,source.sourceOccurrenceGroups);
 assert.equal(result.matchingCardinality,true);
 assert.equal(result.matchingAmountMultiset,true);
 assert.equal(result.matchingOrderedAmounts,false);
 assert.equal(result.legacyOrderMatchesFixtureFirstOccurrence,true);
 assert.equal(result.frozenHeadingAssertion,'NOT_SPECIFIED_IN_THESE_OPENINGS');
 assert.deepEqual(result.failedLegacyPaths.map(x=>[x.path,x.observation]),Array(2).fill(['answer.result.points','PATH_ABSENT']));
 assert.equal(result.legacyAssertionsCredited,0);
 const forged={answer:{result:{points:[{values:{expenses:'20'}},{values:{expenses:'500'}}]}}};
 assert.throws(()=>comparePublicCategoryPresentation(opening,forged,source.groups,source.sourceOccurrenceGroups));
 assert.throws(()=>comparePublicCategoryPresentation(opening,{answer:{}},[source.groups[0]!,source.groups[0]!],source.sourceOccurrenceGroups));
});
