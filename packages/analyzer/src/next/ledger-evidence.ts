import {historicalReadPeriodExpression} from './period.ts';
import {questionQuote} from '../task-literals.ts';
import {calculatorRublesMinor} from '../calculators.ts';
import {periodExpression} from './period.ts';
import {foldSource,sourceNameIndex} from './source-literals.ts';
import type {Environment,State} from './tasks.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import {resolveLexeme} from './lexicon.ts';
import {applyScopedCohortEdit,isCohortContext,resolveScopedSelection} from './scoped-selection.ts';
import type {ScopedSelection,ScopedSelectionSubject} from './scoped-selection.ts';
import {resolveAggregateSubject} from './aggregate-read.ts';
import type {AggregateReadSubject,CohortEditSubject} from './aggregate-read.ts';
import {resolveSpecializedRead} from './specialized-read.ts';
import type {SpecializedSubject} from './specialized-read.ts';
import type {SpecializedEditSubject} from './specialized-edit-schema.ts';

export type LedgerSubject=
 |ScopedSelectionSubject
 |AggregateReadSubject
 |SpecializedSubject
 |SpecializedEditSubject
 |CohortEditSubject
 |{kind:'category_children';categoryQuote:string}
 |{kind:'operation_dates';dateQuote:string;amountQuote:string}
 |{kind:'category_origin';merchantQuote:string;categoryQuote:string;periodQuote:string}
 |{kind:'refund_origin';purchaseQuote:string;refundQuote:string};
export type LedgerEvidence=
 |ScopedSelection
 |{kind:'category_children';categoryId:string}
 |{kind:'operation_dates';date:string;minor:string}
 |{kind:'category_origin';merchant:string;categoryId:string;period:{from?:string;through?:string}}
 |{kind:'refund_origin';purchase:{from:string;through:string};refund:{from:string;through:string}};

// An explicit refund-to-purchase relationship is a factual read, never
// a free-form concept explanation or a guessed relationship. The grammar
// is anchored; additional requests and ambiguous periods are reviewed.
const monthAdjectives=['январскую','февральскую','мартовскую','апрельскую','майскую','июньскую','июльскую','августовскую','сентябрьскую','октябрьскую','ноябрьскую','декабрьскую'];
function refundQuestion(question:string){
 const plain=question.trim().replace(/[?!.]+$/u,'').trimEnd();
 const explicit=/^почему возврат за покупку (?:в|за) ([\p{L}]+ \d{4})(?: года)? уменьшил (?:расходы|траты) (?:в|за) ([\p{L}]+ \d{4})(?: года)?$/iu.exec(plain);
 if(explicit)return {purchaseQuote:explicit[1]!,refundQuote:explicit[2]!,adjective:false};
 const short=/^почему возврат за ([\p{L}]+) покупку уменьшил (?:(?:расходы|траты) (?:в|за) )?([\p{L}]+)$/iu.exec(plain);
 if(short&&monthAdjectives.includes(foldSource(short[1]!))&&resolveLexeme('calendar_month',short[2]!,false).status==='known')
  return {purchaseQuote:short[1]!,refundQuote:short[2]!,adjective:true};
 return null;
}
export function localLedgerEvidenceIntent(question:string):SimpleIntent|null{
 const plain=question.trim().replace(/[?!.]+$/u,'').trimEnd();
 const children=/^(?:покажи|перечисли|назови) (?:все )?(?:подкатегории|дочерние категории) (?:внутри |у )?(?:моей )?категории [«"“]([^«»"“”\r\n]{1,160})[»"”]$/iu.exec(plain);
 const dates=/^(?:покажи|сравни|объясни|уточни) даты операции и проводки (?:(?:по )?покупке|(?:для )?покупки) (?:от |за )?(\d{4}-\d{2}-\d{2})(?:,)? (?:на сумму |на )?(\d[\d ]*(?:[.,]\d{1,2})?\s*(?:рублей|рубля|рубль|₽))$/iu.exec(plain);
 const origin=/^(?:почему|объясни, почему) (?:покупка|платеж|платёж|списание) (?:в магазине|у получателя) [«"“]([^«»"“”\r\n]{1,160})[»"”] (?:(?:неверно |ошибочно )?(?:отнесен[ао]?|отнесён[ао]?|относится)) к категории [«"“]([^«»"“”\r\n]{1,160})[»"”] ((?:за|с|в) .+)$/iu.exec(plain);
 const refund=refundQuestion(question);
 const subject:LedgerSubject|null=children?{kind:'category_children',categoryQuote:children[1]!}:dates?{kind:'operation_dates',dateQuote:dates[1]!,amountQuote:dates[2]!}:origin?{kind:'category_origin',merchantQuote:origin[1]!,categoryQuote:origin[2]!,periodQuote:origin[3]!}:refund?{kind:'refund_origin',purchaseQuote:refund.purchaseQuote,refundQuote:refund.refundQuote}:null;
 if(!subject)return null;
 return {version:intentVersion,action:'explain',binding:{mode:'new'},presentation:{format:'auto',detail:'normal'},parameters:{subject}};
}
export function resolveLedgerEvidence(subject:LedgerSubject,env:Environment,state?:State):LedgerEvidence{
 if(subject.kind==='scoped_selection')return resolveScopedSelection(subject,env);
 if(subject.kind==='aggregate_read')return {kind:'scoped_selection',...resolveAggregateSubject(subject,env,state)};
 if(subject.kind==='specialized_read')return resolveSpecializedRead(subject,env);
 if(subject.kind==='specialized_edit')throw new TypeError('TASK_COMPOSITION_REVISION_CONFLICT');
 if(subject.kind==='cohort_edit'){
  const context=state?.scopedReadContext;
  if(!state||state.active||state.running||state.pending||state.failure||!context||!isCohortContext(context))throw new TypeError('TASK_CONTEXT_INCOMPATIBLE');
  return applyScopedCohortEdit(context,subject,env);
 }
 if(subject.kind==='refund_origin'){
  const match=refundQuestion(env.question);
  if(!match||match.purchaseQuote!==questionQuote(subject.purchaseQuote,env.question)||match.refundQuote!==questionQuote(subject.refundQuote,env.question))
   throw new TypeError('TASK_LEDGER_EVIDENCE_INVALID');
  const purchase=match.adjective?periodExpression(env.date.slice(0,4)+'-'+String(monthAdjectives.indexOf(foldSource(match.purchaseQuote))+1).padStart(2,'0'),env.date.slice(0,4)+'-'+String(monthAdjectives.indexOf(foldSource(match.purchaseQuote))+1).padStart(2,'0'),env.date):periodExpression(match.purchaseQuote,env.question,env.date);
  const refund=periodExpression(match.refundQuote,env.question,env.date);
  if(!purchase.from||!purchase.through||!refund.from||!refund.through)throw new TypeError('TASK_LEDGER_EVIDENCE_INVALID');
  return {kind:subject.kind,purchase:{from:purchase.from,through:purchase.through},refund:{from:refund.from,through:refund.through}};
 }
 if(subject.kind==='operation_dates'){
  const quote=questionQuote(subject.dateQuote,env.question);
  const {from,through}=periodExpression(quote,quote,env.date);
  if(!from||from!==through)throw new TypeError('TASK_OPERATION_DATE_REQUIRED');
  const raw=questionQuote(subject.amountQuote,env.question).replace(/\s*(?:₽|руб\.?|рубль|рубля|рублей)$/iu,'');
  return {kind:subject.kind,date:from,minor:calculatorRublesMinor(raw)};
 }
 const quoted=questionQuote(subject.categoryQuote,env.question);
 const names=env.catalog.categories.map(c=>c.name);
 const categoryId=env.catalog.categories[sourceNameIndex('categories',quoted,env.question,names)]!.id;
 if(subject.kind==='category_children')return {kind:subject.kind,categoryId};
 const merchant=foldSource(questionQuote(subject.merchantQuote,env.question)).replace(/^"|"$/gu,'');
 const period=historicalReadPeriodExpression(questionQuote(subject.periodQuote,env.question),env.question,env.date);
 return {kind:subject.kind,merchant,categoryId,period};
}
