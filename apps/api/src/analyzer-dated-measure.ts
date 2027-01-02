/** One non-executing offer, never a local answer or arbitrary household grant.
 * Consume the whole request: exactly one positive report instruction, one
 * registered metric and one source-bound date range. Remaining tokens can
 * describe output only. Unknown entity/filter/negative constraints abstain. */
import {registeredMonthlyMetricNames} from '../../../packages/analyzer/src/next/composition-fact-registry.ts';
import {analyzerLexicon} from '../../../packages/analyzer/src/next/lexicon.ts';
import {foldSource} from '../../../packages/analyzer/src/next/source-literals.ts';
import {conversationPolicy} from '../../../packages/analyzer/src/agent/conversation-policy.ts';
import {readCapability} from '../../../packages/analyzer/src/registry.ts';
import type {Environment} from '../../../packages/analyzer/src/next/tasks.ts';
type Window={source:string;period:{from?:string;through?:string}};
const fold=(w:string)=>w.length<4?w:w.replace(/(?:ыми|ими|ого|ему|ому|ым|им|ых|их|ый|ий|ые|ие|ам|ям|ов|ей|ы|и|а|я|у|ю)$/u,'');
const words=(s:string)=>foldSource(s).match(/[\p{L}]+/gu)??[];
const metrics=analyzerLexicon.filter(x=>x.family==='metric'&&readCapability.metrics.some(v=>v===x.key)).flatMap(x=>[...x.forms,...registeredMonthlyMetricNames(x.key)].map(f=>({key:x.key,ws:words(f).map(fold)})));
const surface=new Set(words('весь всего общая общий общую итог сумма сумму в по с его её их и а не мне разрезе состав экономические составляющие составляющими разбивка группировку группировка группы покупок').map(fold));
export function datedMeasureOffer(env:Environment,periods:readonly Window[]){
 if(periods.length!==1||env.question.length>420||conversationPolicy(env.question).deny||env.ledgerPartialRoles?.length||Object.keys(env.global.filter).some(k=>!['from','through'].includes(k)))return;
 const {source,period:{from,through}}=periods[0]!;if(!from||!through||!source||!env.question.includes(source)||env.question.indexOf(source)!==env.question.lastIndexOf(source)||env.global.filter.from&&from<env.global.filter.from||env.global.filter.through&&through>env.global.filter.through)return;
 const s=foldSource(env.question.replace(source,' ')).replace(/^[\s,.:;]+|[\s.!?]+$/gu,'');if(!/^(?:покажи(?:те)?|выведи(?:те)?|посчитай(?:те)?|рассчитай(?:те)?) (?=\p{L})/u.test(s)||/[^\p{L}\s,]/u.test(s))return;
 const ws=words(s).slice(1).map(fold);if(ws.length>36||!ws.length)return;
 // «не» can qualify a presentation axis, never the selected metric or rows.
 if(ws.some((w,i)=>w==='не'&&(ws[i-1]!=='а'||!['группировку','разбивку','группы'].map(fold).includes(ws[i+1]??''))))return;
 const candidates=new Set<string>();for(const {key,ws:terms} of metrics){if(terms.length<1)continue;for(let i=0;i<=ws.length-terms.length;i++){
  if(!terms.every((v,j)=>v===ws[i+j])||ws[i-1]==='не')continue;
  const left=ws.slice(0,i),right=ws.slice(i+terms.length);
  if(left.some(k=>['и','а','не'].includes(k))||right.some(k=>k===fold('приток')||k===fold('отток')))continue;
  const typedOutflow=['loan_payments','loan_principal','loan_costs','fees','expenses'].includes(key),typedIncome=key==='income';
  if(left.every(k=>surface.has(k)||typedOutflow&&k===fold('отток')||typedIncome&&k===fold('приток'))&&right.every(k=>surface.has(k)))candidates.add(key);
 }}
 if(candidates.size!==1)return;const metric=readCapability.metrics.find(x=>candidates.has(x));if(!metric)return;
 return {label:analyzerLexicon.find(x=>x.family==='metric'&&x.key===metric)!.label+' · '+from+' — '+through,query:readCapability.parse({name:'query_finances',metric,grouping:'none',comparison:'none',filter:{from,through}}),exploratory:false as const};
}

/** An explicitly named budget is an independently scoped object, not a
 * merchant or permission for the household ledger. The writer can select
 * a registered view only for THIS literal name and THIS as-of date. */
export function datedBudgetOffer(env:Environment){
 if(conversationPolicy(env.question).deny||env.ledgerPartialRoles?.length||Object.keys(env.global.filter).some(k=>!['from','through'].includes(k)))return;
 const q=env.question.normalize('NFKC').trim(),match=/^([^«»"!?;.]{1,100})\s+бюджет(?:а|у|е)?\s+[«"]([^«»"\n]{1,100})[»"]\s+на\s+(\d{4}-\d{2}-\d{2})[.!?]?$/iu.exec(q);if(!match)return;
 const [op,...rest]=words(match[1]!);if(!op||!['покажи','покажите','проверь','проверьте','рассчитай','рассчитайте','оцени','оцените','выведи','выведите','сравни','сравните'].includes(op)||rest.some(w=>!/^(?:по|на|и|с|риск|риски|факт|план|лимит|превышени[ея]|остаток|прогноз|расходы|ориентир|недельный|неделю|исполнение|этого|моего)$/u.test(w)))return;
 if(!match[2]!.trim()||match[2]!.length>100)return;const date=match[3]!;
 if(!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||env.global.filter.from&&date<env.global.filter.from||env.global.filter.through&&date>env.global.filter.through)return;
 return {name:match[2]!,date};
}
