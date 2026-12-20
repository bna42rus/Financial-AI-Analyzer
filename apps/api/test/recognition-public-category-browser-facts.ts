/** Independent fixture/source checks for the two public S-A opening turns.
 * Nothing here becomes an API contract, calculation, or acceptance grade. */
import {isDeepStrictEqual as same} from 'node:util';
import {withPinned10AInputs} from '../../../scripts/run-recognition-public-10a.mjs';
import type {operationsDataset} from '../src/operations.ts';
import {independentPublicGroupedOpening,public10aFailedPathEvidence} from './recognition-public-10a-gap-result.ts';
import {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';

const cohort='standard-ledger-deep-analytics/category-growth-comparison-';
const ids=[cohort+'baseline',cohort+'conversational'];
const invalid=():never=>{throw Error('LEDGER_XV_BROWSER_PUBLIC_CATEGORY_SOURCE_UNATTESTED');};
export function loadPublicCategoryOpenings(archive:string){
 // The existing public operator verifies the outer ZIP and every fixture pin.
 // Only the two opened first turns leave this temporary read callback.
 return withPinned10AInputs(archive,root=>loadPublic10ALedgerCases(root,ids).cases.map(entry=>{
  const first=entry.turns[0],source=first&&independentPublicGroupedOpening(first.expected.text);
  if(entry.blocked||!first||first.turn!==1||first.fixture.execution||first.expected.route!=='server'||source?.metric!=='expenses')return invalid();
  const {start:from,end}=source.period,through=new Date(Date.parse(end)-86_400_000).toISOString().slice(0,10);
  const checked=first.expected.checks.filter(row=>row.path==='answer.result.points');
  const count=checked.find(row=>row.op==='length'),points=checked.find(row=>row.op==='point_values');
  const payload=points?.value as {metric?:string;values?:unknown}|undefined;
  if(checked.length!==2||!count||typeof count.value!=='number'||!Number.isSafeInteger(count.value)||
   payload?.metric!=='expenses'||!Array.isArray(payload.values)||payload.values.length!==count.value||
   payload.values.some(v=>typeof v!=='string'||!/^-?(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(v)))return invalid();
  return {caseId:entry.caseId,fixtureSha256:first.fixture.sha256,turn:1 as const,expected:first.expected,
   heldFollowUpTurns:entry.turns.length-1,window:{from,through},pointCount:count.value,pointAmounts:payload.values as string[]};
 }));
}

type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
export type Opening=ReturnType<typeof loadPublicCategoryOpenings>[number];
export function independentPublicExpenseGroups(dataset:Dataset,labels:readonly string[],opening:Opening){
 const {from,through}=opening.window;
 if(labels.length!==20||dataset.operations.length!==labels.length||new Set(labels).size!==20||
  dataset.operations.some(o=>o.date.precision!=='day'||!labels.includes(o.id)||o.imports?.length))return invalid();
 const categories=new Map(dataset.state.categories.map(c=>[c.id,c]));
 const groups=new Map<string,bigint>(),sourceRows:number[]=[];
 for(const row of dataset.operations){
  if(row.date.precision!=='day')return invalid();
  if(row.date.date<from||row.date.date>through)continue;
  const expenses=row.parts.filter(p=>p.included&&p.role==='expense');
  if(!expenses.length)continue;
  const kind=row.classification.kind.value;
  if(kind!=='purchase'&&kind!=='refund')return invalid();
  sourceRows.push(labels.indexOf(row.id)+1);
  for(const p of expenses){
   const category=p.categoryId===null?null:categories.get(p.categoryId),minor=BigInt(p.amountMinor);
   if(p.categoryId!==null&&(!category||category.role!=='expense'||category.parentId!==null)||
    (kind==='purchase'?minor>=0n:minor<=0n))return invalid();
   const label=category?.name??'Без категории';
   groups.set(label,(groups.get(label)??0n)-minor);
  }
 }
 const amounts=[...groups].filter(([,amount])=>amount!==0n).sort(([a,x],[b,y])=>x===y?a.localeCompare(b):x>y?-1:1);
 if(!amounts.length||new Set(sourceRows).size!==sourceRows.length)return invalid();
 return {groups:amounts.map(([label,minor])=>({label,amountMinor:minor.toString()})),
  totalMinor:amounts.reduce((sum,[,amount])=>sum+amount,0n).toString(),sourceRows:sourceRows.sort((a,b)=>a-b)};
}

export function comparePublicCategoryPresentation(opening:Opening,reply:unknown,visibleMinors:readonly string[]){
 const failed=public10aFailedPathEvidence(reply,opening.expected.checks);
 if(failed.length!==2||failed.some(row=>row.path!=='answer.result.points'||row.observation!=='PATH_ABSENT')||
  !failed.some(row=>row.op==='length')||!failed.some(row=>row.op==='point_values'))return invalid();
 return {expectedLegacyPointCount:opening.pointCount,visibleBucketCount:visibleMinors.length,
  matchingCardinality:visibleMinors.length===opening.pointCount,
  matchingAmountMultiset:same([...visibleMinors].sort(),[...opening.pointAmounts].sort()),
  matchingOrderedAmounts:same(visibleMinors,opening.pointAmounts),
  failedLegacyPaths:failed,legacyAssertionsCredited:0} as const;
}
