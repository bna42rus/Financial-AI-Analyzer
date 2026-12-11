import {assertClosedSchema} from './closed-schema.ts';
import {parseQuotedMoney} from './money-literals.ts';
import {foldSource,sourceOccurrences} from './next/source-literals.ts';
import {metricAmount,metricMatches} from '../../finance-core/src/metrics.ts';
import type {Metric} from '../../finance-core/src/metrics.ts';
import type {OperationRow} from '../../finance-core/src/operations.ts';
import type {WidgetGroupPredicate} from '../../finance-core/src/overview.ts';

export const selectedGroupTotalFact='selected_group_total';
export const selectedGroupTotalLabel='Сумма по отобранным группам';

const statistics=['sum','count','min','max','mean','median'] as const;
const operators=['eq','ne','gt','gte','lt','lte'] as const;
const populations=['metric','whole_purchase'] as const;
const enumeration=(values:readonly string[])=>({type:'string',enum:values});
const text={type:'string',minLength:1,maxLength:160};
const closed=(properties:Record<string,unknown>)=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const clause={statistic:enumeration(statistics),operator:enumeration(operators),population:enumeration(populations)};
const disjunction=(leaf:unknown)=>({type:'array',minItems:1,maxItems:4,items:{type:'array',minItems:1,maxItems:4,items:leaf}});
const position={type:'integer',minimum:1,maximum:4};
export const groupFilterEditSchema={anyOf:[
 closed({operation:enumeration(['set']),anyOf:disjunction(closed({...clause,quote:text,valueQuote:text}))}),
 closed({operation:enumeration(['clear']),quote:text}),
]};
export const continuedGroupFilterEditSchema={anyOf:[...groupFilterEditSchema.anyOf,closed({operation:enumeration(['replace_threshold']),
 alternative:position,condition:position,operator:{anyOf:[enumeration(operators),{type:'null'}]},quote:text,valueQuote:text})]};
export const groupFilterSchema=disjunction(closed({...clause,threshold:{type:'string',pattern:'^-?[0-9]{1,30}$'}}));
type Predicate={
 statistic:typeof statistics[number];
 operator:typeof operators[number];
 population:typeof populations[number];
};
export type GroupFilter=Array<Array<Predicate&{threshold:string}>>;
type QuotedPredicate=Predicate&{quote:string;valueQuote:string};
export type GroupFilterEdit={operation:'set';anyOf:QuotedPredicate[][]}|{operation:'clear';quote:string}|
 {operation:'replace_threshold';alternative:number;condition:number;operator:Predicate['operator']|null;quote:string;valueQuote:string};

const countMetric=(metric:Metric)=>metric==='operation_count'||metric==='attention';
const countPredicate=(predicate:Predicate,metric:Metric)=>predicate.statistic==='count'||predicate.population==='metric'&&countMetric(metric);
const rubleSuffix=/^\s*(?:₽|руб\p{L}*|коп\p{L}*)(?![\p{L}\p{N}])/u;
const foreignSuffix=/^\s*(?:[$€¥£]|(?:usd|eur|доллар\p{L}*|евро)(?![\p{L}\p{N}]))/u;
const fail=(code:string):never=>{throw new TypeError(code);};
const contradiction:readonly [Predicate['operator'],RegExp][]=[
 ['gte',/(?:^|\s)(?:не меньше|не менее|не ниже|не дешевле|как минимум)\s*$/u],
 ['lte',/(?:^|\s)(?:не больше|не более|не выше|не дороже|как максимум)\s*$/u],
 ['ne',/(?:^|\s)(?:не равно|не ровно|отличается от)\s*$/u],
 ['gt',/(?:^|\s)(?:больше|более|выше|дороже|свыше)\s*$/u],
 ['lt',/(?:^|\s)(?:меньше|менее|ниже|дешевле)\s*$/u],
 ['eq',/(?:^|\s)(?:ровно|равно)\s*$/u],
];
const symbols:Record<string,Predicate['operator']>={'>':'gt','>=':'gte','≥':'gte','<':'lt','<=':'lte','≤':'lte','=':'eq','!=':'ne','≠':'ne'};
export function compileGroupFilter(edit:GroupFilterEdit,question:string,metric:Metric,previous?:GroupFilter):GroupFilter|undefined{
 if(edit.operation==='clear'){
  if(!previous)fail('TASK_GROUP_FILTER_CONTEXT_REQUIRED');
  if(!sourceOccurrences(edit.quote,question).length||
   !/(?:сним|убер|отмен|отключ|без )/u.test(foldSource(edit.quote)))fail('TASK_EVIDENCE_MISSING');
  return undefined;
 }
 if(edit.operation==='replace_threshold'){
  const updated=previous&&structuredClone(previous),group=updated?.[edit.alternative-1],target=group?.[edit.condition-1];
  if(!updated||!group||!target)return fail('TASK_GROUP_FILTER_CONTEXT_REQUIRED');
  const {statistic,population,operator}=target;
  group[edit.condition-1]=compilePredicate({statistic,population,operator:edit.operator??operator,quote:edit.quote,valueQuote:edit.valueQuote},question,metric,edit.operator!==null&&edit.operator!==operator);
  return updated;
 }
 return edit.anyOf.map(group=>group.map(predicate=>compilePredicate(predicate,question,metric)));
}
function compilePredicate({quote,valueQuote,...predicate}:QuotedPredicate,question:string,metric:Metric,changesComparison=false){
 const occurrences=sourceOccurrences(quote,question),valueSpans=sourceOccurrences(valueQuote,quote);
 if(!occurrences.length||valueSpans.length!==1)fail('TASK_EVIDENCE_MISSING');
 const source=foldSource(question),phrase=foldSource(quote),value=foldSource(valueQuote);
 const {start,end}=valueSpans[0]!;
 const prefix=phrase.slice(0,start),suffix=phrase.slice(end);
 if(/\d/u.test(prefix+suffix)||/[%$€¥£]|(?<!\p{L})(?:usd|eur|доллар\p{L}*|евро)(?!\p{L})/u.test(value+suffix))fail('TASK_GROUP_THRESHOLD_LITERAL_REQUIRED');
 // A shorter quote cannot cut off a written negation, sign, comparator
 // or a scale/decimal suffix belonging to its numeric literal.
 const tails=occurrences.map(span=>source.slice(span.start+end));
 if(occurrences.some(span=>/(?:^|\s)не\s*$/u.test(source.slice(0,span.start))||
  /[<>=!−-]$/u.test(source.slice(0,span.start))||
  /^(?:[.,]\d|\s+(?:\d|(?:тыс\p{L}*|млн|миллион\p{L}*|коп\p{L}*)(?![\p{L}\p{N}]))|\s*%)/u.test(source.slice(span.start+end))))
  fail('TASK_GROUP_THRESHOLD_LITERAL_REQUIRED');
 if(tails.some(tail=>foreignSuffix.test(tail)))fail('TASK_GROUP_THRESHOLD_LITERAL_REQUIRED');
 const sign=/([<>]=?|!=|[=≥≤≠])\s*$/u.exec(prefix)?.[1];
 const known=sign?symbols[sign]:contradiction.find(([,pattern])=>pattern.test(prefix))?.[0];
 if((known||changesComparison)&&known!==predicate.operator)fail('TASK_GROUP_COMPARATOR_CONFLICT');
 const count=countPredicate(predicate,metric),digits=value.replaceAll(' ','');
 if(count&&(!/^\d{1,25}$/u.test(digits)||tails.some(tail=>rubleSuffix.test(tail))))
  fail('TASK_GROUP_THRESHOLD_UNIT_CONFLICT');
 if(!count&&/(?:^|\s)(?:шт\.?|раз(?:а|ов)?)(?:\s|$)/u.test(suffix))fail('TASK_GROUP_THRESHOLD_UNIT_CONFLICT');
 let threshold:string;
 try{threshold=count?BigInt(digits).toString():parseQuotedMoney(value,phrase);}catch{return fail('TASK_GROUP_THRESHOLD_LITERAL_REQUIRED');}
 return {...predicate,threshold};
}
export function parseGroupFilter(raw:unknown):GroupFilter{
 assertClosedSchema(raw,groupFilterSchema);
 return structuredClone(raw) as GroupFilter;
}

function purchaseValue(row:OperationRow,includeExcluded:boolean):bigint|null{
 const amount=-BigInt(row.amountMinor);
 if(amount<=0n||row.parts.some(part=>!metricMatches('gross_expenses',part,row)||!part.included&&!includeExcluded))return null;
 const sum=row.parts.reduce((total,part)=>total+metricAmount('gross_expenses',part,row),0n);
 return amount===sum?sum:null;
}
type Fraction={value:bigint;denominator:bigint};
const integer=(value:bigint):Fraction=>({value,denominator:1n});
function statistic(values:bigint[],kind:Predicate['statistic']):Fraction|null{
 if(kind==='count')return integer(BigInt(values.length));
 const sum=()=>values.reduce((total,value)=>total+value,0n);
 if(kind==='sum')return integer(sum());
 if(!values.length)return null;
 if(kind==='mean')return {value:sum(),denominator:BigInt(values.length)};
 if(kind==='min'||kind==='max')return integer(values.reduce((best,value)=>(kind==='min'?value<best:value>best)?value:best));
 values.sort((a,b)=>a<b?-1:a>b?1:0);
 const index=Math.floor(values.length/2);
 return values.length%2?integer(values[index]!):{value:values[index-1]!+values[index]!,denominator:2n};
}
const compare=(value:bigint,threshold:bigint,operator:Predicate['operator'])=>{
 switch(operator){
  case 'eq':return value===threshold;
  case 'ne':return value!==threshold;
  case 'gt':return value>threshold;
  case 'gte':return value>=threshold;
  case 'lt':return value<threshold;
  case 'lte':return value<=threshold;
 }
};
export function groupPredicate(filter:GroupFilter,metric:Metric):WidgetGroupPredicate{
 return (rows,includeExcluded)=>{
  const parts=new Map<Predicate['population'],bigint[]|null>();
  const cache=new Map<string,Fraction|null>();
  function population(type:Predicate['population']){
   if(parts.has(type))return parts.get(type)!;
   const values:bigint[]=[];
   for(const row of rows){
    if(type==='whole_purchase'){
     if(row.classification.kind.value!=='purchase')continue;
     const amount=purchaseValue(row,includeExcluded);
     // A clipped purchase is not a known whole-purchase value.
     if(amount===null){parts.set(type,null);return null;}
     values.push(amount);
    }else{
     const selected=row.parts.filter(part=>metricMatches(metric,part,row)&&(part.included||includeExcluded||countMetric(metric)));
     if(selected.length)values.push(countMetric(metric)?1n:selected.reduce((n,part)=>n+metricAmount(metric,part,row),0n));
    }
   }
   parts.set(type,values);return values;
  }
  const evaluate=(predicate:GroupFilter[number][number])=>{
   const key=predicate.population+'/'+predicate.statistic;
   if(!cache.has(key)){
    const values=population(predicate.population);
    cache.set(key,values===null?null:statistic(values,predicate.statistic));
   }
   const actual=cache.get(key);
   return actual?compare(actual.value,BigInt(predicate.threshold)*actual.denominator,predicate.operator):null;
  };
  let indeterminate=false;
  for(const clause of filter){
   const results=clause.map(evaluate);
   if(results.every(result=>result===true))return true;
   if(!results.includes(false))indeterminate=true;
  }
  return indeterminate?null:false;
 };
}
