import type {RegistrySelection} from '../cashflow-calendar.ts';
import {registrySelectionSchema} from '../cashflow-calendar.ts';
import {checkRegistrySelection} from '../obligations.ts';
import {sourceOccurrences} from './source-literals.ts';
import {periodExpression} from './period.ts';
const text={type:'string',minLength:1,maxLength:1000};
export const registryReadSubjectSchema={type:'object',additionalProperties:false,required:['kind','view','selection','quote','periodQuote'],properties:{kind:{type:'string',enum:['registry']},view:{type:'string',enum:['list','reconcile']},selection:registrySelectionSchema,quote:text,periodQuote:{anyOf:[text,{type:'null'}]}}};
export type RegistryReadSubject={kind:'registry';view:'list'|'reconcile';selection:RegistrySelection;quote:string;periodQuote:string|null};
export type RegistryReadRequest={view:'list';selection:RegistrySelection}|{view:'reconcile';selection:RegistrySelection;asOf:string;through:string};
export function resolveRegistryReadSubject(subject:RegistryReadSubject,question:string,date:string):RegistryReadRequest{
 if(!sourceOccurrences(subject.quote,question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
 const selection=checkRegistrySelection(subject.selection,subject.quote,question);
 if(subject.view==='list'&&subject.periodQuote===null&&selection.settlementMode==='planned')return {view:'list',selection};
 if(subject.view!=='reconcile'||!subject.periodQuote||selection.settlementMode!=='actual'||!sourceOccurrences(subject.periodQuote,question).length)throw new TypeError('TASK_OBLIGATION_SELECTION_UNRESOLVED');
 const period=periodExpression(subject.periodQuote,question,date);
 if(!period.from||!period.through)throw new TypeError('TASK_OBLIGATION_SELECTION_UNRESOLVED');
 return {view:'reconcile',selection,asOf:period.from,through:period.through};
}
