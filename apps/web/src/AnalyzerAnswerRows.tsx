import {countMetric} from '../../../packages/analyzer/src/analysis';
import {useRef,useState} from 'react';
import {appendAnalyzerRows} from './analyzer-task-reply';
import type {OverviewPoint,WidgetResult} from '../../../packages/finance-core/src/overview';
import type {Query} from '../../../packages/analyzer/src/registry';
import type {OperationsFilter} from '../../../packages/finance-core/src/operations';
import {formatMoney} from './demo/overview';
import {api} from './server-client';
import common from './App.module.css';
import styles from './ServerAnalyzer.module.css';

export function AnalyzerAnswerRows({id,section,query,result,onOpen,historical=false}:{id:string;section?:number;query:Query;result:WidgetResult;onOpen:(filter:OperationsFilter,name:string)=>void;historical?:boolean}){
 const [points,setPoints]=useState(result.points),[next,setNext]=useState<number|null>(result.points.length<result.groupCount?result.points.length:null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const inFlight=useRef(false),stale=useRef(historical);stale.current=historical;
 async function more(){if(next===null||inFlight.current||historical)return;inFlight.current=true;setBusy(true);setError('');try{const data=await api<{points:OverviewPoint[];nextOffset:number|null;total:number}>('/finance/analyzer-answer-rows',{answerId:id,offset:next,...(section!==undefined?{section}:{})});if(stale.current)return;const page=appendAnalyzerRows(points,result.groupCount,next,data);if(!page)throw new Error('Не удалось подтвердить остальные строки. Выполните новый расчёт.');setPoints(page.points);setNext(page.nextOffset);}catch(e){setError(e instanceof Error?e.message:'Не удалось показать остальные строки.');}finally{inFlight.current=false;setBusy(false);}}
 const display=(value:string|undefined)=>countMetric(query.metric)?(value??'0'):formatMoney(value??'0');
 return <div className={styles.tableWrap} tabIndex={0} role="region" aria-label="Значения ответа">
  <table><thead><tr><th>{({operation:'Операция',category:'Категория',subcategory:'Подкатегория',merchant:'Магазин',account:'Счёт',bank:'Банк',counterparty:'Контрагент',time:'Период',kind:'Тип',role:'Финансовый смысл',none:'Итого'})[query.grouping]}</th><th>Значение</th>{result.comparisonFilter&&<><th>Период сравнения</th><th>Изменение</th></>}</tr></thead>
  <tbody>{points.map(p=><tr key={p.key}><td><button className={common.linkButton} onClick={()=>onOpen(p.filter,p.label)}>{p.label}</button></td><td>{display(p.values[query.metric])}</td>{result.comparisonFilter&&<><td>{display(p.previous[query.metric])}</td><td>{BigInt(p.values[query.metric]??'0')>BigInt(p.previous[query.metric]??'0')?'+':''}{display((BigInt(p.values[query.metric]??'0')-BigInt(p.previous[query.metric]??'0')).toString())}</td></>}</tr>)}</tbody></table>
  {next!==null&&<div className={styles.answerRowsFooter}><span>Показано {points.length} из {result.groupCount}</span>{historical?<span>Для остальных строк выполните новый расчёт.</span>:<button type="button" className={common.button} disabled={busy} onClick={()=>void more()}>{busy?'Загружаем…':'Показать ещё'}</button>}</div>}
  {error&&<p className={common.error} role="alert">{error}</p>}
 </div>;
}
