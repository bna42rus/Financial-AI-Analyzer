import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {BudgetView} from '../budget-read.ts';
import type {State} from './tasks.ts';
import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {resolveLexeme} from './lexicon.ts';
import {asksForRecentRecurringPayments} from './source-intent.ts';
import {selectedSavingsProjection} from './savings-followup.ts';

/** Whole requests with one unambiguous read. Any additional condition goes
 * through ordinary understanding and semantic review. */
export function localAnalysisIntent(question:string,state:State,date:string):SimpleIntent|null{
 const plain=question.normalize('NFKC').trim().replace(/[?!.]+$/u,'').trimEnd();
 const q=foldSource(plain);
 const frame={version:intentVersion,binding:{mode:'new'},presentation:{format:'auto',detail:'normal'}} as const;
 let view:BudgetView|null=null;
 if(/^(?:покажи )?(?:(?:остаток|остатки) по (?:всем бюджетам|каждому бюджету|бюджетам)|сколько осталось по (?:всем бюджетам|каждому бюджету|бюджетам))$/u.test(q))view='actual';
 if(/^(?:покажи превышенные бюджеты|какие бюджеты (?:уже )?превышены(?: и почему)?)$/u.test(q))view='exceeded';
 if(/^(?:сравни|покажи) план бюджета с фактом и объясни отклонения$/u.test(q))view='actual';
 if(/^(?:какие бюджеты (?:я )?рискую превысить|покажи прогноз по бюджетам)$/u.test(q))view='forecast';
 if(/^(?:покажи )?недельный ориентир по (?:всем бюджетам|бюджетам)$/u.test(q))view='weekly';
 const named=/^(сколько осталось по|покажи прогноз по|покажи недельный ориентир по|покажи план и факт по|покажи превышение по) бюджету ["«“]([^"«»“”]+)["»”](?: на (\d{4}-\d{2}-\d{2}))?$/iu.exec(plain);
 if(named&&named[2]!.trim()&&named[2]!.length<=160&&(!named[3]||isExactPeriodLiteral(named[3],date))){
  const instruction=foldSource(named[1]!);
  const view=instruction==='покажи превышение по'?'exceeded':instruction==='покажи прогноз по'?'forecast':instruction==='покажи недельный ориентир по'?'weekly':'actual';
  return {...frame,action:'budgets',parameters:{view,names:[named[2]!.trim()],...(named[3]?{date:named[3]}:{})}};
 }
 const pace=/^какой получится итог расходов по бюджету ["«“]([^"«»“”]{1,160})["»”] к концу (?:его )?периода,? если темп на (\d{4}-\d{2}-\d{2}) сохранится$/iu.exec(plain);
 if(pace?.[1]?.trim()&&isExactPeriodLiteral(pace[2]!,date))
  return {...frame,action:'budgets',parameters:{view:'forecast',names:[pace[1].trim()],date:pace[2]}};
 const savings=/^(за .+?) (?:посчитай|рассчитай) экономию,? если сократить расходы по категории "([^"]+)" на (\d{1,3})\s*%(?:[;.] (?:покажи|выведи) исходную сумму и величину сокращения)?$/u.exec(q);
 if(savings&&isExactPeriodLiteral(savings[1]!,date)){
  const reductionPercent=Number(savings[3]);
  if(reductionPercent>=1&&reductionPercent<=100)return {...frame,action:'read',parameters:{metric:'expenses',grouping:'category',comparison:'none',
   conditions:[{field:'period',op:'set',expression:savings[1]!},{field:'categories',op:'set',expression:savings[2]!}],options:{purpose:'savings',reductionPercent}}};
 }
 const current=state.history.find(task=>task.handle===state.active);
 const projection=selectedSavingsProjection(question);
 if(projection!==null&&!state.pending&&!state.running&&!state.failure&&current?.kind==='read'&&current.node.query.options?.purpose==='savings')
  return {...frame,binding:{mode:'continue',conditions:'pin'},action:'read',parameters:{metric:null,grouping:null,comparison:null,conditions:[],options:{purpose:'savings',reductionPercent:projection}}};
 if(!state.pending&&!state.running&&!state.failure&&current?.kind==='budgets'&&current.request.names?.length===1&&current.request.view==='actual'){
  const month=/^(?:а )?за ([\p{L}]+(?: \d{4}(?: года)?)?)$/u.exec(q);
  if(month&&resolveLexeme('calendar_month',month[1]!.split(' ')[0]!,false).status==='known'){
   const expression=month[1]!,anchor=/^\p{L}+$/u.test(expression)&&current.request.date?current.request.date:date;
   try{const p=periodExpression(expression,question,anchor);if(p.from?.endsWith('-01')&&p.through&&p.from.slice(0,7)===p.through.slice(0,7)&&p.from<=date)
    return {...frame,action:'budgets',binding:{mode:'continue',conditions:'pin'},parameters:{view:'actual',relatedMonth:expression}};
   }catch(error){if(!(error instanceof TypeError))throw error;}
  }
  if(/^(?:почему|почему (?:не хватило лимита|превышен бюджет)|объясни отклонение)$/u.test(q))
   return {...frame,action:'budgets',binding:{mode:'continue',conditions:'pin'},parameters:{view:'actual'},presentation:{format:'auto',detail:'detailed'}};
 }
 if(!state.pending&&!state.running&&!state.failure&&current?.kind==='budgets'&&current.request.names?.length===1&&
   /^(?:а )?сколько могу тратить в неделю по этому бюджету$/u.test(q)){
  return {...frame,action:'budgets',binding:{mode:'continue',conditions:'pin'},parameters:{view:'weekly'}};
 }
 if(/^(?:посмотри|возьми) последние (?:три|3) полных месяца и найди варианты экономии$/u.test(q)){
  const expression=/последние (?:три|3) полных месяца/u.exec(q)![0];
  return {...frame,action:'read',parameters:{metric:'expenses',grouping:'category',comparison:'none',
   conditions:[{field:'period',op:'set',expression}],options:{purpose:'savings'}}};
 }
 const protectedCategory=/^((?:"[^"]+"|«[^»]+»|[\p{L}][\p{L} -]{0,159}) не трогай): где (?:ещ[её] )?можно сэкономить$/iu.exec(plain);
 if(protectedCategory&&(!current||current.kind==='read'&&current.node.query.options?.purpose==='savings')&&!state.pending&&!state.running&&!state.failure){
  return {...frame,binding:current?{mode:'continue',conditions:'pin'}:frame.binding,action:'read',
   parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[{field:'categories',op:'set',expression:protectedCategory[1]!}],options:{purpose:'savings'}}};
 }
 const savingsAdvice=/^(?:как (?:мне )?(?:снизить|сократить) расходы|где (?:я могу|можно) (?:сократить расходы|сэкономить)|составь мягкий и строгий варианты сокращения расходов|что можно сократить без изменения основных привычек|на чем можно сэкономить без изменения привычек|как уменьшить расходы без изменения привычек|предложи варианты экономии без изменения основных привычек)(?: (за .+|с .+|в .+))?$/u.exec(q);
 if(savingsAdvice&&(!savingsAdvice[1]||isExactPeriodLiteral(savingsAdvice[1],date))){
  const period=savingsAdvice[1];
  if(period)return {...frame,action:'read',parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[{field:'period',op:'set',expression:period}],options:{purpose:'savings'}}};
  return {...frame,action:'read',parameters:{metric:'expenses',grouping:'category',comparison:'none',conditions:[],options:{purpose:'savings'}}};
 }
 const datedRecurring=/^(?:покажи (?:повторные|регулярные) платежи|найди повторные списания|покажи кандидатов на регулярные платежи) (за .+|с .+|в .+)$/u.exec(q);
 if(datedRecurring&&isExactPeriodLiteral(datedRecurring[1]!,date))
  return {...frame,action:'read',parameters:{metric:'gross_expenses',grouping:'none',comparison:'none',conditions:[{field:'period',op:'set',expression:datedRecurring[1]!}],options:{purpose:'recurring'}}};
 if(/^(?:какие подписки можно найти в моей истории|покажи (?:повторные|регулярные) платежи|сколько стоят регулярные платежи в месяц и в год)$/u.test(q)||asksForRecentRecurringPayments(question)){
  return {...frame,action:'read',parameters:{metric:'gross_expenses',grouping:'none',comparison:'none',conditions:[],options:{purpose:'recurring'}}};
 }
 return view?{...frame,action:'budgets',parameters:{view}}:null;
}
