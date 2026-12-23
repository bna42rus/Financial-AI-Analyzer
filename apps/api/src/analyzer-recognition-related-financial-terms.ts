import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionRelatedCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {isRecognitionCatalogExpenseLabel} from './analyzer-recognition-entity-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {trim,fold,split,pair,type S} from './analyzer-recognition-stated-fields.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const d='deposit',inv='investment_change',tr='investment.trajectory',schedule='deposit.rateSchedule';
const scopes={deposit:['равные месяцы со сменой ставки в начале месяца и пополнением в конце','ставка меняется до начисления за месяц взнос после начисления'],
 investment_change:['условная номинальная годовая доходность с ежемесячным начислением комиссия затем взнос в конце месяца','помесячная траектория годовой ставки с комиссией до пополнения в конце месяца']} as const;
const units:Readonly<Record<string,string>>={'deposit.principal':'RUB','deposit.months':'month','deposit.annualRate':'percent_per_year','deposit.monthlyAddition':'money_per_month',
 'investment.initial':'RUB','investment.changePercent':'percent_per_year','scenario.fees':'RUB','investment.months':'month','investment.monthlyAddition':'money_per_month','investment.annualFee':'percent_per_year'};
/** Standalone, wholly stated hypothetical use of the registered related
 * runtime schemas. This is not a right to read an old goal, bank rate,
 * position, projected future or an account or to publish derived scalars. */
export function proveRecognitionRelatedFinancialTerms(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const e=source.evidence,t=e.text,colon=t.indexOf(':');if(colon<1||t.length>12000||e.incomplete.length||e.syntax.length||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))return null;
 const head=trim(t,0,colon),op=e.lexical.find(x=>x.kind==='operation'&&(x.key===d||x.key===inv)&&!x.quoted&&x.end===head.end&&
  /^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?)?$/u.test(fold(t.slice(head.start,x.start))));
 if(!op||op.key!==d&&op.key!==inv)return null;
 const owner=op.key,variant=owner===d?'related_deposit_rate_changes' as const:'related_investment_trajectory' as const;
 const cap=recognitionRelatedCalculator(owner,variant);if(!cap||!cap.surface.subject||!cap.surface.operation)return null;
 try{
  budget.tick(t.length+e.lexical.length);const fields=split(t,trim(t,colon+1,t.length),';',12);if(!fields)return null;
  const raw=(s:S)=>t.slice(s.start,s.end);
  const hits=(s:S,k:string)=>{budget.tick(e.lexical.length);return e.lexical.filter(x=>x.start===s.start&&x.end===s.end&&x.kind===k&&!x.quoted).map(x=>x.key);};
  const getKeys=(f:typeof cap.input.fields)=>Object.values(f??{}).map(x=>x.key);
  const flat=getKeys(cap.input.fields).filter(k=>k!==tr),inner=owner===inv?getKeys(cap.input.fields?.trajectory?.schema.fields).filter(k=>k!=='investment.cashflow'):[];
  let qualified=false;const parameters:JsonObject={},trajectory:JsonObject={},obs:Item[]=[],financeLabels:S[]=[op],innerCells:S[]=[];
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obs.push({id:'related-profile:'+obs.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',head,'related_runtime_operation',null,'intent');note(['subject'],cap.surface.subject,head,'typed_subject',null,'subject');
  note(['operation'],cap.surface.operation,head,'registered_operation',null,'operation');
  const scalar=(p:(string|number)[],s:S,unit:string)=>{
   const q=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant,path:p,mode:'hypothesis'},budget,s);
   if(q.status!=='scalar_proposal'||q.sourceUnit!==unit||typeof q.normalizedValue!=='string')return null;
   for(const a of [q.spans.value,q.spans.unit])note(['parameters',...p],q.normalizedValue,a,String(p.at(-1)),unit);
   return q.normalizedValue;
  };
  for(const field of fields){if((scopes[owner] as readonly string[]).includes(fold(raw(field)))){
   if(qualified)return null;qualified=true;note(['action'],'compute',field,'stated_monthly_cash_and_rate_convention',null,'intent');continue;}
   const q=pair(t,field);if(!q)return null;const {label,value}=q,roles=[...new Set(hits(label,'parameter').filter(k=>flat.includes(k)||inner.includes(k)))];
   if(roles.length!==1)return null;const k=roles[0]!,nested=inner.includes(k),target=nested?trajectory:parameters,p=nested?[tr,k]:[k];if(Object.hasOwn(target,k))return null;
   let v:JsonValue|null=null,unit:string|null=null;
   if(Object.hasOwn(units,k)){unit=units[k]!;v=scalar(p,value,unit);}
   else if(k==='deposit.capitalization'){
    const a=hits(value,'enum');v=a.includes('deposit.capitalization.none')?false:a.includes('deposit.capitalization.monthly')?true:null;financeLabels.push(value);
   }else if(k===schedule){
    const changes=split(t,value,'|',60);if(!changes)return null;const rows:JsonObject[]=[];let prior=1;
    for(const [i,s] of changes.entries()){
     const c=t.indexOf('→',s.start);if(c<=s.start||c>=s.end)return null;const a=trim(t,s.start,c),b=trim(t,c+1,s.end),m=/^месяц\s+([1-9]\d{0,2})$/iu.exec(raw(a));
     if(!m||Number(m[1])<=prior||Number(m[1])>600||!e.numbers.some(n=>n.end===a.end&&n.start===a.end-m[1]!.length&&!n.quoted&&n.alternatives.length===1&&n.alternatives[0]?.kind==='decimal'&&n.alternatives[0].value===m[1]))return null;
     prior=Number(m[1]);const val=schedule+'.annualRate',when=schedule+'.month',v1=scalar([schedule,i,val],b,'percent_per_year');if(v1===null)return null;
     note(['parameters',schedule,i,when],m[1]!,a,when,'schedule_month_index');rows.push({[when]:m[1]!,[val]:v1});
    }v=rows;
   }
   if(v===null)return null;target[k]=v;note(['parameters',...p],v,label,k,unit);note(['parameters',...p],v,value,k,unit);
   if(nested)innerCells.push(field);
  }
  if(!qualified||!flat.every(k=>Object.hasOwn(parameters,k))||!inner.every(k=>Object.hasOwn(trajectory,k))||
   e.lexical.some(x=>(x.kind==='entity'||x.quoted)&&!(x.kind==='entity'&&!x.quoted&&['комиссии','проценты'].includes(fold(raw(x)))&&
    financeLabels.some(s=>x.start>=s.start&&x.end<=s.end&&(x.start>s.start||x.end<s.end))&&isRecognitionCatalogExpenseLabel(source,x,budget))))return null;
  if(owner===inv){parameters[tr]=trajectory;for(const s of innerCells)note(['parameters',tr],trajectory,s,tr,null);}
  readRecognitionStandaloneCalculatorInput(cap.key,variant,parameters,budget);
  return {owner,variant,parameters,obligations:obs};
 }catch(err){if(err instanceof RecognitionWorkLimit||err instanceof TypeError&&['CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(err.message))return null;throw err;}
}
