import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { canonicalFinancial } from '../../../packages/analyzer/src/next/financial-equality.ts';
import { freezeRecognitionValue } from './analyzer-recognition-wire.ts';
import { recognitionWordNumberScales, scanRecognitionWordNumbers } from './analyzer-recognition-word-numbers.ts';
import type { WordNumberEvidence } from './analyzer-recognition-word-numbers.ts';

type Span = Readonly<{ start: number; end: number }>;
type Target = Readonly<{ kind: string; key: string; qualifier?: string; entityRef?: string }>;
type Entry = Readonly<{ target: Target; forms: readonly string[]; formQualifiers?: Readonly<Record<string, string>> }>;
type Entity = Readonly<{ name: string; role: string; id: string }>;
type Lexical = Readonly<Target & Span & { quoted: boolean }>;
type Alternative = Readonly<{ kind: 'decimal' | 'date' | 'date_without_year' | 'time' | 'range' | 'expression' | 'ratio' | 'fraction'; value?: string }>;
type NumberEvidence = Readonly<Span & {
  raw: string;
  quoted: boolean;
  alternatives: readonly Alternative[];
  /** A child remains available for alternative readings of the full
   * envelope, not as an independent scalar. */
  wordNumberSpan?: Span;
}>;
type SyntaxEvidence = Readonly<Span & { kind: 'quote' | 'unmatched_quote' | 'group_open' | 'group_close' }>;
type Extraction = Readonly<{
  text: string;
  syntax: readonly SyntaxEvidence[];
  lexical: readonly Lexical[];
  numbers: readonly NumberEvidence[];
  wordNumbers: readonly WordNumberEvidence[];
  incomplete: readonly string[];
}>;
type LexicalIndex = { children: Map<string, LexicalIndex>; values: Map<string, Target> };
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });

export function foldRecognitionText(text: string) {
  let value = '';
  const spans: Span[] = [];
  for (const { segment, index } of segmenter.segment(text)) {
    const end = index + segment.length;
    for (const char of segment.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')) {
      if (/\p{White_Space}/u.test(char)) {
        if (value.endsWith(' ')) spans[spans.length - 1] = { start: spans.at(-1)!.start, end };
        else if (value) { value += ' '; spans.push({ start: index, end }); }
      } else {
        value += char;
        const span = { start: index, end };
        for (let i = 0; i < char.length; i++) spans.push(span);
      }
    }
  }
  if (value.endsWith(' ')) { value = value.slice(0, -1); spans.pop(); }
  return { value, spans };
}

const root = (): LexicalIndex => ({ children: new Map(), values: new Map() });
function add(index: LexicalIndex, text: string, target: Target) {
  let node = index;
  const folded = foldRecognitionText(text).value;
  if (!folded) return;
  for (const char of folded) {
    if (!node.children.has(char)) node.children.set(char, root());
    node = node.children.get(char)!;
  }
  node.values.set(canonicalFinancial(target), target);
}
const dictionaryFile = readFileSync(new URL('../../../packages/analyzer/contracts/recognition/dictionary.json', import.meta.url));
if (createHash('sha256').update(dictionaryFile).digest('hex') !== '4cc167704f2f35b982c88e73d4a1a63888a3d13581a6e79e9fe1aa4b3aed3d53') {
  throw new Error('ANALYZER_LEXICON_HASH_MISMATCH');
}
const dictionary = JSON.parse(dictionaryFile.toString('utf8')) as { entries: Entry[] };
const wordNumberScales = recognitionWordNumberScales(dictionary.entries);
/** Indexed by the same pinned V4 entries as C04. Cheap necessary marker probe only. */
export const recognitionNewTaskForms=Object.freeze(dictionary.entries.filter(e=>e.target.kind==='marker'&&e.target.key==='new_task').flatMap(e=>e.forms.map(f=>foldRecognitionText(f).value)));
const lexicalIndex = root();
for (const entry of dictionary.entries) {
  for (const form of entry.forms) {
    const qualifier = entry.formQualifiers?.[form];
    add(lexicalIndex, form, qualifier ? { ...entry.target, qualifier } : entry.target);
  }
}

const openings = new Map([['«', '»'], ['“', '”'], ['„', '“'], ['"', '"']]);
const closings = new Set(openings.values());
function readSyntax(text: string, budget: RecognitionWorkBudget) {
  const stack: { start: number; close: string }[] = [];
  const syntax: SyntaxEvidence[] = [];
  for (let i = 0; i < text.length; i++) {
    budget.tick();
    const char = text[i]!, open = stack.at(-1);
    if (open?.close === char) {
      stack.pop();
      syntax.push({ kind: 'quote', start: open.start, end: i + 1 });
    } else if (openings.has(char)) stack.push({ start: i, close: openings.get(char)! });
    else if (closings.has(char)) syntax.push({ kind: 'unmatched_quote', start: i, end: i + 1 });
    else if (char === '(' || char === ')') syntax.push({ kind: char === '(' ? 'group_open' : 'group_close', start: i, end: i + 1 });
  }
  syntax.push(...stack.map(({ start }) => ({ kind: 'unmatched_quote' as const, start, end: text.length })));
  return syntax.sort((a, b) => a.start - b.start || a.end - b.end);
}

const startsWord = (text: string) => /[\p{L}\p{N}\p{M}_]/u.test(text);
const codeAt = (text: string, at: number) => String.fromCodePoint(text.codePointAt(at) ?? 32);
const codeBefore = (text: string, at: number) => Array.from(text.slice(Math.max(at - 2, 0), at)).at(-1) ?? '';
const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const horizontal = String.raw`[\t \u00a0\u202f]`;
const signChain = String.raw`(?:[+−\-±]${horizontal}*)*`;
// Scan the whole envelope before classifying it. Repeated operators and
// exponent signs belong to the damaged fragment, rather than its children.
const operators = String.raw`${horizontal}*(?:[+−\-±–—×÷*/]${horizontal}*)+`;
const separators = String.raw`(?:${operators}|[.,/:_'’\p{Cf}]+|[eE]${signChain}|${horizontal}+)`;
const numeric = new RegExp(String.raw`${signChain}\p{N}+(?:${separators}\p{N}+)*`, 'yu');
const sign = /[+−\-±]/u;
const horizontalSpace = /[\t \u00a0\u202f]/u;
const numericHead = /\p{N}/u;
const decimal = /^([+−-]?[\t \u00a0\u202f]*)([0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]+)(?:[.,]([0-9]+))?$(?![\s\S])/u;
function alternatives(raw: string): Alternative[] {
  if (raw.replace(/[^0-9]/g, '').length > 64) return [];
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(raw);
  const dated = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/u.exec(raw);
  if (iso || dated) {
    const year = iso?.[1] ?? dated?.[3], month = (iso?.[2] ?? dated?.[2])!, day = (iso?.[3] ?? dated?.[1])!;
    const date = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
    if (year === '0000') return [];
    try { dateFact({ precision: 'day', date }); } catch { return []; }
    return [{ kind: 'date', value: date }, ...(iso ? [{ kind: 'expression' as const }] : [])];
  }
  if (/^\d+(?:\/\d+){1,2}$/u.test(raw)) {
    return raw.split('/').length === 2 ? [{ kind: 'date_without_year' }, { kind: 'expression' }, { kind: 'fraction' }] :
      [{ kind: 'date' }, { kind: 'expression' }];
  }
  const time = /^(\d{1,2}):(\d{2})$/u.exec(raw);
  if (time) return [{ kind: 'ratio' }, ...(Number(time[1]) < 24 && Number(time[2]) < 60 ? [{ kind: 'time' as const, value: raw }] : [])];
  if (/^\d+[\t \u00a0\u202f]*[−–—-][\t \u00a0\u202f]*\d+$/u.test(raw)) return [{ kind: 'range' }, { kind: 'expression' }];
  if (/^\d+[\t \u00a0\u202f]*[+×÷*/][\t \u00a0\u202f]*\d+$/u.test(raw)) return [{ kind: 'expression' }];
  const magnitude = decimal.exec(raw);
  if (!magnitude) return [];
  const [whole, fraction] = [magnitude[2]!.replace(/[ \u00a0\u202f]/g, ''), magnitude[3]];
  const sign = /^[-−]/u.test(raw) ? '-' : '';
  const result: Alternative[] = [{ kind: 'decimal', value: sign + whole + (fraction ? '.' + fraction : '') }];
  if (/^[+−-]/u.test(raw)) result.push({ kind: 'expression' });
  // D.M is an ambiguous shape, not a calendar fact. Even malformed
  // day/month values must not silently prove a decimal or be materialized as dates.
  if (/^\d{1,2}\.\d{1,2}$/u.test(raw.slice(magnitude[1]!.length))) result.push({ kind: 'date_without_year' });
  return result;
}

/** Classify the spelling only, not its source extent or role. The shared
 * extraction already owns every maximal numeric fragment. A caller of
 * this helper must either use the whole issued fragment or separately
 * prove a registered, unambiguous parse covering the entire compound.
 * Never scan an arbitrary suffix as a new independent scalar. */
export function recognitionUnambiguousDecimalSpelling(raw:string):string|null{
  const result=alternatives(raw);
  return result.length===1&&result[0]?.kind==='decimal'?result[0].value??null:null;
}

function readNumberEnvelopes(text:string,budget:RecognitionWorkBudget,quoted:(s:Span)=>boolean):NumberEvidence[] {
  const numbers:NumberEvidence[]=[];
  for (let at = 0; at < text.length;) {
    const start = at, head = codeAt(text, at);
    budget.tick();
    if (sign.test(head)) {
      // Skip a sign run with no following number in one pass. A global
      // regex would retry every suffix of the run in a damaged input.
      do {
        at++;
        while (horizontalSpace.test(text[at] ?? '')) { budget.tick(); at++; }
        budget.tick();
      } while (sign.test(text[at] ?? ''));
    }
    if (!numericHead.test(codeAt(text, at))) {
      if (at === start) at += head.length;
      continue;
    }
    numeric.lastIndex = start;
    const raw = numeric.exec(text)![0];
    budget.tick(raw.length);
    const span = { start, end: start + raw.length };
    at = span.end;
    let before = start - 1;
    while (before >= 0 && horizontalSpace.test(text[before]!)) { budget.tick(); before--; }
    const candidates = alternatives(raw);
    const operator = /^[+−-]/u.test(raw) && /[0-9)\]]/u.test(text[before] ?? '');
    numbers.push({ ...span, raw, quoted: quoted(span), alternatives: operator ? candidates.filter(candidate => candidate.kind !== 'decimal') : candidates });
  }
  return numbers;
}

/** Privacy was already checked by the existing assistant sanitizer. This
 * checks the only otherwise-rejected differences this exact-input lane may
 * admit: one-code-unit grouping spaces within an entire unambiguous original
 * R18 decimal. It grants no financial role, semantic interpretation or ID. */
export function hasOnlyRecognitionNumericSpacingDifferences(original:string,cleaned:string,budget:RecognitionWorkBudget) {
  if(original.length!==cleaned.length||original.length>2000)return false;
  const changes=new Set<number>();
  for(let i=0;i<original.length;i++){
    budget.tick();
    if(original[i]===cleaned[i])continue;
    if(cleaned[i]!==' '||!/[\u00a0\u202f]/u.test(original[i]!)||
       !/[0-9]/u.test(original[i-1]??'')||!/[0-9]/u.test(original[i+1]??''))return false;
    changes.add(i);
  }
  if(!changes.size)return false;
  const syntax=readSyntax(original,budget);
  if(syntax.some(x=>x.kind==='unmatched_quote'))return false;
  const quotes=syntax.filter(x=>x.kind==='quote');
  const quoted=(span:Span)=>quotes.some(q=>{budget.tick();return q.start<span.end&&span.start<q.end;});
  // Using the production maximal scanner is essential: a valid suffix of a
  // damaged range, exponent, fraction or grouped value is not its own scalar.
  for(const n of readNumberEnvelopes(original,budget,quoted)){
    if(n.quoted||n.alternatives.length!==1||n.alternatives[0]?.kind!=='decimal')continue;
    for(let i=n.start+1;i<n.end-1;i++){budget.tick();changes.delete(i);}
  }
  return changes.size===0;
}

/** R14–R28 yield source evidence, never authority or financial intent. */
export function extractRecognitionEvidence(
  text: string,
  entityScope: Readonly<{ basisDigest: string; complete: boolean; entities: readonly Entity[] }>,
  basisDigest: string,
  budget: RecognitionWorkBudget,
): Extraction {
  const incomplete: string[] = [];
  if (!text.trim() || text.length > 16384) return freezeRecognitionValue({ text, syntax: [], lexical: [], numbers: [], wordNumbers: [], incomplete: ['text_limit'] });
  const lexical: Lexical[] = [], numbers: NumberEvidence[] = [];
  let syntax: SyntaxEvidence[] = [];
  let wordNumbers: WordNumberEvidence[] = [];
  try {
    syntax = readSyntax(text, budget);
    const quotes = syntax.filter(range => range.kind === 'quote' || range.kind === 'unmatched_quote');
    if (syntax.some(range => range.kind === 'unmatched_quote')) incomplete.push('unmatched_quote');
    const quoteMask = new Int32Array(text.length + 1);
    for (const quote of quotes) { quoteMask[quote.start]!++; quoteMask[quote.end]!--; }
    let depth = 0, quotedTotal = 0;
    for (let i = 0; i < text.length; i++) {
      budget.tick();
      depth += quoteMask[i]!;
      quotedTotal += Number(depth > 0);
      quoteMask[i] = quotedTotal;
    }
    const quoted = (span: Span) => quoteMask[span.end - 1]! > (span.start ? quoteMask[span.start - 1]! : 0);
    let groups = 0;
    for (const token of syntax) {
      if (quoted(token)) continue;
      if (token.kind === 'group_open') groups++;
      else if (token.kind === 'group_close') groups--;
      if (groups < 0 || groups > 128) {
        incomplete.push('group_syntax');
        break;
      }
    }
    if (groups && !incomplete.includes('group_syntax')) incomplete.push('group_syntax');
    const dynamic = root();
    if (!entityScope.complete || entityScope.basisDigest !== basisDigest) incomplete.push('entity_scope');
    if (entityScope.basisDigest === basisDigest) {
      for (const entity of entityScope.entities) {
        budget.tick(entity.name.length);
        add(dynamic, entity.name, { kind: 'entity', key: entity.role, entityRef: entity.id });
      }
    }
    const { value, spans } = foldRecognitionText(text);
    const seen = new Set<string>();
    for (let i = 0; i < value.length; i++) {
      if (i && spans[i]!.start === spans[i - 1]!.start) continue;
      for (const rootIndex of [lexicalIndex, dynamic]) {
        let current: LexicalIndex | undefined = rootIndex;
        for (let j = i; j < value.length && current;) {
          budget.tick();
          const char = codeAt(value, j);
          current = current.children.get(char);
          j += char.length;
          if (!current || (j < value.length && spans[j - 1]!.start === spans[j]!.start)) continue;
          for (const target of current.values.values()) {
            budget.tick();
            if (startsWord(codeAt(value, i)) && startsWord(codeBefore(value, i)) &&
                !(target.kind === 'unit' && /[0-9]/u.test(codeBefore(value, i)))) continue;
            if (startsWord(codeBefore(value, j)) && startsWord(codeAt(value, j))) continue;
            const span = { start: spans[i]!.start, end: spans[j - 1]!.end };
            const candidate = { ...span, ...target, quoted: quoted(span) };
            const key = canonicalFinancial(candidate);
            if (seen.has(key)) continue;
            seen.add(key);
            if (seen.size > 16384) throw new RecognitionWorkLimit();
            lexical.push(candidate);
          }
        }
      }
    }
    numbers.push(...readNumberEnvelopes(text, budget, quoted));
    wordNumbers = scanRecognitionWordNumbers(text, numbers, wordNumberScales, quoted, budget);
    // Preserve each child candidate and its alternatives, but record its
    // envelope explicitly. Word-number spans are disjoint and ordered.
    let wordAt = 0;
    for (let i = 0; i < numbers.length && wordAt < wordNumbers.length; i++) {
      const digit = numbers[i]!;
      while (wordAt < wordNumbers.length && wordNumbers[wordAt]!.end <= digit.start) wordAt++;
      const word = wordNumbers[wordAt];
      if (word && word.start <= digit.start && word.end >= digit.end) {
        numbers[i] = { ...digit, wordNumberSpan: { start: word.start, end: word.end } };
      }
    }
  } catch (error) {
    if (!(error instanceof RecognitionWorkLimit)) throw error;
    // If maximal envelopes were not proven, no bare child can be reused.
    numbers.length = 0;
    wordNumbers = [];
    incomplete.push('work_limit');
  }
  lexical.sort((a, b) => a.start - b.start || a.end - b.end || order(a.kind, b.kind) || order(a.key, b.key) ||
    order(a.entityRef ?? '', b.entityRef ?? '') || order(a.qualifier ?? '', b.qualifier ?? ''));
  return freezeRecognitionValue({ text, syntax, lexical, numbers, wordNumbers, incomplete });
}
