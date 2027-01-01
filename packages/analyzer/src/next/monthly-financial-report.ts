import {canonicalFinancial,canonicalFilter,canonicalQuery} from './financial-equality.ts';
import {localOnlyQuestion} from './local-only.ts';
import {explicitNewTaskBody,runtimeReportClauses,sourceCompositionSignal} from './independent-composition.ts';
import type {State,Environment} from './tasks.ts';
import type {GlobalSnapshot} from '../task-context.ts';
import type {Answer} from '../types.ts';
import type {SimpleIntent} from './intent.ts';
import {intentVersion} from './intent.ts';
import {assertReadResultScope} from './composition-errors.ts';
import {sectionFacts} from '../report.ts';
import {parseTool} from '../registry.ts';
import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,historicalReadPeriodExpression as periodExpression} from './period.ts';
import {fullCalendarMonths} from '../../../finance-core/src/monthly-flow-evidence.ts';
export type MonthlyFinancialReport={kind:'month';from:string;through:string;observedThrough:string}|{kind:'clarify';reason:'period'|'future'};
export type MonthlyReportRequest=Extract<MonthlyFinancialReport,{kind:'month'}>;
export type StoredMonthlyReport={request:MonthlyReportRequest;global:GlobalSnapshot};
/** One shared calendar month, not separate guessed periods per section. */
export function monthlyFinancialReport(question:string,date:string):MonthlyFinancialReport|null{
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 const a=/^(?:собери|составь|покажи|сделай) (?:один |единый |общий |сводный |комплексный )?отчет (.+?): (?:расходы|траты), бюджеты и (?:выплаты|платежи) по кредитам$/u.exec(q);
 const b=/^(?:собери|составь|покажи|сделай) (?:один |единый |общий |сводный |комплексный )?(?:месячный отчет по|отчет по) (?:расходам|тратам), бюджетам и (?:выплатам|платежам) по кредитам(?: (за .+|с .+))?$/u.exec(q);
 if(a||b)return monthlyReportPeriod(a?.[1]??b?.[1]??'за месяц',date);
 // Order-independent recognition: the complete list must contain precisely
 // one expense, one budget and one actual loan-payment role.
 const head=/^(?:(за .+?) )?(?:собери|составь|покажи|сделай|подготовь) (?:(?:один|единый|общий|сводный|комплексный|месячный) )?отчет(?: по| о)?\s*(.*)$/u.exec(q);
 if(!head)return null;
 const classify=(part:string)=>/^(?:расходы|расходам|расходах|трат[ыа]м?|тратах|затраты|затратам|затратах)$/u.test(part)?'expenses':
  /^(?:бюджеты|бюджетам|бюджетах|исполнение бюджетов|исполнению бюджетов|исполнении бюджетов)$/u.test(part)?'budgets':
  /^(?:(?:выплаты|выплатам|выплатах|платежи|платежам|платежах) по кредитам|кредитные платежи|кредитным платежам|кредитных платежах)$/u.test(part)?'loan_payments':null;
 const check=(list:string)=>{const roles=list.split(/\s*(?:,\s*(?:и\s+)?|\s+и\s+)\s*/u).map(classify);return roles.length===3&&roles.every(Boolean)&&new Set(roles).size===3;};
 const body=head[2]!.trim(),colon=body.indexOf(':');
 if(colon>=0){const period=body.slice(0,colon).trim(),list=body.slice(colon+1).trim();return !head[1]&&check(list)?monthlyReportPeriod(period,date):null;}
 if(head[1])return check(body)?monthlyReportPeriod(head[1],date):null;
 if(check(body))return monthlyReportPeriod('за месяц',date);
 for(const m of body.matchAll(/ (?:за|с) /gu)){const at=m.index!;if(check(body.slice(0,at)))return monthlyReportPeriod(body.slice(at+1),date);}
 return null;
}
function monthlyReportPeriod(period:string,date:string,previous?:MonthlyReportRequest):MonthlyFinancialReport{
 if(period==='за месяц'||period==='за прошлый месяц'||period==='за предыдущий месяц'){
  const d=new Date(date+'T00:00:00Z');d.setUTCDate(0);const through=d.toISOString().slice(0,10);return {kind:'month',from:through.slice(0,7)+'-01',through,observedThrough:through};
 }
 try{
  const reference=previous?{from:previous.from,through:previous.through}:{};
  const anchor=previous&&/^(?:за |в )?\p{L}+$/u.test(period)?previous.from:date;
  if(!isExactPeriodLiteral(period,anchor,reference))return {kind:'clarify',reason:'period'};
  const {from,through}=periodExpression(period,period,anchor,reference);
  if(!from||!through||fullCalendarMonths({from,through})!==1)return {kind:'clarify',reason:'period'};
  return from>date?{kind:'clarify',reason:'future'}:{kind:'month',from,through,observedThrough:through<date?through:date};
 }catch{return {kind:'clarify',reason:'period'};}
}


/** Reproduce the full local request, including an explicit period change
 * or replay. No financial results or filter IDs are accepted from a model. */
export function localMonthlyReportPlan(env:Environment,state:State){
 if(state.running||state.failure)return null;
 const text=localOnlyQuestion(env.question)??env.question,fresh=explicitNewTaskBody(text);
 if(state.pending&&fresh===null||runtimeReportClauses(fresh??text)||sourceCompositionSignal(fresh??text))return null;
 const prior=fresh===null?state.history.find(t=>t.handle===state.active):undefined;
 const saved=prior?.kind==='read_report'?prior.monthly:undefined;
 let request=monthlyFinancialReport(fresh??text,env.date),parent:string|null=null;
 if(!request&&saved){
  const q=foldSource(text).replace(/[.!?]+$/u,'');
  const repeat=/^(?:пересчитай|обнови|повтори) (?:этот |тот же |месячный )?отчет$/u.test(q);
  const edit=/^(?:(?:а |и )?(?:теперь )?|(?:покажи|сделай|собери) (?:тот же |этот )?отчет )(за .+|с .+)$/u.exec(q);
  if(!repeat&&!edit)return null;
  if(edit&&!isExactPeriodLiteral(edit[1]!,saved.request.from,{from:saved.request.from,through:saved.request.through}))return null;
  request=repeat?{...saved.request,observedThrough:saved.request.through<env.date?saved.request.through:env.date}:monthlyReportPeriod(edit![1]!,env.date,saved.request);
  parent=prior!.handle;
 }
 if(!request)return null;
 const intent:SimpleIntent={version:intentVersion,action:'monthly_report',binding:parent?{mode:'continue',conditions:'pin'}:{mode:'new'},parameters:{requestQuote:env.question},presentation:{format:'auto',detail:'normal'}};
 const incompatible=env.global.filter.calendarBasis==='posted'||!!env.global.filter.postedFrom||!!env.global.filter.postedThrough;
 const stripPeriod=({metric,from,through,...scope}:GlobalSnapshot['filter'])=>scope;
 const scopeChanged=!!parent&&!!saved&&canonicalFilter(stripPeriod(saved.global.filter))!==canonicalFilter(stripPeriod(env.global.filter));
 return {intent,request,parent,incompatible,scopeChanged};
}
/** A monthly report is an authenticated read-only adapter result. Check the
 * section identity and exact prepared scopes before admitting its outcome. */
export function validateMonthlyReportAnswer(answer:Answer,request:MonthlyReportRequest,global:GlobalSnapshot){
 const report=answer.report;
 if(answer.mode!=='deterministic'||answer.proposal||answer.sources||answer.calculation||answer.query||answer.result||!report||report.version!=='cashneuro-report/1'||report.sections.length!==3)return false;
 const {metric:_metric,from:_from,through:_through,...scope}=global.filter;
 for(const [index,metric] of [[0,'expenses'],[2,'loan_payments']] as const){
  const s=report.sections[index]!;
  if(s.index!==index+1||s.budgets||s.calculation||s.sources||s.derived)return false;
  if(s.error){if(s.answer||s.error.code!=='TASK_REPORT_SECTION_UNAVAILABLE')return false;continue;}
  const expected=parseTool({name:'query_finances',metric,grouping:'none',comparison:'none',filter:{...scope,from:request.from,through:request.observedThrough}});
  if(expected.name!=='query_finances'||!s.answer?.query||!s.answer.result||canonicalQuery(s.answer.query)!==canonicalQuery(expected)||s.asOf!==request.observedThrough||s.answer.proposal||s.answer.sources||s.answer.calculation||s.answer.report)return false;
  try{assertReadResultScope(expected,s.answer.result);}catch{return false;}
 }
 const middle=report.sections[1]!;
 return middle.index===2&&!!middle.budgets&&!middle.answer&&!middle.calculation&&!middle.sources&&!middle.derived&&!middle.error&&middle.asOf===request.observedThrough&&canonicalFinancial(report.facts)===canonicalFinancial(report.sections.flatMap(sectionFacts));
}
