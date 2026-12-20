import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { factDisplay } from '../../../packages/analyzer/src/fact-display.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import { isStrictRecognitionMoneyOutputAnnotation, recognitionNativeMoneyOutputs } from './analyzer-recognition-native-money-outputs.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import type { executeRecognitionPlan } from './analyzer-recognition-execute.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';

type Span = Readonly<{ start:number; end:number }>;
export type RecognitionLoanScalarSpec = Readonly<{ output:string; label:string; unit:'money'|'count'; role:string; locator:string }>;
const termId='loan-result';
const native=recognitionNativeCalculator('loan');
// A future loan output (e.g. savings from prepayment) is a different
// question. Adding a calculator/graph binding must not open it here or
// give it the label of a different output.
const fixedMoney = new Map<string,{label:string;flow:'once_amount'|'period_total'}>([
  ['loan.principal',{label:'Основная сумма кредита',flow:'once_amount'}],
  ['loan.interest',{label:'Проценты за весь срок',flow:'period_total'}],
  ['loan.total_paid',{label:'Всего выплат за весь срок',flow:'period_total'}],
]);
const outputs = new Map(([
  ...recognitionNativeMoneyOutputs.flatMap(row=>{
    const presentation=fixedMoney.get(row.output);
    return row.owner==='loan'&&presentation?.flow===row.flow?
      [{output:row.output,locator:row.locator,unit:'money' as const,role:'money',label:presentation.label}]:[];
  }),
  {output:'loan.payment',label:'Обычный ежемесячный платёж',unit:'money',role:'monthly_payment',locator:'regularPaymentMinor'},
  {output:'loan.months',label:'Расчётный срок погашения',unit:'count',role:'duration',locator:'months'},
] satisfies RecognitionLoanScalarSpec[]).flatMap(row=>{
  const registered=Object.values(native?.outputs??{}).find(output=>output.wireKey===row.output);
  const spec=registered as (typeof registered & { directSource?:{locator:string;unit:string} });
  return spec?.binding?.role===row.role&&spec.binding.unit===row.unit&&
    spec.directSource?.locator===row.locator&&spec.directSource.unit===row.unit?
    [[row.output,Object.freeze(row)] as const]:[];
}));
type Selection=Readonly<{ kind:'scalar'; descriptor:RecognitionLoanScalarSpec }>|Readonly<{kind:'unspecified'|'schedule'}>;
export type RecognitionLoanResultScope=Readonly<{
  frame:RecognitionSourceFrame; terms:Span&Readonly<{id:typeof termId}>; request:Span; measure:Span;
  selection:Selection;
}>;
const issued=new WeakMap<RecognitionLoanResultScope,RecognitionExtractionSource>();
const ws=/[ \t\r\n\u00a0\u202f]/u;
const bodyEnd=/[.!?]$/u;
const trim=(text:string,start:number,end:number)=> {
  while(start<end&&ws.test(text[start]!))start++;
  while(start<end&&ws.test(text[end-1]!))end--;
  return {start,end};
};
const command=/^(?:покажи(?:те)?|вычисли(?:те)?|посчитай(?:те)?|рассчитай(?:те)?|назови(?:те)?)(?: *:)?[ \t\u00a0\u202f]+/iu;
const interrogative=/^сколько[ \t\u00a0\u202f]+/iu;
const wholeAmbiguous=/^сколько (?:(?:я|мне) )?(?:(?:буду|нужно|будет) )?(?:заплачу|заплачу я|платить|заплатить)\?$/u;
const potential=/^(?:(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?)\s+)?(?:кредит|потребительский кредит|за[её]м|займ)\s*:/iu;
const offsetTail=/[.;][ \t\u00a0\u202f]+/gu;
const overlap=(a:Span,b:Span)=>a.start<b.end&&a.end>b.start;

export function potentialRecognitionLoanResult(text:string){
  return text.length<=2000&&/[.;][ \t\u00a0\u202f]+(?:покаж|вычисл|посчита|рассчита|назов|сколько\s)/iu.test(text)&&potential.test(text.trimStart());
}

/** Full-source partition, not an extra Semantic parameter. A result label
 * must fill the complete measurement cell in the approved dictionary and
 * match the native output descriptor. The caller separately proves all of
 * the hypothetical terms; no account or previously authorized amount enters. */
export function proveRecognitionLoanResultScope(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
  if(!native||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    !recognitionHasUnfilteredLedgerScope(basis)||Object.keys(basis).some(k=>k.startsWith('clarification')||
      ['cashInspectionView','loanScheduleView','depositEdit','plannedObligationView','loanTermsVersion'].includes(k)))return null;
  const {text,lexical,syntax,incomplete,numbers,wordNumbers}=source.evidence;
  if(!potentialRecognitionLoanResult(text)||syntax.length||incomplete.length||/[\p{Cf}]/u.test(text))return null;
  try{
    budget.tick(text.length+lexical.length);
    const whole=trim(text,0,text.length);
    const candidates:RecognitionLoanResultScope[]=[];
    for(const separator of text.slice(0,whole.end).matchAll(offsetTail)){
      budget.tick();
      const cut=separator.index!; const request={start:cut+separator[0].length,end:whole.end};
      if(request.start>=request.end)continue;
      const raw=text.slice(request.start,request.end),open=command.exec(raw)??(raw.endsWith('?')?interrogative.exec(raw):null);
      const measure=trim(text,request.start+(open?.[0].length??0),request.end-Number(bodyEnd.test(raw)));
      if(measure.start>=measure.end)continue;
      const tailLex=lexical.filter(x=>overlap(request,x));
      if(numbers.some(x=>overlap(request,x))||wordNumbers.some(x=>overlap(request,x))||
        tailLex.some(x=>x.quoted||x.start<request.start||x.end>request.end||
          x.kind==='entity'&&(!open||!isStrictRecognitionMoneyOutputAnnotation(x,measure))))continue;
      let selection:Selection;
      if(wholeAmbiguous.test(raw.toLocaleLowerCase('ru').replace(/[ \t\u00a0\u202f]+/gu,' '))){
        if(tailLex.some(x=>x.kind==='entity'))continue;
        selection={kind:'unspecified'};
      }else if(open){
        const found=[...new Set(tailLex.filter(x=>x.kind==='output'&&x.start===measure.start&&x.end===measure.end).map(x=>x.key))];
        if(found.length!==1)continue;
        const descriptor=outputs.get(found[0]!);
        if(descriptor)selection={kind:'scalar',descriptor};
        else if(found[0]==='loan.payment_schedule'&&native.outputs.payment_schedule?.wireKey==='loan.payment_schedule')
          selection={kind:'schedule'};
        else continue;
      }else continue;
      const terms=trim(text,whole.start,cut+Number(text[cut]==='.'&&lexical.some(x=>x.kind==='unit'&&x.end===cut+1)));
      if(terms.end<=terms.start||/[?¿՞؟⁇⁈⁉？]/u.test(text.slice(terms.start,terms.end)))continue;
      candidates.push({frame:source.frame,terms:{...terms,id:termId},request,measure,selection});
    }
    if(candidates.length!==1)return null;
    const proved=freezeRecognitionValue(candidates[0]!);
    issued.set(proved,source);
    return proved;
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionLoanResultScope(scope:RecognitionLoanResultScope,source:RecognitionExtractionSource){
  return issued.get(scope)===source&&isIssuedRecognitionExtractionSource(source);
}

export function recognitionLoanResultDisplay(root:Awaited<ReturnType<typeof executeRecognitionPlan>>['outputs'][number],requested:RecognitionLoanScalarSpec,frame:RecognitionSourceFrame){
  const output=root.outputs.length===1?root.outputs[0]:undefined,fact=output?.fact;
  if(root.id!==termId||root.status!=='ok'||output?.key!==requested.output||fact?.quality!=='exact'||
    fact.producer!==termId||fact.output!==requested.output||fact.basisDigest!==frame.basisDigest||
    fact.referenceEligible||fact.type!==requested.unit||fact.role!==requested.role||fact.provenance.owner!=='loan'||
    fact.provenance.variant!=='registered'||fact.provenance.stepId!==termId||
    !Array.isArray(fact.provenance.sourceReceipts)||fact.provenance.sourceReceipts.length||
    fact.provenance.locator!==requested.locator||fact.provenance.unit!==(requested.unit==='money'?'RUB':'month')||
    typeof fact.value!=='string'||!/^(?:0|[1-9][0-9]*)$/u.test(fact.value))return null;
  const value=requested.unit==='money'?factDisplay(fact.value,'money'):fact.value+' мес.';
  const rounding=requested.role==='monthly_payment'?' Последний платёж может отличаться из-за округления.':'';
  return {label:requested.label,text:requested.label+': '+value+'. По указанным условиям, без комиссий и страховок.'+rounding};
}
