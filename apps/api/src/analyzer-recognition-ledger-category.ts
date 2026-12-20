import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type {OperationRow} from '../../../packages/finance-core/src/operations.ts';
import {metricMatches} from '../../../packages/finance-core/src/metrics.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { AnalysisResult } from '../../../packages/analyzer/src/analysis.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { StatementCoverageStatus } from '../../../packages/finance-core/src/statement-coverage.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject,JsonValue } from './analyzer-recognition-wire.ts';

type Metric='income'|'expenses';
type Dimension='category'|'merchant';
const versions={category:'cashneuro-category-ledger-display/1',merchant:'cashneuro-merchant-ledger-display/1'} as const;
type Extent=Readonly<{from:string;through:string}>;
/** Private complete point membership, never a public DTO, Ref or drill. */
export type RecognitionCategoryIdentityRow=Readonly<{key:string;label:string;amountMinor:string}>;

type SharedRead=Readonly<{range:Extent;period:Readonly<{start:string;end:string}>;query:ReturnType<typeof readCapability.parse>}>;
type LedgerCategoryDisplay<D extends Dimension='category'>=Readonly<{
  version:(typeof versions)[D];metric:Metric;unit:'RUB';totalMinor:string;
  groups:readonly Readonly<{label:string;amountMinor:string}>[];
  coverageBasis:'declared_source_dates';sourceCoverage:StatementCoverageStatus;
}>;
type Output=Awaited<ReturnType<typeof executeRecognitionPlan>>['outputs'][number]['outputs'][number];
export const categoryLedgerGrouping='analysis.grouping';
export const categoryLedgerDisplayLocator='ledger_category_period_sum';
export const merchantLedgerDisplayLocator='ledger_merchant_period_sum';
export const merchantLedgerKeyNote='Группы определены точным значением поля продавца в операциях, а не идентификатором юридического лица.';
const cap=50;
export const categoryLedgerCoverageNote='Показаны только сохранённые операции по датам источника. Группы с нулевым итогом не показаны. Полнота выписок в часовом поясе профиля не подтверждена.';
const categoryLedgerReconciledNote='Сверено по выпискам известных счетов. Группы с нулевым итогом не показаны.';
const minor=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const categoryKey=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/u;
const money=(value:unknown):value is string=>typeof value==='string'&&minor.test(value);
const label=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=120&&!/[\p{Cc}\p{Cf}]/u.test(v);
const captionKey=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const object=(value:JsonValue|undefined):value is JsonObject=>!!value&&typeof value==='object'&&!Array.isArray(value);
const sourceLevel=(value:unknown):value is StatementCoverageStatus=>value==='unverified'||value==='partial'||value==='reconciled';
function sumAnalysis(sum:string,count:number,coverage:StatementCoverageStatus,dimension:Dimension):AnalysisResult{
  return {version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:sum,sum,count,mean:null,median:null,
    minimum:null,maximum:null,notes:[coverage==='reconciled'?categoryLedgerReconciledNote:categoryLedgerCoverageNote,...(dimension==='merchant'?[merchantLedgerKeyNote]:[])]};
}
function categoryQuery(metric:Metric,filter:Extent,dimension:Dimension){
  // topN is a bounded server request, not an instruction to truncate the
  // public result. Any groupCount beyond that preview is refused below.
  return readCapability.parse({name:'query_finances',metric,grouping:dimension,comparison:'none',filter,options:{topN:cap}});
}
export function categoryRecognitionQuery(input:JsonObject,shared:(input:JsonObject)=>SharedRead|null,dimension:Dimension='category'){
  if(input[categoryLedgerGrouping]!==dimension||!Object.hasOwn(input,'rows')||
     Object.keys(input).some(k=>!['analysis.metric',categoryLedgerGrouping,'rows'].includes(k)))return null;
  const entry=shared({'analysis.metric':input['analysis.metric']!,rows:input.rows!});
  const metric=entry?.query.metric;
  if(!entry||(metric!=='income'&&metric!=='expenses')||entry.query.comparison!=='none'||
     !isDeepStrictEqual(entry.query.filter,entry.range))return null;
  return {...entry,query:categoryQuery(metric,entry.range,dimension)};
}

/** Read the actual shared category buckets, never create a new aggregate or
 * misrepresent the chart preview as a complete group list. The total check
 * is conservation of terminal partitions, not a financial calculation. */
export function verifiedCategoryLedgerDisplay<D extends Dimension='category'>(answer:Answer,extent:Extent,coverage:StatementCoverageStatus,
  dimension:D='category' as D,observeExactCategoryIdentity?:(rows:readonly RecognitionCategoryIdentityRow[])=>void){

  const {query,analysis,result}=answer, metric=query?.metric;
  const exact=coverage==='reconciled';
  if((metric!=='income'&&metric!=='expenses')||
     !isDeepStrictEqual(query,categoryQuery(metric,extent,dimension))||!analysis||!result||!sourceLevel(coverage)||
     !isDeepStrictEqual(result.filter,extent)||result.comparisonFilter!==null||
     result.groupCount!==result.points.length||result.points.length>cap||
     analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.value!==analysis.sum||!money(analysis.sum)||
     (!exact&&(analysis.sum==='0'||result.points.length===0))||result.totals[metric]!==analysis.sum||Object.keys(result.totals).length!==1||
     !Number.isSafeInteger(analysis.count)||analysis.count<0||(analysis.count===0&&analysis.sum!=='0'))return null;
  const keys=new Set<string>(), labels=new Set<string>(), groups: {label:string;amountMinor:string}[]=[];
  const identities=dimension==='category'&&exact&&observeExactCategoryIdentity?[] as RecognitionCategoryIdentityRow[]:null;
  let sum=0n, prev:bigint|undefined, priorKey='';
  for(const point of result.points){
    const value=point.values?.[metric], unclassified=point.key==='uncategorized';
    const keyed=dimension==='category'?(!unclassified?categoryKey.test(point.key):point.label==='Без категории'):
      // The stored canonical merchant string is the dimension. A display alias
      // is never the bucket key. Blank or unsafe identities are not inferred.
      label(point.key);
    const expectedFilter=dimension==='merchant'?{...extent,metric,merchant:point.key,merchantExact:true}:
      {...extent,metric,...(unclassified?{uncategorized:true}:{categoryIds:[point.key]})};
    if(!keyed||keys.has(point.key)||!label(point.label)||labels.has(captionKey(point.label))||
       !money(value)||Object.keys(point.values).length!==1||point.previousFilter!==null||
       point.operationId!==undefined||point.budget!==undefined||!isDeepStrictEqual(point.filter,expectedFilter))
      return null;
    const n=BigInt(value);
    if(prev!==undefined&&(n>prev||n===prev&&priorKey.localeCompare(point.key)>=0))return null;
    keys.add(point.key);labels.add(captionKey(point.label));priorKey=point.key;prev=n;sum+=n;
    // Zero previews can come solely from excluded rows or offsetting
    // known parts. Do not present them as absence/zero in an unproved
    // calendar, but still conserve all observed group amounts.
    if(n!==0n)groups.push({label:point.label,amountMinor:value});
    identities?.push(Object.freeze({key:point.key,label:point.label,amountMinor:value}));
  }
  if(sum.toString()!==analysis.sum)return null;
  if(identities)observeExactCategoryIdentity!(Object.freeze(identities));
  const display:LedgerCategoryDisplay<D>={version:versions[dimension],metric,unit:'RUB',totalMinor:analysis.sum,
    groups,coverageBasis:'declared_source_dates',sourceCoverage:coverage};
  return {query,analysis:sumAnalysis(analysis.sum,analysis.count,coverage,dimension),display};
}

/** Check every relevant existing row against the bucket's exact key+label.
 * Overview keeps the first caption for a canonical key; refuse if another
 * payment with that same key currently has a conflicting display alias. This
 * checks identities inside the existing source pass and never sums amounts. */
export function recognitionMerchantCaptionCoverage(result:Answer['result'],metric:Metric){
 if(!result||result.groupCount!==result.points.length||result.points.length>cap)return null;
 const byKey=new Map(result.points.map(p=>[p.key,p.label])),seen=new Set<string>();
 if(byKey.size!==result.points.length)return null;
 return {
  accept(row:OperationRow){
    if(!row.parts.some(p=>metricMatches(metric,p,row)))return true;
    const key=row.classification.merchant.value,title=row.displayName?.title||key||'Без получателя';
    if(!label(key)||!label(title)||byKey.get(key)!==title)return false;
    seen.add(key);return true;
  },
  complete:()=>seen.size===byKey.size,
 };
}

/** Decode the exact non-actionable projection of an independently staged
 * or authenticated result. No widget/legacy drill, category or operation ID
 * enters the HTTP payload. Its envelope cannot confer read access. */
export function recognitionLedgerCategoryMetadata<D extends Dimension='category'>(output:Output,dimension:D='category' as D):{
  query:ReturnType<typeof readCapability.parse>;analysis:AnalysisResult;display:LedgerCategoryDisplay<D>;
}|null{
  const {fact}=output;
  const exact=fact.quality==='exact';
  if(output.key!==recognitionResultKey||(!exact&&fact.quality!=='partial')||fact.type!=='display_result'||fact.role!=='display'||
     fact.referenceEligible||!object(fact.value)||Object.keys(fact.value).length!==3)return null;
  const {locator,owner,scope,source,flow,unit,encoding,metric,period,queryDigest,coverage}=fact.provenance;
  if(locator!==(dimension==='merchant'?merchantLedgerDisplayLocator:categoryLedgerDisplayLocator)||owner!=='ledger'||scope!=='known_workspace_accounts'||source!=='workspace_ledger'||
     flow!==(dimension==='merchant'?'merchant_period_totals':'category_period_totals')||unit!=='RUB'||encoding!=='minor_integer_string'||
     (metric!=='income'&&metric!=='expenses')||!object(period)||Object.keys(period).length!==2||
     typeof period.start!=='string'||typeof period.end!=='string'||period.start>=period.end||!object(coverage))return null;
  const d=fact.value.display,a=fact.value.analysis;
  if(!object(d)||Object.keys(d).length!==7||d.version!==versions[dimension]||d.metric!==metric||
     d.unit!=='RUB'||!money(d.totalMinor)||d.coverageBasis!=='declared_source_dates'||!sourceLevel(d.sourceCoverage)||
     d.sourceCoverage!==coverage.status||exact!==(d.sourceCoverage==='reconciled')||
     !Array.isArray(d.groups)||d.groups.length>cap||(!exact&&(d.totalMinor==='0'||d.groups.length===0))||
     !object(a)||typeof a.count!=='number'||!Number.isSafeInteger(a.count)||a.count<0||(a.count===0&&d.totalMinor!=='0'))return null;
  const groups:{label:string;amountMinor:string}[]=[], labels=new Set<string>();
  let total=0n, previous:bigint|undefined;
  for(const cell of d.groups){
    if(!object(cell)||Object.keys(cell).length!==2||!label(cell.label)||labels.has(captionKey(cell.label))||!money(cell.amountMinor)||cell.amountMinor==='0')return null;
    const n=BigInt(cell.amountMinor);
    if(previous!==undefined&&n>previous)return null;
    groups.push({label:cell.label,amountMinor:cell.amountMinor});labels.add(captionKey(cell.label));previous=n;total+=n;
  }
  if(total.toString()!==d.totalMinor||!isDeepStrictEqual(a,sumAnalysis(d.totalMinor,a.count,d.sourceCoverage,dimension)))return null;
  try{
    dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
    const range={from:period.start,through:new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10)};
    const query=categoryQuery(metric,range,dimension);
    if(coverage.from!==range.from||coverage.through!==range.through||
       !isDeepStrictEqual(query,fact.value.query)||recognitionDigest(query)!==queryDigest)return null;
    return {query,analysis:sumAnalysis(d.totalMinor,a.count,d.sourceCoverage,dimension),display:{
      version:versions[dimension],metric,unit:'RUB',totalMinor:d.totalMinor,groups,coverageBasis:'declared_source_dates',sourceCoverage:d.sourceCoverage,
    }};
  }catch{return null;}
}
