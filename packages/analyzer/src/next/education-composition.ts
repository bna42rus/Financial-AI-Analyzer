/** Educational graph nodes use only complete glossary proofs or results of
 * the immediately preceding section. No model-generated numbers, prose,
 * cross-chat handles, private rows, or additional provider calls. */
import {conceptDialogue} from './concept-dialogue.ts';
import {independentReportClauses} from './independent-composition.ts';
import {foldSource} from './source-literals.ts';
import {calculatorText} from '../calculators.ts';
import type {CalculatorResult} from '../calculators.ts';
import {factDisplay} from '../report.ts';
import type {CompositionDraftSection,CompositionSection,CompositionResult} from './tasks.ts';
import type {SimpleIntent,Presentation} from './intent.ts';
export type EducationSubject={kind:'concept';question:string}|{kind:'section';step:string};
export type EducationSection={key:string;kind:'explanation';subject:EducationSubject;presentation:Presentation};
export function resultExplanationClause(question:string){
 const q=foldSource(question).replace(/[.!?]+$/u,'');
 return /^(?:(?:а|и|затем) )?(?:(?:объясни|поясни|разбери)(?: простыми словами)? (?:этот расчет|этот результат|полученный результат|как (?:это|он) рассчитан[о]?)(?: простыми словами)?|как (?:это|он) рассчитан[о]?|как получилась (?:эта|такая) сумма|откуда (?:взялась|получилась) эта сумма)$/u.test(q);
}
export function educationCompositionClauses(question:string){
 const parts=independentReportClauses(question);
 if(!parts)return null;
 const roles=parts.map((clause,i)=>conceptDialogue(clause)?'concept' as const:i>0&&resultExplanationClause(clause)?'section' as const:null);
 return roles.some(Boolean)&&roles.some(role=>role===null)?{parts,roles}:null;
}
export function educationSourceSupported(section:CompositionDraftSection|undefined){
 return !!section&&section.kind!=='explanation'&&section.kind!=='pending_read'&&section.kind!=='read';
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
 if(result.kind==='loan')return result.results.map((r,i)=>(result.results.length>1?'Вариант '+(i+1)+'. ':'')+calculationExplanation(r,section.presentation.detail)).join('\n\n');
 if(result.kind==='calculation'||result.kind==='bound_calculation'||result.kind==='bound_loan')return calculationExplanation(result.result,section.presentation.detail);
 throw new TypeError('TASK_RESULT_KIND_MISMATCH');
}
