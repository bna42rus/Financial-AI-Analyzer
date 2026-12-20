import {isDeepStrictEqual as same} from 'node:util';
import {readCapability,registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import type {ReportSection} from '../../../packages/analyzer/src/report.ts';
import {RecognitionWorkLimit} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import type {RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {recognitionResultKey} from './analyzer-recognition-catalogue.ts';
import {isIssuedRecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import type {RecognitionExtractionSource,RecognitionSourceFrame} from './analyzer-recognition-extraction-source.ts';
import {bindRecognitionLedgerQuery,readRecognitionLedgerComparisonPeriod,verifyRecognitionLedgerCandidate} from './analyzer-recognition-ledger-binding.ts';
import {dailyLedgerParameter,dailyLedgerSignature,recognitionLedgerDailyMetadata} from './analyzer-recognition-ledger-daily.ts';
import {readRecognitionLedgerRows} from './analyzer-recognition-read-contract.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import type {NextRecognitionStaged} from './analyzer-next-store.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest} from './analyzer-recognition-wire.ts';
import type {JsonObject,JsonValue,RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Coverage=Parameters<typeof compareRecognitionCoverage>[0];
type Obligation=Coverage['obligations'][number];
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Part=Readonly<{period:Period;span:Span}>;
type Left=Extract<ReturnType<typeof bindRecognitionLedgerQuery>,{status:'proven'}>;
export type DailyComparisonLeaf=Readonly<{
 status:'proven';mode:'daily_mean_comparison';frame:RecognitionSourceFrame;node:VerifiedRecognitionNode;
 expectedTask:JsonObject;semantic:RecognitionSemantic;obligations:readonly Obligation[];
}>;
const known=new WeakMap<DailyComparisonLeaf,RecognitionExtractionSource>();
const ids=['daily-mean-comparison-base','daily-mean-comparison-current'] as const;
const measure={'analysis.metric':'expenses',[dailyLedgerParameter]:true};
const rows=(period:Period)=>({field:'period',op:'eq',value:period});
const disjoint=(a:Period,b:Period)=>a.end<=b.start||b.end<=a.start;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',
 presentation:'pass',effects:'pass'} as const;
const horizontal=/[ \t\u00a0\u202f]/u;
const operations=new Set(['сравни','сопоставь','сравнить','сопоставить']);
const trim=(text:string,start:number,end:number)=>{
 while(start<end&&horizontal.test(text[start]!))start++;
 while(end>start&&horizontal.test(text[end-1]!))end--;
 return {start,end};
};

function sourceRows(node:VerifiedRecognitionNode){
 if(!same(node.parameters,measure)||!node.conditions||Object.keys(node.conditions).length!==1)return null;
 const reading=readRecognitionLedgerRows(node.conditions.rows);
 if(!reading||reading.bank||typeof reading.period.start!=='string'||typeof reading.period.end!=='string'||
  reading.period.start>=reading.period.end)return null;
 return {start:reading.period.start,end:reading.period.end};
}

export function isIssuedRecognitionDailyComparisonLeaf(leaf:DailyComparisonLeaf,source:RecognitionExtractionSource){
 return known.get(leaf)===source&&isIssuedRecognitionExtractionSource(source)&&leaf.frame===source.frame;
}

/** One independently proved calendar-day measure, not a purchase count,
 * repeated over two uniquely proved whole intervals. There are no historical
 * Refs; C06 contributes only the current authenticated workspace and clock. */
export function bindRecognitionDailyComparison(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget){
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
  basis.checkpointHead!=null||basis.checkpointMac!=null)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>512||syntax.length||incomplete.length||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length);
  if(lexical.some(x=>x.quoted||x.kind==='entity'))return null;
  const whole=trim(text,0,text.length);
  const verbs=lexical.filter(x=>x.start===whole.start&&x.kind==='operation'&&x.key==='compare'&&
   operations.has(text.slice(x.start,x.end).toLocaleLowerCase('ru-RU'))&&horizontal.test(text[x.end]??''));
  if(verbs.length!==1)return null;
  const verb=verbs[0]!,joins=[...text.matchAll(/[ \t\u00a0\u202f](и|относительно)(?=[ \t\u00a0\u202f])/giu)];
  if(!joins.length||joins.length>16)return null;
  const fits:{left:Left;parts:readonly [Part,Part];operator:Span}[]=[];
  for(const join of joins){
   budget.tick();
   const cut=join.index+1,end=cut+join[1]!.length;
   if(cut<=verb.end)continue;
   const a=trim(text,verb.end,cut),rightExtent=trim(text,end,whole.end);
   const relative=join[1]!.toLocaleLowerCase('ru-RU')==='относительно';
   // An optional generic period label belongs to the directional operator,
   // not to a civil bound or a missing date inferred from another clause.
   const named=relative?/^периода[ 	  ]+/iu.exec(text.slice(rightExtent.start,rightExtent.end)):null;
   const b=trim(text,rightExtent.start+(named?.[0].length??0),rightExtent.end);
   if(a.start>=a.end||b.start>=b.end||/[.!?]/u.test(text[a.end-1]!))continue;
   const left=bindRecognitionLedgerQuery(source,basis,budget,{...a,id:'daily-measure-source'},'explicit_daily_comparison');
   if(left.status!=='proven'||!verifyRecognitionLedgerCandidate(left,left.expectedTask,budget))continue;
   const leftPeriod=sourceRows(left.node),leftSpan=left.obligations.find(o=>o.atom.kind==='condition');
   const right=readRecognitionLedgerComparisonPeriod(source,basis,{...b,id:'daily-window-source'},budget);
   if(!leftPeriod||!leftSpan||right.status!=='proved_period'||!disjoint(leftPeriod,right.period))continue;
   const pieces=[{period:leftPeriod,span:{start:leftSpan.start,end:leftSpan.end}},{period:right.period,span:right.span}] as const;
   // Plain "и" uses existing first→second order. An explicit baseline
   // relation assigns the RIGHT operand to the base slot by construction.
   fits.push({left,parts:relative?[pieces[1],pieces[0]]:pieces,operator:{start:cut,end:named?b.start:end}});
  }
  if(fits.length!==1)return null;
  const {left,parts,operator}=fits[0]!;
  const tasks=parts.map(({period},i)=>({id:ids[i]!,...dailyLedgerSignature,parameters:measure,conditions:{rows:rows(period)}}));
  const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
  if(!same(tasks,semantic.tasks))return null;
  const leaves=parts.map((part,i):DailyComparisonLeaf=>{
   const task=tasks[i]!,id=task.id;
   const node={...task,visible:true,proof:'true' as const,requestedOutputs:[recognitionResultKey]};
   const obligations:Obligation[]=left.obligations.map(o=>{
    const calendar=o.atom.kind==='condition';
    return {id:id+':'+o.id,start:calendar?part.span.start:o.start,end:calendar?part.span.end:o.end,
     atom:{...o.atom,branch:id,...(calendar?{normalized:task.conditions.rows}:{})}};
   });
   // The original exact connector assigns the scoped interval to this
   // chronological/request slot; selecting one consumes both operands.
   const orderProof=obligations.find(o=>o.atom.kind==='condition')!;
   obligations.push({id:id+':slot',...operator,atom:{...orderProof.atom,role:i===0?'comparison_base_period':'comparison_current_period'}});
   return {status:'proven',mode:'daily_mean_comparison',frame:source.frame,node,expectedTask:semantic.tasks[i]!,semantic,obligations};
  });
  const obligations=leaves.flatMap(l=>l.obligations);
  const claims=leaves.flatMap(l=>l.obligations.map(o=>({occurrence:o.id,
   atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((current,k)=>(current as JsonObject)[String(k)]!,l.expectedTask)},
   sourceObligations:[o.id]})));
  if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
   model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')return null;
  const result=freezeRecognitionValue(leaves);
  result.forEach(leaf=>known.set(leaf,source));
  return result;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

type Execution=NonNullable<NextRecognitionStaged['execution']>;
type Facts=Execution['outputs'][number]['outputs'][number]['fact'];
export function hasRecognitionDailyComparison(execution:Execution|null){
 return !!execution?.outputs.some(row=>ids.some(id=>id===row.id));
}

export function verifiesRecognitionDailyComparisonStaging(staged:NextRecognitionStaged){
 const {execution,outcomes}=staged;
 if(!staged.planDigest||!execution||outcomes.length!==2||execution.outputs.length!==2)return false;
 const periods=outcomes.map((branch,i)=>{
  const n=branch.nodes?.[0],root=execution.outputs[i],f=root?.outputs[0]?.fact;
  if(branch.status!=='semantic_ready'||branch.nodes?.length!==1||!n||n.id!==ids[i]||root?.id!==n.id||
   n.visible!==true||n.proof!=='true'||n.internal||n.variant||n.blocked||
   n.action!==dailyLedgerSignature.action||n.subject!==dailyLedgerSignature.subject||n.operation!==dailyLedgerSignature.operation||
   !same(n.requestedOutputs,[recognitionResultKey])||!f)return null;
  const period=sourceRows(n);
  return period&&(f.quality==='unavailable'||same(f.provenance.period,period))?period:null;
 });
 return !!periods[0]&&!!periods[1]&&disjoint(periods[0],periods[1]);
}

type VerifiedFact=Exclude<Facts,{quality:'unavailable'}>;
export function recognitionDailyComparisonAnswer(execution:Execution|null):Answer|null{
 if(!execution||execution.outputs.length!==2||execution.nodeStates.length!==2||
  execution.metrics.invocations!==2||execution.metrics.materializations!==0)return null;
 const sections:ReportSection[]=[],views:(ReturnType<typeof recognitionLedgerDailyMetadata>|null)[]=[],facts:VerifiedFact[]=[];
 for(const [i,root] of execution.outputs.entries()){
  const out=root.outputs.length===1&&root.outputs[0];
  if(root.id!==ids[i]||!same(execution.nodeStates[i],[root.id,root.status])||!out||out.key!==recognitionResultKey)return null;
  const fact=out.fact,label=i===0?'Базовый период':'Сравниваемый период';
  if(fact.quality==='unavailable'){
   if(root.status!=='unavailable')return null;
   views.push(null);sections.push({index:i+1,label,error:{code:'UNAVAILABLE',text:'Средний расход за календарный день не подтверждён.'}});
   continue;
  }
  const view=recognitionLedgerDailyMetadata(out),p=fact.provenance,c=p.coverage;
  if(!view||view.analysis.value===null||p.stepId!==root.id||fact.producer!==root.id||fact.output!==recognitionResultKey||
    fact.basisDigest!==p.basisDigest||p.bankId!==undefined||root.status!==(fact.quality==='exact'?'ok':'partial')||
    !c||typeof c!=='object'||Array.isArray(c)||(fact.quality==='exact'?c.status!=='reconciled':c.status!=='partial'&&c.status!=='unverified'))
   return null;
  const {from,through}=view.query.filter;
  if(c.from!==from||c.through!==through)return null;
  views.push(view);facts.push(fact);
  sections.push({index:i+1,label,answer:{registryVersion,mode:'deterministic',...view,
   text:'Средний расход за '+from+' — '+through+': '+factDisplay(view.analysis.value,'money')+' в день ('+
    view.analysis.calendarDays+' календарных дней). '+(fact.quality==='exact'?'Сверено по выпискам известных счетов.':
    'Только по сохранённым операциям; полнота выписок не подтверждена.')}});
 }
 const exact=facts.length===2&&facts.every(f=>f.quality==='exact');
 if(execution.status!==(exact?'ok':facts.length?'partial':'unavailable'))return null;
 const [base,current]=views;
 if(base&&current){
  const [a,b]=facts;
  if(!a||!b||!['planDigest','basisDigest','dataRevision','accessRevision','registryHash'].every(k=>a.provenance[k]===b.provenance[k])||
   !(base.query.filter.through!<current.query.filter.from!||current.query.filter.through!<base.query.filter.from!))return null;
 }
 const rendered=sections.map(s=>s.label+': '+(s.answer?.text??s.error!.text)).join('\n');
 if(!exact||!base||!current)return {registryVersion,mode:facts.length?'deterministic':'unavailable',
  text:rendered+'\nБез сверенных данных за оба периода разница недоступна.',
  report:{version:'cashneuro-report/1',sections,facts:[],narrative:[]}};
 const previousValue=base.analysis.value!, difference=String(BigInt(current.analysis.value!)-BigInt(previousValue));
 const query=readCapability.parse({...current.query,comparison:'custom',options:{...current.query.options,
  comparisonPeriod:{from:base.query.filter.from,through:base.query.filter.through}}});
 return {registryVersion,mode:'deterministic',query,analysis:{...current.analysis,previousValue,
  previousCalendarDays:base.analysis.calendarDays,comparison:{previousValue,difference}},
  text:rendered+'\nРазница показанных средних (сравниваемый период минус базовый): '+factDisplay(difference,'money')+' в день.'};
}
