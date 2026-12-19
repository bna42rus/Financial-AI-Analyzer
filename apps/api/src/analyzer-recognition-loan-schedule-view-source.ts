import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type Span = Readonly<{ start:number; end:number }>;
type LoanRow = Extract<CalculatorResult,{kind:'loan'}>['rows'][number];
const rowFields = {
  axis:'month', payment:'paymentMinor', interest:'interestMinor',
} as const satisfies Record<'axis'|'payment'|'interest',keyof LoanRow>;

// Verify the pinned native display locator, not the distinct conditional
// calendar_schedule with the same lexical key. This has no values, date
// anchors, receipt, financial Ref, or permission to expose a prior answer.
function loanScheduleDisplayContract(){
  const loan=recognitionNativeCalculator('loan');
  const schedule=loan?.outputs.payment_schedule as
    {wireKey?:unknown;binding?:unknown;exposure?:unknown;directSource?:{locator?:unknown;unit?:unknown}}|undefined;
  if(loan?.owner!=='loan'||loan.variant!=='registered'||recognitionResultKey!=='result.display'||
    schedule?.wireKey!=='loan.payment_schedule'||schedule.binding!==null||schedule.exposure!=='display_only'||
    schedule.directSource?.locator!=='rows'||schedule.directSource.unit!=='table')return null;
  return freezeRecognitionValue({
    owner:loan.owner,executionKey:loan.key,variant:loan.variant,sourceOutput:recognitionResultKey,
    lexicalOutput:schedule.wireKey,rowLocator:schedule.directSource.locator,
    axis:{field:rowFields.axis,unit:'relative_month' as const},
    series:[{field:rowFields.payment,unit:'RUB_minor'},{field:rowFields.interest,unit:'RUB_minor'}] as const,
    referenceEligible:false as const,
  });
}
const displayContract=loanScheduleDisplayContract();

type Candidate = Readonly<{
  kind:'loan_schedule_view_candidate';
  frame:RecognitionSourceFrame;
  presentation:Readonly<{format:'chart';detail:'normal'}>;
  requires:'unique_current_verified_native_loan';
  display:NonNullable<typeof displayContract>;
  spans:Readonly<{action:Span;chart:Span;payment:Span;conjunction:Span;interest:Span;explicitView?:Span}>;
}>;
const issued=new WeakMap<Candidate,RecognitionExtractionSource>();
const blocked=(reason:string)=>({status:'unresolved' as const,reason});
const innerSpace=/^[ \t\u00a0\u202f]+$/u;
const edgeSpace=/^[ \t\u00a0\u202f]*$/u;
const end=/^[ \t\u00a0\u202f]*[.!?]?[ \t\u00a0\u202f]*$/u;

/** A source-only grammar probe; see product analyzer-improvement-program
 * §V2-05/V2-06 and task-execution-and-open-scope A10-04. The schedule noun and
 * the coordinated genitives are separate evidence. "процентов" means the
 * monthly interest component only in this attached money schedule reading;
 * a free percentage, rate, calendar schedule or new computation is not proved.
 *
 * The known READ/COMPUTE lexical alternative at "покажи" is not suppressed or
 * treated as a context grant. An eventual consumer must authenticate the exact
 * unique current native loan head (and choose view vs clarify) separately. */
export function potentialRecognitionLoanScheduleView(text:string):boolean {
  // Cheap selection, never an issued proof.
  return text.length<=256&&/^\s*(?:покажи(?:те)?|отобрази(?:те)?)\s+график\s+платежей\s+и\s+процентов(?:\s+без\s+пересч[её]та)?\s*[.!?]?\s*$/iu.test(text);
}

export function proveRecognitionLoanScheduleViewSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!displayContract||!isIssuedRecognitionExtractionSource(source)||
    source.frame.basisDigest!==recognitionDigest(basis)||
    basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash||
    basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis))return blocked('unavailable_basis');
  const {text,lexical,syntax,numbers,wordNumbers}=source.evidence;
  if(text.length>256||syntax.length||numbers.length||wordNumbers.length)return blocked('not_one_view');
  try{
    budget.tick(text.length);
    // Compare roles on coordinates in the original UTF-16 source; no folded
    // compound string or replacement tokens become authority.
    const words=[...text.matchAll(/[\p{L}\p{M}]+/gu)].map(match=>({start:match.index!,end:match.index!+match[0].length}));
    if(words.length!==5&&words.length!==7)return blocked('not_one_view');
    const [action,chart,payment,conjunction,interest,no,recalc]=words as [Span,Span,Span,Span,Span,Span?,Span?];
    if(!edgeSpace.test(text.slice(0,action.start))||!end.test(text.slice(words.at(-1)!.end))||
      words.slice(1).some((span,index)=>!innerSpace.test(text.slice(words[index]!.end,span.start))))return blocked('not_one_view');
    const token=(span:Span)=>text.slice(span.start,span.end);
    if(!/^(?:покажи(?:те)?|отобрази(?:те)?)$/iu.test(token(action))||!/^график$/iu.test(token(chart))||
      !/^платежей$/iu.test(token(payment))||!/^и$/iu.test(token(conjunction))||
      !/^процентов$/iu.test(token(interest)))return blocked('unproved_schedule_roles');
    const combined={start:chart.start,end:payment.end};
    const explicitView=no&&recalc ? {start:no.start,end:recalc.end}:undefined;
    const required=new Set<string>(),permitted=new Set<string>();
    const key=(span:Span,kind:string,id:string,qualifier?:string)=>JSON.stringify([span.start,span.end,kind,id,qualifier??null]);
    const allow=(span:Span,kind:string,id:string,necessary:boolean,qualifier?:string)=>{
      const item=key(span,kind,id,qualifier);permitted.add(item);if(necessary)required.add(item);
    };
    allow(action,'action','read',true); allow(action,'action','compute',false);
    allow(chart,'enum','presentation.format.chart',true);
    allow(combined,'output',displayContract.lexicalOutput,true);
    allow(combined,'enum','calendar.scheduleFact.payment_schedule',false);
    allow(payment,'role','payment',true); allow(payment,'subject','payment',false);
    allow(conjunction,'marker','and',true); allow(interest,'unit','percent',true);
    if(explicitView){
      allow(explicitView,'enum','context.mode.view',true,'no_recompute_constraint');
      allow(explicitView,'enum','deposit.closePolicy.preserve',false);
      allow(no!,'marker','not',true);
    }
    const seen=new Set<string>();
    for(const occurrence of lexical){
      budget.tick();
      const item=key(occurrence,occurrence.kind,occurrence.key,occurrence.qualifier);
      if(occurrence.quoted||occurrence.entityRef!==undefined||
        !permitted.has(item)||seen.has(item))return blocked('uncovered_or_conflicting_source');
      seen.add(item);required.delete(item);
    }
    if(required.size)return blocked('unproved_schedule_roles');
    const candidate:Candidate=freezeRecognitionValue({
      kind:'loan_schedule_view_candidate',frame:source.frame,presentation:{format:'chart',detail:'normal'},
      requires:'unique_current_verified_native_loan',display:displayContract,
      spans:{action,chart,payment,conjunction,interest,...(explicitView?{explicitView}:{})},
    });
    issued.set(candidate,source);
    return {status:'candidate' as const,candidate};
  }catch(error){if(error instanceof RecognitionWorkLimit)return blocked('work_limit');throw error;}
}

export function isIssuedRecognitionLoanScheduleViewSource(candidate:Candidate,source:RecognitionExtractionSource,basis:JsonObject){
  return issued.get(candidate)===source&&isIssuedRecognitionExtractionSource(source)&&
    candidate.frame.basisDigest===recognitionDigest(basis);
}
