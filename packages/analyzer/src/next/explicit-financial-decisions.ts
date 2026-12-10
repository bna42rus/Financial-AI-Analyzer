/** Closed, source-grounded financial decisions. All monetary operands are
 * explicit. No arbitrary evaluation, user-supplied code, private reads,
 * implicit allocation priorities, stored financial changes or model calls. */
import {foldSource} from './source-literals.ts';
import {parseMoneyLiteral} from '../money-literals.ts';
import {factDisplay} from '../fact-display.ts';
import {sanitizeText} from '../../../privacy/src/text.ts';
export type ExplicitDecisionInput=
 |{kind:'allocation';income:bigint;essential:bigint;reserve:bigint;goal:bigint;leisure:bigint}
 |{kind:'formula';name:string;operation:'ratio'|'percent'|'sum'|'difference';a:bigint;b:bigint;unit:'money'|'count'}
 |{kind:'missing';subject:'allocation'|'formula';reason?:'unit'|'operand'};
const money=(n:bigint)=>factDisplay(n.toString(),'money');
const min=(a:bigint,b:bigint)=>a<b?a:b;
const max=(a:bigint,b:bigint)=>a>b?a:b;
const amount='([\\d][\\d ]*(?:[.,]\\d{1,2})?\\s*(?:рублей|рубля|рубль|руб\\.?|₽))';
const operand='([+-]?\\d[\\d ]*(?:[.,]\\d{1,2})?)\\s*(рублей|рубля|рубль|руб\\.?|₽|операций|операции|операция|шт\\.?)';
const unit=(u:string)=>/^(?:операци|шт)/u.test(u)?'count':'money';
function value(v:string,u:string):bigint{
 if(unit(u)==='money')return BigInt(parseMoneyLiteral(v+' '+u));
 if(!/^[+-]?\d[\d ]*$/u.test(v))throw new TypeError('COUNT_LITERAL_REQUIRED');
 const n=BigInt(v.replace(/ /gu,''));if(n<0n||n>1000000000n)throw new TypeError('COUNT_LITERAL_REQUIRED');return n;
}
export function explicitFinancialDecision(question:string):ExplicitDecisionInput|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'').trim();if(q.length>1000)return null;
 const allocation=new RegExp('^(?:распредели зарплату|распредели доход|как поделить зарплату|как распределить доход)[: ,]+(?:чистый доход|зарплата|доход) '+amount+'(?: в месяц)?[;,] обязательные расходы '+amount+'[;,] (?:взнос в резерв|резерв) '+amount+'[;,] (?:взнос на цель|цель) '+amount+'[;,] (?:отдых|на отдых) '+amount+'(?: в месяц)?$','u').exec(q);
 if(allocation){try{const [income,essential,reserve,goal,leisure]=allocation.slice(1).map(a=>BigInt(parseMoneyLiteral(a)));if([income,essential,reserve,goal,leisure].some(n=>n===undefined||n<0n))return {kind:'missing',subject:'allocation'};return {kind:'allocation',income:income!,essential:essential!,reserve:reserve!,goal:goal!,leisure:leisure!};}catch{return {kind:'missing',subject:'allocation'};}}
 if(/^(?:как разумно поделить зарплату между обязательствами и отдыхом|как распределить зарплату между обязательствами,? резервом,? целью и отдыхом)$/u.test(q))return {kind:'missing',subject:'allocation'};
 const formula=new RegExp('^(?:объясни и посчитай|объясни и рассчитай|что означает и чему равен) (?:мой )?(?:коэффициент|показатель) "([^"\\r\\n]{1,120})"[:;] формула (a\\s*/\\s*b(?:\\s*\\*\\s*100\\s*%)?|a\\s*\\+\\s*b|a\\s*[-−]\\s*b)[;,] a\\s*=\\s*'+operand+'[;,] b\\s*=\\s*'+operand+'$','u').exec(q);
 if(formula){
  const u=unit(formula[4]!),v=unit(formula[6]!);if(u!==v)return {kind:'missing',subject:'formula',reason:'unit'};
  const f=formula[2]!.replace(/\s/gu,''),operation=f.includes('/')?f.includes('*')?'percent':'ratio':f.includes('+')?'sum':'difference';
  try{return {kind:'formula',name:formula[1]!,operation,a:value(formula[3]!,formula[4]!),b:value(formula[5]!,formula[6]!),unit:u};}catch{return {kind:'missing',subject:'formula',reason:'operand'};}
 }
 if(/^(?:объясни,? что означает мой коэффициент,? и сразу посчитай по этим условиям|объясни и посчитай мой коэффициент(?: "[^"\r\n]{1,120}")?|объясни и рассчитай мой показатель(?: "[^"\r\n]{1,120}")?)$/u.test(q))return {kind:'missing',subject:'formula'};
 return null;
}
type Decision={text:string;clarification:boolean};
const answer=(text:string,clarification=false):Decision=>({text,clarification});
const note=' Это условный расчёт по вашим данным; финансовые операции и настройки не изменены.';
function decimal(n:bigint,d:bigint,places:number){
 if(d===0n)throw new TypeError('ZERO_DENOMINATOR');
 const negative=(n<0n)!==(d<0n),a=n<0n?-n:n,b=d<0n?-d:d,scale=10n**BigInt(places);
 const rounded=(a*scale*2n+b)/(b*2n);
 return (negative&&rounded!==0n?'−':'')+String(rounded/scale)+','+String(rounded%scale).padStart(places,'0');
}
export function evaluateExplicitFinancialDecision(input:ExplicitDecisionInput):Decision{
 if(input.kind==='missing'){
  if(input.subject==='allocation')return answer('Укажите чистый ежемесячный доход, обязательные расходы, желаемые взносы в резерв и на цель, а также сумму на отдых. Сначала проверю обязательства, затем распределю остаток. Без сумм не назначаю произвольные доли.',true);
  return answer((input.reason==='unit'?'Единицы операндов различаются. Для этой формулы нужны одинаковые единицы. ':input.reason==='operand'?'Один из операндов не соответствует допустимой точности или диапазону. ':'Определение вашего показателя не задано. ')+'Укажите название, смысл A и B, численные значения и единицы. Поддерживаются A / B, A / B * 100%, A + B и A − B. Не придумываю формулу и не исполняю произвольный код.',true);
 }
 if(input.kind==='allocation'){
  const {income,essential,reserve,goal,leisure}=input,{available,r,g,l,left,deficit}=allocationValues(input);
  return answer('Ежемесячный чистый доход: '+money(income)+'. Обязательные расходы: '+money(essential)+'. Дефицит обязательств: '+money(deficit)+'. После обязательств доступно: '+money(available)+'. Приоритет сценария: обязательства → резерв → цель → отдых. В резерв: '+money(r)+'; на цель: '+money(g)+'; на отдых: '+money(l)+'; нераспределено: '+money(left)+'. Не хватает до запрошенных взносов: резерв '+money(reserve-r)+', цель '+money(goal-g)+', отдых '+money(leisure-l)+'. '+(deficit?'Доход не покрывает обязательства; сначала устраните дефицит. ':'Неиспользованный остаток не является подтверждённым остатком банковского счёта. ')+note);
 }
 const {a,b,operation}=input,format=input.unit==='money'?money:(n:bigint)=>n.toString()+' оп.';
 const title='Пользовательский показатель «'+sanitizeText(input.name)+'». A = '+format(a)+', B = '+format(b)+'. ';
 if((operation==='ratio'||operation==='percent')&&b===0n)return answer(title+'Деление на ноль: результат не определён. Укажите ненулевой знаменатель; ноль или бесконечность не подставляю.',true);
 const formula=operation==='ratio'?'A / B':operation==='percent'?'A / B × 100%':operation==='sum'?'A + B':'A − B';
 const meaning=operation==='ratio'?'отношение A к B, безразмерная величина':operation==='percent'?'доля A относительно B, выраженная в процентах':operation==='sum'?'сумма двух величин в одинаковых единицах':'разность двух величин в одинаковых единицах';
 const result=operation==='ratio'?decimal(a,b,4):operation==='percent'?decimal(a*100n,b,2)+'%':format(operation==='sum'?a+b:a-b);
 return answer(title+'Формула: '+formula+' — '+meaning+'. Результат: '+result+'. '+(operation==='ratio'?'Округление до четырёх знаков. ':operation==='percent'?'Округление до двух знаков процента. ':'')+'Это математический смысл указанного определения, а не утверждение о стандартном названии, финансовой норме или назначении A и B.'+note);
}

export function allocationValues(input:Extract<ExplicitDecisionInput,{kind:'allocation'}>){
 const {income,essential,reserve,goal,leisure}=input,flow=income-essential,available=max(0n,flow),r=min(available,reserve),g=min(available-r,goal),l=min(available-r-g,leisure),left=available-r-g-l,deficit=max(0n,-flow);
 if(r+g+l+left!==available||income+deficit!==essential+available)throw new TypeError('ALLOCATION_INVARIANT');
 return {flow,available,r,g,l,left,deficit};
}
