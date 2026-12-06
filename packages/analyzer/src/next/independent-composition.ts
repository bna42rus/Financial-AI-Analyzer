/** Bound independent clauses without rewriting the source. This is only
 * a structural boundary, not a proof of semantic independence. A composed
 * candidate still needs the ordinary semantic gate unless each entire clause
 * has an independently complete server parse. */
export function independentReportClauses(question:string):string[]|null{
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
  parts.push(clause);if(parts.length>5)return null;start=i+1;
 }
 if(quote||brackets.length)return null;
 const last=question.slice(start).trim();
 if(last)parts.push(last);
 else if(question.trimEnd().endsWith(';'))return null;
 return parts.length>=2&&parts.length<=5?parts:null;
}

/** A reference to a preceding result is an affordance, not semantic proof.
 * Quoted merchant/category names must not create dependencies. */
export function compositionReference(clause:string):boolean{
 const text=clause.toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/«[^»]*»|"[^"]*"|“[^”]*”|'[^']*'/gu,' ');
 return /(?<!\p{L})(?:на (?:основе|основании)|исходя из|от (?:этой|полученной|рассчитанной) суммы|по (?:этому|полученному|рассчитанному) результату|использу(?:й|йте|я) (?:эт[иуо]|полученн|рассчитанн)|возьми (?:эту|полученную|рассчитанную|этот) (?:сумм|результат|итог|значени)|с учетом (?:этого|полученного|рассчитанного)|(?:не\s+)?(?:менее|более|выше|ниже|больше|меньше|дороже|дешевле) (?:(?:этой|полученной|рассчитанной) сумм|(?:этого|полученного|рассчитанного) (?:значени|результат|итог)))(?=$|[\s\p{L},.!?])/u.test(text);
}
export function dependentCompositionSignal(question:string):boolean{
 return independentReportClauses(question)?.slice(1).some(compositionReference)??false;
}

/** Explicit abandonment is never inferred from a bare value. */
export function explicitNewCompositionTask(question:string):boolean{
 return /^(?:(?:без ии)[.!?;,:]\s*)?(?:новый (?:вопрос|расчет|отчет)|отдельная задача):\s*\S/iu.test(question.trim().replace(/ё/gu,'е'));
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
