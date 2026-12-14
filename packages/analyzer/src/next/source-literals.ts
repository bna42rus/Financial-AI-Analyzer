/** Source spelling only. No fuzzy names, invented aliases, scope expansion or
 * removal of negation. Semantic dates and monetary inequalities stay separate. */
import {resolveLexeme} from './lexicon.ts';
export const foldSource=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('ru-RU').replaceAll('ё','е').replace(/[«»“”„]/gu,'"').replace(/[‘’]/gu,"'").replace(/\s+/gu,' ').trim();
const word=(s:string)=>/[\p{L}\p{N}_]/u.test(s);
export function sourceOccurrences(value:string,question:string){
 const needle=foldSource(value),source=foldSource(question),found:{start:number;end:number}[]=[];
 if(!needle)return found;
 for(let at=source.indexOf(needle);at>=0;at=source.indexOf(needle,at+1))if((!word(needle[0]!)||!word(source[at-1]??''))&&(!word(needle.at(-1)!)||!word(source[at+needle.length]??'')))found.push({start:at,end:at+needle.length});
 return found;
}
const unquote=(s:string)=>s.length>1&&(s[0]==='"'&&s.at(-1)==='"'||s[0]==="'"&&s.at(-1)==="'")?s.slice(1,-1).trim():s;
export type NameField='accounts'|'categories'|'counterparties';
const prepositions={accounts:['с','со','на','по','из'],categories:['по','в','из','для'],counterparties:['у','по','для','от']};
function rolePhrase(field:NameField,value:string){
 const words=value.split(' '),prep=prepositions[field].includes(words[0]!)?words.shift()!:null;
 if(field==='categories'&&/^стар(?:ая|ой|ую|ые|ых)$/u.test(words[0]??''))words.shift();
 const role=resolveLexeme('entity_role',words.shift()??'',true);
 return role.status==='known'&&role.key===field&&words.length?{prep,name:unquote(words.join(' '))}:null;
}
function roleSource(field:NameField,prep:string|null,start:number,question:string){
 const before=foldSource(question).slice(0,start).replace(/["']\s*$/u,'').trimEnd();
 const match=/(?:^|[^\p{L}\p{N}_])(?:(с|со|на|по|из|для|в|у|от) )?([\p{L}]+)$/u.exec(before);
 if(!match||match[1]&&!prepositions[field].includes(match[1])||prep!==null&&prep!==(match[1]??null)||/(?:^|\s)(?:не|без|кроме|исключая)$/u.test(before.slice(0,match.index).trimEnd()))return false;
 const role=resolveLexeme('entity_role',match[2]!,true);return role.status==='known'&&role.key===field;
}
/** A small inflection set for quoted labels, always checked against the
 * actual user's catalog. Exact aliases and ambiguous matches stay distinct. */
function quotedInflections(name:string){
 const words=name.split(' ');
 const noun=words.pop()??'';
 if(!/^[а-я]+$/u.test(noun)||words.some(word=>!/(?:ый|ий|ой|ая|яя)$/u.test(word)))return [];
 const adjective=(feminine:boolean)=>words.map(word=>word.replace(/(ый|ий|ой|ая|яя)$/u,(_,form:string)=>
  feminine?form==='яя'?'ей':'ой':form==='ий'?'ему':'ому'));
 const stem=noun.replace(/[ьйа]$/u,'');
 const dative=[...adjective(noun.endsWith('а')),stem+(noun.endsWith('ь')||noun.endsWith('й')?'ю':noun.endsWith('а')?'е':'у')].join(' ');
 if(noun.endsWith('ь')&&words.some(word=>/(?:ая|яя)$/u.test(word)))
  return [dative,[...adjective(true),stem+'и'].join(' ')];
 if(/[а]$/u.test(noun))return [dative];
 const genitive=[...words.map(word=>word.replace(/(ый|ий|ой)$/u,(_,form:string)=>form==='ий'?'его':'ого')),
  stem+(/[ьй]$/u.test(noun)?'я':'а')].join(' ');
 return [dative,genitive];
}
// Original offsets are kept separately from case and whitespace folding.
export function namedSourceSpans(question:string){
 if(question.length>1600)return [];
 const words=[...question.matchAll(/«[^»\n]{1,160}»|["“][^"”\n]{1,160}["”]|[\p{L}\p{N}_]+(?:[-‑–][\p{L}\p{N}_]+)*/gu)];
 return words.flatMap((first,index)=>words.slice(index,index+7).flatMap(last=>{
  const start=first.index!,end=last.index!+last[0].length;
  const text=question.slice(start,end);
  return text.length<=160&&!/[;!?\n]/u.test(text)?[{text,start,end}]:[];
 }));
}
function categoryAlias(value:string){
 const term=resolveLexeme('expense_category',unquote(value),false);
 return term.status==='known'?term.key:null;
}
export function namedSourceRole(field:NameField,start:number,question:string){
 const prefix=foldSource(question.slice(0,start)),length=prefix.length;
 return roleSource(field,null,length,question)||
  field==='categories'&&/(?:^| )на$/u.test(prefix)&&!/(?:^| )(?:не|без|кроме|исключая) на$/u.test(prefix);
}
export function sourceNameIndex(field:NameField,expression:string,question:string,names:readonly string[]):number{
 const value=foldSource(expression),folded=names.map(foldSource);
 // A catalog name itself may begin with a role word. Keep that interpretation;
 // if decoding the wrapper points to another item, require clarification.
 const role=rolePhrase(field,value),forms=new Set([value,unquote(value),...(role?[role.name]:[])]);
 const label=unquote(value);
 const isQuoted=unquote(value)!==value||sourceOccurrences('"'+label+'"',question).length>0||sourceOccurrences("'"+label+"'",question).length>0;
 const alias=field==='categories'?categoryAlias(role?.name??label):null;
 const aliasEvidence=alias!==null&&sourceOccurrences(expression,question).some(span=>
  !!role||namedSourceRole(field,span.start,foldSource(question)));
 const direct=folded.flatMap((n,i)=>forms.has(n)||isQuoted&&quotedInflections(n).includes(label)?[i]:[]);
 const candidates=direct.length||!aliasEvidence?direct:folded.flatMap((n,i)=>categoryAlias(n)===alias?[i]:[]);
 if(candidates.length!==1)throw new TypeError(candidates.length?'TASK_ENTITY_AMBIGUOUS':'TASK_ENTITY_MISSING');
 const name=folded[candidates[0]!]!;
 if(isQuoted&&name!==label&&quotedInflections(name).includes(label)){
  if(!sourceOccurrences('"'+label+'"',question).length&&!sourceOccurrences("'"+label+"'",question).length)throw new TypeError('TASK_EVIDENCE_MISSING');
  return candidates[0]!;
 }
 const literal=name===value||name===unquote(value);
 const source=foldSource(question);
 if(literal&&!sourceOccurrences(expression,question).length){
  const selected=[...source.matchAll(/"([^"\n]{1,160})"|'([^'\n]{1,160})'/gu)].flatMap(match=>{
   const label=match[1]??match[2]!;
   if(!quotedInflections(name).includes(label))return [];
   return folded.flatMap((other,i)=>other===label||quotedInflections(other).includes(label)?[i]:[]);
  });
  if(selected.some(index=>index!==candidates[0]))throw new TypeError('TASK_ENTITY_AMBIGUOUS');
  if(selected.length)return candidates[0]!;
  throw new TypeError('TASK_EVIDENCE_MISSING');
 }
 if(aliasEvidence&&categoryAlias(name)===alias&&name!==label)return candidates[0]!;
 const spans=folded.flatMap(n=>sourceOccurrences(n,question).filter(s=>{const before=source[s.start-1];return before!=='\"'&&before!=="'"||source[s.end]===before;}).map(s=>({...s,name:n})));
 const maximal=spans.filter(a=>!spans.some(b=>b.start<=a.start&&b.end>=a.end&&(b.start<a.start||b.end>a.end)));
 if(!maximal.some(s=>s.name===name&&(literal||!!role&&roleSource(field,role.prep,s.start,question))))throw new TypeError('TASK_EVIDENCE_MISSING');
 return candidates[0]!;
}
