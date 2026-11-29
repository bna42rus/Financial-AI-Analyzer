import {budgetIntentSchema,proposalIntentSchema,independentReadReportSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {nextCallFingerprint} from './analyzer-next-model-call.ts';
import type {CallReceipt,CompletionInput} from './assistant-workflow.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import {understandingPrompt,understandingSchema} from '../../../packages/analyzer/src/next/understanding.ts';
import {calculationUnderstandingPrompt,calculationUnderstandingSchema,groupedCalculationSchema,groupedCalculationPrompt} from '../../../packages/analyzer/src/next/calculation-understanding.ts';

export function nextUnderstandingCall(input:ProviderInput,stored?:CallReceipt):CompletionInput{
 const legacy:CompletionInput={phase:'understand',prompt:understandingPrompt,input,schema:understandingSchema};
 // Reuse only this exact old input. Sent/unknown/failed states still pass
 // through nextModelCall's ordinary refusal; compatibility never retries them.
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(legacy))return legacy;
 if(stored?.phase==='understand'){
  const previous:CompletionInput={phase:'understand',prompt:calculationUnderstandingPrompt,input,schema:calculationUnderstandingSchema};
  if(stored.fingerprint===nextCallFingerprint(previous))return previous;
 }
 const grouped:CompletionInput={phase:'understand',prompt:groupedCalculationPrompt,input,schema:groupedCalculationSchema};
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(grouped))return grouped;

 const pendingHandle=input.context.pending?.handle;
 const schema=structuredClone(groupedCalculationSchema);
 for(const action of schema.anyOf[0]!.properties.intent!.anyOf){
  const binding=action.properties.binding;
  binding.anyOf=binding.anyOf.filter((branch:any)=>branch.properties.mode.enum[0]!=='answer'||pendingHandle);
  const answer=binding.anyOf.find((branch:any)=>branch.properties.mode.enum[0]==='answer');
  if(answer){
   answer.properties.clarification={type:'string',enum:[pendingHandle]};
   answer.properties.option={type:'null'};
  }
 }
 const prompt=groupedCalculationPrompt+
  '\nИспользуй answer только для ответа на реально заданное сервером уточнение с context.pending.handle. Если пользователь задаёт новую задачу и просит уточнить недостающий параметр, выбери new, передай известные значения и оставь недостающее поле незаданным. Уточнение сформирует сервер.';
 const previous={...grouped,prompt,schema};
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(previous))return previous;
 const expanded=structuredClone(schema);
 const binding={anyOf:schema.anyOf[0]!.properties.intent!.anyOf[0]!.properties.binding.anyOf.filter((branch:any)=>branch.properties.mode.enum[0]!=='answer')};
 for(const action of [budgetIntentSchema,proposalIntentSchema]){
  expanded.anyOf[0]!.properties.intent!.anyOf.push({...action,properties:{...action.properties,binding}});
 }
 const expandedCall={...grouped,schema:expanded,prompt:prompt+
  '\nДля сохранённых бюджетов используй budgets: actual — факт и остаток, exceeded — уже превышенные, forecast — оценка на конец периода при текущем темпе, weekly — недельный ориентир. Имена budgets.names и даты YYYY-MM-DD копируй дословно из вопроса; без явной ISO-даты исторический факт не подменяй текущим. Бюджеты используют собственные условия. Для поиска способов экономии используй read с expenses, grouping=category и options.purpose=savings; для повторных платежей — read с metric=gross_expenses и options.purpose=recurring. Для исключения категории передавай conditions categories/set с полной дословной фразой: «без Такси» или «Еда вне дома не трогай». Сохраняй явно заданные условия и исключения.'+
  '\nДля явного запроса изменения используй propose: сервер готовит предложение, выполнение требует подтверждения. Для «эти операции» нужен выбранный read в context, через continue или reference. Если выбор неоднозначен, попроси уточнить. Создание нового правила действует на будущее; если просят применить его к прошлым операциям, не выдавай одно создание за выполнение обеих просьб. Платежи и переводы не поддерживаются.'};
 const savings='deposit savings_goal goal_term savings_schedule'.split(' ');
 const savingsContext=input.context.tasks.some(task=>task.kind==='calculation'&&savings.includes(task.calculator))||
  savings.includes(input.context.pending?.calculator??'');
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(expandedCall))return expandedCall;
 const current=savingsContext?{...expandedCall,prompt:expandedCall.prompt+
  '\nВ уточнении по вкладу или накоплениям сверяйся с сохранённой задачей. Передавай только условия, которые пользователь меняет, включая нулевую ставку или нулевой взнос. Для compare указывай только handles сохранённых deposit. net_return — проценты до налогов, value — итоговая сумма. Условия сопоставимости и разницу проверяет сервер.'}:expandedCall;
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(current))return current;
 const loan=/досроч|дополнительно внес/iu.test(input.question)?{...current,prompt:current.prompt+
  '\nДля досрочного погашения кредита используй loan и prepayments: month — номер месяца, amountRubles — сумма дополнительно к обычному платежу. reduce_term сохраняет обычный платёж (для дифференцированного — основную часть) и сокращает срок, reduce_payment пересчитывает платежи на оставшийся срок. Не считай досрочный взнос частью обычного платежа. Не додумывай сумму, номер месяца или стратегию.'}:current;
 if(stored?.phase==='understand'&&stored.fingerprint===nextCallFingerprint(loan))return loan;
 const calendar=/(?:будн|выходн)/iu.test(input.question)?{...loan,prompt:loan.prompt+
  '\nПри явном отборе расходов по будням передай options.weekdays=[1,2,3,4,5], по выходным — [0,6]. Это дни недели, без учёта праздников. Когда запрос просит оба разреза отдельно, используй две выборки с разными weekdays.'}:loan;
 if(!/\sи\s|отдельно|раздельно|по отдельности|\sа также\s|,\s+а\s/iu.test(input.question)||
    !/расход|доход|трат|потрат|возврат|перевод|покуп|поступлен|списан|операци|заработ/iu.test(input.question))return calendar;
 const withReport=structuredClone(calendar.schema);
 withReport.anyOf[0]!.properties.intent!.anyOf.push(independentReadReportSchema);
 return {...calendar,schema:withReport,prompt:calendar.prompt+
  '\nДля нескольких независимых выборок операций в одном вопросе есть report: от двух до пяти read в steps, у всех mode=new, after и bindings пустые. Повтори общие явно заданные фильтры в каждом шаге и дословно укажи свой период, показатель и условия каждой выборки. Для единственного сравнения периодов используй обычное read с comparison. report не выполняет правки и не выдумывает условия.'};
}
