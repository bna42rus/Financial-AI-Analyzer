import {isDeepStrictEqual as same} from 'node:util';
import {isRecognitionLedgerSumMetric} from './analyzer-recognition-read-contract.ts';
import type {RecognitionLedgerSumMetric} from './analyzer-recognition-read-contract.ts';
/** Stage 7 comparative change: second minus first IN REQUEST ORDER, even
 * when the dates run backwards. This is not explicit subtraction in a
 * formula or the separate credit cashflow-minus-economic operator. */
export const recognitionPeriodDeltaOrder='second_minus_first';
export const recognitionPeriodDelta=(first:string,second:string)=>String(BigInt(second)-BigInt(first));
const integer=/^(?:0|-?[1-9][0-9]{0,80})$(?![\s\S])/u;
export const isRecognitionPeriodMinor=(value:unknown):value is string=>typeof value==='string'&&integer.test(value);

type PeriodDeltaFact=Readonly<{quality:string;value?:unknown;provenance?:Readonly<Record<string,unknown>>}>;
type VisibleExecution=Readonly<{outputs:readonly {outputs:readonly {key:string;fact:PeriodDeltaFact}[]}[]}>;

/** Call only after verifying the result/receipt identity. This is a declared
 * arithmetic policy check, never by itself authentication or authority. */
export function verifiedRecognitionPeriodDeltaOperands(fact:PeriodDeltaFact):readonly [string,string]|null{
 const p=fact.provenance,minor=p?.orderedMinor;
 if(fact.quality!=='exact'||!p||p.owner!=='compare_values'||p.source!=='fresh_ledger_comparison'||
   p.deltaOrder!==recognitionPeriodDeltaOrder||!Array.isArray(minor)||minor.length!==2||
   !isRecognitionPeriodMinor(minor[0])||!isRecognitionPeriodMinor(minor[1])||
   fact.value!==recognitionPeriodDelta(minor[0],minor[1]))return null;
 return [minor[0],minor[1]];
}

/** Old immutable receipts can be authentic without being displayable under
 * this policy. Allow using their verified checkpoint to admit a fresh turn,
 * but not re-displaying their obsolete amount as a same-ID/current result. */
export function hasCurrentRecognitionPeriodComparisonPolicy(execution:VisibleExecution|null):boolean{
 return execution===null||execution.outputs.every(row=>row.outputs.every(({key,fact})=>
  key!=='comparison.delta'||fact.quality!=='exact'||verifiedRecognitionPeriodDeltaOperands(fact)!==null));
}

type Operand=Readonly<{metric:RecognitionLedgerSumMetric;period:Readonly<{start:string;end:string}>}>;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Shape only, after source authorization. A new named bank, category, field,
 * grouping, or selected scope must not disappear when converting a signed
 * single-total recipe into a fresh unfiltered comparison operand. */
export function hasUnfilteredRecognitionComparisonOperand(recipe:unknown,node:Readonly<{parameters?:unknown;conditions?:unknown}>|undefined):recipe is Operand{
 if(!node||!record(recipe)||!isRecognitionLedgerSumMetric(recipe.metric)||!record(recipe.period))return false;
 const {metric,period:{start,end}}=recipe;
 return typeof start==='string'&&typeof end==='string'&&start<end&&
  same(recipe,{metric,period:{start,end}})&&same(node.parameters,{'analysis.metric':metric})&&
  same(node.conditions,{rows:{field:'period',op:'eq',value:{start,end}}});
}
