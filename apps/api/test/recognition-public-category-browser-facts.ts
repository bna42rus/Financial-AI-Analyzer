/** Independent current source/fixture checks; not a runtime adapter or grader. */
import {isDeepStrictEqual as same} from 'node:util';
import {withPinned10AInputs} from '../../../scripts/run-recognition-public-10a.mjs';
import type {operationsDataset} from '../src/operations.ts';
import {independentPublicGroupedOpening,public10aFailedPathEvidence} from './recognition-public-10a-gap-result.ts';
import {loadPublic10ALedgerCases} from './recognition-public-10a-selection.ts';

const cohort='standard-ledger-deep-analytics/category-growth-comparison-';
const ids=[cohort+'baseline',cohort+'conversational'];
const invalid=():never=>{throw Error('LEDGER_XV_BROWSER_PUBLIC_CATEGORY_SOURCE_UNATTESTED');};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const captionKey=(label:string)=>label.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const amountOf=(p:{amountMinor:string})=>BigInt(p.amountMinor);

export function loadPublicCategoryOpenings(archive:string){
 // The public operator independently verifies the ZIP and every fixture pin.
 return withPinned10AInputs(archive,root=>loadPublic10ALedgerCases(root,ids).cases.map(entry=>{
  const first=entry.turns[0],source=first&&independentPublicGroupedOpening(first.expected.text);
  if(entry.blocked||!first||first.turn!==1||first.fixture.execution||first.expected.route!=='server'||source?.metric!=='expenses')return invalid();
  const {start:from,end}=source.period,through=new Date(Date.parse(end)-86_400_000).toISOString().slice(0,10);
  const checked=first.expected.checks.filter(row=>row.path==='answer.result.points');
  const count=checked.find(row=>row.op==='length'),points=checked.find(row=>row.op==='point_values');
  const payload=points?.value as {metric?:string;values?:unknown}|undefined;
  if(checked.length!==2||!count||typeof count.value!=='number'||!Number.isSafeInteger(count.value)||
   payload?.metric!=='expenses'||!Array.isArray(payload.values)||payload.values.length!==count.value||
   payload.values.some(v=>typeof v!=='string'||!minor.test(v)))return invalid();
  return {caseId:entry.caseId,fixtureSha256:first.fixture.sha256,turn:1 as const,expected:first.expected,
   heldFollowUpTurns:entry.turns.length-1,window:{from,through},pointCount:count.value,pointAmounts:payload.values as string[]};
 }));
}

type Dataset=Awaited<ReturnType<typeof operationsDataset>>;
type Window=Readonly<{from:string;through:string}>;
type Part=Readonly<{id:string;key:string;label:string;amountMinor:string}>;
type Group=Readonly<{label:string;amountMinor:string}>;
export type Opening=ReturnType<typeof loadPublicCategoryOpenings>[number];

/** Group independent terminal contributions by private canonical category ID,
 * never by caption or raw physical transaction. Source order is a label list
 * from the fixture, independent of loader result order. Do not export keys. */
export function categoryBucketEvidence(parts:readonly Part[]){
 const buckets=new Map<string,Group>(),seenParts=new Set<string>(),ownersByLabel=new Map<string,string>();
 for(const row of parts){
  const labelKey=captionKey(row.label),prior=buckets.get(row.key),labelOwner=ownersByLabel.get(labelKey);
  if(!row.id||seenParts.has(row.id)||!(uuid.test(row.key)||row.key==='uncategorized'&&row.label==='Без категории')||
   !labelKey||row.label!==row.label.trim()||row.label.length>120||/[\p{Cc}\p{Cf}]/u.test(row.label)||
   (prior&&prior.label!==row.label)||(labelOwner&&labelOwner!==row.key)||!minor.test(row.amountMinor)||row.amountMinor==='0')return invalid();
  seenParts.add(row.id);ownersByLabel.set(labelKey,row.key);
  buckets.set(row.key,{label:row.label,amountMinor:(BigInt(prior?.amountMinor??'0')+amountOf(row)).toString()});
 }
 const observed=[...buckets].filter(([,row])=>row.amountMinor!=='0');
 const descending=[...observed].sort(([key,a],[next,b])=>{
  const x=amountOf(a),y=amountOf(b);return x===y?(key<next?-1:key>next?1:0):x>y?-1:1;
 });
 return {groups:descending.map(([,row])=>row),exactKeyOrder:descending.map(([key])=>key),sourceOccurrenceGroups:observed.map(([,row])=>row),
  totalMinor:descending.reduce((total,[,g])=>total+amountOf(g),0n).toString()};
}

export function independentOwnedExpenseGroups(dataset:Dataset,labels:readonly string[],window:Window,archive=false){
 const {from,through}=window;
 const byId=new Map(dataset.operations.map(r=>[r.id,r])),categories=new Map(dataset.state.categories.map(c=>[c.id,c]));
 if(!labels.length||labels.length>60||new Set(labels).size!==labels.length||byId.size!==dataset.operations.length||
  categories.size!==dataset.state.categories.length||dataset.operations.some(row=>row.date.precision!=='day')||
  archive&&(labels.length!==20||byId.size!==20||dataset.operations.some(o=>o.imports?.length)))return invalid();
 // Include every same-window transaction for the fixture; fail if an unseen
 // row could have silently entered the graph being audited.
 const labelSet=new Set(labels);
 if(dataset.operations.some(row=>row.date.precision==='day'&&row.date.date>=from&&row.date.date<=through&&!labelSet.has(row.id)))return invalid();
 const sourceRows:number[]=[],parts:Part[]=[];
 for(const [index,id] of labels.entries()){
  const row=byId.get(id);
  if(!row||row.date.precision!=='day')return invalid();
  if(row.date.date<from||row.date.date>through){if(!archive)return invalid();continue;}
  if(!archive&&!row.imports?.length)return invalid();
  const expenses=row.parts.filter(p=>p.included&&p.role==='expense');
  if(!expenses.length)continue;
  const kind=row.classification.kind.value;
  if(kind!=='purchase'&&kind!=='refund')return invalid();
  sourceRows.push(index+1);
  for(const [partIndex,p] of expenses.entries()){
   const category=p.categoryId===null?null:categories.get(p.categoryId),value=amountOf(p);
   if(p.categoryId!==null&&(!category||category.role!=='expense'||category.parentId!==null)||
    (kind==='purchase'?value>=0n:value<=0n))return invalid();
   parts.push({id:id+':'+partIndex,key:p.categoryId??'uncategorized',label:category?.name??'Без категории',amountMinor:(-value).toString()});
  }
 }
 return {...categoryBucketEvidence(parts),sourceRows};
}
export function independentPublicExpenseGroups(dataset:Dataset,labels:readonly string[],opening:Opening){
 const fact=independentOwnedExpenseGroups(dataset,labels,opening.window,true);
 if(!fact.groups.length)return invalid();
 return fact;
}

export function verifyCurrentCategoryPresentation(expected:readonly Group[],visible:readonly Group[],
 observed:{caption:string;reconciledNoticeCount:number;incompleteNoticeCount:number;verification:'reconciled'|'observed_only'}){
 const {caption,reconciledNoticeCount,incompleteNoticeCount,verification}=observed;
 if(caption!=='Расходы по категориям'||!same(expected,visible)||new Set(visible.map(g=>captionKey(g.label))).size!==visible.length||
   reconciledNoticeCount!==Number(verification==='reconciled')||incompleteNoticeCount!==Number(verification==='observed_only'))return invalid();
 return {orderedCurrentCategoryRowsMatch:true,caption,reconciledNoticeCount,incompleteNoticeCount,verification} as const;
}

export function comparePublicCategoryPresentation(opening:Opening,reply:unknown,visible:readonly Group[],sourceOccurrence:readonly Group[]){
 const failed=public10aFailedPathEvidence(reply,opening.expected.checks);
 if(failed.length!==2||failed.some(row=>row.path!=='answer.result.points'||row.observation!=='PATH_ABSENT')||
  !failed.some(row=>row.op==='length')||!failed.some(row=>row.op==='point_values')||
  new Set(visible.map(x=>captionKey(x.label))).size!==visible.length)return invalid();
 const headingAssertions=opening.expected.checks.filter(c=>c.path==='answer.text'||c.path.startsWith('answer.presentation')||
  c.path.startsWith('answer.result.')&&/\.(?:label|heading|title|caption)$/u.test(c.path));
 if(headingAssertions.length)return invalid(); // A new explicit frozen heading needs its own independent proof.
 const list=visible.map(g=>g.amountMinor);
 return {expectedLegacyPointCount:opening.pointCount,visibleBucketCount:list.length,
  matchingCardinality:list.length===opening.pointCount,
  matchingAmountMultiset:same([...list].sort(),[...opening.pointAmounts].sort()),
  matchingOrderedAmounts:same(list,opening.pointAmounts),
  legacyOrderMatchesFixtureFirstOccurrence:same(sourceOccurrence.map(g=>g.amountMinor),opening.pointAmounts),
  frozenHeadingAssertion:'NOT_SPECIFIED_IN_THESE_OPENINGS',failedLegacyPaths:failed,legacyAssertionsCredited:0} as const;
}
