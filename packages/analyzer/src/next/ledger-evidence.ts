import {questionQuote} from '../task-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {periodExpression} from './period.ts';
import {foldSource,sourceNameIndex} from './source-literals.ts';
import type {Environment} from './tasks.ts';

export type LedgerSubject=
 |{kind:'category_children';categoryQuote:string}
 |{kind:'operation_dates';dateQuote:string;amountQuote:string}
 |{kind:'category_origin';merchantQuote:string;categoryQuote:string;periodQuote:string};
export type LedgerEvidence=
 |{kind:'category_children';categoryId:string}
 |{kind:'operation_dates';date:string;minor:string}
 |{kind:'category_origin';merchant:string;categoryId:string;period:{from?:string;through?:string}};

export function resolveLedgerEvidence(subject:LedgerSubject,env:Environment):LedgerEvidence{
 if(subject.kind==='operation_dates'){
  const quote=questionQuote(subject.dateQuote,env.question);
  const {from,through}=periodExpression(quote,quote,env.date);
  if(!from||from!==through)throw new TypeError('TASK_OPERATION_DATE_REQUIRED');
  const raw=questionQuote(subject.amountQuote,env.question).replace(/\s*(?:₽|руб\.?|рубль|рубля|рублей)$/iu,'');
  return {kind:subject.kind,date:from,minor:calculatorRublesMinor(raw)};
 }
 const quoted=questionQuote(subject.categoryQuote,env.question);
 const names=env.catalog.categories.map(c=>c.name);
 const categoryId=env.catalog.categories[sourceNameIndex('categories',quoted,env.question,names)]!.id;
 if(subject.kind==='category_children')return {kind:subject.kind,categoryId};
 const merchant=foldSource(questionQuote(subject.merchantQuote,env.question)).replace(/^"|"$/gu,'');
 const period=periodExpression(questionQuote(subject.periodQuote,env.question),env.question,env.date);
 return {kind:subject.kind,merchant,categoryId,period};
}
