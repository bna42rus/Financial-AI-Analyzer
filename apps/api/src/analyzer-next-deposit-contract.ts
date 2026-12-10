/** Versioned model extension; both profiles enter the same compiler.
 * Existing historical schemas are reconstructed before this extension. */
import {depositContractIntentSchema} from '../../../packages/analyzer/src/next/intent.ts';
import {isDepositContractKind} from '../../../packages/analyzer/src/deposit-contract-calculator.ts';
import {depositContractFactKeys} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {explicitNewTaskBody} from '../../../packages/analyzer/src/next/independent-composition.ts';
import type {ProviderInput} from '../../../packages/analyzer/src/next/workflow.ts';
import type {CompletionInput} from './assistant-workflow.ts';
export function depositContractUnderstanding(call:CompletionInput,input:ProviderInput):CompletionInput{
 const q=foldSource(input.question),pending=input.context.pending,active=input.context.tasks.find(t=>t.handle===input.context.active);
 const saved=pending?.calculator??(active?.kind==='calculation'?active.calculator:undefined);
 const kinds=new Set<string>();
 if(pending&&!explicitNewTaskBody(input.question)){
  if(!isDepositContractKind(saved))return call;kinds.add(saved);
 }else{
  if(isDepositContractKind(saved)&&explicitNewTaskBody(input.question)===null)kinds.add(saved);
  // A new task with changing rates/dates or a nonstandard closure belongs
  // to the contract engine, not the equal-month single-rate approximation.
  if(/вклад/u.test(q)&&/досроч|закры|расторг|забра\p{L}* раньше/u.test(q)){
   kinds.add('deposit_contract_daily');kinds.add('deposit_contract_monthly');
  }
 }
 if(!kinds.size)return call;
 const schema=structuredClone(call.schema) as any,actions=schema.anyOf?.[0]?.properties?.intent?.anyOf;
 if(!Array.isArray(actions))return call;
 const extension=structuredClone(depositContractIntentSchema) as any;
 extension.properties.parameters.anyOf=extension.properties.parameters.anyOf.filter((b:any)=>kinds.has(b.properties.calculator.enum[0]));
 const branches=extension.properties.parameters.anyOf;
 const action=(a:any)=>a.properties?.action?.enum?.[0];
 const add=(list:any[])=>{
  const calculate=list.find(a=>action(a)==='calculate');
  if(Array.isArray(calculate?.properties?.parameters?.anyOf))calculate.properties.parameters.anyOf.push(...branches.filter((b:any)=>!calculate.properties.parameters.anyOf.some((c:any)=>c.properties?.calculator?.enum?.[0]===b.properties.calculator.enum[0])).map((b:any)=>structuredClone(b)));
  else list.push(structuredClone(extension));
 };
 const step=actions.find(a=>action(a)==='report')?.properties?.parameters?.properties?.steps?.items?.properties;
 if(Array.isArray(step?.intent?.anyOf)){
  add(step.intent.anyOf);const facts=step.bindings?.items?.properties?.fact;
  if(Array.isArray(facts?.enum))facts.enum=[...new Set([...facts.enum,...depositContractFactKeys])];
 }
 // A report-only contract must not gain an unrelated top-level calculation.
 if(!actions.some(a=>action(a)==='report')||actions.some(a=>action(a)==='calculate')||pending?.kind==='calculation')add(actions);
 return {...call,schema,prompt:call.prompt+'\nДосрочное закрытие с меняющимися ставками/движениями: deposit_contract_daily для фактических дат, deposit_contract_monthly для явно заданной модели равных месяцев. Не заменяй дневной договор месячным. principalRubles; openingDate/maturityDate/closingDate ISO либо months/elapsedMonths; capitalizationType=none/daily/monthly (для месячной модели none/monthly); dayBasis=act365/actact; accrualRounding=daily/at_credit; rateSchedule — явные события date/month и annualRatePercent, включая начальную ставку; contributionSchedule/withdrawalSchedule — явные события date/month и amountRubles либо явно отсутствующие движения []; closePolicy=preserve/recalculate; при recalculate нужны closeRatePercent и closeCapitalization; paidInterestRubles, feesRubles, taxRubles только явно заданные суммы (ноль при явном отсутствии). Цитата каждого события содержит его дату/месяц и сумму/ставку; отдельные события отделены точкой с запятой, слешем или запятой. Не угадывай календарь, графики, способ округления, нули и правила банка. При неизвестных существенных полях оставь их незаполненными — сервер спросит. При продолжении меняй только явно названные поля. Не теряй другие финансовые задачи. Результат к выплате — ending, начисленные по закрытию проценты — interest, внесённая сумма — contributed, указанный налог — tax; это не подтверждённый банковский остаток.'};
}
