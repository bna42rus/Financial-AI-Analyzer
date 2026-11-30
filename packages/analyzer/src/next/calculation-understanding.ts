/** Expanded deterministic calculators; the accepted loan-only contract remains
 * immutable for received receipts and explicit legacy regression runs. */
import {intentSchema} from './intent.ts';
import {understandingPrompt,understandingSchema} from './understanding.ts';
import {extraCalculatorKinds} from './scenario-tools.ts';

export const calculationUnderstandingSchema=structuredClone(understandingSchema);
const financial=calculationUnderstandingSchema.anyOf[0] as any;
const calculate=structuredClone((intentSchema as any).anyOf.find((s:any)=>s.properties.action.enum[0]==='calculate'));
export const additionalCalculatorBranches=calculate.properties.parameters.anyOf.filter((branch:any)=>extraCalculatorKinds.includes(branch.properties.calculator.enum[0]));
calculate.properties.parameters.anyOf=calculate.properties.parameters.anyOf.filter((branch:any)=>!extraCalculatorKinds.includes(branch.properties.calculator.enum[0]));
financial.properties.intent.anyOf=financial.properties.intent.anyOf.map((s:any)=>s.properties.action.enum[0]==='calculate'?structuredClone(calculate):s);
export const calculationUnderstandingPrompt=understandingPrompt+`
Доступны все calculator, перечисленные закрытой схемой, а не только loan. Выбирай подходящий калькулятор по смыслу; edits содержат только явно заданные сейчас значения с точными quote. Вклад: deposit, capitalization — явный выбор, monthlyAdditionRubles — пополнение в конце месяца. Финансовая подушка: reserve, обязательные monthlyExpensesRubles, reserveMonths и availableRubles. Накопления: savings_goal/goal_term/savings_schedule; реальная доходность: real_return. Ставки — введённые годовые условия, а не вымышленные рыночные факты. В существенных неизвестных полях не подставляй ноль, false, текущую ставку или прежнее значение из другой задачи. Продолжение сохраняет вид того же калькулятора и меняет только новые поля. Для качественного объяснения термина или возможностей используй explain concept; не заменяй этим просьбу выполнить расчёт. Для налога/страховки используй только явно заданные правила, не назначай нормы по памяти.`;

// Group field names only when the complete edit schema (apart from that
// field name) is identical, within the same calculator. The server still
// validates each received intent against its original per-field contract.
export const groupedCalculationSchema=structuredClone(calculationUnderstandingSchema);
const actions=groupedCalculationSchema.anyOf[0]!.properties.intent!.anyOf;
const groupedCalculate=actions.find((branch:any)=>branch.properties.action.enum[0]==='calculate');
for(const calculator of groupedCalculate.properties.parameters.anyOf){
 const items=calculator.properties.edits.items;
 const groups=new Map<string,typeof items.anyOf[number]>();
 for(const edit of items.anyOf){
  const field=edit.properties.field;
  const key=JSON.stringify({...edit,properties:{...edit.properties,field:{...field,enum:[]}}});
  const existing=groups.get(key);
  if(existing)existing.properties.field.enum.push(...field.enum);
  else groups.set(key,edit);
 }
 items.anyOf=[...groups.values()];
}
export const groupedCalculationPrompt=calculationUnderstandingPrompt+`
Для расчёта сначала определи, что требуется найти. При заданной цели и сроке вопрос о размере регулярного взноса означает savings_goal; при известном взносе вопрос о сроке означает goal_term. Для прогноза с индивидуальными пополнениями по месяцам выбирай savings_schedule, передавай additions. У savings_goal и goal_term взносы приходятся на конец месяца. Указывай явно заданную начальную сумму initialRubles, включая ноль.
У deposit исходное тело вклада — principalRubles. Денежные величины и процентные ставки — десятичные строки. Сроки months/currentMonths/newMonths/reserveMonths и номер месяца в additions — целые числа JSON без кавычек. capitalization — логическое значение. Условия с иным порядком начисления нельзя выдавать за поддерживаемые.
Сопоставление действующего кредита с новым по указанным ставкам, срокам и расходам на переход — calculate с calculator=refinance. Передай principalRubles, currentRatePercent, currentMonths, newRatePercent, newMonths и upfrontFeesRubles, если они указаны. У compare ссылки scenarios берутся только из context. Сохраняй явно заданные нули, условия и цитаты даже при равенстве сумм или ставок.`;
