import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionDigest,type JsonObject} from './analyzer-recognition-wire.ts';

/** Existing unambiguous compute actions; a bare "покажи" is not arithmetic. */
const arithmetic=new Set(['рассчитай','посчитай','вычисли','подсчитай','рассчитайте','посчитайте','рассчитать','посчитать','вычислить','подсчитать']);
export const explicitArithmetic=(s:string)=>arithmetic.has(s);
const allowed=new Set(['delivery_savings','transit_savings','income_allocation','salary_allocation']);
const structured=new Set(['savings_alternatives','bond_cashflow','portfolio_cashflow','debt_strategies','deposit_contract_monthly','deposit_contract_daily','cash_schedule','bonus_goal','priority_allocation','cashflow_calendar','ru_securities_tax','tax_by_rules']);
type Span=Readonly<{start:number;end:number}>;
export type FlatTermsFrame=Readonly<{owner:string;operation:Span;intent:Span;colon:number}>;
const originals=new WeakMap<FlatTermsFrame,RecognitionExtractionSource>();
export const hasFlatTermsFrame=(s:RecognitionExtractionSource,f:FlatTermsFrame)=>isIssuedRecognitionExtractionSource(s)&&originals.get(f)===s;
/** A heading grants only an original operand extent, not values, cadence,
 * priority, data access, a model call, or a runnable calculator. The downstream
 * whole-body verifier still owns every role and every required relation. */
export function issueFlatTermsFrame(s:RecognitionExtractionSource,basis:JsonObject,b:RecognitionWorkBudget,mode:'flat'|'current_local'='flat'):FlatTermsFrame|null{
 if(!isIssuedRecognitionExtractionSource(s)||basis.globalScope!=='unfiltered'||basis.checkpointHead!==null||basis.checkpointMac!==null||
  basis.clarificationTargetDigest!==undefined||basis.clarificationProtocol!==undefined)return null;
 const e=s.evidence,t=e.text,colon=t.indexOf(':');if(colon<3||colon>115||t.length>1024||e.incomplete.length||/[\p{Cf}\p{Cs}\x00-\x1f]/u.test(t))return null;
 b.tick(e.lexical.length+colon);
 const h=e.lexical.filter(x=>x.end<=colon&&!x.quoted),ops=h.filter(x=>x.kind==='operation'&&recognitionNativeCalculator(x.key));
 if(ops.length!==1||!(allowed.has(ops[0]!.key)||mode==='current_local'&&structured.has(ops[0]!.key))||!recognitionHasUnfilteredLedgerScope(basis)||s.frame.basisDigest!==recognitionDigest(basis))return null;
 const op=ops[0]!;
 // Only the two local, manual label grammars can contain quotes; every quote
 // must then be accounted for as a distinct, exact, inert display-name leaf.
 if(e.syntax.length&&((op.key!=='priority_allocation'&&op.key!=='cashflow_calendar')||
   e.syntax.some(q=>q.kind!=='quote'||q.start<=colon)))return null;
 const cap=recognitionNativeCalculator(op.key);if(!cap?.displayOnly||cap.variant!=='registered')return null;
 const actions=h.filter(x=>x.kind==='action'&&(x.end<=op.start||x.start>=op.end));
 if(actions.length!==1)return null;const a=actions[0]!;
 if(a.key!=='compute'||!explicitArithmetic(t.slice(a.start,a.end).toLocaleLowerCase('ru')))return null;
 const [left,right]=a.start<op.start?[a,op]:[op,a];
 if(t.slice(0,left.start).trim()||!/^\s+$/u.test(t.slice(left.end,right.start))||t.slice(right.end,colon).trim())return null;
 const frame=Object.freeze({owner:op.key,operation:Object.freeze({start:op.start,end:op.end}),intent:Object.freeze({start:a.start,end:a.end}),colon});
 originals.set(frame,s);return frame;
}

export const structuredTermsOwner=(owner:string)=>structured.has(owner);

/** Translate the proved original colon into a folded offset without reissuing
 * a second source or replacing the text visible to any scalar verifier. */
export function structuredBodyStart(s:RecognitionExtractionSource,f:FlatTermsFrame,owner:string,spans:readonly Span[]){
 if(f.owner!==owner||!structured.has(owner)||!hasFlatTermsFrame(s,f))return -1;
 const at=spans.findIndex(p=>p.start===f.colon&&p.end===f.colon+1);
 return at<0?-1:at+1;
}
