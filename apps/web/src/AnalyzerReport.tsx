import {lazy,Suspense} from 'react';
import type {ReportResult,ReportSection} from '../../../packages/analyzer/src/report';
import type {RecurringFlow} from '../../../packages/analyzer/src/recurring-flows';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations';
import type {FinanceState} from './finance-client';
import {metricNames} from '../../../packages/finance-core/src/overview';
import {countMetric} from '../../../packages/analyzer/src/analysis';
import {CalculatorDetails} from './CalculatorDetails';
import {FinancialSourcesDetails} from './FinancialSourcesDetails';
import {AnalyzerAnswerRows} from './AnalyzerAnswerRows';
import {AnalyzerAnalysis} from './AnalyzerAnalysis';
import {FilterContext} from './FilterContext';
import {formatMoney} from './demo/overview';
import base from './App.module.css';
import styles from './ServerAnalyzer.module.css';
const Chart=lazy(()=>import('./OverviewChart'));
type ReportWorkspace=Readonly<{generation:string;revision:string}>;
const plainVerifiedFields=new Set(['mode','registryVersion','text','query','analysis','generation','revision','computedAt','timezone']);
function verifiedReportSectionText(s:ReportSection,state:ReportWorkspace):string|undefined{
 const a=s.answer;
 if(!a||s.error||a.mode!=='deterministic'||typeof a.text!=='string'||!a.text.trim()||
  Object.keys(s).some(k=>k!=='index'&&k!=='label'&&k!=='answer')||Object.keys(a).some(k=>!plainVerifiedFields.has(k))||
  a.generation!==undefined&&a.generation!==state.generation||a.revision!==undefined&&a.revision!==state.revision)return;
 return a.text;
}

/** A verified report might repeat its exact section bodies as a flat lead.
 * Remove only that exact prefix after ensuring every section will render.
 * Any extra conclusion/limit and any nonmatching lead remain verbatim. */
export function verifiedReportLead(text:string,report:ReportResult,state:ReportWorkspace){
 if(!report.sections.length)return text;
 const blocks=report.sections.map(s=>{
  const body=verifiedReportSectionText(s,state)??(s.error&&!s.answer&&Object.keys(s).every(k=>k==='index'||k==='label'||k==='error')?s.error.text:undefined);
  return typeof body==='string'&&body.trim()?s.label+': '+body:null;
 });
 if(blocks.some(b=>b===null))return text;
 const exact=blocks.join('\n');
 return text===exact?'':text.startsWith(exact+'\n')?text.slice(exact.length+1):text;
}
export function AnalyzerReport({id,value,state,onOpen,onConfirmFlow,showCharts=true,showTables=true,historical=false,verifiedSections=false}:{showCharts?:boolean;showTables?:boolean;historical?:boolean;verifiedSections?:boolean;id:string;value:ReportResult;state:FinanceState;onOpen:(filter:OperationsFilter,name:string)=>void;onConfirmFlow?:(flow:RecurringFlow)=>void}){
 const loans=value.sections.flatMap(s=>s.calculation?.kind==='loan'?[{label:s.label,value:s.calculation}]:[]);
 // Only the server can prove comparability and select the criterion.
 return <section className={styles.analysis} aria-label="Связанный финансовый ответ">
  {value.narrative.map((b,i)=><p key={i} className={b.kind==='limitation'?styles.analysisNote:undefined}>{b.text}</p>)}
  {showTables&&loans.length>1&&<><div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Сравнение кредитных расчётов"><table><thead><tr><th>Расчёт</th><th>Первый обычный платёж</th><th>Последний обычный платёж</th><th>Проценты за весь срок</th><th>Всего выплат</th><th>Месяцев</th></tr></thead><tbody>{loans.map((s,i)=><tr key={i}><th scope="row">{s.label}</th><td>{formatMoney(s.value.regularPaymentMinor)}</td><td>{formatMoney(s.value.rows.at(-1)!.paymentMinor)}</td><td>{formatMoney(s.value.interestMinor)}</td><td>{formatMoney(s.value.totalPaidMinor)}</td><td>{s.value.months}</td></tr>)}</tbody></table></div></>}
  {value.sections.filter(s=>s.budgets||s.answer||s.calculation||s.derived||s.sources||s.error).map(s=>{const a=s.answer,q=a?.query,r=a?.result,sectionFormat=a?.presentation?.format,sectionHistorical=historical||!!(a?.revision&&a.revision!==state.revision)||!!(a?.generation&&a.generation!==state.generation),verifiedText=verifiedSections&&!sectionHistorical?verifiedReportSectionText(s,state):undefined;return <section key={s.index} className={styles.reportSection} aria-label={s.label}><h3>{s.label}</h3>
   {s.error&&<p className={base.error} role="alert">{s.error.text}</p>}
   {verifiedText&&<p>{verifiedText}</p>}
   {s.budgets&&<>{!s.budgets.items.length?<p>По условиям бюджетов нет.</p>:
    <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="План и факт бюджетов">
     <table><thead><tr><th>Бюджет</th><th>Лимит</th><th>Учтено</th><th>Остаток</th>
      {s.budgets.view==='forecast'&&<th>Оценка до конца периода</th>}
      {s.budgets.view==='weekly'&&<th>Недельный ориентир</th>}
     </tr></thead><tbody>{s.budgets.items.map(b=><tr key={b.id}>
      <td><button className={base.linkButton} onClick={()=>onOpen(b.filter,b.name)}>{b.name}</button>{!b.enabled&&<small> · выключен</small>}<small> · {b.period.from} — {b.period.through}</small></td>
      <td>{b.indicator?formatMoney(b.indicator.limitMinor):b.upcomingLimit?formatMoney(b.upcomingLimit.limitMinor)+' с '+b.upcomingLimit.from:'Не задан'}</td>
      <td>{b.indicator?formatMoney(b.indicator.usedMinor):'—'}
       {b.indicator&&b.basis&&<small> · Расходы до возвратов {formatMoney(b.summary.grossExpensesMinor)}{b.basis==='net'
        ?' − возвраты и компенсации '+formatMoney(b.summary.expenseReductionsMinor)
        :' без вычета возвратов'}{BigInt(b.indicator.excessRefundMinor)>0n&&' · учтённые расходы ограничены нулём'}</small>}
      </td>
      <td>{b.indicator?(b.indicator.exceeded?'Превышение '+formatMoney(b.indicator.overMinor):formatMoney(b.indicator.remainingMinor)):'—'}</td>
      {s.budgets?.view==='forecast'&&<td>{b.projection?<>{formatMoney(b.projection.projectedMinor)}
       <small> · условный темп на {b.projection.asOf}</small>{BigInt(b.projection.overMinor)>0n&&<small> · на {formatMoney(b.projection.overMinor)} выше лимита</small>}</>:'Нет оценки'}{b.scenarioQuality?.historical&&<small> · исторический стресс: {formatMoney(b.scenarioQuality.historical.stressMinor)}{BigInt(b.scenarioQuality.historical.overMinor)>0n?' · превышение '+formatMoney(b.scenarioQuality.historical.overMinor):''}</small>}{b.scenarioQuality&&<small> · {b.scenarioQuality.status==='reconciled'?'заявленные интервалы сверены':b.scenarioQuality.status==='partial'?'частичное покрытие':'покрытие не подтверждено'}</small>}</td>}
      {s.budgets?.view==='weekly'&&<td>{b.weeklyMinor===undefined?'Нет оценки':formatMoney(b.weeklyMinor)}{b.scenarioQuality&&<small> · {b.scenarioQuality.status==='reconciled'?'заявленные интервалы сверены':'условно: неполное или неизвестное покрытие'}</small>}</td>}
     </tr>)}</tbody></table>
    </div>}{s.budgets.items.some(b=>b.scenarioQuality)&&<details><summary>Качество исходных данных и исторический сценарий</summary>{s.budgets.items.filter(b=>b.scenarioQuality).map(b=><div key={b.id}><p>{b.name}: {b.scenarioQuality!.notice}</p>{b.scenarioQuality!.historical&&<p>Предыдущие периоды: {b.scenarioQuality!.historical!.periods.map(p=>p.from+' — '+p.through+': '+formatMoney(p.usedMinor)).join('; ')}.</p>}</div>)}</details>}<p className={styles.analysisNote}>{s.budgets.notice}</p></>}
   {s.calculation&&<CalculatorDetails value={s.calculation} showChart={showCharts}/>}
   {s.sources&&<><p>{s.sources.sources.flatMap(s=>s.facts.filter(f=>!['Номинал','Курс в рублях за номинал'].includes(f.label)).map(f=>f.label+' — '+f.value)).join('; ')}</p><FinancialSourcesDetails value={s.sources}/></>}
   {s.derived&&<><p className={styles.derivedValue}>{s.derived.display}</p><details><summary>Как рассчитано</summary>{s.derivation&&<p>{s.derivation.left} {({sum:'+',difference:'−',multiply:'×',divide:'÷',ratio:'÷',percentage:'×'} as Record<string,string>)[s.derivation.operation]} {s.derivation.right}{s.derivation.operation==='ratio'?' × 100%':''} = {s.derived.display}.</p>}<p>Использованы проверенные результаты предыдущих шагов и явно заданные параметры. Округление до ближайшей копейки; проценты — до сотой доли.</p></details></>}
   {a&&q&&r&&<><p className={styles.derivedValue}>{q.options?.groupFilter?'Исходная выборка · ':''}{a.analysis?.value===null?'Нет данных':countMetric(q.metric)?a.analysis?.value??r.totals[q.metric]??'0':formatMoney(a.analysis?.value??r.totals[q.metric]??'0')}</p>{a.analysis&&<AnalyzerAnalysis value={a.analysis} onOpen={onOpen} onConfirmFlow={sectionHistorical?undefined:onConfirmFlow}/>} {showCharts&&!['number','table'].includes(sectionFormat??'auto')&&a.widget&&r.chart!=='table'&&q.grouping!=='none'&&r.points.length>1&&<Suspense fallback={<p role="status">Загружаем график…</p>}><Chart widget={a.widget} result={r} onPoint={p=>onOpen(p.filter,p.label)}/></Suspense>}{showTables&&sectionFormat!=='number'&&q.grouping!=='none'&&<AnalyzerAnswerRows id={id} section={s.index} query={q} result={r} onOpen={onOpen} historical={sectionHistorical}/>}<details><summary>Как рассчитано</summary><p>{metricNames[q.metric]}. {r.analysis}</p><FilterContext filter={r.filter} state={state}/><p>На основе {r.operationCount} операций · {a.accountCount??0} счетов. {a.computedAt?'Рассчитано '+new Date(a.computedAt).toLocaleString('ru-RU',a.timezone?{timeZone:a.timezone}:undefined):''}</p></details><button type="button" className={base.linkButton} onClick={()=>onOpen({...r.filter,metric:q.metric},s.label)}>Открыть в Операциях</button></>}
  </section>;})}
 </section>;
}
