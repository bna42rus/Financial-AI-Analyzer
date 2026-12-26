/** A comparison proof covers a complete utterance, not just the word "сравни".
 * Resolve operands only from the active pair or its explicitly recorded pair.
 * Everything else (new inputs, conflicting metrics, additional requests) stays unproved. */

import {foldSource} from './source-literals.ts';
import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State,StoredTask,Prepared} from './tasks.ts';
type Domain='deposit'|'loan';
type Metric='interest'|'value'|'total_paid'|'payment';
const pair=String.raw`(?:(?:по|из|для) )?(?:(?:двум|двух|двумя|два|оба|обоим|обоих) (?:предыдущих|предыдущим|предыдущие|последних|последним|последние|сохраненных|прошлых|только что рассчитанных)|(?:предыдущие|последние|предыдущих|последних|эти) (?:два|двух)|оба(?: этих)?) (?:вариант(?:а|ам|ов)? |расчет(?:а|ам|ов)? )?(вклад(?:а|ам|ов|ы)?|депозит(?:а|ов|ам|ы)?|кредит(?:а|ам|ов|ы)?|ипотек(?:и|ам)?)`;
const metricAtoms:[Metric,RegExp][]=[
 ['interest',/(?:суммарные |общие |сумма |итоговые )?(?:начисленные |начисленных |уплаченные )?(?:проценты|процентов|процентам)(?: за (?:весь )?срок)?/u],
 ['value',/(?:итоговая сумма|итоговой сумме|сумма к концу срока)/u],
 ['total_paid',/(?:сумма выплат|общая сумма выплат|общей сумме выплат)/u],
 ['payment',/(?:первый платеж|первому платежу)/u],
];
const bounded=(re:RegExp)=>new RegExp('(?<![\\p{L}\\p{N}])(?:'+re.source+')(?![\\p{L}\\p{N}])','gu');
function domain(t:StoredTask):Domain|null{
 if(t.kind==='calculation'&&t.calculator==='deposit'&&!t.goal&&!t.obligationSource&&!t.unresolvedFields?.length)return 'deposit';
 if(t.kind==='loan'&&t.results.length===1&&!t.goal&&!t.unresolvedFields?.length)return 'loan';
 return null;
}
export function savedComparison(q:string,s:State):Extract<SimpleIntent,{action:'compare'}>|null{
 if(!q||q.length>360||s.pending||s.running||s.failure)return null;
 let text=foldSource(q).replace(/[.!?]+$/u,'');
 const mentions=[...text.matchAll(bounded(new RegExp(pair,'u')))];if(mentions.length!==1)return null;
 const ref=mentions[0]!,kind:Domain=/^(?:вклад|депозит)/u.test(ref[1]!)?'deposit':'loan';
 text=text.replace(ref[0],'@pair');
 const found=metricAtoms.flatMap(([k,r])=>[...text.matchAll(bounded(r))].map(m=>({k,l:m[0]})));
 if(found.length!==1)return null;const m=found[0]!;
 if(kind==='deposit'&&!['interest','value'].includes(m.k)||kind==='loan'&&m.k==='value')return null;
 text=text.replace(m.l,'@metric');
 const directions=[...text.matchAll(bounded(/больше|выше|максимальн(?:ые|ая|ый)|меньше|ниже|минимальн(?:ые|ая|ый)/u))];
 if(directions.length>1)return null;
 const objective=directions.length?/^(?:больше|выше|макс)/u.test(directions[0]![0])?'max':'min':kind==='deposit'?'max':'min';
 if(directions.length)text=text.replace(directions[0]![0],'@direction');
 text=text.replace(/(?:[.!?;,]\s*| и )(?:сколько составляет разница|какая (?:будет )?разница|на сколько(?: рублей)?|покажи разницу(?: в рублях)?|посчитай разницу(?: в рублях)?)$/u,'');
 const ranking=/^(?:(?:сравни|сопоставь|возьми) )?@pair[.,;:]? (?:выбери|покажи|назови) (?:тот|вариант|вклад|кредит),? (?:где|у которого|в котором) @metric @direction$/u;
 const direct=/^(?:сравни|сопоставь) @pair по @metric$/u;
 const question=/^(?:в каком|у какого) @pair @metric @direction$/u;
 if(!ranking.test(text)&&!direct.test(text)&&!question.test(text))return null;
 const active=s.history.find(x=>x.handle===s.active);
 const saved=active?.kind==='deposit_comparison'&&kind==='deposit'?active.scenarios:
  active?.kind==='loan'&&active.comparison?null:undefined;
 if(saved===null)return null;
 const rows=saved?saved.map(h=>s.history.find(x=>x.handle===h)):s.history.slice(-2);
 if(rows.length!==2||!saved&&rows.at(-1)?.handle!==s.active||rows.some(t=>!t||domain(t)!==kind)||rows[0]!.handle===rows[1]!.handle)return null;
 return {version:intentVersion,action:'compare',binding:{mode:'new'},parameters:{scenarios:rows.map(t=>t!.handle),criterion:m.k,objective},presentation:{format:'auto',detail:'normal'}};
}
export function provedSavedComparison(q:string,s:State,i:SimpleIntent|null,t:Prepared|null):boolean{
 const p=savedComparison(q,s);
 if(!p||i?.action!=='compare'||(i.binding.mode!=='new'||i.presentation.format!=='auto'||i.presentation.detail!=='normal'||p.parameters.criterion!==i.parameters.criterion||p.parameters.objective!==i.parameters.objective||JSON.stringify(p.parameters.scenarios)!==JSON.stringify(i.parameters.scenarios))||!t||!['deposit_comparison','loan_comparison'].includes(t.kind))return false;
 return (t.kind==='deposit_comparison'||t.kind==='loan_comparison')&&t.criterion===p.parameters.criterion&&t.objective===p.parameters.objective&&(t.kind==='deposit_comparison'?JSON.stringify(t.scenarios)===JSON.stringify(p.parameters.scenarios):p.parameters.scenarios.every((h,n)=>{const a=s.history.find(x=>x.handle===h);return a?.kind==='loan'&&a.results.length===1&&JSON.stringify(a.results[0]!.input)===JSON.stringify(t.inputs[n]);}));
}
