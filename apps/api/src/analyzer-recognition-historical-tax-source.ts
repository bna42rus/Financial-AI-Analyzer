import {hasFlatTermsFrame,type FlatTermsFrame} from './analyzer-recognition-flat-terms-frame.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {depositTaxRules} from '../../../packages/analyzer/src/deposit-tax-rules.ts';
import {securitiesTaxPolicySnapshot} from '../../../packages/analyzer/src/investment-diagnostics.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionExplicitDayAt} from './analyzer-recognition-civil-range.ts';
import {isRecognitionCatalogTypedLabel} from './analyzer-recognition-entity-source.ts';
import {proposeRecognitionFiniteRubleAmountAt} from './analyzer-recognition-literal.ts';
import {trim,fold,split,pair,type S} from './analyzer-recognition-stated-fields.ts';
import type {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';
type Item=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
const deposit='ru_deposit_tax',securities='ru_securities_tax',key='tax.securitiesTaxBase';
const root=new Set(['tax.taxYear','tax.residency','tax.otherAggregateBase']),
 depositTerms=new Set(['tax.eligibleInterest','tax.eligibleCarryover','tax.appliedDeduction']),
 component=new Set(['tax.income','tax.eligibleExpenses','tax.eligibleCarryoverLoss','tax.eligibleDeduction']);
/** A closed historical period and an explicitly selected immutable policy
 * date, never "now". No query of a person's tax records, bank, or current law. */
export function proveRecognitionHistoricalTax(source:RecognitionExtractionSource,budget:RecognitionWorkBudget,frame?:FlatTermsFrame){
 if(!isIssuedRecognitionExtractionSource(source))return null;
 const e=source.evidence,t=e.text,colon=t.indexOf(':');
 if(colon<1||t.length>4000||e.incomplete.length||e.syntax.length||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))return null;
 const title=trim(t,0,colon),op=frame&&frame.owner===securities&&hasFlatTermsFrame(source,frame)&&frame.colon===colon?{key:frame.owner,...frame.operation}:e.lexical.find(x=>x.kind==='operation'&&(x.key===deposit||x.key===securities)&&!x.quoted&&x.end===title.end&&
   /^(?:посчитай(?:те)?|рассчитай(?:те)?|оцени(?:те)?)?$/u.test(fold(t.slice(title.start,x.start))));
 if(!op||op.key!==deposit&&op.key!==securities)return null;const owner=op.key,cap=recognitionNativeCalculator(owner);
 if(!cap?.displayOnly)return null;
 try{
  budget.tick(t.length+e.lexical.length);const fields=split(t,trim(t,colon+1,t.length),';',13);if(!fields)return null;
  const parameters:JsonObject={},base:JsonObject={},obligations:Item[]=[],interestWords:S[]=[op];
  const note=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:Item['atom']['kind']='parameter')=>{
   budget.tick();obligations.push({id:'historic-tax:'+obligations.length,...s,atom:{branch:'calculator',owner,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  note(['action'],'compute',title,'explicit_policy_scenario',null,'intent');note(['subject'],'tax',title,'typed_subject',null,'subject');
  note(['operation'],owner,title,'registered_operation',null,'operation');
  const tokens=(s:S,k:string)=>e.lexical.filter(x=>x.start===s.start&&x.end===s.end&&x.kind===k&&!x.quoted).map(x=>x.key);
  let snapshot:string|undefined,scope=false;
  for(const field of fields){
   const f=fold(t.slice(field.start,field.end));
   if(['суммы за один указанный налоговый период без повторного учета другой базы','прочая соответствующая база не включает повторно указанную базу'].includes(f)){
    if(scope)return null;scope=true;note(['action'],'compute',field,'single_period_disjoint_tax_base',null,'intent');continue;}
   const q=pair(t,field);if(!q)return null;const {label,value}=q,l=fold(t.slice(label.start,label.end)),v=t.slice(value.start,value.end);
   if(l==='редакция правил'||l==='правила на дату'){if(snapshot)return null;const date=recognitionExplicitDayAt(e,budget,value);if(!date)return null;
    snapshot=date;note(['action'],'compute',field,'frozen_policy_date',null,'intent');continue;}
   const filter=(x:string)=>root.has(x)||(owner===deposit?depositTerms.has(x):x===key||x==='tax.confirmedBase'||component.has(x)||x==='tax.withheld');
   const choices=[...new Set(tokens(label,'parameter').filter(filter))];if(choices.length!==1)return null;const k=choices[0]!;
   if(k==='tax.eligibleInterest')interestWords.push(label);const inBase=owner===securities&&(k===key||k==='tax.confirmedBase'||component.has(k));
   const dest=inBase?base:parameters,role=k===key?'tax.securitiesTaxBase.mode':k,path=inBase?[key,role]:[role];
   if(Object.hasOwn(dest,role))return null;let n:JsonValue|undefined,unit:string|null=null;
   if(k==='tax.taxYear'){const m=/^(\d{4})(?:\s+год(?:а)?)?$/u.exec(fold(v)),lit=e.numbers.find(x=>x.start===value.start&&x.end===value.start+4&&!x.quoted);
    if(!m||!lit?.alternatives.some(a=>a.kind==='decimal'&&a.value===m[1]))return null;n=m[1]!;unit='calendar_year';}
   else if(k==='tax.residency'||k===key){const hit=tokens(value,'enum').filter(x=>x.startsWith(role+'.'));if(hit.length===1)n=hit[0]!.slice(role.length+1);}
   else{n=proposeRecognitionFiniteRubleAmountAt(source,{executionKey:cap.key,path},budget,value)?.normalizedValue;unit='RUB';}
   if(n===undefined)return null;dest[role]=n;note(['parameters',...path],n,label,role,unit);note(['parameters',...path],n,value,role,unit);
  }
  if(!snapshot||!scope||typeof parameters['tax.taxYear']!=='string')return null;
  const y=Number(parameters['tax.taxYear']);if(y>=Number(snapshot.slice(0,4)))return null; // No interim period represented as closed.
  if(owner===deposit){
   if(!Object.hasOwn(depositTaxRules,y))return null;
   const r=depositTaxRules[y as keyof typeof depositTaxRules];
   if(snapshot!==r.verifiedAsOf||parameters['tax.residency']==='nonresident'&&(r.nonResidentPercent===null||parameters['tax.otherAggregateBase']!=='0'))return null;
  }else{
   if(snapshot!==securitiesTaxPolicySnapshot.asOf||!securitiesTaxPolicySnapshot.years.includes(y)||parameters['tax.residency']!=='resident')return null;
   parameters[key]=base;
  }
  if(e.lexical.some(x=>(x.quoted||x.kind==='entity')&&!(owner===deposit&&!x.quoted&&fold(t.slice(x.start,x.end))==='проценты'&&
    interestWords.some(s=>x.start>=s.start&&x.end<=s.end&&(x.start>s.start||x.end<s.end))&&
    (isRecognitionCatalogTypedLabel(source,x,budget,'expense')||isRecognitionCatalogTypedLabel(source,x,budget,'income')))))return null;
  validateRecognitionStandaloneCalculatorInput(cap.key,'registered',parameters,budget);
  return {owner,parameters,obligations};
 }catch(err){if(err instanceof RecognitionWorkLimit||err instanceof TypeError&&['CALCULATOR_INPUT_INVALID','CALCULATOR_TAX_YEAR_UNVERIFIED','ANALYZER_CALCULATOR_CODEC_INVALID','TASK_WIRE_INVALID'].includes(err.message))return null;throw err;}
}
