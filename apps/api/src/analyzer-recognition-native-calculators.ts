import { calculatorText } from '../../../packages/analyzer/src/calculators.ts';
import type { CalculatorResult } from '../../../packages/analyzer/src/calculators.ts';
import { nativeGoalBudgetRecognitionPresentation } from '../../../packages/analyzer/src/native-calculation-text.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey, recognitionFamilyForOwner, recognitionLeafSignature }
  from './analyzer-recognition-catalogue.ts';
import type { RecognitionExecution } from './analyzer-recognition-plan.ts';

const variant = 'registered';
const withAssumptions = (result: CalculatorResult) => calculatorText(result) + ' ' + result.assumptions.join(' ');
function withBudgetAssumptions(result: CalculatorResult) {
  const view = 'metrics' in result && nativeGoalBudgetRecognitionPresentation(result);
  if (!view) throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
  return view.text;
}

/** Local admission is explicit, not inherited by all owners sharing a
 * registry family. Keep the independent formula adapter and legacy native
 * codec outside this table. */
const definitions = [
  { owner: 'loan', subject: 'loan', operation: 'loan', label: 'Кредит', displayOnly: false, renderer: calculatorText },
  { owner: 'deposit', subject: 'deposit', operation: 'deposit_projection', label: 'Вклад', displayOnly: false, renderer: calculatorText },
  { owner: 'percentage', subject: 'financial_concept', operation: 'percentage', label: 'Процент от суммы',
    displayOnly: false, renderer: calculatorText },
  { owner: 'savings_goal', subject: 'savings', operation: 'goal_contribution', label: 'План накопления на цель',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'goal_term', subject: 'savings', operation: 'goal_term', label: 'Срок накопления при заданном платеже',
    displayOnly: true, renderer: withAssumptions },
  { owner: 'goal_budget_gap', subject: 'savings', operation: 'goal_contribution', label: 'Достижимость цели по бюджету',
    displayOnly: true, renderer: withBudgetAssumptions },
  { owner: 'cash_schedule', subject: 'cashflow', operation: 'cash_schedule', label: 'Кассовый план',
    displayOnly: true, renderer: withAssumptions },
] as const;

export const recognitionNativeCalculators = (() => {
  const registry = new Map(recognitionCalculatorDescriptors());
  return Object.freeze(definitions.map(({ owner, subject, operation, label, displayOnly, renderer }) => {
    const descriptor = registry.get(owner);
    const variants = descriptor?.variants.filter(x => x.variant === variant);
    const registered = variants?.[0];
    const family = recognitionFamilyForOwner(owner);
    if (!descriptor || variants?.length !== 1 || !registered || registered.dispatch !== 'calculatorCapabilities' ||
        registered.input.type !== 'object' ||
        (family && family.cases.filter(c => c.owner === owner && c.variants.some(v => v.id === variant)).length !== 1))
      throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_MISMATCH');
    const leaf = Object.freeze(recognitionLeafSignature(owner));
    const surface = family?.signature ?? leaf;
    if (leaf.action !== 'compute' || leaf.subject !== subject || leaf.operation !== owner ||
        surface.action !== 'compute' || surface.subject !== subject || surface.operation !== operation)
      throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_MISMATCH');
    return Object.freeze({ owner, key: recognitionExecutionKey(leaf), leaf, surface, variant,
      input: registered.input, outputs: descriptor.outputs, label, displayOnly,
      render(result: CalculatorResult) {
        if (result.kind !== owner || result.input.kind !== owner)
          throw new TypeError('ANALYZER_RECOGNITION_PRESENTATION_INVALID');
        return renderer(result);
      },
    });
  }));
})();
type NativeCapability = typeof recognitionNativeCalculators[number];
const byOwner = new Map<string, NativeCapability>(recognitionNativeCalculators.map(x => [x.owner, x]));
if (byOwner.size !== recognitionNativeCalculators.length) throw new Error('ANALYZER_NATIVE_CALCULATOR_CAPABILITY_DUPLICATE');

export const recognitionNativeCalculator = (owner: string) => byOwner.get(owner);

export function recognitionNativeCalculatorForExecution(d: RecognitionExecution) {
  const c = recognitionNativeCalculator(d.owner);
  return c && d.adapter === 'calculator' && d.internal === false && d.key === c.key &&
    d.signature.action === c.leaf.action && d.signature.subject === c.leaf.subject &&
    d.signature.operation === c.leaf.operation ? c : undefined;
}

export function recognitionNativeCalculatorVariant(d: RecognitionExecution, variant: unknown) {
  const c = recognitionNativeCalculatorForExecution(d);
  return c && c.variant === variant ? c : undefined;
}
