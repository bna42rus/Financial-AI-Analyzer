import {intentVersion} from './intent.ts';
import type {Intent,SimpleIntent} from './intent.ts';
import type {State,Environment,ReadTask} from './tasks.ts';
import {compositionPendingTarget} from './tasks.ts';
import {analyzerLexicon,resolveLexeme} from './lexicon.ts';
import {queryMetrics} from '../registry.ts';
import {foldSource,sourceNameIndex} from './source-literals.ts';
import {isExactPeriodLiteral,matchedMonthPeriods,periodExpression,periodFacts} from './period.ts';
import {comparisonPeriodOrder} from './comparison-periods.ts';
import {weekend,workweek} from './weekdays.ts';
import {clockFromQuestion,literalReadFilter,exactTemporalRead} from './read-filters.ts';
import {reportFollowUp} from './report-followup.ts';
import {explicitNewTaskBody,freshTaskParsingState,nowDiscourseParticle} from './independent-composition.ts';
import {amountMeaning} from './amount-bound-evidence.ts';
import {assistantAmountLiteral} from '../assistant-money.ts';
import {readScopeWithoutPeriod} from './source-intent.ts';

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

/** Use one proven calendar span in either word order. Extra conditions must
 * remain visible to the ordinary report grammar or to the model. */
function localPeriodTotal(phrase:string,env:Environment):ReadIntent|null{
 if(phrase.length>160||!/(?:сколько|итог|сумм)/u.test(phrase)||phrase.includes('"'))return null;
 let dates:ReturnType<typeof periodFacts>;
 try{dates=periodFacts(phrase,env.date);}catch{return null;}
 const match=dates[0];
 if(dates.length!==1||!match||!isExactPeriodLiteral(match.source,env.date))return null;
 const {start,end,source}=match;
 const before=phrase.slice(0,start);
 const modifier=/(?:^|\s)(?:за|в)\s+$/u;
 const period=source.replace(/^в /u,'');
 if(!source.startsWith('за ')&&!/за\s+$/u.test(before)&&
    Object.values(env.catalog).some(items=>items.some(item=>foldSource(item.name)===period)))return null;
 const rest=(before.replace(modifier,' ')+' '+phrase.slice(end).replace(/^\s*[,;:]/u,'')).trim().replace(/\s+/gu,' ');
 const amount=/^(?:(?:покажи|посчитай|подскажи) )?(?:сколько (?:я )?|(?:какой )?итог |сумм[ау] )(\p{L}+)$/u.exec(rest);
 const metric=amount?resolveLexeme('metric',amount[1]!,false):null;
 return metric?.status==='known'&&(metric.key==='expenses'||metric.key==='income')?baseRead(metric.key,[setPeriod(source)]):null;
}

function quotedRead(phrase:string,env:Environment){
 const exact=/^(?:одна цифра для сверки: )?сколько (?:я )?потратил[а]? только в категории ("[^"]{1,160}") (?:по операциям )?(?:на даты |за период |с )?(\d{4}-\d{2}-\d{2} (?:по|до) \d{4}-\d{2}-\d{2}(?: включительно)?)$/u.exec(phrase);
 if(exact){
  const expression=exact[1]!,period=exact[2]!;
  try{
   const categories=env.catalog.categories;
   const index=sourceNameIndex('categories',expression,env.question,categories.map(category=>category.name));
   if(categories[index]?.role!=='expense'||!isExactPeriodLiteral(period,env.date))return null;
  }catch(error){if(error instanceof TypeError)return null;throw error;}
  return baseRead('expenses',[setPeriod(period),{field:'categories',op:'set',expression}]);
 }
 const forms=[
  {pattern:/^(?:мне нужны|покажи) (?:исходные )?операции по (расходам|доходам) категории "([^"]+)" (за .+?)[.;] (?:выведи|покажи) список операций без группировки$/u,period:3,name:2,field:'categories',metric:'expenses',group:'operation',metricCapture:true},
  {pattern:/^(за .+?) покажи итог расходов в "([^"]+)"$/u,period:1,name:2,field:'categories',metric:'expenses',group:'none',implied:true},
  {pattern:/^в "([^"]+)" (за .+?) сколько вышло расходов$/u,period:2,name:1,field:'categories',metric:'expenses',group:'none',implied:true},
  {pattern:/^подбей траты (за .+?), только категория "([^"]+)"$/u,period:1,name:2,field:'categories',metric:'expenses',group:'none'},
  {pattern:/^итог по "([^"]+)" (за .+?), другие категории не нужны$/u,period:2,name:1,field:'categories',metric:'expenses',group:'none',implied:true},
  {pattern:/^какие операции относятся к "([^"]+)" (за .+)$/u,period:2,name:1,field:'categories',metric:'expenses',group:'operation',implied:true},
  {pattern:/^покажи списком траты в категории "([^"]+)" (за .+)$/u,period:2,name:1,field:'categories',metric:'expenses',group:'operation'},
  {pattern:/^покажи категории трат по счету "([^"]+)" (за .+)$/u,period:2,name:1,field:'accounts',metric:'expenses',group:'category'},
  {pattern:/^какие переводы (?:я )?отправлял[а]? контрагенту "([^"]+)" (за .+)$/u,period:2,name:1,field:'counterparties',metric:'transfers_out',group:'operation'},
  {pattern:/^покажи полученные переводы от "([^"]+)" (за .+)$/u,period:2,name:1,field:'counterparties',metric:'transfers_in',group:'operation',implied:true},
  {pattern:/^операции с "([^"]+)" (за .+)$/u,period:2,name:1,field:'counterparties',metric:'operation_count',group:'operation',implied:true},
 ] as const;
 for(const form of forms){
  const match=form.pattern.exec(phrase);
  if(!match)continue;
  const period=match[form.period]!,name=match[form.name]!;
  if(!isExactPeriodLiteral(period,env.date))return null;
  if('implied'in form){
   if(Object.values(env.catalog).flat().filter(item=>foldSource(item.name)===name).length!==1)return null;
   if(form.field==='categories'&&!env.catalog.categories.some(item=>foldSource(item.name)===name&&item.role==='expense'))return null;
   if(form.field==='counterparties'&&!env.catalog.counterparties.some(item=>foldSource(item.name)===name))return null;
  }
  const metric='metricCapture'in form&&match[1]==='доходам'?'income':form.metric;
  return baseRead(metric,[setPeriod(period),{field:form.field,op:'set',expression:name}],{},form.group);
 }
 return null;
}

/** The question can request a derived fact over two already validated
 * read results. Scopes and units are verified again by the presenter. */
export function ledgerReportDerivation(question:string):'ratio'|'difference'|null{
 const phrase=foldSource(question).replace(/"[^"\n]*"/gu,' ');
 const share=/(?:дол[яиюе]|какая часть|какой процент|сколько процентов)/u.test(phrase)&&/расход|трат|бюджет/u.test(phrase);
 const difference=/(?:разниц|насколько (?:больше|меньше)|на сколько)/u.test(phrase);
 return share?'ratio':difference?'difference':null;
}

function expensesAndRefunds(phrase:string,date:string){
 const metric=/^(?:(?:мне (?:нужно|надо) увидеть|хочу увидеть|покажи|посчитай) )?(валовые расходы|расходы до возвратов|полный расход|расходы) (за .+?),? и (?:отдельно |еще )?(?:сумму )?возврат(?:ы|ов) (за .+?)(?:,? (?:отдельно|двумя (?:разными )?итогами))?$/u.exec(phrase);
 if(!metric)return null;
 const [,name,first,second]=metric;
 if(!isExactPeriodLiteral(first!,date)||!isExactPeriodLiteral(second!,date))return null;
 return report([
  baseRead(name==='валовые расходы'||name==='расходы до возвратов'?'gross_expenses':'expenses',[setPeriod(first!)]),
  baseRead('refunds',[setPeriod(second!)]),
 ]);
}

/** Parse an intersection of typed clauses in any order. Every character
 * between clauses must be consumed and every field must have a unique value. */
function qualifiedRead(env:Environment,active:ReadTask|undefined,amountWitness=false):ReadIntent|null{
 const question=env.question.trim().replace(/[?!.]+$/u,'');
 const fresh=/^(?:(?:скажи|подскажи),?\s+)?(?:(?:покажи|посчитай|найди|выведи)\s+(расходы|траты|доходы)|сколько\s+(?:я\s+)?(потратил[а]?|заработал[а]?))\s+/iu.exec(question);
 const follow=active&&!active.node.query.filter.rowSelection&&!active.node.query.options?.groupFilter&&/^(?:а(?:\s+теперь)?|теперь)[,:]?\s+/iu.exec(question);
 // The additional complete phrases below are witnesses after a read proposal,
 // not a new unconditional local-dispatch route. No field may be skipped.
 const explicit=amountWitness&&/^(расходы|траты|доходы)\s+/iu.exec(question);
 const categoryVerb=amountWitness&&!fresh&&!explicit&&/^(?:посчитай|покажи|выведи)\s+/iu.exec(question);
 const prefix=fresh||follow||explicit||categoryVerb;
 if(!prefix)return null;
 const metric=fresh?(/^(?:доходы|заработал[а]?)$/iu.test(fresh[1]??fresh[2]!)?'income':'expenses'):
  explicit?(/^доходы$/iu.test(explicit[1]!)?'income':'expenses'):categoryVerb?'expenses':active!.node.query.metric;
 if(metric!=='income'&&metric!=='expenses')return null;
 const tail=question.slice(prefix[0].length);
 const words=[...tail.matchAll(/«[^»\n]{1,160}»|["“][^"”\n]{1,160}["”]|[^\s]+/gu)];
 if(words.length<3||words.length>38||tail.length>420)return null;
 type Edit=Parameters['conditions'][number];
 const atom=(expression:string,first:boolean):Edit|null=>{
  const text=foldSource(expression);
  if(categoryVerb&&first){
   // A bare catalog label can denote an expense subject only if there is
   // exactly one such owned expense category and no competing catalog role.
   const all=Object.values(env.catalog).flat().filter(i=>foldSource(i.name)===text);
   if(all.length!==1||!env.catalog.categories.some(i=>i===all[0]&&i.role==='expense'&&!('hidden' in i&&i.hidden)))return null;
   return {field:'categories',op:'set',expression};
  }
  if(amountWitness&&/^(?:только )?покупки$/iu.test(text)){
   const quote=expression.match(/покупки$/iu)![0];return {field:'kind',op:'set',expression:quote};
  }
  if(/^(?:за|с|в) /u.test(text)&&isExactPeriodLiteral(expression,env.date,active&&!fresh?active.node.query.filter:{}))return setPeriod(expression);
  if((amountWitness&&amountMeaning(expression,true))||/^(?:(?:строго )?(?:дороже|больше|дешевле|меньше)|не (?:больше|меньше|менее|более)|от|до) [+-]?\d/u.test(text)){
   try{assistantAmountLiteral(expression,'absolute_operation');return {field:'amount',op:'set',expression};}
   catch(error){if(!(error instanceof TypeError))throw error;}
  }
  const bank=/^по\s+(.+)$/iu.exec(expression)?.[1]??expression;
  if((/^по /u.test(text)||text.startsWith('кроме '))&&literalReadFilter('bank',bank)&&
   !Object.values(env.catalog).some(items=>items.some(item=>foldSource(item.name)===foldSource(bank.replace(/^кроме\s+/iu,'')))))
   return {field:'bank',op:'set',expression:bank};
  const category=/^(?:в категории|по категории|на)\s+(.+)$/iu.exec(expression);
  const excluded=/^кроме\s+(?:категории\s+)?(.+)$/iu.exec(expression);
  const account=/^(?:по сч[её]ту|на сч[её]те|со сч[её]та)\s+(.+)$/iu.exec(expression);
  const counterparty=/^(?:у контрагента|по контрагенту)\s+(.+)$/iu.exec(expression);
  const field=category||excluded?'categories':account?'accounts':counterparty?'counterparties':null;
  const name=(category??excluded??account??counterparty)?.[1];
  if(!field||!name)return null;
  try{
   const items=env.catalog[field];
   const item=items[sourceNameIndex(field,name,env.question,items.map(entry=>entry.name))];
   if(!item||'hidden' in item&&item.hidden||field==='categories'&&(!('role' in item)||typeof item.role!=='string'||![metric==='expenses'?'expense':'income','both'].includes(item.role)))return null;
   // The compiler requires the complete exclusion, followed by the name.
   // Preserve the full user phrase, including a named role when present.
   return {field,op:'set',expression:excluded?expression:name};
  }catch(error){if(error instanceof TypeError)return null;throw error;}
 };
 const edges=words.map((first,start)=>words.slice(start,start+12).flatMap((last,i)=>{
  const span=tail.slice(first.index!,last.index!+last[0].length);
  const raw=amountWitness?span.replace(/,$/u,''):span;
  if(/[;!?,]/u.test(raw.replace(/(\d),(?=\d)|«[^»]+»|"[^"]+"|“[^”]+”/gu,'')))return [];
  const edit=atom(raw,start===0);
  return edit?[{edit,next:start+i+1}]:[];
 }));
 const interpretations:Edit[][]=[];
 function walk(index:number,edits:Edit[]){
  if(interpretations.length>1)return;
  if(index===words.length){if(edits.length>=2)interpretations.push(edits);return;}
  if(edits.length===5)return;
  for(const {edit,next} of edges[index]!)if(!edits.some(other=>other.field===edit.field))walk(next,[...edits,edit]);
 }
 walk(0,[]);
 if(interpretations.length!==1)return null;
 return fresh||explicit||categoryVerb?baseRead(metric,interpretations[0]):read({...empty,conditions:interpretations[0]!},continuation);
}


/** Complete standalone intersection; only a single asserted monetary predicate
 * and its own explicit unit can witness a normalized weak-model threshold. */
export function proveAmountReadSource(env:Environment){
 if(env.question.length>520||!/[0-9]/u.test(env.question))return null;
 const intent=qualifiedRead(env,undefined,true);
 if(!intent||intent.binding.mode!=='new')return null;
 const amounts=intent.parameters.conditions.filter(e=>e.field==='amount');
 if(amounts.length!==1||amounts[0]!.op!=='set'||!amountMeaning(amounts[0]!.expression,true))return null;
 return {intent,quote:amounts[0]!.expression};
}

/** Closed named report grammar, before directory lookup. Each operand belongs to
 * its own read; in particular a denominator with a cleared category has no name slot.
 * A syntax match alone does NOT authorize a read. */
type NamedOperand={field:'categories'|'accounts';expression:string};
type NamedFrame={reads:ReadIntent[];operands:NamedOperand[];report:boolean;rootOnly?:true;distinct?:true};
const frame=(reads:ReadIntent[],report:boolean,flags:{rootOnly?:true;distinct?:true}={}):NamedFrame=>({
 reads,report,...flags,operands:reads.flatMap(r=>r.parameters.conditions.flatMap(c=>
  c.op==='set'&&(c.field==='categories'||c.field==='accounts')?[{field:c.field,expression:c.expression}]:[])),
});
export function namedReportFrame(phrase:string,date:string):NamedFrame|null{
 const share=/^(?:какую долю (?:всех|общих) расходов занимает|покажи долю (?:всех|общих) расходов по категории|какая доля (?:всех|общих) расходов приходится на) ("[^"]{1,160}"|[\p{L}\p{N} -]{1,160}?) ((?:за|с|в) .+)$/u.exec(phrase);
 if(share&&isExactPeriodLiteral(share[2]!,date)){
  const period=setPeriod(share[2]!);
  return frame([baseRead('expenses',[period,{field:'categories',op:'set',expression:share[1]!}]),
   baseRead('expenses',[period,{field:'categories',op:'clear'}])],true);
 }
 const children=/^(?:разбей|покажи) расходы по подкатегориям категории ("[^"]{1,160}"|[\p{L}\p{N} -]{1,160}?) ((?:за|с|в) .+)$/u.exec(phrase);
 if(children&&isExactPeriodLiteral(children[2]!,date))
  return frame([baseRead('expenses',[setPeriod(children[2]!),{field:'categories',op:'set',expression:children[1]!}],{},'subcategory')],false,{rootOnly:true});
 const pair=/^(?:сравни|сопоставь) расходы по (категориям|счетам) ("[^"]{1,160}") и ("[^"]{1,160}") ((?:за|с|в) .+?)(?:[.;] (?:покажи|нужна) разниц(?:у|а) в рублях)?$/u.exec(phrase);
 if(pair&&isExactPeriodLiteral(pair[4]!,date)){
  const field=pair[1]==='категориям'?'categories':'accounts';
  if(field==='categories'&&/[.;] (?:покажи|нужна) разниц/u.test(phrase))return null;
  return frame([pair[2]!,pair[3]!].map(expression=>baseRead('expenses',[setPeriod(pair[4]!),{field,op:'set',expression}])),true,{distinct:true});
 }
 const slices=/^(?:сравни|сопоставь) расходы по категории ("[^"]{1,160}") ((?:за|с|в) .+?) и (?:по категории )?("[^"]{1,160}") ((?:за|с|в) .+)$/u.exec(phrase);
 if(slices&&isExactPeriodLiteral(slices[2]!,date)&&isExactPeriodLiteral(slices[4]!,date))
  return frame([[slices[1]!,slices[2]!],[slices[3]!,slices[4]!]].map(([expression,period])=>baseRead('expenses',[setPeriod(period!),{field:'categories',op:'set',expression:expression!}])),true);
 return null;
}
/** Resolve only the declared operands, against the current owner's catalogue.
 * The wire or a heuristic name mention cannot construct this server-side frame. */
export function resolveNamedReportFrame(op:NamedFrame,env:Environment):ReadIntent|Extract<Intent,{action:'report'}>|null{
 const ids=new Set<string>(),original=new Map<string,string>();
 for(const {field,expression} of op.operands){
  try{
   const rows=env.catalog[field];
   // Use the very same owner-scoped selection offered on the previous turn.
   // Bind only the condition which owns this source literal, never a sibling read.
   const binds=env.readEntityBindings?.question===env.question?env.readEntityBindings.items.filter(v=>
    v.field===field&&foldSource(v.expression)===expression&&env.question.includes(v.expression)):[];
   if(binds.length>1)return null;
   const binding=binds[0],value=binding?.value;
   const wanted=field==='accounts'?value?.accountIds:value?.subcategoryIds??value?.categoryIds;
   const row=binding?wanted?.length===1?rows.find(r=>r.id===wanted[0]):undefined:
    rows[sourceNameIndex(field,expression,env.question,rows.map(r=>r.name))];
   if(!row||'role' in row&&(!['expense','both'].includes(row.role)||'hidden' in row&&row.hidden===true||op.rootOnly&&row.parentId!==null)||op.distinct&&ids.has(row.id))return null;
   if(binding)original.set(field+'\0'+expression,binding.expression);
   ids.add(row.id);
  }catch(error){if(error instanceof TypeError)return null;throw error;}
 }
 const reads=op.reads.map(r=>({...r,parameters:{...r.parameters,conditions:r.parameters.conditions.map(c=>
  c.op==='set'?{...c,expression:original.get(c.field+'\0'+c.expression)??c.expression}:c)}}));
 return op.report?report(reads):reads[0]!;
}
function scopedComparison(phrase:string,env:Environment):ReadIntent|Extract<Intent,{action:'report'}>|null{
 const op=namedReportFrame(phrase,env.date);
 if(op)return resolveNamedReportFrame(op,env);
 const mean=/^(?:сравни|сопоставь) среднюю сумму покупки (.+?) и (.+)$/u.exec(phrase);
 if(mean&&isExactPeriodLiteral(mean[1]!,env.date)&&isExactPeriodLiteral(mean[2]!,env.date)){
  try{
   const periods=[mean[1]!,mean[2]!] as const,ranges=[periodExpression(periods[0],env.question,env.date),periodExpression(periods[1],env.question,env.date)] as const;
   const [base,target]=comparisonPeriodOrder(ranges,env.question,env.date),{from,through}=ranges[base];
   if(!from||!through)return null;
   return read({...empty,metric:'gross_expenses',grouping:'none',comparison:'custom',
    conditions:[setPeriod(periods[target]!),{field:'kind',op:'set',expression:'покупки'}],options:{statistic:'mean',comparisonPeriod:{from,through}}},newReport);
  }catch(error){if(error instanceof TypeError)return null;throw error;}
 }
 return null;
}

/** Closed, source-proven analytical views. The extra mode is server-owned;
 * the model-facing read schema stays unchanged. */
export function dailyMeanSourceSignal(question:string){
 const q=foldSource(question);
 return !/(?:не|вместо) (?:средн\p{L}*|в среднем|за день)/u.test(q)&&
  /(?:расход|трат|трачу|потрат)/u.test(q)&&
  /(?:средн\p{L}* (?:расход\p{L}*|трат\p{L}*) (?:за|на|в) (?:календарн\p{L}* )?день|в среднем (?:за|на|в) (?:календарн\p{L}* )?день|средний день трат)/u.test(q);
}
/** A calendar average is not an average purchase. Each partition has its
 * own denominator, including days with no operations. */
export function weekdayDailyMeanSpec(question:string,date:string){
 const phrase=foldSource(question).replace(/[?!.]+$/u,'').trim();
 const m=/^(?:сравни|сопоставь|покажи|посчитай|рассчитай) (?:(?:средние (?:расходы|траты) (?:за|на|в) (?:календарный )?день)|(?:(?:расходы|траты) (?:в среднем за день|в среднем в день))) (?:по (будням|выходным) и (будням|выходным)|в (будни|выходные) и (?:в )?(будни|выходные))(?:(?:,? включая дни без (?:операций|покупок|расходов)))?(?: (за .+|с .+|в .+))?$/u.exec(phrase)
  ??/^(?:сравни|сопоставь|покажи|посчитай|рассчитай) (?:расходы|траты) (?:по (будням|выходным) и (будням|выходным)|в (будни|выходные) и (?:в )?(будни|выходные)) в среднем (?:за|в) день(?:,? включая дни без (?:операций|покупок|расходов))?(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(!m)return null;
 const a=m[1]??m[3],b=m[2]??m[4],period=m[5]??null;
 if(!a||!b||a===b||period&&!isExactPeriodLiteral(period,date))return null;
 const days=(v:string)=>v==='будням'||v==='будни'?workweek:weekend;
 return {groups:[days(a),days(b)],period};
}
export function analyticalReadSpec(question:string,date:string):{mode:'calendar_daily_mean'|'category_declines'|'expense_month_ranking'|'top_category_share';parameters:Parameters;combined?:true;purchaseQuote?:string;weekdayGroups?:number[][];defaultPeriod?:'previous_month'|'last_twelve_complete'}|null{
 const phrase=foldSource(question).replace(/[?!.]+$/u,'').trim();
 const share=/^(?:какая доля (?:всех |общих )?расходов приходится на (\d{1,2}|одну|две|три|четыре|пять|шесть|семь|восемь|девять|десять) крупнейш(?:ие категории|их категорий|ую категорию)|(?:покажи|посчитай|рассчитай) долю (\d{1,2}|одной|двух|трех|четырех|пяти|шести|семи|восьми|девяти|десяти) крупнейш(?:их категорий|ей категории) (?:в общих|во всех|в всех) расходах)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(share){
  const literal=share[1]??share[2]!,period=share[3];
  const n=({одну:1,одной:1,две:2,двух:2,три:3,трех:3,четыре:4,четырех:4,пять:5,пяти:5,шесть:6,шести:6,семь:7,семи:7,восемь:8,восьми:8,девять:9,девяти:9,десять:10,десяти:10} as Record<string,number>)[literal]??Number(literal);
  if(!Number.isSafeInteger(n)||n<1||n>50||period&&!isExactPeriodLiteral(period,date))return null;
  return {mode:'top_category_share',parameters:{...empty,metric:'expenses',grouping:'category',comparison:'none',conditions:period?[setPeriod(period)]:[],options:{statistic:'sum',topN:n,chart:'table'}},...(!period?{defaultPeriod:'previous_month' as const}:{})};
 }
 const weekdaySpec=weekdayDailyMeanSpec(question,date);
 if(weekdaySpec)return {mode:'calendar_daily_mean',weekdayGroups:weekdaySpec.groups,parameters:{...empty,metric:'expenses',grouping:'none',comparison:'none',conditions:weekdaySpec.period?[setPeriod(weekdaySpec.period)]:[],options:{statistic:'mean'}},...(!weekdaySpec.period?{defaultPeriod:'previous_month' as const}:{})};
 const daily=/^(?:сколько (?:я )?трачу в среднем (?:за|в) день|сколько (?:я )?в среднем (?:за|в) день трачу|(?:покажи|посчитай|рассчитай) средние (?:расходы|траты) (?:за|на|в) (?:календарный )?день|каковы средние расходы (?:за|на) (?:календарный )?день)(?:,? (?:с учетом дней без покупок|с учетом дней без операций|включая дни без покупок|включая дни без расходов|включая дни без операций|по всем календарным дням))?(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 const both=/^(?:покажи|посчитай|рассчитай) средние расходы за календарный день и среднюю сумму покупки отдельно(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 const bothCheck=/^(?:(?:покажи|посчитай|рассчитай) )?средний день трат и средний чек(?: ?[—–-])? отдельно(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 const dailyWithEmpty=/^сколько (?:я )?трачу (?:за|в) день,? (?:включая|с учетом) дни(?:й)? без (?:операций|покупок|расходов)(?:,? (за .+|с .+|в .+))?$/u.exec(phrase);
 const days=daily??dailyWithEmpty??both??bothCheck;
 if(days&&(!days[1]||isExactPeriodLiteral(days[1],date)))return {mode:'calendar_daily_mean',parameters:{...empty,metric:'expenses',grouping:'none',comparison:'none',conditions:days[1]?[setPeriod(days[1])]:[],options:{statistic:'mean'}},...(both||bothCheck?{combined:true as const,purchaseQuote:bothCheck?'средний чек':'покупки'}:{}),...(!days[1]?{defaultPeriod:'previous_month' as const}:{})};
 const pairPeriods=(body:string)=>{
  const pair=/^(.+?) (и|относительно|по сравнению с) (.+)$/u.exec(body);
  if(!pair||!isExactPeriodLiteral(pair[1]!,date)||!isExactPeriodLiteral(pair[3]!,date))return null;
  try{
   const phrases=[pair[1]!,pair[3]!] as const,ranges=[periodExpression(phrases[0],question,date),periodExpression(phrases[1],question,date)] as const;
   const [base,target]=comparisonPeriodOrder(ranges,question,date),{from,through}=ranges[base];
   return from&&through?{conditions:[setPeriod(phrases[target])],comparisonPeriod:{from,through}}:null;
  }catch(error){if(error instanceof TypeError)return null;throw error;}
 };
 const compareDaily=/^(?:сравни|сопоставь) средние расходы за календарный день (.+)$/u.exec(phrase);
 if(compareDaily){
  const pair=pairPeriods(compareDaily[1]!);
  if(pair)return {mode:'calendar_daily_mean',parameters:{...empty,metric:'expenses',grouping:'none',comparison:'custom',conditions:pair.conditions,options:{statistic:'mean',comparisonPeriod:pair.comparisonPeriod}}};
  return null;
 }
 const decline=/^(?:покажи|найди|выведи) (?:топ[- ]?)?(\d{1,2}|одну|две|три|четыре|пять|десять) категори(?:й|и|ю) с (?:наибольшим|самым большим|максимальным) снижением(?: расходов)?(?: (.+))?$/u.exec(phrase);
 if(decline){
  const n=({одну:1,две:2,три:3,четыре:4,пять:5,десять:10} as Record<string,number>)[decline[1]!]??Number(decline[1]);
  if(!Number.isSafeInteger(n)||n<1||n>50)return null;
  if(!decline[2])return {mode:'category_declines',defaultPeriod:'previous_month',parameters:{...empty,metric:'expenses',grouping:'category',comparison:'previous_month',options:{topN:n,chart:'table'}}};
  const pair=pairPeriods(decline[2]);
  if(pair)return {mode:'category_declines',parameters:{...empty,metric:'expenses',grouping:'category',comparison:'custom',conditions:pair.conditions,options:{topN:n,chart:'table',comparisonPeriod:pair.comparisonPeriod}}};
  return null;
 }
 const months=/^(?:какие месяцы были самыми дорогими|(?:покажи|выведи) месяцы с самыми большими расходами|(?:покажи|отсортируй) месяцы по убыванию расходов|какие месяцы были наиболее затратными)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(months){
  const defaulted=!months[1]||months[1]==='за год';
  if(defaulted||isExactPeriodLiteral(months[1]!,date))return {mode:'expense_month_ranking',parameters:{...empty,metric:'expenses',grouping:'time',comparison:'none',conditions:defaulted?[]:[setPeriod(months[1]!)],options:{granularity:'month',topN:12,chart:'table'}},...(defaulted?{defaultPeriod:'last_twelve_complete' as const}:{})};
 }
 return null;
}

/** These are financial reconciliations over the same terminal ledger,
 * not a subtraction of unrelated dashboard totals. "All debits" explicitly
 * admits excluded entries; included expenses are a different scope. */
export function ledgerDebitReconciliation(question:string){
 const q=foldSource(question).replace(/[?!.]+$/u,'').trim();
 const own=/^(?:покажи|посчитай|рассчитай|сумма) (?:сумму )?(все списания|всех списаний)(?: с переводами)?(?:,? включая исключенные операции)?(?:,? (?:(?:но без|кроме) (?:своих|собственных) переводов|исключая (?:свои|собственные) переводы))(?: (за .+|с .+|в .+))?$/u.exec(q);
 if(own)return {kind:'without_own' as const,all:own[1]!,debit:own[1]!.endsWith('списания')?'списания':'списаний',period:own[2]??null};
 const balance=/^(?:сверь|сопоставь|покажи) (все списания|сумму всех списаний)(?:,? включая исключенные операции,?)? (?:и|с) (учтенные расходы|учтенными расходами|учтенные в аналитике расходы)(?:,? (?:и )?объясни разницу)?(?: (за .+|с .+|в .+))?$/u.exec(q);
 if(balance)return {kind:'expense_bridge' as const,all:balance[1]!.replace(/^сумму /u,''),debit:balance[1]!.endsWith('списания')?'списания':'списаний',included:balance[2]!,period:balance[3]??null};
 const why=/^почему (мои расходы) отличаются от (общей суммы списаний)(?: банка)?(?: (за .+|с .+|в .+))?$/u.exec(q);
 if(why)return {kind:'expense_bridge' as const,all:why[2]!,debit:'списаний',included:why[1]!,period:why[3]??null};
 return null;
}
function additionalLocalReport(phrase:string,date:string):ReadIntent|Extract<Intent,{action:'report'}>|null{
 const bridge=ledgerDebitReconciliation(phrase);
 if(bridge&&(!bridge.period||isExactPeriodLiteral(bridge.period,date))){
  const period=bridge.period?[setPeriod(bridge.period)]:[];
  const amount={field:'amount',op:'set',expression:bridge.debit} as const;
  const all:Parameters['conditions']=[...period,amount,{field:'inclusion',op:'set',expression:bridge.all}];
  if(bridge.kind==='without_own')return report([baseRead('turnover',all),baseRead('own_transfers',all)]);
  const inclusion={field:'inclusion',op:'set',expression:bridge.included} as const;
  const included:Parameters['conditions']=[...period,amount,inclusion];
  return report([
   baseRead('turnover',all),baseRead('gross_expenses',included),
   baseRead('expenses',[...period,inclusion,{field:'amount',op:'clear'}]),
   baseRead('own_transfers',included),baseRead('unresolved',included),baseRead('turnover',included)
  ]);
 }
 // Missing counterparty is not proof of the recipient's identity. The
 // metric excludes confirmed own-transfer portions, not merely labels.
 const other=/^(?:найди|покажи|выведи|посчитай) (?:исходящие )?переводы (?:другим людям|третьим лицам) (без контрагента|без назначенного контрагента|без карточки контрагента)(?:,? (?:без своих переводов|исключая собственные переводы))?(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(other&&(!other[2]||isExactPeriodLiteral(other[2],date)))
  return baseRead('other_transfers_out',[{field:'counterparties',op:'set',expression:other[1]!},...(other[2]?[setPeriod(other[2])]:[])],{},'operation');
 // An unresolved transfer query measures only unresolved terminal
 // contributions, not the whole transfer or its already confirmed own part.
 const unresolvedTransfer=/^(?:(?:покажи|найди|посчитай) (?:еще )?неразобранные (переводы)|(?:покажи|посчитай) (переводы) с неопределенным финансовым смыслом|сколько из (переводов) (?:я )?(?:еще )?не разобрал[а]?)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(unresolvedTransfer&&(!unresolvedTransfer[4]||isExactPeriodLiteral(unresolvedTransfer[4],date))){
  const conditions:Parameters['conditions']=[{field:'transfer',op:'set',expression:unresolvedTransfer[1]??unresolvedTransfer[2]??unresolvedTransfer[3]!},...(unresolvedTransfer[4]?[setPeriod(unresolvedTransfer[4])]:[])];
  return baseRead('unresolved',conditions,{},'operation');
 }
 const unresolvedDirections=/^(?:покажи|посчитай|рассчитай) неразобранные (переводы): всего, (поступления|списания) и (поступления|списания)(?: отдельно)? (за .+|с .+|в .+)$/u.exec(phrase);
 if(unresolvedDirections&&unresolvedDirections[2]!==unresolvedDirections[3]&&isExactPeriodLiteral(unresolvedDirections[4]!,date)){
  const conditions:Parameters['conditions']=[{field:'transfer',op:'set',expression:unresolvedDirections[1]!},setPeriod(unresolvedDirections[4]!)];
  return report([baseRead('unresolved',conditions),...[unresolvedDirections[2]!,unresolvedDirections[3]!].map(expression=>baseRead('unresolved',[...conditions,{field:'amount',op:'set',expression}]))]);
 }
 // A transfer list retains both directions and their exact operation IDs,
 // including a zero net balance. Explicit "сальдо переводов" stays aggregate.
 const transfers=/^(?:покажи|найди|выведи) (?:мои )?переводы(?: списком)? (за .+|с .+|в .+)$/u.exec(phrase);
 if(transfers&&isExactPeriodLiteral(transfers[1]!,date))return baseRead('transfers',[setPeriod(transfers[1]!)],{},'operation');
 // Physical credits/debits are the signed halves of turnover, not
 // income/expenses. The source must state the physical movement explicitly.
 const movement=/^(?:сколько (?:всего )?(поступило|зачислено|списано|списали)|(?:покажи|посчитай) (?:сумму |все )?(поступления|поступлений|зачисления|зачислений|списания|списаний))(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(movement&&(!movement[3]||isExactPeriodLiteral(movement[3],date))){
  return baseRead('turnover',[{field:'amount',op:'set',expression:movement[1]??movement[2]!},...(movement[3]?[setPeriod(movement[3])]:[])]);
 }
 const noCategory=/^(?:(?:покажи|посчитай) |какие )?(расходы|траты|доходы) (без (?:назначенной )?категории)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(noCategory&&(!noCategory[3]||isExactPeriodLiteral(noCategory[3],date)))
  return baseRead(noCategory[1]==='доходы'?'income':'expenses',[{field:'categories',op:'set',expression:noCategory[2]!},...(noCategory[3]?[setPeriod(noCategory[3])]:[])]);
 const top=/^(?:покажи )?топ[- ]?(\d{1,2}) (категорий|магазинов|банков|счетов)(?: (?:по расходам|расходов))? (за .+|с .+|в .+|\p{L}+ \d{4})$/u.exec(phrase);
 if(top&&Number(top[1])>=1&&Number(top[1])<=50&&isExactPeriodLiteral(top[3]!,date)){
  const group=({категорий:'category',магазинов:'merchant',банков:'bank',счетов:'account'} as const)[top[2] as 'категорий'|'магазинов'|'банков'|'счетов'];
  return baseRead('expenses',[setPeriod(top[3]!)],{topN:Number(top[1])},group);
 }
 const days=/^(?:сколько (?:ушло денег|(?:я )?потратил[а]?)|покажи расходы) (сегодня|вчера) и (сегодня|вчера)$/u.exec(phrase);
 if(days&&days[1]!==days[2])return report(days.slice(1).map(day=>baseRead('expenses',[setPeriod(day)])));
 const week=/^(?:разбей|покажи) расходы по (будням|выходным) и (будням|выходным)(?: (за .+))?$/u.exec(phrase);
 if(week&&week[1]!==week[2]&&(!week[3]||isExactPeriodLiteral(week[3],date))){
  const conditions=week[3]?[setPeriod(week[3])]:[];
  return report([week[1],week[2]].map(day=>baseRead('expenses',conditions,{weekdays:day==='будням'?workweek:weekend})));
 }
 // Explicit reconciliation of financial expense contributions. Reductions
 // include refunds AND reimbursements; the two are not interchangeable.
 const reconcile=/^(?:покажи|посчитай|рассчитай|сверь) (?:валовые расходы|расходы до возвратов), (?:все )?(уменьшения расходов|возвраты и компенсации)(?:,? и |, )(?:чистые расходы|расходы после возвратов)(?: отдельно)? (за .+|с .+|в .+)$/u.exec(phrase);
 if(reconcile&&isExactPeriodLiteral(reconcile[2]!,date)){
  const conditions=[setPeriod(reconcile[2]!)];
  const metrics:Parameters['metric'][]=reconcile[1]==='уменьшения расходов'?['gross_expenses','expense_reductions','expenses']:['gross_expenses','refunds','reimbursements','expenses'];
  return report(metrics.map(metric=>baseRead(metric,conditions)));
 }
 const gross=/^(?:покажи|посчитай) валовые расходы и возвраты(?: отдельно)?(?: (за .+))?$/u.exec(phrase);
 if(gross&&(!gross[1]||isExactPeriodLiteral(gross[1],date))){
  const conditions=gross[1]?[setPeriod(gross[1])]:[];
  return report([baseRead('gross_expenses',conditions),baseRead('refunds',conditions)]);
 }
 const spending=expensesAndRefunds(phrase,date);
 if(spending)return spending;
 const purchase=/^(?:какова |покажи |посчитай |рассчитай )?(медианн(?:ая|ую)|средн(?:яя|юю)) сумм[ау] (покупки|покупок)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(purchase&&(!purchase[3]||isExactPeriodLiteral(purchase[3],date)))
  return baseRead('gross_expenses',[{field:'kind',op:'set',expression:purchase[2]!},...(purchase[3]?[setPeriod(purchase[3])]:[])],
   {statistic:purchase[1]!.startsWith('медианн')?'median':'mean'});
 const countAndMean=/^сколько покупок (?:я )?сделал[а]? и какова средняя сумма(?: (за .+))?$/u.exec(phrase);
 if(countAndMean&&(!countAndMean[1]||isExactPeriodLiteral(countAndMean[1],date))){
  const conditions:Parameters['conditions']=[{field:'kind',op:'set',expression:'покупок'},...(countAndMean[1]?[setPeriod(countAndMean[1])]:[])];
  return report([baseRead('operation_count',conditions),baseRead('gross_expenses',conditions,{statistic:'mean'})]);
 }
 const purchaseCount=/^(?:сколько покупок (?:было|(?:я )?сделал[а]?)|(?:покажи|посчитай) (?:количество|число) покупок)(?: (за .+|в .+))?$/u.exec(phrase);
 if(purchaseCount&&(!purchaseCount[1]||isExactPeriodLiteral(purchaseCount[1],date)))
  return baseRead('operation_count',[{field:'kind',op:'set',expression:'покупок'},...(purchaseCount[1]?[setPeriod(purchaseCount[1])]:[])]);
 const purchaseExtremum=String.raw`сам(?:ая|ую) (?:крупн(?:ая|ую)|больш(?:ая|ую)|дорог(?:ая|ую)|маленьк(?:ая|ую)|дешев(?:ая|ую))`;
 const extrema=new RegExp(`^(?:(?:какая|покажи|найди) )?(${purchaseExtremum})(?: и (${purchaseExtremum}))? (покупк(?:а|у))(?: (.+))?$`,'u').exec(phrase);
 if(extrema&&(!extrema[4]||isExactPeriodLiteral(extrema[4],date))){
  const conditions:Parameters['conditions']=[{field:'kind',op:'set',expression:extrema[3]!},...(extrema[4]?[setPeriod(extrema[4])]:[])];
  const extremes=[extrema[1],extrema[2]].filter(Boolean).map(operand=>/маленьк|дешев/u.test(operand!)?'min':'max');
  if(new Set(extremes).size!==extremes.length)return null;
  const reads=extremes.map(statistic=>baseRead('gross_expenses',conditions,{statistic,topN:1,...(statistic==='min'?{direction:'asc' as const}:{})},'operation'));
  return reads.length===1?reads[0]!:report(reads);
 }
 const excluded=/^(?:сколько расходов (исключено из аналитики)|(?:покажи|посчитай|найди) расходы,? (исключенные из аналитики))(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(excluded&&(!excluded[3]||isExactPeriodLiteral(excluded[3],date)))
  return baseRead('expenses',[{field:'inclusion',op:'set',expression:excluded[1]??excluded[2]!},...(excluded[3]?[setPeriod(excluded[3])]:[])]);
 if(/^сколько осталось от доходов после расходов$/u.test(phrase))return baseRead('difference');
 if(/^сколько (?:я )?переводил[а]? себе между своими счетами$/u.test(phrase))return baseRead('own_transfers');
 if(/^покажи десять магазинов с самыми большими расходами$/u.test(phrase))return baseRead('expenses',[],{topN:10},'merchant');
 const unlinked=/^(?:какие|покажи|найди) (возвраты,? (?:еще не связаны с покупками|не привязанные к покупкам|не полностью связанные с покупками|не полностью привязанные к покупкам|без связи))(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(unlinked&&(!unlinked[2]||isExactPeriodLiteral(unlinked[2],date)))
  return baseRead('operation_count',[{field:'kind',op:'set',expression:'возвраты'},{field:'linked',op:'set',expression:unlinked[1]!},...(unlinked[2]?[setPeriod(unlinked[2])]:[])],{},'operation');
 const refundResidual=/^(?:покажи|посчитай) сумму (непривязанных частей возвратов)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(refundResidual&&(!refundResidual[2]||isExactPeriodLiteral(refundResidual[2],date)))
  return baseRead('turnover',[{field:'kind',op:'set',expression:'возвратов'},{field:'linked',op:'set',expression:refundResidual[1]!},...(refundResidual[2]?[setPeriod(refundResidual[2])]:[])],{},'operation');
 const operationList=/^покажи операции (за .+)$/u.exec(phrase);
 if(operationList&&isExactPeriodLiteral(operationList[1]!,date))return baseRead('operation_count',[setPeriod(operationList[1]!)],{},'operation');
 const duplicates=/^(?:найди|покажи) (возможные дубли|подозрительные дубли|возможные дубликаты)$/u.exec(phrase);
 if(duplicates)return baseRead('operation_count',[{field:'possibleDuplicate',op:'set',expression:duplicates[1]!}],{},'operation');
 const missingChild=/^(?:найди|покажи|какие) расходы,? (?:у которых )?(есть категория, но нет подкатегории)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(missingChild&&(!missingChild[2]||isExactPeriodLiteral(missingChild[2],date)))
  return baseRead('expenses',[{field:'categories',op:'set',expression:missingChild[1]!},...(missingChild[2]?[setPeriod(missingChild[2])]:[])],{},'operation');
 const temporal=exactTemporalRead(phrase,date);
 if(temporal?.kind==='dual')return baseRead('operation_count',[{field:'kind',op:'set',expression:temporal.purchase},setPeriod(temporal.operation),{field:'postedPeriod',op:'set',expression:temporal.posted}],{},'operation');
 if(temporal?.kind==='window')return baseRead('operation_count',[{field:'amount',op:'set',expression:temporal.amount},setPeriod(temporal.period)],{clock:temporal.clock,weekdays:temporal.days},'operation');
 const clock=/^(?:найди|покажи) (платежи|списания) (?:после \d{1,2}(?::\d{2}| часов)|с \d{1,2}:\d{2})(?: (за .+))?$/u.exec(phrase);
 const from=clock&&clockFromQuestion(phrase);
 if(from&&(!clock[2]||isExactPeriodLiteral(clock[2],date)))
  return baseRead('operation_count',[{field:'amount',op:'set',expression:clock[1]!},...(clock[2]?[setPeriod(clock[2])]:[])],{clock:{from}},'operation');
 return null;
}

// Require a role and explicit quotes for named filters. The same scope
// resolver checks uniqueness and user ownership for model-generated reads.
function namedFilter(tail:string):{period:string;edit:Parameters['conditions'][number]}|null{
 const match=/^(.*?)(?:^| )(по счету|в счете|на счете|со счета|по категории|в категории|от контрагента|у контрагента|по контрагенту) "([^"]+)"(?: (за .+|в .+|с .+))?$/u.exec(tail);
 if(!match){
  const bank=/^(.*?)(?:^| )(?:только )?по ([\p{L} -]+?)(?: (за .+|в .+|с .+))?$/u.exec(tail);
  if(bank&&!(bank[1]&&bank[3])&&literalReadFilter('bank',bank[2]!))
   return {period:bank[1]||bank[3]||'',edit:{field:'bank',op:'set',expression:bank[2]!}};
  return null;
 }
 if(match[1]&&match[4])return null;
 const role=match[2]!;
 const field=role.includes('счет')?'accounts':role.includes('категори')?'categories':'counterparties';
 return {period:match[1]||match[4]||'',edit:{field,op:'set',expression:match[3]!}};
}

/** Ordinary unquoted category and genitive bank labels are accepted only
 * with a complete read prefix, one exact catalog entity (no guessing from
 * substrings or a fuzzy alias) and at most one separately verified period.
 * Ambiguous account/category/counterparty collisions stay on reviewed path. */
function naturalNamedFilter(tail:string,env:Environment,metric:Parameters['metric']):ReturnType<typeof namedFilter>{
 if(metric!=='expenses'&&metric!=='income')return null;
 const split=/^(.*?)(?: (за .+|в .+|с .+))?$/u.exec(tail);
 if(!split)return null;
 const label=split[1]!,period=split[2]??'';
 if(!label||period&&!isExactPeriodLiteral(period,env.date))return null;
 const cat=/^(?:на|по категории|в категории) ([\p{L}\p{N} -]{1,160})$/u.exec(label);
 if(cat&&metric==='expenses'){
  const name=cat[1]!,matches=Object.values(env.catalog).flat().filter(item=>foldSource(item.name)===name);
  if(matches.length!==1||!env.catalog.categories.some(item=>foldSource(item.name)===name&&(!('hidden' in item)||item.hidden!==true)&&(item.role==='expense'||item.role==='both')))return null;
  try{sourceNameIndex('categories',name,env.question,env.catalog.categories.map(item=>item.name));}
  catch(error){if(error instanceof TypeError)return null;throw error;}
  return {period,edit:{field:'categories',op:'set',expression:name}};
 }
 // Genitive after the metric is a bank scope only when it is a known
 // literal bank and not a same-spelled user-defined entity.
 if(!/^[\p{L} -]+$/u.test(label)||!literalReadFilter('bank',label)||label.startsWith('кроме ')||
   Object.values(env.catalog).some(items=>items.some(item=>foldSource(item.name)===label)))return null;
 return {period,edit:{field:'bank',op:'set',expression:label}};
}

/** A registered report metric in grammatical subject position, not a quoted or role-labelled catalogue name. Recognition does not grant permission to execute its unconsumed tail. */
export function explicitMetric(phrase:string){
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

/** Correct ONLY a presentation noun after the surrounding report grammar
 * is established. One repeated letter, omission (except the initial г), or
 * adjacent transposition; no fuzzy dates, metrics, entities or negatives. */
function chartWord(word:string,target:string){
 if(word===target)return true;
 if(word[0]!==target[0]||word.length<target.length-1||word.length>target.length+1)return false;
 for(let i=1;i<target.length;i++){
  if(word===target.slice(0,i)+target.slice(i+1)||word===target.slice(0,i)+target[i]+target.slice(i))return true;
  if(i+1<target.length&&word===target.slice(0,i)+target[i+1]+target[i]+target.slice(i+2))return true;
 }
 return false;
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
const explicitReportShift=new RegExp('^(?:(?:а )?'+nowDiscourseParticle+'|вместо этого)[,:]?\\s+(?:просто\\s+)?(.+)$','iu');
export function localReportIntent(env:Environment,state:State):ReadIntent|Extract<Intent,{action:'report'|'compare'}>|null{
 const fresh=explicitNewTaskBody(env.question);
 if(fresh!==null){
  // Do not turn a new period-only request into a previous report follow-up.
  const result=localReportIntent({...env,question:fresh},freshTaskParsingState(state));
  return result?.binding.mode==='new'?result:null;
 }
 // A discourse marker before a complete explicit report starts a new
 // report; a bare period or filter after the marker is still a follow-up.
 // Reparse only a complete read against isolated task state. Never strip
 // an unknown trailing condition or guess the old task's metric.
 const shift=explicitReportShift.exec(env.question.trim());
 if(shift&&/^(?:(?:покажи|посчитай|выведи|подбей)\s+)?(?:мои\s+|общие\s+)?(?:расходы|траты|доходы)(?:\s|$)/iu.test(shift[1]!)){
  const next=localReportIntent({...env,question:shift[1]!},freshTaskParsingState(state));
  if(next?.action==='read'&&next.binding.mode==='new'&&next.parameters.metric!==null)return next;
 }
 const phrase=foldSource(env.question).replace(/[?!.]+$/u,'').trimEnd()
  .replace(/^(?:скажи|подскажи),?\s+/u,'').replace(/^(?:начнем )?новый вопрос:\s*/u,'');
 const presentationSource=state.history.find(task=>task.handle===state.active);
 if(!state.pending&&!state.running&&!state.failure&&presentationSource?.kind==='read'&&presentationSource.node.query.grouping==='none'&&
  /^(?:(?:а|теперь) )?(?:покажи|ответь|выведи) (?:только|одним) числ(?:о|ом)$/u.test(phrase))
  return {...read({...empty},{mode:'continue',conditions:'pin'}),presentation:{format:'number',detail:'normal'}};
 const active=simpleActive(state);
 const reference=active?.node.query.filter??{};
 const oldGlobal=active?.node.global;
 const sameCalendarScope=oldGlobal&&oldGlobal.filter.from===env.global.filter.from&&
  oldGlobal.filter.through===env.global.filter.through&&(oldGlobal.touched.period??0)===(env.global.touched.period??0);
 const matched=/^(?:сравни|сопоставь) (?:(расходы|траты|доходы) за )?((?:этот|текущий) неполный месяц) с таким же (?:числом|количеством) дней (?:прошлого|предыдущего) месяца$/u.exec(phrase);
 if(matched){
  const followUp=!matched[1]&&!!active;
  if(!matched[1]&&!followUp&&(state.active||state.pending||state.failure||state.running))return null;
  return read({...empty,metric:followUp?null:matched[1]==='доходы'?'income':'expenses',grouping:followUp?null:'none',comparison:'custom',
   conditions:[setPeriod(matched[2]!)],options:{comparisonPeriod:matchedMonthPeriods(env.date).base}},followUp?continuation:newReport);
 }
 // The chart *family* is presentation; it is not a missing financial operand.
 // Validate the complete metric + grouping + period exactly as for an explicit chart.
 const front=/^(?:(?:покажи|построй|выведи|нарисуй) )?(?:(линейный|столбчатый) )?([а-я]+) (расходов|доходов|трат) (.+)$/u.exec(phrase);
 const back=/^(?:покажи|выведи|построй) (расходы|доходы|траты) (.+?) (?:(линейным|столбчатым) )?([а-я]+)$/u.exec(phrase);
 const chart=front&&chartWord(front[2]!,'график')?{shape:front[1],metric:front[3]!,clause:front[4]!}:
  back&&chartWord(back[4]!,'графиком')?{shape:back[3],metric:back[1]!,clause:back[2]!}:null;
 if(chart){
  const clause=chart.clause;
  const groupFirst=new RegExp('^('+groupingPhrase+'),? (.+)$','u').exec(clause);
  const groupLast=groupingTail.exec(clause);
  const display=grouping(groupFirst?.[1]??groupLast?.[1]);
  const period=groupFirst?.[2]??(groupLast?clause.slice(0,groupLast.index).replace(/,$/u,''):clause);
  if(display.grouping&&isExactPeriodLiteral(period,env.date)){
   const family=chart.shape?(chart.shape.startsWith('линей')?'line':'bar'):(display.grouping==='time'?'line':'bar');
   if(family!=='line'||display.grouping==='time'){
    const intent=baseRead(chart.metric.startsWith('доход')?'income':'expenses',[setPeriod(period)],{...display.options,chart:family},display.grouping);
    return {...intent,presentation:{format:'chart',detail:'normal'}};
   }
  }
 }
 const number=/^(сколько (?:я )?(?:потратил[а]?|заработал[а]?)) (за .+?)[.;?] (?:ответь|покажи) одним числом$/u.exec(phrase);
 if(number&&isExactPeriodLiteral(number[2]!,env.date)){
  const intent=baseRead(number[1]!.includes('заработал')?'income':'expenses',[setPeriod(number[2]!)]);
  return {...intent,presentation:{format:'number',detail:'normal'}};
 }
 const threshold=/^за (.+?) (?:меня интересуют только|покажи только|посчитай) (покупки),? (?:которые )?(строго (?:дороже|больше) [\d \u00a0\u202f]+(?:[.,]\d{1,2})? (?:рублей|рубля|рубль|₽))(?:[.;] (?:чтобы не потеряться, )?(?:собери итог|разбей|покажи) (?:отдельно )?по категориям)?$/u.exec(phrase);
 if(threshold&&isExactPeriodLiteral(threshold[1]!,env.date)){
  return baseRead('expenses',[setPeriod(threshold[1]!),{field:'kind',op:'set',expression:threshold[2]!},
   {field:'amount',op:'set',expression:threshold[3]!}],{},phrase.endsWith('по категориям')?'category':'none');
 }
 const purchasesByAmount=/^(?:покажи|найди|выведи) (покупки) (.+?) ((?:от|не менее|не меньше|дороже|строго дороже|больше|строго больше) [\d \u00a0\u202f]+(?:[.,]\d{1,2})? ?(?:рублей|рубля|рубль|₽))$/u.exec(phrase);
 if(purchasesByAmount&&isExactPeriodLiteral(purchasesByAmount[2]!,env.date))
  return baseRead('expenses',[setPeriod(purchasesByAmount[2]!),{field:'kind',op:'set',expression:purchasesByAmount[1]!},
   {field:'amount',op:'set',expression:purchasesByAmount[3]!}],{},'operation');
 const analytical=analyticalReadSpec(env.question,env.date);
 if(analytical){
  if(analytical.weekdayGroups)return report(analytical.weekdayGroups.map(weekdays=>read({...analytical.parameters,options:{...analytical.parameters.options,weekdays}},newReport)));
  const first=read(analytical.parameters,newReport);
  if(analytical.combined)return report([first,baseRead('gross_expenses',[{field:'kind',op:'set',expression:analytical.purchaseQuote??'покупки'},...analytical.parameters.conditions],{statistic:'mean'})]);
  return first;
 }
 const extra=qualifiedRead(env,active)??scopedComparison(phrase,env)??additionalLocalReport(phrase,env.date)??quotedRead(phrase,env);
 if(extra)return extra;
 const excludeBank=/^(?:посчитай|покажи)(?: расходы)? по всем банкам,? (кроме [\p{L} -]+?)(?: (за .+|с .+|в .+))?$/u.exec(phrase);
 if(excludeBank&&literalReadFilter('bank',excludeBank[1]!,env.ownedBankIds)&&(!excludeBank[2]||isExactPeriodLiteral(excludeBank[2],env.date)))
  return baseRead('expenses',[{field:'accounts',op:'clear'},{field:'bank',op:'set',expression:excludeBank[1]!},...(excludeBank[2]?[setPeriod(excludeBank[2])]:[])]);
 const collective=/^(?:покажи|посчитай) (доходы|расходы) и (доходы|расходы)(?: (.*))?$/u.exec(phrase);
 if(collective&&collective[1]!==collective[2]){
  const tail=collective[3]??'',named=namedFilter(tail),period=named?.period??tail;
  if(!period||isExactPeriodLiteral(period,env.date)){
   const conditions=[...(period?[setPeriod(period)]:[]),...(named?[named.edit]:[])];
   return report([collective[1],collective[2]].map(value=>baseRead(value==='доходы'?'income':'expenses',conditions)));
  }
 }
 const saved=state.history.find(task=>task.handle===state.active);
 if(saved?.kind==='read_report'&&saved.parts&&!state.pending&&!state.running&&!state.failure&&saved.globalRevision===env.global.revision){
  const follow=reportFollowUp(env.question);
  const parts=follow?saved.parts.filter(part=>!follow.only||part.query.metric===follow.only):[];
  if(parts.length){
   const next=report(parts.map(({query})=>baseRead(query.metric,[],follow?.granularity?{granularity:follow.granularity}:{},follow?.grouping??query.grouping)));
   return {...next,binding:{mode:'continue',conditions:'pin'}};
  }
 }
 const hasTemporalPrefix=(s:string)=>/^(?:за |в |с |сегодня$|вчера$|позавчера$)/u.test(s);
 const validPeriod=(s:string,prior:typeof reference)=>{
  if(!isExactPeriodLiteral(s,env.date,prior))return false;
  // A named account or category can also be a calendar word.
  const name=s.replace(/^в /u,'');
  return s.startsWith('за ')||!Object.values(env.catalog).some(rows=>rows.some(item=>foldSource(item.name)===name));
 };

 if(!state.active&&!state.pending&&!state.running&&!state.failure){
  const total=localPeriodTotal(phrase,env);
  if(total)return total;
 }
 const request=/^(?:(?:покажи|посчитай|выведи|подбей) (?:мои |общие )?(расходы|траты|доходы)|(?:мои )?(расходы|траты|доходы)|сколько (?:я )?(потратил[а]?|заработал[а]?|получил[а]?)|как(?:ой|ие) (?:у меня |общий )?(доходы?))(?=$| )/u.exec(phrase);
 const named=explicitMetric(phrase);
 const grammar=[
  [/^(?:меня интересует,? |хочу узнать,? )?сколько (?:денег|всего) ушло на расходы(?= |$)/u,'expenses'],
  [/^(?:какая сумма расходов|сколько ушло)(?= |$)/u,'expenses'],
  [/^(?:сумма доходов|покажи поступления, которые считаются доходом,?)(?= |$)/u,'income'],
  [/^(?:разница между доходами и расходами|посчитай чистый денежный результат|сколько осталось после расходов)(?= |$)/u,'difference'],
  [/^(?:какие операции требуют внимания|покажи записи на проверку|что осталось разобрать в операциях|что требует внимания)(?= |$)/u,'attention'],
 ] as const;
 const verbal=grammar.map(([form,metric])=>({prefix:form.exec(phrase)?.[0],metric})).find(match=>match.prefix);
 if(named||request||verbal){
  const metric=named?.metric??verbal?.metric??(/^(?:доход|заработ|получил)/u.test(request?.slice(1).find(Boolean)??'')?'income':'expenses');
  const tail=named?.tail??phrase.slice((request?.[0]??verbal?.prefix??'').length).trim();
  const wantList=tail.endsWith(' списком');
  const clause=wantList?tail.slice(0,-8).trimEnd():tail;
  const suffix=groupingTail.exec(clause);
  const scope=(suffix?clause.slice(0,suffix.index):clause).trim();
  const namedScope=namedFilter(scope)??naturalNamedFilter(scope,env,metric);
  const period=namedScope?.period??scope;
  if(period&&(!hasTemporalPrefix(period)||!validPeriod(period,{})))return null;
  const display=grouping(suffix?.[1]);
  if(named?.statistic&&suffix)return null;
  return read({...empty,...display,grouping:display.grouping??(metric==='attention'||wantList?'operation':'none'),metric,comparison:'none',
   options:named?.statistic?{statistic:named.statistic}:display.options,
   conditions:[...(period?[setPeriod(period)]:[]),...(namedScope?[namedScope.edit]:[])]},newReport);
 }

 const compare=/^(?:сравни|сопоставь) два (?:календарных )?месяца (?:моих )?(расходов|трат|доходов): (.+?) и (.+?)(?:[.;] (?:нужна|покажи) разниц(?:а|у) в рублях)?$/u.exec(phrase)
  ?? /^(?:а )?(?:сравни|сопоставь)(?: (расходы|траты|доходы))? (.+?) и (.+)$/u.exec(phrase);
 if(compare&&(compare[1]||sameCalendarScope)){
  const metric=compare[1]?(compare[1].startsWith('доход')?'income':'expenses'):null;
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

 const compareRecent=/^(?:а )?(?:сравни(?:те)?|сопоставь(?:те)?)(?: (?:их|эти (?:два )?(?:месяца|периода|отчета)|(?:два последних|последние два) (?:месяца|периода|отчета)))?$/u.test(phrase);
 const compareSaved=/^(?:сравни(?:те)?|сопоставь(?:те)?) (?:два последних|последние два) (?:сохраненных )?отчета$/u.test(phrase);
 if(compareSaved&&!state.pending&&!state.running&&!state.failure){
  const [first,second]=state.history.filter(task=>task.kind==='read'||task.kind==='read_report'||task.kind==='composed_report').slice(-2);
  if(first?.kind==='read'&&second?.kind==='read'&&[first,second].every(task=>task.node.query.comparison==='none')){
   try{comparisonPeriodOrder([first.node.query.filter,second.node.query.filter],env.question,env.date);}
   catch(error){if(error instanceof TypeError)return null;throw error;}
   return {version:intentVersion,action:'compare',binding:newReport,parameters:{scenarios:[first.handle,second.handle],criterion:'value',objective:'max'},
    presentation:{format:'auto',detail:'normal'}};
  }
 }
 const categoryGrowth=/^(?:сравни|сопоставь) два последних месяца из (?:нашего )?(?:разговора|диалога)[.;] (?:по каким категориям рост|где выросли расходы)$/u.test(phrase);
 if(active&&state.history.at(-1)?.handle===active.handle&&sameCalendarScope&&
    (compareRecent||categoryGrowth&&active.node.query.metric==='expenses'&&active.node.query.grouping==='category')){
  const history=state.history.at(-2);
  if(history?.kind==='read'&&history.node.query.comparison==='none'&&readScopeWithoutPeriod(history)===readScopeWithoutPeriod(active)){
   const current=active.node.query.filter,prior=history.node.query.filter;
   if(current.from&&current.through&&prior.from&&prior.through&&current.from!==prior.from&&
      current.from.endsWith('-01')&&prior.from.endsWith('-01')&&
      [current,prior].every(({from,through})=>through===new Date(Date.UTC(Number(from!.slice(0,4)),Number(from!.slice(5,7)),0)).toISOString().slice(0,10))){
    const [base,target]=current.from<prior.from?[active,history]:[history,active];
    const {from,through}=base.node.query.filter;
    return read({...empty,comparison:'custom',options:{comparisonPeriod:{from:from!,through:through!}}},{mode:'reference',handle:target.handle,conditions:'pin'});
   }
  }
 }
 if(!active)return null;
 const follow=phrase.replace(/^(?:(?:а|и|теперь|тогда) )+/u,'').replace(/^возьми (последние )/u,'$1');
 const pin={mode:'continue',conditions:'pin'} as const;
 if(sameCalendarScope&&reference.from?.endsWith('-01')&&reference.through===new Date(Date.UTC(Number(reference.from.slice(0,4)),Number(reference.from.slice(5,7)),0)).toISOString().slice(0,10)&&
  /^(?:сравни|сопоставь)(?: (?:это|итог|результат))? с (?:прошлым|предыдущим) (?:календарным )?месяцем$/u.test(follow))
  return read({...empty,comparison:'previous_month'},pin);
 // A short, complete scope correction operates on the saved read only.
 // Do not widen explicit account selections or confuse a catalog name with a bank.
 if(sameCalendarScope&&(active.node.query.metric==='expenses'||active.node.query.metric==='income')){
  const category=/^только (?:категория )?([\p{L}\p{N} -]{1,160})$/u.exec(follow);
  if(category){
   const name=category[1]!,matches=Object.values(env.catalog).flat().filter(item=>foldSource(item.name)===name);
   const selected=env.catalog.categories.find(item=>foldSource(item.name)===name&&(!('hidden' in item)||item.hidden!==true)&&(item.role==='both'||item.role===(active.node.query.metric==='expenses'?'expense':'income')));
   if(matches.length===1&&selected&&!reference.excludedCategoryIds&&!reference.subcategoryIds){
    try{sourceNameIndex('categories',name,env.question,env.catalog.categories.map(item=>item.name));
     return read({...empty,conditions:[{field:'categories',op:'set',expression:name}]},pin);
    }catch(error){if(!(error instanceof TypeError))throw error;}
   }
  }
  if(!reference.accountIds?.length){
   if(/^(?:по всем банкам|без ограничения по банку)$/u.test(follow)&&(reference.bankId||reference.excludedBank))
    return read({...empty,conditions:[{field:'bank',op:'clear'}]},pin);
   const bank=/^по ([\p{L} -]+)$/u.exec(follow);
   if(bank&&literalReadFilter('bank',bank[1]!)&&!Object.values(env.catalog).some(items=>items.some(item=>foldSource(item.name)===bank[1])))
    return read({...empty,conditions:[{field:'bank',op:'set',expression:bank[1]!}]},pin);
  }
 }
 const keepAmount=/^(?:и )?(за .+?)[.;] (?:группировка и порог прежние|группировку и порог сохрани)$/u.exec(phrase);
 if(keepAmount&&sameCalendarScope&&reference.amountFrom!==undefined){
  const period=keepAmount[1]!;
  if(period&&validPeriod(period,reference))return read({...empty,conditions:[setPeriod(period)]},{mode:'continue',conditions:'pin'});
 }
 if(/^(?:возвращаюсь к расходам: )?(?:возьми (?:ровно )?тот же (?:[а-я]+) и )?(?:только )?сними порог (?:по сумме|в рублях)[.;] категории оставь$/u.test(phrase)&&
    active.node.query.metric==='expenses'&&active.node.query.grouping==='category'&&reference.amountFrom!==undefined){
  const period=/тот же ([а-я]+)/u.exec(phrase)?.[1];
  if(!period||validPeriod(period,reference)&&periodExpression(period,env.question,env.date,reference).from===reference.from)
   return read({...empty,conditions:[{field:'amount',op:'clear'}]},{mode:'continue',conditions:'pin'});
 }

 if(sameCalendarScope&&/^нет,? я имел[а]? в виду прошлый год$/u.test(follow))
  return read({...empty,conditions:[setPeriod('прошлый год')]},continuation);
 const exclude=/^то же самое,? (?:но )?(без (?:"[^"]{1,160}"|[\p{L}-]+))$/u.exec(follow);
 if(exclude)return read({...empty,conditions:[{field:'categories',op:'set',expression:exclude[1]!}]},continuation);
 const category=/^(?:возьми категорию|то же самое,? категория) ("[^"]{1,160}")$/u.exec(follow);
 if(category)return read({...empty,conditions:[{field:'categories',op:'set',expression:category[1]!}]},continuation);
 if(/^(?:покажи список операций|покажи операции, из которых получился итог|из каких операций получились эти расходы|(?:не категории: )?перечисли каждую операцию отдельно)$/u.test(follow)&&
    (!follow.startsWith('из каких')||active.node.query.metric==='expenses')){
  const pinned=read({...empty,grouping:'operation'},{mode:'continue',conditions:'pin'});
  return {...pinned,presentation:{format:'operations',detail:'normal'}};
 }
 if(sameCalendarScope&&(hasTemporalPrefix(follow)||follow.startsWith('последние '))&&validPeriod(follow,reference))
  return read({...empty,conditions:[setPeriod(follow)]},continuation);
 const by=follow.replace(/^(?:разбей|покажи|раздели|разложи) (?:ту же сумму |тот же итог )?/u,'').replace(/^то же, но /u,'');
 if(groupingOnly.test(by))return read({...empty,...grouping(by)},continuation);
 const keepPeriod=/^(?:а |и |теперь )+(?:покажи )?(доходы|расходы)(?:[,.;] (?:прежний|тот же) период (?:оставь|сохрани))$/u.exec(phrase);
 if(keepPeriod&&sameCalendarScope&&(reference.from||reference.through)&&!reference.kind&&!reference.kinds&&!reference.role&&!reference.roles&&
    !reference.categoryIds&&!reference.excludedCategoryIds&&!reference.subcategoryIds&&
    (active.node.query.metric==='expenses'||active.node.query.metric==='income'))
  return read({...empty,metric:keepPeriod[1]==='доходы'?'income':'expenses'},continuation);
 const metric=/^(?:а |и |теперь )+(?:покажи )?(?:только )?(доходы|расходы)$/u.exec(phrase);
 return metric?read({...empty,metric:metric[1]==='доходы'?'income':'expenses'},continuation):null;
}

/** A metric-only reply may fill a saved composed selection without a model.
 * Use the shared exact lexicon, not fuzzy matches or an inferred period. */
export function localComposedReadClarification(question:string,state:State):SimpleIntent|null{
 const pending=state.pending;
 if(!pending||state.running||state.failure)return null;
 if(pending.draft.kind==='composed_report'){
  const target=compositionPendingTarget(pending.draft);
  if(target?.section.kind!=='pending_read')return null;
 }else if(pending.draft.kind!=='read'||pending.draft.metric!==null)return null;
 const phrase=foldSource(question).replace(/[.!?]+$/u,'').trim();
 const match=resolveLexeme('metric',phrase,false);
 const metric=match.status==='known'?queryMetrics.find(value=>value===match.key):undefined;
 if(!metric)return null;
 return read({...empty,metric},{mode:'answer',clarification:pending.handle,option:null});
}
