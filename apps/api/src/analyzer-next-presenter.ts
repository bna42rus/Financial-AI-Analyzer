import {isDeepStrictEqual} from 'node:util';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {TurnResult} from '../../../packages/analyzer/src/next/workflow.ts';
import type {Prepared} from '../../../packages/analyzer/src/next/tasks.ts';
import {factDisplay,sectionFacts} from '../../../packages/analyzer/src/report.ts';
import {weekdayLabel} from '../../../packages/analyzer/src/next/weekdays.ts';
import {calculatorText,uniformPrepaymentStrategy} from '../../../packages/analyzer/src/calculators.ts';
import {nextInformationText} from '../../../packages/analyzer/src/next/information.ts';
import {analyzerLexicon} from '../../../packages/analyzer/src/next/lexicon.ts';

const unavailable=(text:string,code:string,clarify=false):Answer=>({registryVersion,mode:clarify?'clarification':'unavailable',text,notice:{kind:clarify?'clarification':'error',code}});
const fields:Record<string,string>={principalRubles:'сумму кредита',annualRatePercent:'годовую ставку',months:'срок в месяцах',metric:'что посчитать: расходы, доходы или другой показатель',loan_conditions:'совместимые условия кредита',payment:'тип платежа',prepayments:'условия досрочных платежей',rateChanges:'изменения ставки'};
Object.assign(fields,{principalRubles:'начальную сумму',capitalization:'нужна ли капитализация процентов',monthlyAdditionRubles:'ежемесячное пополнение',targetRubles:'целевую сумму',initialRubles:'уже накопленную сумму',availableRubles:'доступную сумму',monthlyExpensesRubles:'ежемесячные расходы',monthlyIncomeRubles:'ежемесячные доходы',reserveMonths:'на сколько месяцев нужен резерв',monthlyPaymentRubles:'допустимый ежемесячный платёж',netReturnPercent:'чистую доходность за период',inflationPercent:'инфляцию за тот же период',currentRatePercent:'текущую ставку',newRatePercent:'новую ставку',currentMonths:'оставшийся срок',newMonths:'новый срок',upfrontFeesRubles:'разовые расходы',priceRubles:'стоимость покупки',reserveRubles:'сохраняемый резерв',baseRubles:'исходную сумму',percent:'процент',incomeRubles:'расчётный доход',exemptionRubles:'заданную необлагаемую сумму',rounding:'правило округления',bands:'заданные налоговые ступени',premiumRubles:'страховую премию',insuredLimitRubles:'страховой лимит',deductibleRubles:'размер франшизы',deductibleKind:'вид франшизы',lossRubles:'размер убытка',changePercent:'изменение стоимости в процентах',feesRubles:'комиссии',additions:'график пополнений',calculation_conditions:'совместимые условия расчёта'});
export function presentNextResult(result:TurnResult,prepared:Prepared|undefined,readAnswer?:Answer,reportAnswers?:Answer[]):Answer{
 if(result.status==='completed'){
  const out=result.outcome;
  if(out.kind==='read'){
   if(!readAnswer||!isDeepStrictEqual(readAnswer.result,out.result))throw new TypeError('NEXT_RESULT_INVALID');
   return structuredClone(readAnswer);
  }
  if(out.kind==='read_report'){
   if(!reportAnswers||reportAnswers.length!==out.results.length||reportAnswers.some((part,i)=>!part.query||!isDeepStrictEqual(part.result,out.results[i])))
    throw new TypeError('NEXT_RESULT_INVALID');
   const sections=reportAnswers.map((answer,i)=>{
    const metric=answer.query!.metric;
    const statistic=answer.analysis?.statistic;
    const title=(answer.query!.filter.weekdays&&weekdayLabel(answer.query!.filter.weekdays))||
     (answer.query!.filter.kind==='purchase'?'Покупки':analyzerLexicon.find(entry=>entry.family==='metric'&&entry.key===metric)?.label??'Операции');
    const label=statistic&&statistic!=='sum'?title+' · '+({mean:'среднее',median:'медиана',min:'минимум',max:'максимум'}[statistic]):title;
    const {from,through}=answer.query!.filter;
    const period=from&&through?(from===through?from:from+' — '+through):'';
    return {index:i+1,label:period?label+' · '+period:label,answer:structuredClone(answer)};
   });
   return {registryVersion,mode:'ai',text:'Расчёты по запросу.',report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),narrative:[]}};
  }
  if(out.kind==='proposal'){
   if(prepared?.kind!=='proposal')throw new TypeError('NEXT_RESULT_INVALID');
   return {registryVersion,mode:'ai',text:'Проверьте последствия и подтвердите изменение.',proposal:structuredClone(out.proposal)};
  }
  if(out.kind==='budgets'){
   if(prepared?.kind!=='budgets')throw new TypeError('NEXT_RESULT_INVALID');
   const view=prepared.request.view,label={actual:'Бюджеты',exceeded:'Превышенные бюджеты',forecast:'Оценка расходов до конца периода',weekly:'Недельный ориентир'}[view];
   const section={index:1,label,budgets:structuredClone(out.result)};
   const risk=out.result.items.filter(item=>BigInt(item.projection?.overMinor??'0')>0n);
   const estimated=out.result.items.some(item=>item.projection);
   const text=view==='forecast'&&risk.length?'При текущем темпе превышение возможно по бюджетам: '+risk.map(b=>b.name).join(', ')+'.':
    view==='forecast'&&estimated?'В бюджетах с рассчитанной оценкой превышение при текущем темпе не ожидается.':
    view==='forecast'?'Для оценки нужны активный лимит и операции за прошедшие дни периода.':
    view==='exceeded'&&!out.result.items.length?'По этим условиям превышенных бюджетов нет.':'Расчёт по сохранённым бюджетам.';
   return {registryVersion,mode:'ai',text,report:{version:'cashneuro-report/1',sections:[section],facts:sectionFacts(section),narrative:[]}};
  }
  if(out.kind==='deposit_comparison'){
   if(prepared?.kind!=='deposit_comparison')throw new TypeError('NEXT_RESULT_INVALID');
   const metric=prepared.criterion==='value'?'сумма к концу срока':'проценты за срок';
   const text='Сравнение вкладов по показателю «'+metric+'». '+(out.winnerIndexes.length===out.results.length?
    'У вариантов одинаковый результат.':(prepared.objective==='max'?'Наибольшее':'Наименьшее')+' значение — '+out.winnerIndexes.map(i=>'вариант '+(i+1)).join(', ')+'.');
   const sections=out.results.map((calculation,i)=>({index:i+1,label:'Вклад '+(i+1),calculation:structuredClone(calculation)}));
   const delta=out.valuesMinor.reduce((n,v)=>BigInt(v)>n?BigInt(v):n,BigInt(out.valuesMinor[0]!))-
    out.valuesMinor.reduce((n,v)=>BigInt(v)<n?BigInt(v):n,BigInt(out.valuesMinor[0]!));
   return {registryVersion,mode:'ai',text,report:{version:'cashneuro-report/1',sections,facts:sections.flatMap(sectionFacts),
    narrative:[{kind:'conclusion',text:'Разница между максимальным и минимальным результатом — '+factDisplay(delta.toString(),'money')+'.'}]}};
  }
  if(out.kind==='calculation')return {registryVersion,mode:'ai',text:calculatorText(out.result),calculation:structuredClone(out.result)};
  if(!prepared||prepared.kind==='read'||!out.results.length)throw new TypeError('NEXT_RESULT_INVALID');
  const text=out.kind==='loan'?'Расчёт кредита по указанным условиям.':
   (out.winnerIndexes.length===out.results.length?'По выбранному показателю варианты равны.':
    (prepared.kind==='loan_comparison'&&prepared.objective==='max'?'Наибольшее':'Наименьшее')+' значение показателя «'+
    (prepared.kind==='loan_comparison'?{interest:'проценты за весь срок',total_paid:'всего выплат',payment:'первый платёж'}[prepared.criterion]:'проценты')+'» — '+out.winnerIndexes.map(i=>'вариант '+(i+1)).join(', ')+'.')+
    ' Сравниваются только выбранные варианты; точные суммы приведены ниже.';
  if(out.results.length===1)return {registryVersion,mode:'ai',text,calculation:structuredClone(out.results[0]!)};
  const sections=out.results.map((calculation,i)=>{
   const payment=calculation.input.payment==='annuity'?'аннуитетный':'дифференцированный';
   const strategy=uniformPrepaymentStrategy(calculation.input);
   const strategyLabel=strategy==='reduce_term'?' · уменьшение срока':strategy==='reduce_payment'?' · уменьшение платежа':'';
   return {index:i+1,label:'Вариант '+(i+1)+' · '+payment+strategyLabel,calculation:structuredClone(calculation)};
  });
  return {registryVersion,mode:'ai',text,report:{version:'cashneuro-report/1',facts:[],narrative:[],sections}};
 }
 if(result.status==='waiting'&&result.preparation.status==='waiting')return unavailable('Для расчёта уточните: '+result.preparation.missing.map(f=>fields[f]??'условие расчёта').join(', ')+'.',result.preparation.code,true);
 if(result.status==='explanation'&&result.preparation.status==='explanation'){
  const p=result.preparation;
  if(p.subject.kind==='concept'){const local=nextInformationText(p.subject.question);if(local)return {registryVersion,mode:'ai',text:local};}
  if(p.subject.kind==='result'&&p.historical?.kind==='calculation')return {registryVersion,mode:'ai',text:'Это сохранённый расчёт по указанным тогда условиям. '+calculatorText(p.historical.result),calculation:structuredClone(p.historical.result)};
  if(p.subject.kind==='result'&&p.historical?.kind==='loan')return {registryVersion,mode:'ai',text:'Это сохранённый расчёт по условиям того вопроса. '+p.historical.results.map((r,i)=>'Вариант '+(i+1)+': проценты за весь срок '+factDisplay(r.interestMinor,'money')+', всего выплат '+factDisplay(r.totalPaidMinor,'money')+'.').join(' ')};
  if(p.subject.kind==='result'&&p.historical?.kind==='read')return {registryVersion,mode:'ai',text:'Это сохранённый результат по выбранным тогда условиям. '+p.historical.result.analysis+' При новом расчёте используются актуальные операции.'};
  if(p.subject.kind==='concept'&&/аннуитет|дифференц|тип.{0,15}плат[её]ж/iu.test(p.subject.question))return {registryVersion,mode:'ai',text:'При аннуитетном кредите регулярный платёж обычно одинаковый: сначала больше процентов, затем больше погашение долга. При дифференцированном основной долг гасится равными частями, а проценты и общий платёж уменьшаются. Тип платежа указан в кредитном договоре и графике банка. Для сравнения нужны одинаковые сумма, ставка, срок и дополнительные условия.'};
  return unavailable('Уточните, какой термин или сохранённый результат нужно объяснить. Сейчас доступны объяснения типов кредитных платежей и выполненных расчётов.','NEXT_EXPLANATION_UNSUPPORTED',true);
 }
 if(result.status==='unrelated')return {registryVersion,mode:'redirect',text:'Я помогаю разбираться в финансах. Спросите о расходах, доходах или кредитном расчёте.'};
 if(result.status==='ambiguous')return unavailable('Уточните, что нужно посчитать или сравнить и за какой период.','MEANING_UNCLEAR',true);
 const code='code'in result?result.code:result.preparation.status==='unsupported'?result.preparation.code:'NEXT_RESULT_INVALID';
 if(code==='TASK_DEPOSIT_COMPARISON_BASIS_MISMATCH')return unavailable('Для сопоставимого сравнения выберите вклады с одинаковой начальной суммой, сроком и пополнениями.',code,true);
 if(code==='TASK_CHANGE_SCOPE_REQUIRED'||code==='ASSISTANT_CHANGE_SCOPE_REQUIRED')return unavailable('Уточните выборку: сначала выведите нужные операции по актуальным данным.','TASK_CHANGE_SCOPE_REQUIRED',true);
 if(code==='ASSISTANT_CHANGE_NEEDS_CHOICE')return unavailable('Уточните название или условия изменения.','ASSISTANT_CHANGE_NEEDS_CHOICE',true);
 if(/DELIVERY_UNKNOWN|RECONCILIATION_REQUIRED/.test(code))return unavailable('Не удалось подтвердить расход по обращению к ИИ. Сохранённый резерв требует сверки; новая отправка заблокирована.',code);
 if(/COST_EXHAUSTED|BUDGET_EXHAUSTED/.test(code))return unavailable('Доступный лимит расходов исчерпан. Проверьте лимит Анализатора.',code);
 return unavailable(result.status==='unsupported'?'Эта просьба пока не поддерживается целиком. Уточните задачу.':'Не удалось подтвердить полный и корректный результат. Уточните условия вопроса.',code);
}
