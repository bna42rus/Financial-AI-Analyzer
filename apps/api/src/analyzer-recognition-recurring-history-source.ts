/** Pure historical projection and source recipe. No route, C10 or data read is exposed here. */
import { proveRecognitionDailyCalendarDays } from './analyzer-recognition-ledger-daily.ts';
import { recognitionCivilRangeCandidates } from './analyzer-recognition-civil-range.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { pgRevision, recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { Query } from '../../../packages/analyzer/src/registry.ts';
import { calendarDay } from '../../../packages/finance-core/src/budgets.ts';
import { createOperationSelector, operationPartMatches } from '../../../packages/finance-core/src/operations.ts';
import type { OperationRow, OperationsCatalog } from '../../../packages/finance-core/src/operations.ts';
import { metricAmount } from '../../../packages/finance-core/src/metrics.ts';
import { dateFact, operationDay } from '../../../packages/finance-core/src/model.ts';
import { safeText } from '../../../packages/privacy/src/text.ts';

type Scope=Readonly<{ownerId:string;generation:string;dataRevision:string}>;
type HistoricalPeriod=Readonly<{start:string;end:string}>;
type Recipe=Readonly<{frame:RecognitionExtractionSource['frame'];period:HistoricalPeriod; query:Query;
  scope:Scope;timezone:string;effect:'none';coverage:'observed_only';
  sourceSpans:readonly {role:string;start:number;end:number}[]}>;
export type HistoricalRecurringRecipe=Recipe;
export function isCurrentHistoricalRecurringRecipe(recipe:Recipe,source:RecognitionExtractionSource){
  return issued.get(recipe)===source&&isIssuedRecognitionExtractionSource(source);
}

type Snapshot=Readonly<{scope:Scope;catalog:OperationsCatalog;rows:readonly OperationRow[];unresolvedRepeatIds:readonly string[]}>;
const issued=new WeakMap<Recipe,RecognitionExtractionSource>();
const decline=(reason:string)=>({status:'unavailable' as const,reason});
const dayMs=86400000,maxDays=366,maxRows=3000,maxParts=16000,maxGroups=50;
const historyHead=/^ *(покажи|найди)([ \t\u00a0\u202f]+)(повторные(?:[ \t\u00a0\u202f]+)(?:платежи|списания)|регулярные[ \t\u00a0\u202f]+платежи|кандидатов[ \t\u00a0\u202f]+на[ \t\u00a0\u202f]+регулярные[ \t\u00a0\u202f]+платежи)[ \t\u00a0\u202f]+/diu;
const integer=/^(?:0|[1-9]\d*)$/u;
const inWindow=(p:HistoricalPeriod,day:string)=>day>=p.start&&day<p.end;
function capError(error:unknown){
  if(error instanceof RecognitionWorkLimit)return decline('work_limit');
  if(error instanceof TypeError||error instanceof RangeError)return decline('unsupported_history_source');
  throw error;
}

/** C04 component: prove the original retrospective purpose and completed
 * civil window. No downstream graph node or capability is issued. */
export function proveHistoricalRecurringSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget) {
  try{
    if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
       basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
       !recognitionHasUnfilteredLedgerScope(basis)||typeof basis.ownerId!=='string'||!basis.ownerId||
       typeof basis.generation!=='string'||!basis.generation||!pgRevision(basis.dataRevision)||
       typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return decline('unproved_history_basis');
    const {text,lexical,syntax}=source.evidence;
    if(text.length>512||syntax.length||lexical.some(x=>x.kind==='entity'))return decline('unproved_history_phrase');
    dateFact({precision:'instant',instant:basis.asOf});
    const end=text.trimEnd().replace(/[.?!]$/u,'').trimEnd().length;
    const h=historyHead.exec(text.slice(0,end));
    if(!h)return decline('unproved_history_phrase');
    budget.tick(text.length+lexical.length);
    const candidates=recognitionCivilRangeCandidates(source.evidence,budget,h[0].length,end).filter(p=>p.end===end);
    if(candidates.length!==1)return decline('unproved_history_interval');
    const p=candidates[0]!,today=calendarDay(new Date(basis.asOf),basis.timezone);
    const size=(Date.parse(p.period.end)-Date.parse(p.period.start))/dayMs;
    if(size<1||size>maxDays||p.period.end>today)return decline('history_interval_not_completed');
    // These are civil labels; use the existing named-zone witness to refuse
    // skipped days rather than converting any requested day into an instant.
    if(proveRecognitionDailyCalendarDays(p.period,basis.timezone,budget)!==size)return decline('history_calendar_unproved');
    const query=readCapability.parse({name:'query_finances',metric:'gross_expenses',grouping:'merchant',comparison:'none',
      options:{purpose:'recurring'},filter:{from:p.period.start,through:new Date(Date.parse(p.period.end)-dayMs).toISOString().slice(0,10)}});
    const [a,z]=h.indices![1]!,[c,d]=h.indices![3]!;
    const recipe=freezeRecognitionValue({frame:source.frame,period:p.period,timezone:basis.timezone,query,effect:'none' as const,
      coverage:'observed_only' as const,scope:{ownerId:basis.ownerId,generation:basis.generation,dataRevision:basis.dataRevision},
      sourceSpans:[{role:'intent',start:a,end:z},{role:'history_recurring',start:c,end:d},{role:'period',start:p.start,end:p.end}]});
    issued.set(recipe,source);
    return {status:'proved_history_source' as const,recipe};
  }catch(error){return capError(error);}
}

/** Pure part of C09. A snapshot with matching metadata is NOT database
 * authority. The guarded sealed adapter supplies real owned data and validates
 * the ancestry of every contributor after this bounded descriptive reduction. */
export function projectObservedRecurringHistory(recipe:Recipe,snapshot:Snapshot,budget:RecognitionWorkBudget,
 observe?:(row:OperationRow,projectedMinor:bigint)=>void) {
  try{
    const source=issued.get(recipe);
    if(!source||!isIssuedRecognitionExtractionSource(source)||snapshot.scope.ownerId!==recipe.scope.ownerId||
       snapshot.scope.generation!==recipe.scope.generation||snapshot.scope.dataRevision!==recipe.scope.dataRevision)
      return decline('history_snapshot_mismatch');
    const {query,period}=recipe;
    const accounts=new Set(snapshot.catalog.accounts.map(x=>x.id)),unique=new Set<string>();
    const unresolved=new Set(snapshot.unresolvedRepeatIds);
    if(snapshot.rows.length>maxRows||snapshot.unresolvedRepeatIds.length>maxRows)return decline('history_selection_limit');
    budget.tick(snapshot.catalog.accounts.length+snapshot.unresolvedRepeatIds.length);
    const earliest=Date.parse(period.start)-dayMs,latest=Date.parse(period.end)+dayMs;
    let parts=0;
    for(const row of snapshot.rows){
      budget.tick(1+row.parts.length);parts+=row.parts.length;
      if(parts>maxParts)return decline('history_selection_limit');
      if(unique.has(row.id)||!accounts.has(row.accountId)||
         new Set(row.parts.map(p=>p.id)).size!==row.parts.length)return decline('history_canonical_scope_unproved');
      unique.add(row.id);
      if(row.date.precision!=='instant')continue;
      const instant=Date.parse(row.date.instant);
      if(!Number.isFinite(instant))return decline('history_calendar_unproved');
      if(instant<earliest||instant>=latest)continue;
      const sourceDay=operationDay(row.date),profileDay=calendarDay(new Date(instant),recipe.timezone);
      if(row.date.sourceOffsetMinutes==null||inWindow(period,sourceDay)!==inWindow(period,profileDay)||
         inWindow(period,sourceDay)&&sourceDay!==profileDay)return decline('history_calendar_unproved');
    }
    const selected=createOperationSelector([...snapshot.rows],snapshot.catalog)(query.filter);
    const labels=new Map<string,{count:number;total:bigint}>();
    let total=0n,count=0;
    for(const row of selected){
      budget.tick(1+row.parts.length);
      const n=row.parts.reduce((sum,part)=>sum+(part.included&&operationPartMatches(part,row,query.filter)?
        metricAmount('gross_expenses',part,row):0n),0n);
      if(n===0n)continue;
      if(n<0n||!inWindow(period,operationDay(row.date)))return decline('history_projection_unproved');
      if(unresolved.has(row.id)||row.reviewReasons.includes('possible_duplicate'))return decline('history_duplicate_unproved');
      total+=n;count++;observe?.(row,n);
      const label=row.classification.merchant.value.trim();
      if(!label)continue;
      const existing=labels.get(label)??{count:0,total:0n};existing.count++;existing.total+=n;labels.set(label,existing);
    }
    if(!count)return decline('history_no_observed_expenses');
    const cleaned=new Set<string>();
    const groups=[...labels].filter(([,v])=>v.count>=2).map(([label,v])=>{
      const merchant=safeText(label,160).trim();
      if(!merchant||cleaned.has(merchant))throw new TypeError('HISTORY_LABEL_COLLISION');
      cleaned.add(merchant);
      return {merchant,count:v.count,totalMinor:v.total.toString()};
    }).sort((a,b)=>BigInt(a.totalMinor)===BigInt(b.totalMinor)?a.merchant.localeCompare(b.merchant,'ru'):
      BigInt(a.totalMinor)>BigInt(b.totalMinor)?-1:1);
    if(groups.length>maxGroups)return decline('history_display_limit');
    const value=total.toString();
    if(!integer.test(value))return decline('history_projection_unproved');
    return freezeRecognitionValue({status:'observed_history_projection' as const,query,
      analysis:{value,count,recurring:groups},
      meaning:'История по известным операциям; повтор не доказывает подписку, план, следующий платёж или экономию.',
      referenceEligible:false,effect:'none' as const,coverage:'observed_only' as const});
  }catch(error){return capError(error);}
}
