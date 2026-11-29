/** Expanded deterministic calculators; the accepted loan-only contract remains
 * immutable for received receipts and explicit legacy regression runs. */
import {intentSchema} from './intent.ts';
import {understandingPrompt,understandingSchema} from './understanding.ts';

export const calculationUnderstandingSchema=structuredClone(understandingSchema);
const financial=calculationUnderstandingSchema.anyOf[0] as any;
const calculate=(intentSchema as any).anyOf.find((s:any)=>s.properties.action.enum[0]==='calculate');
financial.properties.intent.anyOf=financial.properties.intent.anyOf.map((s:any)=>s.properties.action.enum[0]==='calculate'?structuredClone(calculate):s);
export const calculationUnderstandingPrompt=understandingPrompt+`
Доступны все calculator, перечисленные закрытой схемой, а не только loan. Выбирай подходящий калькулятор по смыслу; edits содержат только явно заданные сейчас значения с точными quote. Вклад: deposit, capitalization — явный выбор, monthlyAdditionRubles — пополнение в конце месяца. Финансовая подушка: reserve, обязательные monthlyExpensesRubles, reserveMonths и availableRubles. Накопления: savings_goal/goal_term/savings_schedule; реальная доходность: real_return. Ставки — введённые годовые условия, а не вымышленные рыночные факты. В существенных неизвестных полях не подставляй ноль, false, текущую ставку или прежнее значение из другой задачи. Продолжение сохраняет вид того же калькулятора и меняет только новые поля. Для качественного объяснения термина или возможностей используй explain concept; не заменяй этим просьбу выполнить расчёт. Для налога/страховки используй только явно заданные правила, не назначай нормы по памяти.`;
