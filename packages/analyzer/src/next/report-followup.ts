import {foldSource} from './source-literals.ts';
import type {Query} from '../registry.ts';

export function reportFollowUp(question:string):{grouping?:Query['grouping'];granularity?:'day'|'week'|'month';only?:Query['metric']}|null{
 const phrase=foldSource(question).replace(/[?!.]+$/u,'').replace(/^(?:(?:а|теперь|тогда|то же, но) )+/u,'');
 if(phrase==='только расходы')return {only:'expenses'};
 if(phrase==='только доходы')return {only:'income'};
 if(phrase==='по категориям')return {grouping:'category'};
 if(phrase==='по дням')return {grouping:'time',granularity:'day'};
 if(phrase==='по неделям')return {grouping:'time',granularity:'week'};
 if(phrase==='по месяцам')return {grouping:'time',granularity:'month'};
 if(phrase==='покажи операции, из которых получился итог'||phrase==='покажи список операций')return {grouping:'operation'};
 return null;
}
