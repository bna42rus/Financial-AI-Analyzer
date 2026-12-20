import { isDeepStrictEqual } from 'node:util';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { AnalysisResult } from '../../../packages/analyzer/src/analysis.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import type { StatementCoverageStatus } from '../../../packages/finance-core/src/statement-coverage.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject,JsonValue } from './analyzer-recognition-wire.ts';

type Metric='income'|'expenses';
type Extent=Readonly<{from:string;through:string}>;
type SharedRead=Readonly<{range:Extent;period:Readonly<{start:string;end:string}>;query:ReturnType<typeof readCapability.parse>}>;
type LedgerCategoryDisplay=Readonly<{
  version:'cashneuro-category-ledger-display/1';metric:Metric;unit:'RUB';totalMinor:string;
  groups:readonly Readonly<{label:string;amountMinor:string}>[];
  coverageBasis:'declared_source_dates';sourceCoverage:StatementCoverageStatus;
}>;
type Output=Awaited<ReturnType<typeof executeRecognitionPlan>>['outputs'][number]['outputs'][number];
export const categoryLedgerGrouping='analysis.grouping';
export const categoryLedgerDisplayLocator='ledger_category_period_sum';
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
function sumAnalysis(sum:string,count:number,coverage:StatementCoverageStatus):AnalysisResult{
  return {version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:sum,sum,count,mean:null,median:null,
    minimum:null,maximum:null,notes:[coverage==='reconciled'?categoryLedgerReconciledNote:categoryLedgerCoverageNote]};
}
function categoryQuery(metric:Metric,filter:Extent){
  // topN is a bounded server request, not an instruction to truncate the
  // public result. Any groupCount beyond that preview is refused below.
  return readCapability.parse({name:'query_finances',metric,grouping:'category',comparison:'none',filter,options:{topN:cap}});
}
export function categoryRecognitionQuery(input:JsonObject,shared:(input:JsonObject)=>SharedRead|null){
  if(input[categoryLedgerGrouping]!=='category'||!Object.hasOwn(input,'rows')||
     Object.keys(input).some(k=>!['analysis.metric',categoryLedgerGrouping,'rows'].includes(k)))return null;
  const entry=shared({'analysis.metric':input['analysis.metric']!,rows:input.rows!});
  const metric=entry?.query.metric;
  if(!entry||(metric!=='income'&&metric!=='expenses')||entry.query.comparison!=='none'||
     !isDeepStrictEqual(entry.query.filter,entry.range))return null;
  return {...entry,query:categoryQuery(metric,entry.range)};
}

/** Read the actual shared category buckets, never create a new aggregate or
 * misrepresent the chart preview as a complete group list. The total check
 * is conservation of terminal partitions, not a financial calculation. */
export function verifiedCategoryLedgerDisplay(answer:Answer,extent:Extent,coverage:StatementCoverageStatus){
  const {query,analysis,result}=answer, metric=query?.metric;
  const exact=coverage==='reconciled';
  if((metric!=='income'&&metric!=='expenses')||
     !isDeepStrictEqual(query,categoryQuery(metric,extent))||!analysis||!result||!sourceLevel(coverage)||
     !isDeepStrictEqual(result.filter,extent)||result.comparisonFilter!==null||
     result.groupCount!==result.points.length||result.points.length>cap||
     analysis.statistic!=='sum'||analysis.unit!=='money'||analysis.value!==analysis.sum||!money(analysis.sum)||
     (!exact&&(analysis.sum==='0'||result.points.length===0))||result.totals[metric]!==analysis.sum||Object.keys(result.totals).length!==1||
     !Number.isSafeInteger(analysis.count)||analysis.count<0||(analysis.count===0&&analysis.sum!=='0'))return null;
  const keys=new Set<string>(), labels=new Set<string>(), groups: {label:string;amountMinor:string}[]=[];
  let sum=0n, prev:bigint|undefined, priorKey='';
  for(const point of result.points){
    const value=point.values?.[metric], unclassified=point.key==='uncategorized';
    if((!unclassified&&!categoryKey.test(point.key))||keys.has(point.key)||!label(point.label)||labels.has(captionKey(point.label))||
       unclassified&&point.label!=='Без категории'||!money(value)||Object.keys(point.values).length!==1||
       point.previousFilter!==null||point.operationId!==undefined||point.budget!==undefined||
       !isDeepStrictEqual(point.filter,{...extent,metric,...(unclassified?{uncategorized:true}:{categoryIds:[point.key]})}))
      return null;
    const n=BigInt(value);
    if(prev!==undefined&&(n>prev||n===prev&&priorKey.localeCompare(point.key)>=0))return null;
    keys.add(point.key);labels.add(captionKey(point.label));priorKey=point.key;prev=n;sum+=n;
    // Zero previews can come solely from excluded rows or offsetting
    // known parts. Do not present them as absence/zero in an unproved
    // calendar, but still conserve all observed group amounts.
    if(n!==0n)groups.push({label:point.label,amountMinor:value});
  }
  if(sum.toString()!==analysis.sum)return null;
  const display:LedgerCategoryDisplay={version:'cashneuro-category-ledger-display/1',metric,unit:'RUB',totalMinor:analysis.sum,
    groups,coverageBasis:'declared_source_dates',sourceCoverage:coverage};
  return {query,analysis:sumAnalysis(analysis.sum,analysis.count,coverage),display};
}

/** Decode the exact non-actionable projection of an independently staged
 * or authenticated result. No widget/legacy drill, category or operation ID
 * enters the HTTP payload. Its envelope cannot confer read access. */
export function recognitionLedgerCategoryMetadata(output:Output):{
  query:ReturnType<typeof readCapability.parse>;analysis:AnalysisResult;display:LedgerCategoryDisplay;
}|null{
  const {fact}=output;
  const exact=fact.quality==='exact';
  if(output.key!==recognitionResultKey||(!exact&&fact.quality!=='partial')||fact.type!=='display_result'||fact.role!=='display'||
     fact.referenceEligible||!object(fact.value)||Object.keys(fact.value).length!==3)return null;
  const {locator,owner,scope,source,flow,unit,encoding,metric,period,queryDigest,coverage}=fact.provenance;
  if(locator!==categoryLedgerDisplayLocator||owner!=='ledger'||scope!=='known_workspace_accounts'||source!=='workspace_ledger'||
     flow!=='category_period_totals'||unit!=='RUB'||encoding!=='minor_integer_string'||
     (metric!=='income'&&metric!=='expenses')||!object(period)||Object.keys(period).length!==2||
     typeof period.start!=='string'||typeof period.end!=='string'||period.start>=period.end||!object(coverage))return null;
  const d=fact.value.display,a=fact.value.analysis;
  if(!object(d)||Object.keys(d).length!==7||d.version!=='cashneuro-category-ledger-display/1'||d.metric!==metric||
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
  if(total.toString()!==d.totalMinor||!isDeepStrictEqual(a,sumAnalysis(d.totalMinor,a.count,d.sourceCoverage)))return null;
  try{
    dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
    const range={from:period.start,through:new Date(Date.parse(period.end)-86_400_000).toISOString().slice(0,10)};
    const query=categoryQuery(metric,range);
    if(coverage.from!==range.from||coverage.through!==range.through||
       !isDeepStrictEqual(query,fact.value.query)||recognitionDigest(query)!==queryDigest)return null;
    return {query,analysis:sumAnalysis(d.totalMinor,a.count,d.sourceCoverage),display:{
      version:d.version,metric,unit:'RUB',totalMinor:d.totalMinor,groups,coverageBasis:'declared_source_dates',sourceCoverage:d.sourceCoverage,
    }};
  }catch{return null;}
}
