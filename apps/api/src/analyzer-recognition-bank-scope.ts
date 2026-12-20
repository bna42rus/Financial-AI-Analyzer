import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {purchaseClearEvidence} from '../../../packages/analyzer/src/next/purchase-analytics.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isRecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';

/** A whole bank-only scope edit, not an authority to inherit a query. */
export function recognitionBankScopeEdit(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 const {text,lexical,syntax}=source.evidence;
 if(!isIssuedRecognitionExtractionSource(source)||text.length>180||syntax.length||lexical.some(x=>x.quoted||x.kind==='entity'))return null;
 budget.tick(text.length+lexical.length+1);
 const normalized=text.trim().toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/[ \t\u00a0\u202f]+/gu,' ');
 const phrase=normalized.replace(/[.?!]$/u,'').trimEnd().replace(/^(?:а(?: теперь)?|теперь) /u,'');
 if(purchaseClearEvidence({field:'bank',op:'clear',quote:phrase}))return {op:'remove' as const};
 const m=/^(?:только )?по ([\p{L} -]{1,60})$/u.exec(phrase);
 const bankId=m&&literalReadFilter('bank',m[1]!)?.bankId;
 return isRecognitionLedgerBank(bankId)?{op:'set' as const,bankId}:null;
}
