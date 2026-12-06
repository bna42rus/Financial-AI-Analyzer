/** Union of internally reconciled declared intervals, not bank attestation. */
import {dateFact} from './model.ts';
export type DayRange={from:string;through:string};
export type StatementInterval=DayRange&{accountId:string;fileId:string;reconciled:boolean};
export type CoverageAccount={accountId:string;label:string;declaredFiles:number;reconciledFiles:number;coveredDays:number;overlapDays:number;uncovered:DayRange[]};
export type StatementCoverage=DayRange&{version:'statement-coverage/1';days:number;accounts:CoverageAccount[];limited:boolean};
const dayMs=86400000;
function index(value:string){dateFact({precision:'day',date:value});return Date.parse(value+'T00:00:00Z')/dayMs;}
const iso=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);
export function statementCoverage(range:DayRange,accounts:readonly {id:string;name:string}[],intervals:readonly StatementInterval[],limited=false):StatementCoverage{
 const a=index(range.from),b=index(range.through),days=b-a+1;
 if(!Number.isInteger(days)||days<1||days>366||new Set(accounts.map(x=>x.id)).size!==accounts.length)throw new TypeError('INVALID_COVERAGE_SCOPE');
 // Bounded presentation and work. A truncated set must never prove full coverage.
 const selected=accounts.slice(0,100);limited=limited||accounts.length>selected.length||intervals.length>1000;
 const candidates=limited?[]:intervals;
 const seen=new Set<string>();
 const grouped=new Map<string,StatementInterval[]>();
 for(const v of candidates){
  if(seen.has(v.fileId))throw new TypeError('DUPLICATE_STATEMENT_FILE');seen.add(v.fileId);
  if(index(v.from)>index(v.through))throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const list=grouped.get(v.accountId)??[];list.push(v);grouped.set(v.accountId,list);
 }
 return {...range,version:'statement-coverage/1',days,limited,accounts:selected.map(account=>{
  const counts=Array<number>(days).fill(0);
  let declaredFiles=0,reconciledFiles=0;
  for(const v of grouped.get(account.id)??[]){
   const left=Math.max(a,index(v.from)),right=Math.min(b,index(v.through));if(left>right)continue;
   declaredFiles++;if(!v.reconciled)continue;reconciledFiles++;
   for(let i=left;i<=right;i++)counts[i-a]!++;
  }
  const uncovered:DayRange[]=[];
  for(let i=0;i<days;i++)if(counts[i]===0){
   const start=i;while(i+1<days&&counts[i+1]===0)i++;
   uncovered.push({from:iso(a+start),through:iso(a+i)});
  }
  return {accountId:account.id,label:account.name,declaredFiles,reconciledFiles,coveredDays:counts.filter(n=>n>0).length,overlapDays:counts.filter(n=>n>1).length,uncovered};
 })};
}
export function statementCoverageText(c:StatementCoverage){
 if(c.limited)return 'Покрытие выписками: объём проверки превышает допустимую выборку; полнота неизвестна.';
 if(!c.accounts.length)return 'Покрытие выписками: нет известных счетов для проверки.';
 const full=c.accounts.filter(a=>a.coveredDays===c.days).length;
 return ['Покрытие по периодам выписок: '+full+' из '+c.accounts.length+' известных счетов имеют непрерывный заявленный период со сверенными строками.',
 ...c.accounts.slice(0,12).map(a=>a.label+': '+(a.coveredDays===0?'покрытие не подтверждено'+(a.declaredFiles?' (есть заявленные периоды без достаточной сверки)':''):a.coveredDays+' из '+c.days+' дней'+(a.overlapDays?', пересечение '+a.overlapDays+' дн.':'')+(a.uncovered.length?'; непроверенные интервалы: '+a.uncovered.slice(0,3).map(r=>r.from+' — '+r.through).join('; ')+(a.uncovered.length>3?'; ещё '+(a.uncovered.length-3):''):''))+'.'),
 c.accounts.length>12?'Показаны первые 12 счетов.':'',
 'Сверка подтверждает только заявленные даты и сохранённые строки файла, а не подлинность выписки, отсутствие других счетов или всех расходов. Пропуски не означают нулевые расходы.'].filter(Boolean).join('\n');
}
