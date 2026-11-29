import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {BudgetView} from '../budget-read.ts';

/** Whole requests with one unambiguous read. Any additional condition goes
 * through ordinary understanding and semantic review. */
export function localAnalysisIntent(question:string):SimpleIntent|null{
 const q=question.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim()
  .replace(/\s+/gu,' ').replace(/[?!.]+$/u,'').trimEnd();
 const frame={version:intentVersion,binding:{mode:'new'},presentation:{format:'auto',detail:'normal'}} as const;
 let view:BudgetView|null=null;
 if(/^(?:покажи )?(?:(?:остаток|остатки) по (?:всем бюджетам|каждому бюджету|бюджетам)|сколько осталось по (?:всем бюджетам|каждому бюджету|бюджетам))$/u.test(q))view='actual';
 if(/^(?:покажи превышенные бюджеты|какие бюджеты (?:уже )?превышены)$/u.test(q))view='exceeded';
 if(/^(?:какие бюджеты (?:я )?рискую превысить|покажи прогноз по бюджетам)$/u.test(q))view='forecast';
 if(/^(?:покажи )?недельный ориентир по (?:всем бюджетам|бюджетам)$/u.test(q))view='weekly';
 if(/^(?:как (?:мне )?(?:снизить|сократить) расходы|где (?:я могу|можно) (?:сократить расходы|сэкономить))$/u.test(q)){
  return {...frame,action:'read',parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[],options:{purpose:'savings'}}};
 }
 if(/^(?:какие подписки можно найти в моей истории|покажи (?:повторные|регулярные) платежи)$/u.test(q)){
  return {...frame,action:'read',parameters:{metric:'gross_expenses',grouping:'none',comparison:'none',conditions:[],options:{purpose:'recurring'}}};
 }
 return view?{...frame,action:'budgets',parameters:{view}}:null;
}
