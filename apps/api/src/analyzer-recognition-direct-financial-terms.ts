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
const refi='refinance_contract',savings='savings_account_contract';
const units:Readonly<Record<string,string>>={'loan.remainingBalance':'RUB','refinance.newRate':'percent_per_year','refinance.currentRate':'percent_per_year',
 'refinance.currentMonthlyCosts':'money_per_month','refinance.newMonthlyCosts':'money_per_month','refinance.upfrontFees':'RUB',
 'refinance.newMonths':'month','refinance.currentMonths':'month','savings_account.principal':'RUB'};
const cadence=['одна и та же сумма долга с равными месяцами расходы на переход из отдельных средств','равные месяцы и одинаковая сумма кредита без финансирования расходов на переход'];
const flows=['внесения и снятия учтены до дневного начисления','движения по счету до начисления за день'];
/** Direct native parsers have separate registered variant IDs. They may only
 * be selected for complete fresh manual declarations, no implied fees, debt
 * balance, liquidity, timing, rate tier, or handoff to a bank. */
export function proveRecognitionDirectFinancialTerms(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const e=source.evidence,t=e.text,colon=t.indexOf(':');if(colon<1||t.length>12000||e.incomplete.length||e.syntax.length||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))return null;
 const head=trim(t,0,colon),op=e.lexical.find(x=>x.kind==='operation'&&(x.key===refi||x.key===savings)&&!x.quoted&&x.end===head.end&&
  /^(?:рассчитай(?:те)?|посчитай(?:те)?|вычисли(?:те)?)?$/u.test(fold(t.slice(head.start,x.start))));
 if(!op||op.key!==refi&&op.key!==savings)return null;
 const owner=op.key,cap=recognitionNativeCalculator(owner);if(!cap?.displayOnly||cap.variant!=='direct'||
  cap.surface.operation!==(owner===refi?'refinance_comparison':savings))return null;
 try{
  budget.tick(t.length+e.lexical.length);const fields=split(t,trim(t,colon+1,t.length),';',18);if(!fields)return null;
  const raw=(s:S)=>t.slice(s.start,s.end);
  const hits=(s:S,k:string)=>{budget.tick(e.lexical.length);return e.lexical.filter(x=>x.start===s.start&&x.end===s.end&&x.kind===k&&!x.quoted).map(x=>x.key);};
  const admitted=new Map(Object.values(cap.input.fields??{}).map(x=>[x.key,x.schema]));let qualified=false;
  const parameters:JsonObject={},semanticParameters:JsonObject={},openTiers=new Map<number,string>(),obs:Item[]=[],financeLabels:S[]=[op];
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obs.push({id:'stated-direct:'+obs.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',head,'stated_direct_contract',null,'intent');note(['subject'],owner===refi?'loan':'savings_account',head,'typed_subject',null,'subject');
  note(['operation'],owner===refi?'refinance_comparison':savings,head,'registered_operation',null,'operation');
  const scalar=(p:(string|number)[],s:S,unit:string)=>{
   const q=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:'direct',path:p,mode:'hypothesis'},budget,s);
   if(q.status!=='scalar_proposal'||q.sourceUnit!==unit||typeof q.normalizedValue!=='string')return null;
   for(const part of [q.spans.value,q.spans.unit])note(['parameters',...p],q.normalizedValue,part,String(p.at(-1)),unit);return q.normalizedValue;};
  for(const field of fields){const fieldText=fold(raw(field));if((owner===refi?cadence:flows).includes(fieldText)){
   if(qualified)return null;qualified=true;note(['action'],'compute',field,'explicit_timing_and_cost_basis',null,'intent');continue;}
   const q=pair(t,field);if(!q)return null;const {label,value}=q,roles=[...new Set(hits(label,'parameter').filter(k=>admitted.has(k)))];
   if(roles.length!==1)return null;const k=roles[0]!,slot=admitted.get(k)!;if(Object.hasOwn(parameters,k))return null;
   let v:JsonValue|null=null,unit:string|null=null;
   if(Object.hasOwn(units,k)){unit=units[k]!;v=scalar([k],value,unit);}
   else if(slot.type==='local_date'){v=recognitionExplicitDayAt(e,budget,value);unit='local_date';}
   else if(slot.type==='enum'){
    const family=owner===refi&&(k==='refinance.currentPayment'||k==='refinance.newPayment')?'loan.payment':k;
    const codes=[...new Set(hits(value,'enum').filter(x=>x.startsWith(family+'.')).map(x=>x.slice(family.length+1)).filter(x=>slot.values?.includes(x)))];
    if(codes.length===1)v=codes[0]!;
   }else if(slot.type==='boolean'&&k==='savings_account.capitalization'){
    const b=fold(raw(value));v=b==='да'?true:b==='нет'?false:null;
   }else if(slot.type==='list'&&owner===savings&&['savings_account.rateSchedule','savings_account.contributions','savings_account.withdrawals'].includes(k)){
    const rates=k==='savings_account.rateSchedule',rows:JsonObject[]=[];if(fold(raw(value))!=='нет'){
     const list=split(t,value,'|',120);if(!list)return null;let prev='';
     for(const [i,s] of list.entries()){const c=t.indexOf('→',s.start);if(c<=s.start||c>=s.end)return null;const a=trim(t,s.start,c),b=trim(t,c+1,s.end);
      const when=recognitionExplicitDayAt(e,budget,a),date=k+'.date';if(!when||when<=prev)return null;prev=when;
      const row:JsonObject={[date]:when};note(['parameters',k,i,date],when,a,date,'local_date');
      if(!rates){const val=k+'.amount',n=scalar([k,i,val],b,'RUB');if(n===null||n==='0')return null;row[val]=n;}
      else{
       const chunks=split(t,b,'/',3);if(!chunks||chunks.length<2)return null;const rate=k+'.annualRate',limit=k+'.limit',excess=k+'.excessRate';
       const n=scalar([k,i,rate],chunks[0]!,'percent_per_year');if(n===null)return null;row[rate]=n;
       if(chunks.length===2&&fold(raw(chunks[1]!))==='без лимита'){row[limit]=null;row[excess]=null;openTiers.set(i,raw(chunks[1]!));for(const f of [limit,excess])note(['parameters',k,i,f],raw(chunks[1]!),chunks[1]!,f,null);}
       else if(chunks.length===3){for(const [part,f,word,u] of [[chunks[1]!,limit,'лимит','RUB'],[chunks[2]!,excess,'сверх лимита','percent_per_year']] as const){
        const q=pair(t,part);if(!q||fold(raw(q.label))!==word)return null;const n=scalar([k,i,f],q.value,u);if(n===null)return null;row[f]=n;
        note(['parameters',k,i,f],n,q.label,f,u);}}
       else return null;
      }
      rows.push(row);
     }
    }v=rows;
   }
   if(v===null)return null;parameters[k]=v;
   // Semantic/9 has no null scalar. Keep the precise source spelling for a
   // stated unlimited tier; only the native Plan projects it to two nulls.
   const semantic=k==='savings_account.rateSchedule'&&Array.isArray(v)?v.map((row,i)=>openTiers.has(i)?
    {...row as JsonObject,[k+'.limit']:openTiers.get(i)!,[k+'.excessRate']:openTiers.get(i)!}:row):v;
   semanticParameters[k]=semantic;note(['parameters',k],semantic,label,k,unit);note(['parameters',k],semantic,value,k,unit);
   if(owner===savings&&slot.type==='enum')financeLabels.push(label,value);if(owner===refi&&k==='refinance.upfrontFees')financeLabels.push(label);
  }
  if(!qualified||e.lexical.some(x=>(x.kind==='entity'||x.quoted)&&!(x.kind==='entity'&&!x.quoted&&
    ['комиссии','проценты'].includes(fold(raw(x)))&&financeLabels.some(s=>x.start>=s.start&&x.end<=s.end&&(x.start>s.start||x.end<s.end))&&
    isRecognitionCatalogExpenseLabel(source,x,budget))))return null;
  validateRecognitionStandaloneCalculatorInput(cap.key,'direct',parameters,budget);
  return {owner,parameters,semanticParameters,obligations:obs};
 }catch(err){if(err instanceof RecognitionWorkLimit||err instanceof TypeError&&['SAVINGS_ACCOUNT_CONDITIONS_INVALID','REFINANCE_CONTRACT_CONDITIONS_INVALID','CALCULATOR_INPUT_INVALID','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(err.message))return null;throw err;}
}
