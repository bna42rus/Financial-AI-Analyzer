import {factDisplay} from '../../../packages/analyzer/src/fact-display';
import type {Message,RecognitionPurchaseList as PurchaseList} from '../../../packages/analyzer/src/types';
import {dateFact} from '../../../packages/finance-core/src/model';
import {POSTGRES_BIGINT_MAX} from '../../../packages/finance-core/src/money';
import {analyzerTaskMessageDisplay,hasRecognitionTranscriptDisplay} from './analyzer-task-reply';
import styles from './RecognitionPurchaseList.module.css';

const caption='Покупки, учтённые в расходах';
// An absolute operation can be one kopeck above the positive signed limit.
// Keep the bound positive: inlining a negative bigint under unary minus in
// the pinned production bundler emitted two adjacent minus signs.
const maxPurchaseMinor=POSTGRES_BIGINT_MAX+1n;
const integer=/^(?:0|-?[1-9][0-9]{0,23})$(?![\s\S])/u;
const minor=(v:unknown):v is string=>typeof v==='string'&&integer.test(v);
const keys=(v:unknown,want:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
 Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===want.length&&want.every(k=>Object.hasOwn(v,k));
function validDay(v:unknown):v is string{
 if(typeof v!=='string'||!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$(?![\s\S])/u.test(v))return false;
 try{dateFact({precision:'day',date:v});return true;}catch{return false;}
}

// No lookup, sorting, deduplication or reconstruction from the question. Equal
// displayed rows may represent different purchases. Sum only checks integrity.
function complete(value:unknown):value is PurchaseList{
 if(!keys(value,['version','rows','count','totalMinor'])||value.version!=='cashneuro-recognition-purchase-list/1'||
   !Array.isArray(value.rows)||value.rows.length>50||value.count!==value.rows.length||!minor(value.totalMinor))return false;
 let sum=0n,last='9999-12-31';
 for(const row of value.rows){
  if(!keys(row,['day','purchaseMinor','expenseMinor'])||!validDay(row.day)||row.day>last||
    !minor(row.purchaseMinor)||row.purchaseMinor.startsWith('-')||BigInt(row.purchaseMinor)>maxPurchaseMinor||!minor(row.expenseMinor))return false;
  last=row.day;sum+=BigInt(row.expenseMinor);
 }
 return sum.toString()===value.totalMinor;
}

const allowedAnswerKeys=new Set(['text','mode','registryVersion','generation','revision','computedAt','timezone','purchaseList']);
export function RecognitionPurchaseList({message,workspace}:{message:Message;workspace:{generation:string;revision:string}}){
 const {answer}=message;
 if(!hasRecognitionTranscriptDisplay(message)||analyzerTaskMessageDisplay(message,workspace)!=='normal'||
   answer.mode!=='deterministic'||!answer.text.trim()||!Object.keys(answer).every(k=>allowedAnswerKeys.has(k))||!complete(answer.purchaseList))
  return <p role="status">Полный список покупок не подтверждён. Выполните новый расчёт.</p>;
 const {rows}=answer.purchaseList;
 return <><p>{answer.text}</p>{!rows.length?<p>За указанный период нет покупок, подходящих под условие.</p>:
  <div className={styles.scroll} role="region" aria-label="Строки покупок" tabIndex={0}>
   <table className={styles.table}>
    <caption>{caption}</caption>
    <thead><tr><th scope="col">Дата</th><th scope="col">Полная сумма покупки</th><th scope="col">Учтено в расходах</th></tr></thead>
    <tbody>{rows.map((row,index)=><tr key={index}>
     <td><time dateTime={row.day}>{row.day.split('-').reverse().join('.')}</time></td>
     <td>{factDisplay(row.purchaseMinor,'money')}</td><td>{factDisplay(row.expenseMinor,'money')}</td>
    </tr>)}</tbody>
   </table>
  </div>}</>;
}
