import {intentVersion} from './intent.ts';
import type {SimpleIntent} from './intent.ts';
import type {State,Environment,ReadTask} from './tasks.ts';
import {analyzerLexicon,resolveLexeme} from './lexicon.ts';
import {queryMetrics} from '../registry.ts';
import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {comparisonPeriodOrder} from './comparison-periods.ts';

type ReadIntent=Extract<SimpleIntent,{action:'read'}>;
type Parameters=ReadIntent['parameters'];
const newReport={mode:'new'} as const;
const continuation={mode:'continue',conditions:'merge_ui'} as const;
const setPeriod=(expression:string)=>({field:'period',op:'set',expression}) as const;
const granularity={ 'по дням':'day','по неделям':'week','по месяцам':'month' } as const;
const groupingPhrase='по (?:категориям|подкатегориям|счетам|банкам|магазинам|контрагентам|дням|неделям|месяцам)';
const groupingTail=new RegExp('(?:^| )('+groupingPhrase+')$','u');
const groupingOnly=new RegExp('^'+groupingPhrase+'$','u');
const hasYear=(s:string)=>/\b\d{4}\b/u.test(s);
const metricForms=analyzerLexicon.filter(entry=>entry.family==='metric')
 .flatMap(entry=>entry.forms.map(foldSource)).sort((a,b)=>b.length-a.length);
const statistics={медиана:'median',среднее:'mean',минимум:'min',максимум:'max'} as const;

function explicitMetric(phrase:string){
 const command=/^(?:покажи|посчитай|выведи) (?:мои )?/u.exec(phrase);
 const requested=command?phrase.slice(command[0].length):phrase;
 const statisticWord=/^(медиана|среднее|минимум|максимум) /u.exec(requested);
 if(!command&&!statisticWord&&!/^(?:сколько|количество|число) операций(?: |$)/u.test(phrase))return null;
 const subject=statisticWord?requested.slice(statisticWord[0].length):requested;
 const form=metricForms.find(value=>subject===value||subject.startsWith(value+' '));
 if(!form)return null;
 const match=resolveLexeme('metric',form);
 const metric=match.status==='known'?queryMetrics.find(key=>key===match.key):undefined;
 const statistic=statisticWord?statistics[statisticWord[1] as keyof typeof statistics]:undefined;
 if(statistic&&metric!=='expenses'&&metric!=='gross_expenses'&&metric!=='income')return null;
 return metric?{metric,tail:subject.slice(form.length).trim(),statistic}:null;
}

function grouping(phrase:string|undefined):Pick<Parameters,'grouping'|'options'>{
 const resolved=phrase?resolveLexeme('grouping',phrase):null;
 const unit=phrase?granularity[phrase as keyof typeof granularity]:undefined;
 return {grouping:resolved?.status==='known'?resolved.key as Parameters['grouping']:null,options:unit?{granularity:unit}:{}};
}
function read(parameters:Parameters,binding:ReadIntent['binding']):ReadIntent{
 return {version:intentVersion,action:'read',binding,parameters,presentation:{format:'auto',detail:'normal'}};
}
function simpleActive(state:State):ReadTask|undefined{
 if(state.pending||state.running||state.failure)return;
 const task=state.history.find(t=>t.handle===state.active);
 if(task?.kind!=='read')return;
 const {comparison,options}=task.node.query;
 if(comparison!=='none'||options?.purpose&&options.purpose!=='summary'||
    options?.statistic&&options.statistic!=='sum'||options?.dateBasis==='posted')return;
 return task;
}
/** Cheap, complete clauses only. Remain on the reviewed path for anything
 * with an unrecognized condition, ambiguous binding, or unsupported period. */
export function localReportIntent(env:Environment,state:State):ReadIntent|null{
 const phrase=foldSource(env.question).replace(/[?!.]+$/u,'').trimEnd()
  .replace(/^(?:скажи|подскажи),?\s+/u,'');
 const active=simpleActive(state);
 const reference=active?.node.query.filter??{};
 const oldGlobal=active?.node.global;
 const sameCalendarScope=oldGlobal&&oldGlobal.filter.from===env.global.filter.from&&
  oldGlobal.filter.through===env.global.filter.through&&(oldGlobal.touched.period??0)===(env.global.touched.period??0);
 const empty={metric:null,grouping:null,comparison:null,conditions:[],options:{}} satisfies Parameters;
 const hasTemporalPrefix=(s:string)=>/^(?:за |в |с |сегодня$|вчера$)/u.test(s);
 const validPeriod=(s:string,prior:typeof reference)=>{
  if(!isExactPeriodLiteral(s,env.date,prior))return false;
  // A named account or category can also be a calendar word.
  const name=s.replace(/^в /u,'');
  return s.startsWith('за ')||!Object.values(env.catalog).some(rows=>rows.some(item=>foldSource(item.name)===name));
 };

 const request=/^(?:(?:покажи|посчитай|выведи) (?:мои )?(расходы|траты|доходы)|(?:мои )?(расходы|траты|доходы)|сколько (?:я )?(потратил[а]?|заработал[а]?)|как(?:ой|ие) (?:у меня )?(доходы?))(?=$| )/u.exec(phrase);
 const named=explicitMetric(phrase);
 if(named||request){
  const metric=named?.metric??(/^(?:доход|заработ)/u.test(request?.slice(1).find(Boolean)??'')?'income':'expenses');
  const tail=named?.tail??phrase.slice(request![0].length).trim();
  const suffix=groupingTail.exec(tail);
  const period=(suffix?tail.slice(0,suffix.index):tail).trim();
  if(period&&(!hasTemporalPrefix(period)||!validPeriod(period,{})))return null;
  const display=grouping(suffix?.[1]);
  if(named?.statistic&&suffix)return null;
  return read({...empty,...display,grouping:display.grouping??(metric==='attention'?'operation':'none'),metric,comparison:'none',
   options:named?.statistic?{statistic:named.statistic}:display.options,conditions:period?[setPeriod(period)]:[]},newReport);
 }

 const compare=/^(?:а )?(?:сравни|сопоставь)(?: (расходы|траты|доходы))? (.+?) и (.+)$/u.exec(phrase);
 if(compare&&(compare[1]||sameCalendarScope)){
  const metric=compare[1]?(compare[1]==='доходы'?'income':'expenses'):null;
  const prior=metric?{}:reference;
  const periods=[compare[2]!,compare[3]!] as const;
  if(periods.some(p=>!validPeriod(p,prior)))return null;
  try{
   const first=periodExpression(periods[0],env.question,env.date,prior);
   const second=periodExpression(periods[1],env.question,env.date,prior);
   if(hasYear(periods[0])!==hasYear(periods[1])&&first.from?.slice(0,4)!==second.from?.slice(0,4))return null;
   const ranges=[first,second] as const;
   const [base,target]=comparisonPeriodOrder(ranges,env.question,env.date);
   const {from,through}=ranges[base];
   if(!from||!through)return null;
   return read({...empty,metric,grouping:metric?'none':null,comparison:'custom',conditions:[setPeriod(periods[target])],
    options:{comparisonPeriod:{from,through}}},metric?newReport:continuation);
  }catch(error){if(!(error instanceof TypeError))throw error;return null;}
 }

 if(!active)return null;
 const follow=phrase.replace(/^(?:(?:а|и|теперь|тогда) )+/u,'');
 if(sameCalendarScope&&hasTemporalPrefix(follow)&&validPeriod(follow,reference))return read({...empty,conditions:[setPeriod(follow)]},continuation);
 const by=follow.replace(/^(?:разбей|покажи|раздели|разложи) /u,'');
 if(groupingOnly.test(by))return read({...empty,...grouping(by)},continuation);
 const metric=/^(?:а |и |теперь )(?:покажи )?(доходы|расходы)$/u.exec(phrase);
 return metric?read({...empty,metric:metric[1]==='доходы'?'income':'expenses'},continuation):null;
}
