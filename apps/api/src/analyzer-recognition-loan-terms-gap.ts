/** C04/C06 fixed hypothetical loan. Source proof only: the owning C10
 * publication transaction must authenticate the active signed parent again.
 * This module is not a request route, financial action or production writer. */
import {isDeepStrictEqual} from 'node:util';
import {calculatorRateBasisPoints,parseCalculatorInput} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionHypotheticalClarificationScope,proveRecognitionLoanTermsDraftSource} from './analyzer-recognition-calculator-binding.ts';
import type {RecognitionLoanTermsDraftSource} from './analyzer-recognition-calculator-binding.ts';
import {recognitionCalculatorSlot} from './analyzer-recognition-calculators.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {recognitionNativeCalculators} from './analyzer-recognition-native-calculators.ts';
import {freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue} from './analyzer-recognition-wire.ts';

import {loanGapInformationBranch,loanGapInformationText} from './analyzer-recognition-loan-terms-information.ts';
import {loanTermsGapVersion} from './analyzer-recognition-read-contract.ts';
export {loanTermsGapVersion};
export const loanTermsResolutionVersion='cashneuro-recognition-loan-terms-resolution/1' as const;
export const loanPaymentEnumerationPolicy='loan_payment_enumeration/1' as const;
const navigation=['cashInspectionView','loanScheduleView','plannedObligationView','savingsTargetEdit','sectionChainEdit',
 'purchaseAmountAdapter','expenseLoanFixture'] as const;
const loan=recognitionNativeCalculators.find(c=>c.owner==='loan')!;
const deposit=recognitionNativeCalculators.find(c=>c.owner==='deposit')!;
const roles=['loan.principal','loan.annualRate','loan.months'] as const;
type Role=typeof roles[number];
const optional='loan.payment' as const;
type Field=Role|typeof optional;
type Payment='annuity'|'differentiated';
type Budget=RecognitionWorkBudget;
type Span=Readonly<{start:number;end:number}>;
type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Atom=Coverage['claims'][number]['atom'];
type Obligation=Coverage['obligations'][number];
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;
type SlotAddress=Readonly<{path:readonly [string];unit:'RUB'|'percent_per_year'|'month';descriptorDigest:string}>;
const layouts={loan:{key:loan.key,roles},deposit:{key:deposit.key,roles:['deposit.annualRate','deposit.months'] as const}};

/** Common pinned scalar-address codec, usable by a future new deposit
 * writer too. It does not reinterpret or change the old stored deposit /1. */
export function recognitionFixedProductGapSlots(owner:'loan'|'deposit',paths:readonly string[],budget:Budget):readonly SlotAddress[]|null {
 const layout=layouts[owner];
 if(!layout||!paths.length||paths.length>layout.roles.length||
    !isDeepStrictEqual(paths,layout.roles.filter(key=>paths.includes(key))))return null;
 const result:SlotAddress[]=[];
 for(const role of paths){
  const destination=recognitionCalculatorSlot(layout.key,'registered',[role],budget)?.slot;
  const unit=role.endsWith('.annualRate')?'percent_per_year':role.endsWith('.months')?'month':'RUB';
  const type=unit==='percent_per_year'?'percentage':unit==='month'?'integer':'money';
  if(!destination||destination.role!==role||destination.type!==type||destination.unit!==unit||
    (unit==='percent_per_year'&&destination.cadence!=='year'))return null;
  result.push({path:[role],unit,descriptorDigest:recognitionDigest(destination)});
 }
 return freezeRecognitionValue(result);
}

export type RecognitionLoanTermsGap=RecognitionLoanTermsDraftSource&Readonly<{
 version:typeof loanTermsGapVersion;owner:'loan';executionKey:string;variant:'registered';missing:readonly SlotAddress[];
}>;
export type RecognitionLoanTermsResolution=Readonly<{
 version:typeof loanTermsResolutionVersion;frame:RecognitionSourceFrame;parent:RecognitionSourceFrame;
 targetDigest:string;terms:Readonly<Record<Role,string>>;
 payment:Readonly<{kind:'explicit';value:Payment}>|
   Readonly<{kind:'registered_policy';policy:typeof loanPaymentEnumerationPolicy;values:readonly ['annuity','differentiated']}>;
 obligations:readonly Obligation[];inherited:readonly Obligation[];
}>;
const gaps=new WeakMap<RecognitionLoanTermsGap,RecognitionExtractionSource>();
const resolutions=new WeakMap<RecognitionLoanTermsResolution,Readonly<{source:RecognitionExtractionSource;parent:RecognitionExtractionSource}>>();
const sha=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{64}$(?![\s\S])/u.test(x);
const record=(x:unknown):x is JsonObject=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x:object,ks:readonly string[])=>Reflect.ownKeys(x).length===ks.length&&
 ks.every(k=>{const d=Object.getOwnPropertyDescriptor(x,k);return !!d&&d.enumerable&&'value' in d;});
const payment=(value:unknown):value is Payment=>value==='annuity'||value==='differentiated';
const isRole=(value:unknown):value is Role=>roles.some(r=>r===value);
const isField=(value:unknown):value is Field=>isRole(value)||value===optional;
const missingOf=(params:JsonObject)=>roles.filter(key=>!Object.hasOwn(params,key));
const unresolved=(reason:string)=>({status:'unresolved' as const,reason});
const incompatible=(reason:string)=>({status:'invalid_reply' as const,reason});
const scope=(basis:JsonObject)=>navigation.some(key=>Object.hasOwn(basis,key))?null:recognitionHypotheticalClarificationScope(basis);
function validTerm(role:Role,value:JsonValue,budget:Budget){
 const dec=recognitionCalculatorSlot(loan.key,'registered',[role],budget)?.decode(value);
 if(role==='loan.principal')return typeof dec==='string'&&dec!=='0'&&typeof value==='string'&&/^[1-9][0-9]*$/u.test(value);
 if(role==='loan.annualRate')return typeof dec==='string'&&calculatorRateBasisPoints(dec)>=0n;
 return typeof dec==='number'&&Number.isInteger(dec)&&dec>=1&&dec<=600;
}
function validAtom(field:Field,atom:JsonObject,value:JsonValue){
 const base={branch:'calculator',owner:'loan',polarity:'positive',scope:'hypothetical',kind:'parameter',
  path:['parameters',field],role:field,normalized:value};
 if(field==='loan.principal')return isDeepStrictEqual(atom,{...base,unit:'RUB'});
 if(field===optional)return isDeepStrictEqual(atom,{...base,unit:null});
 if(field==='loan.months')return isDeepStrictEqual(atom,{...base,unit:'month'})||
  (atom.normalization==='whole_year_term_to_months'||atom.normalization==='exact_decimal_year_term_to_months_v1')&&
  isDeepStrictEqual(atom,{...base,unit:'year',normalization:atom.normalization});
 return isDeepStrictEqual(atom,{...base,unit:'percent_per_year'})||value==='0'&&
  isDeepStrictEqual(atom,{...base,unit:'percent',normalization:'explicit_zero_fixed_loan_rate_invariant'});
}

/** Structural validation of pinned content, not authority to resume a chat.
 * Source digest, parent MAC and actual owner/scope remain C10 responsibilities. */
export function matchesRecognitionLoanTermsGapShape(raw:unknown,budget:Budget,length:number):raw is RecognitionLoanTermsGap{
 if(!record(raw)||!fields(raw,['frame','owner','version','executionKey','variant','draft','obligations','missing'])||
    raw.version!==loanTermsGapVersion||raw.owner!=='loan'||raw.variant!=='registered'||raw.executionKey!==loan.key||
    !Number.isSafeInteger(length)||length<1||length>16384||!record(raw.frame)||
    !fields(raw.frame,['requestId','basisDigest','sourceDigest'])||
    typeof raw.frame.requestId!=='string'||!raw.frame.requestId||!sha(raw.frame.basisDigest)||!sha(raw.frame.sourceDigest)||
    !record(raw.draft)||!fields(raw.draft,['action','subject','operation','parameters'])||
    !isDeepStrictEqual({action:raw.draft.action,subject:raw.draft.subject,operation:raw.draft.operation},loan.surface)||
    !record(raw.draft.parameters))return false;
 try{
  const parameters=raw.draft.parameters, known=Object.keys(parameters);
  if(!known.some(isRole)||!fields(parameters,known)||known.some(key=>!isField(key))||
    known.some(key=>isRole(key)?!validTerm(key,parameters[key]!,budget):!payment(parameters[key])))return false;
  const addresses=recognitionFixedProductGapSlots('loan',missingOf(parameters),budget);
  if(!addresses||!isDeepStrictEqual(raw.missing,addresses)||!Array.isArray(raw.obligations)||
     raw.obligations.length!==3+2*known.length)return false;
  const base={branch:'calculator',owner:'loan',polarity:'positive',scope:'hypothetical'};
  const outstanding=new Map<string,(a:JsonObject)=>boolean>([
    ['calculator:intent',a=>['arithmetic_calculation','complete_hypothetical_product'].includes(String(a.role))&&
      isDeepStrictEqual(a,{...base,kind:'intent',path:['action'],normalized:loan.surface.action,role:a.role,unit:null})],
    ['calculator:subject',a=>isDeepStrictEqual(a,{...base,kind:'subject',path:['subject'],normalized:loan.surface.subject,role:'typed_subject',unit:null})],
    ['calculator:operation',a=>isDeepStrictEqual(a,{...base,kind:'operation',path:['operation'],normalized:loan.surface.operation,role:'registry_operation',unit:null})],
  ]);
  for(const key of known)if(isField(key))for(const token of ['role','value'])
     outstanding.set('calculator:'+key+':'+token,a=>validAtom(key,a,parameters[key]!));
  const occurrences=new Map<string,JsonObject>();
  for(const o of raw.obligations){
   budget.tick();
   if(!record(o)||!fields(o,['id','atom','start','end'])||typeof o.id!=='string'||typeof o.start!=='number'||
      typeof o.end!=='number'||!Number.isSafeInteger(o.start)||!Number.isSafeInteger(o.end)||
      o.start<0||o.start>=o.end||o.end>length||!record(o.atom)||!outstanding.get(o.id)?.(o.atom))return false;
   occurrences.set(o.id,o.atom);outstanding.delete(o.id);
  }
  return !outstanding.size&&known.every(key=>isDeepStrictEqual(occurrences.get('calculator:'+key+':role'),
    occurrences.get('calculator:'+key+':value')));
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return false;throw error;}
}

export function proveRecognitionLoanTermsGap(source:RecognitionExtractionSource,basis:JsonObject,budget:Budget){
 if(!isIssuedRecognitionExtractionSource(source)||!scope(basis)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.checkpointHead!==null||basis.checkpointMac!==null||Object.hasOwn(basis,'clarificationTargetDigest')||
    Object.hasOwn(basis,'clarificationProtocol'))return unresolved('unavailable_loan_terms_scope');
 const sparse=proveRecognitionLoanTermsDraftSource(source,basis,budget);
 if(!sparse)return unresolved('unproved_loan_terms');
 try{
  const missing=recognitionFixedProductGapSlots('loan',missingOf(sparse.draft.parameters as JsonObject),budget);
  if(!missing)return unresolved('unproved_loan_terms');
  const gap:RecognitionLoanTermsGap=freezeRecognitionValue({...sparse,version:loanTermsGapVersion,owner:'loan',
    variant:'registered',executionKey:loan.key,missing});
  if(!matchesRecognitionLoanTermsGapShape(gap,budget,source.evidence.text.length))return unresolved('unproved_loan_terms');
  gaps.set(gap,source);
  return {status:'loan_terms_gap' as const,gap};
 }catch(error){if(error instanceof RecognitionWorkLimit)return unresolved('work_limit');throw error;}
}

export const isIssuedRecognitionLoanTermsGap=(gap:RecognitionLoanTermsGap,source:RecognitionExtractionSource)=>
 gaps.get(gap)===source&&isIssuedRecognitionExtractionSource(source);
export function isIssuedRecognitionLoanTermsResolution(result:RecognitionLoanTermsResolution,source:RecognitionExtractionSource,original?:RecognitionExtractionSource){
 const witness=resolutions.get(result);
 return witness?.source===source&&(original===undefined||witness.parent===original)&&
  isIssuedRecognitionExtractionSource(source)&&isIssuedRecognitionExtractionSource(witness.parent);
}

/** For C10 only after authorizing a restored signed original and issuing its
 * exact original source/basis under the current locks. A serialized gap
 * itself is not a capability; re-derive and require exact typed equality. */
export function reissueRecognitionLoanTermsGapSource(stored:unknown,original:RecognitionExtractionSource,basis:JsonObject,budget:Budget){
 const proof=proveRecognitionLoanTermsGap(original,basis,budget);
 return proof.status==='loan_terms_gap'&&isDeepStrictEqual(stored,proof.gap)?proof.gap:null;
}

type DraftPatch=Readonly<{key:Field;value:string;unit:string|null;normalization?:Atom['normalization'];
 role:Span;valueSpan:Span;correction?:Span}>;
const space=/[ \t\r\n\u00a0\u202f]/u;
const trim=(text:string,start:number,end:number)=>{while(start<end&&space.test(text[start]!))start++;while(end>start&&space.test(text[end-1]!))end--;return {start,end};};
const fold=(s:string)=>s.toLocaleLowerCase('ru').replaceAll('ё','е');
const digit=(x:string|undefined)=>x!==undefined&&/^[0-9]$/u.test(x);
function clauses(source:RecognitionExtractionSource,budget:Budget):Span[]{
 const {text,lexical}=source.evidence;
 let start=0,end=text.length;
 while(end>0&&space.test(text[end-1]!)){budget.tick();end--;}
 if(text[end-1]==='?')return [];
 if(text[end-1]==='!'||text[end-1]==='.'&&!lexical.some(x=>{budget.tick();return x.kind==='unit'&&x.end===end;}))end--;
 const parts:Span[]=[];
 for(let i=0;i<end;i++){
  budget.tick();
  if(text[i]===';'||text[i]==='\n'||text[i]===','&&!(digit(text[i-1])&&digit(text[i+1]))){
   parts.push(trim(text,start,i));start=i+1;if(parts.length>=4)return [];
  }
 }
 parts.push(trim(text,start,end));
 return parts.every(p=>p.end>p.start)?parts:[];
}
const explicitEdit=/^(?:измени|исправь|поменяй|замени)(?=[ \t\u00a0\u202f])/iu;
function patch(source:RecognitionExtractionSource,part:Span,known:JsonObject,budget:Budget):
  DraftPatch|'explicit_currency_required'|'incompatible' {
 const {text,lexical,numbers}=source.evidence;
 const edit=explicitEdit.exec(text.slice(part.start,part.end));
 const correction=edit?{start:part.start,end:part.start+edit[0].length}:undefined;
 const start=trim(text,correction?.end??part.start,part.end).start;
 // Maximal explicit label: a shorter loan alias cannot crop an explicit different product.
 const labels=lexical.filter(l=>{budget.tick();return l.kind==='parameter'&&!l.quoted&&l.start===start&&l.end<part.end;});
 const last=Math.max(start,...labels.map(l=>l.end));
 const matches=new Set(labels.filter(l=>l.end===last&&isField(l.key)).map(l=>l.key as Field));
 const declared=matches.size===1?[...matches][0]:undefined;
 if(last>start&&!declared||correction&&(!declared||!Object.hasOwn(known,declared)))return 'incompatible';
 const roleSpan=declared?{start,end:last}:undefined;
 let rhs=trim(text,roleSpan?.end??start,part.end);
 if(roleSpan){
  if(text[rhs.start]===':')rhs=trim(text,rhs.start+1,rhs.end);
  else if(correction&&/^на(?=[ \t\u00a0\u202f])/iu.test(text.slice(rhs.start,rhs.end)))rhs=trim(text,rhs.start+2,rhs.end);
  else if(rhs.start===roleSpan.end)return 'incompatible';
 }
 const targets:readonly Field[]=declared?[declared]:[...missingOf(known),...(Object.hasOwn(known,optional)?[]:[optional])];
 const choices:DraftPatch[]=[];
 for(const key of targets){
  if(key===optional){
   const enums=lexical.filter(l=>{budget.tick();return l.kind==='enum'&&l.start===rhs.start&&l.end===rhs.end&&
    l.key.startsWith(optional+'.')&&(l.key!==optional+'.annuity'||/^ан+уит/iu.test(text.slice(rhs.start,rhs.end)));});
   if(enums.length===1){const value=enums[0]!.key.slice(optional.length+1);
    if(payment(value))choices.push({key,value,unit:null,role:roleSpan??rhs,valueSpan:rhs,...(correction?{correction}:{})});}
   continue;
  }
  const exact=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:loan.key,variant:'registered',path:[key],
   mode:'hypothesis',allowAbbreviatedMoneyScale:true,normalizationScope:'complete_nominal_fixed_product'},budget,rhs);
  if(exact.status==='scalar_proposal'&&typeof exact.normalizedValue==='string'&&validTerm(key,exact.normalizedValue,budget))
   choices.push({key,value:exact.normalizedValue,unit:exact.sourceUnit,role:roleSpan??exact.spans.unit,valueSpan:rhs,
    ...(exact.normalization?{normalization:exact.normalization}:{}),...(correction?{correction}:{})});
 }
 if(choices.length===1)return choices[0]!;
 if(!choices.length&&!correction&&targets.includes('loan.principal')){
  // Refusal only: not a currency/scale normalizer. Preserve no value.
  const n=numbers.filter(x=>x.start===rhs.start&&x.end<=rhs.end&&x.alternatives.length===1&&
    x.alternatives[0]?.kind==='decimal'&&!x.wordNumberSpan);
  if(n.length===1&&/^\s*(?:[kк]|тыс\.?|млн\.?)?\s*$/iu.test(text.slice(n[0]!.end,rhs.end))&&
    !/^[+−-]/u.test(n[0]!.raw))return 'explicit_currency_required';
 }
 return 'incompatible';
}

/** C10 must first authenticate the active historical envelope and recheck
 * it under lock before use and again at publication. The proposed result's
 * in-process witness only certifies this source proof, never a grant. */
export function proposeRecognitionLoanTermsGapReply(gap:RecognitionLoanTermsGap,originalLength:number,originalBasis:JsonObject,
 source:RecognitionExtractionSource,basis:JsonObject,budget:Budget){
 try{
  const parent=gaps.get(gap),prior=scope(originalBasis),current=scope(basis);
  if(!parent||!isIssuedRecognitionExtractionSource(parent)||parent.evidence.text.length!==originalLength||
     !prior||!current||current.asOf<prior.asOf||!isDeepStrictEqual(prior.stable,current.stable)||
     !isIssuedRecognitionExtractionSource(source)||gap.frame.requestId===source.frame.requestId||
     gap.frame.basisDigest!==recognitionDigest(originalBasis)||source.frame.basisDigest!==recognitionDigest(basis)||
     basis.checkpointHead!==gap.frame.requestId||!sha(basis.checkpointMac)||
     basis.clarificationProtocol!==loanTermsGapVersion||basis.clarificationTargetDigest!==recognitionDigest(gap)||
     !matchesRecognitionLoanTermsGapShape(gap,budget,originalLength))return incompatible('unavailable_parent');
  const {text,lexical,syntax}=source.evidence;
  const branch=loanGapInformationBranch(gap.missing);
  if(branch&&!source.evidence.numbers.length&&!lexical.some(l=>l.kind==='entity')&&loanGapInformationText(text,branch))
   return {status:'gap_information' as const,branch};
  if(syntax.length||lexical.some(l=>l.kind==='entity'))return incompatible('ambiguous_reply');
  const known=gap.draft.parameters as JsonObject, parts=clauses(source,budget);
  if(!parts.length)return incompatible('unproved_reply');
  const values=new Map<Field,DraftPatch>();
  let currency=false;
  for(const part of parts){
   const next=patch(source,part,known,budget);
   if(next==='explicit_currency_required'){if(currency||values.has('loan.principal'))return incompatible('duplicate_field');currency=true;continue;}
   if(next==='incompatible'||values.has(next.key)||currency&&next.key==='loan.principal')return incompatible('unproved_reply');
   if(Object.hasOwn(known,next.key)&&known[next.key]!==next.value&&!next.correction)return incompatible('unproved_replacement');
   values.set(next.key,next);
  }
  if(currency)return {status:'clarification_required' as const,reason:'explicit_currency_required',path:['loan.principal'] as const};
  const merged={...known,...Object.fromEntries([...values].map(([key,v])=>[key,v.value]))};
  const missing=missingOf(merged);
  if(missing.length)return {status:'clarification_required' as const,reason:'remaining_material_fields',missing};
  const terms:Record<Role,string>={'loan.principal':String(merged['loan.principal']),'loan.annualRate':String(merged['loan.annualRate']),
   'loan.months':String(merged['loan.months'])};
  const chosenPayment=merged[optional];
  const paymentChoice=payment(chosenPayment)?{kind:'explicit' as const,value:chosenPayment}:
   {kind:'registered_policy' as const,policy:loanPaymentEnumerationPolicy,values:['annuity','differentiated'] as const};
  const modelInput={kind:'loan',principalRubles:recognitionCalculatorSlot(loan.key,'registered',['loan.principal'],budget)!.decode(terms['loan.principal']),
   annualRatePercent:terms['loan.annualRate'],months:Number(terms['loan.months'])};
  for(const mode of paymentChoice.kind==='explicit'?[paymentChoice.value]:paymentChoice.values)parseCalculatorInput({...modelInput,payment:mode});
  const inherited=gap.obligations.filter(o=>!values.has(o.atom.role as Field)),obligations:Obligation[]=[];
  for(const [key,v] of values){
   const base={branch:'calculator',owner:'loan',polarity:'positive' as const,scope:'hypothetical'};
   const atom:Atom={...base,kind:'parameter',path:['parameters',key],normalized:v.value,role:key,unit:v.unit,
    ...(v.normalization?{normalization:v.normalization}:{})};
   obligations.push({id:'reply:'+key+':role',atom,...v.role},{id:'reply:'+key+':value',atom,...v.valueSpan});
   if(v.correction)obligations.push({id:'reply:'+key+':replace',
    atom:{...base,kind:'condition',path:['parameters',key],normalized:v.value,role:'explicit_slot_replacement',unit:v.unit},...v.correction});
  }
  const covered=compareRecognitionCoverage({original:text,obligations,
   claims:[...inherited.map(o=>({occurrence:o.id,atom:o.atom})),...obligations.map(o=>({occurrence:o.id,atom:o.atom,sourceObligations:[o.id]}))],
   origins:inherited.map(o=>({kind:'authorized_context',occurrence:o.id,atom:o.atom})),issues:[],hard,
   grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget);
  if(covered.proof!=='true')return incompatible('unproved_reply');
  const result:RecognitionLoanTermsResolution=freezeRecognitionValue({version:loanTermsResolutionVersion,frame:source.frame,
   parent:gap.frame,targetDigest:recognitionDigest(gap),terms,payment:paymentChoice,obligations,inherited});
  resolutions.set(result,{source,parent});return {status:'completion_proposed' as const,result};
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return incompatible('unproved_reply');throw error;}
}

export function recognitionLoanTermsGapPrompt(gap:RecognitionLoanTermsGap){
 const labels:Record<string,string>={'loan.principal':'сумма кредита в рублях','loan.annualRate':'годовая ставка','loan.months':'срок кредита'};
 return {code:'ANALYZER_LOAN_TERMS_REQUIRED',text:'Для расчёта нужны: '+gap.missing.map(x=>labels[x.path[0]]).join(', ')+'.'};
}
