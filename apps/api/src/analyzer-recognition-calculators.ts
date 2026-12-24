import { isDeepStrictEqual } from 'node:util';
import { calculateFinancialWithNativeExactCandidates, calculateFinancial, calculateRelatedFinancial, calculatorRublesMinor, calculatorText, parseCalculatorInput, parseRelatedCalculatorInput } from '../../../packages/analyzer/src/calculators.ts';
import { validateHypotheticalTaxRules } from '../../../packages/analyzer/src/planning-calculators.ts';
import { calculateExpressionWithText, calculateExpressionForReferences, isExpressionMonthInput } from '../../../packages/analyzer/src/next/financial-expression.ts';
import { dateFact } from '../../../packages/finance-core/src/model.ts';
import { recognitionCalculatorDescriptors, recognitionExecutionKey } from './analyzer-recognition-catalogue.ts';
import { recognitionSlotLayout } from './analyzer-recognition-slots.ts';
import type { RegistrySlot } from './analyzer-recognition-slots.ts';
import { compileRecognitionSchema } from './analyzer-recognition-wire.ts';
import type { JsonObject, JsonValue } from './analyzer-recognition-wire.ts';
import type { RecognitionWorkBudget } from './analyzer-recognition-dependencies.ts';

type WorkBudget = RecognitionWorkBudget;
type Codec = (value: JsonValue, budget: WorkBudget) => JsonValue;
const scalarCodecs = new WeakMap<RegistrySlot, Codec>();
class InvalidInput extends TypeError {
  constructor() { super('ANALYZER_CALCULATOR_CODEC_INVALID'); }
}
const invalid = (): never => { throw new InvalidInput(); };
const whole = /^-?(?:0|[1-9][0-9]*)$(?![\s\S])/u;
const decimal = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*[1-9])?$(?![\s\S])/u;

function requiredObject(value: JsonValue): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return invalid();
  return value;
}

function minorToMajor(value: JsonValue): string {
  if (typeof value !== 'string' || value.length - (value.startsWith('-') ? 1 : 0) > 66 || value === '-0' || !whole.test(value)) return invalid();
  const minor = BigInt(value);
  const absolute = minor < 0n ? -minor : minor;
  const remainder = absolute % 100n;
  const fraction = remainder === 0n ? '' : '.' + remainder.toString().padStart(2, '0').replace(/0$/u, '');
  return (minor < 0n ? '-' : '') + (absolute / 100n).toString() + fraction;
}

function integer(value: JsonValue): number {
  if (typeof value !== 'string' || value === '-0' || value.length > 17 || !whole.test(value)) return invalid();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) return invalid();
  return parsed;
}

function decimalValue(value: JsonValue): string {
  if (typeof value !== 'string' || value === '-0' || !decimal.test(value) || value.replace(/[.-]/g, '').length > 64) return invalid();
  return value;
}

function scalarCodec(slot: RegistrySlot): Codec {
  const cached = scalarCodecs.get(slot);
  if (cached) return cached;
  if (!slot.runtimeType) throw new Error('ANALYZER_CALCULATOR_REGISTRY_INVALID');
  const validate = compileRecognitionSchema({ type: slot.runtimeType, ...slot.runtimeConstraints });
  let parse: (value: JsonValue) => JsonValue = value => value;
  if (slot.type === 'money') parse = minorToMajor;
  else if (slot.type === 'integer' || (slot.type === 'enum' && slot.runtimeType === 'integer')) parse = integer;
  else if (slot.type === 'percentage' || slot.type === 'dependent_decimal') parse = decimalValue;
  else if (slot.type === 'local_date') parse = value => {
    if (typeof value !== 'string' || value.startsWith('0000-')) return invalid();
    try { dateFact({ precision: 'day', date: value }); } catch { return invalid(); }
    return value;
  };
  const checked: Codec = (value, budget) => {
    budget.tick();
    const parsed = parse(value);
    if (!validate(parsed)) return invalid();
    return parsed;
  };
  scalarCodecs.set(slot, checked);
  return checked;
}

function makeCodec(slot: RegistrySlot): Codec {
  if (slot.anyOf) {
    const choices = slot.anyOf.map(makeCodec);
    return (value, budget) => {
      budget.tick();
      const matches: JsonValue[] = [];
      for (const choice of choices) {
        try { matches.push(choice(value, budget)); }
        catch (error) { if (!(error instanceof InvalidInput)) throw error; }
      }
      if (!matches.length || !matches.every(match => isDeepStrictEqual(match, matches[0]))) return invalid();
      return matches[0]!;
    };
  }
  if (slot.type === 'object') {
    const layout = recognitionSlotLayout(slot).map(({ members, ...group }) => ({
      ...group, members: members.map(({ name, schema }) => ({ name, decode: makeCodec(schema) })),
    }));
    const closedKeys = new Set(layout.map(row => row.key));
    return (value, budget) => {
      const record = requiredObject(value);
      const keys = Object.keys(record);
      budget.tick(keys.length + layout.length + 1);
      if (!keys.every(key => closedKeys.has(key))) return invalid();
      const entries: [string, JsonValue][] = [];
      for (const { key, required, indexed, members } of layout) {
        if (!Object.hasOwn(record, key)) {
          if (required) return invalid();
          continue;
        }
        const input = record[key]!;
        if (indexed) {
          if (!Array.isArray(input) || input.length !== members.length) return invalid();
          for (const [i, member] of members.entries()) entries.push([member.name, member.decode(input[i]!, budget)]);
        } else {
          const member = members[0]!;
          entries.push([member.name, member.decode(input, budget)]);
        }
      }
      return Object.fromEntries(entries);
    };
  }
  if (slot.type === 'list' && slot.items) {
    const decodeItem = makeCodec(slot.items);
    return (value, budget) => {
      budget.tick();
      if (!Array.isArray(value)) return invalid();
      const length = value.length;
      const min = slot.runtimeConstraints?.minItems, max = slot.runtimeConstraints?.maxItems;
      if ((typeof min === 'number' && length < min) || (typeof max === 'number' && length > max)) return invalid();
      return value.map(item => decodeItem(item, budget));
    };
  }
  return scalarCodec(slot);
}

const calculators = new Map(recognitionCalculatorDescriptors().map(([owner, leaf]) => {
  const key = recognitionExecutionKey(leaf.semanticDispatch);
  const variants = new Map(leaf.variants.map(variant => [
    variant.variant, { input: variant.input, decode: makeCodec(variant.input), validate: compileRecognitionSchema(variant.runtimeSchema),
      calculate: variant.dispatch === 'parseRelatedCalculatorInput' ? calculateRelatedFinancial : calculateFinancial },
  ]));
  if (variants.size !== leaf.variants.length) throw new Error('ANALYZER_CALCULATOR_DUPLICATE_VARIANT');
  return [key, { owner, variants }] as const;
}));
if (calculators.size !== recognitionCalculatorDescriptors().length) throw new Error('ANALYZER_CALCULATOR_DUPLICATE_SIGNATURE');

const boundedFeeExecutionKey='exec:compute:fee:fee_tariff_bounded';
export function registeredFeeCapAlternatives(execution:string,variant:string,path:readonly(string|number)[],choices:readonly RegistrySlot[]) {
 return execution===boundedFeeExecutionKey&&variant==='registered'&&path.length===1&&path[0]==='scenario.maximumFee'&&
   choices.length===2&&choices.every(x=>x.role===path[0])&&
   choices.some(x=>x.type==='money'&&x.unit==='RUB'&&x.cadence==='specified_by_slot')&&
   choices.some(x=>x.type==='enum'&&x.values?.length===1&&x.values[0]==='none');
}
const taxRulesExecutionKey='exec:compute:tax:tax_by_rules';
export const hasRecognitionDayBasisOwner=(execution:string)=>execution==='exec:compute:loan:missed_payment_budget'||
 execution==='exec:compute:savings_account:savings_rate_change';
export const recognitionYearDayBasis=(execution:string,variant:string,key:string,slot:RegistrySlot|undefined)=>
 hasRecognitionDayBasisOwner(execution)&&variant==='registered'&&key==='scenario.yearDays'&&
 slot?.role===key&&slot.type==='enum'&&slot.runtimeType==='integer'&&isDeepStrictEqual(slot.values,['365','366']);
/** These branches all select the single registered dependent_decimal slot.
 * Its actual dimension must additionally be proved by the variable's sibling. */
const formulaBranches={money:'explicit_ruble_formula_variable',months:'explicit_month_formula_variable',
 monthly_money:'explicit_monthly_ruble_formula_variable',percent:'explicit_percent_formula_variable'} as const;
export type RecognitionFormulaReferenceUnit=keyof typeof formulaBranches;
export const isRecognitionFormulaReferenceUnit=(x:unknown):x is RecognitionFormulaReferenceUnit=>
 typeof x==='string'&&Object.hasOwn(formulaBranches,x);
export const recognitionFormulaVariableBranch=(u:RecognitionFormulaReferenceUnit|undefined)=>u?formulaBranches[u]:undefined;
export function recognitionCalculatorSlot(executionKey: string, variantId: string, path: readonly (string | number)[], budget: WorkBudget,
  literalBranch?: 'explicit_savings_tier'|'explicit_fee_cap_rubles'|'explicit_tax_cap_rubles'|'explicit_year_day_basis'|'explicit_named_graph_enum'|typeof formulaBranches[RecognitionFormulaReferenceUnit]) {
  const variant = calculators.get(executionKey)?.variants.get(variantId);
  if (!variant) return undefined;
  function lookup(slot: RegistrySlot, i: number): RegistrySlot[] {
    budget.tick();
    if (slot.anyOf) return slot.anyOf.flatMap(branch => lookup(branch, i));
    if (i === path.length) return [slot];
    if (slot.type === 'list' && slot.items && Number.isSafeInteger(path[i]) && Number(path[i]) >= 0) return lookup(slot.items, i + 1);
    if (slot.type !== 'object') return [];
    const row = recognitionSlotLayout(slot).find(row => row.key === path[i]);
    if (!row) return [];
    if (!row.indexed) return lookup(row.members[0]!.schema, i + 1);
    const member = row.members.find(member => member.index === path[i + 1]);
    return member ? lookup(member.schema, i + 2) : [];
  }
  const choices = lookup(variant.input, 0);
  // A full numeric RUB occurrence cannot mean the independently written
  // open-end marker. Never narrow another union or allow a Ref to pick it.
  if(literalBranch==='explicit_savings_tier'){
    if(executionKey!=='exec:compute:savings_account:savings_account_contract'||variantId!=='direct'||path.length!==3||path[0]!=='savings_account.rateSchedule'||
      typeof path[1]!=='number'||!Number.isInteger(path[1])||path[1]<0||path[1]>=120||
      (path[2]!=='savings_account.rateSchedule.limit'&&path[2]!=='savings_account.rateSchedule.excessRate')||choices.length!==2||
      !choices.some(s=>s.type==='explicit_null'&&s.role===path[2]))return undefined;
    const slot=choices.find(s=>s.role===path[2]&&(path[2]==='savings_account.rateSchedule.limit'?s.type==='money'&&s.unit==='RUB':
      s.type==='percentage'&&s.unit==='percent_per_year'&&s.cadence==='year'));if(!slot)return undefined;
    return {slot,decode(value:JsonValue){return scalarCodec(slot)(value,budget);}};
  }
  const explicitTaxCap=literalBranch==='explicit_tax_cap_rubles'&&executionKey===taxRulesExecutionKey&&variantId==='registered'&&
    path.length===3&&path[0]==='tax.bands'&&typeof path[1]==='number'&&Number.isInteger(path[1])&&path[1]>=0&&path[1]<20&&path[2]==='tax.bands.upTo';
  const explicitFeeCap=literalBranch==='explicit_fee_cap_rubles'&&registeredFeeCapAlternatives(executionKey,variantId,path,choices);
  if(literalBranch==='explicit_fee_cap_rubles'&&!explicitFeeCap)return undefined;
  const candidates=explicitFeeCap?choices.filter(s=>s.type==='money'):explicitTaxCap&&choices.length===2&&
    choices.filter(s=>s.type==='explicit_null'&&s.role===path[2]).length===1?
    choices.filter(s=>s.type==='money'&&s.unit==='RUB'&&s.role===path[2]):choices;
  const slot = candidates[0];
  if(literalBranch==='explicit_named_graph_enum'){
    if(variantId!=='registered'||path.length!==1||typeof path[0]!=='string'||!slot||candidates.length!==1||
       slot.role!==path[0]||slot.type!=='enum'||slot.runtimeType!=='string'||!slot.values?.length||
       !slot.values.every(v=>typeof v==='string'&&v.length>0)||new Set(slot.values).size!==slot.values.length||
       !isDeepStrictEqual(slot.values,slot.runtimeConstraints?.enum))return undefined;
    return {slot,decode(value:JsonValue){return scalarCodec(slot)(value,budget);}};
  }
  if(literalBranch==='explicit_year_day_basis'){
    if(!slot||path.length!==1||candidates.length!==1||!recognitionYearDayBasis(executionKey,variantId,String(path[0]),slot))return undefined;
    return {slot,decode(value:JsonValue){return scalarCodec(slot)(value,budget);}};
  }
  if(literalBranch&&literalBranch!=='explicit_tax_cap_rubles'&&literalBranch!=='explicit_fee_cap_rubles'){
    if(variantId!=='registered'||executionKey!=='exec:compute:financial_concept:financial_expression'||path.length!==3||
      path[0]!=='formula.variables'||!Number.isSafeInteger(path[1])||Number(path[1])<0||Number(path[1])>=16||
      path[2]!=='formula.variables.value'||slot?.type!=='dependent_decimal'||slot.role!==path[2]||
      slot.unitFromSibling!=='formula.variables.unit'||candidates.length!==1)return undefined;
    return {slot,decode(value:JsonValue){
      // Minor RUB and basis points both scale by 100 exactly to a native
      // variable (rubles or percentage points). These units never interchange.
      if(literalBranch!=='explicit_month_formula_variable')return scalarCodec(slot)(minorToMajor(value),budget);
      if(!isExpressionMonthInput(value))return invalid();
      return scalarCodec(slot)(value,budget);
    }};
  }
  if (!slot || !candidates.every(candidate => isDeepStrictEqual(candidate, slot)) ||
      !['money', 'percentage', 'integer'].includes(slot.type ?? '')) return undefined;
  return { slot, decode(value: JsonValue) { return scalarCodec(slot)(value, budget); } };
}

function decodeRecognitionCalculator(
  executionKey: string,
  variantId: string,
  parameters: JsonObject,
  budget: WorkBudget,
) {
  const entry = calculators.get(executionKey), variant = entry?.variants.get(variantId);
  if (!entry || !variant) throw new TypeError('ANALYZER_CALCULATOR_UNREGISTERED');
  const raw = { kind: entry.owner, ...requiredObject(variant.decode(parameters, budget)) };
  if (!variant.validate(raw)) return invalid();
  return {owner:entry.owner,variant,raw};
}
// Verify the closed native runtime input and the same financial coverage
// requirements as execution, without calculating or releasing any tax.
export function validateRecognitionHypotheticalTaxInputs(parameters:JsonObject,budget:WorkBudget){
 const {raw}=decodeRecognitionCalculator(taxRulesExecutionKey,'registered',parameters,budget);
 validateHypotheticalTaxRules(raw,calculatorRublesMinor);
}

/** C04 input validation only. The registered codec and native input validator
 * reject invalid financial conditions; neither result nor a Plan is created. */
export function readRecognitionStandaloneCalculatorInput(executionKey:string,variantId:string,parameters:JsonObject,budget:WorkBudget) {
  const decoded=decodeRecognitionCalculator(executionKey,variantId,parameters,budget);
  if(decoded.variant.calculate===calculateRelatedFinancial){
    if(!(decoded.owner==='deposit'&&variantId==='related_deposit_rate_changes'&&Object.hasOwn(decoded.raw,'rateChanges')||
         decoded.owner==='investment_change'&&variantId==='related_investment_trajectory'&&Object.hasOwn(decoded.raw,'trajectory')))return invalid();
    return parseRelatedCalculatorInput(decoded.raw);
  }
  if(decoded.variant.calculate!==calculateFinancial)return invalid();
  return parseCalculatorInput(decoded.raw);
}

export function validateRecognitionStandaloneCalculatorInput(executionKey:string,variantId:string,parameters:JsonObject,budget:WorkBudget) {
  readRecognitionStandaloneCalculatorInput(executionKey,variantId,parameters,budget);
}

/** Call on a C04-verified leaf after exact typed reference materialization. */
export function invokeRecognitionCalculator(executionKey:string,variantId:string,parameters:JsonObject,budget:WorkBudget){
  const decoded=decodeRecognitionCalculator(executionKey,variantId,parameters,budget);
  // A legal wire shape is never a substitute for native financial validity.
  return decoded.variant.calculate(decoded.raw);
}
/** Graph facts and the visible result must come from the same native run. */
export function invokeRecognitionCalculatorForReferences(executionKey:string,variantId:string,parameters:JsonObject,budget:WorkBudget){
  const decoded=decodeRecognitionCalculator(executionKey,variantId,parameters,budget);
  if(decoded.owner==='financial_expression')return calculateExpressionForReferences(decoded.raw);
  return {result:decoded.variant.calculate(decoded.raw),exact:null};
}
// Returns arithmetic observations, never a C09 release grant.
export function invokeRecognitionExactObservation(execution:string,variant:string,input:JsonObject,b:WorkBudget){
 const d=decodeRecognitionCalculator(execution,variant,input,b);if(variant!=='registered'||d.variant.calculate!==calculateFinancial)return invalid();
 return calculateFinancialWithNativeExactCandidates(d.raw);
}
/** Native presentation of verified display-only results. When the legacy
 * formatter needs the exact rational value, retain that value through the
 * original run rather than evaluating an arbitrary expression again. */
export function invokeRecognitionCalculatorDisplay(executionKey:string,variantId:string,parameters:JsonObject,budget:WorkBudget){
  const decoded=decodeRecognitionCalculator(executionKey,variantId,parameters,budget);
  if(decoded.owner==='financial_expression')return calculateExpressionWithText(decoded.raw);
  const result=decoded.variant.calculate(decoded.raw);
  return {result,text:calculatorText(result)};
}
