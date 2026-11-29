import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent} from './intent.ts';
import type {State,Environment,ReadTask} from './tasks.ts';
import {analyzerLexicon,resolveLexeme} from './lexicon.ts';
import {queryMetrics} from '../registry.ts';
import {foldSource} from './source-literals.ts';
import {isExactPeriodLiteral,periodExpression} from './period.ts';
import {comparisonPeriodOrder} from './comparison-periods.ts';
import {weekend,workweek} from './weekdays.ts';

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
const empty={metric:null,grouping:null,comparison:null,conditions:[],options:{}} satisfies Parameters;

function report(reads:ReadIntent[]):Extract<Intent,{action:'report'}>{
 return {version:intentVersion,action:'report',binding:newReport,presentation:{format:'auto',detail:'normal'},
  parameters:{steps:reads.map((intent,i)=>({key:'part'+(i+1),intent,after:[],bindings:[]}))}};
}
const baseRead=(metric:Parameters['metric'],conditions:Parameters['conditions']=[],options:Parameters['options']={},grouping:Parameters['grouping']='none')=>
 read({...empty,metric,conditions,options,grouping,comparison:'none'},newReport);

function additionalLocalReport(phrase:string,date:string):ReadIntent|Extract<Intent,{action:'report'}>|null{
 const days=/^(?:сколько (?:ушло денег|(?:я )?потратил[а]?)|покажи расходы) (сегодня|вчера) и (сегодня|вчера)$/u.exec(phrase);
 if(days&&days[1]!==days[2])return report(days.slice(1).map(day=>baseRead('expenses',[setPeriod(day)])));
 const week=/^(?:разбей|покажи) расходы по (будням|выходным) и (будням|выходным)(?: (за .+))?$/u.exec(phrase);
 if(week&&week[1]!==week[2]&&(!week[3]||isExactPeriodLiteral(week[3],date))){
  const conditions=week[3]?[setPeriod(week[3])]:[];
  return report([week[1],week[2]].map(day=>baseRead('expenses',conditions,{weekdays:day==='будням'?workweek:weekend})));
 }
 const gross=/^(?:покажи|посчитай) валовые расходы и возвраты(?: отдельно)?(?: (за .+))?$/u.exec(phrase);
 if(gross&&(!gross[1]||isExactPeriodLiteral(gross[1],date))){
  const conditions=gross[1]?[setPeriod(gross[1])]:[];
  return report([baseRead('gross_expenses',conditions),baseRead('refunds',conditions)]);
 }
 const purchase=/^(?:какова |покажи )?(медианная|средняя) сумма (покупки|покупок)(?: (за .+))?$/u.exec(phrase);
 if(purchase&&(!purchase[3]||isExactPeriodLiteral(purchase[3],date)))
  return baseRead('gross_expenses',[{field:'kind',op:'set',expression:purchase[2]!},...(purchase[3]?[setPeriod(purchase[3])]:[])],
   {statistic:purchase[1]==='медианная'?'median':'mean'});
 const ends=/^(?:какая |покажи )?самая крупная и самая маленькая покупка(?: (за .+))?$/u.exec(phrase);
 if(ends&&(!ends[1]||isExactPeriodLiteral(ends[1],date))){
  const conditions:Parameters['conditions']=[{field:'kind',op:'set',expression:'покупка'},...(ends[1]?[setPeriod(ends[1])]:[])];
  return report([baseRead('gross_expenses',conditions,{statistic:'max',topN:1},'operation'),
   baseRead('gross_expenses',conditions,{statistic:'min',topN:1,direction:'asc'},'operation')]);
 }
 if(/^сколько расходов исключено из аналитики$/u.test(phrase))
  return baseRead('expenses',[{field:'inclusion',op:'set',expression:'исключено из аналитики'}]);
 if(/^сколько осталось от доходов после расходов$/u.test(phrase))return baseRead('difference');
 if(/^сколько (?:я )?переводил[а]? себе между своими счетами$/u.test(phrase))return baseRead('own_transfers');
 return null;
}

// Require a role and explicit quotes for named filters. The same scope
// resolver checks uniqueness and user ownership for model-generated reads.
function namedFilter(tail:string):{period:string;edit:Parameters['conditions'][number]}|null{
 const match=/^(.*?)(?:^| )(по счету|по категории|от контрагента|у контрагента|по контрагенту) "([^"]+)"(?: (за .+))?$/u.exec(tail);
 if(!match||match[1]&&match[4])return null;
 const role=match[2]!;
 const field=role==='по счету'?'accounts':role==='по категории'?'categories':'counterparties';
 return {period:match[1]||match[4]||'',edit:{field,op:'set',expression:match[3]!}};
}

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
export function localReportIntent(env:Environment,state:State):ReadIntent|Extract<Intent,{action:'report'}>|null{
 const phrase=foldSource(env.question).replace(/[?!.]+$/u,'').trimEnd()
  .replace(/^(?:скажи|подскажи),?\s+/u,'');
 const active=simpleActive(state);
 const reference=active?.node.query.filter??{};
 const oldGlobal=active?.node.global;
 const sameCalendarScope=oldGlobal&&oldGlobal.filter.from===env.global.filter.from&&
  oldGlobal.filter.through===env.global.filter.through&&(oldGlobal.touched.period??0)===(env.global.touched.period??0);
 const extra=additionalLocalReport(phrase,env.date);
 if(extra)return extra;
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
  const scope=(suffix?tail.slice(0,suffix.index):tail).trim();
  const namedScope=namedFilter(scope);
  const period=namedScope?.period??scope;
  if(period&&(!hasTemporalPrefix(period)||!validPeriod(period,{})))return null;
  const display=grouping(suffix?.[1]);
  if(named?.statistic&&suffix)return null;
  return read({...empty,...display,grouping:display.grouping??(metric==='attention'?'operation':'none'),metric,comparison:'none',
   options:named?.statistic?{statistic:named.statistic}:display.options,
   conditions:[...(period?[setPeriod(period)]:[]),...(namedScope?[namedScope.edit]:[])]},newReport);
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
 if(/^(?:покажи список операций|из каких операций получились эти расходы)$/u.test(follow)&&
    (follow.startsWith('покажи')||active.node.query.metric==='expenses')){
  const pinned=read({...empty,grouping:'operation'},{mode:'continue',conditions:'pin'});
  return {...pinned,presentation:{format:'operations',detail:'normal'}};
 }
 if(sameCalendarScope&&hasTemporalPrefix(follow)&&validPeriod(follow,reference))return read({...empty,conditions:[setPeriod(follow)]},continuation);
 const by=follow.replace(/^(?:разбей|покажи|раздели|разложи) /u,'');
 if(groupingOnly.test(by))return read({...empty,...grouping(by)},continuation);
 const metric=/^(?:а |и |теперь )(?:покажи )?(доходы|расходы)$/u.exec(phrase);
 return metric?read({...empty,metric:metric[1]==='доходы'?'income':'expenses'},continuation):null;
}
