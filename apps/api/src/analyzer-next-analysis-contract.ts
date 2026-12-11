import {directScopedModes} from '../../../packages/analyzer/src/next/direct-scoped-read.ts';
import {aggregateReadIntentSchema,cohortEditIntentSchema,specializedReadIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {specializedFields,suggestedSpecializedModes} from '../../../packages/analyzer/src/next/specialized-read.ts';
import {cohortEditSignal} from '../../../packages/analyzer/src/next/scoped-selection.ts';
import {reportRevisionSignal} from '../../../packages/analyzer/src/next/composition-revision.ts';
import {boundedExtendedUnderstandingContract,boundedIndependentActionContract,understandingEnvelopeBytes} from './analyzer-next-capability-contract.ts';
import {compositionRevisionContract,expandedRevisionContract} from './analyzer-next-revision-contract.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';

const kind=(entry:any)=>entry?.properties?.action?.enum?.[0];
const newBinding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
function pinNew<T extends {properties:Record<string,unknown>}>(entry:T){
 return {...entry,properties:{...entry.properties,binding:newBinding}};
}
export function extendTypedAnalysisContract(call:CompletionInput,input:ProviderInput,legacy=false):CompletionInput{
 if(input.context.pending)return call;
 const savedGraph=!!(input.context.failedComposition||input.context.tasks.some(task=>task.kind==='composed_report'&&task.graph));
 if(savedGraph&&reportRevisionSignal(input.question,true)&&(!legacy||cohortEditSignal(input.question))){
  const revision=compositionRevisionContract(call,input,cohortEditSignal(input.question)?'both':'specialized');
  if(revision!==call)return expandedRevisionContract(revision,input);
 }
 const modes=suggestedSpecializedModes(input.question),cohort=!!input.context.cohort;
 if(legacy)for(const mode of directScopedModes)modes.delete(mode);
 if(!modes.size&&!cohort)return call;
 const schema=structuredClone(call.schema) as any;
 const actions=schema.anyOf?.[0]?.properties?.intent?.anyOf;
 if(!Array.isArray(actions))return call;
 const explain=actions.find(a=>kind(a)==='explain');
 const source=actions.find(a=>kind(a)==='read');
 const binding=source?.properties?.binding;
 const standalone=!!explain||(binding?.anyOf??[binding]).some((b:any)=>b?.properties?.mode?.enum?.includes('new'));
 const specialized=pinNew(structuredClone(specializedReadIntentSchema)) as any;
 const subject=specialized.properties.parameters.properties.subject;
 subject.properties.analysis.anyOf=subject.properties.analysis.anyOf.filter((a:any)=>modes.has(a.properties.mode.enum[0]));
 const hasSpecialized=subject.properties.analysis.anyOf.length>0;
 const register=(branch:any)=>{
  const existing=explain?.properties?.parameters?.properties?.subject?.anyOf;
  if(existing)existing.push(branch.properties.parameters.properties.subject);
  else actions.push(branch);
 };
 if(hasSpecialized&&standalone)register(specialized);
 if(cohort)register(pinNew(cohortEditIntentSchema));
 const facts=[...modes].flatMap(mode=>Object.keys(specializedFields(mode)));
 const daily=structuredClone(aggregateReadIntentSchema) as any;
 const analysis=daily.properties.parameters.properties.subject.properties.analysis;
 analysis.anyOf=analysis.anyOf.filter((a:any)=>a.properties.mode.enum[0]==='daily_without_largest');
 let graph=false;
 for(const a of actions){
  if(kind(a)!=='report')continue;
  const step=a.properties.parameters.properties?.steps?.items;
  const props=step?.properties,fact=props?.bindings?.items?.properties?.fact;
  if(!props?.intent||!Array.isArray(fact?.enum))continue;
  const additions=[...(hasSpecialized?[specialized]:[]),...(modes.has('daily_without_largest')?[pinNew(daily)]:[])];
  if(!additions.length)continue;
  props.intent={anyOf:[...(props.intent.anyOf??[props.intent]),...additions]};
  fact.enum=[...new Set([...fact.enum,...facts])];
  graph=true;
 }
 if(!(hasSpecialized&&standalone)&&!cohort&&!graph)return call;
 const guides=[
  hasSpecialized?'explain specialized_read — существующие чтения по именованной схеме. periodQuote, имена, суммы и проценты копируй дословно. null сохраняет обычный период инструмента. '+
   (directScopedModes.some(mode=>modes.has(mode))?'Для диапазона покупок rangeQuote — полное выражение с обеими границами, для приблизительной суммы без границ — null. Для объединения сохрани пару категории и банка в каждой группе. ':'')+
   'Проверь каждую группу, роль и границу; изменение данных требует отдельного действия.':'',
  graph?'В report сохрани sourceQuote каждого шага и свяжи только явно запрошенные факты соответствующего режима. Количество операций не является сроком.':'',
  cohort?'explain cohort_edit меняет сохранённую когорту. purchaseQuote — новый период покупок, refundWindow — новое окно возвратов. null сохраняет прежнюю сторону.':'',
 ].filter(Boolean);
 const next={...call,schema,prompt:call.prompt+'\n'+guides.join(' ')};
 return boundedIndependentActionContract(boundedExtendedUnderstandingContract(next,input,Math.min(understandingEnvelopeBytes(call),64500)),input);
}
