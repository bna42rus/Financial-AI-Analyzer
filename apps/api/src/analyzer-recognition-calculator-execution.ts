import { isDeepStrictEqual } from 'node:util';
import { formulaMoneyReferencePolicy } from './analyzer-recognition-formula-publication-policy.ts';
import { financialMetric } from '../../../packages/analyzer/src/financial-metrics.ts';
import { isExpressionMonthInput } from '../../../packages/analyzer/src/next/financial-expression.ts';
import { invokeRecognitionExactObservation,invokeRecognitionCalculatorForReferences, type invokeRecognitionCalculator } from './analyzer-recognition-calculators.ts';
import { recognitionResultKey } from './analyzer-recognition-catalogue.ts';
import { recognitionNativeCalculatorVariant, resolveRecognitionSectionFormula } from './analyzer-recognition-native-calculators.ts';
import type { resolveRecognitionSavingsScheduleFixture } from './analyzer-recognition-native-calculators.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';
import type { RecognitionPlanPorts } from './analyzer-recognition-execute.ts';
import { recognitionStepDescriptor } from './analyzer-recognition-plan.ts';
import type { SealedRecognitionPlan } from './analyzer-recognition-plan.ts';
import { recognitionSectionFormulaMoney, recognitionSectionFormulaMonths, recognitionSectionFormulaMonthlyMoney, recognitionSectionFormulaPercent } from './analyzer-recognition-section-links.ts';
import { freezeRecognitionValue, recognitionDigest } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';

type Native = ReturnType<typeof invokeRecognitionCalculator>;
type Receipt = Awaited<ReturnType<RecognitionPlanPorts['invoke']>>;
type Fact = Receipt['outputs'][string];
type Ports = Pick<RecognitionPlanPorts, 'invoke' | 'verifyResult' | 'verifyOutput' | 'verifyIndependentOutput'>;
type Mapping = {
  wireKey: string; binding: null | { unit: string; role: string };
  directSource?: { locator: string; unit: string };
  metric?: { unit: string } | null;
};
const integer = /^-?(?:0|[1-9][0-9]*)$(?![\s\S])/u;
const object = (x: JsonValue | undefined): x is JsonObject => x !== undefined && x !== null && typeof x === 'object' && !Array.isArray(x);

// No generalized 'success = all values are exact' rule for other recipes:
// conditional schedules, solver outcomes and e.g. unreachable goals need their own receipts.
function scalar(owner: string, result: Native, name: string, mapping: Mapping,
  exact: ReturnType<typeof invokeRecognitionCalculatorForReferences>['exact']) {
  const binding = mapping.binding;
  if (!binding) return;
  if(owner==='financial_expression'&&(name==='formula_monthly_money'||name==='formula_percentage')){
    const monthly=name==='formula_monthly_money',unit=monthly?'money':'percent',role=monthly?'monthly_money':'percent';
    if(binding.unit!==unit||binding.role!==role||mapping.metric?.unit!==unit||exact?.unit!==role)return;
    const value=financialMetric(result,name,unit);
    if(value!==null&&exact.value===value)return {value,locator:'metric:'+name,unit:monthly?'RUB':'basis_points',
      encoding:monthly?'minor_integer_string':'signed_basis_points'};
    return;
  }
  if(binding.unit!=='money'&&binding.unit!=='count')return;
  if (((owner === 'percentage' && name === 'share') || (owner === 'savings_schedule' && name === 'ending') ||
      (owner === 'financial_expression' && name === 'formula_money')) && mapping.metric?.unit === 'money') {
    const value = financialMetric(result, name, 'money');
    if(value!==null&&(owner!=='financial_expression'||exact?.unit==='money'&&exact.value===value))
      return { value, locator: 'metric:' + name, unit: 'RUB', encoding: 'minor_integer_string' };
    return;
  }
  if (owner === 'financial_expression' && name === 'formula_months' && binding.role === 'duration' &&
      binding.unit === 'count' && mapping.metric?.unit === 'count') {
    const value = financialMetric(result, name, 'count');
    if (exact?.unit==='months'&&exact.value===value&&isExpressionMonthInput(value)) return { value, locator: 'metric:' + name, unit: 'month', encoding: 'integer_string' };
    return;
  }
  const direct = mapping.directSource;
  if (!direct || direct.unit !== binding.unit || !Object.hasOwn(result, direct.locator)) return;
  const raw: unknown = Reflect.get(result, direct.locator);
  if (binding.unit === 'money' && typeof raw === 'string' && integer.test(raw) && raw !== '-0') {
    return { value: raw, locator: direct.locator, unit: 'RUB', encoding: 'minor_integer_string' };
  }
  if (owner === 'loan' && direct.locator === 'months' && binding.role === 'duration' && binding.unit === 'count' &&
      typeof raw === 'number' && Number.isSafeInteger(raw) && raw > 0) {
    return { value: String(raw), locator: direct.locator, unit: 'month', encoding: 'integer_string' };
  }
}

// Native objects, not free-form provider JSON; reject non-JSON values instead of
// silently converting nonfinite numbers to null or dropping undefined properties.
function wireValue(value: unknown, budget: RecognitionWorkBudget): JsonValue {
  budget.tick();
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  if (Array.isArray(value)) return value.map(child => wireValue(child, budget));
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, wireValue(v, budget)]));
  }
  throw new TypeError('ANALYZER_CALCULATOR_NON_WIRE_OUTPUT');
}

/** Request-local native adapter. Caller still supplies current/claim, C04
 * materialized-input checks, and proof for each specific downstream binding. */
type SectionCalculatorPermit=(step:Parameters<RecognitionPlanPorts['invoke']>[0],sources:Parameters<RecognitionPlanPorts['invoke']>[2],
  plan:SealedRecognitionPlan,selected:ReadonlySet<string>)=>boolean;
export function recognitionCalculatorExecutionPorts(savingsScheduleFixture?: typeof resolveRecognitionSavingsScheduleFixture,
  sectionScope?: Readonly<{witness:import('./analyzer-recognition-section-chain.ts').RecognitionSectionChain;permit:SectionCalculatorPermit}>,
  displayLoanScalar?: (stepId:string,output:string,plan:SealedRecognitionPlan)=>boolean,
  syntheticRef?:import('./analyzer-recognition-percentage-reference.ts').SyntheticExactReferenceWitness,
  typedConsumerChain?:import('./analyzer-recognition-section-chain.ts').RecognitionSectionChain): Ports {
  const issued = new WeakMap<SealedRecognitionPlan, Map<string, { inputDigest: string; receipt: Receipt }>>();
  const checked = new WeakMap<Receipt, SealedRecognitionPlan>();
  return {
    async invoke(step, execution, sources, plan, budget) {
      const sealedStep = plan.plan.steps.find(candidate => candidate.id === step.id);
      if (!sealedStep || recognitionStepDescriptor(plan, sealedStep) !== execution || step.operation !== execution.key ||
          step.action !== 'compute' || execution.adapter !== 'calculator' || !object(step.inputs)) {
        throw new TypeError('ANALYZER_CALCULATOR_EXECUTION_MISMATCH');
      }
      const stepId = String(step.id);
      const node = plan.nodes.find(candidate => candidate.id === stepId);
      const selected = new Set([...plan.plan.outputs.filter(row => row.ref === stepId).map(row => row.output),
        ...plan.bindings.filter(row => row.producer === stepId).map(row => row.output)]);
      const release=syntheticRef?(await import('./analyzer-recognition-percentage-reference.ts')).syntheticExactSelection(syntheticRef,plan,step,selected,sources.length):
       typedConsumerChain?(await import('./analyzer-recognition-section-chain.ts')).exactChainSelection(typedConsumerChain,plan,step,selected,sources.length):null;
      const inputDigest = recognitionDigest(step);
      const outputs: Record<string, Fact> = {};
      function emit(status: Receipt['status']) {
        const receipt = freezeRecognitionValue({ stepId, executionKey: execution.key, basisDigest: plan.basisDigest, status, outputs });
        if (!issued.has(plan)) issued.set(plan, new Map());
        issued.get(plan)!.set(stepId, { inputDigest, receipt });
        return receipt;
      }
      const unavailable = (reason: string) => {
        for (const key of selected) outputs[key] = { quality: 'unavailable', reason };
        return emit('unavailable');
      };
      const formula=sectionScope&&resolveRecognitionSectionFormula(execution,node?.variant);
      const allowedFormula=sectionScope&&formula&&selected.has(recognitionResultKey)&&
        [...selected].every(key=>key===recognitionResultKey||key===recognitionSectionFormulaMoney||key===recognitionSectionFormulaMonths||
          key===recognitionSectionFormulaMonthlyMoney||key===recognitionSectionFormulaPercent)&&
        sectionScope.permit(step,sources,plan,selected);
      const capability = recognitionNativeCalculatorVariant(execution, node?.variant) ?? savingsScheduleFixture?.(execution, node?.variant) ??
        (allowedFormula?formula:undefined);
      if (!capability||
          capability.variant==='related_deposit_rate_changes'&&(!Array.isArray(step.inputs['deposit.rateSchedule'])||!step.inputs['deposit.rateSchedule'].length)||
          capability.variant==='related_investment_trajectory'&&!object(step.inputs['investment.trajectory']))
        return unavailable('calculator_variant_not_supported');
      // A modeled regular contribution is a proposed future cash flow of
      // this scenario, not actual money nor a reusable period total. Admit
      // only the native display of this bounded standalone recipe.
      if (capability.displayOnly &&
          (sources.length || selected.size !== 1 || !selected.has(recognitionResultKey)) && !allowedFormula && !release &&
          !(execution.owner==='savings_schedule' && sources.length===1 && selected.has(recognitionResultKey) &&
            selected.size<=2 && [...selected].every(k=>k===recognitionResultKey || k==='savings_schedule.ending') &&
            sectionScope && ((await import('./analyzer-recognition-section-chain.ts')).isIssuedRecognitionSectionChain(sectionScope.witness)||
            typedConsumerChain===sectionScope.witness&&selected.size===1&&(await import('./analyzer-recognition-section-chain.ts')).liveExactConsumerChain(sectionScope.witness)) &&
            sectionScope.witness.source.frame.requestId===plan.requestId && sectionScope.witness.source.frame.basisDigest===plan.basisDigest &&
            sectionScope.witness.source.frame.sourceDigest===plan.sourceDigest && isDeepStrictEqual(sectionScope.witness.nodes,plan.nodes) &&
            isDeepStrictEqual(sectionScope.witness.links.map(l=>l.binding),plan.bindings) && sectionScope.permit(step,sources,plan,selected)===true)) return unavailable('calculator_output_not_certified');
      const prepaymentLoan=execution.owner==='loan'&&(Object.hasOwn(step.inputs,'loan.prepayments')||
        object(sealedStep.inputs)&&Object.hasOwn(sealedStep.inputs,'loan.prepayments'));
      const exactBudgetScenario=execution.owner==='delivery_savings'||execution.owner==='transit_savings'||execution.owner==='savings_alternatives';
      if((prepaymentLoan||execution.owner==='portfolio_cashflow'||exactBudgetScenario)&&!release&&(sources.length||selected.size!==1||!selected.has(recognitionResultKey)||
         !isDeepStrictEqual(step.inputs,sealedStep.inputs)))return unavailable('calculator_output_not_certified');
      if (execution.owner === 'goal_term' && step.inputs['savings.target'] === '0')
        return unavailable('calculator_nonpositive_goal_term_target');
      let native:Native,exact:ReturnType<typeof invokeRecognitionCalculatorForReferences>['exact'];
      let candidates:Readonly<Record<string,string>>|undefined;
      try {if(release){const o=invokeRecognitionExactObservation(capability.key,capability.variant,step.inputs,budget);native=o.result;candidates=o.candidates;exact=null;}
       else ({result:native,exact}=invokeRecognitionCalculatorForReferences(capability.key,capability.variant,step.inputs,budget)); }
      catch(error) {
        if((execution.owner==='loan_capacity'||execution.owner==='loan_term')&&error instanceof TypeError&&
           ['CALCULATOR_POSITIVE_PAYMENT_REQUIRED','CALCULATOR_PAYMENT_TOO_SMALL','CALCULATOR_PAYMENT_BELOW_INTEREST',
            'CALCULATOR_TERM_EXCEEDS_600_MONTHS','CALCULATOR_CAPACITY_OUTSIDE_DOMAIN'].includes(error.message))return unavailable(error.message);
        if(error instanceof TypeError&&(
          execution.owner==='secured_loan'&&error.message==='CALCULATOR_DOWN_PAYMENT_MUST_BE_BELOW_PRICE'||
          execution.owner==='income_stress'&&error.message==='CALCULATOR_INCOME_DROP_OUT_OF_RANGE'||
          execution.owner==='rent_increase'&&error.message==='CALCULATOR_RENT_INCREASE_INPUT'||
          execution.owner==='cashflow_calendar'&&error.message==='CALCULATOR_INPUT_INVALID'||
          execution.owner==='debt_strategies'&&['CALCULATOR_DEBT_BUDGET_INSUFFICIENT','CALCULATOR_TERM_EXCEEDS_600_MONTHS'].includes(error.message)||
          execution.owner==='deposit_early_close'&&error.message==='CALCULATOR_EARLY_CLOSE_TERM'||
          execution.owner==='deposit_or_prepay'&&error.message==='CALCULATOR_PREPAY_COMPARISON_INPUT'||
          execution.owner==='card_loan_compare'&&error.message==='CALCULATOR_PAYMENT_BELOW_INTEREST'||
          execution.owner==='payoff_deadline'&&error.message==='CALCULATOR_TERM_EXCEEDS_600_MONTHS'))return unavailable(error.message);
        if(execution.owner==='financial_expression'&&error instanceof TypeError&&
           ['CUSTOM_FORMULA_ZERO_DENOMINATOR','CUSTOM_FORMULA_DIMENSION_MISMATCH','CALCULATOR_INPUT_INVALID'].includes(error.message))
          return unavailable(error.message);
        if(execution.owner==='goal_term'&&error instanceof TypeError&&error.message==='CALCULATOR_GOAL_NOT_REACHED')
          return unavailable('calculator_goal_not_reached');
        if(execution.owner==='investment_change'&&error instanceof TypeError&&error.message==='CALCULATOR_INPUT_INVALID')
          return unavailable('calculator_investment_scenario_outside_domain');
        if(execution.owner==='cash_schedule'&&error instanceof TypeError){
          if(error.message==='CALCULATOR_EVENT_OUTSIDE_PERIOD')return unavailable('calculator_cash_event_outside_period');
          if(error.message==='CALCULATOR_INPUT_INVALID')return unavailable('calculator_cash_period_invalid');
        }
        throw error;
      }
      if (native.kind !== execution.owner || native.input.kind !== execution.owner) throw new TypeError('ANALYZER_CALCULATOR_OWNER_MISMATCH');
      if (native.kind === 'loan' && native.unappliedPrepayments.length) return unavailable('calculator_unapplied_prepayment');
      const provenance = { basisDigest: plan.basisDigest, planDigest: plan.planDigest, registryHash: plan.registryHash,
        stepId, owner: execution.owner, variant: capability.variant, inputDigest, calculatorVersion: native.version,
        sourceReceipts: sources.map(source => recognitionDigest(source.receipt)) };
      for (const key of selected) {
        budget.tick();
        if (key === recognitionResultKey) {
          outputs[key] = { quality: 'exact', type: 'display_result', role: 'display', referenceEligible: false,
            value: wireValue(native, budget), provenance: { ...provenance, locator: 'native_result',
              ...(allowedFormula&&selected.has(recognitionSectionFormulaMoney)?{formulaMoneyReference:{version:formulaMoneyReferencePolicy,
                minor:exact?.unit==='money'?exact.value:null}}:{}) } };
          continue;
        }
        const pair = Object.entries(capability.outputs).find(([, output]) => output.wireKey === key);
        const descriptor = execution.outputs.find(output => output.key === key);
        const valueHere=release?.product.output===key?candidates?.[key]:undefined;
        const mapped=release?.product.output===key?(typeof valueHere==='string'&&/^(?:0|[1-9]\d{0,15})$/u.test(valueHere)&&
          BigInt(valueHere)<=1_000_000_000_000_000n&&!!pair&&financialMetric(native,pair[0],'money')===valueHere?{value:valueHere,locator:release.product.locator,unit:'RUB',encoding:'minor_integer_string',
          ...('staged' in release&&release.staged?{stagedExactManifest:release.manifest,stagedExactAuthority:release.authority}:{syntheticExactManifest:release.manifest,syntheticExactAuthority:release.authority})}:undefined):pair&&scalar(execution.owner,native,pair[0],pair[1],exact);
        if(allowedFormula&&key===recognitionSectionFormulaMoney&&(!mapped||mapped.value.startsWith('-'))){
          outputs[key]={quality:'unavailable',reason:'formula_not_nonnegative_ruble_amount'};
          continue;
        }
        if(allowedFormula&&(key===recognitionSectionFormulaMonthlyMoney||key===recognitionSectionFormulaPercent)&&!mapped){
          outputs[key]={quality:'unavailable',reason:'formula_not_exact_in_declared_dimension'};
          continue;
        }
        if(allowedFormula&&key===recognitionSectionFormulaMonths&&!mapped){
          outputs[key]={quality:'unavailable',reason:'formula_not_supported_whole_months'};
          continue;
        }
        if (!mapped || descriptor?.reference !== true || !descriptor.role || !descriptor.type ||
            descriptor.type !== pair?.[1].binding?.unit || descriptor.role !== pair[1].binding?.role) {
          // No other result in this step is certified independently of a missing selection.
          return unavailable('calculator_output_not_certified');
        }
        const { value, ...origin } = mapped;
        outputs[key] = { quality: 'exact', value, type: descriptor.type, role: descriptor.role,
          // A percentage of a sourced amount may inherit its cadence. Do not assign a downstream scalar until proved.
          referenceEligible: !(execution.owner==='loan'&&sources.length===0&&selected.size===1&&
            displayLoanScalar?.(stepId,key,plan))&&(execution.owner !== 'percentage' || sources.length === 0),
          provenance: { ...provenance, ...origin } };
      }
      return emit('ok');
    },
    async verifyResult(result, step, execution, plan) {
      const record = issued.get(plan)?.get(String(step.id));
      if (!record || record.inputDigest !== recognitionDigest(step) || result.executionKey !== execution.key ||
          !isDeepStrictEqual(record.receipt, result)) return false;
      checked.set(result, plan);
      return true;
    },
    async verifyOutput(fact, descriptor, result, execution, plan) {
      return checked.get(result) === plan && result.outputs[descriptor.key] === fact && fact.quality === 'exact' &&
        fact.type === descriptor.type && (descriptor.key === recognitionResultKey ? fact.role === 'display' && !fact.referenceEligible :
          descriptor.role === fact.role) && fact.provenance.owner === execution.owner && fact.provenance.basisDigest === plan.basisDigest;
    },
    verifyIndependentOutput: async () => false,
  };
}
