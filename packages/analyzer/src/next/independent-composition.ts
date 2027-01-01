import type {State} from './tasks.ts';
import {expressionDraft} from './financial-expression.ts';
/** Bound independent clauses without rewriting the source. This is only
 * a structural boundary, not a proof of semantic independence. A composed
 * candidate still needs the ordinary semantic gate unless each entire clause
 * has an independently complete server parse. */
// Keep the default bound unchanged for historical model-call reconstruction.
export const maxCompositionSections=8;
export function independentReportClauses(question:string,limit=5):string[]|null{
 const parts:string[]=[],brackets:string[]=[];
 let start=0,quote:string|null=null;
 for(let i=0;i<question.length;i++){
  const char=question[i]!;
  if(quote){if(char===quote)quote=null;continue;}
  if(char==='«'||char==='“'||char==='"'||char==="'"){
   quote=char==='«'?'»':char==='“'?'”':char;continue;
  }
  if(char==='('||char==='['){brackets.push(char==='('?')':']');continue;}
  if(char===')'||char===']'){if(brackets.pop()!==char)return null;continue;}
  if(brackets.length)continue;
  if(char!==';'&&(!/[.!?]/u.test(char)||!/\s/u.test(question[i+1]??'')))continue;
  const clause=question.slice(start,char===';'?i:i+1).trim();
  if(!clause)return null;
  parts.push(clause);if(parts.length>limit)return null;start=i+1;
 }
 if(quote||brackets.length)return null;
 const last=question.slice(start).trim();
 if(last)parts.push(last);
 else if(question.trimEnd().endsWith(';'))return null;
 return parts.length>=2&&parts.length<=limit?parts:null;
}

/** A reference to a preceding result is an affordance, not semantic proof.
 * Quoted merchant/category names must not create dependencies. */
export function explicitDependencyReference(clause:string){
 return explicitDependencyReferences(clause).length>0;
}
export function explicitDependencyReferences(clause:string){
 const unquoted=clause.replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
 return [...unquoted.matchAll(/(?<!\p{L})из раздела\s+(\d+)\s*\(([^()]+)\)/giu)].map(match=>({index:Number(match[1])-1,factPhrase:match[2]!.trim()}));
}
export function explicitDependencyGraphSignal(question:string,limit=5){return !!independentReportClauses(question,limit)?.slice(1).some(explicitDependencyReference);}
export function compositionReference(clause:string):boolean{
 if(explicitDependencyReference(clause))return true;
 const text=clause.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
 if(namedSectionResult.test(text))return true;
 return /(?<!\p{L})(?:на (?:основе|основании)|исходя из|от (?:этой|полученной|рассчитанной) суммы|по (?:этому|полученному|рассчитанному) результату|использу(?:й|йте|я) (?:эт[иуо]|полученн|рассчитанн)|возьми (?:эту|полученную|рассчитанную|этот) (?:сумм|результат|итог|значени)|с учетом (?:этого|полученного|рассчитанного)|(?:не\s+)?(?:менее|более|выше|ниже|больше|меньше|дороже|дешевле) (?:(?:этой|полученной|рассчитанной) сумм|(?:этого|полученного|рассчитанного) (?:значени|результат|итог)))(?=$|[\s\p{L},.!?])/u.test(text);
}
const sectionFact=String.raw`(?:итог|результат|сумм|значени)\p{L}*`;
const namedSectionResult=new RegExp(String.raw`(?<!\p{L})(?:${sectionFact} (?:из )?(?:первого|второго|третьего|четвертого|пятого) (?:раздела|пункта)|(?:полученн|рассчитанн)\p{L}* в (?:первом|втором|третьем|четвертом|пятом) (?:разделе|пункте) ${sectionFact})(?!\p{L})`,'u');
const ordinalResult=new RegExp(String.raw`(?<!\p{L})(?:первый|первую|первое) (?:денежн\p{L}* )?${sectionFact}(?!\p{L})`,'u');

/** A declared report with its own sequential instructions has no prior graph
 * to edit. This structural signal still requires ordinary semantic review. */
export function declaredDependentReport(question:string):boolean{
 const clauses=independentReportClauses(explicitNewTaskBody(question)??question,maxCompositionSections);
 if(!clauses)return false;
 const parts=clauses.map(part=>part.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' '));
 const heading=/^(?:(?:один )?двухэтапный (?:отчет|расчет)|(?:свяжи|сделай|составь|подготовь|хочу|нужны) два (?:связанных )?(?:раздела|пункта))[.!?:]?$/u;
 const first=/^(?:в первом(?: (?:разделе|пункте))?\s|первый (?:раздел|пункт)(?: отчета)?\s*:|сначала\s)/u;
 const next=/^(?:во втором(?: (?:разделе|пункте))?\s|второй (?:раздел|пункт)(?: отчета)?\s*:|(?:и )?затем\s)/u;
 const startsWithFirst=/^первый (?:раздел|пункт)(?: отчета)?\s*:/u.test(parts[0]!);
 const offset=startsWithFirst?0:1;
 return (startsWithFirst||heading.test(parts[0]!))&&first.test(parts[offset]??'')&&
  next.test(parts[offset+1]??'')&&(namedSectionResult.test(parts[offset+1]!)||ordinalResult.test(parts[offset+1]!));
}
export function dependentCompositionSignal(question:string,limit=5):boolean{
 return independentReportClauses(question,limit)?.slice(1).some(compositionReference)??false;
}

/** A temporal discourse particle by itself does not abandon the prior task. */
export const nowDiscourseParticle='теперь';

/** Explicit abandonment is never inferred from a bare value. */
const freshTaskPrefix=/^(?:(?:без ии)[.!?;,:]\s*)?(?:(?:начнем )?новый (?:вопрос|запрос|расчет|отчет)|новая (?:тема|задача)|отдельная задача)\s*[:,]\s*(?=\S)/iu;
export function explicitNewCompositionTask(question:string):boolean{
 return freshTaskPrefix.test(question.trim().replace(/ё/giu,'е'));
}
export function explicitNewTaskBody(question:string):string|null{
 const source=question.trim(),prefix=freshTaskPrefix.exec(source.replace(/ё/giu,'е'));
 return prefix?source.slice(prefix[0].length):null;
}
/** Parsers for a new task may see the new source, but not old task values. */
export function freshTaskParsingState(state:State):State{
 const isolated={...state,active:null,pending:null,running:null,failure:null,history:[]};
 delete isolated.failedComposition;delete isolated.lastSource;delete isolated.education;
 return isolated;
}

/** Schema affordance only. Semantic review checks the source, inequality
 * and absolute operation amount; a lexical match never authorizes a read. */
export function dependentAmountFilterRoles(clause:string):string[]{
 const q=clause.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
 if(!/(?:операци|покупк|трат|списан|расход|поступлен)/u.test(q))return [];
 const roles:string[]=[];
 for(const m of q.matchAll(/(?<!\p{L})(не\s+)?(менее|более|выше|ниже|больше|меньше|дороже|дешевле) (?:(?:этой|полученной|рассчитанной) суммы|(?:этого|полученного|рассчитанного) (?:значения|результата|итога))(?=$|[\s,.!?])/gu)){
  // Negating a strict comparison reverses its direction and includes equality.
  const above=['более','выше','больше','дороже'].includes(m[2]!);
  roles.push(m[1]?(above?'amountAtMost':'amountAtLeast'):(above?'amountAbove':'amountBelow'));
 }
 return roles;
}
export function dependentAmountFilterSignal(question:string):boolean{
 return independentReportClauses(question)?.slice(1).some(clause=>dependentAmountFilterRoles(clause).length>0)??false;
}

/** Exact, ordered source coverage. A graph may partition a single sentence,
 * but only at a top-level boundary, with no discarded financial wording.
 * This proves coverage, NOT the semantic interpretation of a fragment. */
function topLevelBoundaries(question:string):Set<number>|null{
 const result=new Set<number>([0]),stack:string[]=[];
 let quote:string|null=null;
 for(let i=0;i<question.length;i++){
  const char=question[i]!;
  if(quote){if(char===quote)quote=null;}
  else if(char==='«'||char==='“'||char==='"'||char==="'")quote=char==='«'?'»':char==='“'?'”':char;
  else if(char==='('||char==='['||char==='{')stack.push(char==='('?')':char==='['?']':'}');
  else if(char===')'||char===']'||char==='}') {if(stack.pop()!==char)return null;}
  if(!quote&&!stack.length)result.add(i+1);
 }
 return quote||stack.length?null:result;
}
const separators=/^[\s,;.!?]+(?:(?:и(?:\s+затем)?|а\s+(?:затем|также)|затем|потом|после\s+этого)\s+)?$/iu;
export function sourceQuotedClauses(question:string,steps:readonly {sourceQuote?:string}[],mode:'composition'|'alternatives'='composition'):string[]|null{
 if(steps.length<2||steps.length>maxCompositionSections||question.length>2000)return null;
 const boundaries=topLevelBoundaries(question);
 if(!boundaries)return null;
 let cursor=0;
 const parts:string[]=[];
 for(const step of steps){
  const q=step.sourceQuote;
  if(typeof q!=='string'||!q||q.length>1000||q.trim()!==q)return null;
  const start=question.indexOf(q,cursor),end=start+q.length;
  if(start<0||!boundaries.has(start)||!boundaries.has(end))return null;
  const gap=question.slice(cursor,start);
  if(parts.length){
   // A decimal separator or punctuation inside a word is not a clause break.
   const separator=mode==='alternatives'?/^(?:[\s,;.!?]*(?:или|либо|против|и)\s+|[\s]*[;.!?]\s+)$/iu:separators;
   if(!separator.test(gap)||!/\s/u.test(gap))return null;
   if(/[\p{L}\p{N}]/u.test(question[cursor-1]??'')&&/^[.,]\s*$/u.test(gap)&&/^\d/u.test(q)&&/\d$/u.test(parts.at(-1)!))return null;
  }else if(!/^\s*$/u.test(gap)){
   const body=explicitNewTaskBody(question);
   if(body===null||question.slice(start).trim()!==body)return null;
  }
  parts.push(q);cursor=end;
 }
 return /^[\s.!?]*$/u.test(question.slice(cursor))?parts:null;
}
/** Offer the source-span wire for explicit multi-action language that the
 * previous sentence splitter cannot handle. This is a routing hint only. */
export function sourceCompositionSignal(question:string):boolean{
 if(independentReportClauses(question))return false;
 const boundaries=topLevelBoundaries(question);
 if(!boundaries)return false;
 const text=question.toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
 const pattern=/(?:,\s*|\s+)(?:и\s+затем|а\s+затем|а\s+также|затем|потом|после\s+этого|и)\s+(?:(?:отдельно|еще)\s+)?(рассчитай|посчитай|покажи|выведи|построй|составь|найди|определи|оцени|сверь|используя)(?=$|[^\p{L}\p{N}])/gu;
 for(const m of text.matchAll(pattern)){
  const start=m.index!,end=start+m[0].length;
  if(start===0||!boundaries.has(start)||!boundaries.has(end)||!/\p{L}/u.test(text.slice(0,start)))continue;
  // A rendering request for the same result is not a second financial task.
  if(['покажи','выведи','построй'].includes(m[1]!)&&/^\s+(?:(?:его|ее|их|это)(?=$|[^\p{L}\p{N}])|(?:(?:его|ее|этот|оба|общий|подробный)\s+)?(?:график|диаграмм|таблиц|результат|итог|расчет|сводк|разбивк|формул))/u.test(text.slice(end)))continue;
  return true;
 }
 return false;
}

/** Extended graph affordance, not semantic proof. A condition-only sentence
 * cannot become a separate action. The old five-section splitter remains
 * available unchanged to every historical wire builder. */
export function explicitFinancialAction(clause:string):boolean{
 const q=clause.trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
 // A request to display the same result is not a new financial action.
 if(/^(?:сколько получится(?: в итоге)?|каков (?:итог|результат)|какая сумма получится(?: в итоге| в конце)?|что получится в итоге)[.!?]*$/u.test(q))return false;
 if(/^(?:покажи|покажите|выведи|выведите)\s+(?:по (?:категориям|счетам|банкам|магазинам|контрагентам|месяцам|дням|неделям)|в (?:таблице|виде графика|виде диаграммы))(?=$|[\s.!?])/u.test(q))return false;
 if(/^(?:покажи|покажите|выведи|выведите|построй|постройте)\s+(?:(?:его|ее|их|это|этот|оба|общий|подробный)\s+)?(?:график|диаграмм|таблиц|результат|итог|расчет|сводк|разбивк|формул)/u.test(q))return false;
 if(/^(?:мои\s+)?(?:расход\p{L}*|доход\p{L}*|поступлен\p{L}*|возврат\p{L}*|перевод\p{L}*|покупк\p{L}*|операци\p{L}*|траты)\s+(?:за|с|в|по)\s+/u.test(q))return true;
 if(compositionReference(clause)&&/(?<!\p{L})(?:рассчитай|рассчитайте|посчитай|посчитайте|покажи|выведи|найди)(?!\p{L})/u.test(q))return true;
 return /^(?:пожалуйста[, ]+)?(?:рассчитай|рассчитайте|посчитай|посчитайте|вычисли|вычислите|покажи|покажите|выведи|выведите|найди|найдите|определи|определите|составь|составьте|сколько|каков|какая|какие|объясни|объясните|поясни|поясните)(?=$|[^\p{L}])/u.test(q)||
  /^(?:\d+(?:[.,]\d{1,2})?\s*%\s+от\s+\d)/u.test(q);
}
/** Merge only exact contiguous source slices that a complete typed parser
 * independently proves. Internal formula declarations are not new goals. */
export function mergeProvenClauses(question:string,parts:readonly string[],complete:(source:string)=>boolean,maxFollowing=2):string[]|null{
 const spans:{start:number;end:number}[]=[];let cursor=0;
 for(const part of parts){const start=question.indexOf(part,cursor);if(start<0)return null;const end=start+part.length;spans.push({start,end});cursor=end;}
 const out:string[]=[];let changed=false;
 for(let i=0;i<spans.length;i++){
  let selected=i;
  for(let end=Math.min(spans.length-1,i+maxFollowing);end>i;end--){
   const candidate=question.slice(spans[i]!.start,spans[end]!.end);
   if(complete(candidate)){selected=end;break;}
  }
  out.push(question.slice(spans[i]!.start,spans[selected]!.end));if(selected>i)changed=true;i=selected;
 }
 return changed?out:null;
}
export function formulaAwareReportClauses(question:string):string[]|null{
 const source=explicitNewTaskBody(question)??question;
 if(source.length>2000||!source.includes(';')||!/формул|переменн|где/iu.test(source))return null;
 const parts=independentReportClauses(source,24);if(!parts)return null;
 const complete=(q:string)=>expressionDraft(q)?.values.formulaExpression!==undefined;
 const merged=mergeProvenClauses(source,parts,complete);
 return merged&&merged.length>=2&&merged.every(q=>complete(q)||explicitFinancialAction(q))?merged:null;
}
export function longReportClauses(question:string):string[]|null{
 if(question.length>2000)return null;
 const formulas=formulaAwareReportClauses(question);if(formulas)return formulas.length>5?formulas:null;
 const clauses=independentReportClauses(explicitNewTaskBody(question)??question,2000);
 return clauses&&clauses.length>5&&clauses.every(explicitFinancialAction)?clauses:null;
}
export function runtimeReportClauses(question:string):string[]|null{
 const formulas=formulaAwareReportClauses(question);if(formulas)return formulas.length<=maxCompositionSections?formulas:null;
 const old=independentReportClauses(explicitNewTaskBody(question)??question);
 if(old)return old;
 const longer=longReportClauses(question);
 return longer&&longer.length<=maxCompositionSections?longer:null;
}

export function independentActionClauses(question:string):string[]|null{
 const formulas=formulaAwareReportClauses(question);if(formulas)return formulas;
 const clauses=independentReportClauses(explicitNewTaskBody(question)??question,2000);
 return clauses&&clauses.every(explicitFinancialAction)?clauses:null;
}
export function runtimeDependencySignal(question:string){return declaredDependentReport(question)||(runtimeReportClauses(question)?.slice(1).some(compositionReference)??false);}
export function runtimeExplicitGraphSignal(question:string){return runtimeReportClauses(question)?.slice(1).some(explicitDependencyReference)??false;}

/** Narrow high-confidence source-span signal. Historical routing unchanged. */
export function sourceDependentCompositionSignal(question:string):boolean{
 const source=explicitNewTaskBody(question)??question;
 if(!sourceCompositionSignal(source))return false;
 const boundaries=topLevelBoundaries(source);
 if(!boundaries)return false;
 const text=source.toLocaleLowerCase('ru-RU').replace(/ё/g,'е');
 const join=/(?:,\s*|\s+)(?:и\s+затем|а\s+затем|а\s+также|затем|потом|после\s+этого)\s+/gu;
 for(const match of text.matchAll(join)){
  const start=match.index!,end=start+match[0].length;
  if(!boundaries.has(start)||!boundaries.has(end)||!explicitFinancialAction(source.slice(0,start)))continue;
  const tail=source.slice(end);
  if(compositionReference(tail)&&/(?:^|[^\p{L}])(?:рассчитай|посчитай|покажи|выведи|построй|составь|найди|определи|оцени|сверь)(?!\p{L})/iu.test(tail))return true;
 }
 return false;
}
