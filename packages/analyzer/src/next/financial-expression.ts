/** Bounded mathematical grammar. No eval, user code, network, arbitrary
 * identifiers, functions or inferred financial quantities. Decimal inputs
 * and intermediate calculations use reduced rational BigInts. */
import {assertClosedSchema} from '../closed-schema.ts';
import {foldSource,sourceOccurrences} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {sanitizeText} from '../../../privacy/src/text.ts';
import type {ScenarioResult} from '../scenario-calculators.ts';

export const expressionUnits=['money','monthly_money','months','count','number','percent'] as const;
type Unit=typeof expressionUnits[number];
export type FormulaVariable={key:string;label:string;unit:Unit;value?:string};
export type ExpressionInput={kind:'financial_expression';formulaName:string;formulaExpression:string;formulaVariables:FormulaVariable[];formulaOutput?:'number'|'percent'};
const en=(v:readonly string[])=>({type:'string',enum:v});
const variableSchema={type:'object',additionalProperties:false,properties:{key:{type:'string',pattern:'^[a-z]$'},label:{type:'string',minLength:1,maxLength:120},unit:en(expressionUnits),value:{type:'string',minLength:1,maxLength:32,pattern:'^-?(0|[1-9][0-9]*)([.,][0-9]{1,6})?$'}},required:['key','label','unit']};
export const expressionSchema={type:'object',additionalProperties:false,properties:{kind:en(['financial_expression']),formulaName:{type:'string',minLength:1,maxLength:120},formulaExpression:{type:'string',minLength:1,maxLength:240},formulaVariables:{type:'array',minItems:1,maxItems:16,items:variableSchema},formulaOutput:en(['number','percent'])},required:['kind','formulaName','formulaExpression','formulaVariables']};
export const expressionLabels:Record<string,string>={formulaName:'название показателя',formulaExpression:'математическая формула',formulaVariables:'значения и единицы переменных',formulaOutput:'формат безразмерного результата'};
type Dim=[number,number,number]; // money, time in months, operation count
type Rat={n:bigint;d:bigint;dim:Dim};
const dims:Record<Unit,Dim>={money:[1,0,0],monthly_money:[1,-1,0],months:[0,1,0],count:[0,0,1],number:[0,0,0],percent:[0,0,0]};
const magnitude=10n**60n;
const variableMagnitude=10n**24n;
const bad=(code='CALCULATOR_INPUT_INVALID'):never=>{throw new TypeError(code);};
const abs=(n:bigint)=>n<0n?-n:n;
const moneyDisplay=(n:bigint)=>{const a=abs(n);return (n<0n?'−':'')+(a/100n).toLocaleString('ru-RU')+','+(a%100n).toString().padStart(2,'0')+' ₽';};
const gcd=(a:bigint,b:bigint):bigint=>{a=abs(a);b=abs(b);while(b){const c=a%b;a=b;b=c;}return a||1n;};
const equalDim=(a:Dim,b:Dim)=>a.every((v,i)=>v===b[i]);
function rat(n:bigint,d:bigint,dim:Dim):Rat{
 if(!d)return bad('CUSTOM_FORMULA_ZERO_DENOMINATOR');
 if(d<0n){n=-n;d=-d;}const g=gcd(n,d);n/=g;d/=g;
 if(abs(n)>magnitude||d>magnitude||dim.some(x=>Math.abs(x)>4))bad();
 return {n,d,dim};
}
function numeric(raw:string,unit:Unit='number'):Rat{
 const s=raw.replace(',','.');if(!/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/u.test(s))bad();
 const [whole,fraction='']=s.replace(/^-/u,'').split('.'),n=BigInt(whole!+fraction)*(s.startsWith('-')?-1n:1n),d=10n**BigInt(fraction.length);
 if(abs(n)>variableMagnitude||unit==='count'&&fraction&&BigInt(fraction)!==0n||['count','months'].includes(unit)&&n<0n||['money','monthly_money'].includes(unit)&&fraction.length>2)bad();
 return rat(n,d*(unit==='percent'?100n:1n),dims[unit]);
}
export function isExpressionMonthInput(value:unknown):value is string{
 return typeof value==='string'&&value.length<=25&&/^(?:0|[1-9][0-9]*)$(?![\s\S])/u.test(value)&&BigInt(value)<=variableMagnitude;
}
type CompareOp='<'|'<='|'>'|'>='|'=='|'!=';
type Node={kind:'number';value:string;percent:boolean}|{kind:'variable';key:string}|{kind:'negate';child:Node}|{kind:'absolute';child:Node}|{kind:'binary';op:'+'|'-'|'*'|'/'|'min'|'max'|'^';left:Node;right:Node}|{kind:'conditional';op:CompareOp;left:Node;right:Node;yes:Node;no:Node};
function operatorSpelling(s:string){return s.toLowerCase().replaceAll('−','-').replaceAll('×','*').replaceAll('÷','/').replaceAll('≤','<=').replaceAll('≥','>=').replaceAll('≠','!=');}
function parse(raw:string):{tree:Node;keys:Set<string>;canonical:string}{
 if(typeof raw!=='string'||raw.length>240)bad();
 // Preserve token boundaries before normalizing presentation whitespace:
 // 1 2, 1 .25, m in(…) and < = are not invariant spellings.
 const q=operatorSpelling(raw),tokens=q.match(/min|max|abs|if|<=|>=|==|!=|[a-z]|\d+(?:\.\d{1,6})?|[<>()+*/%,^\-]/gu)??[];
 const canonical=tokens.join('');
 if(canonical!==q.replace(/\s+/gu,'')||tokens.length>128||!tokens.length)bad();
 let i=0,depth=0,nodes=0;const keys=new Set<string>();
 const consume=(token:string)=>{if(tokens[i]!==token)bad();i++;};
 const node=(n:Node)=>{if(++nodes>64)bad();return n;};
 function atom():Node{
  if(++depth>16)bad();const t=tokens[i++];let result:Node;
  if(t==='('){result=sum();consume(')');}
  else if(t==='abs'){consume('(');result=node({kind:'absolute',child:sum()});consume(')');}
  else if(t==='if'){
   consume('(');const left=sum(),op=tokens[i++] as CompareOp;
   if(!['<','<=','>','>=','==','!='].includes(op))return bad();
   const right=sum();consume(',');const yes=sum();consume(',');const no=sum();consume(')');
   result=node({kind:'conditional',op,left,right,yes,no});
  }
  else if(t==='min'||t==='max'){consume('(');const left=sum();consume(',');const right=sum();consume(')');result=node({kind:'binary',op:t,left,right});}
  else if(t&&/^[a-z]$/u.test(t)){keys.add(t);result=node({kind:'variable',key:t});}
  else if(t&&/^\d/u.test(t)){const percent=tokens[i]==='%';if(percent)i++;result=node({kind:'number',value:t,percent});}
  else return bad();
  depth--;return result;
 }
 // Powers are right-associative and bind more tightly than unary minus.
 function unary():Node{
  if(tokens[i]==='-'){i++;if(++depth>16)bad();const child=unary();depth--;return node({kind:'negate',child});}
  const left=atom();if(tokens[i]!=='^')return left;i++;
  if(++depth>16)bad();const right=unary();depth--;return node({kind:'binary',op:'^',left,right});
 }
 function product():Node{let a=unary();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++] as '*'|'/';a=node({kind:'binary',op,left:a,right:unary()});}return a;}
 function sum():Node{let a=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++] as '+'|'-';a=node({kind:'binary',op,left:a,right:product()});}return a;}
 const tree=sum();if(i!==tokens.length||!keys.size)bad();return {tree,keys,canonical};
}
const scalarDim:Dim=[0,0,0];
function integerPower(r:Rat){if(!equalDim(r.dim,scalarDim)||r.n%r.d!==0n||abs(r.n/r.d)>60n)bad();return r.n/r.d;}
function exponentDimensions(base:Dim,k:bigint):Dim{const d=base.map(x=>x*Number(k)) as Dim;if(d.some(x=>Math.abs(x)>4))bad();return d;}
/** Validate both branches dimensionally, but evaluate only the chosen one.
 * This allows a formula to explicitly guard an otherwise zero divisor. */
function dimensions(node:Node,variables:ReadonlyMap<string,Dim>):Dim{
 if(node.kind==='number')return scalarDim;
 if(node.kind==='variable')return variables.get(node.key)??bad();
 if(node.kind==='negate'||node.kind==='absolute')return dimensions(node.child,variables);
 const a=dimensions(node.left,variables),b=dimensions(node.right,variables);
 if(node.kind==='conditional'){
  if(!equalDim(a,b))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
  const yes=dimensions(node.yes,variables),no=dimensions(node.no,variables);
  if(!equalDim(yes,no))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');return yes;
 }
 if(node.op==='+'||node.op==='-'||node.op==='min'||node.op==='max'){if(!equalDim(a,b))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');return a;}
 if(node.op==='^'){
  if(!equalDim(b,scalarDim))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
  if(equalDim(a,scalarDim))return scalarDim;
  // Dimensionful powers require a literal integer exponent; the unit of
  // a result must not change with a user-entered period or branch.
  const exponent=node.right,sign=exponent.kind==='negate'?-1n:1n,number=exponent.kind==='negate'?exponent.child:exponent;
  if(number.kind!=='number'||number.percent)return bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
  return exponentDimensions(a,sign*integerPower(numeric(number.value)));
 }
 const sign=node.op==='*'?1:-1,d=a.map((x,i)=>x+sign*b[i]!) as Dim;if(d.some(x=>Math.abs(x)>4))bad();return d;
}
function evaluate(node:Node,variables:Map<string,Rat>):Rat{
 if(node.kind==='number')return numeric(node.value,node.percent?'percent':'number');
 if(node.kind==='variable')return variables.get(node.key)??bad();
 if(node.kind==='negate'||node.kind==='absolute'){const a=evaluate(node.child,variables);return {...a,n:node.kind==='negate'?-a.n:abs(a.n)};}
 const a=evaluate(node.left,variables),b=evaluate(node.right,variables);
 if(node.kind==='conditional'){
  if(!equalDim(a.dim,b.dim))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
  const x=a.n*b.d,y=b.n*a.d,yes=node.op==='<'?x<y:node.op==='<='?x<=y:node.op==='>'?x>y:node.op==='>='?x>=y:node.op==='=='?x===y:x!==y;
  return evaluate(yes?node.yes:node.no,variables);
 }
 if(node.op==='^'){
  const k=integerPower(b),d=exponentDimensions(a.dim,k);
  if(a.n===0n&&k===0n)bad();
  if(k<0n)return rat(a.d**(-k),a.n**(-k),d);
  return rat(a.n**k,a.d**k,d);
 }
 if(node.op==='+'||node.op==='-'||node.op==='min'||node.op==='max'){
  if(!equalDim(a.dim,b.dim))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
  const left=a.n*b.d,right=b.n*a.d;
  if(node.op==='min')return left<=right?a:b;if(node.op==='max')return left>=right?a:b;
  return rat(node.op==='+'?left+right:left-right,a.d*b.d,a.dim);
 }
 const sign=node.op==='*'?1:-1,dim=a.dim.map((v,i)=>v+sign*b.dim[i]!) as Dim;
 return node.op==='*'?rat(a.n*b.n,a.d*b.d,dim):rat(a.n*b.d,a.d*b.n,dim);
}
function provedDefinition(raw:unknown,parsed?:ReturnType<typeof parse>,references?:ReadonlySet<string>){
 assertClosedSchema(raw,expressionSchema);const input=structuredClone(raw) as ExpressionInput;
 if(!input.formulaName.trim()||sanitizeText(input.formulaName)!==input.formulaName)bad();
 const {tree,keys}=parsed??parse(input.formulaExpression),vars=new Map<string,Rat>(),units=new Map<string,Dim>();
 for(const v of input.formulaVariables){
  if(!keys.has(v.key)||units.has(v.key)||!v.label.trim()||sanitizeText(v.label)!==v.label)return bad();
  if(v.value===undefined){
   if(!references?.has(v.key))return bad();
  }else vars.set(v.key,numeric(v.value,v.unit));
  units.set(v.key,dims[v.unit]);
 }
 if(units.size!==keys.size)bad();
 const dimension=dimensions(tree,units);
 const unit=(['money','monthly_money','months','count','number'] as const).find(u=>equalDim(dims[u],dimension));
 if(!unit||input.formulaOutput!==undefined&&unit!=='number')bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
 return {input,tree,vars,dimension,unit:unit!};
}
function checked(raw:unknown){
 const {input,tree,vars,dimension,unit}=provedDefinition(raw),result=evaluate(tree,vars);
 if(!equalDim(result.dim,dimension))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
 return {input,result,unit};
}
export function parseExpressionInput(raw:unknown){return checked(raw).input;}
export function expressionMissing(input:Record<string,unknown>){return Array.isArray(input.formulaVariables)&&input.formulaVariables.some(v=>!v||typeof v.value!=='string')?['formulaVariables']:[];}
const scaled=(r:Rat,k:bigint)=>{const a=(2n*abs(r.n)*k+r.d)/(2n*r.d);return r.n<0n?-a:a;};
function display(r:Rat,places=4,multiplier=1n){const scale=10n**BigInt(places),n=scaled(r,scale*multiplier),v=abs(n);return (n<0n?'−':'')+String(v/scale)+(places?(','+String(v%scale).padStart(places,'0')).replace(/0+$/u,'').replace(/,$/u,''):'');}
function resultFrom({input,result:r,unit}:ReturnType<typeof checked>):ScenarioResult{
 const metrics:ScenarioResult['metrics']=[];
 if(unit==='money'||unit==='monthly_money')metrics.push({metricId:unit==='money'?'formula_money':'formula_monthly_money',label:unit==='money'?'Результат формулы, рубли':'Результат формулы за месяц',value:scaled(r,100n).toString(),unit:'money'});
 else if(unit==='number')metrics.push({metricId:'formula_percentage',label:'Эквивалент безразмерного результата в процентах',value:scaled(r,10000n).toString(),unit:'percent'});
 else if(r.n%r.d===0n)metrics.push({metricId:unit==='months'?'formula_months':'formula_count',label:unit==='months'?'Результат формулы, месяцев':'Результат формулы, операций',value:(r.n/r.d).toString(),unit:'count'});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Пользовательская формула «'+input.formulaName+'»',metrics,rows:[],assumptions:['Операции +, −, ×, ÷, min, max; скобки и числовые константы. Единицы проверены. Вычисление с точными дробями, округление только при отображении. Не исполняет пользовательский код.',...(/\^|abs\s*\(|if\s*\(/iu.test(input.formulaExpression)?['Дополнительно: целая степень от −60 до 60, модуль abs, условие if(сравнение, значение при истине, значение при лжи). Ветви должны иметь одинаковые единицы; вычисляется только выбранная ветвь. Действуют пределы точного представления числа.']:[])]};
}
function textFrom(raw:ScenarioResult,{input,result:r,unit}:ReturnType<typeof checked>){
 const value=unit==='money'||unit==='monthly_money'?moneyDisplay(scaled(r,100n))+(unit==='monthly_money'?' в месяц':''):input.formulaOutput==='percent'?display(r,2,100n)+'%':display(r)+(unit==='months'?' мес.':unit==='count'?' оп.':'');
 return raw.title+'. Формула: '+input.formulaExpression+'. '+input.formulaVariables.map(v=>v.key.toUpperCase()+' — '+v.label).join('; ')+'. Результат: '+value+'. '+raw.assumptions.join(' ');
}
/** Display may round to kopecks, but an explicitly bound downstream input
 * is not a displayed amount. Produce its exact integer in the registered
 * unit only when the original rational is representable without rounding.
 * The same checked evaluation supplies both outputs. */
function exactFrom(checkedValue:ReturnType<typeof checked>){
 const {result:r,unit}=checkedValue;
 // A ratio displayed as a number does not grant a percentage reference.
 const referenceUnit=unit==='number'&&checkedValue.input.formulaOutput==='percent'?'percent':unit;
 const scale=referenceUnit==='money'||referenceUnit==='monthly_money'?100n:referenceUnit==='months'?1n:referenceUnit==='percent'?10000n:null;
 const signed=referenceUnit==='monthly_money'||referenceUnit==='percent';
 const integer=scale!==null&&(signed||r.n>=0n)&&(r.n*scale)%r.d===0n?(r.n*scale)/r.d:null;
 // The percentage variable codec receives canonical percent points with at
 // most two fractional digits, not basis points or a raw dimensionless ratio.
 const percentNumerator=integer===null?null:integer%(100n)===0n?integer/100n:integer%10n===0n?integer/10n:integer;
 return integer!==null&&(referenceUnit!=='percent'||percentNumerator!==null&&abs(percentNumerator)<=variableMagnitude)?
  {unit:referenceUnit,value:integer.toString()}:null;
}
export function exactExpressionReference(raw:unknown){return exactFrom(checked(raw));}
export function calculateExpressionForReferences(raw:unknown){
 const checkedValue=checked(raw);
 return {result:resultFrom(checkedValue),exact:exactFrom(checkedValue)};
}
export function calculateExpression(raw:unknown):ScenarioResult{return resultFrom(checked(raw));}
export function expressionResultText(raw:ScenarioResult){return textFrom(raw,checked(raw.input));}
/** Native dispatch and canonical display share one checked rational value;
 * neither the computation nor the result schema changes for existing callers. */
export function calculateExpressionWithText(raw:unknown){
 const value=checked(raw),result=resultFrom(value);
 return {result,text:textFrom(result,value)};
}
const unitNames:Record<string,Unit>={'рубли':'money','рублей':'money','рубль':'money','рубля':'money','руб':'money','руб.':'money','р.':'money','₽':'money','рублей в месяц':'monthly_money','рубли в месяц':'monthly_money','₽ в месяц':'monthly_money','месяцы':'months','месяцев':'months','месяца':'months','месяц':'months','мес':'months','мес.':'months','операций':'count','операции':'count','операция':'count','штук':'count','шт':'count','шт.':'count','число':'number','%':'percent','процентов':'percent'};
function valueLiteral(raw:string,unit:Unit,allowBare:boolean):string|null{
 const q=foldSource(raw).trim(),names=Object.keys(unitNames).filter(n=>unitNames[n]===unit).sort((a,b)=>b.length-a.length);
 const suffix=names.find(n=>q.endsWith(' '+n)||n==='%'&&q.endsWith('%')||n==='₽'&&q.endsWith('₽'));
 const literal=suffix?q.slice(0,-suffix.length).trim():unit==='monthly_money'?q.replace(/ в месяц$/u,''):q;
 if(!suffix&&!allowBare)return null;
 try{let value:string;if(unit==='money'||unit==='monthly_money'){const n=BigInt(parseMoneyLiteral(literal)),a=abs(n);value=(n<0n?'-':'')+(a/100n).toString()+'.'+(a%100n).toString().padStart(2,'0');}
 else value=literal.replace(',','.');numeric(value,unit);return value;}catch{return null;}
}
/** A cash-analysis variable correction cites an explicit numeric span and a
 * complete unit. The registry-proved sibling dimension is never inferred
 * from a name, previous displayed value, or a suffix of a longer phrase. */
export function explicitExpressionVariableValue(raw:string,unit:unknown){
 if(typeof unit!=='string'||!expressionUnits.some(x=>x===unit)||raw.length>180)return null;
 const hit=/^(?<number>[+−-]?(?:[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]+)(?:[.,][0-9]{1,6})?)(?:\s*?)(?<unit>[^\s][\s\S]*)$/du.exec(raw),groups=hit?.indices?.groups;
 if(!hit?.groups||!groups)return null;
 const declared=foldSource(hit.groups.unit!);if(!Object.hasOwn(unitNames,declared)||unitNames[declared]!==unit)return null;
 const literal=hit.groups.number!.replace(/^−/u,'-'),known=unitNames[declared]!,v=valueLiteral(literal,known,true);if(v===null)return null;
 return {value:v.replace(/(\.\d*?[1-9])0+$/u,'$1').replace(/\.0+$/u,'').replace(/^-0$/u,'0'),unit:known,
  number:{start:groups.number![0],end:groups.number![1]},unitSpan:{start:groups.unit![0],end:groups.unit![1]}};
}
type Span=Readonly<{start:number;end:number}>;
type VariableAssignment=Readonly<{variable:FormulaVariable;spans:Readonly<Partial<Record<keyof FormulaVariable,Span>>>;reference?:true}>;
type AllowReference=(variable:Readonly<Pick<FormulaVariable,'unit'|'key'>>,value:Span,position:number)=>boolean;
function sourceSpan(indices:readonly [number,number],delta=0):Span {return {start:indices[0]+delta,end:indices[1]+delta};}
function variableAssignments(raw:string,delta=0,allowReference?:AllowReference):VariableAssignment[]|null{
 const list=raw.split('|'),out:VariableAssignment[]=[];
 if(!list.length||list.length>16)return null;
 for(const part of list){
  // A (накопления, рубли) = 120000; value may be absent.
  const m=/^\s*([a-z])\s*\(([^(),\r\n]{1,120}),\s*([^()\r\n]+)\)(?:\s*=\s*(.+?))?\s*$/diu.exec(part);
  if(!m)return null;
  const unitName=foldSource(m[3]!);
  if(!Object.hasOwn(unitNames,unitName))return null;
  const unit=unitNames[unitName]!,value=m[4]?valueLiteral(m[4],unit,true):undefined;
  const key=m[1]!.toLowerCase(),valueSpan=m.indices![4]?sourceSpan(m.indices![4]!,delta):undefined;
  const reference=value===null&&valueSpan&&allowReference?.({key,unit},valueSpan,out.length)===true;
  if(value===null&&!reference)return null;
  out.push({variable:{key,label:foldSource(m[2]!),unit,...(value!=null?{value}:{})},...(reference?{reference:true}:{}),
   spans:{key:sourceSpan(m.indices![1]!,delta),label:sourceSpan(m.indices![2]!,delta),unit:sourceSpan(m.indices![3]!,delta),
    ...(valueSpan?{value:valueSpan}:{})}});
  delta+=part.length+1;
 }
 return new Set(out.map(v=>v.variable.key)).size===out.length?out:null;
}
function variablesLiteral(raw:string):FormulaVariable[]|null{
 return variableAssignments(raw)?.map(v=>v.variable)??null;
}
// This is an explicit mathematical notation adapter, not an NL paraphrase.
// The active binding and the existing draft use the same grammar/literal
// conversion; only the former requires an arithmetic intent and all values.
function formulaDefinition(raw:string,allowReference?:AllowReference){
 const match=/^\s*(?:((?:посчитай|рассчитай|вычисли|подсчитай)(?:те)?|посчитать|рассчитать|вычислить|подсчитать|объясни и посчитай|объясни и рассчитай)\s+)?(пользовательск(?:ая формула|ую формулу)|формул[ау]|мой показатель|мой коэффициент|показатель|коэффициент)\s+(["«“])([^"«»“”\r\n]{1,120})(["»”])\s*[:;]\s*(?:формула\s*[:=]?\s*)?([^;\r\n]{1,240});\s*(?:переменные|значения переменных|где)\s*[:=]?\s*([^;\r\n]+?)(?:;\s*результат (в процентах|числом))?\s*$/diu.exec(raw);
 if(!match||!['""','«»','“”'].includes(match[3]!+match[5]!))return null;
 const idx=match.indices!,assignments=variableAssignments(match[7]!,idx[7]![0],allowReference);if(!assignments)return null;
 try{
  const parsed=parse(match[6]!),{keys,canonical}=parsed;
  if(assignments.some(v=>!keys.has(v.variable.key))||keys.size!==assignments.length)return null;
  const input:ExpressionInput={kind:'financial_expression',formulaName:foldSource(match[4]!),formulaExpression:canonical,
   formulaVariables:assignments.map(v=>v.variable),...(match[8]?{formulaOutput:foldSource(match[8]!)==='в процентах'?'percent':'number'}:{})};
  return {input,assignments,parsed,spans:{
   ...(idx[1]?{intent:sourceSpan(idx[1])}:{}),operation:sourceSpan(idx[2]!),name:sourceSpan(idx[4]!),expression:sourceSpan(idx[6]!),
   ...(idx[8]?{output:sourceSpan(idx[8])}:{})}};
 }catch(error){if(error instanceof TypeError)return null;throw error;}
}
/** Single complete definition and original-source spans. No arithmetic or
 * placeholder is executed: the native calculator owns that one operation. */
export function proveExpressionDefinition(question:string,allowReference?:AllowReference){
 const definition=formulaDefinition(question.trimEnd().replace(/[.!?]+$/u,''),allowReference);
 if(!definition?.spans.intent)return null;
 const {parsed,...proof}=definition;
 const references=allowReference?new Set(proof.assignments.filter(a=>a.reference).map(a=>a.variable.key)):undefined;
 try{provedDefinition(proof.input,parsed,references);return proof;}catch(error){if(error instanceof TypeError)return null;throw error;}
}
export function expressionDraft(question:string):{kind:'financial_expression';values:Record<string,unknown>}|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim(),name=/^(?:посчитай|рассчитай|вычисли|объясни и посчитай) мой (?:коэффициент|показатель) ([\p{L}][\p{L} -]{0,119})$/u.exec(q);
 if(name&&!/(?:^| )(?:и|затем|потом|удали|измени|переведи|сохрани)(?: |$)/u.test(name[1]!))return {kind:'financial_expression',values:{formulaName:name[1]!}};
 const definition=formulaDefinition(q);if(!definition)return null;
 const {kind,...values}=definition.input;return {kind,values};
}
/** The same structural source proof is used for pending, completed and
 * composed calculations. Existing keys retain their meaning and value unless
 * the user supplies an explicit replacement. A new key requires its unit. */
function formulaRevision(q:string,known:Readonly<Record<string,unknown>>):Record<string,unknown>|null|undefined{
 const prefix=/^(?:(?:а )?(?:теперь|если)|измени(?:те)?|исправь(?:те)?|поменяй(?:те)?|замени(?:те)?|пересчитай(?:те)?(?: по)?)\s+/u;
 const body=q.replace(prefix,'').replace(/[,;]\s*(?:остальные условия (?:те же|сохрани|не меняй)|остальное (?:оставь|не меняй))$/u,'');
 const header=/^формул(?:а|у|е)(?:\s+на|\s*[:=])?\s+(.+)$/u.exec(body);
 if(!header)return undefined;
 const definition=/^(.+?)(?:;\s*(?:переменные|новые переменные|где)\s*[:=]?\s*(.+?))?(?:;\s*результат (в процентах|числом))?$/u.exec(header[1]!);
 if(!definition||!Array.isArray(known.formulaVariables))return null;
 let parsed:ReturnType<typeof parse>;
 try{parsed=parse(definition[1]!);}catch{return null;}
 const existing=structuredClone(known.formulaVariables) as FormulaVariable[];
 const supplied=definition[2]?variablesLiteral(definition[2]!):[];
 if(!supplied||existing.some(v=>!v||typeof v.key!=='string')||new Set(existing.map(v=>v.key)).size!==existing.length)return null;
 if(supplied.some(v=>!parsed.keys.has(v.key)))return null;
 const variables:FormulaVariable[]=[];
 // Keep historical ordering (and serialization) for unchanged variables.
 for(const old of existing){
  if(!parsed.keys.has(old.key))continue;
  const update=supplied.find(v=>v.key===old.key);
  if(update&&(update.label!==old.label||update.unit!==old.unit))return null;
  variables.push(update?.value!==undefined?{...old,value:update.value}:old);
 }
 for(const v of supplied)if(!existing.some(old=>old.key===v.key))variables.push(v);
 if(variables.length!==parsed.keys.size||variables.some(v=>!parsed.keys.has(v.key)))return null;
 const values:Record<string,unknown>={formulaExpression:parsed.canonical};
 if(JSON.stringify(variables)!==JSON.stringify(existing))values.formulaVariables=variables;
 if(definition[3])values.formulaOutput=definition[3]==='в процентах'?'percent':'number';
 // Even with missing values, the two branches must have compatible units.
 // Do not guess missing values or use a dummy value to validate arithmetic.
 try{
  const units=new Map(variables.map(v=>[v.key,dims[v.unit]]));
  const dimension=dimensions(parsed.tree,units),output=values.formulaOutput??known.formulaOutput;
  if(!Object.values(dims).some(d=>equalDim(d,dimension))||output!==undefined&&!equalDim(dimension,scalarDim))return null;
 }catch{return null;}
 return values;
}
export function expressionRevisionSignal(question:string){
 const q=foldSource(question);
 return /^(?:(?:а )?(?:теперь|если)|измени(?:те)?|исправь(?:те)?|поменяй(?:те)?|замени(?:те)?|пересчитай(?:те)?(?: по)?)\s+формул(?:а|у|е)(?=$|[\s:=])/u.test(q);
}
export type ExpressionPatch={kind:'resolved';edits:{field:string;op:'set';value:unknown;quote:string}[]}|{kind:'conflict'}|{kind:'unrecognized'};
export function expressionPatch(question:string,known:Readonly<Record<string,unknown>>):ExpressionPatch{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim(),quote=question.trim(),unknown={kind:'unrecognized'} as const,conflict={kind:'conflict'} as const;
 const result=(fields:Record<string,unknown>):ExpressionPatch=>({kind:'resolved',edits:Object.entries(fields).map(([field,value])=>({field,op:'set',value,quote}))});
 const fresh=expressionDraft(question);
 if(known.formulaExpression===undefined&&fresh?.values.formulaExpression!==undefined){
  if(known.formulaName!==undefined&&known.formulaName!==fresh.values.formulaName)return conflict;
  const values={...fresh.values};if(known.formulaName!==undefined)delete values.formulaName;
  return result(values);
 }
 if(known.formulaExpression===undefined){
  if(/^(?:хочу|посчитай|рассчитай|определи) отношение накоплений к обязательным (?:месячным|ежемесячным) расходам$/u.test(q))return result({formulaExpression:'a/b',formulaVariables:[{key:'a',label:'накопления',unit:'money'},{key:'b',label:'обязательные месячные расходы',unit:'monthly_money'}]});
  const definition=/^формула (.+?);\s*переменные (.+)$/u.exec(q);
  if(definition){const vars=variablesLiteral(definition[2]!);if(!vars)return conflict;try{const p=parse(definition[1]!);if(vars.some(v=>!p.keys.has(v.key))||p.keys.size!==vars.length)return conflict;return result({formulaExpression:p.canonical,formulaVariables:vars});}catch{return conflict;}}
  return unknown;
 }
 const revision=formulaRevision(q,known);
 if(revision!==undefined)return revision===null?conflict:result(revision);
 if(!Array.isArray(known.formulaVariables))return unknown;
 const vars=structuredClone(known.formulaVariables) as FormulaVariable[];
 const format=/^(?:а )?(?:теперь|покажи|вырази) (?:результат )?(в процентах|числом)$/u.exec(q);
 if(format){
  if(vars.some(v=>v.value===undefined))return conflict;
  try{provedDefinition({kind:'financial_expression',...known,formulaOutput:'number'});}catch{return conflict;}
  return result({formulaOutput:format[1]==='в процентах'?'percent':'number'});
 }
 const correction=/^(?:(?:а )?(?:если|теперь)|измени|исправь|поменяй|замени)\s+/u.exec(q),body=correction?q.slice(correction[0].length):q,used=new Set<string>();
 for(const clause of body.split(/\s*(?:;|,\s+)\s*/u)){
  const matches=vars.flatMap((v,i)=>[v.key,v.label,...(v.label==='обязательные месячные расходы'?['расходы','обязательные расходы']:[])].map(label=>({i,label}))).filter(({label})=>clause.startsWith(label+' ')||clause.startsWith(label+'=')||clause.startsWith(label+':')).sort((a,b)=>b.label.length-a.label.length);
  const same=matches.filter(m=>m.label.length===matches[0]?.label.length);if(!same.length)return unknown;
  if(new Set(same.map(m=>m.i)).size!==1)return conflict;
  const {i,label}=same[0]!,v=vars[i]!;
  if(used.has(v.key))return conflict;
  const value=valueLiteral(clause.slice(label.length).replace(/^\s*[:=]?\s*/u,''),v.unit,true);
  if(value===null||v.value!==undefined&&v.value!==value&&!correction)return conflict;
  used.add(v.key);v.value=value;
 }
 return used.size?result({formulaVariables:vars}):unknown;
}

/** A routing affordance for a user-defined rule, not authority to execute.
 * No general-purpose code, current bank offer or side-effect is admitted. */
export function semanticExpressionSignal(question:string){
 const q=foldSource(question);
 if(q.length>2000||/(?:https?:|www\.)/u.test(q))return false;
 const outside=q.replace(/"[^"]*"|'[^']*'/gu,' ');
 if(/(?<!\p{L})(?:удали|удалите|переведи|переведите|оплати|оплатите|сохрани|сохраните|спиши|спишите|подтверди|запусти|оформи)(?!\p{L})/u.test(outside))return false;
 return /(?:рассч|посч|вычисл|сколько|проверь|формул|показател|коэффициент)/u.test(outside)&&
  /(?:формул|показател|коэффициент|комисси|тариф|договорн)/u.test(outside)&&
  /(?:если|иначе|при |порог|сверх|превыш|до \d|процент|%|отношени|умнож|раздел|вычти|прибав|слож|суммир|разност|разниц|формул|ставк)/u.test(outside);
}
type LiteralEvidence={start:number;end:number;unit:Unit;value:string};
function expressionLiterals(source:string):LiteralEvidence[]{
 const result:LiteralEvidence[]=[];
 // A literal has one complete unit. In particular 2% is not the scalar 2,
 // and a monthly payment is not a stock of money.
 const re=/(?<![\p{L}\p{N}.,+−\-])([+−-]?(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d{1,6})?)(?:\s*(тыс(?:яч[а-я]*)?\.?|млн\.?|миллион[а-я]*))?(?:\s*(руб(?:ль|ля|лей)?\.?|р\.|₽|%|процент(?:а|ов)?|месяц(?:а|ев)?|мес\.?|операци(?:я|и|й)|штук|шт\.?|число))?(?:\s+(в месяц))?(?![\p{L}\p{N}%]|[.,]\d)/gu;
 for(const m of source.matchAll(re)){
  const suffix=m[3]??'',monthly=!!m[4];
  let unit:Unit;
  if(/^(?:руб|р\.|₽)/u.test(suffix))unit=monthly?'monthly_money':'money';
  else if(monthly||m[2])continue;
  else if(/^(?:%|процент)/u.test(suffix))unit='percent';
  else if(/^(?:месяц|мес)/u.test(suffix))unit='months';
  else if(/^(?:операци|штук|шт)/u.test(suffix))unit='count';
  else unit='number';
  let value:string|null=null;
  try{
   if(unit==='money'||unit==='monthly_money'){
    const n=BigInt(parseMoneyLiteral((monthly?m[0].replace(/\s+в месяц$/u,''):m[0]).replaceAll('−','-'))),a=abs(n);
    value=(n<0n?'-':'')+(a/100n).toString()+'.'+(a%100n).toString().padStart(2,'0');
   }else{value=m[1]!.replaceAll(' ','').replaceAll('−','-').replace(',','.').replace(/^\+/u,'');numeric(value,unit);}
  }catch{continue;}
  if(value!==null)result.push({start:m.index!,end:m.index!+m[0].length,unit,value});
 }
 return result;
}
function equalValue(a:string,b:string,unit:Unit){
 try{const x=numeric(a,unit),y=numeric(b,unit);return x.n===y.n&&x.d===y.d;}catch{return false;}
}
function roleEvidence(label:string,source:string,literals:readonly LiteralEvidence[]){
 const labels=sourceOccurrences(label,source);
 return literals.flatMap((literal,index)=>{
  if(!labels.some(span=>{
   if(span.start<literal.end&&literal.start<span.end)return false;
   const start=Math.min(span.end,literal.end),end=Math.max(span.start,literal.start);
   if(end<start||end-start>80||/[;!?]|,\s|\.(?!\d)/u.test(source.slice(start,end)))return false;
   return !literals.some(other=>other!==literal&&other.start>=start&&other.end<=end);
  }))return [];
  return [index];
 });
}
function formulaConstantsGrounded(node:Node,literals:readonly LiteralEvidence[]):boolean{
 if(node.kind==='variable')return true;
 if(node.kind==='number'){
  const unit=node.percent?'percent':'number',r=numeric(node.value,unit);
  // Structural zero and one are allowed arithmetic identities. The semantic
  // reviewer must still check that the rule actually authorizes their use.
  return r.n===0n||r.n===r.d||literals.some(l=>l.unit===unit&&equalValue(l.value,node.value,unit));
 }
 if(node.kind==='negate'||node.kind==='absolute')return formulaConstantsGrounded(node.child,literals);
 return formulaConstantsGrounded(node.left,literals)&&formulaConstantsGrounded(node.right,literals)&&(node.kind!=='conditional'||formulaConstantsGrounded(node.yes,literals)&&formulaConstantsGrounded(node.no,literals));
}
/** Independent source admission for an otherwise unrecognized model plan.
 * This proves literal provenance and dimensional structure, NOT semantics.
 * Such a plan must go through the normal independent model-review gate;
 * it is never returned by the deterministic local proof. */
export function sourceGroundedExpressionEdits(question:string,known:Readonly<Record<string,unknown>>,edits:readonly {field:string;op:string;value?:unknown;quote?:string}[]):boolean{
 try{
  if(!semanticExpressionSignal(question)||Object.keys(known).some(k=>k!=='formulaName')||!edits.length||edits.some(e=>e.op!=='set'||typeof e.quote!=='string'||!sourceOccurrences(e.quote,question).length)||new Set(edits.map(e=>e.field)).size!==edits.length)return false;
  const formula=edits.find(e=>e.field==='formulaExpression');
  // Full clause coverage is mandatory for a translation from natural words.
  if(typeof formula?.quote!=='string'||foldSource(formula.quote)!==foldSource(question))return false;
  const input={kind:'financial_expression',...known,...Object.fromEntries(edits.map(e=>[e.field,e.value]))};
  assertClosedSchema(input,expressionSchema);
  const x=input as ExpressionInput;
  if(typeof known.formulaName==='string'&&known.formulaName!==x.formulaName||!sourceOccurrences(x.formulaName,question).length&&known.formulaName!==x.formulaName)return false;
  if(sanitizeText(x.formulaName)!==x.formulaName||!x.formulaName.trim())return false;
  const source=foldSource(question),literals=expressionLiterals(source),parsed=parse(x.formulaExpression);
  if(parsed.keys.size!==x.formulaVariables.length||new Set(x.formulaVariables.map(v=>v.key)).size!==x.formulaVariables.length||new Set(x.formulaVariables.map(v=>foldSource(v.label))).size!==x.formulaVariables.length)return false;
  const unitMap=new Map<string,Dim>(),choices:number[][]=[];
  for(const v of x.formulaVariables){
   if(!parsed.keys.has(v.key)||!v.label.trim()||sanitizeText(v.label)!==v.label||!sourceOccurrences(v.label,source).length)return false;
   unitMap.set(v.key,dims[v.unit]);
   const matching=roleEvidence(v.label,source,literals).filter(i=>literals[i]!.unit===v.unit);
   if(v.value===undefined){if(matching.length)return false;continue;}
   const possible=matching.filter(i=>equalValue(literals[i]!.value,v.value!,v.unit));
   if(!possible.length)return false;
   choices.push(possible);
  }
  // Distinct source amounts must support distinct variables. A single
  // number cannot be silently copied into several independent roles.
  const owner=new Map<number,number>();
  function assign(i:number,seen:Set<number>):boolean{
   for(const evidence of choices[i]!){
    if(seen.has(evidence))continue;seen.add(evidence);
    const old=owner.get(evidence);
    if(old===undefined||assign(old,seen)){owner.set(evidence,i);return true;}
   }
   return false;
  }
  if(choices.some((_,i)=>!assign(i,new Set())))return false;
  if(!formulaConstantsGrounded(parsed.tree,literals))return false;
  const dimension=dimensions(parsed.tree,unitMap);
  if(!Object.values(dims).some(d=>equalDim(d,dimension))||x.formulaOutput!==undefined&&!equalDim(dimension,scalarDim))return false;
  if(x.formulaOutput==='percent'&&!/(?:в процентах|процентн\p{L}* (?:результат|дол[яю])|(?:дол[яю]|результат) в %)/u.test(source))return false;
  // Explicit symbolic formulas require their exact source expression; only
  // requests with no symbolic formula can use the semantic translation path.
  const explicit=/формула\s*[:=]?\s*([a-z][a-z0-9\s()+*/^<>=!%,.\-]{1,239})(?=$|[;]|\s+\p{Script=Cyrillic})/u.exec(source);
  if(explicit&&parse(explicit[1]!.trim()).canonical!==parsed.canonical)return false;
  return true;
 }catch{return false;}
}
