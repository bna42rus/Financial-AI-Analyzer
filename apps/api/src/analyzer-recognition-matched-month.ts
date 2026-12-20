import {isDeepStrictEqual as same} from 'node:util';
import {profileCalendar} from '../../../packages/analyzer/src/assistant-plan.ts';
import {matchedCivilMonthPeriods} from '../../../packages/analyzer/src/civil-day-window.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {literalReadFilter} from '../../../packages/analyzer/src/next/read-filters.ts';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {readCapability,registryVersion,type Query} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {percentageChange} from '../../../packages/finance-core/src/overview.ts';
import {recognitionExecutionDescriptors,recognitionExecutionKey,recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import type {RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {proveRecognitionDailyCalendarDays} from './analyzer-recognition-ledger-daily.ts';
import {readRecognitionLedgerComparisonPeriod} from './analyzer-recognition-ledger-binding.ts';
import {explicitRelativeCivilCalendar,explicitRelativeCivilLocator,explicitRelativeCivilPolicy,explicitRelativeCivilRoot,
 explicitRelativeCivilRangeDays,readExplicitRelativeCivilInput,type ExplicitRelativeCivilGrain,type ExplicitRelativeCivilInput}
 from './analyzer-recognition-explicit-relative-period.ts';
import {isIssuedRecognitionQuarterHead,type NextRecognitionStaged} from './analyzer-next-store.ts';
import type {QuarterRecipe} from './analyzer-recognition-quarter-coverage.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {isRecognitionLedgerBank,recognitionHasUnfilteredLedgerScope,recognitionLedgerBankLabel,type RecognitionLedgerBank} from './analyzer-recognition-read-contract.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,recognitionWire,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

export const matchedMonthId='matched-civil-months',matchedMonthLocator='ledger.matched_civil_months/1';
export const matchedMonthSignature={action:'compute',subject:'report',operation:'sum'} as const;
export const matchedMonthKey=recognitionExecutionKey(matchedMonthSignature);
const comparison='analysis.comparison',comparisonPeriod='analysis.comparisonPeriod',metricKey='analysis.metric';
const registry=recognitionWire.registry.canonicalFamilies as {ledger?:{slots?:Record<string,{type?:string;values?:string[]}>}}|undefined;
const registered=recognitionResultKey==='result.display'&&recognitionExecutionDescriptors().some(d=>recognitionExecutionKey(d.signature)===matchedMonthKey&&d.owner==='ledger'&&d.adapter==='ledger')&&
 registry?.ledger?.slots?.[comparison]?.values?.includes('custom')===true&&registry.ledger.slots[comparisonPeriod]?.type==='period';
type Range=Readonly<{from:string;through:string}>;
type Period=Readonly<{start:string;end:string}>;
type Calendar=Readonly<{today:string;days:number;current:Range;base:Range}>;
type ExplicitCalendar=Calendar&Readonly<{baseDays:number}>;
type Policy='inclusive'|'completed';
type Metric='expenses'|'income';
type Span=Readonly<{start:number;end:number}>;
type Input=Readonly<{metric:Metric;policy:Policy;bankId?:RecognitionLedgerBank;all:boolean;
 spans:Readonly<{action:Span;metric:Span;current:Span;base:Span;scope?:Span}>}>;
type Frame=RecognitionExtractionSource['frame'];
type Obligation=Parameters<typeof import('./analyzer-recognition-coverage.ts').compareRecognitionCoverage>[0]['obligations'][number];
type CivilComparisonProof=Readonly<{status:'proven';frame:Frame;node:VerifiedRecognitionNode;
 expectedTask:JsonObject;semantic:RecognitionSemantic;obligations:readonly Obligation[];query:Query}>;
export type MatchedMonthProof=CivilComparisonProof&Readonly<{mode:'matched_civil_months';input:Input;calendar:Calendar}>;
export type ExplicitRelativePeriodProof=CivilComparisonProof&Readonly<{mode:'explicit_closed_relative_periods';
 input:ExplicitRelativeCivilInput&Readonly<{bankId?:never}>;calendar:ExplicitCalendar}>;
export type CertifiedCivilComparisonProof=MatchedMonthProof|ExplicitRelativePeriodProof;
type Guide=Readonly<{status:'guide';reason:'open_day'|'month_start'|'unknown_prior_scope';frame:Frame}>;
const owned=new WeakMap<CertifiedCivilComparisonProof|Guide,{source:RecognitionExtractionSource;parent?:QuarterRecipe}>();
const day=86_400_000;
const h='[ \\t\\u00a0\\u202f]';
const current='(?:(?:этот|текущий)'+h+'+неполный'+h+'+месяц|(?:заверш[её]нные|полные прошедшие|прошедшие полные)'+h+
 '+дни'+h+'+(?:этого|текущего)'+h+'+месяца)';
const comparisonText='таким'+h+'+же'+h+'+(?:числом|количеством)'+h+'+дней'+h+'+(?:прошлого|предыдущего)'+h+'+месяца';
const grammar=new RegExp('^'+h+'*(?<op>сравни(?:те)?|сопоставь(?:те)?)'+h+'+(?<metric>расходы|траты|доходы)'+h+'+за'+h+
 '+(?<current>'+current+')'+h+'+с'+h+'+(?<base>'+comparisonText+')(?:'+h+'*[;,]?'+h+'+(?<scope>(?:только'+h+'+)?по'+h+
 '+(?<target>[\\p{L}\\p{M}\\p{Pd}]+(?:'+h+'+[\\p{L}\\p{M}\\p{Pd}]+){0,3})))?'+h+'*[.!?]?'+h+'*$','diu');
export const potentialRecognitionMatchedMonth=(text:string)=>text.length<=512&&/^(?:[ \t\u00a0\u202f]*)(?:сравни|сопоставь)/iu.test(text)&&
 /(?:неполный|заверш[её]нные|прошедшие)/iu.test(text)&&/(?:прошлого|предыдущего)/iu.test(text);

export function readMatchedMonthInput(text:string,source?:RecognitionExtractionSource):Input|null{
 if(!potentialRecognitionMatchedMonth(text)||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 const match=grammar.exec(text),v=match?.groups,ix=match?.indices?.groups;
 if(!v||!ix?.op||!ix.metric||!ix.current||!ix.base)return null;
 const span=([start,end]:[number,number])=>({start,end});
 const clean=(x:string)=>x.toLocaleLowerCase('ru').replace(/[ \t\u00a0\u202f]+/gu,' ').replaceAll('ё','е');
 const target=v.target&&clean(v.target),all=target==='всем счетам'||target==='всем известным счетам';
 if(all&&v.scope&&clean(v.scope).startsWith('только'))return null;
 const bank=target&&!all?literalReadFilter('bank',v.target!)?.bankId:undefined;
 if(target&&!all&&!isRecognitionLedgerBank(bank))return null;
 const metric:Metric=clean(v.metric!)==='доходы'?'income':'expenses';
 if(source){
  const {lexical,syntax,incomplete}=source.evidence;
  if(syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||
   !lexical.some(x=>x.kind==='metric'&&x.key===metric&&x.start===ix.metric![0]&&x.end===ix.metric![1]))return null;
 }
 return freezeRecognitionValue({metric,policy:clean(v.current!).includes('неполный')?'inclusive':'completed',
  ...(isRecognitionLedgerBank(bank)?{bankId:bank}:{}),all,
  spans:{action:span(ix.op),metric:span(ix.metric),current:span(ix.current),base:span(ix.base),...(ix.scope?{scope:span(ix.scope)}:{})}});
}
const isObject=(v:unknown):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const iso=(date:number)=>new Date(date).toISOString().slice(0,10);
export const halfOpenMatchedMonthRange=(r:Range):Period=>({start:r.from,end:iso(Date.parse(r.through)+day)});
/** Crossing from one operand into the other must never look like harmless
 * membership in the union. Compare a separate membership bit per window. */
export function sameMatchedMonthOperandDay(periods:readonly Period[],sourceDay:string,profileDay:string){
 return periods.every(({start,end})=>(sourceDay>=start&&sourceDay<end)===(profileDay>=start&&profileDay<end));
}

export const matchedMonthWindows=(calendar:Calendar,bankId?:RecognitionLedgerBank)=>[calendar.current,calendar.base]
 .map(r=>({...r,...(bankId?{bankId}:{})}));
export function deriveMatchedMonthCalendar(basis:JsonObject,policy:Policy):Calendar|null{
 if(typeof basis.asOf!=='string'||typeof basis.timezone!=='string')return null;
 const date=new Date(basis.asOf);
 if(!Number.isFinite(date.getTime())||date.toISOString()!==basis.asOf)return null;
 try{
  const {currentDate:today}=profileCalendar(date,basis.timezone),paired=matchedCivilMonthPeriods(today,policy);
  return paired&&{today,...paired};
 }catch{return null;}
}
function nodeFor(value:Pick<Input,'metric'|'bankId'>,calendar:Calendar,id:string=matchedMonthId):VerifiedRecognitionNode{
 const period={field:'period',op:'eq',value:halfOpenMatchedMonthRange(calendar.current)};
 const rows=value.bankId?{and:[period,{field:'bank',op:'eq',value:value.bankId}]}:period;
 return {id,...matchedMonthSignature,visible:true,proof:'true',conditions:{rows},
  parameters:{[metricKey]:value.metric,[comparison]:'custom',[comparisonPeriod]:halfOpenMatchedMonthRange(calendar.base)},
  requestedOutputs:[recognitionResultKey]};
}
function matchedQuery(input:Pick<Input,'metric'|'bankId'>,calendar:Calendar):Query{
 return readCapability.parse({name:'query_finances',metric:input.metric,grouping:'none',comparison:'custom',
  filter:{...calendar.current,...(input.bankId?{bankId:input.bankId}:{})},options:{comparisonPeriod:calendar.base}});
}
function hasCurrentScope(basis:JsonObject,input:Input,currentUnscopedParent:boolean){
 return basis.checkpointHead===null&&basis.checkpointMac===null||input.all||!!input.bankId||currentUnscopedParent;
}
export function bindRecognitionMatchedMonth(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget,
 parent?:QuarterRecipe|null){
 if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !recognitionHasUnfilteredLedgerScope(basis)||basis.registryVersion!==recognitionWire.registry.version||basis.registryHash!==recognitionWire.registryHash)return null;
 try{
  budget.tick(source.evidence.text.length+source.evidence.lexical.length);
  const input=readMatchedMonthInput(source.evidence.text,source);
  if(!input)return null;
  const calendar=deriveMatchedMonthCalendar(basis,input.policy);
  const guide=(reason:Guide['reason'])=>{
   const value:Guide=freezeRecognitionValue({status:'guide',reason,frame:source.frame});
   owned.set(value,{source});return value;
  };
  const inherited=!!parent&&isIssuedRecognitionQuarterHead(parent,source.frame)&&Object.keys(parent.scope).length===0;
  if(!hasCurrentScope(basis,input,inherited))return guide('unknown_prior_scope');
  if(!calendar)return input.policy==='completed'&&deriveMatchedMonthCalendar(basis,'inclusive')?.today.endsWith('-01')?guide('month_start'):null;
  if(calendar.current.through>=calendar.today)return guide('open_day');
  for(const window of [calendar.current,calendar.base]){
   if(proveRecognitionDailyCalendarDays(halfOpenMatchedMonthRange(window),basis.timezone as string,budget)!==calendar.days)return null;
  }
  const node=nodeFor(input,calendar),task={...matchedMonthSignature,conditions:node.conditions,parameters:node.parameters};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
  if(!same(task,semantic.tasks[0]))return null;
  const src=(id:string,span:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
   ({id,...span,atom:{branch:matchedMonthId,owner:'ledger',kind,path,normalized:v,role:id,unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
  const obligations=[
   src('matched_read',input.spans.action,'intent',['action'],'compute'),
   src('metric',input.spans.metric,'parameter',['parameters',metricKey],input.metric),
   src('current_window',input.spans.current,'condition',['conditions','rows'],node.conditions!.rows!),
   src('equal_previous_window',input.spans.base,'parameter',['parameters',comparisonPeriod],node.parameters![comparisonPeriod]!),
   src('paired_period',input.spans.base,'parameter',['parameters',comparison],'custom'),
   ...(input.spans.scope?[src('explicit_scope',input.spans.scope,'condition',['conditions','rows'],node.conditions!.rows!)]:[]),
  ];
  const proof:MatchedMonthProof=freezeRecognitionValue({status:'proven',mode:'matched_civil_months',frame:source.frame,node,
   semantic,expectedTask:semantic.tasks[0]!,obligations,input,calendar,query:matchedQuery(input,calendar)});
  owned.set(proof,{source,...(inherited&&!input.all&&!input.bankId?{parent:parent!}:{})});return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
/** Only a fresh explicit TEST request can enter this proof from HTTP. A
 * naked tuple of dates is never an issued proof or a competing window read. */
export function bindRecognitionExplicitRelativePeriod(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!registered||!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  !hasExplicitRelativeCivilBasis(basis)||basis.registryVersion!==recognitionWire.registry.version||
  basis.registryHash!==recognitionWire.registryHash)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 try{
  budget.tick(text.length+lexical.length);
  if(syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  const input=readExplicitRelativeCivilInput(text);
  if(!input||!lexical.some(x=>x.kind==='metric'&&x.key===input.metric&&
    x.start===input.spans.metric.start&&x.end===input.spans.metric.end))return null;
  const calendar=explicitRelativeCivilCalendar(input,basis.asOf as string,basis.timezone as string);
  if(!calendar)return null;
  for(const [role,period,days] of [['target',calendar.current,calendar.days],['base',calendar.base,calendar.baseDays]] as const){
   const span=input.spans[role],window=halfOpenMatchedMonthRange(period);
   const existing=readRecognitionLedgerComparisonPeriod(source,basis,{id:'relative-period-'+role,...span},budget);
   if(existing.status!=='proved_period'||!same(existing.period,window)||
    proveRecognitionDailyCalendarDays(window,basis.timezone as string,budget)!==days)return null;
  }
  const id=explicitRelativeCivilRoot,node=nodeFor(input,calendar,id);
  const task={...matchedMonthSignature,conditions:node.conditions,parameters:node.parameters};
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[task]}));
  if(!same(task,semantic.tasks[0]))return null;
  const obligation=(name:string,span:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
   ({id:id+':'+name,...span,atom:{branch:id,owner:'ledger',kind,path,normalized:v,role:name,unit:null,
     polarity:'positive',scope:'known_workspace_accounts'}});
  const proof:ExplicitRelativePeriodProof=freezeRecognitionValue({status:'proven',mode:'explicit_closed_relative_periods',
   frame:source.frame,node,semantic,expectedTask:semantic.tasks[0]!,input,calendar,query:matchedQuery(input,calendar),obligations:[
    obligation('relative_change_request',input.spans.action,'intent',['action'],'compute'),
    obligation('metric',input.spans.metric,'parameter',['parameters',metricKey],input.metric),
    obligation('target_window',input.spans.target,'condition',['conditions','rows'],node.conditions!.rows!),
    obligation('base_denominator_window',input.spans.base,'parameter',['parameters',comparisonPeriod],node.parameters![comparisonPeriod]!),
    obligation('explicit_target_relative_to_base',input.spans.operator,'parameter',['parameters',comparison],'custom'),
   ]});
  owned.set(proof,{source});return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
export function hasExplicitRelativeCivilBasis(basis:JsonObject){
 return recognitionHasUnfilteredLedgerScope(basis)&&basis.checkpointHead===null&&basis.checkpointMac===null&&
  typeof basis.timezone==='string'&&typeof basis.asOf==='string'&&Object.keys(basis).every(k=>
   !k.startsWith('clarification')&&!k.startsWith('ownedChoice')&&
   !['cashInspectionView','loanScheduleView','depositExplanationView','depositEdit','plannedObligationView','loanTermsVersion',
     'sectionChainEdit','sectionChainRestore','savingsTargetEdit','expenseLoanFixture','purchaseAmountAdapter','expenseCategoryAdapter',
     'recurringHistoryAdapter'].includes(k));
}
export function isIssuedRecognitionCertifiedCivilComparison(proof:CertifiedCivilComparisonProof|Guide,source:RecognitionExtractionSource){
 const grant=owned.get(proof);
 return grant?.source===source&&proof.frame===source.frame&&isIssuedRecognitionExtractionSource(source)&&
  (!grant.parent||isIssuedRecognitionQuarterHead(grant.parent,source.frame));
}
export const isIssuedRecognitionMatchedMonth=isIssuedRecognitionCertifiedCivilComparison;
export function recognitionMatchedMonthGuide(proof:Guide){
 if(proof.reason==='unknown_prior_scope')return 'Уточните область сравнения: по всем счетам или по конкретному банку. Я не меняю область предыдущего отчёта молча.';
 if(proof.reason==='month_start')return 'В этом месяце ещё нет завершённых календарных дней, которые можно сравнить.';
 return 'Сегодняшний день ещё не завершён, поэтому сравнение за одинаковое число дней с учётом сегодня не подтверждено. Можно отдельно сравнить только завершённые дни этого и прошлого месяца.';
}

type Execution=NextRecognitionStaged['execution'];
const minor=(x:unknown):x is string=>typeof x==='string'&&/^(?:0|-?[1-9][0-9]{0,80})$/u.test(x);
function payload(raw:unknown,expected:Query){
 if(!isObject(raw)||Object.keys(raw).length!==3||!same(raw.query,expected)||!isObject(raw.analysis))return null;
 const a=raw.analysis;
 const base={...expected.filter,...expected.options?.comparisonPeriod};
 if(!same(raw.comparisonFilter,base)||a.version!=='cashneuro-analysis/1'||a.statistic!=='sum'||a.unit!=='money'||
    !minor(a.value)||a.sum!==a.value||typeof a.count!=='number'||!Number.isSafeInteger(a.count)||a.count<0||
    !isObject(a.comparison)||!minor(a.comparison.previousValue))return null;
 const previous=a.comparison.previousValue;
 const analysis:Required<Pick<Answer,'analysis'>>['analysis']={
  version:'cashneuro-analysis/1',statistic:'sum',unit:'money',value:a.value,sum:a.value,count:a.count,
  mean:null,median:null,minimum:null,maximum:null,notes:[],
  comparison:{previousValue:previous,difference:String(BigInt(a.value)-BigInt(previous)),percentageChange:percentageChange(a.value,previous)},
 };
 return same(a,analysis)?{query:expected,analysis}:null;
}
export function hasExplicitRelativeCivilExecution(execution:Execution){
 return !!execution?.outputs.some(row=>row.id===explicitRelativeCivilRoot||row.outputs.some(({fact})=>
  fact.quality!=='unavailable'&&fact.provenance.locator===explicitRelativeCivilLocator));
}
export function isRecognitionCertifiedCivilComparisonExecution(execution:Execution){
 return hasExplicitRelativeCivilExecution(execution)||!!execution?.outputs.some(row=>row.id===matchedMonthId);
}
export function isRecognitionMatchedMonthExecution(execution:Execution){
 return !!execution?.outputs.some(row=>row.id===matchedMonthId);
}
function inclusivePeriod(raw:unknown):Range|null{
 if(!isObject(raw)||Object.keys(raw).length!==2||typeof raw.start!=='string'||typeof raw.end!=='string'||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(raw.start)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(raw.end))return null;
 const end=Date.parse(raw.end);
 if(!Number.isFinite(end)||iso(end)!==raw.end)return null;
 const period={from:raw.start,through:iso(end-day)};
 return explicitRelativeCivilRangeDays(period)?period:null;
}
export function certifiedCivilComparisonBody(execution:Execution,basis?:JsonObject,text?:string){
 const root=execution?.outputs.length===1?execution.outputs[0]:undefined,out=root?.outputs.length===1?root.outputs[0]:undefined;
 const fact=out?.fact,explicit=root?.id===explicitRelativeCivilRoot;
 if(!root||(!explicit&&root.id!==matchedMonthId)||out?.key!==recognitionResultKey||!fact)return null;
 const parsed=text===undefined?undefined:explicit?readExplicitRelativeCivilInput(text):readMatchedMonthInput(text);
 if(parsed===null||explicit&&basis&&!hasExplicitRelativeCivilBasis(basis))return null;
 if(root.status==='unavailable'&&execution?.status==='unavailable'&&fact.quality==='unavailable'&&
    fact.reason===(explicit?'ledger_explicit_relative_windows_unverified':'ledger_matched_scope_unverified')){
  if(explicit&&basis&&text!==undefined&&(!parsed||!('target' in parsed)||
   !explicitRelativeCivilCalendar(parsed,basis.asOf as string,basis.timezone as string)))return null;
  return {kind:'unavailable' as const,explicit};
 }
 const locator=explicit?explicitRelativeCivilLocator:matchedMonthLocator;
 if(root.status!=='ok'||execution?.status!=='ok'||fact.quality!=='exact'||fact.type!=='display_result'||fact.role!=='display'||fact.referenceEligible||
  fact.provenance.owner!=='ledger'||fact.provenance.locator!==locator||fact.provenance.source!=='workspace_ledger'||
  fact.provenance.unit!=='RUB'||fact.provenance.stepId!==root.id||fact.producer!==root.id)return null;
 const p=fact.provenance,bankId=p.bankId,policy=p.policy,metric=p.metric,asOf=p.asOf,timezone=p.timezone;
 if((bankId!==undefined&&!isRecognitionLedgerBank(bankId))||(metric!=='expenses'&&metric!=='income')||
    typeof asOf!=='string'||typeof timezone!=='string'||
    (basis&&(asOf!==basis.asOf||timezone!==basis.timezone||p.basisDigest!==recognitionDigest(basis))))return null;
 if(explicit){
  const grain=p.grain as ExplicitRelativeCivilGrain;
  if(bankId!==undefined||policy!==explicitRelativeCivilPolicy||!Array.isArray(p.periods)||p.periods.length!==2)return null;
  const target=inclusivePeriod(p.periods[0]),base=inclusivePeriod(p.periods[1]);
  if(!target||!base||parsed&&(!('target' in parsed)||parsed.metric!==metric||parsed.grain!==grain||!same(parsed.target,target)||!same(parsed.base,base)))return null;
  const calendar=explicitRelativeCivilCalendar({target,base,grain},asOf,timezone);
  const value=calendar&&payload(fact.value,matchedQuery({metric},calendar));
  return value&&calendar&&{kind:'exact' as const,explicit:true as const,value,calendar,bankId:undefined,
   windows:matchedMonthWindows(calendar)};
 }
 if((policy!=='inclusive'&&policy!=='completed')||parsed&&(!('policy' in parsed)||parsed.metric!==metric||parsed.bankId!==bankId||parsed.policy!==policy))return null;
 const calendar=deriveMatchedMonthCalendar({asOf,timezone},policy);
 if(!calendar||calendar.current.through>=calendar.today||!same(p.periods,[halfOpenMatchedMonthRange(calendar.current),halfOpenMatchedMonthRange(calendar.base)]))return null;
 const value=payload(fact.value,matchedQuery({metric,bankId},calendar));
 return value&&{kind:'exact' as const,explicit:false as const,value,calendar,bankId,windows:matchedMonthWindows(calendar,bankId)};
}
/** Additional C10 custody for the opt-in recipe. It uses the same already
 * issued comparison window type but cannot borrow a producer, signed raw
 * scope or plan from another comparison or from an optional model route. */
export function verifiesExplicitRelativeCivilStaging(staged:NextRecognitionStaged,basis:JsonObject,text:string){
 const input=readExplicitRelativeCivilInput(text),execution=staged.execution;
 if(!input||!hasExplicitRelativeCivilBasis(basis)||!execution||!staged.planDigest||
  execution.metrics.invocations!==1||execution.metrics.materializations!==0||execution.nodeStates.length!==1||
  !same(execution.nodeStates[0],[explicitRelativeCivilRoot,execution.status])||staged.outcomes.length!==1)return false;
 const calendar=explicitRelativeCivilCalendar(input,basis.asOf as string,basis.timezone as string),branch=staged.outcomes[0];
 const root=execution.outputs[0],fact=root?.outputs[0]?.fact;
 if(!calendar||!branch||branch.status!=='semantic_ready'||!same(branch.nodes,[nodeFor(input,calendar,explicitRelativeCivilRoot)])||
  branch.pendingClarification!==undefined||branch.output!==undefined||!fact)return false;
 if(fact.quality==='unavailable')return execution.status==='unavailable';
 const p=fact.provenance;
 return execution.status==='ok'&&fact.quality==='exact'&&fact.output===recognitionResultKey&&
  fact.basisDigest===p.basisDigest&&p.basisDigest===recognitionDigest(basis)&&p.planDigest===staged.planDigest&&
  p.registryHash===recognitionWire.registryHash&&p.dataRevision===basis.dataRevision&&p.accessRevision===basis.accessRevision;
}
export const matchedMonthExecutionBody=certifiedCivilComparisonBody;
export function recognitionCertifiedCivilComparisonAnswer(execution:Execution,basis?:JsonObject,text?:string):Answer|null{
 const view=certifiedCivilComparisonBody(execution,basis,text);
 if(!view)return null;
 if(view.kind==='unavailable')return {registryVersion,mode:'unavailable',
  text:view.explicit?'Процент изменения не рассчитан: полнота выписок для обоих сопоставляемых периодов не подтверждена.':
   'Не могу надёжно сравнить эти периоды: для одинаковых дней обоих месяцев не подтверждено сопоставимое покрытие выписками.'};
 const {value:{query,analysis},calendar,bankId}=view,c=analysis.comparison!;
 if(view.explicit){
  const pc=c.percentageChange;
  if(pc===undefined)return null;
  const rate=pc===null?'Процент изменения не определён: база не положительна.':
   'Относительное изменение: '+(pc==='0.00'?'':pc.startsWith('-')?'−':'+')+pc.replace(/^-/u,'').replace('.',',')+'%. '+
   'Показано до двух знаков после запятой с отсечением к нулю.';
  return {registryVersion,mode:'deterministic',query,analysis,
   text:(query.metric==='income'?'Доходы':'Расходы')+' по сверенным выпискам известных счетов.\n'+
    'Сравниваемый период '+calendar.current.from+' — '+calendar.current.through+' ('+calendar.days+' календ. дн.): '+factDisplay(analysis.value!,'money')+'.\n'+
    'Базовый период '+calendar.base.from+' — '+calendar.base.through+' ('+view.calendar.baseDays+' календ. дн.): '+factDisplay(c.previousValue,'money')+'.\n'+
    'Разница (сравниваемый минус базовый): '+factDisplay(c.difference,'money')+'. '+rate};
 }
 return {registryVersion,mode:'deterministic',query,analysis,
  text:(query.metric==='income'?'Доходы':'Расходы')+(bankId?' ('+recognitionLedgerBankLabel(bankId)+')':' по известным счетам')+
   ', первые '+calendar.days+' календарных дней каждого месяца, по сверенным выпискам.\n'+
   calendar.current.from+' — '+calendar.current.through+': '+factDisplay(analysis.value!,'money')+'.\n'+
   calendar.base.from+' — '+calendar.base.through+': '+factDisplay(c.previousValue,'money')+'.\n'+
   'Разница (текущий минус предыдущий): '+factDisplay(c.difference,'money')+'.'+
   (c.percentageChange===null?' Процент изменения не определён: база не положительна.':'')};
}
export const recognitionMatchedMonthAnswer=recognitionCertifiedCivilComparisonAnswer;
