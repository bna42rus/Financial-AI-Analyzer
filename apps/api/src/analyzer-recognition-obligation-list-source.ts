import { isDeepStrictEqual } from 'node:util';
import type { RegistrySelection } from '../../../packages/analyzer/src/cashflow-calendar.ts';
import { checkRegistrySelection, obligationLabelKey } from '../../../packages/analyzer/src/obligations.ts';
import { safeText } from '../../../packages/privacy/src/text.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionExecutionDescriptors, recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { decodeRecognitionSemantic, freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject, RecognitionSemantic } from './analyzer-recognition-wire.ts';
import type { VerifiedRecognitionNode } from './analyzer-recognition-plan.ts';

const signature = { action:'read', subject:'obligation', operation:'obligation_list' } as const;
const id='obligation-list', slot='calendar.registrySelection';
const descriptor=recognitionExecutionDescriptors().find(x=>x.owner===signature.operation);
const registered=descriptor?.adapter==='registry'&&!descriptor.internal&&!descriptor.outputs.length&&
  isDeepStrictEqual(descriptor.signature,signature)&&recognitionResultKey==='result.display';

type Span = Readonly<{ start:number; end:number }>;
type Name = Readonly<{ value:string; valueSpan:Span; quoteSpan:Span }>;
export type PlannedObligationSelection = Readonly<{scope:RegistrySelection['scope'];names:readonly string[];settlementMode:'planned'}>;
export type RecognitionPlannedObligationSource = Readonly<{
  frame:RecognitionSourceFrame; expectedTask:JsonObject; semantic:RecognitionSemantic; node:VerifiedRecognitionNode;
  selection:PlannedObligationSelection; roles:Readonly<{action:Span;subject:Span;selector?:Span;planned?:Span;names:readonly Name[]}>;
}>;
const issued = new WeakMap<RecognitionPlannedObligationSource,RecognitionExtractionSource>();
const lead=/^(?<action>покажи(?:те)?|выведи(?:те)?|перечисли(?:те)?|какие у меня)(?: (?<all>все))? (?<subject>(?:мои )?сохраненные обязательства|реестр обязательств)(?: (?<selector>только|кроме|за исключением))?(?: *:)?$/du;
const plannedSuffix=/^ *(?:,|;) *(?<mode>только по плану) *[.?!]? *$/du;
const join=/^[ \t\u00a0\u202f]*(?:[,;][ \t\u00a0\u202f]*(?:и[ \t\u00a0\u202f]+)?|и[ \t\u00a0\u202f]+)[ \t\u00a0\u202f]*$/iu;
const quotes:Record<string,string>={'«':'»','“':'”','„':'“','"':'"'};
function matchPart(f:ReturnType<typeof foldRecognitionText>,pair:readonly [number,number],origin=0):Span{
  return {start:origin+f.spans[pair[0]]!.start,end:origin+f.spans[pair[1]-1]!.end};
}
function parse(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  const {text,syntax,lexical,numbers,wordNumbers,incomplete}=source.evidence;
  if(!text.length||text.length>1000||incomplete.length||/[\p{Cf}\p{Cs}\x00-\x08\x0a-\x1f\x7f\u2028\u2029]/u.test(text))return null;
  budget.tick(text.length+syntax.length+lexical.length+numbers.length+wordNumbers.length);
  const quoted=syntax.filter(q=>q.kind==='quote');
  const nested=syntax.filter(q=>q.kind!=='quote');
  budget.tick(nested.length*quoted.length);
  if(quoted.length>120||nested.some(q=>q.kind==='unmatched_quote'||!quoted.some(span=>span.start<q.start&&q.end<span.end))||
     numbers.some(x=>!x.quoted)||wordNumbers.some(x=>!x.quoted)||lexical.some(x=>x.kind==='entity'||x.entityRef!==undefined))return null;
  const terminal=text.lastIndexOf(text.trimEnd().at(-1)??'');
  // Use original coordinates to delimit the header and optional closed suffix;
  // digits and finance terms inside a matching quote are a literal name only.
  const named=quoted.length>0, names:Name[]=[];
  const first=named?quoted[0]!.start:text.search(/[,;]/u);
  const end=first>=0?first:/[.?!]/u.test(text[terminal]??'')?terminal:text.length;
  if(!/^[А-Яа-яЁё \t\u00a0\u202f:]+$/u.test(text.slice(0,end)))return null;
  const prefix=foldRecognitionText(text.slice(0,end));
  const m=lead.exec(prefix.value);if(!m)return null;
  const head=m.indices!.groups!,mode=m.groups!.selector,hasAll=!!head.all;
  if((!!mode&&!named)||(hasAll&&named&&mode!=='кроме'&&mode!=='за исключением')||(!named&&prefix.value.endsWith(':')))return null;
  let after=end;
  for(const q of quoted){
    budget.tick();
    if(q.start<after||names.length&&(!join.test(text.slice(after,q.start))))return null;
    if(quotes[text[q.start]!]!==text[q.end-1])return null;
    const valueSpan={start:q.start+1,end:q.end-1},value=text.slice(valueSpan.start,valueSpan.end);
    if(!value||safeText(value,80)!==value||/[«»“”„"]/u.test(value)||!obligationLabelKey(value))return null;
    names.push({value,valueSpan,quoteSpan:{start:q.start,end:q.end}});after=q.end;
  }
  if(new Set(names.map(x=>obligationLabelKey(x.value))).size!==names.length)return null;
  const tail=text.slice(after);
  if(/[^А-Яа-яЁё \t\u00a0\u202f,;.!?]/u.test(tail))return null;
  const folded=foldRecognitionText(tail),explicit=plannedSuffix.exec(folded.value);
  if(!explicit&&!/^[ \t\u00a0\u202f]*[.?!]?[ \t\u00a0\u202f]*$/u.test(tail))return null;
  const selection={scope:!named?'all':mode==='кроме'||mode==='за исключением'?'exclude':'include',names:names.map(n=>n.value),settlementMode:'planned'} as const satisfies RegistrySelection;
  checkRegistrySelection(selection,text);
  return {selection,roles:{action:matchPart(prefix,head.action!),subject:matchPart(prefix,head.subject!),
    ...(head.selector||head.all?{selector:matchPart(prefix,(head.selector??head.all)!)}:{}),
    ...(explicit?{planned:matchPart(folded,explicit.indices!.groups!.mode!,after)}:{}),names}};
}

/** An exact whole-source planned list candidate. Never an actual/reconcile,
 * forecast, current account, history view, calendar execution or mutation. */
export function proveRecognitionPlannedObligationSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!registered||!isIssuedRecognitionExtractionSource(source)||!recognitionHasUnfilteredLedgerScope(basis)||
     basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
     source.frame.basisDigest!==recognitionDigest(basis))return null;
  try{
    const parsed=parse(source,budget);if(!parsed)return null;
    const {scope,names,settlementMode}=parsed.selection;
    const parameters={[slot]:{'analysis.scope':scope,'analysis.names':names,'analysis.settlementMode':settlementMode}};
    const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id,...signature,parameters}]}));
    const node:VerifiedRecognitionNode={id,...signature,visible:true,proof:'true',parameters,requestedOutputs:[recognitionResultKey]};
    const proof:RecognitionPlannedObligationSource=freezeRecognitionValue({...parsed,frame:source.frame,node,semantic,expectedTask:semantic.tasks[0]!});
    issued.set(proof,source);return proof;
  }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export function verifyRecognitionPlannedObligationSource(proof:RecognitionPlannedObligationSource,source:RecognitionExtractionSource,basis:JsonObject){
  return issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&proof.frame.basisDigest===recognitionDigest(basis);
}
export function verifyRecognitionPlannedObligationTask(proof:RecognitionPlannedObligationSource,source:RecognitionExtractionSource,basis:JsonObject,task:JsonObject){
  return verifyRecognitionPlannedObligationSource(proof,source,basis)&&isDeepStrictEqual(proof.expectedTask,task);
}
