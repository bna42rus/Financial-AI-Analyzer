/** Bounded mathematical grammar. No eval, user code, network, arbitrary
 * identifiers, functions or inferred financial quantities. Decimal inputs
 * and intermediate calculations use reduced rational BigInts. */
import {assertClosedSchema} from '../closed-schema.ts';
import {foldSource} from './source-literals.ts';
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
 if(abs(n)>10n**24n||unit==='count'&&fraction&&BigInt(fraction)!==0n||['count','months'].includes(unit)&&n<0n||['money','monthly_money'].includes(unit)&&fraction.length>2)bad();
 return rat(n,d*(unit==='percent'?100n:1n),dims[unit]);
}
type CompareOp='<'|'<='|'>'|'>='|'=='|'!=';
type Node={kind:'number';value:string;percent:boolean}|{kind:'variable';key:string}|{kind:'negate';child:Node}|{kind:'absolute';child:Node}|{kind:'binary';op:'+'|'-'|'*'|'/'|'min'|'max'|'^';left:Node;right:Node}|{kind:'conditional';op:CompareOp;left:Node;right:Node;yes:Node;no:Node};
function normalize(s:string){return s.toLowerCase().replaceAll('−','-').replaceAll('×','*').replaceAll('÷','/').replaceAll('≤','<=').replaceAll('≥','>=').replaceAll('≠','!=').replace(/\s+/gu,'');}
function parse(raw:string):{tree:Node;keys:Set<string>}{
 if(typeof raw!=='string'||raw.length>240)bad();
 const q=normalize(raw),tokens=q.match(/min|max|abs|if|<=|>=|==|!=|[a-z]|\d+(?:\.\d{1,6})?|[<>()+*/%,^\-]/gu)??[];
 if(tokens.join('')!==q||tokens.length>128||!tokens.length)bad();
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
 const tree=sum();if(i!==tokens.length||!keys.size)bad();return {tree,keys};
}
const scalarDim:Dim=[0,0,0];
function integerPower(r:Rat){if(!equalDim(r.dim,scalarDim)||r.n%r.d!==0n||abs(r.n/r.d)>60n)bad();return r.n/r.d;}
function exponentDimensions(base:Dim,k:bigint):Dim{const d=base.map(x=>x*Number(k)) as Dim;if(d.some(x=>Math.abs(x)>4))bad();return d;}
/** Validate both branches dimensionally, but evaluate only the chosen one.
 * This allows a formula to explicitly guard an otherwise zero divisor. */
function dimensions(node:Node,variables:Map<string,Rat>):Dim{
 if(node.kind==='number')return scalarDim;
 if(node.kind==='variable')return (variables.get(node.key)??bad()).dim;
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
function checked(raw:unknown){
 assertClosedSchema(raw,expressionSchema);const input=structuredClone(raw) as ExpressionInput;
 if(!input.formulaName.trim()||sanitizeText(input.formulaName)!==input.formulaName)bad();
 const {tree,keys}=parse(input.formulaExpression),vars=new Map<string,Rat>();
 for(const v of input.formulaVariables){
  if(!keys.has(v.key)||vars.has(v.key)||!v.label.trim()||sanitizeText(v.label)!==v.label||v.value===undefined)return bad();
  vars.set(v.key,numeric(v.value,v.unit));
 }
 if(vars.size!==keys.size)bad();
 const dimension=dimensions(tree,vars),result=evaluate(tree,vars);
 if(!equalDim(result.dim,dimension))bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
 const unit=(['money','monthly_money','months','count','number'] as const).find(u=>equalDim(dims[u],result.dim));
 if(!unit||input.formulaOutput==='percent'&&unit!=='number')bad('CUSTOM_FORMULA_DIMENSION_MISMATCH');
 return {input,result,unit:unit!};
}
export function parseExpressionInput(raw:unknown){return checked(raw).input;}
export function expressionMissing(input:Record<string,unknown>){return Array.isArray(input.formulaVariables)&&input.formulaVariables.some(v=>!v||typeof v.value!=='string')?['formulaVariables']:[];}
const scaled=(r:Rat,k:bigint)=>{const a=(2n*abs(r.n)*k+r.d)/(2n*r.d);return r.n<0n?-a:a;};
function display(r:Rat,places=4,multiplier=1n){const scale=10n**BigInt(places),n=scaled(r,scale*multiplier),v=abs(n);return (n<0n?'−':'')+String(v/scale)+(places?(','+String(v%scale).padStart(places,'0')).replace(/0+$/u,'').replace(/,$/u,''):'');}
export function calculateExpression(raw:unknown):ScenarioResult{
 const {input,result:r,unit}=checked(raw),metrics:ScenarioResult['metrics']=[];
 if(unit==='money'||unit==='monthly_money')metrics.push({metricId:unit==='money'?'formula_money':'formula_monthly_money',label:unit==='money'?'Результат формулы, рубли':'Результат формулы за месяц',value:scaled(r,100n).toString(),unit:'money'});
 else if(unit==='number')metrics.push({metricId:'formula_percentage',label:'Эквивалент безразмерного результата в процентах',value:scaled(r,10000n).toString(),unit:'percent'});
 else if(r.n%r.d===0n)metrics.push({metricId:unit==='months'?'formula_months':'formula_count',label:unit==='months'?'Результат формулы, месяцев':'Результат формулы, операций',value:(r.n/r.d).toString(),unit:'count'});
 return {version:'cashneuro-scenario/1',kind:input.kind,input,title:'Пользовательская формула «'+input.formulaName+'»',metrics,rows:[],assumptions:['Операции +, −, ×, ÷, min, max; скобки и числовые константы. Единицы проверены. Вычисление с точными дробями, округление только при отображении. Не исполняет пользовательский код.',...(/\^|abs\s*\(|if\s*\(/iu.test(input.formulaExpression)?['Дополнительно: целая степень от −60 до 60, модуль abs, условие if(сравнение, значение при истине, значение при лжи). Ветви должны иметь одинаковые единицы; вычисляется только выбранная ветвь. Действуют пределы точного представления числа.']:[])]};
}
export function expressionResultText(raw:ScenarioResult){
 const {input,result:r,unit}=checked(raw.input);
 const value=unit==='money'||unit==='monthly_money'?moneyDisplay(scaled(r,100n))+(unit==='monthly_money'?' в месяц':''):input.formulaOutput==='percent'?display(r,2,100n)+'%':display(r)+(unit==='months'?' мес.':unit==='count'?' оп.':'');
 return raw.title+'. Формула: '+input.formulaExpression+'. '+input.formulaVariables.map(v=>v.key.toUpperCase()+' — '+v.label).join('; ')+'. Результат: '+value+'. '+raw.assumptions.join(' ');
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
function variablesLiteral(raw:string):FormulaVariable[]|null{
 const list=raw.split(/\s*\|\s*/u),out:FormulaVariable[]=[];
 if(!list.length||list.length>16)return null;
 for(const part of list){
  // A (накопления, рубли) = 120000; value may be absent.
  const m=/^([a-z])\s*\(([^(),]{1,120}),\s*([^()]+)\)(?:\s*=\s*(.+))?$/u.exec(part);
  if(!m||!Object.hasOwn(unitNames,m[3]!))return null;
  const unit=unitNames[m[3]!]!,value=m[4]?valueLiteral(m[4],unit,true):undefined;
  if(value===null)return null;out.push({key:m[1]!,label:m[2]!.trim(),unit,...(value!==undefined?{value}:{})});
 }
 return new Set(out.map(v=>v.key)).size===out.length?out:null;
}
export function expressionDraft(question:string):{kind:'financial_expression';values:Record<string,unknown>}|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim(),name=/^(?:посчитай|рассчитай|вычисли|объясни и посчитай) мой (?:коэффициент|показатель) ([\p{L}][\p{L} -]{0,119})$/u.exec(q);
 if(name&&!/(?:^| )(?:и|затем|потом|удали|измени|переведи|сохрани)(?: |$)/u.test(name[1]!))return {kind:'financial_expression',values:{formulaName:name[1]!}};
 const full=/^(?:(?:посчитай|рассчитай|вычисли|объясни и посчитай|объясни и рассчитай) )?(?:пользовательская формула|формула|мой показатель|мой коэффициент|показатель|коэффициент) "([^"\r\n]{1,120})"[:;]\s*(?:формула\s*[:=]?\s*)?(.+?);\s*(?:переменные|значения переменных|где)\s*[:=]?\s*(.+?)(?:;\s*результат (в процентах|числом))?$/u.exec(q);
 if(!full)return null;
 const vars=variablesLiteral(full[3]!);if(!vars)return null;
 try{const parsed=parse(full[2]!);if(vars.some(v=>!parsed.keys.has(v.key))||parsed.keys.size!==vars.length)return null;}catch{return null;}
 return {kind:'financial_expression',values:{formulaName:full[1]!,formulaExpression:normalize(full[2]!),formulaVariables:vars,...(full[4]?{formulaOutput:full[4]==='в процентах'?'percent':'number'}:{})}};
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
 const values:Record<string,unknown>={formulaExpression:normalize(definition[1]!)};
 if(JSON.stringify(variables)!==JSON.stringify(existing))values.formulaVariables=variables;
 if(definition[3])values.formulaOutput=definition[3]==='в процентах'?'percent':'number';
 // Even with missing values, the two branches must have compatible units.
 // Do not guess missing values or use a dummy value to validate arithmetic.
 try{
  const units=new Map(variables.map(v=>[v.key,rat(1n,1n,dims[v.unit])]));
  const dimension=dimensions(parsed.tree,units),output=values.formulaOutput??known.formulaOutput;
  if(!Object.values(dims).some(d=>equalDim(d,dimension))||output==='percent'&&!equalDim(dimension,scalarDim))return null;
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
  if(definition){const vars=variablesLiteral(definition[2]!);if(!vars)return conflict;try{const p=parse(definition[1]!);if(vars.some(v=>!p.keys.has(v.key))||p.keys.size!==vars.length)return conflict;}catch{return conflict;}return result({formulaExpression:normalize(definition[1]!),formulaVariables:vars});}
  return unknown;
 }
 const revision=formulaRevision(q,known);
 if(revision!==undefined)return revision===null?conflict:result(revision);
 if(!Array.isArray(known.formulaVariables))return unknown;
 const vars=structuredClone(known.formulaVariables) as FormulaVariable[];
 const format=/^(?:а )?(?:теперь|покажи|вырази) (?:результат )?(в процентах|числом)$/u.exec(q);
 if(format){
  if(vars.some(v=>v.value===undefined))return conflict;
  try{const x=checked({kind:'financial_expression',...known,formulaOutput:'number'});if(format[1]==='в процентах'&&x.unit!=='number')return conflict;}catch{return conflict;}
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
