import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {supportsCalendarSchedule} from '../../../packages/analyzer/src/next/calendar-schedule-bindings.ts';
import type {CalendarScheduleAnchor} from '../../../packages/analyzer/src/cashflow-calendar.ts';
import type {CompositionSection} from '../../../packages/analyzer/src/next/tasks.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionStandaloneCalculatorInput} from './analyzer-recognition-calculators.ts';
import {bindRecognitionCalculatorQuery} from './analyzer-recognition-calculator-binding.ts';
import {recognitionNativeCalculator} from './analyzer-recognition-native-calculators.ts';
import {recognitionExplicitDayAt} from './analyzer-recognition-civil-range.ts';
import {proposeRecognitionFiniteRubleAmountAt} from './analyzer-recognition-literal.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {recognitionHasUnfilteredLedgerScope} from './analyzer-recognition-read-contract.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {trim,fold,split,pair,type S} from './analyzer-recognition-stated-fields.ts';
import {recognitionWire,recognitionDigest,decodeRecognitionSemantic,freezeRecognitionValue,type JsonValue,type JsonObject} from './analyzer-recognition-wire.ts';
import type {VerifiedRecognitionNode,RecognitionBinding} from './analyzer-recognition-plan.ts';
type I=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];type A=CalendarScheduleAnchor;
export const calendarRuntime='related_calendar_runtime';
const cal='cashflow_calendar',stamp='calendar.scheduleAnchors';
const current=new WeakSet<object>();
export type CalendarChain=Readonly<{source:RecognitionExtractionSource;nodes:readonly VerifiedRecognitionNode[];bindings:readonly RecognitionBinding[];
 anchors:readonly A[];upstream:CompositionSection;raw:JsonObject;semantic:ReturnType<typeof decodeRecognitionSemantic>;obligations:readonly I[]}>;
export const issuedCalendarChain=(p:CalendarChain,s:RecognitionExtractionSource)=>p.source===s&&isIssuedRecognitionExtractionSource(s)&&current.has(p);
const title=/;\s*(?:затем|далее)\s+(?:плат[её]жный календарь|календарь денежных потоков)\s*:/giu;
export const possibleCalendarChain=(t:string)=>t.length<=4096&&new RegExp(title.source,'iu').test(t);
const facts:Readonly<Record<string,A['fact']>>={'платежи по кредиту':'payment_schedule','открытие вклада':'deposit_opening','пополнения вклада':'contribution_schedule','погашение вклада':'deposit_maturity','возврат вклада':'deposit_maturity'};
const roots:Readonly<Record<string,string>>={'стартовая сумма':'calendar.initial','защищенный резерв':'budget.reserve','начало':'calendar.asOf','конец':'calendar.through','полнота плана':'calendar.planCoverage'};
export function proveCalendarChain(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):CalendarChain|null{
 if(!isIssuedRecognitionExtractionSource(source)||recognitionDigest(basis)!==source.frame.basisDigest||basis.registryHash!==recognitionWire.registryHash||
    basis.globalScope!=='unfiltered'||!recognitionHasUnfilteredLedgerScope(basis)||basis.checkpointHead!==null||basis.checkpointMac!==null)return null;
 try{
  const e=source.evidence,t=e.text,marks=[...t.matchAll(title)];if(marks.length!==1||t.length>4096||e.incomplete.length||/[\p{Cc}\p{Cf}\p{Cs}]/u.test(t))return null;
  budget.tick(t.length+e.lexical.length);const mark=marks[0]!,before=trim(t,0,mark.index!),after=trim(t,mark.index!+mark[0].length,t.length);
  const b=bindRecognitionCalculatorQuery(source,basis,budget,{...before,id:'t1'});if(b.status!=='proven'||b.node.variant!=='registered'||
   b.node.operation!=='loan'&&b.node.operation!=='deposit'||!b.node.parameters)return null;
  const owner=b.node.operation,origin=recognitionNativeCalculator(owner)!,cap=recognitionNativeCalculator(cal)!;
  const nat=readRecognitionStandaloneCalculatorInput(origin.key,origin.variant,b.node.parameters,budget),presentation={format:'auto' as const,detail:'normal' as const};
  if(nat.kind!=='loan'&&nat.kind!=='deposit')return null;
  const upstream:CompositionSection=nat.kind==='loan'?{key:'t1',kind:'loan',inputs:[nat],presentation}:{key:'t1',kind:'calculation',input:nat,presentation};
  if(!upstream)return null;
  const fields=split(t,after,';',12);if(!fields)return null;
  const raw=(s:S)=>t.slice(s.start,s.end),hits=(s:S,k:string)=>e.lexical.filter(x=>x.start===s.start&&x.end===s.end&&x.kind===k&&!x.quoted).map(x=>x.key);
  const anchors:A[]=[],bindings:RecognitionBinding[]=[],p:JsonObject={},rr:JsonObject={kind:cal},obs:I[]=[...b.obligations];const labels:S[]=[];
  const anno=(path:(string|number)[],v:JsonValue,s:S,role:string,unit:string|null,kind:I['atom']['kind']='parameter')=>{
   obs.push({id:'calendar-schedule:'+obs.length,...s,atom:{branch:'t2',owner:cal,kind,path,normalized:v,role,unit,polarity:'positive',scope:'hypothetical'}});};
  for(const name of ['action','subject','operation'] as const)anno([name],cap.surface[name]!,{start:mark.index!,end:after.start},name,null,name==='action'?'intent':name);
  const raws:Readonly<Record<string,string>>={'calendar.initial':'initialRubles','budget.reserve':'reserveRubles','calendar.asOf':'asOf','calendar.through':'through','calendar.planCoverage':'planCoverage'};
  const refs:JsonValue[]=[],anchorParams:JsonObject[]=[];
  for(const field of fields){const q=pair(t,field);if(!q)return null;const lab=fold(raw(q.label)),k=roots[lab]??hits(q.label,'parameter').find(k=>Object.hasOwn(raws,k));
   if(k){if(Object.hasOwn(p,k))return null;let v:JsonValue|undefined,rv:JsonValue|undefined,u:string|null=null;
    if(k==='calendar.initial'||k==='budget.reserve'){const a=proposeRecognitionFiniteRubleAmountAt(source,{executionKey:cap.key,path:[k]},budget,q.value);if(!a)return null;v=a.normalizedValue;rv=a.legacyValue;u='RUB';}
    else if(k==='calendar.asOf'||k==='calendar.through'){v=rv=recognitionExplicitDayAt(e,budget,q.value)??undefined;u='local_date';}
    else{const x=hits(q.value,'enum').filter(v=>v.startsWith(k+'.'));if(x.length===1)v=rv=x[0]!.slice(k.length+1);}
    if(v===undefined||rv===undefined)return null;p[k]=v;rr[raws[k]!]=rv;anno(['parameters',k],v,q.label,k,u);anno(['parameters',k],v,q.value,k,u);continue;
   }
   const phrase=/^(платежи по кредиту|открытие вклада|пополнения вклада|погашение вклада|возврат вклада) из раздела 1 «([^«»:;|]{1,60})»$/iu.exec(raw(q.label));
   if(!phrase||anchors.length>=4)return null;const fact=facts[fold(phrase[1]!)]!,label=phrase[2]!,i=anchors.length;const where=t.indexOf('«',q.label.start);
   if(!supportsCalendarSchedule(upstream,fact)||anchors.some(a=>a.fact===fact||fold(a.label)===fold(label))||where<0||where>=q.label.end||
    !e.syntax.some(x=>x.kind==='quote'&&x.start===where&&x.end===q.label.end))return null;labels.push({start:where,end:q.label.end});
   const parts=split(t,q.value,'|',3);if(!parts||(fact==='deposit_maturity'?parts.length!==3:parts.length!==2))return null;
   const firstDate=recognitionExplicitDayAt(e,budget,parts[0]!);if(!firstDate)return null;
   const dayRule=fold(raw(parts[1]!))==='по исходной дате'?'anchor':fold(raw(parts[1]!))==='в последний день месяца'?'end_of_month':null;if(!dayRule)return null;
   const funding=parts[2]?(fold(raw(parts[2]))==='уже профинансирован'?'already_funded':fold(raw(parts[2]))==='новое открытие'?'new_opening':null):undefined;
   if(funding===null)return null;
   const a:A={step:'t1',fact,label,firstDate,dayRule,...(funding?{funding}:{})},output=owner+'.'+fact,ref={ref:'t1',output};
   const desc:JsonObject=Object.fromEntries(Object.entries(a).map(([k,v])=>[stamp+'.'+k,v]));
   anchors.push(a);refs.push(ref);anchorParams.push(desc);
   bindings.push({producer:'t1',consumer:'t2',output,path:['inputs','calendar.entries',i],proof:{authority:'supportsCalendarSchedule_and_verified_execution_receipt',variant:calendarRuntime,anchor:desc}});
   anno(['parameters','calendar.entries',i],ref,q.label,'typed_schedule_from_section','calendar_schedule','reference');
   anno(['parameters',stamp,i],desc,field,'calendar_anchor',null);
  }
  if(!anchors.length||!Object.keys(raws).every(k=>Object.hasOwn(p,k))||e.lexical.some(x=>(x.kind==='entity'||x.quoted)&&!labels.some(s=>x.start>=s.start&&x.end<=s.end))||
    e.syntax.some(x=>x.kind==='quote'&&!labels.some(s=>s.start===x.start&&s.end===x.end)))return null;
  // The financial authority for rows comes later, from C09. Reject
  // contradictory declarations here, never downgrade a claimed complete plan.
  const mat=anchors.find(a=>a.fact==='deposit_maturity'),opened=anchors.some(a=>a.fact==='deposit_opening'),paid=anchors.some(a=>a.fact==='contribution_schedule');
  if(typeof rr.asOf!=='string'||typeof rr.through!=='string'||rr.asOf>rr.through||
     anchors.some(a=>a.firstDate<String(rr.asOf)||a.firstDate>String(rr.through))||
     mat&&((mat.funding==='new_opening')!==opened||nat.kind==='deposit'&&Number(nat.monthlyAdditionRubles??'0')>0&&!paid))return null;
  p['calendar.entries']=refs;p[stamp]=anchorParams;
  const nodes=[{...b.node,id:'t1',requestedOutputs:[recognitionResultKey]},{id:'t2',...cap.leaf,visible:true,variant:calendarRuntime,proof:'true' as const,parameters:p,requestedOutputs:[recognitionResultKey]}];
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks:[{id:'t1',...origin.surface,parameters:b.node.parameters},{id:'t2',...cap.surface,parameters:p}]}));
  const claims=obs.map(o=>{let v:JsonValue|undefined=semantic.tasks.find(n=>n.id===o.atom.branch);for(const k of o.atom.path)v=v&&typeof v==='object'?(v as JsonObject)[k]:undefined;
   return {occurrence:o.id,atom:{...o.atom,normalized:v!},sourceObligations:[o.id]};});
  const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
  if(compareRecognitionCoverage({original:t,obligations:obs,claims,origins:[],issues:[],hard,grammarComplete:true,model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const proof=freezeRecognitionValue({source,nodes,bindings,anchors,upstream,raw:rr,semantic,obligations:obs});current.add(proof);return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit||error instanceof TypeError)return null;throw error;}
}
