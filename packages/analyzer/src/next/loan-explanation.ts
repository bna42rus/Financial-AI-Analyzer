/** Explanations use the immutable saved schedule. No new calculation,
 * model invocation, financial read, or alteration of the active task. */
import type {State,LoanTask} from './tasks.ts';
import {calculatorRublesMinor,uniformPrepaymentStrategy} from '../calculators.ts';
import {foldSource} from './source-literals.ts';
const ordinals='первом втором третьем четвертом пятом шестом седьмом восьмом девятом десятом одиннадцатом двенадцатом тринадцатом четырнадцатом пятнадцатом шестнадцатом семнадцатом восемнадцатом девятнадцатом двадцатом'.split(' ');
const nominatives='первый второй третий четвертый пятый шестой седьмой восьмой девятый десятый одиннадцатый двенадцатый тринадцатый четырнадцатый пятнадцатый шестнадцатый семнадцатый восемнадцатый девятнадцатый двадцатый'.split(' ');
const money=(value:string)=>{
 const v=BigInt(value),a=v<0n?-v:v;
 return (v<0n?'−':'')+(a/100n).toLocaleString('ru-RU').replace(/\s/gu,' ')+','+String(a%100n).padStart(2,'0')+' ₽';
};
const rate=(bps:number)=>String(bps/100).replace('.',',')+'%';
type Result=LoanTask['results'][number];
function label(r:Result){
 const scheme=r.input.payment==='annuity'?'Аннуитет':'Дифференцированный платёж',strategy=uniformPrepaymentStrategy(r.input);
 return scheme+(strategy==='reduce_term'?', уменьшение срока':strategy==='reduce_payment'?', уменьшение платежа':'');
}
function comparableBaseline(a:Result,b:Result){
 return !b.input.prepayments?.length&&a.principalMinor===b.principalMinor&&
 a.input.months===b.input.months&&a.input.payment===b.input.payment&&
 calculatorRublesMinor(a.input.annualRatePercent)===calculatorRublesMinor(b.input.annualRatePercent)&&
 JSON.stringify((a.input.rateChanges??[]).map(e=>[e.month,calculatorRublesMinor(e.annualRatePercent)]))===
 JSON.stringify((b.input.rateChanges??[]).map(e=>[e.month,calculatorRublesMinor(e.annualRatePercent)]));
}
export function savedLoanExplanation(question:string,state:State):string|null{
 if(state.pending||state.running||state.failure)return null;
 const active=state.history.find(t=>t.handle===state.active);
 if(active?.kind!=='loan'||!active.results.length)return null;
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 // Whole utterance: no additional calculation, payment instruction,
 // implicit date, or arbitrary arithmetic expression is swallowed.
 const month=/^(?:а |теперь )?(?:(?:подробнее )?проценты|(?:подробнее )?про проценты|(?:объясни|покажи|расскажи) (?:подробнее )?(?:про )?(?:проценты|начисление процентов|платеж|график платежа)) (?:в|во|за) (?:(\d{1,4}(?:-м|-й)?|[а-я]+) (?:месяце|месяц)|месяц (\d{1,4}))(?: по (?:сохраненному )?графику)?$/u.exec(q);
 const formula=/^(?:а |теперь )?покажи формулу и (?:первый|1-й) месяц$/u.test(q);
 if(month||formula){
  const literal=month?.[1]??month?.[2]??'1',n=/^\d/u.test(literal)?Number.parseInt(literal,10):Math.max(ordinals.indexOf(literal),nominatives.indexOf(literal))+1;
  if(month&&!/^\d/u.test(literal)&&n<1)return null;
  if(!Number.isSafeInteger(n)||n<1||n>600)return 'Укажите номер месяца сохранённого графика от 1 до 600.';
  const lines=active.results.map((r,i)=>{
   const row=r.rows.find(x=>x.month===n),prefix=active.results.length===1?'':'Вариант '+(i+1)+' ('+label(r)+'). ';
   if(!row)return prefix+'Месяц '+n+' отсутствует в сохранённом графике (срок '+r.months+' мес.).';
   return prefix+'Месяц '+n+'. Остаток до платежа: '+money(row.openingMinor)+'. Годовая ставка: '+rate(row.annualRateBps)+'. Проценты: '+money(row.interestMinor)+'. Основной долг в платеже: '+money(row.principalMinor)+'. Обычный платёж: '+money(row.paymentMinor)+'. Досрочный взнос: '+money(row.extraMinor)+'. Остаток после платежей: '+money(row.closingMinor)+'.';
  });
  return 'Сохранённый график, без пересчёта. '+lines.join(' ')+' Проценты месяца = остаток до платежа × годовая ставка / 12 (ставка в долях), с округлением до копейки. Это расчётная месячная модель, не банковский ежедневный график.';
 }
 if(!/^(?:(?:объясни|скажи|покажи) (?:коротко,? )?)?сколько (?:я )?экономлю (?:процентов )?(?:относительно исходного варианта|по сравнению с исходным (?:вариантом|графиком|кредитом))$/u.test(q))return null;
 if(!active.results.every(r=>r.input.prepayments?.length))return 'Для сравнения с исходным кредитом сначала нужен сохранённый сценарий с досрочными взносами.';
 // Only the contiguous loan history preceding the active result may
 // establish the original scenario. A new task or unrelated loan is
 // not a verified baseline merely because a payment looks similar.
 const prior:Result[]=[];
 for(let i=state.history.indexOf(active)-1;i>=0;i--){
  const t=state.history[i]!;
  if(t.kind!=='loan')break;
  if(!t.results.some(b=>active.results.some(a=>a.principalMinor===b.principalMinor&&a.input.months===b.input.months)))break;
  prior.push(...t.results);
 }
 const rows=active.results.map((r,i)=>{
  const candidates=prior.filter(b=>comparableBaseline(r,b));
  const baseline=candidates[0];
  if(!baseline||candidates.some(b=>b.interestMinor!==baseline.interestMinor||b.months!==baseline.months))return null;
  const saving=BigInt(baseline.interestMinor)-BigInt(r.interestMinor),months=baseline.months-r.months;
  if(saving!==BigInt(r.interestSavedMinor)||months!==r.monthsSaved)return null;
  return 'Вариант '+(i+1)+' ('+label(r)+'): проценты исходного графика '+money(baseline.interestMinor)+', проценты нового графика '+money(r.interestMinor)+', экономия процентов '+money(String(saving))+', сокращение срока '+months+' мес.';
 });
 return rows.every(Boolean)?'Сравнение с сохранённым исходным графиком без досрочных платежей. '+rows.join(' ')+' Комиссии и страховки не включены.':
  'Не найден однозначно сопоставимый сохранённый исходный график без досрочных платежей. Укажите исходный расчёт; я не буду приписывать ему рассчитанную экономию.';
}
