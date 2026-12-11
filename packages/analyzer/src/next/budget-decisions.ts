import {foldSource,sourceNameIndex} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {periodExpression,isExactPeriodLiteral} from './period.ts';
import type {Environment} from './tasks.ts';
export type BudgetLimitChange=
 |{kind:'reduce_budget_limit';name:string;amountMinor:string;applyFrom:'current'|'next'}
 |{kind:'transfer_budget_limit';fromName:string;toName:string;amountMinor:string;applyFrom:'current'|'next'};
export type ParsedBudgetComparison={mode:'budget_compare';category:string;budget:string;period?:string};
export type BudgetComparison={mode:'budget_compare';categoryId:string;budget:string;period:{from?:string;through?:string}};
const q='"([^"\\r\\n]{1,160})"';
const amount='([\\d][\\d ]*(?:[.,]\\d{1,2})?\\s*(?:рублей|рубля|рубль|руб\\.?|₽))';
const when='(с текущего периода|в текущем периоде|со следующего периода|со следующего месяца)';
function clean(question:string){return question.trim().replace(/[«»“”„]/gu,'"').replace(/\s+/gu,' ').replace(/[.!?]+$/u,'');}
function timing(s:string):'current'|'next'{return foldSource(s).includes('следующ')?'next':'current';}
export function parseBudgetLimitChange(question:string):BudgetLimitChange|null{
 const source=clean(question);if(source.length>1000)return null;
 const reduce=new RegExp('^(?:уменьши|снизь|подготовь уменьшение) лимит(?:а)? бюджета '+q+' до '+amount+' '+when+'(?:,? (?:сначала покажи последствия|после показа последствий|с предпросмотром))?$','iu').exec(source);
 if(reduce){try{const minor=parseMoneyLiteral(reduce[2]!);if(BigInt(minor)<0n)return null;return {kind:'reduce_budget_limit',name:reduce[1]!,amountMinor:minor,applyFrom:timing(reduce[3]!)};}catch{return null;}}
 const transfer=new RegExp('^(?:перенеси|перераспредели|подготовь перенос) '+amount+' (?:лимита )?из бюджета '+q+' в бюджет '+q+' '+when+'(?:,? (?:сначала покажи результат|сначала покажи последствия|с предпросмотром))?$','iu').exec(source);
 if(!transfer)return null;
 try{const minor=parseMoneyLiteral(transfer[1]!);if(BigInt(minor)<=0n||foldSource(transfer[2]!)===foldSource(transfer[3]!))return null;
 return {kind:'transfer_budget_limit',fromName:transfer[2]!,toName:transfer[3]!,amountMinor:minor,applyFrom:timing(transfer[4]!)};}catch{return null;}
}
export function parseBudgetComparison(question:string):ParsedBudgetComparison|null{
 const m=new RegExp('^(?:почему расходы по категории|почему траты по категории|сравни расходы по категории|сверь расходы по категории) '+q+' (?:отличаются от факта|с фактом|и факт) (?:одноименного |одноимённого )?бюджета '+q+'(?: ((?:за|с|в) .+))?$','iu').exec(clean(question));
 return m?{mode:'budget_compare',category:m[1]!,budget:m[2]!,period:m[3]}:null;
}
export function resolveBudgetComparison(parsed:ParsedBudgetComparison,env:Environment):BudgetComparison{
 const cats=env.catalog.categories;
 const names=parsed.category.includes('/')?cats.map(c=>c.parentId?(cats.find(p=>p.id===c.parentId)?.name??'')+' / '+c.name:c.name):cats.map(c=>c.name);
 const category=cats[sourceNameIndex('categories',parsed.category,env.question,names)];
 if(!category||!['expense','both'].includes(category.role)||'hidden'in category&&category.hidden===true)throw new TypeError('TASK_ENTITY_MISSING');
 let period:BudgetComparison['period']={};
 if(parsed.period){if(!isExactPeriodLiteral(parsed.period,env.date))throw new TypeError('TASK_PERIOD_UNSUPPORTED');period=periodExpression(parsed.period,parsed.period,env.date);if(!period.from||!period.through)throw new TypeError('TASK_PERIOD_UNSUPPORTED');}
 return {mode:'budget_compare',categoryId:category.id,budget:parsed.budget,period};
}
