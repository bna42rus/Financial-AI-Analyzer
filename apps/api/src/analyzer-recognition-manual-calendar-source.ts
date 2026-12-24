import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionExplicitDayAt} from './analyzer-recognition-civil-range.ts';
import {proposeRecognitionFiniteRubleAmountAt} from './analyzer-recognition-literal.ts';
import {trim,fold,split,pair,type S} from './analyzer-recognition-stated-fields.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const rootAliases:Readonly<Record<string,string>>={'стартовая сумма':'calendar.initial','защищенный резерв':'budget.reserve','начало':'calendar.asOf','конец':'calendar.through','полнота плана':'calendar.planCoverage','события':'calendar.entries'};
const rowAliases:Readonly<Record<string,string>>={'тип':'kind','вид':'kind','сумма':'amount','дата':'firstDate','первая дата':'firstDate','уверенность':'certainty','подтвержденность':'certainty','повтор':'repeat','интервал':'interval','последняя дата':'endDate','правило даты':'dayRule'};
const enums:Readonly<Record<string,Readonly<Record<string,string>>>>={
 kind:{'поступление':'income','обязательное списание':'mandatory','необязательное списание':'discretionary','в накопления':'savings'},
 certainty:{'подтверждено':'confirmed','под условием':'conditional'},repeat:{'однократно':'once','по дням':'days','по месяцам':'months'},
 dayRule:{'по исходной дате':'anchor','в последний день месяца':'end_of_month'},
};
const lookup=(table:Readonly<Record<string,string>>,key:string)=>Object.hasOwn(table,key)?table[key]:undefined;
const rowKeys=['kind','amount','firstDate','certainty','repeat','interval','endDate','dayRule'] as const;
const valueFamilies:Readonly<Record<string,string>>={certainty:'obligation.certainty',repeat:'calendar.repeat',dayRule:'calendar.dayRule'};
/** Read-only hypothetical schedule. Never a lookup/command on the payment
 * plan or account. Names are inert display strings, not identity or provenance. */
export function proveRecognitionManualCalendar(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const e=source.evidence,t=e.text,owner='cashflow_calendar' as const;
 if(!e.lexical.some(x=>x.kind==='operation'&&x.key===owner)||t.length>12000||e.incomplete.length||
    /[\p{Cf}\p{Cs}\x00-\x1f]/u.test(t)||e.syntax.some(x=>x.kind!=='quote'))return null;
 const cap=recognitionNativeCalculator(owner);if(!cap?.displayOnly)return null;
 try{
  budget.tick(t.length+e.lexical.length);const colon=t.indexOf(':');if(colon<1)return null;
  const title=trim(t,0,colon),op=frame&&frame.owner===owner&&hasFlatTermsFrame(source,frame)&&frame.colon===colon?{key:frame.owner,...frame.operation}:e.lexical.find(x=>x.kind==='operation'&&x.key===owner&&!x.quoted&&x.end===title.end&&
    /^(?:посчитай(?:те)?|рассчитай(?:те)?|построй(?:те)?)?$/u.test(fold(t.slice(title.start,x.start))));
  if(!op)return null;
  const fields=split(t,trim(t,colon+1,t.length),';',125);if(!fields)return null;
  const parameters:JsonObject={},rows:JsonObject[]=[],labels:S[]=[],obligations:Item[]=[];
  const raw=(s:S)=>t.slice(s.start,s.end);
  const hits=(s:S,kind:string)=>e.lexical.filter(x=>x.kind===kind&&!x.quoted&&x.start===s.start&&x.end===s.end).map(x=>x.key);
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obligations.push({id:'manual-calendar:'+obligations.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',title,'explicit_manual_calendar',null,'intent');note(['subject'],'cashflow',title,'typed_subject',null,'subject');
  note(['operation'],owner,title,'registered_operation',null,'operation');
  const money=(p:(string|number)[],rhs:S)=>proposeRecognitionFiniteRubleAmountAt(source,{executionKey:cap.key,path:p},budget,rhs)?.normalizedValue;
  let explicitEmpty=false;
  for(const field of fields){const pr=pair(t,field);if(!pr)return null;const {label,value}=pr,f=fold(raw(label));
   const name=/^(?:событие|платеж)\s+«([^«»:;|]{1,80})»$/iu.exec(raw(label).replace(/ё/giu,'е'));
   if(name){
    if(explicitEmpty||rows.length>=120)return null;
    const a=raw(label).indexOf('«'),z=raw(label).lastIndexOf('»'),nameValue=t.slice(label.start+a+1,label.start+z);
    if(!nameValue.trim()||nameValue!==nameValue.trim()||!/^[-\p{L}\p{N}., /()№]+$/u.test(nameValue))return null;
    const nameSpan={start:label.start+a,end:label.start+z+1};labels.push(nameSpan);
    const i=rows.length,row:JsonObject={'calendar.entries.label':nameValue},parts=split(t,value,'|',rowKeys.length);if(!parts)return null;
    note(['parameters','calendar.entries',i,'calendar.entries.label'],nameValue,nameSpan,'calendar.entries.label',null);
    let interval:S|undefined;
    for(const entry of parts){const pair1=pair(t,entry);if(!pair1)return null;const k=lookup(rowAliases,fold(raw(pair1.label)))??
      rowKeys.find(k=>hits(pair1.label,'parameter').includes('calendar.entries.'+k));if(!k)return null;
     const key='calendar.entries.'+k,path=['calendar.entries',i,key],v=pair1.value,w=fold(raw(v));if(Object.hasOwn(row,key))return null;
     let item:JsonValue|undefined,unit:string|null=null;
     if(k==='amount'){item=money(path,v);unit='RUB';if(item==='0')return null;}
     else if(k==='firstDate'||k==='endDate'){item=recognitionExplicitDayAt(e,budget,v)??undefined;unit='local_date';}
     else if(k==='interval'){const m=/^([1-9]\d{0,2})\s+(?:день|дня|дней|месяц|месяца|месяцев)$/u.exec(w);
      if(!m||Number(m[1])>366||!e.numbers.some(n=>n.start===v.start&&n.end===v.start+m[1]!.length&&!n.quoted&&n.alternatives.length===1&&n.alternatives[0]?.kind==='decimal'&&n.alternatives[0].value===m[1]))return null;
      interval=v;item=m[1]!;unit='recurrence_interval';}
     else{const options=enums[k]!,choices=new Set<string>();const manual=lookup(options,w);if(manual)choices.add(manual);
      if(valueFamilies[k])for(const token of hits(v,'enum'))if(token.startsWith(valueFamilies[k]+'.'))choices.add(token.slice(valueFamilies[k]!.length+1));
      if(choices.size===1)item=[...choices][0];}
     if(item===undefined)return null;row[key]=item;note(['parameters',...path],item,pair1.label,key,unit);note(['parameters',...path],item,v,key,unit);
    }
    const repeat=row['calendar.entries.repeat'];if(repeat==='once'?!!interval||Object.hasOwn(row,'calendar.entries.endDate')||Object.hasOwn(row,'calendar.entries.dayRule'):
      !interval||!Object.hasOwn(row,'calendar.entries.endDate')||(repeat==='months')!==Object.hasOwn(row,'calendar.entries.dayRule')||
      (repeat==='months')!==/месяц/iu.test(raw(interval)))return null;
    rows.push(row);continue;
   }
   const rootKeys=['calendar.initial','budget.reserve','calendar.asOf','calendar.through','calendar.planCoverage','calendar.entries'];
   const k=lookup(rootAliases,f)??rootKeys.find(k=>hits(label,'parameter').includes(k));if(!k||Object.hasOwn(parameters,k))return null;
   let v:JsonValue|undefined,unit:string|null=null;
   if(k==='calendar.initial'||k==='budget.reserve'){v=money([k],value);unit='RUB';}
   else if(k==='calendar.asOf'||k==='calendar.through'){v=recognitionExplicitDayAt(e,budget,value)??undefined;unit='local_date';}
   else if(k==='calendar.planCoverage'){const allowed=hits(value,'enum').filter(x=>x.startsWith(k+'.'));if(allowed.length===1)v=allowed[0]!.slice(k.length+1);}
   else{if(rows.length||explicitEmpty||fold(raw(value))!=='нет')return null;v=[];explicitEmpty=true;}
   if(v===undefined)return null;parameters[k]=v;note(['parameters',k],v,label,k,unit);note(['parameters',k],v,value,k,unit);
  }
  if(!explicitEmpty&&!rows.length)return null;
  if(e.syntax.some(q=>!labels.some(s=>s.start===q.start&&s.end===q.end))||
    e.lexical.some(x=>(x.kind==='entity'||x.quoted)&&!labels.some(s=>x.start>=s.start&&x.end<=s.end)))return null;
  if(!explicitEmpty)parameters['calendar.entries']=rows;
  validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
  return {owner,parameters,obligations};
 }catch(err){if(err instanceof RecognitionWorkLimit||err instanceof TypeError&&['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(err.message))return null;throw err;}
}
