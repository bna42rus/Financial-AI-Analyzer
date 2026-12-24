import {exactConsumerCase,syntheticConsumersPurpose,syntheticConsumersDigest,type NativeExactOwner} from './analyzer-recognition-exact-output-registry.ts';
import {currentTypedExactGrant,typedEdgeVersion,type SyntheticExactRefGrant} from './analyzer-recognition-exact-grant.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {recognitionExecutionKey,recognitionLeafSignature} from './analyzer-recognition-catalogue.ts';
import {recognitionCalculatorSlot,isRecognitionFormulaReferenceUnit,recognitionFormulaVariableBranch,type RecognitionFormulaReferenceUnit} from './analyzer-recognition-calculators.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isStrictRecognitionMoneyOutputAnnotation,recognitionNativeMoneyOutputs} from './analyzer-recognition-native-money-outputs.ts';
import {freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {RecognitionSectionReportLabel} from './analyzer-recognition-section-report-label.ts';
import type {RecognitionCheckpoint} from './analyzer-recognition-read-contract.ts';
import type {RecognitionBinding} from './analyzer-recognition-plan.ts';

type Span=Readonly<{start:number;end:number}>;
type Section=Span&Readonly<{owner:'deposit'|'loan'|'savings_schedule'|'percentage'|'financial_expression'|NativeExactOwner}>;
export const recognitionSectionFormulaMoney='financial_expression.formula_money';
export const recognitionSectionFormulaMonths='financial_expression.formula_months';
const money={unit:'RUB',type:'money',role:'money',encoding:'minor_integer_string'} as const;
export const recognitionSectionFormulaMonthlyMoney='financial_expression.formula_monthly_money';
export const recognitionSectionFormulaPercent='financial_expression.formula_percentage';
const monthly={unit:'RUB',type:'money',role:'monthly_money',encoding:'minor_integer_string'} as const;
const percent={unit:'basis_points',type:'percent',role:'percent',encoding:'signed_basis_points'} as const;
const duration={unit:'month',type:'count',role:'duration',encoding:'integer_string'} as const;
type Output=Readonly<{owner:Section['owner'];wire:string;semantic:string;locator:string;flow:'stock'|'once_amount'|'period_total'|'duration'|'monthly_rate'|'percentage'}&
 (typeof money|typeof duration|typeof monthly|typeof percent)>;
const outputs:readonly Output[]=[
 ...recognitionNativeMoneyOutputs.map(({owner,output,locator,flow})=>({owner,semantic:output,wire:output,locator,flow,...money})),
 {owner:'savings_schedule',semantic:'savings.ending',wire:'savings_schedule.ending',locator:'metric:ending',flow:'stock',...money},
 {owner:'financial_expression',semantic:'formula.value',wire:recognitionSectionFormulaMoney,locator:'metric:formula_money',flow:'once_amount',...money},
 {owner:'financial_expression',semantic:'formula.value',wire:recognitionSectionFormulaMonths,locator:'metric:formula_months',flow:'duration',...duration},
 {owner:'financial_expression',semantic:'formula.value',wire:recognitionSectionFormulaMonthlyMoney,locator:'metric:formula_monthly_money',flow:'monthly_rate',...monthly},
 {owner:'financial_expression',semantic:'formula.value',wire:recognitionSectionFormulaPercent,locator:'metric:formula_percentage',flow:'percentage',...percent},
 {owner:'loan',semantic:'loan.months',wire:'loan.months',locator:'months',flow:'duration',...duration},
];
// Only complete role cells of a specified hypothetical calculator. These are
// not global synonyms for sums, actual balances, income, or future flows.
const destinations={
 savings_schedule:{role:'savings.initialCapital',labels:['начальная сумма','начальный капитал','имеющиеся накопления','уже накоплено'],flow:'stock'},
 percentage:{role:'scenario.base',labels:['сумма','базовая сумма','исходная сумма'],flow:'once_amount'},
} as const;
type Link=Readonly<{binding:RecognitionBinding;output:Output;destination:'savings.initialCapital'|'scenario.base'|'formula.variables.value';
 occurrence:Span;outputOccurrence:Span;consumerIndex:number;producerIndex:number;flow:'stock'|'once_amount'|'duration'|'monthly_rate'|'percentage';
 formulaUnit?:RecognitionFormulaReferenceUnit}>;
const issued=new WeakMap<Link,RecognitionExtractionSource>();
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е').replace(/\s+/gu,' ').trim();
const trim=(text:string,start:number,end:number)=>{while(start<end&&/\s/u.test(text[start]!))start++;while(end>start&&/\s/u.test(text[end-1]!))end--;return {start,end};};

/** Given the physical sections of ONE current request, verify a complete
 * reference field, its named producer output and typed destination. This proves
 * one dependency, not the existence, completeness or authority of any node. */
export function proveRecognitionSectionLink(source:RecognitionExtractionSource,sections:readonly Section[],
 consumerIndex:number,cell:Span,budget:RecognitionWorkBudget,variable?:Readonly<{index:number;unit:string}>,grant?:SyntheticExactRefGrant):Link|null{
 try{
  if(!isIssuedRecognitionExtractionSource(source)||sections.length<2||sections.length>8||!Number.isInteger(consumerIndex)||
   consumerIndex<1||consumerIndex>=sections.length)return null;
  const {text,lexical,syntax}=source.evidence;
  budget.tick(text.length+2*lexical.length+syntax.length+sections.length);
  if(sections.some((s,i)=>!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||s.start<0||s.end>text.length||
    s.start>=s.end||i>0&&sections[i-1]!.end>=s.start))return null;
  const consumer=sections[consumerIndex]!;
  const formulaUnit=consumer.owner==='financial_expression'&&isRecognitionFormulaReferenceUnit(variable?.unit)&&
   Number.isSafeInteger(variable!.index)?variable!.unit:undefined;
  const formula=formulaUnit!==undefined;
  const destination=consumer.owner==='savings_schedule'||consumer.owner==='percentage'?destinations[consumer.owner]:null;
  if(!(formula||destination&&!variable)||!Number.isSafeInteger(cell.start)||!Number.isSafeInteger(cell.end)||
     cell.start<consumer.start||cell.end>consumer.end||cell.start>=cell.end)return null;
  const raw=text.slice(cell.start,cell.end);
  const selector=String.raw`(?<selector>из\s+раздела\s+(?<index>[1-8]))\s*\(\s*(?<output>[^()]+?)\s*\)\s*$`;
  const prefix=destination?String.raw`(?<label>[\p{L}]+(?:\s+[\p{L}]+)*?)\s*(?::|=|\s)\s*`:'';
  const m=new RegExp(String.raw`^\s*`+prefix+selector,'diu').exec(raw);
  if(!m?.indices?.groups)return null;
  const part=(key:string)=>{const [a,b]=m.indices!.groups![key]!;return {start:cell.start+a,end:cell.start+b};};
  const producerIndex=Number(m.groups!.index)-1;if(producerIndex>=consumerIndex)return null;
  const sourceOwner=sections[producerIndex]!.owner;
  if(destination&&!(destination.labels as readonly string[]).includes(fold(m.groups!.label!)))return null;
  const out=part('output'),keys=new Set(lexical.filter(x=>x.kind==='output'&&x.start===out.start&&x.end===out.end&&!x.quoted).map(x=>x.key));
  const roleType=formulaUnit==='months'?duration:formulaUnit==='percent'?percent:formulaUnit==='monthly_money'?monthly:money;
  const proposed=grant?.purpose===syntheticConsumersPurpose&&sections.length===2&&producerIndex===0&&consumerIndex===1&&currentTypedExactGrant(grant,grant.ownerId)?
   exactConsumerCase(sourceOwner,text.slice(out.start,out.end),consumer.owner,destination?.role??'formula.variables.value',formulaUnit??'money'):undefined;
  const candidates:readonly Output[]=grant?(proposed?[{owner:sourceOwner,wire:proposed.p.output,semantic:proposed.p.output,
   locator:proposed.p.locator,flow:proposed.p.flow,...(proposed.p.role==='money'?money:monthly)}]:[]):
   outputs.filter(x=>x.owner===sourceOwner&&keys.has(x.semantic)&&x.unit===roleType.unit&&x.role===roleType.role);
  if(candidates.length!==1)return null;
  const covered=syntax.filter(x=>x.start<cell.end&&x.end>cell.start);
  if(covered.length!==2||covered[0]!.kind!=='group_open'||covered[1]!.kind!=='group_close'||
    text.slice(covered[0]!.start,covered[0]!.end)!=='('||text.slice(covered[1]!.start,covered[1]!.end)!==')')return null;
  if(lexical.some(x=>(x.kind==='entity'||x.entityRef!==undefined)&&x.start<cell.end&&x.end>cell.start&&
    !isStrictRecognitionMoneyOutputAnnotation(x,out)))return null;
  const role=destination?.role??'formula.variables.value';
  const path=destination?[role]:['formula.variables',variable!.index,role];
  const slot=recognitionCalculatorSlot(recognitionExecutionKey(recognitionLeafSignature(consumer.owner)),'registered',path,budget,
   recognitionFormulaVariableBranch(formulaUnit))?.slot;
  if(slot?.role!==role||(!formula&&(slot.type!=='money'||slot.unit!=='RUB')))return null;
  const output=candidates[0]!,occurrence=trim(text,cell.start,cell.end);
  const link:Link=freezeRecognitionValue({binding:{producer:'t'+(producerIndex+1),consumer:'t'+(consumerIndex+1),
   output:output.wire,path:['inputs',...path],proof:{...(proposed&&grant?{authority:grant.scope,manifest:syntheticConsumersDigest}:{}),version:proposed&&grant?typedEdgeVersion(grant):formulaUnit==='monthly_money'||formulaUnit==='percent'?'same-turn-section-rate/1':'same-turn-section-money/1',sourceDigest:source.frame.sourceDigest,
    basisDigest:source.frame.basisDigest,sourceSection:producerIndex+1,sourceOutput:out,selector:part('selector'),
    ...(formula?{formulaVariable:variable!.index}:{destinationLabel:part('label')}),unit:output.unit,flow:output.flow}},
   output,destination:role,flow:destination?.flow??(formulaUnit==='months'?'duration':formulaUnit==='percent'?'percentage':formulaUnit==='monthly_money'?'monthly_rate':'once_amount'),producerIndex,consumerIndex,occurrence,outputOccurrence:out,
   ...(formulaUnit?{formulaUnit}:{})});
  issued.set(link,source);return link;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export const isIssuedRecognitionSectionLink=(link:Link,source:RecognitionExtractionSource)=>issued.get(link)===source&&isIssuedRecognitionExtractionSource(source);
export type {Link as RecognitionSectionLink,Section as RecognitionCalculatorSection};

/** Inherited surface positions remain under the parent's source digest. The caller
 * must first reopen the signed exact parent and prove its complete original DAG. */
export function inheritRecognitionSectionLink(link:Link,original:RecognitionExtractionSource,current:RecognitionExtractionSource,
 parent:RecognitionCheckpoint,parentPlanDigest:string,label?:RecognitionSectionReportLabel):Link|null{
 if(link.binding.proof.version==='synthetic-exact-output-consumer/2'||link.binding.proof.version==='staged-exact-output-consumer/1')return null;
 if(!isIssuedRecognitionSectionLink(link,original)||!isIssuedRecognitionExtractionSource(current)||
    original.frame.requestId!==parent.head||current.frame.requestId===parent.head)return null;
 const issuedChild:Link=freezeRecognitionValue({...link,binding:{...link.binding,proof:{version:link.formulaUnit==='monthly_money'||link.formulaUnit==='percent'?'current-section-rate/1':'current-section-money/1',
  sourceDigest:current.frame.sourceDigest,basisDigest:current.frame.basisDigest,parent,parentPlanDigest,...(label?{label}:{}),original:link.binding.proof}}});
 issued.set(issuedChild,current);return issuedChild;
}
