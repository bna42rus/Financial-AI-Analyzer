/** Educational graph nodes use only complete glossary proofs or results of
 * the immediately preceding section. No model-generated numbers, prose,
 * cross-chat handles, private rows, or additional provider calls. */
import {publicBankApplicationText} from './public-bank-scenario.ts';
import {conceptDialogue} from './concept-dialogue.ts';
import {independentReportClauses,sourceCompositionSignal,runtimeReportClauses} from './independent-composition.ts';
import {foldSource} from './source-literals.ts';
import {calculatorText} from '../calculators.ts';
import type {CalculatorResult} from '../calculators.ts';
import {factDisplay} from '../report.ts';
import {metricNames} from '../../../finance-core/src/overview.ts';
import type {CompositionDraftSection,CompositionSection,CompositionResult} from './tasks.ts';
import type {SimpleIntent,Presentation} from './intent.ts';
export type EducationSubject={kind:'concept';question:string}|{kind:'section';step:string};
export type EducationSection={key:string;kind:'explanation';subject:EducationSubject;presentation:Presentation};
export function resultExplanationClause(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:а|и|затем) )?(?:(?:объясни|поясни|разбери)(?: простыми словами)? (?:этот расчет|этот результат|полученный результат|как (?:это|он) рассчитан[о]?)(?: простыми словами)?|как (?:это|он) рассчитан[о]?|как получилась (?:эта|такая) сумма|откуда (?:взялась|получилась) эта сумма)$/u.test(q);
}
type EducationRole='concept'|'section'|null;
const roleOf=(clause:string):EducationRole=>conceptDialogue(clause)?'concept':resultExplanationClause(clause)?'section':null;
/** A conjunction is only a boundary if one complete side is educational.
 * Scan outside quoted names and brackets; ambiguous splits fail closed.
 * Never split a fully recognized list of concepts. */
function educationSplit(clause:string):string[]|null{
 if(roleOf(clause))return [clause];
 let quote:string|null=null,depth=0;
 const candidates:string[][]=[];
 for(let i=0;i<clause.length;i++){
  const c=clause[i]!;
  if(quote){if(c===quote)quote=null;continue;}
  if(c==='«'||c==='“'||c==='"'||c==="'"){quote=c==='«'?'»':c==='“'?'”':c;continue;}
  if(c==='('||c==='['){depth++;continue;}
  if(c===')'||c===']'){depth--;if(depth<0)return null;continue;}
  if(depth)continue;
  const boundary=/^(?:,?\s+)(?:и|а затем|затем)\s+/iu.exec(clause.slice(i));
  if(!boundary)continue;
  const left=clause.slice(0,i).trim(),right=clause.slice(i+boundary[0].length).trim();
  if(left&&right&&(roleOf(left)==='concept'||roleOf(right)))candidates.push([left,right]);
  i+=boundary[0].length-1;
 }
 if(quote||depth)return null;
 if(!candidates.length)return [clause];
 // Prefer the maximal complete glossary clause rather than split its term list.
 const complete=candidates.filter(([left,right])=>roleOf(left!)||roleOf(right!));
 if(complete.length!==1){
  const suffix=complete.filter(([,right])=>roleOf(right!));
  const prefix=complete.filter(([left])=>roleOf(left!)==='concept');
  if(suffix.length===1&&!prefix.length)return suffix[0]!;
  if(prefix.length&&suffix.length===0)return prefix.sort((a,b)=>b[0]!.length-a[0]!.length)[0]!;
  return null;
 }
 return complete[0]!;
}
export function educationCompositionClauses(question:string,limit=5){
 if(conceptDialogue(question))return null;
 const sentences=(limit===5?independentReportClauses(question):runtimeReportClauses(question))??[question.trim()];
 const parts:string[]=[];
 for(const sentence of sentences){
  const split=educationSplit(sentence);
  if(!split)return null;
  parts.push(...split);
 }
 return educationCompositionParts(parts,limit);
}
export function educationCompositionParts(parts:string[],limit=5){
 if(parts.length<2||parts.length>limit)return null;
 const roles=parts.map((clause,i)=>{const role=roleOf(clause);return role==='section'&&i===0?null:role;});
 return roles.some(Boolean)&&roles.some(role=>role===null)?{parts,roles}:null;
}
export function educationSourceSupported(section:CompositionDraftSection|undefined){
 if(!section||section.kind==='explanation'||section.kind==='pending_read')return false;
 if(section.kind==='read')return (!section.query.options?.statistic||section.query.options.statistic==='sum')&&
  (!section.query.options?.purpose||section.query.options.purpose==='summary');
 return true;
}
export function compileEducationSection(question:string,step:{key:string;after:string[];bindings:unknown[];intent:SimpleIntent},previous:readonly CompositionDraftSection[]):EducationSection|null{
 const {intent}=step;
 if(intent.action!=='explain'||intent.binding.mode!=='new'||intent.presentation.format!=='auto'||step.bindings.length)return null;
 const subject=intent.parameters.subject;
 if(subject.kind==='concept'&&!step.after.length&&conceptDialogue(question)&&foldSource(subject.question)===foldSource(question))
  return {key:step.key,kind:'explanation',subject:{kind:'concept',question},presentation:intent.presentation};
 const source=previous.at(-1);
 if(subject.kind==='result'&&source&&educationSourceSupported(source)&&resultExplanationClause(question)&&
   step.after.length===1&&step.after[0]===source.key&&subject.handle===source.key)
  return {key:step.key,kind:'explanation',subject:{kind:'section',step:source.key},presentation:intent.presentation};
 return null;
}
export function calculationExplanation(result:CalculatorResult,detail:Presentation['detail']='normal'):string{
 const money=(minor:string)=>factDisplay(minor,'money');
 let text=calculatorText(result);
 if(result.kind==='loan'){
  const first=result.rows[0];
  if(first)text+=' Первый месяц: остаток долга '+money(first.openingMinor)+', проценты '+money(first.interestMinor)+', погашение основного долга '+money(first.principalMinor)+'.';
  text+=result.input.payment==='annuity'?' При неизменных условиях аннуитетный платёж обычно одинаковый, а доля основного долга в нём растёт.':' При дифференцированном графике основная часть долга погашается равномерно, поэтому проценты на остаток уменьшаются.';
 }else if(result.kind==='deposit'){
  const first=result.rows[0];
  if(first)text+=' Первый месяц: база '+money(first.openingMinor)+', проценты '+money(first.interestMinor)+', пополнение '+money(first.additionMinor)+', остаток на вкладе '+money(first.closingMinor)+'.';
  text+=result.input.capitalization?' Начисленные проценты увеличивают базу следующего месяца.':' Проценты выплачиваются отдельно и не увеличивают базу следующего месяца.';
 }else if(result.kind==='real_return'){
  text+=' Чистая доходность и инфляция должны относиться к одному периоду; при расчёте используются их относительные множители, а не простая разность процентов.';
 }
 if(detail!=='short'&&result.assumptions.length)text+=' Условия модели: '+result.assumptions.join(' ');
 return text;
}
export function resolveEducationSection(section:EducationSection,previous:readonly CompositionSection[],results:readonly CompositionResult[]):string{
 if(section.subject.kind==='concept'){
  const answer=conceptDialogue(section.subject.question);
  if(!answer)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  return answer.text;
 }
 const step=section.subject.step,index=previous.findIndex(part=>part.key===step),source=previous[index],result=results[index];
 if(!source||!result||result.key!==source.key||!educationSourceSupported(source)||result.kind!==source.kind)throw new TypeError('TASK_RESULT_KIND_MISMATCH');
 if(result.kind==='read'&&source.kind==='read'){
  const query=result.query??source.query,value=result.result.totals[query.metric];
  if(typeof value!=='string')throw new TypeError('TASK_RESULT_KIND_MISMATCH');
  const filter=result.result.filter,period=filter.from&&filter.through?' Период: '+filter.from+' — '+filter.through+'.':'';
  return metricNames[query.metric]+'. '+result.result.analysis+period+
   ' Итог получен по операциям, соответствующим заданным условиям, с правилами учёта выбранного показателя. Это не подтверждает полноту импортированных выписок.'+
   (result.result.warning?' Ограничение: '+result.result.warning:'');
 }
 if(result.kind==='monthly_report')return result.answer.text;
 if(result.kind==='savings_review')return result.review.text;
 if(result.kind==='refund_cohort'||result.kind==='specialized_read')return result.result.text;
 if(result.kind==='public_bank_scenario'&&result.application.kind==='calculation')return publicBankApplicationText(result.application)+' '+calculationExplanation(result.application.result,section.presentation.detail);
 if(result.kind==='contract_terms')return 'Для расчёта проверены применимые условия и их единицы по указанному фрагменту договора.';
 if(result.kind==='loan')return result.results.map((r,i)=>(result.results.length>1?'Вариант '+(i+1)+'. ':'')+calculationExplanation(r,section.presentation.detail)).join('\n\n');
 if(result.kind==='calculation'||result.kind==='bound_calculation'||result.kind==='bound_loan'||result.kind==='goal')return calculationExplanation(result.result,section.presentation.detail);
 throw new TypeError('TASK_RESULT_KIND_MISMATCH');
}

/** Preserve the complete deterministic education proof before offering a new wire. */
export function needsSourceComposition(question:string):boolean{return sourceCompositionSignal(question)&&!educationCompositionClauses(question);}
