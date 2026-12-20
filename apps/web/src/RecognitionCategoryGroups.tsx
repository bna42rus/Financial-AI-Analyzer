import {factDisplay} from '../../../packages/analyzer/src/fact-display';
import type {Answer,Message,RecognitionCategoryGroups as CategoryDisplay} from '../../../packages/analyzer/src/types';
import {dateFact} from '../../../packages/finance-core/src/model';
import {analyzerTaskMessageDisplay,hasRecognitionTranscriptDisplay} from './analyzer-task-reply';
import styles from './RecognitionCategoryGroups.module.css';

type Workspace=Readonly<{generation:string;revision:string}>;
const decimal=/^(?:0|-?[1-9][0-9]{0,62})$(?![\s\S])/u;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype;
const fields=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>record(v)&&
 Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const money=(v:unknown):v is string=>typeof v==='string'&&decimal.test(v)&&v!=='0';
const boundedText=(v:unknown,limit:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=limit&&
 v.trim()===v&&!/[\p{Cc}\p{Cf}]/u.test(v);
const captionKey=(v:string)=>v.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const nbsp=(v:string)=>v.replace(/[\u00a0\u202f]/gu,' ');
function day(v:unknown):v is string{
 if(typeof v!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}$(?![\s\S])/u.test(v))return false;
 try{dateFact({precision:'day',date:v});return true;}catch{return false;}
}
const displayDay=(v:string)=>v.split('-').reverse().join('.');
type Row=Readonly<{label:string;amountMinor:string}>;
type Presentation=Readonly<{merchant:boolean;caption:string;totalLabel:string;from:string;through:string;totalMinor:string;rows:readonly Row[];notes:readonly string[];extraText:string}>;
const shape=['version','metric','unit','totalMinor','groups','coverageBasis','sourceCoverage'] as const;

/** Display-only projection. It is never consumed by a query or a finance
 * action. Invalid or changed contracts keep the authoritative text instead. */
function view(answer:Answer):Presentation|null{
 const merchant=Object.hasOwn(answer,'merchantGroups');
 if(merchant&&Object.hasOwn(answer,'categoryGroups'))return null;
 const d:unknown=merchant?answer.merchantGroups:answer.categoryGroups,q=answer.query,a=answer.analysis;
 if((answer.mode!=='deterministic'&&answer.mode!=='ai')||!fields(d,shape)||
   d.version!==(merchant?'cashneuro-merchant-ledger-display/1':'cashneuro-category-ledger-display/1')||(d.metric!=='income'&&d.metric!=='expenses')||
   d.unit!=='RUB'||!(money(d.totalMinor)||d.sourceCoverage==='reconciled'&&d.totalMinor==='0')||d.coverageBasis!=='declared_source_dates'||
   !['unverified','partial','reconciled'].includes(d.sourceCoverage as CategoryDisplay['sourceCoverage'])||
   !Array.isArray(d.groups)||(!d.groups.length&&d.sourceCoverage!=='reconciled')||d.groups.length>50||
   !q||q.name!=='query_finances'||q.metric!==d.metric||q.grouping!==(merchant?'merchant':'category')||q.comparison!=='none'||
   !fields(q.filter,['from','through'])||!day(q.filter.from)||!day(q.filter.through)||q.filter.from>q.filter.through||
   !a||a.version!=='cashneuro-analysis/1'||a.statistic!=='sum'||a.unit!=='money'||a.sum!==d.totalMinor||a.value!==d.totalMinor||
   !Array.isArray(a.notes)||!a.notes.length||a.notes.length>8||!a.notes.every(n=>boundedText(n,500))||
   answer.result!==undefined||answer.widget!==undefined||answer.proposal!==undefined||answer.report!==undefined||
   answer.calculation!==undefined||answer.sources!==undefined||answer.notice!==undefined)return null;
 const rows:Row[]=[],seen=new Set<string>();
 let total=0n,previous:bigint|undefined;
 for(const x of d.groups){
  if(!fields(x,['label','amountMinor'])||!boundedText(x.label,120)||!money(x.amountMinor))return null;
  const key=captionKey(x.label),amount=BigInt(x.amountMinor);
  if(!key||seen.has(key)||previous!==undefined&&amount>previous)return null;
  seen.add(key);total+=amount;previous=amount;rows.push({label:x.label,amountMinor:x.amountMinor});
 }
 // Conservation is a display validation only, not a financial result; use
 // the issued total and row amounts verbatim as the values shown below.
 if(total.toString()!==d.totalMinor)return null;
 const caption=(d.metric==='income'?'Доходы':'Расходы')+(merchant?' по продавцам':' по категориям'), {from,through}=q.filter;
 const listed=rows.map(({label,amountMinor})=>label+': '+factDisplay(amountMinor,'money')).join('; ');
 const totalLabel=d.sourceCoverage==='reconciled'?'Итог по сверенным выпискам':'Итог по известным операциям';
 const suffix=totalLabel+': '+factDisplay(d.totalMinor,'money')+'. '+(listed?listed+'. ':'')+a.notes.join(' ');
 const narratives=[caption+' по сохранённым операциям за период '+from+' — '+through+' включительно. '+suffix];
 // The period-edit answer uses an exclusive endpoint in its signed prose;
 // the table displays the same validated window with an inclusive last day.
 if(answer.followUp===true&&through<'9999-12-31'){
  const end=new Date(Date.parse(through)+86_400_000).toISOString().slice(0,10);
  narratives.push(caption+' за период с '+from+' до '+end+' (не включая). '+suffix);
 }
 // Replace only exact known narratives (ICU may use a different NBSP).
 // Preserve any attached warning, and keep unknown or mismatched prose whole.
 const actual=nbsp(answer.text);
 let extraText=answer.text;
 for(const narrative of narratives){
  const expected=nbsp(narrative);
  if(actual===expected){extraText='';break;}
  if(actual.startsWith(expected)&&/\s/u.test(actual[expected.length]??'')){
   extraText=answer.text.slice(expected.length).trim();break;
  }
 }
 return {merchant,caption,totalLabel,from,through,totalMinor:d.totalMinor,rows,notes:a.notes,extraText};
}

export function RecognitionCategoryGroups({message,workspace}:{message:Message;workspace:Workspace}){
 const {answer}=message;
 if(!hasRecognitionTranscriptDisplay(message)||analyzerTaskMessageDisplay(message,workspace)!=='normal'){
  return <p role="status">Этот отчёт недоступен. Для актуальных сумм выполните новый расчёт.</p>;
 }
 const display=view(answer);
 if(!display)return <p>{answer.text}</p>;
 return <section className={styles.grouping} aria-label={display.caption}>
  <p className={styles.period}>Период: <time dateTime={display.from}>{displayDay(display.from)}</time> — <time dateTime={display.through}>{displayDay(display.through)}</time> включительно.</p>
  <table className={styles.table}>
   <caption>{display.caption}</caption>
   <thead><tr><th scope="col">{display.merchant?'Продавец':'Категория'}</th><th scope="col">Сумма</th></tr></thead>
   <tbody>{display.rows.length?display.rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{factDisplay(row.amountMinor,'money')}</td></tr>):
    <tr><td colSpan={2}>{display.merchant?'Нет продавцов с ненулевой суммой.':'Нет категорий с ненулевой суммой.'}</td></tr>}</tbody>
   <tfoot><tr><th scope="row">{display.totalLabel}</th><td>{factDisplay(display.totalMinor,'money')}</td></tr></tfoot>
  </table>
  {display.notes.map((note,index)=><p key={index} className={styles.note}>{note}</p>)}
  {display.extraText&&<p>{display.extraText}</p>}
 </section>;
}
