import {factDisplay} from '../../../packages/analyzer/src/fact-display';
import type {Message} from '../../../packages/analyzer/src/types';
import {dateFact} from '../../../packages/finance-core/src/model';
import {analyzerTaskMessageDisplay,hasRecognitionTranscriptDisplay} from './analyzer-task-reply';
import styles from './RecognitionPurchaseList.module.css';

type OperationList=Readonly<{version:'cashneuro-recognition-operation-list/1';metric:'expenses'|'income';from:string;through:string;
 rows:readonly Readonly<{day:string;contributionMinor:string}>[]}>;
const money=/^(?:0|-?[1-9][0-9]{0,22})$(?![\s\S])/u;
const civilDay=/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u;
const metadata=new Set(['text','mode','registryVersion','generation','revision','computedAt','operationList']);
const keys=(v:unknown,want:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
 Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===want.length&&
 want.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return !!d?.enumerable&&Object.hasOwn(d,'value');});
function day(v:unknown):v is string{
 if(typeof v!=='string'||!civilDay.test(v))return false;
 try{return dateFact({precision:'day',date:v}).precision==='day';}catch{return false;}
}
const formatDay=(v:string)=>v.split('-').reverse().join('.');
function complete(v:unknown):v is OperationList{
 if(!keys(v,['version','metric','from','through','rows'])||v.version!=='cashneuro-recognition-operation-list/1'||
  (v.metric!=='expenses'&&v.metric!=='income')||!day(v.from)||!day(v.through)||v.from>v.through||
  (Date.parse(v.through)-Date.parse(v.from))/86400000>=366||!Array.isArray(v.rows)||v.rows.length>50||
  Reflect.ownKeys(v.rows).length!==v.rows.length+1)return false;
 let last:OperationList['rows'][number]|undefined;
 for(let i=0;i<v.rows.length;i++){
  const descriptor=Object.getOwnPropertyDescriptor(v.rows,String(i));if(!descriptor?.enumerable||!Object.hasOwn(descriptor,'value'))return false;
  const row=descriptor.value;
  if(!keys(row,['day','contributionMinor'])||!day(row.day)||row.day<v.from||row.day>v.through||
   typeof row.contributionMinor!=='string'||!money.test(row.contributionMinor)||
   last&&(row.day>last.day||row.day===last.day&&BigInt(row.contributionMinor)<BigInt(last.contributionMinor)))return false;
  last={day:row.day,contributionMinor:row.contributionMinor};
 }
 return true;
}

export function RecognitionOperationList({message,workspace,verifiedReload}:{message:Message;workspace:{generation:string;revision:string};verifiedReload:boolean}){
 const answer=message.answer as Message['answer']&{operationList?:unknown};
 if(!verifiedReload||!hasRecognitionTranscriptDisplay(message)||analyzerTaskMessageDisplay(message,workspace)!=='normal'||
  answer.mode!=='deterministic'||typeof answer.text!=='string'||!answer.text.trim()||
  !Reflect.ownKeys(answer).every(k=>typeof k==='string'&&metadata.has(k))||!complete(answer.operationList))
  return <p role="status">Полный список операций не подтверждён. Выполните новый запрос.</p>;
 const {metric,rows,from,through}=answer.operationList,expense=metric==='expenses';
 const label=expense?'Операции, учтённые в расходах':'Операции, учтённые в доходах';
 const contribution=expense?'Вклад в расходы':'Вклад в доходы';
 return <><p>Период: {formatDay(from)} — {formatDay(through)}</p>{!rows.length?<p>За указанный период нет операций, учтённых {expense?'в расходах':'в доходах'}.</p>:
  <div className={styles.scroll} role="region" aria-label={label} tabIndex={0}>
   <table className={styles.table}>
    <caption>{label}</caption>
    <thead><tr><th scope="col">Дата</th><th scope="col">{contribution}</th></tr></thead>
    <tbody>{rows.map((row,index)=><tr key={index}><td><time dateTime={row.day}>{formatDay(row.day)}</time></td>
     <td>{factDisplay(row.contributionMinor,'money')}</td></tr>)}</tbody>
   </table>
  </div>}</>;
}
