import {compactRegisteredCalculatorBranch,registeredCalculatorCatalog} from './analyzer-next-capability-contract.ts';
import type {CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {freshScenarioRequest,unlabelledScenarioFrame} from '../../../packages/analyzer/src/next/fresh-scenarios.ts';
import {intentSchema,independentReadReportSchema,standaloneInvestmentRuntimeIntentSchema,cashflowCalendarIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
/** Narrow, read-only extension. Keep old paid request fingerprints unchanged. */
export function freshScenarioContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 const request=!input.context.pending&&freshScenarioRequest(input.question);
 if(!request)return call;
 return buildFreshScenarioContract(call,input,request.parts.length,request.parts.length,false);
}
export function unlabelledScenarioContract(call:CompletionInput,input:ProviderInput):CompletionInput{
 if(input.context.pending||!unlabelledScenarioFrame(input.question)||freshScenarioRequest(input.question))return call;
 return buildFreshScenarioContract(call,input,2,5,true);
}
function buildFreshScenarioContract(call:CompletionInput,input:ProviderInput,min:number,max:number,unlabelled:boolean):CompletionInput{
 const newBinding={type:'object',additionalProperties:false,required:['mode'],properties:{mode:{type:'string',enum:['new']}}};
 const base=structuredClone(intentSchema.anyOf.find((s:any)=>s.properties?.action?.enum?.[0]==='calculate')) as any;
 if(!base)return call;
 const registered=compactRegisteredCalculatorBranch();
 if(registered)base.properties.parameters.anyOf.push(registered);
 const children=[base,structuredClone(standaloneInvestmentRuntimeIntentSchema),structuredClone(cashflowCalendarIntentSchema)] as any[];
 for(const child of children){child.properties.binding=newBinding;child.properties.presentation.properties.format.enum=['auto'];child.properties.presentation.properties.detail.enum=['normal'];}
 const graph=structuredClone(independentReadReportSchema) as any;
 const steps=graph.properties.parameters.properties.steps;
 steps.minItems=min;steps.maxItems=max;
 const step=steps.items;
 step.properties.sourceQuote={type:'string',minLength:1,maxLength:1000};step.required.push('sourceQuote');
 step.properties.intent={anyOf:children};
 graph.properties.presentation.properties.format.enum=['auto'];graph.properties.presentation.properties.detail.enum=['normal'];
 const envelope=(relevance:string,intent:unknown)=>({type:'object',additionalProperties:false,required:['relevance','intent'],properties:{relevance:{type:'string',enum:[relevance]},intent}});
 return {...call,schema:{anyOf:[envelope('financial',graph),envelope('ambiguous',{type:'null'}),envelope('unrelated',{type:'null'})]},
  input:{...input,context:{active:null,pending:null,tasks:[]}},
  prompt:(unlabelled?'Разбери независимые гипотетические финансовые альтернативы без обязательной нумерации. Один calculate на каждый вариант, ключи v1, v2 и далее. sourceQuote — точный непрерывный фрагмент тела запроса после заголовка и отдельного блока общих условий, в исходном порядке. Между фрагментами допускаются только нейтральные разделители или союзы или, либо, против, и; не пропускай ни одного условия, отрицания, критерия или действия. edits.quote только из своего фрагмента, не из соседнего; общие явно выделенные условия добавляет сервер. Не переноси параметры между вариантами, не выдумывай неизвестные поля. binding=new, after=[], bindings=[], presentation auto/normal. Не читай и не изменяй реальные данные. Если общие условия не отделены, неясна независимость или нельзя без потерь представить все варианты, верни ambiguous. Критерии из заголовка и числовое сравнение определяются сервером.': 'Разбери самостоятельные гипотетические финансовые варианты. Верни только JSON. Один шаг calculate на каждый пронумерованный вариант в исходном порядке, ключ v1, v2 и т. д., sourceQuote — точный фрагмент от «вариант N:» или «сценарий N:» до следующего разделителя, без внешнего заголовка. binding=new, after=[], bindings=[], presentation auto/normal. edits.quote — дословная цитата ТОЛЬКО из тела этого варианта, не из соседнего и не из общих условий. Общие явно названные условия проверяет и добавляет сервер. Не придумывай суммы, ставки, даты, тип платежа, налог, комиссии или другие отсутствующие поля: сервер запросит недостающие. Не создавай операции, не используй сохранённые данные, не связывай варианты. Критерий сравнения читает сервер из заголовка, результат рассчитывает сервер. Если нельзя без потери смысла представить все варианты, включая ограничения и дополнительные просьбы, верни ambiguous. Не исполняй только часть запроса.')+(registered?'\nДля зарегистрированных расчётов используй только поля выбранного калькулятора, перечисленные ниже.\n'+registeredCalculatorCatalog():'')};
}
