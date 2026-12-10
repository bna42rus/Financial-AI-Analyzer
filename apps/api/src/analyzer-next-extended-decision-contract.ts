import {extendedDecisionIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {isExtendedDecisionKind} from '../../../packages/analyzer/src/next/extended-financial-decisions.ts';
import {extendedDecisionFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {scalarCorrectionSignal} from '../../../packages/analyzer/src/next/clarification-scalars.ts';
import {explicitNewTaskBody} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function extendedDecisionUnderstanding(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active),fresh=explicitNewTaskBody(input.question)!==null;
 const saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined),kinds=new Set<string>();
 if(pending&&!fresh){if(!isExtendedDecisionKind(saved))return call;kinds.add(saved!);}
 else{
  if(!fresh&&isExtendedDecisionKind(saved)&&(/^(?:а |и |теперь|измени|исправь|поменяй|пересчитай|добавь)/u.test(q)||/комисси|показател|приоритет/u.test(q)))kinds.add(saved!);
  if(/комисси|тариф/u.test(q)&&/миним|максим|порог|огранич/u.test(q))kinds.add('fee_tariff_bounded');
  if(/накоплен|капитал/u.test(q)&&/расход/u.test(q)&&/отношени|коэффициент|показател|покрыти/u.test(q))kinds.add('custom_formula_duration');
  if(/распредел|подели|разлож/u.test(q)&&/приоритет|очередност/u.test(q))kinds.add('priority_allocation');
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,financial=schema.anyOf?.find((a:any)=>a.properties?.relevance?.enum?.includes('financial'))?.properties?.intent,actions=financial?.anyOf;
 if(!Array.isArray(actions))return call;
 const extension=structuredClone(extendedDecisionIntentSchema) as any;
 const branches=extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 if(pending&&!fresh&&isExtendedDecisionKind(saved)){
  const missing=new Set(pending.missing);
  if(!scalarCorrectionSignal(input.question)&&!missing.has('calculation_conditions')){
   for(const b of branches){const edits=b.properties.edits;edits.items.anyOf=edits.items.anyOf.filter((e:any)=>e.properties.op.enum[0]==='set'&&missing.has(e.properties.field.enum[0]));if(!edits.items.anyOf.length)return call;edits.minItems=1;}
  }
  extension.properties.binding={anyOf:[{type:'object',additionalProperties:false,required:['mode','clarification','option'],properties:{mode:{type:'string',enum:['answer']},clarification:{type:'string',enum:[pending.handle]},option:{type:'null'}}}]};
  financial.anyOf=[extension,...actions.filter((a:any)=>['explain','clarify'].includes(action(a)))];
 }else{
  const add=(list:any[])=>{const calc=list.find(a=>action(a)==='calculate');if(Array.isArray(calc?.properties?.parameters?.anyOf))calc.properties.parameters.anyOf.push(...structuredClone(branches));else list.push(structuredClone(extension));};
  const step=actions.find(a=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
  if(Array.isArray(step?.intent?.anyOf)){add(step.intent.anyOf);const facts=step.bindings?.items?.properties?.fact;if(Array.isArray(facts?.enum))facts.enum=[...new Set([...facts.enum,...extendedDecisionFactKeys])];}
  if(!actions.some(a=>action(a)==='report')||actions.some(a=>action(a)==='calculate'))add(actions);
 }
 return {...call,schema,prompt:call.prompt+'\nfee_tariff_bounded: baseRubles сумма одной операции, percent процент, fixedFeeRubles фиксированная часть, minimumFeeRubles минимум всей комиссии, maximumFeeRubles максимум или none при явном отсутствии, actualFeeRubles необязательное фактическое списание. Не выдумывай банковские условия; если неизвестны, уточни. custom_formula_duration: только явно определённое отношение накоплений initialRubles к обязательным расходам monthlyExpensesRubles за месяц, formulaName название; результат в месяцах, не в процентах. priority_allocation: monthlyIncomeRubles, monthlyExpensesRubles, allocationTargets — полный список {label,amountRubles} в явном порядке приоритета, не придумывай цели, суммы и очередность. Цитируй точные роли и значения. Код не исполняется.'};
}
