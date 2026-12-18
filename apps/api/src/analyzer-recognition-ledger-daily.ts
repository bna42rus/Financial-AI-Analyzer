import { isDeepStrictEqual } from 'node:util';
import { roundSignedRatio } from '../../../packages/analyzer/src/calculator-math-core.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import type { AnalysisResult } from '../../../packages/analyzer/src/analysis.ts';
import type { Answer } from '../../../packages/analyzer/src/types.ts';
import { readCapability } from '../../../packages/analyzer/src/registry.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionExecutionDescriptors, recognitionExecutionKey, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import type { RecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import { recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Evidence = RecognitionExtractionSource['evidence'];
type Span = Readonly<{ start: number; end: number }>;
type CalendarMeanCore = Readonly<{
  metric: Span & { key: 'expenses' };
  core: Span;
  denominator: Span;
}>;
export const dailyLedgerSignature = { action: 'compute', subject: 'report', operation: 'mean' } as const;
export const dailyLedgerExecutionKey = recognitionExecutionKey(dailyLedgerSignature);
export const dailyLedgerParameter = 'analysis.calendarDailyMean';
const registered = recognitionExecutionDescriptors().some(d => d.owner === 'ledger' &&
  recognitionExecutionKey(d.signature) === dailyLedgerExecutionKey);

const space = /[ \t\u00a0\u202f]/u;
const wordChar = /[\p{L}\p{M}\p{N}_]/u;
const control = /[\p{Cf}\p{Cc}]/u;
const folded = (s: string) => s.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
// Word-level grammatical inflections absent from the pinned dictionary.
// They apply only in the positions below, never globally as intent aliases.
const inflectedExpensePredicate = new Set(['трачу', 'тратим', 'расходую', 'расходуем', 'потратил', 'потратила', 'потратили']);
const amountMetrics = new Set(['расходы', 'траты', 'чистые расходы', 'расходов', 'трат', 'расход', 'потрачено']);
const means = new Set(['среднее', 'средние', 'средний', 'средняя', 'в среднем']);
const computeInflections = new Set(['посчитай', 'посчитайте', 'подсчитай', 'рассчитай', 'рассчитайте', 'вычисли']);

/** Parse the proved head/denominator of a *single* daily mean clause. The
 * shared ledger calendar parser must consume its entire remaining period.
 * No inferred filters, negation, grouping by days, or operation count.
 * Offsets retain their meanings in the original issued extraction. */
export function recognitionDailyMeanCores(evidence: Evidence, budget: RecognitionWorkBudget, begin = 0, end = evidence.text.length): CalendarMeanCore[] {
  const { text } = evidence;
  if (!registered || !Number.isSafeInteger(begin) || !Number.isSafeInteger(end) || begin < 0 || end <= begin ||
      end > text.length || evidence.syntax.length || evidence.incomplete.length ||
      control.test(text.slice(begin,end).replaceAll('\t',''))) return [];
  const lexical = new Map<number, Evidence['lexical'][number][]>();
  for (const token of evidence.lexical) {
    budget.tick();
    if (token.end <= begin || token.start >= end) continue;
    if (token.start < begin || token.end > end || token.quoted || token.kind === 'entity') return [];
    const at = lexical.get(token.start);
    if (at) at.push(token); else lexical.set(token.start,[token]);
  }
  const skip = (start: number) => {
    while (start < end && space.test(text[start]!)) { budget.tick(); start++; }
    return start;
  };
  function token(at: number) {
    const start = skip(at);
    let next = start;
    while (next < end && wordChar.test(text[next]!)) { budget.tick(); next++; }
    return next === start ? null : { start, end: next, word: folded(text.slice(start,next)) };
  }
  function word(at: number, choices: readonly string[]) {
    const t = token(at);
    return t && choices.includes(t.word) ? t : null;
  }
  function tags(at: number, kind: string, key: string) {
    const rows = lexical.get(skip(at)) ?? [];
    budget.tick(rows.length+1);
    return rows.filter(r=>r.kind===kind&&r.key===key);
  }
  function meanEnd(at: number) {
    const rows = tags(at,'operation','mean').filter(r=>means.has(folded(text.slice(r.start,r.end)).replace(/[ \t\u00a0\u202f]+/gu,' ')));
    // Productive agreement with the plural expense measure, not a second meaning.
    const plural = word(at,['средние']);
    return [...new Set([...rows.map(r=>r.end), ...(plural?[plural.end]:[])])];
  }
  const start = skip(begin);
  const prefixes = [start,...tags(start,'action','compute').filter(r=>computeInflections.has(folded(text.slice(r.start,r.end)))).map(r=>r.end)];
  const heads: { metric: Span & { key: 'expenses' }; at: number; explicitMean: boolean }[] = [];
  for (const prefix of prefixes) {
    for (const marker of tags(prefix,'marker','request_quantity')) {
      if (folded(text.slice(marker.start,marker.end))!=='сколько') continue;
      for (const head of [marker.end,...meanEnd(marker.end)]) {
        const verb = token(head);
        if (verb && inflectedExpensePredicate.has(verb.word)) heads.push({metric:{start:verb.start,end:verb.end,key:'expenses'}, at:verb.end, explicitMean:head!==marker.end});
      }
    }
    for (const head of [prefix,...meanEnd(prefix)]) {
      for (const m of tags(head,'metric','expenses')) {
        const surface=folded(text.slice(m.start,m.end)).replace(/[ \t\u00a0\u202f]+/gu,' ');
        if (!amountMetrics.has(surface)) continue;
        heads.push({ metric:{start:m.start,end:m.end,key:'expenses'},at:m.end,explicitMean:head!==prefix });
      }
    }
  }
  const candidates = new Map<string,CalendarMeanCore>();
  for (const head of heads) {
    for (const afterMean of [head.at,...meanEnd(head.at)]) {
      const prep = word(afterMean,['за','в','на']);
      if (!prep) continue;
      const calendar = word(prep.end,['календарный']);
      const day = word(calendar?.end??prep.end,['день']);
      if (!day || tags(day.start,'unit','day').every(t=>t.end!==day.end)) continue;
      const zeroStart = skip(day.end), afterComma = skip(zeroStart+(text[zeroStart]===','?1:0));
      const first = word(afterComma,['включая','учитывая','с']);
      const zeroMode = first?.word==='с' ? word(first.end,['учетом']) : first;
      const plural = zeroMode && word(zeroMode.end,['дни','дней']);
      const without = plural && word(plural.end,['без']);
      const operations = without && word(without.end,['операций','покупок','трат']);
      // Require either an explicit calendar denominator, a proved mean (not
      // demand for last day's sum), or inclusion of empty calendar days.
      const all = word(afterComma,['по']);
      const every = all && word(all.end,['всем']);
      const civilDays = every && word(every.end,['календарным']);
      const days = civilDays && word(civilDays.end,['дням']);
      if (!calendar && !operations && !days && !head.explicitMean && afterMean===head.at) continue;
      const basisEnd=operations?.end??days?.end??day.end;
      const comma=skip(basisEnd);
      const coreEnd=text[comma]===','?comma+1:basisEnd;
      candidates.set([head.metric.start,head.metric.end,prep.start,basisEnd,coreEnd].join(':'),
        {metric:head.metric,core:{start,end:coreEnd},denominator:{start:prep.start,end:basisEnd}});
    }
  }
  return [...candidates.values()];
}

type Extent = Readonly<{ from: string; through: string }>;
type SharedRead = Readonly<{
  range: Extent;
  period: Readonly<{ start: string; end: string }>;
  query: ReturnType<typeof readCapability.parse>;
}>;
/** Use the same half-open interval converter and current-basis guard as the
 * ledger sum, but admit only the exact registry-approved mean projection. */
export function dailyRecognitionQuery(input: JsonObject, shared: (sumInput: JsonObject) => SharedRead | null): SharedRead | null {
  if (!registered || input[dailyLedgerParameter] !== true || input['analysis.metric'] !== 'expenses' ||
      !Object.hasOwn(input,'rows') || Object.keys(input).some(k=>!['analysis.metric',dailyLedgerParameter,'rows'].includes(k))) return null;
  const entry=shared({'analysis.metric':'expenses',rows:input.rows!});
  if (!entry || entry.query.metric!=='expenses' || entry.query.grouping!=='none' || entry.query.comparison!=='none' ||
      entry.query.filter.from!==entry.range.from || entry.query.filter.through!==entry.range.through) return null;
  const options={analysisMode:'calendar_daily_mean',statistic:'mean'} as const;
  return {...entry,query:readCapability.parse({...entry.query, options})};
}

const integer = /^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u;
/** Project the trusted reader's already-computed average and period sum
 * separately. This nonreferenceable result never becomes report.total or a
 * claimed complete zero. Exact/partial source policy remains in shared ports. */
export function verifiedDailyMeanDisplay(answer: Answer, extent: Extent) {
  const {query,analysis}=answer;
  if (!query || !analysis || query.metric!=='expenses' || query.grouping!=='none' || query.comparison!=='none' ||
      query.options?.analysisMode!=='calendar_daily_mean' || query.options.statistic!=='mean' ||
      query.filter.from!==extent.from || query.filter.through!==extent.through ||
      analysis.analysisMode!=='calendar_daily_mean' || analysis.statistic!=='mean' || analysis.unit!=='money' ||
      typeof analysis.value!=='string' || !integer.test(analysis.value) || !integer.test(analysis.sum) ||
      answer.result?.totals.expenses!==analysis.sum ||
      typeof analysis.calendarDays!=='number' || !Number.isSafeInteger(analysis.calendarDays) || analysis.calendarDays<=0 ||
      !Array.isArray(analysis.notes) || analysis.notes.some(note=>typeof note!=='string')) return null;
  // Shared analyzer produces these per-operation statistics as implementation
  // detail. They are not per-day aggregates and do not belong in this result.
  return {query,analysis:{...analysis,mean:null,median:null,minimum:null,maximum:null}};
}

export const dailyLedgerDisplayLocator = 'ledger_calendar_daily_mean';

type CivilPeriod=Readonly<{start:string;end:string}>;
/** A denominator counts actual named-zone calendar days, not elapsed time
 * or just validated endpoints. UTC here only enumerates Gregorian labels;
 * Intl must witness each label at a real UTC instant in the recorded zone.
 * A short or repeated day counts once; a skipped/unproved day refuses the
 * entire mean rather than guessing its denominator or changing the period. */
export function proveRecognitionDailyCalendarDays(period:CivilPeriod,zone:string,budget?:RecognitionWorkBudget):number|null{
  let format:Intl.DateTimeFormat;
  try{
    if(!/^(?:UTC|[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)+)$(?![\s\S])/u.test(zone) ||
       period.start.startsWith('0000-')||period.end.startsWith('0000-')||period.start>=period.end)return null;
    dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
    format=new Intl.DateTimeFormat('en-CA',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',era:'short',
      year:'numeric',month:'2-digit',day:'2-digit'});
  }catch{return null;}
  const cursor=new Date(period.start+'T12:00:00.000Z');
  function labelAt(instant:number){
    budget?.tick();
    const parts=Object.fromEntries(format.formatToParts(new Date(instant)).map(p=>[p.type,p.value]));
    return parts.era==='AD'&&parts.year&&parts.year.length<=4?parts.year.padStart(4,'0')+'-'+parts.month+'-'+parts.day:null;
  }
  let count=0;
  for(let label=period.start;label<period.end;label=cursor.toISOString().slice(0,10)){
    if(count===maxStatementCoverageDays)return null;
    const instant=cursor.getTime(),hour=3_600_000;
    // Most days have a noon-UTC witness. Look more closely only around a
    // date-line shift or historical truncated day. A sampled witness is
    // positive evidence, not an extrapolation from neighbouring offsets.
    let found=labelAt(instant)===label||labelAt(instant-6*hour)===label||labelAt(instant+6*hour)===label;
    for(let i=1;!found&&i<=36;i++){
      if(i!==6)found=labelAt(instant-i*hour)===label||labelAt(instant+i*hour)===label;
    }
    if(!found)return null;
    count++;
    cursor.setUTCDate(cursor.getUTCDate()+1);
  }
  return count||null;
}

type DailyExecution=Awaited<ReturnType<typeof executeRecognitionPlan>>;
type DailyOutput = DailyExecution['outputs'][number]['outputs'][number];
type Metadata = Required<Pick<Answer, 'query' | 'analysis'>>;
const object = (v: JsonValue|undefined): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v);
const money = (v: JsonValue|undefined): v is string => typeof v === 'string' && v.length <= 64 && integer.test(v);
/** Rehydrate only the exact stage-owned daily display receipt. C10 also
 * compares this projection to the actual answer before any commit. */
export function recognitionLedgerDailyMetadata(output: DailyOutput): Metadata | null {
  const fact=output.fact;
  if(output.key!==recognitionResultKey || fact.quality==='unavailable' || fact.type!=='display_result' ||
     fact.role!=='display'||fact.referenceEligible||!object(fact.value)||Object.keys(fact.value).length!==2) return null;
  const {locator,owner,scope,source,flow,unit,encoding,metric,period,queryDigest}=fact.provenance;
  if(locator!==dailyLedgerDisplayLocator||owner!=='ledger'||scope!=='known_workspace_accounts'||source!=='workspace_ledger'||
      flow!=='daily_rate'||unit!=='RUB'||encoding!=='minor_integer_string'||metric!=='expenses'||!object(period)||
      Object.keys(period).length!==2||typeof period.start!=='string'||typeof period.end!=='string'||period.start>=period.end) return null;
  const a=fact.value.analysis;
  if(!object(a))return null;
  const {version,analysisMode,statistic,unit: analysisUnit,value,sum,count,mean,median,minimum,maximum,notes,calendarDays}=a;
  if(Object.keys(a).length!==13 || version!=='cashneuro-analysis/1'|| analysisMode!=='calendar_daily_mean'||
     statistic!=='mean'||analysisUnit!=='money'||!money(value)||!money(sum)||typeof count!=='number'||
     !Number.isSafeInteger(count)||count<0||mean!==null||median!==null||minimum!==null||maximum!==null||
     !Array.isArray(notes)||notes.some(n=>typeof n!=='string')||
     !isDeepStrictEqual(notes,fact.quality==='partial'?['Полнота выписок не подтверждена.']:[]) ||
     typeof calendarDays!=='number'||!Number.isSafeInteger(calendarDays)||calendarDays<1 ||
     fact.quality==='partial'&&(sum==='0'||value==='0'))return null;
  try {
    dateFact({precision:'day',date:period.start});
    dateFact({precision:'day',date:period.end});
    const dayMs=86_400_000, from=Date.parse(period.start), end=Date.parse(period.end);
    if((end-from)/dayMs!==calendarDays||
        roundSignedRatio(BigInt(sum),BigInt(calendarDays)).toString()!==value)return null;
    const through=new Date(end-dayMs).toISOString().slice(0,10);
    const query=readCapability.parse({name:'query_finances',metric,grouping:'none',comparison:'none',
      filter:{from:period.start,through},options:{analysisMode,statistic}});
    if(recognitionDigest(query)!==queryDigest||!isDeepStrictEqual(fact.value.query,query))return null;
    const analysis: AnalysisResult={version,analysisMode,statistic,unit:analysisUnit,value,sum,count,mean,median,minimum,maximum,
      calendarDays,notes: [...notes] as string[]};
    return {query,analysis};
  }catch{return null;}
}

/** Independently recheck the divisor of an authenticated stored daily output.
 * Older correctly signed arithmetic may still have counted a nonexistent
 * interior date; other financial reports and calculators are unchanged. */
export function currentRecognitionDailyCalendar(execution:DailyExecution|null,zone:string):boolean{
  for(const root of execution?.outputs??[])for(const output of root.outputs){
    const fact=output.fact;
    if(fact.quality==='unavailable')continue;
    const p=fact.provenance;
    if(p?.locator!==dailyLedgerDisplayLocator&&!(p?.owner==='ledger'&&p.flow==='daily_rate'))continue;
    const metadata=recognitionLedgerDailyMetadata(output),period=p.period;
    if(!metadata||!object(period)||typeof period.start!=='string'||typeof period.end!=='string'||
      proveRecognitionDailyCalendarDays({start:period.start,end:period.end},zone)!==metadata.analysis.calendarDays)return false;
  }
  return true;
}
