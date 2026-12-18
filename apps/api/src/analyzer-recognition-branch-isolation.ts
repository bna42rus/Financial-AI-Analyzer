import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { admitRecognitionDependencies } from './analyzer-recognition-dependencies.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';

type Span = Readonly<{ start: number; end: number }>;
type Lexical = RecognitionExtractionSource['evidence']['lexical'][number];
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
  verifyStructure: VerifyStructure, budget: RecognitionWorkBudget) {
  if (!isIssuedRecognitionExtractionSource(source)) return refuse('unissued_source');
  const { text, lexical, syntax, numbers, wordNumbers, incomplete } = source.evidence;
  // No quoted/nested/disjunctive boundary is authorized by this slice.
  if (groups.length<2 || groups.length!==separators.length+1 || incomplete.length || syntax.length)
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
