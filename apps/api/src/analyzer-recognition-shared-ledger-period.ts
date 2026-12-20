import {isDeepStrictEqual} from 'node:util';
import {RecognitionWorkLimit,type RecognitionWorkBudget} from '../../../packages/analyzer/src/next/recognition-budget.ts';
import {registryVersion} from '../../../packages/analyzer/src/registry.ts';
import {factDisplay} from '../../../packages/analyzer/src/fact-display.ts';
import type {ReportSection} from '../../../packages/analyzer/src/report.ts';
import type {Answer} from '../../../packages/analyzer/src/types.ts';
import {compareRecognitionCoverage} from './analyzer-recognition-coverage.ts';
import {isIssuedRecognitionExtractionSource,type RecognitionExtractionSource} from './analyzer-recognition-extraction-source.ts';
import {readRecognitionLedgerComparisonPeriod} from './analyzer-recognition-ledger-binding.ts';
import {recognitionLedgerTotalMetadata} from './analyzer-recognition-ledger-display.ts';
import {recognitionLedgerSumLabels} from './analyzer-recognition-read-contract.ts';
import type {VerifiedRecognitionNode} from './analyzer-recognition-plan.ts';
import {decodeRecognitionSemantic,freezeRecognitionValue,recognitionDigest,type JsonObject,type JsonValue,type RecognitionSemantic} from './analyzer-recognition-wire.ts';

type Metric='gross_expenses'|'refunds';
type Span=Readonly<{start:number;end:number}>;
type Period=Readonly<{start:string;end:string}>;
type Obligation=Parameters<typeof compareRecognitionCoverage>[0]['obligations'][number];
export type SharedPeriodLeaf=Readonly<{status:'proven';mode:'shared_ledger_period';frame:RecognitionExtractionSource['frame'];
 expectedTask:JsonObject;semantic:RecognitionSemantic;node:VerifiedRecognitionNode;obligations:readonly Obligation[]}>;
type SharedPeriodProof=Readonly<{leaves:readonly [SharedPeriodLeaf,SharedPeriodLeaf];period:Period}>;
const sourceOf=new WeakMap<SharedPeriodLeaf,RecognitionExtractionSource>();
const signature={action:'compute',subject:'report',operation:'sum'} as const;
const hard={schema:'pass',registry:'pass',access:'pass',roles:'pass',calendar:'pass',logic:'pass',dependencies:'pass',presentation:'pass',effects:'pass'} as const;

const totalKey='report.total';
const idStem='shared-ledger-period-';
const rootId=(index:number,metric:Metric)=>idStem+index+'-'+metric;
const clean=(s:string)=>s.toLocaleLowerCase('ru-RU').replace(/[ \t\u00a0\u202f]+/gu,' ').replaceAll('ё','е');
const horizontal=/[ \t\u00a0\u202f]/u;
const isMetric=(k:unknown):k is Metric=>k==='gross_expenses'||k==='refunds';
export const isSharedLedgerPeriodStep=(id:string)=>[1,2].some(i=>id===rootId(i,'gross_expenses')||id===rootId(i,'refunds'));
const closedPair=(slots:readonly Metric[])=>slots.length===2&&slots[0]!==slots[1]&&slots.every(isMetric);
const actions=new Set(['покажи','покажите','посчитай','посчитайте','рассчитай','рассчитайте','подсчитай','подсчитайте','выведи','выведите']);

export function isIssuedRecognitionSharedPeriodLeaf(leaf:SharedPeriodLeaf,source:RecognitionExtractionSource){
 return sourceOf.get(leaf)===source&&isIssuedRecognitionExtractionSource(source)&&leaf.frame===source.frame;
}
/** Two different registered measures, a grammatical shared conjunction and
 * one explicit period. Each Plan leaf is bound at original coordinates;
 * both read the period directly, neither references the other or history. */
export function bindRecognitionSharedLedgerPeriod(source:RecognitionExtractionSource,basis:JsonObject,budget:RecognitionWorkBudget):SharedPeriodProof|null{
 if(!isIssuedRecognitionExtractionSource(source)||source.frame.basisDigest!==recognitionDigest(basis)||
    basis.checkpointHead!=null||basis.checkpointMac!=null)return null;
 const {text,lexical,syntax,incomplete}=source.evidence;
 if(text.length>1024||syntax.length||incomplete.length||lexical.some(x=>x.quoted||x.kind==='entity')||/[\p{Cf}\r\n\v\f]/u.test(text))return null;
 try{
  budget.tick(text.length+lexical.length);
  const witnessed=new Set(lexical.filter(x=>x.kind==='metric'&&isMetric(x.key)).map(x=>x.key));
  if(witnessed.size!==2||!lexical.some(x=>x.kind==='marker'&&x.key==='and'))return null;
  const skip=(n:number)=>{while(n<text.length&&horizontal.test(text[n]!))n++;return n;};
  const wordsAt=(at:number,op:string)=>{const end=at+op.length;return clean(text.slice(at,end))===op&&
   (end===text.length||horizontal.test(text[end]!))?end:null;};
  const lexicalAt=(p:number,kind:string,key:string)=>lexical.filter(x=>{budget.tick();return x.start===p&&x.kind===kind&&x.key===key;});
  const firstAt=skip(0),start=lexical.filter(x=>{
   budget.tick();return x.start===firstAt&&x.kind==='action'&&x.key==='compute'&&actions.has(clean(text.slice(x.start,x.end)))&&horizontal.test(text[x.end]??'');
  });
  const metricAt=(p:number)=>lexical.filter(x=>{
   budget.tick();return x.start===p&&x.kind==='metric'&&isMetric(x.key)&&!lexical.some(y=>{
    budget.tick();return y.kind==='metric'&&y.key!==x.key&&y.start===x.start&&y.end>=x.end;
   });
  }) as readonly (Span&{key:Metric})[];
  const valid=new Map<string,SharedPeriodProof>();
  for(const action of [...start,{start:firstAt,end:firstAt}]){
   for(const a of metricAt(skip(action.end))){
    if(!horizontal.test(text[a.end]??''))continue;
    const joins=lexicalAt(skip(a.end),'marker','and');
    for(const operator of joins){
     if(clean(text.slice(operator.start,operator.end))!=='и'||!horizontal.test(text[operator.end]??''))continue;
     for(const other of metricAt(skip(operator.end))){
      if(!closedPair([a.key,other.key])||!horizontal.test(text[other.end]??''))continue;
      let at=skip(other.end);
      if(lexicalAt(at,'marker','parallel').some(x=>clean(text.slice(x.start,x.end))==='отдельно')){
       const after=wordsAt(at,'отдельно');if(after===null)continue;at=skip(after);
      }
      if(at>=text.length)continue;
      const calendar=readRecognitionLedgerComparisonPeriod(source,basis,{id:'shared-calendar',start:at,end:text.length},budget);
      if(calendar.status!=='proved_period'||calendar.span.start!==at)continue;
      const conditions={rows:{field:'period',op:'eq',value:calendar.period}};
      const hits=[a,other] as const;
      const tasks=hits.map(({key},i)=>({id:rootId(i+1,key),...signature,parameters:{'analysis.metric':key},conditions}));
      const semantic=decodeRecognitionSemantic(JSON.stringify({tasks}));
      if(!isDeepStrictEqual(tasks,semantic.tasks))continue;
      const leaves=hits.map((hit,i):SharedPeriodLeaf=>{
       const task=tasks[i]!,node={...task,visible:true,proof:'true' as const,requestedOutputs:[totalKey]};
       const mk=(localId:string,at:Span,kind:Obligation['atom']['kind'],path:Obligation['atom']['path'],v:JsonValue):Obligation=>
        ({id:node.id+':'+localId,start:at.start,end:at.end,atom:{branch:node.id,owner:'ledger',role:localId,kind,path,
         normalized:v,unit:null,polarity:'positive',scope:'known_workspace_accounts'}});
       const core=action.end===action.start?hit:{start:action.start,end:action.end};
       const obligations=[mk('intent',core,'intent',['action'],'compute'),mk('subject',hit,'subject',['subject'],'report'),
         mk('sum',hit,'operation',['operation'],'sum'),mk('metric',hit,'parameter',['parameters','analysis.metric'],hit.key),
         mk('calendar',calendar.span,'condition',['conditions','rows','value'],calendar.period)];
       return {status:'proven',mode:'shared_ledger_period',frame:source.frame,node,expectedTask:semantic.tasks[i]!,semantic,obligations};
      }) as [SharedPeriodLeaf,SharedPeriodLeaf];
      const obligations=leaves.flatMap(l=>l.obligations);
      const claims=leaves.flatMap(l=>l.obligations.map(o=>({occurrence:o.id,
       atom:{...o.atom,normalized:o.atom.path.reduce<JsonValue>((v,k)=>(v as JsonObject)[String(k)]!,l.expectedTask)},sourceObligations:[o.id]})));
      if(compareRecognitionCoverage({original:text,obligations,claims,origins:[],issues:[],hard,grammarComplete:true,
       model:false,readOnlyInterpretation:true,materialAlternative:false},budget).proof!=='true')continue;
      valid.set(recognitionDigest(tasks),freezeRecognitionValue({leaves,period:calendar.period}));
     }
    }
   }
  }
  if(valid.size!==1)return null;
  const proof=valid.values().next().value!;proof.leaves.forEach(l=>sourceOf.set(l,source));return proof;
 }catch(error){if(error instanceof RecognitionWorkLimit)return null;throw error;}
}

type Execution=Awaited<ReturnType<typeof import('./analyzer-recognition-execute.ts').executeRecognitionPlan>>;
type Root=Execution['outputs'][number];
export function hasRecognitionSharedLedgerPeriod(execution:Execution|null){
 return !!execution?.outputs.some(row=>row.id.startsWith(idStem));
}
function select(rows:readonly Root[],index:number){
 const found=rows.flatMap(row=>{for(const metric of ['gross_expenses','refunds'] as const)if(row.id===rootId(index,metric))return [{row,metric}];return [];});
 return found.length===1?found[0]:null;
}
/** Closed projection for the current sealed execution or a signed replay.
 * No general concession to nested metadata, authority, plans, row IDs,
 * arithmetic or action handles. The compatibility view comes from each
 * verified root's own output, never a sibling amount. */
export function recognitionSharedLedgerPeriodAnswer(execution:Execution|null):Answer|null{
 if(!execution||execution.outputs.length!==2||execution.nodeStates.length!==2||execution.metrics.invocations!==2||
    execution.metrics.materializations!==0||!['ok','partial','unavailable'].includes(execution.status))return null;
 const sections:ReportSection[]=[];
 let window:{from:string;through:string;quality:string}|undefined,answers=0,allExact=true;
 const metrics:Metric[]=[];
 for(let index=1;index<=2;index++){
  const selected=select(execution.outputs,index);
  if(!selected)return null;
  const {row,metric}=selected,label=recognitionLedgerSumLabels[metric],out=row.outputs.length===1&&row.outputs[0];
  if(!out||out.key!==totalKey||!execution.nodeStates.some(s=>isDeepStrictEqual(s,[row.id,row.status])))return null;
  metrics.push(metric);
  const f=out.fact;
  if(f.quality==='unavailable'){
   if(row.status!=='unavailable')return null;
   allExact=false;
   sections.push({index,label,error:{code:'UNAVAILABLE',text:'Не удалось подтвердить сумму по выпискам; отсутствие данных не означает ноль.'}});
   continue;
  }
  const m=recognitionLedgerTotalMetadata(out),expected=f.quality==='exact'?'ok':'partial';
  if(!m||row.status!==expected||f.provenance.stepId!==row.id||m.query.metric!==metric||m.query.filter.bankId||
     m.analysis.value===null||f.referenceEligible)return null;
  const {from,through}=m.query.filter;
  if(!from||!through)return null;
  const scope={from,through,quality:f.quality};
  // Every positive result must assign the identical independently observed
  // window; exactness cannot differ for two cashflow metrics over that window.
  if(window&&!isDeepStrictEqual(window,scope))return null;
  window=scope;
  allExact&&=f.quality==='exact';answers++;
  sections.push({index,label,answer:{registryVersion,mode:'deterministic',...m,
   text:factDisplay(m.analysis.value,'money')+' за период '+from+' — '+through+' включительно. '+
    (f.quality==='exact'?'Сверено по известным счетам.':m.analysis.notes.join(' '))}});
 }
 if(!closedPair(metrics)||execution.status!==(allExact?'ok':answers?'partial':'unavailable'))return null;
 // No facts/narrative supplied to a subsequent calculator: these are
 // display-only sections even when their independent input windows are exact.
 return {registryVersion,mode:answers?'deterministic':'unavailable',
  text:sections.map(s=>s.label+': '+(s.answer?.text??s.error!.text)).join('\n'),
  report:{version:'cashneuro-report/1',sections,facts:[],narrative:[]}};
}
