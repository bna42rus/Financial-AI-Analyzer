/** Union of internally reconciled declared intervals, not bank attestation. */
import {dateFact} from './model.ts';
export type CalendarBasis='operation'|'posted';
export type DayRange={from:string;through:string};
export type StatementInterval=DayRange&{accountId:string;fileId:string;reconciled:boolean;balanceConflict?:true};
export type CoverageAccount={accountId:string;label:string;declaredFiles:number;reconciledFiles:number;coveredDays:number;overlapDays:number;uncovered:DayRange[];balanceConflictFiles?:number};
export type StatementCoverage=DayRange&{version:'statement-coverage/1';basis?:CalendarBasis;days:number;accounts:CoverageAccount[];limited:boolean};
const dayMs=86400000;
/** Internal monthly history is bounded to 600 calendar months. Existing
 * public coverage and budget endpoints retain their own shorter windows. */
export const maxStatementCoverageDays=18300;
function index(value:string){dateFact({precision:'day',date:value});return Date.parse(value+'T00:00:00Z')/dayMs;}
const iso=(n:number)=>new Date(n*dayMs).toISOString().slice(0,10);
export function statementCoverage(range:DayRange,accounts:readonly {id:string;name:string}[],intervals:readonly StatementInterval[],limited=false,basis:CalendarBasis='operation'):StatementCoverage{
 if((basis!=='operation'&&basis!=='posted')||typeof limited!=='boolean'||!Array.isArray(accounts)||!Array.isArray(intervals)||accounts.some(a=>!a||typeof a.id!=='string'||!a.id.trim()||typeof a.name!=='string'))throw new TypeError('INVALID_COVERAGE_SCOPE');
 const a=index(range.from),b=index(range.through),days=b-a+1;
 if(!Number.isInteger(days)||days<1||days>maxStatementCoverageDays||new Set(accounts.map(x=>x.id)).size!==accounts.length)throw new TypeError('INVALID_COVERAGE_SCOPE');
 // Bounded presentation and work. A truncated set must never prove full coverage.
 const selected=accounts.slice(0,100);limited=limited||accounts.length>selected.length||intervals.length>1000;
 const candidates=limited?[]:intervals;
 const seen=new Set<string>();
 const grouped=new Map<string,StatementInterval[]>();
 for(const v of candidates){
  if(!v||typeof v.fileId!=='string'||!v.fileId.trim()||typeof v.accountId!=='string'||!v.accountId.trim()||typeof v.reconciled!=='boolean'||(v.balanceConflict!==undefined&&v.balanceConflict!==true))throw new TypeError('INVALID_COVERAGE_INTERVAL');
  if(seen.has(v.fileId))throw new TypeError('DUPLICATE_STATEMENT_FILE');seen.add(v.fileId);
  if(index(v.from)>index(v.through))throw new TypeError('INVALID_COVERAGE_INTERVAL');
  const list=grouped.get(v.accountId)??[];list.push(v);grouped.set(v.accountId,list);
 }
 return {...range,version:'statement-coverage/1',...(basis==='posted'?{basis}:{}),days,limited,accounts:selected.map(account=>{
  const counts=new Int32Array(days+1);
  let declaredFiles=0,reconciledFiles=0,balanceConflictFiles=0;
  for(const v of grouped.get(account.id)??[]){
   const left=Math.max(a,index(v.from)),right=Math.min(b,index(v.through));if(left>right)continue;
   declaredFiles++;if(v.balanceConflict){balanceConflictFiles++;continue;}if(!v.reconciled)continue;reconciledFiles++;
   counts[left-a]!++;counts[right-a+1]!--;
  }
  // Prefix sums, not one increment per day per imported file.
  for(let i=1;i<days;i++)counts[i]!+=counts[i-1]!;
  const uncovered:DayRange[]=[];
  for(let i=0;i<days;i++)if(counts[i]===0){
   const start=i;while(i+1<days&&counts[i+1]===0)i++;
   uncovered.push({from:iso(a+start),through:iso(a+i)});
  }
  return {accountId:account.id,label:account.name,declaredFiles,reconciledFiles,coveredDays:counts.filter(n=>n>0).length,overlapDays:counts.filter(n=>n>1).length,uncovered,...(balanceConflictFiles?{balanceConflictFiles}:{})};
 })};
}
export function statementCoverageText(c:StatementCoverage){
 if(c.limited)return 'Покрытие выписками: объём проверки превышает допустимую выборку; полнота неизвестна.';
 if(!c.accounts.length)return 'Покрытие выписками: нет известных счетов для проверки.';
 const full=c.accounts.filter(a=>a.coveredDays===c.days).length;
 return ['Покрытие по периодам выписок'+(c.basis==='posted'?' (по дате проводки)':'')+': '+full+' из '+c.accounts.length+' известных счетов имеют непрерывный заявленный период со сверенными строками.',
 ...c.accounts.slice(0,12).map(a=>a.label+': '+(a.coveredDays===0?'покрытие не подтверждено'+(a.declaredFiles?' (есть заявленные периоды без достаточной сверки)':''):a.coveredDays+' из '+c.days+' дней'+(a.overlapDays?', пересечение '+a.overlapDays+' дн.':'')+(a.uncovered.length?'; непроверенные интервалы: '+a.uncovered.slice(0,3).map(r=>r.from+' — '+r.through).join('; ')+(a.uncovered.length>3?'; ещё '+(a.uncovered.length-3):''):''))+'.'),
 ...c.accounts.filter(a=>a.balanceConflictFiles).slice(0,12).map(a=>a.label+': противоречивые остатки между выписками; '+a.balanceConflictFiles+' файлов не подтверждают покрытие.'),
 c.accounts.length>12?'Показаны первые 12 счетов.':'',
 'Сверка подтверждает только заявленные даты и сохранённые строки файла, а не подлинность выписки, отсутствие других счетов или всех расходов. Пропуски не означают нулевые расходы.'].filter(Boolean).join('\n');
}

/** Coverage is evidence of reconciled declared intervals on known accounts,
 * not of bank authenticity or household completeness. Keep this distinction
 * even if every known account covers the requested dates. */
export type StatementCoverageStatus='unverified'|'partial'|'reconciled';
export type StatementCoverageAssessment=DayRange&{basis?:CalendarBasis;status:StatementCoverageStatus;knownAccounts:number;reconciledAccounts:number;coveredAccountDays:number;requiredAccountDays:number};
const invalid=():never=>{throw new TypeError('INVALID_COVERAGE_EVIDENCE');};
export function assessStatementCoverage(c:StatementCoverage|undefined,range:DayRange,basis:CalendarBasis='operation'):StatementCoverageAssessment{
 const from=index(range.from),through=index(range.through),days=through-from+1;
 if(days<1||days>maxStatementCoverageDays)return invalid();
 if(basis!=='operation'&&basis!=='posted')return invalid();
 const marker=basis==='posted'?{basis}:{};
 const unknown={...range,...marker,status:'unverified' as const,knownAccounts:0,reconciledAccounts:0,coveredAccountDays:0,requiredAccountDays:0};
 if(!c)return unknown;
 const start=index(c.from),end=index(c.through);
 if(c.version!=='statement-coverage/1'||(c.basis===undefined?'operation':c.basis)!==basis||c.days!==end-start+1||c.days<1||c.days>maxStatementCoverageDays||from<start||through>end||typeof c.limited!=='boolean'||!Array.isArray(c.accounts)||c.accounts.length>100)return invalid();
 const ids=new Set<string>();
 let coveredAccountDays=0,reconciledAccounts=0;
 const count=(n:number,max:number)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 for(const a of c.accounts){
  if(!a||typeof a.accountId!=='string'||!a.accountId.trim()||ids.has(a.accountId)||typeof a.label!=='string'||!count(a.declaredFiles,1000)||!count(a.reconciledFiles,a.declaredFiles)||!count(a.coveredDays,c.days)||!count(a.overlapDays,a.coveredDays)||a.balanceConflictFiles!==undefined&&!count(a.balanceConflictFiles,a.declaredFiles-a.reconciledFiles)||!Array.isArray(a.uncovered)||a.uncovered.length>c.days||a.coveredDays>0&&a.reconciledFiles===0||a.overlapDays>0&&a.reconciledFiles<2)return invalid();
  ids.add(a.accountId);
  let missing=0,missingInWindow=0,previous=start-2;
  for(const gap of a.uncovered){
   if(!gap||typeof gap.from!=='string'||typeof gap.through!=='string')return invalid();
   const left=index(gap.from),right=index(gap.through);
   if(left>right||left<start||right>end||left<=previous+1)return invalid();
   previous=right;missing+=right-left+1;
   missingInWindow+=Math.max(0,Math.min(right,through)-Math.max(left,from)+1);
  }
  if(a.coveredDays!==c.days-missing||c.limited&&(a.coveredDays!==0||a.declaredFiles!==0||a.reconciledFiles!==0)||a.reconciledFiles>0&&a.coveredDays===0)return invalid();
  const covered=days-missingInWindow;
  coveredAccountDays+=covered;
  if(covered===days)reconciledAccounts++;
 }
 const knownAccounts=c.accounts.length,requiredAccountDays=knownAccounts*days;
 const status:StatementCoverageStatus=c.limited||!knownAccounts||!coveredAccountDays?'unverified':coveredAccountDays===requiredAccountDays?'reconciled':'partial';
 return {...range,...marker,status,knownAccounts,reconciledAccounts,coveredAccountDays,requiredAccountDays};
}
export function statementCoverageAssessmentText(a:StatementCoverageAssessment){
 if(a.status==='reconciled')return 'Заявленные интервалы сверены по всем '+a.knownAccounts+' известным счетам; это не подтверждает полноту личных финансов.';
 if(a.status==='partial')return 'Заявленное покрытие частичное: '+a.coveredAccountDays+' из '+a.requiredAccountDays+' счёто-дней; полностью сверено '+a.reconciledAccounts+' из '+a.knownAccounts+' известных счетов.';
 return 'Покрытие заявленными сверенными интервалами не подтверждено.';
}

/** Pair the same offsets from the requested starts, retaining only dates
 * covered on every selected account in both periods. Disjoint covered runs
 * stay disjoint. Inactivity cannot create coverage. */
export function matchedStatementDays(coverage:StatementCoverage|undefined,before:DayRange,after:DayRange):[string[],string[]]{
 const matched:[string[],string[]]=[[],[]];
 if(!coverage||coverage.limited||!coverage.accounts.length)return matched;
 const from=index(before.from),second=index(after.from),through=index(after.through),firstEnd=index(before.through);
 if(firstEnd<from||through<second||firstEnd>=second)return matched;
 const fullRange={from:before.from,through:after.through};
 assessStatementCoverage(coverage,fullRange);
 const available=new Uint8Array(through-from+1);
 available.fill(1);
 for(const account of coverage.accounts)for(const gap of account.uncovered){
  const left=Math.max(from,index(gap.from))-from,right=Math.min(through,index(gap.through))-from;
  if(left<=right)available.fill(0,left,right+1);
 }
 for(let offset=0;offset<=Math.min(firstEnd-from,through-second);offset++)if(available[offset]&&available[second-from+offset]){
  matched[0].push(iso(from+offset));matched[1].push(iso(second+offset));
 }
 return matched;
}
