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
 if(p.kind==='missing')return null;
 if(p.kind==='allocation')return {kind:'salary_allocation',monthlyIncomeRubles:decimal(p.income),monthlyExpensesRubles:decimal(p.essential),reserveTargetRubles:decimal(p.reserve),goalTargetRubles:decimal(p.goal),leisureRubles:decimal(p.leisure)};
 const common={formulaName:p.name,formulaOperation:p.operation};
 return p.unit==='money'?{kind:'custom_formula_money',...common,operandARubles:decimal(p.a),operandBRubles:decimal(p.b)}:{kind:'custom_formula_count',...common,operandACount:Number(p.a),operandBCount:Number(p.b)};
}
export function explicitFormulaOperation(q:string){
 const t=foldSource(q).replace(/[.!?]+$/u,'').replace(/^(?:(?:а )?(?:если|теперь)|измени|исправь|поменяй|замени)\s+/u,'').replace(/^формула\s*[:=]?\s*/u,'').replace(/\s+/gu,'').replaceAll('−','-').replaceAll('×','*');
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


/** Fully consumed labelled partial input. This never supplies a default
 * target, amount, unit or formula. Alternative allocation priorities and
 * arbitrary expressions stay outside the local grammar. */
export function partialExplicitDecisionInput(question:string):{kind:ExplicitCalculatorInput['kind'];values:Record<string,unknown>}|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 if(q.length>1000)return null;
 const allocation=/^(?:распредели зарплату|распредели доход|как поделить зарплату|как распределить доход)\s*:\s*(.+)$/u.exec(q);
 if(allocation){
  const values:Record<string,unknown>={},roles:Record<string,string>={'чистый доход':'monthlyIncomeRubles','доход':'monthlyIncomeRubles','зарплата':'monthlyIncomeRubles','обязательные расходы':'monthlyExpensesRubles','резерв':'reserveTargetRubles','взнос в резерв':'reserveTargetRubles','цель':'goalTargetRubles','взнос на цель':'goalTargetRubles','отдых':'leisureRubles','на отдых':'leisureRubles'};
  for(const clause of allocation[1]!.split(/\s*(?:;|,\s+)\s*/u)){
   const label=Object.keys(roles).sort((a,b)=>b.length-a.length).find(k=>clause.startsWith(k+' ')||clause.startsWith(k+':')||clause.startsWith(k+'='));
   if(!label)return null;
   const field=roles[label]!,literal=clause.slice(label.length).replace(/^\s*[:=]?\s*/u,'').replace(/ в месяц$/u,'');
   if(Object.hasOwn(values,field))return null;
   if(/^(?:не знаю|неизвестно|уточню)$/u.test(literal)){values[field]=undefined;continue;}
   if(!/(?:руб(?:лей|ля|ль)?\.?|₽)$/u.test(literal))return null;
   try{const n=minor(literal);if(n<0n)return null;values[field]=decimal(n);}catch{return null;}
  }
  return {kind:'salary_allocation',values:Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))};
 }
 const header=/^(?:объясни и посчитай|объясни и рассчитай|что означает и чему равен) (?:мой )?(?:коэффициент|показатель) "([^"\r\n]{1,120})"[:;]\s*(.+)$/u.exec(q);
 if(!header)return null;
 const values:Record<string,unknown>={formulaName:header[1]!};let unit:'money'|'count'|null=null;
 for(const clause of header[2]!.split(/\s*(?:;|,\s+)\s*/u)){
  if(/^формула\s/u.test(clause)){
   if(Object.hasOwn(values,'formulaOperation'))return null;
   const op=explicitFormulaOperation(clause);if(!op)return null;values.formulaOperation=op;continue;
  }
  const m=/^([ab])\s*=\s*(.+)$/u.exec(clause);if(!m)return null;
  const key=m[1]==='a'?'operandA':'operandB';
  if(Object.keys(values).some(k=>k.startsWith(key)))return null;
  const literal=m[2]!;
  if(/^(?:не знаю|неизвестно|уточню)$/u.test(literal)){values[key+'Unknown']=undefined;continue;}
  const moneyUnit=/(?:руб(?:лей|ля|ль)?\.?|₽)$/u.test(literal),countUnit=/^(\d{1,10})\s*(?:операци(?:й|я|и)|шт\.?)$/u.exec(literal);
  if(!moneyUnit&&!countUnit)return null;
  const next=moneyUnit?'money':'count';if(unit&&unit!==next)return null;unit=next;
  try{const n=moneyUnit?minor(literal):BigInt(countUnit![1]!);if(!moneyUnit&&n>1000000000n)return null;values[key+(moneyUnit?'Rubles':'Count')]=moneyUnit?decimal(n):Number(n);}catch{return null;}
 }
 if(!unit)return null; // No explicit operand unit: never choose money by default.
 return {kind:unit==='money'?'custom_formula_money':'custom_formula_count',values:Object.fromEntries(Object.entries(values).filter(([,v])=>v!==undefined))};
}
