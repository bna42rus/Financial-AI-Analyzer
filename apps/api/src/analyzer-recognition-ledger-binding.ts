import {ledgerRefreshParentPin,ledgerRefreshRoot,ledgerRefreshSourceSpans} from './analyzer-recognition-ledger-refresh.ts';
import {ledgerMerchantRegroupRoot,ledgerMerchantRegroupSource,ledgerMerchantSlot,ledgerMerchantRegroupWholeReport} from './analyzer-recognition-ledger-regroup.ts';
import { isDeepStrictEqual } from 'node:util';
import { civilDayWindow,civilDayWindowSurfaces,completedCivilMonthWindow } from '../../../packages/analyzer/src/civil-day-window.ts';
import { profileCalendar } from '../../../packages/analyzer/src/assistant-plan.ts';
import { literalReadFilter } from '../../../packages/analyzer/src/next/read-filters.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { maxStatementCoverageDays } from '../../../packages/finance-core/src/statement-coverage.ts';
import { groupedLedgerPeriodEditRoot } from './analyzer-recognition-grouped-period-edit.ts';
import { isIssuedRecognitionIndependentSegment } from './analyzer-recognition-branch-isolation.ts';
import { isIssuedRecognitionLedgerHead, recognitionHasUnfilteredLedgerScope } from './analyzer-next-store.ts';
import type { RecognitionLedgerHead } from './analyzer-next-store.ts';
import { isRecognitionLedgerBank, readRecognitionLedgerRows, recognitionLedgerSumLabels } from './analyzer-recognition-read-contract.ts';
import { recognitionBankScopeEdit } from './analyzer-recognition-bank-scope.ts';
import type { RecognitionLedgerBank, RecognitionLedgerSumMetric } from './analyzer-recognition-read-contract.ts';
import { recognitionExecutionDescriptors, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { dailyLedgerParameter, dailyLedgerSignature, recognitionDailyMeanCores } from './analyzer-recognition-ledger-daily.ts';
import { recognitionExplicitCivilCandidates } from './analyzer-recognition-civil-range.ts';
import { compareRecognitionCoverage } from './analyzer-recognition-coverage.ts';
import { isIssuedRecognitionPresentationEnvelope } from './analyzer-recognition-presentation-envelope.ts';
import type { RecognitionPresentationEnvelope } from './analyzer-recognition-presentation-envelope.ts';
import { extractRecognitionEvidence } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionCatalogSource, isRecognitionCatalogExpenseLabel, isRecognitionCatalogExpenseRoot } from './analyzer-recognition-entity-source.ts';
import {isIssuedRecognitionCatalogExactExpenseComparisonPair,type RecognitionCatalogExactExpenseComparisonPair} from './analyzer-recognition-entity-source.ts';
import { pgRevision, recognitionObservedPrefixMaxDays } from './analyzer-recognition-read-contract.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionExpenseCategoryScope } from './analyzer-recognition-expense-category-scope.ts';
import type { ExpenseCategoryScope } from './analyzer-recognition-expense-category-scope.ts';
import { isIssuedRecognitionExpenseSubcategoryScope } from './analyzer-recognition-expense-subcategory-scope.ts';
import type { ExpenseSubcategoryScope } from './analyzer-recognition-expense-subcategory-scope.ts';
import {isIssuedRecognitionSubcategoryBreakdownScope} from './analyzer-recognition-subcategory-breakdown-scope.ts';
import type {ExpenseSubcategoryBreakdownScope} from './analyzer-recognition-subcategory-breakdown-scope.ts';
import {isIssuedRecognitionCategoryOriginScope} from './analyzer-recognition-category-origin-scope.ts';
import type {CategoryOriginScope} from './analyzer-recognition-category-origin-scope.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, RecognitionSemantic } from './analyzer-recognition-wire.ts';
import type { VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';
import { recognitionUnsignedWordCardinal, recognitionUnsignedCalendarDayCardinal } from './analyzer-recognition-word-numbers.ts';

type Evidence = RecognitionExtractionSource['evidence'];
type Span = Readonly<{ start: number; end: number }>;
export type RecognitionLedgerSegment = Span & Readonly<{ id: string }>;
type Metric = RecognitionLedgerSumMetric;
type Period = Readonly<{ start: string; end: string }>;
type MetricHit = Span & { key: Metric };
type MonthReference = Readonly<{ month: number; days?: Readonly<{first:number;last:number}> }>;
type PeriodRead = Period | MonthReference;
type BankHit=Span & {key:RecognitionLedgerBank};
type Parsed = Readonly<{ metric: MetricHit; core: Span; period: PeriodRead; periodSpan: Span; ownerSummary?:true; dailyDenominator?: Span; grouping?: Span; bank?:BankHit; choiceOperator?:Span }>;
type PeriodEdit = Readonly<{ marker: Span; period: PeriodRead; periodSpan: Span; groupedOnly?:true }>;
type ParsedPeriod = Readonly<{ span: Span; period: PeriodRead; grouping?: Span; previousClosedMonth?:true }>;
type ObservedPeriod = Readonly<{kind:'today'|'this_week'}>|Readonly<{kind:'last_days';days:number}>;
type ParsedObserved = Readonly<{metric:MetricHit; core:Span; period:ObservedPeriod; periodSpan:Span}>;
type ParsedTurn = Readonly<{ standalone: Parsed[]; edits: PeriodEdit[]; periods: ParsedPeriod[]; observed:ParsedObserved[] }>;
type Coverage = Parameters<typeof compareRecognitionCoverage>[0];
type Atom = Coverage['claims'][number]['atom'];
type Obligation = Coverage['obligations'][number];
type Proven = Readonly<{ status: 'proven'; mode: 'standalone' | 'edit' | 'ledger_refresh' | 'category_groups' | 'merchant_groups' | 'merchant_regroup' | 'grouped_period_edit' | 'owner_income_summary' | 'fresh_ledger_metric'; frame: RecognitionSourceFrame; expectedTask: JsonObject;
  semantic: RecognitionSemantic; node: VerifiedRecognitionNode; obligations: readonly Obligation[];
}>;
type ProofSource = Readonly<{ source: RecognitionExtractionSource; head?: RecognitionLedgerHead; inheritedYear?: number }>;
const proofs = new WeakMap<Proven, ProofSource>();
const metrics = new Set(Object.keys(recognitionLedgerSumLabels));
const dayMs = 86_400_000;
const months = new Map([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
  'october', 'november', 'december',
].map((month, i) => ['calendar.month.' + month, i + 1]));
const monthKeys = new Set(months.keys());
const units = new Set(['day', 'week', 'month', 'quarter', 'year']);
const signature = { action: 'compute', subject: 'report', operation: 'sum' } as const;
const total = 'report.total';
const descriptor = recognitionExecutionDescriptors().find(row => row.owner === 'ledger' &&
  row.signature.action === signature.action && row.signature.subject === signature.subject &&
  row.signature.operation === signature.operation && row.outputs.some(output => output.key === total));
const nodeId = 'ledger-total';
const scope = 'known_workspace_accounts';
// One authenticated recipe with one visible root and one registered scalar
// period value slot. Aliases are local to the authenticated turn; nothing
// historical is put in the expanded Plan or carried to another turn.
const headAlias = 'h1', periodSlotAlias = 's1', bankSlotAlias='s2';
const contextEditKey = new Set(['context.mode.edit']);
// These registered operator forms continue a read. Other edit lexemes
// ("измени", "а если") do not prove a read/recomputation in this slice.
const explicitReadContinuation = new Set(['а теперь', 'а теперь пересчитай']);
// Narrow C04 obligations, populated only after the private proof checks below.
// The schema decoder rejects extra fields; registry/metric/checks come from
// the registered total occurrence; access is the issued, current, initial
// workspace *source scope*, not authorization to read or perform an effect.
// Calendar is the completed typed interval with both exact endpoints. Logic,
// dependencies, presentation and effects follow from whole-text coverage and
// the one exact read-only aggregate shape (no extra filters, refs, output
// overrides, or commands). These are not claims about database completeness.
const hard = {
  schema: 'pass', registry: 'pass', access: 'pass', roles: 'pass', calendar: 'pass', logic: 'pass',
  dependencies: 'pass', presentation: 'pass', effects: 'pass',
} as const;
const horizontal = /[ \t\u00a0\u202f]/u;
const wordChar = /[\p{L}\p{M}\p{N}_]/u;
const continuation = /^[ \t\u00a0\u202f]*а(?![\p{L}\p{M}\p{N}_])/iu;
// A bare temporal operator can introduce an entire civil-period edit or
// a proved previous completed month for a current grouped report. It does
// not on its own authorize a lookup, a new task, or a wider relative period.
const civilContinuation = /^[ \t\u00a0\u202f]*теперь(?![\p{L}\p{M}\p{N}_])/iu;
const terminal = /^[.?!]$/u;
// Clause ids are explicit Semantic /9 NewTask names, not generated Plan or
// historic reference aliases. Canonical schema validation also runs in prove().
const segmentId = /^(?!_ctx|h[0-9]+$(?![\s\S]))[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$(?![\s\S])/u;
function safeLexicalCut(text: string, offset: number) {
  if (offset === 0 || offset === text.length) return true;
  const before = Array.from(text.slice(Math.max(0, offset - 2), offset)).at(-1)!;
  const after = String.fromCodePoint(text.codePointAt(offset)!);
  return !(/[\uD800-\uDBFF]/u.test(before) && /[\uDC00-\uDFFF]/u.test(after)) &&
    !(wordChar.test(before) && wordChar.test(after)) && !/^\p{M}/u.test(after);
}
const surface = (text: string) => text.toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
type PreviousAgreement = 'm_acc' | 'f_acc' | 'm_prep';
// Lexeme-level grammar over independently extracted v4 spans, not query
// exceptions. Dictionary role codes do not distinguish case/number.
const previousAdjectives = new Map<string, PreviousAgreement>([
  ['прошлый', 'm_acc'], ['предыдущий', 'm_acc'], ['минувший', 'm_acc'],
  ['прошлую', 'f_acc'], ['предыдущую', 'f_acc'], ['прошлом', 'm_prep'], ['предыдущем', 'm_prep'],
]);
const previousNouns: Readonly<Record<string, ReadonlyMap<string, PreviousAgreement>>> = {
  day: new Map([['день', 'm_acc'], ['дне', 'm_prep']]),
  week: new Map([['неделю', 'f_acc']]),
  month: new Map([['месяц', 'm_acc'], ['месяце', 'm_prep']]),
  quarter: new Map([['квартал', 'm_acc'], ['квартале', 'm_prep']]),
  year: new Map([['год', 'm_acc'], ['году', 'm_prep']]),
};
// A calculation verb can take the registered expenses/income measure. A
// search, comparative, analytic or approximate action doesn't imply a sum.
const arithmeticRequests = new Set([
  'посчитай', 'посчитайте', 'посчитать', 'рассчитай', 'рассчитайте', 'рассчитать',
  'подсчитай', 'подсчитать', 'вычисли', 'вычислить',
]);
const amountNouns = new Set(['сумма', 'суммы', 'сумму']);
const moneyInterrogatives = new Set(['сколько', 'сколько всего']);
const moneyPredicates: Readonly<Partial<Record<Metric, ReadonlySet<string>>>> = {
  expenses: new Set(['потрачено', 'потратил', 'потратила', 'потратили', 'истратил', 'истратил деньги']),
  income: new Set(['заработал', 'заработала', 'заработано']),
  loan_payments: new Set(['выплатил по кредитам']),
};

// A first-person singular pronoun qualifies the signed-in speaker, not a
// separate owner filter. It may attach only to a registered, finite personal
// money predicate (never a passive/plural, a count noun or someone else's name).
const speakerMoneyPredicates=new Set(['потратил','потратила','истратил','истратил деньги',
  'заработал','заработала']);

const interval = (start: string, end: string): Period => ({ start, end });
class CalendarRefusal extends Error {}
function civil(iso: string) {
  try {
    if (iso.startsWith('0000-')) throw new CalendarRefusal();
    dateFact({ precision: 'day', date: iso });
    return new Date(iso + 'T00:00:00.000Z');
  } catch { throw new CalendarRefusal(); }
}
function iso(date: Date) {
  const year = date.getUTCFullYear();
  if (!Number.isInteger(year) || year < 1 || year > 9999) throw new CalendarRefusal();
  return date.toISOString().slice(0, 10);
}
const first = (year: number, month: number) => iso(new Date(new Date(0).setUTCFullYear(year, month - 1, 1)));
const shiftDays = (date: string, days: number) => iso(new Date(+civil(date) + days * dayMs));
function shiftMonths(date: string, months: number) {
  const d = civil(date);
  return iso(new Date(d.setUTCMonth(d.getUTCMonth() + months)));
}
function previous(today: string, unit: string): Period {
  const d = civil(today), year = d.getUTCFullYear(), mo = d.getUTCMonth() + 1;
  if (unit === 'day') return interval(shiftDays(today, -1), today);
  if (unit === 'week') {
    const monday = shiftDays(today, -((d.getUTCDay() + 6) % 7));
    return interval(shiftDays(monday, -7), monday);
  }
  if(unit==='month'){
    const window=completedCivilMonthWindow(today,1);
    if(!window)throw new CalendarRefusal();
    return window;
  }
  const span = unit === 'quarter' ? 3 : unit === 'year' ? 12 : 0;
  if (!span) throw new CalendarRefusal();
  const base = first(year, Math.floor((mo - 1) / span) * span + 1);
  return interval(shiftMonths(base, -span), base);
}

/** For civil-day bounds, do not silently let a nonexistent or repeated
 * local midnight choose an instant (for example a skipped Pacific date).
 * Derive offsets from IANA for the neighborhood of that bound, then accept
 * only exact round trips to the requested wall time. Not a new period policy. */
function boundaryUnique(day: string, zone: string, budget: RecognitionWorkBudget) {
  const localFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const stamp = (value: number) => {
    const parts = Object.fromEntries(localFormat.formatToParts(new Date(value)).map(p => [p.type, p.value]));
    return parts.year!.padStart(4, '0') + '-' + parts.month + '-' + parts.day +
      'T' + parts.hour + ':' + parts.minute + ':' + parts.second;
  };
  const time = +civil(day), offsets = new Set<number>();
  for (let hour = -36; hour <= 36; hour += 6) {
    budget.tick();
    const at = time + hour * 3_600_000;
    const shifted = Date.parse(stamp(at) + 'Z');
    if (!Number.isFinite(shifted)) throw new CalendarRefusal();
    offsets.add(shifted - at);
  }
  let matches = 0;
  for (const offset of offsets) {
    budget.tick();
    if (stamp(time - offset) === day + 'T00:00:00') matches++;
  }
  return matches === 1;
}

/** All tokens come from the already issued v4 evidence. Only closed grammatical
 * operators (continuation conjunction, local prepositions and punctuation)
 * consume otherwise untagged text; this is a whole-turn grammar. */
function parse(evidence: Evidence, today: string, budget: RecognitionWorkBudget, mode: 'standalone' | 'edit' | 'comparison_period' | 'category_groups' | 'observed' | 'fresh_metric' | 'output_choice',
  segment?: RecognitionLedgerSegment, detachedQuotes:readonly Span[]=[], permitUnqualifiedCivilWindow=false, feeRoleConflict?:Span,
  separateSyntax=false): ParsedTurn {
  const { text } = evidence;
  const empty = { standalone: [], edits: [], periods: [], observed: [] };
  const begin = segment?.start ?? 0, limit = segment?.end ?? text.length;
  const outside = (s: Span) => s.end <= begin || s.start >= limit;
  // Only an issued top-level partition proves that syntax in another clause
  // cannot enclose this range. Arbitrary substrings keep the stricter rule.
  budget.tick(evidence.syntax.length);
  const syntax=separateSyntax?evidence.syntax.filter(token=>!outside(token)):evidence.syntax;
  if(evidence.incomplete.length||syntax.length!==detachedQuotes.length||syntax.some((token,i)=>{
    const quote=detachedQuotes[i];
    return !quote||token.kind!=='quote'||token.start!==quote.start||token.end!==quote.end||quote.start<limit&&quote.end>begin;
  }))return empty;
  const crosses = (s: Span) => s.start < begin || s.end > limit;
  const wordCounts = new Map<number, Evidence['wordNumbers'][number]>();
  for (const n of evidence.wordNumbers) {
    budget.tick();
    if (outside(n)) continue;
    if (crosses(n)) return empty;
    wordCounts.set(n.start,n);
  }
  const byStart = new Map<number, Evidence['lexical'][number][]>();
  const numbers = new Map<number, Evidence['numbers'][number]>();
  for (const token of evidence.lexical) {
    budget.tick();
    if (outside(token)) continue;
    if (crosses(token) || token.quoted) return empty;
    if(token.kind==='entity'){
      // Only the isolated, typed ambiguity probe may inspect the possible
      // metric reading. No executable caller ever supplies this extent.
      if(!feeRoleConflict||token.start!==feeRoleConflict.start||token.end!==feeRoleConflict.end)return empty;
      continue;
    }
    const bucket = byStart.get(token.start);
    if (bucket) bucket.push(token); else byStart.set(token.start, [token]);
  }
  for (const n of evidence.numbers) {
    budget.tick();
    if (outside(n)) continue;
    if (crosses(n)) return empty;
    numbers.set(n.start, n);
  }
  const skip = (p: number) => {
    while (p < limit && horizontal.test(text[p]!)) { budget.tick(); p++; }
    return p;
  };
  function tokens(p: number, kind: string, allowed: ReadonlySet<string>) {
    const at = skip(p), rows = byStart.get(at) ?? [];
    budget.tick(rows.length + 1);
    return rows.filter(x => x.kind === kind && allowed.has(x.key));
  }
  function word(p: number, keyword: string) {
    const at = skip(p), end = at + keyword.length;
    return end <= limit && text.slice(at, end).toLocaleLowerCase('ru-RU') === keyword &&
      !wordChar.test(text[at - 1] ?? '') && !wordChar.test(text[end] ?? '') ? end : null;
  }
  function number(p: number) {
    const at = skip(p), n = numbers.get(at);
    if (!n || n.quoted || n.wordNumberSpan || wordChar.test(text[n.start - 1] ?? '') ||
        wordChar.test(text[n.end] ?? '')) return undefined;
    return n;
  }
  function monthCount(p:number){
    const at=skip(p),spelled=wordCounts.get(at),n=number(at);
    const count=spelled?recognitionUnsignedWordCardinal(spelled):
      n&&/^[0-9]{1,3}$/u.test(n.raw)&&n.alternatives.length===1&&n.alternatives[0]?.kind==='decimal'?Number(n.raw):null;
    const end=spelled?.end??n?.end;
    return count!==null&&count>=1&&count<=120&&end!==undefined&&end<limit&&horizontal.test(text[end]!)?{count,end}:null;
  }
  function date(p: number) {
    const n = number(p);
    const exact = n?.alternatives.find(a => a.kind === 'date' && a.value !== undefined);
    return n && exact ? { end: n.end, day: exact.value! } : null;
  }
  function complete(p: number) {
    const at = skip(p);
    return at === limit || (at < limit && terminal.test(text[at] ?? '') && skip(at + 1) === limit);
  }
  function banksAt(p:number):BankHit[]{
    const start=skip(p),only=word(start,'только'),prefix=word(only??start,'по');
    if(prefix===null)return [];
    const at=skip(prefix),out:BankHit[]=[];
    const allowed=/^[\p{L}\p{M} \t\u00a0\u202f-]$/u;
    for(let end=at+1;end<=Math.min(limit,at+60);end++){
      budget.tick();
      if(!allowed.test(text[end-1]!))break;
      if(horizontal.test(text[end-1]!)||wordChar.test(text[end]??''))continue;
      const bank=literalReadFilter('bank',text.slice(at,end))?.bankId;
      if(isRecognitionLedgerBank(bank))out.push({start,end,key:bank});
    }
    return out;
  }
  const groupingAt=(p:number):Span[]=>tokens(p,'enum',ledgerGroupingKeys)
    .filter(x=>{
      const v=surface(text.slice(x.start,x.end)).replace(/[ \t\u00a0\u202f]+/gu,' ');
      return x.key==='analysis.grouping.category'?v==='по категориям':merchantGroupNames.has(v);
    }).map(({start,end})=>({start,end}));
  // The civil grammar supplies only the named physical field. The initial
  // C04 token/entity exclusions, metric, whole-turn coverage and local
  // midnight checks still own admission; no clock override or data lookup.
  const civilWindows=new Map<number,ParsedPeriod>();
  const original=text.slice(begin,limit);
  if(mode!=='observed'&&/[0-9]/u.test(original)){
    budget.tick(original.length);
    for(const shape of civilDayWindowSurfaces(original)){
      budget.tick();
      const needsHeadYear=mode==='edit'&&shape.year===undefined&&(!shape.yearRel||shape.yearRel==='того же года');
      if(!shape.valid||!shape.exactMonth||shape.prefixContext||shape.yearRel&&!needsHeadYear||
        shape.year===undefined&&!permitUnqualifiedCivilWindow&&!needsHeadYear)continue;
      try{
        // A leap year is used only to reject impossible month/day shapes
        // before any head is read. It never supplies the installed year.
        const bounds=civilDayWindow(today,shape.first,shape.last,shape.month,needsHeadYear?2000:shape.year);
        if(!bounds.from||!bounds.through)throw new CalendarRefusal();
        civilWindows.set(begin+shape.start,{span:{start:begin+shape.start,end:begin+shape.end},
          period:needsHeadYear?{month:shape.month,days:{first:shape.first,last:shape.last}}:
            interval(bounds.from,shiftDays(bounds.through,1))});
      }catch(error){
        if(error instanceof CalendarRefusal||error instanceof TypeError&&error.message==='TASK_PERIOD_DAY_RANGE_DATE')continue;
        throw error;
      }
    }
  }
  // The civil prefix is a separate typed calendar role, never an ordinary
  // date-only interval whose end secretly means a clock instant.
  function observedCandidates(p:number){
    const begin=skip(p),at=word(begin,'за')??begin;
    const found:{span:Span;period:ObservedPeriod}[]=[];
    const append=(end:number,period:ObservedPeriod)=>{
      budget.tick();
      if(complete(end))found.push({span:{start:begin,end},period});
    };
    const form=(m:Span)=>surface(text.slice(m.start,m.end));
    for(const t of tokens(at,'marker',todayKey))if(form(t)==='сегодня')append(t.end,{kind:'today'});
    for(const marker of tokens(at,'marker',observedCurrentKey)){
      if(!['эту','текущую'].includes(form(marker)))continue;
      for(const unit of tokens(word(marker.end,'календарную')??marker.end,'unit',weekKey))
        if(form(unit)==='неделю')append(unit.end,{kind:'this_week'});
    }
    for(const marker of tokens(at,'marker',observedLastKeys)){
      const markerForm=form(marker);
      if(markerForm!=='последние'&&markerForm!=='последний')continue;
      const start=skip(marker.end),spelled=wordCounts.get(start),digits=number(start);
      const alternatives=digits?.alternatives;
      const count=spelled?recognitionUnsignedCalendarDayCardinal(spelled):
        digits&&/^(?:[1-9][0-9]{0,3}|[1-9][ \u00a0\u202f][0-9]{3})$/u.test(digits.raw)&&
        alternatives?.length===1&&alternatives[0]?.kind==='decimal'?Number(alternatives[0].value):null;
      const end=spelled?.end??digits?.end;
      if(count===null||!Number.isSafeInteger(count)||count<1||count>recognitionObservedPrefixMaxDays||
         end===undefined||!horizontal.test(text[end]??'')||markerForm==='последний'&&count!==1)continue;
      const few=[2,3,4].includes(count%10)&&!(count%100>=12&&count%100<=14),one=count%10===1&&count%100!==11;
      const noun=one?'день':few?'дня':'дней';
      const label=word(end,markerForm==='последний'?'календарный':'календарных');
      for(const unit of tokens(label??end,'unit',dayKey)){
        if(form(unit)!==noun)continue;
        append(unit.end,{kind:'last_days',days:count});
        const comma=skip(unit.end),including=word(text[comma]===','?comma+1:unit.end,'включая');
        if(including!==null)for(const t of tokens(including,'marker',todayKey))
          if(form(t)==='сегодня')append(t.end,{kind:'last_days',days:count});
      }
    }
    return found;
  }
  function candidates(p: number, prefixGrouping?:Span): ParsedPeriod[] {
    const out: ParsedPeriod[] = [];
    const append = (start: number, end: number, period: PeriodRead, previousClosedMonth=false) => {
      budget.tick();
      if(mode==='category_groups'){
        if(prefixGrouping){if(complete(end))out.push({span:{start,end},period,grouping:prefixGrouping});}
        else for(const grouping of groupingAt(end))if(complete(grouping.end))out.push({span:{start,end},period,grouping});
      }else if (complete(end)) out.push({span:{start,end},period,...(mode==='edit'&&previousClosedMonth?{previousClosedMonth:true as const}:{})});
    };
    const start = skip(p);
    const pref = [word(start, 'за'), word(start, 'в'), ...(mode === 'comparison_period' ? [start] : [])].filter(x => x !== null);
    for (const i of pref) {
      const explicitDate = date(i);
      if (explicitDate) append(start, explicitDate.end, interval(explicitDate.day, shiftDays(explicitDate.day, 1)));
      for (const m of tokens(i, 'enum', monthKeys)) {
        const month = months.get(m.key)!;
        const year = number(m.end);
        if (year && /^[0-9]{4}$/u.test(year.raw) && year.alternatives.length === 1 &&
            year.alternatives[0]?.kind === 'decimal' && year.raw !== '0000') {
          const from = first(Number(year.raw), month);
          append(start, year.end, interval(from, shiftMonths(from, 1)));
          for (const u of tokens(year.end, 'unit', yearKey)) {
            // An inflection of the year label follows the calendar year.
            // Cadence ("в год") or duration ("лет") does not.
            if (yearLabels.has(text.slice(u.start, u.end).toLocaleLowerCase('ru-RU')))
              append(start, u.end, interval(from, shiftMonths(from, 1)));
          }
        } else {
          // A whole named month has no year yet. The caller must choose
          // an authorized policy, not accept a guessed year here.
          append(start, m.end, { month });
        }
      }
    }
    const relatives = [{ at: start, preposition: null },
      ...(['за', 'в'] as const).flatMap(preposition => {
        const at = word(start, preposition);
        return at === null ? [] : [{ at, preposition }];
      })];
    for (const { at, preposition } of relatives) {
      for (const m of tokens(at, 'marker', relativeMarkers)) {
        const form = surface(text.slice(m.start, m.end));
        if (m.key === 'yesterday') {
          if (preposition === null || preposition === 'за' && form === 'вчера')
            append(start, m.end, previous(today, 'day'));
          continue;
        }
        const agreement = previousAdjectives.get(form);
        if (!agreement || (agreement === 'm_prep') !== (preposition === 'в')) continue;
        for (const unit of tokens(m.end, 'unit', units)) {
          if (previousNouns[unit.key]?.get(surface(text.slice(unit.start, unit.end))) === agreement)
            append(start, unit.end, previous(today, unit.key),unit.key==='month');
        }
        // «полный» selects an already supported completed month, not a
        // rolling duration; it cannot qualify another period by accident.
        if(agreement==='m_acc'||agreement==='m_prep'){
          const afterFull=word(m.end,agreement==='m_acc'?'полный':'полном');
          const beforeCalendar=afterFull??m.end;
          const afterCalendar=word(beforeCalendar,agreement==='m_acc'?'календарный':'календарном');
          const monthAt=afterCalendar??afterFull;
          if(monthAt!==null)for(const unit of tokens(monthAt,'unit',monthKey)){
            if(previousNouns.month?.get(surface(text.slice(unit.start,unit.end)))===agreement)
              append(start,unit.end,previous(today,'month'),true);
          }
        }
      }
    }
    // A rolling N-month interval is a different condition and never
    // promotes itself to a completed month. Qualifiers and month unit own
    // their original spans before the common windows are derived.
    for(const {at,preposition} of relatives){
      if(preposition==='в')continue;
      const anchors=[{at,explicitLast:false},...tokens(at,'marker',completeMonthCountMarkers)
        .filter(m=>['последние','предыдущие'].includes(surface(text.slice(m.start,m.end))))
        .map(m=>({at:m.end,explicitLast:m.key==='last_n'}))];
      for(const anchor of anchors){
        const found=monthCount(anchor.at);
        if(!found)continue;
        const {count,end}=found,isSingular=count%10===1&&count%100!==11;
        const noun=isSingular?'месяц':[2,3,4].includes(count%10)&&!(count%100>=12&&count%100<=14)?'месяца':'месяцев';
        const calendar=isSingular?'календарный':'календарных';
        const full=anchor.explicitLast?word(end,isSingular?'полный':'полных'):null;
        let monthAt=full===null?null:word(full,calendar)??full;
        if(monthAt===null)for(const [one,many] of completedMonthParticiples){
          const named=word(end,isSingular?one:many);
          const verified=named===null?null:word(named,calendar);
          if(verified!==null){monthAt=verified;break;}
        }
        if(monthAt===null)continue;
        const window=completedCivilMonthWindow(today,count);
        if(!window)continue;
        for(const m of tokens(monthAt,'unit',monthKey)){
          if(surface(text.slice(m.start,m.end))===noun)append(start,m.end,window);
        }
      }
    }
    const from = word(start, 'с') ?? word(start, 'от');
    const left = from === null ? null : date(from);
    if (left) for (const op of ['по', 'до']) {
      const until = word(left.end, op);
      const right = until === null ? null : date(until);
      if (!right || right.day < left.day) continue;
      const inclusiveEnd = shiftDays(right.day, 1);
      if (op === 'по') append(start, right.end, interval(left.day, inclusiveEnd));
      for (const tail of tokens(right.end, 'marker', inclusionMarkers)) {
        const inclusive = tail.key === 'inclusive';
        // "по B" is already inclusive, so contrary text is not a precedence guess.
        if (op === 'по' && !inclusive) continue;
        append(start, tail.end, interval(left.day, inclusive ? inclusiveEnd : right.day));
      }
    }
    const localWindow=civilWindows.get(start);
    if(localWindow)append(localWindow.span.start,localWindow.span.end,localWindow.period);
    for (const n of recognitionExplicitCivilCandidates(evidence,budget,start,limit,mode==='comparison_period',detachedQuotes)) append(n.start,n.end,n.period);
    return out;
  }

  const start = skip(begin);
  if (mode === 'comparison_period') return { ...empty, periods: candidates(start) };
  if (mode === 'edit') {
    const conjunction = word(start, 'а');
    const direct = conjunction===null?word(start,'теперь'):null;
    if (conjunction===null&&direct===null) return empty;
    const ends = new Set([conjunction??direct!]);
    if(conjunction!==null)for (const edit of tokens(start, 'enum', contextEditKey)) {
      const phrase = surface(text.slice(edit.start, edit.end)).replace(/[ \t\u00a0\u202f]+/gu, ' ');
      if (explicitReadContinuation.has(phrase)) ends.add(edit.end);
    }
    return {...empty,edits:[...ends].flatMap(end=>candidates(end).flatMap(({span,period,previousClosedMonth})=>{
      // Direct «теперь» previously owned only independently proved civil
      // day windows. Add the month role from the shared relative grammar,
      // not dates that happen to equal that month or a scalar edit grant.
      const groupedOnly=direct!==null&&!isDeepStrictEqual(civilWindows.get(span.start)?.period,period);
      if(groupedOnly&&!previousClosedMonth)return [];
      return [{marker:{start,end},periodSpan:span,period,...(groupedOnly?{groupedOnly:true as const}:{})}];
    }))};
  }
  type Lexical = Evidence['lexical'][number];
  const leading=mode==='standalone'&&!segment?civilWindows.get(start):undefined;
  const colon=leading?skip(leading.span.end):limit;
  const prefixPeriod=leading&&text[colon]===':'?leading:undefined;
  // A discourse marker can precede a complete new basic report. It does
  // not change the date anchor, consume an operand or grant a head. Keep
  // every other lexical, entity, syntax and trailing-coverage check intact.
  let coreStart=prefixPeriod?skip(colon+1):start;
  if(mode==='fresh_metric'){
    const after=word(word(start,'а')??start,'теперь');
    if(after===null||after>=limit||!horizontal.test(text[after]!))return empty;
    coreStart=skip(after);
  }
  const initial = byStart.get(coreStart) ?? [];
  const out: Parsed[] = [],observed:ParsedObserved[]=[];
  function consumeMetric(m: Lexical,choiceOperator?:Span) {
    budget.tick();
    if (m.kind !== 'metric' || !metrics.has(m.key) ||
        (byStart.get(m.start) ?? []).some(x => x.kind === 'metric' && x.key !== m.key && x.end >= m.end)) return;
    if(mode==='category_groups' && m.key!=='income' && m.key!=='expenses')return;
    if(mode==='observed'){
      if(m.key!=='expenses')return;
      for(const candidate of observedCandidates(m.end)){
        budget.tick();
        if(observed.length>=64)throw new RecognitionWorkLimit();
        observed.push({metric:{start:m.start,end:m.end,key:'expenses'},core:{start:coreStart,end:m.end},
          period:candidate.period,periodSpan:candidate.span});
      }
      return;
    }
    const grouped=mode==='category_groups'?groupingAt(m.end).flatMap(grouping=>candidates(grouping.end,grouping)):[];
    const bankScoped=mode==='standalone'&&!segment&&!prefixPeriod?banksAt(m.end).flatMap(bank=>
      candidates(bank.end).map(period=>({...period,bank}))):[];
    const ordinary=(prefixPeriod?(complete(m.end)?[prefixPeriod]:[]):[...candidates(m.end),...grouped]);
    for (const r of [...ordinary.map(row=>({...row,bank:undefined})),...bankScoped]) {
      budget.tick();
      if (out.length >= 64) throw new RecognitionWorkLimit();
      out.push({ metric: { start: m.start, end: m.end, key: m.key as Metric },
        core: { start:coreStart, end: m.end }, period: r.period, periodSpan: r.span, ...(r.grouping?{grouping:r.grouping}:{}),...(r.bank?{bank:r.bank}:{}),...(choiceOperator?{choiceOperator}:{}) });
    }
  }
  if(mode==='output_choice'){
    // The operator must independently carry both issued dictionary roles at
    // exactly one span. Only a bare report noun and a whole closed period
    // may follow it; numbers, lists, sums, filters and drilldown don't qualify.
    for(const operator of tokens(coreStart,'action',computeKey)){
      budget.tick(initial.length+1);
      if(!horizontal.test(text[operator.end]??'')||!initial.some(x=>x.end===operator.end&&x.kind==='action'&&x.key==='read')||
       initial.some(x=>x.end>=operator.end&&(x.kind==='operation'||x.kind==='action'&&!actionKeys.has(x.key))))continue;
      for(const m of tokens(operator.end,'metric',metrics)){
        const nouns=m.key==='expenses'?expenseChoiceNouns:m.key==='income'?incomeChoiceNouns:null;
        if(nouns?.has(surface(text.slice(m.start,m.end))))consumeMetric(m,{start:operator.start,end:operator.end});
      }
    }
    return {...empty,standalone:out};
  }
  const prefixes = [{ end: coreStart, requiresAmount: false }];
  const personal=mode==='standalone'?word(coreStart,'мои'):null;
  if(personal!==null)prefixes.push({end:personal,requiresAmount:false});
  for (const action of tokens(coreStart, 'action', computeKey)) {
    const form = surface(text.slice(action.start, action.end));
    const readCollision = initial.some(x => x.end === action.end && x.kind === 'action' && x.key === 'read');
    const conflict = initial.some(x => x.end >= action.end &&
      (x.kind === 'operation' && x.key !== 'sum' || x.kind === 'action' && !actionKeys.has(x.key)));
    if (!conflict && (readCollision || arithmeticRequests.has(form)))
      prefixes.push({ end: action.end, requiresAmount: readCollision&&mode!=='category_groups' });
  }
  // The approved S02 convention asks for a summary of the signed-in owner's
  // income over one complete period. 'Какие' alone is not a summation
  // operator, nor is 'у меня' a bank, entity, filter or hypothetical source.
  if(mode==='standalone'&&!segment&&!prefixPeriod&&detachedQuotes.length===0){
    for(const [which,possessive,noun] of [
      ['какие','мои','доходы'],['каковы','мои','доходы'],
      ['какой','мой','доход'],['каков','мой','доход'],
    ] as const){
      const q=word(coreStart,which);if(q===null)continue;
      const prep=word(q,'у');
      for(const owned of [word(q,possessive),prep===null?null:word(prep,'меня')]){
        if(owned===null)continue;
        for(const m of tokens(owned,'metric',metrics)){
          if(m.key!=='income'||surface(text.slice(m.start,m.end))!==noun)continue;
          for(const period of candidates(m.end)){
            budget.tick();
            out.push({core:{start:coreStart,end:m.end},metric:{key:'income',start:m.start,end:m.end},
              period:period.period,periodSpan:period.span,ownerSummary:true});
          }
        }
      }
    }
  }
  function provesAmount(span: Span) {
    // Look only at issued sum lexemes within the actual span. Generic "всего"
    // means an aggregate, but it does not choose monetary amount over count.
    for (let at = span.start; at < span.end; at++) {
      budget.tick();
      if ((byStart.get(at) ?? []).some(x => x.end <= span.end && x.kind === 'operation' && x.key === 'sum' &&
          amountNouns.has(surface(text.slice(x.start, x.end))))) return true;
    }
    return false;
  }
  for (const prefix of prefixes) {
    const sums = tokens(prefix.end, 'operation', sumKey).filter(x => !prefix.requiresAmount || provesAmount(x));
    for (const m of tokens(prefix.end, 'metric', metrics)) {
      // These registered accounting metrics denote money. Keep an explicit
      // sum for the broader income/expense display and never treat a list
      // request as an aggregate.
      if(prefix.requiresAmount&&(m.key==='income'||m.key==='expenses'))continue;
      // A compound dictionary form bearing an initial quantity marker is
      // not a plain metric; verify that its predicate really asks for money.
      if (!(byStart.get(m.start) ?? []).some(q => q.kind === 'marker' && q.key === 'request_quantity' && q.end < m.end))
        consumeMetric(m);
    }
    for (const sum of sums) for (const m of tokens(sum.end, 'metric', metrics)) consumeMetric(m);
    for (const q of tokens(prefix.end, 'marker', quantityKey)) {
      if (provesAmount(q)) for (const m of tokens(q.end, 'metric', metrics)) consumeMetric(m);
      const qForm = surface(text.slice(q.start, q.end)).replace(/[ \t\u00a0\u202f]+/gu, ' ');
      if (prefix.requiresAmount || !moneyInterrogatives.has(qForm)) continue;
      const speaker=word(q.end,'я');
      if(speaker!==null){
        const only=word(speaker,'всего');
        for(const m of tokens(only??speaker,'metric',metrics)){
          const predicate=surface(text.slice(m.start,m.end));
          if(speakerMoneyPredicates.has(predicate)&&moneyPredicates[m.key as Metric]?.has(predicate))consumeMetric(m);
        }
      }
      for (const m of [...tokens(q.end, 'metric', metrics), ...tokens(q.start, 'metric', metrics).filter(m => m.end > q.end)]) {
        const predicate = surface(text.slice(m.start === q.start ? skip(q.end) : m.start, m.end));
        if (moneyPredicates[m.key as Metric]?.has(predicate)) consumeMetric(m);
      }
    }
  }
  if(mode==='standalone')for (const d of recognitionDailyMeanCores(evidence,budget,begin,limit)) {
    for (const p of candidates(d.core.end)) {
      budget.tick();
      if (out.length >= 64) throw new RecognitionWorkLimit();
      out.push({ metric:d.metric, core:d.core, dailyDenominator:d.denominator, period:p.period, periodSpan:p.span });
    }
  }
  return { ...empty, standalone: out, observed };
}
const ledgerGroupingKeys=new Set(['analysis.grouping.category','analysis.grouping.merchant']);
const merchantGroupNames=new Set(['по магазинам','по мерчантам']);
const yearKey = new Set(['year']);
const yearLabels = new Set(['год', 'года', 'году', 'г.']);
const relativeMarkers = new Set(['previous', 'yesterday']);
const monthKey=new Set(['month']);
const todayKey=new Set(['today']);
const weekKey=new Set(['week']);
const dayKey=new Set(['day']);
const observedCurrentKey=new Set(['current']);
const observedLastKeys=new Set(['last_n','ordinal']);
const completeMonthCountMarkers=new Set(['last_n','previous']);
const completedMonthParticiples=[['закончившийся','закончившихся'],['прошедший','прошедших'],
  ['завершившийся','завершившихся'],['закрытый','закрытых']] as const;
const inclusionMarkers = new Set(['inclusive', 'exclusive']);
const actionKeys = new Set(['compute', 'read']);
const computeKey = new Set(['compute']);
const expenseChoiceNouns=new Set(['расходы','траты']);
const incomeChoiceNouns=new Set(['доходы','доход']);
const sumKey = new Set(['sum']);
const quantityKey = new Set(['request_quantity']);

const atom = (kind: Atom['kind'], path: Atom['path'], normalized: Atom['normalized'], role: string): Atom =>
  ({ branch: nodeId, owner: 'ledger', kind, path, normalized, role, unit: null, polarity: 'positive', scope });
const intent = (value: Atom['normalized']) => atom('intent', ['action'], value, 'aggregate_intent');
const subject = (value: Atom['normalized']) => atom('subject', ['subject'], value, 'aggregate_subject');
const operation = (value: Atom['normalized']) => atom('operation', ['operation'], value, 'money_aggregation');
const metric = (value: Atom['normalized']) => atom('parameter', ['parameters', 'analysis.metric'], value, 'ledger_metric');
const daily = (value: Atom['normalized']) => atom('parameter', ['parameters', dailyLedgerParameter], value, 'calendar_days_denominator');
const period = (value: Atom['normalized'],scoped=false) => atom('condition', scoped?['conditions','rows','and',0]:['conditions','rows'], value, 'operation_date_interval');
const bank=(value:Atom['normalized'])=>atom('condition',['conditions','rows','and',1],value,'ledger_bank_scope');
const grouping=(value:Atom['normalized'])=>atom('parameter',['parameters','analysis.grouping'],value,value==='merchant'?'partition_by_merchant':'partition_by_category');
const defaultScope = atom('parameter', ['scope'], scope, 'initial_global_ledger_scope');
const editMode = atom('intent', ['context', 'mode'], 'edit', 'continue_with_recomputation');
const editRoot = atom('reference', ['context', 'ref'], headAlias, 'single_visible_compatible_head');
const refreshMode=atom('intent',['context','mode'],'reuse','reexecute_canonical_read');
const refreshCurrent=atom('intent',['context','mode'],'reuse','explicit_current_data_modifier');

const editPeriod = (value: Atom['normalized']) => atom('condition', ['context', 'changes', 0], value, 'replace_operation_date_interval');
const editBank=(value:Atom['normalized'])=>atom('condition',['context','changes',0],value,'replace_ledger_bank_scope');
const editMerchant=(value:Atom['normalized'])=>atom('parameter',['context','changes',0],value,'replace_ledger_grouping_only');
const calendarAnchor = (year: number) => atom('parameter', ['context', 'calendarAnchor'], year, 'authorized_recipe_year');
const unresolved = (reason: string) => ({ status: 'unresolved' as const, reason });
function makeObligations(p: Omit<Parsed, 'period'> & { period: Period },dimension:'category'|'merchant'='category'): Obligation[] {
  const o = (id: string, fact: Atom, { start, end }: Span): Obligation => ({ id, atom: fact, start, end });
  return [
    o('intent', intent(signature.action), p.core), o('subject', subject(signature.subject), p.metric),
    o('operation', operation(p.dailyDenominator ? dailyLedgerSignature.operation : signature.operation), p.core),
    o('metric', metric(p.metric.key), p.metric),
    ...(p.dailyDenominator ? [o('daily-denominator', daily(true), p.dailyDenominator)] : []),
    ...(p.grouping ? [o('grouping',grouping(dimension),p.grouping)] : []),
    o('period', period({ field: 'period', op: 'eq', value: p.period },!!p.bank), p.periodSpan),
    ...(p.bank?[o('bank',bank({field:'bank',op:'eq',value:p.bank.key}),p.bank)]:[]),
  ];
}

type CalendarBasis = JsonObject & { readonly asOf: string; readonly timezone: string };
function currentLedgerBasis(source: RecognitionExtractionSource, basis: JsonObject): basis is CalendarBasis {
  return !!descriptor && isIssuedRecognitionExtractionSource(source) &&
    source.frame.basisDigest === recognitionDigest(basis) && recognitionHasUnfilteredLedgerScope(basis) &&
    basis.registryVersion === recognitionWire.registry.version && basis.registryHash === recognitionWire.registryHash &&
    typeof basis.asOf === 'string' && typeof basis.timezone === 'string';
}
function currentDay(basis: CalendarBasis) {
  dateFact({ precision: 'instant', instant: basis.asOf });
  return profileCalendar(new Date(basis.asOf), basis.timezone).currentDate;
}
export const recognitionObservedExpenseSourceVersion='cashneuro-recognition-observed-expense-source/1' as const;
export type RecognitionObservedExpenseSource=Readonly<{
  status:'proved_source';version:typeof recognitionObservedExpenseSourceVersion;frame:RecognitionSourceFrame;
  metric:'expenses';operation:'sum';scope:typeof scope;period:ObservedPeriod;
  calendar:Readonly<{from:string;through:string;asOf:string;timezone:string;upper:'instant_inclusive'}>;
  spans:Readonly<{core:Span;metric:Span;period:Span}>;
}>;
const observedProofSources=new WeakMap<RecognitionObservedExpenseSource,RecognitionExtractionSource>();
function observedBasis(source:RecognitionExtractionSource,basis:JsonObject):basis is CalendarBasis{
  return isIssuedRecognitionCatalogSource(source)&&currentLedgerBasis(source,basis)&&
    basis.globalScope==='unfiltered'&&typeof basis.globalSnapshotDigest==='string'&&
    basis.checkpointMac===null&&basis.checkpointHead===null&&pgRevision(basis.erasureRevision)&&
    pgRevision(basis.accessRevision)&&pgRevision(basis.dataRevision)&&
    [basis.ownerId,basis.generation,basis.chatId,basis.chatEpoch].every(x=>typeof x==='string'&&x.length>0);
}
/** Dormant C04 only. Prove an entire original amount/period request from the
 * issued catalog source and immutable basis. The basis A is source context,
 * not a database cutoff granted by this proof. No Plan/Ref/output is issued. */
export function bindRecognitionObservedExpenseSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!observedBasis(source,basis))return unresolved('unavailable_observed_expense_basis');
  try{
    const today=currentDay(basis);
    if(new Date(basis.asOf).toISOString()!==basis.asOf)return unresolved('invalid_ledger_calendar');
    const matches=parse(source.evidence,today,budget,'observed').observed;
    const unique=new Map(matches.map(p=>[recognitionDigest(p),p]));
    if(unique.size!==1)return unresolved(unique.size?'ambiguous_observed_expense_source':'unproved_observed_expense_source');
    const p=unique.values().next().value!;
    const offset=p.period.kind==='last_days'?p.period.days-1:
      p.period.kind==='this_week'?(civil(today).getUTCDay()+6)%7:0;
    const from=shiftDays(today,-offset);
    if(!boundaryUnique(from,basis.timezone,budget))return unresolved('ambiguous_ledger_calendar_boundary');
    const proof:RecognitionObservedExpenseSource=freezeRecognitionValue({status:'proved_source',
      version:recognitionObservedExpenseSourceVersion,frame:source.frame,metric:'expenses',operation:'sum',scope,period:p.period,
      calendar:{from,through:today,asOf:basis.asOf,timezone:basis.timezone,upper:'instant_inclusive'},
      spans:{core:p.core,metric:{start:p.metric.start,end:p.metric.end},period:p.periodSpan}});
    observedProofSources.set(proof,source);
    return proof;
  }catch(error){return unresolved(reason(error));}
}
export function isIssuedRecognitionObservedExpenseSource(proof:RecognitionObservedExpenseSource,source:RecognitionExtractionSource,basis:JsonObject){
  return observedProofSources.get(proof)===source&&proof.frame===source.frame&&observedBasis(source,basis);
}
function monthPeriod(year: number, month: number): Period {
  const from = first(year, month);
  return interval(from, shiftMonths(from, 1));
}
function standalonePeriod(p: PeriodRead, today: string): Period {
  if (!('month' in p)) return p;
  const anchor = civil(today);
  return monthPeriod(anchor.getUTCFullYear() - Number(p.month > anchor.getUTCMonth() + 1), p.month);
}
function rejectPeriod(p: Period, today: string, timezone: string, budget: RecognitionWorkBudget) {
  if (p.end > today || p.start >= p.end ||
      (Date.parse(p.end) - Date.parse(p.start)) / dayMs > maxStatementCoverageDays) return 'unsupported_ledger_period';
  if (!boundaryUnique(p.start, timezone, budget) || !boundaryUnique(p.end, timezone, budget))
    return 'ambiguous_ledger_calendar_boundary';
  return null;
}
function reason(error: unknown): string {
  if (error instanceof RecognitionWorkLimit) return 'work_limit';
  if (error instanceof CalendarRefusal || error instanceof TypeError &&
      ['ASSISTANT_TIMEZONE_INVALID', 'INVALID_DATE'].includes(error.message)) return 'invalid_ledger_calendar';
  throw error;
}
function ledgerConditions(p: Period,bankId?:RecognitionLedgerBank): JsonObject {
  const interval={field:'period',op:'eq',value:p};
  return {rows:bankId?{and:[interval,{field:'bank',op:'eq',value:bankId}]}:interval};
}
function ledgerNode(m: Metric, p: Period, dailyMean = false, grouped:boolean|'merchant' = false,bankId?:RecognitionLedgerBank): VerifiedRecognitionNode {
  return { id: nodeId, ...(dailyMean ? dailyLedgerSignature : signature), visible: true, proof: 'true',
    parameters: { 'analysis.metric': m, ...(dailyMean ? {[dailyLedgerParameter]:true} : {}), ...(grouped?{'analysis.grouping':grouped==='merchant'?'merchant':'category'}:{}) },
    conditions: ledgerConditions(p,bankId), requestedOutputs: [dailyMean || grouped ? recognitionResultKey : total] };
}
function prove(mode: Proven['mode'], source: RecognitionExtractionSource, task: JsonObject, node: VerifiedRecognitionNode,
  obligations: readonly Obligation[], budget: RecognitionWorkBudget, head?: RecognitionLedgerHead, inheritedYear?: number) {
  const normalized = decodeRecognitionSemantic(JSON.stringify({ tasks: [task] }));
  const proof: Proven = freezeRecognitionValue({ status: 'proven', mode, frame: source.frame, expectedTask: normalized.tasks[0]!,
    semantic: normalized, node, obligations });
  proofs.set(proof, { source, head, inheritedYear });
  if (!verifyRecognitionLedgerCandidate(proof, proof.expectedTask, budget)) {
    proofs.delete(proof);
    return unresolved('ledger_proof_incomplete');
  }
  return proof;
}

/** Independently prove one basic aggregate against real store-owned extraction
 * and fixed initial global scope. Periods including the local current day or
 * future are out of this date-only leaf (the adapter has no asOf clipping).
 * This function can neither read financial data, authorize a lease, nor execute. */
export function bindRecognitionLedgerQuery(source: RecognitionExtractionSource, basis: JsonObject, budget: RecognitionWorkBudget,
  segment?: RecognitionLedgerSegment, periodPolicy?: 'explicit_or_bound_relative' | 'explicit_daily_comparison' | 'explicit_grouped_comparison', presentationEnvelope?: RecognitionPresentationEnvelope) {
  if (!currentLedgerBasis(source, basis)) return unresolved('unavailable_ledger_basis');
  const text = source.evidence.text;
  // The coordinator owns proof of the complete partition and branch independence;
  // this binder proves just this interval, using *only* original issued evidence.
  // Never create a substring extraction source or shift normalized offsets.
  if (segment !== undefined && (!segment || !Number.isSafeInteger(segment.start) || !Number.isSafeInteger(segment.end) ||
      segment.start < 0 || segment.end > text.length || segment.end <= segment.start ||
      typeof segment.id !== 'string' || !segmentId.test(segment.id) ||
      !safeLexicalCut(text, segment.start) || !safeLexicalCut(text, segment.end))) {
    return unresolved('invalid_ledger_segment');
  }
  if (presentationEnvelope && (!segment || periodPolicy !== undefined ||
      !isIssuedRecognitionPresentationEnvelope(presentationEnvelope, source) ||
      segment.start !== presentationEnvelope.core.start || segment.end !== presentationEnvelope.core.end))
    return unresolved('invalid_ledger_presentation_extent');
  if (continuation.test(segment ? text.slice(segment.start, segment.end) : text)) return unresolved('unproved_ledger_source');
  try {
    const today = currentDay(basis);
    const grouped=source.evidence.lexical.some(x=>{
      budget.tick();return x.kind==='enum'&&ledgerGroupingKeys.has(x.key)&&(!segment||x.start>=segment.start&&x.end<=segment.end);
    });
    if(grouped&&periodPolicy!==undefined&&periodPolicy!=='explicit_grouped_comparison'||
      periodPolicy==='explicit_grouped_comparison'&&!grouped)return unresolved('grouped_operand_not_supported');
    const matches = parse(source.evidence, today, budget, grouped?'category_groups':'standalone', segment, presentationEnvelope?.quote?[presentationEnvelope.quote]:undefined,
      !grouped&&!segment&&!presentationEnvelope&&periodPolicy===undefined,undefined,
      !!segment&&isIssuedRecognitionIndependentSegment(segment,source)).standalone
      .filter(row => (periodPolicy === undefined || (periodPolicy === 'explicit_daily_comparison') === !!row.dailyDenominator) &&
        (!grouped && periodPolicy === undefined || !('month' in row.period))).map(row =>
      ({ ...row, period: standalonePeriod(row.period, today) }));
    const unique = new Map(matches.map(p => [recognitionDigest({ metric: p.metric.key, ...p.period, dailyMean: !!p.dailyDenominator,bank:p.bank?.key??null }), p]));
    if (unique.size !== 1) return unresolved(unique.size ? 'ambiguous_ledger_source' : 'unproved_ledger_source');
    const p = unique.values().next().value!;
    if(p.ownerSummary&&(periodPolicy!==undefined||basis.checkpointHead!=null||basis.checkpointMac!=null||p.bank||p.grouping||p.dailyDenominator))
      return unresolved('unproved_owner_income_summary_scope');
    const rejected = rejectPeriod(p.period, today, basis.timezone, budget);
    if (rejected) return unresolved(rejected);
    const merchant=!!p.grouping&&merchantGroupNames.has(surface(text.slice(p.grouping.start,p.grouping.end)).replace(/[ \t\u00a0\u202f]+/gu,' '));
    const node = { ...ledgerNode(p.metric.key, p.period, !!p.dailyDenominator,merchant?'merchant':!!p.grouping,p.bank?.key), id: segment?.id ?? nodeId };
    const task = { ...(p.dailyDenominator ? dailyLedgerSignature : signature), ...(segment ? { id: segment.id } : {}),
      parameters: node.parameters!, conditions: ledgerConditions(p.period,p.bank?.key) };
    const obligations = makeObligations(p,merchant?'merchant':'category').map(o => segment
      ? { ...o, id: segment.id + ':' + o.id, atom: { ...o.atom, branch: segment.id } } : o);
    return prove(merchant?'merchant_groups':p.ownerSummary?'owner_income_summary':grouped?'category_groups':'standalone', source, task, node, obligations, budget);
  } catch (error) {
    return unresolved(reason(error));
  }
}

type RecognitionLedgerOutputChoice=Readonly<{
  frame:RecognitionSourceFrame;metric:'expenses'|'income';operator:Span;mention:Span;periodSpan:Span;period:Period;
}>;
const outputChoiceSources=new WeakMap<RecognitionLedgerOutputChoice,RecognitionExtractionSource>();
/** A sealed, in-process question only. Neither dimension of the choice is
 * accepted as a Plan, a C06 pending slot, a signed reference, or a read. */
export function bindRecognitionLedgerOutputChoice(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionLedgerOutputChoice|null{
  return bindLedgerChoice(source,basis,budget);
}
/** Local leaf only. The C04 caller must separately prove the rest of the
 * original and its exact, disjoint boundary. A prefix is not a request,
 * financial Plan, output preference, or continuity grant. */
export function bindRecognitionLedgerOutputChoiceSegment(source:RecognitionExtractionSource,basis:JsonObject,
  segment:RecognitionLedgerSegment,budget:RecognitionWorkBudget):RecognitionLedgerOutputChoice|null{
  const {text}=source.evidence;
  return segment.start===0&&Number.isSafeInteger(segment.end)&&segment.end>0&&segment.end<text.length&&
    segmentId.test(segment.id)&&safeLexicalCut(text,segment.end)?bindLedgerChoice(source,basis,budget,segment):null;
}
function bindLedgerChoice(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
  segment?:RecognitionLedgerSegment):RecognitionLedgerOutputChoice|null{
  if(!currentLedgerBasis(source,basis))return null;
  try{
    const {lexical,text}=source.evidence;
    if(!lexical.length)return null;
    budget.tick(lexical.length);
    if(!lexical.some(x=>x.kind==='action'&&x.key==='read'&&!x.quoted&&(!segment||x.end<=segment.end))||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
    const today=currentDay(basis);
    const parsed=parse(source.evidence,today,budget,'output_choice',segment,undefined,true).standalone;
    const choices=new Map(parsed.map(p=>[recognitionDigest(p),p]));
    if(choices.size!==1)return null;
    const p=choices.values().next().value!;
    if(!p.choiceOperator||p.metric.key!=='expenses'&&p.metric.key!=='income')return null;
    const window=standalonePeriod(p.period,today);
    if(rejectPeriod(window,today,basis.timezone,budget))return null;
    const proof=freezeRecognitionValue({frame:source.frame,metric:p.metric.key,operator:p.choiceOperator,
      mention:{start:p.metric.start,end:p.metric.end},periodSpan:p.periodSpan,period:window});
    outputChoiceSources.set(proof,source);
    return proof;
  }catch(error){reason(error);return null;}
}
export function isRecognitionLedgerOutputChoice(proof:RecognitionLedgerOutputChoice,source:RecognitionExtractionSource){
  return isIssuedRecognitionExtractionSource(source)&&outputChoiceSources.get(proof)===source&&proof.frame===source.frame;
}
export function recognitionLedgerOutputChoiceQuestion(proof:RecognitionLedgerOutputChoice){
  const noun=proof.metric==='expenses'?'расходов':'доходов';
  return 'Нужна общая сумма '+noun+' или список операций? Повторите период вместе с выбранным форматом. '+
    'Например: «Покажи сумму '+noun+' за …».';
}

type RecognitionFeeRoleGuide=Readonly<{frame:RecognitionSourceFrame;mention:Span;
 roles:readonly ['ledger_fee', 'expense_category'|'expense_subcategory'];period:Period}>;
const feeRoleSources=new WeakMap<RecognitionFeeRoleGuide,RecognitionExtractionSource>();
/** Prove both conflicting roles on the same issued, unquoted occurrence.
 * This returns no Semantic/Plan, usable category ID, or follow-up slot. */
export function bindRecognitionFeeRoleGuide(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):RecognitionFeeRoleGuide|null{
  if(!isIssuedRecognitionCatalogSource(source)||!currentLedgerBasis(source,basis))return null;
  try{
    const {lexical,syntax}=source.evidence;
    budget.tick(lexical.length+syntax.length+1);
    if(syntax.length)return null;
    const entities=lexical.filter(x=>x.kind==='entity');
    const entity=entities[0];
    if(entities.length!==1||!entity||(entity.key!=='category'&&entity.key!=='subcategory')||
       !isRecognitionCatalogExpenseLabel(source,entity,budget)||!lexical.some(x=>x.kind==='metric'&&x.key==='fees'&&x.start===entity.start&&x.end===entity.end&&!x.quoted))return null;
    const today=currentDay(basis),mention={start:entity.start,end:entity.end};
    const parsed=parse(source.evidence,today,budget,'standalone',undefined,undefined,false,mention).standalone;
    if(!parsed.length||parsed.some(p=>p.metric.key!=='fees'||p.metric.start!==mention.start||p.metric.end!==mention.end||p.bank||p.dailyDenominator||p.grouping))return null;
    const periods=new Map(parsed.map(p=>{const period=standalonePeriod(p.period,today);return [recognitionDigest(period),period];}));
    if(periods.size!==1)return null;
    const period=periods.values().next().value!;
    if(rejectPeriod(period,today,basis.timezone,budget))return null;
    const proof=freezeRecognitionValue({frame:source.frame,mention,roles:['ledger_fee',entity.key==='category'?'expense_category':'expense_subcategory'],period} as const);
    feeRoleSources.set(proof,source);
    return proof;
  }catch(error){reason(error);return null;}
}
export function isRecognitionFeeRoleGuide(proof:RecognitionFeeRoleGuide,source:RecognitionExtractionSource){
  return isIssuedRecognitionExtractionSource(source)&&feeRoleSources.get(proof)===source&&proof.frame===source.frame;
}

/** Reuse the standalone civil calendar parser on original coordinates.
 * Only an independently issued single category suffix may detach a quote;
 * this yields a period, not an ordinary all-accounts read capability. */
export function readRecognitionExpenseCategoryPeriod(source:RecognitionExtractionSource,basis:JsonObject,
  scope:ExpenseCategoryScope,budget:RecognitionWorkBudget):Period|null{
  if(!isIssuedRecognitionExpenseCategoryScope(scope,source,basis))return null;
  return readRecognitionExplicitExpensePeriod(source,basis,scope.core,[scope.quote],budget);
}

/** A verified parent+subcategory source has closed both quoted suffixes.
 * The common date parser still owns this original prefix and no interpreter
 * or current recipe fills in an unspecified period. */
export function readRecognitionExpenseSubcategoryPeriod(source:RecognitionExtractionSource,basis:JsonObject,
  scope:ExpenseSubcategoryScope,budget:RecognitionWorkBudget):Period|null{
  if(!isIssuedRecognitionExpenseSubcategoryScope(scope,source,basis))return null;
  return readRecognitionExplicitExpensePeriod(source,basis,scope.core,scope.quotes,budget);
}
function readRecognitionExplicitExpensePeriod(source:RecognitionExtractionSource,basis:JsonObject,
  core:Span,quotes:readonly Span[],budget:RecognitionWorkBudget):Period|null{
  if(!currentLedgerBasis(source,basis))return null;
  try{
    const today=currentDay(basis);
    const candidates=parse(source.evidence,today,budget,'standalone',{...core,id:'expense-scope'},quotes).standalone
      .filter((p):p is Parsed&{period:Period}=>p.metric.key==='expenses'&&!p.dailyDenominator&&!p.grouping&&!p.bank&&!('month' in p.period));
    const unique=new Map(candidates.map(x=>[recognitionDigest(x.period),x.period]));
    if(unique.size!==1)return null;
    const period=unique.values().next().value!;
    return rejectPeriod(period,today,basis.timezone,budget)?null:freezeRecognitionValue(period);
  }catch(error){reason(error);return null;}
}

/** Only this issued grouping proof can detach the single earlier category
 * quote and send the remaining original span to the civil period parser. */
export function readRecognitionSubcategoryBreakdownPeriod(source:RecognitionExtractionSource,basis:JsonObject,
 scope:ExpenseSubcategoryBreakdownScope,budget:RecognitionWorkBudget):Period|null{
 if(!currentLedgerBasis(source,basis)||!isIssuedRecognitionSubcategoryBreakdownScope(scope,source,basis)||
    !safeLexicalCut(source.evidence.text,scope.period.start))return null;
 try{
  const today=currentDay(basis);
  const candidates=parse(source.evidence,today,budget,'comparison_period',{id:'subcategory-period',...scope.period},[scope.quote]).periods
    .filter((parsed):parsed is ParsedPeriod&{period:Period}=>!('month' in parsed.period));
  const unique=new Map(candidates.map(p=>[recognitionDigest(p.period),p.period]));
  if(unique.size!==1)return null;
  const period=unique.values().next().value!;
  return rejectPeriod(period,today,basis.timezone,budget)?null:freezeRecognitionValue(period);
 }catch(error){reason(error);return null;}
}

/** Already bound merchant and category quotes occur before the complete
 * period. Reuse the normal civil parser; no quoted date or implied year. */
export function readRecognitionCategoryOriginPeriod(source:RecognitionExtractionSource,basis:JsonObject,
 scope:CategoryOriginScope,budget:RecognitionWorkBudget):Period|null{
 if(!currentLedgerBasis(source,basis)||!isIssuedRecognitionCategoryOriginScope(scope,source,basis)||
    !safeLexicalCut(source.evidence.text,scope.periodSpan.start)||!safeLexicalCut(source.evidence.text,scope.periodSpan.end))return null;
 try{
  const today=currentDay(basis);
  const candidates=parse(source.evidence,today,budget,'comparison_period',{id:'category-origin-period',...scope.periodSpan},scope.quotes).periods
    .filter((parsed):parsed is ParsedPeriod&{period:Period}=>!('month' in parsed.period));
  const unique=new Map(candidates.map(p=>[recognitionDigest(p.period),p.period]));
  if(unique.size!==1)return null;
  const period=unique.values().next().value!;
  return rejectPeriod(period,today,basis.timezone,budget)?null:freezeRecognitionValue(period);
 }catch(error){reason(error);return null;}
}

/** Exact second comparison operand: a single registered/relative source
 * interval with no carried amount or year. No independent read is authorized
 * here; the caller must prove the enclosing comparison and matching metric. */
export function readRecognitionLedgerComparisonPeriod(source:RecognitionExtractionSource,basis:JsonObject,segment:RecognitionLedgerSegment,budget:RecognitionWorkBudget){
  return readLedgerOperandPeriod(source,basis,segment,budget,false);
}
/** Only an independently bound singleton question can apply the approved
 * last occurrence of a named month. Contextual and dual-period operands never
 * use this policy; this is a calendar proof, not ledger access. */
export function readRecognitionStandaloneStatisticPeriod(source:RecognitionExtractionSource,basis:JsonObject,segment:RecognitionLedgerSegment,budget:RecognitionWorkBudget){
  return readLedgerOperandPeriod(source,basis,segment,budget,true);
}
/** Text-only eligibility for an editable validation error, not a calendar
 * proof, scope, or lookup. The entire suffix must describe one closed window
 * using the same calendar grammar as a corrected, independently admitted turn.
 * No issued extraction handle or user catalog is constructed or exported. */
export function hasRecognitionRestatementPeriod(text:string,today:string,zone:string,budget:RecognitionWorkBudget):boolean{
 if(!text||text.length>256)return false;
 try{
  const grammar='calendar-only-edit-hint';
  const evidence=extractRecognitionEvidence(text,{basisDigest:grammar,complete:true,entities:[]},grammar,budget);
  if(evidence.incomplete.length||evidence.syntax.length)return false;
  const {periods}=parse(evidence,today,budget,'comparison_period',{id:'correction-only',start:0,end:text.length});
  const dates=new Set<string>();
  for(const p of periods){
   if(p.span.start!==0||p.span.end!==text.length||'month' in p.period)continue;
   if(!rejectPeriod(p.period,today,zone,budget))dates.add(p.period.start+'/'+p.period.end);
  }
  return dates.size===1;
 }catch(error){reason(error);return false;}
}
/** A separate exact named-category role owner may detach the sole quoted
 * category for the civil operand. A date proof grants no selector or read. */
export function readRecognitionQuotedCategorySharePeriod(source:RecognitionExtractionSource,basis:JsonObject,
 segment:RecognitionLedgerSegment,quote:Span,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.evidence.syntax.length!==1||
  source.evidence.syntax[0]?.kind!=='quote'||source.evidence.syntax[0].start!==quote.start||
  source.evidence.syntax[0].end!==quote.end||quote.end>=segment.start)return unresolved('unproved_ledger_comparison_period');
 const full=source.evidence.lexical.filter(x=>x.kind==='entity'&&x.quoted&&x.start===quote.start+1&&x.end===quote.end-1);
 if(full.length!==1||!isRecognitionCatalogExpenseRoot(source,full[0]!,budget))return unresolved('unproved_ledger_comparison_period');
 return readLedgerOperandPeriod(source,basis,segment,budget,false,[quote]);
}
/** Calendar-only source interval for a separately issued two-name comparison.
 * Only these exact already-typed quotes can be detached; the originals stay
 * intact. Matching a date authorizes no account/category/financial read. */
export function readRecognitionNamedExpensePairPeriod(source:RecognitionExtractionSource,basis:JsonObject,
 segment:RecognitionLedgerSegment,pair:RecognitionCatalogExactExpenseComparisonPair,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionCatalogExactExpenseComparisonPair(pair,source)||
    pair.operands[1].quote.end>=segment.start)return unresolved('unproved_ledger_comparison_period');
 return readLedgerOperandPeriod(source,basis,segment,budget,false,pair.operands.map(o=>o.quote));
}
/** Calendar-only operand in a separately proved explicit scoped list. The
 * original quote remains in the source; it cannot overlap this civil range. */
export function readRecognitionScopedListPeriod(source:RecognitionExtractionSource,basis:JsonObject,
 segment:RecognitionLedgerSegment,quote:Span,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.evidence.syntax.length!==1||
  source.evidence.syntax[0]?.kind!=='quote'||source.evidence.syntax[0].start!==quote.start||source.evidence.syntax[0].end!==quote.end||
  quote.end>segment.start&&segment.end>quote.start)return unresolved('unproved_ledger_comparison_period');
 return readLedgerOperandPeriod(source,basis,segment,budget,true,[quote]);
}
function readLedgerOperandPeriod(source: RecognitionExtractionSource, basis: JsonObject,
  segment: RecognitionLedgerSegment, budget: RecognitionWorkBudget, standalone:boolean,detachedQuotes:readonly Span[] = []) {
  if (!currentLedgerBasis(source, basis) || !segment || !Number.isSafeInteger(segment.start) ||
      !Number.isSafeInteger(segment.end) || segment.start < 0 || segment.end > source.evidence.text.length ||
      segment.end <= segment.start || !safeLexicalCut(source.evidence.text, segment.start) ||
      !safeLexicalCut(source.evidence.text, segment.end)) return unresolved('unavailable_ledger_comparison_period');
  try {
    const today = currentDay(basis);
    const candidates = parse(source.evidence, today, budget, 'comparison_period', segment,detachedQuotes).periods
      .filter(parsed=>standalone||!('month' in parsed.period))
      .map(parsed=>({...parsed,period: standalonePeriod(parsed.period,today)}));
    const unique = new Map(candidates.map(p => [recognitionDigest(p.period), p]));
    if (unique.size !== 1) return unresolved('unproved_ledger_comparison_period');
    const proved = unique.values().next().value!;
    const rejected = rejectPeriod(proved.period, today, basis.timezone, budget);
    return rejected ? unresolved(rejected) : { status:'proved_period' as const, ...proved };
  } catch (error) { return unresolved(reason(error)); }
}

/** A singleton factual grouped edit can apply the existing named-month
 * rule relative to the signed current civil day. The normal closed-period
 * gate still refuses a currently open month rather than silently using
 * last year. A day-range without a year does not qualify as a whole month. */
function groupedPeriodReplacement(period:PeriodRead,today:string):Period|null{
  return 'month' in period&&period.days?null:standalonePeriod(period,today);
}

/** C10 rebinds the whole replacement from the child's signed original and
 * recorded as-of, with the same calendar policy used by C04. Neither an
 * unmarked fragment nor another task or scope can substitute a target. */
export function recognitionGroupedPeriodTarget(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):Period|null{
  if(!currentLedgerBasis(source,basis)||!ledgerRefreshParentPin(basis)||
    !continuation.test(source.evidence.text)&&!civilContinuation.test(source.evidence.text))return null;
  try{
    const today=currentDay(basis);
    const {edits}=parse(source.evidence,today,budget,'edit');
    const exact=new Map(edits.map(e=>[recognitionDigest(e.period),e.period]));
    if(exact.size!==1)return null;
    const target=groupedPeriodReplacement(exact.values().next().value!,today);
    return !target||rejectPeriod(target,today,basis.timezone,budget)?null:target;
  }catch(error){reason(error);return null;}
}

export async function bindRecognitionLedgerPeriodEdit(source: RecognitionExtractionSource, basis: JsonObject,
  readHead: () => Promise<RecognitionLedgerHead | null>, budget: RecognitionWorkBudget) {
  if (!currentLedgerBasis(source, basis)) return unresolved('unavailable_ledger_basis');
  try {
    const regroup=ledgerMerchantRegroupSource(source.evidence.text);
    if(regroup){
      const {syntax,incomplete,lexical}=source.evidence;
      budget.tick(lexical.length+source.evidence.text.length);
      if(syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||!ledgerRefreshParentPin(basis)||
       !lexical.some(x=>x.kind==='enum'&&x.key==='analysis.grouping.merchant'&&x.start===regroup.dimension.start&&x.end===regroup.dimension.end))
        return unresolved('unproved_ledger_merchant_grouping');
      const head=await readHead();
      if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionLedgerHead(head,source.frame)||
       !head.merchantRegroup||head.bankId||head.metric!=='income'&&head.metric!=='expenses'||
       head.merchantRegroup.fromCategoryReport&&!ledgerMerchantRegroupWholeReport(source.evidence.text,regroup))
        return unresolved('unavailable_ledger_merchant_head');
      const rejected=rejectPeriod(head.period,currentDay(basis),basis.timezone,budget);
      if(rejected)return unresolved(rejected);
      const change={op:'set',target:ledgerMerchantSlot,value:'merchant'};
      return prove('merchant_regroup',source,{context:{mode:'edit',ref:headAlias,changes:[change]}},
        {...ledgerNode(head.metric,head.period,false,'merchant'),id:ledgerMerchantRegroupRoot},[
         {id:'merchant-mode',atom:editMode,...regroup.lead},{id:'merchant-root',atom:editRoot,...(regroup.target??regroup.lead)},
         {id:'merchant-grouping',atom:editMerchant(change),...regroup.dimension},
        ],budget,head);
    }
    const refresh=ledgerRefreshSourceSpans(source.evidence.text);
    if(refresh){
      const {syntax,incomplete,lexical}=source.evidence;
      if(syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||!ledgerRefreshParentPin(basis))
        return unresolved('unproved_ledger_refresh');
      budget.tick(lexical.length+source.evidence.text.length);
      const head=await readHead();
      if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionLedgerHead(head,source.frame)||head.groupedDimension)return unresolved('unavailable_ledger_head');
      const rejected=rejectPeriod(head.period,currentDay(basis),basis.timezone,budget);
      if(rejected)return unresolved(rejected);
      return prove('ledger_refresh',source,{context:{mode:'reuse',ref:headAlias}},
        {...ledgerNode(head.metric,head.period,false,false,head.bankId),id:ledgerRefreshRoot},[
         {id:'refresh-mode',atom:refreshMode,...refresh.command},{id:'refresh-root',atom:editRoot,...refresh.target},
         ...(refresh.fresh?[{id:'current-data',atom:refreshCurrent,...refresh.fresh}]:[]),
        ],budget,head);
    }
    const bankEdit=recognitionBankScopeEdit(source,budget);
    if(bankEdit){
      const head=await readHead();
      budget.tick();
      if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionLedgerHead(head,source.frame)||
         (bankEdit.op==='remove'&&!head.bankId)||head.groupedDimension)return unresolved('unavailable_ledger_head');
      const rejected=rejectPeriod(head.period,currentDay(basis),basis.timezone,budget);
      if(rejected)return unresolved(rejected);
      const change:JsonObject=bankEdit.op==='set'?{op:'set',target:bankSlotAlias,value:bankEdit.bankId}:{op:'remove',target:bankSlotAlias};
      const task={context:{mode:'edit',ref:headAlias,changes:[change]}};
      const extent={start:0,end:source.evidence.text.length};
      return prove('edit',source,task,ledgerNode(head.metric,head.period,false,false,bankEdit.op==='set'?bankEdit.bankId:undefined),[
        {id:'edit-mode',atom:editMode,...extent},{id:'edit-root',atom:editRoot,...extent},{id:'edit-bank',atom:editBank(change),...extent},
      ],budget,head);
    }
    if(!continuation.test(source.evidence.text)&&!civilContinuation.test(source.evidence.text))
      return unresolved('unproved_ledger_continuation');
    const today=currentDay(basis);
    const { edits } = parse(source.evidence, today, budget, 'edit');
    const fresh=(edits.length?[]:parse(source.evidence,today,budget,'fresh_metric').standalone)
      .filter((p):p is Parsed&{period:Period}=>!('month' in p.period)&&!p.bank&&!p.grouping&&!p.dailyDenominator&&!p.ownerSummary);
    if(fresh.length){
      const unique=new Map(fresh.map(p=>[recognitionDigest([p.metric.key,p.period]),p]));
      if(unique.size!==1)return unresolved('ambiguous_fresh_ledger_metric');
      const p=unique.values().next().value!,rejected=rejectPeriod(p.period,today,basis.timezone,budget);
      if(rejected)return unresolved(rejected);
      const head=await readHead();budget.tick();
      if(!isIssuedRecognitionExtractionSource(source)||!isIssuedRecognitionLedgerHead(head,source.frame)||
         head.bankId||head.groupedDimension||Object.keys(head).length!==2||head.metric===p.metric.key)return unresolved('unavailable_fresh_ledger_scope');
      // It is a new Semantic task, not a period-only edit. The current head
      // is solely a scope barrier: not a single operand comes from it.
      const node=ledgerNode(p.metric.key,p.period);
      const task={...signature,parameters:node.parameters!,conditions:ledgerConditions(p.period)};
      const obligations=makeObligations(p).map(o=>o.id==='intent'?{...o,start:0}:o);
      return prove('fresh_ledger_metric',source,task,node,obligations,budget,head);
    }
    const unique = new Map(edits.map(p => [recognitionDigest(p.period), p]));
    if (unique.size !== 1) return unresolved(unique.size ? 'ambiguous_ledger_continuation' : 'unproved_ledger_continuation');
    const edit = unique.values().next().value!;
    if(edit.groupedOnly&&!ledgerRefreshParentPin(basis))return unresolved('unavailable_grouped_period_head');
    if (!('month' in edit.period)) {
      const rejected = rejectPeriod(edit.period, today, basis.timezone, budget);
      if (rejected) return unresolved(rejected);
    }
    const head = await readHead();
    budget.tick();
    if (!isIssuedRecognitionExtractionSource(source) || !isIssuedRecognitionLedgerHead(head, source.frame))
      return unresolved('unavailable_ledger_head');
    if(head.groupedDimension){
      if(head.bankId||head.merchantRegroup||!ledgerRefreshParentPin(basis)||head.metric!=='income'&&head.metric!=='expenses')
        return unresolved('unproved_grouped_period_edit');
      const target=groupedPeriodReplacement(edit.period,today);
      if(!target||isDeepStrictEqual(target,head.period))return unresolved('unproved_grouped_period_edit');
      // Explicit bounds already passed the same test before reading the head.
      if('month' in edit.period){
        const rejected=rejectPeriod(target,today,basis.timezone,budget);
        if(rejected)return unresolved(rejected);
      }
      const change={op:'set',target:periodSlotAlias,value:target};
      const task={context:{mode:'edit',ref:headAlias,changes:[change]}};
      return prove('grouped_period_edit',source,task,
        {...ledgerNode(head.metric,target,false,head.groupedDimension==='merchant'?'merchant':true),id:groupedLedgerPeriodEditRoot},[
          {id:'edit-mode',atom:editMode,...edit.marker},{id:'edit-root',atom:editRoot,...edit.marker},
          {id:'edit-period',atom:editPeriod(change),...edit.periodSpan},
        ],budget,head);
    }
    if(edit.groupedOnly)return unresolved('unavailable_grouped_period_head');
    let installed: Period, inheritedYear: number | undefined;
    if ('month' in edit.period) {
      inheritedYear = Number(head.period.start.slice(0, 4));
      // C06 checks the final included day rather than endExclusive. An
      // actually multi-year anchor cannot supply one unambiguous year.
      if (head.period.end <= head.period.start || civil(shiftDays(head.period.end, -1)).getUTCFullYear() !== inheritedYear)
        return unresolved('ambiguous_ledger_continuation_year');
      if(edit.period.days){
        const {first,last}=edit.period.days;
        try{
          const bounds=civilDayWindow(today,first,last,edit.period.month,inheritedYear);
          if(!bounds.from||!bounds.through)throw new CalendarRefusal();
          installed=interval(bounds.from,shiftDays(bounds.through,1));
        }catch(error){
          if(error instanceof TypeError&&error.message==='TASK_PERIOD_DAY_RANGE_DATE')
            return unresolved('invalid_ledger_continuation_day');
          throw error;
        }
      }else installed = monthPeriod(inheritedYear, edit.period.month);
      const rejected = rejectPeriod(installed, today, basis.timezone, budget);
      if (rejected) return unresolved(rejected);
    } else installed = edit.period;
    const change = { op: 'set', target: periodSlotAlias, value: installed };
    const task = { context: { mode: 'edit', ref: headAlias, changes: [change] } };
    const obligations = [
      { id: 'edit-mode', atom: editMode, ...edit.marker },
      { id: 'edit-root', atom: editRoot, ...edit.marker },
      { id: 'edit-period', atom: editPeriod(change), ...edit.periodSpan },
    ];
    // C05: rebuild the same singleton read recipe with only its registered
    // period value replaced; the head cannot carry a prior amount or another
    // optional surface. The result is a fresh read against the current basis.
    return prove('edit', source, task, ledgerNode(head.metric, installed,false,false,head.bankId), obligations, budget, head, inheritedYear);
  } catch (error) {
    return unresolved(reason(error));
  }
}

/** Candidate checking never trusts model IDs or fields as source evidence.
 * We currently accept only the exact independently bound aggregate shape. */
export function verifyRecognitionLedgerCandidate(proof: Proven, candidate: JsonObject, budget: RecognitionWorkBudget): boolean {
  const sourceProof = proofs.get(proof);
  if (!sourceProof || !isIssuedRecognitionExtractionSource(sourceProof.source)) return false;
  const { source, head, inheritedYear } = sourceProof;
  try {
    const serialized = JSON.stringify({ tasks: [candidate] });
    budget.tick(serialized.length);
    const actual = decodeRecognitionSemantic(serialized).tasks[0]!;
    const { id, emit, ...rest } = actual;
    const scoped = proof.expectedTask.id !== undefined;
    if (emit === false || !isDeepStrictEqual(scoped ? { ...rest, id } : rest, proof.expectedTask)) return false;
    const claims: Coverage['claims'][number][] = [];
    const origins: Coverage['origins'][number][] = [{ occurrence: 'scope', kind: 'registered_policy', atom: defaultScope }];
    if(proof.mode==='merchant_regroup'){
      if(!isIssuedRecognitionLedgerHead(head,source.frame)||!head.merchantRegroup||head.bankId||proof.node.id!==ledgerMerchantRegroupRoot||
       head.merchantRegroup.fromCategoryReport&&!ledgerMerchantRegroupWholeReport(source.evidence.text)||
       !isDeepStrictEqual(proof.node,{...ledgerNode(head.metric,head.period,false,'merchant'),id:ledgerMerchantRegroupRoot}))return false;
      const edit=actual.context as JsonObject,change=(edit.changes as JsonObject[])[0]!;
      claims.push(
       {occurrence:'merchant-mode',atom:atom('intent',['context','mode'],edit.mode!,'continue_with_recomputation'),sourceObligations:['merchant-mode']},
       {occurrence:'merchant-root',atom:atom('reference',['context','ref'],edit.ref!,'single_visible_compatible_head'),sourceObligations:['merchant-root']},
       {occurrence:'merchant-grouping',atom:editMerchant(change),sourceObligations:['merchant-grouping']},
      );
      const inherited={intent:intent(signature.action),subject:subject(signature.subject),operation:operation(signature.operation),
       metric:metric(head.metric),period:period({field:'period',op:'eq',value:head.period})};
      for(const [occurrence,value] of Object.entries(inherited)){
       claims.push({occurrence,atom:value});origins.push({occurrence,atom:value,kind:'authorized_context'});
      }
    } else if(proof.mode==='ledger_refresh'){
      if(!isIssuedRecognitionLedgerHead(head,source.frame)||proof.node.id!==ledgerRefreshRoot)return false;
      const reuse=actual.context as JsonObject,conditions=readRecognitionLedgerRows(proof.node.conditions?.rows);
      if(!conditions||!isDeepStrictEqual(conditions.period,head.period)||conditions.bank!==head.bankId||
         proof.node.parameters?.['analysis.metric']!==head.metric)return false;
      claims.push(
       {occurrence:'refresh-mode',atom:atom('intent',['context','mode'],reuse.mode!,'reexecute_canonical_read'),sourceObligations:['refresh-mode']},
       ...(proof.obligations.some(o=>o.id==='current-data')?[{occurrence:'current-data',
        atom:atom('intent',['context','mode'],reuse.mode!,'explicit_current_data_modifier'),sourceObligations:['current-data']}]:[]),
       {occurrence:'refresh-root',atom:atom('reference',['context','ref'],reuse.ref!,'single_visible_compatible_head'),sourceObligations:['refresh-root']},
      );
      const inherited={intent:intent(signature.action),subject:subject(signature.subject),operation:operation(signature.operation),
       metric:metric(head.metric),period:period(conditions.window,!!head.bankId),...(conditions.bankCondition?{bank:bank(conditions.bankCondition)}:{})};
      for(const [occurrence,value] of Object.entries(inherited)){
       claims.push({occurrence,atom:value});origins.push({occurrence,atom:value,kind:'authorized_context'});
      }
    } else if (proof.mode === 'edit'||proof.mode==='grouped_period_edit') {
      if (!isIssuedRecognitionLedgerHead(head, source.frame)) return false;
      const edit = actual.context as JsonObject;
      const change=(edit.changes as JsonObject[])[0]!,bankChange=change.target===bankSlotAlias;
      if(proof.mode==='grouped_period_edit'){
        const rows=readRecognitionLedgerRows(proof.node.conditions?.rows);
        if(!head.groupedDimension||head.bankId||proof.node.id!==groupedLedgerPeriodEditRoot||bankChange||
          change.target!==periodSlotAlias||change.op!=='set'||!rows||rows.bank||typeof rows.period.start!=='string'||typeof rows.period.end!=='string'||
          !isDeepStrictEqual(rows.period,change.value)||
          !isDeepStrictEqual(proof.node,{...ledgerNode(head.metric,{start:rows.period.start,end:rows.period.end},false,
            head.groupedDimension==='merchant'?'merchant':true),id:groupedLedgerPeriodEditRoot}))return false;
      }else if(head.groupedDimension)return false;
      claims.push(
        { occurrence: 'edit-mode', atom: atom('intent', ['context', 'mode'], edit.mode!, 'continue_with_recomputation'), sourceObligations: ['edit-mode'] },
        { occurrence: 'edit-root', atom: atom('reference', ['context', 'ref'], edit.ref!, 'single_visible_compatible_head'), sourceObligations: ['edit-root'] },
        bankChange?{occurrence:'edit-bank',atom:editBank(change),sourceObligations:['edit-bank']}:
         {occurrence:'edit-period',atom:editPeriod(change),sourceObligations:['edit-period']},
      );
      // The exact head is the independent authorized origin for preserved
      // semantics, not the current text, nor a model's proposed numbers.
      const inherited = {
        intent: intent(signature.action), subject: subject(signature.subject), operation: operation(signature.operation),
        metric: metric(head.metric),
        ...(head.groupedDimension?{grouping:grouping(head.groupedDimension)}:{}),
        ...(bankChange?{period:period({field:'period',op:'eq',value:head.period},change.op==='set')}:
          head.bankId?{bank:bank({field:'bank',op:'eq',value:head.bankId})}:{}),
        ...(inheritedYear === undefined ? {} : { calendarAnchor: calendarAnchor(inheritedYear) }),
      };
      for (const [occurrence, value] of Object.entries(inherited)) {
        claims.push({ occurrence, atom: value });
        origins.push({ occurrence, atom: value, kind: 'authorized_context' });
      }
    } else {
      if(proof.mode==='fresh_ledger_metric'&&(!isIssuedRecognitionLedgerHead(head,source.frame)||
        head.bankId||Object.keys(head).length!==2||head.metric===(actual.parameters as JsonObject)['analysis.metric']))return false;
      const rows=readRecognitionLedgerRows((actual.conditions as JsonObject).rows);
      if(!rows)return false;
      claims.push(
      { occurrence: 'intent', atom: intent(actual.action!), sourceObligations: ['intent'] },
      { occurrence: 'subject', atom: subject(actual.subject!), sourceObligations: ['subject'] },
      { occurrence: 'operation', atom: operation(actual.operation!), sourceObligations: ['operation'] },
      { occurrence: 'metric', atom: metric((actual.parameters as JsonObject)['analysis.metric']!), sourceObligations: ['metric'] },
      { occurrence: 'period', atom: period(rows.window,!!rows.bank), sourceObligations: ['period'] },
      ...(rows.bankCondition?[{occurrence:'bank',atom:bank(rows.bankCondition),sourceObligations:['bank']}]:[]),
      ...(proof.mode==='category_groups'||proof.mode==='merchant_groups' ? [{
        occurrence:'grouping',atom:grouping((actual.parameters as JsonObject)['analysis.grouping']!),sourceObligations:['grouping'],
      }] : []),
      ...(actual.operation === dailyLedgerSignature.operation ? [{
        occurrence:'daily-denominator', atom:daily((actual.parameters as JsonObject)[dailyLedgerParameter]!),
        sourceObligations:['daily-denominator'],
      }] : []),
      );
    }
    claims.push({ occurrence: 'scope', atom: defaultScope });
    const key = (name: string) => proof.node.id + ':' + name;
    return compareRecognitionCoverage({ original: source.evidence.text, obligations: proof.obligations,
      claims: scoped ? claims.map(c => ({ ...c, occurrence: key(c.occurrence), atom: { ...c.atom, branch: proof.node.id },
        ...(c.sourceObligations ? { sourceObligations: c.sourceObligations.map(key) } : {}) })) : claims,
      origins: scoped ? origins.map(o => ({ ...o, occurrence: key(o.occurrence), atom: { ...o.atom, branch: proof.node.id } })) : origins,
      issues: [], hard,
      grammarComplete: true, model: false, readOnlyInterpretation: true, materialAlternative: false }, budget).proof === 'true';
  } catch (error) {
    if (error instanceof RecognitionWorkLimit || error instanceof TypeError) return false;
    throw error;
  }
}
