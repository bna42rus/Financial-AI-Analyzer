import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { admitRecognitionDependencies } from './analyzer-recognition-dependencies.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';

type Span = Readonly<{ start: number; end: number }>;
type Lexical = RecognitionExtractionSource['evidence']['lexical'][number];
type Syntax = RecognitionExtractionSource['evidence']['syntax'][number];
type Node = Readonly<Span & { id: string; visible: boolean; blocked?: 'known_missing' | 'known_unsupported' | 'access_denied' }>;
type Scope = Readonly<Span & { occurrence: string; owners: readonly string[] }>;
type Edge = Readonly<{ producer: string; consumer: string }>;
export type RecognitionBranchStructure = Readonly<Span & {
  id: string;
  frame: RecognitionSourceFrame;
  /** Authoritative source grammar, including trivia, must consume this whole
   * extent and prove no escaped subject, condition, entity, reference, or action. */
  consumed: readonly Span[];
  scope: readonly Scope[];
  effect: 'read_only' | 'unknown' | 'write';
  /** Every ID is a typed occurrence. An unregistered/unparsed owner is not a
   * substitute for an established blocked node, and cannot issue a structure. */
  nodes: readonly Node[];
  /** Includes every admitted typed Ref occurrence; graph traversal merges
   * equal producer→consumer pairs, not the underlying Ref occurrences. */
  dependencies: readonly Edge[];
}>;
type Separator = Readonly<Span & { marker: Lexical }>;
type View = Readonly<{ id:string; state:'ready'|'blocked'|'pruned' }>;
export type RecognitionBranchIsolationReceipt = Readonly<{
  frame: RecognitionSourceFrame;
  order: readonly string[];
  blocked: readonly string[];
  pruned: readonly string[];
  /** Original source/group order, including blocked visible results. */
  groups: readonly Readonly<{ id: string; visible: readonly View[] }>[];
}>;
export type RecognitionIndependentSegment = Readonly<Span & {id:string}>;
export const recognitionLocalDisplayGroupLimit=5; // Preserve the existing Report/1 partition bound.
const issuedSegments=new WeakMap<RecognitionIndependentSegment,RecognitionExtractionSource>();
// A punctuation mark alone is not independence. A dictionary parallel
// operator must sit between two complete, self-contained affirmative tasks.
// An internal semicolon is deliberately left to a leaf's field grammar.
export function recognitionIndependentSegments(source: RecognitionExtractionSource,budget: RecognitionWorkBudget) {
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const { text, lexical, syntax, incomplete } = source.evidence;
  if (incomplete.length) return null;
  const marks: { start: number; end: number; marker: {start:number;end:number};
    conjunction: {start:number;end:number} | null }[] = [];
  const space = /[ \t\n\r\u00a0\u202f]/u;
  const word = /[\p{L}\p{M}\p{N}_]/u;
  const beforeSpace = (at: number) => { while (at > 0 && space.test(text[at - 1]!)) { budget.tick(); at--; } return at; };
  let syntaxIndex=0,depth=0,quotedUntil=0;
  for (const token of lexical) {
    budget.tick();
    if (token.kind !== 'marker' || token.key !== 'parallel' || token.quoted) continue;
    while(syntaxIndex<syntax.length&&syntax[syntaxIndex]!.start<token.start){
      budget.tick();
      const item=syntax[syntaxIndex++]!;
      if(item.kind==='quote')quotedUntil=Math.max(quotedUntil,item.end);
      else if(item.start>=quotedUntil)depth+=item.kind==='group_open'?1:-1;
    }
    if(depth!==0||token.start<quotedUntil)continue;
    // A semicolon or comma, or a separately written copulative/adversative
    // conjunction, must introduce the explicit parallel operator. The colon
    // is optional before a new complete task, never an omitted parameter.
    let left = beforeSpace(token.start), right = token.end;
    let conjunction: {start:number;end:number} | null = null;
    if (left < token.start && left > 0 && /^[иа]$/iu.test(text[left - 1]!) &&
        (!text[left - 2] || !word.test(text[left - 2]!))) {
      conjunction = { start:left - 1, end:left };
      left = beforeSpace(left - 1);
    }
    if (left > 0 && (text[left - 1] === ';' || text[left - 1] === ',')) left--;
    else if (!conjunction) continue;
    if (text[right] === ':') right++;
    else if (!space.test(text[right] ?? '')) continue;
    // Report/1 only defines fact references s1..s5.
    if (marks.length >= recognitionLocalDisplayGroupLimit - 1) return null;
    marks.push({ start: left, end: right, marker: token, conjunction });
  }
  if (!marks.length) return null;
  const segments: RecognitionIndependentSegment[] = [];
  let start = 0;
  for (const mark of marks) {
    if (mark.start <= start || lexical.some(x => {
      budget.tick();
      if (x.start >= mark.end || x.end <= mark.start) return false;
      if (!x.quoted && x.kind === 'marker' && x.key === 'parallel' &&
          x.start === mark.marker.start && x.end === mark.marker.end) return false;
      // «независимо друг от друга» includes the separate preposition «от»
      // (range). It has no range arguments here: the whole v4 lexicalized
      // operator consumes it. Reject entity matches, cross-boundary tokens,
      // and distinct alternative readings of the complete operator.
      if (!x.quoted && x.kind === 'marker' && x.key === 'range' &&
          x.start > mark.marker.start && x.end < mark.marker.end &&
          text.slice(x.start, x.end).toLocaleLowerCase('ru') === 'от') return false;
      if (!x.quoted && (x.kind === 'marker' || x.kind === 'operator') && mark.conjunction &&
          x.start === mark.conjunction.start && x.end === mark.conjunction.end) return false;
      return true;
    })) return null;
    segments.push({ start, end: mark.start, id: 'part-' + (segments.length + 1) });
    start = mark.end;
  }
  if (start >= text.length) return null;
  segments.push({ start, end: text.length, id: 'part-' + (segments.length + 1) });
  return Object.freeze(segments.map(segment=>{
    const issued=Object.freeze(segment);
    issuedSegments.set(issued,source);
    return issued;
  }));
}

export function isIssuedRecognitionIndependentSegment(segment:RecognitionIndependentSegment,source:RecognitionExtractionSource){
  return issuedSegments.get(segment)===source&&isIssuedRecognitionExtractionSource(source);
}

/** Read-only view of the same issued extraction, never a new evidence object.
 * Absolutely no token, syntax envelope or number may cross the issued cut.
 * Native calculators continue to validate their distinct full field grammars. */
export function readRecognitionIndependentExtent(source:RecognitionExtractionSource,seg:RecognitionIndependentSegment,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionIndependentSegment(seg,source)||source.evidence.incomplete.length)return null;
 try{
  const {lexical,syntax,numbers,wordNumbers}=source.evidence;
  const inside=(x:Span)=>x.start>=seg.start&&x.end<=seg.end;
  const overlap=(x:Span)=>x.start<seg.end&&x.end>seg.start;
  for(const rows of [lexical,syntax,numbers,wordNumbers])for(const x of rows){budget.tick();if(overlap(x)&&!inside(x))return null;}
  return Object.freeze({lexical:Object.freeze(lexical.filter(inside)),syntax:Object.freeze(syntax.filter(inside))});
 }catch(e){if(e instanceof RecognitionWorkLimit)return null;throw e;}
}
type VerifyStructure = (group: RecognitionBranchStructure, source: RecognitionExtractionSource,
  budget: RecognitionWorkBudget) => boolean;
const issued = new WeakMap<RecognitionBranchIsolationReceipt, RecognitionExtractionSource>();
const identifier = (value:unknown):value is string => typeof value==='string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$(?![\s\S])/u.test(value);
const occurrenceId = (value:unknown):value is string => typeof value==='string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,255}$(?![\s\S])/u.test(value);
const horizontal = '[ \\t\\u00a0\\u202f]';
const leftBoundary = new RegExp('^'+horizontal+'*[;,]'+horizontal+'*$', 'u');
const rightBoundary = new RegExp('^(?:'+horizontal+'*:'+horizontal+'*|'+horizontal+'*)$', 'u');
const bounded = (span:Span, hi:number, lo=0) => Number.isSafeInteger(span.start) && Number.isSafeInteger(span.end) &&
  span.start>=lo && span.start<span.end && span.end<=hi;
const overlaps = (a:Span, b:Span) => a.start<b.end && b.start<a.end;
const sameFrame = (a:RecognitionSourceFrame,b:RecognitionSourceFrame) =>
  a.requestId===b.requestId && a.sourceDigest===b.sourceDigest && a.basisDigest===b.basisDigest;
const refuse = (reason:'unissued_source'|'unproved_partition'|'unproved_structure'|'escaped_scope'|'work_limit') =>
  ({status:'unresolved' as const,reason});

/** This slice is proof-only: it does not recognize a sentence, choose a role,
 * mint a C04 node, materialize a Ref, or authorize a write. verifyStructure
 * is a *server-owned* proof port: validate exact scope/edges/coverage from a
 * separately issued full typed structure for *each* group. Never return true
 * merely because the separator was seen or a caller supplies these fields.
 * Unknown grammar cannot manufacture a bounded blocked group. A known typed
 * group blocked by missing data or access may still be isolated. The caller
 * still needs all normal C04/C09/C10 checks for every retained node and Ref. */
export function checkRecognitionBranchIsolation(source: RecognitionExtractionSource,
  groups: readonly RecognitionBranchStructure[], separators: readonly Separator[],
  verifyStructure: VerifyStructure, budget: RecognitionWorkBudget,
  proveLocalQuotedLabel?: (syntax:Syntax,group:RecognitionBranchStructure,source:RecognitionExtractionSource,budget:RecognitionWorkBudget)=>boolean) {
  if (!isIssuedRecognitionExtractionSource(source)) return refuse('unissued_source');
  const { text, lexical, syntax, numbers, wordNumbers, incomplete } = source.evidence;
  // No quoted/nested/disjunctive boundary is authorized by this slice.
  if (groups.length<2 || groups.length!==separators.length+1 || incomplete.length || syntax.length&&!proveLocalQuotedLabel)
    return refuse('unproved_partition');
  try {
    budget.tick(text.length+groups.length+separators.length+lexical.length);
    // Charge before copying, and give the proof port a read-only snapshot of
    // exactly this typed structure. It must compare to its own issued proof,
    // not object identity with a mutable proposal.
    const frozenGroups=groups.map(g=>{
      budget.tick(1+g.consumed.length+g.scope.length+g.nodes.length+g.dependencies.length);
      const take=({start,end}:Span)=>({start,end});
      return Object.freeze({id:g.id,...take(g),frame:Object.freeze({requestId:g.frame.requestId,
        basisDigest:g.frame.basisDigest,sourceDigest:g.frame.sourceDigest}),effect:g.effect,
        consumed:Object.freeze(g.consumed.map(s=>Object.freeze(take(s)))),
        scope:Object.freeze(g.scope.map(o=>{
          budget.tick(o.owners.length);
          return Object.freeze({...take(o),occurrence:o.occurrence,owners:Object.freeze([...o.owners])});
        })),
        nodes:Object.freeze(g.nodes.map(n=>Object.freeze({...take(n),id:n.id,visible:n.visible,
          ...(n.blocked===undefined?{}:{blocked:n.blocked})}))),
        dependencies:Object.freeze(g.dependencies.map(({producer,consumer})=>Object.freeze({producer,consumer}))),
      });
    });
    const issuedLexical = new Set(lexical);
    let at = 0;
    for (const [i,g] of frozenGroups.entries()) {
      if (!bounded(g,text.length) || g.start!==at || !text.slice(g.start,g.end).trim()) return refuse('unproved_partition');
      const cut=separators[i];
      if (!cut) {
        if (g.end!==text.length) return refuse('unproved_partition');
        continue;
      }
      const mark=cut.marker;
      if (!bounded(cut,text.length) || cut.start!==g.end || !issuedLexical.has(mark) || mark.quoted ||
          mark.kind!=='marker' || mark.key!=='parallel' || !bounded(mark,cut.end,cut.start) ||
          !leftBoundary.test(text.slice(cut.start,mark.start)) || !rightBoundary.test(text.slice(mark.end,cut.end)))
        return refuse('unproved_partition');
      // Reject any unconsumed structural, literal or entity evidence at the
      // cut. The v4 lexicalized «независимо друг от друга» includes «от»;
      // permit only this contained range token of the complete operator.
      for (const x of lexical) {
        budget.tick();
        if (x===mark || !overlaps(x,cut)) continue;
        if (!x.quoted && x.kind==='marker' && x.key==='range' && x.start>mark.start && x.end<mark.end &&
            text.slice(x.start,x.end).toLocaleLowerCase('ru')==='от') continue;
        return refuse('unproved_partition');
      }
      for (const list of [numbers,wordNumbers]) for (const x of list) {
        budget.tick(); if (overlaps(x,cut)) return refuse('unproved_partition');
      }
      at=cut.end;
    }
    const groupIds=new Set<string>(), occurrenceIds=new Set<string>(), nodeGroup=new Map<string,string>();
    const allNodes:Array<Node & { group:string }>=[], edges:Edge[]=[];
    for (const g of frozenGroups) {
      budget.tick(1+g.consumed.length+g.scope.length+g.nodes.length+g.dependencies.length);
      if (!identifier(g.id) || groupIds.has(g.id) || !sameFrame(g.frame,source.frame) ||
          g.effect!=='read_only' || !g.nodes.length || !g.nodes.some(n=>n.visible) || !g.scope.length) return refuse('unproved_structure');
      groupIds.add(g.id);
      let covered=g.start;
      for (const s of g.consumed) {
        if (!bounded(s,g.end,g.start) || s.start!==covered) return refuse('unproved_structure');
        covered=s.end;
      }
      if (covered!==g.end) return refuse('unproved_structure');
      for (const o of g.scope) {
        if (!occurrenceId(o.occurrence) || occurrenceIds.has(o.occurrence) || !bounded(o,g.end,g.start) ||
            o.owners.length!==1 || o.owners[0]!==g.id) return refuse('escaped_scope');
        occurrenceIds.add(o.occurrence);
      }
      for (const n of g.nodes) {
        if (!identifier(n.id) || nodeGroup.has(n.id) || !bounded(n,g.end,g.start) || typeof n.visible!=='boolean' ||
            (n.blocked!==undefined && !['known_missing','known_unsupported','access_denied'].includes(n.blocked)))
          return refuse('unproved_structure');
        nodeGroup.set(n.id,g.id);allNodes.push({...n,group:g.id});
      }
      // Verify the exact submitted group (including the enumerated bindings)
      // before it can affect the outcome; no implicit defaults for missing refs.
      if (verifyStructure(g,source,budget)!==true || !isIssuedRecognitionExtractionSource(source)) return refuse('unproved_structure');
    }
    // Only the new source-qualified caller may retain a closed literal inside
    // an already verified local group. Every other quote, nesting, escaped
    // span, interpreted quote and copied label remains outside this profile.
    for(const literal of syntax){
      budget.tick(1+frozenGroups.length);
      const matches=frozenGroups.filter(g=>bounded(literal,g.end,g.start));
      if(literal.kind!=='quote'||matches.length!==1||!matches[0]!.scope.some(s=>s.start===literal.start&&s.end===literal.end)||
        !proveLocalQuotedLabel||!proveLocalQuotedLabel(literal,matches[0]!,source,budget))return refuse('unproved_partition');
    }
    for (const g of frozenGroups) for (const edge of g.dependencies) {
      budget.tick();
      if (nodeGroup.get(edge.producer)!==g.id || nodeGroup.get(edge.consumer)!==g.id) return refuse('escaped_scope');
      edges.push(edge);
    }
    allNodes.sort((a,b)=>{
      budget.tick();return a.start-b.start||(a.id<b.id?-1:a.id>b.id?1:0);
    });
    const result=admitRecognitionDependencies(allNodes.map(({id,visible,blocked})=>({id,visible,blocked:blocked!==undefined})),edges,budget);
    const blocked=new Set(result.blocked),kept=new Set(result.order), visibleByGroup=new Map<string,View[]>();
    for (const n of allNodes) if(n.visible) {
      budget.tick();const views=visibleByGroup.get(n.group)??[];
      views.push(Object.freeze({id:n.id,state:kept.has(n.id)?'ready':blocked.has(n.id)?'blocked':'pruned'}));
      visibleByGroup.set(n.group,views);
    }
    const receipt:RecognitionBranchIsolationReceipt=Object.freeze({frame:source.frame,
      order:Object.freeze(result.order),blocked:Object.freeze(result.blocked),pruned:Object.freeze(result.pruned),
      groups:Object.freeze(frozenGroups.map(g=>Object.freeze({id:g.id,visible:Object.freeze(visibleByGroup.get(g.id)!)}))),
    });
    issued.set(receipt,source);
    return {status:'checked' as const,receipt};
  } catch(error) {
    if (error instanceof RecognitionWorkLimit) return refuse('work_limit');
    throw error;
  }
}

export function isRecognitionBranchIsolationReceipt(receipt:unknown,source:RecognitionExtractionSource):receipt is RecognitionBranchIsolationReceipt {
  return !!receipt && typeof receipt==='object' && issued.get(receipt as RecognitionBranchIsolationReceipt)===source &&
    isIssuedRecognitionExtractionSource(source);
}
