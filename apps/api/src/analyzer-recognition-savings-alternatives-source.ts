import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import { calculatorRublesMinor } from '../../../packages/analyzer/src/calculators.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { validateRecognitionStandaloneCalculatorInput } from './analyzer-recognition-calculators.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource as Source } from './analyzer-recognition-extraction-source.ts';
import { proposeRecognitionScalarAt, savingsAlternativesLiteral } from './analyzer-recognition-literal.ts';
import type { RecognitionLiteralNormalization } from './analyzer-recognition-literal-normalization.ts';
import { recognitionNativeCalculator } from './analyzer-recognition-native-calculators.ts';
import { readRecognitionNamedSource } from './analyzer-recognition-named-source.ts';
import type { NamedSourceSpan as Span } from './analyzer-recognition-named-source.ts';
import type { JsonValue } from './analyzer-recognition-wire.ts';

type Claim=Readonly<{role:string;unit:string;value:JsonValue;span:Span;position?:number;normalization?:RecognitionLiteralNormalization}>;
type Field=Readonly<{label?:Span;rhs:Span}>;
const owner='savings_alternatives';
const baseKey='scenario.base';
const titles=['три сценария экономии','три независимых сценария экономии','три отдельных варианта экономии'] as const;
const labels={base:'сумма',first:'первый процент',second:'второй процент',third:'третий процент'} as const;
const namedLead=/^(?:(?:посчитай|рассчитай) )?три (?:сценария экономии|независимых сценария экономии|отдельных варианта экономии)\s*:/u;
const compareLead=/^сравни(?:те)? (?:три|3) (?:независимых|отдельных) /u;
const percent=String.raw`[^;?!]{1,34}?`;
const natural=new RegExp(String.raw`^(сравни(?:те)?) ((?:три|3) (?:независимых|отдельных) (?:варианта|сценария) (?:сокращения|снижения) расходов) на (${percent}), (${percent}) (?:и|либо) (${percent}) (от одной(?: и той же)?(?: исходной)? суммы) ([^;?!]{1,80})$`,'du');

/** One common hypothetical base, exactly three independently applied indexed
 * alternatives. Neither feasibility, eligibility of real protected spending,
 * financial advice, category selection nor an instruction to commit follows. */
export function proveRecognitionSavingsAlternativesSource(source:Source,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,lexical,syntax,incomplete}=source.evidence;
  if(text.length>500||syntax.length||incomplete.length)return null;
  const prefix=text.slice(0,84);
  if(frame&&(!hasFlatTermsFrame(source,frame)||frame.owner!==owner))return null;
  if(!frame&&!/(?:сценария|варианта)/iu.test(prefix))return null;
  budget.tick(prefix.length);
  const lead=foldRecognitionText(prefix).value;
  if(!frame&&!namedLead.test(lead)&&!compareLead.test(lead))return null;
  const cap=recognitionNativeCalculator(owner);
  if(!cap?.displayOnly||cap.key!==savingsAlternativesLiteral.executionKey||cap.variant!=='registered')return null;
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.kind==='entity'))return null;
  let operation:Span,intent:Span,base:Field,rates:readonly [Field,Field,Field];
  if(frame||namedLead.test(lead)){
    const named=readRecognitionNamedSource(source,titles,labels,budget,undefined,frame);
    if(!named||named.fields.size!==4)return null;
    ({operation,intent}=named);
    base=named.fields.get('base')!;
    rates=[named.fields.get('first')!,named.fields.get('second')!,named.fields.get('third')!];
  }else{
    const {value,spans}=foldRecognitionText(text);
    const punct=/[?!]$/u.test(value)||value.endsWith('.')&&!lexical.some(x=>x.kind==='unit'&&x.end===spans.at(-1)?.end);
    const match=natural.exec(punct?value.slice(0,-1).trimEnd():value);
    if(!match)return null;
    const piece=(n:number):Span=>{const [a,b]=match.indices![n]!;return {start:spans[a]!.start,end:spans[b-1]!.end};};
    intent=piece(1);operation=piece(2);base={label:piece(6),rhs:piece(7)};rates=[{rhs:piece(3)},{rhs:piece(4)},{rhs:piece(5)}];
  }
  const claims:Claim[]=[];
  const prove=(field:Field,role:string,unit:'percent'|'RUB',position?:number)=>{
    const path=position===undefined?[role]:[role,position];
    const val=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:cap.variant,path,
      mode:'hypothesis',allowAbbreviatedMoneyScale:true},budget,field.rhs);
    if(val.status!=='scalar_proposal'||val.sourceUnit!==unit||val.slotUnit!==unit||val.cadence!=='specified_by_slot'||
       typeof val.normalizedValue!=='string'||val.normalizedValue.startsWith('-')||
       /^(?:[+−-]|(?:плюс|минус)\s)/iu.test(text.slice(val.spans.value.start,val.spans.value.end)))return null;
    const claim={role,unit,value:val.normalizedValue,...(position===undefined?{}:{position}),
      ...(val.normalization?{normalization:val.normalization}:{})};
    if(field.label)claims.push({...claim,span:field.label});
    claims.push({...claim,span:val.spans.value},{...claim,span:val.spans.unit});
    if(val.spans.scale)claims.push({...claim,span:val.spans.scale});
    return val.normalizedValue;
  };
  const input=prove(base,baseKey,'RUB');
  if(input===null)return null;
  const rateStrings:string[]=[],exactRates=new Set<string>();
  for(const [i,field] of rates.entries()){
    const rate=prove(field,savingsAlternativesLiteral.role,'percent',i);
    if(rate===null)return null;
    const hundredths=calculatorRublesMinor(rate);
    if(BigInt(hundredths)>10_000n||exactRates.has(hundredths))return null;
    exactRates.add(hundredths);rateStrings.push(rate);
  }
  const parameters={[baseKey]:input,[savingsAlternativesLiteral.role]:rateStrings};
  validateRecognitionStandaloneCalculatorInput(cap.key,cap.variant,parameters,budget);
  return {owner,operation,intent,parameters,claims};
}
