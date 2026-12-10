/** Typed pure calculators for explicit allocation and user-defined arithmetic.
 * No expression interpreter; all operators, units and numerical bounds are closed. */
import {assertClosedSchema} from '../closed-schema.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {sanitizeText} from '../../../privacy/src/text.ts';
import {allocationValues,evaluateExplicitFinancialDecision} from './explicit-financial-decisions.ts';
import type {ExplicitDecisionInput} from './explicit-financial-decisions.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';
const en=(v:readonly string[])=>({type:'string',enum:v});
const closed=(kind:string,fields:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties:{kind:en([kind]),...fields},required:['kind',...Object.keys(fields)]});
const money={type:'string',minLength:1,maxLength:40,pattern:'^(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const signed={...money,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,2})?$'};
const count={type:'integer',minimum:0,maximum:1000000000};
const formula={formulaName:{type:'string',minLength:1,maxLength:120},formulaOperation:en(['ratio','percent','sum','difference'])};
export const explicitDecisionSchemas=[
 closed('salary_allocation',{monthlyIncomeRubles:money,monthlyExpensesRubles:money,reserveTargetRubles:money,goalTargetRubles:money,leisureRubles:money}),
 closed('custom_formula_money',{...formula,operandARubles:signed,operandBRubles:signed}),
 closed('custom_formula_count',{...formula,operandACount:count,operandBCount:count}),
];
type Formula={formulaName:string;formulaOperation:'ratio'|'percent'|'sum'|'difference'};
export type ExplicitCalculatorInput=
 |{kind:'salary_allocation';monthlyIncomeRubles:string;monthlyExpensesRubles:string;reserveTargetRubles:string;goalTargetRubles:string;leisureRubles:string}
 |(Formula&{kind:'custom_formula_money';operandARubles:string;operandBRubles:string})
 |(Formula&{kind:'custom_formula_count';operandACount:number;operandBCount:number});
export const isExplicitDecisionKind=(kind:unknown)=>kind==='salary_allocation'||kind==='custom_formula_money'||kind==='custom_formula_count';
const fail=():never=>{throw new TypeError('CALCULATOR_INPUT_INVALID');};
const cap=1_000_000_000_000_000n;
const minor=(v:string)=>{const n=BigInt(parseMoneyLiteral(v));if(n>cap||n< -cap)return fail();return n;};
export const explicitDecisionLabels:Readonly<Record<string,string>>={monthlyIncomeRubles:'чистый ежемесячный доход',monthlyExpensesRubles:'обязательные расходы',reserveTargetRubles:'желаемый взнос в резерв',goalTargetRubles:'желаемый взнос на цель',leisureRubles:'желаемая сумма на отдых',formulaName:'название показателя',formulaOperation:'формула A / B, A / B * 100%, A + B или A − B',operandARubles:'A в рублях',operandBRubles:'B в рублях',operandACount:'A — количество операций',operandBCount:'B — количество операций'};
function original(input:ExplicitCalculatorInput):Exclude<ExplicitDecisionInput,{kind:'missing'}>{
 if(input.kind==='salary_allocation')return {kind:'allocation',income:minor(input.monthlyIncomeRubles),essential:minor(input.monthlyExpensesRubles),reserve:minor(input.reserveTargetRubles),goal:minor(input.goalTargetRubles),leisure:minor(input.leisureRubles)};
 return {kind:'formula',name:input.formulaName,operation:input.formulaOperation,unit:input.kind==='custom_formula_money'?'money':'count',a:input.kind==='custom_formula_money'?minor(input.operandARubles):BigInt(input.operandACount),b:input.kind==='custom_formula_money'?minor(input.operandBRubles):BigInt(input.operandBCount)};
}
export function parseExplicitDecision(raw:unknown):ExplicitCalculatorInput{
 assertClosedSchema(raw,{anyOf:explicitDecisionSchemas});
 const input=structuredClone(raw) as ExplicitCalculatorInput,p=original(input);
 if(p.kind==='formula'){
  if(!p.name.trim()||sanitizeText(p.name)!==p.name) return fail();
  if((p.operation==='ratio'||p.operation==='percent')&&p.b===0n)throw new TypeError('CUSTOM_FORMULA_ZERO_DENOMINATOR');
 }
 return input;
}
const signedRound=(a:bigint,b:bigint)=>{const negative=(a<0n)!==(b<0n),x=a<0n?-a:a,y=b<0n?-b:b;const n=(2n*x+y)/(2n*y);return negative?-n:n;};
export function calculateExplicitDecision(raw:unknown):ScenarioResult{
 const input=parseExplicitDecision(raw),p=original(input),metrics:ScenarioResult['metrics']=[];
 const add=(metricId:string,label:string,n:bigint,unit:'money'|'count'|'percent'='money')=>metrics.push({metricId,label,value:n.toString(),unit});
 if(p.kind==='allocation'){
  const {available,r,g,l,left,deficit}=allocationValues(p);
  add('monthly_income','Чистый доход за месяц',p.income);add('monthly_expenses','Обязательные расходы за месяц',p.essential);
  add('available','После обязательств доступно за месяц',available);add('reserve','В резерв за месяц',r);add('goal','На цель за месяц',g);add('leisure','На отдых за месяц',l);add('remaining','Нераспределено за месяц',left);add('deficit','Дефицит обязательств за месяц',deficit);
  add('reserve_shortfall','Не хватает до взноса в резерв',p.reserve-r);add('goal_shortfall','Не хватает до взноса на цель',p.goal-g);add('leisure_shortfall','Не хватает до суммы на отдых',p.leisure-l);
  return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Распределение ежемесячного дохода',metrics,rows:[],assumptions:['Приоритет сценария: обязательства → резерв → цель → отдых. Это заданная модель распределения, а не универсальная рекомендация. Нераспределённая сумма — не банковский остаток.']};
 }
 if(p.operation==='ratio'||p.operation==='percent'){
  // Ratio to four decimals is represented as an equivalent percent to two
  // decimals; never present the scaled integer as a count or money.
  add('formula_percentage','Отношение A к B в процентах',signedRound(p.a*10000n,p.b),'percent');
 }else{
  const result=p.operation==='sum'?p.a+p.b:p.a-p.b;
  add(p.unit==='money'?'formula_money':'formula_count','Результат пользовательской формулы',result,p.unit);
 }
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Пользовательский показатель «'+p.name+'»',metrics,rows:[],assumptions:['Только заданное определение; одинаковые единицы A и B. Отношение безразмерно; в таблице его эквивалент в процентах. Не утверждает стандартный финансовый смысл и не исполняет произвольный код.']};
}
export function explicitDecisionResultText(result:ScenarioResult){
 const input=result.input;
 if(input.kind!=='salary_allocation'&&input.kind!=='custom_formula_money'&&input.kind!=='custom_formula_count')return fail();
 return evaluateExplicitFinancialDecision(original(input)).text;
}
const decimal=(n:bigint)=>{const a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString()+'.'+(a%100n).toString().padStart(2,'0');};
export function literalExplicitDecisionInput(p:ExplicitDecisionInput):ExplicitCalculatorInput|null{
 if(p.kind==='missing'||p.kind==='formula'&&(p.operation==='ratio'||p.operation==='percent')&&p.b===0n)return null;
 if(p.kind==='allocation')return {kind:'salary_allocation',monthlyIncomeRubles:decimal(p.income),monthlyExpensesRubles:decimal(p.essential),reserveTargetRubles:decimal(p.reserve),goalTargetRubles:decimal(p.goal),leisureRubles:decimal(p.leisure)};
 const common={formulaName:p.name,formulaOperation:p.operation};
 return p.unit==='money'?{kind:'custom_formula_money',...common,operandARubles:decimal(p.a),operandBRubles:decimal(p.b)}:{kind:'custom_formula_count',...common,operandACount:Number(p.a),operandBCount:Number(p.b)};
}
export function explicitFormulaOperation(q:string){
 const t=foldSource(q).replace(/^формула\s*/u,'').replace(/\s+/gu,'').replaceAll('−','-').replaceAll('×','*');
 return t==='a/b'?'ratio':t==='a/b*100%'?'percent':t==='a+b'?'sum':t==='a-b'?'difference':null;
}
/** Literal proof for semantic edits. Role-sensitive interpretation remains
 * reviewed separately; numeric proof rejects invented/changed values. */
export function verifyExplicitDecisionEdit(field:string,value:unknown,quote:string){
 const bad=():never=>{throw new TypeError('TASK_EVIDENCE_MISSING');};
 const q=foldSource(quote).replace(/[.!?]+$/u,'');
 if(field==='formulaName'){
  if(typeof value!=='string'||!sourceOccurrences('"'+value+'"',q).length&&!sourceOccurrences(value,q).length)return bad();return;
 }
 if(field==='formulaOperation'){if(explicitFormulaOperation(q)!==value)return bad();return;}
 if(field.endsWith('Count')){
  if(typeof value!=='number'||![...q.matchAll(/(?<![\d.,-])(\d{1,10})\s*(?:операци(?:й|я|и)|шт\.?)(?!\p{L})/gu)].some(m=>Number(m[1])===value))return bad();return;
 }
 if(!field.endsWith('Rubles')||typeof value!=='string')return bad();
 const candidates=q.match(/(?<![\d.,-])[+-]?(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d{1,2})?\s*(?:(?:тыс(?:яч[а-я]*)?|млн|миллион[а-я]*)\.?\s*)?(?:руб(?:ль|ля|лей)?\.?|₽|р\.)(?!\p{L})/gu)??[];
 if(!candidates.some(s=>{try{return minor(s)===minor(value);}catch{return false;}})){
  // A completely consumed bare scalar may answer an explicit typed role.
  if(!/^[+-]?\d+(?:[.,]\d{1,2})?$/u.test(q)||minor(q)!==minor(value))return bad();
 }
}
