import {isDeepStrictEqual} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {roundSignedRatio} from '../../../packages/analyzer/src/calculator-math-core.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import {readCapability,registryVersion} from '../../../packages/analyzer/src/registry.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {ReportSection} from '../../../packages/analyzer/src/report.ts';
import {dateFact} from '../../../packages/finance-core/src/model.ts';
import {maxStatementCoverageDays} from '../../../packages/finance-core/src/statement-coverage.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionLedgerComparisonPeriod} from './analyzer-recognition-ledger-binding.ts';
import {dailyLedgerParameter,proveRecognitionDailyCalendarDays} from './analyzer-recognition-ledger-daily.ts';
import type {SealedRecognitionPlan,VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Group='weekdays'|'weekend';
type Mode='total'|'mean';
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Range=Readonly<{from:string;through:string}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type RecognitionWeekpartLeaf=Readonly<{status:'proven';mode:'weekpart';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[];
 part:Group;measure:Mode;period:Period;days:number}>;
const authority=new WeakMap<RecognitionWeekpartLeaf,{source:RecognitionExtractionSource;leaves:readonly RecognitionWeekpartLeaf[]}>();
export const recognitionWeekpartLocator='ledger.weekpart/1';
export const weekpartEmpty='ledger_weekpart_empty_calendar_group';
const prefix='weekpart-ledger-';
const key=(i:number,group:Group,mode:Mode)=>prefix+i+'-'+group+'-'+mode;
const root=(id:string)=>{const m=/^weekpart-ledger-([12])-(weekdays|weekend)-(total|mean)$/u.exec(id);
 return m?{index:Number(m[1]),part:m[2] as Group,measure:m[3] as Mode}:null;};
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;
const daysFor=(g:Group):readonly number[]=>g==='weekdays'?[1,2,3,4,5]:[0,6];
const parseGroup=(s:string):Group=>/^будн/iu.test(s)?'weekdays':'weekend';
const queryFor=(range:Range,part:Group,measure:Mode)=>readCapability.parse({name:'query_finances',metric:'expenses',grouping:'none',comparison:'none',
 filter:{...range,weekdays:[...daysFor(part)]},...(measure==='mean'?{options:{analysisMode:'calendar_daily_mean',statistic:'mean'}}:{})});
const minuteSpace='[ \\t\\u00a0\\u202f]+';
const act='(?:покажи(?:те)?|разбей(?:те)?|посчитай(?:те)?|рассчитай(?:те)?|сравни(?:те)?|сопоставь(?:те)?)';
const compare=/^(?:сравни|сопоставь)/iu;
const day='(?:календарный'+minuteSpace+')?день';
const per='(?:за|в|на)'+minuteSpace+day;
const tailRate='в'+minuteSpace+'среднем'+minuteSpace+per;
const inclusion='включая'+minuteSpace+'дни'+minuteSpace+'без'+minuteSpace+'(?:покупок|операций)';
const split=(prep:string,nouns:string)=>new RegExp('^'+minuteSpace.replace('+','*')+'(?:(?<act>'+act+')'+minuteSpace+')?'+
 '(?:(?<average>средние)'+minuteSpace+')?(?<metric>расходы|траты)(?:'+minuteSpace+'(?<before>'+per+'))?'+minuteSpace+
 prep+minuteSpace+'(?<first>'+nouns+')'+minuteSpace+'и'+minuteSpace+'(?:'+prep+minuteSpace+')?(?<second>'+nouns+')'+
 '(?:'+minuteSpace+'(?<after>'+tailRate+'))?(?:,?'+minuteSpace+'(?<include>'+inclusion+'))?'+minuteSpace,'diu');
const grammars=[split('по','будням|будним'+minuteSpace+'дням|выходным(?:'+minuteSpace+'дням)?'),
 split('в','будни|будние'+minuteSpace+'дни|выходные(?:'+minuteSpace+'дни)?')];
const periodDays=(period:Period,part:Group):number|null=>{
 try{
  dateFact({precision:'day',date:period.start});dateFact({precision:'day',date:period.end});
  const dayMs=86_400_000,start=Date.parse(period.start),end=Date.parse(period.end),length=(end-start)/dayMs;
  if(!Number.isSafeInteger(length)||length<1||length>maxStatementCoverageDays)return null;
  const set=daysFor(part),full=Math.floor(length/7)*set.length,first=new Date(start).getUTCDay();
  let count=full;
  for(let i=0;i<length%7;i++)if(set.includes((first+i)%7))count++;
  return count;
 }catch{return null;}
};
export function recognitionWeekpartDates(period:Period,zone:string,budget?:RecognitionWorkBudget){
 const weekdays=periodDays(period,'weekdays'),weekend=periodDays(period,'weekend');
 if(weekdays===null||weekend===null||proveRecognitionDailyCalendarDays(period,zone,budget)!==weekdays+weekend)return null;
 return {weekdays,weekend};
}
export function isIssuedRecognitionWeekpart(p:RecognitionWeekpartLeaf,source:RecognitionExtractionSource){
 return authority.get(p)?.source===source&&isIssuedRecognitionExtractionSource(source)&&p.frame===source.frame;
}
/** Close one calendar and two complementary independently anchored selectors.
 * Means require an explicit calendar-day denominator, never 'average expense'
 * alone, the number of operations, or the full period's denominator twice. */
export function bindRecognitionWeekpart(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.checkpointHead!=null||basis.checkpointMac!=null||typeof basis.timezone!=='string')return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>1024||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length);
  if(!lexical.some(x=>x.kind==='metric'&&x.key==='expenses')||!lexical.some(x=>x.kind==='marker'&&x.key==='and'))return null;
  const candidates=new Map<string,readonly [RecognitionWeekpartLeaf,RecognitionWeekpartLeaf]>();
  for(const grammar of grammars){
   const hit=grammar.exec(text),groups=hit?.groups,g=hit?.indices?.groups;if(!hit||!groups||!g||!groups.first||!groups.second)continue;
   const parts=[parseGroup(groups.first),parseGroup(groups.second)] as const;
   if(parts[0]===parts[1]||!g.metric||!g.first||!g.second||hit[0].length>=text.length)continue;
   const mean=!!groups.before||!!groups.after;
   if(groups.before&&!groups.average||groups.average&&!mean||groups.before&&groups.after||
      !mean&&(groups.include||compare.test(groups.act??'')))continue;
   const metricSpan={start:g.metric[0],end:g.metric[1]};
   if(!lexical.some(x=>x.kind==='metric'&&x.key==='expenses'&&x.start===metricSpan.start&&x.end===metricSpan.end)||
     lexical.some(x=>x.kind==='metric'&&x.key!=='expenses'&&x.start===metricSpan.start&&x.end>=metricSpan.end))continue;
   const calendar=readRecognitionLedgerComparisonPeriod(source,basis,{id:'weekpart-calendar',start:hit[0].length,end:text.length},budget);
   if(calendar.status!=='proved_period'||calendar.span.start!==hit[0].length)continue;
   const calendarDays=recognitionWeekpartDates(calendar.period,basis.timezone,budget);
   if(!calendarDays)continue;
   const measure=mean?'mean' as const:'total' as const;
   const tasks=parts.map((part,i)=>({id:key(i+1,part,measure),action:'compute',subject:'report',operation:mean?'mean':'sum',
    parameters:{'analysis.metric':'expenses',...(mean?{[dailyLedgerParameter]:true}:{})},
    conditions:{rows:{and:[{field:'period',op:'eq',value:calendar.period},{field:'weekday',op:'in',value:daysFor(part).map(String)}]}}}));
   const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
   if(!isDeepStrictEqual(tasks,semantic.tasks))continue;
   const made=parts.map((part,i):RecognitionWeekpartLeaf=>{
    const task=tasks[i]!,span=i===0?g.first!:g.second!,rule={start:span[0],end:span[1]},
     rate=g.before??g.after,denominator=rate?{start:rate[0],end:rate[1]}:metricSpan;
    const action=g.act?{start:g.act[0],end:g.act[1]}:metricSpan;
    const mk=(role:string,at:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
     ({id:task.id+':'+role,start:at.start,end:at.end,atom:{branch:task.id,owner:'ledger',role,kind,path,normalized:v,
      unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
    const obligations=[mk('intent',action,'intent',['action'],'compute'),mk('subject',metricSpan,'subject',['subject'],'report'),
     mk('metric',metricSpan,'parameter',['parameters','analysis.metric'],'expenses'),mk('measure',denominator,'operation',['operation'],task.operation),
     ...(mean?[mk('denominator',denominator,'parameter',['parameters',dailyLedgerParameter],true)]:[]),
     mk('selector',rule,'condition',['conditions','rows','and',1,'value'],daysFor(part).map(String)),
     mk('period',calendar.span,'condition',['conditions','rows','and',0,'value'],calendar.period)];
    return {status:'proven',mode:'weekpart',frame:source.frame,node:{...task,visible:true,proof:'true',requestedOutputs:[recognitionResultKey]},
     expectedTask:semantic.tasks[i]!,semantic,obligations,part,measure,period:calendar.period,days:calendarDays[part]};
   }) as [RecognitionWeekpartLeaf,RecognitionWeekpartLeaf];
   const obligations=made.flatMap(p=>p.obligations);
   const claims=made.flatMap(leaf=>leaf.obligations.map(o=>({occurrence:o.id,
    atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,leaf.expectedTask)},sourceObligations:[o.id]})));
   if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
     model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')continue;
   candidates.set(recognitionDigest(tasks),freezeRecognitionValue(made));
  }
  if(candidates.size!==1)return null;
  const leaves=candidates.values().next().value!;leaves.forEach(p=>authority.set(p,{source,leaves}));return leaves;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}
export function recognitionWeekpartQuery(proof:RecognitionWeekpartLeaf,source:RecognitionExtractionSource,plan:SealedRecognitionPlan,stepId:string,
 input:JsonObject,interval:(start:string,end:string)=>{period:Period;range:Range}|null){
 const grant=authority.get(proof),nodes=grant?.leaves.map(p=>p.node);
 if(!nodes||!isIssuedRecognitionWeekpart(proof,source)||source.frame.requestId!==plan.requestId||
   source.frame.basisDigest!==plan.basisDigest||source.frame.sourceDigest!==plan.sourceDigest||proof.node.id!==stepId||
   !isDeepStrictEqual(plan.nodes,nodes)||plan.bindings.length||plan.blocked.length||plan.pruned.length||
   !isDeepStrictEqual(plan.visibleRoots,nodes.map(n=>n.id))||
   !isDeepStrictEqual(plan.plan.outputs,nodes.map(n=>({ref:n.id,output:recognitionResultKey})))||
   !isDeepStrictEqual(input,{...proof.node.parameters,...proof.node.conditions}))return null;
 const extent=interval(proof.period.start,proof.period.end);
 return extent&&{...extent,query:queryFor(extent.range,proof.part,proof.measure)};
}

const money=(v:unknown):v is string=>typeof v==='string'&&v.length<=64&&/^(?:0|-?[1-9][0-9]*)$(?![\s\S])/u.test(v);
const object=(v:JsonValue|undefined):v is JsonObject=>!!v&&typeof v==='object'&&!Array.isArray(v);
const note='Полнота выписок не подтверждена.';
export function weekpartAnswerWitness(answer:Answer,query:Answer['query'],proof:RecognitionWeekpartLeaf){
 const a=answer.analysis;
 if(!query||!a||!answer.result||!isDeepStrictEqual(answer.query,query)||!isDeepStrictEqual(answer.result.filter,query.filter)||
  answer.result.comparisonFilter!==null||Object.keys(answer.result.totals).length!==1||a.unit!=='money'||!money(a.sum)||
  answer.result.totals.expenses!==a.sum||!Number.isSafeInteger(a.count)||a.count<0||(a.missingTemporalCount??0)!==0)return null;
 if(proof.measure==='mean'){
  if(proof.days<=0||a.analysisMode!=='calendar_daily_mean'||a.statistic!=='mean'||a.calendarDays!==proof.days||
    !money(a.value)||String(roundSignedRatio(BigInt(a.sum),BigInt(proof.days)))!==a.value)return null;
 }else if(a.analysisMode!==undefined||a.statistic!=='sum'||a.sum!==a.value)return null;
 return {value:a.value,sum:a.sum,count:a.count};
}

type Execution=Awaited<ReturnType<typeof import('./analyzer-recognition-execute.ts').executeRecognitionPlan>>;
type Actual=Execution['outputs'][number]['outputs'][number];
export function hasRecognitionWeekpart(e:Execution|null){return !!e?.outputs.some(row=>row.id.startsWith(prefix));}
export function recognitionWeekpartMetadata(out:Actual,id:string){
 const slot=root(id),f=out.fact;
 if(!slot||out.key!==recognitionResultKey||f.quality==='unavailable'||f.type!=='display_result'||f.role!=='display'||f.referenceEligible)return null;
 const p=f.provenance,period=p.period,cover=p.coverage;
 if(p.locator!==recognitionWeekpartLocator||p.owner!=='ledger'||p.source!=='workspace_ledger'||p.scope!=='known_workspace_accounts'||
   p.metric!=='expenses'||p.unit!=='RUB'||p.flow!=='weekpart'||p.stepId!==id||p.weekpart!==slot.part||p.measure!==slot.measure||
   !object(period)||Object.keys(period).length!==2||typeof period.start!=='string'||typeof period.end!=='string'||
   !object(cover)||(cover.status==='reconciled')!==(f.quality==='exact')||!object(f.value)||Object.keys(f.value).length!==3)return null;
 const civil={start:period.start,end:period.end};
 const {count,sum,value}=f.value,days=periodDays(civil,slot.part);
 if(days===null||p.calendarDays!==days||!money(value)||!money(sum)||typeof count!=='number'||!Number.isSafeInteger(count)||count<0||
  f.quality==='partial'&&(sum==='0'||value==='0'))return null;
 const from=period.start,through=new Date(Date.parse(period.end)-86400000).toISOString().slice(0,10);
 if(cover.from!==from||cover.through!==through||days===0&&(value!=='0'||count!==0))return null;
 const query=queryFor({from,through},slot.part,slot.measure);
 if(p.queryDigest!==recognitionDigest(query)||(slot.measure==='mean'?(days===0||String(roundSignedRatio(BigInt(sum),BigInt(days)))!==value):sum!==value))return null;
 const analysis:NonNullable<Answer['analysis']>={version:'cashneuro-analysis/1',statistic:slot.measure==='mean'?'mean':'sum',unit:'money',
  value,sum,count,mean:null,median:null,minimum:null,maximum:null,notes:f.quality==='partial'?[note]:[],
  ...(slot.measure==='mean'?{analysisMode:'calendar_daily_mean',calendarDays:days}:{})};
 return {query,analysis,civil,days,quality:f.quality,basisDigest:p.basisDigest,planDigest:p.planDigest,cover};
}
/** Current authenticated staged or stored pair: one order, common owner basis
 * and period, complementary filters, strictly distinct exact denominators. */
export function recognitionWeekpartAnswer(e:Execution|null,zone?:string):Answer|null{
 if(!e||e.outputs.length!==2||e.nodeStates.length!==2||e.metrics.invocations!==2||e.metrics.materializations!==0||
   !['ok','partial','unavailable'].includes(e.status))return null;
 const parts=e.outputs.map(row=>root(row.id)),[first,second]=parts;
 if(first?.index!==1||second?.index!==2||first.part===second.part||first.measure!==second.measure)return null;
 const sections:ReportSection[]=[];
 let basis:ReturnType<typeof recognitionWeekpartMetadata>=null,seen=0,allExact=true;
 for(const [i,row] of e.outputs.entries()){
  const p=parts[i]!,label=p.part==='weekdays'?'Будни':'Выходные',out=row.outputs.length===1&&row.outputs[0];
  if(!out||out.key!==recognitionResultKey||!e.nodeStates.some(n=>isDeepStrictEqual(n,[row.id,row.status])))return null;
  const f=out.fact;
  if(f.quality==='unavailable'){
   if(row.status!=='unavailable')return null;
   allExact=false;
   sections.push({index:i+1,label,error:{code:'UNAVAILABLE',text:f.reason===weekpartEmpty?
    'В выбранном периоде нет дней этой группы.':'Не удалось подтвердить расходы для этой части периода.'}});
   continue;
  }
  const m=recognitionWeekpartMetadata(out,row.id);
  if(!m||m.analysis.value===null||row.status!==(f.quality==='exact'?'ok':'partial')||
    basis&&(basis.basisDigest!==m.basisDigest||basis.planDigest!==m.planDigest||basis.quality!==m.quality||
      !isDeepStrictEqual(basis.civil,m.civil)||!isDeepStrictEqual(basis.cover,m.cover)))return null;
  basis=m;
  allExact&&=f.quality==='exact';seen++;
  sections.push({index:i+1,label,answer:{registryVersion,mode:'deterministic',query:m.query,analysis:m.analysis,
   text:factDisplay(m.analysis.value,'money')+(p.measure==='mean'?' в среднем за день':'')+
    ' за период '+m.query.filter.from+' — '+m.query.filter.through+' включительно. '+
    (p.measure==='mean'?'Календарных дней в группе: '+m.days+', включая дни без операций. ':'')+
    (f.quality==='exact'?'Сверено по известным счетам.':note)}});
 }
 if(e.status!==(allExact?'ok':seen?'partial':'unavailable')||zone&&basis&&!recognitionWeekpartDates(basis.civil,zone))return null;
 return {registryVersion,mode:seen?'deterministic':'unavailable',text:sections.map(s=>s.label+': '+(s.answer?.text??s.error!.text)).join('\n'),
  report:{version:'cashneuro-report/1',sections,facts:[],narrative:[]}};
}
