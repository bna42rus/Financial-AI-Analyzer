import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {recognitionExplicitDayAt} from './analyzer-recognition-civil-range.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {isRecognitionCatalogExpenseLabel} from './analyzer-recognition-entity-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {trim,fold,split,pair,type S} from './analyzer-recognition-stated-fields.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const monthly='deposit_contract_monthly',daily='deposit_contract_daily';
const dates=new Set(['deposit.openingDate','deposit.maturityDate','deposit.closingDate']);
const lists=new Set(['deposit.rateSchedule','deposit.contributionSchedule','deposit.withdrawalSchedule']);
const units:Readonly<Record<string,string>>={'deposit.principal':'RUB','deposit.paidInterest':'RUB','deposit.fees':'RUB','deposit.tax':'RUB',
 'deposit.closeRate':'percent_per_year','deposit.months':'month','deposit.elapsedMonths':'month'};
const enums:Readonly<Record<string,string>>={'deposit.capitalization':'deposit.capitalization','deposit.closeCapitalization':'deposit.capitalization',
 'deposit.closePolicy':'deposit.closePolicy','deposit.dayBasis':'deposit.dayBasis','deposit.accrualRounding':'deposit.accrualRounding'};
const timing={
 [monthly]:['равные месяцы с пополнениями после начисления и закрытием после пополнения','равные месяцы и порядок начисление пополнение закрытие'],
 [daily]:['движения перед начислением со дня открытия до дня закрытия не включительно','день открытия включается день закрытия исключается движения до начисления'],
} as const;
/** Same schedule grammar and registered monetary roles for daily/monthly
 * contracts; anchor semantics differ explicitly. Nothing is joined to a bank
 * tariff, historical term, source account or earlier conversation. */
export function proveRecognitionStatedDepositContract(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const e=source.evidence,t=e.text,colon=t.indexOf(':');if(colon<1||t.length>12000||e.incomplete.length||e.syntax.length||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))return null;
 const head=trim(t,0,colon),op=frame&&hasFlatTermsFrame(source,frame)&&frame.colon===colon?{key:frame.owner,...frame.operation}:e.lexical.find(x=>x.kind==='operation'&&(x.key===monthly||x.key===daily)&&!x.quoted&&x.end===head.end&&
  /^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?)?$/u.test(fold(t.slice(head.start,x.start))));
 if(!op||op.key!==monthly&&op.key!==daily)return null;
 const owner=op.key,cap=recognitionNativeCalculator(owner);if(!cap?.displayOnly||cap.surface.operation!=='deposit_projection')return null;
 try{
  budget.tick(t.length+e.lexical.length);const fields=split(t,trim(t,colon+1,t.length),';',18);if(!fields)return null;
  const raw=(s:S)=>t.slice(s.start,s.end);
  const hits=(s:S,k:string)=>{budget.tick(e.lexical.length);return e.lexical.filter(x=>x.start===s.start&&x.end===s.end&&x.kind===k&&!x.quoted).map(x=>x.key);};
  const allowed=new Set(Object.values(cap.input.fields??{}).map(x=>x.key));
  let qualified=false;const parameters:JsonObject={},obs:Item[]=[],financeLabels:S[]=[];
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obs.push({id:'stated-deposit:'+obs.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',head,'stated_deposit_contract',null,'intent');note(['subject'],'deposit',head,'typed_subject',null,'subject');
  note(['operation'],cap.surface.operation,head,'registered_family',null,'operation');
  const scalar=(p:(string|number)[],s:S,unit:string)=>{
   const q=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:'registered',path:p,mode:'hypothesis'},budget,s);
   if(q.status!=='scalar_proposal'||q.sourceUnit!==unit||typeof q.normalizedValue!=='string')return null;
   for(const part of [q.spans.value,q.spans.unit])note(['parameters',...p],q.normalizedValue,part,String(p.at(-1)),unit);
   return q.normalizedValue;};
  for(const field of fields){const fieldText=fold(raw(field));if((timing[owner] as readonly string[]).includes(fieldText)){
   if(qualified)return null;qualified=true;note(['action'],'compute',field,'explicit_accrual_and_movement_order',null,'intent');continue;}
   const q=pair(t,field);if(!q)return null;const {label,value}=q,roles=[...new Set(hits(label,'parameter').filter(k=>allowed.has(k)))];
   if(roles.length!==1)return null;const k=roles[0]!;if(Object.hasOwn(parameters,k))return null;
   if(['deposit.paidInterest','deposit.fees','deposit.tax','deposit.dayBasis','deposit.accrualRounding'].includes(k))financeLabels.push(label);
   let v:JsonValue|null=null,unit:string|null=null;
   if(Object.hasOwn(units,k)){unit=units[k]!;v=scalar([k],value,unit);}
   else if(dates.has(k)){unit='local_date';v=recognitionExplicitDayAt(e,budget,value);}
   else if(Object.hasOwn(enums,k)){const family=enums[k]!,choices=[...new Set(hits(value,'enum').filter(x=>x.startsWith(family+'.')))];
    if(choices.length===1)v=choices[0]!.slice(family.length+1);if(k==='deposit.closePolicy'||k.includes('apitalization'))financeLabels.push(value);}
   else if(lists.has(k)){
    const rows:JsonObject[]=[];if(fold(raw(value))!=='нет'){
     const list=split(t,value,'|',120);if(!list)return null;
     const time=k+(owner===monthly?'.month':'.date'),rate=k==='deposit.rateSchedule',val=k+(rate?'.annualRate':'.amount');
     let prev:string|number|null=null;
     for(const [i,s] of list.entries()){
      const c=t.indexOf('→',s.start);if(c<=s.start||c>=s.end)return null;const a=trim(t,s.start,c),b=trim(t,c+1,s.end);
      let when:string|null=null,ordering:string|number;
      if(owner===daily){when=recognitionExplicitDayAt(e,budget,a);if(!when)return null;ordering=when;}
      else{const m=/^месяц\s+([1-9]\d{0,2})$/iu.exec(raw(a));if(!m||Number(m[1])>600||
        !e.numbers.some(n=>n.end===a.end&&n.start===a.end-m[1]!.length&&!n.quoted&&n.alternatives.length===1&&n.alternatives[0]?.kind==='decimal'&&n.alternatives[0].value===m[1]))return null;
       when=m[1]!;ordering=Number(when);}
      if(prev!==null&&ordering<=prev)return null;prev=ordering;
      const v1=scalar([k,i,val],b,rate?'percent_per_year':'RUB');if(v1===null)return null;
      note(['parameters',k,i,time],when,a,time,owner===daily?'local_date':'schedule_month_index');rows.push({[time]:when,[val]:v1});
     }
    }
    v=rows;
   }
   if(v===null)return null;parameters[k]=v;note(['parameters',k],v,label,k,unit);note(['parameters',k],v,value,k,unit);
  }
  if(!qualified||e.lexical.some(x=>(x.kind==='entity'||x.quoted)&&!(x.kind==='entity'&&!x.quoted&&
    ['комиссии','проценты'].includes(fold(raw(x)))&&financeLabels.some(s=>x.start>=s.start&&x.end<=s.end&&(x.start>s.start||x.end<s.end))&&
    isRecognitionCatalogExpenseLabel(source,x,budget))))return null;
  validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
  return {owner,parameters,obligations:obs};
 }catch(err){if(err instanceof RecognitionWorkLimit||err instanceof TypeError&&['DEPOSIT_CONTRACT_CONDITIONS_INVALID','CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(err.message))return null;throw err;}
}
