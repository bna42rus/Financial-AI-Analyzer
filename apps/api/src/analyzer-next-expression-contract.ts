import {expressionIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {expressionFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {explicitNewTaskBody} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function expressionUnderstanding(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),fresh=explicitNewTaskBody(input.question)!==null;
 if(pending&&!fresh&&pending.calculator!=='financial_expression')return call;
 if(!(pending?.calculator==='financial_expression'&&!fresh||active?.kind==='calculation'&&active.calculator==='financial_expression'&&!fresh||/пользовательск.*формул|мой (?:коэффициент|показатель)|формул.*перемен/u.test(q)))return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.find((a:any)=>a.properties?.relevance?.enum?.includes('financial'))?.properties?.intent,actions=financial?.anyOf;
 if(!Array.isArray(actions))return call;
 const extension=structuredClone(expressionIntentSchema) as any;
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 if(pending&&!fresh){
  extension.properties.binding={anyOf:[{type:'object',additionalProperties:false,required:['mode','clarification','option'],properties:{mode:{type:'string',enum:['answer']},clarification:{type:'string',enum:[pending.handle]},option:{type:'null'}}}]};
  financial.anyOf=[extension,...actions.filter((a:any)=>['explain','clarify'].includes(action(a)))];
 }else{
  const add=(list:any[])=>{const calc=list.find(a=>action(a)==='calculate');if(Array.isArray(calc?.properties?.parameters?.anyOf))calc.properties.parameters.anyOf.push(...structuredClone(extension.properties.parameters.anyOf));else list.push(structuredClone(extension));};
  const step=actions.find(a=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
  if(Array.isArray(step?.intent?.anyOf)){add(step.intent.anyOf);const facts=step.bindings?.items?.properties?.fact;if(Array.isArray(facts?.enum))facts.enum=[...new Set([...facts.enum,...expressionFactKeys])];}
  if(!actions.some(a=>action(a)==='report')||actions.some(a=>action(a)==='calculate'))add(actions);
 }
 return {...call,schema,prompt:call.prompt+'\nfinancial_expression — пользовательская формула с явными именами, единицами и значениями переменных. Допустимы +,-,*,/,min,max, скобки и константы. Переменные a-z, единицы money, monthly_money, months, count, number, percent. Не назначай определение неизвестному показателю. Формат percent допустим только для безразмерного результата; месяцы нельзя переименовать в проценты. При неизвестных условиях уточни. Сервер самостоятельно проверяет исходную формулу, переменные и размерности.'};
}
