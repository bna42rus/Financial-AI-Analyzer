import type {AnalysisResult} from '../../../packages/analyzer/src/analysis';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations';
import {formatMoney} from './demo/overview';
import styles from './ServerAnalyzer.module.css';
import base from './App.module.css';
export function AnalyzerAnalysis({value,onOpen}:{value:AnalysisResult;onOpen:(filter:OperationsFilter,name:string)=>void}){
 const strictSavings=value.savings?.some(entry=>entry.strictSavingMinor!==undefined);
 const change=(n:string)=>(BigInt(n)>0n?'+':'')+(value.unit==='money'?formatMoney(n):n);
 return <section className={styles.analysis} aria-label="Пояснения к расчёту">
  {value.comparison&&<><p>Изменение относительно периода сравнения: {change(value.comparison.difference)}.</p>{value.comparison.largestIncrease&&<p>Наибольший рост — <button className={base.linkButton} onClick={()=>onOpen(value.comparison!.largestIncrease!.filter,value.comparison!.largestIncrease!.label)}>{value.comparison.largestIncrease.label}</button>: {change(value.comparison.largestIncrease.difference)}.</p>}{value.comparison.largestDecrease&&<p>Наибольшее снижение — <button className={base.linkButton} onClick={()=>onOpen(value.comparison!.largestDecrease!.filter,value.comparison!.largestDecrease!.label)}>{value.comparison.largestDecrease.label}</button>: {change(value.comparison.largestDecrease.difference)}.</p>}</>}
  {value.savings&&<><h3>Где оценить возможность экономии</h3>{!value.savings.length?
   <p>В выбранных данных нет подходящих категорий для предложения. Можно указать статью расходов и процент сокращения.</p>:
   <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Сценарии экономии">
    <table><thead><tr><th>Категория</th><th>Расходы за период</th><th>{strictSavings?'Мягкий · 10%':'Сокращение на '+value.savings[0]!.reductionPercent+'%'}</th>{strictSavings&&<th>Строгий · 20%</th>}</tr></thead>
     <tbody>{value.savings.map(s=><tr key={JSON.stringify(s.filter)}><td><button className={base.linkButton} onClick={()=>onOpen(s.filter,s.label)}>{s.label}</button>{s.operationCount!==undefined&&<small> · {s.operationCount} оп.</small>}</td><td>{formatMoney(s.baseMinor)}</td><td>{formatMoney(s.savingMinor)}</td>{strictSavings&&<td>{s.strictSavingMinor===undefined?'—':formatMoney(s.strictSavingMinor)}</td>}</tr>)}</tbody>
    </table>
   </div>}</>}
  {value.recurringEstimate&&<p>Оценка регулярных платежей: <strong>{formatMoney(value.recurringEstimate.monthlyMinor)} в месяц</strong> и <strong>{formatMoney(value.recurringEstimate.yearlyMinor)} в год</strong>.</p>}
  {value.recurring&&<><h3>Повторные платежи для проверки</h3>{!value.recurring.length?<p>В выбранных данных повторных платежей одному магазину не найдено.</p>:
   <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Повторные платежи">
    <table><thead><tr><th>Получатель</th><th>Платежей</th><th>Медианная сумма</th><th>Наблюдение</th><th>Рост списания</th><th>Следующий платёж (оценка)</th></tr></thead>
     <tbody>{value.recurring.map(r=><tr key={r.merchant}>
      <td><button className={base.linkButton} onClick={()=>onOpen(r.filter,r.merchant)}>{r.merchant}</button>{r.category&&<small> · {r.category==='utilities'?'Коммунальные услуги':'Категория подписок'}</small>}</td>
      <td>{r.count}</td><td>{formatMoney(r.typicalMinor)}</td><td>{r.regular?'Похожий интервал: '+r.intervalDays+' дн.':'Регулярность не подтверждена'}{r.sameAmountCloseDates&&<div>Одинаковые суммы {r.sameAmountCloseDates.map(date=>date.split('-').reverse().join('.')).join(' и ')}</div>}</td>
      <td>{r.increase?`${formatMoney(r.increase.previousMinor)} → ${formatMoney(r.increase.lastMinor)}`:'—'}</td>
      <td>{r.nextDate?<time dateTime={r.nextDate}>{r.nextDate.split('-').reverse().join('.')}</time>:'—'}</td>
     </tr>)}</tbody>
    </table>
   </div>}</>}
  {value.notes.map((n,i)=><p key={i} className={styles.analysisNote}>{n}</p>)}
 </section>;
}
