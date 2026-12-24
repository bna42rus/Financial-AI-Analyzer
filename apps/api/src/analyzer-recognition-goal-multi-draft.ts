/** Source-founded, bounded GoalContext/C06 draft. This is not a publication
 * writer, financial calculator, model prompt or authority to access a ledger.
 * Every field has its exact occurrence and independently established roles.
 * Unknown currency, cadence or spendable-income basis are never executed. */
import {isDeepStrictEqual as same} from 'node:util';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget as Budget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {calculatorMoneyInputMaximumMinor} from '../../../packages/analyzer/src/calculators.ts';
import {recognitionHypotheticalClarificationScope} from './analyzer-recognition-calculator-binding.ts';
import {isRecognitionCatalogExpenseLabel,isRecognitionCatalogFlowCategory} from './analyzer-recognition-entity-source.ts';
import {foldRecognitionText} from './analyzer-recognition-extraction.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource as Source,RecognitionSourceFrame as Frame} from './analyzer-recognition-extraction-source.ts';
import {recognitionIssuedRubleThreshold,recognitionUnqualifiedMoneyMagnitudeAt,proposeRecognitionScalarAt} from './analyzer-recognition-literal.ts';
import {validateRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionDigest,freezeRecognitionValue} from './analyzer-recognition-wire.ts';
import type {JsonObject} from './analyzer-recognition-wire.ts';
import {isRecognitionCheckpoint,recognitionCheckpointVersion,goalNetIncomeConfirmationWindowMs} from './analyzer-recognition-read-contract.ts';

export const recognitionGoalMultiDraftVersion='cashneuro-recognition-goal-multi-parameter-source/1' as const;
export const recognitionGoalMultiEditVersion='cashneuro-recognition-goal-multi-parameter-edit-source/1' as const;
type Span=Readonly<{start:number;end:number}>;
const roles=['savings.target','savings.initialCapital','goal.purchasePrice','budget.monthlyIncome','budget.monthlyIncomeNet','budget.monthlyExpenses','savings.months','savings.annualRate'] as const;
type Role=typeof roles[number];
type MoneyRole=Exclude<Role,'savings.months'|'savings.annualRate'>;
type Stamp=Readonly<{frame:Frame;role:Span;value:Span;unit?:Span;scale?:Span;qualifiers?:readonly Span[]}>;
type Money=Readonly<{kind:'money';magnitude:string;currency:'RUB'|'unknown';minor?:string;cadence:'once'|'month'|'unknown';incomeBasis?:'net'|'gross'|'unknown';stamp:Stamp;cadenceInheritedFrom?:Stamp;cadenceFromAcceptedBudget?:Readonly<{version:'cashneuro-confirmed-expense-cadence/1';receiptDigest:string}>}>;
type Months=Readonly<{kind:'duration';months:string;stamp:Stamp}>;
type Rate=Readonly<{kind:'rate';value:string;period:'year'|'unknown'|'zero_invariant';stamp:Stamp}>;
type Field=Money|Months|Rate;
type Fields=Readonly<Partial<Record<Role,Field>>>;
export type GoalAdviceDraft=Readonly<{version:typeof recognitionGoalMultiDraftVersion;frame:Frame;purpose?:Readonly<{text:string;span:Span;frame:Frame}>;
 purchasePurpose?:Readonly<{text:string;span:Span;frame:Frame}>;
 fields:Fields;missing:readonly string[];turns:number;ratePolicy:'zero_baseline_if_absent'|'explicit_rate_required'}>;
type Scope=NonNullable<ReturnType<typeof recognitionHypotheticalClarificationScope>>;
const issued=new WeakMap<GoalAdviceDraft,Readonly<{source:Source;scope:Scope;lineage:readonly Source[]}>>();
const trim=(text:string,start:number,end:number)=>{while(start<end&&/\s/u.test(text[start]!))start++;while(end>start&&/\s/u.test(text[end-1]!))end--;return {start,end};};
const span=(start:number,end:number):Span=>({start,end});
const overlaps=(a:Span,b:Span)=>a.start<b.end&&a.end>b.start;
const cap=recognitionNativeCalculator('savings_goal')!;
const part=(source:Source,range:Span)=>source.evidence.text.slice(range.start,range.end);
const majority=(minor:string)=>{const n=BigInt(minor),whole=String(n/100n),fraction=String(n%100n).padStart(2,'0').replace(/0+$/u,'');return whole+(fraction?'.'+fraction:'');};
const isRecurring=(r:MoneyRole)=>r==='budget.monthlyIncome'||r==='budget.monthlyIncomeNet'||r==='budget.monthlyExpenses';
const income=(r:MoneyRole)=>r==='budget.monthlyIncome'||r==='budget.monthlyIncomeNet';

const inputRoles:readonly Readonly<{role:Role;labels:RegExp;monthly?:true;net?:true}>[]=[
 {role:'savings.target',labels:/^(?:цель накопления|целевая сумма|сумма цели|цель|первоначальный взнос|нужно|понадобится|сколько нужно накопить)(?=$|[\s:=])/u},
 {role:'savings.initialCapital',labels:/^(?:уже накоплено|накоплено|начальный капитал|начальная сумма|текущие накопления|имеющиеся накопления|уже есть)(?=$|[\s:=])/u},
 {role:'goal.purchasePrice',labels:/^(?:цена|стоимость)(?:\s+(?:квартиры|жилья|покупки|объекта|машины))?(?=$|[\s:=])/u},
 {role:'budget.monthlyIncomeNet',labels:/^(?:чистый ежемесячный доход|ежемесячный доход на руки|доход на руки в месяц)(?=$|[\s:=])/u,monthly:true,net:true},
 {role:'budget.monthlyIncomeNet',labels:/^(?:доход на руки|чистый доход|на руки|после налогов)(?=$|[\s:=])/u,net:true},
 {role:'budget.monthlyIncome',labels:/^(?:ежемесячный доход|месячный доход|доход в месяц|ежемесячная зарплата|зарплата в месяц)(?=$|[\s:=])/u,monthly:true},
 {role:'budget.monthlyIncome',labels:/^(?:зарплата|зп|доход|получаю)(?=$|[\s:=])/u},
 {role:'budget.monthlyExpenses',labels:/^(?:ежемесячные расходы на жизнь|расходы на жизнь в месяц|ежемесячные расходы|траты в месяц|на жизнь в месяц|бюджет на жизнь в месяц)(?=$|[\s:=])/u,monthly:true},
 {role:'budget.monthlyExpenses',labels:/^(?:расходы на жизнь|на жизнь|бюджет на жизнь)(?=$|[\s:=])/u},
 {role:'savings.months',labels:/^(?:срок накопления|горизонт накопления)(?=$|[\s:=])/u},
 {role:'savings.annualRate',labels:/^(?:ставка накоплений|доходность накоплений)(?=$|[\s:=])/u},
];
const purchaseAspiration=/^(?:хочу|планирую)\s+(?:купить|приобрести)\s+/iu;
const openIntent=/^(?:хочу|планирую|нужно|необходимо)\s+накопить(?=$|\s)/iu;
const additionalQuestion=/^(?:сколько (?:мне )?откладывать(?: в месяц)?|сколько нужно откладывать(?: в месяц)?|когда достигну цели|за какой срок накоплю)$/iu;
const unsafe=/[\p{Cf}\p{Cs}\x00-\x08\x0b-\x1f\x7f\u2028\u2029]/u;
function safe(source:Source,budget:Budget){
 const {text,syntax,incomplete,lexical}=source.evidence;
 if(text.length>4096||unsafe.test(text)||syntax.length||incomplete.length)return false;
 budget.tick(text.length+lexical.length);
 return lexical.every(l=>!l.quoted); // Every issued entity alternative must be separately discharged below.
}
/** Default categories such as salary or education also match words in a
 * hypothetical goal. They can be discharged only by an exact owned source
 * role or the display label, never by dropping an unrelated account hit. */
function ownsCatalogShadows(source:Source,fields:Fields,budget:Budget,purposes:readonly (GoalAdviceDraft['purpose']|undefined)[]=[]){
 const seen=new Set<string>();
 for(const hit of source.evidence.lexical){
  if(hit.kind!=='entity'&&hit.entityRef===undefined)continue;budget.tick();
  const id=hit.start+':'+hit.end;if(seen.has(id))return false;seen.add(id);
  const sameSpan=(p:Span)=>p.start===hit.start&&p.end===hit.end;
  if(purposes.some(p=>p&&sameSpan(p.span))&&isRecognitionCatalogExpenseLabel(source,hit,budget))continue;
  const owned=roles.some(role=>{
   const f=fields[role];if(!f||f.stamp.frame!==source.frame||hit.start<f.stamp.role.start||hit.end>f.stamp.role.end)return false;
   if(role==='budget.monthlyIncome'||role==='budget.monthlyIncomeNet')return isRecognitionCatalogFlowCategory(source,hit,budget,'income');
   if(role==='budget.monthlyExpenses')return isRecognitionCatalogFlowCategory(source,hit,budget,'expense');
   return false;
  });
  if(!owned)return false;
 }
 return true;
}
function clauses(source:Source,budget:Budget){
 const {text,lexical}=source.evidence;let start=0;const out:Span[]=[];
 for(let i=0;i<text.length;i++){
  budget.tick();const c=text[i]!;
  if(!';,.!?\n'.includes(c)||c!==';'&&c!=='\n'&&i+1!==text.length&&!/\s/u.test(text[i+1]!))continue;
  if(c==='.'&&lexical.some(x=>x.kind==='unit'&&x.start<i&&x.end===i+1))continue;
  const r=trim(text,start,i);if(r.start<r.end)out.push(r);
  else return null;
  start=i+1;if(out.length>12)return null;
 }
 const r=trim(text,start,text.length);if(r.start<r.end)out.push(r);
 return out.length&&out.length<=12?out:null;
}
function view(source:Source,whole:Span){
 const {value,spans}=foldRecognitionText(part(source,whole));
 return {value,at:(a:number,b:number)=>a>=0&&b>a&&b<=spans.length?span(whole.start+spans[a]!.start,whole.start+spans[b-1]!.end):null};
}
function readMoney(source:Source,key:MoneyRole,rhs:Span,label:Span,monthly:boolean,net:boolean,budget:Budget):Money|null{
 let body=rhs, cadence:Money['cadence']=isRecurring(key)?monthly?'month':'unknown':'once',basis:Money['incomeBasis']=income(key)?net?'net':'unknown':undefined;
 const qualifiers:Span[]=[];
 // Exact trailing qualifiers may arrive in different order. No other word
 // can fall through to a scalar; weekly, annual and daily stay unresolved.
 for(let i=0;i<2;i++){
  const raw=part(source,body);
  const match=/(?:\s+)(?<qualifier>в месяц|на руки|после налогов|до налогов|до вычета налогов)$/diu.exec(raw);
  if(!match?.indices?.groups?.qualifier)break;
  const [a,b]=match.indices.groups.qualifier,qual=span(body.start+a,body.start+b),word=foldRecognitionText(part(source,qual)).value;
  if(word==='в месяц'){
   if(!isRecurring(key)||cadence==='month'&&qualifiers.some(s=>foldRecognitionText(part(source,s)).value==='в месяц'))return null;
   cadence='month';
  }else if(!income(key)||basis==='gross'&&word!=='до налогов'&&word!=='до вычета налогов'||basis==='net'&&word.startsWith('до '))return null;
  else basis=word.startsWith('до ')?'gross':'net';
  qualifiers.push(qual);body=trim(source.evidence.text,body.start,body.start+match.index);
 }
 const typed=recognitionIssuedRubleThreshold(source,body,budget);
 if(typed){
  if(BigInt(typed.minor)>calculatorMoneyInputMaximumMinor||key==='savings.target'&&typed.minor==='0')return null;
  return {kind:'money',magnitude:majority(typed.minor),currency:'RUB',minor:typed.minor,cadence,...(basis?{incomeBasis:basis}:{}),
   stamp:{frame:source.frame,role:label,value:typed.value,unit:typed.unit,...(typed.scale?{scale:typed.scale}:{}),...(qualifiers.length?{qualifiers}:{})}};
 }
 const untyped=recognitionUnqualifiedMoneyMagnitudeAt(source,body,budget);if(!untyped||key==='savings.target'&&untyped.value==='0')return null;
 return {kind:'money',magnitude:untyped.value,currency:'unknown',cadence,...(basis?{incomeBasis:basis}:{}),
  stamp:{frame:source.frame,role:label,value:untyped.span,...(untyped.scale?{scale:untyped.scale}:{}),...(qualifiers.length?{qualifiers}:{})}};
}
function assignment(source:Source,key:Role,rhs:Span,label:Span,monthly:boolean,net:boolean,budget:Budget):[Role,Field]|null{
 if(key!=='savings.months'&&key!=='savings.annualRate'){
  const money=readMoney(source,key,rhs,label,monthly,net,budget);
  if(!money)return null;
  return [income(key)&&money.incomeBasis==='net'?'budget.monthlyIncomeNet':key,money];
 }
 let unknown:Rate|null=null;
 const literal=proposeRecognitionScalarAt(source,{frame:source.frame,executionKey:cap.key,variant:'registered',path:[key],mode:'hypothesis',
   ...(key==='savings.annualRate'?{confirmKnownSavingsAnnualRate:true as const,normalizationScope:'complete_nominal_fixed_product' as const}:{})},budget,rhs,
  key==='savings.annualRate'?rate=>{unknown={kind:'rate',value:rate.value,period:'unknown',stamp:{frame:source.frame,role:label,value:rate.spans.value,unit:rate.spans.unit}};}:undefined);
 if(key==='savings.annualRate'&&unknown)return [key,unknown];
 if(literal.status!=='scalar_proposal'||typeof literal.normalizedValue!=='string')return null;
 const stamp={frame:source.frame,role:label,value:literal.spans.value,unit:literal.spans.unit};
 if(key==='savings.months')return literal.sourceUnit==='month'&&Number(literal.normalizedValue)>=1&&Number(literal.normalizedValue)<=600?[key,{kind:'duration',months:literal.normalizedValue,stamp}]:null;
 return literal.sourceUnit==='percent_per_year'?[key,{kind:'rate',value:literal.normalizedValue,period:'year',stamp}]:
  literal.sourceUnit==='percent'&&literal.normalizedValue==='0'&&literal.normalization==='explicit_zero_fixed_savings_goal_rate_invariant'?[key,{kind:'rate',value:'0',period:'zero_invariant',stamp}]:null;
}
function readAssignments(source:Source,ranges:readonly Span[],budget:Budget,fields:Partial<Record<Role,Field>>,opening:boolean){
 for(const r of ranges){
  const read=view(source,r);
  if(opening&&additionalQuestion.test(read.value))continue;
  if(/^[ \t\r\n\u00a0\u202f]*[?!]/u.test(source.evidence.text.slice(r.end)))return false;
  const options=inputRoles.flatMap(desc=>{const m=desc.labels.exec(read.value);return m?[{desc,length:m[0].length}]:[];}).sort((a,b)=>b.length-a.length);
  if(!options.length||options[0]!.length===options[1]?.length)return false;
  const {desc,length}=options[0]!,delim=/^(?:\s*[:=]\s*|\s+)/u.exec(read.value.slice(length));
  if(!delim)return false;
  const label=read.at(0,length),rhs=read.at(length+delim[0].length,read.value.length);
  if(!label||!rhs)return false;
  const field=assignment(source,desc.role,rhs,label,desc.monthly===true,desc.net===true,budget);
  if(!field||fields[field[0]])return false;
  fields[field[0]]=field[1];
 }
 return true;
}
function missing(fields:Fields){
 const out:string[]=[];
 for(const role of ['savings.target','savings.initialCapital','budget.monthlyIncomeNet','budget.monthlyExpenses'] as const){
  const f=fields[role];
  if(!f){out.push(role);continue;}
  if(f.kind!=='money')return null;
  if(f.currency==='unknown')out.push(role+':currency');
  if(f.cadence==='unknown')out.push(role+':cadence');
 }
 const rate=fields['savings.annualRate'];if(rate?.kind==='rate'&&rate.period==='unknown')out.push('savings.annualRate:period');
 return out;
}
function finalize(frame:Frame,fields:Fields,turns:number,purpose:GoalAdviceDraft['purpose'],purchasePurpose:GoalAdviceDraft['purchasePurpose'],state:Readonly<{source:Source;scope:Scope;lineage:readonly Source[]}>) {
 const absent=missing(fields);if(!absent)return null;
 const draft:GoalAdviceDraft=freezeRecognitionValue({version:recognitionGoalMultiDraftVersion,frame,fields,turns,...(purpose?{purpose}:{}),...(purchasePurpose?{purchasePurpose}:{}),
  missing:absent,ratePolicy:fields['savings.annualRate']?'explicit_rate_required':'zero_baseline_if_absent'});
 issued.set(draft,state);return draft;
}
const plainPurpose=(source:Source,p:Span)=>/^[\p{L}][\p{L}\p{M} -]{0,80}$/u.test(part(source,p))&&
 !/(?:^|\s)(?:не|или|либо|и|без|за|под)(?:\s|$)/iu.test(part(source,p))&&
 !source.evidence.lexical.some(l=>overlaps(l,p)&&['action','marker','unit','condition','comparison'].includes(l.kind));
/** Prove the whole opening and preserve optional purpose as a display label
 * only. It never supplies a price, a bank rate, a currency or a category. */
export function proveRecognitionGoalAdviceDraft(source:Source,basis:JsonObject,budget:Budget){
 const scope=recognitionHypotheticalClarificationScope(basis);
 if(!scope||basis.certificate!==recognitionDigest(null)||basis.checkpointHead!==null||basis.checkpointMac!==null||basis.clarificationTargetDigest!==undefined||
  basis.clarificationProtocol!==undefined||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis))return null;
 try{
  if(!safe(source,budget))return null;
  const ranges=clauses(source,budget);if(!ranges)return null;
  let offset=0,purchasePurpose:GoalAdviceDraft['purchasePurpose'];
  const aspiration=view(source,ranges[0]!),wish=purchaseAspiration.exec(aspiration.value);
  if(wish){
   const p=aspiration.at(wish[0].length,aspiration.value.length);if(!p||ranges.length<2||!plainPurpose(source,p))return null;
   purchasePurpose={text:part(source,p),span:p,frame:source.frame};offset=1;
  }
  const first=ranges[offset]!,head=view(source,first),intent=openIntent.exec(head.value);
  if(!intent)return null;
  const label=head.at(0,intent[0].length)!;
  let rhs=trim(source.evidence.text,label.end,first.end),purpose:GoalAdviceDraft['purpose'];
  if(/^на\s+/iu.test(part(source,rhs))){
   const prefix=/^на\s+/iu.exec(part(source,rhs))!;
   const start=rhs.start+prefix[0].length;
   const numbers=[...source.evidence.numbers,...source.evidence.wordNumbers].filter(n=>n.start>=start&&n.end<=rhs.end).sort((a,b)=>a.start-b.start);
   const p=trim(source.evidence.text,start,numbers[0]?.start??rhs.end),text=part(source,p);
   // No goal-name whitelist. Any exact plain noun phrase is just a label.
   // Additional action/relations/numbers cannot disappear into the label.
   if(!plainPurpose(source,p))return null;
   purpose={text,span:p,frame:source.frame};rhs=trim(source.evidence.text,p.end,rhs.end);
  }
  const fields:Partial<Record<Role,Field>>={};
  if(rhs.start<rhs.end){
   const f=readMoney(source,'savings.target',rhs,label,false,false,budget);if(!f)return null;fields['savings.target']=f;
  }
  if(!readAssignments(source,ranges.slice(offset+1),budget,fields,true)||(!fields['budget.monthlyIncome']&&!fields['budget.monthlyIncomeNet']&&!fields['budget.monthlyExpenses'])||
    !fields['savings.target']&&!purpose||!ownsCatalogShadows(source,fields,budget,[purpose,purchasePurpose]))return null;
  return finalize(source.frame,fields,1,purpose,purchasePurpose,{source,scope,lineage:[source]});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
const compatible=(old:Field,next:Field)=>{
 if(old.kind==='duration'||next.kind==='duration')return false;
 if(old.kind==='rate'||next.kind==='rate')return old.kind==='rate'&&next.kind==='rate'&&old.period==='unknown'&&next.period==='year'&&old.value===next.value;
 return old.magnitude===next.magnitude&&
  (old.currency==='unknown'||old.currency===next.currency)&&(old.cadence==='unknown'||old.cadence===next.cadence)&&
  (old.incomeBasis===undefined||old.incomeBasis==='unknown'||old.incomeBasis===next.incomeBasis)&&
  (old.currency!==next.currency||old.cadence!==next.cadence||old.incomeBasis!==next.incomeBasis);
};
/** Apply a whole source reply atomically: any conflict rejects the complete
 * patch. Source-only private capability is not a durable C10 authorization. */
export function proposeRecognitionGoalAdviceReply(draft:GoalAdviceDraft,source:Source,basis:JsonObject,budget:Budget){
 const prior=issued.get(draft),next=recognitionHypotheticalClarificationScope(basis);
 if(!prior||!next||!prior.lineage.every(isIssuedRecognitionExtractionSource)||!isIssuedRecognitionExtractionSource(source)||
  prior.lineage.some(old=>old.frame.requestId===source.frame.requestId)||!draft.missing.length||draft.turns>=8||source.frame.requestId===draft.frame.requestId||source.frame.basisDigest!==recognitionDigest(basis)||
  !same(prior.scope.stable,next.stable)||next.asOf<prior.scope.asOf||Date.parse(next.asOf)-Date.parse(prior.scope.asOf)>=goalNetIncomeConfirmationWindowMs||
  basis.clarificationProtocol!==recognitionGoalMultiDraftVersion||basis.clarificationTargetDigest!==recognitionDigest(draft)||
  basis.checkpointHead!==draft.frame.requestId||!isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac}))return null;
 try{
  if(!safe(source,budget))return null;
  const ranges=clauses(source,budget),patch:Partial<Record<Role,Field>>={};
  if(!ranges||!readAssignments(source,ranges,budget,patch,false)||!Object.keys(patch).length||!ownsCatalogShadows(source,patch,budget))return null;
  const fields={...draft.fields};
  for(const key of roles){
   const update=patch[key];if(!update)continue;
   if(fields[key]&&!compatible(fields[key]!,update))return null;
   fields[key]=update;
  }
  const pending=missing(fields);
  if(!pending)return null; // Every accepted field was new or strictly more precise; an unrelated duplicate cannot advance.
  return finalize(source.frame,fields,draft.turns+1,draft.purpose,draft.purchasePurpose,{source,scope:next,lineage:[...prior.lineage,source]});
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
// Distinct source protocol: a completed declared budget may be edited only
// by explicitly owned roles, never by reopening a historical gap or using an
// amount from a display result. A new optional horizon/rate can be supplied;
// replacing a confirmed value requires a discourse correction marker.
const correctionMarker=/^(?:(?<now>теперь)|(?<replace>измени|исправь|замени|установи|обнови))\s+/u;
const editRoles:readonly Role[]=['savings.target','savings.initialCapital','budget.monthlyIncomeNet','budget.monthlyExpenses','savings.months','savings.annualRate'];
export const potentialRecognitionGoalAdviceEdit=(text:string)=>{
 if(text.length>4096)return false;
 const folded=foldRecognitionText(text).value,marker=correctionMarker.exec(folded),rest=marker?folded.slice(marker[0].length):folded;
 return inputRoles.some(x=>x.labels.test(rest));
};
export function proposeRecognitionGoalAdviceEdit(draft:GoalAdviceDraft,source:Source,basis:JsonObject,budget:Budget){
 const prior=issued.get(draft),next=recognitionHypotheticalClarificationScope(basis);
 if(!prior||!next||!prior.lineage.every(isIssuedRecognitionExtractionSource)||!isIssuedRecognitionExtractionSource(source)||
  prior.lineage.some(old=>old.frame.requestId===source.frame.requestId)||draft.missing.length||draft.turns>=8||source.frame.basisDigest!==recognitionDigest(basis)||
  !same(prior.scope.stable,next.stable)||next.asOf<prior.scope.asOf||basis.clarificationProtocol!==recognitionGoalMultiEditVersion||
  basis.clarificationTargetDigest!==recognitionDigest(draft)||basis.checkpointHead!==draft.frame.requestId||
  !isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac}))return null;
 const patch=goalEditLiteralPatch(draft,source,budget);if(!patch)return null;
 return finalize(source.frame,{...draft.fields,...patch},draft.turns+1,draft.purpose,draft.purchasePurpose,{source,scope:next,lineage:[...prior.lineage,source]});
}
/** Literal projection only: no route, C09, C10 or reference authority. Both
 * the old standalone editor and the new confirmed-goal bridge call this one
 * grammar; the optional receipt can establish MONTH cadence only, never
 * amount, currency, rate, goal, or an authored numeric span. */
function goalEditLiteralPatch(draft:GoalAdviceDraft,source:Source,budget:Budget,acceptedReceiptDigest?:string){
 try{
  if(!safe(source,budget))return null;
  const ranges=clauses(source,budget);if(!ranges)return null;
  const patch:Partial<Record<Role,Field>>={};let packetEdit=false;
  for(const [i,r] of ranges.entries()){
   const read=view(source,r),marker=correctionMarker.exec(read.value),offset=marker?.[0].length??0;
   if(i===0&&marker)packetEdit=true;
   // An interrogative is not a command to change the current hypothetical premises.
   if(/^[ \t\r\n\u00a0\u202f]*[?!]/u.test(source.evidence.text.slice(r.end)))return null;
   const options=inputRoles.flatMap(desc=>{const m=desc.labels.exec(read.value.slice(offset));return m?[{desc,length:m[0].length}]:[];}).sort((a,b)=>b.length-a.length);
   if(!options.length||options[0]!.length===options[1]?.length)return null;
   const {desc,length}=options[0]!,end=offset+length;
   const delim=(marker?.groups?.replace?/^(?:\s+на\s+|\s*[:=]\s*|\s+)/u:/^(?:\s*[:=]\s*|\s+)/u).exec(read.value.slice(end));
   if(!delim)return null;
   const label=read.at(offset,end),rhs=read.at(end+delim[0].length,read.value.length);if(!label||!rhs)return null;
   const assigned=assignment(source,desc.role,rhs,label,desc.monthly===true,desc.net===true,budget);
   if(!assigned)return null;
   const [key,authored]=assigned,old=draft.fields[key];
   const confirmedLiving=key==='budget.monthlyExpenses'&&!!acceptedReceiptDigest&&!old;
   if(!editRoles.includes(key)||patch[key]||(old||confirmedLiving)&&!marker&&!packetEdit||!old&&!confirmedLiving&&key!=='savings.months'&&key!=='savings.annualRate')return null;
   let changed=authored;
   if(authored.kind==='money'){
    if(key==='budget.monthlyIncomeNet'&&authored.incomeBasis!=='net')return null;
    // The correction identifies an existing monthly field, not a new income
    // stream. An omitted cadence may retain that exact field's explicit
    // cadence and original source stamp, never another fact's currency/rate.
    if(authored.cadence==='unknown'&&old?.kind==='money'&&old.cadence==='month')
     changed=old.cadenceFromAcceptedBudget?{...authored,cadence:'month',cadenceFromAcceptedBudget:old.cadenceFromAcceptedBudget}:
      {...authored,cadence:'month',cadenceInheritedFrom:old.cadenceInheritedFrom??old.stamp};
    else if(authored.cadence==='unknown'&&confirmedLiving&&acceptedReceiptDigest)
     changed={...authored,cadence:'month',cadenceFromAcceptedBudget:{version:'cashneuro-confirmed-expense-cadence/1',receiptDigest:acceptedReceiptDigest}};
   }
   patch[key]=changed;
  }
  if(!Object.keys(patch).length||!ownsCatalogShadows(source,patch,budget))return null;
  return freezeRecognitionValue(patch);
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
/** Inert analysis of a possible edit, even with synthetic arguments. It
 * deliberately does not mint a GoalAdviceDraft. Only the authenticated C10
 * bridge can establish that this immediately preceding confirmation exists. */
export function inspectConfirmedGoalEditLiterals(draft:GoalAdviceDraft,source:Source,receiptDigest:string,assumedMinor:string,budget:Budget){
 const prior=issued.get(draft);
 if(!prior||!prior.lineage.every(isIssuedRecognitionExtractionSource)||!isIssuedRecognitionExtractionSource(source)||
  prior.lineage.some(old=>old.frame.requestId===source.frame.requestId)||draft.turns+3>8||! /^(?:[a-f0-9]{64})$/u.test(receiptDigest)||
  ! /^(?:[1-9]\d{0,30})$/u.test(assumedMinor)||draft.fields['budget.monthlyExpenses'])return null;
 const patch=goalEditLiteralPatch(draft,source,budget,receiptDigest);if(!patch)return null;
 const fields={...draft.fields,...patch},replaced=Object.hasOwn(patch,'budget.monthlyExpenses'),absent=missing(fields);if(!absent)return null;
 const remaining=absent.filter(f=>replaced||f!=='budget.monthlyExpenses');
 const scenario=remaining.length?null:scenarioForGoalFields({fields,missing:absent},budget,replaced?undefined:assumedMinor);if(!remaining.length&&!scenario)return null;
 return freezeRecognitionValue({fieldPatch:patch,fields,replacesConfirmedExpense:replaced,remaining,scenario,
  monthlyExpenseBasis:replaced?'authored_replacement':'unchanged_confirmed_assumption'});
}
export const isIssuedRecognitionGoalAdviceDraft=(draft:GoalAdviceDraft,source:Source)=>{const a=issued.get(draft);return a?.source===source&&a.lineage.every(isIssuedRecognitionExtractionSource);};
/** Only an independently reopened current signed goal may become the subject
 * of a specifically requested new diagnostic. This is source authority, not
 * permission to read operations or consume a historical budget candidate. */
export function recognitionGoalAdviceCurrentSubject(draft:GoalAdviceDraft,basis:JsonObject){
 const prior=issued.get(draft),next=recognitionHypotheticalClarificationScope(basis);
 return !!prior&&!!next&&prior.lineage.every(isIssuedRecognitionExtractionSource)&&same(prior.scope.stable,next.stable)&&
  next.asOf>=prior.scope.asOf&&(!draft.missing.length||Date.parse(next.asOf)-Date.parse(prior.scope.asOf)<goalNetIncomeConfirmationWindowMs)&&
  basis.checkpointHead===draft.frame.requestId&&isRecognitionCheckpoint({version:recognitionCheckpointVersion,head:basis.checkpointHead,mac:basis.checkpointMac});
}
export const potentialRecognitionGoalAdviceOpening=(text:string)=>text.length<=4096&&(openIntent.test(foldRecognitionText(text).value)||purchaseAspiration.test(foldRecognitionText(text).value));
/** Deterministic C06 question shape for a prospective writer, not a published
 * question nor an independently authenticated continuation. */
export function recognitionGoalAdviceQuestion(draft:GoalAdviceDraft){
 const state=issued.get(draft);if(!state||!state.lineage.every(isIssuedRecognitionExtractionSource)||!draft.missing.length)return null;
 const lines:string[]=[];
 const question=(field:Role,label:string,example:string)=>{
  if(!draft.missing.some(x=>x===field||x.startsWith(field+':')))return;
  const f=draft.fields[field];
  const amount=f?.kind==='money'?f.magnitude.replace('.',','):example;
  const recurring=field==='budget.monthlyIncomeNet'||field==='budget.monthlyExpenses';
  lines.push('«'+label+': '+amount+' рублей'+(recurring?' в месяц':'')+'».');
 };
 question('savings.target','Цель','100000');question('savings.initialCapital','Уже накоплено','0');
 question('budget.monthlyIncomeNet','Доход на руки','100000');question('budget.monthlyExpenses','Расходы на жизнь в месяц','50000');
 const rate=draft.fields['savings.annualRate'];if(rate?.kind==='rate'&&rate.period==='unknown')lines.push('«Ставка накоплений: '+rate.value.replace('.',',')+'% годовых», если исходная ставка годовая.');
 if(!lines.length)return null;
 return freezeRecognitionValue({code:'ANALYZER_GOAL_MULTI_FIELDS_REQUIRED',text:'Для расчёта цели уточните недостающие условия. Суммы в примерах замените своими, если они ещё не были названы. Можно ответить одним сообщением:\n'+lines.join('\n')});
}

/** No Plan or authority to execute. The only possible ready candidates are
 * exact authored budget differences and the documented 0%-return baseline. */
export function recognitionGoalAdviceScenarioSource(draft:GoalAdviceDraft,budget:Budget){
 return scenarioForLiving(draft,budget);
}
/** Pure conditional projection: NOT a read grant, confirmation, synthetic
 * numeric utterance, or permission to replace a source-authored expense.
 * Callers issuing C10 must independently open a signed diagnostic and prove
 * the user's complete explicit confirmation. No display text is parsed. */
export function recognitionGoalAdviceLivingAssumption(draft:GoalAdviceDraft,minor:string,budget:Budget){
 if(typeof minor!=='string'||! /^(?:[1-9]\d{0,30})$/u.test(minor)||draft.fields['budget.monthlyExpenses'])return null;
 return scenarioForLiving(draft,budget,minor);
}
function scenarioForLiving(draft:GoalAdviceDraft,budget:Budget,assumedLiving?:string){
 const state=issued.get(draft);
 if(!state||!state.lineage.every(isIssuedRecognitionExtractionSource))return null;
 return scenarioForGoalFields(draft,budget,assumedLiving);
}
function scenarioForGoalFields(draft:Pick<GoalAdviceDraft,'fields'|'missing'>,budget:Budget,assumedLiving?:string){
 if(assumedLiving===undefined?!!draft.missing.length:draft.missing.some(f=>f!=='budget.monthlyExpenses'))return null;
 const exact=(role:Role)=>{const fact=draft.fields[role];return fact?.kind==='money'&&fact.currency==='RUB'&&typeof fact.minor==='string'?BigInt(fact.minor):null;};
 const target=exact('savings.target'),initial=exact('savings.initialCapital'),net=exact('budget.monthlyIncomeNet'),living=assumedLiving===undefined?exact('budget.monthlyExpenses'):BigInt(assumedLiving);
 const netFact=draft.fields['budget.monthlyIncomeNet'],livingFact=draft.fields['budget.monthlyExpenses'];
 if(netFact?.kind!=='money'||netFact.cadence!=='month'||netFact.incomeBasis!=='net'||assumedLiving===undefined&&(livingFact?.kind!=='money'||livingFact.cadence!=='month'))return null;
 if(target===null||target<=0n||initial===null||net===null||living===null)return null;
 const available=net-living,rate=draft.fields['savings.annualRate'],horizon=draft.fields['savings.months'];
 if(rate&&!(rate.kind==='rate'&&rate.period!=='unknown'))return null;
 if(initial>=target)return freezeRecognitionValue({status:'goal_already_met_source' as const,availableMonthlyMinor:String(available)});
 if(available<=0n)return freezeRecognitionValue({status:'budget_deficit_source' as const,availableMonthlyMinor:String(available)});
 const annual=rate?.kind==='rate'?rate.value:'0';
 const owner=horizon?.kind==='duration'?'savings_goal':'goal_term',cap=recognitionNativeCalculator(owner)!;
 const parameters={'savings.target':String(target),'savings.initialCapital':String(initial),'savings.annualRate':annual,
    ...(horizon?.kind==='duration'?{'savings.months':horizon.months}:{'savings.monthlyAddition':String(available)})};
 try{validateRecognitionStandaloneCalculatorInput(cap.key,cap.variant,parameters,budget);}catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
 return freezeRecognitionValue({status:'conditional_goal_source' as const,availableMonthlyMinor:String(available),
  rateBasis:rate?rate.period==='zero_invariant'?'explicit_zero_invariant':'stated_annual':'zero_return_baseline',parameters,
  // Explicitly a scenario of the declared budget, not an actual bank balance.
  policy:'declared_income_minus_declared_living_costs' as const});
}
