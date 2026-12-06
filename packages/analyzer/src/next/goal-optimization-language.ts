/** Bounded, compositional reduction language. Parse the entire utterance;
 * numeric roles and negation are never corrected or inferred from partial text. */
import {foldSource} from './source-literals.ts';
import {resolveLexeme} from './lexicon.ts';
export type CategoryReduction={label:string;percent:number};
const command=/^(?:сократи(?:те|м)?|сократить|уменьши(?:те|м)?|уменьшить|снизь(?:те)?|снизим|снизить|урежь(?:те)?|урежем|урезать|сбавь(?:те)?|рассчитай(?:те)? сокращение|посчитай(?:те)? экономию|сэкономь(?:те)?)\s+/u;
const spending=/^(?:я )?(?:буду|будем|стану|станем|хочу|хотим|могу|можем|давай(?:те)?(?: будем)?|планирую)\s+(?:тратить|расходовать|потратить)\s+/u;
const role=/^(?:(?:мои )?(?:расходы|траты|затраты|расходов|трат|затрат)(?:\s+(?:по|на))?\s+|(?:по|на)\s+)?(?:категори(?:ю|и|ям|я|ей)\s+)?/u;
const intro=/^(?:(?:а\s+)?(?:что если|если|давай(?:те)?|пожалуйста|а можно|можно ли|хочу|планирую|а если)(?:,\s*|\s+))/u;
const stopWords=/(?:^|\s)(?:не|без|кроме|исключая|или|либо|вместо|до|после|за|вчера|сегодня|как|почему|что|удали|удалить|измени|изменить|перенеси|переведи|покажи|покажите|сравни|сравните|рассчитай|посчитай|прибавь|увеличь|увеличить|увеличим|платеж|платежи|ставку)(?=\s|$)/u;
const amountPattern=/(?:\s+на\s+|\s*[:−–—-]\s*|\s+)(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)(?![\p{L}\d])/gu;
function labelOf(raw:string){
 const t=raw.replace(role,'').trim();
 if(/^"[^"]{1,100}"$/u.test(t))return t.slice(1,-1).trim()||null;
 if(!/^[\p{L}\p{N}][\p{L}\p{N} &-]{0,99}$/u.test(t)||stopWords.test(t))return null;
 return t.trim()||null;
}
function percentOf(raw:string){const value=Number(raw.replace(',','.'));return Number.isFinite(value)&&value>=0.01&&value<=100?value:null;}
function unquoted(q:string,index:number){return (q.slice(0,index).match(/"/g)?.length??0)%2===0;}
export function categoryOptimizationRequest(question:string):CategoryReduction[]|null{
 if(question.length>1000)return null;
 let q=foldSource(question).replace(/[.!?]+$/u,'');
 if((q.match(/"/g)?.length??0)%2!==0)return null;
 q=q.replace(intro,'');
 // A single amount can precede its category. Never use a partial match
 // from a longer request, or confuse "до 15%" with a reduction of 15%.
 const reverse=/^(?:сократи(?:те)?|уменьши(?:те)?|снизь(?:те)?|урежь(?:те)?) на (\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)\s+(.+)$/u.exec(q);
 const lessFirst=/^на (\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|процент(?:а|ов)?)\s+меньше\s+(?:тратить|расходовать)\s+(.+)$/u.exec(q);
 const single=reverse??lessFirst;
 if(single){const label=labelOf(single[2]!),percent=percentOf(single[1]!);if(label&&percent!==null)return [{label,percent}];}
 const selected:CategoryReduction[]=[];
 let end=0;
 // Each explicit quantity closes one clause. A comma in a decimal or a
 // conjunction in a category name does not split a financial condition.
 for(const match of q.matchAll(amountPattern)){
  if(!unquoted(q,match.index))continue;
  if(selected.length>=5)return null;
  let part=q.slice(end,match.index).trim(),direction=false;
  if(selected.length){
   const separator=/^(?:[,;]\s*(?:(?:а|и|а также)\s+)?|(?:а также|а|и)\s+)/u.exec(part);
   if(!separator)return null;
   part=part.slice(separator[0].length).trim();
  }
  if(command.test(part)){direction=true;part=part.replace(command,'');}
  else if(spending.test(part)){part=part.replace(spending,'');}
  else if(/^(?:тратить|расходовать)\s+/u.test(part)){part=part.replace(/^(?:тратить|расходовать)\s+/u,'');}
  else if(/^(?:экономить|сэкономить)\s+/u.test(part)){direction=true;part=part.replace(/^(?:экономить|сэкономить)\s+/u,'');}
  const following=q.slice(match.index+match[0].length),less=/^\s+меньше(?=$|[\s,;])/u.exec(following);
  const negative=/^\s*[−-]/u.test(match[0]);
  if(!selected.length&&!direction&&!less&&!negative)return null;
  const label=labelOf(part),percent=percentOf(match[1]!);
  if(!label||percent===null||selected.some(s=>s.label===label))return null;
  selected.push({label,percent});
  end=match.index+match[0].length+(less?.[0].length??0);
 }
 if(selected.length&&q.slice(end).trim()==='')return selected;

 return null;
}
export function categoryNameMatches<T extends {key:string;label:string}>(requested:string,categories:readonly T[]):T[]{
 const normalized=foldSource(requested),exact=categories.filter(c=>foldSource(c.label)===normalized);
 if(exact.length)return exact;
 // Only a dictionary-backed alias can match an existing observed category.
 // Fuzzy matching is limited to the requested word, never arbitrary user
 // category names. A narrower term (taxi, fuel, medicines) is not expanded.
 const alias=resolveLexeme('expense_category',normalized,true);
 if(alias.status!=='known')return [];
 return categories.filter(c=>{const target=resolveLexeme('expense_category',c.label);return target.status==='known'&&target.key===alias.key;});
}
export function reductionBasisPoints(percent:number){
 if(!Number.isFinite(percent)||percent<0.01||percent>100||Math.abs(percent*100-Math.round(percent*100))>1e-8)throw new TypeError('TASK_GOAL_ROLE_EVIDENCE');
 return BigInt(Math.round(percent*100));
}
