/** Current-model extension after reconstructing historical wire receipts. */
import {explicitDecisionIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {isExplicitDecisionKind} from '../../../packages/analyzer/src/next/explicit-decision-calculator.ts';
import {explicitDecisionFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {explicitNewTaskBody} from '../../../packages/analyzer/src/next/independent-composition.ts';
import {scalarCorrectionSignal} from '../../../packages/analyzer/src/next/clarification-scalars.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function explicitDecisionUnderstanding(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),fresh=explicitNewTaskBody(input.question)!==null;
 const saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined);
 const kinds=new Set<string>();
 if(pending&&!fresh){if(!isExplicitDecisionKind(saved))return call;kinds.add(saved!);}
 else{
  if(!fresh&&isExplicitDecisionKind(saved)&&(/^(?:а |и |теперь|измени|исправь|поменяй|пересчитай|поправка)/u.test(q)||/показател|формул|распредел/u.test(q)))kinds.add(saved!);
  if(/распредел|подели|раздел|разлож|раскида/u.test(q)&&/зарплат|доход|заработ/u.test(q))kinds.add('salary_allocation');
  if(/формул|коэффициент|показател/u.test(q)&&/посчит|рассчит|равен|вычисл|определ|a\s*[+\/−-]\s*b/u.test(q)){kinds.add('custom_formula_money');kinds.add('custom_formula_count');}
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.find((a:any)=>a.properties?.relevance?.enum?.includes('financial'))?.properties?.intent,actions=financial?.anyOf;
 if(!Array.isArray(actions))return call;
 const extension=structuredClone(explicitDecisionIntentSchema) as any;
 const branches=extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 if(pending&&!fresh&&isExplicitDecisionKind(saved)){
  const missing=new Set(pending.missing);
  if(!scalarCorrectionSignal(input.question)&&!missing.has('calculation_conditions')){
   for(const b of branches){const edits=b.properties.edits;edits.items.anyOf=edits.items.anyOf.filter((e:any)=>e.properties.op.enum[0]==='set'&&missing.has(e.properties.field.enum[0]));if(!edits.items.anyOf.length)return call;edits.minItems=1;}
  }
  extension.properties.binding={anyOf:[{type:'object',additionalProperties:false,required:['mode','clarification','option'],properties:{mode:{type:'string',enum:['answer']},clarification:{type:'string',enum:[pending.handle]},option:{type:'null'}}}]};
  financial.anyOf=[extension,...actions.filter((a:any)=>['explain','clarify'].includes(action(a)))];
 }else{
  const add=(list:any[])=>{const calc=list.find(a=>action(a)==='calculate');if(Array.isArray(calc?.properties?.parameters?.anyOf))calc.properties.parameters.anyOf.push(...structuredClone(branches));else list.push(structuredClone(extension));};
  const step=actions.find(a=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
  if(Array.isArray(step?.intent?.anyOf)){add(step.intent.anyOf);const facts=step.bindings?.items?.properties?.fact;if(Array.isArray(facts?.enum))facts.enum=[...new Set([...facts.enum,...explicitDecisionFactKeys])];}
  if(!actions.some(a=>action(a)==='report')||actions.some(a=>action(a)==='calculate'))add(actions);
 }
 return {...call,schema,prompt:call.prompt+'\nРаспределение salary_allocation: monthlyIncomeRubles чистый доход, monthlyExpensesRubles обязательные расходы, reserveTargetRubles резерв, goalTargetRubles цель, leisureRubles отдых. Только явные суммы; приоритет обязательства → резерв → цель → отдых, не подменяй иные приоритеты. custom_formula_money/count: formulaName, formulaOperation=ratio/percent/sum/difference, operandARubles/operandBRubles или operandACount/operandBCount. Цитируй явное определение A/B, A/B*100%, A+B, A−B и значения в одинаковых единицах. Не придумывай формулу и не исполняй код. Деление на ноль не определено. При неизвестных условиях запрашивай их. Факты salary_allocation — ежемесячные потоки, не банковские остатки; formula_money — только денежная сумма или разность, formula_percentage — эквивалент отношения в процентах.'};
}
