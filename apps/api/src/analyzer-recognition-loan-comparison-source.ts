import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource as Source } from './analyzer-recognition-extraction-source.ts';
import { freezeRecognitionValue } from './analyzer-recognition-wire.ts';

type Span=Readonly<{start:number;end:number}>;
type Extent=Span&Readonly<{id:string}>;
type Payment='annuity'|'differentiated';
type Option=Readonly<{extent:Extent;label:Span;comparisonIntent?:Span;sharedPayment?:Payment}>;
const issued=new WeakMap<Extent,Readonly<{source:Source;option:Option}>>();
const header=/^(сравни(?:те)?|сопоставь(?:те)?) (?:два )?(?:новые )?вариант[аы](?: кредита)?\s*:/du;
const lead=/^(?:сравни(?:те)?|сопоставь(?:те)?) (?:два )?(?:новые )?вариант[аы](?: кредита)?(?=[ :!?]|$)/u;
const sharedLead=/^(?:сравни(?:те)?|сопоставь(?:те)?) [\p{L}\p{M}]+ и [\p{L}\p{M}]+ платеж(?:и)?(?=[ :!?]|$)/u;
const sharedHeader=/^(сравни(?:те)?|сопоставь(?:те)?) ([\p{L}\p{M}]+) (и) ([\p{L}\p{M}]+) (платеж(?:и)?) *:/du;
const sharedProduct=/^(?:кредит|займ|заем|потребительский кредит)(?=[ :])/u;
const first=/^ *((?:вариант 1|первый вариант) *:) */du;
const second=/; *((?:вариант 2|второй вариант) *:) */dgu;
const product=/^(?:(?:посчитай|рассчитай|вычисли) )?(?:кредит|займ|заем|потребительский кредит) *:/u;
const invalid={status:'unresolved'} as const;
const absent={status:'absent'} as const;

/** A bounded two-option envelope; shared exact terms are opt-in. No named
 * offer or real contract, and no clipped operand or user-supplied task ID.
 * The calculator binder must still prove every required financial role for
 * each explicit option against the same whole original extraction. */
export function readRecognitionLoanComparisonSource(source:Source,budget:RecognitionWorkBudget,allowSharedSchemes=false){
  if(!isIssuedRecognitionExtractionSource(source))return absent;
  const {text,lexical,syntax,incomplete}=source.evidence;
  const prefix=text.slice(0,100);
  if(!/^\s*(?:сравни|сопоставь)/iu.test(prefix))return absent;
  budget.tick(prefix.length);
  const foldedPrefix=foldRecognitionText(prefix).value;
  const shared=allowSharedSchemes&&sharedLead.test(foldedPrefix);
  if(!shared&&!lead.test(foldedPrefix))return absent;
  // Don't mask legacy/non-loan comparison families. Any explicit loan
  // comparison, or a generic envelope visibly owning a loan, is ours to
  // accept or reject as a whole; never salvage one valid clipped option.
  const loanTitle=/^(?:\s*|.*(?:^|[:;])\s*)(?:(?:посчитай|рассчитай|вычисли)\s+)?(?:кредит|займ|заём|заем|потребительский кредит)\s*:/imu;
  if(!shared&&!/^\s*(?:сравни(?:те)?|сопоставь(?:те)?)\s+(?:два\s+)?(?:новые\s+)?вариант[аы]\s+кредита\s*:/iu.test(prefix)&&
     !loanTitle.test(text.slice(0,300)))return absent;
  // These are stated assumptions for a comparison, not a question about
  // an individual amount, rate, scheme or event. Never let a leaf's ordinary
  // terminal-punctuation trim turn a question into one stated loan term.
  if(text.length>2400||syntax.length||incomplete.length||/[\p{Cf}?¿՞؟⁇⁈⁉？]/u.test(text))return invalid;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.kind==='entity'||shared&&x.quoted))return invalid;
  const {value,spans}=foldRecognitionText(text);
  const range=([a,b]:[number,number]):Span=>({start:spans[a]!.start,end:spans[b-1]!.end});
  if(shared){
    const operation=sharedHeader.exec(value);
    if(!operation)return invalid;
    const rest=value.slice(operation[0].length),from=operation[0].length+rest.length-rest.trimStart().length;
    if(!sharedProduct.test(value.slice(from)))return invalid;
    const original=(i:number)=>range(operation.indices![i]!);
    const hit=(span:Span,kind:string,key:string)=>lexical.filter(l=>l.start===span.start&&l.end===span.end&&l.kind===kind&&l.key===key).length===1;
    if(!hit(original(1),'action','compute')||!hit(original(3),'marker','and')||!hit(original(5),'role','payment'))return invalid;
    const scheme=(label:Span)=>{
      const matches=(['annuity','differentiated'] as const).filter(key=>hit(label,'enum','loan.payment.'+key));
      return matches.length===1?matches[0]:undefined;
    };
    const labels=[original(2),original(4)] as const, a=scheme(labels[0]),b=scheme(labels[1]);
    if(!a||!b||a===b)return invalid;
    // Two independently issued views of the SAME literal terms, not two
    // copies of an input, two bank offers, or a default chosen by the system.
    const body=range([from,value.length]),intent=range([0,operation[0].length]);
    const rows=freezeRecognitionValue([
      {extent:{...body,id:'loan-scheme-1'},label:labels[0],comparisonIntent:intent,sharedPayment:a},
      {extent:{...body,id:'loan-scheme-2'},label:labels[1],sharedPayment:b},
    ] as const);
    for(const option of rows)issued.set(option.extent,{source,option});
    return {status:'partition' as const,rows};
  }
  const operation=header.exec(value);
  if(!operation)return invalid;
  const optionStart=operation[0].length;
  const firstOption=first.exec(value.slice(optionStart));
  const labels=[...value.matchAll(second)];
  if(!firstOption||labels.length!==1)return invalid;
  const next=labels[0]!,split=next.index!;
  const begin=optionStart+firstOption[0].length,end1=value.slice(begin,split).trimEnd().length+begin;
  const begin2=split+next[0].length;
  if(end1<=begin||begin2>=value.length||!product.test(value.slice(begin,end1))||!product.test(value.slice(begin2)))return invalid;
  const [a,b]=firstOption.indices![1]!;
  const rows=freezeRecognitionValue([
    {extent:{...range([begin,end1]),id:'loan-option-1'},label:range([optionStart+a,optionStart+b]),comparisonIntent:range([0,operation[0].length])},
    {extent:{...range([begin2,value.length]),id:'loan-option-2'},label:range(next.indices![1]!)},
  ] as const);
  for(const option of rows)issued.set(option.extent,{source,option});
  return {status:'partition' as const,rows};
}

export function issuedRecognitionLoanComparisonExtent(extent:Extent|undefined,source:Source){
  if(!extent||!isIssuedRecognitionExtractionSource(source))return null;
  const row=issued.get(extent);
  return row?.source===source?row.option:null;
}
