/** Supplemental view of a signed /1 pair, with no tool execution or new terms. */
import {isDeepStrictEqual as same} from 'node:util';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionHasUnfilteredLedgerScope,recognitionLoanPairComparisonView} from './analyzer-recognition-read-contract.ts';
import {recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';

const spaces='[ \\t\\u00a0\\u202f]+';
const grammar=new RegExp('^\\s*(?<action>сравни(?:те)?|сопоставь(?:те)?)'+spaces+
 '(?:(?:эти|данные)'+spaces+'(?:два'+spaces+')?|оба'+spaces+')(?:варианта|графика|расч[её]та|плат[её]жных'+spaces+'графика)'+
 '(?:'+spaces+'(?:кредита|займа))?(?:'+spaces+'и'+spaces+'(?:объясни(?:те)?|скажи(?:те)?|укажи(?:те)?),?'+spaces+
 '(?:чего'+spaces+'не'+spaces+'хватает|каких'+spaces+'(?:данных|условий)'+spaces+'не'+spaces+'хватает))?[.!?]?\\s*$','diu');
const match=(text:string)=>text.length<=256&&!/[\p{Cf}\p{Cs}\r\n]/u.test(text)?grammar.exec(text):null;
export const potentialRecognitionLoanPairComparison=(text:string)=>!!match(text);

export function proveRecognitionLoanPairComparisonSource(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.depositExplanationView!==recognitionLoanPairComparisonView||!recognitionHasUnfilteredLedgerScope(basis))return false;
 const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence,action=match(text)?.indices?.groups?.action;
 // «Два» counts the existing alternatives, not an amount, term or rate.
 if(!action||syntax.length||numbers.length||incomplete.length||wordNumbers.some(x=>text.slice(x.start,x.end).toLowerCase()!=='два'))return false;
 try{
  budget.tick(text.length+lexical.length);
  return !lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined)&&
   lexical.some(x=>x.kind==='operation'&&x.key==='compare'&&x.start===action[0]&&x.end===action[1]);
 }catch(error){if(error instanceof RecognitionWorkLimit)return false;throw error;}
}

const nonnegative=(s:string)=>/^(?:0|[1-9][0-9]{0,65})$/u.test(s);
/** Compare previously calculated totals. Do not execute either schedule. */
export function presentRecognitionLoanPairComparison(report:NonNullable<Answer['report']>){
 const [a,b]=report.sections,first=a?.calculation,second=b?.calculation;
 if(report.sections.length!==2||a?.index!==1||b?.index!==2||first?.kind!=='loan'||second?.kind!=='loan'||
    first.input.payment!=='annuity'||second.input.payment!=='differentiated'||first.principalMinor!==second.principalMinor||
    first.input.annualRatePercent!==second.input.annualRatePercent||first.months!==second.months||
    !same(first.unappliedPrepayments,[])||!same(second.unappliedPrepayments,[])||
    ![first.totalPaidMinor,second.totalPaidMinor,first.interestMinor,second.interestMinor].every(nonnegative))return null;
 const equal=first.totalPaidMinor===second.totalPaidMinor,format=(s:string)=>factDisplay(s,'money');
 return Object.freeze({text:'Сравнение сохранённых графиков. '+
  (equal?'По рассчитанной сумме выплат варианты равны. ':
   'По рассчитанной сумме выплат '+(BigInt(first.totalPaidMinor)<BigInt(second.totalPaidMinor)?'аннуитетный':'дифференцированный')+' вариант дешевле. ')+
  'Аннуитетный: '+format(first.totalPaidMinor)+' всего, из них '+format(first.interestMinor)+' процентов. '+
  'Дифференцированный: '+format(second.totalPaidMinor)+' всего, из них '+format(second.interestMinor)+' процентов. '+
  'Для сравнения полной стоимости по договорам не хватает данных: комиссии, страховка и другие обязательные платежи. Без них вывод относится только к сохранённым расчётам.',report});
}
