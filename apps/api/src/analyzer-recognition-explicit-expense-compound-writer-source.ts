import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionScopedPublicConcept,recognitionScopedPublicConceptVersion,type RecognitionScopedPublicConceptGrant}
 from './analyzer-recognition-scoped-public-concept.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
const inside=(a:Span,b:Span)=>a.start<=b.start&&a.end>=b.end;

/** Additive pre-admission discipline for the explicitly enrolled local
 * expense-only D48 writer. This can neither mint the outer server grant nor
 * authorize a model, ledger window, reserve, claim, publication or replay.
 * Generic C04/C07 and the independent nonpublishing rehearsal stay as-is. */
export function readRecognitionExplicitExpenseCompoundWriterSource(grant:RecognitionScopedPublicConceptGrant,
 source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 const matched=readRecognitionScopedPublicConcept(grant,source,basis);
 if(grant.version!==recognitionScopedPublicConceptVersion||matched?.native.node.parameters?.['analysis.metric']!=='expenses'||
    matched.glossaryOffer.route!=='interpret')return null;
 try{
  const {native,nativeExtent}=matched,{lexical,numbers}=source.evidence;
  budget.tick(native.obligations.length+lexical.length+numbers.length);
  const periods=native.obligations.filter(o=>o.atom.kind==='condition'&&o.atom.role==='operation_date_interval');
  const intents=native.obligations.filter(o=>o.atom.kind==='intent'&&o.atom.role==='aggregate_intent');
  const metrics=native.obligations.filter(o=>o.atom.kind==='parameter'&&o.atom.role==='ledger_metric');
  if(periods.length!==1||intents.length!==1||metrics.length!==1)return null;
  const period=periods[0]!,intent=intents[0]!,metric=metrics[0]!;
  if(![period,intent,metric].every(o=>inside(nativeExtent,o))||
     !numbers.some(n=>!n.quoted&&inside(period,n)&&
       (/^[0-9]{4}$/u.test(n.raw)||n.alternatives.some(a=>a.kind==='date'&&typeof a.value==='string'))))return null;
  // Expense is already a native money measure. Require the exact native
  // amount directive rather than silently making a bare expense noun a sum.
  if(!lexical.some(t=>!t.quoted&&inside(intent,t)&&(
   t.kind==='operation'&&t.key==='sum'||
   t.kind==='marker'&&t.key==='request_quantity'&&t.start<=metric.start||
   t.kind==='action'&&t.key==='compute'&&t.end<=metric.start&&
    !lexical.some(x=>x.kind==='action'&&x.key==='read'&&x.start===t.start&&x.end===t.end)
  )))return null;
  return matched;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
