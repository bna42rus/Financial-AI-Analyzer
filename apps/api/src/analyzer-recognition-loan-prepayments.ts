import {calculatorRublesMinor} from '../../../packages/analyzer/src/calculators.ts';
import type {LoanInput} from '../../../packages/analyzer/src/calculators.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {recognitionUnambiguousDecimalSpelling} from './analyzer-recognition-extraction.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';

export const loanPrepaymentListKey='loan.prepayments';
const monthKey='loan.prepayments.month',amountKey='loan.prepayments.amount',strategyKey='loan.prepayments.strategy';
const strategies={
 'loan.prepayments.strategy.reduce_term':'reduce_term','loan.prepayments.strategy.reduce_payment':'reduce_payment',
} as const;
type Strategy=(typeof strategies)[keyof typeof strategies];
type Span=Readonly<{start:number;end:number}>;
type NativeEvent=NonNullable<LoanInput['prepayments']>[number];
type EncodedEvent={ [monthKey]:string; [amountKey]:string; [strategyKey]:Strategy };
type Row=Readonly<{encoded:EncodedEvent;native:NativeEvent;month:Span;amount:Span;currency:Span;strategy:Span}>;
const horizontal=/[ \t\u00a0\u202f]/u;
const pair=/^([1-9][0-9]{0,2})([ \t\u00a0\u202f]*:[ \t\u00a0\u202f]*)((?:0|[1-9][0-9]{0,2}(?:[ \u00a0\u202f][0-9]{3})+|[1-9][0-9]*)(?:[.,][0-9]{1,2})?)/u;
const overlaps=(a:Span,b:Span)=>a.start<b.end&&a.end>b.start;
const extent=(start:number,end:number)=>({start,end});
const same=(a:Span,b:Span)=>a.start===b.start&&a.end===b.end;

/** Only inside the caller's independently established complete loan title.
 * R18 ordinarily treats '6:2000' as one maximal fragment. Admit its children
 * only when this entire registered indexed money record (including explicit
 * RUB currency and a strategy at the end of each event) covers the original.
 * It cannot read old loan terms, target a real operation or issue a Ref. */
export function proveRecognitionLoanPrepaymentsField(source:RecognitionExtractionSource,field:Span,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||!Number.isSafeInteger(field.start)||!Number.isSafeInteger(field.end)||
    field.start<0||field.end<=field.start||field.end>source.evidence.text.length)return null;
 const {text,lexical,numbers,wordNumbers,syntax}=source.evidence;
 budget.tick(1+field.end-field.start+lexical.length+syntax.length);
 if(syntax.some(x=>overlaps(x,field))||lexical.some(x=>x.kind==='entity'&&overlaps(x,field)))return null;
 const heads=lexical.filter(x=>x.kind==='parameter'&&x.key===loanPrepaymentListKey&&!x.quoted&&x.start===field.start&&x.end<field.end);
 if(heads.length!==1)return null;
 const skip=(n:number)=>{while(n<field.end&&horizontal.test(text[n]!)){budget.tick();n++;}return n;};
 const pick=(at:number,accept:(x:typeof lexical[number])=>boolean)=>{
  budget.tick(1+lexical.length);
  return lexical.filter(x=>!x.quoted&&x.start===at&&x.end<=field.end&&accept(x));
 };
 const label=extent(heads[0]!.start,heads[0]!.end);
 let at=skip(label.end);
 if(text[at]===':')at=skip(at+1);
 else if(at===label.end)return null;
 const rows:Row[]=[],seen=new Set<number>();
 while(at<field.end){
  if(rows.length>=120)return null;
  // RegExp only identifies the closed record shape; original maximal number
  // boundaries below also reject suffixes or repairs of damaged numbers.
  const part=pair.exec(text.slice(at,field.end));if(!part)return null;
  const month=extent(at,at+part[1]!.length),amount=extent(month.end+part[2]!.length,at+part[0].length);
  const fragment=extent(month.start,amount.end);
  budget.tick(1+numbers.length+wordNumbers.length);
  const numeric=numbers.filter(n=>overlaps(n,fragment));
  if(numeric.some(n=>n.quoted||n.wordNumberSpan)||wordNumbers.some(w=>overlaps(w,fragment))||
     !(numeric.length===1&&same(numeric[0]!,fragment)||
       numeric.length===2&&same(numeric[0]!,month)&&same(numeric[1]!,amount)))return null;
  const spelled=recognitionUnambiguousDecimalSpelling(part[3]!);
  if(spelled===null)return null;
  const amountMinor=calculatorRublesMinor(spelled);
  if(amountMinor==='0')return null;
  const unitHits=pick(skip(amount.end),x=>x.kind==='unit'&&x.key==='RUB');
  if(unitHits.length!==1)return null;
  const currency=extent(unitHits[0]!.start,unitHits[0]!.end),strategyAt=skip(currency.end);
  if(strategyAt===currency.end)return null;
  const choices=pick(strategyAt,x=>x.kind==='enum'&&Object.hasOwn(strategies,x.key));
  if(choices.length!==1)return null;
  const strategy=extent(choices[0]!.start,choices[0]!.end),
   selected=strategies[choices[0]!.key as keyof typeof strategies],i=rows.length;
  const key='exec:compute:loan:loan',variant='registered',
   indexedMonth=recognitionCalculatorSlot(key,variant,[loanPrepaymentListKey,i,monthKey],budget),
   indexedMoney=recognitionCalculatorSlot(key,variant,[loanPrepaymentListKey,i,amountKey],budget);
  if(indexedMonth?.slot.role!==monthKey||indexedMonth.slot.unit!=='schedule_month_index'||
     indexedMoney?.slot.role!==amountKey||indexedMoney.slot.unit!=='RUB')return null;
  const m=Number(indexedMonth.decode(part[1]!));
  if(seen.has(m))return null;
  seen.add(m);
  rows.push({encoded:{[monthKey]:part[1]!,[amountKey]:amountMinor,[strategyKey]:selected},
   native:{month:m,amountRubles:String(indexedMoney.decode(amountMinor)),strategy:selected},month,amount,currency,strategy});
  at=skip(strategy.end);
  if(at===field.end)return freezeRecognitionValue({label,rows});
  if(at===strategy.end||text[at]?.toLocaleLowerCase('ru-RU')!=='и'||skip(at+1)===at+1)return null;
  at=skip(at+1);
 }
 return null;
}
