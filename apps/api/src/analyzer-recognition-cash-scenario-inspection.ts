import { dateFact } from '../../../packages/finance-core/src/model.ts';
import type { ScenarioResult } from '../../../packages/analyzer/src/scenario-calculators.ts';
import { factDisplay } from '../../../packages/analyzer/src/fact-display.ts';
import { RecognitionWorkLimit } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type { RecognitionWorkBudget } from '../../../packages/analyzer/src/next/recognition-budget.ts';
import { foldRecognitionText } from './analyzer-recognition-extraction.ts';
import { isIssuedRecognitionExtractionSource } from './analyzer-recognition-extraction-source.ts';
import type { RecognitionExtractionSource, RecognitionSourceFrame } from './analyzer-recognition-extraction-source.ts';
import { recognitionHasUnfilteredLedgerScope } from './analyzer-recognition-read-contract.ts';
import { freezeRecognitionValue, recognitionDigest, recognitionWire } from './analyzer-recognition-wire.ts';
import type { JsonObject } from './analyzer-recognition-wire.ts';

type View = 'shortage_days'|'minimum_opening';
type Span = Readonly<{role:string;start:number;end:number}>;
export type RecognitionCashInspectionSource = Readonly<{
  frame:RecognitionSourceFrame; view:View; scope:'current_manual_cash_scenario'; parts:readonly Span[];
}>;
const issued = new WeakMap<RecognitionCashInspectionSource,RecognitionExtractionSource>();
// Closed productions assemble the time selector, sign/shortage predicate and
// its scope, or the minimum-opening selector and a manual plan. Do not apply a
// substring match or remove unrecognised clauses. A contextual payment noun is
// NOT authority to inspect accounts/obligations, even if a plan is active.
const day='(?<date>в какие (?:дни|даты)|когда)';
const lack='(?<shortage>(?:(?:может|будет) )?не (?:хватить|хватать|хватит|хватает) (?:денег|средств))';
const onPayments='(?<payments>на (?:известные|заданные|указанные) платежи)';
const inPlan='(?<plan>(?:в (?:этом|указанном|заданном|введенном|ручном|предыдущем) (?:(?:кассовом )?плане|сценарии)|по (?:этому|указанному|заданному|введенному|ручному|предыдущему) (?:(?:кассовому )?плану|сценарию)))';
const planGen='(?<plan>(?:этого|указанного|заданного|введенного|ручного|предыдущего) (?:кассового плана|плана|сценария))';
const start='(?<start>на начало|в начале)';
// The account term here has no determiner or entity. It is the generic place
// to hold the reserve, not authority to read a real account. Only a source-
// bound active manual calculation may resolve it; covered payment nouns likewise
// select just the already-entered events. Real/named/bank/saved/mixed scopes
// have no production. Keep independently matched roles and their source spans.
const reserveQuestion='(?<minimum>(?:сколько(?: денег| средств)?|какую сумму) (?:нужно|надо|необходимо) (?:держать|оставить)|какой (?:минимальный )?остаток (?:нужно|необходимо) (?:держать|оставить))';
const heldAt='(?<location>на счете)';
const upcoming='(?<events>с учетом (?:ближайших|предстоящих|заданных|указанных) (?:обязательств|платежей))';
const patterns:readonly (readonly [View,RegExp])[]=[
  ['shortage_days',new RegExp(`^(?:(?<follow>а) )?${day} ${lack} ${onPayments}(?: ${inPlan})?[?.!]?$`,'du')],
  ['shortage_days',new RegExp(`^(?:(?<follow>а) )?${day} ${lack} ${inPlan}[?.!]?$`,'du')],
  ['shortage_days',new RegExp(`^(?<action>покажи(?:те)?|назови(?:те)?) (?<date>дни|даты) (?<shortage>дефицита) ${inPlan}[?.!]?$`,'du')],
  ...[`${reserveQuestion} ${heldAt},? ${upcoming}`,`${upcoming},? ${reserveQuestion} ${heldAt}`].map(parts=>
    ['minimum_opening',new RegExp(`^(?:(?<follow>а) )?${parts}[?.!]?$`,'du')] as const),
  ['minimum_opening',new RegExp(`^(?:(?<follow>а) )?(?<minimum>сколько (?:денег|средств) (?:нужно|необходимо)|какой минимальный остаток (?:нужен|необходим)|какая минимальная сумма (?:нужна|необходима)) ${start} ${planGen}[?.!]?$`,'du')],
];
function parse(text:string){
  if(typeof text!=='string'||text.length<1||text.length>320||/[^А-Яа-яЁё \t\u00a0\u202f.,?!]/u.test(text))return null;
  const {value,spans}=foldRecognitionText(text);
  for(const [view,expression] of patterns){
    const match=expression.exec(value);
    if(!match)continue;
    const parts:Span[]=[];
    for(const [role,pair] of Object.entries(match.indices!.groups!)){
      if(pair)parts.push({role,start:spans[pair[0]]!.start,end:spans[pair[1]-1]!.end});
    }
    return {view,parts};
  }
  return null;
}
/** Cheap candidate only, never a request mode, financial fact or grant. */
export function potentialRecognitionCashInspectionSource(text:string,hasManualTopic:boolean){
  const found=parse(text);
  // A new conversation or a different active subject can ask about real money.
  // A generic reserve question without a manual context is not a stale request.
  if(!hasManualTopic&&found?.parts.some(part=>part.role==='location'))return null;
  return found?.view==='shortage_days'?'cash_shortage_days':found?.view==='minimum_opening'?'cash_minimum_opening':null;
}
export function proveRecognitionCashInspectionSource(source:RecognitionExtractionSource,budget:RecognitionWorkBudget){
  if(!isIssuedRecognitionExtractionSource(source))return null;
  const {text,lexical,syntax,numbers,wordNumbers,incomplete}=source.evidence;
  if(text.length>320||syntax.length||numbers.length||wordNumbers.length||incomplete.length)return null;
  try{
    budget.tick(text.length+lexical.length);
    if(lexical.some(x=>x.quoted||x.kind==='entity'||x.entityRef!==undefined))return null;
    const match=parse(text);if(!match)return null;
    const proof:RecognitionCashInspectionSource=freezeRecognitionValue({...match,scope:'current_manual_cash_scenario',frame:source.frame});
    issued.set(proof,source);return proof;
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function isIssuedRecognitionCashInspectionSource(proof:RecognitionCashInspectionSource,source:RecognitionExtractionSource,basis:JsonObject){
  return issued.get(proof)===source&&isIssuedRecognitionExtractionSource(source)&&basis!=null&&
    recognitionHasUnfilteredLedgerScope(basis)&&basis.registryVersion===recognitionWire.registry.version&&
    basis.registryHash===recognitionWire.registryHash&&proof.frame.basisDigest===recognitionDigest(basis);
}

// Internal data, not a capability. The caller must independently verify a
// unique current native C10 parent, closed C04 Plan, native result provenance,
// current owner/scope and protected dependencies. Never rehydrate authority
// from this record or expose the projection as a scalar financial Reference.
export type RecognitionCashInspectionTarget=Readonly<{forFrame:RecognitionSourceFrame;parameters:JsonObject;calculation:JsonObject}>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&
  Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function validDay(v:unknown):v is string{
  if(typeof v!=='string'||v.length!==10||v.startsWith('0000-')||!/^\d{4}-\d{2}-\d{2}$/u.test(v))return false;
  try{dateFact({precision:'day',date:v});return true;}catch{return false;}
}
function nonnegativeMinor(v:unknown){
  if(typeof v!=='string'||v.length>16||!/^(?:0|[1-9]\d*)$(?![\s\S])/u.test(v))return null;
  const n=BigInt(v);return n<=1_000_000_000_000_000n?n:null;
}
const rubles=(minor:bigint)=>String(minor/100n)+(minor%100n?'.'+String(minor%100n).padStart(2,'0').replace(/0$/u,''):'');
const params=['calendar.initial','calendar.asOf','calendar.through','calendar.events'];
const eventFields=['calendar.events.date','calendar.events.kind','calendar.events.amount'];
const metrics=[['ending','Остаток на конец срока'],[null,'Минимальный остаток на конец дня'],['shortfall','Резерв для покрытия дефицита'],[null,'Минимальный остаток на начало плана']] as const;
const conditional='Внутридневной порядок поступлений и списаний не задан. Учтены только указанные события.';

/** A bounded consistency check over the exact manual inputs, then a projection
 * of authenticated display fields. No DB, calculators, model, date inference,
 * mutation or real account/obligation lookup. Retain declared zero-net days. */
type NativeCashDisplay=ScenarioResult & {kind:'cash_schedule'};
type CashInspectionProjection=
 | Readonly<{view:'shortage_days';shortageDays:readonly {date:string;closingMinor:string}[];text:string;calculation:NativeCashDisplay}>
 | Readonly<{view:'minimum_opening';minimumOpeningMinor:string;text:string;calculation?:NativeCashDisplay}>;
export function projectRecognitionCashInspection(proof:RecognitionCashInspectionSource,target:RecognitionCashInspectionTarget,budget:RecognitionWorkBudget):CashInspectionProjection|null{
  const source=issued.get(proof);
  if(!source||!isIssuedRecognitionExtractionSource(source)||!exact(target,['forFrame','parameters','calculation']))return null;
  const f=target.forFrame;
  if(!exact(f,['requestId','basisDigest','sourceDigest'])||f.requestId!==source.frame.requestId||f.basisDigest!==source.frame.basisDigest||f.sourceDigest!==source.frame.sourceDigest)return null;
  try{
    budget.tick();
    const p=target.parameters,c=target.calculation;
    if(!exact(p,params)||!exact(c,['version','kind','input','title','metrics','rows','days','assumptions'])||
        c.version!=='cashneuro-scenario/1'||c.kind!=='cash_schedule'||c.title!=='Календарь поступлений и платежей'||
        !Array.isArray(c.rows)||c.rows.length||!Array.isArray(c.metrics)||c.metrics.length!==4||!Array.isArray(c.days)||!Array.isArray(c.assumptions)||c.assumptions.length!==2)return null;
    const input=c.input,initial=nonnegativeMinor(p['calendar.initial']),start=p['calendar.asOf'],end=p['calendar.through'],events=p['calendar.events'];
    if(!exact(input,['kind','initialRubles','asOf','through','events'])||initial===null||!validDay(start)||!validDay(end)||start>end||
       input.kind!=='cash_schedule'||input.initialRubles!==rubles(initial)||input.asOf!==start||input.through!==end||!Array.isArray(events)||
       events.length<1||events.length>64||!Array.isArray(input.events)||input.events.length!==events.length)return null;
    const nets=new Map<string,bigint>();
    for(let i=0;i<events.length;i++){
      budget.tick();
      const a=events[i],b=input.events[i];
      if(!exact(a,eventFields)||!exact(b,['kind','date','amountRubles']))return null;
      const day=a['calendar.events.date'],kind=a['calendar.events.kind'],amount=nonnegativeMinor(a['calendar.events.amount']);
      if(!validDay(day)||day<start||day>end||(kind!=='income'&&kind!=='expense')||amount===null||
         b.kind!==kind||b.date!==day||b.amountRubles!==rubles(amount))return null;
      nets.set(day,(nets.get(day)??0n)+(kind==='income'?amount:-amount));
    }
    if(c.days.length!==nets.size)return null;
    const shortageDays:{date:string;closingMinor:string}[]=[];
    let last='',balance=initial,minimum=initial;
    for(const row of c.days){
      budget.tick();
      if(!exact(row,['date','amountMinor','closingMinor'])||typeof row.date!=='string'||row.date<=last)return null;
      const net=nets.get(row.date);if(net===undefined||row.amountMinor!==String(net))return null;
      balance+=net;last=row.date;
      if(row.closingMinor!==String(balance))return null;
      if(balance<minimum)minimum=balance;
      if(balance<0n)shortageDays.push({date:row.date,closingMinor:String(row.closingMinor)});
    }
    const minimumOpening=initial-minimum,expected=[balance,minimum,minimum<0n?-minimum:0n,minimumOpening];
    for(const [i,[id,label]] of metrics.entries()){
      budget.tick();const m=c.metrics[i];
      if(!exact(m,id?['label','value','unit','metricId']:['label','value','unit'])||m.label!==label||m.unit!=='money'||
         m.value!==String(expected[i])||(id&&m.metricId!==id))return null;
    }
    if(c.assumptions[0]!== (shortageDays[0]?'Первый дефицит на конец дня — '+shortageDays[0].date+'.':'На конец каждого указанного дня средств достаточно.')||c.assumptions[1]!==conditional)return null;
    const note='Это только введённый кассовый план, не сведения о реальных счетах или обязательствах. '+conditional;
    const nativeDisplay=()=>freezeRecognitionValue(structuredClone(target.calculation)) as unknown as NativeCashDisplay;
    if(proof.view==='minimum_opening'&&proof.parts.some(part=>part.role==='location'))return freezeRecognitionValue({
      view:proof.view,minimumOpeningMinor:String(minimumOpening),calculation:nativeDisplay(),text:
      `По введённому плану на старте нужно ${factDisplay(String(minimumOpening),'money')}, чтобы остаток на конец каждого указанного дня не был отрицательным. ${note}`});
    if(proof.view==='minimum_opening')return freezeRecognitionValue({view:proof.view,minimumOpeningMinor:String(minimumOpening),text:
      `По введённому плану минимальный остаток на начало: ${factDisplay(String(minimumOpening),'money')}. Этой начальной суммы достаточно для неотрицательного остатка на конец каждого указанного дня. ${note}`});
    const headline=shortageDays.length?'По введённому плану дефицит на конец указанных дней (остаток): '+
      shortageDays.map(d=>`${d.date}: ${factDisplay(d.closingMinor,'money')}`).join('; ')+'.':'По введённому плану на конец каждого указанного дня дефицита нет.';
    // Never use this transient copied parent presentation as a new calculation.
    return freezeRecognitionValue({view:proof.view,shortageDays,text:headline+' '+note,calculation:nativeDisplay()});
  }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
